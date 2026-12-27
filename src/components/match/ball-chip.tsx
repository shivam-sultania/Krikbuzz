import { cn } from "cn";
import type { Ball } from "../../../shared/live";

export function chipText(b: Ball): string {
  const t = b.runs.total;
  switch (b.event) {
    case "wicket": return "W";
    case "six": return "6";
    case "four": return "4";
    case "wide": return t > 1 ? `${t}wd` : "wd";
    case "noball": return t > 1 ? `nb${t - 1}` : "nb";
    case "bye": return `${t}b`;
    case "legbye": return `${t}lb`;
    case "run": return String(b.runs.batter);
    default: return "•";
  }
}

const STYLE: Record<Ball["event"], string> = {
  dot: "bg-muted text-muted-foreground",
  run: "bg-secondary text-foreground ring-1 ring-border",
  four: "bg-sky-600 text-white shadow-[0_2px_0_rgb(3_105_161)]",
  six: "bg-violet-600 text-white shadow-[0_2px_0_rgb(91_33_182)]",
  wicket: "bg-leather text-white shadow-[0_2px_0_rgb(127_29_29)]",
  wide: "bg-amber-100 text-amber-900 ring-1 ring-amber-300 dark:bg-amber-900/40 dark:text-amber-100",
  noball: "bg-amber-100 text-amber-900 ring-1 ring-amber-300 dark:bg-amber-900/40 dark:text-amber-100",
  bye: "bg-background text-muted-foreground ring-1 ring-border",
  legbye: "bg-background text-muted-foreground ring-1 ring-border",
};

export function BallChip({ ball, fresh, onSelect, selected }: { ball: Ball; fresh?: boolean; onSelect?: () => void; selected?: boolean }) {
  // A button only when tapping it does something (shows the commentary); otherwise a plain label.
  const Tag = onSelect ? "button" : "span";
  return (
    <Tag
      {...(onSelect ? { type: "button" as const, onClick: onSelect, "aria-pressed": selected } : { role: "img" })}
      aria-label={`${ball.label}: ${ball.commentary ?? chipText(ball)}`}
      className={cn(
        "inline-flex size-9 shrink-0 items-center justify-center rounded-full text-xs font-semibold tabular-nums transition",
        "focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/60",
        STYLE[ball.event],
        selected && "ring-2 ring-foreground",
        fresh && "animate-pop",
      )}
    >
      {chipText(ball)}
    </Tag>
  );
}
