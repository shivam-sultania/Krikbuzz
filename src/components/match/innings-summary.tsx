// G2: summary card for a finished innings: two sentences and three highlights, marked AI or auto-generated.
import type { InningsSummaryMessage } from "../../../shared/live";

export function InningsSummaryCard({ s }: { s: InningsSummaryMessage }) {
  return (
    <section aria-label={`Innings ${s.innings} summary`} className="animate-rise overflow-hidden rounded-2xl border bg-card">
      <header className="bg-stadium flex items-center justify-between gap-3 px-4 py-2.5 text-white">
        <h3 className="font-display text-lg font-extrabold uppercase tracking-wide">
          Innings {s.innings} · {s.team} <span className="text-gold">{s.score}</span>
        </h3>
        <span
          className="shrink-0 rounded-full bg-white/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-widest"
          title={s.source === "ai" ? "Written by AI (Gemini) from this match's ball data" : "Built automatically from the stats (AI unavailable)"}
        >
          {s.source === "ai" ? "✦ AI summary" : "Auto summary"}
        </span>
      </header>
      <div className="space-y-3 p-4">
        <p className="text-sm">{s.summary}</p>
        <ol className="space-y-2">
          {s.highlights.map((h, i) => (
            <li key={i} className="flex gap-2.5 text-sm">
              <span className="font-score grid size-6 shrink-0 place-items-center rounded-full bg-gold/20 text-sm text-night">{i + 1}</span>
              <span>{h}</span>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
