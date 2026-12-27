// Collectible-style player cards: Commons photo (or a monogram) on the team colour, frame by tier, stats from real data.
import { cn } from "cn";
import type { PlayerPhoto, PlayerLine, TeamRef } from "../../../shared/history";
import { teamColor } from "@/lib/team-colors";
import { BallMark, Stumps } from "../brand";

export type CardFrame = "gold" | "silver" | "team";

const FRAMES: Record<Exclude<CardFrame, "team">, string> = {
  gold: "linear-gradient(135deg, #f8dc85, #b8862b 30%, #fbe9a6 55%, #a8741c 80%, #f1cf6a)",
  silver: "linear-gradient(135deg, #f3f4f6, #9ca3af 35%, #f9fafb 60%, #6b7280 85%, #e5e7eb)",
};

const frameBackground = (frame: CardFrame, color: string) =>
  frame === "team" ? `linear-gradient(135deg, ${color}, color-mix(in oklab, ${color} 40%, white) 50%, ${color})` : FRAMES[frame];

/** "SP Narine" -> "SN": first letter of the first and last parts of the name. */
const initialsOf = (name: string) => {
  const parts = name.split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts.at(-1)![0] : "")).toUpperCase();
};

/** Team-colour panel with the player's photo, or their initials when we have none. */
function Portrait({ name, photo, color, className, monogram = "size-20 text-4xl", children }: {
  name: string; photo?: PlayerPhoto | null; color: string; className?: string; monogram?: string; children?: React.ReactNode;
}) {
  return (
    <div
      className={cn("relative flex items-center justify-center overflow-hidden", className)}
      style={{ background: `linear-gradient(160deg, color-mix(in oklab, ${color} 85%, white), ${color} 55%, color-mix(in oklab, ${color} 70%, black))` }}
    >
      <span aria-hidden className="absolute inset-0 bg-[repeating-linear-gradient(100deg,rgb(255_255_255/0.07)_0_14px,transparent_14px_28px)]" />
      {photo ? (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element -- static export: no image optimiser */}
          <img src={photo.url} alt={name} loading="lazy" decoding="async" referrerPolicy="no-referrer" className="absolute inset-0 size-full object-cover object-[50%_22%] transition-transform duration-500 group-hover:scale-105" />
          <span aria-hidden className="absolute inset-x-0 bottom-0 h-1/2" style={{ background: `linear-gradient(to top, color-mix(in oklab, ${color} 85%, black), transparent)` }} />
        </>
      ) : (
        <>
          <Stumps className="absolute bottom-0 left-3 h-16 text-white/15" />
          <span className={cn("relative grid place-items-center rounded-full border-2 border-white/70 bg-black/20 font-display font-extrabold text-white shadow-inner backdrop-blur-sm", monogram)}>
            {initialsOf(name)}
          </span>
        </>
      )}
      {children}
    </div>
  );
}

/** Author and licence of a Commons photo, linked to its file page. */
function PhotoCredit({ photo, className }: { photo: PlayerPhoto; className?: string }) {
  return (
    <a
      href={photo.page}
      target="_blank"
      rel="noreferrer"
      title={`Photo: ${photo.credit} (Wikimedia Commons)`}
      className={cn("relative z-10 block truncate text-[9px] leading-tight text-white/75 hover:text-white hover:underline", className)}
    >
      Photo: {photo.credit}
    </a>
  );
}

function Sheen() {
  return (
    <span
      aria-hidden
      className={cn(
        "pointer-events-none absolute inset-0 bg-[linear-gradient(115deg,transparent_35%,rgb(255_255_255/0.55)_47%,rgb(255_240_200/0.25)_52%,transparent_62%)]",
        "bg-[length:250%_100%] bg-[position:120%_0] transition-[background-position] duration-700 ease-out group-hover:bg-[position:-30%_0]",
      )}
    />
  );
}

