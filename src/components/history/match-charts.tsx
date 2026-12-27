"use client";
// Runs per over (Manhattan) and cumulative score (worm) for both teams, with hover tooltips and a table view.
import { useState } from "react";
import type { Ball } from "../../../shared/live";

interface OverPoint { over: number; runs: number; wickets: number; total: number }
interface Series { team: string; color: string; points: OverPoint[] }

const W = 720, H = 260, M = { top: 14, right: 64, bottom: 30, left: 40 };
const PW = W - M.left - M.right, PH = H - M.top - M.bottom;

function seriesFrom(balls: Ball[]): Series[] {
  return [1, 2].flatMap((inn, k) => {
    const bs = balls.filter((b) => b.innings === inn);
    if (!bs.length) return [];
    const byOver = new Map<number, OverPoint>();
    for (const b of bs) {
      const p = byOver.get(b.over) ?? { over: b.over + 1, runs: 0, wickets: 0, total: 0 };
      p.runs += b.runs.total;
      if (b.event === "wicket") p.wickets++;
      p.total = b.score.runs;
      byOver.set(b.over, p);
    }
    return [{ team: bs[0].battingTeam, color: k === 0 ? "var(--series-1)" : "var(--series-2)", points: [...byOver.values()].sort((a, b) => a.over - b.over) }];
  });
}

function niceMax(v: number) {
  const step = v <= 12 ? 4 : v <= 24 ? 6 : v <= 60 ? 10 : v <= 150 ? 25 : 50;
  return { max: Math.max(step, Math.ceil(v / step) * step), step };
}

/** A bar with 4px rounded top corners, anchored to the baseline. */
function barPath(x: number, y: number, w: number, h: number) {
  const r = Math.min(4, w / 2, h);
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}

function Legend({ series }: { series: Series[] }) {
  return (
    <ul className="flex flex-wrap gap-4 text-xs text-muted-foreground" aria-hidden>
      {series.map((s) => (
        <li key={s.team} className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm" style={{ background: s.color }} />{s.team}</li>
      ))}
    </ul>
  );
}

function Tooltip({ x, lines, title }: { x: number; title: string; lines: string[] }) {
  return (
    <div
      className="pointer-events-none absolute top-2 z-10 rounded-lg border bg-popover px-3 py-2 text-xs shadow-md"
      style={{ left: `${(x / W) * 100}%`, transform: x > W / 2 ? "translateX(calc(-100% - 12px))" : "translateX(12px)" }}
    >
      <p className="font-semibold">{title}</p>
      {lines.map((l) => <p key={l} className="tabular-nums text-muted-foreground">{l}</p>)}
    </div>
  );
}

function Manhattan({ series, overs }: { series: Series[]; overs: number }) {
  const [hover, setHover] = useState<number | null>(null);
  const { max, step } = niceMax(Math.max(1, ...series.flatMap((s) => s.points.map((p) => p.runs))));
  const slot = PW / overs;
  const gap = 2;
  const bw = Math.max(2, Math.min(14, (slot - 6) / series.length - gap));
  const y = (v: number) => M.top + PH - (v / max) * PH;
  const ticks = Array.from({ length: max / step + 1 }, (_, i) => i * step);
  const labelEvery = overs > 25 ? 5 : overs > 12 ? 2 : 1;

  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Runs per over for each team; wickets marked with dots">
        {ticks.map((t) => (
          <g key={t}>
            <line x1={M.left} x2={W - M.right} y1={y(t)} y2={y(t)} className="stroke-border" strokeWidth={1} />
            <text x={M.left - 6} y={y(t)} dy="0.32em" textAnchor="end" className="fill-muted-foreground text-[11px]">{t}</text>
          </g>
        ))}
        {Array.from({ length: overs }, (_, i) => {
          const cx = M.left + slot * i + slot / 2;
          const groupW = series.length * bw + (series.length - 1) * gap;
          return (
            <g key={i}>
              {series.map((s, k) => {
                const p = s.points.find((q) => q.over === i + 1);
                if (!p) return null;
                const x = cx - groupW / 2 + k * (bw + gap);
                return (
                  <g key={s.team}>
                    {p.runs > 0 && <path d={barPath(x, y(p.runs), bw, M.top + PH - y(p.runs))} style={{ fill: s.color }} opacity={hover === null || hover === i ? 1 : 0.45} />}
                    {Array.from({ length: p.wickets }, (_, w) => (
                      <circle key={w} cx={x + bw / 2} cy={y(p.runs) - 6 - w * 9} r={4} className="fill-red-600 stroke-background" strokeWidth={2} />
                    ))}
                  </g>
                );
              })}
              {(i + 1) % labelEvery === 0 || i === 0 ? (
                <text x={cx} y={H - M.bottom + 16} textAnchor="middle" className="fill-muted-foreground text-[11px]">{i + 1}</text>
              ) : null}
              <rect x={M.left + slot * i} y={M.top} width={slot} height={PH} fill="transparent" onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} />
            </g>
          );
        })}
        <line x1={M.left} x2={W - M.right} y1={M.top + PH} y2={M.top + PH} className="stroke-muted-foreground" strokeWidth={1} />
        <text x={M.left + PW / 2} y={H - 2} textAnchor="middle" className="fill-muted-foreground text-[11px]">Over</text>
      </svg>
      {hover !== null && (
        <Tooltip
          x={M.left + slot * hover + slot / 2}
          title={`Over ${hover + 1}`}
          lines={series.map((s) => {
            const p = s.points.find((q) => q.over === hover + 1);
            return `${s.team}: ${p ? `${p.runs} run${p.runs === 1 ? "" : "s"}${p.wickets ? `, ${p.wickets} wkt` : ""}` : "–"}`;
          })}
        />
      )}
    </div>
  );
}

