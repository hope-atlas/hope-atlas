/* HOPE Atlas shared helpers: i18n, formatting, safe links, tooltips, base map. No external services. */
(function () {
  const H = (window.H = {});
  H.ROUTES = ['Central', 'Eastern', 'Western'];
  H.LANGS = ['en', 'it', 'fr', 'es', 'ar'];
  H.dict = {}; H.en = {}; H.lang = 'en'; H.vars = {};
  H.base = document.currentScript ? new URL('.', document.currentScript.src).href : './';

  H.loadJSON = (url) => fetch(url, { credentials: 'same-origin' }).then((r) => { if (!r.ok) throw new Error(r.status + ' ' + url); return r.json(); });

  H.t = (key, vars) => {
    let s = H.dict[key] ?? H.en[key] ?? key;
    if (typeof s !== 'string') return key;
    return s.replace(/\{(\w+)\}/g, (m, k) => { const v = (vars || H.vars)[k]; return v === undefined ? m : String(v); });
  };
  /* Count-aware text: tries key_one, key_two, key_few, key_many, key_other (the language's own plural rules), then key. */
  H.tn = (key, n, vars) => {
    let cat = 'other'; try { cat = new Intl.PluralRules(H.locale()).select(n); } catch (e) { /* older browsers: plain key */ }
    const k = key + '_' + cat;
    // this language's own form for the count, else its general form; English only if the language has neither
    const use = H.dict[k] !== undefined ? k : H.dict[key] !== undefined ? key : H.en[k] !== undefined ? k : key;
    return H.t(use, Object.assign({ n: H.nf(n) }, vars || {}));
  };
  H.tc = (corridor) => (H.dict.corr && H.dict.corr[corridor]) || corridor;
  /* On hopeatlas.info (and a local test server) each record and language has its own page; elsewhere (previews) the query form is used. */
  H.ownSite = /(^|\.)hopeatlas\.info$|^localhost$|^127\./.test(location.hostname);
  H.recUrl = (id) => (H.ownSite ? 'i/' + encodeURIComponent(id) + '.html' : 'incident.html?id=' + encodeURIComponent(id));
  H.locale = () => (H.lang === 'ar' ? 'ar-u-nu-latn' : H.lang);
  H.nf = (n) => (n == null || isNaN(n) ? '–' : new Intl.NumberFormat(H.locale()).format(Math.round(n)));
  H.nf1 = (n) => new Intl.NumberFormat(H.locale(), { maximumFractionDigits: 1, minimumFractionDigits: 1 }).format(n);
  H.pct = (x) => new Intl.NumberFormat(H.locale(), { style: 'percent', maximumFractionDigits: 0 }).format(x);
  H.month = (m, len) => new Intl.DateTimeFormat(H.locale(), { month: len || 'short', timeZone: 'UTC' }).format(new Date(Date.UTC(2020, m - 1, 1)));
  H.date = (iso, opts) => new Intl.DateTimeFormat(H.locale(), Object.assign({ day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }, opts || {})).format(new Date(iso));
  H.safeUrl = (u) => (typeof u === 'string' && /^https?:\/\//i.test(u) ? u : null);
  /* A record's url field can hold several links separated by commas. */
  H.urls = (s) => (typeof s === 'string' ? s.split(/[,\s]+/).filter((u) => /^https?:\/\//i.test(u)) : []);
  /* Source links for an incident: each link, its state from the weekly check, and the Internet Archive's copies. */
  H.sourceLinks = (r, status) => {
    const box = document.createElement('div'); box.className = 'srcs';
    const us = H.urls(r.url);
    if (!us.length) { box.textContent = H.t('no_link'); return box; }
    us.forEach((u, i) => {
      const st = status && status.links && status.links[u], row = document.createElement('div');
      const a = document.createElement('a'); a.href = u; a.target = '_blank'; a.rel = 'noopener noreferrer';
      a.textContent = us.length > 1 ? H.t('source_n', { n: i + 1 }) : H.t('report');
      row.append(a);
      if (st && st.ok === false) { const d = document.createElement('span'); d.className = 'dead'; d.textContent = ' · ' + H.t('link_dead', { d: H.date(st.checked) }); row.append(d); }
      const w = document.createElement('a'); w.href = 'https://web.archive.org/web/*/' + u; w.target = '_blank'; w.rel = 'noopener noreferrer'; w.textContent = H.t('archived');
      row.append(' · ', w);
      box.append(row);
    });
    const n = document.createElement('div'); n.className = 'm'; n.textContent = H.t('img_warn'); box.append(n);
    return box;
  };

  /* Free satellite images around an incident: links that open the Copernicus Browser
     (https://browser.dataspace.copernicus.eu) at the incident's position and dates.
     Sentinel-2 (optical, 10 m) from July 2015; Sentinel-1 (radar, works through cloud and at night) from October 2014.
     A 10 m image rarely shows a small boat; it shows sea state, cloud, larger ships and the coast. */
  H.COPB = 'https://browser.dataspace.copernicus.eu/';
  H.satLink = (r, dataset, layer, before, after) => {
    const d = new Date(r.date + 'T00:00:00Z'), f = new Date(d - before * 864e5), t = new Date(+d + after * 864e5 + 864e5 - 1);
    const q = new URLSearchParams({ zoom: '10', lat: r.lat.toFixed(4), lng: r.lon.toFixed(4), themeId: 'DEFAULT-THEME', datasetId: dataset });
    if (layer) q.set('layerId', layer);
    q.set('fromTime', f.toISOString()); q.set('toTime', t.toISOString());
    return H.COPB + '?' + q.toString();
  };
  H.satLinks = (r) => {
    const box = document.createElement('div'); box.className = 'sat';
    if (r.lat == null || r.coord_flag || !r.date) return box;
    const h = document.createElement('div'); h.className = 'sat-h'; h.textContent = H.t('sat_h'); box.append(h);
    const links = [];
    if (r.date >= '2017-01-01') links.push(['sat_s2', H.satLink(r, 'S2_L2A_CDAS', '1_TRUE_COLOR', 3, 1)]);
    else if (r.date >= '2015-07-01') links.push(['sat_s2', H.satLink(r, 'S2_L1C_CDAS', '1_TRUE_COLOR', 3, 1)]);
    if (r.date >= '2014-10-03') links.push(['sat_s1', H.satLink(r, 'S1_CDAS_IW_VVVH', '5_WATER-SURFACE-ROUGHNESS-VISUALIZATION', 3, 1)]);
    if (!links.length) { const n = document.createElement('div'); n.className = 'm'; n.textContent = H.t('sat_before'); box.append(n); return box; }
    const row = document.createElement('div');
    links.forEach(([k, u], i) => { const a = document.createElement('a'); a.href = u; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.textContent = H.t(k); if (i) row.append(' · '); row.append(a); });
    box.append(row);
    const c = document.createElement('div'); c.className = 'm'; c.textContent = H.t('sat_centre'); box.append(c);
    // the longer explanation stays folded so it does not push the rest of the card down
    const n = document.createElement('details'); n.className = 'm sat-more'; const s = document.createElement('summary'); s.textContent = H.t('sat_more');
    n.append(s, H.t('sat_note') + (/unspecified/i.test(r.location || '') ? ' ' + H.t('sat_vague') : '')); box.append(n);
    return box;
  };
  /* Licensed images (commercial or donated) from data/imagery.json. A picture is shown only when its licence
     allows public display, it is stored on this site, and no person can be identified in it. Otherwise the
     card says that an image exists, who holds it and why it is not shown. Pictures open only on request. */
  H.imagery = (list) => {
    const box = document.createElement('div'); box.className = 'lic';
    if (!list || !list.length) return box;
    const h = document.createElement('div'); h.className = 'sat-h'; h.textContent = H.t('lic_h'); box.append(h);
    list.forEach((e) => {
      const row = document.createElement('div'); row.className = 'lic-row';
      const cap = document.createElement('div'); cap.className = 'm';
      cap.textContent = [e.provider, e.sensor, e.captured_utc && H.date(e.captured_utc.slice(0, 10)) + ' ' + e.captured_utc.slice(11, 16) + ' UTC', e.resolution_m && e.resolution_m + ' m'].filter(Boolean).join(' · ');
      row.append(cap);
      // licensed images are never stored here: they open at the provider's own page, with a warning first
      const showable = e.public_display === true && e.people_identifiable === false && /^https:\/\//.test(e.link || '');
      if (showable) {
        const a = document.createElement('a'); a.href = e.link; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.className = 'lic-show'; a.textContent = H.t('lic_show');
        row.append(a);
        const w = document.createElement('div'); w.className = 'm'; w.textContent = H.t('lic_warn'); row.append(w);
      } else {
        const n = document.createElement('div'); n.className = 'm'; n.textContent = H.t(e.public_display === true ? 'lic_hidden_people' : 'lic_hidden_licence'); row.append(n);
      }
      const c = document.createElement('div'); c.className = 'm';
      c.append((e.credit || e.provider || '') + ' · ');
      if (e.licence_url) { const a = document.createElement('a'); a.href = e.licence_url; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.textContent = e.licence || H.t('lic_terms'); c.append(a); }
      else c.append(e.licence || '');
      row.append(c);
      if (e.note) { const n = document.createElement('div'); n.className = 'm'; n.textContent = e.note; row.append(n); }
      box.append(row);
    });
    return box;
  };

  /* Ships near an incident (data/nearby_ships.json, from Global Fishing Watch): counts only.
     Being nearby does not mean a ship saw the boat or received a call for help. */
  H.TYPE_LBL = { fishing: 'ship_fishing', cargo: 'ship_cargo', tanker: 'ship_tanker', passenger: 'ship_passenger', other: 'ship_other' };
  H.nearby = (n) => {
    const box = document.createElement('details'); box.className = 'near';
    if (!n) return box;
    const sm = document.createElement('summary');
    sm.textContent = H.t('near_h', { km: n.radius_km }) + ': ' + H.t('near_sum', { n: H.nf(n.ais_vessels), r: H.nf(n.radar_detections), d: H.nf(n.radar_not_broadcasting) });
    box.append(sm);
    const add = (txt) => { const d = document.createElement('div'); d.className = 'm'; d.textContent = txt; box.append(d); };
    const list = (o, lbl) => Object.entries(o).map(([k, v]) => (lbl ? H.t(lbl[k] || 'ship_other') : (k === 'other' ? H.t('flag_other') : k)) + ' ' + H.nf(v)).join(', ');
    if (Object.keys(n.by_type || {}).length) add(H.t('near_types') + ': ' + list(n.by_type, H.TYPE_LBL));
    if (Object.keys(n.by_flag || {}).length) add(H.t('near_flags') + ': ' + list(n.by_flag));
    if (n.ais_vessels && n.ais_vessels < 3) add(H.t('near_few'));
    add(H.t('near_window', { a: H.date(n.window[0]), b: H.date(new Date(Date.parse(n.window[1]) - 864e5).toISOString().slice(0, 10)) }));
    add(H.t('near_note'));
    return box;
  };
  /* Alert and response timeline (data/timelines.json): every step with its source; gaps stay "unknown". */
  H.timeline = (t) => {
    const box = document.createElement('details'); box.className = 'tl';
    if (!t) return box;
    const sm = document.createElement('summary'); sm.textContent = H.t('tl_h'); box.append(sm);
    const flag = (k, v, note) => { const d = document.createElement('div'); d.className = 'm';
      d.textContent = H.t(k) + ': ' + H.t(v === true || v === 'yes' ? 'tl_yes' : v === false || v === 'no' ? 'tl_no' : 'tl_unknown') + (note ? ' · ' + note : ''); box.append(d); };
    flag('tl_detected', t.detected_before_landing, t.detected_note);
    flag('tl_alert', t.alert_to_authorities, t.alert_note);
    const ol = document.createElement('ol'); ol.className = 'tl-steps';
    (t.steps || []).forEach((s) => { const li = document.createElement('li'); if (s.when === 'unknown') li.className = 'unk';
      const w = document.createElement('b'); w.className = 'tl-w'; w.textContent = s.when === 'unknown' ? H.t('tl_unknown') : s.when;
      const body = document.createElement('span'); body.className = 'tl-b';
      if (s.who && s.who !== 'unknown') { const who = document.createElement('span'); who.className = 'tl-who'; who.textContent = s.who + ': '; body.append(who); }
      body.append(s.what);
      const src = document.createElement('span'); src.className = 'tl-s';
      (s.src || []).forEach(([lbl, u], i) => { const a = document.createElement('a'); a.href = u; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.textContent = lbl; src.append(i ? ' · ' : '', a); });
      li.append(w, ' ', body); if (src.childNodes.length) li.append(' ', src);
      ol.append(li); });
    box.append(ol);
    const n = document.createElement('div'); n.className = 'm'; n.textContent = H.t('tl_note', { d: H.date(t.updated) }); box.append(n);
    return box;
  };

  /* Incident record: the standard questions (data/dossier_fields.json) answered as known / unknown / not public.
     Some answers come from data the site already holds (IOM record, nearby ships, image register). */
  H.dossierFacts = (e, r, F, ctx) => {
    const facts = Object.assign({}, (e && e.facts) || {});
    const iom = [['IOM record ' + r.id, H.urls(r.url)[0] || 'https://missingmigrants.iom.int/']];
    if (!facts.departure_place && ctx.dep) {
      const d = ctx.dep, v = (d.uncertain ? H.t('dep_possibly') + ' ' : '') + (d.place ? d.place + ', ' + d.country : d.country);
      facts.departure_place = { status: 'known', value: v + ' · IOM: “' + d.quote + '”', src: iom };
    }
    F.fields.forEach((f) => {
      if (facts[f.id] || !f.auto) return;
      if (f.auto === 'iom' && f.id === 'place' && r.location) facts.place = { status: 'known', value: r.location, src: iom };
      if (f.auto === 'iom' && f.id === 'toll') facts.toll = { status: 'known', value: [r.dead != null && H.nf(r.dead) + ' ' + H.t('dead'), r.missing && H.nf(r.missing) + ' ' + H.t('missing'), r.survivors != null && H.nf(r.survivors) + ' ' + H.t('survivors')].filter(Boolean).join(', '), src: iom };
      if (f.auto === 'iom' && f.id === 'cause' && r.cause) facts.cause = { status: 'known', value: r.cause, src: iom };
      if (f.auto === 'nearby' && ctx.near) facts.ships_nearby_data = { status: 'known', value: H.t('near_sum', { n: H.nf(ctx.near.ais_vessels), r: H.nf(ctx.near.radar_detections), d: H.nf(ctx.near.radar_not_broadcasting) }), src: [['Global Fishing Watch', 'https://globalfishingwatch.org/map']] };
      if (f.auto === 'imagery' && ctx.img && ctx.img.length) facts.imagery = { status: 'known', value: ctx.img.map((i) => i.provider).join(', '), src: [] };
    });
    return facts;
  };
  H.dossier = (e, r, F, ctx) => {
    const box = document.createElement('details'); box.className = 'dos';
    if (!F || !r) return box;
    const facts = H.dossierFacts(e, r, F, ctx), pub = F.fields.filter((f) => f.public);
    const known = pub.filter((f) => facts[f.id] && facts[f.id].status === 'known').length;
    const sm = document.createElement('summary'); sm.textContent = H.t('dos_h', { k: known, n: pub.length }); box.append(sm);
    Object.entries(F.groups).forEach(([g, gl]) => {
      const fs = F.fields.filter((f) => f.group === g); if (!fs.length) return;
      const h = document.createElement('div'); h.className = 'dos-g'; h.textContent = gl; box.append(h);
      const ul = document.createElement('ul'); ul.className = 'dos-l';
      fs.forEach((f) => { const li = document.createElement('li'), x = facts[f.id] || { status: 'unknown' };
        if (!f.public) { li.className = 'priv'; li.append('🔒 ' + f.label + ': ' + H.t('dos_private')); ul.append(li); return; }
        li.className = x.status; li.append((x.status === 'known' ? '✓ ' : x.status === 'not_public' ? '⊘ ' : '? ') + f.label + ': ');
        const v = document.createElement('span'); v.textContent = x.status === 'known' ? x.value : H.t(x.status === 'not_public' ? 'dos_not_public' : 'tl_unknown') + (x.note ? ' · ' + x.note : ''); li.append(v);
        (x.src || []).forEach(([lbl, u]) => { const a = document.createElement('a'); a.href = u; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.textContent = lbl; li.append(' · ', a); });
        ul.append(li); });
      box.append(ul);
    });
    const n = document.createElement('div'); n.className = 'm'; n.textContent = H.t('dos_note'); box.append(n);
    const a = document.createElement('a'); a.href = (window.HOPE_SITE && window.HOPE_SITE.contact) ? 'mailto:' + window.HOPE_SITE.contact + '?subject=' + encodeURIComponent('Information on incident ' + r.id) : 'about.html#correct'; a.textContent = H.t('dos_add'); box.append(a);
    return box;
  };

  /* Country card (data/countries.json): situation, why people leave, how crossings are organised; each line with its sources. */
  H.srcRefs = (S, ids) => { const sp = document.createElement('span'); sp.className = 'refs';
    (ids || []).forEach((k) => { const v = S[k]; if (!v) return; sp.append(' · '); const a = document.createElement('a'); a.href = v[1]; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.textContent = v[0]; sp.append(a); }); return sp; };
  H.countryCard = (c, Cn) => {
    const box = document.createElement('div'); box.className = 'ccard';
    if (!c) return box;
    const h = document.createElement('h3'); h.textContent = c.name; box.append(h);
    const tags = document.createElement('div'); tags.className = 'm';
    tags.textContent = c.roles.map((r) => H.t('role_' + r)).join(' · '); box.append(tags);
    const p = document.createElement('p'); p.textContent = c.summary; box.append(p);
    [['situation', 'cc_situation'], ['why', 'cc_why'], ['crossing', 'cc_crossing']].forEach(([k, lbl]) => {
      if (!c[k] || !c[k].length) return;
      const hh = document.createElement('h4'); hh.textContent = H.t(lbl); box.append(hh);
      const ul = document.createElement('ul');
      c[k].forEach(([t, ids]) => { const li = document.createElement('li'); li.append(t, H.srcRefs(Cn.sources, ids)); ul.append(li); });
      box.append(ul);
    });
    const n = document.createElement('div'); n.className = 'm'; n.textContent = H.t('cc_note', { d: H.date(Cn.checked) }); box.append(n);
    return box;
  };

  /* After rendering: mark cited sources that the weekly check found down twice in a row, with an archived-copy link. */
  H.markDown = (root, st) => {
    if (!root || !st || !st.links) return;
    root.querySelectorAll('a[href^="http"]').forEach((a) => {
      const v = st.links[a.href] || st.links[a.getAttribute('href')];
      if (!v || v.ok !== false || a.dataset.down) return;
      a.dataset.down = '1';
      const sp = document.createElement('span'); sp.className = 'dead'; sp.textContent = ' (' + H.t('src_down', { d: H.date(v.checked) }) + ' · ';
      const w = document.createElement('a'); w.href = 'https://web.archive.org/web/*/' + a.getAttribute('href'); w.target = '_blank'; w.rel = 'noopener noreferrer'; w.textContent = H.t('archived'); w.dataset.down = '1';
      sp.append(w, ')'); a.after(sp);
    });
  };

  /* Satellite viewer: the free image around an incident, shown straight from the open archive's image
     service (nothing is stored on this site), with an outline at the recorded position, the boat at its
     true size, the uncertainty boundary and a scale bar. A switch hides the overlay. Only views in which
     something is visible (a coastline, or bright points that may be vessels) are listed. */
  H.BOATS = {   // symbol paths drawn in a 40×20 box, and an assumed typical length for the true-size outline
    rubber: { L: 11, d: 'M4,10 C4,4 10,3 20,3 L33,3 C37,3 38,6 38,10 C38,14 37,17 33,17 L20,17 C10,17 4,16 4,10Z M9,10 C9,7 13,6 20,6 L32,6 C34,6 35,8 35,10 C35,12 34,14 32,14 L20,14 C13,14 9,13 9,10Z' },
    wooden: { L: 18, d: 'M2,10 L10,4 L36,4 L39,10 L36,16 L10,16Z M18,7 L28,7 L28,13 L18,13Z' },
    metal: { L: 8, d: 'M3,10 L9,6 L37,6 L38,10 L37,14 L9,14Z' },
    sail: { L: 13, d: 'M2,12 L8,8 L36,8 L39,12 L36,16 L8,16Z M20,8 L20,1 L31,7Z' },
    unknown: { L: 10, d: 'M4,10 L10,5 L35,5 L38,10 L35,15 L10,15Z' },
  };
  H.satViewer = (entries, incDate) => {
    const box = document.createElement('div'); box.className = 'satv';
    if (!entries || !entries.length) return box;
    const order = { s2: 0, s1: 1, lic: 2 }, list = entries.slice().sort((a, b) => (order[a.kind] ?? 9) - (order[b.kind] ?? 9));
    const tabs = document.createElement('div'); tabs.className = 'chips'; tabs.setAttribute('role', 'group');
    const stage = document.createElement('div'); stage.className = 'satv-stage';
    const sw = document.createElement('label'); sw.className = 'satv-sw';
    const cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = true; sw.append(cb, ' ' + H.t('sv_overlay'));
    const cap = document.createElement('div'); cap.className = 'm';
    const zw = document.createElement('label'); zw.className = 'satv-sw'; const zb = document.createElement('input'); zb.type = 'checkbox'; zw.append(zb, ' ' + H.t('sv_close'));
    const cite = document.createElement('div'); cite.className = 'satv-cite';
    // a close-up of about 6 km around the recorded position, rendered by the same open archive at full detail
    const closeUp = (e) => { const km = Math.min(3, e.radius_km || 3), dy = km / 111.32, dx = km / (111.32 * Math.cos((e.centre[1] * Math.PI) / 180)), b = [e.centre[0] - dx, e.centre[1] - dy, e.centre[0] + dx, e.centre[1] + dy];
      if (!/\/bbox\/[^/]+\.png/.test(e.url)) return e;
      return { ...e, url: e.url.replace(/\/bbox\/[^/]+\.png/, '/bbox/' + b.map((v) => v.toFixed(5)).join(',') + '.png'), bounds: b, pixel_m: Math.round((2 * km * 1000) / 900) }; };
    let cur = 0;
    const draw = () => {
      const e = zb.checked ? closeUp(list[cur]) : list[cur]; stage.replaceChildren();
      tabs.querySelectorAll('button').forEach((b, i) => b.setAttribute('aria-pressed', String(i === cur)));
      const img = document.createElement('img'); img.src = e.url; img.referrerPolicy = 'no-referrer';
      // a message on a plain background, with a button to ask the archive again
      const showFail = () => { const d = document.createElement('div'); d.className = 'satv-fail'; d.append(H.t('sv_failed') + ' ');
        const r = document.createElement('button'); r.type = 'button'; r.className = 'chip'; r.textContent = H.t('sv_retry'); r.addEventListener('click', draw); d.append(r); stage.classList.add('failed'); stage.replaceChildren(d); };
      const failed = () => { if (img.isConnected && (!img.complete || !img.naturalWidth)) showFail(); };
      img.addEventListener('error', () => { if (img.isConnected) showFail(); });
      img.addEventListener('load', () => stage.classList.remove('failed'));
      stage.classList.remove('failed');
      // the archive renders the view on request, and a close-up can take a while; give up after 60 s, once the picture has been asked for
      new IntersectionObserver((es, o) => { if (es.some(x => x.isIntersecting)) { o.disconnect(); setTimeout(failed, 60000); } }).observe(stage); img.alt = H.t(e.kind === 's1' ? 'sv_alt_s1' : 'sv_alt_s2'); img.loading = 'lazy';
      const ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns, 'svg'); svg.setAttribute('class', 'satv-over'); svg.setAttribute('aria-hidden', 'true');
      stage.append(img, svg);
      const place = () => {
        const W = img.clientWidth, Hh = img.clientHeight; if (!W) return;
        svg.setAttribute('viewBox', `0 0 ${W} ${Hh}`); svg.replaceChildren();
        const [w, s, ea, n] = e.bounds, x = ((e.centre[0] - w) / (ea - w)) * W, y = ((n - e.centre[1]) / (n - s)) * Hh;
        const mPerPx = ((e.bounds[2] - e.bounds[0]) * 111320 * Math.cos((e.centre[1] * Math.PI) / 180)) / W;   // metres per screen pixel
        const mk = (tag, at) => { const el = document.createElementNS(ns, tag); Object.entries(at).forEach(([k, v]) => el.setAttribute(k, v)); svg.append(el); return el; };
        if (!cb.checked) return;
        const rpx = (e.radius_km * 1000) / mPerPx;
        mk('circle', { cx: x, cy: y, r: rpx, class: 'sv-unc' });
        const bt = H.BOATS[e.boat] || H.BOATS.unknown;
        const g = mk('g', { transform: `translate(${x - 20},${y - 10})`, class: 'sv-boat' }); const p = document.createElementNS(ns, 'path'); p.setAttribute('d', bt.d); g.append(p);
        // the boat at its real size: usually a pixel or less at this scale
        const Lpx = bt.L / mPerPx; mk('rect', { x: x - Lpx / 2, y: y + 14, width: Math.max(1, Lpx), height: Math.max(1, Lpx / 3), class: 'sv-true' });
        // scale bar: a round number of km near a quarter of the width
        const km = [0.5, 1, 2, 5, 10, 20].find((k) => (k * 1000) / mPerPx > W / 5) || 20, bw = (km * 1000) / mPerPx;
        mk('rect', { x: 10, y: Hh - 18, width: bw, height: 4, class: 'sv-bar' });
        const t = mk('text', { x: 10, y: Hh - 24, class: 'sv-bart' }); t.textContent = km + ' km';
        const lt = mk('text', { x: Math.min(W - 6, x + rpx * 0.72), y: Math.max(14, y - rpx * 0.72), class: 'sv-lab', 'text-anchor': 'end' }); lt.textContent = H.t('sv_unc', { r: H.nf1(e.radius_km) });
      };
      img.addEventListener('load', place); new ResizeObserver(place).observe(stage);
      const L = (H.BOATS[e.boat] || H.BOATS.unknown).L;
      cap.replaceChildren(
        H.t(e.kind === 's1' ? 'sv_cap_s1' : e.kind === 's2' ? 'sv_cap_s2' : 'sv_cap_lic', { t: H.date(e.captured_utc.slice(0, 10)) + ' ' + e.captured_utc.slice(11, 16) + ' UTC', px: H.nf(e.pixel_m) }),
        ' ', (() => { if (!incDate) return ''; const dd = Math.round((Date.parse(e.captured_utc.slice(0, 10)) - Date.parse(incDate)) / 864e5);
          return dd === 0 ? H.t('sv_same_day') : H.t(dd < 0 ? 'sv_before' : 'sv_after', { n: Math.abs(dd) }); })(),
        ' ', H.t('sv_seen', { s: (e.visible || []).map((v) => (v === 'coast' ? H.t('sv_coast') : v.split(':')[1] === '1' ? H.t('sv_point1') : H.t('sv_points', { n: v.split(':')[1] }))).join('; ') }),
        ' ', H.t('sv_cap_boat', { b: H.t('sv_b_' + (e.boat || 'unknown')), L }), ' ', H.t('sv_cap_unc'), ' · ');
      const a = document.createElement('a'); a.href = e.licence[1]; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.textContent = e.licence[0]; const v = document.createElement('a'); v.href = e.viewer; v.target = '_blank'; v.rel = 'noopener noreferrer'; v.textContent = H.t('sv_archive');
      cap.append(a, ' · ', v, ' · ' + e.scene);
      // a ready-made credit line for anyone who reuses the view
      const credit = e.kind === 'lic' ? (e.licence && e.licence[0]) || '' : H.t('sv_credit', { y: e.captured_utc.slice(0, 4), s: e.scene, t: e.captured_utc.slice(0, 16).replace('T', ' ') });
      const cb2 = document.createElement('button'); cb2.type = 'button'; cb2.className = 'chip'; cb2.textContent = H.t('sv_copy');
      cb2.addEventListener('click', () => { try { navigator.clipboard.writeText(credit); cb2.textContent = H.t('sv_copied'); } catch (err) { /* no clipboard: the text is on screen */ } });
      const ct = document.createElement('code'); ct.textContent = credit; cite.replaceChildren(H.t('sv_cite') + ' ', ct, ' ', cb2);
    };
    list.forEach((e, i) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'chip'; b.textContent = H.t(e.kind === 's1' ? 'sat_s1' : e.kind === 's2' ? 'sat_s2' : 'lic_h'); b.addEventListener('click', () => { cur = i; draw(); }); tabs.append(b); });
    cb.addEventListener('change', () => stage.querySelector('img') && stage.querySelector('img').dispatchEvent(new Event('load')));
    zb.addEventListener('change', draw);
    const sws = document.createElement('div'); sws.className = 'satv-sws'; sws.append(sw, zw);
    box.append(tabs, sws, stage, cap, cite); draw();
    return box;
  };

  /* Independent investigations of one wreck: linked, with who did it, how, and a one-line finding. */
  H.investigations = (items) => {
    const box = document.createElement('div'); if (!items || !items.length) return box;
    items.forEach((it) => {
      const d = document.createElement('div'); d.className = 'inv';
      const a = document.createElement('a'); a.href = it.url; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.textContent = it.title;
      const h = document.createElement('div'); h.className = 'inv-h'; h.append(a, ' · ' + it.by + (it.published ? ' · ' + it.published : ''));
      const f = document.createElement('p'); f.textContent = it.finding;
      const m = document.createElement('p'); m.className = 'm'; m.textContent = H.t('inv_methods', { m: it.methods.join(', ') });
      d.append(h, f, m);
      if (it.also && it.also.length) { const ul = document.createElement('ul'); ul.className = 'm'; it.also.forEach(([t, u]) => { const li = document.createElement('li'), l = document.createElement('a'); l.href = u; l.target = '_blank'; l.rel = 'noopener noreferrer'; l.textContent = t; li.append(l); ul.append(li); }); d.append(ul); }
      box.append(d);
    });
    return box;
  };

  /* The chain of help, stage by stage, for wrecks where inquiries, courts, investigations or reporting say what happened.
     Each step shows its status in words and a shape (not colour alone), what the sources say, and the sources. */
  const HC_ICON = { ok: '●', late: '!', fail: '✕', disp: '?', open: '…' };
  H.helpChain = (cases, opts = {}) => {
    const box = document.createElement('div'); box.className = 'hc';
    (cases || []).forEach((c) => {
      const row = document.createElement('div'); row.className = 'hc-case';
      if (!opts.single) {
        const h = document.createElement('h3'), a = document.createElement('a'); a.href = H.recUrl(c.id); a.textContent = c.title; h.append(a); row.append(h);
      }
      const steps = document.createElement('ol'); steps.className = 'hc-steps';
      ['seen', 'alert', 'rescue', 'reached', 'account'].forEach((k) => {
        const st = c.stages[k]; if (!st) return;
        const li = document.createElement('li'); li.className = 'hc-st hc-' + st.s;
        const ic = document.createElement('span'); ic.className = 'hc-ic'; ic.setAttribute('aria-hidden', 'true'); ic.textContent = HC_ICON[st.s] || '·';
        const lab = document.createElement('span'); lab.className = 'hc-lab'; lab.textContent = H.t('hc_' + k);
        const sv = document.createElement('span'); sv.className = 'hc-sv'; sv.textContent = H.t('hc_s_' + st.s);
        li.append(ic, lab, sv); steps.append(li);
      });
      row.append(steps);
      const det = document.createElement('details'); if (opts.single) det.open = true;
      const sum = document.createElement('summary'); sum.textContent = H.t('hc_detail'); det.append(sum);
      const ul = document.createElement('ul'); ul.className = 'hc-txt';
      ['seen', 'alert', 'rescue', 'reached', 'account'].forEach((k) => {
        const st = c.stages[k]; if (!st) return;
        const li = document.createElement('li'), b = document.createElement('b'); b.textContent = H.t('hc_' + k) + ' (' + H.t('hc_s_' + st.s).toLowerCase() + '): ';
        li.append(b, st.t + ' ');
        (st.src || []).forEach(([t, u], i) => { const a = document.createElement('a'); a.href = u; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.textContent = t; li.append(i ? ' · ' : '', a); });
        ul.append(li);
      });
      det.append(ul);
      if (c.questions) { const q = document.createElement('p'); q.className = 'm'; const qb = document.createElement('b'); qb.textContent = H.t('hc_q') + ' '; const qs = document.createElement('span'); qs.textContent = c.questions; q.append(qb, qs); det.append(q); }
      row.append(det); box.append(row);
    });
    return box;
  };

  /* Crossing window: where along the straight line from departure to wreck the boat would have been, hour by hour,
     for each sourced departure time, if it had moved at a steady speed. An illustration of the timing, not a route. */
  H.crossing = (el, X) => {
    el.replaceChildren(); if (!X || !X.starts || !X.starts.length) return;
    const rad = Math.PI / 180, D = 2 * 6371 * Math.asin(Math.sqrt(Math.sin((X.to.lat - X.from.lat) * rad / 2) ** 2 + Math.cos(X.from.lat * rad) * Math.cos(X.to.lat * rad) * Math.sin((X.to.lon - X.from.lon) * rad / 2) ** 2));
    const end = new Date(X.end.time), starts = X.starts.map((s) => ({ ...s, t: new Date(s.time) }));
    const t0 = d3.min(starts, (s) => s.t), W = Math.max(300, el.clientWidth - 2), Hh = 240, m = { t: 14, r: 14, b: 30, l: 54 };
    const svg = d3.select(el).append('svg').attr('width', W).attr('height', Hh).attr('role', 'img').attr('aria-label', H.t('cw_h'));
    const x = d3.scaleTime().domain([d3.timeHour.offset(t0, -3), d3.timeHour.offset(end, 2)]).range([m.l, W - m.r]), y = d3.scaleLinear().domain([0, D]).range([Hh - m.b, m.t]);
    (X.flights || []).forEach((f) => svg.append('rect').attr('x', x(new Date(f.from))).attr('width', Math.max(2, x(new Date(f.to)) - x(new Date(f.from)))).attr('y', m.t).attr('height', Hh - m.b - m.t).attr('class', 'cw-flight').append('title').text(f.label));
    svg.append('g').attr('class', 'axis').attr('transform', `translate(0,${Hh - m.b})`).call(d3.axisBottom(x).ticks(W > 560 ? 8 : 4).tickFormat((d) => d.toLocaleString(H.lang || 'en', { weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'UTC' })));
    svg.append('text').attr('x', W - m.r).attr('y', Hh - 2).attr('text-anchor', 'end').attr('class', 'cw-lab').text('UTC');
    svg.append('g').attr('class', 'axis').attr('transform', `translate(${m.l},0)`).call(d3.axisLeft(y).ticks(5).tickFormat((v) => H.nf(v) + ' km'));
    svg.append('text').attr('x', m.l + 4).attr('y', y(0) - 6).attr('class', 'cw-lab').text(X.from.name);
    svg.append('text').attr('x', m.l + 4).attr('y', y(D) + 12).attr('class', 'cw-lab').text(X.to.name);
    svg.append('line').attr('x1', x(end)).attr('x2', x(end)).attr('y1', m.t).attr('y2', Hh - m.b).attr('class', 'cw-end');
    const cols = ['var(--accent)', 'var(--c-eastern)', 'var(--c-western)'];
    starts.forEach((s, i) => { svg.append('line').attr('x1', x(s.t)).attr('y1', y(0)).attr('x2', x(end)).attr('y2', y(D)).style('stroke', cols[i % 3]).style('stroke-width', 2.2);
      svg.append('circle').attr('cx', x(s.t)).attr('cy', y(0)).attr('r', 4).style('fill', cols[i % 3]); });
    const tt = H.tip(el), guide = svg.append('line').attr('class', 'cw-guide').attr('y1', m.t).attr('y2', Hh - m.b).style('display', 'none');
    svg.append('rect').attr('x', m.l).attr('y', m.t).attr('width', W - m.l - m.r).attr('height', Hh - m.t - m.b).style('fill', 'transparent')
      .on('pointermove', (ev) => { const [px, py] = d3.pointer(ev, el), t = x.invert(d3.pointer(ev)[0]); guide.attr('x1', x(t)).attr('x2', x(t)).style('display', null); tt.replaceChildren();
        H.line(tt, t.toISOString().slice(0, 16).replace('T', ' ') + ' UTC').style.fontWeight = '600';
        starts.forEach((s) => { const f = Math.max(0, Math.min(1, (t - s.t) / (end - s.t))); H.line(tt, s.label + ': ' + (t < s.t ? H.t('cw_notyet') : H.t('cw_at', { a: H.nf(f * D), b: H.nf((1 - f) * D) }))); });
        (X.flights || []).filter((f) => t >= new Date(f.from) && t <= new Date(f.to)).forEach((f) => H.line(tt, '✈ ' + f.label, 'm'));
        H.place(el, tt, px, py); })
      .on('pointerleave', () => { tt.hidden = true; guide.style('display', 'none'); });
    const leg = document.createElement('div'); leg.className = 'legend';
    starts.forEach((s, i) => { const sp = document.createElement('span'), sw = document.createElement('i'); sw.className = 'sw'; sw.style.background = cols[i % 3];
      const hrs = (end - s.t) / 36e5, kmh = D / hrs; sp.append(sw, ' ' + s.label + ' · ' + H.t('cw_speed', { h: H.nf(hrs), k: H.nf1(kmh), n: H.nf1(kmh / 1.852) }));
      (s.src || []).forEach(([l, u]) => { const a = document.createElement('a'); a.href = u; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.textContent = l; sp.append(' · ', a); }); leg.append(sp); });
    el.after(leg);
    return D;
  };

  /* The numbers behind a chart, as a collapsed table right after it: for screen readers, copying and checking. */
  H.dataTable = (el, caption, head, rows) => {
    if (!el) return;
    let d = el.nextElementSibling;
    if (!(d && d.classList.contains('numbers'))) { d = document.createElement('details'); d.className = 'numbers'; el.after(d); }
    const s = document.createElement('summary'); s.textContent = H.t('tbl_show');
    const wrap = document.createElement('div'); wrap.className = 'tblwrap';
    const t = document.createElement('table'), cap = document.createElement('caption'); cap.textContent = caption; t.append(cap);
    const th = t.createTHead().insertRow(); head.forEach((h, i) => { const c = document.createElement('th'); c.textContent = h; if (i === 0) c.scope = 'col'; th.append(c); });
    const tb = t.createTBody(); rows.forEach((r) => { const tr = tb.insertRow(); r.forEach((v, i) => { const c = document.createElement(i === 0 ? 'th' : 'td'); if (i === 0) c.scope = 'row'; else c.className = 'n'; c.textContent = v; tr.append(c); }); });
    wrap.append(t); d.replaceChildren(s, wrap);
  };

  /* Arrival-country card: procedures and dated policies; with a date, marks which policies were in force then. */
  H.arrivalCard = (c, R, date) => {
    const box = document.createElement('div'); box.className = 'ccard'; if (!c) return box;
    const h = document.createElement('h3'); h.textContent = c.name; box.append(h);
    const h1 = document.createElement('h4'); h1.textContent = H.t('rs_proc'); box.append(h1);
    const ul = document.createElement('ul'); c.procedures.forEach(([t, ids]) => { const li = document.createElement('li'); li.append(t, H.srcRefs(R.sources, ids)); ul.append(li); }); box.append(ul);
    const h2 = document.createElement('h4'); h2.textContent = H.t(date ? 'rs_pol_at' : 'rs_pol', { d: date ? H.date(date) : '' }); box.append(h2);
    const ul2 = document.createElement('ul'); ul2.className = 'rs-pol';
    c.policies.forEach((p) => { const li = document.createElement('li'), on = date && p.from <= date && (!p.to || date <= p.to);
      if (date) li.className = on ? 'on' : 'off';
      const w = document.createElement('b'); w.textContent = H.date(p.from) + (p.to ? ' – ' + H.date(p.to) : ' →') + ' ';
      li.append(w, p.label + (date ? ' · ' + H.t(on ? 'rs_inforce' : (date < p.from ? 'rs_later' : 'rs_ended')) : ''), H.srcRefs(R.sources, p.src)); ul2.append(li); });
    box.append(ul2);
    const n = document.createElement('div'); n.className = 'm'; n.textContent = H.t('cc_note', { d: H.date(R.checked) }); box.append(n);
    return box;
  };

  /* [label](https://…) → link; everything else is text. Never uses innerHTML. */
  H.md = (el, text) => {
    el.replaceChildren();
    const re = /\[([^\]]+)\]\((https?:\/\/(?:[^()\s]|\([^()\s]*\))+)\)/g;  // URLs may hold balanced parentheses
    let last = 0, m;
    while ((m = re.exec(text))) {
      if (m.index > last) el.append(text.slice(last, m.index));
      const a = document.createElement('a'); a.href = m[2]; a.textContent = m[1]; a.target = '_blank'; a.rel = 'noopener noreferrer'; el.append(a);
      last = re.lastIndex;
    }
    if (last < text.length) el.append(text.slice(last));
  };

  H.applyI18n = (root) => {
    const r = root || document;
    r.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = H.t(el.dataset.i18n); });
    r.querySelectorAll('[data-i18n-label]').forEach((el) => el.setAttribute('aria-label', H.t(el.dataset.i18nLabel)));
    r.querySelectorAll('[data-md]').forEach((el) => H.md(el, H.t(el.dataset.md)));
    r.querySelectorAll('[data-t]').forEach((el) => H.md(el, H.t(el.dataset.t)));
  };

  H.setLang = async (code) => {
    if (!H.LANGS.includes(code)) code = 'en';
    if (!Object.keys(H.en).length) H.en = await H.loadJSON(H.base + 'i18n/en.json');
    H.dict = code === 'en' ? H.en : await H.loadJSON(H.base + 'i18n/' + code + '.json').catch(() => H.en);
    H.lang = code;
    document.documentElement.lang = code;
    document.documentElement.dir = H.dict.dir || 'ltr';
    try { localStorage.setItem('hope-lang', code); } catch (e) { /* storage off */ }
    const note = document.getElementById('trnote'); if (note) note.hidden = code === 'en';
    H.applyI18n();
    await H.loadTr(); H.markLang();
    document.querySelectorAll('.xen-note').forEach((x) => x.remove());
  };
  H.isMainPage = () => /(^|\/)(index|it|fr|es|ar)?(\.html)?$/.test(location.pathname);
  H.LANG_NAMES = { en: 'English', it: 'Italiano', fr: 'Français', es: 'Español', ar: 'العربية' };
  H.LANG_PAGE = { en: './', it: 'it.html', fr: 'fr.html', es: 'es.html', ar: 'ar.html' };
  const SUGGEST = { it: 'Questa pagina è disponibile in italiano', fr: 'Cette page existe en français', es: 'Esta página está disponible en español', ar: 'هذه الصفحة متاحة بالعربية' };
  /* A row of language links in place of the drop-down: each language opens its own edition. On record pages
     (one page for all languages) the link switches the language in place. */
  H.langNav = () => {
    document.querySelectorAll('.langsel').forEach((box) => {
      const sel = box.querySelector('select'); if (!sel || box.querySelector('.langnav')) return;
      const nav = document.createElement('nav'); nav.className = 'langnav'; nav.setAttribute('aria-label', 'Language / Lingua / Langue / Idioma / اللغة');
      H.LANGS.forEach((c) => {
        const a = document.createElement('a'); a.lang = c; a.hreflang = c; a.textContent = H.LANG_NAMES[c];
        if (H.ownSite && H.isMainPage()) a.href = H.LANG_PAGE[c] + location.hash;
        else { a.href = '?lang=' + c + location.hash; }
        a.addEventListener('click', (e) => {
          try { localStorage.setItem('hope-lang', c); } catch (x) { /* */ }
          if (!(H.ownSite && H.isMainPage())) { e.preventDefault(); sel.value = c; sel.dispatchEvent(new Event('change')); }
        });
        nav.append(a);
      });
      box.querySelector(':scope > span')?.setAttribute('hidden', '');
      sel.hidden = true; box.append(nav);
    });
    H.markLang();
  };
  H.markLang = () => document.querySelectorAll('.langnav a').forEach((a) => { const on = a.lang === H.lang; a.classList.toggle('on', on); if (on) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current'); });
  /* English home page, visitor whose browser or earlier choice is another language: offer that edition once. */
  H.suggestLang = () => {
    if (!H.ownSite || !H.isMainPage() || document.documentElement.dataset.lang) return;
    let saved = null; try { saved = localStorage.getItem('hope-lang'); } catch (e) { /* */ }
    const want = saved || (navigator.language || 'en').slice(0, 2);
    if (!SUGGEST[want] || saved === 'en') return;
    const b = document.createElement('p'); b.className = 'langsuggest'; b.lang = want; b.dir = want === 'ar' ? 'rtl' : 'ltr';
    const a = document.createElement('a'); a.href = H.LANG_PAGE[want] + location.hash; a.textContent = SUGGEST[want] + ' →';
    const x = document.createElement('button'); x.type = 'button'; x.textContent = '×'; x.setAttribute('aria-label', 'Close');
    x.addEventListener('click', () => { b.remove(); try { localStorage.setItem('hope-lang', 'en'); } catch (e) { /* */ } });
    b.append(a, x); document.body.prepend(b);
  };

  /* Texts that come from the data files (records, chain of help, organisations...) are written in English.
     data/tr/<lang>.json holds reviewed-draft translations, keyed by the English text; data/tr/en.json lists every
     data text. After each render, translated texts are swapped in; texts still in English are marked lang="en",
     and their section gets one short note, so the reader knows which parts are English. */
  H.tr = { map: {}, en: null };
  H.loadTr = async () => {
    if (!H.tr.en) H.tr.en = new Set(await H.loadJSON(H.base + 'data/tr/en.json').catch(() => []));
    H.tr.map = H.lang === 'en' ? {} : await H.loadJSON(H.base + 'data/tr/' + H.lang + '.json').catch(() => ({}));
  };
  let trBusy = false;
  H.trPass = (root = document.body) => {
    if (H.lang === 'en' || !H.tr.en || trBusy) return;
    trBusy = true;
    try {
      const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); let n; const secs = new Set();
      while ((n = w.nextNode())) {
        const raw = n.nodeValue, t = raw.trim(); if (t.length < 4) continue;
        const el = n.parentElement; if (!el || el.closest('script,style,code,.langnav,.xen-note')) continue;
        const tr = H.tr.map[t];
        if (tr) { n.nodeValue = raw.replace(t, tr); continue; }
        if (H.tr.en.has(t) || H.tr.en.has(t.replace(/\s*[·:]\s*$/, ''))) {
          el.lang = 'en'; el.dir = 'ltr'; el.classList.add('xen');
          const sec = el.closest('section.sec, .card, details'); if (sec) secs.add(sec);
        }
      }
      secs.forEach((sec) => {
        if (sec.querySelector(':scope > .xen-note')) return;
        const p = document.createElement('p'); p.className = 'xen-note'; p.textContent = H.t('xen_note');
        const h = sec.querySelector(':scope > h2, :scope > h3, :scope > summary'); if (h) h.after(p); else sec.prepend(p);
      });
    } finally { trBusy = false; }
  };
  let trTimer;
  H.watchTr = () => {
    new MutationObserver(() => { clearTimeout(trTimer); trTimer = setTimeout(() => H.trPass(), 120); }).observe(document.body, { childList: true, subtree: true, characterData: false });
  };

  H.initialLang = () => {
    const q = new URLSearchParams(location.search).get('lang');
    const page = document.documentElement.dataset.lang;   // the Italian, French, Spanish and Arabic pages open in their language
    if (!q && page) return page;
    // on hopeatlas.info the home page is the English edition; other languages have their own address (/it, /fr, /es, /ar)
    if (!q && H.ownSite && H.isMainPage()) return 'en';
    let saved = null; try { saved = localStorage.getItem('hope-lang'); } catch (e) { /* */ }
    const nav = (navigator.language || 'en').slice(0, 2);
    return [q, saved, nav].find((c) => c && H.LANGS.includes(c)) || 'en';
  };

  H.cssVar = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  H.col = (route) => H.cssVar('--c-' + String(route).toLowerCase()) || H.cssVar('--accent');
  H.tip = (box) => { let t = box.querySelector(':scope > .tt'); if (!t) { t = document.createElement('div'); t.className = 'tt'; t.hidden = true; box.appendChild(t); } return t; };
  H.place = (box, t, x, y) => {
    t.hidden = false; const bw = box.clientWidth, bh = box.clientHeight;
    // never taller than the box it sits in: a long pinned card scrolls inside itself instead of being cut off
    t.style.maxHeight = Math.max(120, bh - 8) + 'px';
    const tw = t.offsetWidth, th = t.offsetHeight;
    let L = x + 14; if (L + tw > bw - 4) L = Math.max(4, x - tw - 14);
    let T = y - th - 10; if (T < 4) T = y + 14;
    if (T + th > bh - 4) T = Math.max(4, bh - th - 4);   // keep the whole card inside the box
    t.style.left = L + 'px'; t.style.top = T + 'px';
  };
  H.line = (tt, text, cls) => { const d = document.createElement('div'); if (cls) d.className = cls; d.textContent = text; tt.append(d); return d; };
  H.legend = (el) => el.replaceChildren(...H.ROUTES.map((r) => { const s = document.createElement('span'); const i = document.createElement('i'); i.className = 'sw'; i.style.background = H.col(r); s.append(i, H.t(r) + ' ' + H.t('route_suffix')); return s; }));

  H.BBOX = { type: 'Feature', geometry: { type: 'Polygon', coordinates: [[[-6.5, 30], [-6.5, 46], [37, 46], [37, 30], [-6.5, 30]]] } };
  H.SEA = { type: 'Feature', geometry: { type: 'Polygon', coordinates: [[[-6.5, 30.2], [-6.5, 41.8], [36.5, 41.8], [36.5, 30.2], [-6.5, 30.2]]] } };
  H.PLACES = [
    ['Spain', -3.6, 38.6, 1], ['Morocco', -5.2, 33.6, 1], ['Algeria', 2.8, 34.2, 1], ['Tunisia', 9.3, 33.7, 1], ['Libya', 17.5, 30.9, 1], ['Egypt', 29.2, 30.6, 1],
    ['Italy', 15.6, 40.6, 1], ['Greece', 22.0, 39.6, 1], ['Türkiye', 31.5, 38.7, 1], ['Malta', 14.4, 35.65, 2], ['Lampedusa', 12.6, 35.62, 2], ['Crete', 24.9, 35.05, 2],
    ['Lesbos', 26.3, 39.3, 2], ['Sicily', 14.0, 37.45, 2], ['Sardinia', 9.0, 40.0, 2], ['Cyprus', 33.1, 35.0, 2], ['Tripoli', 13.2, 32.75, 3], ['Zuwara', 12.1, 32.75, 3],
    ['Sfax', 10.7, 34.6, 3], ['Benghazi', 20.1, 32.0, 3], ['Tobruk', 24.0, 31.95, 3], ['Almería', -2.45, 36.75, 3], ['Ceuta', -5.3, 35.95, 3], ['Izmir', 27.1, 38.35, 3]];
  /* Country names in the reader's language (from the browser's own data); islands and ports from the dictionary, else as written. */
  H.ISO = { Spain: 'ES', Morocco: 'MA', Algeria: 'DZ', Tunisia: 'TN', Libya: 'LY', Egypt: 'EG', Italy: 'IT', Greece: 'GR', 'Türkiye': 'TR', Malta: 'MT', Cyprus: 'CY', Syria: 'SY', Sudan: 'SD', Eritrea: 'ER', Ethiopia: 'ET', Somalia: 'SO', Mali: 'ML', Guinea: 'GN', "Côte d'Ivoire": 'CI', Afghanistan: 'AF', Pakistan: 'PK', Iran: 'IR', Bangladesh: 'BD' };
  H.placeName = (n) => {
    if (H.ISO[n] && H.lang !== 'en') { try { return new Intl.DisplayNames([H.lang], { type: 'region' }).of(H.ISO[n]); } catch (e) { /* older browser */ } }
    const k = 'pl_' + n.toLowerCase().normalize('NFD').replace(/[^a-z]/g, ''); return H.dict[k] || n;
  };
  /* Place names that appear as you zoom: countries first, then islands, then ports. */
  H.placeLabels = (m) => {
    const g = m.zg.append('g').attr('class', 'places').style('pointer-events', 'none');
    const t = g.selectAll('text').data(H.PLACES).join('text').attr('x', (d) => m.proj([d[1], d[2]])[0]).attr('y', (d) => m.proj([d[1], d[2]])[1]).attr('text-anchor', 'middle')
      .text((d) => H.placeName(d[0])).style('fill', (d) => (d[3] === 1 ? 'var(--muted)' : 'var(--fg)')).style('font-weight', (d) => (d[3] === 1 ? 600 : 400)).style('letter-spacing', (d) => (d[3] === 1 ? '.06em' : 0))
      .style('paint-order', 'stroke').style('stroke', 'var(--bg)').style('stroke-width', 3).style('stroke-linejoin', 'round');
    const scale = (k) => t.style('font-size', (d) => (d[3] === 1 ? 12 : 11) / k + 'px').style('stroke-width', 3 / k).style('display', (d) => (d[3] === 1 || (d[3] === 2 && k >= 1.8) || k >= 3.5 ? null : 'none'));
    scale(1);
    return { scale };
  };
  /* Base map: land outline, zoom and pan. Returns the projection and a group to draw into. */
  H.mapBase = (el, land, opts) => {
    const o = Object.assign({ ratio: 0.6, bbox: H.BBOX, label: '' }, opts || {});
    const W = Math.max(280, el.clientWidth), Hh = Math.round(W * o.ratio);
    el.replaceChildren();
    const proj = d3.geoMercator().fitExtent([[4, 4], [W - 4, Hh - 4]], o.bbox);
    const path = d3.geoPath(proj);
    const svg = d3.select(el).append('svg').attr('width', W).attr('height', Hh).attr('viewBox', `0 0 ${W} ${Hh}`).style('display', 'block').attr('role', 'img').attr('aria-label', o.label);
    svg.append('rect').attr('width', W).attr('height', Hh).style('fill', 'var(--sea)');
    const zg = svg.append('g');
    if (land) zg.append('path').datum(land).attr('d', path).style('fill', 'var(--panel)').style('stroke', 'var(--axis)').style('stroke-width', 0.5).style('vector-effect', 'non-scaling-stroke');
    return { svg, proj, path, zg, W, H: Hh };
  };
  H.zoomable = (m, state, onZoom) => {
    const z = d3.zoom().scaleExtent([1, 14]).translateExtent([[0, 0], [m.W, m.H]]).on('zoom', (ev) => {
      m.zg.attr('transform', ev.transform); if (state) state.zoom = { x: ev.transform.x / m.W, y: ev.transform.y / m.W, k: ev.transform.k }; if (onZoom) onZoom(ev.transform.k);
    });
    m.svg.call(z);
    if (state && state.zoom) { const s = state.zoom; m.svg.call(z.transform, d3.zoomIdentity.translate(s.x * m.W, s.y * m.W).scale(s.k)); }
    return z;
  };

  /* Schematic corridor lines (departure area → arrival area). Not boat tracks. */
  H.CORRIDOR_LINES = [
    { c: 'Western Libya–Italy, Malta', r: 'Central', pts: [[12.4, 32.95], [12.6, 35.45]] },
    { c: 'Western Libya–Italy, Malta', r: 'Central', pts: [[13.2, 32.9], [14.4, 35.85]] },
    { c: 'Tunisia–Italy', r: 'Central', pts: [[10.8, 34.75], [12.55, 35.5]] },
    { c: 'Eastern Libya–Italy', r: 'Central', pts: [[20.1, 32.2], [16.6, 38.1]] },
    { c: 'Egypt–Italy', r: 'Central', pts: [[29.9, 31.3], [17.2, 38.6]] },
    { c: 'Algeria–Sardinia', r: 'Central', pts: [[7.8, 36.95], [8.6, 38.95]] },
    { c: 'Libya–Crete', r: 'Eastern', pts: [[23.95, 32.1], [24.7, 34.9]] },
    { c: 'Türkiye–Greece (Aegean)', r: 'Eastern', pts: [[26.85, 38.85], [26.45, 39.15]] },
    { c: 'Türkiye–Greece (Aegean)', r: 'Eastern', pts: [[27.45, 37.0], [26.95, 36.95]] },
    { c: 'Lebanon, Syria–Cyprus', r: 'Eastern', pts: [[35.8, 34.45], [33.65, 34.95]] },
    { c: 'Morocco–Spain (Alboran, Strait)', r: 'Western', pts: [[-3.0, 35.2], [-3.5, 36.7]] },
    { c: 'Morocco–Spain (Alboran, Strait)', r: 'Western', pts: [[-5.75, 35.85], [-5.6, 36.05]] },
    { c: 'Algeria–Spain', r: 'Western', pts: [[-0.6, 35.75], [-1.9, 36.8]] },
    { c: 'Algeria–Balearics, Sardinia', r: 'Western', pts: [[3.0, 36.8], [2.65, 39.45]] },
  ];
  /* Evidence-based routes. Each corridor line runs from a main departure area to a main landing area;
     its path bends through the weighted median position of the incidents recorded along it, so it follows
     where people actually died. Width = dead and missing in view. A badge sits where deaths concentrate;
     hover for figures, click to show only that corridor's incidents. */
  H.routePaths = (rows) => {
    const KM = 111.32, out = [];
    const proj = (o, p) => { const c = Math.cos(((o[1] + p[1]) / 2) * Math.PI / 180); return [(p[0] - o[0]) * KM * c, (p[1] - o[1]) * KM]; };
    const branches = H.CORRIDOR_LINES.map((l, i) => { const a = l.pts[0], b = l.pts[l.pts.length - 1], v = proj(a, b), L = Math.hypot(v[0], v[1]); return { i, l, a, b, ux: v[0] / L, uy: v[1] / L, L, hits: [] }; });
    rows.forEach((r) => {
      let best = null;
      branches.filter((br) => br.l.c === r.corridor).forEach((br) => {
        const q = proj(br.a, [r.lon, r.lat]), t = (q[0] * br.ux + q[1] * br.uy) / br.L, off = -q[0] * br.uy + q[1] * br.ux;
        const tt = Math.max(0, Math.min(1, t)), d = Math.hypot(off, (t - tt) * br.L);
        if (!best || d < best.d) best = { br, t: tt, off, d };
      });
      if (best && best.d < 220) best.br.hits.push({ t: best.t, off: best.off, w: r.total, r });
    });
    branches.forEach((br) => {
      if (!br.hits.length) return;
      const nb = br.L > 400 ? 6 : br.L > 150 ? 4 : 2, bins = d3.range(nb).map((k) => {
        const inBin = br.hits.filter((h) => h.t >= k / nb && (h.t < (k + 1) / nb || (k === nb - 1 && h.t <= 1))), w = d3.sum(inBin, (h) => h.w);
        let off = 0;
        if (inBin.length) { const srt = inBin.slice().sort((x, y) => x.off - y.off); let acc = 0; for (const h of srt) { acc += h.w; if (acc >= w / 2) { off = h.off; break; } } }
        const lim = 0.22 * br.L;  // a route may bend, not zigzag
        return { t: (k + 0.5) / nb, w, off: Math.max(-lim, Math.min(lim, off * Math.min(1, w / 30))) };
      });
      const sm = bins.map((b, k) => ({ ...b, off: 0.25 * (bins[k - 1] ? bins[k - 1].off : 0) + 0.5 * b.off + 0.25 * (bins[k + 1] ? bins[k + 1].off : 0) }));
      const c = Math.cos(br.a[1] * Math.PI / 180), at = (t, off) => [br.a[0] + (br.ux * t * br.L - br.uy * off) / (KM * c), br.a[1] + (br.uy * t * br.L + br.ux * off) / KM];
      const pts = [br.a, ...sm.map((b) => at(b.t, b.off)), br.b];
      const pk = sm.reduce((p, b) => (b.w > p.w ? b : p), sm[0]);
      out.push({ c: br.l.c, r: br.l.r, pts, peak: at(pk.t, pk.off), rows: br.hits.map((h) => h.r) });
    });
    return out;
  };
  H.drawCorridors = (m, routes, rows, onPick, picked) => {
    const g = m.zg.append('g').attr('class', 'routes');
    const paths = H.routePaths(rows.filter((r) => !r.coord_flag && r.lat != null && (!routes || routes.has(r.route))));
    const byC = d3.group(paths, (p) => p.c);
    const tot = (c) => d3.sum([...new Set(byC.get(c).flatMap((p) => p.rows))], (r) => r.total);
    const vmax = d3.max([...byC.keys()].map(tot)) || 1;
    const w = d3.scaleSqrt().domain([0, vmax]).range([1.2, Math.max(8, m.W / 90)]);
    const line = d3.line().curve(d3.curveBasis);
    const el = m.svg.node().parentNode, tt = H.tip(el);
    const info = (ev, c) => {
      const rs = [...new Set(byC.get(c).flatMap((p) => p.rows))], v = d3.sum(rs, (r) => r.total), miss = d3.sum(rs, (r) => r.missing || 0);
      const yrs = d3.rollups(rs, (x) => d3.sum(x, (r) => r.total), (r) => r.year).sort((a, b) => b[1] - a[1]);
      const [x, y] = d3.pointer(ev, el); tt.replaceChildren();
      H.line(tt, H.tc(c)).style.fontWeight = '600';
      H.line(tt, H.nf(v) + ' ' + H.t('dead_missing') + ' · ' + H.nf(rs.length) + ' ' + H.t('sel_incidents'));
      H.line(tt, H.pct(miss / v) + ' ' + H.t('sel_missing') + (yrs.length ? ' · ' + H.t('route_peak', { y: yrs[0][0] }) : ''), 'm');
      H.line(tt, H.t('route_click'), 'm');
      H.place(el, tt, x, y);
    };
    const hide = () => { tt.hidden = true; };
    byC.forEach((ps, c) => {
      const col = H.col(ps[0].r), on = !picked || picked === c, sw = w(tot(c));
      ps.forEach((p) => {
        const d = line(p.pts.map((q) => m.proj(q)));
        g.append('path').attr('d', d).style('fill', 'none').style('stroke', 'var(--bg)').style('stroke-width', sw + 3).style('stroke-linecap', 'round').style('stroke-opacity', on ? 0.9 : 0.3).style('vector-effect', 'non-scaling-stroke');
        g.append('path').attr('d', d).style('fill', 'none').style('stroke', col).style('stroke-width', sw).style('stroke-linecap', 'round').style('stroke-opacity', on ? 0.85 : 0.2).style('vector-effect', 'non-scaling-stroke').style('cursor', 'pointer')
          .on('pointerenter pointermove', (ev) => info(ev, c)).on('pointerleave', hide).on('click', (ev) => { ev.stopPropagation(); onPick && onPick(c); });
        const [sx, sy] = m.proj(p.pts[0]);
        g.append('circle').attr('cx', sx).attr('cy', sy).attr('r', 3).style('fill', 'var(--bg)').style('stroke', col).style('stroke-width', 1.5).style('opacity', on ? 1 : 0.3).style('vector-effect', 'non-scaling-stroke');
      });
      const best = ps.slice().sort((a, b) => b.rows.length - a.rows.length)[0], [bx, by] = m.proj(best.peak), v = tot(c);
      const br = 7 + 9 * Math.sqrt(v / vmax);
      const badge = g.append('g').attr('class', 'badge').attr('transform', `translate(${bx},${by})`).style('cursor', 'pointer').style('opacity', on ? 1 : 0.35)
        .on('pointerenter pointermove', (ev) => info(ev, c)).on('pointerleave', hide).on('click', (ev) => { ev.stopPropagation(); onPick && onPick(c); });
      badge.append('circle').attr('r', br).style('fill', col).style('stroke', 'var(--bg)').style('stroke-width', 1.5);
      badge.append('text').attr('text-anchor', 'middle').attr('dy', '0.35em').style('fill', '#fff').style('font-size', br > 11 ? '10.5px' : '9px').style('font-weight', 600)
        .text(v >= 1000 ? d3.format('.2~s')(v).replace('k', 'k') : v);
    });
    return g;
  };

  /* Heat map rows × columns of {row, col, v}. */
  H.heat = (el, cells, rowsOrder, cols, colLabel, aria) => {
    const W = Math.max(300, el.clientWidth - 2), m = { t: 22, r: 8, b: 6, l: Math.min(210, W * 0.38) }, ch = 22, Ht = m.t + rowsOrder.length * ch + m.b;
    el.replaceChildren();
    const svg = d3.select(el).append('svg').attr('width', W).attr('height', Ht).attr('viewBox', `0 0 ${W} ${Ht}`).attr('role', 'img').attr('aria-label', aria);
    const x = d3.scaleBand().domain(cols).range(document.dir === 'rtl' ? [W - m.l, m.r] : [m.l, W - m.r]).padding(0.06);
    const y = d3.scaleBand().domain(rowsOrder).range([m.t, Ht - m.b]).padding(0.08);
    const vmax = d3.max(cells, (d) => d.v) || 1, look = new Map(cells.map((d) => [d.row + '|' + d.col, d.v]));
    svg.append('g').selectAll('text').data(cols).join('text').attr('x', (d) => x(d) + x.bandwidth() / 2).attr('y', 14).attr('text-anchor', 'middle').style('font-size', '11px').text((d) => colLabel(d, x.bandwidth()));
    const rtl = document.dir === 'rtl';
    svg.append('g').selectAll('text').data(rowsOrder).join('text').attr('x', rtl ? W - m.l + 6 : m.l - 6).attr('y', (d) => y(d) + y.bandwidth() / 2 + 4)
      .attr('text-anchor', rtl ? 'start' : 'end').style('font-size', '11.5px').style('fill', 'var(--fg)').text((d) => { const s = H.tc(d); return s.length > 32 ? s.slice(0, 30) + '…' : s; });
    const tt = H.tip(el), all = [];
    rowsOrder.forEach((r) => cols.forEach((c) => all.push({ r, c, v: look.get(r + '|' + c) || 0 })));
    const g = svg.append('g').selectAll('g').data(all).join('g');
    g.append('rect').attr('x', (d) => x(d.c)).attr('y', (d) => y(d.r)).attr('width', x.bandwidth()).attr('height', y.bandwidth()).attr('rx', 2)
      .style('fill', (d) => (d.v ? 'var(--accent)' : 'var(--grid)')).style('fill-opacity', (d) => (d.v ? 0.1 + 0.9 * Math.sqrt(d.v / vmax) : 0.6));
    if (x.bandwidth() > 26) g.filter((d) => d.v > 0).append('text').attr('x', (d) => x(d.c) + x.bandwidth() / 2).attr('y', (d) => y(d.r) + y.bandwidth() / 2 + 4).attr('text-anchor', 'middle')
      .style('font-size', '10.5px').style('fill', (d) => (d.v / vmax > 0.3 ? '#fff' : 'var(--fg)')).text((d) => (d.v >= 1000 ? d3.format('.2s')(d.v) : d.v));
    g.on('pointerenter pointermove', (ev, d) => { const [px, py] = d3.pointer(ev, el); tt.replaceChildren(); H.line(tt, H.tc(d.r)).style.fontWeight = '600'; H.line(tt, colLabel(d.c, 99) + ': ' + H.nf(d.v) + ' ' + H.t('dead_missing')); H.place(el, tt, px, py); })
      .on('pointerleave', () => { tt.hidden = true; });
    const cv = new Map(cells.map((d) => [d.row + '|' + d.col, d.v]));
    H.dataTable(el, aria, ['', ...cols.map((cl) => colLabel(cl, 99))], rowsOrder.map((r) => [H.tc ? H.tc(r) : r, ...cols.map((cl) => H.nf(cv.get(r + '|' + cl) || 0))]));
  };

  H.hazardColor = (h) => H.cssVar('--hz-' + String(h).toLowerCase());
  H.HZ = ['Hazardous', 'Severe', 'Extreme'];

  // show the first n items of a long list and a button for the rest
  H.limitList = (list, n = 6) => {
    if (!list) return; const items = [...list.children]; const old = list.parentElement.querySelector(':scope > .rowsbtn.ll'); if (old) old.remove();
    if (items.length <= n + 2) return; let open = false;
    const b = document.createElement('button'); b.type = 'button'; b.className = 'chip rowsbtn ll';
    const set = () => { items.forEach((r, i) => { r.hidden = !open && i >= n; }); b.textContent = open ? H.t('wc_less') : H.t('rows_all', { n: items.length }); b.setAttribute('aria-expanded', String(open)); };
    b.addEventListener('click', () => { open = !open; set(); }); list.after(b); set();
  };
  // show the first n rows of a long table and a button for the rest
  H.limitRows = (table, n = 8) => {
    if (!table) return; const rows = [...table.querySelectorAll('tbody tr')]; const old = table.parentElement.querySelector(':scope > .rowsbtn'); if (old) old.remove();
    if (rows.length <= n + 2) return; let open = false;
    const b = document.createElement('button'); b.type = 'button'; b.className = 'chip rowsbtn';
    const set = () => { rows.forEach((r, i) => { r.hidden = !open && i >= n; }); b.textContent = open ? H.t('wc_less') : H.t('rows_all', { n: rows.length }); b.setAttribute('aria-expanded', String(open)); };
    b.addEventListener('click', () => { open = !open; set(); }); table.after(b); set();
  };
})();
