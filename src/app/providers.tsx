"use client";

import { useEffect } from "react";
import { AuthProvider } from "@/lib/auth";

export function Providers({ children }: { children: React.ReactNode }) {
  // Service worker (offline scorecard, wicket alerts) only in production builds, so dev never serves stale files.
  useEffect(() => {
    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
  }, []);
  return <AuthProvider>{children}</AuthProvider>;
}
