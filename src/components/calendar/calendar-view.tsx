"use client";
// Month calendar of results, live matches and upcoming fixtures, with a league filter and a selected-day list.
import { useRouter, useSearchParams } from "next/navigation";
import { cn } from "cn";
import type { CalendarItem, CalendarMonth } from "../../../shared/calendar";
import { useApi } from "@/lib/use-api";
import { teamColor } from "@/lib/team-colors";
import { Stumps, leagueColor } from "../brand";
import { Empty, LoadError } from "../history/states";
import { MatchTile, formatTime } from "../match-tile";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const pad = (n: number) => String(n).padStart(2, "0");
const localDay = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const monthOf = (day: string) => day.slice(0, 7);
const shiftMonth = (month: string, by: number) => {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(y, m - 1 + by, 1);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
};
const asDate = (day: string) => new Date(`${day}T00:00:00`);
const monthName = (month: string) => asDate(`${month}-01`).toLocaleDateString("en-GB", { month: "long" });
const monthLabel = (month: string) => asDate(`${month}-01`).toLocaleDateString("en-GB", { month: "long", year: "numeric" });
const dayLabel = (day: string) => asDate(day).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
const shortDay = (day: string) => asDate(day).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

/** Knockout matches get a gold mark; the final a trophy. */
const isKnockout = (x: CalendarItem) => !!x.label && /final|qualifier|eliminator|semi|knockout|challenger|play-?off/i.test(x.label);
const isFinal = (x: CalendarItem) => x.label === "Final";

/** The local date a match belongs on: live matches are today, fixtures by their local start time. */
function dayOf(item: CalendarItem, today: string) {
  if (item.status === "live") return today;
  return item.startsAt ? localDay(new Date(item.startsAt)) : item.date;
}

