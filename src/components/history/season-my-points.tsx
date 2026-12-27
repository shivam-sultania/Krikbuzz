"use client";
// The signed-in fan's prediction points for one league season: totals, rank, and a per-match, per-over breakdown.
import Link from "next/link";
import { cn } from "cn";
import type { FanGame, FanSeason, PointsTally, PredictionLine } from "../../../shared/live";
import { useAuth } from "@/lib/auth";
import { useApi } from "@/lib/use-api";
import { Empty, LoadError, Loading } from "./states";

export function SeasonMyPoints({ seasonId, liveMatchId }: { seasonId: string; liveMatchId: string | null }) {
  const { user, token, ready } = useAuth();
  const res = useApi<FanSeason>(token ? `/api/seasons/${seasonId}/me` : null, token);

  if (!ready) return <Loading label="Loading your points" rows={2} />;
  if (!user) {
    const next = encodeURIComponent(`/league?season=${seasonId}&tab=points`);
    return (
      <Empty>
        <Link href={`/login?next=${next}`} className="font-semibold text-emerald-700 underline dark:text-emerald-400">Sign in</Link>{" "}
        to see the points you&apos;ve earned predicting overs this season.
      </Empty>
    );
  }
  if (res.error) return <LoadError message={res.error} onRetry={res.retry} />;
  if (!res.data) return <Loading label="Loading your points" rows={3} />;

  const d = res.data;
  if (d.predictions === 0) {
    return (
      <Empty>
        You haven&apos;t predicted any overs this season yet.
        {liveMatchId && <> <Link href={`/match?id=${liveMatchId}`} className="font-semibold text-emerald-700 underline dark:text-emerald-400">Predict on the live final</Link>.</>}
      </Empty>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">Your season, {user.name}</h2>
        <button type="button" onClick={res.retry} className="rounded-lg border px-3 py-1.5 text-sm font-medium hover:bg-muted focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/60">
          Refresh
        </button>
      </div>

      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Points" value={String(d.points)} />
        <Stat label="Season rank" value={d.rank ? `#${d.rank}` : "–"} sub={d.rank ? `of ${d.players} fans` : "after your first scored over"} />
        <Stat label="Exact picks" value={pct(d.exact, scoredOf(d))} sub={`${d.exact} of ${scoredOf(d)} scored overs`} />
        <Stat label="Matches played" value={String(d.games.length)} sub={best(d.games)} />
      </dl>

      <Breakdown t={d} />

      <section aria-labelledby="my-matches" className="space-y-3">
        <h3 id="my-matches" className="font-semibold">Match by match</h3>
        <ul className="space-y-3">
          {d.games.map((g) => <GameCard key={`${g.matchId}-${g.game}`} g={g} />)}
        </ul>
      </section>

      <p className="text-xs text-muted-foreground">
        Points: 10 for the exact runs bucket, 3 for the bucket next to it (close), 0 otherwise. Ranks count fans with at least one scored over; ties share a rank.
      </p>
    </div>
  );
}

const scoredOf = (t: PointsTally) => t.predictions - t.pending;
const pct = (n: number, of: number) => (of ? `${Math.round((n / of) * 100)}%` : "–");

function best(games: FanGame[]) {
  if (games.length < 2) return undefined;
  const top = games.reduce((a, b) => (b.points > a.points ? b : a));
  return `Best: ${top.points} pts`;
}

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-xl border bg-card p-4">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="font-score mt-1 text-4xl">{value}</dd>
      {sub && <dd className="mt-0.5 text-xs text-muted-foreground">{sub}</dd>}
    </div>
  );
}

function Breakdown({ t }: { t: PointsTally }) {
  const items = [
    { label: "Exact", value: t.exact, note: "+10 each" },
    { label: "Close", value: t.close, note: "+3 each" },
    { label: "Missed", value: t.missed, note: "0" },
    { label: "Waiting", value: t.pending, note: "over not finished" },
  ];
  return (
    <ul className="flex flex-wrap gap-x-6 gap-y-2 rounded-xl border bg-card px-4 py-3 text-sm" aria-label="Prediction results">
      {items.map((i) => (
        <li key={i.label}>
          <span className="font-semibold tabular-nums">{i.value}</span> {i.label.toLowerCase()}
          <span className="text-muted-foreground"> ({i.note})</span>
        </li>
      ))}
    </ul>
  );
}

function GameCard({ g }: { g: FanGame }) {
  const when = g.startedAt ? new Date(g.startedAt).toLocaleString(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : null;
  return (
    <li className="rounded-xl border bg-card">
      <div className="flex flex-wrap items-start justify-between gap-3 p-4">
        <div className="min-w-0">
          <p className="font-semibold">
            {g.title} <span className="font-normal text-muted-foreground">#{g.game}</span>
            {g.live && <span className="ml-2 rounded-full bg-red-600 px-2 py-0.5 text-xs font-semibold text-white">Live</span>}
          </p>
          <p className="mt-0.5 text-sm text-muted-foreground">
            {[when, g.rank ? `rank ${g.rank} of ${g.players}` : null, `${g.exact} exact`, `${g.close} close`, `${g.missed} missed`]
              .filter(Boolean).join(" · ")}
            {g.pending > 0 && ` · ${g.pending} waiting`}
          </p>
        </div>
        <p className="text-right">
          <span className="text-2xl font-bold tabular-nums">{g.points}</span> <span className="text-sm text-muted-foreground">pts</span>
        </p>
      </div>
      <details className="border-t">
        <summary className="cursor-pointer px-4 py-2 text-sm font-medium hover:bg-muted focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/60">
          Over by over ({g.predictions} {g.predictions === 1 ? "prediction" : "predictions"})
        </summary>
        <div className="overflow-x-auto px-4 pb-3">
          <table className="w-full text-sm">
            <thead className="text-left text-muted-foreground">
              <tr>
                <th scope="col" className="py-1.5 pr-3 font-medium">Over</th>
                <th scope="col" className="py-1.5 pr-3 font-medium">Your pick</th>
                <th scope="col" className="py-1.5 pr-3 font-medium">Runs</th>
                <th scope="col" className="py-1.5 text-right font-medium">Points</th>
              </tr>
            </thead>
            <tbody>
              {g.overs.map((o) => <OverRow key={`${o.innings}-${o.over}`} o={o} />)}
            </tbody>
          </table>
        </div>
      </details>
    </li>
  );
}

function OverRow({ o }: { o: PredictionLine }) {
  const result = o.points === null ? "Waiting" : o.points === 10 ? "Exact" : o.points === 3 ? "Close" : "Missed";
  return (
    <tr className="border-t">
      <td className="py-1.5 pr-3">{o.innings === 1 ? "1st" : "2nd"} inns, over {o.over + 1}</td>
      <td className="py-1.5 pr-3 tabular-nums">{o.bucket}</td>
      <td className="py-1.5 pr-3 tabular-nums">{o.runs ?? "–"}</td>
      <td className="py-1.5 text-right">
        <span className={cn("font-semibold tabular-nums", o.points === 10 ? "text-emerald-700 dark:text-emerald-400" : o.points === 3 ? "text-amber-700 dark:text-amber-400" : "text-muted-foreground")}>
          {o.points === null ? "" : `+${o.points} `}
        </span>
        <span className="text-muted-foreground">{result}</span>
      </td>
    </tr>
  );
}
