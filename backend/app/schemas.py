from datetime import date, datetime

from pydantic import BaseModel, ConfigDict, EmailStr, Field

from .models import Plan, Priority, Role, TaskStatus


class ORM(BaseModel):
    model_config = ConfigDict(from_attributes=True)


# ---------- Auth ----------
class RegisterIn(BaseModel):
    email: EmailStr
    name: str = Field(min_length=1, max_length=120)
    password: str = Field(min_length=8, max_length=128)
    workspace_name: str | None = Field(default=None, max_length=120)


class LoginIn(BaseModel):
    email: EmailStr
    password: str


class UserOut(ORM):
    id: int
    email: EmailStr
    name: str


class TokenOut(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


class UserUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    password: str | None = Field(default=None, min_length=8, max_length=128)


# ---------- Workspaces ----------
class WorkspaceIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)


class WorkspaceOut(ORM):
    id: int
    name: str
    plan: Plan
    created_at: datetime


class WorkspaceWithRole(WorkspaceOut):
    role: Role


class MemberOut(BaseModel):
    user: UserOut
    role: Role


class RoleUpdate(BaseModel):
    role: Role


class InvitationIn(BaseModel):
    email: EmailStr
    role: Role = Role.member


class InvitationOut(ORM):
    id: int
    email: EmailStr
    role: Role
    token: str
    accepted: bool
    created_at: datetime


class InvitationPreview(BaseModel):
    workspace_name: str
    email: EmailStr
    role: Role


# ---------- Projects ----------
class ProjectIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    description: str = ""
    color: str = Field(default="#6366f1", pattern=r"^#[0-9a-fA-F]{6}$")


class ProjectUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    description: str | None = None
    color: str | None = Field(default=None, pattern=r"^#[0-9a-fA-F]{6}$")


class ProjectOut(ORM):
    id: int
    workspace_id: int
    name: str
    description: str
    color: str
    created_at: datetime
    task_count: int = 0
    done_count: int = 0


# ---------- Tasks ----------
class TaskIn(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    description: str = ""
    status: TaskStatus = TaskStatus.todo
    priority: Priority = Priority.medium
    due_date: date | None = None
    assignee_id: int | None = None


class TaskUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=200)
    description: str | None = None
    status: TaskStatus | None = None
    priority: Priority | None = None
    due_date: date | None = None
    assignee_id: int | None = None
    position: int | None = None


class TaskOut(ORM):
    id: int
    project_id: int
    title: str
    description: str
    status: TaskStatus
    priority: Priority
    position: int
    due_date: date | None
    assignee: UserOut | None
    created_at: datetime
    updated_at: datetime
    comment_count: int = 0


class CommentIn(BaseModel):
    body: str = Field(min_length=1, max_length=5000)


class CommentOut(ORM):
    id: int
    body: str
    author: UserOut | None
    created_at: datetime


# ---------- Stats / Billing ----------
class WorkspaceStats(BaseModel):
    projects: int
    members: int
    tasks_total: int
    tasks_done: int
    tasks_overdue: int
    my_open_tasks: list[TaskOut]


class BillingOut(BaseModel):
    plan: Plan
    stripe_enabled: bool
    limits: dict[str, int | None]
    usage: dict[str, int]


class CheckoutOut(BaseModel):
    url: str
