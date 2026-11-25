export type Plan = "free" | "pro";
export type Role = "owner" | "admin" | "member";
export type TaskStatus = "todo" | "in_progress" | "review" | "done";
export type Priority = "low" | "medium" | "high" | "urgent";

export interface User { id: number; email: string; name: string }
export interface Workspace { id: number; name: string; plan: Plan; role: Role; created_at: string }
export interface Member { user: User; role: Role }
export interface Invitation { id: number; email: string; role: Role; token: string; accepted: boolean; created_at: string }
export interface Project {
  id: number; workspace_id: number; name: string; description: string; color: string;
  created_at: string; task_count: number; done_count: number;
}
export interface Task {
  id: number; project_id: number; title: string; description: string; status: TaskStatus;
  priority: Priority; position: number; due_date: string | null; assignee: User | null;
  created_at: string; updated_at: string; comment_count: number;
}
export interface Comment { id: number; body: string; author: User | null; created_at: string }
export interface Stats {
  projects: number; members: number; tasks_total: number; tasks_done: number;
  tasks_overdue: number; my_open_tasks: Task[];
}
export interface Billing {
  plan: Plan; stripe_enabled: boolean;
  limits: { projects: number | null; members: number | null };
  usage: { projects: number; members: number };
}

export const STATUSES: { key: TaskStatus; label: string }[] = [
  { key: "todo", label: "À faire" },
  { key: "in_progress", label: "En cours" },
  { key: "review", label: "En revue" },
  { key: "done", label: "Terminé" },
];

export const PRIORITIES: { key: Priority; label: string }[] = [
  { key: "low", label: "Basse" },
  { key: "medium", label: "Moyenne" },
  { key: "high", label: "Haute" },
  { key: "urgent", label: "Urgente" },
];

export const ROLE_LABELS: Record<Role, string> = { owner: "Propriétaire", admin: "Admin", member: "Membre" };

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

const TOKEN_KEY = "taskflow_token";

export const tokenStore = {
  get: () => { try { return localStorage.getItem(TOKEN_KEY); } catch { return null; } },
  set: (t: string) => { try { localStorage.setItem(TOKEN_KEY, t); } catch { /* ignore */ } },
  clear: () => { try { localStorage.removeItem(TOKEN_KEY); } catch { /* ignore */ } },
};

let onUnauthorized: (() => void) | null = null;
export const setUnauthorizedHandler = (fn: () => void) => { onUnauthorized = fn; };

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = {};
  const token = tokenStore.get();
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers["Content-Type"] = "application/json";

  const res = await fetch(`/api${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && token) onUnauthorized?.();
    let msg = "Une erreur est survenue";
    if (typeof data.detail === "string") msg = data.detail;
    else if (Array.isArray(data.detail)) msg = data.detail.map((d: { msg: string }) => d.msg).join(", ");
    throw new ApiError(res.status, msg);
  }
  return data as T;
}

export const api = {
  get: <T>(p: string) => request<T>("GET", p),
  post: <T>(p: string, b?: unknown) => request<T>("POST", p, b ?? {}),
  patch: <T>(p: string, b: unknown) => request<T>("PATCH", p, b),
  del: (p: string) => request<void>("DELETE", p),
};

export function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((s) => s[0]!.toUpperCase()).join("");
}

export function formatDate(d: string) {
  return new Date(d + (d.length === 10 ? "T00:00:00" : "")).toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
}

export function isOverdue(t: Task) {
  if (!t.due_date || t.status === "done") return false;
  return t.due_date < new Date().toISOString().slice(0, 10);
}
