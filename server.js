// Options whale-flow dashboard server.
// Serves the static UI and a single JSON endpoint (/api/flow) that pulls fresh
// Unusual Whales flow alerts on every page load / refresh, keeping the API token server-side.
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseFilters, sessionStart, buildQueries, normalize, filterBuys, summarize } from './src/flow.js';
import { getFlowAlerts, UwError } from './src/uw.js';
import { demoAlerts } from './src/demo.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Minimal .env loader (no dependencies).
const envFile = path.join(__dirname, '.env');
if (existsSync(envFile)) {
  for (const line of readFileSync(envFile, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}

const PORT = Number(process.env.PORT || 3000);
const TOKEN = process.env.UW_API_TOKEN;
const CACHE_SECONDS = Number(process.env.CACHE_SECONDS ?? 10);
const DEMO = process.env.UW_DEMO === '1' || !TOKEN || TOKEN === 'your_token_here';

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml' };

async function flowHandler(query) {
  const f = parseFilters(query);
  const from = sessionStart(f.days);
  let raw;
  if (DEMO) {
    raw = demoAlerts(from);
  } else {
    const q = buildQueries(f, from);
    const opts = { token: TOKEN, cacheSeconds: CACHE_SECONDS };
    const [calls, puts] = await Promise.all([getFlowAlerts(q.calls, opts), getFlowAlerts(q.puts, opts)]);
    raw = [...calls, ...puts];
    raw.truncated = calls.length >= 500 || puts.length >= 500;
  }
  const now = Date.now();
  const trades = filterBuys(raw.map((a) => normalize(a, now)), f).filter((t) => t.time >= from.getTime());
  return {
    asOf: new Date(now).toISOString(),
    from: from.toISOString(),
    demo: DEMO,
    truncated: Boolean(raw.truncated),
    filters: f,
    ...summarize(trades),
  };
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  try {
    if (url.pathname === '/api/flow') {
      const body = await flowHandler(Object.fromEntries(url.searchParams));
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      return res.end(JSON.stringify(body));
    }
    const rel = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
    const file = path.normalize(path.join(__dirname, 'public', rel));
    if (!file.startsWith(path.join(__dirname, 'public'))) {
      res.writeHead(403);
      return res.end();
    }
    const data = await readFile(file);
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(data);
  } catch (err) {
    if (err.code === 'ENOENT') {
      res.writeHead(404);
      return res.end('Not found');
    }
    const status = err instanceof UwError ? 502 : 500;
    console.error(err.message);
    res.writeHead(status, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: err.message, upstreamStatus: err.status ?? null }));
  }
});

server.listen(PORT, () => {
  console.log(`Whale flow dashboard on http://localhost:${PORT}  (${DEMO ? 'DEMO data: set UW_API_TOKEN for live data' : 'live Unusual Whales data'})`);
});
