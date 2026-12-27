"use client";
// Signed-in user and token, kept in localStorage.
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { User } from "../../shared/live";
import { api, ApiError } from "./api";

interface AuthValue {
  user: User | null;
  token: string | null;
  ready: boolean;
  login: (email: string, password: string) => Promise<void>;
  signup: (name: string, email: string, password: string) => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthValue | null>(null);
const KEY = "krikbuzz.auth";

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<{ token: string; user: User } | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(KEY);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage is only readable after mount
      if (saved) setSession(JSON.parse(saved));
    } catch { /* ignore corrupt storage */ }
    setReady(true);
  }, []);

  const save = useCallback((s: { token: string; user: User } | null) => {
    setSession(s);
    if (s) localStorage.setItem(KEY, JSON.stringify(s));
    else localStorage.removeItem(KEY);
  }, []);

  // Once per visit, refresh the user from the server: an admin may have changed their role, or the token expired.
  const token = session?.token;
  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    api<{ user: User }>("/api/auth/me", { token })
      .then(({ user }) => { if (!cancelled) save({ token, user }); })
      .catch((e) => { if (!cancelled && e instanceof ApiError && e.status === 401) save(null); });
    return () => { cancelled = true; };
  }, [token, save]);

  const value = useMemo<AuthValue>(
    () => ({
      user: session?.user ?? null,
      token: session?.token ?? null,
      ready,
      login: async (email, password) => save(await api("/api/auth/login", { body: { email, password } })),
      signup: async (name, email, password) => save(await api("/api/auth/signup", { body: { name, email, password } })),
      logout: () => save(null),
    }),
    [session, ready, save],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const v = useContext(AuthContext);
  if (!v) throw new Error("useAuth must be used inside AuthProvider");
  return v;
}
