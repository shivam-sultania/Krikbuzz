"use client";
// Home page: the live match, the leagues, then a strip of recent, live and upcoming matches.
import Link from "next/link";
import type { CalendarItem, HomeMatches } from "../../../shared/calendar";
import { useApi } from "@/lib/use-api";
import { LeaguesView } from "../history/leagues-view";
import { LoadError } from "../history/states";
import { MatchTile } from "../match-tile";
import { LiveHero } from "./live-hero";

export function HomeView() {
  const home = useApi<HomeMatches>("/api/home");
  const live = home.data?.live[0];

  return (
    <div className="space-y-8">
      {home.error ? (
        <LoadError message={home.error} onRetry={home.retry} />
      ) : !home.data ? (
        <div className="h-56 animate-pulse rounded-2xl bg-muted" aria-label="Loading the live match" />
      ) : live ? (
        <LiveHero matchId={live.id} />
      ) : (
        <p className="rounded-2xl border border-dashed p-6 text-center text-muted-foreground">No match is live right now.</p>
      )}

      <section aria-labelledby="leagues-heading" className="space-y-4">
        <SectionHead id="leagues-heading" kicker="Every season, ball by ball" title="Leagues" href="/leagues" link="All leagues" />
        <LeaguesView compact />
      </section>

      <section aria-labelledby="matches-heading" className="space-y-4">
        <SectionHead id="matches-heading" kicker="Results, live and next up" title="Matches" href="/calendar" link="Full calendar" />
        {home.data && <MatchStrip items={[...home.data.recent, ...home.data.live.slice(0, 1), ...home.data.upcoming]} />}
        {!home.data && !home.error && <div className="h-40 animate-pulse rounded-xl bg-muted" aria-label="Loading matches" />}
      </section>
    </div>
  );
}

function MatchStrip({ items }: { items: CalendarItem[] }) {
  if (!items.length) return <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">No matches to show.</p>;
  return (
    <div className="-mx-4 overflow-x-auto px-4 pb-2 lg:mx-0 lg:overflow-visible lg:px-0">
      <ol className="flex snap-x gap-3 lg:grid lg:grid-cols-5">
        {items.map((i, n) => (
          <li key={i.id} className="animate-rise flex w-64 shrink-0 snap-start flex-col lg:w-auto" style={{ "--i": n } as React.CSSProperties}>
            <p className={`mb-1.5 text-[11px] font-bold uppercase tracking-[0.18em] ${i.status === "live" ? "text-leather" : "text-muted-foreground"}`}>
              {i.status === "result" ? "Result" : i.status === "live" ? "Now" : "Next up"}
            </p>
            <MatchTile item={i} compact className="flex-1" />
          </li>
        ))}
      </ol>
      <Link href="/calendar" className="mt-3 inline-block rounded-lg border px-3 py-1.5 text-sm font-medium hover:bg-muted lg:hidden">
        Details in the calendar
      </Link>
    </div>
  );
}

function SectionHead({ id, kicker, title, href, link }: { id: string; kicker: string; title: string; href: string; link: string }) {
  return (
    <div className="bg-crease flex items-end justify-between gap-3 pb-2">
      <div>
        <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-leather">{kicker}</p>
        <h2 id={id} className="font-display text-4xl font-extrabold uppercase leading-none">{title}</h2>
      </div>
      <Link href={href} className="group mb-1 inline-flex items-center gap-1 text-sm font-semibold text-pitch hover:underline">
        {link} <span className="transition-transform group-hover:translate-x-0.5" aria-hidden>→</span>
      </Link>
    </div>
  );
}
