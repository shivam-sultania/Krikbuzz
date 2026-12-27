"use client";
// One league's seasons, newest first; each opens its league-season page.
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import type { League } from "../../../shared/history";
import { useApi } from "@/lib/use-api";
import { LeagueCrest, leagueColor } from "../brand";
import { TeamBadge, formatDate } from "./bits";
import { Empty, LoadError, Loading } from "./states";

export function LeagueSeasonsView() {
  const leagueId = useSearchParams().get("league");
  const { data, error, retry } = useApi<{ leagues: League[] }>("/api/leagues");
  const league = data?.leagues.find((l) => l.id === leagueId);

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-4">
        {leagueId && <LeagueCrest id={leagueId} className="h-16 w-14 shrink-0" />}
        <div>
          <nav aria-label="Breadcrumb" className="text-sm text-muted-foreground">
            <Link href="/leagues" className="hover:text-foreground hover:underline">Leagues</Link>
          </nav>
          <h1 className="text-4xl sm:text-5xl">{league?.name ?? "Seasons"}</h1>
          {league && <p className="mt-1 text-muted-foreground">{league.format} · {league.seasons.length} seasons</p>}
        </div>
      </div>

      {error ? (
        <LoadError message={error} onRetry={retry} />
      ) : !data ? (
        <Loading label="Loading seasons" rows={4} />
      ) : !league ? (
        <Empty>We don&apos;t have that league. <Link href="/leagues" className="font-semibold underline">See all leagues</Link>.</Empty>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {league.seasons.map((s, i) => (
            <li key={s.id} className="animate-rise" style={{ "--i": Math.min(i, 12) } as React.CSSProperties}>
              <Link
                href={`/league?season=${s.id}`}
                className="card-lift relative block h-full overflow-hidden rounded-xl border bg-card p-4 pt-5 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/60"
              >
                <span aria-hidden className="absolute inset-x-0 top-0 h-1" style={{ background: s.inProgress ? "var(--leather)" : leagueColor(league.id) }} />
                <div className="flex items-baseline justify-between gap-2">
                  <h2 className="font-score text-4xl">{s.label}</h2>
                  {s.inProgress && <span className="rounded-full bg-red-600 px-2 py-0.5 text-xs font-semibold text-white">In progress</span>}
                </div>
                <p className="text-xs text-muted-foreground">
                  {formatDate(s.startDate)} – {formatDate(s.endDate)} · {s.matches} matches
                </p>
                <div className="mt-3 text-sm">
                  {s.champion ? (
                    <p className="flex flex-wrap items-center gap-1.5">
                      <span aria-hidden>🏆</span> <TeamBadge team={s.champion} />
                      {s.runnerUp && <><span className="text-muted-foreground">beat</span> <TeamBadge team={s.runnerUp} /></>}
                    </p>
                  ) : (
                    <p className="text-muted-foreground">{s.inProgress ? "Final still to come" : "No champion recorded"}</p>
                  )}
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
