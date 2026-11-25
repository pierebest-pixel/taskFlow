from fastapi import APIRouter, Depends
from sqlalchemy import case, func, select
from sqlalchemy.orm import Session

from ..database import get_db
from ..deps import enforce_project_limit, get_current_user, get_membership, get_project_for_user, require_admin
from ..models import Project, Task, TaskStatus, User
from ..schemas import ProjectIn, ProjectOut, ProjectUpdate

router = APIRouter(prefix="/api", tags=["projects"])


def _counts(db: Session, project_ids: list[int]) -> dict[int, tuple[int, int]]:
    if not project_ids:
        return {}
    rows = db.execute(
        select(
            Task.project_id,
            func.count(Task.id),
            func.sum(case((Task.status == TaskStatus.done, 1), else_=0)),
        )
        .where(Task.project_id.in_(project_ids))
        .group_by(Task.project_id)
    ).all()
    return {pid: (total, done or 0) for pid, total, done in rows}


def _out(p: Project, counts: dict[int, tuple[int, int]]) -> ProjectOut:
    total, done = counts.get(p.id, (0, 0))
    return ProjectOut(**{**ProjectOut.model_validate(p).model_dump(), "task_count": total, "done_count": done})


@router.get("/workspaces/{workspace_id}/projects", response_model=list[ProjectOut])
def list_projects(workspace_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    get_membership(db, user, workspace_id)
    projects = db.scalars(select(Project).where(Project.workspace_id == workspace_id).order_by(Project.created_at)).all()
    counts = _counts(db, [p.id for p in projects])
    return [_out(p, counts) for p in projects]


@router.post("/workspaces/{workspace_id}/projects", response_model=ProjectOut, status_code=201)
def create_project(
    workspace_id: int, data: ProjectIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)
):
    m = get_membership(db, user, workspace_id)
    enforce_project_limit(db, m.workspace)
    p = Project(workspace_id=workspace_id, **data.model_dump())
    db.add(p)
    db.commit()
    return _out(p, {})


@router.get("/projects/{project_id}", response_model=ProjectOut)
def get_project(project_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    p = get_project_for_user(db, user, project_id)
    return _out(p, _counts(db, [p.id]))


@router.patch("/projects/{project_id}", response_model=ProjectOut)
def update_project(
    project_id: int, data: ProjectUpdate, user: User = Depends(get_current_user), db: Session = Depends(get_db)
):
    p = get_project_for_user(db, user, project_id)
    for k, v in data.model_dump(exclude_unset=True).items():
        if v is not None:
            setattr(p, k, v)
    db.commit()
    return _out(p, _counts(db, [p.id]))


@router.delete("/projects/{project_id}", status_code=204)
def delete_project(project_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    p = get_project_for_user(db, user, project_id)
    require_admin(get_membership(db, user, p.workspace_id))
    db.delete(p)
    db.commit()
