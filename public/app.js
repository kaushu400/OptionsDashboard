/* global Chart */
(() => {
  const $ = (id) => document.getElementById(id);
  const charts = {};
  let lastData = null;

  // ---------- formatting ----------
  const money = (v) => {
    const a = Math.abs(v);
    const s = a >= 1e9 ? `${(a / 1e9).toFixed(2)}B` : a >= 1e6 ? `${(a / 1e6).toFixed(a >= 1e7 ? 1 : 2)}M` : a >= 1e3 ? `${Math.round(a / 1e3)}K` : `${Math.round(a)}`;
    return `${v < 0 ? '−' : ''}$${s}`;
  };
  const pct = (v) => (v == null ? '–' : `${Math.round(v * 100)}%`);
  const clock = (ms) => new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York' });
  const dayClock = (ms) => new Date(ms).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York' });
  const contract = (t) => `${t.strike}${t.type === 'call' ? 'C' : 'P'} ${t.expiry?.slice(5)}`;

  // ---------- theme ----------
  const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const palette = () => ({
    bull: css('--bull'), bear: css('--bear'), text: css('--text'), text2: css('--text-2'),
    grid: css('--grid'), surface: css('--surface'),
  });
  try {
    const saved = localStorage.getItem('theme');
    if (saved) document.documentElement.dataset.theme = saved;
  } catch {}
  $('theme').addEventListener('click', () => {
    const dark = document.documentElement.dataset.theme
      ? document.documentElement.dataset.theme === 'dark'
      : matchMedia('(prefers-color-scheme: dark)').matches;
    const next = dark ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem('theme', next); } catch {}
    themeLabel();
    if (lastData) render(lastData);
  });
  function themeLabel() {
    const dark = document.documentElement.dataset.theme
      ? document.documentElement.dataset.theme === 'dark'
      : matchMedia('(prefers-color-scheme: dark)').matches;
    $('theme').textContent = dark ? 'Light mode' : 'Dark mode';
  }
  themeLabel();
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => lastData && render(lastData));

  // ---------- filters (kept in the URL so a browser refresh keeps them) ----------
  const form = $('filters');
  const params = new URLSearchParams(location.search);
  for (const el of form.elements) {
    if (!el.name || !params.has(el.name)) continue;
    if (el.type === 'checkbox') el.checked = params.get(el.name) === 'true';
    else el.value = params.get(el.name);
  }
  const currentQuery = () => {
    const q = new URLSearchParams();
    for (const el of form.elements) {
      if (!el.name) continue;
      q.set(el.name, el.type === 'checkbox' ? String(el.checked) : el.value);
    }
    return q;
  };
  form.addEventListener('change', () => {
    history.replaceState(null, '', `?${currentQuery()}`);
    load();
  });
  $('refresh').addEventListener('click', load);

  // ---------- chart helpers ----------
  Chart.defaults.font.family = getComputedStyle(document.body).fontFamily;
  Chart.defaults.font.size = 12;
  Chart.defaults.animation.duration = 300;

  // Draws the value at the end of each horizontal bar, in text ink (not series color).
  const endLabels = {
    id: 'endLabels',
    afterDatasetsDraw(chart, _args, opts) {
      if (!opts?.enabled) return;
      const { ctx } = chart;
      const p = palette();
      ctx.save();
      ctx.font = `500 11.5px ${Chart.defaults.font.family}`;
      ctx.fillStyle = p.text2;
      ctx.textBaseline = 'middle';
      chart.getDatasetMeta(0).data.forEach((bar, i) => {
        const v = chart.data.datasets[0].data[i];
        if (!v) return;
        const neg = v < 0;
        ctx.textAlign = neg ? 'right' : 'left';
        ctx.fillText(money(v), bar.x + (neg ? -6 : 6), bar.y);
      });
      ctx.restore();
    },
  };
  Chart.register(endLabels);

  function upsert(key, canvas, config) {
    if (charts[key]) charts[key].destroy();
    charts[key] = new Chart(canvas, config);
  }

  function tooltipBase(p) {
    return {
      backgroundColor: p.surface, titleColor: p.text, bodyColor: p.text, borderColor: p.grid,
      borderWidth: 1, padding: 10, boxPadding: 4, usePointStyle: true,
    };
  }

  function hbar(key, rows, { value, color, tooltip }) {
    const p = palette();
    const data = rows.map(value);
    // Leave ~25% headroom on each side that has bars, so end labels fit.
    const hi = Math.max(0, ...data) * 1.25;
    const lo = Math.min(0, ...data) * 1.25;
    upsert(key, $(key), {
      type: 'bar',
      data: {
        labels: rows.map((r) => r.ticker),
        datasets: [{
          data,
          backgroundColor: data.map((v, i) => (typeof color === 'function' ? color(v, i) : color)),
          borderRadius: 4,
          borderSkipped: 'start',
          barPercentage: 0.78,
          categoryPercentage: 0.9,
          maxBarThickness: 22,
        }],
      },
      options: {
        indexAxis: 'y',
        maintainAspectRatio: false,
        layout: { padding: { right: 8, left: 4 } },
        scales: {
          x: {
            min: lo,
            max: hi || 1,
            grid: { color: (c) => (c.tick.value === 0 ? p.text2 : p.grid), drawTicks: false },
            border: { display: false },
            ticks: { color: p.text2, callback: (v) => money(v), maxTicksLimit: 6 },
          },
          y: { grid: { display: false }, border: { display: false }, ticks: { color: p.text, font: { weight: 600 } } },
        },
        plugins: {
          legend: { display: false },
          endLabels: { enabled: true },
          tooltip: { ...tooltipBase(p), callbacks: { label: (c) => tooltip(rows[c.dataIndex]) } },
        },
      },
    });
  }

  // ---------- render ----------
  function render(d) {
    const p = palette();
    const t = d.totals;

    $('k-bull').textContent = money(t.bull);
    $('k-bull-n').textContent = `${t.bullCount} call orders`;
    $('k-bear').textContent = money(t.bear);
    $('k-bear-n').textContent = `${t.bearCount} put orders`;
    $('k-share').textContent = pct(t.bullShare);
    $('k-meter').style.width = `${(t.bullShare ?? 0.5) * 100}%`;
    $('k-tickers').textContent = t.tickers;
    $('k-window').textContent = `since ${dayClock(Date.parse(d.from))} ET`;

    const tickTip = (r) => [
      `▲ Calls bought: ${money(r.bull)} (${r.bullCount})`,
      `▼ Puts bought: ${money(r.bear)} (${r.bearCount})`,
      `Net: ${money(r.net)}`,
    ];

    hbar('c-net', d.netTickers, {
      value: (r) => r.net,
      color: (v) => (v >= 0 ? p.bull : p.bear),
      tooltip: tickTip,
    });
    hbar('c-bull', d.topBullTickers, { value: (r) => r.bull, color: p.bull, tooltip: tickTip });
    hbar('c-bear', d.topBearTickers, { value: (r) => r.bear, color: p.bear, tooltip: tickTip });

    // Timeline scatter
    const maxSize = Math.max(1, ...d.timeline.map((x) => x.size || 0));
    const pts = (side) => d.timeline.filter((x) => x.side === side).map((x) => ({ x: x.time, y: x.askPrem, r: 4 + 10 * Math.sqrt((x.size || 0) / maxSize), t: x }));
    const times = d.timeline.map((x) => x.time);
    const pad = times.length ? Math.max(5 * 60_000, (Math.max(...times) - Math.min(...times)) * 0.03) : 0;
    const xMin = times.length ? Math.min(...times) - pad : undefined;
    const xMax = times.length ? Math.max(...times) + pad : undefined;
    const multiDay = d.timeline.length && d.timeline.at(-1).time - d.timeline[0].time > 20 * 3600_000;
    upsert('c-time', $('c-time'), {
      type: 'bubble',
      data: {
        datasets: [
          { label: '▲ Bullish (calls bought)', data: pts('bull'), backgroundColor: p.bull + 'b3', borderColor: p.surface, borderWidth: 1.5, hoverBorderWidth: 2 },
          { label: '▼ Bearish (puts bought)', data: pts('bear'), backgroundColor: p.bear + 'b3', borderColor: p.surface, borderWidth: 1.5, hoverBorderWidth: 2 },
        ],
      },
      options: {
        maintainAspectRatio: false,
        layout: { padding: { top: 6 } },
        scales: {
          x: { type: 'linear', min: xMin, max: xMax, grid: { color: p.grid }, border: { display: false }, ticks: { color: p.text2, maxTicksLimit: 8, callback: (v) => (multiDay ? dayClock(v) : clock(v)), maxRotation: 0 } },
          y: { type: 'logarithmic', grace: '20%', grid: { color: p.grid }, border: { display: false }, ticks: { color: p.text2, callback: (v) => ([1, 2, 5].includes(Number(String(v)[0])) ? money(v) : '') } },
        },
        plugins: {
          legend: { position: 'top', align: 'start', labels: { color: p.text, usePointStyle: true, pointStyle: 'circle', boxWidth: 8 } },
          tooltip: {
            ...tooltipBase(p),
            callbacks: {
              title: (items) => { const x = items[0].raw.t; return `${x.ticker} ${contract(x)}`; },
              label: (c) => { const x = c.raw.t; return [`${money(x.askPrem)} bought of ${money(x.premium)}`, `${(x.size || 0).toLocaleString()} contracts · ${clock(x.time)} ET`]; },
            },
          },
        },
      },
    });

    table('t-bull', d.topBullTrades, 'bull');
    table('t-bear', d.topBearTrades, 'bear');
  }

  function table(id, rows, side) {
    const el = $(id);
    if (!rows.length) {
      el.innerHTML = '<tbody><tr><td class="empty" colspan="8">No orders match these filters yet.</td></tr></tbody>';
      return;
    }
    const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
    el.innerHTML = `
      <thead><tr><th>Ticker</th><th>Bought</th><th>Contract</th><th>Ask %</th><th>Size</th><th>Vol/OI</th><th>OTM</th><th>Time ET</th></tr></thead>
      <tbody>${rows.map((t) => `
        <tr class="side-${side}">
          <td><span class="tk">${esc(t.ticker)}</span></td>
          <td>${money(t.askPrem)}</td>
          <td>${esc(contract(t))} <span class="tag">${t.dte ?? '?'}d</span>${t.sweep ? '<span class="tag">sweep</span>' : ''}${t.floor ? '<span class="tag">floor</span>' : ''}${t.opening ? '<span class="tag">opening</span>' : ''}</td>
          <td>${pct(t.askPct)}</td>
          <td>${(t.size ?? 0).toLocaleString()}</td>
          <td>${t.volOi == null ? '–' : t.volOi.toFixed(2)}</td>
          <td>${t.otmPct == null ? '–' : `${(t.otmPct * 100).toFixed(1)}%`}</td>
          <td>${clock(t.time)}</td>
        </tr>`).join('')}
      </tbody>`;
  }

  // ---------- load ----------
  async function serverSource(query) {
    const res = await fetch(`/api/flow?${query}`, { cache: 'no-store' });
    const d = await res.json();
    if (!res.ok) throw new Error(d.error || `HTTP ${res.status}`);
    return d;
  }
  window.reloadFlow = load;

  async function load() {
    const btn = $('refresh');
    btn.disabled = true;
    btn.textContent = 'Loading…';
    $('error').hidden = true;
    try {
      // The single-file build swaps in its own source (direct API or proxy) via window.FLOW_SOURCE.
      const d = window.FLOW_SOURCE ? await window.FLOW_SOURCE(currentQuery()) : await serverSource(currentQuery());
      lastData = d;
      $('demo-badge').hidden = !d.demo;
      $('as-of').textContent = `Updated ${new Date(d.asOf).toLocaleTimeString()}`;
      const warn = $('warn');
      warn.hidden = !(d.demo || d.truncated);
      warn.textContent = d.demo
        ? d.demoNote || 'Showing synthetic demo data. Add UW_API_TOKEN to .env and restart the server for live Unusual Whales flow.'
        : 'The API returned its maximum of 500 alerts per side. Raise the minimum premium to see the complete window.';
      render(d);
    } catch (e) {
      const box = $('error');
      box.hidden = false;
      box.textContent = `Could not load flow: ${e.message}`;
    } finally {
      btn.disabled = false;
      btn.textContent = 'Refresh';
    }
  }

  load();
})();
