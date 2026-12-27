// Brand artwork drawn in SVG: the cricket-ball mark and logo, stumps for illustrations, and league crests.
import { cn } from "cn";

export function BallMark({ className, title }: { className?: string; title?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} role={title ? "img" : undefined} aria-hidden={title ? undefined : true} aria-label={title}>
      <defs>
        <radialGradient id="ball-shine" cx="35%" cy="30%" r="70%">
          <stop offset="0" stopColor="#e2483f" />
          <stop offset="0.55" stopColor="#b3202c" />
          <stop offset="1" stopColor="#7c1220" />
        </radialGradient>
      </defs>
      <circle cx="16" cy="16" r="15" fill="url(#ball-shine)" />
      <path d="M10 2.6C15.6 9 15.6 23 10 29.4" fill="none" stroke="#f3e3c3" strokeWidth="1.3" strokeLinecap="round" />
      <path d="M22 2.6C16.4 9 16.4 23 22 29.4" fill="none" stroke="#f3e3c3" strokeWidth="1.3" strokeLinecap="round" />
      <path d="M11.9 3.8C16.9 10 16.9 22 11.9 28.2" fill="none" stroke="#f3e3c3" strokeWidth="1" strokeDasharray="1.1 1.6" opacity="0.8" />
      <path d="M20.1 3.8C15.1 10 15.1 22 20.1 28.2" fill="none" stroke="#f3e3c3" strokeWidth="1" strokeDasharray="1.1 1.6" opacity="0.8" />
      <ellipse cx="11" cy="9" rx="3.2" ry="2" fill="#fff" opacity="0.18" transform="rotate(-30 11 9)" />
    </svg>
  );
}

export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn("group inline-flex items-center gap-2", className)}>
      <BallMark className="size-8 transition-transform duration-700 group-hover:rotate-[360deg]" />
      <span className="hidden items-baseline gap-1.5 sm:inline-flex">
        <span className="font-display text-2xl font-extrabold uppercase leading-none tracking-wide">Krikbuzz</span>
        <span className="rounded-sm bg-leather px-1 py-0.5 text-[10px] font-bold uppercase leading-none tracking-widest text-white">Live</span>
      </span>
    </span>
  );
}

/** Three stumps and bails, drawn in currentColor. */
export function Stumps({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 88" className={className} aria-hidden fill="currentColor">
      <rect x="9" y="12" width="7" height="74" rx="3.5" />
      <rect x="28.5" y="12" width="7" height="74" rx="3.5" />
      <rect x="48" y="12" width="7" height="74" rx="3.5" />
      <rect x="7" y="6" width="25" height="4" rx="2" />
      <rect x="32" y="6" width="25" height="4" rx="2" />
    </svg>
  );
}

const CREST: Record<string, { fill: string; ring: string; text: string }> = {
  ipl: { fill: "#233f99", ring: "#f59e0b", text: "IPL" },
  bbl: { fill: "#0d7f86", ring: "#f472b6", text: "BBL" },
  t20wc: { fill: "#6b2a87", ring: "#22d3ee", text: "T20" },
  odiwc: { fill: "#8a5a12", ring: "#fde68a", text: "ODI" },
  t20i: { fill: "#334155", ring: "#94a3b8", text: "T20I" },
};

export const leagueColor = (id: string) => CREST[id]?.fill ?? "#475569";

/** A shield with the league's initials; our own artwork, not the competitions' logos. */
export function LeagueCrest({ id, className }: { id: string; className?: string }) {
  const c = CREST[id] ?? { fill: "#475569", ring: "#cbd5e1", text: id.slice(0, 3).toUpperCase() };
  return (
    <svg viewBox="0 0 48 54" className={className} aria-hidden>
      <path d="M24 2 44 8.5V26c0 13-9 21.5-20 26C13 47.5 4 39 4 26V8.5Z" fill={c.fill} />
      <path d="M24 6.5 40 11.6V26c0 10.6-7.2 17.6-16 21.6C15.2 43.6 8 36.6 8 26V11.6Z" fill="none" stroke={c.ring} strokeWidth="1.6" opacity="0.9" />
      <path d="M14 36.5h20" stroke={c.ring} strokeWidth="1.6" strokeLinecap="round" opacity="0.7" />
      <text x="24" y="30" textAnchor="middle" fill="#fff" style={{ font: `800 ${c.text.length > 3 ? 11 : 13}px var(--font-display)`, letterSpacing: "0.04em" }}>
        {c.text}
      </text>
    </svg>
  );
}
