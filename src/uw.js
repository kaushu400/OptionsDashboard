// Thin client for the Unusual Whales REST API. The token never leaves the server.
const BASE = 'https://api.unusualwhales.com';
const cache = new Map(); // url -> { at, data }

export class UwError extends Error {
  constructor(status, body, route) {
    super(`Unusual Whales API ${status} on ${route}: ${String(body).slice(0, 300)}`);
    this.status = status;
    this.route = route;
  }
}

export async function getFlowAlerts(params, { token, cacheSeconds = 10, timeoutMs = 15_000 } = {}) {
  const route = '/api/option-trades/flow-alerts';
  const url = `${BASE}${route}?${params}`;
  const hit = cache.get(url);
  if (hit && Date.now() - hit.at < cacheSeconds * 1000) return hit.data;

  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
    signal: AbortSignal.timeout(timeoutMs),
  });
  const text = await res.text();
  if (!res.ok) throw new UwError(res.status, text, route);
  const json = JSON.parse(text);
  const data = Array.isArray(json) ? json : json.data ?? [];
  cache.set(url, { at: Date.now(), data });
  if (cache.size > 50) cache.delete(cache.keys().next().value);
  return data;
}
