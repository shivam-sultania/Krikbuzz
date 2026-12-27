// Per-request Postgres client (Supabase transaction pooler); close it with ctx.waitUntil(sql.end()).
import postgres from "postgres";

export function db(env: Env) {
  // max_pipeline 1: the transaction pooler hangs when several queries are sent down one connection at once.
  return postgres(env.DATABASE_URL, { prepare: false, max: 1, max_pipeline: 1, fetch_types: false, connect_timeout: 10 });
}
