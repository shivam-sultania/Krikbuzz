"use client";
// A finished match: Summary, Scorecard, Overs (ball by ball) and Charts.
import Link from "next/link";
import { cn } from "cn";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import type { HistoricalMatch, PlayerLine, TeamRef } from "../../../shared/history";
import { useApi } from "@/lib/use-api";
import { OverList } from "../match/over-list";
import { Tabs } from "../tabs";
import { TeamBadge, formatDate } from "./bits";
import { MatchCharts } from "./match-charts";
import { CardRow, PlayerCard, type CardFrame } from "./player-card";
import { InningsScorecard } from "./scorecard";
import { LoadError, Loading } from "./states";

type Star = { award: string; player: PlayerLine; unit: string; frame: CardFrame };

/** Player of the match, plus the match's top scorer and best bowler when they're someone else. */
function matchStars(d: HistoricalMatch): Star[] {
  const main = d.innings.filter((i) => !i.superOver);
  const other = (t: TeamRef) => (t.id === d.match.team1.id ? d.match.team2 : d.match.team1);
  const bat = main.flatMap((i) => i.batting.map((b) => ({ ...b, team: i.team })));
  const bowl = main.flatMap((i) => i.bowling.map((w) => ({ ...w, team: other(i.team) })));
  const batLine = (b: (typeof bat)[number]): PlayerLine => ({
    playerId: b.playerId, name: b.name, team: b.team, value: b.runs, photo: d.photos[b.playerId] ?? null,
    detail: [`${b.balls} balls`, b.dismissal === "not out" ? "not out" : null, `${b.fours} fours`, `${b.sixes} sixes`, `SR ${b.strikeRate}`].filter(Boolean).join(" · "),
  });
  const bowlLine = (w: (typeof bowl)[number]): PlayerLine => ({
    playerId: w.playerId, name: w.name, team: w.team, value: w.wickets, photo: d.photos[w.playerId] ?? null,
    detail: [`${w.overs} overs`, `${w.runs} runs`, `econ ${w.economy}`, w.dots ? `${w.dots} dots` : null].filter(Boolean).join(" · "),
  });

  const stars: Star[] = [];
  for (const name of d.match.playerOfMatch) {
    const b = bat.find((x) => x.name === name), w = bowl.find((x) => x.name === name);
    const bowlingStar = w && w.wickets >= 2 && (!b || b.runs < 30);
    if (bowlingStar) stars.push({ award: "Player of the match", player: bowlLine(w), unit: "wickets", frame: "gold" });
    else if (b) stars.push({ award: "Player of the match", player: batLine(b), unit: "runs", frame: "gold" });
    else if (w) stars.push({ award: "Player of the match", player: bowlLine(w), unit: "wickets", frame: "gold" });
  }
  const taken = new Set(stars.map((x) => x.player.playerId));
  const top = [...bat].sort((a, b) => b.runs - a.runs || a.balls - b.balls)[0];
  if (top && top.runs > 0 && !taken.has(top.playerId)) stars.push({ award: "Top score", player: batLine(top), unit: "runs", frame: "silver" });
  const best = [...bowl].sort((a, b) => b.wickets - a.wickets || a.runs - b.runs)[0];
  if (best && best.wickets > 0 && !taken.has(best.playerId)) stars.push({ award: "Best bowling", player: bowlLine(best), unit: "wickets", frame: "silver" });
  return stars;
}

