/* HOPE Atlas: one incident, drilled down. incident.html?id=<IOM Main ID>
   Everything shown comes from data the site already holds: the IOM record, the incident record and
   timeline (data/timelines.json), ships nearby, licensed images, the law guide. Nothing is inferred
   except the drawn path, which is labelled as such. */
(() => {
  const $ = (s) => document.querySelector(s);
  const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
  const link = (lbl, u) => { const a = el('a', null, lbl); a.href = u; a.target = '_blank'; a.rel = 'noopener noreferrer'; return a; };
  let D = {};

  /* Common departure points, for drawing a departure marker when the record names one. */
  const PORTS = [
    ['Zuwara', 12.08, 32.93], ['Sabratha', 12.49, 32.79], ['Zawiya', 12.73, 32.76], ['Tripoli', 13.19, 32.90], ['Garabulli', 13.73, 32.77],
    ['Khoms', 14.27, 32.65], ['Misrata', 15.09, 32.38], ['Benghazi', 20.07, 32.12], ['Tobruk', 23.96, 32.08], ['Derna', 22.64, 32.77],
    ['Abu Kammash', 11.82, 33.08], ['Sfax', 10.76, 34.74], ['Mahdia', 11.06, 35.50], ['Kerkennah', 11.25, 34.70], ['Monastir', 10.83, 35.77],
    ['Bizerte', 9.87, 37.27], ['Annaba', 7.77, 36.90], ['Oran', -0.64, 35.70], ['Mostaganem', 0.09, 35.93], ['Nador', -2.93, 35.17],
    ['Tangier', -5.80, 35.78], ['Izmir', 27.14, 38.42], ['Ayvalık', 26.69, 39.32], ['Çeşme', 26.30, 38.32], ['Bodrum', 27.43, 37.03],
    ['Mersin', 34.64, 36.80], ['Tartus', 35.89, 34.89], ['Tripoli (Lebanon)', 35.83, 34.44], ['Alexandria', 29.92, 31.20], ['Damietta', 31.81, 31.42]];

  const facts = () => H.dossierFacts(D.tl, D.r, D.F, { near: D.near, img: D.img, dep: D.dep });
  const known = (f, id) => f[id] && f[id].status === 'known' ? f[id].value : null;
  const plain = (v) => (v ? String(v).split(' · IOM:')[0] : v);
  // lower-case the first letter to run on in a sentence, but never a name (days, months, places, agencies)
  const NAMES = /^(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|January|February|March|April|May|June|July|August|September|October|November|December|[A-Z]{2,}|[A-Z][a-z]+\s+[A-Z])/;
  const lc = (v) => (v && !NAMES.test(v) ? v.charAt(0).toLowerCase() + v.slice(1) : v);
  // values from the record often end with their own full stop; the sentence adds one
  const end = (v) => (v == null ? v : String(v).trim().replace(/[\s.;:,]+$/, ''));
  // a short place name: IOM's first clause, without the departure note or brackets
  const shortPlace = (r) => (r.location || '').trim().split(/\s+-\s+|\.\s/)[0].replace(/\s*\(.*$/, '').replace(/[\s.,;]+$/, '').slice(0, 90);

  function header() {
    const r = D.r;
    $('#inc-tag').textContent = H.t(r.route) + ' ' + H.t('route_suffix') + (r.corridor ? ' · ' + r.corridor : '');
    // a short place for the heading; IOM's full location text stays in the full record below
    const place = shortPlace(r);
    $('#inc-title').textContent = H.date(r.date, { month: 'long' }) + (place ? ' · ' + place : '');
    $('#inc-sub').textContent = H.t('rec_id', { id: r.id }) + ' · ' + H.t('source_quality', { q: r.quality_max || '?' }) + (r.source ? ' · ' + r.source : '');
    document.title = H.date(r.date, { month: 'long' }) + ': ' + H.nf(r.total) + ' ' + H.t('dead_missing') + (place ? ' · ' + place : '') + ' · HOPE Atlas';
    const st = $('#inc-stats'); st.replaceChildren();
    [[r.dead, 'dead'], [r.missing, 'missing'], [r.survivors, 'survivors'], [r.children, 'inc_children']].forEach(([v, k]) => {
      const d = el('div'); d.append(el('div', 'v', v == null ? '–' : H.nf(v)), el('div', 'l', H.t(k))); st.append(d); });
  }

  /* A short account built only from answers marked known, each sentence traceable to the record below. */
  function story() {
    const r = D.r, f = facts(), parts = [];
    const dep = end(plain(known(f, 'departure_place'))), when = end(lc(known(f, 'departure_time'))), boat = end(lc(known(f, 'boat')));
    if (dep || boat) parts.push(H.t('st_left', { boat: boat || H.t('st_a_boat'), dep: dep || H.t('st_unknown_place'), when: when ? ' (' + when + ')' : '' }));
    const nat = known(f, 'nationalities'); if (nat) parts.push(H.t('st_people', { v: end(nat) }));
    parts.push(H.tn('st_toll', r.total, { date: H.date(r.date, { month: 'long' }), where: lc(shortPlace(r)) || r.country || H.t('st_unknown_place') }) +
      (r.children ? ' ' + H.tn('children_among', r.children) + '.' : ''));
    const det = f.detected; if (det && det.status === 'known') parts.push(H.t('st_detected', { v: end(det.value) }));
    const call = f.distress_call; parts.push(call && call.status === 'known' ? H.t('st_call', { v: end(call.value) }) : H.t('st_call_unknown'));
    const inv = known(f, 'investigation'); if (inv) parts.push(H.t('st_inv', { v: end(inv) }));
    const pub = D.F.fields.filter((x) => x.public), k = pub.filter((x) => f[x.id] && f[x.id].status === 'known').length;
    parts.push(H.t('st_gaps', { k, n: pub.length }));
    $('#inc-story').textContent = parts.join(' ');
  }

  function map() {
    const r = D.r, box = $('#inc-map'), f = facts();
    if (r.lat == null || r.coord_flag) { box.replaceChildren(el('p', 'm', H.t('inc_noplace'))); return; }
    const depName = known(f, 'departure_place') || '';
    const port = D.dep && D.dep.place ? [D.dep.place, D.dep.lon, D.dep.lat] : PORTS.find(([n]) => depName.toLowerCase().includes(n.toLowerCase().split(' (')[0]));
    const pts = [[r.lon, r.lat]]; if (port) pts.push([port[1], port[2]]);
    const lo = d3.extent(pts, (p) => p[0]), la = d3.extent(pts, (p) => p[1]), pad = Math.max(port ? 0.8 : 2.2, (lo[1] - lo[0]) * 0.35, (la[1] - la[0]) * 0.35);
    const bbox = { type: 'Feature', geometry: { type: 'Polygon', coordinates: [[[lo[0] - pad, la[0] - pad], [lo[0] - pad, la[1] + pad], [lo[1] + pad, la[1] + pad], [lo[1] + pad, la[0] - pad], [lo[0] - pad, la[0] - pad]]] } };
    const m = H.mapBase(box, D.land, { bbox, ratio: 0.62, label: H.t('inc_map_h') });
    H.placeLabels(m).scale(1); m.zg.selectAll('.places text').style('display', null);
    const P = (p) => m.proj(p);
    // earlier incidents nearby, faint
    m.zg.append('g').selectAll('circle').data(D.around).join('circle').attr('cx', (d) => P([d.r.lon, d.r.lat])[0]).attr('cy', (d) => P([d.r.lon, d.r.lat])[1])
      .attr('r', 2.5).style('fill', 'var(--muted)').style('opacity', 0.45);
    const notes = [];
    if (port) {
      const a = P([port[1], port[2]]), b = P([r.lon, r.lat]), mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, dx = b[0] - a[0], dy = b[1] - a[1];
      m.zg.append('path').attr('d', `M${a[0]},${a[1]} Q${mx - dy * 0.12},${my + dx * 0.12} ${b[0]},${b[1]}`).style('fill', 'none').style('stroke', H.col(r.route)).style('stroke-width', 2).style('stroke-dasharray', '6 5');
      m.zg.append('circle').attr('cx', a[0]).attr('cy', a[1]).attr('r', 5).style('fill', 'var(--bg)').style('stroke', 'var(--fg)').style('stroke-width', 1.5);
      m.zg.append('text').attr('x', a[0] + 8).attr('y', a[1] - 6).text(H.t('inc_departure') + ': ' + port[0]).style('font-size', '12px').style('fill', 'var(--fg)').style('paint-order', 'stroke').style('stroke', 'var(--bg)').style('stroke-width', 3);
      notes.push(H.t('inc_path_note'));
    } else notes.push(H.t('inc_nodep'));
    const b = P([r.lon, r.lat]), vague = /unspecified/i.test(r.location || '');
    if (vague) { const k = m.proj([r.lon + 0.25, r.lat])[0] - b[0]; m.zg.append('circle').attr('cx', b[0]).attr('cy', b[1]).attr('r', k).style('fill', H.col(r.route)).style('opacity', 0.12); notes.push(H.t('inc_vague_note')); }
    m.zg.append('circle').attr('cx', b[0]).attr('cy', b[1]).attr('r', 7).style('fill', H.col(r.route)).style('stroke', 'var(--fg)').style('stroke-width', 1.5);
    m.zg.append('text').attr('x', b[0] + 10).attr('y', b[1] + 4).text(H.t('inc_here')).style('font-size', '12px').style('font-weight', 600).style('fill', 'var(--fg)').style('paint-order', 'stroke').style('stroke', 'var(--bg)').style('stroke-width', 3);
    notes.push(H.t('inc_around_note', { n: D.around.length }));
    $('#inc-map-note').textContent = notes.join(' ');
  }

  /* The rules that applied, each next to the evidence the record holds. No verdicts: evidence or "no public information". */
  function rules() {
    const f = facts(), L = D.law, tb = $('#inc-rules tbody'); tb.replaceChildren();
    const ev = (ids) => { const out = ids.map((id) => f[id] && f[id].status === 'known' ? f[id].value : null).filter(Boolean); return out.length ? out.join(' · ') : null; };
    const near = D.near ? H.t('near_sum', { n: H.nf(D.near.ais_vessels), r: H.nf(D.near.radar_detections), d: H.nf(D.near.radar_not_broadcasting) }) : null;
    const R = [
      ['rule_assist', ['solas', 'unclos'], ev(['ships_seen']) || near],
      ['rule_distress', ['reg656', 'guide'], ev(['detected', 'boat', 'people_on_board'])],
      ['rule_first_rcc', ['comsar60', 'msc528'], ev(['alert_logged', 'alert_forwarded', 'dispatch'])],
      ['rule_respond', ['sar', 'guide'], ev(['dispatch', 'response_time', 'assets_on_duty'])],
      ['rule_pos', ['sar', 'msc167', 'unhcr_libya'], ev(['disembarkation'])],
      ['rule_investigate', ['echr2'], ev(['investigation', 'testimony'])]];
    R.forEach(([k, src, e]) => {
      const tr = el('tr'), a = el('td'), b = el('td');
      a.append(el('div', null, H.t(k)));
      const refs = el('div', 'm'); src.forEach((s, i) => { const S = L && L.sources[s]; if (!S) return; if (i) refs.append(' · '); refs.append(link(S.label, S.url)); }); a.append(refs);
      b.textContent = e || H.t('inc_no_info'); if (!e) b.className = 'm';
      tr.append(a, b); tb.append(tr);
    });
  }

  function consequences() {
    const r = D.r, f = facts(), ul = $('#inc-cons'); ul.replaceChildren();
    const li = (t) => ul.append(el('li', null, t));
    li(H.t('cons_dead', { n: H.nf(r.dead || 0) }));
    if (r.missing) li(H.t('cons_missing', { n: H.nf(r.missing) }));
    if (r.children) li(H.tn('children_among', r.children));
    if (r.survivors) li(H.t('cons_survivors', { n: H.nf(r.survivors) }));
    ['investigation', 'drivers_charged', 'organisers', 'comms_records'].forEach((id) => {
      const q = D.F.fields.find((x) => x.id === id), v = f[id];
      li(q.label + ': ' + (v && v.status === 'known' ? v.value : H.t('tl_unknown')));
    });
  }

  function around() {
    const r = D.r; if (r.lat == null || r.coord_flag) { $('#inc-place-sum').textContent = H.t('inc_noplace'); return; }
    const tb = $('#inc-place tbody'); tb.replaceChildren();
    const tot = d3.sum(D.around, (d) => d.r.total);
    $('#inc-place-sum').textContent = H.t('inc_place_sum', { n: H.nf(D.around.length), v: H.nf(tot), km: 25 });
    D.around.slice().sort((a, b) => b.r.total - a.r.total).slice(0, 12).forEach(({ r: x, km }) => {
      const tr = el('tr'), a = el('a', null, H.date(x.date)); a.href = H.recUrl(x.id);
      const t1 = el('td'); t1.append(a); tr.append(t1, el('td', null, x.location || ''), el('td', 'n', H.nf(x.total)), el('td', 'n', H.nf(Math.round(km)))); tb.append(tr); });
  }

  /* Country cards for the departure country and the nationalities named in the record. */
  function people() {
    const Cn = D.countries, box = $('#inc-people'); box.replaceChildren(); if (!Cn) return;
    const f = facts(), ids = [];
    const depTxt = ((D.dep && D.dep.country) || plain(known(f, 'departure_place')) || D.r.corridor || '');
    const byName = (txt) => Cn.countries.filter((c) => new RegExp('\\b' + c.name.replace('ü', '[uü]') + '\\b', 'i').test(txt) || (c.id === 'TR' && /turkey|türkiye|turkiye/i.test(txt)));
    byName(depTxt).forEach((c) => ids.push(c.id));
    const nat = known(f, 'nationalities') || '';
    const adj = { BD: /bangladesh/i, ER: /eritrea/i, SD: /sudan/i, EG: /egypt/i, SO: /somali/i, SY: /syria/i, AF: /afghan/i, PK: /pakistan/i, ML: /\bmali(an)?\b/i, TN: /tunisia/i, DZ: /algeria/i, MA: /morocc/i, GN: /\bguine(a|an)\b(?!-bissau)/i, CI: /ivor(y|ian)|côte d'ivoire/i, ET: /ethiop/i, IR: /\biran(ian)?\b/i };
    Object.entries(adj).forEach(([k, re]) => { if (re.test(nat) && !ids.includes(k)) ids.push(k); });
    $('#inc-people-sec').hidden = !ids.length;
    ids.forEach((id, i) => { const c = Cn.countries.find((x) => x.id === id); if (!c) return;
      const d = document.createElement('details'); d.className = 'ccwrap'; if (i === 0) d.open = true;
      const sm = document.createElement('summary'); sm.textContent = c.name + ' · ' + c.roles.map((r) => H.t('role_' + r)).join(', '); d.append(sm, H.countryCard(c, Cn)); box.append(d); });
  }

  /* Arrival country: procedures and the policies in force on the incident date. */
  function after() {
    const R = D.resp, box = $('#inc-after'); box.replaceChildren(); if (!R) return;
    const txt = (D.r.country || '') + ' ' + (D.r.location || '') + ' ' + (D.r.corridor || '');
    const byCountry = R.arrival.find((a) => a.name === D.r.country);
    const c = byCountry || R.arrival.find((a) => new RegExp('\\b' + a.name + '\\b', 'i').test(txt)) ||
      (/Libya–Crete|Türkiye–Greece/.test(D.r.corridor || '') ? R.arrival.find((a) => a.id === 'GR') : null) ||
      (/Italy|Lampedusa|Sicily|Calabria/.test(txt) ? R.arrival.find((a) => a.id === 'IT') : null) ||
      (/Spain|Balear|Alboran/.test(txt) ? R.arrival.find((a) => a.id === 'ES') : null);
    $('#inc-after-sec').hidden = !c; if (c) box.append(H.arrivalCard(c, R, D.r.date));
  }

  function render() {
    H.applyI18n(); header(); story(); map(); people(); after(); rules(); consequences(); around();
    const tl = $('#inc-tl'); tl.replaceChildren(); $('#inc-tl-sec').hidden = !D.tl;
    if (D.tl) { const t = H.timeline(D.tl); t.open = true; tl.append(t); }
    const rec = H.dossier(D.tl, D.r, D.F, { near: D.near, img: D.img, dep: D.dep }); rec.open = true; $('#inc-record').replaceChildren(rec);
    const nb = H.nearby(D.near); nb.open = true; $('#inc-near').replaceChildren(D.near ? nb : el('p', 'm', H.t(D.r.date >= '2017-01-01' ? 'inc_near_pending' : 'inc_near_before')));
    $('#inc-sat').replaceChildren(H.satViewer(D.sat, D.r.date), H.satLinks(D.r)); $('#inc-img').replaceChildren(H.imagery(D.img));
    const cw = $('#inc-cw-sec'); if (cw) { const X = D.tl && D.tl.crossing; cw.hidden = !X; if (X) { const box = $('#inc-cw'); const old = box.nextElementSibling; if (old && old.classList.contains('legend')) old.remove();
      requestAnimationFrame(() => { const km = H.crossing(box, X); $('#inc-cw-note').textContent = H.t('cw_note', { km: H.nf(km || 0) }) + (X.flights && X.flights.length ? '' : ' ' + H.t('cw_noflights')) + (X.note ? ' ' + X.note : ''); }); } }
    const hs = $('#inc-hc-sec'); if (hs) { hs.hidden = !D.hc; if (D.hc) $('#inc-hc').replaceChildren(H.helpChain([D.hc], { single: true })); }
    const as = $('#inc-air-sec'); if (as) { as.hidden = !D.air; if (D.air) $('#inc-air').replaceChildren(airBox(D.air, D.airAbout)); }
    const is = $('#inc-inv-sec'); if (is) { is.hidden = !(D.inv && D.inv.length); $('#inc-inv').replaceChildren(H.investigations(D.inv)); }
    const sh = $('#inc-sat-none'); if (sh) sh.hidden = D.sat.length > 0;
    const src = $('#inc-src'); src.replaceChildren(H.sourceLinks(D.r, D.links));
    setTimeout(() => H.markDown($('#inc'), D.srcSt), 0);
    foldOnPhones();
    const rep = el('p', 'm'), a = el('a', null, H.t('report_err'));
    a.href = 'mailto:MissingMigrants@iom.int?subject=' + encodeURIComponent('Correction: record ' + D.r.id); rep.append(H.t('rec_id', { id: D.r.id }) + ' · ', a); src.append(rep);
  }

  /* On phones the record is long: keep the heading, the story and the map open, fold the other sections to their titles. */
  function airBox(A, about) {
    const box = el('div');
    const when = (s) => H.fmtDate ? H.fmtDate(s.slice(0, 10)) + ' ' + s.slice(11, 16) + ' UTC' : s.replace('T', ' ').replace('Z', ' UTC');
    box.append(el('p', null, H.t('air_window', { from: when(A.window[0]), to: when(A.window[1]), alt: H.nf(A.max_alt_m) })));
    if (!A.low_aircraft_seen) box.append(el('p', null, H.t('air_cov0')));
    else if (!A.aircraft.length) box.append(el('p', null, H.t('air_none', { n: H.nf(A.low_aircraft_seen) })));
    else {
      const ul = el('ul', 'ng-list');
      for (const a of A.aircraft) ul.append(el('li', null, H.t('air_row', { label: H.t('air_label', { x: a.label }), from: when(a.first), to: when(a.last), h: new Intl.NumberFormat(H.locale(), { maximumFractionDigits: 1 }).format(a.hours), km: H.nf(a.closest_km), basis: H.t(a.basis.startsWith('public') ? 'air_basis_list' : 'air_basis_pattern') })));
      box.append(ul);
    }
    box.append(el('p', 'm', H.t('air_limits')));
    const c = el('p', 'm'); const l = el('a', null, (about && about.credit) || 'The OpenSky Network'); l.href = 'https://opensky-network.org'; l.rel = 'noopener'; c.append(H.t('air_credit') + ' ', l); box.append(c);
    return box;
  }
  function foldOnPhones() {
    if (!matchMedia('(max-width: 700px)').matches) return;
    document.querySelectorAll('#inc > section.sec').forEach((sec, i) => {
      if (i < 2 || sec.dataset.fold) return;
      const h = sec.querySelector(':scope > h2'); if (!h) return;
      sec.dataset.fold = '1'; sec.classList.add('folded');
      h.setAttribute('role', 'button'); h.tabIndex = 0; h.setAttribute('aria-expanded', 'false');
      const tog = () => { const open = sec.classList.toggle('folded') === false; h.setAttribute('aria-expanded', String(open)); };
      h.addEventListener('click', tog); h.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); tog(); } });
    });
  }

  async function main() {
    const lang = H.initialLang(); $('#lang').value = lang; await H.setLang(lang); H.langNav(); H.suggestLang(); H.watchTr();
    $('#lang').addEventListener('change', async (e) => { await H.setLang(e.target.value); render(); });
    const qid = new URLSearchParams(location.search).get('id'), id = document.body.dataset.id || qid;
    // old links (incident.html?id=...) move to the record's own page
    if (!document.body.dataset.id && qid && H.ownSite) { location.replace('i/' + encodeURIComponent(qid) + '.html' + location.hash); return; }
    const [inc, land, F] = await Promise.all([H.loadJSON('data/incidents.json'), H.loadJSON('data/land.json'), H.loadJSON('data/dossier_fields.json')]);
    const r = inc.rows.find((x) => x.id === id);
    if (!r) { const a = el('a', null, H.t('inc_back')); a.href = './#explore'; $('#inc').replaceChildren(el('h1', null, H.t('inc_notfound')), el('p', null, ''), a); return; }
    const opt = (u) => H.loadJSON(u).catch(() => null);
    const [tl, near, img, law, links, deps, countries, srcSt, resp, sat, inv, hc, air] = await Promise.all([opt('data/timelines.json'), opt('data/nearby_ships.json'), opt('data/imagery.json'), opt('data/law_actors.json'), opt('data/link_status.json'), opt('data/departures.json'), opt('data/countries.json'), opt('data/source_status.json'), opt('data/response.json'), opt('data/satcrops.json'), opt('data/investigations.json'), opt('data/help_chain.json'), opt('data/air_presence.json')]);
    const R = 6371, rad = Math.PI / 180, dist = (a, b) => 2 * R * Math.asin(Math.sqrt(Math.sin((b.lat - a.lat) * rad / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin((b.lon - a.lon) * rad / 2) ** 2));
    D = { r, land, F, law, links, countries, srcSt, resp, sat: ((sat && sat.entries) || []).filter((e) => e.incident_id === id), inv: inv && (inv.items || []).filter((x) => x.incidents.includes(id)), invAbout: inv && inv.about, dep: deps && deps.incidents && deps.incidents[id],
      tl: tl && (tl.entries || []).find((e) => e.incident_id === id), hc: hc && (hc.cases || []).find((c) => c.id === id), air: air && air.incidents && air.incidents[id], airAbout: air,
      near: near && near.incidents && near.incidents[id],
      img: img && (img.entries || []).filter((e) => e.incident_id === id),
      around: r.lat == null || r.coord_flag ? [] : inc.rows.filter((x) => x.id !== id && x.lat != null && !x.coord_flag).map((x) => ({ r: x, km: dist(r, x) })).filter((d) => d.km <= 25) };
    render();
  }
  main();
})();
