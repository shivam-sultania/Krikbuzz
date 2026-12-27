"use client";
// League or group stage as a grid: each cell holds the row team's results against the column team.
import Link from "next/link";
import { cn } from "cn";
import type { MatchSummary, StandingGroup } from "../../../shared/history";
import { TeamBadge, formatDate } from "./bits";

/** The group a non-playoff match counts toward, matching StandingGroup.key. */
export const groupKeyOf = (m: MatchSummary) => m.group ?? m.stage ?? "League";

export function ResultsGrid({ group, matches, seasonId }: { group: StandingGroup; matches: MatchSummary[]; seasonId: string }) {
  const teams = group.rows.map((r) => r.team);
  const between = (a: number, b: number) =>
    matches.filter((m) => (m.team1.id === a && m.team2.id === b) || (m.team1.id === b && m.team2.id === a));

  return (
    <div className="-mx-4 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0">
      <table className="border-separate border-spacing-0 text-sm">
        <caption className="sr-only">{group.name}: each row shows that team&apos;s results against the team in each column</caption>
        <thead>
          <tr>
            <th scope="col" className="sticky left-0 z-10 bg-background px-2 py-1.5 text-left text-xs font-medium text-muted-foreground">Team</th>
            {teams.map((t) => (
              <th key={t.id} scope="col" className="px-1 py-1.5 text-center text-xs font-semibold" title={t.name}>{t.shortName}</th>
            ))}
            <th scope="col" className="px-2 py-1.5 text-right text-xs font-medium text-muted-foreground">Pts</th>
          </tr>
        </thead>
        <tbody>
          {group.rows.map((row) => (
            <tr key={row.team.id}>
              <th scope="row" className="sticky left-0 z-10 border-t bg-background px-2 py-1.5 text-left">
                <Link href={`/team?season=${seasonId}&id=${row.team.id}`} className="rounded focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/60">
                  <TeamBadge team={row.team} className="hover:bg-emerald-600 hover:text-white" />
                </Link>
              </th>
              {teams.map((col) => {
                if (col.id === row.team.id) return <td key={col.id} className="border-t bg-muted/60" aria-label="Same team" />;
                const games = between(row.team.id, col.id);
                return (
                  <td key={col.id} className="border-t px-1 py-1.5 text-center">
                    <span className="inline-flex gap-0.5">
                      {games.length === 0 && <span className="text-xs text-muted-foreground" aria-label="Did not play">·</span>}
                      {games.map((m) => {
                        const res = m.winnerId === null ? "N" : m.winnerId === row.team.id ? "W" : "L";
                        return (
                          <Link
                            key={m.id}
                            href={`/match?id=${m.id}`}
                            title={`${formatDate(m.date)}: ${m.resultText}`}
                            aria-label={`${row.team.shortName} vs ${col.shortName}, ${formatDate(m.date)}: ${m.resultText}`}
                            className={cn(
                              "grid size-6 place-items-center rounded text-[11px] font-bold focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/60",
                              res === "W" ? "bg-emerald-600 text-white hover:bg-emerald-700" : res === "L" ? "bg-red-600 text-white hover:bg-red-700" : "bg-muted text-muted-foreground",
                            )}
                          >
                            {res}
                          </Link>
                        );
                      })}
                    </span>
                  </td>
                );
              })}
              <td className="border-t px-2 py-1.5 text-right font-semibold tabular-nums">{row.points}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
