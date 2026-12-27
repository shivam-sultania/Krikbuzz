"use client";
// Live matches (non-numeric ids like "demo") get the live view; Cricsheet ids (numeric) get the historical scorecard.
import { useSearchParams } from "next/navigation";
import { HistoricalMatchView } from "../history/historical-match";
import { MatchView } from "./match-view";

export function MatchPageSwitch() {
  const id = useSearchParams().get("id") ?? "demo";
  return /^\d+$/.test(id) ? <HistoricalMatchView id={id} /> : <MatchView />;
}