export function PlayerCard({ award, player, unit, frame = "gold", index = 0 }: {
  award: string; player: PlayerLine; unit: string; frame?: CardFrame; index?: number;
}) {
  const color = teamColor(player.team.name);
  const stats = player.detail
    .split(" · ")
    .filter((s) => !s.endsWith(` ${unit}`))
    .map((s) => (unit === "wickets" ? s.replace(/ runs$/, " conceded") : s));
  return (
    <article
      aria-label={`${award}: ${player.name}, ${player.team.name}, ${player.value} ${unit}`}
      className="animate-rise group relative w-full rounded-[18px] p-[3px] shadow-[0_14px_30px_-18px_oklch(0.25_0.05_165/0.7)] transition-transform duration-300 hover:-translate-y-1.5 hover:-rotate-1"
      style={{ background: frameBackground(frame, color), "--i": index } as React.CSSProperties}
    >
      <div className="relative flex h-full flex-col overflow-hidden rounded-[15px] bg-card">
        <Portrait name={player.name} photo={player.photo} color={color} className="h-48">
          {!player.photo && <span aria-hidden className="font-score absolute -right-2 -bottom-4 text-8xl text-white/15">{player.value}</span>}
          <span className="absolute top-2 left-2 rounded-full bg-black/45 px-2 py-0.5 text-[10px] font-bold uppercase tracking-widest text-white backdrop-blur-sm">
            {award}
          </span>
          <span className="absolute top-2 right-2 rounded-md bg-white/90 px-1.5 py-0.5 text-[11px] font-extrabold tracking-wide text-night">{player.team.shortName}</span>
          {player.photo && <PhotoCredit photo={player.photo} className="absolute right-12 bottom-1 left-2" />}
        </Portrait>

        {/* Name plate and stats. */}
        <div className="relative flex flex-1 flex-col px-3 pt-2.5 pb-3">
          <BallMark className="absolute -top-4 right-3 size-8 drop-shadow" />
          <h3 className="font-display text-2xl font-extrabold uppercase leading-none">{player.name}</h3>
          <p className="truncate text-xs text-muted-foreground">{player.team.name}</p>
          <p className="mt-2 flex items-baseline gap-1.5">
            <span className="font-score text-5xl" style={{ color: `color-mix(in oklab, ${color} 80%, black)` }}>{player.value}</span>
            <span className="text-xs font-bold uppercase tracking-widest text-muted-foreground">{unit}</span>
          </p>
          {stats.length > 0 && (
            <ul className="mt-auto flex flex-wrap gap-1 pt-2">
              {stats.map((s) => <li key={s} className="rounded-md bg-muted px-1.5 py-0.5 text-[11px] font-semibold tabular-nums">{s}</li>)}
            </ul>
          )}
        </div>
        <Sheen />
      </div>
    </article>
  );
}

/** Small card for a squad grid: portrait, name and a few numbers. */
export function PlayerMiniCard({ name, team, photo, stats, index = 0 }: {
  name: string; team: TeamRef; photo?: PlayerPhoto | null; stats: { label: string; value: number | string }[]; index?: number;
}) {
  const color = teamColor(team.name);
  return (
    <article
      className="animate-rise group relative rounded-[14px] p-[2px] transition-transform duration-300 hover:-translate-y-1"
      style={{ background: frameBackground("team", color), "--i": Math.min(index, 12) } as React.CSSProperties}
    >
      <div className="relative flex h-full flex-col overflow-hidden rounded-[12px] bg-card">
        <Portrait name={name} photo={photo} color={color} className="h-32" monogram="size-14 text-2xl">
          {photo && <PhotoCredit photo={photo} className="absolute inset-x-1.5 bottom-0.5" />}
        </Portrait>
        <div className="px-2 pt-1.5 pb-2">
          <h3 className="truncate font-display text-lg font-extrabold uppercase leading-tight" title={name}>{name}</h3>
          <dl className="mt-1 grid grid-cols-3 gap-1 text-center">
            {stats.map((s) => (
              <div key={s.label} className="rounded-md bg-muted px-1 py-0.5">
                <dt className="text-[9px] font-bold uppercase tracking-wider text-muted-foreground">{s.label}</dt>
                <dd className="font-score text-base leading-tight tabular-nums">{s.value}</dd>
              </div>
            ))}
          </dl>
        </div>
        <Sheen />
      </div>
    </article>
  );
}

/** A row of cards: side-scrolling on phones, a wrapping grid on larger screens. */
export function CardRow({ children }: { children: React.ReactNode }) {
  return (
    <div className="-mx-4 overflow-x-auto px-4 pt-2 pb-3 sm:mx-0 sm:overflow-visible sm:px-0">
      <div className="grid auto-cols-[14.5rem] grid-flow-col gap-4 sm:auto-cols-auto sm:grid-flow-row sm:grid-cols-[repeat(auto-fill,minmax(13.5rem,15rem))]">{children}</div>
    </div>
  );
}
