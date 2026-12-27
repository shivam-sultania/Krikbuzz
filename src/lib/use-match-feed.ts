"use client";
// Loads a match once over HTTP, then keeps it live over the WebSocket, catching up on reconnect.
import { useCallback, useEffect, useRef, useState } from "react";
import type { Ball, ChatMessage, InningsSummaryMessage, LeaderboardEntry, MatchState, OverSummary, ServerMessage } from "../../shared/live";
import { api, wsUrl } from "./api";

export type Connection = "connecting" | "live" | "reconnecting";

export interface CatchUp {
  missed: number;
  runs: number;
  wickets: string[];
  at: number;
}

export interface MatchFeed {
  match: MatchState | null;
  balls: Ball[];
  chat: ChatMessage[];
  leaderboard: LeaderboardEntry[];
  lastOver: OverSummary | null;
  connection: Connection;
  catchUp: CatchUp | null;
  /** AI innings summaries for the current game. */
  summaries: InningsSummaryMessage[];
  /** Which WebSocket hub instance serves this client (when scaled out over Redis). */
  hub: string | null;
  loadError: string | null;
  dismissCatchUp: () => void;
  retry: () => void;
}

const BACKOFF_MS = [1000, 2000, 4000, 8000, 10000];
// Balls arrive every few seconds; after this much silence send a ping, and after DEAD_MS treat the socket as dropped.
const QUIET_MS = 8000;
const DEAD_MS = 15000;

