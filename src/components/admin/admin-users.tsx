"use client";
// Admin: every user with search and paging, and role changes (fan ⇄ admin) checked by the server.
import Link from "next/link";
import { useEffect, useState } from "react";
import { cn } from "cn";
import type { AdminUser, AdminUserList } from "../../../shared/admin";
import { api, ApiError } from "@/lib/api";
import { useApi } from "@/lib/use-api";
import { useAuth } from "@/lib/auth";
import { Empty, LoadError } from "../history/states";

const joined = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

export function AdminUsers() {
  const { user, token, ready } = useAuth();
  const [query, setQuery] = useState("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  // Search as you type, after a short pause.
  useEffect(() => {
    const t = setTimeout(() => { setQ(query.trim()); setPage(1); }, 300);
    return () => clearTimeout(t);
  }, [query]);

  const isAdmin = user?.role === "admin";
  const res = useApi<AdminUserList>(isAdmin ? `/api/admin/users?q=${encodeURIComponent(q)}&page=${page}` : null, token);
  const [overrides, setOverrides] = useState<Record<string, AdminUser>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  if (!ready) return null;
  if (!user) {
    return <Empty><Link href="/login?next=/admin" className="font-semibold text-pitch underline underline-offset-4">Sign in</Link> as an admin to manage users.</Empty>;
  }
  if (!isAdmin) return <Empty>This page is for admins only.</Empty>;

  async function changeRole(u: AdminUser) {
    const role = u.role === "admin" ? "fan" : "admin";
    const verb = role === "admin" ? `Make ${u.name} an admin? They will be able to run the simulator and manage users.` : `Remove admin rights from ${u.name}?`;
    if (!window.confirm(verb)) return;
    setBusy(u.id);
    setNotice(null);
    try {
      const r = await api<{ user: AdminUser }>(`/api/admin/users/${u.id}/role`, { token, body: { role } });
      setOverrides((o) => ({ ...o, [u.id]: r.user }));
      setNotice({ kind: "ok", text: `${r.user.name} is now ${r.user.role === "admin" ? "an admin" : "a fan"}.` });
    } catch (e) {
      setNotice({ kind: "error", text: e instanceof ApiError ? e.message : "Couldn't change the role" });
    } finally {
      setBusy(null);
    }
  }

  const list = res.data?.users.map((u) => overrides[u.id] ?? u) ?? [];
  const pages = res.data ? Math.max(1, Math.ceil(res.data.total / res.data.pageSize)) : 1;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <label className="block w-full max-w-sm">
          <span className="text-sm font-medium">Search users</span>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Name or email"
            className="mt-1 w-full rounded-lg border bg-card px-3 py-2 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/60"
          />
        </label>
        {res.data && (
          <p className="text-sm text-muted-foreground">
            <strong className="font-score text-lg text-foreground">{res.data.total}</strong> user{res.data.total === 1 ? "" : "s"}{q && " found"} ·{" "}
            <strong className="font-score text-lg text-foreground">{res.data.admins}</strong> admin{res.data.admins === 1 ? "" : "s"}
          </p>
        )}
      </div>

      {notice && (
        <p role={notice.kind === "error" ? "alert" : "status"} className={cn("rounded-lg border px-3 py-2 text-sm", notice.kind === "error" ? "border-red-300 bg-red-50 text-red-800" : "border-emerald-300 bg-emerald-50 text-emerald-900")}>
          {notice.text}
        </p>
      )}

      {res.error ? (
        <LoadError message={res.error} onRetry={res.retry} />
      ) : !res.data ? (
        <div className="space-y-2" aria-label="Loading users" aria-busy>
          {Array.from({ length: 5 }, (_, i) => <div key={i} className="h-14 animate-pulse rounded-xl bg-muted" />)}
        </div>
      ) : list.length === 0 ? (
        <Empty>No users match “{q}”.</Empty>
      ) : (
        <div className="overflow-hidden rounded-2xl border bg-card">
          <table className="w-full text-sm">
            <caption className="sr-only">Users, their role and when they joined</caption>
            <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
              <tr>
                <th scope="col" className="px-4 py-2.5 font-medium">User</th>
                <th scope="col" className="hidden px-4 py-2.5 font-medium sm:table-cell">Joined</th>
                <th scope="col" className="hidden px-4 py-2.5 font-medium sm:table-cell">Role</th>
                <th scope="col" className="px-4 py-2.5 text-right font-medium"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {list.map((u) => {
                const self = u.id === user.id;
                return (
                  <tr key={u.id} className="align-middle">
                    <td className="max-w-0 px-4 py-3">
                      <p className="truncate font-semibold">{u.name}{self && <span className="ml-1.5 text-xs font-normal text-muted-foreground">(you)</span>}</p>
                      <p className="truncate text-xs text-muted-foreground">{u.email}</p>
                      <p className="mt-1 flex items-center gap-2 text-xs text-muted-foreground sm:hidden">
                        <RoleBadge role={u.role} /> Joined {joined(u.createdAt)}
                      </p>
                    </td>
                    <td className="hidden whitespace-nowrap px-4 py-3 text-muted-foreground sm:table-cell">{joined(u.createdAt)}</td>
                    <td className="hidden px-4 py-3 sm:table-cell"><RoleBadge role={u.role} /></td>
                    <td className="w-px px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => changeRole(u)}
                        disabled={self || busy !== null}
                        title={self ? "You can't change your own role" : undefined}
                        aria-label={u.role === "admin" ? `Remove admin rights from ${u.name}` : `Make ${u.name} an admin`}
                        className={cn(
                          "whitespace-nowrap rounded-lg border px-3 py-1.5 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/60 disabled:cursor-not-allowed disabled:opacity-40",
                          u.role === "admin" ? "hover:border-red-400 hover:text-red-700" : "hover:border-pitch hover:text-pitch",
                        )}
                      >
                        {busy === u.id ? "Saving…" : u.role === "admin" ? "Make fan" : "Make admin"}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {res.data && pages > 1 && (
        <nav aria-label="Pages" className="flex items-center justify-center gap-2 text-sm">
          <button type="button" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="rounded-full border bg-card px-3 py-1 disabled:opacity-40">‹ Previous</button>
          <span className="text-muted-foreground">Page {page} of {pages}</span>
          <button type="button" disabled={page >= pages} onClick={() => setPage((p) => p + 1)} className="rounded-full border bg-card px-3 py-1 disabled:opacity-40">Next ›</button>
        </nav>
      )}
      <p className="text-xs text-muted-foreground">Role changes apply immediately: admin actions are checked against the database, not the user&apos;s sign-in token.</p>
    </div>
  );
}

function RoleBadge({ role }: { role: AdminUser["role"] }) {
  return (
    <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide", role === "admin" ? "bg-gold/25 text-night" : "bg-muted text-muted-foreground")}>
      {role}
    </span>
  );
}
