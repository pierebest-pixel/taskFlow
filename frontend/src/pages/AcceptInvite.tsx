import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api, ROLE_LABELS, type Role, type Workspace } from "../api";
import { useAuth } from "../auth";
import { ErrorMsg } from "../components/ui";

interface Preview { workspace_name: string; email: string; role: Role }

export default function AcceptInvite() {
  const { token } = useParams();
  const { user, loading, logout } = useAuth();
  const nav = useNavigate();
  const [preview, setPreview] = useState<Preview | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api.get<Preview>(`/invitations/${token}`).then(setPreview).catch((e) => setError(e.message));
  }, [token]);

  const accept = async () => {
    try {
      const ws = await api.post<Workspace>(`/invitations/${token}/accept`);
      nav(`/app/w/${ws.id}`);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const here = `/invite/${token}`;
  return (
    <div className="auth-page">
      <Link to="/" className="logo"><span className="logo-mark">✓</span> TaskFlow</Link>
      <div className="card auth-card">
        {!preview && !error && <div className="spinner" />}
        {preview && (
          <>
            <h1>Rejoindre « {preview.workspace_name} »</h1>
            <p>Vous êtes invité·e en tant que <b>{ROLE_LABELS[preview.role]}</b> ({preview.email}).</p>
            {loading ? null : user ? (
              user.email === preview.email ? (
                <button className="btn btn-primary btn-block" onClick={accept}>Accepter l'invitation</button>
              ) : (
                <>
                  <p className="error">Vous êtes connecté·e avec {user.email}. Cette invitation est pour {preview.email}.</p>
                  <button className="btn btn-block" onClick={logout}>Changer de compte</button>
                </>
              )
            ) : (
              <div className="stack">
                <Link className="btn btn-primary btn-block" to={`/register?next=${encodeURIComponent(here)}`}>Créer un compte</Link>
                <Link className="btn btn-block" to={`/login?next=${encodeURIComponent(here)}`}>J'ai déjà un compte</Link>
              </div>
            )}
          </>
        )}
        <ErrorMsg msg={error} />
      </div>
    </div>
  );
}
