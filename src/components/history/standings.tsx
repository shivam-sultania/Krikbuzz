// Points table(s) for a season: one per group for World Cups.
import Link from "next/link";
import { cn } from "cn";
import type { SeasonDetail } from "../../../shared/history";
import { TeamBadge } from "./bits";
import { Notes } from "./season-overview";
import { Empty } from "./states";

const FORM_STYLE = { W: "bg-emerald-600 text-white", L: "bg-red-600 text-white", N: "bg-muted text-muted-foreground" } as const;
const FORM_LABEL = { W: "won", L: "lost", N: "no result" } as const;

export function Standings({ d }: { d: SeasonDetail }) {
  if (!d.standings.length) return <Empty>No league matches recorded for this season.</Empty>;
  return (
    <div className="space-y-6">
      {d.standings.map((g) => (
        <section key={g.name} aria-label={g.name}>
          {d.standings.length > 1 && <h2 className="mb-2 text-lg font-semibold">{g.name}</h2>}
          <div className="overflow-x-auto rounded-xl border bg-card">
            <table className="w-full min-w-[600px] table-fixed text-sm tabular-nums">
              <colgroup><col className="w-10" /><col /><col className="w-12" /><col className="w-12" /><col className="w-12" /><col className="w-12" /><col className="w-14" /><col className="w-20" /><col className="w-36" /></colgroup>
              <caption className="sr-only">{g.name}: played, won, lost, no result, points, net run rate and recent form</caption>
              <thead className="border-b text-xs text-muted-foreground">
                <tr>
                  <th scope="col" className="w-8 px-3 py-2 text-left font-medium">#</th>
                  <th scope="col" className="px-2 py-2 text-left font-medium">Team</th>
                  <th scope="col" className="px-2 py-2 text-right font-medium"><abbr title="Played">P</abbr></th>
                  <th scope="col" className="px-2 py-2 text-right font-medium"><abbr title="Won">W</abbr></th>
                  <th scope="col" className="px-2 py-2 text-right font-medium"><abbr title="Lost">L</abbr></th>
                  <th scope="col" className="px-2 py-2 text-right font-medium"><abbr title="No result or tie">NR</abbr></th>
                  <th scope="col" className="px-2 py-2 text-right font-medium"><abbr title="Points">Pts</abbr></th>
                  <th scope="col" className="px-2 py-2 text-right font-medium"><abbr title="Net run rate">NRR</abbr></th>
                  <th scope="col" className="px-3 py-2 text-left font-medium">Form</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {g.rows.map((r, i) => (
                  <tr key={r.team.id} className={cn(r.team.id === d.season.champion?.id && "bg-emerald-600/5")}>
                    <td className="px-3 py-2 text-muted-foreground">{i + 1}</td>
                    <th scope="row" className="px-2 py-2 text-left font-medium">
                      <Link href={`/team?season=${d.season.id}&id=${r.team.id}`} className="flex items-center gap-2 rounded hover:text-emerald-700 hover:underline focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/60 dark:hover:text-emerald-400">
                        <TeamBadge team={r.team} />
                        <span className="truncate">{r.team.name}</span>
                        {r.team.id === d.season.champion?.id && <span className="text-xs text-emerald-700 dark:text-emerald-400" aria-label="(champions)">🏆</span>}
                      </Link>
                    </th>
                    <td className="px-2 py-2 text-right">{r.played}</td>
                    <td className="px-2 py-2 text-right">{r.won}</td>
                    <td className="px-2 py-2 text-right">{r.lost}</td>
                    <td className="px-2 py-2 text-right">{r.noResult}</td>
                    <td className="px-2 py-2 text-right font-bold">{r.points}</td>
                    <td className="px-2 py-2 text-right">{r.nrr === null ? "–" : `${r.nrr > 0 ? "+" : ""}${r.nrr.toFixed(3)}`}</td>
                    <td className="px-3 py-2">
                      <span className="flex gap-1" aria-label={`Last ${r.form.length}: ${r.form.map((f) => FORM_LABEL[f]).join(", ")}`}>
                        {r.form.map((f, k) => (
                          <span key={k} aria-hidden className={cn("grid size-5 place-items-center rounded text-[10px] font-bold", FORM_STYLE[f])}>{f}</span>
                        ))}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ))}
      <Notes notes={d.notes} />
    </div>
  );
}