function Summary({ d }: { d: HistoricalMatch }) {
  const main = d.innings.filter((i) => !i.superOver);
  const stars = matchStars(d);
  return (
    <div className="space-y-5">
    {stars.length > 0 && (
      <section aria-labelledby="stars-h">
        <h2 id="stars-h" className="font-display text-3xl font-extrabold uppercase leading-none">Match stars</h2>
        <CardRow>{stars.map((x, i) => <PlayerCard key={x.award} {...x} index={i} />)}</CardRow>
      </section>
    )}
    <div className="grid gap-4 md:grid-cols-2">
      {main.map((inn) => {
        const bat = [...inn.batting].sort((a, b) => b.runs - a.runs || a.balls - b.balls).slice(0, 3);
        const bowl = [...inn.bowling].sort((a, b) => b.wickets - a.wickets || a.runs - b.runs).slice(0, 3);
        return (
          <section key={inn.inningsNo} className="rounded-xl border bg-card p-4" aria-label={`${inn.team.name} innings summary`}>
            <h3 className="flex items-baseline justify-between font-semibold">
              <span>{inn.team.name}</span>
              <span className="tabular-nums">{inn.runs}/{inn.wickets} <span className="text-sm font-normal text-muted-foreground">({inn.overs})</span></span>
            </h3>
            <p className="mt-3 text-xs font-medium text-muted-foreground">Top batters</p>
            <ul className="mt-1 space-y-1 text-sm">
              {bat.map((b) => (
                <li key={b.playerId} className="flex justify-between gap-2"><span>{b.name}</span><span className="tabular-nums"><strong>{b.runs}</strong>{b.dismissal === "not out" && "*"} <span className="text-muted-foreground">({b.balls})</span></span></li>
              ))}
            </ul>
            <p className="mt-3 text-xs font-medium text-muted-foreground">Top bowlers</p>
            <ul className="mt-1 space-y-1 text-sm">
              {bowl.map((w) => (
                <li key={w.playerId} className="flex justify-between gap-2"><span>{w.name}</span><span className="tabular-nums"><strong>{w.wickets}/{w.runs}</strong> <span className="text-muted-foreground">({w.overs})</span></span></li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
    </div>
  );
}

function OversTab({ d }: { d: HistoricalMatch }) {
  const innings = [...new Set(d.balls.map((b) => b.innings))];
  const [inn, setInn] = useState(innings[0] ?? 1);
  const label = (n: number) => {
    const c = d.innings.find((i) => i.inningsNo === n);
    return c ? `${c.team.shortName}${c.superOver ? " (super over)" : ""}` : `Innings ${n}`;
  };
  return (
    <div className="space-y-3">
      <div role="radiogroup" aria-label="Innings" className="flex flex-wrap gap-2">
        {innings.map((n) => (
          <button
            key={n} type="button" role="radio" aria-checked={inn === n} onClick={() => setInn(n)}
            className={cn("rounded-lg border px-3 py-1.5 text-sm font-semibold focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/60", inn === n ? "border-emerald-600 bg-emerald-600 text-white" : "hover:bg-muted")}
          >
            {label(n)}
          </button>
        ))}
      </div>
      <p className="text-sm text-muted-foreground">Tap a ball to see what happened.</p>
      <OverList balls={d.balls.filter((b) => b.innings === inn)} oldestFirst finished />
    </div>
  );
}

export function HistoricalMatchView({ id }: { id: string }) {
  const tab = useSearchParams().get("tab");
  const { data: d, error, retry } = useApi<HistoricalMatch>(`/api/history/matches/${id}`);
  if (error) return <LoadError message={error} onRetry={retry} />;
  if (!d) return <Loading label="Loading match" rows={4} />;
  const m = d.match;

  return (
    <div className="space-y-5">
      <nav aria-label="Breadcrumb" className="text-sm text-muted-foreground">
        <Link href="/leagues" className="hover:text-foreground hover:underline">Leagues</Link> /{" "}
        <Link href={`/league?season=${m.seasonId}`} className="hover:text-foreground hover:underline">{m.leagueName} {m.seasonLabel}</Link>
      </nav>

      <section className="overflow-hidden rounded-2xl border bg-card">
        <div className="bg-stadium p-5 text-white">
          <p className="text-xs text-emerald-100">
            {[m.stage ?? (m.matchNumber ? `Match ${m.matchNumber}` : null), m.venue, formatDate(m.date)].filter(Boolean).join(" · ")}
          </p>
          <div className="mt-3 space-y-2">
            {[m.team1, m.team2].map((t) => {
              const inns = m.innings.filter((i) => i.team.id === t.id && !i.superOver);
              return (
                <p key={t.id} className={cn("flex items-center justify-between gap-3 text-lg", m.winnerId && m.winnerId !== t.id && "opacity-75")}>
                  <span className="flex min-w-0 items-center gap-2 font-semibold">
                    <TeamBadge team={t} className="bg-white/15 text-white" />
                    <span className="truncate">{t.name}</span>
                  </span>
                  <span className="shrink-0 font-bold tabular-nums">
                    {inns.map((i) => `${i.runs}/${i.wickets}`).join(" & ") || "–"}
                    {inns[0] && <span className="ml-1 text-sm font-normal text-emerald-100">({inns[0].overs})</span>}
                  </span>
                </p>
              );
            })}
          </div>
          <p className="mt-3 font-medium">{m.resultText}</p>
        </div>
        <dl className="grid gap-x-6 gap-y-1 p-4 text-sm sm:grid-cols-2">
          {m.toss && <><dt className="sr-only">Toss</dt><dd>{m.toss}</dd></>}
          {m.playerOfMatch.length > 0 && <><dt className="sr-only">Player of the match</dt><dd>Player of the match: <strong>{m.playerOfMatch.join(", ")}</strong></dd></>}
        </dl>
      </section>

      <Tabs
        label="Match sections"
        initial={tab}
        onChange={(t) => window.history.replaceState(null, "", `/match?id=${id}&tab=${t}`)}
        tabs={[
          { id: "summary", label: "Summary", panel: <Summary d={d} /> },
          { id: "scorecard", label: "Scorecard", panel: <div className="space-y-8">{d.innings.map((i) => <InningsScorecard key={i.inningsNo} inn={i} />)}</div> },
          { id: "overs", label: "Overs", panel: <OversTab d={d} /> },
          { id: "charts", label: "Charts", panel: <MatchCharts balls={d.balls} oversLimit={d.innings[0] && d.balls.length ? Math.max(...d.balls.filter((b) => b.innings <= 2).map((b) => b.over + 1)) : 20} /> },
        ]}
      />
    </div>
  );
}
