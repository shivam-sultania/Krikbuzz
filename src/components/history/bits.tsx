// Small shared pieces for the historical pages.
import Link from "next/link";
import { cn } from "cn";
import type { InningsLine, MatchSummary, PlayerLine, TeamRef } from "../../../shared/history";
import { teamColor } from "@/lib/team-colors";

export function TeamBadge({ team, className }: { team: TeamRef; className?: string }) {
  return (
    <span className={cn("inline-flex min-w-11 items-center justify-center gap-1.5 rounded-md border bg-card px-1.5 py-0.5 text-xs font-bold tracking-wide", className)} title={team.name}>
      <span className="size-2 shrink-0 rounded-full ring-1 ring-black/10" style={{ background: teamColor(team.name) }} aria-hidden />
      {team.shortName}
    </span>
  );
}

export const formatDate = (iso: string) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

function inningsFor(m: MatchSummary, teamId: number): InningsLine[] {
  return m.innings.filter((i) => i.team.id === teamId && !i.superOver);
}

export function MatchCard({ match }: { match: MatchSummary }) {
  const label = match.stage ?? (match.group ? `Group ${match.group}` : match.matchNumber ? `Match ${match.matchNumber}` : null);
  return (
    <Link
      href={`/match?id=${match.id}`}
      className="card-lift block rounded-xl border bg-card p-4 hover:border-emerald-600 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/60"
    >
      <p className="flex flex-wrap justify-between gap-2 text-xs text-muted-foreground">
        <span>{label && <span className={cn("mr-1.5 font-semibold", match.isPlayoff && "text-emerald-700 dark:text-emerald-400")}>{label}</span>}{match.city ?? match.venue}</span>
        <span>{formatDate(match.date)}</span>
      </p>
      <div className="mt-2 space-y-1">
        {[match.team1, match.team2].map((t) => (
          <p key={t.id} className={cn("flex items-center justify-between gap-3 text-sm", match.winnerId === t.id ? "font-semibold" : match.winnerId ? "text-muted-foreground" : "")}>
            <span className="flex min-w-0 items-center gap-2"><TeamBadge team={t} /><span className="truncate">{t.name}</span></span>
            <span className="shrink-0 tabular-nums">
              {inningsFor(match, t.id).map((i) => `${i.runs}/${i.wickets}`).join(" & ") || "–"}
              {inningsFor(match, t.id)[0] && <span className="ml-1 text-xs font-normal text-muted-foreground">({inningsFor(match, t.id)[0].overs})</span>}
            </span>
          </p>
        ))}
      </div>
      <p className="mt-2 text-xs">{match.resultText}</p>
    </Link>
  );
}

export function Leaders({ title, lines, unit }: { title: string; lines: PlayerLine[]; unit?: string }) {
  return (
    <section className="rounded-xl border bg-card p-4" aria-label={title}>
      <h3 className="text-sm font-semibold">{title}</h3>
      {lines.length === 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">No data.</p>
      ) : (
        <ol className="mt-2 space-y-1.5 text-sm">
          {lines.map((l, i) => (
            <li key={`${l.playerId}-${i}`} className="flex items-baseline gap-2">
              <span className="w-4 text-right text-xs tabular-nums text-muted-foreground">{i + 1}</span>
              <span className="min-w-0 flex-1">
                <span className="font-medium">{l.name}</span> <span className="text-xs text-muted-foreground">{l.team.shortName}</span>
                <span className="block truncate text-xs text-muted-foreground">{l.detail}</span>
              </span>
              <span className="font-semibold tabular-nums">{l.value}{unit}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
