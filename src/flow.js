// Pure helpers: build the Unusual Whales query, normalize flow alerts,
// classify bullish vs bearish buying, and aggregate per ticker.
// No I/O here so it can be unit tested.

const NY_TZ = 'America/New_York';

/** Parse and clamp the dashboard filters coming from the browser query string. */
export function parseFilters(q = {}) {
  const num = (v, d, min, max) => {
    const n = Number(v);
    if (!Number.isFinite(n)) return d;
    return Math.min(max, Math.max(min, n));
  };
  const bool = (v, d) => (v === undefined ? d : v === 'true' || v === '1');
  return {
    minPremium: num(q.min_premium, 500_000, 25_000, 50_000_000),
    minAskPerc: num(q.min_ask_perc, 0.6, 0.5, 1),
    days: Math.round(num(q.days, 1, 1, 5)),
    includeEtfs: bool(q.include_etfs, true),
    openingOnly: bool(q.opening_only, false),
    excludeMultiLeg: bool(q.exclude_multileg, true),
    maxDte: Math.round(num(q.max_dte, 730, 0, 1500)),
  };
}

/** Offset (minutes) of America/New_York from UTC at the given instant, e.g. -300. */
function nyOffsetMinutes(date) {
  const part = new Intl.DateTimeFormat('en-US', { timeZone: NY_TZ, timeZoneName: 'shortOffset' })
    .formatToParts(date)
    .find((p) => p.type === 'timeZoneName').value; // "GMT-5"
  const m = part.match(/GMT([+-])(\d{1,2})(?::(\d{2}))?/);
  if (!m) return 0;
  const mins = Number(m[2]) * 60 + Number(m[3] || 0);
  return m[1] === '-' ? -mins : mins;
}

/** Calendar date (y, m, d) in New York for an instant. */
function nyDate(date) {
  const [y, m, d] = new Intl.DateTimeFormat('en-CA', { timeZone: NY_TZ })
    .format(date)
    .split('-')
    .map(Number);
  return { y, m, d };
}

/**
 * Start of the lookback window: 4:00 AM New York time on the trading day
 * `days - 1` weekdays before the most recent weekday. Weekends roll back to Friday.
 * (Exchange holidays are not modelled; the window simply contains fewer alerts.)
 */
export function sessionStart(days = 1, now = new Date()) {
  let { y, m, d } = nyDate(now);
  let cursor = new Date(Date.UTC(y, m - 1, d, 12));
  const isWeekend = (dt) => dt.getUTCDay() === 0 || dt.getUTCDay() === 6;
  while (isWeekend(cursor)) cursor = new Date(cursor.getTime() - 86_400_000);
  let remaining = days - 1;
  while (remaining > 0) {
    cursor = new Date(cursor.getTime() - 86_400_000);
    if (!isWeekend(cursor)) remaining--;
  }
  y = cursor.getUTCFullYear();
  m = cursor.getUTCMonth() + 1;
  d = cursor.getUTCDate();
  const guess = new Date(Date.UTC(y, m - 1, d, 4, 0));
  return new Date(guess.getTime() - nyOffsetMinutes(guess) * 60_000);
}

/** Query params for GET /api/option-trades/flow-alerts, one request per side. */
export function buildQueries(f, newerThan) {
  const base = {
    min_premium: String(f.minPremium),
    min_ask_perc: String(f.minAskPerc),
    newer_than: String(Math.floor(newerThan.getTime() / 1000)),
    max_dte: String(f.maxDte),
    limit: '500',
  };
  if (f.openingOnly) base.all_opening = 'true';
  const issue = f.includeEtfs ? ['Common Stock', 'ETF', 'ADR'] : ['Common Stock', 'ADR'];
  const toParams = (extra) => {
    const p = new URLSearchParams({ ...base, ...extra });
    for (const t of issue) p.append('issue_types[]', t);
    return p;
  };
  return { calls: toParams({ is_call: 'true' }), puts: toParams({ is_put: 'true' }) };
}

const n = (v) => (v === null || v === undefined || v === '' ? null : Number(v));

