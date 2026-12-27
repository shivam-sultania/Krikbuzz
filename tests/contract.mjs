// Contract tests for the competition API, run against a live server: node tests/contract.mjs [baseUrl]
// Defaults to the local Worker. Admin checks use ADMIN_EMAIL / ADMIN_PASSWORD (default: the README's test admin).
const BASE = (process.argv[2] ?? "http://127.0.0.1:8787").replace(/\/$/, "");
const WS_BASE = BASE.replace(/^http/, "ws");
const ADMIN = { email: process.env.ADMIN_EMAIL ?? "admin@krikbuzz.dev", password: process.env.ADMIN_PASSWORD ?? "admin123" };

let passed = 0, failed = 0;
async function check(name, fn) {
  try {
    await fn();
    passed++;
    console.log(`  ✓ ${name}`);
  } catch (err) {
    failed++;
    console.log(`  ✗ ${name}\n      ${err.message}`);
  }
}
function assert(cond, msg) { if (!cond) throw new Error(msg); }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function api(path, { method = "GET", token, body } = {}) {
  const res = await fetch(BASE + path, {
    method,
    headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  let json = null;
  try { json = await res.json(); } catch { /* not JSON */ }
  return { status: res.status, json };
}

/** Opens a WebSocket and collects parsed messages until `until(messages)` is true or the timeout passes. */
function collect(url, until, timeoutMs = 10_000) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const msgs = [];
    const done = () => { clearTimeout(t); ws.close(); resolve(msgs); };
    const t = setTimeout(done, timeoutMs);
    ws.onmessage = (e) => {
      if (e.data === "pong") return;
      msgs.push(JSON.parse(e.data));
      if (until(msgs)) done();
    };
    ws.onerror = () => { clearTimeout(t); reject(new Error(`WebSocket failed: ${url}`)); };
  });
}

console.log(`Contract tests against ${BASE}\n`);
const email = `contract-${Date.now()}@test.dev`;
let fan, admin;

console.log("Health and auth");
await check("GET /api/health → {status:'ok'}", async () => {
  const r = await api("/api/health");
  assert(r.status === 200 && r.json?.status === "ok", `got ${r.status} ${JSON.stringify(r.json)}`);
});
await check("POST /api/auth/signup → {token, user} with role fan", async () => {
  const r = await api("/api/auth/signup", { method: "POST", body: { email, password: "secret123", name: "Contract Fan" } });
  assert(r.status === 200 || r.status === 201, `status ${r.status} ${JSON.stringify(r.json)}`);
  assert(typeof r.json.token === "string" && r.json.user?.email === email, "missing token or user");
  assert(r.json.user.role === "fan", `role ${r.json.user.role}`);
  fan = r.json.token;
});
await check("POST /api/auth/login → {token, user}", async () => {
  const r = await api("/api/auth/login", { method: "POST", body: { email, password: "secret123" } });
  assert(r.status === 200 && typeof r.json.token === "string" && r.json.user?.email === email, `status ${r.status}`);
});
await check("login with a wrong password → 401", async () => {
  const r = await api("/api/auth/login", { method: "POST", body: { email, password: "wrong-password" } });
  assert(r.status === 401, `status ${r.status}`);
});
await check("admin can log in", async () => {
  const r = await api("/api/auth/login", { method: "POST", body: ADMIN });
  assert(r.status === 200 && r.json.user.role === "admin", `status ${r.status} role ${r.json?.user?.role}`);
  admin = r.json.token;
});

console.log("\nMatches and balls");
let lastSeq = 0;
await check("GET /api/matches lists the live demo match", async () => {
  const r = await api("/api/matches");
  assert(r.status === 200 && Array.isArray(r.json.matches), `status ${r.status}`);
  const demo = r.json.matches.find((m) => m.id === "demo");
  assert(demo, "no match with id demo");
  lastSeq = demo.lastSeq;
});
await check("GET /api/matches/demo/balls?since=N → only balls after N, increasing seq", async () => {
  const since = Math.max(0, lastSeq - 20);
  const r = await api(`/api/matches/demo/balls?since=${since}`);
  assert(r.status === 200 && Array.isArray(r.json.balls), `status ${r.status}`);
  assert(r.json.balls.length > 0, "no balls returned");
  assert(r.json.balls.every((b) => b.type === "ball" && Number.isInteger(b.seq) && b.seq > since), "a ball is not after since");
  assert(r.json.balls.every((b, i, a) => i === 0 || b.seq === a[i - 1].seq + 1), "seq not consecutive");
});
await check("a new ball at least every 3 seconds", async () => {
  const a = (await api("/api/matches/demo")).json.lastSeq;
  await sleep(3200);
  const b = (await api("/api/matches/demo")).json.lastSeq;
  assert(b > a, `lastSeq stayed at ${a}`);
});

