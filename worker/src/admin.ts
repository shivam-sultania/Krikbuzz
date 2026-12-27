// Admin: current user from the database (so role changes apply at once), user list, and role changes with safeguards.
import type { User } from "../../shared/live";
import type { AdminUser } from "../../shared/admin";
import { userFromRequest } from "./auth";
import { db } from "./db";

type Sql = ReturnType<typeof db>;

/** The signed-in user with their role as stored now (the token's role may be up to 7 days old). Null if signed out or deleted. */
export async function freshUser(env: Env, ctx: ExecutionContext, req: Request): Promise<User | null> {
  const claimed = await userFromRequest(env, req);
  if (!claimed) return null;
  const sql = db(env);
  try {
    const [u] = await sql<User[]>`SELECT id, email, name, role FROM users WHERE id = ${claimed.id}`;
    return u ? { ...u } : null;
  } finally {
    ctx.waitUntil(sql.end());
  }
}

export async function listUsers(sql: Sql, q: string, page: number): Promise<{ users: AdminUser[]; total: number; admins: number; page: number; pageSize: number }> {
  const pageSize = 50;
  const like = `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
  const where = q ? sql`WHERE email ILIKE ${like} OR name ILIKE ${like}` : sql``;
  const [users, [counts]] = await Promise.all([
    sql<AdminUser[]>`
      SELECT id, email, name, role, created_at AS "createdAt" FROM users ${where}
      ORDER BY (role = 'admin') DESC, created_at DESC LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}`,
    sql<{ total: number; admins: number }[]>`
      SELECT (SELECT COUNT(*) FROM users ${where})::int AS total, (SELECT COUNT(*) FROM users WHERE role = 'admin')::int AS admins`,
  ]);
  return { users: users.map((u) => ({ ...u, createdAt: new Date(u.createdAt).toISOString() })), ...counts, page, pageSize };
}

export async function setRole(sql: Sql, actor: User, id: string, role: unknown): Promise<{ status: number; body: object }> {
  if (role !== "fan" && role !== "admin") return { status: 400, body: { error: "role must be fan or admin" } };
  if (!/^[0-9a-f-]{36}$/i.test(id)) return { status: 404, body: { error: "User not found" } };
  if (id === actor.id) return { status: 400, body: { error: "You can't change your own role (ask another admin)" } };
  // One statement, so two admins demoting each other at the same moment can't leave zero admins.
  const [u] = await sql<AdminUser[]>`
    UPDATE users SET role = ${role} WHERE id = ${id}
      AND (${role} = 'admin' OR (SELECT COUNT(*) FROM users WHERE role = 'admin' AND id <> ${id}) >= 1)
    RETURNING id, email, name, role, created_at AS "createdAt"`;
  if (u) return { status: 200, body: { user: { ...u, createdAt: new Date(u.createdAt).toISOString() } } };
  const [exists] = await sql`SELECT 1 FROM users WHERE id = ${id}`;
  return exists ? { status: 409, body: { error: "There must always be at least one admin" } } : { status: 404, body: { error: "User not found" } };
}
