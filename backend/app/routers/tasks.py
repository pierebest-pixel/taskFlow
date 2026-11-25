from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..database import get_db
from ..deps import get_current_user, get_membership, get_project_for_user, get_task_for_user
from ..models import Comment, Membership, Priority, Task, TaskStatus, User
from ..schemas import CommentIn, CommentOut, TaskIn, TaskOut, TaskUpdate, UserOut

router = APIRouter(prefix="/api", tags=["tasks"])


def task_to_out(t: Task) -> TaskOut:
    return TaskOut(
        id=t.id,
        project_id=t.project_id,
        title=t.title,
        description=t.description,
        status=t.status,
        priority=t.priority,
        position=t.position,
        due_date=t.due_date,
        assignee=UserOut.model_validate(t.assignee) if t.assignee else None,
        created_at=t.created_at,
        updated_at=t.updated_at,
        comment_count=len(t.comments),
    )


def _check_assignee(db: Session, workspace_id: int, assignee_id: int | None) -> None:
    if assignee_id is None:
        return
    ok = db.scalar(
        select(Membership).where(Membership.workspace_id == workspace_id, Membership.user_id == assignee_id)
    )
    if ok is None:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "La personne assignée doit être membre de l'espace")


def _next_position(db: Session, project_id: int, st: TaskStatus) -> int:
    current = db.scalar(select(func.max(Task.position)).where(Task.project_id == project_id, Task.status == st))
    return (current if current is not None else -1) + 1


@router.get("/projects/{project_id}/tasks", response_model=list[TaskOut])
def list_tasks(
    project_id: int,
    q: str | None = Query(default=None, max_length=200),
    assignee_id: int | None = None,
    priority: Priority | None = None,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    get_project_for_user(db, user, project_id)
    stmt = select(Task).where(Task.project_id == project_id)
    if q:
        stmt = stmt.where(Task.title.ilike(f"%{q}%"))
    if assignee_id is not None:
        stmt = stmt.where(Task.assignee_id == assignee_id)
    if priority is not None:
        stmt = stmt.where(Task.priority == priority)
    tasks = db.scalars(stmt.order_by(Task.status, Task.position, Task.id)).all()
    return [task_to_out(t) for t in tasks]


@router.post("/projects/{project_id}/tasks", response_model=TaskOut, status_code=201)
def create_task(project_id: int, data: TaskIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    project = get_project_for_user(db, user, project_id)
    _check_assignee(db, project.workspace_id, data.assignee_id)
    t = Task(
        project_id=project_id,
        created_by_id=user.id,
        position=_next_position(db, project_id, data.status),
        **data.model_dump(),
    )
    db.add(t)
    db.commit()
    db.refresh(t)
    return task_to_out(t)


@router.get("/tasks/{task_id}", response_model=TaskOut)
def get_task(task_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return task_to_out(get_task_for_user(db, user, task_id))


@router.patch("/tasks/{task_id}", response_model=TaskOut)
def update_task(task_id: int, data: TaskUpdate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    t = get_task_for_user(db, user, task_id)
    changes = data.model_dump(exclude_unset=True)

    if "assignee_id" in changes:
        _check_assignee(db, t.project.workspace_id, changes["assignee_id"])

    new_status = changes.pop("status", None) or t.status
    new_position = changes.pop("position", None)

    for k, v in changes.items():
        if k in ("title", "priority", "description") and v is None:
            continue
        setattr(t, k, v)

    # Déplacement Kanban : réordonne les colonnes source et destination
    if new_status != t.status or new_position is not None:
        old_status = t.status
        siblings = db.scalars(
            select(Task)
            .where(Task.project_id == t.project_id, Task.status == new_status, Task.id != t.id)
            .order_by(Task.position, Task.id)
        ).all()
        pos = len(siblings) if new_position is None else max(0, min(new_position, len(siblings)))
        siblings = list(siblings)
        siblings.insert(pos, t)
        t.status = new_status
        for i, s in enumerate(siblings):
            s.position = i
        if old_status != new_status:
            remaining = db.scalars(
                select(Task)
                .where(Task.project_id == t.project_id, Task.status == old_status, Task.id != t.id)
                .order_by(Task.position, Task.id)
            ).all()
            for i, s in enumerate(remaining):
                s.position = i

    db.commit()
    db.refresh(t)
    return task_to_out(t)


@router.delete("/tasks/{task_id}", status_code=204)
def delete_task(task_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    t = get_task_for_user(db, user, task_id)
    db.delete(t)
    db.commit()


# ---------- Commentaires ----------
@router.get("/tasks/{task_id}/comments", response_model=list[CommentOut])
def list_comments(task_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return get_task_for_user(db, user, task_id).comments


@router.post("/tasks/{task_id}/comments", response_model=CommentOut, status_code=201)
def add_comment(task_id: int, data: CommentIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    t = get_task_for_user(db, user, task_id)
    c = Comment(task_id=t.id, author_id=user.id, body=data.body.strip())
    db.add(c)
    db.commit()
    db.refresh(c)
    return c


@router.delete("/comments/{comment_id}", status_code=204)
def delete_comment(comment_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    c = db.get(Comment, comment_id)
    if c is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Commentaire introuvable")
    m = get_membership(db, user, c.task.project.workspace_id)
    if c.author_id != user.id and m.role.value == "member":
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Vous ne pouvez supprimer que vos commentaires")
    db.delete(c)
    db.commit()
