// Browser data source for the single-file build. Expects flow.js and demo.js helpers
// (parseFilters, sessionStart, buildQueries, buildDashboard, demoAlerts) in scope.
const UW_BASE = 'https://api.unusualwhales.com';
const KEY = 'uw-dashboard-connection';

const store = {
  get() {
    for (const s of [() => localStorage, () => sessionStorage]) {
      try { const v = s().getItem(KEY); if (v) return JSON.parse(v); } catch {}
    }
    return {};
  },
  set(conn, remember) {
    try { localStorage.removeItem(KEY); sessionStorage.removeItem(KEY); } catch {}
    try { (remember ? localStorage : sessionStorage).setItem(KEY, JSON.stringify(conn)); } catch {}
  },
  clear() { try { localStorage.removeItem(KEY); sessionStorage.removeItem(KEY); } catch {} },
};

let conn = store.get();

function connState() {
  const el = document.getElementById('conn-state');
  const live = conn.token || conn.proxy;
  el.className = `conn-state${live ? ' ok' : ''}`;
  el.textContent = !live
    ? 'Not connected: showing demo data'
    : conn.proxy
      ? `Via proxy ${new URL(conn.proxy).host}${conn.token ? ' with your token' : ''}`
      : 'Direct to Unusual Whales with your token';
}

async function fetchAlerts(params) {
  // A proxy URL may carry a path prefix and its own query (e.g. ?key=...); keep both.
  const base = new URL(conn.proxy || UW_BASE);
  const target = new URL(`${base.origin}${base.pathname.replace(/\/+$/, '')}/api/option-trades/flow-alerts`);
  params.forEach((v, k) => target.searchParams.append(k, v));
  base.searchParams.forEach((v, k) => target.searchParams.set(k, v));
  const headers = { Accept: 'application/json' };
  if (conn.token) headers.Authorization = `Bearer ${conn.token}`;
  let res;
  try {
    res = await fetch(target, { headers, cache: 'no-store' });
  } catch (e) {
    throw new Error(conn.proxy
      ? `Could not reach the proxy at ${base.host}. Check the URL and that it allows requests from this page (CORS). (${e.message})`
      : `The browser blocked the direct call to Unusual Whales, most likely because the API does not allow cross-site (CORS) requests. Set a proxy server URL under Connection. (${e.message})`);
  }
  const text = await res.text();
  if (!res.ok) {
    const hint = res.status === 401 ? ' Check your API token.' : res.status === 429 ? ' Rate limited: wait a minute and refresh.' : '';
    throw new Error(`Unusual Whales returned ${res.status}.${hint} ${text.slice(0, 200)}`);
  }
  const json = JSON.parse(text);
  return Array.isArray(json) ? json : json.data ?? [];
}

window.FLOW_SOURCE = async (query) => {
  const f = parseFilters(Object.fromEntries(query));
  const from = sessionStart(f.days);
  if (!conn.token && !conn.proxy) {
    return {
      ...buildDashboard(demoAlerts(from), f, from), demo: true,
      demoNote: 'Showing synthetic demo data. Open Connection above and paste your Unusual Whales token (or a proxy URL) for live flow.',
    };
  }
  const q = buildQueries(f, from);
  const [calls, puts] = await Promise.all([fetchAlerts(q.calls), fetchAlerts(q.puts)]);
  return { ...buildDashboard([...calls, ...puts], f, from), demo: false, truncated: calls.length >= 500 || puts.length >= 500 };
};

document.addEventListener('DOMContentLoaded', () => {
  const form = document.getElementById('conn-form');
  form.token.value = conn.token || '';
  form.proxy.value = conn.proxy || '';
  if (!conn.token && !conn.proxy) document.getElementById('conn').open = true;
  connState();
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const proxy = form.proxy.value.trim();
    if (proxy && !/^https?:\/\//i.test(proxy)) { form.proxy.setCustomValidity('Start with https://'); form.proxy.reportValidity(); return; }
    form.proxy.setCustomValidity('');
    conn = { token: form.token.value.trim(), proxy };
    store.set(conn, form.remember.checked);
    connState();
    document.getElementById('conn').open = false;
    window.reloadFlow();
  });
  document.getElementById('conn-clear').addEventListener('click', () => {
    store.clear();
    conn = {};
    form.reset();
    connState();
    window.reloadFlow();
  });
});
