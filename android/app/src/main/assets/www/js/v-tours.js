'use strict';
/* zeilen: wie viele Touren die Liste gerade zeigt (2.24.0: zuerst 100, dann „Weitere Touren anzeigen“; bleibt beim Zurückkehren aus einer Tour erhalten) */
const TourUI = { filter: { q: '', sport: '', fav: false, mehrfach: false, year: '', region: '', stars: '', sort: '' }, zeilen: 100, SCHRITT: 100, offen: new Set() };
/* 2.31.0: Wiederholungen bündeln. TourUI.offen: welche Bündel aufgeklappt sind (Kennung der neuesten Tour der Strecke; bleibt beim Neuaufbau und beim Zurückkehren erhalten).
   Der Schalter „Wiederholungen bündeln“ steht im Filter-Blatt, gespeichert als Einstellung `tourBuendeln` (Vorgabe an). */
TourUI.buendeln = () => Set_.get('tourBuendeln') !== false;
/** Bündel aus den sichtbaren Touren `ts` (in Listenreihenfolge): Jede Strecke mit mindestens zwei sichtbaren Touren wird ein Eintrag { t: neueste, bundle: [Touren, neueste zuerst] } an der Stelle der ersten;
    alle anderen bleiben { t }. gruppeVon(id) liefert die Strecken-Gruppe der Tour oder nichts. Eine einzelne sichtbare Tour bleibt eine normale Zeile. */
TourUI.buendel = function (ts, gruppeVon) {
  const mem = new Map();
  for (const t of ts) { const g = gruppeVon(t.id); if (g) { let l = mem.get(g); if (!l) mem.set(g, l = []); l.push(t); } }
  const out = [], schon = new Set();
  for (const t of ts) {
    const g = gruppeVon(t.id), l = g && mem.get(g);
    if (!l || l.length < 2) { out.push({ t }); continue; }
    if (schon.has(g)) continue;
    schon.add(g);
    const b = l.slice().sort((a, c) => (c.start || 0) - (a.start || 0) || (a.id < c.id ? -1 : 1));
    out.push({ t: b[0], bundle: b });
  }
  return out;
};

/** 2.24.1: Tour löschen – ein Weg für Tourseite und Planung, für gemachte und geplante Touren: dieselbe Rückfrage (Titel „Tour „…“ löschen?“, Hinweis auf die Sicherung),
    dieselbe Meldung. Gibt true zurück, wenn gelöscht wurde. Die App merkt sich das Löschen: Holen aus Komoot, Strava, Zepp oder Meine Touren und Importe legen die Tour nicht still wieder an. */
TourUI.loeschen = async function (t) {
  const geplant = t.status === 'planned', quelle = ['komoot', 'strava', 'zepp', 'mt'].includes(t.src) ? Tours.QUELLE[t.src] : '';
  const text = (geplant ? 'Die geplante Tour wird von diesem Handy gelöscht.' : 'Die Tour wird von diesem Handy gelöscht. Die Fotos bleiben erhalten.')
    + (quelle ? ' Beim Holen aus ' + quelle + ' kommt sie nicht wieder.' : '') + ' Zurückholen lässt sie sich nur aus einer Sicherung.';
  if (!await confirmBox((geplant ? 'Geplante Tour „' : 'Tour „') + t.name + '“ löschen?', text, 'Löschen')) return false;
  try { await Tours.loesche(t.id); } catch (e) { toastFehler('Löschen', e); return false; }
  toast(geplant ? 'Geplante Tour gelöscht' : 'Tour gelöscht');
  return true;
};

/** Umriss der Strecke als kleines Bild. `box` setzt die Größe (Vorgabe: Kachel in der Liste). */
function previewSvg(pts, color, box) {
  const W = (box && box.w) || 84, H = (box && box.h) || 64, pad = (box && box.pad) || 8, sw = (box && box.sw) || 2.4;
  const sp = Geo.simplify(pts, Math.max(5, Geo.dist(pts[0].lat, pts[0].lon, pts[pts.length - 1].lat, pts[pts.length - 1].lon) / 200 || 5));
  const b = Geo.bbox(sp), k = Math.cos((b[0] + b[2]) / 2 * Math.PI / 180);
  const w = (b[3] - b[1]) * k || 1e-5, hh = (b[2] - b[0]) || 1e-5, s = Math.min((W - pad * 2) / w, (H - pad * 2) / hh);
  const ox = (W - w * s) / 2, oy = (H - hh * s) / 2;
  const d = sp.map((p, i) => (i && !p.newSeg ? 'L' : 'M') + (ox + (p.lon - b[1]) * k * s).toFixed(1) + ' ' + (oy + (b[2] - p.lat) * s).toFixed(1)).join('');
  let ends = '';
  if (box && box.ends) {
    const at = p => [ox + (p.lon - b[1]) * k * s, oy + (b[2] - p.lat) * s], a = at(sp[0]), z = at(sp[sp.length - 1]), r = box.ends;
    ends = `<circle cx="${a[0].toFixed(1)}" cy="${a[1].toFixed(1)}" r="${r}" fill="${box.endsA || '#fff'}" stroke="${color}" stroke-width="${(r / 2.2).toFixed(1)}"/><circle cx="${z[0].toFixed(1)}" cy="${z[1].toFixed(1)}" r="${r}" fill="${color}" stroke="${box.endsA || '#fff'}" stroke-width="${(r / 2.2).toFixed(1)}"/>`;
  }
  return `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-hidden="true"><path d="${d}" fill="none" stroke="${color}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"/>${ends}</svg>`;
}

/** Erstes Foto der Tour ohne erkannte oder markierte Person (höchstens 12 prüfen; unbekannt zählt als brauchbar). Sind es nur Personenfotos, das erste; null nur ohne Fotos. */
async function pickPhoto(tid) {
  const ps = (await DB.byIndex('photos', 'tour', tid)).filter(p => !p.video).sort((a, b) => a.ts - b.ts);
  for (const p of ps.slice(0, 12)) {
    if (PersonenCalc.braucht(p) && Native.available()) await Personen.erkenne(p);      // 2.28.1: gemerkt am Foto (frisch gelesen); Fehler: nicht merken, später neu versuchen
    if (!PersonenCalc.mitPerson(p)) return p;
  }
  return ps[0] || null;      // lauter Personenfotos: lieber eins zeigen als nur die Strecke (die Tour hat ja Fotos)
}

/** Kartenausschnitt mit Track als JPEG-dataURL; wirft bei jedem Problem (offline, fehlende Kachel), dann bleibt es bei der Zeichnung.
    o: { w, h, pad, padTop, padBottom } – mit größerem unteren Rand rückt die Strecke nach oben (Platz für Schrift auf dem Bild). */
async function tileMapImage(t, pts, o) {
  o = o || {};
  const W = o.w || 560, H = o.h || 224, pad = o.pad || 28, pT = o.padTop != null ? o.padTop : pad, pB = o.padBottom != null ? o.padBottom : pad, T = 256;
  MapKit.init();
  const lay = MapKit.layer(), tpl = lay._url, zmax = Math.min(15, lay.options.maxZoom || 15);
  if (!window.caches || /\{s\}/.test(tpl)) throw 0;
  const sp = Geo.simplify(pts, 5), b = Geo.bbox(sp);
  const wx = (lon, z) => (lon + 180) / 360 * T * 2 ** z;
  const wy = (lat, z) => (1 - Math.log(Math.tan(lat * Math.PI / 180) + 1 / Math.cos(lat * Math.PI / 180)) / Math.PI) / 2 * T * 2 ** z;
  let z = zmax;
  while (z > 3 && (wx(b[3], z) - wx(b[1], z) > W - pad * 2 || wy(b[0], z) - wy(b[2], z) > H - pT - pB)) z--;
  const ox = (wx(b[1], z) + wx(b[3], z)) / 2 - W / 2, oy = (wy(b[0], z) + wy(b[2], z)) / 2 - (pT + (H - pT - pB) / 2), n = 2 ** z;
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d'), c = await caches.open(MapKit.cacheName), jobs = [];
  for (let x = Math.floor(ox / T); x <= Math.floor((ox + W - 1) / T); x++) for (let y = Math.floor(oy / T); y <= Math.floor((oy + H - 1) / T); y++) {
    if (y < 0 || y >= n) continue;
    const url = tpl.replace('{z}', z).replace('{x}', ((x % n) + n) % n).replace('{y}', y);
    jobs.push((async () => {
      let r = await c.match(url);
      if (!r) { r = await fetch(url, { mode: 'cors' }); if (!r.ok) throw 0; if (MapKit.merken() && !r.headers.get('X-MT-Offline')) c.put(url, r.clone()).then(MapKit.gemerkt, () => {}); }
      const bmp = await createImageBitmap(await r.blob());
      g.drawImage(bmp, Math.round(x * T - ox), Math.round(y * T - oy)); if (bmp.close) bmp.close();
    })());
  }
  await Promise.all(jobs);
  const at = p => [wx(p.lon, z) - ox, wy(p.lat, z) - oy], col = MapKit.routeColor(t.sport, '#2e7d32');
  g.fillStyle = 'rgba(10,30,31,' + (o.dim != null ? o.dim : .18) + ')'; g.fillRect(0, 0, W, H);
  g.lineCap = g.lineJoin = 'round';
  const line = (w, st) => { g.beginPath(); sp.forEach((p, i) => { const q = at(p); if (i && !p.newSeg) g.lineTo(q[0], q[1]); else g.moveTo(q[0], q[1]); }); g.lineWidth = w; g.strokeStyle = st; g.stroke(); };
  const lw = W / 560;      // Strichstärken wachsen mit dem Bild
  line(8 * lw, '#fff'); line(4.5 * lw, col);
  [[sp[0], '#fff', col], [sp[sp.length - 1], col, '#fff']].forEach(([p, f, s]) => { const q = at(p); g.beginPath(); g.arc(q[0], q[1], 7 * lw, 0, 7); g.fillStyle = f; g.fill(); g.lineWidth = 3 * lw; g.strokeStyle = s; g.stroke(); });
  return cv.toDataURL('image/jpeg', 0.72);
}

