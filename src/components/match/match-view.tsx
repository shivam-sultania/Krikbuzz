"use client";
// The live match page: scoreboard and overs on the left; predictions, chat and Ask on the right (tabs on phones).
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useMatchFeed, type CatchUp, type Connection } from "@/lib/use-match-feed";
import { Tabs } from "../tabs";
import { Ask } from "./ask";
import { Chat } from "./chat";
import { InningsSummaryCard } from "./innings-summary";
import { WicketAlerts } from "./wicket-alerts";
import { OverList } from "./over-list";
import { Predictions } from "./predictions";
import { Scoreboard } from "./scoreboard";

function useIsDesktop() {
  return useSyncExternalStore(
    (cb) => {
      const mq = window.matchMedia("(min-width: 1024px)");
      mq.addEventListener("change", cb);
      return () => mq.removeEventListener("change", cb);
    },
    () => window.matchMedia("(min-width: 1024px)").matches,
    () => false,
  );
}

function useOnline() {
  return useSyncExternalStore(
    (cb) => {
      window.addEventListener("online", cb);
      window.addEventListener("offline", cb);
      return () => { window.removeEventListener("online", cb); window.removeEventListener("offline", cb); };
    },
    () => navigator.onLine,
    () => true,
  );
}

function ConnectionBanner({ connection }: { connection: Connection }) {
  const online = useOnline();
  if (!online) {
    return (
      <div role="status" className="flex items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
        <span className="size-2 rounded-full bg-amber-500" aria-hidden />
        You&apos;re offline. Showing the last scorecard saved on this device; it catches up as soon as you&apos;re back online.
      </div>
    );
  }
  if (connection === "live") return null;
  return (
    <div role="status" className="flex items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100">
      <span className="size-2 animate-pulse rounded-full bg-amber-500" aria-hidden />
      {connection === "connecting" ? "Connecting to the live feed…" : "Connection lost, reconnecting… The scoreboard will catch up automatically."}
    </div>
  );
}

function CatchUpToast({ catchUp, onDismiss }: { catchUp: CatchUp; onDismiss: () => void }) {
  useEffect(() => {
    const t = setTimeout(onDismiss, 8000);
    return () => clearTimeout(t);
  }, [catchUp.at, onDismiss]);
  return (
    <div role="status" className="flex items-start justify-between gap-3 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-100">
      <p>
        <strong>Back live.</strong> You missed {catchUp.missed} ball{catchUp.missed === 1 ? "" : "s"}: {catchUp.runs} run{catchUp.runs === 1 ? "" : "s"}
        {catchUp.wickets.length ? `, ${catchUp.wickets.length} wicket${catchUp.wickets.length > 1 ? "s" : ""} (${catchUp.wickets.join(", ")})` : ", no wickets"}.
        {" "}They&apos;re in the over list below.
      </p>
      <button type="button" onClick={onDismiss} aria-label="Dismiss" className="rounded px-1 text-lg leading-none hover:bg-emerald-100 dark:hover:bg-emerald-900">×</button>
    </div>
  );
}

function AdminControls({ matchId }: { matchId: string }) {
  const { token } = useAuth();
  const [msg, setMsg] = useState<string | null>(null);
  async function bowl(count: number) {
    try {
      const r = await api<{ balls: unknown[] }>(`/api/matches/${matchId}/simulate`, { token, body: { count } });
      setMsg(`Bowled ${r.balls.length} ball${r.balls.length === 1 ? "" : "s"}.`);
    } catch (e) {
      setMsg(e instanceof ApiError ? e.message : "Simulate failed");
    }
  }
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-dashed p-3 text-sm">
      <span className="font-semibold">Admin</span>
      <button type="button" onClick={() => bowl(1)} className="rounded-md border px-3 py-1 hover:bg-muted">Bowl next ball</button>
      <button type="button" onClick={() => bowl(6)} className="rounded-md border px-3 py-1 hover:bg-muted">Bowl 6 balls</button>
      {msg && <span className="text-muted-foreground" role="status">{msg}</span>}
    </div>
  );
}

