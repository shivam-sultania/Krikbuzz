import { Suspense } from "react";
import type { Metadata } from "next";
import { TeamSeasonView } from "@/components/history/team-season-view";

export const metadata: Metadata = { title: "Team season · Krikbuzz Live" };

export default function TeamPage() {
  return (
    <Suspense fallback={<div className="h-40 animate-pulse rounded-2xl bg-muted" aria-label="Loading team" />}>
      <TeamSeasonView />
    </Suspense>
  );
}