Views['/'] = async root => {
  const F_ = TourUI.filter;
  const all = (await Tours.list()).filter(t => !t.hidden);
  const photos = await DB.all('photos');
  const pc = {}; photos.forEach(p => { if (p.tour) pc[p.tour] = (pc[p.tour] || 0) + 1; });
  const years = [...new Set(all.map(t => new Date(t.start).getFullYear()))].sort((a, b) => b - a);
  const cells = await DB.kvGet('regionCells', {});
  const stageOf = {};      // Tour-ID → „Tag 2 · Etappe 2/5“ (kommt etwas später, weil die Zielpunkte erst gelesen werden)
  const list = h('div', { class: 'tours' }), sum = h('div', { class: 'sumline' });
  const malN = new Map(), malG = new Map();      // 2.29.0: Tour-Kennung → wie oft die Strecke gemacht wurde / die Gruppe (kommt etwas später, nach der Rechnung im Hintergrund)
  let malFertig = false;
  const chips = UI.chips([]);
  // Miniaturen: Foto, sonst die Strecke. Die Wahl je Tour wird gemerkt, damit die Liste beim nächsten Mal sofort steht.
  const tilebg = await DB.kvGet('tilebg', {});
  let saveT = 0;
  const saveBg = () => { if (!saveT) saveT = setTimeout(() => { saveT = 0; DB.kvSet('tilebg', tilebg).catch(() => {}); }, 1500); };
  const io = new IntersectionObserver(es => es.forEach(e => {
    if (!e.isIntersecting) return; io.unobserve(e.target);
    UI.thumb(e.target, e.target.__t, tilebg, saveBg).catch(() => { /* Zeile bleibt ohne Bild */ });
  }), { rootMargin: '300px' });
  let qT = 0;
  const q = h('input', { type: 'search', placeholder: 'Touren suchen …', value: F_.q, 'aria-label': 'Touren suchen', oninput: e => { F_.q = e.target.value; clearTimeout(qT); qT = setTimeout(() => draw(), 150); }, onsearch: () => { clearTimeout(qT); draw(); } });      // 2.24.0: Eingabe entprellt (150 ms), Enter und das Löschkreuz sofort
  // Selten gebraucht (Jahr, Region): hinter „Filter“, der Zähler zeigt, wie viele davon gesetzt sind
  const yearSel = h('select', { 'aria-label': 'Jahr', onchange: e => { F_.year = e.target.value; draw(); } }, h('option', { value: '' }, 'Gesamte Zeit'), years.map(y => h('option', { value: y, selected: String(y) === String(F_.year) }, y)));
  const regSel = h('select', { 'aria-label': 'Region', onchange: e => { F_.region = e.target.value; draw(); } });
  const regFld = h('label', { class: 'fld' }, 'Region', regSel);
  const starSel = h('select', { 'aria-label': 'Bewertung', id: 'filterstars', onchange: e => { F_.stars = e.target.value; draw(); } }, [['', 'Alle Bewertungen'], ['3', 'ab 3 Sternen'], ['4', 'ab 4 Sternen'], ['5', '5 Sterne']].map(([v, l]) => h('option', { value: v, selected: String(F_.stars) === v }, l)));
  const sortSel = h('select', { 'aria-label': 'Sortierung', id: 'filtersort', onchange: e => { F_.sort = e.target.value; draw(); } }, [['', 'Neueste zuerst'], ['haeufig', 'Häufigkeit (meistgemachte Strecken zuerst)']].map(([v, l]) => h('option', { value: v, selected: F_.sort === v }, l)));
  const fbtn = h('button', { class: 'btn sm fbtn', id: 'filterbtn', onclick: filterSheet });
  const fillRegions = () => {
    const n = {}; all.forEach(t => { const r = Reisen.regionOf(t, cells); if (r) n[r] = (n[r] || 0) + 1; });
    regSel.innerHTML = ''; regSel.append(h('option', { value: '' }, 'Alle Regionen'), ...Object.keys(n).sort((a, b) => a.localeCompare(b, 'de')).map(r => h('option', { value: r, selected: r === F_.region }, r + ' (' + n[r] + ')')));
    regSel.hidden = regFld.hidden = Object.keys(n).length < 2;
  };
  function filterSheet() {
    const s = sheet('Filter', h('div', null, h('label', { class: 'fld' }, 'Jahr', yearSel), regFld, h('label', { class: 'fld' }, 'Bewertung', starSel), h('label', { class: 'fld' }, 'Sortierung', sortSel),
      regSel.hidden ? h('p', { class: 'muted small' }, 'Regionen erscheinen hier, sobald Touren in mindestens zwei Gebieten liegen.') : null,
      h('div', { class: 'fld' }, UI.toggle('Wiederholungen bündeln', TourUI.buendeln(), on => { Set_.set('tourBuendeln', on).catch(() => {}); draw(true); }, { id: 'f-buendeln' }),
        h('p', { class: 'muted small' }, 'Touren auf derselben Strecke stehen in einer Zeile. Antippen zeigt die einzelnen Touren.')),
      h('div', { class: 'row end' },
        h('button', { class: 'btn', onclick: () => { F_.year = ''; F_.region = ''; F_.stars = ''; F_.sort = ''; yearSel.value = ''; regSel.value = ''; starSel.value = ''; sortSel.value = ''; draw(); } }, 'Zurücksetzen'),
        h('button', { class: 'btn pri', id: 'filterok', onclick: () => s.close() }, 'Fertig'))));
  }
  function addMenu() {
    UI.menu('Neue Tour', [
      ['route', 'Tour planen', () => Nav.go('/plan'), 'Route auf der Karte zeichnen', 'newplan'],
      ['download', 'Touren importieren', () => Nav.go('/import'), MTCalc.importSub(MT.aktiv()), 'newimport'],
      ['rec', 'Aufzeichnung starten', () => Nav.go('/rec'), 'Mit GPS mitschreiben', 'newrec']]);
  }
  const moreBtn = h('button', { class: 'btn', id: 'tours-mehr' });
  /** 2.31.0: Bündelzeile: eine Zeile für die sichtbaren Touren derselben Strecke – Name und Zahlen der neuesten Tour, „n-mal gemacht · zuletzt …“, Tipp klappt die einzelnen Touren auf (Datum, Strecke, Aufstieg, Dauer).
      Die Zeile hat bewusst keinen Auswahlkreis und keine Löschen-Aktion: Jede Tour darunter öffnet sich wie bisher; Sammelaktionen gelten nie für das ganze Bündel. */
  const buendelZeile = tb => {
    const t = tb[0], key = t.id, n = tb.length, pid = 'bu-' + key;
    const pv = h('span', { class: 'tr-pv' }); pv.__t = t; io.observe(pv);
    const kopf = h('button', { type: 'button', class: 'bundle-head', 'aria-expanded': TourUI.offen.has(key) ? 'true' : 'false', 'aria-controls': pid, 'data-ids': tb.map(x => x.id).join(' ') },
      pv, h('span', { class: 'tb' },
        h('b', null, t.name),
        h('small', null, Strecken.mal(n) + ' gemacht · zuletzt ' + F.date(t.start) + ' · ' + Sports.label(t.sport)),
        h('span', { class: 'met' }, h('span', null, F.km(t.dist)), t.up ? h('span', null, '↑ ' + F.m(t.up)) : null, t.dur ? h('span', null, F.dur(t.dur)) : null, StreckenUI.kennzeichen(n, fehlen(t), t.name))),
      h('span', { class: 'bundle-chev', 'aria-hidden': 'true', html: Ico.svg('next', 20) }));
    const panel = h('div', { class: 'bundle-panel', id: pid, role: 'group', 'aria-label': 'Touren auf dieser Strecke', hidden: !TourUI.offen.has(key) });
    const fuelle = () => {
      if (panel.firstChild) return;
      tb.forEach(x => panel.append(h('a', { class: 'btour', href: '#/tour/' + x.id },
        h('b', null, F.date(x.start)),
        h('span', { class: 'met' }, h('span', null, F.km(x.dist)), x.up ? h('span', null, '↑ ' + F.m(x.up)) : null, x.dur ? h('span', null, F.dur(x.dur)) : null),
        x.name !== t.name ? h('small', null, x.name) : null)));
    };
    if (TourUI.offen.has(key)) fuelle();
    kopf.onclick = () => {
      const auf = panel.hidden;
      if (auf) { fuelle(); TourUI.offen.add(key); } else TourUI.offen.delete(key);
      panel.hidden = !auf; kopf.setAttribute('aria-expanded', auf ? 'true' : 'false');
    };
    return h('div', { class: 'bundle', 'data-key': key }, kopf, panel);
  };
  /** 2.32.0: Touren der Strecke von t, die in der gerade gefilterten Liste fehlen (Suche, Filter); leer, wenn alle sichtbar sind oder die Gruppen noch nicht berechnet sind. */
  let sichtbar = new Set();
  const fehlen = t => { const g = malG.get(t.id); return g ? Strecken.ausgeblendet(g, sichtbar) : []; };
  const mehrChip = () => UI.chip('Mehrfach gelaufen', F_.mehrfach, () => { F_.mehrfach = !F_.mehrfach; draw(); }, { id: 'f-mehrfach' });
  const draw = keep => {
    if (keep !== true) TourUI.zeilen = TourUI.SCHRITT;      // Suche, Filter oder Auswahl geändert: wieder von vorn
    chips.innerHTML = '';
    const chip = (label, on, fn) => chips.append(UI.chip(label, on, fn));
    chip('★ Lieblingstouren', F_.fav, () => { F_.fav = !F_.fav; draw(); });      // 2.20.0: „Favoriten“ heißen nur noch die Favoriten-Sportarten
    chips.append(h('a', { class: 'chip', id: 'f-geplant', href: '#/geplant', 'aria-label': 'Geplant – Seite „Planen“ öffnen' }, 'Geplant ›'));      // 2.44.0: kein Filter mehr, sondern der Weg zur Seite „Planen“ (geplante Touren stehen nur dort)
    if (malN.size || F_.mehrfach) chips.append(mehrChip());      // 2.29.0: erscheint, sobald es eine mehrfach gemachte Strecke gibt
    // 2.19.1: dieselbe Auswahl wie auf der Karte (StatGruppen.chipAuswahl): „Alle Sportarten“, Statistik-Gruppen, dann Sportarten mit Touren nach Kategorien, mit Farbpunkt
    const grS = StatGruppen.aktuell();
    if (F_.sport && !StatGruppen.gueltig(F_.sport, grS)) F_.sport = '';
    chips.append(...UI.sportChips(StatGruppen.chipAuswahl(all.map(t => t.sport), grS), F_.sport, k => { F_.sport = k; draw(); }));
    const nf = (F_.year ? 1 : 0) + (F_.region ? 1 : 0) + (F_.stars ? 1 : 0) + (F_.sort ? 1 : 0);
    fbtn.innerHTML = Ico.svg('filter') + '<span>Filter</span>' + (nf ? '<i>' + nf + '</i>' : '');
    fbtn.setAttribute('aria-label', nf ? 'Filter, ' + nf + ' gesetzt' : 'Filter');
    const ql = F_.q.trim().toLowerCase();
    const ts = all.filter(t => t.status !== 'planned' && StatGruppen.passt(F_.sport, t.sport, grS) && (!F_.fav || t.fav) && (!F_.mehrfach || malN.has(t.id))
      && (!F_.year || String(new Date(t.start).getFullYear()) === String(F_.year)) && (!F_.region || Reisen.regionOf(t, cells) === F_.region) && (!F_.stars || Abgleich.sterne(t) >= +F_.stars) && (!ql || (t.name + ' ' + (t.note || '') + ' ' + Sports.label(t.sport)).toLowerCase().includes(ql)));
    sichtbar = new Set(ts.map(t => t.id));      // 2.32.0
    list.innerHTML = '';
    if (F_.sort === 'haeufig' && malFertig) ts.sort((a, b) => {      // 2.29.0: meistgemachte Strecken zuerst; eine Strecke bleibt beisammen, darin neueste zuerst
      const na = malN.get(a.id) || 1, nb = malN.get(b.id) || 1; if (na !== nb) return nb - na;
      const ga = malG.get(a.id), gb = malG.get(b.id); if (ga !== gb && ga && gb) return ga.tour.id < gb.tour.id ? -1 : 1;
      return (b.start || 0) - (a.start || 0);
    });
    const nachHaeufig = F_.sort === 'haeufig' && malFertig;
    const d = ts.reduce((a, t) => a + t.dist, 0), u = ts.reduce((a, t) => a + (t.up || 0), 0);
    sum.textContent = ts.length ? `${ts.length} ${ts.length === 1 ? 'Tour' : 'Touren'} · ${F.km(d)} · ↑ ${F.m(u)}` : '';
    if (!malFertig && (F_.sort === 'haeufig' || F_.mehrfach) && all.length) {
      if (F_.mehrfach) { sum.textContent = ''; list.append(h('p', { class: 'muted', id: 'mehr-rechnet' }, 'Mehrfach gelaufene Strecken werden berechnet …')); return; }
      sum.textContent += (sum.textContent ? ' · ' : '') + 'Häufigkeit wird berechnet …';
    }
    if (!ts.length) {
      if (!all.some(t => t.status !== 'planned')) list.append(welcomeHero());      // 2.44.0: nur geplante Touren zählen hier nicht
      else if (F_.mehrfach && !ql && !F_.sport && !F_.fav && !nf) list.append(UI.empty({ icon: 'loop', title: 'Noch keine Strecke mehrfach gelaufen', text: 'Sobald du eine Strecke zum zweiten Mal gehst oder fährst, erscheint sie hier.', actions: [h('button', { class: 'btn', id: 'mehr-reset', onclick: () => { F_.mehrfach = false; draw(); } }, 'Filter zurücksetzen')] }));
      else list.append(UI.empty({ icon: 'search', title: 'Keine Tour gefunden', text: 'Zu dieser Suche und diesen Filtern passt keine Tour.',
        actions: [h('button', { class: 'btn', onclick: () => { Object.assign(F_, { q: '', sport: '', fav: false, mehrfach: false, year: '', region: '', stars: '', sort: '' }); q.value = ''; yearSel.value = ''; regSel.value = ''; starSel.value = ''; sortSel.value = ''; draw(); } }, 'Suche und Filter zurücksetzen')] }));
      return;
    }
    // 2.31.0: Touren einer Strecke, die in dieser Liste mindestens zweimal sichtbar sind, stehen als ein Bündel da (Zahlen der neuesten Tour, aufklappbar)
    const eintraege = TourUI.buendeln() && malFertig && malG.size ? TourUI.buendel(ts, id => malG.get(id)) : ts.map(t => ({ t }));
    const groups = []; let g = null;
    eintraege.forEach(e => {
      const t = e.t, mn = malN.get(t.id) || 1;
      const mo = nachHaeufig ? (mn > 1 ? Strecken.mal(mn) + ' gemacht' : 'Nur einmal gemacht') : t.start ? new Date(t.start).toLocaleDateString('de-DE', { month: 'long', year: 'numeric' }) : 'Ohne Datum';
      if (!g || g.mo !== mo) groups.push(g = { mo, ts: [] });
      g.ts.push(e);
    });
    const alleTouren = es => es.flatMap(e => e.bundle || [e.t]);
    // 2.24.0: nicht alle Zeilen auf einmal – zuerst TourUI.zeilen (100), der Rest auf Wunsch; die Monatsüberschriften zählen trotzdem alle Touren des Monats
    const items = groups.flatMap(g => g.ts.map((e, i) => ({ e, t: e.t, g, kopf: i === 0 })));
    const restTouren = von => items.slice(von).reduce((a, it) => a + (it.e.bundle ? it.e.bundle.length : 1), 0);
    let gezeigt = 0;
    const zeige = n => {
      moreBtn.remove();
      for (const end = Math.min(items.length, gezeigt + n); gezeigt < end; gezeigt++) {
        const { e, t, g, kopf } = items[gezeigt];
        if (kopf) { const mt = alleTouren(g.ts); list.append(h('h3', { class: 'month' }, g.mo, h('small', null, (mt.length === 1 ? '1 Tour' : mt.length + ' Touren') + ' · ' + F.km(mt.reduce((a, x) => a + x.dist, 0))))); }
        if (e.bundle) { list.append(buendelZeile(e.bundle)); continue; }
        const zeile = UI.tourRow(t, { io, photos: pc[t.id], stage: stageOf[t.id], mal: malN.get(t.id), malHid: fehlen(t) });
        list.append(zeile);      // 2.44.0: geplante Touren stehen nicht mehr in dieser Liste, sondern auf der Seite „Planen“ (dort auch Löschen)
      }
      TourUI.zeilen = Math.max(TourUI.zeilen, gezeigt);
      if (gezeigt < items.length) { moreBtn.textContent = 'Weitere Touren anzeigen (' + restTouren(gezeigt) + ')'; list.append(moreBtn); }
    };
    moreBtn.onclick = () => { const y = $('#view').scrollTop; zeige(TourUI.SCHRITT); $('#view').scrollTop = y; };
    zeige(Math.max(TourUI.zeilen, TourUI.SCHRITT));
  };
  root.append(topbar('Touren', { actions: [h('a', { class: 'btn sm hbtn', id: 'tomap', hidden: !all.length, href: '#/map', html: Ico.svg('map') + '<span>Karte</span>' }),
    h('button', { class: 'ico', id: 'touradd', 'aria-label': 'Neue Tour: planen, importieren oder aufzeichnen', onclick: addMenu }, '＋')] }),
    h('div', { class: 'filters', hidden: !all.length }, h('div', { class: 'row' }, q, fbtn), chips, sum), list);      // 2.24.0: ohne Touren nur der Willkommens-Leerzustand, keine Suche, Filter und Karte
  /** Liste neu aufbauen, ohne dass die gerade gelesene Stelle wegspringt: die erste (teilweise) sichtbare Tour merken und nach dem Aufbau auf dieselbe Höhe schieben. */
  const neuZeichnenMitHalt = () => {
    const v = $('#view'); if (!v || !v.scrollTop) { draw(true); return; }
    const oben = v.getBoundingClientRect().top; let id = null, off = 0;
    for (const el of list.querySelectorAll('a.tour, .bundle-head')) { const r = el.getBoundingClientRect(); if (r.bottom > oben + 1) { id = el.classList.contains('tour') ? el.getAttribute('href').split('/').pop() : el.dataset.ids.split(' ')[0]; off = r.top - oben; break; } }
    draw(true);
    if (!id) return;
    const ziel = list.querySelector('a.tour[href="#/tour/' + id + '"]') || [...list.querySelectorAll('.bundle-head')].find(b => b.dataset.ids.split(' ').includes(id));
    if (ziel) v.scrollTop += ziel.getBoundingClientRect().top - oben - off;
  };
  fillRegions(); draw(true);
  let gone = false;
  // 2.29.0: Gruppen „gleiche Strecke“ (einmal für den ganzen Bestand, im Hintergrund): die Liste steht schon, Kennzeichen „3×“, der Filter „Mehrfach gelaufen“ und die Sortierung kommen nach
  if (all.some(t => t.status !== 'planned')) Tours.streckenGruppen().then(au => {
    if (gone) return;
    malFertig = true;
    if (au) au.byTour.forEach((g, id) => { malN.set(id, g.n); malG.set(id, g); });
    if (F_.mehrfach || F_.sort === 'haeufig') { draw(true); return; }
    if (TourUI.buendeln() && malG.size) { neuZeichnenMitHalt(); return; }      // 2.31.0: Bündel entstehen jetzt; die Stelle, an der gelesen wird, bleibt stehen
    list.querySelectorAll('a.tour').forEach(a => { const n = malN.get(a.getAttribute('href').split('/').pop()), met = a.querySelector('.met'); if (n > 1 && met && !met.querySelector('.mal')) { const t = all.find(x => x.id === a.getAttribute('href').split('/').pop()); met.append(StreckenUI.kennzeichen(n, t ? fehlen(t) : [], t && t.name)); } });
    if (malN.size && !chips.querySelector('#f-mehrfach') && chips.children[1]) chips.children[1].after(mehrChip());
  }).catch(e => { malFertig = true; console.error('Mehrfach gelaufen', e); });      // 2.44.1: Fehler nicht mehr verschlucken
  Reisen.resolveRegions(all, cells, () => { if (!gone) { fillRegions(); if (F_.region) draw(true); } }, () => gone);
  // Etappen („Tag 2 · Etappe 2/5“) kommen später: nur die betroffenen Zeilen ergänzen, die Liste nicht noch einmal aufbauen (2.24.0)
  Reisen.multiday(all).then(ms => { if (gone || !ms.length) return; ms.forEach(r => r.tours.forEach(q => {
    const txt = Reisen.stage(r, q); stageOf[q.id] = txt;
    const row = list.querySelector('a.tour[href="#/tour/' + q.id + '"] .tb'); if (!row || row.querySelector('.stage')) return;
    row.insertBefore(h('small', { class: 'stage' }, txt), row.querySelector('.met'));
  })); }).catch(() => {});
  return () => { gone = true; clearTimeout(qT); io.disconnect(); };
};

