import { bookmakerBoard, scoreboard } from "@/lib/liveOdds";

const leagues = {
  NHL: ["hockey/nhl", "icehockey_nhl"], NBA: ["basketball/nba", "basketball_nba"],
  NFL: ["football/nfl", "americanfootball_nfl"], MLB: ["baseball/mlb", "baseball_mlb"],
} as const;

export async function GET(request: Request) {
  const league = new URL(request.url).searchParams.get("league");
  if (!league || !Object.hasOwn(leagues, league)) return Response.json({error: "Unknown league"}, {status: 400});
  const [sport, key] = leagues[league as keyof typeof leagues];
  const apiKey = process.env.ODDS_API_KEY;
  const url = apiKey ? new URL(`https://api.the-odds-api.com/v4/sports/${key}/odds`)
    : new URL(`https://site.api.espn.com/apis/site/v2/sports/${sport}/scoreboard`);
  if (apiKey) url.search = new URLSearchParams({apiKey, regions: "us", markets: "h2h,spreads,totals", oddsFormat: "decimal"}).toString();
  try {
    const response = await fetch(url, {cache: "no-store", signal: AbortSignal.timeout(8000)});
    if (!response.ok) throw new Error("Feed unavailable");
    const data = await response.json();
    const games = apiKey ? bookmakerBoard(data) : scoreboard(data);
    games.sort((a,b) => Date.parse(a.start) - Date.parse(b.start));
    return Response.json({games, source: apiKey ? "The Odds API" : "ESPN scoreboard", checked: new Date().toISOString()},
      {headers: {"Cache-Control": "public, max-age=0, s-maxage=60"}});
  } catch {
    return Response.json({error: "Odds feed unavailable"}, {status: 503, headers: {"Cache-Control": "no-store"}});
  }
}
