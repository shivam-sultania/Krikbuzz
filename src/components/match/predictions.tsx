"use client";
// Pre-over predictions: pick the runs range for the next over while the current one is bowled, follow it live, see results.
import Link from "next/link";
import { cn } from "cn";
import { useCallback, useEffect, useState } from "react";
import type { Ball, Bucket, LeaderboardEntry, MatchState, OverSummary } from "../../../shared/live";
import { BUCKETS } from "../../../shared/live";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";

interface MyPick { game: number; innings: number; over: number; bucket: Bucket; points: number | null }
type Over = { game: number; innings: number; over: number };

const keyOf = (o: Over) => `${o.game}-${o.innings}-${o.over}`;
const bucketOf = (runs: number): Bucket => (runs <= 5 ? "0-5" : runs <= 10 ? "6-10" : "11+");
const pointsFor = (pick: Bucket, actual: Bucket) => {
  const diff = Math.abs(BUCKETS.indexOf(pick) - BUCKETS.indexOf(actual));
  return diff === 0 ? 10 : diff === 1 ? 3 : 0;
};

export function Predictions({ match, balls, lastOver, leaderboard }: {
  match: MatchState; balls: Ball[]; lastOver: OverSummary | null; leaderboard: LeaderboardEntry[];
}) {
  const { user, token } = useAuth();
  const [picks, setPicks] = useState<MyPick[]>([]);
  const [pending, setPending] = useState<(Over & { bucket: Bucket }) | null>(null);
  const [error, setError] = useState<string | null>(null);

  const last = balls.at(-1);
  const rawNext = match.nextOver;
  // Belt and braces: if a ball of the open over has already arrived, treat it as locked until the server names the next one.
  const nextStarted = !!(rawNext && last && last.game === rawNext.game && last.innings === rawNext.innings && last.over >= rawNext.over);
  const next = nextStarted ? null : rawNext;
  const nextKey = next ? keyOf(next) : null;

  // Another account's picks must never show: start over when the signed-in user changes.
  const [pickOwner, setPickOwner] = useState(token);
  if (pickOwner !== token) {
    setPickOwner(token);
    setPicks([]);
  }

  const loadPicks = useCallback(async () => {
    if (!token) return;
    try {
      const r = await api<{ predictions: MyPick[] }>(`/api/matches/${match.id}/predictions`, { token });
      const server = new Set(r.predictions.map(keyOf));
      // Keep picks saved since this request started; a slow response mustn't hide them.
      setPicks((prev) => [...r.predictions, ...prev.filter((p) => p.points === null && !server.has(keyOf(p)))]);
    } catch { /* keep the picks we have */ }
  }, [match.id, token]);

  // Reload my picks when an over is scored or a new game starts; an old error message goes with the over.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- syncing with the server after an over ends
    loadPicks();
    setError(null);
  }, [loadPicks, lastOver?.over, lastOver?.innings, match.game.number]);

  const pickFor = (o: Over | null | undefined) => (o ? picks.find((p) => keyOf(p) === keyOf(o)) : undefined);
  const mine = pickFor(next) ?? (pending && nextKey === keyOf(pending) ? { ...pending, points: null } : undefined);

  async function predict(bucket: Bucket) {
    if (!next || !token || pending) return;
    const target = { ...next, bucket };
    setPending(target);
    setError(null);
    try {
      await api(`/api/matches/${match.id}/predictions`, { token, body: { innings: target.innings, over: target.over, bucket } });
      setPicks((p) => [...p.filter((x) => keyOf(x) !== keyOf(target)), { ...target, points: null }]);
    } catch (e) {
      const text = e instanceof ApiError ? e.message : "Couldn't save your prediction. Try again.";
      if (e instanceof ApiError && e.status === 409 && /already/i.test(text)) loadPicks();
      else setError(e instanceof ApiError && e.status === 409 ? `Too late: over ${target.over + 1} had already started.` : text);
    } finally {
      setPending(null);
    }
  }

  // The over being bowled now (if it isn't finished), with runs so far.
  const lastOverBalls = last ? balls.filter((b) => b.game === last.game && b.innings === last.innings && b.over === last.over) : [];
  const lastOverDone = !!last && (lastOverBalls.filter((b) => b.legal).length >= 6 || (lastOver?.game === last.game && lastOver.innings === last.innings && lastOver.over === last.over));
  const inPlay = last && !lastOverDone ? last : undefined;
  const inPlayBalls = inPlay ? lastOverBalls : [];
  const inPlayRuns = inPlayBalls.reduce((n, b) => n + b.runs.total, 0);
  const inPlayLegal = inPlayBalls.filter((b) => b.legal).length;
  const inPlayPick = pickFor(inPlay);

  // How long the window stays open: until the open over's first ball.
  const nextGame = !!next && next.game !== (last?.game ?? match.game.number);
  const closes = !next
    ? null
    : nextGame
      ? "Open until the next replay starts"
      : inPlay && inPlay.innings === next.innings && next.over === inPlay.over + 1
      ? `Open until over ${next.over + 1} starts · about ${Math.max(6 - inPlayLegal, 1)} ball${6 - inPlayLegal === 1 ? "" : "s"} to go`
      : next.innings === 2 && next.over === 0
        ? "Open until the chase starts"
        : `Open until over ${next.over + 1} starts`;

  const lastPick = lastOver ? pickFor(lastOver) : undefined;
  const scored = picks.filter((p) => p.points !== null).slice(-5).reverse();
  const battingTeam = !next
    ? undefined
    : last && last.innings === next.innings
      ? last.battingTeam
      : last && next.innings === 2
        ? last.bowlingTeam
        : match.innings[next.innings - 1]?.team;

  return (
    <div className="space-y-5">
      <section aria-labelledby="predict-heading" className="rounded-xl border bg-card p-4">
        <div className="flex items-start justify-between gap-3">
          <h3 id="predict-heading" className="font-semibold">
            {next ? `How many runs in over ${next.over + 1}?` : "Predictions"}
          </h3>
          {next && (
            <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold", mine ? "bg-emerald-600 text-white" : "bg-emerald-600/10 text-emerald-800 dark:text-emerald-300")}>
              {mine ? "Locked in" : "Open"}
            </span>
          )}
        </div>
        <p className="mt-1 text-sm text-muted-foreground">
          {next
            ? `${nextGame ? "First over of the next replay · " : ""}Innings ${next.innings}${battingTeam ? ` · ${battingTeam} batting` : ""}. 10 points for the right range, 3 if you're one range off.`
            : nextStarted
              ? "That over has started. The next one opens now…"
              : "No more overs to predict in this game. The next game's first over opens shortly."}
        </p>

        {!user ? (
          <p className="mt-3 text-sm">
            <Link href={`/login?next=${encodeURIComponent(`/match?id=${match.id}&tab=predict`)}`} className="font-medium text-emerald-700 underline underline-offset-4 dark:text-emerald-400">Sign in</Link> to make predictions.
          </p>
        ) : next ? (
          <>
            <div className="mt-3 grid grid-cols-3 gap-2" role="group" aria-label={`Predict the runs in over ${next.over + 1}: one tap locks your pick in`}>
              {BUCKETS.map((b) => {
                const chosen = mine?.bucket === b;
                return (
                  <button
                    key={b}
                    type="button"
                    aria-pressed={chosen}
                    disabled={!!mine || !!pending}
                    onClick={() => predict(b)}
                    className={cn(
                      "rounded-lg border py-3 text-base font-semibold tabular-nums transition focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/60",
                      chosen ? "animate-pop border-pitch bg-pitch text-white shadow-[0_3px_0_var(--night)]" : "bg-background",
                      !mine && !pending && "hover:border-emerald-600 hover:bg-emerald-600/5",
                      mine && !chosen && "opacity-40",
                    )}
                  >
                    {b}
                    <span className="block text-xs font-normal opacity-80">runs</span>
                  </button>
                );
              })}
            </div>
            <p className="mt-2 text-xs text-muted-foreground" role="status">
              {mine
                ? `Your pick: ${mine.bucket} runs${pending ? " (saving…)" : ""}. Results when over ${next.over + 1} ends.`
                : closes}
            </p>
          </>
        ) : null}
        {error && <p className="mt-2 text-sm text-red-600" role="alert">{error}{next && /too late/i.test(error) ? ` Over ${next.over + 1} is open now.` : ""}</p>}

        {inPlay && (
          <div className="mt-3 rounded-lg bg-muted/60 px-3 py-2 text-sm">
            <p className="flex flex-wrap justify-between gap-x-3">
              <span>
                <span className="font-medium">Over {inPlay.over + 1} in play</span>{" "}
                <span className="text-muted-foreground">({inPlayLegal}/6 balls)</span>
              </span>
              <span className="tabular-nums"><strong>{inPlayRuns}</strong> runs so far</span>
            </p>
            {inPlayPick && (
              <p className="mt-0.5 text-xs text-muted-foreground">
                You picked {inPlayPick.bucket}: {bucketOf(inPlayRuns) === inPlayPick.bucket ? "on track for 10 points" : `currently worth ${pointsFor(inPlayPick.bucket, bucketOf(inPlayRuns))}`}
              </p>
            )}
          </div>
        )}

        {lastOver && (
          <p className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-sm">
            <span className="text-muted-foreground">
              Over {lastOver.over + 1}: <strong className="text-foreground">{lastOver.runs} runs</strong> ({lastOver.bucket})
            </span>
            {lastPick && (
              <span key={keyOf(lastOver)} className={cn("animate-pop rounded-full px-2 py-0.5 text-xs font-semibold", resultClass(pointsFor(lastPick.bucket, lastOver.bucket)))}>
                You picked {lastPick.bucket} · +{pointsFor(lastPick.bucket, lastOver.bucket)}
              </span>
            )}
          </p>
        )}
        {scored.length > 0 && (
          <ul className="mt-2 space-y-1 text-sm" aria-label="Your recent results">
            {scored.map((p) => (
              <li key={keyOf(p)} className="flex justify-between">
                <span className="text-muted-foreground">Over {p.over + 1} · you picked {p.bucket}</span>
                <span className={cn("font-semibold tabular-nums", p.points === 10 ? "text-emerald-600" : p.points === 3 ? "text-amber-600" : "text-muted-foreground")}>
                  +{p.points}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="lb-heading" className="rounded-xl border bg-card p-4">
        <h3 id="lb-heading" className="font-semibold">Leaderboard</h3>
        {leaderboard.length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">No scores yet. Predict the next over to get on the board.</p>
        ) : (
          <ol className="mt-2 space-y-1 text-sm">
            {leaderboard.slice(0, 10).map((e, i) => (
              <li key={e.userId} className={cn("flex items-center gap-3 rounded-md px-2 py-1", e.userId === user?.id && "bg-emerald-600/10 font-semibold")}>
                <span className="w-5 text-right tabular-nums text-muted-foreground">{i + 1}</span>
                <span className="flex-1 truncate">{e.name}{e.userId === user?.id && " (you)"}</span>
                <span className="tabular-nums">{e.points} pts</span>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}

const resultClass = (points: number) =>
  points === 10 ? "bg-emerald-600 text-white" : points === 3 ? "bg-amber-400 text-amber-950" : "bg-muted text-muted-foreground";
