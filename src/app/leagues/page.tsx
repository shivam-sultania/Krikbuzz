import type { Metadata } from "next";
import { LeaguesView } from "@/components/history/leagues-view";

export const metadata: Metadata = { title: "Leagues · Krikbuzz Live" };

export default function LeaguesPage() {
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-4xl sm:text-5xl">Leagues</h1>
        <p className="mt-1 text-muted-foreground">Every season&apos;s table, matches, scorecards and stats, ball by ball.</p>
      </div>
      <LeaguesView />
    </div>
  );
}
