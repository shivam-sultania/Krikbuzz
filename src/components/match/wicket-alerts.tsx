"use client";
// Bonus: opt-in push notifications for wickets (Web Push through the service worker; works with the tab closed).
import { useEffect, useState } from "react";
import { api } from "@/lib/api";

type State = "loading" | "unsupported" | "off" | "on" | "denied" | "busy";

const keyBytes = (b64url: string) => {
  const bin = atob(b64url.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (b64url.length % 4)) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
};

/** The app's service worker; registered here only in production builds, so dev never caches. */
async function registration() {
  const existing = await navigator.serviceWorker.getRegistration();
  if (existing) return existing;
  if (process.env.NODE_ENV !== "production") throw new Error("Wicket alerts need the production build");
  return navigator.serviceWorker.register("/sw.js");
}

export function WicketAlerts({ matchId }: { matchId: string }) {
  const [state, setState] = useState<State>("loading");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- browser support is only known after mount
      setState("unsupported");
      return;
    }
    registration()
      .then((r) => r.pushManager.getSubscription())
      .then((s) => setState(s ? "on" : Notification.permission === "denied" ? "denied" : "off"))
      .catch(() => setState("unsupported"));
  }, []);

  async function toggle() {
    setError(null);
    const was = state;
    setState("busy");
    try {
      const reg = await registration();
      const existing = await reg.pushManager.getSubscription();
      if (was === "on" && existing) {
        await api(`/api/matches/${matchId}/push`, { body: { subscription: existing.toJSON(), enabled: false } });
        await existing.unsubscribe();
        setState("off");
        return;
      }
      if ((await Notification.requestPermission()) !== "granted") {
        setState("denied");
        return;
      }
      const { publicKey } = await api<{ publicKey: string | null }>("/api/push/key");
      if (!publicKey) throw new Error("Alerts aren't set up on this server");
      const sub = existing ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) }));
      await api(`/api/matches/${matchId}/push`, { body: { subscription: sub.toJSON(), enabled: true } });
      setState("on");
    } catch (e) {
      const msg = e instanceof Error ? e.message : "";
      // Brave (and some privacy setups) switch off the browser's push service.
      setError(/push service/i.test(msg)
        ? "Your browser's push service is off. In Brave, enable “Use Google services for push messaging” in brave://settings/privacy, then restart."
        : msg || "Couldn't change wicket alerts");
      setState(was === "busy" ? "off" : was);
    }
  }

  if (state === "unsupported" || state === "loading") return null;
  return (
    <span className="inline-flex items-center gap-2">
      <button
        type="button"
        onClick={toggle}
        disabled={state === "busy" || state === "denied"}
        aria-pressed={state === "on"}
        title={state === "denied" ? "Notifications are blocked for this site in your browser settings" : "Get a notification when a wicket falls, even with this tab closed"}
        className="inline-flex items-center gap-1.5 rounded-full border bg-card px-2.5 py-0.5 text-[11px] font-semibold transition hover:bg-muted disabled:opacity-60 aria-pressed:border-leather aria-pressed:text-leather"
      >
        <span aria-hidden>{state === "on" ? "🔔" : "🔕"}</span>
        {state === "on" ? "Wicket alerts on" : state === "denied" ? "Alerts blocked" : state === "busy" ? "…" : "Wicket alerts"}
      </button>
      {error && <span className="text-[11px] text-red-600" role="alert">{error}</span>}
    </span>
  );
}
