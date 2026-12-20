/* HOPE Atlas responder console: sea state, drift forecast, hotspots and historical patterns, case log, access and audit.
   One script for both the live console (body data-mode="live", data from the server's protected API)
   and the public demo (data-mode="demo", invented data held in memory). Never uses innerHTML. */
(function () {
  const MODE = document.body.dataset.mode === 'demo' ? 'demo' : 'live';
  const BASE = document.currentScript ? new URL('.', document.currentScript.src).href : '/demo/';  // demo data sit in BASE + 'data/'
  const ROLES = ['viewer', 'responder', 'coordinator', 'admin'];
  const $ = (id) => document.getElementById(id);
  const el = (tag, attrs, ...kids) => {
    const e = document.createElement(tag);
    Object.entries(attrs || {}).forEach(([k, v]) => { if (v == null || v === false) return; if (k === 'class') e.className = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v === true ? '' : v); });
    kids.flat().forEach((k) => { if (k != null && k !== false) e.append(k instanceof Node ? k : String(k)); });
    return e;
  };
  const msg = (t, cls) => { $('msg').textContent = t || ''; $('msg').className = 'msg ' + (cls || ''); };
  const fmtTime = (s) => (s ? String(s).replace('T', ' ').slice(0, 16) : '–');
  const roleAtLeast = (r) => ROLES.indexOf(S.me.role) >= ROLES.indexOf(r);

  /* ------------------------------------------------------------------ data providers */
  const req = (method, url, body) => fetch(url, { method, credentials: 'same-origin', headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined })
    .then(async (r) => {
      if (r.status === 401) { location.href = '/console/login.html'; throw new Error('Signed out'); }
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(typeof j.detail === 'string' ? j.detail : Array.isArray(j.detail) ? j.detail.map((d) => d.msg).join('; ') : 'Request failed (' + r.status + ')');
      return j;
    });
  const Live = {
    me: () => req('GET', '/api/me'),
    outlook: () => req('GET', '/api/data/outlook'),
    metgrid: () => req('GET', '/api/data/metgrid'),
    patterns: () => req('GET', '/api/data/patterns'),
    cases: (s) => req('GET', '/api/cases?status=' + encodeURIComponent(s)),
    caseGet: (id) => req('GET', '/api/cases/' + Number(id)),
    caseCreate: (b) => req('POST', '/api/cases', b),
    eventAdd: (id, b) => req('POST', '/api/cases/' + Number(id) + '/events', b),
    caseClose: (id, b) => req('POST', '/api/cases/' + Number(id) + '/close', b),
    share: (id, b) => req('POST', '/api/cases/' + Number(id) + '/share', b),
    orgs: () => req('GET', '/api/orgs'),
    requests: () => req('GET', '/api/admin/requests'),
    approve: (id, b) => req('POST', '/api/admin/requests/' + Number(id) + '/approve', b),
    reject: (id, b) => req('POST', '/api/admin/requests/' + Number(id) + '/reject', b),
    users: () => req('GET', '/api/admin/users'),
    revoke: (id) => req('POST', '/api/admin/users/' + Number(id) + '/revoke'),
    audit: () => req('GET', '/api/admin/audit?limit=200'),
    signout: () => req('POST', '/api/auth/signout'),
  };
  function makeDemo() {
    let cases = [], events = {}, nextId = 100, log = [];
    const now = () => new Date().toISOString().slice(0, 16);
    const note = (action, object) => log.unshift({ id: log.length + 1, at: Date.now() / 1000, user_id: 1, action, object: String(object), ip_hash: 'demo' });
    const requests = [
      { id: 1, name: 'A. Example', email: 'a.example@rescue-centre.example', organisation: 'Example Rescue Coordination Centre', org_type: 'rescue_centre', position: 'Duty officer',
        purpose: 'Fictional request: plan aerial searches with the drift tool.', referee_name: 'B. Example', referee_email: 'b.example@rescue-centre.example', status: 'pending', created_at: Date.now() / 1000 - 86400 },
      { id: 2, name: 'C. Sample', email: 'c.sample@ngo.example', organisation: 'Sample Search and Rescue NGO', org_type: 'sar_ngo', position: 'Coordinator',
        purpose: 'Fictional request: log alerts and keep a shared timeline.', referee_name: 'D. Sample', referee_email: 'd.sample@ngo.example', status: 'pending', created_at: Date.now() / 1000 - 3600 },
    ];
    const users = [{ id: 1, email: 'demo@hope-atlas.example', name: 'Demo visitor', organisation: 'Demo', role: 'admin', status: 'approved', approved_by: '–', expires_at: Date.now() / 1000 + 183 * 86400 }];
    const ready = H.loadJSON(BASE + 'data/cases_sample.json').then((d) => { d.cases.forEach((c) => { cases.push(c.case); events[c.case.id] = c.events.slice(); }); });
    return {
      me: async () => users[0],
      outlook: () => H.loadJSON(BASE + 'data/outlook_sample.json'),
      metgrid: () => H.loadJSON(BASE + 'data/metgrid_sample.json'),
      // the demo shows the public 1° summary; the console serves the 0.5° grid
      patterns: () => H.loadJSON(H.base + 'data/patterns.json'),
      cases: async (s) => { await ready; note('case_list', s); return cases.filter((c) => s === 'all' || c.status === s).slice().reverse(); },
      caseGet: async (id) => { await ready; note('case_read', id); return { case: cases.find((c) => c.id === id), events: (events[id] || []).slice().sort((a, b) => (a.at < b.at ? -1 : 1)), can_manage: true }; },
      share: async (id, b) => { Object.assign(cases.find((c) => c.id === id), b); note('case_share', id + ':' + b.visibility); return {}; },
      orgs: async () => ['Sample Rescue Coordination Centre', 'Sample Search and Rescue NGO'],
      caseCreate: async (b) => { await ready; const id = nextId++; cases.push(Object.assign({ id, status: 'open', organisation: 'Demo', shared_with: [] }, b)); events[id] = [{ at: b.first_alert_at, kind: 'alert', actor: 'Demo', detail: 'Case opened', lat: b.lat, lon: b.lon }]; note('case_create', id); return { id }; },
      eventAdd: async (id, b) => { events[id].push(b); note('event_add', id + ':' + b.kind); return {}; },
      caseClose: async (id, b) => { Object.assign(cases.find((c) => c.id === id), b, { status: 'closed' }); note('case_close', id); return {}; },
      requests: async () => requests,
      approve: async (id, b) => { const r = requests.find((x) => x.id === id); r.status = 'approved'; users.push({ id: users.length + 1, email: r.email, name: r.name, organisation: r.organisation, role: b.role, status: 'approved', approved_by: 'demo', expires_at: Date.now() / 1000 + b.expires_days * 86400 }); note('approve', 'request ' + id + ' as ' + b.role); return {}; },
      reject: async (id) => { requests.find((x) => x.id === id).status = 'rejected'; note('reject', 'request ' + id); return {}; },
      users: async () => users,
      revoke: async (id) => { const u = users.find((x) => x.id === id); if (u.id === 1) throw new Error('The demo keeps its own account'); u.status = 'revoked'; note('revoke', 'user ' + id); return {}; },
      audit: async () => log.slice(0, 200),
      signout: async () => {},
    };
  }

  const S = { me: null, out: null, grid: null, inc: null, land: null, hot: null, day: 0, drawn: {}, sel: null, newPos: null };
  let P;

  /* ------------------------------------------------------------------ tabs */
  function showTab(name) {
    document.querySelectorAll('#tabs button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === name)));
    document.querySelectorAll('.pane').forEach((p) => p.classList.toggle('on', p.id === 'pane-' + name));
    if (!S.drawn[name]) { S.drawn[name] = true; RENDER[name](); }
  }

  /* ------------------------------------------------------------------ maps */
  const CENTRAL = { type: 'Feature', geometry: { type: 'Polygon', coordinates: [[[9.5, 30.5], [9.5, 38.5], [20.5, 38.5], [20.5, 30.5], [9.5, 30.5]]] } };
  function map(elId, bbox, label) {
    const m = H.mapBase($(elId), S.land, { bbox, ratio: 0.72, label });
    m.over = m.zg.append('g');
    H.zoomable(m, null);
    m.pointer = (ev) => { const p = d3.zoomTransform(m.svg.node()).invert(d3.pointer(ev, m.svg.node())); return m.proj.invert(p); };
    return m;
  }
  const kmBetween = (a, b) => d3.geoDistance(a, b) * 6371;

  /* ------------------------------------------------------------------ sea state */
  function renderSea() {
    const o = S.out;
    if (!o) { $('sea-issued').textContent = 'The forecast has not been built yet. It is refreshed daily by pipeline/forecast.py.'; return; }
    $('sea-issued').textContent = (o.sample ? o.note_demo + ' ' : 'Issued ' + fmtTime(o.issued) + ' UTC from ' + o.source + '. ');
    $('sea-rule').textContent = H.t('hz_rule');
    const days = [...new Set(o.rows.map((r) => r.date))].sort();
    $('sea-days').replaceChildren(el('span', { class: 'lbl' }, 'Day'), ...days.map((d, i) => el('button', { class: 'chip', type: 'button', 'aria-pressed': String(i === S.day), onclick: () => { S.day = i; renderSea(); } }, d)));
    $('sea-legend').replaceChildren(...H.HZ.map((h) => el('span', {}, el('i', { class: 'sw', style: 'background:' + H.hazardColor(h) }), H.t('hz_' + h))), el('span', {}, '❄ cold night'));
    const m = map('sea-map', H.BBOX, 'Map of corridor points coloured by forecast hazard');
    const day = days[S.day];
    const pts = o.rows.filter((r) => r.date === day);
    const tt = H.tip($('sea-map'));
    m.over.selectAll('circle').data(pts).join('circle').attr('cx', (d) => m.proj([d.lon, d.lat])[0]).attr('cy', (d) => m.proj([d.lon, d.lat])[1]).attr('r', 7)
      .style('fill', (d) => H.hazardColor(d.hazard)).style('stroke', 'var(--fg)').style('stroke-width', (d) => (d.cold ? 2 : 0.5)).style('vector-effect', 'non-scaling-stroke')
      .on('pointerenter pointermove', (ev, d) => { const [x, y] = d3.pointer(ev, $('sea-map')); tt.replaceChildren(el('div', { style: 'font-weight:600' }, d.point), el('div', { class: 'm' }, H.tc(d.corridor)),
        el('div', {}, `${H.t('hz_' + d.hazard)} · ${H.t('wave')} ${d.wave_max_m} m · ${H.t('wind')} ${d.wind_max_kmh} km/h · ${H.t('gust')} ${d.gust_max_kmh} km/h · ${H.t('tmin')} ${d.tmin_c} °C${d.cold ? ' ❄' : ''}`)); H.place($('sea-map'), tt, x, y); })
      .on('pointerleave', () => { tt.hidden = true; });
    const byPoint = d3.group(o.rows, (r) => r.point);
    $('sea-table').replaceChildren(
      el('thead', {}, el('tr', {}, el('th', {}, H.t('th_point')), ...days.map((d) => el('th', {}, d)))),
      el('tbody', {}, [...byPoint].map(([p, rs]) => el('tr', {}, el('td', {}, p, el('div', { class: 'small' }, H.tc(rs[0].corridor))),
        ...days.map((d) => { const r = rs.find((x) => x.date === d); return el('td', {}, r ? [el('span', { class: 'hz hz-' + r.hazard }, H.t('hz_' + r.hazard) + (r.cold ? ' ❄' : '')), el('div', { class: 'small' }, `${r.wave_max_m} m · ${r.wind_max_kmh}/${r.gust_max_kmh} km/h`)] : '–'); })))));
  }

  /* ------------------------------------------------------------------ drift forecast */
  function sampler(g) {
    const nx = g.lons.length, ny = g.lats.length, x0 = g.lons[0], y0 = g.lats[0], dx = g.lons[1] - g.lons[0], dy = g.lats[1] - g.lats[0], nt = g.times.length;
    return (arr, lon, lat, th) => {
      const fx = (lon - x0) / dx, fy = (lat - y0) / dy;
      if (fx < 0 || fy < 0 || fx > nx - 1 || fy > ny - 1) return null;
      const i = Math.min(nx - 2, Math.floor(fx)), j = Math.min(ny - 2, Math.floor(fy)), ax = fx - i, ay = fy - j;
      const t0 = Math.max(0, Math.min(nt - 1, Math.floor(th))), t1 = Math.min(nt - 1, t0 + 1), at = Math.max(0, Math.min(1, th - t0));
      let s = 0, w = 0;
      [[i, j, (1 - ax) * (1 - ay)], [i + 1, j, ax * (1 - ay)], [i, j + 1, (1 - ax) * ay], [i + 1, j + 1, ax * ay]].forEach(([a, b, wt]) => {
        const row = arr[b * nx + a]; if (!row) return;
        const v0 = row[t0], v1 = row[t1]; if (v0 == null || v1 == null) return;
        s += wt * (v0 * (1 - at) + v1 * at); w += wt;
      });
      return w > 0 ? s / w : 0;
    };
  }
  function gauss() { let u = 0, v = 0; while (!u) u = Math.random(); while (!v) v = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }

  function simulate(g, lat, lon, start, hours, n) {
    const at = sampler(g), dt = 900, steps = hours * 3600 / dt, K = 50, sig = Math.sqrt(2 * K * dt);
    const marks = [6, 12, 24, 48].filter((h) => h <= hours);
    const ps = d3.range(n).map(() => ({ lat, lon, L: 0.025 + Math.random() * 0.02, a: (Math.random() < 0.5 ? -1 : 1) * (10 + Math.random() * 10) * Math.PI / 180, s: 1 + 0.15 * gauss(), state: 'sea' }));
    const snaps = {};
    for (let k = 1; k <= steps; k++) {
      const th = start + (k - 1) * dt / 3600;
      ps.forEach((p) => {
        if (p.state !== 'sea') return;
        const cu = at(g.current_u, p.lon, p.lat, th), cv = at(g.current_v, p.lon, p.lat, th), wu = at(g.wind_u, p.lon, p.lat, th), wv = at(g.wind_v, p.lon, p.lat, th);
        if (cu == null || wu == null) { p.state = 'outside'; return; }
        const lu = p.L * (wu * Math.cos(p.a) - wv * Math.sin(p.a)), lv = p.L * (wu * Math.sin(p.a) + wv * Math.cos(p.a));
        const u = p.s * cu + lu, v = p.s * cv + lv;
        p.lat += (v * dt + sig * gauss()) / 111320;
        p.lon += (u * dt + sig * gauss()) / (111320 * Math.cos(p.lat * Math.PI / 180));
      });
      if (k % 4 === 0) ps.forEach((p) => { if (p.state === 'sea' && d3.geoContains(S.land, [p.lon, p.lat])) p.state = 'coast'; });
      const h = k * dt / 3600;
      if (marks.includes(h)) snaps[h] = ps.map((p) => ({ lat: p.lat, lon: p.lon, state: p.state }));
    }
    return { marks, snaps };
  }
  function summarise(pts) {
    const sea = pts.filter((p) => p.state !== 'outside');
    const c = [d3.mean(sea, (p) => p.lon), d3.mean(sea, (p) => p.lat)];
    const d = sea.map((p) => kmBetween(c, [p.lon, p.lat])).sort(d3.ascending);
    return { c, r50: d3.quantileSorted(d, 0.5), r90: d3.quantileSorted(d, 0.9), coast: pts.filter((p) => p.state === 'coast').length / pts.length, outside: pts.filter((p) => p.state === 'outside').length / pts.length };
  }

  function renderDrift() {
    const g = S.grid;
    if (!g) { $('drift-out').hidden = false; $('drift-out').replaceChildren(el('p', { class: 'small' }, 'The met-ocean grid has not been built yet. It is refreshed daily by pipeline/forecast.py.')); return; }
    $('d-start').replaceChildren(...g.times.slice(0, -6).map((t, i) => el('option', { value: i }, (g.sample ? 'hour ' + i : fmtTime(t) + ' UTC'))));
    const m = map('drift-map', CENTRAL, 'Map of forecast surface currents; click to set a last known position');
    S.driftMap = m;
    drawCurrents(m, Number($('d-start').value || 0));
    $('drift-legend').replaceChildren(el('span', {}, el('i', { class: 'sw', style: 'background:var(--muted)' }), 'surface current'), ...[6, 12, 24, 48].map((h, i) => el('span', {}, el('i', { class: 'sw', style: 'background:' + d3.interpolateRgb('#d9b44a', '#8e2a22')(i / 3) }), h + ' h')),
      el('span', {}, '◯ 50% and 90% areas'));
    m.svg.on('click', (ev) => { const [lon, lat] = m.pointer(ev); $('d-lat').value = lat.toFixed(3); $('d-lon').value = lon.toFixed(3); marker(m, lat, lon); });
    $('d-start').onchange = () => drawCurrents(m, Number($('d-start').value));
    if (S.pendingDrift) { const { lat, lon } = S.pendingDrift; $('d-lat').value = lat; $('d-lon').value = lon; marker(m, lat, lon); S.pendingDrift = null; }
  }
  function marker(m, lat, lon) {
    m.over.selectAll('.start').remove();
    const [x, y] = m.proj([lon, lat]);
    m.over.append('path').attr('class', 'start').attr('d', d3.symbol(d3.symbolCross, 90)()).attr('transform', `translate(${x},${y})`).style('fill', 'var(--fg)');
  }
  function drawCurrents(m, t) {
    const g = S.grid, nx = g.lons.length;
    m.zg.selectAll('.cur').remove();
    const q = m.zg.insert('g', () => m.over.node()).attr('class', 'cur');
    g.lats.forEach((la, j) => g.lons.forEach((lo, i) => {
      const u = g.current_u[j * nx + i]?.[t], v = g.current_v[j * nx + i]?.[t];
      if (u == null || v == null || d3.geoContains(S.land, [lo, la])) return;
      const sp = Math.hypot(u, v); if (sp < 0.01) return;
      const [x, y] = m.proj([lo, la]), L = Math.min(22, 60 * sp);
      const x2 = x + L * u / sp, y2 = y - L * v / sp;
      q.append('line').attr('x1', x).attr('y1', y).attr('x2', x2).attr('y2', y2).style('stroke', 'var(--muted)').style('stroke-opacity', 0.55).style('stroke-width', 1).style('vector-effect', 'non-scaling-stroke');
      q.append('circle').attr('cx', x2).attr('cy', y2).attr('r', 1.4).style('fill', 'var(--muted)');
    }));
  }
  function runDrift(ev) {
    ev.preventDefault();
    const lat = Number($('d-lat').value), lon = Number($('d-lon').value), start = Number($('d-start').value), hours = Number($('d-hours').value), g = S.grid;
    if (!(lat >= g.lats[0] && lat <= g.lats.at(-1) && lon >= g.lons[0] && lon <= g.lons.at(-1))) { msg('The position is outside the forecast grid (10–20°E, 31–38°N).', 'err'); return; }
    if (d3.geoContains(S.land, [lon, lat])) { msg('That position is on land.', 'err'); return; }
    const avail = g.times.length - 1 - start, H_ = Math.min(hours, avail);
    msg(H_ < hours ? `The forecast only reaches ${avail} hours past that start; showing ${H_} hours.` : '');
    const m = S.driftMap; marker(m, lat, lon);
    const r = simulate(g, lat, lon, start, H_, 400);
    m.over.selectAll('.drift').remove();
    const gD = m.over.append('g').attr('class', 'drift');
    const col = (h) => d3.interpolateRgb('#d9b44a', '#8e2a22')([6, 12, 24, 48].indexOf(h) / 3);
    const rows = [], track = [[lon, lat]];
    r.marks.forEach((h) => {
      const pts = r.snaps[h], s = summarise(pts);
      track.push(s.c);
      gD.append('g').selectAll('circle').data(pts.filter((p) => p.state !== 'outside')).join('circle').attr('cx', (p) => m.proj([p.lon, p.lat])[0]).attr('cy', (p) => m.proj([p.lon, p.lat])[1])
        .attr('r', 1.6).style('fill', col(h)).style('fill-opacity', 0.55);
      [s.r50, s.r90].forEach((rk, i) => gD.append('path').datum(d3.geoCircle().center(s.c).radius(rk / 111.32)()).attr('d', m.path).style('fill', 'none')
        .style('stroke', col(h)).style('stroke-width', i ? 1 : 2).style('stroke-dasharray', i ? '4 3' : null).style('vector-effect', 'non-scaling-stroke'));
      rows.push({ h, s });
    });
    gD.append('path').datum({ type: 'LineString', coordinates: track }).attr('d', m.path).style('fill', 'none').style('stroke', 'var(--fg)').style('stroke-width', 1.2).style('vector-effect', 'non-scaling-stroke');
    const out = $('drift-out'); out.hidden = false;
    out.replaceChildren(el('b', {}, 'Drift from ' + lat.toFixed(3) + '°N ' + lon.toFixed(3) + '°E'),
      el('table', { class: 'tbl' }, el('thead', {}, el('tr', {}, el('th', {}, 'After'), el('th', {}, 'Centre'), el('th', { class: 'n' }, '50% within'), el('th', { class: 'n' }, '90% within'), el('th', { class: 'n' }, 'Reached coast'))),
        el('tbody', {}, rows.map(({ h, s }) => el('tr', {}, el('td', {}, h + ' h'), el('td', {}, s.c[1].toFixed(2) + '°N ' + s.c[0].toFixed(2) + '°E'),
          el('td', { class: 'n' }, Math.round(s.r50) + ' km'), el('td', { class: 'n' }, Math.round(s.r90) + ' km'), el('td', { class: 'n' }, H.pct(s.coast) + (s.outside > 0.01 ? ' (' + H.pct(s.outside) + ' left the grid)' : '')))))),
      el('p', { class: 'small' }, (g.sample ? 'Demo: computed on an invented current and wind field. ' : 'Forecast issued ' + fmtTime(g.issued) + ' UTC. ') + 'Distances are from the centre of the cloud of virtual boats.'));
  }

  /* ------------------------------------------------------------------ hotspots, near-point search, calendar */
  function renderRisk() {
    const m = map('risk-map', H.BBOX, 'Map of statistical hotspots of deaths; click to list past incidents near a point');
    S.riskMap = m;
    const inc = S.inc.filter((d) => !d.coord_flag);
    const r = d3.scaleSqrt().domain([1, 1000]).range([1, 14]);
    m.over.append('g').selectAll('circle').data(inc).join('circle').attr('cx', (d) => m.proj([d.lon, d.lat])[0]).attr('cy', (d) => m.proj([d.lon, d.lat])[1]).attr('r', (d) => r(Math.max(1, d.total)))
      .style('fill', 'none').style('stroke', 'var(--muted)').style('stroke-opacity', 0.35).style('stroke-width', 0.6).style('vector-effect', 'non-scaling-stroke');
    m.hex = m.over.append('g');
    drawHot(); drawRisk(m);
    $('r-model').onchange = () => drawRisk(m);
    $('risk-legend').replaceChildren(...[90, 95, 99].map((c) => el('span', {}, el('i', { class: 'sw', style: 'background:var(--bad);opacity:' + ({ 90: 0.35, 95: 0.6, 99: 0.9 })[c] }), c + '% hotspot')), el('span', {}, '○ incident (size = dead and missing)'),
      el('span', {}, el('i', { class: 'sw', style: 'background:var(--warn);opacity:.6' }), 'deaths recorded in this calendar month, earlier years (darker = more)'));
    m.svg.on('click', (ev) => near(m.pointer(ev)));
    $('r-period').onchange = drawHot;
    $('r-radius').onchange = () => { if (S.nearAt) near(S.nearAt); };
    const cal = S.inc.filter((d) => d.year <= 2025);
    const tot = d3.rollups(cal, (v) => d3.sum(v, (d) => d.total), (d) => d.corridor).sort((a, b) => b[1] - a[1]).filter((d) => d[1] >= 50 && !/Unplaced/.test(d[0]));
    const cells = d3.flatRollup(cal, (v) => d3.sum(v, (d) => d.total), (d) => d.corridor, (d) => d.month).map(([row, col, v]) => ({ row, col, v }));
    H.heat($('risk-cal'), cells, tot.map((d) => d[0]), d3.range(1, 13), (c, w) => H.month(c, w > 40 ? 'short' : 'narrow'), 'Dead and missing by corridor and month');
  }
  function drawHot() {
    const m = S.riskMap, per = S.hot && S.hot.periods[$('r-period').value];
    m.hex.selectAll('*').remove();
    if (!per) return;
    m.hex.selectAll('path').data(per.cells.filter((c) => c.z > 0)).join('path').attr('d', (c) => m.path({ type: 'Polygon', coordinates: [c.hex.concat([c.hex[0]]).reverse()] }))
      .style('fill', 'var(--bad)').style('fill-opacity', (c) => ({ 90: 0.35, 95: 0.6, 99: 0.9 })[c.confidence] || 0).style('stroke', 'none')
      .append('title').text((c) => `${c.confidence}% hotspot · ${H.nf(c.victims)} dead and missing in this cell`);
  }
  function near(pt) {
    S.nearAt = pt;
    const R = Number($('r-radius').value), m = S.riskMap;
    m.over.selectAll('.ring').remove();
    m.over.append('path').attr('class', 'ring').datum(d3.geoCircle().center(pt).radius(R / 111.32)()).attr('d', m.path).style('fill', 'var(--accent)').style('fill-opacity', 0.08).style('stroke', 'var(--accent)').style('vector-effect', 'non-scaling-stroke');
    const hits = S.inc.filter((d) => !d.coord_flag && kmBetween(pt, [d.lon, d.lat]) <= R);
    const v = d3.sum(hits, (d) => d.total), mo = d3.rollup(hits, (x) => d3.sum(x, (d) => d.total), (d) => d.month);
    const top = hits.slice().sort((a, b) => b.total - a.total).slice(0, 8);
    const maxm = d3.max([...mo.values()]) || 1;
    $('near').replaceChildren(...[
      el('b', {}, `Within ${R} km of ${pt[1].toFixed(2)}°N ${pt[0].toFixed(2)}°E`),
      riskLine(pt[1], pt[0]),
      el('p', {}, `${H.nf(hits.length)} recorded incidents, ${H.nf(v)} dead and missing, 2014–${S.inc.at(-1).year}.`),
      hits.length ? el('div', {}, el('div', { class: 'small' }, 'By month'),
        el('div', { style: 'display:grid;grid-template-columns:repeat(12,1fr);gap:2px;align-items:end;height:60px' }, d3.range(1, 13).map((k) => el('div', { title: H.month(k, 'long') + ': ' + H.nf(mo.get(k) || 0), style: `background:var(--accent);height:${Math.max(1, 56 * (mo.get(k) || 0) / maxm)}px` }))),
        el('div', { style: 'display:grid;grid-template-columns:repeat(12,1fr);gap:2px;font-size:10px;color:var(--muted);text-align:center' }, d3.range(1, 13).map((k) => el('span', {}, H.month(k, 'narrow'))))) : null,
      top.length ? el('table', { class: 'tbl' }, el('thead', {}, el('tr', {}, el('th', {}, 'Date'), el('th', {}, 'Where'), el('th', { class: 'n' }, 'Dead and missing'))),
        el('tbody', {}, top.map((d) => el('tr', {}, el('td', {}, d.date), el('td', {}, d.location), el('td', { class: 'n' }, H.nf(d.total)))))) : el('p', { class: 'small' }, 'No recorded incidents in this area.'),
      el('p', { class: 'small' }, 'Source: IOM Missing Migrants Project. Records with position errors are left out. Absence of records is not evidence of safety.')].filter(Boolean));
  }


  /* ------------------------------------------------------------------ historical pattern (not a prediction) */
  function patAt(lat, lon) {
    const R = S.pat; if (!R) return null; const d = R.cell_deg || 1;
    return R.cells.find((c) => lat >= c.lat && lat < c.lat + d && lon >= c.lon && lon < c.lon + d) || null;
  }
  function riskLine(lat, lon) {
    const R = S.pat; if (!R) return el('p', { class: 'small' }, 'Historical summary not available.');
    const c = patAt(lat, lon), mo = H.month(R.month, 'long');
    if (!c) return el('p', {}, el('b', {}, `No deaths recorded in this ${R.cell_deg}° cell`), el('br', {}), el('span', { class: 'small' }, 'Absence of records is not evidence of safety.'));
    return el('p', {}, el('b', {}, `This ${R.cell_deg}° cell: ${H.nf(c.same_month)} dead and missing in ${mo} (${R.years}), ${H.nf(c.last12)} in the last 12 months`),
      el('br', {}), el('span', { class: 'small' }, `Average 12 months in the 3 years before: ${c.prev_avg12}. Nearest main landing port: ${c.port}, ${c.port_km} km. A summary of the past, not a prediction.`));
  }
  function drawRisk(m) {
    const R = S.pat; m.riskG = m.riskG || m.over.insert('g', ':first-child'); m.riskG.selectAll('*').remove(); if (!R || !$('r-model').checked) return;
    const d = R.cell_deg || 1, max = d3.max(R.cells, (c) => c.same_month) || 1, op = d3.scaleSqrt().domain([0, max]).range([0, 0.85]);
    m.riskG.selectAll('path').data(R.cells.filter((c) => c.same_month > 0)).join('path')
      .attr('d', (c) => m.path({ type: 'Polygon', coordinates: [[[c.lon, c.lat], [c.lon, c.lat + d], [c.lon + d, c.lat + d], [c.lon + d, c.lat], [c.lon, c.lat]]] }))
      .style('fill', 'var(--warn)').style('fill-opacity', (c) => op(c.same_month)).style('stroke', 'none')
      .append('title').text((c) => `${H.month(R.month, 'long')} ${R.years}: ${H.nf(c.same_month)} dead and missing · last 12 months: ${H.nf(c.last12)}`);
  }

  /* ------------------------------------------------------------------ case log */
  const KINDS = ['alert', 'relayed', 'rcc_informed', 'asset_tasked', 'asset_on_scene', 'sighting', 'lost_contact', 'rescue', 'interception', 'disembarkation', 'note'];
  const KLABEL = { alert: 'Alert received', relayed: 'Alert relayed', rcc_informed: 'Rescue centre informed', asset_tasked: 'Asset tasked', asset_on_scene: 'Asset on scene', sighting: 'Sighting',
    lost_contact: 'Contact lost', rescue: 'Rescue', interception: 'Interception', disembarkation: 'Disembarkation', note: 'Note' };
  async function renderCases() {
    const m = map('cases-map', CENTRAL, 'Map of cases; click to set the position of a new case');
    S.casesMap = m;
    m.svg.on('click', (ev) => { if ($('case-form').hidden) return; const [lon, lat] = m.pointer(ev); $('n-lat').value = lat.toFixed(3); $('n-lon').value = lon.toFixed(3); marker(m, lat, lon); });
    await listCases();
  }
  async function listCases() {
    const rows = await P.cases($('c-status').value);
    const m = S.casesMap;
    m.over.selectAll('.case').remove();
    m.over.append('g').attr('class', 'case').selectAll('circle').data(rows).join('circle').attr('cx', (c) => m.proj([c.lon, c.lat])[0]).attr('cy', (c) => m.proj([c.lon, c.lat])[1]).attr('r', 6)
      .style('fill', (c) => (c.status === 'open' ? 'var(--warn)' : 'var(--muted)')).style('stroke', 'var(--bg)').style('cursor', 'pointer').on('click', (ev, c) => { ev.stopPropagation(); openCase(c.id); })
      .append('title').text((c) => `Case ${c.id} · ${fmtTime(c.first_alert_at)}`);
    $('cases-table').replaceChildren(el('thead', {}, el('tr', {}, el('th', {}, 'Case'), el('th', {}, 'First alert (UTC)'), el('th', {}, 'Position'), el('th', { class: 'n' }, 'People'), el('th', {}, 'Status'))),
      el('tbody', {}, rows.map((c) => el('tr', { class: 'clk', tabindex: 0, onclick: () => openCase(c.id), onkeydown: (e) => { if (e.key === 'Enter') openCase(c.id); } },
        el('td', {}, '#' + c.id), el('td', {}, fmtTime(c.first_alert_at)), el('td', {}, `${c.lat.toFixed(2)}°N ${c.lon.toFixed(2)}°E`), el('td', { class: 'n' }, c.people ?? '–'),
        el('td', {}, el('span', { class: 'pill ' + c.status }, c.status + (c.outcome ? ' · ' + c.outcome : '')))))));
    if (!rows.length) $('cases-table').append(el('tbody', {}, el('tr', {}, el('td', { colspan: 5, class: 'small' }, 'No cases.'))));
  }
  async function openCase(id) {
    const { case: c, events, can_manage: manage } = await P.caseGet(id);
    S.sel = id;
    const last = events.filter((e) => e.lat != null).at(-1) || c;
    const box = $('case-detail');
    const evForm = el('form', { class: 'form' },
      el('b', {}, 'Add to timeline'),
      el('div', { class: 'row' }, el('label', {}, 'When (UTC)', el('input', { type: 'datetime-local', name: 'at', required: true, value: new Date().toISOString().slice(0, 16) })),
        el('label', {}, 'What', el('select', { name: 'kind' }, KINDS.filter((k) => k !== 'alert').map((k) => el('option', { value: k }, KLABEL[k]))))),
      el('div', { class: 'row' }, el('label', {}, 'Who', el('input', { type: 'text', name: 'actor', maxlength: 120, value: S.me.organisation || '' })),
        el('label', {}, 'Lat', el('input', { type: 'number', step: '0.001', name: 'lat', min: 28, max: 47 })), el('label', {}, 'Lon', el('input', { type: 'number', step: '0.001', name: 'lon', min: -7, max: 37 }))),
      el('label', {}, 'Detail', el('input', { type: 'text', name: 'detail', maxlength: 1000 })),
      el('button', { class: 'btn primary', type: 'submit' }, 'Add'));
    evForm.addEventListener('submit', async (e) => {
      e.preventDefault(); const f = Object.fromEntries(new FormData(evForm).entries());
      const b = { at: f.at, kind: f.kind, actor: f.actor, detail: f.detail }; if (f.lat && f.lon) { b.lat = Number(f.lat); b.lon = Number(f.lon); }
      try { await P.eventAdd(id, b); msg('Added.', 'ok'); openCase(id); listCases(); } catch (err) { msg(err.message, 'err'); }
    });
    const closeForm = el('form', { class: 'form' }, el('b', {}, 'Close case (coordinators)'),
      el('div', { class: 'row' }, el('label', {}, 'Outcome', el('select', { name: 'outcome' }, ['rescued', 'intercepted', 'arrived', 'shipwreck', 'unknown'].map((o) => el('option', {}, o)))),
        el('label', {}, 'Survivors', el('input', { type: 'number', name: 'survivors', min: 0, value: 0 })), el('label', {}, 'Dead', el('input', { type: 'number', name: 'dead', min: 0, value: 0 })), el('label', {}, 'Missing', el('input', { type: 'number', name: 'missing', min: 0, value: 0 }))),
      el('button', { class: 'btn', type: 'submit' }, 'Close case'));
    closeForm.addEventListener('submit', async (e) => {
      e.preventDefault(); const f = Object.fromEntries(new FormData(closeForm).entries());
      try { await P.caseClose(id, { outcome: f.outcome, survivors: Number(f.survivors), dead: Number(f.dead), missing: Number(f.missing) }); msg('Case closed.', 'ok'); openCase(id); listCases(); } catch (err) { msg(err.message, 'err'); }
    });
    box.replaceChildren(...[
      el('b', {}, 'Case #' + c.id + ' '), el('span', { class: 'pill ' + c.status }, c.status + (c.outcome ? ' · ' + c.outcome : '')),
      el('dl', { class: 'kv' }, el('dt', {}, 'First alert'), el('dd', {}, fmtTime(c.first_alert_at) + ' UTC'), el('dt', {}, 'Position'), el('dd', {}, `${c.lat}°N ${c.lon}°E`),
        el('dt', {}, 'Opened by'), el('dd', {}, c.organisation || '–'),
        el('dt', {}, 'Visible to'), el('dd', {}, c.visibility === 'all' ? 'All approved responders' : [c.organisation || 'Opening organisation', ...(c.shared_with || [])].join(', ')),
        el('dt', {}, 'People'), el('dd', {}, `${c.people ?? '–'} (children ${c.children ?? '–'})`), el('dt', {}, 'Boat'), el('dd', {}, c.boat || '–'), el('dt', {}, 'Condition'), el('dd', {}, c.condition || '–'),
        c.status === 'closed' ? [el('dt', {}, 'Result'), el('dd', {}, `survivors ${c.survivors ?? '–'}, dead ${c.dead ?? '–'}, missing ${c.missing ?? '–'}`)] : null),
      el('button', { class: 'btn', type: 'button', onclick: () => { S.pendingDrift = { lat: last.lat, lon: last.lon }; S.drawn.drift ? (renderDriftPending(), showTab('drift')) : showTab('drift'); } }, 'Drift forecast from last known position'),
      el('h3', {}, 'Planning sheet'),
      riskLine(last.lat, last.lon),
      (() => { const hits = S.inc.filter((d) => !d.coord_flag && kmBetween([last.lon, last.lat], [d.lon, d.lat]) <= 50);
        return el('p', {}, `Within 50 km since 2014: ${H.nf(hits.length)} recorded incidents, ${H.nf(d3.sum(hits, (d) => d.total))} dead and missing` + (hits.length ? `, most in ${H.month(d3.greatest(d3.rollups(hits, (v) => v.length, (d) => d.month), (x) => x[1])[0], 'long')}.` : '.')); })(),
      (() => { const pts = S.out && S.out.rows; if (!pts || !pts.length) return el('p', { class: 'small' }, 'Sea outlook not available.');
        const nearest = d3.least(pts, (r) => kmBetween([last.lon, last.lat], [r.lon, r.lat])); const k = kmBetween([last.lon, last.lat], [nearest.lon, nearest.lat]);
        const days = pts.filter((r) => r.point === nearest.point);
        return el('div', {}, el('div', { class: 'small' }, `Sea outlook at ${nearest.point} (${Math.round(k)} km away):`),
          el('ul', { class: 'small' }, days.map((r) => el('li', {}, `${r.date}: ${r.hazard} · waves up to ${r.wave_max_m} m · wind up to ${r.wind_max_kmh} km/h${r.cold ? ' · cold night' : ''}`)))); })(),
      el('p', { class: 'small' }, 'Satellite: open the free radar and optical views for the last known position in the Copernicus Browser from the public atlas incident tools; ship traffic appears here once the Global Fishing Watch token is set.'),
      el('h3', {}, 'Timeline'),
      el('ul', { class: 'timeline' }, events.map((e) => el('li', {}, el('span', { class: 't' }, fmtTime(e.at) + ' '), el('span', { class: 'k' }, KLABEL[e.kind] || e.kind), e.actor ? ' · ' + e.actor : '',
        e.detail ? el('div', {}, e.detail) : null, e.lat != null ? el('div', { class: 'small' }, `${e.lat}°N ${e.lon}°E`) : null))),
      c.status === 'open' ? evForm : null,
      c.status === 'open' && manage ? closeForm : null, manage ? await shareForm(c) : null].filter(Boolean));
  }
  async function shareForm(c) {
    const others = await P.orgs().catch(() => []);
    const f = el('form', { class: 'form' }, el('b', {}, 'Who can see this case'),
      el('label', {}, 'Visibility', el('select', { name: 'visibility' }, el('option', { value: 'organisation', selected: c.visibility !== 'all' }, 'My organisation and those ticked below'), el('option', { value: 'all', selected: c.visibility === 'all' }, 'All approved responders'))),
      others.length ? el('fieldset', { style: 'border:1px solid var(--line);border-radius:6px' }, el('legend', { class: 'small' }, 'Share with'),
        others.map((o) => el('label', { style: 'display:flex;gap:6px;font-size:13.5px' }, el('input', { type: 'checkbox', name: 'org', value: o, checked: (c.shared_with || []).includes(o) }), o))) : el('p', { class: 'small' }, 'No other organisations have approved accounts yet.'),
      el('button', { class: 'btn', type: 'submit' }, 'Save sharing'));
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      const b = { visibility: f.visibility.value, shared_with: [...f.querySelectorAll('input[name=org]:checked')].map((x) => x.value) };
      try { await P.share(c.id, b); msg('Sharing updated.', 'ok'); openCase(c.id); } catch (err) { msg(err.message, 'err'); }
    });
    return f;
  }
  function renderDriftPending() { const m = S.driftMap; if (!m || !S.pendingDrift) return; const { lat, lon } = S.pendingDrift; $('d-lat').value = lat; $('d-lon').value = lon; marker(m, lat, lon); S.pendingDrift = null; }
  function newCaseForm() {
    const f = $('case-form'); f.hidden = !f.hidden;
    if (!f.hidden) { $('n-at').value = new Date().toISOString().slice(0, 16); msg('Click the map to set the position.'); }
  }
  async function submitCase(ev) {
    ev.preventDefault();
    const n = (id) => ($(id).value === '' ? null : Number($(id).value));
    const b = { first_alert_at: $('n-at').value, lat: n('n-lat'), lon: n('n-lon'), people: n('n-people'), children: n('n-children'), boat: $('n-boat').value, condition: $('n-cond').value, visibility: $('n-vis').value };
    try { const r = await P.caseCreate(b); $('case-form').hidden = true; $('case-form').reset(); msg('Case opened.', 'ok'); await listCases(); openCase(r.id); } catch (err) { msg(err.message, 'err'); }
  }

  /* ------------------------------------------------------------------ access and audit */
  const ORG = { rescue_centre: 'Rescue coordination centre', coast_guard: 'Coast guard', sar_ngo: 'Search-and-rescue NGO', un_agency: 'UN agency', research: 'Research', other: 'Other' };
  const day = (t) => (t ? new Date(t * 1000).toISOString().slice(0, 10) : '–');
  async function renderAdmin() {
    const [reqs, users, log] = await Promise.all([P.requests(), P.users(), P.audit()]);
    $('a-req').replaceChildren(el('thead', {}, el('tr', {}, ['Received', 'Person', 'Organisation', 'Purpose', 'Referee', 'Decision'].map((h) => el('th', {}, h)))),
      el('tbody', {}, reqs.map((r) => {
        const role = el('select', { 'aria-label': 'Role' }, ['viewer', 'responder', 'coordinator'].map((x) => el('option', { value: x, selected: x === 'responder' }, x)));
        const note = el('input', { type: 'text', placeholder: 'How you checked (kept in the record)', maxlength: 500, 'aria-label': 'Note' });
        const act = (fn, label, done) => el('button', { class: 'btn', type: 'button', onclick: async () => { try { await fn(r.id, { role: role.value, expires_days: 183, note: note.value }); msg(done + '.', 'ok'); renderAdmin(); } catch (err) { msg(err.message, 'err'); } } }, label);
        return el('tr', {}, el('td', {}, day(r.created_at)), el('td', {}, r.name, el('div', { class: 'small' }, r.email, r.position ? ' · ' + r.position : '')),
          el('td', {}, r.organisation, el('div', { class: 'small' }, ORG[r.org_type] || r.org_type)), el('td', {}, el('div', { class: 'small' }, r.purpose)),
          el('td', {}, r.referee_name, el('div', { class: 'small' }, r.referee_email)),
          el('td', {}, r.status === 'pending' ? [role, note, act(P.approve, 'Approve', 'Approved'), act(P.reject, 'Reject', 'Rejected')] : el('span', { class: 'pill' }, r.status)));
      })));
    $('a-users').replaceChildren(el('thead', {}, el('tr', {}, ['Person', 'Organisation', 'Role', 'Status', 'Approved by', 'Expires', ''].map((h) => el('th', {}, h)))),
      el('tbody', {}, users.map((u) => el('tr', {}, el('td', {}, u.name, el('div', { class: 'small' }, u.email)), el('td', {}, u.organisation), el('td', {}, u.role), el('td', {}, u.status), el('td', {}, u.approved_by || '–'), el('td', {}, day(u.expires_at)),
        el('td', {}, u.status === 'approved' ? el('button', { class: 'btn', type: 'button', onclick: async () => { try { await P.revoke(u.id); msg('Access revoked.', 'ok'); renderAdmin(); } catch (err) { msg(err.message, 'err'); } } }, 'Revoke') : '')))));
    $('a-audit').replaceChildren(el('thead', {}, el('tr', {}, ['When (UTC)', 'User', 'Action', 'Object'].map((h) => el('th', {}, h)))),
      el('tbody', {}, log.map((a) => el('tr', {}, el('td', {}, new Date(a.at * 1000).toISOString().slice(0, 19).replace('T', ' ')), el('td', {}, a.user_id ?? '–'), el('td', {}, a.action), el('td', {}, a.object)))));
  }

  const RENDER = { sea: renderSea, drift: renderDrift, risk: renderRisk, cases: renderCases, admin: renderAdmin };

  /* ------------------------------------------------------------------ start */
  async function start() {
    P = MODE === 'demo' ? makeDemo() : Live;
    await H.setLang('en');
    try { S.me = await P.me(); } catch (e) { return; }
    $('who').textContent = `${S.me.name || S.me.email} · ${S.me.organisation || ''} · ${S.me.role}`;
    if (MODE === 'demo') {
      const b = $('banner'); b.hidden = false;
      b.textContent = 'Demo. This page shows what the console can do. The sea state, the current and wind field and the cases are invented; the hotspots, calendar and past incidents are the real public IOM records. Nothing you do here is saved or sent anywhere.';
      $('signout').hidden = true;
    }
    document.querySelectorAll('#tabs button').forEach((b) => { if (b.dataset.min && !roleAtLeast(b.dataset.min)) b.hidden = true; b.addEventListener('click', () => showTab(b.dataset.tab)); });
    $('signout').addEventListener('click', async () => { await P.signout().catch(() => {}); location.href = '/console/login.html'; });
    $('drift-form').addEventListener('submit', runDrift);
    $('c-status').addEventListener('change', listCases);
    $('c-new').addEventListener('click', newCaseForm);
    $('case-form').addEventListener('submit', submitCase);
    const [out, grid, inc, land, hot, pat] = await Promise.all([P.outlook().catch(() => null), P.metgrid().catch(() => null), H.loadJSON(H.base + 'data/incidents.json'), H.loadJSON(H.base + 'data/land.json'), H.loadJSON(H.base + 'data/hotspots.json').catch(() => null), P.patterns().catch(() => null)]);
    Object.assign(S, { out, grid, inc: inc.rows, land, hot, pat });
    S.drawn.sea = true; renderSea();
    let w = window.innerWidth;
    window.addEventListener('resize', () => { if (Math.abs(window.innerWidth - w) < 40) return; w = window.innerWidth; const on = document.querySelector('.pane.on').id.slice(5); S.drawn = { [on]: true }; RENDER[on](); });
  }
  start().catch((e) => msg(e.message, 'err'));
})();