console.log("\nWebSocket");
await check("live balls arrive as {type:'ball'} with increasing integer seq", async () => {
  const msgs = await collect(`${WS_BASE}/ws?matchId=demo`, (m) => m.filter((x) => x.type === "ball").length >= 2, 9000);
  const balls = msgs.filter((m) => m.type === "ball");
  assert(balls.length >= 2, `only ${balls.length} balls in 9 s`);
  assert(balls.every((b, i) => Number.isInteger(b.seq) && (i === 0 || b.seq > balls[i - 1].seq)), "seq not increasing");
});
await check("reconnect with since: every missed ball, in order, before live ones", async () => {
  const now = (await api("/api/matches/demo")).json.lastSeq;
  const since = now - 8;
  const msgs = await collect(`${WS_BASE}/ws?matchId=demo&since=${since}`, (m) => {
    const i = m.findIndex((x) => x.type === "synced");
    return i >= 0 && m.slice(i + 1).some((x) => x.type === "ball");
  }, 10_000);
  const syncedAt = msgs.findIndex((m) => m.type === "synced");
  assert(syncedAt > 0, "no synced message after the missed balls");
  const missed = msgs.slice(0, syncedAt).filter((m) => m.type === "ball").map((b) => b.seq);
  const expected = Array.from({ length: msgs[syncedAt].lastSeq - since }, (_, i) => since + 1 + i);
  assert(JSON.stringify(missed) === JSON.stringify(expected), `missed ${missed} ≠ expected ${expected}`);
  const live = msgs.slice(syncedAt + 1).filter((m) => m.type === "ball");
  assert(live.length && live[0].seq > missed.at(-1), "live ball not after the missed ones");
});

console.log("\nPredictions and leaderboard");
await check("prediction without a token → 401", async () => {
  const r = await api("/api/matches/demo/predictions", { method: "POST", body: { innings: 1, over: 0, bucket: "0-5" } });
  assert(r.status === 401, `status ${r.status}`);
});
await check("invalid bucket → 400", async () => {
  const r = await api("/api/matches/demo/predictions", { method: "POST", token: fan, body: { innings: 1, over: 0, bucket: "20+" } });
  assert(r.status === 400, `status ${r.status}`);
});
await check("predict the open over → 201, a second prediction for it → 409", async () => {
  const { nextOver } = (await api("/api/matches/demo")).json;
  assert(nextOver, "no open over");
  const body = { innings: nextOver.innings, over: nextOver.over, bucket: "6-10" };
  const first = await api("/api/matches/demo/predictions", { method: "POST", token: fan, body });
  assert(first.status === 201, `first: ${first.status} ${JSON.stringify(first.json)}`);
  const again = await api("/api/matches/demo/predictions", { method: "POST", token: fan, body: { ...body, bucket: "0-5" } });
  assert(again.status === 409, `second: ${again.status}`);
});
await check("an over that has started is locked → 409", async () => {
  const balls = (await api(`/api/matches/demo/balls?since=${(await api("/api/matches/demo")).json.lastSeq - 1}`)).json.balls;
  const cur = balls.at(-1);
  const r = await api("/api/matches/demo/predictions", { method: "POST", token: fan, body: { innings: cur.innings, over: cur.over, bucket: "0-5" } });
  assert(r.status === 409, `status ${r.status}`);
});
await check("GET /api/matches/demo/leaderboard → {leaderboard: [...]}", async () => {
  const r = await api("/api/matches/demo/leaderboard");
  assert(r.status === 200 && Array.isArray(r.json.leaderboard), `status ${r.status}`);
});

console.log("\nChat");
await check("POST /api/matches/demo/chat {text} → 201", async () => {
  const r = await api("/api/matches/demo/chat", { method: "POST", token: fan, body: { text: "Great over, contract test says hi" } });
  assert(r.status === 201 && r.json.text, `status ${r.status} ${JSON.stringify(r.json)}`);
});
await check("abusive message → 422", async () => {
  await sleep(1000);
  const r = await api("/api/matches/demo/chat", { method: "POST", token: fan, body: { text: "you are an idiot" } });
  assert(r.status === 422, `status ${r.status}`);
});
await check("more than 5 messages in 10 seconds → 429", async () => {
  await sleep(10_500);
  // Sent together, so all six fall inside the 10-second window however long moderation takes.
  const codes = (await Promise.all(Array.from({ length: 6 }, (_, i) => api("/api/matches/demo/chat", { method: "POST", token: fan, body: { text: `msg ${i}` } })))).map((r) => r.status);
  assert(codes.filter((c) => c === 201).length === 5 && codes.filter((c) => c === 429).length === 1, `statuses ${codes}`);
});

console.log("\nAsk");
await check("POST /api/matches/demo/ask {question} → {answer}", async () => {
  const r = await api("/api/matches/demo/ask", { method: "POST", token: fan, body: { question: "Who is the top scorer?" } });
  assert(r.status === 200 && typeof r.json.answer === "string" && r.json.answer.length > 0, `status ${r.status}`);
});

console.log("\nSimulate (admin only)");
await check("fan → 403", async () => {
  const r = await api("/api/matches/demo/simulate", { method: "POST", token: fan, body: { count: 1 } });
  assert(r.status === 403, `status ${r.status}`);
});
await check("admin → 200 with balls", async () => {
  const r = await api("/api/matches/demo/simulate", { method: "POST", token: admin, body: { count: 1 } });
  assert(r.status === 200 && r.json.balls?.length === 1 && r.json.balls[0].type === "ball", `status ${r.status}`);
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
