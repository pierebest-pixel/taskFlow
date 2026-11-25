# TaskFlow — SaaS de gestion de projets

Un SaaS complet de gestion de projets/tâches pour équipes : tableaux Kanban, collaboration, rôles et abonnement Stripe.

**Stack :** FastAPI + SQLAlchemy 2 (Python 3.12+) · React 18 + TypeScript + Vite · SQLite (dev) / PostgreSQL (prod) · Stripe

## Fonctionnalités

- **Authentification** : inscription, connexion (JWT), profil, changement de mot de passe
- **Multi-tenant** : espaces de travail isolés, sélecteur d'espace, création/renommage/suppression
- **Équipe** : invitations par lien, rôles *Propriétaire / Admin / Membre*, transfert de propriété, quitter/retirer
- **Projets** : couleur, description, progression
- **Kanban** : 4 colonnes (À faire, En cours, En revue, Terminé), glisser-déposer avec ordre persistant
- **Tâches** : priorité, assignation, échéance (retards en rouge), description, commentaires
- **Filtres** : recherche, par personne, par priorité
- **Tableau de bord** : stats, progression, tâches en retard, « Mes tâches »
- **Facturation** : plans Gratuit (3 projets / 3 membres) et Pro (illimité), Stripe Checkout + Customer Portal + webhooks.
  Sans clé Stripe, un **mode démo** fait passer en Pro instantanément.
- Landing page avec tarifs, mode sombre automatique, responsive mobile

## Démarrage en développement

```bash
# Backend
cd backend
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

```bash
# Frontend (autre terminal)
cd frontend
npm install
npm run dev
```

Ouvrez http://localhost:5173 (le proxy Vite redirige `/api` vers le port 8000).
Documentation interactive de l'API : http://localhost:8000/docs

## Tests

```bash
cd backend && pytest -q
```

## Production (Docker)

```bash
cp .env.example .env   # puis renseignez SECRET_KEY, FRONTEND_URL, Stripe…
docker compose up -d --build
```

L'application (API + frontend compilé) est servie sur http://localhost:8000 avec PostgreSQL.

### Configurer Stripe

1. Créez un produit « Pro » avec un prix récurrent mensuel, copiez son ID (`price_…`) dans `STRIPE_PRICE_PRO`.
2. Mettez votre clé secrète dans `STRIPE_SECRET_KEY`.
3. Ajoutez un webhook vers `https://votre-domaine/api/billing/webhook` avec les événements
   `checkout.session.completed`, `customer.subscription.updated`, `customer.subscription.deleted`,
   et copiez le secret de signature dans `STRIPE_WEBHOOK_SECRET`.
4. Activez le Customer Portal dans le dashboard Stripe.

## Structure

```
backend/
  app/
    main.py          # App FastAPI, CORS, service du frontend compilé
    config.py        # Paramètres (variables d'environnement)
    models.py        # User, Workspace, Membership, Invitation, Project, Task, Comment
    schemas.py       # Schémas Pydantic
    deps.py          # Auth, contrôle d'accès, limites de plan
    routers/         # auth, workspaces (membres/invitations/stats), projects, tasks, billing
  tests/test_api.py
frontend/
  src/
    api.ts           # Client API typé
    auth.tsx         # Contexte d'authentification
    pages/           # Landing, Auth, Dashboard, ProjectBoard, Members, Billing, Settings…
    components/      # TaskModal, UI partagée
```

## Pistes pour la suite

- Envoi d'emails (invitations, réinitialisation de mot de passe) via un fournisseur SMTP/Resend
- Migrations Alembic (actuellement `create_all` au démarrage)
- Notifications temps réel (WebSocket), pièces jointes, sous-tâches, étiquettes
