// Full scorecard for one innings: batting, extras, did not bat, fall of wickets, bowling and partnerships.
import type { InningsCard } from "../../../shared/history";

export function InningsScorecard({ inn }: { inn: InningsCard }) {
  const ex = inn.extras;
  const extrasDetail = [ex.byes && `b ${ex.byes}`, ex.legbyes && `lb ${ex.legbyes}`, ex.wides && `w ${ex.wides}`, ex.noballs && `nb ${ex.noballs}`, ex.penalty && `pen ${ex.penalty}`].filter(Boolean).join(", ");
  const topPartnership = Math.max(1, ...inn.partnerships.map((p) => p.runs));

  return (
    <section aria-label={`${inn.team.name} innings`} className="space-y-4">
      <h3 className="flex flex-wrap items-baseline justify-between gap-2 text-lg font-semibold">
        <span>{inn.team.name}{inn.superOver && <span className="ml-2 text-sm font-normal text-muted-foreground">(super over)</span>}</span>
        <span className="tabular-nums">{inn.runs}/{inn.wickets} <span className="text-sm font-normal text-muted-foreground">({inn.overs} ov{inn.target ? `, target ${inn.target}` : ""})</span></span>
      </h3>

      <div className="overflow-x-auto rounded-xl border bg-card">
        <table className="w-full min-w-[520px] text-sm tabular-nums">
          <caption className="sr-only">{inn.team.name} batting</caption>
          <thead className="border-b text-xs text-muted-foreground">
            <tr>
              <th scope="col" className="px-3 py-2 text-left font-medium">Batter</th>
              <th scope="col" className="px-2 py-2 text-right font-medium">R</th>
              <th scope="col" className="px-2 py-2 text-right font-medium">B</th>
              <th scope="col" className="px-2 py-2 text-right font-medium">4s</th>
              <th scope="col" className="px-2 py-2 text-right font-medium">6s</th>
              <th scope="col" className="px-3 py-2 text-right font-medium">SR</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {inn.batting.map((b) => (
              <tr key={b.playerId}>
                <th scope="row" className="px-3 py-2 text-left font-normal">
                  <span className="font-medium">{b.name}</span>
                  <span className="block text-xs text-muted-foreground">{b.dismissal}</span>
                </th>
                <td className="px-2 py-2 text-right font-semibold">{b.runs}</td>
                <td className="px-2 py-2 text-right text-muted-foreground">{b.balls}</td>
                <td className="px-2 py-2 text-right text-muted-foreground">{b.fours}</td>
                <td className="px-2 py-2 text-right text-muted-foreground">{b.sixes}</td>
                <td className="px-3 py-2 text-right text-muted-foreground">{b.strikeRate.toFixed(1)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot className="border-t text-sm">
            <tr>
              <th scope="row" className="px-3 py-2 text-left font-normal">Extras <span className="text-xs text-muted-foreground">{extrasDetail && `(${extrasDetail})`}</span></th>
              <td className="px-2 py-2 text-right font-semibold" colSpan={1}>{ex.total}</td>
              <td colSpan={4} />
            </tr>
            <tr>
              <th scope="row" className="px-3 py-2 text-left font-semibold">Total</th>
              <td className="px-2 py-2 text-right font-bold" colSpan={1}>{inn.runs}/{inn.wickets}</td>
              <td colSpan={4} className="px-3 py-2 text-right text-muted-foreground">{inn.overs} overs</td>
            </tr>
          </tfoot>
        </table>
      </div>
      {inn.didNotBat.length > 0 && <p className="text-sm"><span className="text-muted-foreground">Did not bat:</span> {inn.didNotBat.join(", ")}</p>}
      {inn.fallOfWickets.length > 0 && (
        <p className="text-sm">
          <span className="text-muted-foreground">Fall of wickets:</span>{" "}
          {inn.fallOfWickets.map((f) => `${f.wicket}-${f.score} (${f.player}, ${f.over})`).join(", ")}
        </p>
      )}

      <div className="overflow-x-auto rounded-xl border bg-card">
        <table className="w-full min-w-[520px] text-sm tabular-nums">
          <caption className="sr-only">Bowling against {inn.team.name}</caption>
          <thead className="border-b text-xs text-muted-foreground">
            <tr>
              <th scope="col" className="px-3 py-2 text-left font-medium">Bowler</th>
              <th scope="col" className="px-2 py-2 text-right font-medium">O</th>
              <th scope="col" className="px-2 py-2 text-right font-medium">M</th>
              <th scope="col" className="px-2 py-2 text-right font-medium">R</th>
              <th scope="col" className="px-2 py-2 text-right font-medium">W</th>
              <th scope="col" className="px-2 py-2 text-right font-medium">Econ</th>
              <th scope="col" className="px-2 py-2 text-right font-medium"><abbr title="Dot balls">0s</abbr></th>
              <th scope="col" className="px-3 py-2 text-right font-medium"><abbr title="Wides / no-balls">Wd/Nb</abbr></th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {inn.bowling.map((w) => (
              <tr key={w.playerId}>
                <th scope="row" className="px-3 py-2 text-left font-medium">{w.name}</th>
                <td className="px-2 py-2 text-right">{w.overs}</td>
                <td className="px-2 py-2 text-right text-muted-foreground">{w.maidens}</td>
                <td className="px-2 py-2 text-right">{w.runs}</td>
                <td className="px-2 py-2 text-right font-semibold">{w.wickets}</td>
                <td className="px-2 py-2 text-right text-muted-foreground">{w.economy.toFixed(2)}</td>
                <td className="px-2 py-2 text-right text-muted-foreground">{w.dots}</td>
                <td className="px-3 py-2 text-right text-muted-foreground">{w.wides}/{w.noballs}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {inn.partnerships.length > 0 && (
        <div>
          <h4 className="mb-2 text-sm font-semibold">Partnerships</h4>
          <ul className="space-y-1.5 text-sm">
            {inn.partnerships.map((p) => (
              <li key={p.wicket} className="grid grid-cols-[2.5rem_1fr_4.5rem] items-center gap-2">
                <span className="text-xs text-muted-foreground">{p.wicket}{p.wicket === 1 ? "st" : p.wicket === 2 ? "nd" : p.wicket === 3 ? "rd" : "th"}</span>
                <span className="min-w-0">
                  <span className="block truncate text-xs">{p.batters.join(" & ")}</span>
                  <span className="mt-0.5 block h-1.5 rounded-full bg-muted">
                    <span className="block h-1.5 rounded-full bg-emerald-600" style={{ width: `${(p.runs / topPartnership) * 100}%` }} />
                  </span>
                </span>
                <span className="text-right tabular-nums"><strong>{p.runs}</strong> <span className="text-xs text-muted-foreground">({p.balls})</span></span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
