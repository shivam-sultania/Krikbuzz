// Realtime load test: N WebSocket clients on the demo match; checks every ball reaches every client within 1 second.
// node tests/load.mjs [baseUrl] [clients=50] [seconds=30]
// Latency is measured from the ball's server timestamp, so it is exact locally and approximate (clock skew) on a live link;
// "spread" (first to last client for the same ball) needs no clock sync.
const BASE = (process.argv[2] ?? "http://127.0.0.1:8787").replace(/\/$/, "").replace(/^http/, "ws");
const CLIENTS = Number(process.argv[3] ?? 50);
const SECONDS = Number(process.argv[4] ?? 30);

const received = new Map(); // seq -> { ts, times: Map<client, receivedAt> }
const hubs = new Map();
let open = 0, errors = 0;

await Promise.all(Array.from({ length: CLIENTS }, (_, c) => new Promise((resolve) => {
  const ws = new WebSocket(`${BASE}/ws?matchId=demo`);
  ws.onopen = () => { open++; resolve(); };
  ws.onerror = () => { errors++; resolve(); };
  ws.onmessage = (e) => {
    const at = Date.now();
    if (e.data === "pong") return;
    const m = JSON.parse(e.data);
    if (m.type === "synced" && m.hub) hubs.set(m.hub, (hubs.get(m.hub) ?? 0) + 1);
    if (m.type !== "ball") return;
    const r = received.get(m.seq) ?? { ts: m.ts, times: new Map() };
    r.times.set(c, at);
    received.set(m.seq, r);
  };
  setTimeout(() => setTimeout(() => ws.close(), SECONDS * 1000), 0);
})));

console.log(`${open}/${CLIENTS} clients connected${errors ? `, ${errors} errors` : ""}`);
console.log(`listening for ${SECONDS} s…`);
await new Promise((r) => setTimeout(r, SECONDS * 1000 + 500));

// Ignore the first and last ball (clients may still be connecting or closing).
const seqs = [...received.keys()].sort((a, b) => a - b).slice(1, -1);
const latencies = [], spreads = [];
let missing = 0;
for (const s of seqs) {
  const { ts, times } = received.get(s);
  missing += open - times.size;
  const t = [...times.values()];
  latencies.push(...t.map((x) => x - ts));
  spreads.push(Math.max(...t) - Math.min(...t));
}
const pct = (a, p) => a.length ? [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * p))] : NaN;
if (hubs.size) console.log(`hubs: ${[...hubs].map(([h, n]) => `${h}=${n}`).join(", ")}`);
console.log(`balls: ${seqs.length} · deliveries: ${latencies.length} · missing: ${missing}`);
console.log(`latency from server ms: p50 ${pct(latencies, 0.5)} · p95 ${pct(latencies, 0.95)} · max ${Math.max(...latencies)}`);
console.log(`spread across clients ms: p50 ${pct(spreads, 0.5)} · max ${Math.max(...spreads)}`);
const ok = seqs.length > 0 && missing === 0 && Math.max(...latencies) < 1000;
console.log(ok ? "PASS: every ball reached every client within 1 s" : "FAIL");
process.exit(ok ? 0 : 1);
