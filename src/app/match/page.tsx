import { Suspense } from "react";
import type { Metadata } from "next";
import { MatchPageSwitch } from "@/components/match/match-page-switch";

export const metadata: Metadata = { title: "Match · Krikbuzz Live" };

export default function MatchPage() {
  return (
    <Suspense fallback={<div className="h-56 animate-pulse rounded-2xl bg-muted" aria-label="Loading match" />}>
      <MatchPageSwitch />
    </Suspense>
  );
}
