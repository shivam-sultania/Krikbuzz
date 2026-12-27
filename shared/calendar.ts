// Response types for the calendar and home page: past results, live matches and upcoming fixtures in one shape.

export interface CalendarLeague { id: string; name: string; shortName: string }

export interface CalendarTeam {
  /** Our team id for historical matches; null for live and upcoming ones. */
  id: number | null;
  name: string;
  shortName: string;
  /** e.g. "180/5 (20)", once the team has batted. */
  score: string | null;
}

export interface CalendarItem {
  /** Cricsheet id for results, the live match id, or "fx-<provider id>" for fixtures. */
  id: string;
  status: "result" | "live" | "upcoming";
  /** Match date (YYYY-MM-DD); for upcoming fixtures use `startsAt`, which has the time. */
  date: string;
  startsAt: string | null;
  league: CalendarLeague;
  seasonId: string | null;
  /** Stage or match label, e.g. "Qualifier 2", "Match 12", "1st T20I". */
  label: string | null;
  venue: string | null;
  teams: [CalendarTeam, CalendarTeam];
  winnerId: number | null;
  resultText: string | null;
  /** Page for the match, if we have one. */
  href: string | null;
}

export interface CalendarMonth {
  month: string; // YYYY-MM
  items: CalendarItem[];
  /** Nearest match dates outside this month (with the same league filter), for jumping over empty months. */
  prevDate: string | null;
  nextDate: string | null;
  leagues: CalendarLeague[];
}

export interface HomeMatches {
  /** The two most recent results, oldest first. */
  recent: CalendarItem[];
  /** Matches live in the app now (scores come from the live feed). */
  live: CalendarItem[];
  /** The next two fixtures. */
  upcoming: CalendarItem[];
}
