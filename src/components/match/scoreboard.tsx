"use client";
// Live scoreboard: score, run rates, target, current batters and bowler; announces each ball to screen readers.
import type { Ball, MatchState } from "../../../shared/live";
import { statsFrom } from "../../../shared/stats";
import { Stumps } from "../brand";
import { Burst } from "../home/live-hero";

export function Scoreboard({ match, balls }: { match: MatchState; balls: Ball[] }) {
  const last = balls.at(-1);
  const innings = last?.innings ?? 1;
  const current = balls.filter((b) => b.innings === innings);
  const firstInnings = innings === 2 ? balls.filter((b) => b.innings === 1).at(-1) : undefined;
  const { batting, bowling } = statsFrom(current);

  const g = match.game;
  if (!last) {
    return (
      <section aria-label="Scoreboard" className="rounded-2xl border bg-card p-5">
        <p className="text-sm text-muted-foreground">{g.title} · {g.venue}</p>
        <h2 className="mt-1 text-xl font-bold">{g.teams.join(" vs ")}</h2>
        <p className="mt-2 text-sm">{g.toss}. First ball coming up…</p>
      </section>
    );
  }

  const atCrease = [last.batter, last.nonStriker]
    .map((n) => batting.find((p) => p.name === n))
    .filter((p): p is NonNullable<typeof p> => !!p && !p.out);
  const bowler = bowling.find((p) => p.name === last.bowler);
  const need = last.target !== null ? last.target - last.score.runs : null;
  const ballsLeft = 120 - last.score.legalBalls;

  return (
    <section aria-label="Scoreboard" className="overflow-hidden rounded-3xl border bg-card shadow-sm">
      <div className="bg-stadium relative overflow-hidden p-4 text-white sm:p-6">
        <Stumps className="pointer-events-none absolute -bottom-3 right-4 h-32 text-white/[0.07]" />
        <Burst ball={last} />
        <div className="relative flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-100/90">
          <span className="font-medium">{g.title} · {g.city ?? g.venue}</span>
          <span className="animate-glow inline-flex items-center gap-1.5 rounded-full bg-leather px-2.5 py-1 font-bold uppercase tracking-widest text-white">
            <span className="size-1.5 animate-pulse rounded-full bg-white" aria-hidden /> Live
          </span>
        </div>
        <div className="relative mt-3 flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-emerald-100/80">{last.battingTeam}</p>
            <p className="font-score mt-1 text-6xl sm:text-7xl">
              <span key={`${last.score.runs}-${last.score.wickets}`} className="animate-bump">
                {last.score.runs}<span className="text-emerald-200/70">/</span>{last.score.wickets}
              </span>
              <span className="ml-3 font-sans text-lg font-medium text-emerald-100 sm:text-xl">({last.score.overs} ov)</span>
            </p>
          </div>
          <dl className="relative grid grid-cols-2 gap-x-5 gap-y-1 text-sm tabular-nums">
            <dt className="text-emerald-100">Run rate</dt>
            <dd className="text-right font-semibold">{last.score.runRate.toFixed(2)}</dd>
            {last.requiredRunRate !== null && (
              <>
                <dt className="text-emerald-100">Required</dt>
                <dd className="text-right font-semibold">{last.requiredRunRate.toFixed(2)}</dd>
              </>
            )}
          </dl>
        </div>
        {firstInnings && (
          <p className="relative mt-2 text-sm text-emerald-50">
            {firstInnings.battingTeam} {firstInnings.score.runs}/{firstInnings.score.wickets} ({firstInnings.score.overs} ov)
            {need !== null && need > 0 && ballsLeft > 0 && (
              <> · <strong>{last.battingTeam} need {need} from {ballsLeft} ball{ballsLeft === 1 ? "" : "s"}</strong></>
            )}
          </p>
        )}
        {!firstInnings && <p className="relative mt-2 text-sm text-emerald-50">{g.toss}</p>}
      </div>

      <div className="grid gap-4 p-4 text-sm sm:grid-cols-2 sm:p-5">
        <table className="w-full tabular-nums">
          <caption className="sr-only">Batters at the crease</caption>
          <thead>
            <tr className="text-xs text-muted-foreground">
              <th scope="col" className="text-left font-medium">Batter</th>
              <th scope="col" className="text-right font-medium">R</th>
              <th scope="col" className="text-right font-medium">B</th>
              <th scope="col" className="text-right font-medium">4s</th>
              <th scope="col" className="text-right font-medium">6s</th>
            </tr>
          </thead>
          <tbody>
            {atCrease.map((p) => (
              <tr key={p.name}>
                <th scope="row" className="py-0.5 text-left font-medium">
                  {p.name}{p.name === last.batter && <span className="text-emerald-600" aria-label=" (on strike)">*</span>}
                </th>
                <td className="text-right font-semibold">{p.runs}</td>
                <td className="text-right text-muted-foreground">{p.balls}</td>
                <td className="text-right text-muted-foreground">{p.fours}</td>
                <td className="text-right text-muted-foreground">{p.sixes}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {bowler && (
          <table className="w-full tabular-nums">
            <caption className="sr-only">Current bowler</caption>
            <thead>
              <tr className="text-xs text-muted-foreground">
                <th scope="col" className="text-left font-medium">Bowler</th>
                <th scope="col" className="text-right font-medium">O</th>
                <th scope="col" className="text-right font-medium">R</th>
                <th scope="col" className="text-right font-medium">W</th>
                <th scope="col" className="text-right font-medium">Econ</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <th scope="row" className="py-0.5 text-left font-medium">{bowler.name}</th>
                <td className="text-right text-muted-foreground">{bowler.overs}</td>
                <td className="text-right text-muted-foreground">{bowler.runs}</td>
                <td className="text-right font-semibold">{bowler.wickets}</td>
                <td className="text-right text-muted-foreground">{bowler.economy.toFixed(1)}</td>
              </tr>
            </tbody>
          </table>
        )}
      </div>

      <p className="border-t px-4 py-3 text-sm sm:px-5" aria-live="polite" aria-atomic="true">
        <span className="mr-2 font-mono text-xs text-muted-foreground">{last.label}</span>
        {last.commentary}
        {last.aiCommentary && <span className="ml-2 align-middle text-[10px] font-bold uppercase tracking-widest text-gold" title="AI commentary, written from this ball's data">✦ AI</span>}
      </p>
    </section>
  );
}
