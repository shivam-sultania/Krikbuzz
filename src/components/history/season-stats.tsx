"use client";
// Season stats with a Players / Teams switch.
import { cn } from "cn";
import { useState } from "react";
import type { PlayerStats, TeamStatsRow } from "../../../shared/history";
import { useApi } from "@/lib/use-api";
import { Leaders, TeamBadge } from "./bits";
import { LoadError, Loading } from "./states";

export function SeasonStats({ seasonId, format }: { seasonId: string; format: "T20" | "ODI" }) {
  const { data, error, retry } = useApi<{ players: PlayerStats; teams: TeamStatsRow[] }>(`/api/seasons/${seasonId}/stats`);
  const [view, setView] = useState<"players" | "teams">("players");
  if (error) return <LoadError message={error} onRetry={retry} />;
  if (!data) return <Loading label="Loading stats" rows={4} />;

  return (
    <div className="space-y-4">
      <div role="radiogroup" aria-label="Stats view" className="inline-flex rounded-lg border p-0.5">
        {(["players", "teams"] as const).map((v) => (
          <button
            key={v}
            type="button"
            role="radio"
            aria-checked={view === v}
            onClick={() => setView(v)}
            className={cn("rounded-md px-4 py-1.5 text-sm font-medium capitalize focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/60", view === v ? "bg-emerald-600 text-white" : "text-muted-foreground hover:text-foreground")}
          >
            {v}
          </button>
        ))}
      </div>
      {view === "players" ? <PlayersStats p={data.players} /> : <TeamsStats rows={data.teams} format={format} />}
    </div>
  );
}

function PlayersStats({ p }: { p: PlayerStats }) {
  return (
    <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
      <Leaders title="Most runs" lines={p.runs} />
      <Leaders title="Most wickets" lines={p.wickets} />
      <Leaders title="Most sixes" lines={p.sixes} />
      <Leaders title="Most fours" lines={p.fours} />
      <Leaders title="Best strike rate" lines={p.strikeRate} />
      <Leaders title="Best economy" lines={p.economy} />
      <Leaders title="Highest scores" lines={p.highestScores} />
      <Leaders title="Best bowling" lines={p.bestBowling} />
    </div>
  );
}

function TeamsStats({ rows, format }: { rows: TeamStatsRow[]; format: "T20" | "ODI" }) {
  const pp = format === "T20" ? "overs 1–6" : "overs 1–10";
  const death = format === "T20" ? "overs 16–20" : "overs 41–50";
  const cols: { key: keyof TeamStatsRow; label: string; title: string }[] = [
    { key: "matches", label: "M", title: "Matches" },
    { key: "avgScore", label: "Avg", title: "Average innings score" },
    { key: "highest", label: "High", title: "Highest total" },
    { key: "lowest", label: "Low", title: "Lowest completed total" },
    { key: "runRate", label: "RR", title: "Run rate batting" },
    { key: "economy", label: "Econ", title: "Runs conceded per over" },
    { key: "powerplayRate", label: "PP RR", title: `Powerplay run rate (${pp})` },
    { key: "deathRate", label: "Death RR", title: `Death-overs run rate (${death})` },
    { key: "sixes", label: "6s", title: "Sixes hit" },
    { key: "fours", label: "4s", title: "Fours hit" },
  ];
  return (
    <div className="space-y-2">
      <div className="overflow-x-auto rounded-xl border bg-card">
        <table className="w-full min-w-[720px] text-sm tabular-nums">
          <caption className="sr-only">Team batting and bowling stats for the season</caption>
          <thead className="border-b text-xs text-muted-foreground">
            <tr>
              <th scope="col" className="px-3 py-2 text-left font-medium">Team</th>
              {cols.map((c) => <th key={c.key} scope="col" className="px-2 py-2 text-right font-medium"><abbr title={c.title}>{c.label}</abbr></th>)}
            </tr>
          </thead>
          <tbody className="divide-y">
            {rows.map((r) => (
              <tr key={r.team.id}>
                <th scope="row" className="px-3 py-2 text-left font-medium">
                  <span className="flex items-center gap-2"><TeamBadge team={r.team} /><span className="truncate">{r.team.name}</span></span>
                </th>
                {cols.map((c) => {
                  const v = r[c.key] as number | null;
                  return <td key={c.key} className="px-2 py-2 text-right">{v === null ? "–" : v}</td>;
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted-foreground">Powerplay = {pp}; death = {death}. Super overs are excluded.</p>
    </div>
  );
}
