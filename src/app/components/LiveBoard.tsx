"use client";
import { useEffect, useState } from "react";
import type { Board, Quote } from "@/lib/liveOdds";
import { allocate } from "@/lib/market";

const field = "mt-2 block w-full border bg-background p-3 text-sm text-foreground";
const marketKey = (quote: Quote) => JSON.stringify([quote.market, ...quote.sides]);
const money = (amount: number) => amount.toLocaleString("en-CA", {style: "currency", currency: "CAD"});

export default function LiveBoard() {
  const [league, setLeague] = useState("NHL");
  const [refresh, setRefresh] = useState(0);
  const [board, setBoard] = useState<Board | null>(null);
  const [error, setError] = useState(false);
  const [eventId, setEventId] = useState("");
  const [selection, setSelection] = useState("");
  const [format, setFormat] = useState("american");
  const [stake, setStake] = useState("100");

  useEffect(() => {
    const controller = new AbortController();
    let busy = false;
    async function load() {
      if (busy || document.hidden) return;
      busy = true;
      try {
        const response = await fetch(`/api/odds?league=${league}`, {signal: controller.signal});
        if (!response.ok) throw new Error();
        const next: Board = await response.json();
        if (!controller.signal.aborted) { setBoard(next); setError(false); }
      } catch {
        if (!controller.signal.aborted) { setBoard(null); setError(true); }
      } finally { busy = false; }
    }
    void load();
    const timer = window.setInterval(load, 60000);
    document.addEventListener("visibilitychange", load);
    return () => { controller.abort(); clearInterval(timer); document.removeEventListener("visibilitychange", load); };
  }, [league, refresh]);

  const games = board?.games ?? [];
  const game = games.find(g => g.id === eventId) ?? games.find(g => g.quotes.length) ?? games[0];
  const markets = new Map(game?.quotes.map(q => [marketKey(q), q]));
  const selected = markets.get(selection) ?? markets.values().next().value;
  const quotes = selected ? game.quotes.filter(q => marketKey(q) === marketKey(selected)) : [];
  const best = [0,1].map(side => Math.max(...quotes.map(q => q.prices[side])));
  const halfPoint = selected?.market === "Moneyline" || Math.abs(Number(selected?.sides[0].split(" ").pop())) % 1 === 0.5;
  const split = halfPoint ? allocate(best[0], best[1], Number(stake)) : null;
  function price(n: number) {
    if (format === "decimal") return n.toFixed(3).replace(/0$/, "");
    const value = Math.round(n >= 2 ? (n - 1) * 100 : -100 / (n - 1));
    return value > 0 ? "+" + value : String(value);
  }
  return <section className="border bg-card p-5 sm:p-6" aria-label="Live odds">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="text-xl font-semibold">Live odds</h2>
      <button className="border px-4 py-2 text-sm" onClick={() => setRefresh(n => n+1)}>Refresh odds</button>
    </div>
    <div className="my-5 grid gap-4 sm:grid-cols-[1fr_2fr_1fr]">
      <label>League<select className={field} value={league} onChange={e => {
        setBoard(null); setError(false); setEventId(""); setSelection(""); setLeague(e.target.value);
      }}>{["NHL","NBA","NFL","MLB"].map(l => <option key={l}>{l}</option>)}</select></label>
      <label>Matchup<select className={field} value={game?.id ?? ""} disabled={!games.length} onChange={e => {setEventId(e.target.value); setSelection("");}}>
        {!games.length && <option value="">—</option>}
        {games.map(g => <option key={g.id} value={g.id}>{g.away} @ {g.home} · {new Date(g.start).toLocaleString([], {month:"short", day:"numeric", hour:"numeric", minute:"2-digit"})}</option>)}
      </select></label>
      <label>Odds format<select className={field} value={format} onChange={e => setFormat(e.target.value)}>
        <option value="american">American</option><option value="decimal">Decimal</option>
      </select></label>
    </div>
    <p role="status" className="text-sm text-muted">{error ? "The feed is unavailable. Try refreshing." : !board ? "Loading current odds…" :
      `${board.source} · Checked ${new Date(board.checked).toLocaleTimeString()} · Refreshes every minute`}</p>
    {board && !game && <p className="mt-4">No games are listed for {league} in the current feed.</p>}
    {game && !quotes.length && <p className="mt-4">No prices are posted for this matchup.</p>}
    {selected && <>
      <div className="my-5 grid gap-4 sm:grid-cols-2">
        <label>Market and line<select className={field} value={marketKey(selected)} onChange={e => setSelection(e.target.value)}>
          {Array.from(markets, ([id,q]) => <option key={id} value={id}>{q.market}{q.market !== "Moneyline" && " · " + q.sides[0]}</option>)}
        </select></label>
        <label>Total stake · CAD<input type="number" min="0.01" step="0.01" className={field} value={stake} onChange={e => setStake(e.target.value)}/></label>
      </div>
      <table className="w-full table-fixed text-left text-sm"><thead><tr>{["Bookmaker", ...selected.sides].map(h => <th className="border-b p-2" key={h}>{h}</th>)}</tr></thead>
        <tbody>{quotes.map(q => <tr key={q.book}><th className="border-b p-2">{q.book}</th>{q.prices.map((n,i) => <td key={i} className={`border-b p-2 font-mono ${n === best[i] ? "text-accent" : ""}`}>{price(n)}</td>)}</tr>)}</tbody>
      </table>
      {split ? <div className="mt-5 border bg-background p-4"><h3 className="font-semibold">Stake allocation</h3>
        {selected.sides.map((side,i) => <p key={side} className="mt-2 text-sm">{side} · {quotes.find(q => q.prices[i] === best[i])?.book} · {money(split.stakes[i])}</p>)}
        <p className="mt-3 text-sm">Minimum gross payout {money(split.payout)} · Net {money(split.profit)}</p>
        <p className="mt-2 text-xs text-muted">Assumes two outcomes and matching settlement rules. Confirm current prices with the bookmaker.</p>
      </div> : <p className="mt-4 text-sm">{halfPoint ? "Enter a positive stake to see the allocation." : "A whole-point line can push. Stake allocation is unavailable."}</p>}
    </>}
  </section>;
}
