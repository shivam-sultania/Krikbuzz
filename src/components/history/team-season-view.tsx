"use client";
// One team's season: record and finish, form, team records, every match (league stage and playoffs), and the squad.
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { cn } from "cn";
import type { MatchSummary, PlayerLine, SeasonDetail, TeamInnings, TeamSeason, TeamWin } from "../../../shared/history";
import { useApi } from "@/lib/use-api";
import { teamColor } from "@/lib/team-colors";
import { Stumps } from "../brand";
import { TeamBadge, formatDate } from "./bits";
import { CardRow, PlayerCard, PlayerMiniCard } from "./player-card";
import { LoadError, Loading } from "./states";

export function TeamSeasonView() {
  const params = useSearchParams();
  const router = useRouter();
  const seasonId = params.get("season") ?? "";
  const teamId = params.get("id") ?? "";
  const res = useApi<TeamSeason>(seasonId && /^\d+$/.test(teamId) ? `/api/seasons/${seasonId}/teams/${teamId}` : null);
  const season = useApi<SeasonDetail>(seasonId ? `/api/seasons/${seasonId}` : null);
  const otherTeams = season.data
    ? [...new Map(season.data.standings.flatMap((g) => g.rows.map((r) => [r.team.id, r.team] as const))).values()].sort((a, b) => a.name.localeCompare(b.name))
    : [];

  if (!seasonId || !/^\d+$/.test(teamId)) return <LoadError message="This link is missing the season or team." onRetry={() => router.push("/leagues")} />;
  if (res.error) return <LoadError message={res.error} onRetry={res.retry} />;
  if (!res.data) return <Loading label="Loading team" rows={5} />;

  const t = res.data;
  const leaguePart = t.matches.filter((m) => !m.isPlayoff);
  const playoffs = t.matches.filter((m) => m.isPlayoff);

  return (
    <div className="space-y-6">
      {/* Banner in the team's colour over the night pitch. */}
      <div className="bg-stadium animate-rise relative flex flex-wrap items-end justify-between gap-4 overflow-hidden rounded-3xl p-5 text-white sm:p-7">
        <span className="absolute inset-0" style={{ background: `linear-gradient(115deg, ${teamColor(t.team.name)} 0%, color-mix(in oklab, ${teamColor(t.team.name)} 45%, transparent) 40%, transparent 75%)` }} aria-hidden />
        <Stumps className="pointer-events-none absolute -bottom-4 right-1/3 h-32 text-white/[0.07]" />
        <div className="relative">
          <nav aria-label="Breadcrumb" className="text-sm text-white/80">
            <Link href="/leagues" className="hover:text-white hover:underline">Leagues</Link> /{" "}
            <Link href={`/seasons?league=${t.league.id}`} className="hover:text-white hover:underline">{t.league.shortName}</Link> /{" "}
            <Link href={`/league?season=${t.season.id}`} className="hover:text-white hover:underline">{t.season.label}</Link>
          </nav>
          <h1 className="mt-1 text-4xl sm:text-5xl">{t.team.name}</h1>
          <p className="mt-2 flex flex-wrap items-center gap-2 text-white/85">
            <span className="rounded-md bg-white/15 px-1.5 py-0.5 text-xs font-bold tracking-wide">{t.team.shortName}</span>
            {t.league.name} {t.season.label}
            {t.finish && <FinishPill finish={t.finish} />}
          </p>
        </div>
        {otherTeams.length > 1 && (
          <label className="relative flex items-center gap-2 text-sm">
            <span className="text-white/80">Team</span>
            <select
              value={t.team.id}
              onChange={(e) => router.push(`/team?season=${seasonId}&id=${e.target.value}`)}
              className="rounded-full border border-white/20 bg-white/10 px-3 py-1.5 text-sm font-semibold text-white backdrop-blur focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-white/50 [&>option]:text-foreground"
            >
              {otherTeams.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
            </select>
          </label>
        )}
      </div>

      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Played" value={String(t.played)} sub={`${t.won} won · ${t.lost} lost${t.noResult ? ` · ${t.noResult} no result` : ""}`} />
        <Stat label="Win rate" value={t.played - t.noResult ? `${Math.round((t.won / (t.played - t.noResult)) * 100)}%` : "–"} />
        <Stat label={t.standing?.group ?? "League stage"} value={t.standing ? `${ordinal(t.standing.position)}` : "–"} sub={t.standing ? `of ${t.standing.teams} · ${t.standing.points} pts` : undefined} />
        <Stat label="Net run rate" value={t.standing?.nrr == null ? "–" : `${t.standing.nrr > 0 ? "+" : ""}${t.standing.nrr.toFixed(3)}`} sub="league stage" />
      </dl>

      <section aria-labelledby="form-heading">
        <h2 id="form-heading" className="mb-2 font-semibold">Form, match by match</h2>
        <ol className="flex flex-wrap gap-1" aria-label="Results in order">
          {t.matches.map((m) => {
            const r = resultOf(m, t.team.id);
            return (
              <li key={m.id}>
                <Link
                  href={`/match?id=${m.id}`}
                  title={`${formatDate(m.date)} vs ${opponent(m, t.team.id).shortName}: ${m.resultText}`}
                  aria-label={`${formatDate(m.date)} vs ${opponent(m, t.team.id).name}: ${m.resultText}`}
                  className={cn("grid size-7 place-items-center rounded text-xs font-bold", chip(r), m.isPlayoff && "ring-2 ring-amber-400 ring-offset-1 ring-offset-background")}
                >
                  {r}
                </Link>
              </li>
            );
          })}
        </ol>
        {playoffs.length > 0 && <p className="mt-1.5 text-xs text-muted-foreground">Ringed results are playoff matches.</p>}
      </section>

      {(t.records.topScorer || t.records.topWicketTaker || t.records.mostSixes) && (
        <section aria-labelledby="key-heading">
          <h2 id="key-heading" className="font-semibold">Key players</h2>
          <CardRow>
            {t.records.topScorer && <PlayerCard award="Most runs" player={t.records.topScorer} unit="runs" frame="team" index={0} />}
            {t.records.topWicketTaker && <PlayerCard award="Most wickets" player={t.records.topWicketTaker} unit="wickets" frame="team" index={1} />}
            {t.records.mostSixes && <PlayerCard award="Most sixes" player={t.records.mostSixes} unit="sixes" frame="team" index={2} />}
          </CardRow>
        </section>
      )}

      <section aria-labelledby="records-heading">
        <h2 id="records-heading" className="mb-2 font-semibold">Season records</h2>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
          <InningsRecord label="Highest total" r={t.records.highestTotal} />
          <InningsRecord label="Lowest completed total" r={t.records.lowestTotal} />
          <WinRecord label="Biggest win (runs)" r={t.records.biggestWinByRuns} unit="runs" />
          <WinRecord label="Biggest win (wickets)" r={t.records.biggestWinByWickets} unit="wickets" />
          <PlayerRecord label="Best innings" p={t.records.bestInnings} matchId={t.records.bestInnings?.matchId} />
          <PlayerRecord label="Best bowling" p={t.records.bestBowling} matchId={t.records.bestBowling?.matchId} />
        </div>
      </section>

      <section aria-labelledby="matches-heading" className="space-y-4">
        <h2 id="matches-heading" className="font-semibold">All matches</h2>
        {playoffs.length > 0 && <MatchRows title="Playoffs" matches={playoffs} teamId={t.team.id} />}
        <MatchRows title={t.standing?.group && t.standing.group !== "League stage" ? "Group stages" : "League stage"} matches={leaguePart} teamId={t.team.id} />
      </section>

      <section aria-labelledby="squad-heading">
        <h2 id="squad-heading" className="mb-2 font-semibold">Squad ({t.squad.length} players used)</h2>
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-[repeat(auto-fill,minmax(10rem,1fr))]">
          {t.squad.map((p, i) => (
            <li key={p.playerId}>
              <PlayerMiniCard
                name={p.name}
                team={t.team}
                photo={p.photo}
                index={i}
                stats={[{ label: "Mat", value: p.matches }, { label: "Runs", value: p.runs }, { label: "Wkts", value: p.wickets }]}
              />
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function ordinal(n: number) {
  const s = ["th", "st", "nd", "rd"], v = n % 100;
  return n + (s[(v - 20) % 10] ?? s[v] ?? s[0]);
}
const opponent = (m: MatchSummary, teamId: number) => (m.team1.id === teamId ? m.team2 : m.team1);
const resultOf = (m: MatchSummary, teamId: number) => (m.winnerId === null ? "N" : m.winnerId === teamId ? "W" : "L");
const chip = (r: string) => (r === "W" ? "bg-emerald-600 text-white" : r === "L" ? "bg-red-600 text-white" : "bg-muted text-muted-foreground");

function FinishPill({ finish }: { finish: string }) {
  const top = finish === "Champions";
  return (
    <span className={cn("rounded-full px-2.5 py-0.5 text-xs font-bold", top ? "bg-gold text-amber-950" : "bg-white/20 text-white")}>
      {top && <span aria-hidden>🏆 </span>}{finish}
    </span>
  );
}

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-xl border bg-card p-4">
      <dt className="truncate text-sm text-muted-foreground">{label}</dt>
      <dd className="font-score mt-1 text-4xl">{value}</dd>
      {sub && <dd className="mt-0.5 text-xs text-muted-foreground">{sub}</dd>}
    </div>
  );
}

function RecordCard({ label, children, href }: { label: string; children: React.ReactNode; href?: string }) {
  const inner = (
    <>
      <p className="text-xs text-muted-foreground">{label}</p>
      <div className="mt-1">{children}</div>
    </>
  );
  return href ? (
    <Link href={href} className="block rounded-xl border bg-card p-3 transition sm:p-4 hover:border-emerald-600 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/60">{inner}</Link>
  ) : (
    <div className="rounded-xl border bg-card p-3 sm:p-4">{inner}</div>
  );
}

function InningsRecord({ label, r }: { label: string; r: TeamInnings | null }) {
  return (
    <RecordCard label={label} href={r ? `/match?id=${r.matchId}` : undefined}>
      {r ? (
        <p><span className="text-lg font-bold tabular-nums">{r.runs}/{r.wickets}</span> <span className="text-sm text-muted-foreground">({r.overs} ov) vs {r.against.shortName}</span></p>
      ) : <p className="text-sm text-muted-foreground">None</p>}
    </RecordCard>
  );
}

function WinRecord({ label, r, unit }: { label: string; r: TeamWin | null; unit: string }) {
  return (
    <RecordCard label={label} href={r ? `/match?id=${r.matchId}` : undefined}>
      {r ? (
        <p><span className="text-lg font-bold tabular-nums">{r.margin} {unit}</span> <span className="text-sm text-muted-foreground">vs {r.against.shortName}</span></p>
      ) : <p className="text-sm text-muted-foreground">None</p>}
    </RecordCard>
  );
}

function PlayerRecord({ label, p, unit, matchId }: { label: string; p: PlayerLine | null; unit?: string; matchId?: string }) {
  return (
    <RecordCard label={label} href={matchId ? `/match?id=${matchId}` : undefined}>
      {p ? (
        <>
          <p className="font-semibold">{p.name}</p>
          <p className="text-sm text-muted-foreground">{unit ? `${p.value} ${unit} · ` : ""}{p.detail}</p>
        </>
      ) : <p className="text-sm text-muted-foreground">None</p>}
    </RecordCard>
  );
}

function MatchRows({ title, matches, teamId }: { title: string; matches: MatchSummary[]; teamId: number }) {
  if (!matches.length) return null;
  const scoreOf = (m: MatchSummary, id: number) => {
    const i = m.innings.find((x) => x.team.id === id && !x.superOver);
    return i ? `${i.runs}/${i.wickets} (${i.overs})` : "–";
  };
  return (
    <div>
      <h3 className="mb-2 text-sm font-semibold text-muted-foreground">{title}</h3>
      <ol className="divide-y rounded-xl border bg-card">
        {matches.map((m) => {
          const opp = opponent(m, teamId);
          const r = resultOf(m, teamId);
          return (
            <li key={m.id}>
              <Link href={`/match?id=${m.id}`} className="flex items-center gap-3 px-3 py-2.5 hover:bg-muted focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/60">
                <span className={cn("grid size-7 shrink-0 place-items-center rounded text-xs font-bold", chip(r))} aria-label={r === "W" ? "Won" : r === "L" ? "Lost" : "No result"}>{r}</span>
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5">
                    <span className="flex items-center gap-1.5 text-sm">
                      vs <TeamBadge team={opp} />
                      {(m.stage || m.group) && <span className="text-xs text-muted-foreground">{m.stage ?? `Group ${m.group}`}</span>}
                    </span>
                    <span className="text-xs text-muted-foreground">{formatDate(m.date)}</span>
                  </span>
                  <span className="mt-0.5 block text-xs tabular-nums">
                    {scoreOf(m, teamId)} <span className="text-muted-foreground">v</span> {scoreOf(m, opp.id)}
                  </span>
                  <span className="mt-0.5 block truncate text-xs text-muted-foreground">{m.resultText}</span>
                </span>
              </Link>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
