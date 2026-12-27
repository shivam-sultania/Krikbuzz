"use client";
// A season's matches: the playoff bracket and a results grid per league/group stage, or a plain list filtered by team.
import { useState } from "react";
import { cn } from "cn";
import type { MatchSummary, SeasonDetail } from "../../../shared/history";
import { useApi } from "@/lib/use-api";
import { MatchCard } from "./bits";
import { PlayoffBracket, buildBracket } from "./playoff-bracket";
import { ResultsGrid, groupKeyOf } from "./results-grid";
import { Empty, LoadError, Loading } from "./states";

export function SeasonMatches({ d }: { d: SeasonDetail }) {
  const seasonId = d.season.id;
  const { data, error, retry } = useApi<{ matches: MatchSummary[] }>(`/api/seasons/${seasonId}/matches`);
  const [view, setView] = useState<"visual" | "list">("visual");
  if (error) return <LoadError message={error} onRetry={retry} />;
  if (!data) return <Loading label="Loading matches" rows={6} />;

  return (
    <div className="space-y-5">
      <div role="radiogroup" aria-label="View" className="inline-flex rounded-lg border p-0.5 text-sm">
        {(["visual", "list"] as const).map((v) => (
          <button
            key={v}
            type="button"
            role="radio"
            aria-checked={view === v}
            onClick={() => setView(v)}
            className={cn("rounded-md px-3 py-1 font-medium focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/60", view === v ? "bg-emerald-600 text-white" : "hover:bg-muted")}
          >
            {v === "visual" ? "Bracket & grid" : "List"}
          </button>
        ))}
      </div>
      {view === "visual" ? <Visual d={d} matches={data.matches} /> : <MatchList matches={data.matches} />}
    </div>
  );
}

function Visual({ d, matches }: { d: SeasonDetail; matches: MatchSummary[] }) {
  const nodes = buildBracket(matches, d.standings, d.liveMatchId);
  const league = matches.filter((m) => !m.isPlayoff);
  // Later stages (super stage groups) first, since they lead into the bracket.
  const groups = [...d.standings].reverse();

  return (
    <div className="space-y-8">
      {nodes.length > 0 && (
        <section aria-labelledby="bracket-heading" className="space-y-3">
          <h2 id="bracket-heading" className="text-lg font-semibold">Road to the final</h2>
          <PlayoffBracket nodes={nodes} />
        </section>
      )}
      {groups.map((g) => {
        const games = league.filter((m) => groupKeyOf(m) === g.key);
        if (!games.length) return null;
        return (
          <section key={g.key} aria-label={g.name} className="space-y-3">
            <div>
              <h2 className="text-lg font-semibold">{g.name === "Points table" ? "League stage" : g.name}</h2>
              <p className="text-sm text-muted-foreground">
                Each row is one team&apos;s results against the team in each column (W won, L lost, N no result). Tap a result for its scorecard, or a team for its season.
              </p>
            </div>
            <ResultsGrid group={g} matches={games} seasonId={d.season.id} />
          </section>
        );
      })}
    </div>
  );
}

function MatchList({ matches }: { matches: MatchSummary[] }) {
  const [teamId, setTeamId] = useState<number | "all">("all");
  const teams = [...new Map(matches.flatMap((m) => [m.team1, m.team2]).map((t) => [t.id, t])).values()].sort((a, b) => a.name.localeCompare(b.name));
  const shown = teamId === "all" ? matches : matches.filter((m) => m.team1.id === teamId || m.team2.id === teamId);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">{shown.length} match{shown.length === 1 ? "" : "es"}</p>
        <label className="flex items-center gap-2 text-sm">
          <span className="text-muted-foreground">Team</span>
          <select
            value={teamId}
            onChange={(e) => setTeamId(e.target.value === "all" ? "all" : Number(e.target.value))}
            className="rounded-lg border bg-background px-2 py-1.5 text-sm focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/60"
          >
            <option value="all">All teams</option>
            {teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </label>
      </div>
      {shown.length === 0 ? (
        <Empty>No matches for this team.</Empty>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {shown.map((m) => <li key={m.id}><MatchCard match={m} /></li>)}
        </ul>
      )}
    </div>
  );
}
