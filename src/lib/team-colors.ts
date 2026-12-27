// A signature colour per team (by full name), used as a small marker on team badges.
const COLORS: Record<string, string> = {
  // IPL
  "Chennai Super Kings": "#f2b705",
  "Mumbai Indians": "#0b5cad",
  "Royal Challengers Bengaluru": "#c8102e",
  "Royal Challengers Bangalore": "#c8102e",
  "Kolkata Knight Riders": "#3a225d",
  "Sunrisers Hyderabad": "#f26522",
  "Rajasthan Royals": "#e4007c",
  "Delhi Capitals": "#17449b",
  "Delhi Daredevils": "#17449b",
  "Punjab Kings": "#d71920",
  "Kings XI Punjab": "#d71920",
  "Gujarat Titans": "#1b2133",
  "Lucknow Super Giants": "#00a7e1",
  "Deccan Chargers": "#3c5a9a",
  "Gujarat Lions": "#e8601c",
  "Kochi Tuskers Kerala": "#7a3e98",
  "Pune Warriors": "#2c9fd8",
  "Rising Pune Supergiant": "#6b3fa0",
  "Rising Pune Supergiants": "#6b3fa0",
  // BBL
  "Sydney Sixers": "#e0218a",
  "Sydney Thunder": "#9bcb3c",
  "Melbourne Stars": "#00a651",
  "Melbourne Renegades": "#e2231a",
  "Brisbane Heat": "#00a3ad",
  "Perth Scorchers": "#f47920",
  "Adelaide Strikers": "#0b6cb5",
  "Hobart Hurricanes": "#6d2c91",
  // Internationals
  India: "#1f66d1",
  Australia: "#f5c400",
  England: "#1d2f6f",
  Pakistan: "#0b6e2e",
  "South Africa": "#007a4d",
  "New Zealand": "#111111",
  "West Indies": "#7b1e3a",
  "Sri Lanka": "#1a3e8c",
  Bangladesh: "#006a4e",
  Afghanistan: "#0066b3",
  Zimbabwe: "#d40000",
  Ireland: "#169b62",
  Netherlands: "#f36c21",
  Scotland: "#2b3990",
  Namibia: "#003580",
  Nepal: "#dc143c",
  Oman: "#c8102e",
  "United States of America": "#0a3161",
  "United Arab Emirates": "#00732f",
  Canada: "#d80621",
  Uganda: "#fcdc04",
  "Papua New Guinea": "#ce1126",
  Kenya: "#006600",
  "Hong Kong": "#de2910",
  Bermuda: "#00205b",
  Italy: "#0066b3",
};

export function teamColor(name: string): string {
  const known = COLORS[name];
  if (known) return known;
  // Unknown teams get a stable muted colour from their name.
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return `hsl(${h} 45% 42%)`;
}
