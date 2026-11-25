import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link, NavLink, Outlet, useNavigate, useOutletContext, useParams } from "react-router-dom";
import { api, type Member, type Project, type Workspace } from "../api";
import { useAuth } from "../auth";
import { Avatar, ErrorMsg, Modal } from "../components/ui";
import { LAST_WS_KEY } from "./WorkspaceRedirect";

export interface WsContext {
  workspace: Workspace;
  workspaces: Workspace[];
  projects: Project[];
  members: Member[];
  reloadProjects: () => Promise<void>;
  reloadWorkspaces: () => Promise<void>;
  reloadMembers: () => Promise<void>;
  openNewProject: () => void;
}

export const useWs = () => useOutletContext<WsContext>();

const COLORS = ["#6366f1", "#0ea5e9", "#10b981", "#f59e0b", "#ef4444", "#ec4899", "#8b5cf6", "#64748b"];

export function ProjectFormModal({ onClose, onSaved, workspaceId, project }: {
  onClose: () => void; onSaved: (p: Project) => void; workspaceId: number; project?: Project;
}) {
  const [name, setName] = useState(project?.name ?? "");
  const [description, setDescription] = useState(project?.description ?? "");
  const [color, setColor] = useState(project?.color ?? COLORS[0]);
  const [error, setError] = useState("");

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const body = { name, description, color };
      const p = project
        ? await api.patch<Project>(`/projects/${project.id}`, body)
        : await api.post<Project>(`/workspaces/${workspaceId}/projects`, body);
      onSaved(p);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  return (
    <Modal title={project ? "Modifier le projet" : "Nouveau projet"} onClose={onClose}>
      <form className="form" onSubmit={submit}>
        <label>Nom<input value={name} onChange={(e) => setName(e.target.value)} required autoFocus /></label>
        <label>Description<textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={3} /></label>
        <div>
          <div className="label">Couleur</div>
          <div className="color-row">
            {COLORS.map((c) => (
              <button type="button" key={c} className={`swatch ${c === color ? "active" : ""}`} style={{ background: c }}
                onClick={() => setColor(c)} aria-label={c} />
            ))}
          </div>
        </div>
        <ErrorMsg msg={error} />
        {error.includes("Pro") && <Link to={`/app/w/${workspaceId}/billing`} onClick={onClose} className="btn btn-primary">Voir les offres</Link>}
        <div className="form-actions">
          <button type="button" className="btn" onClick={onClose}>Annuler</button>
          <button className="btn btn-primary">{project ? "Enregistrer" : "Créer"}</button>
        </div>
      </form>
    </Modal>
  );
}

