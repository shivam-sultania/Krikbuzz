"use client";
// Realtime match chat: messages arrive over the WebSocket; sending goes through the API (rate limit + moderation).
// Wickets and sixes from the feed appear inline so the chat follows the match.
import Link from "next/link";
import { cn } from "cn";
import { useEffect, useRef, useState } from "react";
import type { Ball, ChatMessage } from "../../../shared/live";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { teamColor } from "@/lib/team-colors";

const time = (ts: number) => new Date(ts).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
const REACTIONS = ["🔥", "👏", "😱", "🏏", "💯", "😂"];
const MAX = 280;
// Messages from the same person within this gap are grouped under one name.
const GROUP_MS = 2 * 60_000;

type Row = { kind: "msg"; ts: number; m: ChatMessage } | { kind: "ball"; ts: number; b: Ball };

export function Chat({ matchId, messages, balls = [] }: { matchId: string; messages: ChatMessage[]; balls?: Ball[] }) {
  const { user, token } = useAuth();
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [unseen, setUnseen] = useState(0);
  const listRef = useRef<HTMLOListElement>(null);
  const stick = useRef(true);
  const lastSeenId = useRef(messages.at(-1)?.id ?? 0);

  // Chat messages plus the last few wickets and sixes, in time order.
  const moments = balls.filter((b) => b.event === "wicket" || b.event === "six").slice(-30);
  const rows: Row[] = [
    ...messages.map((m) => ({ kind: "msg" as const, ts: m.ts, m })),
    ...moments.map((b) => ({ kind: "ball" as const, ts: b.ts, b })),
  ].sort((a, b) => a.ts - b.ts);

  const lastMomentSeq = moments.at(-1)?.seq;
  // Follow new rows only if the reader is already at the bottom; otherwise count unseen messages.
  useEffect(() => {
    const el = listRef.current;
    // Count by id: the list is capped at 100 and replaced on reconnect, so its length stops changing.
    const added = messages.filter((m) => m.id > lastSeenId.current).length;
    lastSeenId.current = messages.at(-1)?.id ?? lastSeenId.current;
    if (!el) return;
    if (stick.current) el.scrollTop = el.scrollHeight;
    else if (added > 0) setUnseen((n) => n + added);
  }, [messages, lastMomentSeq]);

  const toBottom = () => {
    const el = listRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
    stick.current = true;
    setUnseen(0);
  };

  async function post(body: string) {
    if (!body.trim() || !token) return;
    setSending(true);
    setError(null);
    try {
      await api(`/api/matches/${matchId}/chat`, { token, body: { text: body } });
      stick.current = true;
      return true;
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn't send your message");
      return false;
    } finally {
      setSending(false);
    }
  }

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (await post(text)) setText("");
  }

  return (
    <section aria-label="Match chat" className="relative flex h-[30rem] flex-col overflow-hidden rounded-2xl border bg-card lg:h-[36rem]">
      <header className="bg-stadium flex items-center justify-between px-4 py-2.5 text-white">
        <h2 className="flex items-center gap-2 font-display text-xl font-extrabold uppercase tracking-wide">
          <span className="size-2 animate-pulse rounded-full bg-red-400" aria-hidden /> Fan chat
        </h2>
        <span className="text-xs text-emerald-100/80">{messages.length} message{messages.length === 1 ? "" : "s"}</span>
      </header>

      <ol
        ref={listRef}
        onScroll={(e) => {
          const el = e.currentTarget;
          stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
          if (stick.current && unseen) setUnseen(0);
        }}
        className="flex-1 overflow-y-auto bg-[radial-gradient(circle_at_1px_1px,var(--border)_1px,transparent_0)] bg-[length:18px_18px] px-3 py-3"
        aria-live="polite"
        aria-relevant="additions"
      >
        {rows.length === 0 && (
          <li className="grid h-full place-items-center text-center text-sm text-muted-foreground">
            <span><span className="block text-3xl" aria-hidden>🏏</span>No messages yet. Start the conversation!</span>
          </li>
        )}
        {rows.map((r, i) => {
          if (r.kind === "ball") return <Moment key={`b${r.b.seq}`} b={r.b} />;
          const m = r.m;
          const mine = m.userId === user?.id;
          const prev = rows[i - 1];
          const grouped = prev?.kind === "msg" && prev.m.userId === m.userId && m.ts - prev.m.ts < GROUP_MS;
          const color = teamColor(m.userId);
          return (
            <li key={m.id} className={cn("animate-rise flex items-end gap-2", mine && "flex-row-reverse", grouped ? "mt-0.5" : "mt-3 first:mt-0")}>
              {!mine && (
                <span
                  aria-hidden
                  className={cn("grid size-7 shrink-0 place-items-center rounded-full text-xs font-bold text-white", grouped && "invisible")}
                  style={{ background: color }}
                >
                  {m.name.slice(0, 1).toUpperCase()}
                </span>
              )}
              <div className={cn("flex max-w-[80%] flex-col", mine && "items-end")}>
                {!grouped && (
                  <p className="mb-0.5 px-1 text-[11px] text-muted-foreground">
                    <span className="font-semibold" style={mine ? undefined : { color: `color-mix(in oklab, ${color} 75%, black)` }}>{mine ? "You" : m.name}</span> · {time(m.ts)}
                  </p>
                )}
                <p
                  className={cn(
                    "break-words px-3 py-1.5 text-sm shadow-sm",
                    /^\p{Extended_Pictographic}+$/u.test(m.text.replace(/\s/g, "")) && m.text.length <= 8 ? "bg-transparent px-1 text-3xl shadow-none" :
                    mine ? "rounded-2xl rounded-br-md bg-pitch text-white" : "rounded-2xl rounded-bl-md border bg-card",
                  )}
                >
                  {m.text}
                </p>
              </div>
            </li>
          );
        })}
      </ol>

      {unseen > 0 && (
        <button
          type="button"
          onClick={toBottom}
          className="animate-pop absolute bottom-28 left-1/2 -translate-x-1/2 rounded-full bg-night px-3 py-1 text-xs font-semibold text-white shadow-lg"
        >
          {unseen} new message{unseen === 1 ? "" : "s"} ↓
        </button>
      )}

      <div className="border-t bg-card p-3">
        {user ? (
          <>
            <div className="mb-2 flex gap-1.5" role="group" aria-label="Quick reactions">
              {REACTIONS.map((r) => (
                <button
                  key={r}
                  type="button"
                  disabled={sending}
                  onClick={() => post(r)}
                  aria-label={`Send ${r}`}
                  className="grid size-8 place-items-center rounded-full border bg-background text-base transition hover:-translate-y-0.5 hover:bg-muted disabled:opacity-50"
                >
                  {r}
                </button>
              ))}
            </div>
            <form onSubmit={send} className="flex items-center gap-2">
              <label htmlFor="chat-input" className="sr-only">Message</label>
              <div className="relative min-w-0 flex-1">
                <input
                  id="chat-input"
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  maxLength={MAX}
                  placeholder="Say something about the match…"
                  autoComplete="off"
                  className="w-full rounded-full border bg-background py-2 pr-12 pl-4 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/60"
                />
                {text.length > MAX - 60 && (
                  <span className={cn("absolute top-1/2 right-3 -translate-y-1/2 text-[11px] tabular-nums", text.length >= MAX ? "text-red-600" : "text-muted-foreground")}>
                    {MAX - text.length}
                  </span>
                )}
              </div>
              <button
                type="submit"
                disabled={sending || !text.trim()}
                aria-label="Send message"
                className="grid size-10 shrink-0 place-items-center rounded-full bg-pitch text-white shadow transition hover:brightness-110 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/60 disabled:opacity-40"
              >
                <svg viewBox="0 0 24 24" className="size-4" fill="currentColor" aria-hidden><path d="M3.4 20.4 21 12 3.4 3.6 3.4 10l12.6 2-12.6 2z" /></svg>
              </button>
            </form>
          </>
        ) : (
          <p className="text-center text-sm">
            <Link href={`/login?next=/match?id=${matchId}`} className="font-semibold text-pitch underline underline-offset-4">Sign in</Link> to join the chat.
          </p>
        )}
        {error && <p className="mt-2 text-sm text-red-600" role="alert">{error}</p>}
      </div>
    </section>
  );
}

/** A wicket or six from the live feed, shown as a centred line in the chat. */
function Moment({ b }: { b: Ball }) {
  const wicket = b.event === "wicket";
  return (
    <li className="my-3 flex items-center gap-2 text-[11px]" aria-label={wicket ? `Wicket: ${b.wicket?.playerOut}` : `Six by ${b.batter}`}>
      <span className="h-px flex-1 bg-border" aria-hidden />
      <span className={cn("rounded-full px-2.5 py-0.5 font-bold text-white shadow-sm", wicket ? "bg-leather" : "bg-night")}>
        {wicket ? "OUT" : "SIX"}
      </span>
      <span className="max-w-[60%] truncate text-muted-foreground">
        {wicket ? `${b.wicket?.playerOut} (${b.wicket?.kind})` : b.batter} · {b.label}
      </span>
      <span className="h-px flex-1 bg-border" aria-hidden />
    </li>
  );
}
