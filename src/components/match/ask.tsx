"use client";
// "Ask the match": questions answered by AI (Gemini) from this match's stored ball data only, or by rules as a fallback.
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";

const SUGGESTED = ["How is the innings going?", "Who is the top scorer?", "Which was the most expensive over?", "What do they need to win?"];

// Browser speech recognition (Chrome, Edge, Safari); not in every browser's type definitions.
type Recognition = { lang: string; interimResults: boolean; start(): void; stop(): void; onresult: ((e: { results: { 0: { transcript: string } }[] }) => void) | null; onend: (() => void) | null; onerror: ((e: { error: string }) => void) | null };
const speechApi = () => {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
};

export function Ask({ matchId }: { matchId: string }) {
  const [listening, setListening] = useState(false);
  const [canSpeak, setCanSpeak] = useState(false);
  const recRef = useRef<Recognition | null>(null);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- speech support is only known in the browser
  useEffect(() => setCanSpeak(!!speechApi()), []);
  // Leaving the Ask tab mid-question stops the microphone.
  useEffect(() => () => recRef.current?.stop(), []);
  const { user, token } = useAuth();
  const [question, setQuestion] = useState("");
  const [history, setHistory] = useState<{ id: number; q: string; a: string; source: "ai" | "rules" }[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function ask(q: string) {
    if (!q.trim() || !token) return;
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ answer: string; source?: "ai" | "rules" }>(`/api/matches/${matchId}/ask`, { token, body: { question: q } });
      setHistory((h) => [{ id: Date.now(), q, a: r.answer, source: r.source ?? "rules" }, ...h].slice(0, 10));
      setQuestion("");
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Couldn't get an answer");
    } finally {
      setBusy(false);
    }
  }

  /** Bonus: voice "Ask the match". Speaks a question, then sends it like a typed one. */
  function listen() {
    const Api = speechApi();
    if (!Api) return;
    if (listening) { recRef.current?.stop(); return; }
    const rec = new Api();
    rec.lang = "en-IN";
    rec.interimResults = false;
    rec.onresult = (e) => {
      const said = e.results[0]?.[0]?.transcript?.trim() ?? "";
      if (said) { setQuestion(said); ask(said); }
    };
    rec.onerror = (e) => setError(e.error === "not-allowed" ? "Microphone access is blocked for this site" : "Didn't catch that, try again");
    rec.onend = () => setListening(false);
    recRef.current = rec;
    setError(null);
    setListening(true);
    rec.start();
  }

  if (!user) {
    return (
      <p className="rounded-xl border bg-card p-4 text-sm">
        <Link href={`/login?next=/match?id=${matchId}`} className="font-medium text-emerald-700 underline underline-offset-4 dark:text-emerald-400">Sign in</Link> to ask questions about this match.
      </p>
    );
  }

  return (
    <section aria-label="Ask the match" className="space-y-3 rounded-xl border bg-card p-4">
      <p className="text-xs text-muted-foreground">
        Ask anything about this match{canSpeak ? ", by typing or with the mic" : ""}. Answers use only the balls bowled so far, so they never spoil what happens next. Up to 5 questions a minute.
      </p>
      <form onSubmit={(e) => { e.preventDefault(); ask(question); }} className="flex gap-2">
        <label htmlFor="ask-input" className="sr-only">Your question</label>
        <input
          id="ask-input"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          maxLength={200}
          placeholder="Ask about this match…"
          className="min-w-0 flex-1 rounded-lg border bg-background px-3 py-2 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/60"
        />
        {canSpeak && (
          <button
            type="button"
            onClick={listen}
            disabled={busy}
            aria-pressed={listening}
            aria-label={listening ? "Stop listening" : "Ask by voice"}
            title="Ask by voice"
            className="grid size-10 shrink-0 place-items-center rounded-lg border text-base hover:bg-muted focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/60 aria-pressed:animate-pulse aria-pressed:border-leather aria-pressed:bg-leather aria-pressed:text-white"
          >
            <svg viewBox="0 0 24 24" className="size-4" fill="currentColor" aria-hidden><path d="M12 15a3 3 0 0 0 3-3V6a3 3 0 1 0-6 0v6a3 3 0 0 0 3 3Zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.92V21h2v-2.08A7 7 0 0 0 19 12h-2Z" /></svg>
          </button>
        )}
        <button type="submit" disabled={busy || !question.trim()} className="rounded-lg bg-emerald-600 px-4 text-sm font-semibold text-white hover:bg-emerald-700 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/60 disabled:opacity-50">
          {busy ? "…" : "Ask"}
        </button>
      </form>
      <div className="flex flex-wrap gap-2">
        {SUGGESTED.map((s) => (
          <button key={s} type="button" disabled={busy} onClick={() => ask(s)} className="rounded-full border px-3 py-1 text-xs hover:bg-muted focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/60">
            {s}
          </button>
        ))}
      </div>
      {listening && <p className="text-sm font-medium text-leather" role="status">Listening… ask your question</p>}
      {error && <p className="text-sm text-red-600" role="alert">{error}</p>}
      <ul className="space-y-3" aria-live="polite">
        {history.map((h) => (
          <li key={h.id} className="text-sm">
            <p className="font-medium">{h.q}</p>
            <p className="mt-1 rounded-lg bg-muted px-3 py-2">
              {h.a}
              <span className="mt-1 block text-[10px] font-bold uppercase tracking-widest text-muted-foreground">{h.source === "ai" ? "✦ AI answer" : "Quick answer"}</span>
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}
