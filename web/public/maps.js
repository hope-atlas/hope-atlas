/* HOPE Atlas: the small maps in the Analysis and Routes tabs.
   Every map is drawn from data/incidents.json (and data/departures.json for flows); records whose
   position contradicts their route (coord_flag) are left off, as on the main map. Each map has a
   "Show the numbers" table under it. */
(function () {
  'use strict';
  const $ = (s) => document.querySelector(s);
  const mapped = (D) => D.inc.filter((d) => d.lat != null && !d.coord_flag);

  // one small map; returns the map object from H.mapBase
  function mini(el, D, label, ratio) {
    return H.mapBase(el, D.land, { ratio: ratio || 0.6, label });
  }
  const rScale = (max, px) => d3.scaleSqrt().domain([0, max]).range([0, px]);

  // a hover card that works on every small map
  function hover(box, sel, lines) {
    const tt = H.tip(box);
    sel.style('cursor', 'default')
      .on('pointerenter pointermove', (ev, d) => { const [x, y] = d3.pointer(ev, box); tt.replaceChildren(); lines(d).forEach((l, i) => { const e = H.line(tt, l, i ? 'm' : null); if (!i) e.style.fontWeight = '600'; }); H.place(box, tt, x, y); })
      .on('pointerleave', () => { tt.hidden = true; });
  }

  // ---------------------------------------------------------------- 1. year by year
  function years(D) {
    const box = $('#map-years'); if (!box) return;
    const rows = mapped(D), ys = [...new Set(rows.map((d) => d.year))].sort();
    const r = rScale(d3.max(rows, (d) => d.total), 16);
    box.replaceChildren();
    ys.forEach((y) => {
      const cell = document.createElement('div'); cell.className = 'mini';
      const cap = document.createElement('div'); cap.className = 'mini-cap';
      const s = rows.filter((d) => d.year === y), tot = d3.sum(D.inc.filter((d) => d.year === y), (d) => d.total);
      cap.textContent = `${y} · ${H.nf(tot)}`;
      const mapEl = document.createElement('div'); mapEl.className = 'mini-map';
      cell.append(cap, mapEl); box.append(cell);
      const m = mini(mapEl, D, `${y}: ${H.nf(tot)} ${H.t('dead_missing')}`, 0.5);
      const c = m.zg.append('g').selectAll('circle').data(s.sort((a, b) => b.total - a.total)).join('circle')
        .attr('cx', (d) => m.proj([d.lon, d.lat])[0]).attr('cy', (d) => m.proj([d.lon, d.lat])[1]).attr('r', (d) => Math.max(1.2, r(d.total)))
        .style('fill', (d) => H.col(d.route)).style('fill-opacity', 0.55).style('stroke', (d) => H.col(d.route)).style('stroke-width', 0.5);
      hover(mapEl, c, (d) => [H.date(d.date), `${H.nf(d.total)} ${H.t('dead_missing')}`, d.location || '']);
    });
    H.dataTable(box, H.t('mp_years_h'), ['', ...H.ROUTES.map((k) => H.t(k)), H.t('total')],
      ys.map((y) => { const s = D.inc.filter((d) => d.year === y); return [String(y), ...H.ROUTES.map((k) => H.nf(d3.sum(s.filter((d) => d.route === k), (d) => d.total))), H.nf(d3.sum(s, (d) => d.total))]; }));
  }

  // ---------------------------------------------------------------- 2. seasons
  const SEASONS = [['mp_s_win', [12, 1, 2]], ['mp_s_spr', [3, 4, 5]], ['mp_s_sum', [6, 7, 8]], ['mp_s_aut', [9, 10, 11]]];
  function seasons(D) {
    const box = $('#map-seasons'); if (!box) return;
    const rows = mapped(D).filter((d) => d.year <= 2025);   // whole years only, so seasons compare fairly
    // 1° cells, total dead and missing per season
    const key = (d) => Math.floor(d.lat) + ',' + Math.floor(d.lon);
    const all = SEASONS.map(([k, ms]) => ({ k, cells: d3.rollups(rows.filter((d) => ms.includes(d.month)), (v) => d3.sum(v, (d) => d.total), key).map(([c, v]) => { const [a, b] = c.split(',').map(Number); return { lat: a, lon: b, v }; }) }));
    const max = d3.max(all.flatMap((s) => s.cells), (c) => c.v), col = d3.scaleSequentialLog(d3.interpolateYlOrRd).domain([1, max]);
    box.replaceChildren();
    all.forEach((s) => {
      const cell = document.createElement('div'); cell.className = 'mini';
      const cap = document.createElement('div'); cap.className = 'mini-cap'; cap.textContent = `${H.t(s.k)} · ${H.nf(d3.sum(s.cells, (c) => c.v))}`;
      const mapEl = document.createElement('div'); mapEl.className = 'mini-map'; cell.append(cap, mapEl); box.append(cell);
      const m = mini(mapEl, D, H.t(s.k), 0.5);
      const g = m.zg.append('g').selectAll('path').data(s.cells).join('path')
        .attr('d', (c) => { const p = [[c.lon, c.lat], [c.lon + 1, c.lat], [c.lon + 1, c.lat + 1], [c.lon, c.lat + 1]].map((q) => m.proj(q)); return 'M' + p.join('L') + 'Z'; })
        .style('fill', (c) => col(Math.max(1, c.v))).style('fill-opacity', 0.85);
      hover(mapEl, g, (c) => [`${c.lat}–${c.lat + 1}°N, ${c.lon}–${c.lon + 1}°E`, `${H.nf(c.v)} ${H.t('dead_missing')}`]);
    });
    H.dataTable(box, H.t('mp_seasons_h'), ['', ...H.ROUTES.map((k) => H.t(k)), H.t('total')],
      SEASONS.map(([k, ms]) => { const s = D.inc.filter((d) => d.year <= 2025 && ms.includes(d.month)); return [H.t(k), ...H.ROUTES.map((r) => H.nf(d3.sum(s.filter((d) => d.route === r), (d) => d.total))), H.nf(d3.sum(s, (d) => d.total))]; }));
  }

  // ---------------------------------------------------------------- 3. never found
  function neverFound(D) {
    const box = $('#map-missing'); if (!box) return;
    const rows = mapped(D), key = (d) => Math.floor(d.lat) + ',' + Math.floor(d.lon);
    const cells = d3.rollups(rows, (v) => ({ dead: d3.sum(v, (d) => d.dead || 0), miss: d3.sum(v, (d) => d.missing || 0), n: v.length }), key)
      .map(([c, o]) => { const [a, b] = c.split(',').map(Number); return { lat: a, lon: b, ...o, tot: o.dead + o.miss, share: o.miss / Math.max(1, o.dead + o.miss) }; })
      .filter((c) => c.tot >= 20);   // too few victims make a share meaningless
    const m = mini(box, D, H.t('mp_missing_h'), 0.55), col = d3.scaleSequential(d3.interpolatePuBu).domain([0, 1]);
    const g = m.zg.append('g').selectAll('path').data(cells).join('path')
      .attr('d', (c) => { const p = [[c.lon, c.lat], [c.lon + 1, c.lat], [c.lon + 1, c.lat + 1], [c.lon, c.lat + 1]].map((q) => m.proj(q)); return 'M' + p.join('L') + 'Z'; })
      .style('fill', (c) => col(c.share)).style('stroke', 'var(--bg)').style('stroke-width', 0.5);
    hover(box, g, (c) => [H.pct(c.share) + ' ' + H.t('missing'), `${H.nf(c.miss)} ${H.t('missing')} · ${H.nf(c.dead)} ${H.t('recovered')}`, `${c.n} ${H.t('sel_incidents')}`]);
    legendRamp(m, col, [0, 0.5, 1], H.pct, H.t('mp_missing_leg'));
    const top = cells.slice().sort((a, b) => b.miss - a.miss).slice(0, 15);
    H.dataTable(box, H.t('mp_missing_h'), [H.t('mp_cell'), H.t('missing'), H.t('recovered'), '%'], top.map((c) => [`${c.lat}°N ${c.lon}°E`, H.nf(c.miss), H.nf(c.dead), H.pct(c.share)]));
  }

  // ---------------------------------------------------------------- 4. source quality by place
  const qmax = (q) => Math.max(...String(q).split(',').map(Number).filter((n) => !isNaN(n)));
  function quality(D) {
    const box = $('#map-quality'); if (!box) return;
    const rows = mapped(D), key = (d) => Math.floor(d.lat) + ',' + Math.floor(d.lon);
    const cells = d3.rollups(rows, (v) => ({ low: d3.sum(v.filter((d) => qmax(d.quality) <= 2), (d) => d.total), tot: d3.sum(v, (d) => d.total), n: v.length }), key)
      .map(([c, o]) => { const [a, b] = c.split(',').map(Number); return { lat: a, lon: b, ...o, share: o.low / Math.max(1, o.tot) }; }).filter((c) => c.tot >= 20);
    const m = mini(box, D, H.t('mp_quality_h'), 0.55), col = d3.scaleSequential(d3.interpolateOranges).domain([0, 1]);
    const g = m.zg.append('g').selectAll('path').data(cells).join('path')
      .attr('d', (c) => { const p = [[c.lon, c.lat], [c.lon + 1, c.lat], [c.lon + 1, c.lat + 1], [c.lon, c.lat + 1]].map((q) => m.proj(q)); return 'M' + p.join('L') + 'Z'; })
      .style('fill', (c) => col(c.share)).style('stroke', 'var(--bg)').style('stroke-width', 0.5);
    hover(box, g, (c) => [H.pct(c.share) + ' ' + H.t('mp_quality_low'), `${H.nf(c.tot)} ${H.t('dead_missing')} · ${c.n} ${H.t('sel_incidents')}`]);
    legendRamp(m, col, [0, 0.5, 1], H.pct, H.t('mp_quality_leg'));
    const top = cells.slice().sort((a, b) => b.low - a.low).slice(0, 15);
    H.dataTable(box, H.t('mp_quality_h'), [H.t('mp_cell'), H.t('mp_quality_low'), H.t('dead_missing')], top.map((c) => [`${c.lat}°N ${c.lon}°E`, H.pct(c.share), H.nf(c.tot)]));
  }

  // ---------------------------------------------------------------- 5. departure to wreck
  function flows(D) {
    const box = $('#map-flows'); if (!box || !D.dep) return;
    const byId = new Map(D.inc.map((d) => [d.id, d]));
    const links = Object.entries(D.dep).map(([id, p]) => ({ p, r: byId.get(id) })).filter((o) => o.r && o.r.lat != null && !o.r.coord_flag && o.p.lat != null);
    const m = mini(box, D, H.t('mp_flows_h'), 0.58);
    const arc = (a, b) => { const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, dx = b[0] - a[0], dy = b[1] - a[1]; return `M${a}Q${mx - dy * 0.18},${my + dx * 0.18} ${b}`; };
    m.zg.append('g').selectAll('path').data(links).join('path')
      .attr('d', (o) => arc(m.proj([o.p.lon, o.p.lat]), m.proj([o.r.lon, o.r.lat])))
      .style('fill', 'none').style('stroke', (o) => H.col(o.r.route)).style('stroke-opacity', 0.28).style('stroke-width', (o) => Math.min(4, 0.6 + Math.sqrt(o.r.total) / 6));
    const ports = d3.rollups(links, (v) => ({ n: v.length, v: d3.sum(v, (o) => o.r.total), lon: v[0].p.lon, lat: v[0].p.lat, route: v[0].r.route }), (o) => o.p.place || o.p.country).map(([k, o]) => ({ k, ...o }));
    const r = rScale(d3.max(ports, (p) => p.v), 14);
    const c = m.zg.append('g').selectAll('circle').data(ports).join('circle').attr('cx', (p) => m.proj([p.lon, p.lat])[0]).attr('cy', (p) => m.proj([p.lon, p.lat])[1])
      .attr('r', (p) => Math.max(2.5, r(p.v))).style('fill', 'var(--bg)').style('stroke', 'var(--fg)').style('stroke-width', 1.2);
    hover(box, c, (p) => [p.k, `${p.n} ${H.t('sel_incidents')} · ${H.nf(p.v)} ${H.t('dead_missing')}`, H.t('mp_flows_tip')]);
    m.zg.append('g').selectAll('circle').data(links).join('circle').attr('cx', (o) => m.proj([o.r.lon, o.r.lat])[0]).attr('cy', (o) => m.proj([o.r.lon, o.r.lat])[1]).attr('r', 1.6).style('fill', (o) => H.col(o.r.route));
    const top = ports.sort((a, b) => b.v - a.v).slice(0, 20);
    H.dataTable(box, H.t('mp_flows_h'), [H.t('mp_port'), H.t('sel_incidents'), H.t('dead_missing')], top.map((p) => [p.k, H.nf(p.n), H.nf(p.v)]));
    const n = $('#map-flows-n'); if (n) n.textContent = H.t('mp_flows_n', { n: H.nf(links.length), N: H.nf(D.inc.length) });
  }

  // ---------------------------------------------------------------- 6. how the centre of danger moved
  function drift(D) {
    const box = $('#map-drift'); if (!box) return;
    const rows = mapped(D), corrs = d3.rollups(rows, (v) => d3.sum(v, (d) => d.total), (d) => d.corridor).sort((a, b) => b[1] - a[1]).slice(0, 6).map((d) => d[0]);
    const series = corrs.map((c) => {
      const s = rows.filter((d) => d.corridor === c);
      // three-year periods: yearly centres jump around too much to read
      const per = (y) => (y <= 2016 ? '2014–16' : y <= 2019 ? '2017–19' : y <= 2022 ? '2020–22' : '2023–26');
      const pts = d3.rollups(s, (v) => { const w = d3.sum(v, (d) => d.total); return { lon: d3.sum(v, (d) => d.lon * d.total) / w, lat: d3.sum(v, (d) => d.lat * d.total) / w, w }; }, (d) => per(d.year))
        .filter(([, o]) => o.w >= 10).sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([y, o]) => ({ y, ...o }));
      return { c, route: s[0].route, pts };
    }).filter((s) => s.pts.length >= 2);
    // frame the map on the centres themselves
    const lons = series.flatMap((s) => s.pts.map((p) => p.lon)), lats = series.flatMap((s) => s.pts.map((p) => p.lat));
    const bbox = { type: 'MultiPoint', coordinates: [[d3.min(lons) - 1.5, d3.min(lats) - 1], [d3.max(lons) + 1.5, d3.max(lats) + 1]] };
    const m = H.mapBase(box, D.land, { ratio: 0.55, bbox, label: H.t('mp_drift_h') });
    series.forEach((s) => {
      const xy = s.pts.map((p) => m.proj([p.lon, p.lat]));
      const mk = 'ar' + Math.random().toString(36).slice(2, 7);
      m.svg.append('defs').append('marker').attr('id', mk).attr('viewBox', '0 0 10 10').attr('refX', 9).attr('refY', 5).attr('markerWidth', 6).attr('markerHeight', 6).attr('orient', 'auto')
        .append('path').attr('d', 'M0,0L10,5L0,10z').style('fill', H.col(s.route));
      for (let i = 1; i < xy.length; i++) m.zg.append('line').attr('x1', xy[i - 1][0]).attr('y1', xy[i - 1][1]).attr('x2', xy[i][0]).attr('y2', xy[i][1])
        .style('stroke', H.col(s.route)).style('stroke-width', 1.8).style('stroke-opacity', 0.85).attr('marker-end', `url(#${mk})`);
      const e = xy[xy.length - 1];
      const right = e[0] > m.W * 0.72; m.zg.append('text').attr('x', right ? e[0] - 8 : e[0] + 8).attr('y', e[1] + 14).attr('text-anchor', right ? 'end' : 'start').style('font-size', '10.5px').style('font-weight', 600).style('fill', H.col(s.route)).style('paint-order', 'stroke').style('stroke', 'var(--sea)').style('stroke-width', 3).text(H.tc(s.c));
      const c = m.zg.append('g').selectAll('circle').data(s.pts).join('circle').attr('cx', (p, i) => xy[i][0]).attr('cy', (p, i) => xy[i][1]).attr('r', (p, i) => (i === 0 || i === s.pts.length - 1 ? 4.5 : 3))
        .style('fill', (p, i) => (i === s.pts.length - 1 ? H.col(s.route) : 'var(--bg)')).style('stroke', H.col(s.route)).style('stroke-width', 1.4);
      hover(box, c, (p) => [`${H.tc(s.c)}, ${p.y}`, `${H.nf(p.w)} ${H.t('dead_missing')}`, `${p.lat.toFixed(2)}°N ${p.lon.toFixed(2)}°E`]);
      [0, s.pts.length - 1].forEach((i) => m.zg.append('text').attr('x', xy[i][0] + 6).attr('y', xy[i][1] - 5).style('font-size', '10.5px').style('fill', 'var(--fg)').style('paint-order', 'stroke').style('stroke', 'var(--sea)').style('stroke-width', 3).text(String(s.pts[i].y)));
    });
    H.dataTable(box, H.t('mp_drift_h'), [H.t('mp_corridor'), H.t('mp_first'), H.t('mp_last'), H.t('mp_moved')], series.map((s) => {
      const a = s.pts[0], b = s.pts[s.pts.length - 1], km = d3.geoDistance([a.lon, a.lat], [b.lon, b.lat]) * 6371;
      return [H.tc(s.c), `${a.y}: ${a.lat.toFixed(1)}°N ${a.lon.toFixed(1)}°E`, `${b.y}: ${b.lat.toFixed(1)}°N ${b.lon.toFixed(1)}°E`, H.nf(Math.round(km)) + ' km'];
    }));
  }


  // ---------------------------------------------------------------- responders: historical patterns, events, ports
  let ptMode = 'same_month';
  function patternMap(D) {
    const box = $('#rk-map'), R = D.pat; if (!box || !R) return;
    const d = R.cell_deg || 1, val = (c) => (ptMode === 'trend' ? c.last12 - c.prev_avg12 : c[ptMode]);
    const rows = R.cells.filter((c) => (ptMode === 'trend' ? c.last12 > 0 || c.prev_avg12 > 0 : val(c) > 0));
    const m = mini(box, D, H.t('pt_h'), 0.55);
    const max = d3.max(rows, (c) => Math.abs(val(c))) || 1;
    const col = ptMode === 'trend' ? d3.scaleDiverging(d3.interpolateRdBu).domain([max, 0, -max]) : d3.scaleSequentialLog(d3.interpolateYlOrRd).domain([1, max]);
    const g = m.zg.append('g').selectAll('path').data(rows).join('path')
      .attr('d', (c) => { const p = [[c.lon, c.lat], [c.lon + d, c.lat], [c.lon + d, c.lat + d], [c.lon, c.lat + d]].map((q) => m.proj(q)); return 'M' + p.join('L') + 'Z'; })
      .style('fill', (c) => col(ptMode === 'trend' ? val(c) : Math.max(1, val(c)))).style('fill-opacity', 0.88).style('stroke', 'var(--bg)').style('stroke-width', 0.6);
    hover(box, g, (c) => [`${c.lat}–${c.lat + d}°N, ${c.lon}–${c.lon + d}°E`,
      H.t('pt_tip_same', { v: H.nf(c.same_month), n: c.same_month_incidents, m: H.month(R.month, 'long'), y: R.years }),
      H.t('pt_tip_12', { v: H.nf(c.last12), p: H.nf1(c.prev_avg12) }), H.t('rk_port', { p: c.port, k: H.nf(c.port_km) })]);
    if (ptMode === 'trend') legendRamp(m, d3.scaleDiverging(d3.interpolateRdBu).domain([1, 0, -1]), [-1, 0, 1], (t) => (t < 0 ? H.t('pt_less') : t > 0 ? H.t('pt_more') : '='), H.t('pt_trend'));
    else legendRamp(m, d3.scaleSequential(d3.interpolateYlOrRd).domain([0, 1]), [0, 1], (t) => (t ? H.nf(max) : '1'), H.t('dead_missing'));
    document.querySelectorAll('#pt-mode [data-pt]').forEach((b) => { b.setAttribute('aria-pressed', String(b.dataset.pt === ptMode)); b.onclick = () => { ptMode = b.dataset.pt; patternMap(D); }; });
    $('#rk-issued').textContent = H.t('pt_issued', { m: H.month(R.month, 'long'), y: R.years, d: R.data_to });
    const top = R.cells.slice().sort((a, b) => b.same_month - a.same_month).slice(0, 15);
    H.dataTable(box, H.t('pt_h'), [H.t('mp_cell'), H.t('pt_same'), H.t('pt_last12'), H.t('pt_prev'), H.t('rp_port')],
      top.map((c) => [`${c.lat}°N ${c.lon}°E`, H.nf(c.same_month), H.nf(c.last12), H.nf1(c.prev_avg12), `${c.port}, ${H.nf(c.port_km)} km`]));
  }
  function events(D) {
    const el = $('#ev-chart'), R = D.pat; if (!el || !R) return; el.replaceChildren();
    const ms = d3.timeMonths(new Date(Date.UTC(2014, 0, 1)), new Date(d3.max(D.inc, (x) => x.date) + 'T00:00:00Z'));
    const key = (dt) => dt.toISOString().slice(0, 7);
    const by = d3.rollup(D.inc, (v) => d3.sum(v, (x) => x.total), (x) => x.route, (x) => x.date.slice(0, 7));
    const W = Math.max(300, el.clientWidth - 2), Hh = 260, mg = { t: 24, r: 10, b: 26, l: 44 };
    const svg = d3.select(el).append('svg').attr('width', W).attr('height', Hh).attr('role', 'img').attr('aria-label', H.t('ev_h'));
    const x = d3.scaleUtc().domain(d3.extent(ms)).range([mg.l, W - mg.r]);
    const ser = H.ROUTES.map((r) => ({ r, pts: ms.map((t) => ({ t, v: (by.get(r) && by.get(r).get(key(t))) || 0 })) }));
    // three-month moving average, so the line shows the trend rather than single wrecks
    ser.forEach((s) => { s.sm = s.pts.map((p, i) => ({ t: p.t, v: d3.mean(s.pts.slice(Math.max(0, i - 2), i + 1), (q) => q.v) })); });
    const y = d3.scaleLinear().domain([0, d3.max(ser.flatMap((s) => s.sm), (p) => p.v)]).nice().range([Hh - mg.b, mg.t]);
    svg.append('g').attr('class', 'axis').attr('transform', `translate(${mg.l},0)`).call(d3.axisLeft(y).ticks(4).tickFormat((v) => H.nf(v)));
    svg.append('g').attr('class', 'axis').attr('transform', `translate(0,${Hh - mg.b})`).call(d3.axisBottom(x).ticks(W > 600 ? d3.utcYear.every(1) : d3.utcYear.every(2)).tickFormat(d3.utcFormat('%Y')));
    ser.forEach((s) => svg.append('path').datum(s.sm).attr('d', d3.line().x((p) => x(p.t)).y((p) => y(p.v))).style('fill', 'none').style('stroke', H.col(s.r)).style('stroke-width', 1.8));
    const list = $('#ev-list'); list.replaceChildren();
    R.events.forEach((e, i) => {
      const t = new Date(e.date + 'T00:00:00Z'), xx = x(t);
      svg.append('line').attr('x1', xx).attr('x2', xx).attr('y1', mg.t - 6).attr('y2', Hh - mg.b).style('stroke', e.route === 'all' ? 'var(--fg)' : H.col(e.route)).style('stroke-dasharray', '3 3');
      svg.append('text').attr('x', xx).attr('y', mg.t - 9).attr('text-anchor', 'middle').style('font-size', '11px').style('font-weight', 600).style('fill', 'var(--fg)').text(String(i + 1));
      const li = document.createElement('li'); li.append(`${H.date(e.date)} · ${e.route === 'all' ? H.t('ev_all') : H.t(e.route)}: ${e.label} `);
      const a = document.createElement('a'); a.href = e.src[1]; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.textContent = e.src[0]; li.append('(', a, ')'); list.append(li);
    });
    H.dataTable(el, H.t('ev_h'), ['', ...H.ROUTES.map((r) => H.t(r))], d3.range(2014, ms[ms.length - 1].getUTCFullYear() + 1).map((yy) => [String(yy), ...H.ROUTES.map((r) => H.nf(d3.sum(D.inc.filter((q) => q.route === r && q.year === yy), (q) => q.total)))]));
  }
  function patternPorts(D) {
    const t = $('#rp-table'), R = D.pat; if (!t || !R) return; t.replaceChildren();
    const rows = d3.rollups(R.cells.filter((c) => c.last12 > 0), (v) => ({ n: v.length, v: d3.sum(v, (c) => c.last12), far: d3.max(v, (c) => c.port_km), near: d3.min(v, (c) => c.port_km) }), (c) => c.port).sort((a, b) => b[1].v - a[1].v);
    const hr = t.createTHead().insertRow(); [H.t('rp_port'), H.t('rp_cells'), H.t('pt_last12'), H.t('rp_range')].forEach((s) => { const c = document.createElement('th'); c.textContent = s; hr.append(c); });
    const tb = t.createTBody(); rows.forEach(([p, o]) => { const tr = tb.insertRow(); [p, String(o.n), H.nf(o.v), `${H.nf(o.near)}–${H.nf(o.far)} km`].forEach((v, i) => { const c = tr.insertCell(); c.textContent = v; if (i) c.className = 'n'; }); });
  }

  // ---------------------------------------------------------------- planning: change by area, arrivals, conflict
  function th(t, cols) { const hr = t.createTHead().insertRow(); cols.forEach((s) => { const c = document.createElement('th'); c.textContent = s; hr.append(c); }); return t.createTBody(); }
  function changeTable(D) {
    const t = $('#ch-table'), R = D.pat; if (!t || !R) return; t.replaceChildren();
    const d = R.cell_deg || 1, rows = R.cells.filter((c) => c.last12 >= 5 || c.prev_avg12 >= 5).map((c) => ({ ...c, diff: c.last12 - c.prev_avg12 }));
    const up = rows.filter((c) => c.diff > 0).sort((a, b) => b.diff - a.diff).slice(0, 6), down = rows.filter((c) => c.diff < 0).sort((a, b) => a.diff - b.diff).slice(0, 6);
    const tb = th(t, [H.t('ch_area'), H.t('th_route'), H.t('pt_last12'), H.t('pt_prev'), H.t('ch_diff'), H.t('rp_port')]);
    const grp = (label, list) => { if (!list.length) return; const r = tb.insertRow(), c = r.insertCell(); c.colSpan = 6; c.className = 'grp'; c.textContent = label;
      list.forEach((x) => { const tr = tb.insertRow(); [`${x.lat}–${x.lat + d}°N, ${x.lon}–${x.lon + d}°E`, H.t(x.route), H.nf(x.last12), H.nf1(x.prev_avg12), (x.diff > 0 ? '+' : '−') + H.nf1(Math.abs(x.diff)), `${x.port}, ${H.nf(x.port_km)} km`]
        .forEach((v, i) => { const c2 = tr.insertCell(); c2.textContent = v; if (i >= 2 && i <= 4) c2.className = 'n'; }); }); };
    grp(H.t('ch_up'), up); grp(H.t('ch_down'), down);
  }
  // monthly lines for a few series; values already per month
  function monthLines(el, ser, label, fmt) {
    el.replaceChildren(); const all = ser.flatMap((s) => s.pts); if (!all.length) return;
    const W = Math.max(300, el.clientWidth - 2), Hh = 220, mg = { t: 22, r: 10, b: 26, l: 50 };
    const svg = d3.select(el).append('svg').attr('width', W).attr('height', Hh).attr('role', 'img').attr('aria-label', label);
    const x = d3.scaleUtc().domain(d3.extent(all, (p) => p.t)).range([mg.l, W - mg.r]), y = d3.scaleLinear().domain([0, d3.max(all, (p) => p.v)]).nice().range([Hh - mg.b, mg.t]);
    svg.append('text').attr('x', mg.l).attr('y', 12).style('font-size', '11.5px').style('fill', 'var(--muted)').text(label);
    svg.append('g').attr('class', 'axis').attr('transform', `translate(${mg.l},0)`).call(d3.axisLeft(y).ticks(4).tickFormat(fmt));
    svg.append('g').attr('class', 'axis').attr('transform', `translate(0,${Hh - mg.b})`).call(d3.axisBottom(x).ticks(W > 600 ? d3.utcYear.every(1) : d3.utcYear.every(2)).tickFormat(d3.utcFormat('%Y')));
    ser.forEach((s) => svg.append('path').datum(s.pts.filter((p) => p.v != null)).attr('d', d3.line().x((p) => x(p.t)).y((p) => y(p.v))).style('fill', 'none').style('stroke', H.col(s.r)).style('stroke-width', 1.8));
  }
  function arrivals(D) {
    const el = $('#ar-chart'), C = D.ctx; if (!el || !C) return;
    const t = (ym) => new Date(ym + '-01T00:00:00Z'), routes = ['Central', 'Eastern', 'Western'];
    const arr = routes.map((r) => { const m = new Map(); Object.values(C.arrivals).filter((a) => a.route === r).forEach((a) => a.months.forEach(([ym, n]) => m.set(ym, (m.get(ym) || 0) + n)));
      const ks = [...m.keys()].sort(); return { r, pts: ks.map((k, i) => ({ t: t(k), k, v: d3.mean(ks.slice(Math.max(0, i - 2), i + 1), (q) => m.get(q)) })) }; });
    monthLines(el, arr, H.t('ar_lbl'), (v) => H.nf(v));
    // dead and missing per 1,000 recorded arrivals, over the 12 months up to each month
    const rate = routes.map((r) => { const rows = C.per_1000[r] || []; return { r, pts: rows.map((x, i) => { if (i < 11) return { t: t(x[0]), v: null }; const w = rows.slice(i - 11, i + 1), a = d3.sum(w, (q) => q[2]);
      return { t: t(x[0]), k: x[0], v: a >= 500 ? (1000 * d3.sum(w, (q) => q[1])) / a : null }; }) }; });
    monthLines($('#ar-rate'), rate, H.t('ar_rate'), (v) => H.nf1(v));
    let lg = $('#ar-leg'); if (!lg) { lg = document.createElement('div'); lg.id = 'ar-leg'; lg.className = 'legend'; $('#ar-rate').after(lg); }
    lg.replaceChildren(...routes.map((r) => { const s = document.createElement('span'), i = document.createElement('i'); i.className = 'sw'; i.style.background = H.col(r); s.append(i, ' ' + H.t(r) + ' (' + Object.keys(C.arrivals).filter((k) => C.arrivals[k].route === r).map((k) => H.placeName(k)).join(', ') + ')'); return s; }));
    const src = $('#ar-src'); src.replaceChildren(H.t('ar_src', { d: C.made.slice(0, 10) }) + ' ');
    const a = document.createElement('a'); a.href = C.arrivals_url; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.textContent = 'UNHCR'; src.append(a);
    const last = (r) => rate.find((s) => s.r === r).pts.filter((p) => p.v != null).slice(-1)[0];
    H.dataTable(el, H.t('ar_h'), [H.t('th_route'), H.t('ar_12'), H.t('ar_rate_short')], routes.map((r) => { const s = arr.find((q) => q.r === r), m = C.per_1000[r] || [], w = m.slice(-12), l = last(r);
      return [H.t(r), H.nf(d3.sum(w, (q) => q[2])), l ? `${H.nf1(l.v)} (${l.k})` : '–']; }));
  }
  function conflictTable(D) {
    const t = $('#cf-table'), C = D.ctx; if (!t || !C) return; t.replaceChildren();
    const end = C.conflict_meta.prelim_to || C.conflict_meta.final_to, e = new Date(end.slice(0, 7) + '-01T00:00:00Z');
    const ym = (k) => { const d = new Date(e); d.setUTCMonth(d.getUTCMonth() - k); return d.toISOString().slice(0, 7); };
    const last = new Set(d3.range(0, 12).map(ym)), prev = new Set(d3.range(12, 24).map(ym));
    const rows = Object.entries(C.conflict).map(([k, v]) => ({ k, a: d3.sum(v.months.filter((m) => last.has(m[0])), (m) => m[1]), b: d3.sum(v.months.filter((m) => prev.has(m[0])), (m) => m[1]) })).sort((p, q) => q.a - p.a);
    const tb = th(t, [H.t('cf_country'), H.t('cf_last', { a: ym(11), b: ym(0) }), H.t('cf_prev'), H.t('ch_diff')]);
    rows.forEach((r) => { const tr = tb.insertRow(); [H.placeName ? H.placeName(r.k) : r.k, H.nf(r.a), H.nf(r.b), r.a === r.b ? '=' : (r.a > r.b ? '+' : '−') + H.nf(Math.abs(r.a - r.b))].forEach((v, i) => { const c = tr.insertCell(); c.textContent = v; if (i) c.className = 'n'; }); });
    const src = $('#cf-src'); src.replaceChildren(H.t('cf_src', { f: C.conflict_meta.final_to, p: C.conflict_meta.prelim_to || '–' }) + ' ');
    const a = document.createElement('a'); a.href = C.conflict_url; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.textContent = 'UCDP'; src.append(a);
  }

  // a small colour key drawn in the corner of a map
  function legendRamp(m, col, ticks, fmt, label) {
    const w = 120, x0 = m.W - 134, y0 = 30, g = m.svg.append('g').attr('class', 'ramp');
    const id = 'g' + Math.random().toString(36).slice(2, 8), defs = m.svg.append('defs'), lg = defs.append('linearGradient').attr('id', id);
    d3.range(0, 1.01, 0.1).forEach((t) => lg.append('stop').attr('offset', t).attr('stop-color', col(t * (col.domain()[1] - col.domain()[0]) + col.domain()[0])));
    g.append('rect').attr('x', x0 - 4).attr('y', y0 - 16).attr('width', w + 8).attr('height', 40).style('fill', 'var(--bg)').style('fill-opacity', 0.85).attr('rx', 4);
    g.append('text').attr('x', x0).attr('y', y0 - 4).style('font-size', '10.5px').style('fill', 'var(--muted)').text(label);
    g.append('rect').attr('x', x0).attr('y', y0).attr('width', w).attr('height', 8).style('fill', `url(#${id})`);
    ticks.forEach((t) => g.append('text').attr('x', x0 + (w * (t - col.domain()[0])) / (col.domain()[1] - col.domain()[0])).attr('y', y0 + 19).attr('text-anchor', 'middle').style('font-size', '10px').style('fill', 'var(--muted)').text(fmt(t)));
  }

  window.HM = {
    render(D, tab) {
      if (!D || !D.inc || !D.land) return;
      if (tab === 'analysis') { years(D); seasons(D); neverFound(D); quality(D); }
      if (tab === 'routes') { flows(D); drift(D); }
      if (tab === 'responders') { patternMap(D); changeTable(D); arrivals(D); events(D); conflictTable(D); patternPorts(D); }
    },
  };
})();