function Worm({ series, overs }: { series: Series[]; overs: number }) {
  const [hover, setHover] = useState<number | null>(null);
  const { max, step } = niceMax(Math.max(1, ...series.flatMap((s) => s.points.map((p) => p.total))));
  const x = (over: number) => M.left + (over / overs) * PW;
  const y = (v: number) => M.top + PH - (v / max) * PH;
  const ticks = Array.from({ length: max / step + 1 }, (_, i) => i * step);
  const labelEvery = overs > 25 ? 10 : 5;
  // Keep end labels apart when both teams finish close together.
  const ends = series.map((s) => ({ s, y: y(s.points.at(-1)!.total), x: x(s.points.at(-1)!.over) }));
  if (ends.length === 2 && Math.abs(ends[0].y - ends[1].y) < 14) {
    const [hi, lo] = ends[0].y < ends[1].y ? [ends[0], ends[1]] : [ends[1], ends[0]];
    hi.y -= 7; lo.y += 7;
  }

  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Cumulative score by over for each team; wickets marked with dots">
        {ticks.map((t) => (
          <g key={t}>
            <line x1={M.left} x2={W - M.right} y1={y(t)} y2={y(t)} className="stroke-border" strokeWidth={1} />
            <text x={M.left - 6} y={y(t)} dy="0.32em" textAnchor="end" className="fill-muted-foreground text-[11px]">{t}</text>
          </g>
        ))}
        {Array.from({ length: Math.floor(overs / labelEvery) + 1 }, (_, i) => i * labelEvery).map((o) => (
          <text key={o} x={x(o)} y={H - M.bottom + 16} textAnchor="middle" className="fill-muted-foreground text-[11px]">{o}</text>
        ))}
        <line x1={M.left} x2={W - M.right} y1={M.top + PH} y2={M.top + PH} className="stroke-muted-foreground" strokeWidth={1} />
        {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={M.top} y2={M.top + PH} className="stroke-muted-foreground" strokeDasharray="3 3" />}
        {series.map((s) => (
          <g key={s.team}>
            <polyline
              points={[`${x(0)},${y(0)}`, ...s.points.map((p) => `${x(p.over)},${y(p.total)}`)].join(" ")}
              fill="none" style={{ stroke: s.color }} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round"
            />
            {s.points.filter((p) => p.wickets > 0).map((p) => (
              <circle key={p.over} cx={x(p.over)} cy={y(p.total)} r={4.5} className="fill-red-600 stroke-background" strokeWidth={2} />
            ))}
          </g>
        ))}
        {ends.map((e) => (
          <text key={e.s.team} x={e.x + 8} y={e.y} dy="0.32em" className="fill-foreground text-[11px] font-semibold">{e.s.points.at(-1)!.total}</text>
        ))}
        <rect
          x={M.left} y={M.top} width={PW} height={PH} fill="transparent"
          onMouseMove={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            setHover(Math.max(1, Math.min(overs, Math.round(((e.clientX - r.left) / r.width) * overs))));
          }}
          onMouseLeave={() => setHover(null)}
        />
        <text x={M.left + PW / 2} y={H - 2} textAnchor="middle" className="fill-muted-foreground text-[11px]">Over</text>
      </svg>
      {hover !== null && (
        <Tooltip
          x={x(hover)}
          title={`After ${hover} over${hover === 1 ? "" : "s"}`}
          lines={series.map((s) => {
            const upto = s.points.filter((p) => p.over <= hover);
            const p = upto.at(-1);
            return `${s.team}: ${p ? `${p.total}/${upto.reduce((n, q) => n + q.wickets, 0)}` : "–"}`;
          })}
        />
      )}
    </div>
  );
}

export function MatchCharts({ balls, oversLimit }: { balls: Ball[]; oversLimit: number }) {
  const series = seriesFrom(balls);
  if (!series.length) return <p className="text-sm text-muted-foreground">No ball-by-ball data for this match.</p>;
  const overs = Math.max(oversLimit, ...series.flatMap((s) => s.points.map((p) => p.over)));

  return (
    <div className="space-y-6">
      <section className="rounded-xl border bg-card p-4" aria-labelledby="manhattan-h">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h3 id="manhattan-h" className="font-semibold">Runs per over</h3>
          <Legend series={series} />
        </div>
        <Manhattan series={series} overs={overs} />
        <p className="mt-1 text-xs text-muted-foreground">Red dots mark wickets.</p>
      </section>
      <section className="rounded-xl border bg-card p-4" aria-labelledby="worm-h">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h3 id="worm-h" className="font-semibold">Score progression</h3>
          <Legend series={series} />
        </div>
        <Worm series={series} overs={overs} />
      </section>
      <details className="rounded-xl border bg-card p-4">
        <summary className="cursor-pointer text-sm font-medium">Show chart data as a table</summary>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-sm tabular-nums">
            <caption className="sr-only">Runs, wickets and score after each over</caption>
            <thead className="text-xs text-muted-foreground">
              <tr>
                <th scope="col" className="py-1 text-left font-medium">Over</th>
                {series.map((s) => <th key={s.team} scope="col" className="py-1 text-right font-medium">{s.team}</th>)}
              </tr>
            </thead>
            <tbody className="divide-y">
              {Array.from({ length: overs }, (_, i) => (
                <tr key={i}>
                  <th scope="row" className="py-1 text-left font-normal">{i + 1}</th>
                  {series.map((s) => {
                    const p = s.points.find((q) => q.over === i + 1);
                    return <td key={s.team} className="py-1 text-right">{p ? `${p.runs}${p.wickets ? ` (${p.wickets}w)` : ""} → ${p.total}` : "–"}</td>;
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
