"use client";
// Accessible tabs: arrow keys move between tabs; visited panels stay mounted (chat keeps its scroll), unvisited ones aren't rendered.
import { cn } from "cn";
import { useId, useRef, useState } from "react";

export interface TabDef { id: string; label: React.ReactNode; panel: React.ReactNode }

export function Tabs({ tabs, label, initial, onChange }: { tabs: TabDef[]; label: string; initial?: string | null; onChange?: (id: string) => void }) {
  const first = tabs.find((t) => t.id === initial)?.id ?? tabs[0]?.id;
  const [active, setActive] = useState(first);
  const [visited, setVisited] = useState<Set<string>>(() => new Set(first ? [first] : []));
  const base = useId();
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const current = tabs.some((t) => t.id === active) ? active : tabs[0]?.id;
  const select = (id: string) => {
    setActive(id);
    setVisited((v) => (v.has(id) ? v : new Set(v).add(id)));
    onChange?.(id);
  };

  function onKey(e: React.KeyboardEvent, i: number) {
    const dir = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!dir) return;
    e.preventDefault();
    const n = (i + dir + tabs.length) % tabs.length;
    select(tabs[n].id);
    refs.current[n]?.focus();
  }

  return (
    <div>
      <div role="tablist" aria-label={label} className="mb-4 flex gap-1 overflow-x-auto rounded-full border bg-card p-1 shadow-sm">
        {tabs.map((t, i) => (
          <button
            key={t.id}
            ref={(el) => { refs.current[i] = el; }}
            role="tab"
            id={`${base}-tab-${t.id}`}
            aria-selected={current === t.id}
            aria-controls={`${base}-panel-${t.id}`}
            tabIndex={current === t.id ? 0 : -1}
            onClick={() => select(t.id)}
            onKeyDown={(e) => onKey(e, i)}
            className={cn(
              "flex-1 whitespace-nowrap rounded-full px-4 py-2 text-sm font-semibold transition-all duration-200 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/60",
              current === t.id ? "bg-night text-white shadow" : "text-muted-foreground hover:bg-muted hover:text-foreground",
            )}
          >
            {t.label}
          </button>
        ))}
      </div>
      {tabs.map((t) => (
        <div key={t.id} role="tabpanel" id={`${base}-panel-${t.id}`} aria-labelledby={`${base}-tab-${t.id}`} hidden={current !== t.id} className={current === t.id ? "animate-fade" : undefined}>
          {(visited.has(t.id) || current === t.id) && t.panel}
        </div>
      ))}
    </div>
  );
}
