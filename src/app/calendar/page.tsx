import { Suspense } from "react";
import type { Metadata } from "next";
import { CalendarView } from "@/components/calendar/calendar-view";

export const metadata: Metadata = { title: "Calendar · Krikbuzz Live" };

export default function CalendarPage() {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-muted" aria-label="Loading the calendar" />}>
      <CalendarView />
    </Suspense>
  );
}
