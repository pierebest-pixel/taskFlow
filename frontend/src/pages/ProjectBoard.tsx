import { useCallback, useEffect, useMemo, useState, type DragEvent, type FormEvent } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { api, formatDate, isOverdue, PRIORITIES, STATUSES, type Priority, type Project, type Task, type TaskStatus } from "../api";
import { Avatar, Empty } from "../components/ui";
import TaskModal from "../components/TaskModal";
import { ProjectFormModal, useWs } from "./AppLayout";

export default function ProjectBoard() {
  const { projectId } = useParams();
  const pid = Number(projectId);
  const { workspace, members, projects, reloadProjects } = useWs();
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [q, setQ] = useState("");
  const [assignee, setAssignee] = useState<string>("");
  const [priority, setPriority] = useState<"" | Priority>("");
  const [adding, setAdding] = useState<TaskStatus | null>(null);
  const [newTitle, setNewTitle] = useState("");
  const [dragId, setDragId] = useState<number | null>(null);
  const [dropTarget, setDropTarget] = useState<{ status: TaskStatus; index: number } | null>(null);
  const [editingProject, setEditingProject] = useState(false);

  const project: Project | undefined = projects.find((p) => p.id === pid);
  const openTaskId = Number(params.get("task")) || null;
  const isAdmin = workspace.role !== "member";

  const load = useCallback(async () => {
    setTasks(await api.get<Task[]>(`/projects/${pid}/tasks`));
    setLoaded(true);
  }, [pid]);

  useEffect(() => { setLoaded(false); load(); }, [load]);

  const filtered = useMemo(() => tasks.filter((t) =>
    (!q || t.title.toLowerCase().includes(q.toLowerCase())) &&
    (!assignee || (assignee === "none" ? !t.assignee : String(t.assignee?.id) === assignee)) &&
    (!priority || t.priority === priority)
  ), [tasks, q, assignee, priority]);

  const columns = useMemo(() => {
    const by: Record<TaskStatus, Task[]> = { todo: [], in_progress: [], review: [], done: [] };
    for (const t of filtered) by[t.status].push(t);
    for (const k of Object.keys(by) as TaskStatus[]) by[k].sort((a, b) => a.position - b.position);
    return by;
  }, [filtered]);

  const addTask = async (e: FormEvent, status: TaskStatus) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    const t = await api.post<Task>(`/projects/${pid}/tasks`, { title: newTitle.trim(), status });
    setTasks((ts) => [...ts, t]);
    setNewTitle("");
    reloadProjects();
  };

  // ----- Drag & drop -----
  const onDragOverCol = (e: DragEvent, status: TaskStatus) => {
    e.preventDefault();
    const cards = Array.from((e.currentTarget as HTMLElement).querySelectorAll<HTMLElement>("[data-task-id]"))
      .filter((el) => Number(el.dataset.taskId) !== dragId);
    let index = cards.length;
    for (let i = 0; i < cards.length; i++) {
      const r = cards[i].getBoundingClientRect();
      if (e.clientY < r.top + r.height / 2) { index = i; break; }
    }
    if (dropTarget?.status !== status || dropTarget.index !== index) setDropTarget({ status, index });
  };

  const onDrop = async (e: DragEvent) => {
    e.preventDefault();
    if (dragId == null || !dropTarget) return;
    const { status, index } = dropTarget;
    // Index visible (filtré) -> position réelle dans la colonne complète
    const visible = columns[status].filter((t) => t.id !== dragId);
    const full = tasks.filter((t) => t.status === status && t.id !== dragId).sort((a, b) => a.position - b.position);
    const anchor = visible[index];
    const position = anchor ? full.findIndex((t) => t.id === anchor.id) : full.length;

    // Mise à jour optimiste
    const moved = tasks.find((t) => t.id === dragId)!;
    const newCol = [...full];
    newCol.splice(position, 0, { ...moved, status });
    const posMap = new Map(newCol.map((t, i) => [t.id, i]));
    setTasks((ts) => ts.map((t) => {
      if (t.id === dragId) return { ...t, status, position: posMap.get(t.id)! };
      if (posMap.has(t.id)) return { ...t, position: posMap.get(t.id)! };
      return t;
    }));
    setDragId(null);
    setDropTarget(null);
    try {
      await api.patch<Task>(`/tasks/${moved.id}`, { status, position });
    } finally {
      load();
      if (moved.status !== status) reloadProjects();
    }
  };

  const closeTask = () => { params.delete("task"); setParams(params, { replace: true }); };
  const openTask = (id: number) => { params.set("task", String(id)); setParams(params); };

  const deleteProject = async () => {
    if (!project || !confirm(`Supprimer le projet « ${project.name} » et toutes ses tâches ?`)) return;
    await api.del(`/projects/${pid}`);
    await reloadProjects();
    nav(`/app/w/${workspace.id}`);
  };

  if (!project) {
    return <div className="page"><Empty title={projects.length ? "Projet introuvable" : "Chargement…"} /></div>;
  }

  return (
    <div className="page page-board">
      <div className="page-header">
        <div className="row">
          <span className="dot lg" style={{ background: project.color }} />
          <div>
            <h1>{project.name}</h1>
            {project.description && <p className="muted">{project.description}</p>}
          </div>
        </div>
        <div className="row">
          <button className="btn" onClick={() => setEditingProject(true)}>Modifier</button>
          {isAdmin && <button className="btn btn-danger-ghost" onClick={deleteProject}>Supprimer</button>}
        </div>
      </div>

      <div className="filters">
        <input type="search" placeholder="Rechercher une tâche…" value={q} onChange={(e) => setQ(e.target.value)} />
        <select value={assignee} onChange={(e) => setAssignee(e.target.value)} aria-label="Filtrer par personne">
          <option value="">Tout le monde</option>
          <option value="none">Non assignées</option>
          {members.map((m) => <option key={m.user.id} value={m.user.id}>{m.user.name}</option>)}
        </select>
        <select value={priority} onChange={(e) => setPriority(e.target.value as Priority | "")} aria-label="Filtrer par priorité">
          <option value="">Toutes priorités</option>
          {PRIORITIES.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}
        </select>
      </div>

      <div className="board">
        {STATUSES.map((col) => (
          <div
            key={col.key}
            className={`column ${dropTarget?.status === col.key ? "drop-active" : ""}`}
            onDragOver={(e) => onDragOverCol(e, col.key)}
            onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDropTarget(null); }}
            onDrop={onDrop}
          >
            <div className="column-header">
              <span className={`status-dot s-${col.key}`} />
              {col.label}
              <span className="count">{columns[col.key].length}</span>
            </div>
            <div className="column-body">
              {columns[col.key].map((t, i) => (
                <div key={t.id}>
                  {dropTarget?.status === col.key && dropTarget.index === i && dragId !== t.id && <div className="drop-line" />}
                  <div
                    data-task-id={t.id}
                    className={`task-card ${dragId === t.id ? "dragging" : ""}`}
                    draggable
                    onDragStart={(e) => { setDragId(t.id); e.dataTransfer.effectAllowed = "move"; }}
                    onDragEnd={() => { setDragId(null); setDropTarget(null); }}
                    onClick={() => openTask(t.id)}
                  >
                    <div className="task-title">{t.title}</div>
                    <div className="task-meta">
                      <span className={`chip prio-chip prio-${t.priority}`}>{PRIORITIES.find((p) => p.key === t.priority)?.label}</span>
                      {t.due_date && <span className={`due ${isOverdue(t) ? "overdue" : ""}`}>📅 {formatDate(t.due_date)}</span>}
                      {t.comment_count > 0 && <span className="muted small">💬 {t.comment_count}</span>}
                      <span className="grow" />
                      {t.assignee && <Avatar user={t.assignee} size={22} />}
                    </div>
                  </div>
                </div>
              ))}
              {dropTarget?.status === col.key && dropTarget.index >= columns[col.key].filter((t) => t.id !== dragId).length && <div className="drop-line" />}

              {adding === col.key ? (
                <form onSubmit={(e) => addTask(e, col.key)} className="add-form">
                  <input autoFocus value={newTitle} onChange={(e) => setNewTitle(e.target.value)}
                    placeholder="Titre de la tâche" onBlur={() => !newTitle && setAdding(null)}
                    onKeyDown={(e) => e.key === "Escape" && setAdding(null)} />
                </form>
              ) : (
                <button className="add-btn" onClick={() => { setAdding(col.key); setNewTitle(""); }}>+ Ajouter une tâche</button>
              )}
            </div>
          </div>
        ))}
      </div>
      {loaded && tasks.length === 0 && <p className="muted center">Ajoutez votre première tâche dans la colonne « À faire ».</p>}

      {openTaskId && (
        <TaskModal
          taskId={openTaskId}
          members={members}
          onClose={closeTask}
          onChanged={(t) => setTasks((ts) => ts.map((x) => (x.id === t.id ? t : x)))}
          onDeleted={(id) => { setTasks((ts) => ts.filter((x) => x.id !== id)); closeTask(); reloadProjects(); }}
          onStatusChanged={() => { load(); reloadProjects(); }}
        />
      )}
      {editingProject && (
        <ProjectFormModal workspaceId={workspace.id} project={project}
          onClose={() => setEditingProject(false)}
          onSaved={() => { setEditingProject(false); reloadProjects(); }} />
      )}
    </div>
  );
}
