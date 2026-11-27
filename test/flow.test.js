import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

// Load the pure flow-logic <script> block out of dashboard.html and run it in a sandbox.
const html = readFileSync(new URL('../dashboard.html', import.meta.url), 'utf8');
const code = html.match(/<script id="flow-logic">([\s\S]*?)<\/script>/)[1];
const sandbox = { window: {}, URLSearchParams };
vm.runInNewContext(code, sandbox);
const { parseFilters, sessionStart, buildQueries, normalize, filterBuys, summarize, buildDashboard, demoAlerts } = sandbox.window.UWFlow;

// Shape taken from a live /api/option-trades/flow-alerts response.
const sample = {
  id: 'a1', ticker: 'AMZN', type: 'call', strike: '270', expiry: '2027-01-15', underlying_price: '250.37',
  total_premium: '2217241', total_ask_side_prem: '1463336', total_bid_side_prem: '753905', total_size: 3386,
  volume: 3494, open_interest: 23531, alert_rule: 'RepeatedHits', has_sweep: false, has_floor: false,
  has_multileg: false, has_singleleg: true, all_opening_trades: false, issue_type: 'Common Stock',
  sector: 'Consumer Cyclical', start_time: 1795790552885, price: '6.55',
};

test('parseFilters clamps and defaults', () => {
  const f = parseFilters({ min_premium: '10', days: '9', include_etfs: 'false' });
  assert.equal(f.minPremium, 25_000);
  assert.equal(f.days, 5);
  assert.equal(f.includeEtfs, false);
  assert.equal(parseFilters({}).minAskPerc, 0.6);
});

test('sessionStart rolls weekends back to Friday 4am ET', () => {
  const sat = new Date('2026-11-28T15:00:00Z');
  assert.equal(sessionStart(1, sat).toISOString(), '2026-11-27T09:00:00.000Z'); // EST
  const julMon = new Date('2026-07-13T15:00:00Z');
  assert.equal(sessionStart(2, julMon).toISOString(), '2026-07-10T08:00:00.000Z'); // EDT, previous Friday
});

test('buildQueries sets side, premium and issue types', () => {
  const q = buildQueries(parseFilters({ include_etfs: 'false' }), new Date(1_700_000_000_000));
  assert.equal(q.calls.get('is_call'), 'true');
  assert.equal(q.puts.get('is_put'), 'true');
  assert.equal(q.calls.get('newer_than'), '1700000000');
  assert.deepEqual(q.calls.getAll('issue_types[]'), ['Common Stock', 'ADR']);
});

test('normalize and classify a call as bullish', () => {
  const t = normalize(sample, Date.parse('2026-11-27T15:00:00Z'));
  assert.equal(t.side, 'bull');
  assert.ok(Math.abs(t.askPct - 0.66) < 0.01);
  assert.ok(t.otmPct > 0.07 && t.otmPct < 0.08);
  assert.equal(t.dte, 49);
});

test('filterBuys drops bid-heavy, small and multileg alerts', () => {
  const f = parseFilters({});
  const ok = normalize(sample);
  const bidHeavy = normalize({ ...sample, id: 'b', total_ask_side_prem: '500000' });
  const small = normalize({ ...sample, id: 'c', total_premium: '100000', total_ask_side_prem: '100000' });
  const spread = normalize({ ...sample, id: 'd', has_multileg: true });
  assert.deepEqual(filterBuys([ok, bidHeavy, small, spread], f).map((t) => t.id), ['a1']);
});

test('summarize aggregates bought premium per ticker', () => {
  const call = normalize(sample);
  const put = normalize({ ...sample, id: 'p', type: 'put', total_ask_side_prem: '2000000' });
  const s = summarize([call, put, call]);
  assert.equal(s.totals.bull, 1463336);
  assert.equal(s.totals.bear, 2000000);
  assert.equal(s.netTickers[0].net, 1463336 - 2000000);
  assert.equal(s.timeline.length, 2);
});

test('buildDashboard on demo data produces every panel', () => {
  const f = parseFilters({});
  const from = sessionStart(1);
  const d = buildDashboard(demoAlerts(from), f, from);
  assert.ok(d.totals.bullCount + d.totals.bearCount > 0);
  assert.ok(d.topBullTickers.length > 0 && d.topBearTickers.length > 0);
  assert.ok(d.timeline.every((t) => t.time >= from.getTime()));
});
