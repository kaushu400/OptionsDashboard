# Whale Options Flow Dashboard

A small Node.js dashboard showing the **largest bullish and bearish institutional-size options buying** in the market right now, built on [Unusual Whales](https://unusualwhales.com) flow alerts.

It pulls fresh data each time the page loads or you click **Refresh**. Your API token stays on the server.

## What it shows

| Panel | Meaning |
| --- | --- |
| KPI tiles | Total call premium bought (bullish), total put premium bought (bearish), bullish share, and how many tickers had whale buying |
| Net whale sentiment | Bullish premium minus bearish premium per ticker, for the 16 largest imbalances |
| Most bullish / most bearish | Top 10 tickers by call premium bought and by put premium bought |
| Orders through the session | Each whale order on a timeline: height is premium, bubble size is contracts |
| Largest orders tables | The 15 biggest bullish and bearish orders: contract, DTE, ask %, size, Vol/OI, % OTM, and sweep/floor/opening tags |

**How orders are classified.** Data comes from `GET /api/option-trades/flow-alerts` ([docs](https://api.unusualwhales.com/docs/operations/PublicApi.OptionTradeController.flow_alerts)). An alert counts as a whale **buy** when:

- its total premium is at or above the minimum premium (default $500K), and
- at least 60% (adjustable) of that premium traded at or near the ask.

Calls bought this way count as **bullish** and puts as **bearish**. Only the ask-side portion of the premium is counted. Multi-leg alerts (spreads) are excluded by default because their direction is ambiguous. "Opening trades only" keeps alerts where every trade opened a new position.

> Ask-side buying is a proxy for direction. A large put purchase can be a hedge, and a block can be one leg of a bigger position. This dashboard is not investment advice.

## Setup

Requires Node 18 or newer. There are no npm dependencies.

```bash
cp .env.example .env    # then put your token in UW_API_TOKEN
npm start               # http://localhost:3000
```

Get a token at <https://unusualwhales.com/dashboard/api>. Without a token, or with `npm run demo`, the server serves **synthetic demo data** and the page shows a DEMO DATA badge.

| Variable | Default | Purpose |
| --- | --- | --- |
| `UW_API_TOKEN` | none | Your Unusual Whales API token |
| `PORT` | `3000` | HTTP port |
| `CACHE_SECONDS` | `10` | Reuse an identical upstream response for this long, to protect your rate limit. Use `0` to always fetch fresh data. |
| `UW_DEMO` | `0` | `1` forces demo data |

## Filters

Filters sit above the charts and are saved in the URL, so a browser refresh keeps them: minimum premium, minimum ask-side %, window (today or the last 2, 3 or 5 sessions), maximum DTE, include ETFs, opening trades only, and exclude spreads.

The window starts at 4:00 AM New York time on the first session in range. Weekends roll back to Friday. Exchange holidays are not modelled, so a holiday just shows fewer alerts. The API returns at most 500 alerts per side per request. If that cap is hit, the page warns you to raise the minimum premium.

## Project layout

```
server.js        HTTP server: static files + /api/flow
src/flow.js      filters, query building, normalization, bull/bear aggregation (pure, tested)
src/uw.js        Unusual Whales REST client with a short response cache
src/demo.js      synthetic data for running without a token
public/          index.html, app.js (Chart.js 4.4.1 from cdnjs), styles.css (light + dark)
test/            node:test unit tests (npm test)
```
