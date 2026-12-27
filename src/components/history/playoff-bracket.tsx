"use client";
// Playoff bracket: each team is traced to its previous playoff match, so IPL-style second chances draw correctly.
import Link from "next/link";
import { cn } from "cn";
import type { MatchSummary, StandingGroup, TeamRef } from "../../../shared/history";
import { TeamBadge, formatDate } from "./bits";

const BOX_W = 250;
const HEAD = 26;
const ROW = 30;
const BOX_H = HEAD + ROW * 2 + 4;
const COL_GAP = 56;
const ROW_GAP = 20;

interface Slot { team: TeamRef; score: string | null; from: { id: string; won: boolean } | null; seed: string | null }
interface BracketNode {
  id: string; stage: string; date: string | null; slots: [Slot, Slot]; winnerId: number | null; resultText: string | null;
  href: string; live: boolean; depth: number; x: number; y: number;
}

const ordinal = (n: number) => {
  const s = ["th", "st", "nd", "rd"], v = n % 100;
  return n + (s[(v - 20) % 10] ?? s[v] ?? s[0]);
};

function seedOf(team: TeamRef, standings: StandingGroup[]): string | null {
  const group = [...standings].reverse().find((g) => g.rows.some((r) => r.team.id === team.id));
  if (!group) return null;
  const n = group.rows.findIndex((r) => r.team.id === team.id) + 1;
  // World Cup style: B2 = 2nd in Group B; super-stage groups are numbered, so S1-2 = 2nd in super-stage group 1.
  if (standings.length === 1) return ordinal(n);
  return /^[A-Z]$/.test(group.key) ? `${group.key}${n}` : /^\d+$/.test(group.key) ? `S${group.key}-${n}` : ordinal(n);
}

export function buildBracket(matches: MatchSummary[], standings: StandingGroup[], liveMatchId: string | null): BracketNode[] {
  const games = matches.filter((m) => m.isPlayoff).map((m) => ({
    id: m.id, stage: m.stage ?? "Playoff", date: m.date as string | null, teams: [m.team1, m.team2] as [TeamRef, TeamRef],
    winnerId: m.winnerId, resultText: m.resultText as string | null, href: `/match?id=${m.id}`, live: false, innings: m.innings,
  }));
  // A season whose final is being replayed live: the two teams still unbeaten in the playoffs meet in it.
  if (liveMatchId && !games.some((g) => g.stage === "Final")) {
    const last = new Map<number, { won: boolean; team: TeamRef }>();
    for (const g of games) for (const t of g.teams) last.set(t.id, { won: g.winnerId === t.id, team: t });
    const finalists = [...last.values()].filter((x) => x.won).map((x) => x.team);
    if (finalists.length === 2) {
      games.push({ id: liveMatchId, stage: "Final", date: null, teams: [finalists[0], finalists[1]], winnerId: null, resultText: null, href: `/match?id=${liveMatchId}`, live: true, innings: [] });
    }
  }

  const nodes: BracketNode[] = games.map((g, i) => {
    const slots = g.teams.map((team) => {
      const prev = games.slice(0, i).findLast((p) => p.teams.some((t) => t.id === team.id));
      const inn = g.innings.find((x) => x.team.id === team.id && !x.superOver);
      return {
        team,
        score: inn ? `${inn.runs}/${inn.wickets}` : null,
        from: prev ? { id: prev.id, won: prev.winnerId === team.id } : null,
        seed: prev ? null : seedOf(team, standings),
      };
    }) as [Slot, Slot];
    return { id: g.id, stage: g.stage, date: g.date, slots, winnerId: g.winnerId, resultText: g.resultText, href: g.href, live: g.live, depth: 0, x: 0, y: 0 };
  });
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const feeders = (n: BracketNode) => n.slots.flatMap((s) => (s.from ? [byId.get(s.from.id)!] : []));
  for (const n of nodes) n.depth = Math.max(-1, ...feeders(n).map((f) => f.depth)) + 1;

  // Order the first column by walking back from the last matches, so paired matches sit next to each other.
  const fed = new Set(nodes.flatMap((n) => n.slots.flatMap((s) => (s.from ? [s.from.id] : []))));
  const roots = nodes.filter((n) => !fed.has(n.id)).sort((a, b) => b.depth - a.depth || (a.stage === "Final" ? -1 : b.stage === "Final" ? 1 : 0));
  const firstColumn: BracketNode[] = [];
  const seen = new Set<string>();
  const walk = (n: BracketNode) => {
    if (seen.has(n.id)) return;
    seen.add(n.id);
    for (const f of feeders(n)) walk(f);
    if (n.depth === 0) firstColumn.push(n);
  };
  roots.forEach(walk);
  firstColumn.forEach((n, i) => { n.y = i * (BOX_H + ROW_GAP); });

  const maxDepth = Math.max(0, ...nodes.map((n) => n.depth));
  for (let d = 1; d <= maxDepth; d++) {
    const column = nodes.filter((n) => n.depth === d);
    for (const n of column) {
      const ys = feeders(n).map((f) => f.y);
      n.y = ys.reduce((a, b) => a + b, 0) / ys.length;
    }
    column.sort((a, b) => a.y - b.y);
    for (let i = 1; i < column.length; i++) column[i].y = Math.max(column[i].y, column[i - 1].y + BOX_H + ROW_GAP);
  }
  for (const n of nodes) n.x = n.depth * (BOX_W + COL_GAP);
  return nodes;
}

