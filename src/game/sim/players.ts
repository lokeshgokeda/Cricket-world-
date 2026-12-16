/** Illustrative squads, not a claim to be the V74 roster. Exact star overrides await the source table. */
const SQUADS: Record<string, string[]> = {
  India: ["Rohit Sharma", "Shubman Gill", "Virat Kohli", "Shreyas Iyer", "KL Rahul", "Hardik Pandya", "Ravindra Jadeja", "R Ashwin", "Kuldeep Yadav", "Jasprit Bumrah", "Mohammed Siraj"],
  Australia: ["David Warner", "Travis Head", "Steve Smith", "Marnus Labuschagne", "Glenn Maxwell", "Mitchell Marsh", "Alex Carey", "Pat Cummins", "Mitchell Starc", "Adam Zampa", "Josh Hazlewood"],
  England: ["Jos Buttler", "Phil Salt", "Joe Root", "Harry Brook", "Ben Stokes", "Liam Livingstone", "Moeen Ali", "Chris Woakes", "Adil Rashid", "Mark Wood", "Jofra Archer"],
  "South Africa": ["Quinton de Kock", "Temba Bavuma", "Aiden Markram", "Rassie van der Dussen", "Heinrich Klaasen", "David Miller", "Marco Jansen", "Keshav Maharaj", "Kagiso Rabada", "Anrich Nortje", "Lungi Ngidi"],
  "New Zealand": ["Devon Conway", "Finn Allen", "Kane Williamson", "Daryl Mitchell", "Glenn Phillips", "Tom Latham", "Mitchell Santner", "Tim Southee", "Matt Henry", "Lockie Ferguson", "Trent Boult"],
  Pakistan: ["Babar Azam", "Mohammad Rizwan", "Fakhar Zaman", "Imam-ul-Haq", "Saud Shakeel", "Iftikhar Ahmed", "Shadab Khan", "Mohammad Nawaz", "Shaheen Afridi", "Haris Rauf", "Naseem Shah"],
  "Sri Lanka": ["Pathum Nissanka", "Kusal Perera", "Kusal Mendis", "Sadeera Samarawickrama", "Charith Asalanka", "Dhananjaya de Silva", "Dasun Shanaka", "Wanindu Hasaranga", "Maheesh Theekshana", "Dilshan Madushanka", "Matheesha Pathirana"],
  "West Indies": ["Shai Hope", "Brandon King", "Johnson Charles", "Nicholas Pooran", "Shimron Hetmyer", "Rovman Powell", "Jason Holder", "Andre Russell", "Akeal Hosein", "Alzarri Joseph", "Sheldon Cottrell"],
};
const IPL: Record<string, string> = { "Mumbai Indians": "Rohit Sharma", "Chennai Super Kings": "MS Dhoni", "Royal Challengers Bengaluru": "Virat Kohli", "Kolkata Knight Riders": "Andre Russell", "Delhi Capitals": "Rishabh Pant", "Rajasthan Royals": "Sanju Samson", "Sunrisers Hyderabad": "Travis Head", "Punjab Kings": "Shikhar Dhawan" };
export function playerNames(team: string): string[] {
  if (SQUADS[team]) return SQUADS[team]!;
  const base = [...SQUADS["India"]!];
  base[0] = IPL[team] ?? `${team} Captain`;
  return base;
}
export interface PlayerLook { skin: number; height: number; build: number; hair: number; beard: boolean; number: number; name: string }
export function playerLook(name: string, number: number): PlayerLook {
  let seed = 2166136261;
  for (let i = 0; i < name.length; i++) seed = Math.imul(seed ^ name.charCodeAt(i), 16777619) >>> 0;
  return { name, number, skin: [0xe6b992, 0xc58c63, 0x9a6a48, 0x70472f][seed % 4]!, height: 0.94 + (seed % 13) / 100, build: 0.9 + ((seed >>> 5) % 22) / 100, hair: [0x171719, 0x39251c, 0x654730][(seed >>> 8) % 3]!, beard: (seed & 8) !== 0 };
}
