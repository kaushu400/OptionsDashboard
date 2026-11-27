// Synthetic flow alerts in the same shape as the real API, for running the
// dashboard without a token. Clearly flagged as demo data in the UI.
const UNIVERSE = [
  ['NVDA', 182, 'Technology'], ['AAPL', 238, 'Technology'], ['TSLA', 387, 'Consumer Cyclical'],
  ['AMZN', 250, 'Consumer Cyclical'], ['MSFT', 512, 'Technology'], ['META', 705, 'Communication Services'],
  ['SPY', 726, null], ['QQQ', 618, null], ['IWM', 241, null], ['AMD', 214, 'Technology'],
  ['GOOGL', 281, 'Communication Services'], ['JPM', 302, 'Financial Services'], ['XLE', 92, null],
  ['PLTR', 168, 'Technology'], ['COIN', 311, 'Financial Services'], ['UNH', 344, 'Healthcare'],
  ['BA', 221, 'Industrials'], ['AVGO', 352, 'Technology'], ['NFLX', 1180, 'Communication Services'], ['XOM', 118, 'Energy'],
];

function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

export function demoAlerts(newerThan, now = Date.now()) {
  // Seed changes every 30s so refreshes visibly update.
  const r = rng(Math.floor(now / 30_000));
  const start = Math.max(newerThan.getTime(), now - 6.5 * 3600_000);
  const out = [];
  UNIVERSE.forEach(([ticker, px, sector], i) => {
    const tilt = r() * 2 - 1; // per-ticker bias toward calls or puts
    const count = 1 + Math.floor(r() * 7);
    for (let k = 0; k < count; k++) {
      const isCall = r() < 0.5 + tilt * 0.4;
      const otm = (r() * 0.12 - 0.02) * (isCall ? 1 : -1);
      const strike = Math.round(px * (1 + otm));
      const dte = [3, 10, 24, 52, 87, 140, 230, 415][Math.floor(r() * 8)];
      const expiry = new Date(now + dte * 86_400_000).toISOString().slice(0, 10);
      const price = Math.max(0.3, px * (0.01 + r() * 0.06));
      const size = Math.round((300 + r() ** 3 * 9000) / 10) * 10;
      const premium = Math.round(price * size * 100);
      const askPct = 0.55 + r() * 0.45;
      const oi = Math.round(500 + r() * 40000);
      const t = start + r() * (now - start);
      out.push({
        id: `demo-${i}-${k}`,
        ticker,
        type: isCall ? 'call' : 'put',
        strike: String(strike),
        expiry,
        underlying_price: String(px),
        price: price.toFixed(2),
        total_premium: String(premium),
        total_ask_side_prem: String(Math.round(premium * askPct)),
        total_bid_side_prem: String(Math.round(premium * (1 - askPct))),
        total_size: size,
        volume: Math.round(size * (1 + r() * 2)),
        open_interest: oi,
        alert_rule: ['RepeatedHits', 'RepeatedHitsAscendingFill', 'FloorTradeLargeCap', 'SweepsFollowedByFloor'][Math.floor(r() * 4)],
        has_sweep: r() < 0.35,
        has_floor: r() < 0.2,
        has_multileg: r() < 0.08,
        has_singleleg: true,
        all_opening_trades: r() < 0.4,
        issue_type: sector ? 'Common Stock' : 'ETF',
        sector,
        iv: 0.2 + r() * 0.5,
        delta: (isCall ? 1 : -1) * (0.2 + r() * 0.4),
        start_time: Math.round(t),
        created_at: new Date(t).toISOString(),
        next_earnings_date: null,
      });
    }
  });
  return out;
}
