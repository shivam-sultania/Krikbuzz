// One match card for the home page and calendar: a result, the live match, or an upcoming fixture.
import Link from "next/link";
import { cn } from "cn";
import type { CalendarItem } from "../../shared/calendar";
import { leagueColor } from "./brand";
import { TeamBadge, formatDate } from "./history/bits";

export const formatTime = (iso: string) => new Date(iso).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
const formatDay = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });

/** `compact` drops full team names once scores are shown, for narrow cards. */
export function MatchTile({ item, className, compact }: { item: CalendarItem; className?: string; compact?: boolean }) {
  const names = !compact || item.teams.every((t) => !t.score);
  const body = (
    <>
      <p className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
        <span className="min-w-0 truncate">
          <span className="font-semibold text-foreground">{item.league.shortName}</span>
          {item.label && <> · {item.label}</>}
        </span>
        {item.status === "live" ? (
          <span className="inline-flex shrink-0 items-center gap-1 font-semibold uppercase text-red-600">
            <span className="size-1.5 animate-pulse rounded-full bg-red-600" aria-hidden /> Live
          </span>
        ) : (
          <span className="shrink-0">{item.startsAt ? formatDay(item.startsAt) : formatDate(item.date)}</span>
        )}
      </p>
      <ul className="mt-2 space-y-1.5">
        {item.teams.map((t) => (
          <li
            key={t.name}
            className={cn(
              "flex items-center justify-between gap-2 text-sm",
              item.winnerId !== null && (t.id === item.winnerId ? "font-semibold" : "text-muted-foreground"),
            )}
          >
            <span className="flex min-w-0 items-center gap-2">
              <TeamBadge team={{ id: t.id ?? 0, name: t.name, shortName: t.shortName }} />
              {names ? <span className="truncate">{t.name}</span> : <span className="sr-only">{t.name}</span>}
            </span>
            {t.score && <span className="shrink-0 tabular-nums">{t.score}</span>}
          </li>
        ))}
      </ul>
      <p className="mt-2 truncate text-xs text-muted-foreground">
        {item.status === "result" && <span className="text-foreground">{item.resultText}</span>}
        {item.status === "live" && <span className="font-semibold text-red-700 dark:text-red-400">Playing now · watch and predict</span>}
        {item.status === "upcoming" && <>Starts {item.startsAt ? formatTime(item.startsAt) : "soon"}{item.venue && ` · ${item.venue}`}</>}
      </p>
    </>
  );
  const box = cn(
    "relative block overflow-hidden rounded-xl border bg-card p-4 pt-5",
    item.status === "live" && "animate-glow border-leather/50",
    item.status === "upcoming" && "border-dashed",
    item.href && "card-lift hover:border-pitch focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/60",
    className,
  );
  // League-coloured stripe along the top.
  const stripe = <span aria-hidden className="absolute inset-x-0 top-0 h-1" style={{ background: item.status === "live" ? "var(--leather)" : leagueColor(item.league.id) }} />;
  return item.href ? <Link href={item.href} className={box}>{stripe}{body}</Link> : <div className={box}>{stripe}{body}</div>;
}