export function useMatchFeed(matchId: string): MatchFeed {
  const [match, setMatch] = useState<MatchState | null>(null);
  const [balls, setBalls] = useState<Ball[]>([]);
  const [chat, setChat] = useState<ChatMessage[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [lastOver, setLastOver] = useState<OverSummary | null>(null);
  const [connection, setConnection] = useState<Connection>("connecting");
  const [catchUp, setCatchUp] = useState<CatchUp | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [summaries, setSummaries] = useState<InningsSummaryMessage[]>([]);
  const [hub, setHub] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  const lastSeq = useRef(0);
  const game = useRef(0);

  const refreshSide = useCallback(async () => {
    const [c, l, m] = await Promise.all([
      api<{ messages: ChatMessage[] }>(`/api/matches/${matchId}/chat?limit=50`),
      api<{ leaderboard: LeaderboardEntry[] }>(`/api/matches/${matchId}/leaderboard`),
      api<MatchState>(`/api/matches/${matchId}`),
    ]);
    setChat(c.messages);
    setLeaderboard(l.leaderboard);
    setMatch(m);
    api<{ summaries: InningsSummaryMessage[] }>(`/api/matches/${matchId}/summaries`)
      .then((r) => setSummaries(r.summaries.filter((x) => x.game === m.game.number)))
      .catch(() => {});
  }, [matchId]);

  /** Adds balls in seq order; a ball from a newer game starts a fresh list. */
  const applyBalls = useCallback((incoming: Ball[]) => {
    const fresh = incoming.filter((b) => b.seq > lastSeq.current).sort((a, b) => a.seq - b.seq);
    if (!fresh.length) return;
    lastSeq.current = fresh.at(-1)!.seq;
    const newGame = fresh.at(-1)!.game;
    // Decide before setBalls: its updater runs later, after game.current has moved on.
    const isNewGame = newGame !== game.current;
    setBalls((prev) => (isNewGame ? fresh.filter((b) => b.game === newGame) : [...prev, ...fresh]));
    if (isNewGame) {
      game.current = newGame;
      setSummaries((prev) => prev.filter((x) => x.game === newGame));
      api<MatchState>(`/api/matches/${matchId}`).then(setMatch).catch(() => {});
    }
  }, [matchId]);

  useEffect(() => {
    let ws: WebSocket | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let closed = false;
    let tries = 0;
    let firstConnect = true;
    let lastHeard = Date.now();

    async function start() {
      setLoadError(null);
      try {
        const m = await api<MatchState>(`/api/matches/${matchId}`);
        const { balls: initial } = await api<{ balls: Ball[] }>(`/api/matches/${matchId}/balls?since=${m.game.firstSeq - 1}`);
        if (closed) return;
        game.current = m.game.number;
        lastSeq.current = m.game.firstSeq - 1;
        setMatch(m);
        setBalls([]);
        applyBalls(initial.filter((b) => b.game === m.game.number));
        refreshSide().catch(() => {});
        connect();
      } catch (e) {
        if (!closed) setLoadError(e instanceof Error ? e.message : "Couldn't load the match");
      }
    }

    function connect() {
      if (closed) return;
      clearTimeout(timer);
      if (!navigator.onLine) { setConnection("reconnecting"); return; } // the "online" event reconnects
      const reconnecting = !firstConnect;
      const missed: Ball[] = [];
      let synced = false;
      const sock = new WebSocket(wsUrl(`/ws?matchId=${encodeURIComponent(matchId)}&since=${lastSeq.current}`));
      ws = sock;
      lastHeard = Date.now();

      sock.onopen = () => { tries = 0; };
      sock.onmessage = (e) => {
        if (ws !== sock) return; // a dropped socket can still deliver a few messages
        lastHeard = Date.now();
        if (e.data === "pong") return;
        let msg: ServerMessage;
        try { msg = JSON.parse(e.data); } catch { return; }
        switch (msg.type) {
          case "ball":
            if (!synced && reconnecting) missed.push(msg);
            if (msg.seq > lastSeq.current + 1 && synced) {
              // A gap: fetch what's missing over HTTP, then apply in order.
              api<{ balls: Ball[] }>(`/api/matches/${matchId}/balls?since=${lastSeq.current}`)
                .then((r) => applyBalls(r.balls))
                .catch(() => {});
              return;
            }
            applyBalls([msg]);
            break;
          case "synced":
            synced = true;
            firstConnect = false;
            setConnection("live");
            setHub(msg.hub ?? null);
            if (reconnecting) {
              const real = missed.filter((b) => b.game === game.current);
              if (real.length) {
                setCatchUp({
                  missed: real.length,
                  runs: real.reduce((n, b) => n + b.runs.total, 0),
                  wickets: real.filter((b) => b.event === "wicket").map((b) => `${b.wicket!.playerOut} (${b.wicket!.kind})`),
                  at: Date.now(),
                });
              }
              refreshSide().catch(() => {});
            }
            break;
          case "chat":
            setChat((prev) => (prev.some((c) => c.id === msg.id) ? prev : [...prev.slice(-99), msg]));
            break;
          case "leaderboard":
            setLeaderboard(msg.entries);
            break;
          case "over_summary":
            setLastOver(msg);
            setMatch((m) => (m ? { ...m, nextOver: msg.next } : m));
            break;
          case "game_start":
            setMatch((m) => (m ? { ...m, game: msg.game } : m));
            break;
          case "commentary":
            if (msg.game === game.current) setBalls((prev) => prev.map((b) => (b.seq === msg.seq ? { ...b, commentary: msg.text, aiCommentary: true } : b)));
            break;
          case "innings_summary":
            if (msg.game === game.current) setSummaries((prev) => [...prev.filter((x) => x.innings !== msg.innings), msg].sort((a, b) => a.innings - b.innings));
            break;
          case "next_over":
            setMatch((m) => (m ? { ...m, nextOver: msg.next } : m));
            break;
        }
      };
      sock.onclose = () => {
        if (closed || ws !== sock) return; // ignore sockets we've already replaced
        ws = null;
        setConnection("reconnecting");
        if (navigator.onLine) timer = setTimeout(connect, BACKOFF_MS[Math.min(tries++, BACKOFF_MS.length - 1)]);
      };
      sock.onerror = () => sock.close();
    }

    /** Drops the current socket now (it may look open while the network is gone); onclose schedules the retry. */
    function drop() {
      const sock = ws;
      if (!sock) return;
      ws = null;
      sock.close();
      setConnection("reconnecting");
      if (navigator.onLine) timer = setTimeout(connect, BACKOFF_MS[Math.min(tries++, BACKOFF_MS.length - 1)]);
    }

    const onOffline = () => { clearTimeout(timer); drop(); };
    const onOnline = () => { if (!ws) { tries = 0; connect(); } };
    window.addEventListener("offline", onOffline);
    window.addEventListener("online", onOnline);

    // Heartbeat: ping when quiet, and drop a socket that has gone silent (half-open connections never fire onclose).
    const heartbeat = setInterval(() => {
      if (!ws || ws.readyState !== WebSocket.OPEN) return;
      const quiet = Date.now() - lastHeard;
      if (quiet > DEAD_MS) drop();
      else if (quiet > QUIET_MS) ws.send("ping");
    }, 4000);

    start();
    return () => {
      closed = true;
      clearTimeout(timer);
      clearInterval(heartbeat);
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("online", onOnline);
      ws?.close();
    };
  }, [matchId, attempt, applyBalls, refreshSide]);

  return {
    match, balls, chat, leaderboard, lastOver, connection, catchUp, summaries, hub, loadError,
    dismissCatchUp: () => setCatchUp(null),
    retry: () => setAttempt((a) => a + 1),
  };
}
