import os

os.environ["DATABASE_URL"] = "sqlite:///./test_taskflow.db"
os.environ["STRIPE_SECRET_KEY"] = ""

import pytest
from fastapi.testclient import TestClient

from app.database import Base, engine
from app.main import app


@pytest.fixture(autouse=True)
def fresh_db():
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    yield


@pytest.fixture
def client():
    with TestClient(app) as c:
        yield c


def register(client, email="alice@example.com", name="Alice"):
    r = client.post("/api/auth/register", json={"email": email, "name": name, "password": "password123"})
    assert r.status_code == 201, r.text
    token = r.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


def first_ws(client, h):
    return client.get("/api/workspaces", headers=h).json()[0]["id"]


def test_register_login_me(client):
    h = register(client)
    assert client.get("/api/auth/me", headers=h).json()["email"] == "alice@example.com"
    r = client.post("/api/auth/login", json={"email": "ALICE@example.com", "password": "password123"})
    assert r.status_code == 200
    assert client.post("/api/auth/login", json={"email": "alice@example.com", "password": "bad"}).status_code == 401
    assert client.post(
        "/api/auth/register", json={"email": "alice@example.com", "name": "A", "password": "password123"}
    ).status_code == 409
    assert client.get("/api/auth/me").status_code == 401


def test_workspace_created_on_register(client):
    h = register(client)
    wss = client.get("/api/workspaces", headers=h).json()
    assert len(wss) == 1 and wss[0]["role"] == "owner" and wss[0]["plan"] == "free"


def test_projects_and_tasks_kanban(client):
    h = register(client)
    ws = first_ws(client, h)
    p = client.post(f"/api/workspaces/{ws}/projects", json={"name": "Site web"}, headers=h).json()
    ids = []
    for title in ["A", "B", "C"]:
        t = client.post(f"/api/projects/{p['id']}/tasks", json={"title": title}, headers=h).json()
        ids.append(t["id"])
    tasks = client.get(f"/api/projects/{p['id']}/tasks", headers=h).json()
    assert [t["position"] for t in tasks] == [0, 1, 2]

    # Déplace C en tête de "in_progress", puis A au-dessus de C
    r = client.patch(f"/api/tasks/{ids[2]}", json={"status": "in_progress", "position": 0}, headers=h)
    assert r.json()["status"] == "in_progress"
    client.patch(f"/api/tasks/{ids[0]}", json={"status": "in_progress", "position": 0}, headers=h)
    tasks = {t["id"]: t for t in client.get(f"/api/projects/{p['id']}/tasks", headers=h).json()}
    assert tasks[ids[0]]["position"] == 0 and tasks[ids[2]]["position"] == 1
    assert tasks[ids[1]]["status"] == "todo" and tasks[ids[1]]["position"] == 0

    # Commentaires
    c = client.post(f"/api/tasks/{ids[1]}/comments", json={"body": "Hello"}, headers=h)
    assert c.status_code == 201
    assert client.get(f"/api/tasks/{ids[1]}", headers=h).json()["comment_count"] == 1

    # Stats
    client.patch(f"/api/tasks/{ids[1]}", json={"status": "done"}, headers=h)
    stats = client.get(f"/api/workspaces/{ws}/stats", headers=h).json()
    assert stats["tasks_total"] == 3 and stats["tasks_done"] == 1

    proj = client.get(f"/api/workspaces/{ws}/projects", headers=h).json()[0]
    assert proj["task_count"] == 3 and proj["done_count"] == 1


def test_isolation_between_users(client):
    ha = register(client)
    hb = register(client, "bob@example.com", "Bob")
    ws_a = first_ws(client, ha)
    p = client.post(f"/api/workspaces/{ws_a}/projects", json={"name": "Secret"}, headers=ha).json()
    assert client.get(f"/api/workspaces/{ws_a}/projects", headers=hb).status_code == 404
    assert client.get(f"/api/projects/{p['id']}", headers=hb).status_code == 404
    assert client.post(f"/api/projects/{p['id']}/tasks", json={"title": "x"}, headers=hb).status_code == 404


def test_invitation_flow_and_assignment(client):
    ha = register(client)
    ws = first_ws(client, ha)
    inv = client.post(f"/api/workspaces/{ws}/invitations", json={"email": "bob@example.com"}, headers=ha).json()
    assert client.get(f"/api/invitations/{inv['token']}").json()["workspace_name"]

    hc = register(client, "carol@example.com", "Carol")
    assert client.post(f"/api/invitations/{inv['token']}/accept", headers=hc).status_code == 403

    hb = register(client, "bob@example.com", "Bob")
    r = client.post(f"/api/invitations/{inv['token']}/accept", headers=hb)
    assert r.status_code == 200 and r.json()["role"] == "member"
    members = client.get(f"/api/workspaces/{ws}/members", headers=ha).json()
    assert len(members) == 2
    bob_id = next(m["user"]["id"] for m in members if m["user"]["email"] == "bob@example.com")

    p = client.post(f"/api/workspaces/{ws}/projects", json={"name": "P"}, headers=hb).json()
    t = client.post(f"/api/projects/{p['id']}/tasks", json={"title": "T", "assignee_id": bob_id}, headers=ha).json()
    assert t["assignee"]["id"] == bob_id
    carol_id = client.get("/api/auth/me", headers=hc).json()["id"]
    assert client.patch(f"/api/tasks/{t['id']}", json={"assignee_id": carol_id}, headers=ha).status_code == 400

    # Un membre ne peut pas inviter ni supprimer un projet
    assert client.post(f"/api/workspaces/{ws}/invitations", json={"email": "x@example.com"}, headers=hb).status_code == 403
    assert client.delete(f"/api/projects/{p['id']}", headers=hb).status_code == 403


def test_free_plan_limits_and_upgrade(client):
    h = register(client)
    ws = first_ws(client, h)
    for i in range(3):
        assert client.post(f"/api/workspaces/{ws}/projects", json={"name": f"P{i}"}, headers=h).status_code == 201
    assert client.post(f"/api/workspaces/{ws}/projects", json={"name": "P3"}, headers=h).status_code == 402

    # Mode démo : checkout passe directement en Pro
    r = client.post(f"/api/workspaces/{ws}/billing/checkout", headers=h)
    assert r.status_code == 200
    billing = client.get(f"/api/workspaces/{ws}/billing", headers=h).json()
    assert billing["plan"] == "pro" and billing["limits"]["projects"] is None
    assert client.post(f"/api/workspaces/{ws}/projects", json={"name": "P3"}, headers=h).status_code == 201


def test_member_limit(client):
    h = register(client)
    ws = first_ws(client, h)
    assert client.post(f"/api/workspaces/{ws}/invitations", json={"email": "a@x.com"}, headers=h).status_code == 201
    assert client.post(f"/api/workspaces/{ws}/invitations", json={"email": "b@x.com"}, headers=h).status_code == 201
    assert client.post(f"/api/workspaces/{ws}/invitations", json={"email": "c@x.com"}, headers=h).status_code == 402