export function PlayoffBracket({ nodes }: { nodes: BracketNode[] }) {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const width = Math.max(...nodes.map((n) => n.x)) + BOX_W;
  const height = Math.max(...nodes.map((n) => n.y)) + BOX_H;
  const hasSecondChance = nodes.some((n) => n.slots.some((s) => s.from && !s.from.won));
  const grouped = nodes.some((n) => n.slots.some((s) => s.seed && !/^\d+(st|nd|rd|th)$/.test(s.seed)));

  return (
    <div className="space-y-2">
      <div className="-mx-4 overflow-x-auto px-4 pb-2 sm:mx-0 sm:px-0">
        <div className="relative" style={{ width, height }}>
          <svg className="absolute inset-0 text-zinc-400 dark:text-zinc-500" width={width} height={height} aria-hidden>
            {nodes.flatMap((n) =>
              n.slots.map((s, k) => {
                if (!s.from) return null;
                const f = byId.get(s.from.id)!;
                const x1 = f.x + BOX_W, y1 = f.y + HEAD + ROW, x2 = n.x, y2 = n.y + HEAD + k * ROW + ROW / 2, xm = n.x - COL_GAP / 2;
                return (
                  <path
                    key={`${n.id}-${k}`}
                    d={`M ${x1} ${y1} H ${xm} V ${y2} H ${x2}`}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={2}
                    // Winner lines draw in; dashed second-chance lines fade in (a dash pattern can't also animate the draw).
                    className={s.from.won ? "animate-draw" : "animate-fade"}
                    strokeDasharray={s.from.won ? undefined : "5 4"}
                    style={{ "--len": Math.abs(x2 - x1) + Math.abs(y2 - y1) + 2, "--delay": `${n.depth * 220}ms` } as React.CSSProperties}
                  />
                );
              }),
            )}
          </svg>
          {nodes.map((n) => <BracketBox key={n.id} n={n} />)}
        </div>
      </div>
      <p className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1.5"><svg width="24" height="6" aria-hidden><line x1="0" y1="3" x2="24" y2="3" stroke="currentColor" strokeWidth="2" /></svg> Winner goes through</span>
        {hasSecondChance && (
          <span className="inline-flex items-center gap-1.5"><svg width="24" height="6" aria-hidden><line x1="0" y1="3" x2="24" y2="3" stroke="currentColor" strokeWidth="2" strokeDasharray="5 4" /></svg> Loser gets a second chance</span>
        )}
        <span>Labels next to teams show where they finished before the playoffs{grouped ? " (B2 = 2nd in Group B, S1-2 = 2nd in super-stage group 1)" : ""}.</span>
      </p>
    </div>
  );
}

function BracketBox({ n }: { n: BracketNode }) {
  const delay = { "--i": n.depth * 3.5 } as React.CSSProperties;
  const [a, b] = n.slots;
  const label = `${n.stage}: ${a.team.name} vs ${b.team.name}. ${n.live ? "Live now" : n.resultText ?? ""}`;
  return (
    <Link
      href={n.href}
      aria-label={label}
      className={cn(
        "animate-rise card-lift absolute flex flex-col rounded-xl border bg-card px-2.5 shadow-sm hover:border-pitch focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/60",
        n.stage === "Final" && "border-gold/70 shadow-[0_8px_24px_-12px_oklch(0.82_0.14_85/0.7)]",
        n.live && "animate-glow border-leather/50",
      )}
      style={{ left: n.x, top: n.y, width: BOX_W, height: BOX_H, ...delay }}
    >
      <span className="flex items-center justify-between gap-2 text-xs" style={{ height: HEAD }}>
        <span className={cn("font-semibold uppercase tracking-wide", n.stage === "Final" && "text-amber-700")}>{n.stage === "Final" && <span aria-hidden>🏆 </span>}{n.stage}</span>
        {n.live ? (
          <span className="inline-flex items-center gap-1 font-semibold uppercase text-red-600">
            <span className="size-1.5 animate-pulse rounded-full bg-red-600" aria-hidden /> Live
          </span>
        ) : n.date ? <span className="text-muted-foreground">{formatDate(n.date)}</span> : null}
      </span>
      {n.slots.map((s) => (
        <span
          key={s.team.id}
          className={cn("flex items-center gap-2 text-sm", n.winnerId !== null && (n.winnerId === s.team.id ? "font-semibold" : "text-muted-foreground"))}
          style={{ height: ROW }}
        >
          <TeamBadge team={s.team} />
          {s.seed && <span className="shrink-0 text-xs font-normal text-muted-foreground" title="Position before the playoffs">{s.seed}</span>}
          <span className="min-w-0 flex-1 truncate">{s.team.name}</span>
          {s.score && <span className="shrink-0 tabular-nums">{s.score}</span>}
          {n.winnerId === s.team.id && <span className="sr-only">(won)</span>}
        </span>
      ))}
    </Link>
  );
}