export function CalendarView() {
  const router = useRouter();
  const params = useSearchParams();
  const today = localDay(new Date());
  const month = /^\d{4}-\d{2}$/.test(params.get("month") ?? "") ? params.get("month")! : monthOf(today);
  const league = params.get("league");
  const res = useApi<CalendarMonth>(`/api/calendar?month=${month}${league ? `&league=${league}` : ""}`);

  const go = (next: { month?: string; league?: string | null; day?: string | null }) => {
    const q = new URLSearchParams();
    q.set("month", next.month ?? month);
    const l = next.league === undefined ? league : next.league;
    if (l) q.set("league", l);
    const d = next.day === undefined ? params.get("day") : next.day;
    if (d) q.set("day", d);
    router.replace(`/calendar?${q}`, { scroll: false });
  };

  const byDay = new Map<string, CalendarItem[]>();
  for (const item of res.data?.items ?? []) {
    const d = dayOf(item, today);
    if (monthOf(d) !== month) continue;
    byDay.set(d, [...(byDay.get(d) ?? []), item]);
  }
  const days = [...byDay.keys()].sort();
  const requested = params.get("day");
  const selected = requested && monthOf(requested) === month ? requested : byDay.has(today) ? today : days[0] ?? null;
  const selectedItems = selected ? byDay.get(selected) ?? [] : [];
  const monthItems = [...byDay.values()].flat();
  const count = (s: CalendarItem["status"]) => monthItems.filter((x) => x.status === s).length;

  return (
    <div className="space-y-5">
      {/* Floodlit banner: month, navigation, league filter and a month summary. */}
      <header className="bg-stadium animate-rise relative overflow-hidden rounded-3xl p-5 text-white sm:p-7">
        <span aria-hidden className="font-score pointer-events-none absolute -right-3 -bottom-10 select-none text-[9rem] leading-none text-white/[0.05] sm:text-[12rem]">
          {month.slice(5)}
        </span>
        <Stumps className="pointer-events-none absolute -bottom-4 left-1/2 h-28 text-white/[0.06]" />
        <div className="relative flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-sm font-semibold uppercase tracking-widest text-emerald-100/80">Calendar</p>
            <h1 className="mt-1 text-4xl sm:text-6xl" aria-live="polite">
              {monthName(month)} <span className="text-gold">{month.slice(0, 4)}</span>
            </h1>
            {res.data && (
              <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-emerald-100/90">
                <span><strong className="font-score text-lg text-white">{monthItems.length}</strong> matches</span>
                {count("result") > 0 && <span><strong className="font-score text-lg text-white">{count("result")}</strong> results</span>}
                {count("live") > 0 && <span className="text-red-300"><strong className="font-score text-lg">{count("live")}</strong> live</span>}
                {count("upcoming") > 0 && <span><strong className="font-score text-lg text-white">{count("upcoming")}</strong> upcoming</span>}
                {monthItems.some(isFinal) && <span><span aria-hidden>🏆 </span>{monthItems.filter(isFinal).length === 1 ? "A final" : `${monthItems.filter(isFinal).length} finals`} this month</span>}
              </p>
            )}
          </div>
          <div className="flex items-center gap-1.5">
            <button type="button" onClick={() => go({ month: shiftMonth(month, -1), day: null })} aria-label="Previous month" className="grid size-10 place-items-center rounded-full border border-white/25 bg-white/10 text-lg backdrop-blur-sm transition hover:bg-white/20">‹</button>
            <button type="button" onClick={() => go({ month: monthOf(today), day: today })} className="rounded-full border border-white/25 bg-white/10 px-4 py-2 text-sm font-semibold backdrop-blur-sm transition hover:bg-white/20">Today</button>
            <button type="button" onClick={() => go({ month: shiftMonth(month, 1), day: null })} aria-label="Next month" className="grid size-10 place-items-center rounded-full border border-white/25 bg-white/10 text-lg backdrop-blur-sm transition hover:bg-white/20">›</button>
          </div>
        </div>

        <div role="radiogroup" aria-label="League" className="relative mt-5 flex flex-wrap gap-2">
          {[{ id: null, shortName: "All leagues" }, ...(res.data?.leagues ?? [])].map((l) => (
            <button
              key={l.id ?? "all"}
              type="button"
              role="radio"
              aria-checked={league === l.id}
              onClick={() => go({ league: l.id, day: null })}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-white/60",
                league === l.id ? "border-white bg-white text-night" : "border-white/25 bg-white/10 text-white hover:bg-white/20",
              )}
            >
              {l.id && <span aria-hidden className="size-2 rounded-full ring-1 ring-white/60" style={{ background: leagueColor(l.id) }} />}
              {l.shortName}
            </button>
          ))}
        </div>
      </header>

      {res.error ? (
        <LoadError message={res.error} onRetry={res.retry} />
      ) : (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
          <div className="space-y-3">
            <MonthGrid month={month} today={today} byDay={byDay} selected={selected} loading={!res.data} onSelect={(d) => go({ day: d })} />
            {res.data && (
              <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                {res.data.prevDate ? (
                  <button type="button" onClick={() => go({ month: monthOf(res.data!.prevDate!), day: res.data!.prevDate })} className="card-lift rounded-full border bg-card px-4 py-1.5 font-medium">
                    ‹ Earlier matches · {shortDay(res.data.prevDate)}
                  </button>
                ) : <span />}
                {res.data.nextDate && (
                  <button type="button" onClick={() => go({ month: monthOf(res.data!.nextDate!), day: res.data!.nextDate })} className="card-lift rounded-full border bg-card px-4 py-1.5 font-medium">
                    Later matches · {shortDay(res.data.nextDate)} ›
                  </button>
                )}
              </div>
            )}
          </div>

          <section aria-labelledby="day-heading" className="space-y-3 lg:sticky lg:top-20 lg:self-start">
            <DayHeader day={selected} month={month} items={selectedItems} />
            {!res.data ? (
              <div className="h-32 animate-pulse rounded-xl bg-muted" aria-label="Loading matches" />
            ) : !selected ? (
              <Empty>No matches in {monthLabel(month)}{league ? " for this league" : ""}. Use the buttons below the calendar to jump to the nearest matches.</Empty>
            ) : selectedItems.length === 0 ? (
              <Empty>No matches on this day.</Empty>
            ) : (
              <ul className="space-y-3">
                {selectedItems.map((i, n) => (
                  <li key={`${selected}-${i.id}`} className="animate-rise" style={{ "--i": n } as React.CSSProperties}><MatchTile item={i} /></li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </div>
  );
}

/** Ticket-style header for the selected day: big date number, weekday and month, match count. */
function DayHeader({ day, month, items }: { day: string | null; month: string; items: CalendarItem[] }) {
  if (!day) return <h2 id="day-heading" className="font-display text-2xl font-extrabold uppercase">{monthLabel(month)}</h2>;
  const d = asDate(day);
  return (
    <div className="flex items-center gap-4 rounded-2xl border bg-card p-3 pr-4">
      <div key={day} className="animate-pop grid w-16 shrink-0 place-items-center rounded-xl bg-night py-2 text-white">
        <span className="text-[10px] font-bold uppercase tracking-widest text-gold">{d.toLocaleDateString("en-GB", { month: "short" })}</span>
        <span className="font-score text-4xl leading-none">{d.getDate()}</span>
      </div>
      <div className="min-w-0">
        <h2 id="day-heading" className="font-display text-2xl font-extrabold uppercase leading-none">{d.toLocaleDateString("en-GB", { weekday: "long" })}</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {dayLabel(day).replace(/^\w+ /, "")} · {items.length ? `${items.length} match${items.length === 1 ? "" : "es"}` : "no matches"}
        </p>
      </div>
      {items.some(isFinal) && <span className="ml-auto text-2xl" title="Final" aria-hidden>🏆</span>}
    </div>
  );
}

function MonthGrid({ month, today, byDay, selected, loading, onSelect }: {
  month: string; today: string; byDay: Map<string, CalendarItem[]>; selected: string | null; loading: boolean; onSelect: (day: string) => void;
}) {
  const [y, m] = month.split("-").map(Number);
  const daysInMonth = new Date(y, m, 0).getDate();
  const lead = (new Date(y, m - 1, 1).getDay() + 6) % 7; // Monday first
  const cells = [...Array(lead).fill(null), ...Array.from({ length: daysInMonth }, (_, i) => `${month}-${pad(i + 1)}`)];

  return (
    <div key={month} className={cn("animate-fade rounded-2xl border bg-card p-2 shadow-sm sm:p-3", loading && "opacity-60")} aria-busy={loading}>
      <div className="grid grid-cols-7 gap-1 text-center font-display text-sm font-extrabold uppercase tracking-wider text-muted-foreground" aria-hidden>
        {WEEKDAYS.map((d, i) => <div key={d} className={cn("py-1.5", i >= 5 && "text-pitch")}>{d}</div>)}
      </div>
      <div className="grid grid-cols-7 gap-1">
        {cells.map((day, i) => {
          if (!day) return <div key={`blank-${i}`} className="rounded-xl bg-muted/30" />;
          const items = byDay.get(day) ?? [];
          const live = items.some((x) => x.status === "live");
          const final = items.some(isFinal);
          const knockout = items.some(isKnockout);
          const weekend = i % 7 >= 5;
          const n = Number(day.slice(8));
          return (
            <button
              key={day}
              type="button"
              onClick={() => onSelect(day)}
              aria-pressed={selected === day}
              aria-label={`${dayLabel(day)}: ${items.length ? `${items.length} match${items.length === 1 ? "" : "es"}${live ? ", one live now" : ""}${final ? ", a final" : ""}` : "no matches"}`}
              className={cn(
                "group relative flex min-h-16 flex-col items-stretch overflow-hidden rounded-xl border p-1 text-left text-xs transition sm:min-h-28 sm:p-1.5",
                "focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/60",
                items.length ? "border-border bg-card hover:-translate-y-0.5 hover:border-pitch/60 hover:shadow-md" : "border-transparent text-muted-foreground hover:bg-muted/60",
                weekend && !items.length && "bg-muted/40",
                knockout && "border-gold/70 bg-gold/5",
                live && "animate-glow border-leather/60",
                selected === day && "border-pitch bg-pitch/[0.06] shadow-md ring-2 ring-pitch/40",
              )}
            >
              <span className="flex items-center justify-between">
                <span
                  className={cn(
                    "font-score grid size-7 place-items-center rounded-full text-base leading-none sm:text-lg",
                    day === today && "bg-night text-gold shadow",
                    selected === day && day !== today && "bg-pitch text-white",
                  )}
                >
                  {n}
                </span>
                {final ? <span aria-hidden className="hidden text-base sm:block">🏆</span> : knockout && <span aria-hidden className="hidden size-2 rounded-full bg-gold sm:block" />}
              </span>
              {items.length > 0 && (
                <>
                  {/* Phones: one dot per match (up to 3). */}
                  <span className="mt-auto flex gap-0.5 sm:hidden" aria-hidden>
                    {items.slice(0, 3).map((x) => <span key={x.id} className={cn("size-1.5 rounded-full", dotClass(x))} />)}
                  </span>
                  {/* Larger screens: the first two matchups. */}
                  <span className="mt-1 hidden space-y-1 sm:block" aria-hidden>
                    {items.slice(0, 2).map((x) => <Chip key={x.id} item={x} />)}
                    {items.length > 2 && <span className="block px-1 font-medium text-muted-foreground">+{items.length - 2} more</span>}
                  </span>
                </>
              )}
            </button>
          );
        })}
      </div>
      <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 px-1 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full bg-zinc-400" aria-hidden /> Result (winner in bold)</span>
        <span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full bg-leather" aria-hidden /> Live</span>
        <span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full border border-dashed border-pitch" aria-hidden /> Upcoming</span>
        <span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full bg-gold" aria-hidden /> Knockout</span>
        <span className="inline-flex items-center gap-1.5"><span aria-hidden>🏆</span> Final</span>
        <span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full bg-night" aria-hidden /> Today</span>
      </p>
    </div>
  );
}

/** One matchup in a day cell: league bar, team codes underlined in team colour, winner in bold, start time for fixtures. */
function Chip({ item: x }: { item: CalendarItem }) {
  const won = (i: 0 | 1) => x.winnerId !== null && x.teams[i].id === x.winnerId;
  const lost = (i: 0 | 1) => x.winnerId !== null && x.teams[i].id !== x.winnerId;
  const team = (i: 0 | 1) => (
    <span
      className={cn("border-b-2 leading-tight", won(i) && "font-extrabold", lost(i) && "opacity-55")}
      style={{ borderColor: teamColor(x.teams[i].name) }}
    >
      {x.teams[i].shortName}
    </span>
  );
  return (
    <span
      className={cn(
        "flex items-center gap-1 overflow-hidden whitespace-nowrap rounded-md py-0.5 pr-1 text-[11px] font-semibold",
        x.status === "live" && "bg-leather text-white",
        x.status === "upcoming" && "bg-pitch/5 text-foreground outline-1 -outline-offset-1 outline-dashed outline-pitch/50",
        x.status === "result" && "bg-muted text-foreground",
      )}
    >
      <span className="w-[3px] shrink-0 self-stretch" style={{ background: x.status === "live" ? "white" : leagueColor(x.league.id) }} />
      <span className="flex min-w-0 flex-col">
        <span className="flex items-center gap-1">
          {team(0)}
          <span className="text-[9px] font-normal opacity-60">v</span>
          {team(1)}
        </span>
        {x.status === "upcoming" && x.startsAt && <span className="text-[9px] font-normal text-muted-foreground">{formatTime(x.startsAt)}</span>}
      </span>
    </span>
  );
}

const dotClass = (x: CalendarItem) => (x.status === "live" ? "bg-leather" : x.status === "upcoming" ? "bg-pitch" : "bg-zinc-400");