export default function AppLayout() {
  const { wsId } = useParams();
  const wsIdNum = Number(wsId);
  const { user, logout } = useAuth();
  const nav = useNavigate();
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [notFound, setNotFound] = useState(false);
  const [showNewProject, setShowNewProject] = useState(false);
  const [showNewWs, setShowNewWs] = useState(false);
  const [newWsName, setNewWsName] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);

  const reloadWorkspaces = useCallback(async () => setWorkspaces(await api.get<Workspace[]>("/workspaces")), []);
  const reloadProjects = useCallback(async () => setProjects(await api.get<Project[]>(`/workspaces/${wsIdNum}/projects`)), [wsIdNum]);
  const reloadMembers = useCallback(async () => setMembers(await api.get<Member[]>(`/workspaces/${wsIdNum}/members`)), [wsIdNum]);

  useEffect(() => {
    setNotFound(false);
    setMenuOpen(false);
    reloadWorkspaces();
    Promise.all([reloadProjects(), reloadMembers()]).catch(() => setNotFound(true));
    try { localStorage.setItem(LAST_WS_KEY, String(wsIdNum)); } catch { /* ignore */ }
  }, [wsIdNum, reloadWorkspaces, reloadProjects, reloadMembers]);

  const workspace = workspaces.find((w) => w.id === wsIdNum);

  if (notFound) {
    return (
      <div className="center-screen">
        <p>Cet espace de travail est introuvable.</p>
        <Link to="/app" className="btn">Retour</Link>
      </div>
    );
  }
  if (!workspace || !user) return <div className="center-screen"><div className="spinner" /></div>;

  const ctx: WsContext = {
    workspace, workspaces, projects, members,
    reloadProjects, reloadWorkspaces, reloadMembers,
    openNewProject: () => setShowNewProject(true),
  };

  const createWs = async (e: FormEvent) => {
    e.preventDefault();
    const ws = await api.post<Workspace>("/workspaces", { name: newWsName });
    setShowNewWs(false);
    setNewWsName("");
    await reloadWorkspaces();
    nav(`/app/w/${ws.id}`);
  };

  const base = `/app/w/${workspace.id}`;
  return (
    <div className={`app-shell ${menuOpen ? "menu-open" : ""}`}>
      <aside className="sidebar">
        <div className="ws-switcher">
          <select
            value={workspace.id}
            onChange={(e) => e.target.value === "new" ? setShowNewWs(true) : nav(`/app/w/${e.target.value}`)}
            aria-label="Espace de travail"
          >
            {workspaces.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
            <option value="new">+ Nouvel espace…</option>
          </select>
          <span className={`plan-pill plan-${workspace.plan}`}>{workspace.plan === "pro" ? "PRO" : "FREE"}</span>
        </div>

        <nav className="side-nav">
          <NavLink end to={base}>📊 Tableau de bord</NavLink>
          <NavLink to={`${base}/members`}>👥 Membres</NavLink>
          <NavLink to={`${base}/billing`}>💳 Abonnement</NavLink>
          <NavLink to={`${base}/settings`}>⚙️ Paramètres</NavLink>
        </nav>

        <div className="side-section">
          <div className="side-section-title">
            Projets
            <button className="icon-btn" onClick={() => setShowNewProject(true)} aria-label="Nouveau projet">＋</button>
          </div>
          <nav className="side-nav">
            {projects.map((p) => (
              <NavLink key={p.id} to={`${base}/p/${p.id}`}>
                <span className="dot" style={{ background: p.color }} /> {p.name}
              </NavLink>
            ))}
            {projects.length === 0 && <p className="muted small pad">Aucun projet</p>}
          </nav>
        </div>

        <div className="side-user">
          <Avatar user={user} />
          <div className="side-user-info">
            <div className="truncate">{user.name}</div>
            <div className="muted small truncate">{user.email}</div>
          </div>
          <button className="icon-btn" title="Déconnexion" onClick={() => { logout(); nav("/"); }}>⏻</button>
        </div>
      </aside>

      <div className="main">
        <div className="mobile-bar">
          <button className="icon-btn" onClick={() => setMenuOpen(!menuOpen)} aria-label="Menu">☰</button>
          <span className="logo"><span className="logo-mark">✓</span> TaskFlow</span>
        </div>
        <Outlet key={workspace.id} context={ctx} />
      </div>
      {menuOpen && <div className="sidebar-backdrop" onClick={() => setMenuOpen(false)} />}

      {showNewProject && (
        <ProjectFormModal
          workspaceId={workspace.id}
          onClose={() => setShowNewProject(false)}
          onSaved={async (p) => { setShowNewProject(false); await reloadProjects(); nav(`${base}/p/${p.id}`); }}
        />
      )}
      {showNewWs && (
        <Modal title="Nouvel espace de travail" onClose={() => setShowNewWs(false)}>
          <form className="form" onSubmit={createWs}>
            <label>Nom<input value={newWsName} onChange={(e) => setNewWsName(e.target.value)} required autoFocus /></label>
            <div className="form-actions">
              <button type="button" className="btn" onClick={() => setShowNewWs(false)}>Annuler</button>
              <button className="btn btn-primary">Créer</button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
