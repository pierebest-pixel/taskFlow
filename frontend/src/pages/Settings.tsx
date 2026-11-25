import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { api, type User } from "../api";
import { useAuth } from "../auth";
import { ErrorMsg } from "../components/ui";
import { useWs } from "./AppLayout";

export default function SettingsPage() {
  const { workspace, reloadWorkspaces } = useWs();
  const { user, setUser } = useAuth();
  const nav = useNavigate();
  const [wsName, setWsName] = useState(workspace.name);
  const [name, setName] = useState(user?.name ?? "");
  const [password, setPassword] = useState("");
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");
  const isAdmin = workspace.role !== "member";

  const wrap = (fn: () => Promise<void>, ok: string) => async (e: FormEvent) => {
    e.preventDefault();
    setError(""); setMsg("");
    try { await fn(); setMsg(ok); } catch (err) { setError((err as Error).message); }
  };

  const saveWs = wrap(async () => { await api.patch(`/workspaces/${workspace.id}`, { name: wsName }); await reloadWorkspaces(); }, "Espace renommé.");
  const saveProfile = wrap(async () => {
    const u = await api.patch<User>("/auth/me", { name, ...(password ? { password } : {}) });
    setUser(u); setPassword("");
  }, "Profil mis à jour.");

  const deleteWs = async () => {
    if (prompt(`Tapez « ${workspace.name} » pour confirmer la suppression définitive :`) !== workspace.name) return;
    await api.del(`/workspaces/${workspace.id}`);
    await reloadWorkspaces();
    nav("/app");
  };

  return (
    <div className="page narrow">
      <div className="page-header"><h1>Paramètres</h1></div>
      {msg && <div className="banner success">{msg}</div>}
      <ErrorMsg msg={error} />

      <section className="card">
        <h2>Mon profil</h2>
        <form className="form" onSubmit={saveProfile}>
          <label>Nom<input value={name} onChange={(e) => setName(e.target.value)} required /></label>
          <label>Email<input value={user?.email ?? ""} disabled /></label>
          <label>Nouveau mot de passe<input type="password" value={password} minLength={8} onChange={(e) => setPassword(e.target.value)} placeholder="Laisser vide pour ne pas changer" /></label>
          <div className="form-actions"><button className="btn btn-primary">Enregistrer</button></div>
        </form>
      </section>

      {isAdmin && (
        <section className="card">
          <h2>Espace de travail</h2>
          <form className="form" onSubmit={saveWs}>
            <label>Nom de l'espace<input value={wsName} onChange={(e) => setWsName(e.target.value)} required /></label>
            <div className="form-actions"><button className="btn btn-primary">Renommer</button></div>
          </form>
        </section>
      )}

      {workspace.role === "owner" && (
        <section className="card danger-zone">
          <h2>Zone de danger</h2>
          <p className="muted">Supprime l'espace, ses projets, tâches et commentaires. Irréversible.</p>
          <button className="btn btn-danger" onClick={deleteWs}>Supprimer l'espace de travail</button>
        </section>
      )}
    </div>
  );
}
