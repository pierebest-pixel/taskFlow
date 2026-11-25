from datetime import date

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..database import get_db
from ..deps import enforce_member_limit, get_current_user, get_membership, require_admin
from ..models import Invitation, Membership, Project, Role, Task, TaskStatus, User, Workspace
from ..schemas import (
    InvitationIn,
    InvitationOut,
    InvitationPreview,
    MemberOut,
    RoleUpdate,
    UserOut,
    WorkspaceIn,
    WorkspaceOut,
    WorkspaceStats,
    WorkspaceWithRole,
)
from .tasks import task_to_out

router = APIRouter(prefix="/api", tags=["workspaces"])


@router.get("/workspaces", response_model=list[WorkspaceWithRole])
def list_workspaces(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = db.execute(
        select(Workspace, Membership.role)
        .join(Membership, Membership.workspace_id == Workspace.id)
        .where(Membership.user_id == user.id)
        .order_by(Workspace.created_at)
    ).all()
    return [WorkspaceWithRole(**WorkspaceOut.model_validate(ws).model_dump(), role=role) for ws, role in rows]


@router.post("/workspaces", response_model=WorkspaceWithRole, status_code=201)
def create_workspace(data: WorkspaceIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    ws = Workspace(name=data.name.strip())
    db.add(ws)
    db.flush()
    db.add(Membership(user_id=user.id, workspace_id=ws.id, role=Role.owner))
    db.commit()
    return WorkspaceWithRole(**WorkspaceOut.model_validate(ws).model_dump(), role=Role.owner)


@router.patch("/workspaces/{workspace_id}", response_model=WorkspaceOut)
def rename_workspace(
    workspace_id: int, data: WorkspaceIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)
):
    m = get_membership(db, user, workspace_id)
    require_admin(m)
    m.workspace.name = data.name.strip()
    db.commit()
    return m.workspace


@router.delete("/workspaces/{workspace_id}", status_code=204)
def delete_workspace(workspace_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    m = get_membership(db, user, workspace_id)
    if m.role != Role.owner:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Seul le propriétaire peut supprimer l'espace")
    db.delete(m.workspace)
    db.commit()


@router.get("/workspaces/{workspace_id}/stats", response_model=WorkspaceStats)
def workspace_stats(workspace_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    get_membership(db, user, workspace_id)
    project_ids = select(Project.id).where(Project.workspace_id == workspace_id)
    count = lambda *conds: db.scalar(select(func.count()).select_from(Task).where(Task.project_id.in_(project_ids), *conds)) or 0  # noqa: E731
    my_tasks = db.scalars(
        select(Task)
        .where(Task.project_id.in_(project_ids), Task.assignee_id == user.id, Task.status != TaskStatus.done)
        .order_by(Task.due_date.is_(None), Task.due_date, Task.created_at)
        .limit(20)
    ).all()
    return WorkspaceStats(
        projects=db.scalar(select(func.count()).select_from(Project).where(Project.workspace_id == workspace_id)) or 0,
        members=db.scalar(select(func.count()).select_from(Membership).where(Membership.workspace_id == workspace_id)) or 0,
        tasks_total=count(),
        tasks_done=count(Task.status == TaskStatus.done),
        tasks_overdue=count(Task.status != TaskStatus.done, Task.due_date < date.today()),
        my_open_tasks=[task_to_out(t) for t in my_tasks],
    )


# ---------- Membres ----------
@router.get("/workspaces/{workspace_id}/members", response_model=list[MemberOut])
def list_members(workspace_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    get_membership(db, user, workspace_id)
    ms = db.scalars(select(Membership).where(Membership.workspace_id == workspace_id).order_by(Membership.created_at)).all()
    return [MemberOut(user=UserOut.model_validate(m.user), role=m.role) for m in ms]


@router.patch("/workspaces/{workspace_id}/members/{user_id}", response_model=MemberOut)
def update_member_role(
    workspace_id: int,
    user_id: int,
    data: RoleUpdate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    me = get_membership(db, user, workspace_id)
    if me.role != Role.owner:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Seul le propriétaire peut changer les rôles")
    target = db.scalar(select(Membership).where(Membership.workspace_id == workspace_id, Membership.user_id == user_id))
    if target is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Membre introuvable")
    if target.user_id == user.id:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Vous ne pouvez pas changer votre propre rôle")
    if data.role == Role.owner:
        # Transfert de propriété
        me.role = Role.admin
    target.role = data.role
    db.commit()
    return MemberOut(user=UserOut.model_validate(target.user), role=target.role)


@router.delete("/workspaces/{workspace_id}/members/{user_id}", status_code=204)
def remove_member(workspace_id: int, user_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    me = get_membership(db, user, workspace_id)
    target = db.scalar(select(Membership).where(Membership.workspace_id == workspace_id, Membership.user_id == user_id))
    if target is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Membre introuvable")
    if target.role == Role.owner:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Le propriétaire ne peut pas être retiré")
    if target.user_id != user.id:
        require_admin(me)
    # Désassigner les tâches de ce membre dans cet espace
    project_ids = select(Project.id).where(Project.workspace_id == workspace_id)
    for t in db.scalars(select(Task).where(Task.project_id.in_(project_ids), Task.assignee_id == user_id)):
        t.assignee_id = None
    db.delete(target)
    db.commit()


# ---------- Invitations ----------
@router.get("/workspaces/{workspace_id}/invitations", response_model=list[InvitationOut])
def list_invitations(workspace_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    require_admin(get_membership(db, user, workspace_id))
    return db.scalars(
        select(Invitation).where(Invitation.workspace_id == workspace_id, Invitation.accepted.is_(False))
    ).all()


@router.post("/workspaces/{workspace_id}/invitations", response_model=InvitationOut, status_code=201)
def create_invitation(
    workspace_id: int, data: InvitationIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)
):
    m = get_membership(db, user, workspace_id)
    require_admin(m)
    if data.role == Role.owner:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Impossible d'inviter en tant que propriétaire")
    email = data.email.lower()
    existing_member = db.scalar(
        select(Membership).join(User).where(Membership.workspace_id == workspace_id, User.email == email)
    )
    if existing_member:
        raise HTTPException(status.HTTP_409_CONFLICT, "Cette personne est déjà membre")
    pending = db.scalar(
        select(Invitation).where(
            Invitation.workspace_id == workspace_id, Invitation.email == email, Invitation.accepted.is_(False)
        )
    )
    if pending:
        return pending
    enforce_member_limit(db, m.workspace)
    inv = Invitation(workspace_id=workspace_id, email=email, role=data.role)
    db.add(inv)
    db.commit()
    # En production : envoyer un email contenant {FRONTEND_URL}/invite/{inv.token}
    return inv


@router.delete("/workspaces/{workspace_id}/invitations/{invitation_id}", status_code=204)
def revoke_invitation(
    workspace_id: int, invitation_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)
):
    require_admin(get_membership(db, user, workspace_id))
    inv = db.get(Invitation, invitation_id)
    if inv is None or inv.workspace_id != workspace_id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Invitation introuvable")
    db.delete(inv)
    db.commit()


@router.get("/invitations/{token}", response_model=InvitationPreview)
def preview_invitation(token: str, db: Session = Depends(get_db)):
    inv = db.scalar(select(Invitation).where(Invitation.token == token, Invitation.accepted.is_(False)))
    if inv is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Invitation invalide ou déjà utilisée")
    return InvitationPreview(workspace_name=inv.workspace.name, email=inv.email, role=inv.role)


@router.post("/invitations/{token}/accept", response_model=WorkspaceWithRole)
def accept_invitation(token: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    inv = db.scalar(select(Invitation).where(Invitation.token == token, Invitation.accepted.is_(False)))
    if inv is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Invitation invalide ou déjà utilisée")
    if inv.email != user.email:
        raise HTTPException(status.HTTP_403_FORBIDDEN, f"Cette invitation est destinée à {inv.email}")
    existing = db.scalar(
        select(Membership).where(Membership.workspace_id == inv.workspace_id, Membership.user_id == user.id)
    )
    if existing is None:
        existing = Membership(user_id=user.id, workspace_id=inv.workspace_id, role=inv.role)
        db.add(existing)
    inv.accepted = True
    db.commit()
    return WorkspaceWithRole(**WorkspaceOut.model_validate(inv.workspace).model_dump(), role=existing.role)
