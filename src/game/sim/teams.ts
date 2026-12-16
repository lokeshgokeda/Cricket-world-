export interface Team {
  id: string;
  name: string;
  short: string;
  color: string;
  league: "INTERNATIONAL" | "IPL";
}

/** Team identities only; player likenesses and ratings are introduced with the stage 4 roster work. */
export const TEAMS: Team[] = [
  { id: "india", name: "India", short: "IND", color: "#2f6df0", league: "INTERNATIONAL" },
  { id: "australia", name: "Australia", short: "AUS", color: "#f2c230", league: "INTERNATIONAL" },
  { id: "england", name: "England", short: "ENG", color: "#d94848", league: "INTERNATIONAL" },
  { id: "south-africa", name: "South Africa", short: "SA", color: "#2d9b66", league: "INTERNATIONAL" },
  { id: "new-zealand", name: "New Zealand", short: "NZ", color: "#aab4c4", league: "INTERNATIONAL" },
  { id: "pakistan", name: "Pakistan", short: "PAK", color: "#1c8b63", league: "INTERNATIONAL" },
  { id: "sri-lanka", name: "Sri Lanka", short: "SL", color: "#4056a1", league: "INTERNATIONAL" },
  { id: "west-indies", name: "West Indies", short: "WI", color: "#9b3c4c", league: "INTERNATIONAL" },
  { id: "mumbai", name: "Mumbai Indians", short: "MI", color: "#2f6df0", league: "IPL" },
  { id: "chennai", name: "Chennai Super Kings", short: "CSK", color: "#f2c230", league: "IPL" },
  { id: "bengaluru", name: "Royal Challengers Bengaluru", short: "RCB", color: "#d94848", league: "IPL" },
  { id: "kolkata", name: "Kolkata Knight Riders", short: "KKR", color: "#75539c", league: "IPL" },
  { id: "delhi", name: "Delhi Capitals", short: "DC", color: "#4b82c3", league: "IPL" },
  { id: "rajasthan", name: "Rajasthan Royals", short: "RR", color: "#e77da6", league: "IPL" },
  { id: "hyderabad", name: "Sunrisers Hyderabad", short: "SRH", color: "#ed7a3c", league: "IPL" },
  { id: "punjab", name: "Punjab Kings", short: "PBKS", color: "#c94a54", league: "IPL" },
];

export function teamById(id: string): Team {
  return TEAMS.find((t) => t.id === id) ?? TEAMS[0]!;
}
export function teamsForMode(mode: string): Team[] {
  return mode === "IPL" ? TEAMS.filter((t) => t.league === "IPL") : TEAMS.filter((t) => t.league === "INTERNATIONAL");
}
