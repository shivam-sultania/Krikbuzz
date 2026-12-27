"use client";
// Per-over rows: balls left to right with the bowler and batters of that over; tap a ball for its commentary.
import { useMemo, useState } from "react";
import type { Ball } from "../../../shared/live";
import { groupOvers } from "../../../shared/stats";
import { BallChip } from "./ball-chip";

export function OverList({ balls, freshSeq, limit, oldestFirst, finished }: { balls: Ball[]; freshSeq?: number; limit?: number; oldestFirst?: boolean; finished?: boolean }) {
  const overs = useMemo(() => (oldestFirst ? groupOvers(balls).reverse() : groupOvers(balls)), [balls, oldestFirst]);
  const [selected, setSelected] = useState<number | null>(null);
  const [showAll, setShowAll] = useState(false);
  const shown = limit && !showAll ? overs.slice(0, limit) : overs;
  const twoInnings = overs.some((o) => o.innings === 2);

  if (!overs.length) {
    return <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">No balls bowled yet. The first over starts in a moment.</p>;
  }

  return (
    <div>
      <ol className="divide-y rounded-xl border bg-card" aria-label={oldestFirst ? "Overs" : "Overs, most recent first"}>
        {shown.map((o) => {
          const sel = o.balls.find((b) => b.seq === selected);
          return (
            <li key={`${o.innings}-${o.over}`} className="p-3 sm:p-4">
              <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                <p className="text-sm font-semibold">
                  {twoInnings && <span className="mr-2 rounded bg-muted px-1.5 py-0.5 text-xs font-medium text-muted-foreground">{o.battingTeam}</span>}
                  Over {o.over + 1}
                  <span className="ml-2 font-normal text-muted-foreground">
                    {o.bowler} to {o.batters.join(" & ")}
                  </span>
                </p>
                <p className="text-sm tabular-nums text-muted-foreground">
                  <span className="font-semibold text-foreground">{o.runs} run{o.runs === 1 ? "" : "s"}</span>
                  {o.wickets > 0 && <span className="text-red-600">, {o.wickets} wkt{o.wickets > 1 ? "s" : ""}</span>}
                  <span className="ml-2">· {o.scoreAfter}</span>
                  {!o.complete && !finished && <span className="ml-2 rounded bg-red-600/10 px-1.5 py-0.5 text-xs font-medium text-red-600">in progress</span>}
                </p>
              </div>
              <div className="flex gap-1.5 overflow-x-auto pb-1">
                {o.balls.map((b) => (
                  <BallChip
                    key={b.seq}
                    ball={b}
                    fresh={b.seq === freshSeq}
                    selected={b.seq === selected}
                    onSelect={() => setSelected((s) => (s === b.seq ? null : b.seq))}
                  />
                ))}
              </div>
              {sel && (
                <p className="mt-2 rounded-lg bg-muted px-3 py-2 text-sm">
                  <span className="mr-2 font-mono text-xs text-muted-foreground">{sel.label}</span>
                  {sel.commentary}
                  {sel.aiCommentary && <span className="ml-2 align-middle text-[10px] font-bold uppercase tracking-widest text-gold" title="AI commentary, written from this ball's data">✦ AI</span>}
                </p>
              )}
            </li>
          );
        })}
      </ol>
      {limit && overs.length > limit && (
        <button type="button" onClick={() => setShowAll((s) => !s)} className="mt-2 w-full rounded-lg py-2 text-sm font-medium text-muted-foreground hover:bg-muted">
          {showAll ? "Show fewer overs" : `Show all ${overs.length} overs`}
        </button>
      )}
    </div>
  );
}
