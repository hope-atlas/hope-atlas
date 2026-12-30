/* HOPE Atlas public site. Data: data/*.json produced by the open pipeline. */
(function () {
  const VERSION = (window.HOPE_SITE && window.HOPE_SITE.version) || '';
  const S = { from: '2014-01-01', to: '2099-12-31', routes: new Set(H.ROUTES), min: 1, q: 'all', mode: 'dots', routesLayer: false, hot: 'all', links: true, focus: null, zoom: null, corridor: null, max: 1e9, month: null };
  let D = null; // loaded data
  const qmax = (q) => Math.max(...String(q).split(',').map(Number).filter((n) => !isNaN(n)));
  const qOk = (r) => S.q === 'all' || (S.q === 'high' ? qmax(r.quality) >= 4 : S.q === 'low' ? qmax(r.quality) <= 3 : qmax(r.quality) === +S.q);
  // filtered(skip): every filter except the one named, so each linked chart shows what clicking it would select
  const filtered = (skip) => D.inc.filter((r) => (skip === 'route' || S.routes.has(r.route)) && (skip === 'corridor' || !S.corridor || r.corridor === S.corridor)
    && (skip === 'time' || (r.date >= S.from && r.date <= S.to)) && (skip === 'size' || (r.total >= S.min && r.total <= S.max))
    && (skip === 'month' || !S.month || r.month === S.month) && (skip === 'q' || qOk(r)));
  const $ = (s) => document.querySelector(s);

  // ------------------------------------------------------------ derived numbers (all from the data files)
  function computeVars() {
    const inc = D.inc, V = d3.sum(inc, (d) => d.total), miss = d3.sum(inc, (d) => d.missing || 0);
    const big = inc.filter((d) => d.total >= 100);
    const corr = d3.rollups(inc, (v) => d3.sum(v, (d) => d.total), (d) => d.corridor).sort((a, b) => b[1] - a[1]);
    const cen = D.cross.filter((c) => c.route === 'Central').map((c) => ({ year: c.year, rate: (1000 * c.dead_missing) / c.attempts }));
    const peak = d3.greatest(cen, (d) => d.rate);
    const flagged = inc.filter((d) => d.coord_flag);
    const lastDate = d3.max(inc, (d) => d.date);
    H.vars = {
      victims: H.nf(V), incidents: H.nf(inc.length), missing_share: H.pct(miss / V), central: H.nf(d3.sum(inc.filter((d) => d.route === 'Central'), (d) => d.total)),
      big: H.nf(big.length), big_share: H.pct(d3.sum(big, (d) => d.total) / V), top_share: H.pct(corr[0][1] / V),
      peak_year: String(peak.year), peak_rate: H.nf1(peak.rate),
      children: H.nf(d3.sum(inc, (d) => d.children || 0)), females: H.nf(d3.sum(inc, (d) => d.females || 0)),
      flagged: H.nf(flagged.length), flagged_victims: H.nf(d3.sum(flagged, (d) => d.total)), cumulative: H.nf(inc.filter((d) => d.cumulative).length),
      high_share: H.pct(d3.sum(inc.filter((d) => qmax(d.quality) >= 4), (d) => d.total) / V),
      checked_date: H.date(D.checked.slice(0, 10) || lastDate, { month: 'long' }),
      last_date: H.date(lastDate, { month: 'long' }), last_year: lastDate.slice(0, 4), version: VERSION, year: lastDate.slice(0, 4),
    };
    S.to = lastDate;
  }

  // ------------------------------------------------------------ explorer
  function syncControls() {
    document.querySelectorAll('.chip[data-route]').forEach((b) => b.setAttribute('aria-pressed', S.routes.has(b.dataset.route)));
    document.querySelectorAll('.chip[data-mode]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.mode === S.mode));
    $('#routesbtn').setAttribute('aria-pressed', S.routesLayer);
    $('#hotperiod').value = S.hot; $('#hotperiod').hidden = S.mode !== 'hotspots';
    $('#yfrom').value = S.from.slice(0, 4); $('#yto').value = S.to.slice(0, 4);
  }
  function refilter() { S.zoom = null; S.focus = null; redrawExplorer(); }
  function redrawExplorer() { syncControls(); drawActive(); if (!$('#tab-overview').hidden) { drawSelection(); drawMap(); drawTimeline(); drawLinked(); renderFind(); } if (window.HW && !$('#tab-where').hidden) HW.render(); if (!$('#tab-why').hidden) [chartSize, chartInvisible, chartOrigin].forEach((f) => { try { f(); } catch (e) { console.error(f.name, e); } }); }
  function applyView(v) {
    const last = d3.max(D.inc, (d) => d.date);
    Object.assign(S, { from: '2014-01-01', to: last, routes: new Set(H.ROUTES), min: 1, max: 1e9, month: null, q: 'all', mode: 'dots', routesLayer: false, focus: null, corridor: null }, v || {});
    S.routes = new Set((v && v.routes) || H.ROUTES);
    redrawExplorer();
  }

  function drawSelection() {
    const f = filtered(), v = d3.sum(f, (r) => r.total);
    $('#sel-n').textContent = H.nf(f.length); $('#sel-v').textContent = H.nf(v);
    $('#sel-m').textContent = v ? H.pct(d3.sum(f, (r) => r.missing || 0) / v) : '–';
    $('#sel-max').textContent = f.length ? H.nf(d3.max(f, (r) => r.total)) : '–';
    const u = f.filter((r) => r.coord_flag || r.lat == null);
    $('#unplaced').textContent = u.length ? H.t('unplaced', { n: H.nf(u.length), v: H.nf(d3.sum(u, (r) => r.total)) }) : H.t('all_mapped');
  }

  function showIncident(el, tt, ev, r, pin) {
    const [x, y] = d3.pointer(ev, el); tt.replaceChildren();
    H.line(tt, H.date(r.date, { month: 'long' }) + ' · ' + H.t(r.route) + ' ' + H.t('route_suffix')).style.fontWeight = '600';
    H.line(tt, H.nf(r.total) + ' ' + H.t('dead_missing') + (r.dead != null ? ` (${H.nf(r.dead)} ${H.t('dead')}, ${H.nf(r.missing || 0)} ${H.t('missing')})` : '') + (r.survivors != null ? `, ${H.nf(r.survivors)} ${H.t('survivors')}` : ''));
    if (r.children) H.line(tt, H.t('children_among', { n: H.nf(r.children) }));
    if (r.location) H.line(tt, r.location, 'm');
    H.line(tt, (r.cause || '') + ' · ' + H.t('source_quality', { q: qmax(r.quality) }) + (r.source ? ' · ' + r.source : ''), 'm');
    tt.classList.remove('pin');
    if (pin) {
      tt.append(H.sourceLinks(r, D.links));
      // the way into the full story comes first, before the long details
      const op = document.createElement('a'); op.href = H.recUrl(r.id); op.className = 'open-inc'; op.textContent = H.t('inc_open'); tt.append(op);
      tt.append(H.dossier(D.tl && D.tl[r.id], r, D.dosF, { near: D.near && D.near[r.id], img: D.img && D.img[r.id], dep: D.dep && D.dep[r.id] }));
      tt.append(H.timeline(D.tl && D.tl[r.id]));
      tt.append(H.nearby(D.near && D.near[r.id]));
      tt.append(H.satLinks(r));
      tt.append(H.imagery(D.img && D.img[r.id]));
      const id = document.createElement('div'); id.className = 'm'; id.textContent = H.t('rec_id', { id: r.id }) + ' · ';
      const a = document.createElement('a'); a.href = 'mailto:MissingMigrants@iom.int?subject=' + encodeURIComponent('Correction: record ' + r.id) + '&body=' + encodeURIComponent('Record ' + r.id + ', ' + r.date + ', ' + (r.location || '') + '\n\nWhat is wrong:\n\nSource:\n');
      a.textContent = H.t('report_err'); id.append(a); tt.append(id);
    }
    else if (H.urls(r.url).length) H.line(tt, H.t('click_for_link'), 'm');
    if (pin) { const c = document.createElement('button'); c.type = 'button'; c.className = 'ttx'; c.textContent = '✕'; c.setAttribute('aria-label', H.t('close'));
      c.addEventListener('click', (e) => { e.stopPropagation(); tt.classList.remove('pin'); tt.hidden = true; }); tt.prepend(c); tt.classList.add('pin'); }
    H.place(el, tt, x, y);
  }

  function drawMap() {
    const el = $('#map');
    const m = H.mapBase(el, D.land, { label: H.t('map_aria'), bbox: H.SEA, ratio: Math.min(0.62, (innerHeight * 0.72) / Math.max(320, el.clientWidth)) });
    const labels = H.placeLabels(m);
    const rows = filtered().filter((r) => !r.coord_flag && r.lat != null).sort((a, b) => b.total - a.total);
    const tt = H.tip(el), cg = m.zg.append('g');
    m.svg.on('click', () => { tt.hidden = true; tt.classList.remove('pin'); });
    let circles = null;
    const maxT = d3.max(D.inc, (r) => r.total) || 1, rs = d3.scaleSqrt().domain([0, maxT]).range([1.2, Math.max(10, m.W / 60)]);
    if (S.mode === 'dots') {
      circles = cg.selectAll('circle').data(rows).join('circle').attr('cx', (r) => m.proj([r.lon, r.lat])[0]).attr('cy', (r) => m.proj([r.lon, r.lat])[1]).attr('r', (r) => rs(r.total))
        .style('fill', (r) => H.col(r.route)).style('fill-opacity', (r) => (r.total >= 50 ? 0.12 : 0.5)).style('stroke', (r) => H.col(r.route)).style('stroke-opacity', 0.85).style('stroke-width', (r) => (r.total >= 50 ? 1.1 : 0.4)).style('vector-effect', 'non-scaling-stroke')
        .style('pointer-events', 'none');
      // Picking by distance, not by the shape on top: in dense clusters the pointer finds the nearest incident centre,
      // and a click lists every incident under the pointer so each one can be opened.
      const pts = rows.map((r) => m.proj([r.lon, r.lat])), dl = d3.Delaunay.from(pts);
      const hl = cg.append('circle').style('fill', 'none').style('stroke', 'var(--fg)').style('stroke-width', 2).style('vector-effect', 'non-scaling-stroke').style('pointer-events', 'none').attr('r', 0);
      const at = (ev) => { const t = d3.zoomTransform(m.svg.node()); const [x, y] = t.invert(d3.pointer(ev, m.svg.node())); return { x, y, k: t.k }; };
      const nearest = (p) => { const i = dl.find(p.x, p.y); if (i < 0) return null; const r = rows[i], d = Math.hypot(pts[i][0] - p.x, pts[i][1] - p.y) * p.k; return d <= Math.max(10, rs(r.total) / Math.sqrt(p.k) * p.k + 2) ? i : null; };
      const under = (p) => rows.map((r, i) => ({ r, i, d: Math.hypot(pts[i][0] - p.x, pts[i][1] - p.y) * p.k })).filter((o) => o.d <= Math.max(12, rs(o.r.total) * Math.sqrt(p.k) + 2)).sort((a, b) => b.r.total - a.r.total);
      m.svg.on('pointermove.pick', (ev) => { if (tt.classList.contains('pin')) return; const i = nearest(at(ev)); if (i == null) { hl.attr('r', 0); tt.hidden = true; m.svg.style('cursor', null); return; }
        const k = d3.zoomTransform(m.svg.node()).k; hl.attr('cx', pts[i][0]).attr('cy', pts[i][1]).attr('r', rs(rows[i].total) / Math.sqrt(k) + 3 / k); m.svg.style('cursor', 'pointer'); showIncident(el, tt, ev, rows[i], false); })
        .on('pointerleave.pick', () => { if (!tt.classList.contains('pin')) { tt.hidden = true; hl.attr('r', 0); } })
        .on('click.pick', (ev) => { const p = at(ev), list = under(p); if (!list.length) return; ev.preventDefault();
          if (list.length === 1) { showIncident(el, tt, ev, list[0].r, true); return; }
          const [x, y] = d3.pointer(ev, el); tt.replaceChildren(); tt.classList.remove('pin');
          H.line(tt, H.t('n_here', { n: H.nf(list.length), v: H.nf(d3.sum(list, (o) => o.r.total)) })).style.fontWeight = '600';
          const ul = document.createElement('ul'); ul.className = 'picklist';
          list.slice(0, 40).forEach((o) => { const li = document.createElement('li'), b = document.createElement('button'); b.type = 'button';
            b.textContent = H.date(o.r.date) + ' · ' + H.nf(o.r.total) + ' ' + H.t('dead_missing'); const sw = document.createElement('i'); sw.className = 'sw'; sw.style.background = H.col(o.r.route); b.prepend(sw);
            b.addEventListener('click', (e2) => { e2.stopPropagation(); showIncident(el, tt, ev, o.r, true); }); li.append(b); ul.append(li); });
          tt.append(ul); if (list.length > 40) H.line(tt, H.t('zoom_more'), 'm');
          const c = document.createElement('button'); c.type = 'button'; c.className = 'ttx'; c.textContent = '✕'; c.setAttribute('aria-label', H.t('close')); c.addEventListener('click', (e) => { e.stopPropagation(); tt.classList.remove('pin'); tt.hidden = true; }); tt.prepend(c);
          tt.classList.add('pin'); H.place(el, tt, x, y); });
      const sl = m.svg.append('g').attr('class', 'sizeleg').attr('transform', `translate(12,${m.H - 12})`);
      let sx = 0;
      [10, 100, 500].forEach((v) => { const rr = rs(v); sl.append('circle').attr('cx', sx + rr).attr('cy', -rr).attr('r', rr).style('fill', 'none').style('stroke', 'var(--muted)'); sl.append('text').attr('x', sx + 2 * rr + 4).attr('y', -3).text(H.nf(v)); sx += 2 * rr + 34; });
      sl.append('text').attr('x', sx + 4).attr('y', -3).text(H.t('dead_missing'));
    } else if (S.mode === 'density') {
      const R = Math.max(8, m.W / 70), dx = R * Math.sqrt(3), dy = R * 1.5, bins = new Map();
      rows.forEach((r) => { const [px, py] = m.proj([r.lon, r.lat]); const row = Math.round(py / dy), col = Math.round((px - (row & 1 ? dx / 2 : 0)) / dx); const k = row + '_' + col;
        let b = bins.get(k); if (!b) { b = { cx: col * dx + (row & 1 ? dx / 2 : 0), cy: row * dy, v: 0, n: 0 }; bins.set(k, b); } b.v += r.total; b.n++; });
      const bl = [...bins.values()].sort((a, b) => a.v - b.v);
      const breaks = [10, 50, 200, 1000], cls = d3.scaleThreshold().domain(breaks).range(['#dbe6ef', '#a9c4da', '#6d9cc0', '#33689a', '#123b63']);
      const hex = (cx, cy) => 'M' + d3.range(6).map((i) => { const a = (Math.PI / 180) * (60 * i - 30); return [cx + R * Math.cos(a), cy + R * Math.sin(a)].join(','); }).join('L') + 'Z';
      cg.selectAll('path').data(bl).join('path').attr('d', (b) => hex(b.cx, b.cy)).style('fill', (b) => cls(b.v)).style('stroke', 'var(--bg)').style('stroke-width', 0.8)
        .style('cursor', 'zoom-in').on('click', (ev, b) => { ev.stopPropagation(); tt.hidden = true; drill(b.cx, b.cy); })
        .on('pointerenter pointermove', (ev, b) => { const [x, y] = d3.pointer(ev, el); tt.replaceChildren(); H.line(tt, H.nf(b.v) + ' ' + H.t('dead_missing')).style.fontWeight = '600'; H.line(tt, H.t('incidents_in_cell', { n: H.nf(b.n) }), 'm'); H.line(tt, H.t('drill_hint'), 'm'); H.place(el, tt, x, y); })
        .on('pointerleave', () => { tt.hidden = true; });
      const dl = m.svg.append('g').attr('transform', `translate(12,${m.H - 34})`);
      dl.append('text').attr('y', 0).text(H.t('density_label'));
      ['1–9', '10–49', '50–199', '200–999', '1,000+'].forEach((t, i) => { dl.append('rect').attr('x', i * 62).attr('y', 7).attr('width', 16).attr('height', 12).style('fill', cls.range()[i]); dl.append('text').attr('x', i * 62 + 20).attr('y', 17).text(t); });
    } else if (S.mode === 'hotspots') {
      const cells = (D.hot && D.hot.periods[S.hot] && D.hot.periods[S.hot].cells) || [];
      const op = { 90: 0.35, 95: 0.6, 99: 0.9 };
      cg.selectAll('path').data(cells).join('path').attr('d', (c) => 'M' + c.hex.map((p) => m.proj(p).join(',')).join('L') + 'Z')
        .style('fill', 'var(--bad)').style('fill-opacity', (c) => op[c.confidence]).style('stroke', 'var(--bg)').style('stroke-width', 0.4).style('cursor', 'zoom-in')
        .on('click', (ev, c) => { ev.stopPropagation(); tt.hidden = true; const [px, py] = m.proj(d3.geoCentroid({ type: 'Polygon', coordinates: [c.hex.concat([c.hex[0]])] })); drill(px, py); })
        .on('pointerenter pointermove', (ev, c) => { const [x, y] = d3.pointer(ev, el); tt.replaceChildren(); H.line(tt, H.t('hot_legend') + ': ' + c.confidence + '%').style.fontWeight = '600'; H.line(tt, 'Gi* z = ' + H.nf1(c.z)); H.line(tt, H.nf(c.victims) + ' ' + H.t('dead_missing'), 'm'); H.place(el, tt, x, y); })
        .on('pointerleave', () => { tt.hidden = true; });
      const lg = m.svg.append('g').attr('transform', `translate(10,${m.H - 52})`);
      lg.append('text').attr('y', 0).text(H.t('hot_legend') + ' · ' + ((D.hot && D.hot.periods[S.hot].label) || ''));
      [90, 95, 99].forEach((c, i) => { lg.append('rect').attr('x', i * 52).attr('y', 8).attr('width', 14).attr('height', 12).style('fill', 'var(--bad)').style('fill-opacity', op[c]); lg.append('text').attr('x', i * 52 + 18).attr('y', 18).text(c + '%'); });
    } else if (S.mode === 'seastate') {
      const pts = d3.groups((D.out && D.out.rows) || [], (r) => r.point).map(([point, rs4]) => ({ point, r: rs4, worst: rs4.reduce((a, b) => (H.HZ.indexOf(b.hazard) > H.HZ.indexOf(a.hazard) ? b : a)) }));
      cg.selectAll('circle').data(pts).join('circle').attr('cx', (p) => m.proj([p.worst.lon, p.worst.lat])[0]).attr('cy', (p) => m.proj([p.worst.lon, p.worst.lat])[1]).attr('r', 9)
        .style('fill', (p) => H.hazardColor(p.worst.hazard)).style('stroke', 'var(--bg)').style('stroke-width', 1.5)
        .on('pointerenter pointermove', (ev, p) => { const [x, y] = d3.pointer(ev, el); tt.replaceChildren(); H.line(tt, p.point + ' · ' + H.tc(p.worst.corridor)).style.fontWeight = '600';
          p.r.forEach((d) => H.line(tt, `${H.date(d.date, { year: undefined })}: ${H.t('hz_' + d.hazard)} · ${H.t('wave')} ${H.nf1(d.wave_max_m)} m · ${H.t('wind')} ${H.nf(d.wind_max_kmh)} km/h${d.cold ? ' · ❄' : ''}`)); H.place(el, tt, x, y); })
        .on('pointerleave', () => { tt.hidden = true; });
      if (!pts.length) m.svg.append('text').attr('x', 10).attr('y', 22).text(H.t('out_none'));
    }
    if (S.routesLayer) { if (circles) circles.style('opacity', 0.35); H.drawCorridors(m, S.routes, filtered(), (c) => { S.corridor = S.corridor === c ? null : c; refilter(); }, S.corridor); }
    const z = H.zoomable(m, S, (k) => { if (circles) circles.attr('r', (r) => rs(r.total) / Math.sqrt(k)); labels.scale(k); });
    // fit the map to what the filters leave, unless the reader has zoomed
    if (!S.zoom && !S.focus && rows.length && rows.length < D.inc.length * 0.7) {
      const xs = rows.map((r) => m.proj([r.lon, r.lat])), qx = d3.quantile(xs.map((p) => p[0]).sort(d3.ascending), 0.03), Qx = d3.quantile(xs.map((p) => p[0]).sort(d3.ascending), 0.97),
        qy = d3.quantile(xs.map((p) => p[1]).sort(d3.ascending), 0.03), Qy = d3.quantile(xs.map((p) => p[1]).sort(d3.ascending), 0.97);
      const k = Math.max(1, Math.min(8, 0.8 / Math.max((Qx - qx + 40) / m.W, (Qy - qy + 40) / m.H)));
      m.svg.transition().duration(500).call(z.transform, d3.zoomIdentity.translate(m.W / 2 - k * (qx + Qx) / 2, m.H / 2 - k * (qy + Qy) / 2).scale(k));
    }
    // drill down: zoom in on a place and show the individual incidents there
    function drill(px, py) { const k = Math.max(4, (S.zoom ? S.zoom.k : 1) * 3); S.mode = 'dots'; S.zoom = { x: (m.W / 2 - px * k) / m.W, y: (m.H / 2 - py * k) / m.W, k }; redrawExplorer(); }
    m.svg.on('click.unpin', (ev) => { if (ev.defaultPrevented) return; tt.classList.remove('pin'); tt.hidden = true; });
    const zc = document.createElement('div'); zc.className = 'zoomctl';
    [['+', H.t('zoom_in'), () => m.svg.transition().duration(300).call(z.scaleBy, 2)], ['−', H.t('zoom_out'), () => m.svg.transition().duration(300).call(z.scaleBy, 0.5)],
      ['⤢', H.t('zoom_reset'), () => m.svg.transition().duration(300).call(z.transform, d3.zoomIdentity)]].forEach(([t, l, f]) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = t; b.title = l; b.setAttribute('aria-label', l); b.addEventListener('click', f); zc.append(b); });
    el.append(zc);
    if (S.focus && circles) {
      const r = D.inc.find((d) => d.id === S.focus);
      if (r && r.lat != null) { const [px, py] = m.proj([r.lon, r.lat]); m.svg.call(z.transform, d3.zoomIdentity.translate(m.W / 2 - px * 4, m.H / 2 - py * 4).scale(4));
        cg.append('circle').attr('cx', px).attr('cy', py).attr('r', rs(r.total) / 2 + 6).style('fill', 'none').style('stroke', 'var(--fg)').style('stroke-width', 2).style('vector-effect', 'non-scaling-stroke'); }
    }
  }

  function drawTimeline() {
    const el = $('#timeline'); el.replaceChildren();
    const base = D.inc.filter((r) => S.routes.has(r.route) && r.total >= S.min && (S.q === 'all' || (S.q === 'high' ? qmax(r.quality) >= 4 : qmax(r.quality) <= 3)));
    const bym = d3.rollup(base, (v) => d3.sum(v, (r) => r.total), (r) => r.date.slice(0, 7));
    const lastY = +d3.max(D.inc, (d) => d.year);
    const months = d3.utcMonth.range(new Date(Date.UTC(2014, 0, 1)), new Date(Date.UTC(lastY + 1, 0, 1)));
    const fmt = d3.utcFormat('%Y-%m'), data = months.map((m) => ({ m, key: fmt(m), v: bym.get(fmt(m)) || 0 }));
    const W = Math.max(280, el.clientWidth), Ht = 110, mg = { t: 6, r: 18, b: 20, l: 18 };
    const svg = d3.select(el).append('svg').attr('width', W).attr('height', Ht).attr('viewBox', `0 0 ${W} ${Ht}`).style('display', 'block').attr('role', 'img').attr('aria-label', H.t('tl_aria'));
    const x = d3.scaleUtc().domain([months[0], new Date(Date.UTC(lastY + 1, 0, 1))]).range([mg.l, W - mg.r]);
    const y = d3.scaleLinear().domain([0, d3.max(data, (d) => d.v) || 1]).range([Ht - mg.b, mg.t]);
    const bw = Math.max(1, (W - mg.l - mg.r) / data.length - 0.5), inSel = (d) => d.key >= S.from.slice(0, 7) && d.key <= S.to.slice(0, 7);
    svg.append('g').selectAll('rect').data(data).join('rect').attr('x', (d) => x(d.m)).attr('width', bw).attr('y', (d) => y(d.v)).attr('height', (d) => y(0) - y(d.v)).style('fill', (d) => (inSel(d) ? 'var(--accent)' : 'var(--muted-bar)'));
    svg.append('g').attr('class', 'axis').attr('transform', `translate(0,${Ht - mg.b})`).call(d3.axisBottom(x).ticks(d3.utcYear.every(W > 520 ? 1 : 2)).tickFormat(d3.utcFormat('%Y')).tickSizeOuter(0));
    const tt = H.tip(el);
    svg.on('pointermove', (ev) => { const [px, py] = d3.pointer(ev, el); const d = data.find((q) => q.key === fmt(x.invert(px))); if (!d) { tt.hidden = true; return; } tt.replaceChildren(); H.line(tt, H.date(d.key + '-01', { day: undefined, month: 'long' })).style.fontWeight = '600'; H.line(tt, H.nf(d.v) + ' ' + H.t('dead_missing')); H.place(el, tt, px, py); })
      .on('pointerleave', () => { tt.hidden = true; });
    const brush = d3.brushX().extent([[mg.l, mg.t], [W - mg.r, Ht - mg.b]]).on('end', (ev) => {
      if (!ev.sourceEvent) return;
      if (!ev.selection) { S.from = '2014-01-01'; S.to = d3.max(D.inc, (d) => d.date); } else { const [a, b] = ev.selection.map(x.invert); S.from = d3.utcFormat('%Y-%m-01')(d3.utcMonth.floor(a)); S.to = d3.utcFormat('%Y-%m-%d')(d3.utcDay.offset(d3.utcMonth.ceil(b), -1)); }
      refilter();
    });
    const bg = svg.append('g').call(brush);
    if (S.from > '2014-01-01' || S.to < d3.max(D.inc, (d) => d.date)) bg.call(brush.move, [x(new Date(S.from)), x(d3.utcDay.offset(new Date(S.to), 1))]);
    bg.selectAll('.selection').style('fill', 'var(--fg)').style('fill-opacity', 0.08).style('stroke', 'var(--muted)');
  }

  // ------------------------------------------------------------ linked charts beside the map
  const SIZES = [['1', 1, 1], ['2–5', 2, 5], ['6–20', 6, 20], ['21–99', 21, 99], ['100+', 100, 1e9]];
  const fullTime = () => S.from <= '2014-01-01' && S.to >= d3.max(D.inc, (d) => d.date);
  function miniBars(el, items, onClick, vertical) {
    el.replaceChildren();
    const W = Math.max(220, el.clientWidth), tt = H.tip(el.parentNode), vmax = d3.max(items, (d) => d.v) || 1, any = items.some((d) => d.sel);
    const fill = (d) => (any && !d.sel ? 'var(--muted-bar)' : d.color || 'var(--accent)');
    const tip = (ev, d) => { const [x, y] = d3.pointer(ev, el.parentNode); tt.replaceChildren(); H.line(tt, d.label).style.fontWeight = '600'; H.line(tt, H.nf(d.v) + ' ' + H.t('dead_missing') + ' · ' + H.nf(d.n) + ' ' + H.t('sel_incidents')); H.line(tt, H.t(d.sel ? 'x_unclick' : 'x_click'), 'm'); H.place(el.parentNode, tt, x, y); };
    if (vertical) {
      const Hh = 96, svg = d3.select(el).append('svg').attr('width', W).attr('height', Hh).attr('viewBox', `0 0 ${W} ${Hh}`);
      const x = d3.scaleBand().domain(items.map((d) => d.key)).range([0, W]).padding(0.15), y = d3.scaleLinear().domain([0, vmax]).range([Hh - 16, 4]);
      const g = svg.selectAll('g').data(items).join('g').attr('class', 'bar').on('click', (ev, d) => onClick(d)).on('pointerenter pointermove', tip).on('pointerleave', () => { tt.hidden = true; });
      g.append('rect').attr('x', (d) => x(d.key)).attr('width', x.bandwidth()).attr('y', 0).attr('height', Hh - 14).style('fill', 'transparent');
      g.append('rect').attr('x', (d) => x(d.key)).attr('width', x.bandwidth()).attr('y', (d) => y(d.v)).attr('height', (d) => Math.max(0.5, y(0) - y(d.v))).attr('rx', 1.5).style('fill', fill);
      const step = Math.ceil(items.length / Math.max(1, Math.floor(W / 34)));
      g.filter((d, i) => i % step === 0).append('text').attr('x', (d) => x(d.key) + x.bandwidth() / 2).attr('y', Hh - 3).attr('text-anchor', 'middle').style('font-size', '10.5px').text((d) => d.short || d.label);
      return;
    }
    const rh = 22, Hh = items.length * rh, svg = d3.select(el).append('svg').attr('width', W).attr('height', Hh).attr('viewBox', `0 0 ${W} ${Hh}`);
    const L = Math.min(150, W * 0.48), x = d3.scaleLinear().domain([0, vmax]).range([0, W - L - 46]);
    const g = svg.selectAll('g').data(items).join('g').attr('class', 'bar').attr('transform', (d, i) => `translate(0,${i * rh})`).on('click', (ev, d) => onClick(d)).on('pointerenter pointermove', tip).on('pointerleave', () => { tt.hidden = true; });
    g.append('rect').attr('width', W).attr('height', rh).style('fill', 'transparent');
    g.append('text').attr('x', L - 6).attr('y', rh / 2 + 4).attr('text-anchor', 'end').style('font-size', '11.5px').style('fill', (d) => (any && !d.sel ? 'var(--muted)' : 'var(--fg)')).text((d) => (d.label.length > 24 ? d.label.slice(0, 22) + '…' : d.label));
    g.append('rect').attr('x', L).attr('y', 4).attr('height', rh - 8).attr('width', (d) => Math.max(1, x(d.v))).attr('rx', 2).style('fill', fill);
    g.append('text').attr('x', (d) => L + x(d.v) + 4).attr('y', rh / 2 + 4).style('font-size', '11px').text((d) => (d.v >= 10000 ? d3.format('.3~s')(d.v) : H.nf(d.v)));
  }
  const agg = (rows, key) => d3.rollup(rows, (v) => ({ v: d3.sum(v, (d) => d.total), n: v.length }), key);
  function drawLinked() {
    if (!$('#x-corr') || $('#tab-overview').hidden) return;
    let a = agg(filtered('corridor'), (d) => d.corridor);
    const corr = [...a].sort((p, q) => q[1].v - p[1].v).filter(([c]) => !/Unplaced/.test(c)).slice(0, 8)
      .map(([c, o]) => ({ key: c, label: H.tc(c), ...o, sel: S.corridor === c, color: H.col((D.inc.find((d) => d.corridor === c) || {}).route) }));
    if (S.corridor && !corr.some((d) => d.sel)) corr.push({ key: S.corridor, label: H.tc(S.corridor), v: 0, n: 0, sel: true });
    miniBars($('#x-corr'), corr, (d) => { S.corridor = S.corridor === d.key ? null : d.key; refilter(); });
    a = agg(filtered('time'), (d) => d.year);
    const years = [...new Set(D.inc.map((d) => d.year))].sort();
    const one = !fullTime() && S.from.slice(0, 4) === S.to.slice(0, 4);
    miniBars($('#x-years'), years.map((y) => ({ key: y, label: String(y), short: "'" + String(y).slice(2), ...(a.get(y) || { v: 0, n: 0 }), sel: !fullTime() && String(y) >= S.from.slice(0, 4) && String(y) <= S.to.slice(0, 4) })),
      (d) => { if (one && S.from.slice(0, 4) === String(d.key)) { S.from = '2014-01-01'; S.to = d3.max(D.inc, (r) => r.date); } else { S.from = d.key + '-01-01'; S.to = d.key + '-12-31'; } refilter(); }, true);
    a = agg(filtered('month'), (d) => d.month);
    miniBars($('#x-month'), d3.range(1, 13).map((m) => ({ key: m, label: H.month(m, 'long'), short: H.month(m, 'narrow'), ...(a.get(m) || { v: 0, n: 0 }), sel: S.month === m })),
      (d) => { S.month = S.month === d.key ? null : d.key; refilter(); }, true);
    const fs = filtered('size');
    miniBars($('#x-size'), SIZES.map(([b, lo, hi]) => { const r = fs.filter((d) => d.total >= lo && d.total <= hi); return { key: b, label: b === '1' ? H.t('victim_1') : H.t('victims_n', { n: b }), v: d3.sum(r, (d) => d.total), n: r.length, sel: S.min === lo && S.max === hi, lo, hi }; }),
      (d) => { if (S.min === d.lo && S.max === d.hi) { S.min = 1; S.max = 1e9; } else { S.min = d.lo; S.max = d.hi; } refilter(); });
    const fq = filtered('q');
    miniBars($('#x-quality'), [5, 4, 3, 2, 1].map((q) => { const r = fq.filter((d) => qmax(d.quality) === q); return { key: String(q), label: H.t('q' + q), v: d3.sum(r, (d) => d.total), n: r.length, sel: S.q === String(q) }; }),
      (d) => { S.q = S.q === d.key ? 'all' : d.key; refilter(); });
  }
  function drawActive() {
    const box = $('#active'); if (!box) return; box.replaceChildren();
    const chip = (text, off) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'chip'; b.textContent = text + ' ✕'; b.addEventListener('click', () => { off(); refilter(); }); box.append(b); };
    if (S.routes.size < H.ROUTES.length) chip([...S.routes].map((r) => H.t(r)).join(', '), () => { S.routes = new Set(H.ROUTES); });
    if (!fullTime()) chip(S.from.slice(0, 4) === S.to.slice(0, 4) ? S.from.slice(0, 4) : S.from.slice(0, 4) + '–' + S.to.slice(0, 4), () => { S.from = '2014-01-01'; S.to = d3.max(D.inc, (d) => d.date); });
    if (S.corridor) chip(H.tc(S.corridor), () => { S.corridor = null; });
    if (S.month) chip(H.month(S.month, 'long'), () => { S.month = null; });
    if (S.min > 1 || S.max < 1e9) chip(S.max < 1e9 ? H.t('victims_n', { n: S.min === S.max ? S.min : S.min + '–' + S.max }) : H.t('victims_n', { n: S.min + '+' }), () => { S.min = 1; S.max = 1e9; });
    if (S.q !== 'all') chip(/^\d$/.test(S.q) ? H.t('q' + S.q) : H.t(S.q === 'high' ? 'f_q_high' : 'f_q_low'), () => { S.q = 'all'; });
    if (box.children.length > 1) { const b = document.createElement('button'); b.type = 'button'; b.className = 'chip'; b.textContent = H.t('clear_all'); b.addEventListener('click', () => (S.zoom = null, applyView({ mode: S.mode }))); box.append(b); }
  }

  // ------------------------------------------------------------ charts
  function frame(el, Hh) { el.replaceChildren(); const W = Math.max(280, el.clientWidth - 2); const svg = d3.select(el).append('svg').attr('width', W).attr('height', Hh).attr('viewBox', `0 0 ${W} ${Hh}`); return { svg, W, H: Hh }; }
  const axL = (svg, y, x0, x1, fmt) => { svg.append('g').attr('class', 'grid').attr('transform', `translate(${x0},0)`).call(d3.axisLeft(y).ticks(5).tickSize(-(x1 - x0)).tickFormat('')).call((g) => g.select('.domain').remove());
    svg.append('g').attr('class', 'axis').attr('transform', `translate(${x0},0)`).call(d3.axisLeft(y).ticks(5).tickFormat(fmt)).call((g) => g.select('.domain').remove()); };

  function chartYears() {
    const el = $('#chart-years'), years = [...new Set(D.inc.map((d) => d.year))].sort();
    const wide = years.map((yy) => { const o = { year: yy }; H.ROUTES.forEach((r) => (o[r] = d3.sum(D.inc.filter((d) => d.year === yy && d.route === r), (d) => d.total))); return o; });
    const { svg, W, H: Hh } = frame(el, Math.max(240, Math.round(el.clientWidth * 0.42))), m = { t: 12, r: 10, b: 26, l: 48 };
    svg.attr('role', 'img').attr('aria-label', H.t('ch2_h'));
    const x = d3.scaleBand().domain(years).range([m.l, W - m.r]).padding(0.18), st = d3.stack().keys(H.ROUTES)(wide);
    const y = d3.scaleLinear().domain([0, d3.max(wide, (d) => H.ROUTES.reduce((s, r) => s + d[r], 0))]).nice().range([Hh - m.b, m.t]);
    axL(svg, y, m.l, W - m.r, (v) => H.nf(v));
    svg.append('g').attr('class', 'axis').attr('transform', `translate(0,${Hh - m.b})`).call(d3.axisBottom(x).tickValues(years.filter((d, i) => W > 520 || i % 2 === 0)).tickFormat(String));
    const tt = H.tip(el);
    st.forEach((s) => svg.append('g').selectAll('rect').data(s).join('rect').attr('x', (d) => x(d.data.year)).attr('width', x.bandwidth()).attr('y', (d) => y(d[1])).attr('height', (d) => y(d[0]) - y(d[1])).style('fill', H.col(s.key))
      .on('pointerenter pointermove', (ev, d) => { const [px, py] = d3.pointer(ev, el); tt.replaceChildren(); H.line(tt, String(d.data.year)).style.fontWeight = '600'; H.ROUTES.forEach((r) => H.line(tt, `${H.t(r)}: ${H.nf(d.data[r])}`)); H.line(tt, H.t('total') + ' ' + H.nf(H.ROUTES.reduce((a, r) => a + d.data[r], 0)), 'm'); H.place(el, tt, px, py); })
      .on('pointerleave', () => { tt.hidden = true; }));
    H.dataTable(el, H.t('ch2_h'), ['', ...H.ROUTES.map((r) => H.t(r)), H.t('total')], wide.map((o) => [String(o.year), ...H.ROUTES.map((r) => H.nf(o[r])), H.nf(H.ROUTES.reduce((s, r) => s + o[r], 0))]));
  }

  function lineChart(el, series, xs, xfmt, yfmt, aria, tip) {
    const { svg, W, H: Hh } = frame(el, Math.max(230, Math.round(el.clientWidth * 0.4))), m = { t: 14, r: 76, b: 26, l: 44 };
    svg.attr('role', 'img').attr('aria-label', aria);
    const x = d3.scalePoint().domain(xs).range([m.l, W - m.r]), y = d3.scaleLinear().domain([0, d3.max(series.flatMap((s) => s.pts), (p) => p.v)]).nice().range([Hh - m.b, m.t]);
    axL(svg, y, m.l, W - m.r, yfmt);
    svg.append('g').attr('class', 'axis').attr('transform', `translate(0,${Hh - m.b})`).call(d3.axisBottom(x).tickFormat((d) => xfmt(d, W)));
    const tt = H.tip(el);
    series.forEach((s) => { if (!s.pts.length) return;
      svg.append('path').datum(s.pts).attr('d', d3.line().x((p) => x(p.x)).y((p) => y(p.v))).style('fill', 'none').style('stroke', H.col(s.route)).style('stroke-width', 2.2);
      svg.append('g').selectAll('circle').data(s.pts).join('circle').attr('cx', (p) => x(p.x)).attr('cy', (p) => y(p.v)).attr('r', 4).style('fill', H.col(s.route))
        .on('pointerenter pointermove', (ev, p) => { const [px, py] = d3.pointer(ev, el); tt.replaceChildren(); tip(tt, s, p); H.place(el, tt, px, py); }).on('pointerleave', () => { tt.hidden = true; });
      const l = s.pts[s.pts.length - 1]; svg.append('text').attr('x', x(l.x) + 8).attr('y', y(l.v) + 4).style('fill', H.col(s.route)).style('font-weight', 600).text(H.t(s.route));
    });
    H.dataTable(el, aria, ['', ...series.map((s) => H.t(s.route))], xs.map((xv) => [xfmt(xv, 999), ...series.map((s) => { const p = s.pts.find((q) => q.x === xv); return p ? yfmt(p.v) : '–'; })]));
  }
  function chartRisk() {
    const yrs = [...new Set(D.cross.map((c) => c.year))].sort();
    const series = H.ROUTES.map((r) => ({ route: r, pts: D.cross.filter((c) => c.route === r).sort((a, b) => a.year - b.year).map((c) => ({ x: c.year, v: (1000 * c.dead_missing) / c.attempts, c })) }));
    lineChart($('#chart-risk'), series, yrs, (d) => String(d), (v) => H.nf(v), H.t('ch5_h'), (tt, s, p) => { H.line(tt, `${H.t(s.route)}, ${p.x}`).style.fontWeight = '600'; H.line(tt, H.nf1(p.v) + ' ' + H.t('per_1000')); H.line(tt, H.t('of_attempts', { d: H.nf(p.c.dead_missing), a: H.nf(p.c.attempts) }), 'm'); });
  }
  function chartSeason() {
    const rows = D.inc.filter((d) => d.year <= 2025);
    const series = H.ROUTES.map((r) => { const s = rows.filter((d) => d.route === r), tot = d3.sum(s, (d) => d.total); return { route: r, pts: d3.range(1, 13).map((mo) => ({ x: mo, v: d3.sum(s.filter((d) => d.month === mo), (d) => d.total) / tot })) }; });
    lineChart($('#chart-season'), series, d3.range(1, 13), (mo, W) => (W > 480 ? H.month(mo) : H.month(mo, 'narrow')), (v) => H.pct(v), H.t('ch6_h'), (tt, s, p) => { H.line(tt, `${H.t(s.route)}, ${H.month(p.x, 'long')}`).style.fontWeight = '600'; H.line(tt, H.t('share_of_route', { p: H.pct(p.v) })); });
  }
  function hbars(el, rows, label, val, fmt, color, aria) {
    el.style.minHeight = '0';
    const Hh = rows.length * 30 + 12, { svg, W } = frame(el, Hh), m = { t: 6, r: 12, b: 6, l: Math.min(200, W * 0.4) };
    svg.attr('role', 'img').attr('aria-label', aria);
    const probe = svg.append('text').text(d3.max(rows, (d) => fmt(d)) || ''); const tw = Math.max(...rows.map((d) => (probe.text(fmt(d)), probe.node().getComputedTextLength()))) + 10; probe.remove();
    const y = d3.scaleBand().domain(rows.map(label)).range([m.t, Hh - m.b]).padding(0.25), x = d3.scaleLinear().domain([0, d3.max(rows, val) || 1]).range([m.l, W - m.r]);
    svg.append('g').attr('class', 'axis').attr('transform', `translate(${m.l},0)`).call(d3.axisLeft(y).tickSize(0).tickPadding(8)).call((g) => g.select('.domain').remove());
    const g = svg.append('g').selectAll('g').data(rows).join('g');
    g.append('rect').attr('x', m.l).attr('y', (d) => y(label(d))).attr('height', y.bandwidth()).attr('width', (d) => Math.max(1, x(val(d)) - m.l)).attr('rx', 2).style('fill', color);
    const inside = (d) => x(val(d)) + tw > W - m.r;   // label would overflow: put it inside the bar
    g.append('text').attr('x', (d) => (inside(d) ? x(val(d)) - 6 : x(val(d)) + 6)).attr('y', (d) => y(label(d)) + y.bandwidth() / 2 + 4)
      .attr('text-anchor', (d) => (inside(d) ? 'end' : 'start')).style('fill', (d) => (inside(d) ? '#fff' : 'var(--fg)')).text((d) => fmt(d));
    H.dataTable(el, aria, ['', ''], rows.map((d) => [String(label(d)), fmt(d)]));
  }
  // a line under a Why heading, shown only when the filter bar narrows the data
  const selLine = (id, key, vars) => { const el = $('#' + id); if (!el) return; const on = !isAll(); el.hidden = !on; el.textContent = on ? H.t('sel_prefix') + ' ' + H.t(key, vars) : ''; };
  const isAll = () => S.routes.size === H.ROUTES.length && fullTime() && !S.corridor && !S.month && S.min <= 1 && S.q === 'all';
  function chartSize() {
    const inc = filtered(), V = d3.sum(inc, (d) => d.total) || 1, N = inc.length || 1;
    const big = inc.filter((d) => d.total >= 100); selLine('why-mass', 'ws_mass', { n: H.nf(big.length), p: H.pct(d3.sum(big, (d) => d.total) / V) });
    const bands = [['1', 1, 1], ['2–5', 2, 5], ['6–20', 6, 20], ['21–99', 21, 99], ['100+', 100, 1e9]].map(([b, lo, hi]) => { const s = inc.filter((d) => d.total >= lo && d.total <= hi); return { b, i: s.length / N, v: d3.sum(s, (d) => d.total) / V }; });
    const el = $('#chart-size'), Hh = 250, { svg, W } = frame(el, Hh), m = { t: 28, r: 16, b: 10, l: 110 };
    svg.attr('role', 'img').attr('aria-label', H.t('ch7_h'));
    const y = d3.scaleBand().domain(bands.map((d) => d.b)).range([m.t, Hh - m.b]).padding(0.25), x = d3.scaleLinear().domain([0, 1]).range([m.l, W - m.r]);
    svg.append('text').attr('x', m.l).attr('y', 14).text('■ ' + H.t('share_incidents')).style('fill', 'var(--muted)');
    svg.append('text').attr('x', m.l + Math.min(190, W / 3)).attr('y', 14).text('■ ' + H.t('share_victims')).style('fill', 'var(--accent)');
    svg.append('g').attr('class', 'axis').attr('transform', `translate(${m.l},0)`).call(d3.axisLeft(y).tickFormat((b) => (b === '1' ? H.t('victim_1') : H.t('victims_n', { n: b })))).call((g) => g.select('.domain').remove());
    const bh = y.bandwidth() / 2, g = svg.append('g').selectAll('g').data(bands).join('g');
    g.append('rect').attr('x', m.l).attr('y', (d) => y(d.b)).attr('height', bh - 1).attr('width', (d) => x(d.i) - m.l).style('fill', 'var(--muted-bar)');
    g.append('rect').attr('x', m.l).attr('y', (d) => y(d.b) + bh).attr('height', bh - 1).attr('width', (d) => x(d.v) - m.l).style('fill', 'var(--accent)');
    g.append('text').attr('x', (d) => x(d.i) + 4).attr('y', (d) => y(d.b) + bh - 3).text((d) => H.pct(d.i));
    g.append('text').attr('x', (d) => x(d.v) + 4).attr('y', (d) => y(d.b) + 2 * bh - 3).style('fill', 'var(--fg)').text((d) => H.pct(d.v));
    H.dataTable(el, H.t('ch7_h'), ['', H.t('share_incidents'), H.t('share_victims')], bands.map((d) => [d.b === '1' ? H.t('victim_1') : H.t('victims_n', { n: d.b }), H.pct(d.i), H.pct(d.v)]));
  }
  function chartWeather() {
    const W_ = D.wx, el = $('#chart-weather'); if (!W_ || !el) return;
    const inc = W_.inc, ctl = W_.ctrl, lab = W_.wave_bins.labels;
    Object.assign(H.vars, { wx_nc: H.nf(ctl.n), wx_ni: H.nf(inc.n), wx_inc_wave: H.nf1(inc.wave.median), wx_ctl_wave: H.nf1(ctl.wave.median), wx_inc_calm: H.pct(inc.hazard.Hazardous) });
    H.applyI18n();
    const st = $('#wx-stats'); st.replaceChildren();
    [[H.nf1(inc.wave.median) + ' m', 'wx_s_wave'], [H.pct(inc.hazard.Hazardous), 'wx_s_calm'], [H.pct(inc.hazard.Extreme), 'wx_s_ext'], [H.pct(inc.cold), 'wx_s_cold']].forEach(([v, k]) => {
      const d = document.createElement('div'), a = document.createElement('div'), b = document.createElement('div'); a.className = 'v'; a.textContent = v; b.className = 'l'; b.textContent = H.t(k); d.append(a, b); st.append(d); });
    const Hh = 230, { svg, W } = frame(el, Hh), m = { t: 26, r: 10, b: 30, l: 40 };
    svg.attr('role', 'img').attr('aria-label', H.t('wx_wave_lbl'));
    const x0 = d3.scaleBand().domain(lab).range([m.l, W - m.r]).padding(0.2), x1 = d3.scaleBand().domain(['inc', 'ctrl']).range([0, x0.bandwidth()]).padding(0.08);
    const y = d3.scaleLinear().domain([0, d3.max([...W_.wave_bins.inc, ...W_.wave_bins.ctrl])]).nice().range([Hh - m.b, m.t]);
    axL(svg, y, m.l, W - m.r, (v) => H.pct(v));
    svg.append('g').attr('class', 'axis').attr('transform', `translate(0,${Hh - m.b})`).call(d3.axisBottom(x0).tickSizeOuter(0));
    const col = { inc: 'var(--accent)', ctrl: 'var(--muted-bar)' }, tt = H.tip(el);
    ['inc', 'ctrl'].forEach((k) => svg.append('g').selectAll('rect').data(lab.map((l, i) => ({ l, v: W_.wave_bins[k][i] }))).join('rect')
      .attr('x', (d) => x0(d.l) + x1(k)).attr('width', x1.bandwidth()).attr('y', (d) => y(d.v)).attr('height', (d) => y(0) - y(d.v)).style('fill', col[k])
      .on('pointerenter pointermove', (ev, d) => { const [px, py] = d3.pointer(ev, el); tt.replaceChildren(); H.line(tt, H.t(k === 'inc' ? 'wx_incident' : 'wx_ordinary') + ' · ' + d.l + ' m').style.fontWeight = '600'; H.line(tt, H.pct(d.v)); H.place(el, tt, px, py); })
      .on('pointerleave', () => { tt.hidden = true; }));
    [['inc', 'wx_incident'], ['ctrl', 'wx_ordinary']].forEach(([k, t], i) => { svg.append('rect').attr('x', m.l + i * 140).attr('y', 6).attr('width', 12).attr('height', 12).style('fill', col[k]); svg.append('text').attr('x', m.l + 18 + i * 140).attr('y', 16).text(H.t(t)); });
    H.dataTable(el, H.t('wx_wave_lbl'), ['m', H.t('wx_incident'), H.t('wx_ordinary')], lab.map((l, i) => [l, H.pct(W_.wave_bins.inc[i]), H.pct(W_.wave_bins.ctrl[i])]));
  }
  function chartInvisible() {
    const inc = filtered(), all = d3.sum(inc, (d) => (d.dead || 0) + (d.missing || 0)) || 1; selLine('why-inv', 'ws_inv', { p: H.pct(d3.sum(inc, (d) => d.missing || 0) / all) });
    const rows = H.ROUTES.filter((r) => inc.some((d) => d.route === r)).map((r) => { const s = inc.filter((d) => d.route === r), dd = d3.sum(s, (d) => d.dead || 0), mm = d3.sum(s, (d) => d.missing || 0); return { r, share: mm / (dd + mm) }; });
    const el = $('#chart-invisible'), Hh = 170, { svg, W } = frame(el, Hh), m = { t: 26, r: 16, b: 6, l: 90 };
    svg.attr('role', 'img').attr('aria-label', H.t('ch8_h'));
    const y = d3.scaleBand().domain(rows.map((d) => d.r)).range([m.t, Hh - m.b]).padding(0.3), x = d3.scaleLinear().domain([0, 1]).range([m.l, W - m.r]);
    svg.append('text').attr('x', m.l).attr('y', 14).text('■ ' + H.t('recovered')).style('fill', 'var(--muted)');
    svg.append('text').attr('x', m.l + Math.min(170, W / 3)).attr('y', 14).text('■ ' + H.t('missing')).style('fill', 'var(--accent)');
    svg.append('g').attr('class', 'axis').attr('transform', `translate(${m.l},0)`).call(d3.axisLeft(y).tickFormat((r) => H.t(r))).call((g) => g.select('.domain').remove());
    const g = svg.append('g').selectAll('g').data(rows).join('g');
    g.append('rect').attr('x', m.l).attr('y', (d) => y(d.r)).attr('height', y.bandwidth()).attr('width', (d) => x(1 - d.share) - m.l).style('fill', 'var(--muted-bar)');
    g.append('rect').attr('x', (d) => x(1 - d.share)).attr('y', (d) => y(d.r)).attr('height', y.bandwidth()).attr('width', (d) => x(1) - x(1 - d.share)).style('fill', 'var(--accent)');
    g.append('text').attr('x', W - m.r - 6).attr('y', (d) => y(d.r) + y.bandwidth() / 2 + 4).attr('text-anchor', 'end').style('fill', '#fff').style('font-weight', 600).text((d) => H.pct(d.share) + ' ' + H.t('missing'));
    H.dataTable(el, H.t('ch8_h'), ['', H.t('missing')], rows.map((d) => [H.t(d.r), H.pct(d.share)]));
  }
  function chartOrigin() {
    const inc = filtered(); selLine('why-who', 'ws_who', { p: H.pct(inc.filter((d) => !d.origin || d.origin === 'Unknown').length / (inc.length || 1)) });
    const rows = d3.rollups(inc, (v) => v.length, (d) => (String(d.origin || 'Unknown').includes(',') ? 'Mixed' : d.origin || 'Unknown')).map(([k, n]) => ({ k, n })).sort((a, b) => b.n - a.n);
    hbars($('#chart-origin'), rows, (d) => d.k, (d) => d.n, (d) => H.nf(d.n), 'var(--accent)', H.t('ch9_note'));
  }
  function chartQuality() {
    const V = d3.sum(D.inc, (d) => d.total);
    const rows = [5, 4, 3, 2, 1].map((q) => ({ q, v: d3.sum(D.inc.filter((d) => qmax(d.quality) === q), (d) => d.total) / V, n: D.inc.filter((d) => qmax(d.quality) === q).length }));
    hbars($('#chart-quality'), rows, (d) => H.t('q' + d.q), (d) => d.v, (d) => H.pct(d.v), 'var(--accent)', H.t('ch12_h'));
  }
  function corridorOrder() { return d3.rollups(D.inc, (v) => d3.sum(v, (d) => d.total), (d) => d.corridor).sort((a, b) => b[1] - a[1]).map((d) => d[0]); }
  function chartCorridorYears() {
    const cells = d3.rollups(D.inc, (v) => d3.sum(v, (d) => d.total), (d) => d.corridor, (d) => d.year).flatMap(([c, ys]) => ys.map(([yy, v]) => ({ row: c, col: yy, v })));
    const years = [...new Set(D.inc.map((d) => d.year))].sort();
    H.heat($('#chart-corridor-years'), cells, corridorOrder(), years, (yy, bw) => (bw > 30 ? String(yy) : "'" + String(yy).slice(2)), H.t('ch3_note'));
  }
  function chartCalendar() {
    const rows = D.inc.filter((d) => d.year <= 2025);
    const cells = d3.rollups(rows, (v) => d3.sum(v, (d) => d.total), (d) => d.corridor, (d) => d.month).flatMap(([c, ms]) => ms.map(([mo, v]) => ({ row: c, col: mo, v })));
    H.heat($('#chart-calendar'), cells, corridorOrder(), d3.range(1, 13), (mo, bw) => (bw > 30 ? H.month(mo) : H.month(mo, 'narrow')), H.t('cal_p'));
  }

  // ------------------------------------------------------------ tables
  function td(tr, text, cls) { const c = document.createElement('td'); if (cls) c.className = cls; c.textContent = text; tr.append(c); return c; }
  function tableCorridors() {
    const tb = $('#tbl-corridors tbody'); tb.replaceChildren();
    d3.groups(D.inc, (d) => d.corridor).map(([c, v]) => { const vic = d3.sum(v, (d) => d.total); return { c, r: v[0].route, n: v.length, vic, ms: d3.sum(v, (d) => d.missing || 0) / vic, per: vic / v.length, max: d3.max(v, (d) => d.total) }; })
      .sort((a, b) => b.vic - a.vic).forEach((r) => { const tr = document.createElement('tr'); const c0 = td(tr, ''); const i = document.createElement('i'); i.className = 'sw'; i.style.background = H.col(r.r); i.style.marginInlineEnd = '6px'; c0.append(i, H.tc(r.c)); c0.style.minWidth = '170px';
        td(tr, H.nf(r.n), 'n'); td(tr, H.nf(r.vic), 'n'); td(tr, H.pct(r.ms), 'n'); td(tr, H.nf1(r.per), 'n'); td(tr, H.nf(r.max), 'n'); tb.append(tr); });
  }
  function tableOutlook() {
    const th = $('#tbl-outlook thead'), tb = $('#tbl-outlook tbody'); th.replaceChildren(); tb.replaceChildren();
    if (!D.out || !D.out.rows.length) { $('#out-issued').textContent = H.t('out_none'); return; }
    const days = [...new Set(D.out.rows.map((r) => r.date))].sort(), hr = document.createElement('tr');
    [H.t('th_corridor'), H.t('th_point'), ...days.map((d) => H.date(d, { year: undefined, weekday: 'short' }))].forEach((t) => { const c = document.createElement('th'); c.textContent = t; hr.append(c); }); th.append(hr);
    d3.groups(D.out.rows, (r) => r.point).forEach(([pt, rs]) => { const tr = document.createElement('tr'); td(tr, H.tc(rs[0].corridor)); td(tr, pt);
      days.forEach((d) => { const r = rs.find((x) => x.date === d), c = td(tr, ''); if (!r) return; const b = document.createElement('span'); b.className = 'hz hz-' + r.hazard; b.textContent = H.t('hz_' + r.hazard) + (r.cold ? ' ❄' : '');
        b.title = `${H.t('wave')} ${H.nf1(r.wave_max_m)} m · ${H.t('wind')} ${H.nf(r.wind_max_kmh)} km/h · ${H.t('gust')} ${H.nf(r.gust_max_kmh)} km/h · ${H.t('tmin')} ${H.nf(r.tmin_c)} °C`;
        const s = document.createElement('div'); s.className = 'note'; s.textContent = `${H.nf1(r.wave_max_m)} m · ${H.nf(r.wind_max_kmh)} km/h`; c.append(b, s); });
      tb.append(tr); });
    $('#out-issued').textContent = H.t('out_issued', { t: H.date(D.out.issued, { hour: '2-digit', minute: '2-digit', timeZoneName: 'short' }) });
    H.limitRows($('#tbl-outlook'), 8);
  }
  function tableEstimates() {
    const tb = $('#tbl-estimates tbody'); tb.replaceChildren();
    D.est.forEach((e) => { const tr = document.createElement('tr'); td(tr, e.period); td(tr, e.route === 'All' ? H.t('all_routes') : H.t(e.route)); td(tr, e.published_text, 'n'); td(tr, e.publisher + (e.reported_by ? ' (' + e.reported_by + ')' : ''));
      td(tr, H.nf(d3.sum(D.inc.filter((d) => (e.route === 'All' || d.route === e.route) && d.date >= e.start && d.date <= e.end), (d) => d.total)), 'n');
      const c = td(tr, ''), u = H.safeUrl(e.url); if (u) { const a = document.createElement('a'); a.href = u; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.textContent = new URL(u).hostname.replace('www.', ''); c.append(a); } tb.append(tr); });
  }
  function tableDeadliest() {
    const tb = $('#tbl-deadliest tbody'); tb.replaceChildren();
    D.inc.slice().sort((a, b) => b.total - a.total).slice(0, 25).forEach((r) => { const tr = document.createElement('tr'); tr.className = 'clk'; tr.tabIndex = 0;
      const go = () => { Object.assign(S, { routes: new Set(H.ROUTES), min: 1, q: 'all', from: '2014-01-01', to: d3.max(D.inc, (d) => d.date), mode: 'dots', focus: r.id, corridor: null, month: null, max: 1e9 }); showTab('overview', true); $('#map').scrollIntoView({ block: 'center' }); };
      tr.addEventListener('click', (ev) => { if (ev.target.tagName !== 'A') go(); }); tr.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') go(); });
      { const c = td(tr, ''), a = document.createElement('a'); a.href = H.recUrl(r.id); a.textContent = H.date(r.date); c.append(a); } td(tr, H.t(r.route)); td(tr, r.location || r.country || ''); td(tr, H.nf(r.total), 'n'); td(tr, r.survivors != null ? H.nf(r.survivors) : '–', 'n');
      td(tr, '').append(H.sourceLinks(r, D.links));
      tb.append(tr); });
  }

  // ------------------------------------------------------------ law guide
  let lawActor = 'master';
  function renderLaw() {
    const L = D.law; if (!L || !$('#law-actors')) return;
    const ref = (ids) => { const sp = document.createElement('div'); sp.className = 'refs';
      ids.forEach((k, i) => { const s = L.sources[k]; if (!s) return; if (i) sp.append(' · '); const a = document.createElement('a'); a.href = s.url; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.textContent = s.label; sp.append(a); }); return sp; };
    const bar = $('#law-actors'); bar.replaceChildren();
    L.actors.forEach((a) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'chip'; b.textContent = a.name; b.setAttribute('aria-pressed', String(a.id === lawActor));
      b.addEventListener('click', () => { lawActor = a.id; renderLaw(); }); bar.append(b); });
    const a = L.actors.find((x) => x.id === lawActor) || L.actors[0];
    $('#law-who').textContent = a.who;
    const cols = $('#law-cols'); cols.replaceChildren();
    [['must', 'law_must', a.must], ['may', 'law_may', a.may], ['not', 'law_not', a.mustnot]].forEach(([c, k, items]) => {
      const d = document.createElement('div'); d.className = c; const h = document.createElement('h4'); h.textContent = H.t(k); const ul = document.createElement('ul');
      (items || []).forEach(([t, src]) => { const li = document.createElement('li'); li.append(t, ref(src)); ul.append(li); }); d.append(h, ul); cols.append(d); });
    const cf = $('#law-conflicts'); cf.replaceChildren();
    L.conflicts.forEach((c) => { const d = document.createElement('details'), sm = document.createElement('summary'), p = document.createElement('p'); sm.textContent = c.q; p.textContent = c.a; d.append(sm, p, ref(c.src)); cf.append(d); });
    $('#law-note').textContent = L.note + ' Checked ' + H.date(L.checked) + '.';
  }

  // ------------------------------------------------------------ rescue and reception
  let rsArr = 'IT';
  let rsStage = 0;
  function renderRescue() {
    const R = D.resp; if (!R || !$('#rs-out')) return;
    const refs = (ids) => H.srcRefs(R.sources, ids);
    // outcomes per year on the Central Mediterranean
    const O = R.outcomes, dead = O.years.map((y) => d3.sum(D.inc.filter((r) => r.year === y && r.route === 'Central'), (r) => r.total));
    const series = [['rs_arrived', O.italy_arrivals, 'var(--accent)'], ['rs_returned', O.libya_returns, 'var(--c-ret-ly)'],
      ['rs_returned_tn', O.tunisia_returns || [], 'var(--c-ret-tn)'], ['rs_dead', dead, 'var(--fg)']];
    const el = $('#rs-out'), Hh = 240, { svg, W } = frame(el, Hh), m = { t: 18, r: 8, b: 26, l: 52 };
    svg.attr('role', 'img').attr('aria-label', H.t('rs_out_h'));
    const x0 = d3.scaleBand().domain(O.years).range([m.l, W - m.r]).padding(0.25), x1 = d3.scaleBand().domain(series.map((d) => d[0])).range([0, x0.bandwidth()]).padding(0.08);
    const y = d3.scaleLinear().domain([0, d3.max(series.flatMap((d) => d[1]).filter((v) => v != null))]).nice().range([Hh - m.b, m.t]);
    svg.append('g').attr('class', 'axis').attr('transform', `translate(0,${Hh - m.b})`).call(d3.axisBottom(x0).tickFormat(String));
    svg.append('g').attr('class', 'axis').attr('transform', `translate(${m.l},0)`).call(d3.axisLeft(y).ticks(5).tickFormat((v) => H.nf(v)));
    series.forEach(([k, vals, c]) => { O.years.forEach((yy, i) => { const v = vals[i];
      const plus = k === 'rs_returned_tn' && (O.tunisia_more_than || [])[i] ? '+' : '';
      if (v == null) {   // no published figure: say so instead of drawing a zero
        svg.append('text').attr('x', x0(yy) + x1(k) + x1.bandwidth() / 2).attr('y', y(0) - 4).attr('text-anchor', 'middle').style('font-size', '9px').style('fill', 'var(--muted)').text('n/a');
        return; }
      svg.append('rect').attr('x', x0(yy) + x1(k)).attr('y', y(v)).attr('width', x1.bandwidth()).attr('height', Math.max(1, y(0) - y(v))).style('fill', c).attr('rx', 2)
        .append('title').text(`${yy} · ${H.t(k)}: ${plus ? H.t('rs_morethan') + ' ' : ''}${H.nf(v)}`);
      const narrow = x1.bandwidth() < 34;   // phone: compact labels, placed above each bar without colliding
      svg.append('text').attr('x', x0(yy) + x1(k) + x1.bandwidth() / 2).attr('y', y(v) - 4).attr('text-anchor', 'middle').style('font-size', narrow ? '9px' : '10px').style('fill', 'var(--fg)')
        .text((narrow && v >= 10000 ? H.nf(Math.round(v / 1000)) + 'k' : H.nf(v)) + plus); }); });
    const leg = $('#rs-out-leg'); leg.replaceChildren(...series.map(([k, , c]) => { const sp = document.createElement('span'); const i = document.createElement('i'); i.className = 'sw'; i.style.background = c; sp.append(i, H.t(k)); return sp; }));
    // one short line per caveat, each with its own sources
    const n = $('#rs-out-note'), ln = (txt, ids) => { const p = document.createElement('div'); p.append(txt, refs(ids || [])); return p; };
    n.replaceChildren(ln(H.t('rs_out_note'), [...O.italy_arrivals_src, ...O.libya_returns_src, ...(O.tunisia_returns_src || [])]),
      ln(H.t('rs_tn_gap'), O.tunisia_gap_src), ln(H.t('rs_ly_conflict'), O.libya_conflict_src), ln(H.t('rs_dead_check'), O.dead_check_src));
    // the same numbers as a table, for screen readers and copying
    H.dataTable($('#rs-out-leg'), H.t('rs_out_h'), ['', ...O.years], series.map(([k, vals]) => [H.t(k), ...O.years.map((yy, i) => vals[i] == null ? 'n/a' : ((k === 'rs_returned_tn' && (O.tunisia_more_than || [])[i] ? '> ' : '') + H.nf(vals[i])))]));
    // actors along the journey
    const box = $('#rs-actors'); box.replaceChildren();
    const sc = $('#rs-stage'); if (sc) { sc.replaceChildren(...R.stages.map((st, i) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'chip'; b.textContent = st.name; b.setAttribute('aria-pressed', String(i === rsStage)); b.addEventListener('click', () => { rsStage = i; renderRescue(); }); return b; })); }
    R.stages.filter((st, i) => !sc || i === rsStage).forEach((st) => { const col = document.createElement('div'); col.className = 'rs-col';
      const h = document.createElement('h3'); h.textContent = st.name; col.append(h);
      st.actors.forEach((a) => { const d = document.createElement('div'); d.className = 'rs-actor'; const b = document.createElement('b'); b.textContent = a.name;
        const p = document.createElement('p'); p.append(a.what, refs(a.src)); d.append(b, p); col.append(d); });
      box.append(col); });
    // arrival countries
    const chips = $('#rs-arr-chips'); chips.replaceChildren();
    R.arrival.forEach((c) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'chip'; b.textContent = c.name; b.setAttribute('aria-pressed', String(c.id === rsArr));
      b.addEventListener('click', () => { rsArr = c.id; renderRescue(); }); chips.append(b); });
    $('#rs-arr').replaceChildren(H.arrivalCard(R.arrival.find((c) => c.id === rsArr), R, null));
    // recognition rates
    const rec = R.recognition, rows = rec.rows.map(([n, v]) => ({ n, v }));
    hbars($('#rs-rec'), rows, (d) => d.n, (d) => d.v, (d) => d.v + '%', 'var(--accent)', H.t('rs_rec_h'));
    const rn = $('#rs-rec-note'); rn.replaceChildren(H.t('rs_rec_note', { eu: rec.eu_rate, y: rec.year }) + ' ' + rec.note, refs([...rec.src, ...rec.note_src, 'euaa_rr']));
  }

  // ------------------------------------------------------------ evidence: wrecks seen from space or rebuilt by independent investigations
  // ------------------------------------------------------------ where the chain of help broke (After the sea)
  function helpChain() {
    const el = $('#hc-cases'); if (!el || !D.hc) return;
    el.replaceChildren(H.helpChain(D.hc.cases));
    const lg = $('#hc-legend'); lg.replaceChildren();
    ['ok', 'late', 'fail', 'disp', 'open'].forEach((s) => { const sp = document.createElement('span'); sp.className = 'hc-st hc-' + s; sp.textContent = { ok: '●', late: '!', fail: '✕', disp: '?', open: '…' }[s] + ' ' + H.t('hc_s_' + s); lg.append(sp); });
    const ul = $('#hc-pat'); ul.replaceChildren();
    const byId = new Map(D.hc.cases.map((c) => [c.id, c]));
    D.hc.patterns.forEach((p) => {
      const li = document.createElement('li'); li.append(p.t + ' ');
      const m = document.createElement('span'); m.className = 'm';
      p.ids.forEach((id, i) => { const a = document.createElement('a'); a.href = H.recUrl(id); a.textContent = (byId.get(id) || { title: id }).title.split(',')[0]; m.append(i ? ' · ' : '', a); });
      li.append(m); ul.append(li);
    });
  }

  // ------------------------------------------------------------ civil rescue: who they are (After the sea)
  function renderNgos() {
    const g = $('#ng-groups'); if (!g || !D.ngo) return;
    const link = (t, u) => { const a = document.createElement('a'); a.href = u; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.textContent = t; return a; };
    const fl = $('#ng-facts'); fl.replaceChildren(...D.ngo.facts.map((f) => { const li = document.createElement('li'); li.append(f.t + ' '); const m = document.createElement('span'); m.className = 'm'; f.src.forEach(([t, u], i) => m.append(i ? ' · ' : '', link(t, u))); li.append(m); return li; }));
    g.replaceChildren();
    D.ngo.groups.forEach((grp) => {
      const h = document.createElement('h3'); h.textContent = H.t('ng_g_' + grp.id);
      const ul = document.createElement('ul'); ul.className = 'ng-list';
      grp.orgs.forEach((o) => {
        const li = document.createElement('li'), b = document.createElement('b');
        if (o.url) b.append(link(o.name, o.url)); else b.textContent = o.name;
        const as = document.createElement('span'); as.className = 'm'; as.textContent = ' · ' + o.assets;
        const p = document.createElement('div'); p.textContent = o.what;
        const m = document.createElement('div'); m.className = 'm';
        if (o.iom) m.append(H.t('ng_iom', { n: H.nf(o.iom) }) + ' · ');
        o.src.forEach(([t, u], i) => m.append(i ? ' · ' : '', link(t, u)));
        li.append(b, as, p, m); ul.append(li);
      });
      g.append(h, ul);
    });
  }

  // ------------------------------------------------------------ find an incident (search and list, within the filters)
  const fold = (x) => String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  let fdShown = 12, fdKey = '';
  function renderFind() {
    const ul = $('#fd-list'); if (!ul || !D.inc) return;
    const inp = $('#fd-q'); inp.placeholder = H.t('fd_ph');
    if (!inp.dataset.on) {
      inp.dataset.on = '1';
      let tm; inp.addEventListener('input', () => { clearTimeout(tm); tm = setTimeout(() => { fdShown = 12; renderFind(); }, 150); });
      $('#fd-sort').addEventListener('change', () => { fdShown = 12; renderFind(); });
      $('#fd-more').addEventListener('click', () => { fdShown += 24; renderFind(); });
    }
    const toks = fold(inp.value).split(/\s+/).filter(Boolean), sort = $('#fd-sort').value;
    const hay = (r) => r._h || (r._h = fold([r.location, r.country, r.corridor, H.tc(r.corridor), r.route, H.t(r.route), r.id, r.date, H.date(r.date), r.cause, r.origin, r.source].join(' ')));
    let rows = filtered().filter((r) => toks.every((t) => hay(r).includes(t)));
    rows = rows.slice().sort(sort === 'new' ? (a, b) => (a.date < b.date ? 1 : -1) : sort === 'old' ? (a, b) => (a.date > b.date ? 1 : -1) : (a, b) => b.total - a.total || (a.date < b.date ? 1 : -1));
    $('#fd-n').textContent = (rows.length ? H.t('fd_n', { n: H.nf(rows.length) }) : H.t('fd_none')) + (isAll() ? '' : ' ' + H.t('fd_filters'));
    ul.replaceChildren();
    rows.slice(0, fdShown).forEach((r) => {
      const li = document.createElement('li'), a = document.createElement('a'); a.href = H.recUrl(r.id);
      const t = document.createElement('b'); t.textContent = H.date(r.date) + ' · ' + H.nf(r.total) + ' ' + H.t('dead_missing');
      const pl = document.createElement('span'); pl.textContent = r.location || H.tc(r.corridor);
      const m = document.createElement('span'); m.className = 'm'; m.textContent = H.t(r.route) + ' ' + H.t('route_suffix') + ' · ' + H.tc(r.corridor) + ' · IOM ' + r.id;
      a.append(t, pl, m); li.append(a); ul.append(li);
    });
    $('#fd-more').hidden = rows.length <= fdShown;
  }

  // ------------------------------------------------------------ wrecks reconstructed in detail (investigations and full records)
  function locator(r) {
    const W = 230, Hh = 110, svg = d3.create('svg').attr('viewBox', `0 0 ${W} ${Hh}`).attr('role', 'img').attr('aria-label', H.t('evd_loc', { p: r.location || H.tc(r.corridor) }));
    const d = 3.2, box = { type: 'MultiPoint', coordinates: [[r.lon - d * 2.1, r.lat - d], [r.lon + d * 2.1, r.lat + d]] };
    const pr = d3.geoMercator().fitExtent([[0, 0], [W, Hh]], box), path = d3.geoPath(pr);
    svg.append('rect').attr('width', W).attr('height', Hh).style('fill', 'var(--sea)');
    if (D.land) svg.append('path').datum(D.land).attr('d', path).style('fill', 'var(--panel)').style('stroke', 'var(--axis)').style('stroke-width', 0.6);
    const [x, y] = pr([r.lon, r.lat]);
    svg.append('circle').attr('cx', x).attr('cy', y).attr('r', Math.max(4, Math.min(14, Math.sqrt(r.total) * 0.7))).style('fill', 'var(--accent)').style('fill-opacity', 0.35).style('stroke', 'var(--accent)').style('stroke-width', 1.5);
    return svg.node();
  }
  function evidence() {
    const g = $('#evd-grid'); if (!g || !D.inc) return; g.replaceChildren();
    const inv = new Map(), full = new Set(Object.keys(D.tl || {}));
    ((D.inv && D.inv.items) || []).forEach((it) => it.incidents.forEach((id) => inv.set(id, [...(inv.get(id) || []), it])));
    const ids = new Set([...inv.keys(), ...full]), byId = new Map(D.inc.map((r) => [r.id, r]));
    const rows = [...ids].map((id) => byId.get(id)).filter(Boolean).sort((p, q) => (p.date < q.date ? 1 : -1));
    rows.forEach((r) => {
      const a = document.createElement('a'); a.className = 'evcard'; a.href = H.recUrl(r.id);
      const th = document.createElement('div'); th.className = 'evthumb';
      if (r.lat != null && r.lon != null) th.append(locator(r)); else th.classList.add('none');
      const b = document.createElement('div'); b.className = 'evbody';
      const t = document.createElement('b'); t.textContent = H.date(r.date) + ' · ' + H.nf(r.total) + ' ' + H.t('dead_missing');
      const p = document.createElement('span'); p.className = 'evplace'; p.textContent = r.location || H.tc(r.corridor);
      const tags = document.createElement('span'); tags.className = 'evtags';
      if (full.has(r.id)) { const k = document.createElement('i'); k.textContent = H.t('evd_full'); tags.append(k); }
      (inv.get(r.id) || []).forEach((it) => { const k = document.createElement('i'); k.className = 'inv'; k.textContent = H.t('evd_inv', { by: it.short || it.by }); tags.append(k); });
      b.append(t, p, tags); a.append(th, b); g.append(a);
    });
  }

  // ------------------------------------------------------------ people and places: country cards
  let ppSel = 'LY';
  function renderPeople() {
    const Cn = D.countries; if (!Cn || !$('#pp-card')) return;
    const g = $('#pp-general'); g.replaceChildren(); Cn.general.forEach(([t, ids]) => { const li = document.createElement('li'); li.append(t, H.srcRefs(Cn.sources, ids)); g.append(li); });
    const chips = (el, lbl, list) => { el.replaceChildren(); const b0 = document.createElement('span'); b0.className = 'm'; b0.textContent = H.t(lbl) + ': '; el.append(b0);
      list.forEach((c) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'chip'; b.textContent = c.name; b.setAttribute('aria-pressed', String(c.id === ppSel));
        b.addEventListener('click', () => { ppSel = c.id; renderPeople(); }); el.append(b); }); };
    chips($('#pp-dep'), 'pp_dep', Cn.countries.filter((c) => c.roles.includes('departure')));
    chips($('#pp-orig'), 'pp_orig', Cn.countries.filter((c) => !c.roles.includes('departure')));
    $('#pp-card').replaceChildren(H.countryCard(Cn.countries.find((c) => c.id === ppSel), Cn));
  }

  // ------------------------------------------------------------ what is known about each incident
  function tableGaps() {
    const F = D.dosF, tb = $('#tbl-gaps tbody'); if (!F || !tb || !D.inc) return; tb.replaceChildren();
    const ents = (D.tl ? Object.values(D.tl) : []), byId = new Map(D.inc.map((r) => [r.id, r]));
    const recs = ents.map((e) => H.dossierFacts(e, byId.get(e.incident_id) || {}, F, { near: D.near && D.near[e.incident_id], img: D.img && D.img[e.incident_id], dep: D.dep && D.dep[e.incident_id] }));
    $('#gaps-n').textContent = H.t('gaps_n', { n: recs.length });
    F.fields.filter((f) => f.public).forEach((f) => { const tr = document.createElement('tr');
      const k = recs.filter((x) => x[f.id] && x[f.id].status === 'known').length;
      [F.groups[f.group], f.label].forEach((t) => { const td = document.createElement('td'); td.textContent = t; tr.append(td); });
      const td = document.createElement('td'); td.className = 'n'; td.textContent = recs.length ? `${k} / ${recs.length}` : '–'; tr.append(td); tb.append(tr); });
  }

  // ------------------------------------------------------------ problems in the official records
  function tableIssues() {
    const tb = $('#tbl-issues tbody'); if (!tb) return; tb.replaceChildren();
    const inc = D.inc, sum = (rs) => d3.sum(rs, (d) => d.total);
    const deadUrls = D.links ? new Set(Object.entries(D.links.links).filter(([, v]) => v.ok === false).map(([u]) => u)) : null;
    const ch = D.changes || {};
    const rows = [
      ['iss_pos', inc.filter((d) => d.coord_flag), 'iss_pos_do', 'rep_both', 'data/position_errors.csv'],
      ['iss_cum', inc.filter((d) => d.cumulative), 'iss_cum_do', 'rep_iom'],
      ['iss_vague', inc.filter((d) => /unspecified/i.test(d.location || '')), 'iss_vague_do', 'rep_iom'],
      ['iss_low', inc.filter((d) => qmax(d.quality) <= 2), 'iss_low_do', 'rep_iom'],
      ['iss_nolink', inc.filter((d) => !H.urls(d.url).length), 'iss_nolink_do', 'rep_iom'],
      ['iss_multi', inc.filter((d) => H.urls(d.url).length > 1), 'iss_multi_do', 'rep_us'],
      ['iss_dead', deadUrls ? inc.filter((d) => H.urls(d.url).some((u) => deadUrls.has(u))) : null, deadUrls ? 'iss_dead_do' : 'iss_dead_pending', 'rep_iom'],
      ['iss_rev', ch.added ? inc.filter((d) => [...(ch.added || []), ...(ch.revised || [])].includes(d.id)) : null, 'iss_rev_do', 'rep_us'],
    ];
    rows.forEach(([k, rs, doK, who, file]) => { const tr = document.createElement('tr');
      const c0 = td(tr, H.t(k)); if (file) { const a = document.createElement('a'); a.href = file; a.textContent = ' (CSV)'; c0.append(a); }
      td(tr, rs ? H.nf(rs.length) : '–', 'n'); td(tr, rs ? H.nf(sum(rs)) : '–', 'n'); td(tr, H.t(doK)); td(tr, H.t(who)); tb.append(tr); });
  }

  // ------------------------------------------------------------ tabs
  const ALIAS = { explore: 'overview', analysis: 'why', routes: 'where', rescue: 'after', help: 'after', responders: 'planning' };
  function showTab(k, push) {
    k = ALIAS[k] || k;
    const fb = $('#fbar'); if (fb) fb.hidden = !['overview', 'where', 'why'].includes(k);
    document.querySelectorAll('#tabs button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === k)));
    document.querySelectorAll('.panel').forEach((p) => { p.hidden = p.id !== 'tab-' + k; });
    if (push && location.hash !== '#' + k) history.replaceState(null, '', '#' + k);
    renderAll();
  }
  function openHash() {
    const h = location.hash.slice(1); if (!h) return;
    const tab = document.getElementById('tab-' + (ALIAS[h] || h)), sec = !tab && document.getElementById(h), p = sec && sec.closest('.panel');
    if (tab) showTab(h); else if (p) { showTab(p.id.slice(4)); sec.scrollIntoView(); }
  }

  // ------------------------------------------------------------ wiring
  function renderAll() {
    computeVars(); H.applyI18n();
    document.querySelectorAll('[data-legend]').forEach(H.legend);
    document.querySelectorAll('.chip[data-route] .sw').forEach((s) => (s.style.background = H.col(s.parentElement.dataset.route)));
    const years = [...new Set(D.inc.map((d) => d.year))].sort();
    ['#yfrom', '#yto'].forEach((id) => { const s = $(id); s.replaceChildren(...years.map((yy) => new Option(String(yy), String(yy)))); });
    [evidence, helpChain, renderNgos, renderLaw, renderPeople, renderRescue, () => H.markDown(document.body, D.srcSt), tableIssues, tableGaps, chartWeather, chartSize, chartInvisible, chartOrigin, chartQuality, tableOutlook, tableEstimates, tableDeadliest, redrawExplorer, () => window.HW && HW.render(), () => window.HM && HM.render(D, (document.querySelector('#tabs [aria-selected=true]') || {}).dataset?.tab)].forEach((f) => { try { f(); } catch (e) { console.error(f.name, e); } });
  }

  function wire() {
    document.querySelectorAll('.chip[data-route]').forEach((b) => b.addEventListener('click', () => { const r = b.dataset.route; S.routes.has(r) ? S.routes.delete(r) : S.routes.add(r); refilter(); }));
    document.querySelectorAll('.chip[data-mode]').forEach((b) => b.addEventListener('click', () => { S.mode = b.dataset.mode; redrawExplorer(); }));
    $('#routesbtn').addEventListener('click', () => { S.routesLayer = !S.routesLayer; redrawExplorer(); });
    $('#hotperiod').addEventListener('change', (e) => { S.hot = e.target.value; drawMap(); });
    $('#yfrom').addEventListener('change', (e) => { S.from = e.target.value + '-01-01'; if (S.to < S.from) S.to = e.target.value + '-12-31'; refilter(); });
    $('#yto').addEventListener('change', (e) => { S.to = e.target.value + '-12-31'; if (S.from > S.to) S.from = e.target.value + '-01-01'; refilter(); });
    $('#freset').addEventListener('click', () => { S.zoom = null; applyView({}); });
    $('#lang').addEventListener('change', async (e) => {
      // each language has its own address (hopeatlas.info/it ...), which search engines and shared links use
      const L = e.target.value, here = document.documentElement.dataset.lang || 'en';
      if (L !== here && /(^|\/)(index|it|fr|es|ar)?(\.html)?$/.test(location.pathname) && H.ownSite) {
        try { localStorage.setItem('hope-lang', L); } catch (x) { /* */ }
        location.href = (L === 'en' ? './' : L + '.html') + location.hash; return;
      }
      await H.setLang(L); renderAll();
    });
    document.querySelectorAll('#tabs button').forEach((b) => b.addEventListener('click', () => showTab(b.dataset.tab, true)));
    $('#tabs').addEventListener('keydown', (e) => { const bs = [...document.querySelectorAll('#tabs button')], i = bs.indexOf(document.activeElement); if (i < 0) return;
      const j = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : -1; if (j < 0 || j >= bs.length) return; bs[j].focus(); showTab(bs[j].dataset.tab, true); });
    document.querySelectorAll('.showmap').forEach((b) => b.addEventListener('click', () => { const sec = b.closest('section'); let v = {}; try { v = JSON.parse(sec.dataset.view || '{}'); } catch (e) { /* */ } showTab('overview', true); applyView(v); scrollTo({ top: $('#tabs').offsetTop, behavior: 'smooth' }); }));
    addEventListener('hashchange', () => openHash());
    let rt; addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(renderAll, 200); });
  }

  async function main() {
    const lang = H.initialLang(); $('#lang').value = lang; await H.setLang(lang); H.langNav(); H.suggestLang(); H.watchTr();
    const [inc, cross, est, land, hot, out] = await Promise.all([
      H.loadJSON('data/incidents.json'), H.loadJSON('data/crossings.json'), H.loadJSON('data/estimates.json'), H.loadJSON('data/land.json'),
      H.loadJSON('data/hotspots.json').catch(() => null), H.loadJSON('data/outlook.json').catch(() => null)]);
    D = { inc: inc.rows, cross: cross.rows, est: est.rows, land, hot, out, links: null };
    // when the IOM file was last downloaded (incidents.json meta), shown next to the latest incident date
    D.checked = ((inc.meta || []).find((m) => m.label === 'Downloaded') || {}).value || '';
    // the sea-state layer only works with a recent forecast: grey the button out otherwise
    const fresh = out && out.rows && out.rows.length && (Date.now() - Date.parse(out.issued)) < 3 * 864e5;
    if (!fresh) { D.out = null; const b = $('[data-mode="seastate"]'); if (b) { b.disabled = true; b.title = H.t('out_none'); b.setAttribute('aria-disabled', 'true'); } }
    H.loadJSON('data/link_status.json').then((l) => { D.links = l; tableDeadliest(); tableIssues(); }).catch(() => {});
    H.loadJSON('data/weather_summary.json').then((x) => { D.wx = x; chartWeather(); }).catch(() => {});
    H.loadJSON('data/law_actors.json').then((l) => { D.law = l; renderLaw(); }).catch(() => {});
    H.loadJSON('data/imagery.json').then((x) => { D.img = {}; (x.entries || []).forEach((e) => { (D.img[e.incident_id] = D.img[e.incident_id] || []).push(e); }); }).catch(() => {});
    H.loadJSON('data/timelines.json').then((x) => { D.tl = {}; (x.entries || []).forEach((e) => { D.tl[e.incident_id] = e; }); tableGaps(); evidence(); }).catch(() => {});
    H.loadJSON('data/nearby_ships.json').then((x) => { D.near = x.incidents || {}; }).catch(() => {});
    H.loadJSON('data/dossier_fields.json').then((x) => { D.dosF = x; tableGaps(); }).catch(() => {});
    H.loadJSON('data/departures.json').then((x) => { D.dep = x.incidents || {}; window.HW && HW.render(); }).catch(() => {});
    H.loadJSON('data/countries.json').then((x) => { D.countries = x; renderPeople(); }).catch(() => {});
    H.loadJSON('data/source_status.json').then((x) => { D.srcSt = x; H.markDown(document.body, x); }).catch(() => {});
    H.loadJSON('data/response.json').then((x) => { D.resp = x; renderRescue(); }).catch(() => {});
    H.loadJSON('data/patterns.json').then((x) => { D.pat = x; window.HM && HM.render(D, 'planning'); window.HW && HW.render(); }).catch(() => {});
    H.loadJSON('data/ngos.json').then((x) => { D.ngo = x; renderNgos(); }).catch(() => {});
    H.loadJSON('data/help_chain.json').then((x) => { D.hc = x; helpChain(); }).catch(() => {});
    Promise.all([H.loadJSON('data/satcrops.json').catch(() => null), H.loadJSON('data/investigations.json').catch(() => null)]).then(([s, i]) => { D.satc = s; D.inv = i; evidence(); });
    H.loadJSON('data/context.json').then((x) => { D.ctx = x; window.HM && HM.render(D, 'planning'); }).catch(() => {});
    H.loadJSON('data/changes.json').then((c) => { D.changes = c; tableIssues(); }).catch(() => {});
    window.HA = { S, D, filtered, refilter, qmax };
    renderAll(); wire(); openHash();
  }
  main().catch((e) => { console.error(e); const p = document.createElement('p'); p.className = 'warn'; p.textContent = 'The data could not be loaded: ' + e.message; document.body.prepend(p); });
})();
