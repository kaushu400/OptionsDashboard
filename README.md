# Whale Options Flow Dashboard

A single HTML page showing the **largest bullish and bearish institutional-size options buying** in the market right now, built on [Unusual Whales](https://unusualwhales.com) flow alerts.

Everything is in **`index.html`**: there's no server and no build step. Open it in a browser from your disk, or host it on any static host (GitHub Pages, Netlify, Cloudflare Pages). It pulls fresh data each time it loads and whenever you click **Refresh**. Only Chart.js comes from a CDN.

**Live site:** <https://kaushu400.github.io/OptionsDashboard/> (GitHub Pages from the `main` branch).

## Getting started

1. Open `index.html`. With nothing set, it shows **demo data** and a DEMO DATA badge.
2. Open **Connection** at the top and paste your Unusual Whales API token (get one at <https://unusualwhales.com/dashboard/api>).
3. Click **Save & load**.

The token is saved only in that browser's local storage, or for the current tab only if you untick "Remember on this device". It is never written into the file. **Forget** erases it.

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

## Filters

Filters sit above the charts and are saved in the URL, so a browser refresh keeps them: minimum premium, minimum ask-side %, window (today or the last 2, 3 or 5 sessions), maximum DTE, include ETFs, opening trades only, and exclude spreads.

The window starts at 4:00 AM New York time on the first session in range. Weekends roll back to Friday. Exchange holidays are not modelled, so a holiday just shows fewer alerts. The API returns at most 500 alerts per side per request. If that cap is hit, the page warns you to raise the minimum premium.

## Proxy (only if the browser blocks direct calls)

Browsers only allow a page to call another site's API if that API sends CORS headers. If Unusual Whales doesn't send them, the page says the browser blocked the call. In that case, put a proxy in **Connection → Proxy server URL**. The page then calls `<proxy>/api/option-trades/flow-alerts`, keeping any path prefix and query string in the URL (for example `?key=...`).

`proxy/cloudflare-worker.js` is a ready-made proxy for Cloudflare Workers (the free plan is enough):

1. In the Cloudflare dashboard, go to **Workers & Pages → Create → Worker**, paste in `proxy/cloudflare-worker.js`, and deploy.
2. Optional settings (**Settings → Variables and Secrets**):
   - `UW_API_TOKEN` (secret): the proxy adds your token itself, so you can leave the token box in the page empty. Anyone with the proxy URL can then use your quota, so also set `ACCESS_KEY`.
   - `ACCESS_KEY`: callers must include `?key=<value>`. Put the URL with the key in the page, e.g. `https://uw-proxy.you.workers.dev/?key=abc123`.
   - `ALLOWED_ORIGIN`: only allow your page's origin, e.g. `https://you.github.io`. Use `null` for a file opened from disk.
3. Paste the Worker URL into **Proxy server URL**.

The proxy only forwards GET requests to the flow-alerts route.

## Tests

Requires Node 18 or newer. There are no npm dependencies.

```bash
npm test
```

The tests load the `<script id="flow-logic">` block straight from `index.html` (filters, session window, classification, aggregation) and exercise the proxy Worker.

## Files

```
index.html                 the dashboard (HTML, CSS and JavaScript in one file)
proxy/cloudflare-worker.js optional CORS proxy
test/                      node:test unit tests
```
