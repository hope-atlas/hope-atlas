/* HOPE Atlas: the "Where and when" section. One map, one timeline and one corridor ranking, each with a few views.
   Everything follows the shared filter bar (routes, years, corridor, month, size, source quality) kept in app.js (window.HA);
   clicking a year, a month or a corridor here sets that filter for the whole site. */
(function () {
  'use strict';
  const $ = (s) => document.querySelector(s);
  const SEASONS = [['mp_s_win', [12, 1, 2]], ['mp_s_spr', [3, 4, 5]], ['mp_s_sum', [6, 7, 8]], ['mp_s_aut', [9, 10, 11]]];
  const MAPS = [
    ['seasons', 'wv_seasons', 'mp_seasons_p'], ['years', 'wv_years', 'mp_years_p'], ['missing', 'wv_missing', 'mp_missing_p'],
    ['quality', 'wv_quality', 'mp_quality_p'], ['flows', 'wv_flows', 'mp_flows_p'], ['drift', 'wv_drift', 'mp_drift_p']];
  const TIMES = [['years', 'wt_years', 'wt_years_d'], ['months', 'wt_months', 'wt_months_d'], ['events', 'wt_events', 'ev_p']];
  let mapView = 'seasons', timeView = 'years', corrAll = false;
  const sum = (rows) => d3.sum(rows, (d) => d.total);
  const lastDate = () => d3.max(HA.D.inc, (d) => d.date);
  const fullTime = () => HA.S.from <= '2014-01-01' && HA.S.to >= lastDate();
  const sub = (rows) => Object.assign({}, HA.D, { inc: rows });

  function chips(box, list, cur, set) {
    box.replaceChildren(...list.map(([k, label]) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'chip'; b.textContent = H.t(label);
      b.setAttribute('aria-pressed', String(k === cur)); b.addEventListener('click', () => set(k)); return b; }));
  }
  const say = (el, key, vars) => { el.textContent = key ? H.t(key, vars) : ''; };

  // ------------------------------------------------------------ the map
  function drawMap() {
    const box = $('#w-map'); if (!box) return;
    chips($('#w-views'), MAPS, mapView, (k) => { mapView = k; drawMap(); });
    const v = MAPS.find((m) => m[0] === mapView); say($('#w-desc'), v[2]);
    const rows = mapView === 'seasons' ? HA.filtered('month') : HA.filtered(), D = sub(rows), V = sum(rows), ans = $('#w-place-ans');
    box.replaceChildren(); const inner = document.createElement('div'); box.append(inner);
    if (!rows.length) { say(ans, 'w_none'); return; }
    if (mapView === 'seasons') {
      inner.className = 'minigrid four'; HM.maps.seasons(D, inner);
      const full = rows.filter((d) => d.year <= 2025), s = SEASONS.map(([k, ms]) => [k, sum(full.filter((d) => ms.includes(d.month)))]).sort((a, b) => b[1] - a[1]);
      say(ans, 'wa_seasons', { s: H.t(s[0][0]), p: H.pct(s[0][1] / Math.max(1, sum(full))) });
    } else if (mapView === 'years') {
      inner.className = 'minigrid'; HM.maps.years(D, inner);
      const y = d3.greatest(d3.rollups(rows, sum, (d) => d.year), (d) => d[1]); say(ans, 'wa_years', { y: String(y[0]), n: H.nf(y[1]) });
    } else if (mapView === 'missing') {
      HM.maps.neverFound(D, inner); say(ans, 'wa_missing', { p: H.pct(d3.sum(rows, (d) => d.missing || 0) / V) });
    } else if (mapView === 'quality') {
      HM.maps.quality(D, inner); say(ans, 'wa_quality', { p: H.pct(sum(rows.filter((d) => HA.qmax(d.quality) <= 2)) / V) });
    } else if (mapView === 'flows') {
      if (!HA.D.dep) return; HM.maps.flows(D, inner);
      const ids = new Set(rows.map((d) => d.id)), dep = Object.entries(HA.D.dep).filter(([id]) => ids.has(id));
      const top = d3.greatest(d3.rollups(dep, (v) => v.length, ([, p]) => p.place || p.country), (d) => d[1]);
      say(ans, top ? 'wa_flows' : 'w_none', { n: H.nf(dep.length), N: H.nf(rows.length), k: top ? top[0] : '' });
    } else if (mapView === 'drift') {
      HM.maps.drift(D, inner); say(ans, 'wa_drift');
    }
  }

  // ------------------------------------------------------------ the timeline
  function frame(el, Hh) { el.replaceChildren(); const W = Math.max(280, el.clientWidth - 2); return { svg: d3.select(el).append('svg').attr('width', W).attr('height', Hh), W }; }
  function stacked(el, keys, rowsBy, label, sel, onClick, fmtKey) {
    const routes = H.ROUTES.filter((r) => HA.S.routes.has(r)), wide = keys.map((k) => { const o = { k }; routes.forEach((r) => (o[r] = sum(rowsBy(k).filter((d) => d.route === r)))); return o; });
    const { svg, W } = frame(el, 260), m = { t: 10, r: 8, b: 26, l: 48 }, Hh = 260;
    svg.attr('role', 'img').attr('aria-label', label);
    const x = d3.scaleBand().domain(keys).range([m.l, W - m.r]).padding(0.18), st = d3.stack().keys(routes)(wide);
    const y = d3.scaleLinear().domain([0, d3.max(wide, (d) => d3.sum(routes, (r) => d[r])) || 1]).nice().range([Hh - m.b, m.t]);
    svg.append('g').attr('class', 'grid').attr('transform', `translate(${m.l},0)`).call(d3.axisLeft(y).ticks(5).tickSize(-(W - m.l - m.r)).tickFormat('')).call((g) => g.select('.domain').remove());
    svg.append('g').attr('class', 'axis').attr('transform', `translate(${m.l},0)`).call(d3.axisLeft(y).ticks(5).tickFormat((v) => H.nf(v))).call((g) => g.select('.domain').remove());
    svg.append('g').attr('class', 'axis').attr('transform', `translate(0,${Hh - m.b})`).call(d3.axisBottom(x).tickValues(keys.filter((d, i) => W > 560 || i % 2 === 0)).tickFormat((k) => fmtKey(k, W)));
    const any = keys.some(sel), tt = H.tip(el);
    st.forEach((s) => svg.append('g').selectAll('rect').data(s).join('rect').attr('x', (d) => x(d.data.k)).attr('width', x.bandwidth()).attr('y', (d) => y(d[1])).attr('height', (d) => y(d[0]) - y(d[1]))
      .style('fill', H.col(s.key)).style('opacity', (d) => (!any || sel(d.data.k) ? 1 : 0.3)));
    // one wide invisible target per column, so the whole column is easy to hit and to press
    svg.append('g').selectAll('rect').data(wide).join('rect').attr('x', (d) => x(d.k) - (x.step() * x.paddingInner()) / 2).attr('width', x.step()).attr('y', m.t).attr('height', Hh - m.b - m.t)
      .style('fill', 'transparent').style('cursor', 'pointer').attr('tabindex', 0).attr('role', 'button').attr('aria-label', (d) => `${fmtKey(d.k, 999)}: ${H.nf(d3.sum(routes, (r) => d[r]))}`)
      .on('click', (ev, d) => onClick(d.k)).on('keydown', (ev, d) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); onClick(d.k); } })
      .on('pointerenter pointermove', (ev, d) => { const [px, py] = d3.pointer(ev, el); tt.replaceChildren(); H.line(tt, fmtKey(d.k, 999)).style.fontWeight = '600'; routes.forEach((r) => H.line(tt, `${H.t(r)}: ${H.nf(d[r])}`)); H.line(tt, H.t('w_click'), 'm'); H.place(el, tt, px, py); })
      .on('pointerleave', () => { tt.hidden = true; });
    H.dataTable(el, label, ['', ...routes.map((r) => H.t(r)), H.t('total')], wide.map((o) => [fmtKey(o.k, 999), ...routes.map((r) => H.nf(o[r])), H.nf(d3.sum(routes, (r) => o[r]))]));
    return wide.map((o) => ({ k: o.k, v: d3.sum(routes, (r) => o[r]) }));
  }
  function drawTime() {
    const el = $('#w-chart'); if (!el) return;
    chips($('#w-tviews'), TIMES, timeView, (k) => { timeView = k; drawTime(); });
    say($('#w-tdesc'), TIMES.find((t) => t[0] === timeView)[2]);
    const ans = $('#w-time-ans'), list = $('#w-evlist'); list.replaceChildren(); list.hidden = timeView !== 'events';
    const S = HA.S;
    if (timeView === 'years') {
      const rows = HA.filtered('time'), years = [...new Set(HA.D.inc.map((d) => d.year))].sort();
      const one = !fullTime() && S.from.slice(0, 4) === S.to.slice(0, 4);
      const tot = stacked(el, years, (y) => rows.filter((d) => d.year === y), H.t('wt_years'), (y) => !fullTime() && String(y) >= S.from.slice(0, 4) && String(y) <= S.to.slice(0, 4),
        (y) => { if (one && S.from.slice(0, 4) === String(y)) { S.from = '2014-01-01'; S.to = lastDate(); } else { S.from = y + '-01-01'; S.to = y + '-12-31'; } HA.refilter(); }, (y) => String(y));
      const top = d3.greatest(tot, (d) => d.v); say(ans, top && top.v ? 'wa_years' : 'w_none', top ? { y: String(top.k), n: H.nf(top.v) } : {});
    } else if (timeView === 'months') {
      const rows = HA.filtered('month').filter((d) => d.year <= 2025);
      const tot = stacked(el, d3.range(1, 13), (mo) => rows.filter((d) => d.month === mo), H.t('wt_months'), (mo) => S.month === mo,
        (mo) => { S.month = S.month === mo ? null : mo; HA.refilter(); }, (mo, W) => (W > 560 ? H.month(mo) : W === 999 ? H.month(mo, 'long') : H.month(mo, 'narrow')));
      const s = tot.slice().sort((a, b) => b.v - a.v);
      say(ans, s[0] && s[0].v ? 'wa_months' : 'w_none', s[0] ? { m: H.month(s[0].k, 'long'), q: H.month(s[s.length - 1].k, 'long') } : {});
    } else {
      if (!HA.D.pat) return; HM.events(sub(HA.filtered()), el, list); say(ans, 'wa_events', { n: HA.D.pat.events.length });
    }
  }

  // ------------------------------------------------------------ corridors
  function drawCorr() {
    const el = $('#w-corrbars'); if (!el) return; el.replaceChildren();
    const rows = HA.filtered('corridor'), V = sum(rows), S = HA.S;
    const all = d3.rollups(rows, (v) => ({ v: sum(v), n: v.length, miss: d3.sum(v, (d) => d.missing || 0), max: d3.max(v, (d) => d.total), route: v[0].route }), (d) => d.corridor)
      .map(([c, o]) => ({ c, ...o })).sort((a, b) => b.v - a.v);
    if (!all.length) { say($('#w-corr-ans'), 'w_none'); return; }
    const cur = S.corridor && all.find((o) => o.c === S.corridor);
    if (cur) say($('#w-corr-ans'), 'wa_corr_sel', { c: H.tc(cur.c), n: H.nf(cur.v), p: H.pct(cur.v / V), m: H.pct(cur.miss / Math.max(1, cur.v)) });
    else say($('#w-corr-ans'), 'wa_corr', { c: H.tc(all[0].c), p: H.pct(all[0].v / V) });
    const show = corrAll ? all : all.slice(0, 8), max = all[0].v, list = document.createElement('div'); list.className = 'cbars';
    show.forEach((o) => {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'cbar'; b.setAttribute('aria-pressed', String(S.corridor === o.c));
      const name = document.createElement('span'); name.className = 'cn'; name.textContent = H.tc(o.c);
      const track = document.createElement('span'); track.className = 'ct';
      const fill = document.createElement('span'); fill.className = 'cf'; fill.style.width = (100 * o.v) / max + '%'; fill.style.background = `color-mix(in srgb, ${H.col(o.route)} 38%, transparent)`;
      const miss = document.createElement('span'); miss.className = 'cm'; miss.style.width = (100 * o.miss) / Math.max(1, o.v) + '%'; miss.style.background = H.col(o.route); fill.append(miss); track.append(fill);
      const val = document.createElement('span'); val.className = 'cv'; val.textContent = `${H.nf(o.v)} · ${H.t('wc_never', { p: H.pct(o.miss / Math.max(1, o.v)) })}`;
      b.append(name, track, val); b.addEventListener('click', () => { S.corridor = S.corridor === o.c ? null : o.c; HA.refilter(); }); list.append(b);
    });
    el.append(list);
    const key = document.createElement('p'); key.className = 'm'; key.textContent = H.t('wc_key'); el.append(key);
    if (all.length > 8) { const t = document.createElement('button'); t.type = 'button'; t.className = 'chip'; t.textContent = H.t(corrAll ? 'wc_less' : 'wc_all', { n: all.length }); t.addEventListener('click', () => { corrAll = !corrAll; drawCorr(); }); el.append(t); }
    H.dataTable(el, H.t('wq_corr'), [H.t('th_corridor'), H.t('sel_incidents'), H.t('dead_missing'), H.t('missing'), H.t('sel_largest')], all.map((o) => [H.tc(o.c), H.nf(o.n), H.nf(o.v), H.pct(o.miss / Math.max(1, o.v)), H.nf(o.max)]));
  }

  window.HW = { render() { if (!window.HA || !HA.D || !HA.D.inc || !$('#tab-where') || $('#tab-where').hidden) return; [drawMap, drawTime, drawCorr].forEach((f) => { try { f(); } catch (e) { console.error(f.name, e); } }); } };
})();
