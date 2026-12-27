// Season overview: champion, final, playoffs, leaders, records and totals.
import Link from "next/link";
import type { SeasonDetail } from "../../../shared/history";
import { Leaders, MatchCard, TeamBadge, formatDate } from "./bits";
import { CardRow, PlayerCard } from "./player-card";

export function SeasonOverview({ d }: { d: SeasonDetail }) {
  const { season, records, totals } = d;
  return (
    <div className="space-y-5">
      <section className="bg-stadium overflow-hidden rounded-2xl p-5 text-white">
        <p className="text-sm text-emerald-100">{d.league.name} {season.label} · {formatDate(season.startDate)} – {formatDate(season.endDate)}</p>
        {season.champion ? (
          <>
            <p className="mt-2 text-sm font-medium uppercase tracking-wide text-emerald-200">Champions</p>
            <p className="text-3xl font-bold">{season.champion.name}</p>
            {season.runnerUp && <p className="mt-1 text-emerald-100">Runners-up: {season.runnerUp.name}</p>}
            {d.final && <p className="mt-2 text-sm">Final: {d.final.resultText}</p>}
          </>
        ) : (
          <>
            <p className="mt-2 text-2xl font-bold">{d.liveMatchId ? "The final is live now" : season.inProgress ? "Season in progress" : "No champion recorded"}</p>
            {d.liveMatchId && (
              <Link href={`/match?id=${d.liveMatchId}`} className="mt-3 inline-flex items-center gap-2 rounded-lg bg-white px-4 py-2 text-sm font-semibold text-emerald-800 hover:bg-emerald-50">
                <span className="size-2 animate-pulse rounded-full bg-red-600" aria-hidden /> Watch the final live
              </Link>
            )}
          </>
        )}
      </section>

      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {[
          ["Matches", totals.matches], ["Runs", totals.runs.toLocaleString()], ["Wickets", totals.wickets],
          ["Sixes", totals.sixes.toLocaleString()], ["Fours", totals.fours.toLocaleString()],
        ].map(([k, v]) => (
          <div key={k} className="rounded-xl border bg-card p-3">
            <dt className="text-xs text-muted-foreground">{k}</dt>
            <dd className="text-xl font-bold tabular-nums">{v}</dd>
          </div>
        ))}
      </dl>

      {(d.leaders.runs[0] || d.leaders.wickets[0] || d.leaders.sixes[0]) && (
        <section aria-labelledby="stars-h">
          <h2 id="stars-h" className="font-display text-3xl font-extrabold uppercase leading-none">Season stars</h2>
          <p className="mt-1 text-sm text-muted-foreground">The leading run scorer, wicket-taker and six-hitter of {d.league.shortName} {season.label}.</p>
          <CardRow>
            {d.leaders.runs[0] && <PlayerCard award="Most runs" player={d.leaders.runs[0]} unit="runs" index={0} />}
            {d.leaders.wickets[0] && <PlayerCard award="Most wickets" player={d.leaders.wickets[0]} unit="wickets" index={1} />}
            {d.leaders.sixes[0] && <PlayerCard award="Most sixes" player={d.leaders.sixes[0]} unit="sixes" frame="silver" index={2} />}
          </CardRow>
        </section>
      )}

      <div className="grid gap-4 md:grid-cols-3">
        <Leaders title="Most runs" lines={d.leaders.runs} />
        <Leaders title="Most wickets" lines={d.leaders.wickets} />
        <Leaders title="Most sixes" lines={d.leaders.sixes} />
      </div>

      <section aria-labelledby="records-h">
        <h2 id="records-h" className="mb-2 text-lg font-semibold">Season records</h2>
        <ul className="grid gap-3 sm:grid-cols-3">
          {records.highestTotal && (
            <li className="rounded-xl border bg-card p-4">
              <p className="text-xs text-muted-foreground">Highest team total</p>
              <p className="mt-1 text-xl font-bold tabular-nums">{records.highestTotal.runs}/{records.highestTotal.wickets}</p>
              <p className="text-sm"><TeamBadge team={records.highestTotal.team} /> vs {records.highestTotal.against.shortName} · <Link className="underline underline-offset-2" href={`/match?id=${records.highestTotal.matchId}`}>scorecard</Link></p>
            </li>
          )}
          {records.highestScore && (
            <li className="rounded-xl border bg-card p-4">
              <p className="text-xs text-muted-foreground">Highest individual score</p>
              <p className="mt-1 text-xl font-bold tabular-nums">{records.highestScore.detail.split(" vs ")[0]}</p>
              <p className="text-sm">{records.highestScore.name} ({records.highestScore.team.shortName}) · <Link className="underline underline-offset-2" href={`/match?id=${records.highestScore.matchId}`}>scorecard</Link></p>
            </li>
          )}
          {records.bestBowling && (
            <li className="rounded-xl border bg-card p-4">
              <p className="text-xs text-muted-foreground">Best bowling</p>
              <p className="mt-1 text-xl font-bold tabular-nums">{records.bestBowling.detail.split(" vs ")[0]}</p>
              <p className="text-sm">{records.bestBowling.name} ({records.bestBowling.team.shortName}) · <Link className="underline underline-offset-2" href={`/match?id=${records.bestBowling.matchId}`}>scorecard</Link></p>
            </li>
          )}
        </ul>
      </section>

      {d.playoffs.length > 0 && (
        <section aria-labelledby="playoffs-h">
          <h2 id="playoffs-h" className="mb-2 text-lg font-semibold">Playoffs</h2>
          <ul className="grid gap-3 sm:grid-cols-2">
            {d.playoffs.map((m) => <li key={m.id}><MatchCard match={m} /></li>)}
          </ul>
        </section>
      )}

      <Notes notes={d.notes} />
    </div>
  );
}

export function Notes({ notes }: { notes: string[] }) {
  return (
    <ul className="space-y-1 text-xs text-muted-foreground">
      {notes.map((n) => <li key={n}>Note: {n}</li>)}
    </ul>
  );
}
