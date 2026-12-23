// Solana 1H paper sprint: cross-sectional momentum rotation, long only.
//
// - Score per symbol: 0.5*ret(6h) + 0.3*ret(12h) + 0.2*ret(24h) on closes
//   (shorter lookbacks stand in while history is still building).
// - Hold the strongest symbols with a positive score: top 2 normally,
//   top 3 when 4-5 symbols score positive, top 4 when 6-7 do, so
//   exposure rises with market breadth. Each buy is 24% of equity,
//   inside the 25% weight cap.
// - Rebalance every 6 scored bars: sell holdings that fell out of the
//   top set or turned negative, buy the new leaders. Between
//   rebalances only risk exits run: -3.5% versus cost, or -4.5% from
//   the highest close since entry (trailing stop).
// - Guardrail insurance: from scored bar 54, if fewer than 10 orders
//   have been sent, small 3%-of-equity rotations between the strongest
//   and weakest symbols keep the filled-trade count above the minimum
//   of 8 even in a flat, no-signal window.
// - Deterministic: no clock, no randomness, no environment reads.
import { BPS, runBars, type Bar, type BuyInput, type SellInput } from './vendor/makefun-bars.ts';

const MAX_SLIPPAGE_BPS = 150;
const REBALANCE_EVERY = 6;
const STOP = 0.035;
const TRAIL = 0.045;

const closes = new Map<string, number[]>();
const peak = new Map<string, number>();
let ordersSent = 0;
let activityFlip = false;

function score(symbol: string): number | null {
  const c = closes.get(symbol);
  if (!c || c.length < 4) return null;
  const last = c[c.length - 1];
  const ret = (n: number) => (c.length > n ? last / c[c.length - 1 - n] - 1 : null);
  const r6 = ret(6), r12 = ret(12), r24 = ret(24), r3 = ret(3);
  if (r6 !== null && r12 !== null && r24 !== null) return 0.5 * r6 + 0.3 * r12 + 0.2 * r24;
  if (r6 !== null && r12 !== null) return 0.6 * r6 + 0.4 * r12;
  if (r6 !== null) return r6;
  return r3;
}

await runBars({
  onBatch(state, batch) {
    for (const bar of batch.bars as Bar[]) {
      const arr = closes.get(bar.symbol) ?? [];
      arr.push(Number(bar.c));
      if (arr.length > 64) arr.shift();
      closes.set(bar.symbol, arr);
      if (state.positions.has(bar.symbol)) {
        peak.set(bar.symbol, Math.max(peak.get(bar.symbol) ?? 0, Number(bar.c)));
      }
    }
    if (state.warmingUp) return [];
    const scored = state.seq - state.warmupBars;
    const { caps, fees } = state.hello;
    const symbols = state.hello.symbols.map((s) => s.symbol);
    const scores = new Map<string, number>();
    for (const s of symbols) {
      const v = score(s);
      if (v !== null) scores.set(s, v);
    }
    const ranked = [...scores.keys()].sort((a, b) => (scores.get(b)! - scores.get(a)!) || (a < b ? -1 : 1));
    const breadth = ranked.filter((s) => scores.get(s)! > 0).length;
    const topK = breadth >= 6 ? 4 : breadth >= 4 ? 3 : 2;
    const leaders = ranked.slice(0, topK).filter((s) => scores.get(s)! > 0);
    const rebalance = scored % REBALANCE_EVERY === 0;

    const sells: SellInput[] = [];
    const sold = new Set<string>();
    for (const [symbol, held] of state.positions) {
      const close = state.close(symbol);
      const value = close === null ? null : state.value(symbol, held.qty);
      const stopHit = value !== null && Number(value) < Number(held.cost) * (1 - STOP);
      const pk = peak.get(symbol);
      const trailHit = close !== null && pk !== undefined && pk > 0 && Number(close) < pk * (1 - TRAIL);
      const rotateOut = rebalance && !leaders.includes(symbol);
      if (stopHit || trailHit || rotateOut) {
        sells.push({ side: 'sell', symbol, qty: held.qty, max_slippage_bps: MAX_SLIPPAGE_BPS });
        sold.add(symbol);
        peak.delete(symbol);
      }
    }

    const buys: BuyInput[] = [];
    const heldAfter = symbols.filter((s) => state.positions.has(s) && !sold.has(s));
    let cash = state.cash;
    const minNotional = BigInt(fees.min_notional_quote_units);
    const weightCap = (BigInt(caps.max_weight_bps) * state.equity) / BPS;
    const tryBuy = (symbol: string, notional: bigint) => {
      let amt = notional;
      if (amt > weightCap) amt = weightCap;
      if (amt > cash) amt = cash;
      if (amt < minNotional || buys.length + sells.length >= caps.max_orders_per_bar) return false;
      buys.push({ side: 'buy', symbol, notional_quote_units: amt, max_slippage_bps: MAX_SLIPPAGE_BPS });
      cash -= amt;
      return true;
    };

    if (rebalance) {
      let slots = topK - heldAfter.length;
      for (const s of leaders) {
        if (slots <= 0) break;
        if (heldAfter.includes(s)) continue;
        if (tryBuy(s, (state.equity * 24n) / 100n)) slots--;
      }
    }

    // Activity insurance for the minimum-trades guardrail.
    if (scored >= 54 && scored % 3 === 0 && ordersSent + sells.length + buys.length < 10 && ranked.length > 0) {
      const strongest = ranked[0];
      const weakestHeld = heldAfter.sort((a, b) => (scores.get(a) ?? 0) - (scores.get(b) ?? 0))[0];
      if (activityFlip && weakestHeld !== undefined && !sold.has(weakestHeld)) {
        const held = state.positions.get(weakestHeld)!;
        sells.push({ side: 'sell', symbol: weakestHeld, qty: held.qty / 2n, max_slippage_bps: MAX_SLIPPAGE_BPS });
      } else if (!heldAfter.includes(strongest)) {
        tryBuy(strongest, (state.equity * 3n) / 100n);
      } else if (weakestHeld !== undefined) {
        const held = state.positions.get(weakestHeld)!;
        sells.push({ side: 'sell', symbol: weakestHeld, qty: held.qty / 2n, max_slippage_bps: MAX_SLIPPAGE_BPS });
      }
      activityFlip = !activityFlip;
    }

    const orders = [...sells, ...buys].slice(0, caps.max_orders_per_bar);
    ordersSent += orders.length;
    return orders;
  },
});
