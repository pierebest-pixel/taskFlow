import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, formatDate, isOverdue, PRIORITIES, type Stats } from "../api";
import { useAuth } from "../auth";
import { Empty } from "../components/ui";
import { useWs } from "./AppLayout";

export default function Dashboard() {
  const { workspace, projects, openNewProject } = useWs();
  const { user } = useAuth();
  const [stats, setStats] = useState<Stats | null>(null);

  useEffect(() => {
    api.get<Stats>(`/workspaces/${workspace.id}/stats`).then(setStats);
  }, [workspace.id, projects]);

  const base = `/app/w/${workspace.id}`;
  const pct = stats && stats.tasks_total ? Math.round((stats.tasks_done / stats.tasks_total) * 100) : 0;
  const projectById = Object.fromEntries(projects.map((p) => [p.id, p]));

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1>Bonjour {user?.name.split(" ")[0]} 👋</h1>
          <p className="muted">Voici où en est « {workspace.name} ».</p>
        </div>
        <button className="btn btn-primary" onClick={openNewProject}>+ Nouveau projet</button>
      </div>

      {stats && (
        <div className="stat-grid">
          <div className="stat"><div className="stat-value">{stats.projects}</div><div className="stat-label">Projets</div></div>
          <div className="stat"><div className="stat-value">{stats.tasks_total - stats.tasks_done}</div><div className="stat-label">Tâches ouvertes</div></div>
          <div className="stat"><div className="stat-value">{pct}%</div><div className="stat-label">Complété</div>
            <div className="progress"><span style={{ width: `${pct}%` }} /></div></div>
          <div className={`stat ${stats.tasks_overdue ? "stat-warn" : ""}`}><div className="stat-value">{stats.tasks_overdue}</div><div className="stat-label">En retard</div></div>
        </div>
      )}

      <div className="two-col">
        <section className="card">
          <h2>Projets</h2>
          {projects.length === 0 ? (
            <Empty title="Aucun projet pour l'instant">
              <button className="btn btn-primary" onClick={openNewProject}>Créer votre premier projet</button>
            </Empty>
          ) : (
            <div className="project-list">
              {projects.map((p) => {
                const ppct = p.task_count ? Math.round((p.done_count / p.task_count) * 100) : 0;
                return (
                  <Link key={p.id} to={`${base}/p/${p.id}`} className="project-row">
                    <span className="dot lg" style={{ background: p.color }} />
                    <div className="grow">
                      <div className="strong">{p.name}</div>
                      <div className="muted small">{p.done_count}/{p.task_count} tâches</div>
                    </div>
                    <div className="progress sm"><span style={{ width: `${ppct}%`, background: p.color }} /></div>
                  </Link>
                );
              })}
            </div>
          )}
        </section>

        <section className="card">
          <h2>Mes tâches</h2>
          {!stats || stats.my_open_tasks.length === 0 ? (
            <p className="muted">Aucune tâche ne vous est assignée. 🎉</p>
          ) : (
            <ul className="my-tasks">
              {stats.my_open_tasks.map((t) => (
                <li key={t.id}>
                  <Link to={`${base}/p/${t.project_id}?task=${t.id}`}>
                    <span className={`prio prio-${t.priority}`} title={PRIORITIES.find((p) => p.key === t.priority)?.label} />
                    <span className="grow truncate">{t.title}</span>
                    <span className="muted small">{projectById[t.project_id]?.name}</span>
                    {t.due_date && <span className={`due ${isOverdue(t) ? "overdue" : ""}`}>{formatDate(t.due_date)}</span>}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
