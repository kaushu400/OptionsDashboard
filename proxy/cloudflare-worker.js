// Minimal CORS proxy for the single-file dashboard, deployable free on Cloudflare Workers.
//
// It forwards GET /api/... to https://api.unusualwhales.com and adds CORS headers.
// Settings (Worker -> Settings -> Variables and Secrets):
//   UW_API_TOKEN    (secret, optional) If set, the proxy adds your token itself, so the page
//                   needs no token. Anyone who knows the proxy URL can then use your quota,
//                   so also set ACCESS_KEY or keep the URL private.
//   ALLOWED_ORIGIN  (optional) e.g. https://you.github.io. Default "*" (any site).
//                   Use "null" to allow dashboard.html opened straight from your disk.
//   ACCESS_KEY      (optional) If set, callers must send it as ?key=... on the proxy URL,
//                   e.g. proxy URL https://uw-proxy.you.workers.dev/?key=abc123 in the page.
// Only the flow-alerts route is forwarded (see ALLOWED_PATHS).
const UPSTREAM = 'https://api.unusualwhales.com';
const ALLOWED_PATHS = [/^\/api\/option-trades\/flow-alerts$/];

export default {
  async fetch(request, env) {
    const origin = env.ALLOWED_ORIGIN || '*';
    const cors = {
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Methods': 'GET, OPTIONS',
      'Access-Control-Allow-Headers': 'Authorization, Accept',
      'Access-Control-Max-Age': '86400',
      Vary: 'Origin',
    };
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (request.method !== 'GET') return new Response('Method not allowed', { status: 405, headers: cors });

    const url = new URL(request.url);
    if (!ALLOWED_PATHS.some((re) => re.test(url.pathname))) return new Response('Not found', { status: 404, headers: cors });
    if (env.ACCESS_KEY && url.searchParams.get('key') !== env.ACCESS_KEY) return new Response('Forbidden', { status: 403, headers: cors });
    url.searchParams.delete('key');

    const auth = env.UW_API_TOKEN ? `Bearer ${env.UW_API_TOKEN}` : request.headers.get('Authorization');
    if (!auth) return new Response('Missing API token', { status: 401, headers: cors });

    const upstream = await fetch(`${UPSTREAM}${url.pathname}${url.search}`, {
      headers: { Authorization: auth, Accept: 'application/json' },
    });
    const headers = new Headers(cors);
    headers.set('Content-Type', upstream.headers.get('Content-Type') || 'application/json');
    headers.set('Cache-Control', 'no-store');
    return new Response(upstream.body, { status: upstream.status, headers });
  },
};
