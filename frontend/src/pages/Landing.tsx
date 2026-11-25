import { Link } from "react-router-dom";
import { useAuth } from "../auth";

const FEATURES = [
  { icon: "▦", title: "Tableaux Kanban", text: "Glissez-déposez vos tâches entre À faire, En cours, En revue et Terminé." },
  { icon: "👥", title: "Collaboration", text: "Invitez votre équipe, assignez des tâches et discutez en commentaires." },
  { icon: "📊", title: "Tableau de bord", text: "Suivez l'avancement, les retards et vos tâches assignées en un coup d'œil." },
  { icon: "🔒", title: "Rôles & sécurité", text: "Propriétaire, admin, membre : chacun ses droits, chaque espace isolé." },
];

export default function Landing() {
  const { user } = useAuth();
  return (
    <div className="landing">
      <header className="landing-nav">
        <Link to="/" className="logo"><span className="logo-mark">✓</span> TaskFlow</Link>
        <nav>
          <a href="#pricing">Tarifs</a>
          {user ? (
            <Link to="/app" className="btn btn-primary">Ouvrir l'app</Link>
          ) : (
            <>
              <Link to="/login">Connexion</Link>
              <Link to="/register" className="btn btn-primary">Essai gratuit</Link>
            </>
          )}
        </nav>
      </header>

      <section className="hero">
        <h1>Vos projets, enfin <span className="accent">sous contrôle</span>.</h1>
        <p>TaskFlow est l'outil de gestion de projets simple et rapide pour les équipes qui veulent livrer, pas remplir des formulaires.</p>
        <div className="hero-cta">
          <Link to="/register" className="btn btn-primary btn-lg">Commencer gratuitement</Link>
          <span className="muted">Sans carte bancaire</span>
        </div>
        <div className="hero-preview" aria-hidden>
          {["À faire", "En cours", "Terminé"].map((col, i) => (
            <div key={col} className="hero-col">
              <div className="hero-col-title">{col}</div>
              {Array.from({ length: 3 - i }).map((_, j) => (
                <div key={j} className="hero-card"><span style={{ width: `${60 + j * 12}%` }} /></div>
              ))}
            </div>
          ))}
        </div>
      </section>

      <section className="features">
        {FEATURES.map((f) => (
          <div key={f.title} className="feature">
            <div className="feature-icon">{f.icon}</div>
            <h3>{f.title}</h3>
            <p>{f.text}</p>
          </div>
        ))}
      </section>

      <section id="pricing" className="pricing">
        <h2>Des tarifs simples</h2>
        <div className="plans">
          <div className="plan">
            <h3>Gratuit</h3>
            <div className="price">0 €<small>/mois</small></div>
            <ul>
              <li>3 projets</li>
              <li>3 membres</li>
              <li>Tâches et commentaires illimités</li>
            </ul>
            <Link to="/register" className="btn btn-block">Commencer</Link>
          </div>
          <div className="plan plan-featured">
            <div className="badge">Populaire</div>
            <h3>Pro</h3>
            <div className="price">12 €<small>/mois</small></div>
            <ul>
              <li>Projets illimités</li>
              <li>Membres illimités</li>
              <li>Support prioritaire</li>
            </ul>
            <Link to="/register" className="btn btn-primary btn-block">Essayer Pro</Link>
          </div>
        </div>
      </section>

      <footer className="landing-footer">© {new Date().getFullYear()} TaskFlow</footer>
    </div>
  );
}
