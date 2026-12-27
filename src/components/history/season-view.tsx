"use client";
// A league season page: season picker plus Overview / Table / Matches / Stats tabs, and My points for seasons with live matches.
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import type { League, SeasonDetail } from "../../../shared/history";
import { useApi } from "@/lib/use-api";
import { LeagueCrest, Stumps } from "../brand";
import { Tabs } from "../tabs";
import { SeasonMatches } from "./season-matches";
import { SeasonMyPoints } from "./season-my-points";
import { SeasonOverview } from "./season-overview";
import { SeasonStats } from "./season-stats";
import { Standings } from "./standings";
import { LoadError, Loading } from "./states";

export function SeasonView() {
  const params = useSearchParams();
  const seasonId = params.get("season") ?? "ipl-2024";
  const tab = params.get("tab");
  const router = useRouter();
  const detail = useApi<SeasonDetail>(`/api/seasons/${seasonId}`);
  const leagues = useApi<{ leagues: League[] }>("/api/leagues");
  const league = leagues.data?.leagues.find((l) => seasonId.startsWith(`${l.id}-`));

  return (
    <div className="space-y-5">
      <div className="bg-stadium animate-rise relative flex flex-wrap items-end justify-between gap-4 overflow-hidden rounded-3xl p-5 text-white sm:p-7">
        <Stumps className="pointer-events-none absolute -bottom-4 right-1/3 h-32 text-white/[0.06]" />
        <div className="relative flex items-center gap-4">
          <LeagueCrest id={seasonId.split("-")[0]} className="h-16 w-14 shrink-0 drop-shadow-lg sm:h-20 sm:w-[4.5rem]" />
          <div>
            <nav aria-label="Breadcrumb" className="text-sm text-emerald-100/80">
              <Link href="/leagues" className="hover:text-white hover:underline">Leagues</Link>
              {league && <> / <Link href={`/seasons?league=${league.id}`} className="hover:text-white hover:underline">{league.shortName}</Link></>}
            </nav>
            <h1 className="mt-1 text-3xl sm:text-5xl">
              {detail.data ? <>{detail.data.league.name} <span className="text-gold">{detail.data.season.label}</span></> : league?.name ?? "League"}
            </h1>
            {detail.data?.season.champion && (
              <p className="mt-1 text-sm text-emerald-100/90"><span aria-hidden>🏆 </span>Champions: <strong className="text-white">{detail.data.season.champion.name}</strong></p>
            )}
            {detail.data && !detail.data.season.champion && detail.data.season.inProgress && (
              <p className="mt-1 inline-flex items-center gap-1.5 text-sm font-semibold text-red-300"><span className="size-1.5 animate-pulse rounded-full bg-red-400" aria-hidden />Season in progress</p>
            )}
          </div>
        </div>
        {league && (
          <label className="relative flex items-center gap-2 text-sm">
            <span className="text-emerald-100/80">Season</span>
            <select
              value={seasonId}
              onChange={(e) => router.push(`/league?season=${e.target.value}`)}
              className="rounded-full border border-white/20 bg-white/10 px-3 py-1.5 text-sm font-semibold text-white backdrop-blur focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-white/50 [&>option]:text-foreground"
            >
              {league.seasons.map((s) => <option key={s.id} value={s.id}>{s.label}{s.inProgress ? " (in progress)" : ""}</option>)}
            </select>
          </label>
        )}
      </div>

      {detail.error ? (
        <LoadError message={detail.error} onRetry={detail.retry} />
      ) : !detail.data ? (
        <Loading label="Loading season" rows={4} />
      ) : (
        <Tabs
          key={seasonId}
          initial={tab}
          onChange={(t) => window.history.replaceState(null, "", `/league?season=${seasonId}&tab=${t}`)}
          label="Season sections"
          tabs={[
            { id: "overview", label: "Overview", panel: <SeasonOverview d={detail.data} /> },
            { id: "table", label: "Table", panel: <Standings d={detail.data} /> },
            { id: "matches", label: "Matches", panel: <SeasonMatches d={detail.data} /> },
            { id: "stats", label: "Stats", panel: <SeasonStats seasonId={seasonId} format={detail.data.league.format} /> },
            ...(detail.data.predictionMatchIds.length
              ? [{ id: "points", label: "My points", panel: <SeasonMyPoints seasonId={seasonId} liveMatchId={detail.data.liveMatchId} /> }]
              : []),
          ]}
        />
      )}
    </div>
  );
}
