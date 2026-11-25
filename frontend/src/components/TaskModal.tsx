import { useEffect, useState, type FormEvent } from "react";
import { api, PRIORITIES, STATUSES, type Comment, type Member, type Task } from "../api";
import { useAuth } from "../auth";
import { Avatar, ErrorMsg, Modal } from "./ui";

interface Props {
  taskId: number;
  members: Member[];
  onClose: () => void;
  onChanged: (t: Task) => void;
  onDeleted: (id: number) => void;
  onStatusChanged: () => void;
}

export default function TaskModal({ taskId, members, onClose, onChanged, onDeleted, onStatusChanged }: Props) {
  const { user } = useAuth();
  const [task, setTask] = useState<Task | null>(null);
  const [comments, setComments] = useState<Comment[]>([]);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [newComment, setNewComment] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    setTask(null);
    Promise.all([api.get<Task>(`/tasks/${taskId}`), api.get<Comment[]>(`/tasks/${taskId}/comments`)])
      .then(([t, c]) => { setTask(t); setTitle(t.title); setDescription(t.description); setComments(c); })
      .catch((e) => setError(e.message));
  }, [taskId]);

  const save = async (patch: Partial<Omit<Task, "assignee">> & { assignee_id?: number | null }) => {
    if (!task) return;
    try {
      const t = await api.patch<Task>(`/tasks/${task.id}`, patch);
      setTask(t);
      onChanged(t);
      if (patch.status) onStatusChanged();
      setError("");
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const addComment = async (e: FormEvent) => {
    e.preventDefault();
    if (!newComment.trim() || !task) return;
    const c = await api.post<Comment>(`/tasks/${task.id}/comments`, { body: newComment });
    setComments((cs) => [...cs, c]);
    setNewComment("");
    const updated = { ...task, comment_count: task.comment_count + 1 };
    setTask(updated);
    onChanged(updated);
  };

  const deleteComment = async (id: number) => {
    await api.del(`/comments/${id}`);
    setComments((cs) => cs.filter((c) => c.id !== id));
    if (task) {
      const updated = { ...task, comment_count: task.comment_count - 1 };
      setTask(updated);
      onChanged(updated);
    }
  };

  const remove = async () => {
    if (!task || !confirm("Supprimer cette tâche ?")) return;
    await api.del(`/tasks/${task.id}`);
    onDeleted(task.id);
  };

  if (!task) {
    return <Modal title="Tâche" onClose={onClose}>{error ? <ErrorMsg msg={error} /> : <div className="spinner" />}</Modal>;
  }

  return (
    <Modal
      wide
      onClose={onClose}
      title={
        <input className="title-input" value={title} onChange={(e) => setTitle(e.target.value)}
          onBlur={() => title.trim() && title !== task.title && save({ title: title.trim() })}
          onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()} aria-label="Titre" />
      }
    >
      <div className="task-detail">
        <div className="task-main">
          <label className="label">Description</label>
          <textarea rows={6} value={description} placeholder="Ajoutez des détails…"
            onChange={(e) => setDescription(e.target.value)}
            onBlur={() => description !== task.description && save({ description })} />

          <h3 className="mt">Commentaires ({comments.length})</h3>
          <ul className="comments">
            {comments.map((c) => (
              <li key={c.id}>
                {c.author && <Avatar user={c.author} size={26} />}
                <div className="grow">
                  <div className="small"><b>{c.author?.name ?? "Utilisateur supprimé"}</b>{" "}
                    <span className="muted">{new Date(c.created_at).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" })}</span></div>
                  <div className="comment-body">{c.body}</div>
                </div>
                {c.author?.id === user?.id && (
                  <button className="icon-btn small" onClick={() => deleteComment(c.id)} aria-label="Supprimer">✕</button>
                )}
              </li>
            ))}
          </ul>
          <form onSubmit={addComment} className="comment-form">
            <input value={newComment} onChange={(e) => setNewComment(e.target.value)} placeholder="Écrire un commentaire…" />
            <button className="btn btn-primary" disabled={!newComment.trim()}>Envoyer</button>
          </form>
        </div>

        <aside className="task-side">
          <label>Statut
            <select value={task.status} onChange={(e) => save({ status: e.target.value as Task["status"] })}>
              {STATUSES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
            </select>
          </label>
          <label>Priorité
            <select value={task.priority} onChange={(e) => save({ priority: e.target.value as Task["priority"] })}>
              {PRIORITIES.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}
            </select>
          </label>
          <label>Assignée à
            <select value={task.assignee?.id ?? ""} onChange={(e) => save({ assignee_id: e.target.value ? Number(e.target.value) : null })}>
              <option value="">Personne</option>
              {members.map((m) => <option key={m.user.id} value={m.user.id}>{m.user.name}</option>)}
            </select>
          </label>
          <label>Échéance
            <input type="date" value={task.due_date ?? ""} onChange={(e) => save({ due_date: e.target.value || null })} />
          </label>
          <ErrorMsg msg={error} />
          <p className="muted small">Créée le {new Date(task.created_at).toLocaleDateString("fr-FR")}</p>
          <button className="btn btn-danger-ghost" onClick={remove}>Supprimer la tâche</button>
        </aside>
      </div>
    </Modal>
  );
}
