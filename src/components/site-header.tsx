"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "cn";
import { useAuth } from "@/lib/auth";
import { Logo } from "./brand";

const NAV = [
  { href: "/", label: "Home", match: (p: string) => p === "/" || p.startsWith("/match") },
  { href: "/calendar", label: "Calendar", match: (p: string) => p.startsWith("/calendar") },
  { href: "/leagues", label: "Leagues", match: (p: string) => ["/leagues", "/seasons", "/league", "/team"].some((x) => p === x || p.startsWith(`${x}/`)) },
];

export function SiteHeader() {
  const { user, ready, logout } = useAuth();
  const path = usePathname();
  const nav = user?.role === "admin" ? [...NAV, { href: "/admin", label: "Admin", match: (p: string) => p.startsWith("/admin") }] : NAV;
  return (
    <header className="sticky top-0 z-20 border-b bg-background/85 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-2 px-4 sm:gap-4">
        <Link href="/" aria-label="Krikbuzz Live home" className="shrink-0 rounded-md focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/60">
          <Logo />
        </Link>
        <nav aria-label="Main" className="mr-auto flex min-w-0 items-center gap-0 text-[13px] font-medium sm:ml-2 sm:gap-1 sm:text-sm">
          {nav.map((n) => {
            const active = n.match(path);
            return (
              <Link
                key={n.href}
                href={n.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "relative rounded-md px-1.5 py-1.5 transition-colors sm:px-2 hover:text-foreground focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/60",
                  "after:absolute after:inset-x-2 after:-bottom-[11px] after:h-[3px] after:origin-left after:rounded-full after:bg-leather after:transition-transform after:duration-300",
                  active ? "text-foreground after:scale-x-100" : "text-muted-foreground after:scale-x-0",
                )}
              >
                {n.label}
              </Link>
            );
          })}
        </nav>
        <nav aria-label="Account" className="flex shrink-0 items-center gap-3 text-sm">
          {!ready ? null : user ? (
            <>
              <span className="hidden items-center gap-2 text-muted-foreground sm:inline-flex">
                <span className="grid size-7 place-items-center rounded-full bg-night text-xs font-bold text-white" aria-hidden>{user.name.slice(0, 1).toUpperCase()}</span>
                {user.name}{user.role === "admin" && <span className="rounded bg-emerald-600/10 px-1.5 py-0.5 text-xs font-semibold text-emerald-700">admin</span>}
              </span>
              <button type="button" onClick={logout} aria-label="Sign out" title="Sign out" className="whitespace-nowrap rounded-md px-2 py-1 font-medium hover:bg-muted">
                <span className="hidden sm:inline">Sign out</span>
                <svg viewBox="0 0 24 24" className="size-5 sm:hidden" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" /></svg>
              </button>
            </>
          ) : (
            <Link href="/login" className="rounded-full bg-night px-4 py-1.5 font-semibold text-white transition hover:bg-pitch">Sign in</Link>
          )}
        </nav>
      </div>
    </header>
  );
}
