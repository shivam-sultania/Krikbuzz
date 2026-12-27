import { Suspense } from "react";
import type { Metadata } from "next";
import { LeagueSeasonsView } from "@/components/history/league-seasons-view";

export const metadata: Metadata = { title: "Seasons · Krikbuzz Live" };

export default function SeasonsPage() {
  return (
    <Suspense fallback={<div className="h-40 animate-pulse rounded-2xl bg-muted" aria-label="Loading seasons" />}>
      <LeagueSeasonsView />
    </Suspense>
  );
}