Views['/tour'] = async (root, [id, unter]) => {
  if (unter === 'flug') return FlugAnsicht.seite(root, id);      // 2.51.0: Sonderansicht „Flug“ der Gleitschirmflüge (js/v-gleitschirm.js)
  if (unter === 'ski') return SkiAnsicht.seite(root, id);      // 2.54.0: Sonderansicht „Ski“ der Skitage (js/v-ski.js)
  if (unter === 'uebersicht') return WanderAnsicht.seite(root, id);      // 2.57.0: Tagesübersicht für Wandern, Rad und andere Touren (js/v-wander.js)
  const t = await DB.get('tours', id);
  if (!t) { root.append(topbar('Tour', { back: true }), UI.empty({ title: 'Diese Tour gibt es nicht mehr', actions: [h('a', { class: 'btn', href: '#/' }, 'Zur Tourenliste')] })); return; }
  const pts = await Tours.points(id);
  const mtAn = MT.aktiv(), mtAcc = mtAn ? await DB.kvGet('mt', null) : null, mtTot = mtAn ? await NeuVerbinden.stand() : {};      // 2.5.0: „An Meine Touren senden“ nur bei bestehender Verbindung; 2.15.0: und nur bei „Mit Meine Touren zusammenarbeiten“
  let photos = (await DB.byIndex('photos', 'tour', id)).sort((a, b) => a.ts - b.ts);
  const mapEl = h('div', { class: 'map tmap under' });
  const body = h('div', { class: 'tourp' });
  const title = h('h1', null, t.name);
  // Zurück und Lieblingstour schweben auf der Karte; der Titel steht darunter auf dem Papier.
  // 2.43.0: Das Sammelmenü „⋮“ gibt es nicht mehr – alle Aktionen liegen hinter den drei Knöpfen unter dem Titel: Ansehen, Bearbeiten, Teilen & Export (wie in Meine Touren).
  root.append(h('header', { class: 'top over' }, h('button', { class: 'ico', 'aria-label': 'Zurück', onclick: () => Nav.back() }, '←'), h('span', { class: 'sp' }),
    h('button', { class: 'ico', 'aria-label': 'Lieblingstour', 'aria-pressed': t.fav ? 'true' : 'false', onclick: async e => { t.fav = !t.fav; await Tours.save(t); fav.textContent = t.fav ? '★' : '☆'; e.currentTarget.setAttribute('aria-pressed', t.fav ? 'true' : 'false'); toast(t.fav ? 'Als Lieblingstour gemerkt' : 'Keine Lieblingstour mehr'); } }, h('span', { id: 'fav' }, t.fav ? '★' : '☆'))), mapEl, body);
  const fav = $('#fav');
  let buchTreffer = [];      // 2.27.0: Buchtouren, denen diese Tour folgt (höchstens zwei)
  async function rename() { const n = await askText('Name der Tour', 'Name', t.name, 'Speichern'); if (n == null || !n.trim()) return; const r = OrdnerCalc.pruefeTour(n); if (r.fehler) { toastFehler('Umbenennen', r.fehler); return; } t.name = r.name; await Tours.save(t); title.textContent = t.name; }      // 2.25.0: gleiche Prüfung wie auf der Seite „Geplante Touren“ (Länge)

  const map = MapKit.create(mapEl);
  const layer = MapKit.line(pts, MapKit.routeColor(t.sport, '#2e7d32'), 5).addTo(map);
  if (pts.length) {
    MapKit.dot(pts[0].lat, pts[0].lon, '#2e7d32', 'S').addTo(map); MapKit.dot(pts[pts.length - 1].lat, pts[pts.length - 1].lon, '#c62828', 'Z').addTo(map);
    map.fitBounds(layer.getBounds(), { paddingTopLeft: [28, 64], paddingBottomRight: [60, 28] });
  }
  const cursor = L.circleMarker([0, 0], { radius: 7, color: '#fff', weight: 2, fillColor: '#1565c0', fillOpacity: 1 });
  const pm = L.layerGroup().addTo(map);
  const drawPhotos = () => { pm.clearLayers(); photos.filter(p => p.lat != null).forEach(p => MapKit.photoMarker(p, () => Lightbox.open(photos, photos.indexOf(p))).addTo(pm)); };
  drawPhotos();
  (t.pins || []).filter(p => p.lat != null).forEach(p => MapKit.pin(p).addTo(pm));
  setTimeout(() => { try { if (map.getContainer().isConnected) map.invalidateSize(); } catch (e) { /* Ansicht schon verlassen */ } }, 200);

  /** Zahlen aus „Meine Touren“ (2.1.0), als leiser Satz unter den Angaben: Sind sie maßgeblich, steht die eigene Rechnung aus der Spur daneben – sonst nur, was Meine Touren nennt. */
  function mtInfo() {
    if (!mtAn || (t.upMt == null && t.distMt == null)) return null;      // 2.15.0: bei Aus gilt die eigene Rechnung, kein Hinweis
    const z = (up, dist) => [dist ? F.km(dist) : null, up != null ? '↑ ' + F.m(up) : null].filter(Boolean).join(' · ');
    const st = t.zMt ? Geo.stats(pts) : null, o = [];
    if (t.zMt) o.push('Strecke und Aufstieg stammen aus Meine Touren. Eigene Rechnung aus der Spur: ' + (z(Hoehe.brauchbar(st.nEle) ? st.up : null, st.dist) || '–') + '.');
    else if (t.upMt != null || t.distMt) o.push('Meine Touren nennt ' + z(t.upMt, t.distMt) + '.');
    return h('p', { class: 'muted small', id: 'mtinfo' }, o.join(' '));
  }
  /** Eigene Bewertung (2.2.0): fünf Sterne zum Antippen; derselbe Stern noch einmal nimmt sie zurück. Aus Meine Touren übernommene Sterne stehen hier ebenfalls
      (kein zweiter Satz mehr) – bis man sie in der App von Hand ändert. Tinte statt Gelb: Gelb gehört der Hauptaktion der Seite.
      2.43.0: kompakt in einer Zeile unter der Datumszeile (kleinere Sterne, Tippfläche je Stern weiter 48 px), ohne den sichtbaren Text „Noch nicht bewertet“ –
      der Stand steht für Bildschirmleser in #ratecap (aria-live); sichtbar bleibt nur der Zusatz „aus Meine Touren“. Die Knöpfe bleiben dieselben Elemente (Fokus bleibt). */
  function rateBox() {
    const wrap = h('div', { class: 'rate', id: 'rate', role: 'radiogroup', 'aria-label': 'Deine Bewertung' });
    const cap = h('span', { class: 'vh', id: 'ratecap', 'aria-live': 'polite' }), her = h('small', { class: 'muted', id: 'ratesrc' });
    const stars = [1, 2, 3, 4, 5].map(i => h('button', { class: 'star', role: 'radio', 'aria-label': i + (i === 1 ? ' Stern' : ' Sterne'), 'data-n': i,
      onclick: async () => { Abgleich.sterneSetzen(t, i); await Tours.save(t); draw(); } }));
    const draw = () => {
      const n = Abgleich.sterne(t), zus = MTCalc.sterneZusatz(t, mtAn);
      stars.forEach((b, k) => { const i = k + 1; b.classList.toggle('on', i <= n); b.setAttribute('aria-checked', i === n ? 'true' : 'false'); b.innerHTML = Ico.svg(i <= n ? 'star' : 'staro', 24); });
      cap.textContent = n ? n + ' von 5' + zus : 'Noch nicht bewertet';
      her.textContent = n ? zus.replace(/^\s*·\s*/, '') : ''; her.hidden = !her.textContent;
    };
    wrap.append(...stars, her, cap);
    draw();
    return wrap;
  }
  /** 2.43.0: Die drei Wege zu allen Aktionen der Tour – gleiche Wörter und Reihenfolge wie in Meine Touren. Jeder Knopf öffnet ein kurzes Blatt. */
  function wegeBox() {
    const k = (id, ico, text, fn) => h('button', { type: 'button', class: 'tweg', id, 'aria-haspopup': 'dialog', onclick: fn }, h('span', { class: 'tweg-i', html: Ico.svg(ico, 22) }), h('span', { class: 'tweg-t' }, text));
    return h('div', { class: 'twege', id: 'twege', role: 'group', 'aria-label': 'Aktionen der Tour' },
      k('tw-ansehen', 'eye', 'Ansehen', wegAnsehen), k('tw-bearbeiten', 'pencil', 'Bearbeiten', wegBearbeiten), k('tw-teilen', 'share', 'Teilen & Export', wegTeilen));
  }
  /** 2.43.0: Notiz zur Tour – eingeklappt eine schmale Zeile („Notiz hinzufügen“ bzw. der Anfang der Notiz, einzeilig gekürzt); Antippen klappt das Feld auf (Fokus ins Feld),
      nochmal Antippen, „Speichern“ oder das Verlassen der Seite speichert und klappt zu. Gleiches Muster wie der Kommentar zum Foto (KommentarUI) und wie in Meine Touren. */
  const Notiz = (() => {
    const ta = h('textarea', { rows: 3, id: 'tnote', 'aria-label': 'Notiz', placeholder: 'Was war besonders an dieser Tour?' });
    ta.value = t.note || '';
    const txt = h('span', { class: 'tnote-t' });
    const kopf = h('button', { type: 'button', class: 'tnote-kopf', id: 'tnote-kopf', 'aria-expanded': 'false', 'aria-controls': 'tnote-feld' },
      h('span', { class: 'tnote-i', html: Ico.svg('note', 20) }), txt, h('span', { class: 'tnote-c', 'aria-hidden': 'true', html: Ico.svg('next', 18) }));
    const feld = h('div', { class: 'tnote-feld', id: 'tnote-feld', hidden: true }, UI.autoHoehe(ta),
      h('div', { class: 'row end' }, h('button', { type: 'button', class: 'btn sm pri', id: 'tnote-save', onclick: () => zu() }, 'Speichern')));
    const zeile = () => {
      const kurz = String(t.note || '').replace(/\s+/g, ' ').trim(), offen = !feld.hidden;
      txt.textContent = offen ? 'Notiz' : kurz || 'Notiz hinzufügen';
      kopf.classList.toggle('has', !!kurz && !offen);
      kopf.setAttribute('aria-label', offen ? 'Notiz speichern und zuklappen' : kurz ? 'Notiz ändern: ' + kurz.slice(0, 120) : 'Notiz hinzufügen');
    };
    /** Änderung speichern; leise = ohne Meldung (Verlassen der Seite, App in den Hintergrund). Gibt true zurück, wenn sich etwas geändert hat. */
    const sichern = async leise => {
      const v = ta.value;
      if (v === (t.note || '')) return false;
      t.note = v;
      try { await Tours.save(t); if (!leise) toast('Notiz gespeichert'); } catch (e) { toastFehler('Notiz speichern', e); }
      return true;
    };
    const auf = () => {
      feld.hidden = false; kopf.setAttribute('aria-expanded', 'true'); zeile();
      try { ta.focus({ preventScroll: true }); ta.setSelectionRange(ta.value.length, ta.value.length); } catch (e) { /* egal */ }
      try { feld.scrollIntoView({ block: 'nearest' }); } catch (e) { /* egal */ }
    };
    const zu = async () => { feld.hidden = true; kopf.setAttribute('aria-expanded', 'false'); zeile(); await sichern(); zeile(); };
    kopf.addEventListener('click', () => { if (feld.hidden) auf(); else zu(); });
    ta.addEventListener('change', () => { sichern().then(zeile); });      // Feld verlassen (Tastatur zu, woandershin getippt): gespeichert, bleibt offen
    zeile();
    return { el: h('div', { class: 'tnote', id: 'tnote-box' }, kopf, feld), sichern };
  })();
  const notizWeg = () => { if (document.hidden) Notiz.sichern(true); };      // App in den Hintergrund: nichts Getipptes verlieren
  document.addEventListener('visibilitychange', notizWeg);
  // Die drei wichtigsten Zahlen groß, alles Weitere leise darunter
  const main = UI.figs([[F.km(t.dist), 'Strecke'], ['↑ ' + F.m(t.up), 'Aufstieg'], [t.dur ? F.dur(t.dur) : '–', 'Dauer']], { big: true, cls: 'tmain' });
  const more = UI.facts([['Abstieg', F.m(t.down)], ['Bewegungszeit', t.moving ? F.dur(t.moving) : '–'], ['Ø Tempo', t.moving ? F.speed(t.dist, t.moving) : '–'],
    ['Höchster Punkt', t.maxAlt != null ? F.m(t.maxAlt) : '–'], ['Tiefster Punkt', t.minAlt != null ? F.m(t.minAlt) : '–'],
    t.hrAvg ? ['Ø Puls', t.hrAvg + ' bpm'] : null, t.hrAvg ? ['Höchster Puls', t.hrMax + ' bpm'] : null,
    t.upKomoot != null && t.upSrc !== 'komoot' ? ['Komoot nennt', F.m(t.upKomoot)] : null]);
  const prof = h('canvas', { class: 'prof', 'aria-label': 'Höhenprofil' });
  const profInfo = h('small', { class: 'muted' }, 'Profil berühren, um die Stelle auf der Karte zu sehen.');
  const strip = h('div', { class: 'strip' }), noPhotos = h('p', { class: 'muted' }, 'Noch keine Fotos zu dieser Tour.');
  const ortBox = h('div', { class: 'row fo-hint', id: 'fotoort-hint', hidden: true });      // 2.12.0: Fotos ohne Ort → „Orte aus der Tour ergänzen“
  const fotoOrt = () => FotoOrt.open(t, pts, async () => { photos = (await DB.byIndex('photos', 'tour', id)).sort((a, b) => a.ts - b.ts); drawStrip(); drawPhotos(); });
  const drawOrt = async () => {
    if (!t.timed || t.status === 'planned') return;
    const k = await FotoOrt.kandidaten(t).catch(() => []), ohne = k.filter(p => p.lat == null).length;
    ortBox.innerHTML = ''; ortBox.hidden = !ohne;
    if (ohne) ortBox.append(h('span', { class: 'muted small grow' }, ohne === 1 ? '1 Foto ohne Ort' : ohne + ' Fotos ohne Ort'), h('button', { class: 'btn sm', id: 'fotoort-btn', onclick: fotoOrt }, 'Orte aus der Tour ergänzen'));
  };
  const showBtn = h('button', { class: 'btn sm', id: 'tshow', onclick: () => Show.open(photos.map(p => Object.assign({ tourName: t.name }, p)), { tour: t, pts }) }, '▶ Diashow');
  const drawStrip = () => {
    strip.innerHTML = '';
    // 2.14.0: Das Vorschaubild merkt sich die Kennung des Fotos, nicht seine Stelle – sonst öffnete nach dem Löschen eines Fotos jedes folgende Bild das nächste.
    photos.forEach((p, i) => strip.append(h('button', { class: 'th', 'data-id': p.id, 'aria-label': (p.video ? VideoCalc.dauerText(p.dur) : 'Foto') + ' ' + (i + 1), onclick: () => Lightbox.open(photos, Math.max(0, photos.findIndex(q => q.id === p.id))) }, h('img', { src: Photos.thumb(p.id), alt: '', loading: 'lazy' }), UI.vidMark(p))));
    strip.hidden = showBtn.hidden = !photos.length; noPhotos.hidden = !!photos.length;
    drawOrt();
  };
  const pinList = () => (t.pins || []).length ? UI.section('Pins', (t.pins || []).map(p => h('div', { class: 'pinrow' }, h('b', null, F.time(p.ts)), h('span', null, p.text || '(ohne Text)'), p.lat != null ? h('button', { class: 'btn sm', onclick: () => { map.setView([p.lat, p.lon], 17); mapEl.scrollIntoView({ block: 'start' }); } }, 'Auf Karte') : null)), { id: 'pins' }) : null;
  const stageBox = h('div');
  Tours.list().then(all => Reisen.multiday(all)).then(ms => {      // Teil einer Mehrtagestour? Dann „Tag 2 · Etappe 2/5“ mit Link zur Gruppe
    const r = ms.find(x => x.tours.some(q => q.id === t.id));
    if (r) stageBox.append(h('a', { class: 'banner stagechip', id: 'stage', href: '#/reise/' + r.id }, Reisen.stage(r, t) + ' · Mehrtagestour ' + Reisen.range(r.first, r.last)));
  }).catch(() => {});
  /** 2.28.0: Geplante Tour – bin ich diese Strecke schon gelaufen? Ruhiger Hinweis mit Link zur neuesten Tour, bei mehreren „+ n weitere“ (Liste). Leer = unsichtbar. */
  const schonBox = h('div', { id: 'schon-box' });
  if (t.status === 'planned') Tours.schonGelaufen(t, pts).then(tr => {
    const hw = SchonGelaufen.hinweis(tr, F.date); if (!hw) return;
    const liste = () => { const m = sheet('Schon gelaufen', UI.list(tr.map(x => UI.row({ icon: 'check', title: x.name, sub: F.date(x.start) + ' · ' + Sports.label(x.sport) + ' · ' + SchonGelaufen.gradText(x.grad), id: 'schon-z-' + x.id, onclick: () => { m.close(); Nav.go('/tour/' + x.id); } })), { cls: 'menu' })); };
    schonBox.append(h('div', { class: 'banner schon', id: 'schon' }, h('span', { class: 'sg-i', html: Ico.svg('check', 20) }),
      h('a', { class: 'sg-l', id: 'schon-l', href: '#/tour/' + hw.erste.id }, hw.haupt),
      hw.weitere ? h('button', { class: 'btn sm', id: 'schon-mehr', onclick: liste }, '+ ' + hw.weitere + ' weitere') : null));
  }).catch(() => {});
  /** 2.29.0: Gemachte Tour – wie oft habe ich diese Strecke gemacht? Ruhiger Hinweis „Diese Strecke hast du 3-mal gemacht“, Tipp öffnet die Liste aller Touren der Strecke. Ohne weitere Treffer unsichtbar. */
  const malBox = h('div', { id: 'mal-box' });
  if (t.status !== 'planned') StreckenUI.hinweis(malBox, t).catch(() => {});
  const src = t.src && t.src !== 'file' ? (Tours.QUELLE[t.src] || t.src) : '';
  // Hilfen aus „Meine Touren“: gelaufene Tour → Rückblick bzw. Plan und Ergebnis; geplante Tour → Passt die Tour zu mir?, Notizen & Quellen
  const done = (await Tours.list()).filter(x => x.status !== 'planned' && !x.hidden), planned = t.status === 'planned';
  const ranBy = planned ? done.filter(x => x.plan === t.id).sort((a, b) => b.start - a.start)[0] : null;
  buchTreffer = planned ? [] : await Buecher.fuerTour(t, pts).catch(() => []);      // 2.27.0: einmal rechnen für die Zeile und „Name aus Wanderführer übernehmen …“
  const imBuch = planned ? await Buecher.planZeile(t).catch(() => null) : await Buecher.zeile(t, pts, buchTreffer).catch(() => null);      // 2.4.0: „Aus dem Buch: Titel (Buch)“; 2.47.0: bei einer aus dem Buch geplanten Tour „Beschreibung ansehen“
  const helpDone = planned ? null : ((t.plan && await TourHelp.ergebnis(t)) || TourHelp.rueckblick(Object.assign({}, t, { plan: null }), done));
  const pmeta = planned ? await PlanMeta.get(t.id) : null;
  const helpPlan = planned ? [await TourHelp.passt(t, done, pmeta), TourHelp.notizen(t, pmeta)] : [];
  /* 2.69.0: Aufgezeichnete Tour, die mit einer Fahrt endet (Beenden vergessen, Autofahrt hing am Track): Vorschlag „Fahrt am Ende abschneiden“ – nie ohne Rückfrage; „Behalten“ merkt sich die Antwort. */
  const fahrtEnde = !planned && t.src === 'rec' && !t.fahrtEndeOk && !GsRechnung.istFlug(t) ? TrackFahrt.endeFahrt(pts, t.sport, Geo.dist) : null;
  const fahrtBox = !fahrtEnde ? null : (() => {
    const bis = pts[fahrtEnde.to].t, km = F.km(fahrtEnde.m), dau = F.dur(fahrtEnde.s);
    const kasten = UI.banner([h('b', null, 'Fahrt am Ende? '), 'Die Aufzeichnung endet mit einer schnellen Strecke' + (fahrtEnde.t0 ? ' (' + F.time(fahrtEnde.t0) + '–' + F.time(bis) + ' Uhr, ' : ' (') + km + ', ' + dau + ', Ø ' + Math.round(fahrtEnde.avg) + '\u00a0km/h) – vielleicht eine Autofahrt, weil das Beenden vergessen wurde.'], [
      h('button', { class: 'btn pri sm', id: 'fahrt-ende', onclick: async () => {
        if (!await confirmBox('Fahrt am Ende abschneiden?', 'Die letzten ' + km + ' (' + dau + ') werden aus dem Track entfernt. Strecke, Dauer und Ende der Tour gelten danach für den gekürzten Track. Unter „Bearbeiten → GPS-Track korrigieren“ lässt es sich mit „Original wiederherstellen“ zurücknehmen.', 'Abschneiden')) return;
        try { await Fix.applyRuns(t.id, [{ from: fahrtEnde.from, to: fahrtEnde.to }], new Set([0])); await Tours.recalc(t.id, { eigen: true }); toast('Fahrt am Ende abgeschnitten'); Nav.render(); } catch (e) { toastFehler('Abschneiden', e); }
      } }, 'Fahrt am Ende abschneiden …'),
      h('button', { class: 'btn sm', id: 'fahrt-behalten', onclick: async () => { const x = await DB.get('tours', t.id); if (x) { x.fahrtEndeOk = 1; await Tours.save(x); } kasten.remove(); } }, 'Behalten')], { id: 'fahrtbanner' });
    return kasten;
  })();
  body.append(...[title,
    h('div', { class: 'sub' }, F.date(t.start) + (t.timed ? ' · ' + F.time(t.start) + '–' + F.time(t.end) : '') + ' · ' + Sports.label(t.sport), src ? h('span', { id: 'tsrc' }, ' · ' + src) : null),      // Quelle (ehrliche Herkunft, auch „Meine Touren“ bei Aus – ohne Verweis-Knöpfe)
    mtAn && t.mtSent && t.src !== 'mt' ? h('div', { class: 'sub muted small', id: 'mtsent' }, 'An Meine Touren gesendet am ' + F.date(t.mtSent)) : null,
    t.status === 'planned' ? null : rateBox(),      // 2.43.0: Bewertung kompakt in der Kopfzeile, darunter die drei Wege
    wegeBox(),
    stageBox,
    Fix.suspicious(t) && !t.elevFix && !t.elevSrc && !GsRechnung.istFlug(t) ? UI.banner('Der Aufstieg wirkt zu hoch (' + F.m(t.up) + ' auf ' + F.km(t.dist) + ').', [h('button', { class: 'btn pri sm', id: 'fixbanner', onclick: fixEle }, 'Höhe korrigieren')]) : null,
    fahrtBox,
    t.status === 'planned' ? UI.banner('Geplante Tour', [h('a', { class: 'btn pri sm', href: '#/plan/' + t.id }, 'Im Planer öffnen'), h('button', { class: 'btn sm', onclick: () => startWith(t, pts) }, '● Mit Ansagen starten')]) : null,
    schonBox, malBox,
    (t.tags || []).length ? h('div', { class: 'chips wrap' }, t.tags.map(g => h('a', { class: 'chip', href: '#/album/' + encodeURIComponent(g) }, g))) : null,
    main, more, FlugAnsicht.eintrag(t), mtInfo(), imBuch,
    Notiz.el,      // 2.43.0: Notiz gleich unter den Zahlen (dort sucht man sie nach einer Tour zuerst), eingeklappt eine Zeile
    ranBy ? h('a', { class: 'banner', id: 'ranby', href: '#/tour/' + ranBy.id }, 'Gelaufen am ' + F.date(ranBy.start) + ': ' + ranBy.name) : null,
    ...helpPlan,
    UI.section('Höhenprofil', [prof, profInfo]), t.hrAvg ? pulsBlock() : null,
    UI.section('Fotos', [strip, noPhotos, ortBox], { id: 'tphotos', action: h('div', { class: 'row' }, showBtn, h('button', { class: 'btn sm', onclick: addPhotos }, '＋ Fotos')) }),
    pinList(), helpDone].filter(Boolean));
  title.addEventListener('click', rename);
  drawStrip();
  // 2.14.0: Fotos gelöscht (Lightbox, Doppelte Fotos), einer anderen Tour zugeordnet oder neu hinzugekommen → Leiste und Kartenpunkte frisch aus der Datenbank
  // (vorher blieb die Leiste stehen, das gelöschte Foto war weiter zu sehen und die Stellen verrutschten).
  const reloadPhotos = async () => { if (!strip.isConnected) return; photos = (await DB.byIndex('photos', 'tour', id)).sort((a, b) => a.ts - b.ts); drawStrip(); drawPhotos(); };
  window.addEventListener('photos-changed', reloadPhotos);
  const xs = MapKit.profile(prof, pts, (i, o) => {
    if (i == null) { map.removeLayer(cursor); profInfo.textContent = ''; return; }
    cursor.setLatLng([pts[i].lat, pts[i].lon]).addTo(map);
    profInfo.textContent = `${F.km(o.dist)} · ${o.ele != null ? Math.round(o.ele) + ' m' : '–'}` + (pts[i].t ? ' · ' + F.time(pts[i].t) : '') + (o.hr ? ' · Puls ' + o.hr + ' bpm' : '');
  });
  void xs;

  /** „Zeit in den Pulszonen“ und ein Schalter, der die Strecke nach Puls einfärbt. */
  function pulsBlock() {
    const bars = h('div', { class: 'hbars' });
    const tot = (t.hrZones || []).reduce((a, b) => a + b, 0) || 1;
    (t.hrZones || []).forEach((sec, i) => {
      if (!sec) return;
      bars.append(h('div', { class: 'hb' }, h('span', null, MapKit.hrName[i]),
        h('div', null, h('i', { style: { width: (sec / tot * 100).toFixed(1) + '%', background: MapKit.hrColor[i] } })), h('span', null, F.dur(sec))));
    });
    let hrLayer = null;
    const sw = UI.toggle('Strecke nach Puls einfärben', false, on => {
      if (on) { map.removeLayer(layer); hrLayer = MapKit.lineHr(pts, 5).addTo(map); }
      else { if (hrLayer) map.removeLayer(hrLayer); layer.addTo(map); }
    });
    return UI.section('Puls', [bars, sw], { sub: `Ø ${t.hrAvg} · höchstens ${t.hrMax} · mindestens ${t.hrMin} bpm` });
  }

  async function addPhotos() { PhotoSources.sheet(t, async () => { photos = (await DB.byIndex('photos', 'tour', id)).sort((a, b) => a.ts - b.ts); drawStrip(); drawPhotos(); }); }
  /* 2.43.0: Drei Wege statt eines langen Menüs (Leitfaden Regel 8): „Ansehen“, „Bearbeiten“ (ganz unten abgesetzt „Tour löschen …“), „Teilen & Export“.
     Punkte, die einen weiteren Dialog öffnen, enden auf „ …“. Jede frühere Funktion des Menüs „⋮“ ist hier erreichbar (Tabelle: docs/versionen/2.43.0.md). */
  function wegBlatt(titel, bauen) {
    let s = null;
    const it = (ico, tx, fn, sub, rid) => UI.row({ icon: ico, title: tx, sub, id: rid, onclick: () => { s.close(); fn(); } });
    const grp = (name, rows) => { rows = rows.filter(Boolean); return rows.length ? [name ? h('h3', { class: 'sub' }, name) : null, UI.list(rows, { cls: 'menu' })] : []; };
    s = sheet(titel, h('div', { class: 'twblatt' }, [].concat(bauen(it, grp, () => s.close())).flat(3)));
    return s;
  }
  function wegAnsehen() {
    const so = FlugAnsicht.sonder(t);      // 2.60.0: Flug, Ski oder Tagesübersicht zuerst; „3D-Strecke“ steht nur noch hier
    wegBlatt('Ansehen', (it, grp) => grp('', [
      so ? it(so.ico, so.titel, () => Nav.go(so.pfad), so.sub, 'tw-' + so.id) : null,
      it('flight', '3D-Strecke über die Tour', () => Nav.go('/flug/' + id), null, 'tw-flug'),
      it('book', 'Erzählung', () => Nav.go('/story/' + id), null, 'tw-story'),
      it('compass', 'Als Route nachgehen (mit Ansagen)', () => startWith(t, pts), null, 'tw-route'),
      t.status !== 'planned' && !t.plan ? it('route', 'Mit Planung vergleichen …', () => TourHelp.linkSheet(t), null, 'tw-vergleich') : null]));
  }
  function wegBearbeiten() {
    wegBlatt('Bearbeiten', (it, grp, zu) => [
      grp('Name und Sportart', [
        it('pencil', 'Umbenennen …', rename, null, 'tw-name'),
        it('bulb', 'Namensvorschläge …', suggestNames, null, 'tw-vorschlag'),
        buchTreffer.some(m => !NamenCalc.gleichName(NamenCalc.vorschlag(m.title, m.teil), t.name)) ? it('book', 'Name aus Wanderführer übernehmen …', () => Buecher.namenEinzeln(t, buchTreffer, () => Nav.render()), null, 'fu-menu-name') : null,
        NamenCalc.kannZurueck(t) ? it('undo', 'Alten Namen wiederherstellen', async () => { try { const n = await Buecher.namenZurueck([t.id]); toast(n ? 'Name wiederhergestellt' : 'Der Name wurde inzwischen geändert'); Nav.render(); } catch (e) { toastFehler('Wiederherstellen', e); } }, t.nameAlt ? '„' + t.nameAlt + '“' : null, 'fu-menu-undo') : null,
        it('flag', 'Sportart ändern …', changeSport, null, 'tw-sport'),
        it('tag', 'Schlagwörter & Alben …', () => Reisen.editTags(t, () => Nav.render()), null, 'tw-tags')]),
      grp('Fotos', [
        t.timed && t.status !== 'planned' ? it('pin', 'Orte der Fotos aus der Tour ergänzen …', fotoOrt, null, 'fotoort-menu') : null,
        photos.length > 1 ? it('photo', 'Doppelte Fotos prüfen', () => Nav.go('/fotodoppelt/' + id), null, 'fd-menu') : null,
        it('camera', 'Fotos aus der Galerie suchen', async () => { const n = await PhotoSources.galleryForTours([t]); toast(n === 1 ? '1 Foto gefunden' : n + ' Fotos gefunden'); photos = (await DB.byIndex('photos', 'tour', id)).sort((a, b) => a.ts - b.ts); drawStrip(); drawPhotos(); }, null, 'tw-galerie')]),
      grp('Strecke und Höhe', [
        pts.length >= 5 ? it('peak', 'Höhe korrigieren …', hoeheQuelle, t.elevFix ? 'schon korrigiert (aus dem Geländemodell)' : t.elevSrc ? 'schon korrigiert (aus der Uhr)' : null, 'tw-hoehe') : null,
        it('wrench', 'GPS-Track korrigieren', () => Nav.go('/fix/' + id), null, 'tw-fix'),
        it('refresh', 'Kennzahlen neu berechnen', async () => { Object.assign(t, await Tours.recalc(id, { eigen: true })); toast('Kennzahlen neu berechnet'); Nav.render(); }, null, 'tw-neu')]),
      h('div', { class: 'row twdel' }, h('button', { class: 'btn danger grow', id: 'tour-del', onclick: async () => { zu(); if (await TourUI.loeschen(t)) Nav.go('/'); } }, h('span', { html: Ico.svg('trash', 20) }), 'Tour löschen …'))]);
  }
  function wegTeilen() {
    wegBlatt('Teilen & Export', (it, grp) => [
      grp('Teilen', [
        it('photo', 'Als Bild teilen …', () => TourBild.dialog(t), null, 'tb-menu'),
        photos.some(p => !p.video) ? it('film', 'Diashow teilen', () => Show.share(t, pts, photos), null, 'tw-diashow') : null,
        it('link', 'Zusammenfassung teilen', () => { const txt = `${t.name}\n${F.date(t.start)} · ${F.km(t.dist)} · ↑ ${F.m(t.up)} · ${F.dur(t.dur)}`; if (window.MTApp) MTApp.shareText(txt); else navigator.clipboard && navigator.clipboard.writeText(txt); }, null, 'tw-text')]),
      grp('Exportieren', [
        it('file', 'Als PDF exportieren', () => PdfUI.tour(t), null, 'tw-pdf'),
        it('file', 'Als GPX exportieren', exportGpx, null, 'tw-gpx'),
        it('file', 'Komoot-Paket …', () => KomootPaket.dialog(t), null, 'kp-menu'),      // 2.18.0: Export zum Selbst-Hochladen – unabhängig von Meine Touren
        SendenCalc.sichtbar(t, mtAcc) ? it('server', 'An Meine Touren senden …', () => Senden.dialog(t, () => Nav.render()), null, 'mt-senden-tour') : null,
        MedienAbgleich.sichtbar(t, mtAcc) ? it('swap', 'Mit Meine Touren abgleichen …', () => MedienAbgleich.tour(t, () => Nav.render()), null, 'mt-abgleich-tour') : null,
        NeuVerbinden.sichtbar(t, mtAcc, mtTot) ? it('swap', NeuVerbindenCalc.TEXT.eintrag, () => NeuVerbinden.dialog(t, () => Nav.render()), NeuVerbindenCalc.TEXT.eintragSub, 'mt-neu-verbinden') : null,
        t.status !== 'planned' && FotoSenden.sichtbar(mtAcc) && photos.some(p => !p.video) ? it('server', 'Fotos an Meine Touren senden …', () => FotoSenden.tour(t, () => Nav.render()), 'einzelne Fotos auswählen', 'mt-fotos-senden') : null])]);
  }
  /** 2.43.0: EIN Eintrag „Höhe korrigieren …“ – erst hier wählt man die Quelle. Angeboten wird nur, was möglich ist: das Geländemodell für jede Strecke,
      die Uhr nur für eine gemachte Tour mit Zeiten und mit eingerichtetem Zepp-Zugang; „Originalhöhen wiederherstellen“ nur nach einer Korrektur. */
  async function hoeheQuelle() {
    const zepp = await DB.kvGet('zepp', null).catch(() => null);
    const uhr = !!(zepp && zepp.token) && !!t.timed && t.status !== 'planned';
    let s = null;
    const flug = GsRechnung.istFlug(t);      // 2.51.1: Bei Gleitschirmflügen gilt die gemessene Flughöhe; das Geländemodell wird nicht angeboten
    const it = (ico, tx, fn, sub, rid) => UI.row({ icon: ico, title: tx, sub, id: rid, onclick: () => { s.close(); fn(); } });
    s = sheet('Höhe korrigieren', h('div', { class: 'twblatt', id: 'tw-hoehe-blatt' },
      flug ? h('p', { class: 'muted small', id: 'ele-flug-hinweis' }, 'Bei Gleitschirmflügen gilt die gemessene Flughöhe, keine Geländehöhe. Die Höhe aus dem Geländemodell wird hier nicht angeboten.' + (t.elevFix ? ' Diese Tour wurde früher mit dem Geländemodell korrigiert: Die Flug-Seite nutzt trotzdem die Originalhöhen; „Originalhöhen wiederherstellen“ macht es auch für die Tour selbst rückgängig.' : ''))
        : h('p', { class: 'muted small' }, 'Woher sollen die Höhen kommen? Die bisherigen Höhen bleiben gemerkt und lassen sich wiederherstellen.'),
      UI.list([
        flug ? null : it('peak', 'Aus dem Geländemodell', fixEle, t.elevFix ? 'schon korrigiert – neu berechnen (Internet nötig)' : 'Höhe des Geländes an jedem Punkt der Strecke (Internet nötig)', 'ele-dem'),
        uhr ? it('watch', 'Aus der Uhr (Zepp)', zeppEle, t.elevSrc ? 'schon korrigiert – erneut holen' : 'Barometer-Höhen der passenden Zepp-Tour', 'ele-uhr') : null,
        t.elevFix || t.elevSrc ? it('undo', 'Originalhöhen wiederherstellen', async () => { Object.assign(t, await Fix.restoreEle(t)); toast('Originalhöhen wiederhergestellt'); Nav.render(); }, null, 'ele-orig') : null].filter(Boolean), { cls: 'menu' }),
      uhr ? null : h('p', { class: 'muted small', id: 'ele-uhr-fehlt' }, t.status === 'planned' || !t.timed ? 'Höhen aus der Uhr gibt es nur für gemachte Touren mit Zeiten.' : 'Höhen aus der Uhr stehen zur Wahl, sobald Zepp eingerichtet ist (Mehr → Touren importieren → Zepp).')));
  }
  async function suggestNames() {
    const box = h('div', { class: 'list menu' });
    const s = sheet('Namensvorschläge', box);
    const pick = n => async () => { t.name = n; await Tours.save(t); s.close(); Nav.render(); toast('Name gespeichert'); };
    try {      // 2.4.0: folgt die Tour einer Buchstrecke, steht der Buchtitel oben
      (await Buecher.fuerTour(t, pts)).forEach(m => box.append(h('button', { class: 'li sugg', 'data-buch': '1', onclick: pick(m.title) }, h('span', { class: 'li-t' }, h('b', null, m.title), h('small', null, 'Aus dem Buch: ' + m.buch)))));
    } catch (e) { /* ohne Buchvorschlag weiter */ }
    const wait = h('p', { class: 'muted' }, 'Orte werden gesucht …'); box.append(wait);
    try {
      const l = await Suggest.names(t, pts);
      wait.remove();
      if (!l.length && !box.querySelector('[data-buch]')) box.append(h('p', { class: 'muted' }, 'Keine Vorschläge gefunden.'));
      l.forEach(n => box.append(h('button', { class: 'li sugg', onclick: pick(n) }, h('span', { class: 'li-t' }, h('b', null, n)))));
    } catch (e) { wait.remove(); if (!box.querySelector('[data-buch]')) box.append(h('p', { class: 'muted' }, 'Nicht möglich: ' + e.message + ' (Internet nötig).')); else box.append(h('p', { class: 'muted small' }, 'Ortsvorschläge brauchen Internet.')); }
  }
  async function fixEle() {
    toast('Höhe wird aus dem Geländemodell korrigiert …');
    try { const o = t.up; Object.assign(t, await Fix.demFix(t)); toast(`Höhe korrigiert: Aufstieg ${F.m(o)} → ${F.m(t.up)}`); Nav.render(); }
    catch (e) { toastFehler('Höhe korrigieren', e); }
  }
  async function zeppEle() {
    toast('Höhe wird aus der Uhr korrigiert …');
    try { const o = t.up; Object.assign(t, await Fix.zeppEle(t)); toast(`Höhe korrigiert (aus der Uhr): ↑ ${F.m(t.up)} (vorher ${F.m(o)})`); Nav.render(); }
    catch (e) { toastFehler('Höhe korrigieren', e); }
  }
  async function changeSport() {
    // 2.19.0: alle Sportarten nach Kategorien („Ski (allgemein)“ nur, wenn die Tour sie schon hat)
    const fremd = !Sports.bekannt(t.sport) ? h('p', { class: 'muted small', id: 'sp-fremd' }, 'Die gespeicherte Sportart dieser Tour („' + String(t.sport || '') + '“) steht nicht im Katalog. Sie zählt als „' + Sports.label(t.sport) + '“ und bleibt so, bis du hier eine Sportart wählst.') : null;
    // 2.20.0: gemeinsames Muster „Sportart zuweisen“ (Favoriten-Sportarten, „Mehr …“), dazu Abbrechen und Speichern wie jedes Bearbeiten-Blatt
    const wahl = UI.sportWahl(t.sport, { idp: 'tsp' });
    const s = sheet('Sportart ändern', h('div', null, fremd, wahl,
      h('div', { class: 'row end' }, h('button', { class: 'btn', onclick: () => s.close() }, 'Abbrechen'),
        h('button', { class: 'btn pri', id: 'tsp-save', onclick: async () => { const k = wahl.wert(); if (k !== t.sport) { const nn = NamenCalc.sportName(t, k, Tours.autoName, Sports.list.map(x => x[0]), Tours.autoNameKatalog); t.sport = k; t.sportMan = 1; if (nn) t.name = nn; await Tours.save(t); toast(nn ? 'Sportart gespeichert · Name angepasst: ' + nn : 'Sportart gespeichert'); } s.close(); Nav.render(); } }, 'Speichern'))));      /* 2.51.0: Standardname folgt der Sportart (wie Meine Touren 3.105.4) */
  }
  async function exportGpx() {
    const wp = photos.filter(p => p.lat != null).map(p => ({ lat: p.lat, lon: p.lon, name: p.name }));
    const name = t.name.replace(/[^\wäöüÄÖÜß -]/g, '_') + '.gpx';
    try { const r = await Native.json('saveFile', { name, mime: 'application/gpx+xml', text: Geo.gpx(t.name, t.sport, pts, wp) }); toast('GPX exportiert: ' + r); }
    catch (e) { const a = h('a', { href: URL.createObjectURL(new Blob([Geo.gpx(t.name, t.sport, pts)], { type: 'application/gpx+xml' })), download: name }); document.body.append(a); a.click(); a.remove(); }
  }
  return () => { document.removeEventListener('visibilitychange', notizWeg); Notiz.sichern(true); window.removeEventListener('photos-changed', reloadPhotos); MapKit.abbauen(map); };      // 2.43.0: offene Notiz beim Verlassen speichern
};

/** Route an die Hülle geben (Sprachansagen) und zur Aufzeichnung wechseln. */
function startWith(t, pts) {
  TourHelp.armPlan(t);
  if (!window.MTApp) { toast('Ansagen gibt es nur in der Android-App'); Nav.go('/rec'); return; }
  const sp = Geo.simplify(pts, 3);
  RecRoute.set({ kind: 'tour', id: t.id, name: t.name }, RecRoute.text(pts)).then(() => {      // 2.7.0: Auswahl dauerhaft merken (übersteht Neustart und das Beenden einer älteren Aufzeichnung)
    Junctions.load(sp);
    sessionStorage.setItem('recSport', t.sport); sessionStorage.setItem('recName', t.name);
    Nav.go('/rec');
  });
}
