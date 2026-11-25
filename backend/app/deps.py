from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .config import get_settings
from .database import get_db
from .models import Membership, Plan, Project, Role, Task, User, Workspace
from .security import decode_access_token

bearer = HTTPBearer(auto_error=False)


def get_current_user(
    creds: HTTPAuthorizationCredentials | None = Depends(bearer),
    db: Session = Depends(get_db),
) -> User:
    if creds is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Non authentifié")
    user_id = decode_access_token(creds.credentials)
    user = db.get(User, user_id) if user_id else None
    if user is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Token invalide ou expiré")
    return user


def get_membership(db: Session, user: User, workspace_id: int) -> Membership:
    m = db.scalar(
        select(Membership).where(Membership.user_id == user.id, Membership.workspace_id == workspace_id)
    )
    if m is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Espace de travail introuvable")
    return m


def require_admin(m: Membership) -> None:
    if m.role not in (Role.owner, Role.admin):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Droits administrateur requis")


def get_project_for_user(db: Session, user: User, project_id: int) -> Project:
    project = db.get(Project, project_id)
    if project is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Projet introuvable")
    get_membership(db, user, project.workspace_id)
    return project


def get_task_for_user(db: Session, user: User, task_id: int) -> Task:
    task = db.get(Task, task_id)
    if task is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Tâche introuvable")
    get_membership(db, user, task.project.workspace_id)
    return task


# ---------- Limites de plan ----------
def plan_limits(ws: Workspace) -> dict[str, int | None]:
    s = get_settings()
    if ws.plan == Plan.pro:
        return {"projects": None, "members": None}
    return {"projects": s.free_max_projects, "members": s.free_max_members}


def count_members_and_pending(db: Session, ws: Workspace) -> int:
    from .models import Invitation

    members = db.scalar(select(func.count()).select_from(Membership).where(Membership.workspace_id == ws.id))
    pending = db.scalar(
        select(func.count()).select_from(Invitation).where(Invitation.workspace_id == ws.id, Invitation.accepted.is_(False))
    )
    return (members or 0) + (pending or 0)


def enforce_project_limit(db: Session, ws: Workspace) -> None:
    limit = plan_limits(ws)["projects"]
    if limit is None:
        return
    n = db.scalar(select(func.count()).select_from(Project).where(Project.workspace_id == ws.id)) or 0
    if n >= limit:
        raise HTTPException(
            status.HTTP_402_PAYMENT_REQUIRED,
            f"Le plan gratuit est limité à {limit} projets. Passez au plan Pro pour continuer.",
        )


def enforce_member_limit(db: Session, ws: Workspace) -> None:
    limit = plan_limits(ws)["members"]
    if limit is None:
        return
    if count_members_and_pending(db, ws) >= limit:
        raise HTTPException(
            status.HTTP_402_PAYMENT_REQUIRED,
            f"Le plan gratuit est limité à {limit} membres. Passez au plan Pro pour inviter plus de monde.",
        )
