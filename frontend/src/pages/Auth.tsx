import { useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "../auth";
import { ErrorMsg } from "../components/ui";

function AuthShell({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="auth-page">
      <Link to="/" className="logo"><span className="logo-mark">✓</span> TaskFlow</Link>
      <div className="card auth-card">
        <h1>{title}</h1>
        {children}
      </div>
    </div>
  );
}

function useNext() {
  const [params] = useSearchParams();
  const next = params.get("next");
  return next && next.startsWith("/") && !next.startsWith("//") ? next : "/app";
}

export function Login() {
  const { login } = useAuth();
  const nav = useNavigate();
  const next = useNext();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await login(email, password);
      nav(next, { replace: true });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell title="Connexion">
      <form onSubmit={submit} className="form">
        <label>Email<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus /></label>
        <label>Mot de passe<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required /></label>
        <ErrorMsg msg={error} />
        <button className="btn btn-primary btn-block" disabled={busy}>{busy ? "Connexion…" : "Se connecter"}</button>
      </form>
      <p className="muted center">Pas de compte ? <Link to={`/register${next !== "/app" ? `?next=${encodeURIComponent(next)}` : ""}`}>Créer un compte</Link></p>
    </AuthShell>
  );
}

export function Register() {
  const { register } = useAuth();
  const nav = useNavigate();
  const next = useNext();
  const [form, setForm] = useState({ name: "", email: "", password: "", workspace_name: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value });

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await register({ ...form, workspace_name: form.workspace_name || undefined });
      nav(next, { replace: true });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell title="Créer votre compte">
      <form onSubmit={submit} className="form">
        <label>Nom complet<input value={form.name} onChange={set("name")} required autoFocus /></label>
        <label>Email<input type="email" value={form.email} onChange={set("email")} required /></label>
        <label>Mot de passe<input type="password" value={form.password} onChange={set("password")} minLength={8} required />
          <small className="muted">8 caractères minimum</small></label>
        <label>Nom de l'équipe <span className="muted">(optionnel)</span><input value={form.workspace_name} onChange={set("workspace_name")} placeholder="Ex : Acme Studio" /></label>
        <ErrorMsg msg={error} />
        <button className="btn btn-primary btn-block" disabled={busy}>{busy ? "Création…" : "Créer mon compte"}</button>
      </form>
      <p className="muted center">Déjà inscrit ? <Link to={`/login${next !== "/app" ? `?next=${encodeURIComponent(next)}` : ""}`}>Se connecter</Link></p>
    </AuthShell>
  );
}
