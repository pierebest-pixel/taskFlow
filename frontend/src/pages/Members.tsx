import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api, ROLE_LABELS, type Invitation, type Role } from "../api";
import { useAuth } from "../auth";
import { Avatar, ErrorMsg } from "../components/ui";
import { useWs } from "./AppLayout";

export default function MembersPage() {
  const { workspace, members, reloadMembers, reloadWorkspaces } = useWs();
  const { user } = useAuth();
  const nav = useNavigate();
  const [invites, setInvites] = useState<Invitation[]>([]);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>("member");
  const [error, setError] = useState("");
  const [copied, setCopied] = useState<number | null>(null);
  const isAdmin = workspace.role !== "member";
  const isOwner = workspace.role === "owner";

  const loadInvites = useCallback(async () => {
    if (isAdmin) setInvites(await api.get<Invitation[]>(`/workspaces/${workspace.id}/invitations`));
  }, [isAdmin, workspace.id]);

  useEffect(() => { loadInvites(); }, [loadInvites]);

  const invite = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    try {
      await api.post(`/workspaces/${workspace.id}/invitations`, { email, role });
      setEmail("");
      loadInvites();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const link = (inv: Invitation) => `${window.location.origin}/invite/${inv.token}`;
  const copy = async (inv: Invitation) => {
    try { await navigator.clipboard.writeText(link(inv)); setCopied(inv.id); setTimeout(() => setCopied(null), 1500); }
    catch { prompt("Copiez ce lien :", link(inv)); }
  };

  const changeRole = async (userId: number, r: Role) => {
    if (r === "owner" && !confirm("Transférer la propriété ? Vous deviendrez admin.")) return;
    try {
      await api.patch(`/workspaces/${workspace.id}/members/${userId}`, { role: r });
      await Promise.all([reloadMembers(), reloadWorkspaces()]);
    } catch (err) { setError((err as Error).message); }
  };

  const removeMember = async (userId: number) => {
    const self = userId === user?.id;
    if (!confirm(self ? "Quitter cet espace de travail ?" : "Retirer ce membre ?")) return;
    try {
      await api.del(`/workspaces/${workspace.id}/members/${userId}`);
      if (self) { await reloadWorkspaces(); nav("/app"); } else reloadMembers();
    } catch (err) { setError((err as Error).message); }
  };

  return (
    <div className="page narrow">
      <div className="page-header"><h1>Membres</h1></div>

      {isAdmin && (
        <section className="card">
          <h2>Inviter quelqu'un</h2>
          <form className="row wrap" onSubmit={invite}>
            <input className="grow" type="email" placeholder="email@exemple.com" value={email} onChange={(e) => setEmail(e.target.value)} required />
            <select value={role} onChange={(e) => setRole(e.target.value as Role)}>
              <option value="member">Membre</option>
              <option value="admin">Admin</option>
            </select>
            <button className="btn btn-primary">Inviter</button>
          </form>
          <ErrorMsg msg={error} />
          {error.includes("Pro") && <Link to={`/app/w/${workspace.id}/billing`} className="btn btn-primary mt-sm">Passer au plan Pro</Link>}
          <p className="muted small">Partagez le lien d'invitation généré avec la personne invitée.</p>

          {invites.length > 0 && (
            <ul className="list">
              {invites.map((inv) => (
                <li key={inv.id}>
                  <span className="grow">{inv.email} <span className="chip">{ROLE_LABELS[inv.role]}</span> <span className="muted small">en attente</span></span>
                  <button className="btn btn-sm" onClick={() => copy(inv)}>{copied === inv.id ? "Copié ✓" : "Copier le lien"}</button>
                  <button className="btn btn-sm btn-danger-ghost" onClick={async () => { await api.del(`/workspaces/${workspace.id}/invitations/${inv.id}`); loadInvites(); }}>Révoquer</button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <section className="card">
        <h2>Équipe ({members.length})</h2>
        <ul className="list">
          {members.map((m) => (
            <li key={m.user.id}>
              <Avatar user={m.user} size={34} />
              <div className="grow">
                <div className="strong">{m.user.name} {m.user.id === user?.id && <span className="muted">(vous)</span>}</div>
                <div className="muted small">{m.user.email}</div>
              </div>
              {isOwner && m.user.id !== user?.id ? (
                <select value={m.role} onChange={(e) => changeRole(m.user.id, e.target.value as Role)}>
                  <option value="member">Membre</option>
                  <option value="admin">Admin</option>
                  <option value="owner">Propriétaire</option>
                </select>
              ) : (
                <span className="chip">{ROLE_LABELS[m.role]}</span>
              )}
              {m.role !== "owner" && (m.user.id === user?.id || isAdmin) && (
                <button className="btn btn-sm btn-danger-ghost" onClick={() => removeMember(m.user.id)}>
                  {m.user.id === user?.id ? "Quitter" : "Retirer"}
                </button>
              )}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
