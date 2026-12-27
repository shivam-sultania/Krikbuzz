// Reconnect burst: node tests/reconnect-burst.mjs [baseUrl] [clients=50]. 50 clients reconnect at once with since = lastSeq-3: does each get its 3 missed balls, then synced, in order?
const B = (process.argv[2] ?? "http://127.0.0.1:8787").replace(/\/$/, "");
const N = Number(process.argv[3] ?? 50);
const hubParam = process.argv[4] ? `&hub=${process.argv[4]}` : "";
const { lastSeq } = await (await fetch(`${B}/api/matches/demo`)).json();
const since = lastSeq - 3;
const results = await Promise.all(Array.from({ length: N }, () => new Promise((resolve) => {
  const ws = new WebSocket(`${B.replace(/^http/, "ws")}/ws?matchId=demo&since=${since}${hubParam}`);
  const got = [];
  ws.onmessage = (e) => { if (e.data !== "pong") { const m = JSON.parse(e.data); got.push(m.type === "ball" ? m.seq : m.type === "synced" ? `synced:${m.hub ?? "room"}:${m.lastSeq}` : m.type); } };
  setTimeout(() => { ws.close(); resolve(got); }, 6000);
})));
// Every ball from since+1 up to the lastSeq the server reports in synced, exactly once and in order, before synced.
const ok = results.filter((g) => {
  const i = g.findIndex((x) => String(x).startsWith("synced"));
  if (i < 0) return false;
  const last = Number(String(g[i]).split(":")[2]);
  return g.slice(0, i).filter((x) => typeof x === "number").join() === Array.from({ length: last - since }, (_, k) => since + 1 + k).join();
});
console.log(`${ok.length}/${N} got their missed balls then synced`);
const bad = results.filter((g) => !ok.includes(g)).slice(0, 3);
for (const g of bad) console.log("  e.g.", g.slice(0, 8).join(", "));
const hubs = {}; for (const g of results) { const s = String(g.find((x) => String(x).startsWith("synced")) ?? "none").split(":")[1] ?? "none"; hubs[s] = (hubs[s] ?? 0) + 1; }
console.log(hubs);
process.exit(ok.length === N ? 0 : 1);