function Skeleton() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Loading match">
      <div className="h-56 animate-pulse rounded-2xl bg-muted" />
      <div className="h-24 animate-pulse rounded-xl bg-muted" />
      <div className="h-24 animate-pulse rounded-xl bg-muted" />
    </div>
  );
}

export function MatchView() {
  const params = useSearchParams();
  const id = params.get("id") ?? "demo";
  const initialTab = params.get("tab");
  const feed = useMatchFeed(id);
  const { user } = useAuth();
  const desktop = useIsDesktop();

  if (feed.loadError) {
    return (
      <div role="alert" className="rounded-xl border border-red-300 bg-red-50 p-6 text-center dark:border-red-800 dark:bg-red-950">
        <p className="font-semibold text-red-800 dark:text-red-200">Couldn&apos;t load this match</p>
        <p className="mt-1 text-sm text-red-700 dark:text-red-300">{feed.loadError}</p>
        <div className="mt-4 flex justify-center gap-3">
          <button type="button" onClick={feed.retry} className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700">Try again</button>
          <Link href="/" className="rounded-lg border px-4 py-2 text-sm font-medium hover:bg-muted">All matches</Link>
        </div>
      </div>
    );
  }
  if (!feed.match) return <Skeleton />;

  const { match, balls } = feed;
  // Latest innings summary first, above the over list.
  const overs = (
    <div className="space-y-4">
      {[...feed.summaries].reverse().map((s) => <InningsSummaryCard key={`${s.game}-${s.innings}`} s={s} />)}
      <OverList balls={balls} freshSeq={balls.at(-1)?.seq} limit={desktop ? undefined : 8} />
    </div>
  );
  const predict = <Predictions match={match} balls={balls} lastOver={feed.lastOver} leaderboard={feed.leaderboard} />;
  const chat = <Chat matchId={match.id} messages={feed.chat} balls={feed.balls} />;
  const ask = <Ask matchId={match.id} />;

  return (
    <div className="space-y-4">
      <ConnectionBanner connection={feed.connection} />
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
        <WicketAlerts matchId={match.id} />
        {feed.hub && feed.connection === "live" && (
          <span className="inline-flex items-center gap-1.5 rounded-full border bg-card px-2 py-0.5" title="Live updates reach this page through one of two hub instances, fed by Redis pub/sub">
            <span className="size-1.5 rounded-full bg-pitch" aria-hidden />Live via {feed.hub}
          </span>
        )}
      </div>
      {feed.catchUp && <CatchUpToast catchUp={feed.catchUp} onDismiss={feed.dismissCatchUp} />}

      {desktop ? (
        <div className="grid grid-cols-[minmax(0,1fr)_380px] gap-6">
          <div className="space-y-4">
            <Scoreboard match={match} balls={balls} />
            {user?.role === "admin" && <AdminControls matchId={match.id} />}
            <h2 className="text-lg font-semibold">Overs</h2>
            {overs}
          </div>
          <aside className="space-y-4">
            <Tabs label="Match tools" initial={initialTab} tabs={[{ id: "chat", label: "Chat", panel: chat }, { id: "predict", label: "Predict", panel: predict }, { id: "ask", label: "Ask", panel: ask }]} />
          </aside>
        </div>
      ) : (
        <div className="space-y-4">
          <Scoreboard match={match} balls={balls} />
          {user?.role === "admin" && <AdminControls matchId={match.id} />}
          <Tabs
            label="Match sections"
            initial={initialTab}
            tabs={[
              { id: "overs", label: "Overs", panel: overs },
              { id: "predict", label: "Predict", panel: predict },
              { id: "chat", label: "Chat", panel: chat },
              { id: "ask", label: "Ask", panel: ask },
            ]}
          />
        </div>
      )}
    </div>
  );
}
