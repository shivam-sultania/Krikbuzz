import { Suspense } from "react";
import type { Metadata } from "next";
import { SeasonView } from "@/components/history/season-view";

export const metadata: Metadata = { title: "League season · Krikbuzz Live" };

export default function LeaguePage() {
  return (
    <Suspense fallback={<div className="h-40 animate-pulse rounded-2xl bg-muted" aria-label="Loading season" />}>
      <SeasonView />
    </Suspense>
  );
}
