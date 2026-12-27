// Sign-up, login and HS256 JWTs. Password hashing runs inside Postgres (pgcrypto bcrypt) to keep Worker CPU low.
import { db } from "./db";
import type { User } from "../../shared/live";

const TOKEN_TTL_S = 7 * 24 * 3600;
const enc = new TextEncoder();

const b64url = (bytes: ArrayBuffer | Uint8Array) =>
  btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const fromB64url = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

async function hmacKey(secret: string) {
  return crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

export async function signToken(env: Env, user: User): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const head = b64url(enc.encode(JSON.stringify({ alg: "HS256", typ: "JWT" })));
  const body = b64url(enc.encode(JSON.stringify({ sub: user.id, email: user.email, name: user.name, role: user.role, iat: now, exp: now + TOKEN_TTL_S })));
  const sig = await crypto.subtle.sign("HMAC", await hmacKey(env.JWT_SECRET), enc.encode(`${head}.${body}`));
  return `${head}.${body}.${b64url(sig)}`;
}

export async function verifyToken(env: Env, token: string): Promise<User | null> {
  const [head, body, sig] = token.split(".");
  if (!head || !body || !sig) return null;
  try {
    const ok = await crypto.subtle.verify("HMAC", await hmacKey(env.JWT_SECRET), fromB64url(sig), enc.encode(`${head}.${body}`));
    if (!ok) return null;
    const p = JSON.parse(new TextDecoder().decode(fromB64url(body)));
    if (typeof p.exp !== "number" || p.exp < Date.now() / 1000) return null;
    if (p.role !== "fan" && p.role !== "admin") return null;
    return { id: p.sub, email: p.email, name: p.name, role: p.role };
  } catch {
    return null;
  }
}

export async function userFromRequest(env: Env, req: Request): Promise<User | null> {
  const h = req.headers.get("Authorization") ?? "";
  const m = /^Bearer\s+(.+)$/i.exec(h);
  return m ? verifyToken(env, m[1].trim()) : null;
}


type AuthResult = { status: number; body: { token: string; user: User } | { error: string } };

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function signup(env: Env, ctx: ExecutionContext, input: Record<string, unknown>): Promise<AuthResult> {
  const email = typeof input.email === "string" ? input.email.trim().toLowerCase() : "";
  const password = typeof input.password === "string" ? input.password : "";
  const name = typeof input.name === "string" ? input.name.trim() : "";
  if (!EMAIL_RE.test(email)) return { status: 400, body: { error: "A valid email is required" } };
  if (password.length < 6) return { status: 400, body: { error: "Password must be at least 6 characters" } };
  if (!name || name.length > 40) return { status: 400, body: { error: "Name is required (at most 40 characters)" } };

  const admins = (env.ADMIN_EMAILS ?? "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
  const role = admins.includes(email) ? "admin" : "fan";
  const sql = db(env);
  try {
    const rows = await sql<User[]>`
      INSERT INTO users (email, name, password_hash, role)
      VALUES (${email}, ${name}, extensions.crypt(${password}, extensions.gen_salt('bf', 8)), ${role})
      ON CONFLICT (email) DO NOTHING
      RETURNING id, email, name, role`;
    if (!rows.length) return { status: 409, body: { error: "An account with this email already exists" } };
    const user = { ...rows[0] };
    return { status: 201, body: { token: await signToken(env, user), user } };
  } finally {
    ctx.waitUntil(sql.end());
  }
}

export async function login(env: Env, ctx: ExecutionContext, input: Record<string, unknown>): Promise<AuthResult> {
  const email = typeof input.email === "string" ? input.email.trim().toLowerCase() : "";
  const password = typeof input.password === "string" ? input.password : "";
  if (!email || !password) return { status: 400, body: { error: "Email and password are required" } };
  const sql = db(env);
  try {
    const rows = await sql<User[]>`
      SELECT id, email, name, role FROM users
      WHERE email = ${email} AND password_hash = extensions.crypt(${password}, password_hash)`;
    if (!rows.length) return { status: 401, body: { error: "Wrong email or password" } };
    const user = { ...rows[0] };
    return { status: 200, body: { token: await signToken(env, user), user } };
  } finally {
    ctx.waitUntil(sql.end());
  }
}
