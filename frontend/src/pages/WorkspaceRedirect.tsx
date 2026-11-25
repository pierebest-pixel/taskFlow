import { useEffect, useState } from "react";
import { Navigate } from "react-router-dom";
import { api, type Workspace } from "../api";

export const LAST_WS_KEY = "taskflow_last_ws";

export default function WorkspaceRedirect() {
  const [target, setTarget] = useState<number | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    (async () => {
      const wss = await api.get<Workspace[]>("/workspaces");
      let last: string | null = null;
      try { last = localStorage.getItem(LAST_WS_KEY); } catch { /* ignore */ }
      const found = wss.find((w) => String(w.id) === last) ?? wss[0];
      if (found) return setTarget(found.id);
      const ws = await api.post<Workspace>("/workspaces", { name: "Mon espace" });
      setTarget(ws.id);
    })().catch((e) => setError(e.message));
  }, []);

  if (error) return <div className="center-screen"><p className="error">{error}</p></div>;
  if (target) return <Navigate to={`/app/w/${target}`} replace />;
  return <div className="center-screen"><div className="spinner" /></div>;
}
