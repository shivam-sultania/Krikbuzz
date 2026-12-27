"use client";
// One card per league, with its crest; each opens the league's seasons page.
import Link from "next/link";
import type { League } from "../../../shared/history";
import { useApi } from "@/lib/use-api";
import { LeagueCrest, leagueColor } from "../brand";
import { LoadError, Loading } from "./states";

export function LeaguesView({ compact }: { compact?: boolean }) {
  const { data, error, retry } = useApi<{ leagues: League[] }>("/api/leagues");
  if (error) return <LoadError message={error} onRetry={retry} />;
  if (!data) return <Loading label="Loading leagues" rows={compact ? 1 : 4} />;

  return (
    <ul className={compact ? "grid grid-cols-2 gap-3 lg:grid-cols-4" : "grid gap-4 md:grid-cols-2"}>
      {data.leagues.map((l, i) => {
        const latest = l.seasons[0];
        const first = l.seasons.at(-1);
        const lastChampion = l.seasons.find((s) => s.champion);
        return (
          <li key={l.id} className="animate-rise" style={{ "--i": i } as React.CSSProperties}>
            <Link
              href={`/seasons?league=${l.id}`}
              className={`card-lift group relative block h-full overflow-hidden rounded-2xl border bg-card ${compact ? "p-4" : "p-5"} focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/60`}
            >
              {/* League-coloured band with a soft glow behind the crest. */}
              <span className="absolute inset-x-0 top-0 h-1" style={{ background: leagueColor(l.id) }} aria-hidden />
              <span className="absolute -top-10 -right-10 size-32 rounded-full opacity-10 blur-2xl transition-opacity group-hover:opacity-25" style={{ background: leagueColor(l.id) }} aria-hidden />
              <div className={`relative flex gap-3 ${compact ? "flex-col sm:flex-row sm:items-start" : "items-start"}`}>
                <LeagueCrest id={l.id} className={compact ? "h-10 w-9 shrink-0 sm:h-11 sm:w-10" : "h-14 w-12 shrink-0"} />
                <div className="min-w-0">
                  <h2 className={compact ? "font-semibold leading-snug" : "text-lg font-semibold leading-snug"}>{l.name}</h2>
                  <p className={compact ? "text-xs text-muted-foreground" : "text-sm text-muted-foreground"}>
                    {l.format} · {l.seasons.length} seasons{!compact && first && latest && first !== latest ? ` · ${first.label} to ${latest.label}` : ""}
                  </p>
                </div>
              </div>
              <p className={`relative ${compact ? "mt-3 text-xs" : "mt-4 text-sm"}`}>
                {latest?.inProgress ? <span className="mr-1 inline-flex items-center gap-1 font-semibold text-leather"><span className="size-1.5 animate-pulse rounded-full bg-leather" aria-hidden />{latest.label} live</span> : null}
                {lastChampion?.champion && (
                  <span className="text-muted-foreground">
                    <span aria-hidden>🏆 </span><strong className="text-foreground">{lastChampion.champion.name}</strong> ({lastChampion.label})
                  </span>
                )}
              </p>
              {!compact && (
                <p className="relative mt-4 inline-flex items-center gap-1 text-sm font-semibold text-pitch">
                  See all seasons <span className="transition-transform group-hover:translate-x-1" aria-hidden>→</span>
                </p>
              )}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
