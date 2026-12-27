"use client";
// Home page hero: the live match on a floodlit pitch, scoreboard digits updated ball by ball over the WebSocket.
import Link from "next/link";
import type { Ball } from "../../../shared/live";
import { useMatchFeed } from "@/lib/use-match-feed";
import { Stumps } from "../brand";
import { BallChip } from "../match/ball-chip";

export function LiveHero({ matchId }: { matchId: string }) {
  const { match, balls, loadError, retry } = useMatchFeed(matchId, { side: false });

  if (loadError) {
    return (
      <div role="alert" className="rounded-2xl border border-red-300 bg-red-50 p-5 text-sm dark:border-red-800 dark:bg-red-950">
        Couldn&apos;t load the live match: {loadError}{" "}
        <button type="button" onClick={retry} className="font-semibold underline underline-offset-2">Try again</button>
      </div>
    );
  }
  if (!match) return <div className="bg-stadium h-72 animate-pulse rounded-3xl" aria-label="Loading the live match" />;

  const g = match.game;
  const last = balls.at(-1);
  // Scores come from the live balls; the HTTP snapshot is only a fallback before the first ball arrives.
  const firstLast = balls.filter((b) => b.innings === 1).at(-1);
  const current = last ? { team: last.battingTeam, score: last.score } : match.innings.at(-1);
  const first = last?.innings === 2 ? (firstLast ? { team: firstLast.battingTeam, score: firstLast.score } : match.innings[0]) : null;
  const need = last?.target != null ? last.target - last.score.runs : null;
  const ballsLeft = last ? 120 - last.score.legalBalls : 0;
  const recent = last ? balls.filter((b) => b.game === last.game && b.innings === last.innings).slice(-6) : [];

  return (
    <section aria-labelledby="live-hero-title" className="bg-stadium animate-rise relative overflow-hidden rounded-3xl text-white shadow-[0_24px_60px_-30px_oklch(0.2_0.05_165/0.8)]">
      <Stumps className="pointer-events-none absolute -bottom-4 right-6 h-44 text-white/[0.07] sm:right-16 sm:h-56" />
      {last && <Burst ball={last} />}

      <div className="relative grid gap-6 p-5 sm:p-8 md:grid-cols-[1fr_auto] md:items-end">
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-2 text-xs text-emerald-100/90">
            <span className="animate-glow inline-flex items-center gap-1.5 rounded-full bg-leather px-2.5 py-1 font-bold uppercase tracking-widest text-white">
              <span className="size-1.5 animate-pulse rounded-full bg-white" aria-hidden /> Live
            </span>
            <span className="font-medium">{g.title} replay</span>
            <span aria-hidden>·</span>
            <span>{g.city ?? g.venue}</span>
          </p>
          <h1 id="live-hero-title" className="mt-3 text-4xl sm:text-5xl">
            {g.teams[0]} <span className="text-gold">v</span> {g.teams[1]}
          </h1>

          {current ? (
            <div className="mt-5 flex flex-wrap items-end gap-x-8 gap-y-4" aria-live="polite">
              <div>
                <p className="text-xs font-semibold uppercase tracking-widest text-emerald-100/80">{current.team}</p>
                <p className="font-score mt-1 text-7xl sm:text-8xl">
                  <span key={`${current.score.runs}-${current.score.wickets}`} className="animate-bump">
                    {current.score.runs}<span className="text-emerald-200/70">/</span>{current.score.wickets}
                  </span>
                </p>
              </div>
              <dl className="flex gap-2 pb-2">
                <Stat label="Overs" value={current.score.overs} />
                <Stat label="Run rate" value={current.score.runRate.toFixed(2)} />
                {first && need !== null && need > 0 && <Stat label="Need" value={`${need}`} sub={`off ${ballsLeft}`} accent />}
              </dl>
            </div>
          ) : (
            <p className="mt-4 text-emerald-50">{g.toss}. First ball coming up…</p>
          )}

          {first && (
            <p className="mt-2 text-sm text-emerald-100/90">
              {first.team} made {first.score.runs}/{first.score.wickets} ({first.score.overs} ov)
            </p>
          )}

          {recent.length > 0 && (
            <div className="mt-5 flex flex-wrap items-center gap-1.5" aria-label="Last six balls">
              <span className="mr-1 text-[11px] font-semibold uppercase tracking-widest text-emerald-100/70">Recent</span>
              {recent.map((b, i) => <BallChip key={b.seq} ball={b} fresh={i === recent.length - 1} />)}
            </div>
          )}
        </div>

        <div className="flex flex-wrap gap-2 md:flex-col">
          <Link href={`/match?id=${matchId}`} className="rounded-full bg-white px-5 py-2.5 text-center text-sm font-bold text-night shadow transition hover:-translate-y-0.5 hover:bg-gold">
            Watch live →
          </Link>
          <Link href={`/match?id=${matchId}&tab=predict`} className="rounded-full border border-white/40 px-5 py-2.5 text-center text-sm font-semibold text-white transition hover:-translate-y-0.5 hover:bg-white/10">
            Predict the next over
          </Link>
        </div>
      </div>
    </section>
  );
}

function Stat({ label, value, sub, accent }: { label: string; value: string; sub?: string; accent?: boolean }) {
  return (
    <div className={`rounded-xl border px-3 py-2 backdrop-blur-sm ${accent ? "border-gold/50 bg-gold/15" : "border-white/10 bg-black/20"}`}>
      <dt className="text-[10px] font-semibold uppercase tracking-widest text-emerald-100/70">{label}</dt>
      <dd className="font-score text-3xl">
        {value}
        {sub && <span className="ml-1 text-sm font-semibold text-emerald-100/80">{sub}</span>}
      </dd>
    </div>
  );
}

const BURSTS: Partial<Record<Ball["event"], { text: string; className: string }>> = {
  four: { text: "Four!", className: "text-sky-300" },
  six: { text: "Six!", className: "text-gold" },
  wicket: { text: "Out!", className: "text-red-400" },
};

/** A big one-off "FOUR!/SIX!/OUT!" stamp over the panel, replayed for each new ball that earns one. */
export function Burst({ ball }: { ball: Ball }) {
  const b = BURSTS[ball.event];
  if (!b) return null;
  return (
    <div key={ball.seq} aria-hidden className="pointer-events-none absolute inset-0 z-10 grid place-items-center">
      <span className={`animate-burst font-display text-8xl font-black uppercase italic leading-none drop-shadow-[0_6px_0_rgba(0,0,0,0.35)] sm:text-9xl ${b.className}`}>
        {b.text}
      </span>
    </div>
  );
}
