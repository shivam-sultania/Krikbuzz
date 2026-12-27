// Finds Creative Commons player photos (Cricsheet id -> ESPNcricinfo id -> Wikidata -> Wikimedia Commons): npx tsx scripts/player-photos.ts
// Run again after import-cricsheet.ts, which recreates the players table.
import "dotenv/config";
import { readFileSync } from "node:fs";
import postgres from "postgres";

const UA = "krikbuzz-live/0.1 (personal non-commercial project)";
const sql = postgres(process.env.DATABASE_URL_DIRECT!, { max: 1, onnotice: () => {} });

/** Splits a CSV line (people.csv has no quoted commas in the columns we read, but handle quotes anyway). */
function splitCsv(line: string) {
  const out: string[] = [];
  let cur = "", quoted = false;
  for (const ch of line) {
    if (ch === '"') quoted = !quoted;
    else if (ch === "," && !quoted) { out.push(cur); cur = ""; }
    else cur += ch;
  }
  out.push(cur);
  return out;
}

const chunks = <T,>(xs: T[], n: number) => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n));
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** fetch that waits and retries when the server rate-limits (429). */
async function politeFetch(url: string, init?: RequestInit): Promise<Response> {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, init);
    if (res.status !== 429 || attempt === 5) return res;
    await sleep(Number(res.headers.get("retry-after")) * 1000 || 5000 * (attempt + 1));
  }
}
const stripHtml = (s: string) => s.replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim();

async function main() {
  const players = await sql<{ id: string }[]>`SELECT id FROM players`;
  const wanted = new Set(players.map((p) => p.id));

  // Cricsheet id -> cricinfo ids.
  const [header, ...lines] = readFileSync("data/cricsheet/people.csv", "utf8").split(/\r?\n/).filter(Boolean);
  const cols = splitCsv(header);
  const keyCols = ["key_cricinfo", "key_cricinfo_2", "key_cricinfo_3"].map((c) => cols.indexOf(c));
  const byCricinfo = new Map<string, string>();
  for (const line of lines) {
    const row = splitCsv(line);
    if (!wanted.has(row[0])) continue;
    for (const k of keyCols) if (row[k]) byCricinfo.set(row[k], row[0]);
  }
  console.log(`${wanted.size} players, ${byCricinfo.size} cricinfo ids`);

  // Cricinfo id -> Commons file name (Wikidata P2697 = ESPNcricinfo player ID, P18 = image).
  const fileOf = new Map<string, string>(); // player id -> file name
  for (const batch of chunks([...byCricinfo.keys()], 300)) {
    const values = batch.map((id) => `"${id}"`).join(" ");
    const query = `SELECT ?id ?img WHERE { VALUES ?id { ${values} } ?p wdt:P2697 ?id . ?p wdt:P18 ?img }`;
    const res = await politeFetch("https://query.wikidata.org/sparql", {
      method: "POST",
      headers: { "User-Agent": UA, Accept: "application/sparql-results+json", "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ query }),
    });
    if (!res.ok) throw new Error(`Wikidata ${res.status}`);
    const json = (await res.json()) as { results: { bindings: { id: { value: string }; img: { value: string } }[] } };
    for (const b of json.results.bindings) {
      const pid = byCricinfo.get(b.id.value);
      if (pid && !fileOf.has(pid)) fileOf.set(pid, decodeURIComponent(b.img.value.split("/Special:FilePath/")[1]));
    }
    await sleep(500);
  }
  console.log(`${fileOf.size} players have a Wikidata image`);

  // File name -> thumbnail, author and licence from the Commons API.
  const info = new Map<string, { url: string; credit: string; page: string }>();
  for (const batch of chunks([...new Set(fileOf.values())], 50)) {
    const q = new URLSearchParams({
      action: "query", format: "json", formatversion: "2", prop: "imageinfo",
      iiprop: "url|extmetadata", iiurlwidth: "360", iiextmetadatafilter: "Artist|LicenseShortName",
      titles: batch.map((f) => `File:${f}`).join("|"),
    });
    const res = await politeFetch(`https://commons.wikimedia.org/w/api.php?${q}`, { headers: { "User-Agent": UA } });
    if (!res.ok) throw new Error(`Commons ${res.status}`);
    const json = (await res.json()) as {
      query: { normalized?: { from: string; to: string }[]; pages: { title: string; imageinfo?: { thumburl: string; descriptionurl: string; extmetadata?: Record<string, { value: string }> }[] }[] };
    };
    const from = new Map((json.query.normalized ?? []).map((n) => [n.to, n.from]));
    for (const p of json.query.pages) {
      const ii = p.imageinfo?.[0];
      if (!ii) continue;
      const artist = stripHtml(ii.extmetadata?.Artist?.value ?? "Unknown author");
      const licence = stripHtml(ii.extmetadata?.LicenseShortName?.value ?? "");
      const name = (from.get(p.title) ?? p.title).replace(/^File:/, "").replace(/_/g, " ");
      info.set(name, { url: ii.thumburl, credit: `${artist.slice(0, 80)}${licence ? `, ${licence}` : ""}`, page: ii.descriptionurl });
    }
    await sleep(1500);
  }

  const rows = [...fileOf].flatMap(([id, file]) => {
    const i = info.get(file.replace(/_/g, " "));
    return i ? [{ id, photo_url: i.url, photo_credit: i.credit, photo_page: i.page }] : [];
  });
  await sql`UPDATE players SET photo_url = NULL, photo_credit = NULL, photo_page = NULL`;
  for (const batch of chunks(rows, 500)) {
    await sql`
      UPDATE players p SET photo_url = v.photo_url, photo_credit = v.photo_credit, photo_page = v.photo_page
      FROM (SELECT * FROM jsonb_to_recordset(${sql.json(batch)}) AS x(id text, photo_url text, photo_credit text, photo_page text)) v
      WHERE p.id = v.id`;
  }
  console.log(`saved ${rows.length} photos`);
  await sql.end();
}

main().catch(async (e) => { console.error(e); await sql.end(); process.exit(1); });
