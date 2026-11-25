import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api, type Billing } from "../api";
import { ErrorMsg } from "../components/ui";
import { useWs } from "./AppLayout";

function Usage({ label, used, limit }: { label: string; used: number; limit: number | null }) {
  const pct = limit ? Math.min(100, (used / limit) * 100) : 0;
  return (
    <div className="usage">
      <div className="row"><span className="grow">{label}</span><span>{used} / {limit ?? "∞"}</span></div>
      <div className="progress"><span style={{ width: limit ? `${pct}%` : "4%", background: pct >= 100 ? "var(--danger)" : undefined }} /></div>
    </div>
  );
}

export default function BillingPage() {
  const { workspace, reloadWorkspaces } = useWs();
  const [params] = useSearchParams();
  const [billing, setBilling] = useState<Billing | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const isOwner = workspace.role === "owner";

  useEffect(() => {
    api.get<Billing>(`/workspaces/${workspace.id}/billing`).then(setBilling);
    if (params.get("success")) reloadWorkspaces();
  }, [workspace.id, workspace.plan, params, reloadWorkspaces]);

  const go = async (kind: "checkout" | "portal") => {
    setBusy(true);
    setError("");
    try {
      const { url } = await api.post<{ url: string }>(`/workspaces/${workspace.id}/billing/${kind}`);
      if (billing?.stripe_enabled) window.location.href = url;
      else { await reloadWorkspaces(); }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (!billing) return <div className="page"><div className="spinner" /></div>;

  return (
    <div className="page narrow">
      <div className="page-header"><h1>Abonnement</h1></div>
      {params.get("success") && <div className="banner success">🎉 Bienvenue dans TaskFlow Pro !</div>}
      {params.get("canceled") && <div className="banner">Paiement annulé.</div>}
      {!billing.stripe_enabled && (
        <div className="banner">Mode démo : Stripe n'est pas configuré, le changement de plan est instantané et gratuit.</div>
      )}

      <section className="card">
        <h2>Utilisation</h2>
        <Usage label="Projets" used={billing.usage.projects} limit={billing.limits.projects} />
        <Usage label="Membres (+ invitations)" used={billing.usage.members} limit={billing.limits.members} />
      </section>

      <div className="plans">
        <div className={`plan ${billing.plan === "free" ? "plan-current" : ""}`}>
          <h3>Gratuit</h3>
          <div className="price">0 €<small>/mois</small></div>
          <ul><li>3 projets</li><li>3 membres</li><li>Tâches illimitées</li></ul>
          {billing.plan === "free" ? <div className="chip">Plan actuel</div> : isOwner && (
            <button className="btn btn-block" disabled={busy} onClick={() => go("portal")}>
              {billing.stripe_enabled ? "Gérer l'abonnement" : "Repasser en gratuit"}
            </button>
          )}
        </div>
        <div className={`plan plan-featured ${billing.plan === "pro" ? "plan-current" : ""}`}>
          <h3>Pro</h3>
          <div className="price">12 €<small>/mois</small></div>
          <ul><li>Projets illimités</li><li>Membres illimités</li><li>Support prioritaire</li></ul>
          {billing.plan === "pro" ? <div className="chip">Plan actuel</div> : isOwner ? (
            <button className="btn btn-primary btn-block" disabled={busy} onClick={() => go("checkout")}>
              {busy ? "Redirection…" : "Passer au Pro"}
            </button>
          ) : <p className="muted small">Seul le propriétaire peut changer de plan.</p>}
        </div>
      </div>
      <ErrorMsg msg={error} />
    </div>
  );
}
