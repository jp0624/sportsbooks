export type Quote = { book: string; market: string; sides: [string, string]; prices: [number, number] };
export type Game = { id: string; start: string; away: string; home: string; quotes: Quote[] };
export type Board = { source: string; checked: string; games: Game[] };

type Line = { odds?: string; line?: string };
type Side = { close?: Line };
type Listing = {
  provider?: { name?: string };
  moneyline?: { away?: Side; home?: Side };
  pointSpread?: { away?: Side; home?: Side };
  total?: { over?: Side; under?: Side };
};
type Event = {
  id: string; date: string; status?: { type?: { state?: string } };
  competitions?: { competitors?: { homeAway: string; team?: { displayName?: string } }[]; odds?: Listing[] }[];
};

function american(value?: string) {
  const n = Number(value);
  return Number.isInteger(n) && Math.abs(n) >= 100 ? (n > 0 ? 1 + n / 100 : 1 - 100 / n) : NaN;
}

function add(game: Game, book: string, market: string, prices: [number, number], points?: [number, number]) {
  if (!prices.every(n => Number.isFinite(n) && n > 1)) return;
  let sides: [string, string] = [game.away, game.home];
  if (points) {
    const [a, b] = points;
    if (!points.every(Number.isFinite)) return;
    if (market === "Spread") {
      if (a !== -b) return;
      sides = sides.map((team, index) => team + " " + (points[index] > 0 ? "+" : "") + points[index]) as [string, string];
    } else {
      if (a !== b || a <= 0) return;
      sides = ["Over " + a, "Under " + b];
    }
  }
  game.quotes.push({ book, market, sides, prices });
}

export function scoreboard(data: { events: Event[] }): Game[] {
  return data.events.flatMap(event => {
    // ESPN's close field can survive into play. Only use these prices before kickoff.
    if (event.status?.type?.state !== "pre" || !(Date.parse(event.date) > Date.now())) return [];
    const contest = event.competitions?.[0];
    const team = (side: string) => contest?.competitors?.find(c => c.homeAway === side)?.team?.displayName;
    const away = team("away"), home = team("home");
    if (!away || !home) return [];
    const game: Game = { id: event.id, start: event.date, away, home, quotes: [] };
    for (const listing of contest?.odds ?? []) {
      const book = listing.provider?.name;
      if (!book) continue;
      const ml = listing.moneyline, spread = listing.pointSpread, total = listing.total;
      add(game, book, "Moneyline", [american(ml?.away?.close?.odds), american(ml?.home?.close?.odds)]);
      add(game, book, "Spread", [american(spread?.away?.close?.odds), american(spread?.home?.close?.odds)],
        [Number(spread?.away?.close?.line), Number(spread?.home?.close?.line)]);
      add(game, book, "Total", [american(total?.over?.close?.odds), american(total?.under?.close?.odds)],
        [Number(total?.over?.close?.line?.replace(/^o/i, "")), Number(total?.under?.close?.line?.replace(/^u/i, ""))]);
    }
    return [game];
  });
}

type ApiEvent = { id: string; commence_time: string; away_team: string; home_team: string;
  bookmakers: { title: string; markets: { key: string; outcomes: { name: string; price: number; point?: number }[] }[] }[] };
export function bookmakerBoard(events: ApiEvent[]): Game[] {
  return events.map(event => {
    const game: Game = { id: event.id, start: event.commence_time, away: event.away_team, home: event.home_team, quotes: [] };
    for (const book of event.bookmakers) for (const market of book.markets) {
      if (market.outcomes.length !== 2) continue;
      const total = market.key === "totals";
      const first = market.outcomes.find(o => o.name === (total ? "Over" : game.away));
      const second = market.outcomes.find(o => o.name === (total ? "Under" : game.home));
      if (!first || !second) continue;
      const prices: [number, number] = [first.price, second.price];
      if (market.key === "h2h") add(game, book.title, "Moneyline", prices);
      if (market.key === "spreads" || total) add(game, book.title, total ? "Total" : "Spread", prices, [Number(first.point), Number(second.point)]);
    }
    return game;
  });
}
