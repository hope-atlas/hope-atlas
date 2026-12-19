/* HOPE Atlas public site. Data: data/*.json produced by the open pipeline. */
(function () {
  const VERSION = '1.0';
  const S = { from: '2014-01-01', to: '2099-12-31', routes: new Set(H.ROUTES), min: 1, q: 'all', mode: 'dots', routesLayer: false, hot: 'all', links: false, focus: null, zoom: null };
  let D = null; // loaded data
  const qmax = (q) => Math.max(...String(q).split(',').map(Number).filter((n) => !isNaN(n)));
  const filtered = () => D.inc.filter((r) => S.routes.has(r.route) && r.date >= S.from && r.date <= S.to && r.total >= S.min && (S.q === 'all' || (S.q === 'high' ? qmax(r.quality) >= 4 : qmax(r.quality) <= 3)));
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
      last_date: H.date(lastDate, { month: 'long' }), last_year: lastDate.slice(0, 4), version: VERSION, year: lastDate.slice(0, 4),
    };
    S.to = lastDate;
  }

  // ------------------------------------------------------------ explorer
  function syncControls() {
    document.querySelectorAll('.chip[data-route]').forEach((b) => b.setAttribute('aria-pressed', S.routes.has(b.dataset.route)));
    document.querySelectorAll('.chip[data-mode]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.mode === S.mode));
    $('#routesbtn').setAttribute('aria-pressed', S.routesLayer);
    $('#fsize').value = String(S.min); $('#fq').value = S.q; $('#hotperiod').value = S.hot; $('#hotperiod').hidden = S.mode !== 'hotspots';
    $('#yfrom').value = S.from.slice(0, 4); $('#yto').value = S.to.slice(0, 4);
  }
  function redrawExplorer() { syncControls(); drawSelection(); drawMap(); drawTimeline(); }
  function applyView(v) {
    const last = d3.max(D.inc, (d) => d.date);
    Object.assign(S, { from: '2014-01-01', to: last, routes: new Set(H.ROUTES), min: 1, q: 'all', mode: 'dots', routesLayer: false, focus: null }, v || {});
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
    const u = H.safeUrl(r.url);
    tt.classList.remove('pin');
    if (u && S.links) {
      if (pin) { const a = document.createElement('a'); a.href = u; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.textContent = H.t('open_source'); tt.append(a); tt.classList.add('pin'); }
      else H.line(tt, H.t('click_for_link'), 'm');
    }
    H.place(el, tt, x, y);
  }

  function drawMap() {
    const el = $('#map');
    const m = H.mapBase(el, D.land, { label: H.t('map_aria') });
    const rows = filtered().filter((r) => !r.coord_flag && r.lat != null).sort((a, b) => b.total - a.total);
    const tt = H.tip(el), cg = m.zg.append('g');
    m.svg.on('click', () => { tt.hidden = true; tt.classList.remove('pin'); });
    let circles = null;
    const maxT = d3.max(D.inc, (r) => r.total) || 1, rs = d3.scaleSqrt().domain([0, maxT]).range([1.3, Math.max(14, m.W / 34)]);
    if (S.mode === 'dots') {
      circles = cg.selectAll('circle').data(rows).join('circle').attr('cx', (r) => m.proj([r.lon, r.lat])[0]).attr('cy', (r) => m.proj([r.lon, r.lat])[1]).attr('r', (r) => rs(r.total))
        .style('fill', (r) => H.col(r.route)).style('fill-opacity', 0.45).style('stroke', (r) => H.col(r.route)).style('stroke-width', 0.6).style('vector-effect', 'non-scaling-stroke').style('cursor', 'pointer')
        .on('pointerenter pointermove', function (ev, r) { d3.select(this).style('fill-opacity', 0.9); showIncident(el, tt, ev, r, false); })
        .on('click', function (ev, r) { ev.stopPropagation(); showIncident(el, tt, ev, r, true); })
        .on('pointerleave', function () { d3.select(this).style('fill-opacity', 0.45); if (!tt.classList.contains('pin')) tt.hidden = true; });
    } else if (S.mode === 'density') {
      const R = Math.max(7, m.W / 55), dx = R * Math.sqrt(3), dy = R * 1.5, bins = new Map();
      rows.forEach((r) => { const [px, py] = m.proj([r.lon, r.lat]); const row = Math.round(py / dy), col = Math.round((px - (row & 1 ? dx / 2 : 0)) / dx); const k = row + '_' + col;
        let b = bins.get(k); if (!b) { b = { cx: col * dx + (row & 1 ? dx / 2 : 0), cy: row * dy, v: 0, n: 0 }; bins.set(k, b); } b.v += r.total; b.n++; });
      const bl = [...bins.values()], vmax = d3.max(bl, (b) => b.v) || 1;
      const hex = (cx, cy) => 'M' + d3.range(6).map((i) => { const a = (Math.PI / 180) * (60 * i - 30); return [cx + R * Math.cos(a), cy + R * Math.sin(a)].join(','); }).join('L') + 'Z';
      cg.selectAll('path').data(bl).join('path').attr('d', (b) => hex(b.cx, b.cy)).style('fill', 'var(--accent)').style('fill-opacity', (b) => 0.12 + 0.83 * Math.sqrt(b.v / vmax)).style('stroke', 'var(--bg)').style('stroke-width', 0.5)
        .on('pointerenter pointermove', (ev, b) => { const [x, y] = d3.pointer(ev, el); tt.replaceChildren(); H.line(tt, H.nf(b.v) + ' ' + H.t('dead_missing')).style.fontWeight = '600'; H.line(tt, H.t('incidents_in_cell', { n: H.nf(b.n) }), 'm'); H.place(el, tt, x, y); })
        .on('pointerleave', () => { tt.hidden = true; });
      m.svg.append('text').attr('x', 10).attr('y', m.H - 10).text(H.t('density_label'));
    } else if (S.mode === 'hotspots') {
      const cells = (D.hot && D.hot.periods[S.hot] && D.hot.periods[S.hot].cells) || [];
      const op = { 90: 0.35, 95: 0.6, 99: 0.9 };
      cg.selectAll('path').data(cells).join('path').attr('d', (c) => 'M' + c.hex.map((p) => m.proj(p).join(',')).join('L') + 'Z')
        .style('fill', 'var(--bad)').style('fill-opacity', (c) => op[c.confidence]).style('stroke', 'var(--bg)').style('stroke-width', 0.4)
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
    if (S.routesLayer) H.drawCorridors(m, S.routes);
    const z = H.zoomable(m, S, (k) => { if (circles) circles.attr('r', (r) => rs(r.total) / Math.sqrt(k)); });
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
    const W = Math.max(280, el.clientWidth), Ht = 84, mg = { t: 4, r: 18, b: 18, l: 18 };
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
      S.focus = null; redrawExplorer();
    });
    const bg = svg.append('g').call(brush);
    if (S.from > '2014-01-01' || S.to < d3.max(D.inc, (d) => d.date)) bg.call(brush.move, [x(new Date(S.from)), x(d3.utcDay.offset(new Date(S.to), 1))]);
    bg.selectAll('.selection').style('fill', 'var(--fg)').style('fill-opacity', 0.08).style('stroke', 'var(--muted)');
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
    const Hh = Math.max(150, rows.length * 28 + 20), { svg, W } = frame(el, Hh), m = { t: 6, r: 64, b: 6, l: Math.min(200, W * 0.4) };
    svg.attr('role', 'img').attr('aria-label', aria);
    const y = d3.scaleBand().domain(rows.map(label)).range([m.t, Hh - m.b]).padding(0.25), x = d3.scaleLinear().domain([0, d3.max(rows, val) || 1]).range([m.l, W - m.r]);
    svg.append('g').attr('class', 'axis').attr('transform', `translate(${m.l},0)`).call(d3.axisLeft(y)).call((g) => g.select('.domain').remove());
    const g = svg.append('g').selectAll('g').data(rows).join('g');
    g.append('rect').attr('x', m.l).attr('y', (d) => y(label(d))).attr('height', y.bandwidth()).attr('width', (d) => Math.max(1, x(val(d)) - m.l)).style('fill', color);
    g.append('text').attr('x', (d) => x(val(d)) + 4).attr('y', (d) => y(label(d)) + y.bandwidth() / 2 + 4).style('fill', 'var(--fg)').text((d) => fmt(d));
  }
  function chartSize() {
    const V = d3.sum(D.inc, (d) => d.total), N = D.inc.length;
    const bands = [['1', 1, 1], ['2–5', 2, 5], ['6–20', 6, 20], ['21–99', 21, 99], ['100+', 100, 1e9]].map(([b, lo, hi]) => { const s = D.inc.filter((d) => d.total >= lo && d.total <= hi); return { b, i: s.length / N, v: d3.sum(s, (d) => d.total) / V }; });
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
  }
  function chartInvisible() {
    const rows = H.ROUTES.map((r) => { const s = D.inc.filter((d) => d.route === r), dd = d3.sum(s, (d) => d.dead || 0), mm = d3.sum(s, (d) => d.missing || 0); return { r, share: mm / (dd + mm) }; });
    const el = $('#chart-invisible'), Hh = 170, { svg, W } = frame(el, Hh), m = { t: 26, r: 16, b: 6, l: 90 };
    svg.attr('role', 'img').attr('aria-label', H.t('ch8_h'));
    const y = d3.scaleBand().domain(H.ROUTES).range([m.t, Hh - m.b]).padding(0.3), x = d3.scaleLinear().domain([0, 1]).range([m.l, W - m.r]);
    svg.append('text').attr('x', m.l).attr('y', 14).text('■ ' + H.t('recovered')).style('fill', 'var(--muted)');
    svg.append('text').attr('x', m.l + Math.min(170, W / 3)).attr('y', 14).text('■ ' + H.t('missing')).style('fill', 'var(--accent)');
    svg.append('g').attr('class', 'axis').attr('transform', `translate(${m.l},0)`).call(d3.axisLeft(y).tickFormat((r) => H.t(r))).call((g) => g.select('.domain').remove());
    const g = svg.append('g').selectAll('g').data(rows).join('g');
    g.append('rect').attr('x', m.l).attr('y', (d) => y(d.r)).attr('height', y.bandwidth()).attr('width', (d) => x(1 - d.share) - m.l).style('fill', 'var(--muted-bar)');
    g.append('rect').attr('x', (d) => x(1 - d.share)).attr('y', (d) => y(d.r)).attr('height', y.bandwidth()).attr('width', (d) => x(1) - x(1 - d.share)).style('fill', 'var(--accent)');
    g.append('text').attr('x', W - m.r - 6).attr('y', (d) => y(d.r) + y.bandwidth() / 2 + 4).attr('text-anchor', 'end').style('fill', '#fff').style('font-weight', 600).text((d) => H.pct(d.share) + ' ' + H.t('missing'));
  }
  function chartOrigin() {
    const rows = d3.rollups(D.inc, (v) => v.length, (d) => (String(d.origin || 'Unknown').includes(',') ? 'Mixed' : d.origin || 'Unknown')).map(([k, n]) => ({ k, n })).sort((a, b) => b.n - a.n);
    hbars($('#chart-origin'), rows, (d) => d.k, (d) => d.n, (d) => H.nf(d.n), 'var(--accent)', H.t('ch9_note'));
  }
  function chartQuality() {
    const V = d3.sum(D.inc, (d) => d.total);
    const rows = [5, 4, 3, 2, 1].map((q) => ({ q, v: d3.sum(D.inc.filter((d) => qmax(d.quality) === q), (d) => d.total) / V, n: D.inc.filter((d) => qmax(d.quality) === q).length }));
    hbars($('#chart-quality'), rows, (d) => H.t('q' + d.q), (d) => d.v, (d) => H.pct(d.v) + ' · ' + H.nf(d.n), 'var(--accent)', H.t('ch12_h'));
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
      const go = () => { Object.assign(S, { routes: new Set(H.ROUTES), min: 1, q: 'all', from: '2014-01-01', to: d3.max(D.inc, (d) => d.date), mode: 'dots', focus: r.id }); redrawExplorer(); if (innerWidth < 900) $('#map').scrollIntoView({ block: 'center' }); };
      tr.addEventListener('click', (ev) => { if (ev.target.tagName !== 'A') go(); }); tr.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') go(); });
      td(tr, H.date(r.date)); td(tr, H.t(r.route)); td(tr, r.location || r.country || ''); td(tr, H.nf(r.total), 'n'); td(tr, r.survivors != null ? H.nf(r.survivors) : '–', 'n');
      const c = td(tr, ''), u = H.safeUrl(r.url); if (u && S.links) { const a = document.createElement('a'); a.href = u; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.textContent = H.t('report'); c.append(a); } else c.textContent = u ? H.t('hidden') : '–';
      tb.append(tr); });
  }

  // ------------------------------------------------------------ wiring
  function renderAll() {
    computeVars(); H.applyI18n();
    document.querySelectorAll('[data-legend]').forEach(H.legend);
    document.querySelectorAll('.chip[data-route] .sw').forEach((s) => (s.style.background = H.col(s.parentElement.dataset.route)));
    const years = [...new Set(D.inc.map((d) => d.year))].sort();
    ['#yfrom', '#yto'].forEach((id) => { const s = $(id); s.replaceChildren(...years.map((yy) => new Option(String(yy), String(yy)))); });
    [chartYears, chartRisk, chartSeason, chartSize, chartInvisible, chartOrigin, chartQuality, chartCorridorYears, chartCalendar, tableCorridors, tableOutlook, tableEstimates, tableDeadliest, redrawExplorer].forEach((f) => { try { f(); } catch (e) { console.error(f.name, e); } });
  }

  function wire() {
    document.querySelectorAll('.chip[data-route]').forEach((b) => b.addEventListener('click', () => { const r = b.dataset.route; S.routes.has(r) ? S.routes.delete(r) : S.routes.add(r); redrawExplorer(); }));
    document.querySelectorAll('.chip[data-mode]').forEach((b) => b.addEventListener('click', () => { S.mode = b.dataset.mode; redrawExplorer(); }));
    $('#routesbtn').addEventListener('click', () => { S.routesLayer = !S.routesLayer; redrawExplorer(); });
    $('#hotperiod').addEventListener('change', (e) => { S.hot = e.target.value; drawMap(); });
    $('#fsize').addEventListener('change', (e) => { S.min = +e.target.value; redrawExplorer(); });
    $('#fq').addEventListener('change', (e) => { S.q = e.target.value; redrawExplorer(); });
    $('#yfrom').addEventListener('change', (e) => { S.from = e.target.value + '-01-01'; if (S.to < S.from) S.to = e.target.value + '-12-31'; redrawExplorer(); });
    $('#yto').addEventListener('change', (e) => { S.to = e.target.value + '-12-31'; if (S.from > S.to) S.from = e.target.value + '-01-01'; redrawExplorer(); });
    $('#freset').addEventListener('click', () => { S.zoom = null; applyView({}); });
    $('#showlinks').addEventListener('change', (e) => { S.links = e.target.checked; tableDeadliest(); drawMap(); });
    $('#lang').addEventListener('change', async (e) => { await H.setLang(e.target.value); renderAll(); });
    const steps = [...document.querySelectorAll('.step')]; let current = null;
    if (typeof IntersectionObserver === 'function') {
      const io = new IntersectionObserver((ents) => { const vis = ents.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (!vis.length || vis[0].target === current) return; current = vis[0].target; steps.forEach((s) => s.classList.toggle('active', s === current));
        let v = {}; try { v = JSON.parse(current.dataset.view || '{}'); } catch (e) { /* */ } applyView(v); history.replaceState(null, '', '#' + current.id); }, { rootMargin: '-35% 0px -55% 0px' });
      steps.forEach((s) => io.observe(s));
    }
    let rt; addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(renderAll, 200); });
  }

  async function main() {
    const lang = H.initialLang(); $('#lang').value = lang; await H.setLang(lang);
    const [inc, cross, est, land, hot, out] = await Promise.all([
      H.loadJSON('data/incidents.json'), H.loadJSON('data/crossings.json'), H.loadJSON('data/estimates.json'), H.loadJSON('data/land.json'),
      H.loadJSON('data/hotspots.json').catch(() => null), H.loadJSON('data/outlook.json').catch(() => null)]);
    D = { inc: inc.rows, cross: cross.rows, est: est.rows, land, hot, out };
    renderAll(); wire();
    if (location.hash) { const t = document.querySelector(location.hash); if (t) t.scrollIntoView(); }
  }
  main().catch((e) => { console.error(e); const p = document.createElement('p'); p.className = 'warn'; p.textContent = 'The data could not be loaded: ' + e.message; document.body.prepend(p); });
})();