/** Normalize a raw flow alert into the shape the UI uses. Returns null if unusable. */
export function normalize(a, now = Date.now()) {
  const type = a.type === 'call' || a.type === 'put' ? a.type : null;
  const premium = n(a.total_premium);
  if (!type || !premium || !a.ticker) return null;
  const askPrem = n(a.total_ask_side_prem) ?? 0;
  const bidPrem = n(a.total_bid_side_prem) ?? 0;
  const strike = n(a.strike);
  const underlying = n(a.underlying_price);
  const expiryMs = a.expiry ? Date.parse(`${a.expiry}T20:00:00Z`) : null;
  const volume = n(a.volume);
  const oi = n(a.open_interest);
  let otmPct = null;
  if (strike && underlying) {
    otmPct = type === 'call' ? (strike - underlying) / underlying : (underlying - strike) / underlying;
  }
  return {
    id: a.id,
    ticker: a.ticker,
    type,
    side: type === 'call' ? 'bull' : 'bear',
    strike,
    expiry: a.expiry,
    dte: expiryMs ? Math.max(0, Math.round((expiryMs - now) / 86_400_000)) : null,
    premium,
    askPrem,
    bidPrem,
    askPct: premium ? askPrem / premium : 0,
    price: n(a.price),
    size: n(a.total_size),
    volume,
    oi,
    volOi: oi ? volume / oi : null,
    underlying,
    otmPct,
    iv: n(a.iv),
    delta: n(a.delta),
    rule: a.alert_rule,
    sweep: Boolean(a.has_sweep),
    floor: Boolean(a.has_floor),
    multiLeg: Boolean(a.has_multileg),
    opening: Boolean(a.all_opening_trades),
    sector: a.sector || (a.issue_type === 'ETF' ? 'ETF' : null),
    issueType: a.issue_type,
    time: n(a.start_time) ?? Date.parse(a.created_at),
    nextEarnings: a.next_earnings_date || null,
  };
}

/** Keep only trades that look like large, directional buying. */
export function filterBuys(trades, f) {
  return trades.filter(
    (t) =>
      t &&
      t.premium >= f.minPremium &&
      t.askPct >= f.minAskPerc &&
      (!f.excludeMultiLeg || !t.multiLeg) &&
      (!f.openingOnly || t.opening),
  );
}

/** Build the full dashboard payload from normalized trades. */
export function summarize(trades, { topN = 10, tradeRows = 15 } = {}) {
  // Dedupe (calls and puts are fetched separately but be safe).
  const seen = new Set();
  trades = trades.filter((t) => (seen.has(t.id) ? false : seen.add(t.id)));

  const byTicker = new Map();
  for (const t of trades) {
    let row = byTicker.get(t.ticker);
    if (!row) {
      row = { ticker: t.ticker, sector: t.sector, bull: 0, bear: 0, bullCount: 0, bearCount: 0, underlying: t.underlying };
      byTicker.set(t.ticker, row);
    }
    // "Bought" premium = the ask-side portion of the alert's premium.
    if (t.side === 'bull') {
      row.bull += t.askPrem;
      row.bullCount++;
    } else {
      row.bear += t.askPrem;
      row.bearCount++;
    }
  }
  const tickers = [...byTicker.values()].map((r) => ({ ...r, net: r.bull - r.bear }));

  const bullTrades = trades.filter((t) => t.side === 'bull').sort((a, b) => b.askPrem - a.askPrem);
  const bearTrades = trades.filter((t) => t.side === 'bear').sort((a, b) => b.askPrem - a.askPrem);
  const bull = bullTrades.reduce((s, t) => s + t.askPrem, 0);
  const bear = bearTrades.reduce((s, t) => s + t.askPrem, 0);

  return {
    totals: {
      bull,
      bear,
      bullShare: bull + bear ? bull / (bull + bear) : null,
      bullCount: bullTrades.length,
      bearCount: bearTrades.length,
      tickers: tickers.length,
    },
    topBullTickers: tickers.filter((r) => r.bull > 0).sort((a, b) => b.bull - a.bull).slice(0, topN),
    topBearTickers: tickers.filter((r) => r.bear > 0).sort((a, b) => b.bear - a.bear).slice(0, topN),
    netTickers: [...tickers].sort((a, b) => Math.abs(b.net) - Math.abs(a.net)).slice(0, 16).sort((a, b) => b.net - a.net),
    topBullTrades: bullTrades.slice(0, tradeRows),
    topBearTrades: bearTrades.slice(0, tradeRows),
    timeline: trades
      .map(({ id, ticker, side, type, strike, expiry, askPrem, premium, size, time }) => ({
        id, ticker, side, type, strike, expiry, askPrem, premium, size, time,
      }))
      .sort((a, b) => a.time - b.time),
  };
}

/** Raw API alerts -> dashboard payload. Shared by the Node server and the single-file page. */
export function buildDashboard(raw, f, from, now = Date.now()) {
  const trades = filterBuys(raw.map((a) => normalize(a, now)), f).filter((t) => t.time >= from.getTime());
  return {
    asOf: new Date(now).toISOString(),
    from: from.toISOString(),
    filters: f,
    ...summarize(trades),
  };
}
