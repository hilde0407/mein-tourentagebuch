'use strict';
/* Tour verbessern: Höhen aus dem Geländemodell (Terrarium-Kacheln) und GPS-Track korrigieren.
   Die Originalwerte bleiben erhalten (trk.origEle / trk.orig) und lassen sich wiederherstellen. */

const Fix = {
  Z: 12,
  tileUrl: (x, y) => `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${Fix.Z}/${x}/${y}.png`,
  _tiles: {},
  /** Eine Kachel als Pixelfeld (RGBA) laden. Im Handy über die Hülle (kein CORS), im Browser direkt. */
  async tile(x, y) {
    const k = x + '/' + y;
    if (!Fix._tiles[k]) Fix._tiles[k] = (async () => {
      let src = Fix.tileUrl(x, y);
      if (window.MTApp) {
        const r = await Native.http({ url: src, bin: true });
        if (r.status >= 400) throw new Error('Geländedaten: HTTP ' + r.status);
        src = 'data:image/png;base64,' + r.b64;
      }
      const img = await new Promise((ok, no) => { const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => ok(i); i.onerror = () => no(new Error('Geländedaten nicht ladbar')); i.src = src; });
      const c = document.createElement('canvas'); c.width = c.height = 256;
      const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0);
      return g.getImageData(0, 0, 256, 256).data;
    })();
    return Fix._tiles[k];
  },
  /** Geländehöhe (m) für [{lat,lon}], bilinear zwischen den vier nächsten Bildpunkten. */
  async terrain(pts) {
    const n = 2 ** Fix.Z, out = [];
    for (const p of pts) {
      const fx = ((p.lon + 180) / 360 * n) * 256 - 0.5;
      const la = p.lat * Math.PI / 180;
      const fy = ((1 - Math.log(Math.tan(la) + 1 / Math.cos(la)) / Math.PI) / 2 * n) * 256 - 0.5;
      const x0 = Math.floor(fx), y0 = Math.floor(fy), wx = fx - x0, wy = fy - y0;
      const hh = async (ix, iy) => {
        const d = await Fix.tile(Math.floor(ix / 256), Math.floor(iy / 256));
        const o = ((iy % 256 + 256) % 256 * 256 + (ix % 256 + 256) % 256) * 4;
        return d[o] * 256 + d[o + 1] + d[o + 2] / 256 - 32768;
      };
      const [a, b, c, d] = await Promise.all([hh(x0, y0), hh(x0 + 1, y0), hh(x0, y0 + 1), hh(x0 + 1, y0 + 1)]);
      out.push(a * (1 - wx) * (1 - wy) + b * wx * (1 - wy) + c * (1 - wx) * wy + d * wx * wy);
    }
    return out;
  },
  /** Höhen der Tour durch Geländehöhen ersetzen. Bei langen Touren werden Stützpunkte gerechnet und dazwischen verbunden. */
  async demFix(t, onProgress) {
    const trk = await DB.get('tracks', t.id);
    if (!trk || trk.lat.length < 5) throw new Error('Keine Streckenpunkte vorhanden');
    const n = trk.lat.length, step = Math.max(1, Math.ceil(n / 600)), idx = [];
    for (let i = 0; i < n; i += step) idx.push(i);
    if (idx[idx.length - 1] !== n - 1) idx.push(n - 1);
    const hs = [];
    for (let k = 0; k < idx.length; k++) { hs.push((await Fix.terrain([{ lat: trk.lat[idx[k]], lon: trk.lon[idx[k]] }]))[0]); if (onProgress && k % 40 === 0) onProgress(k / idx.length); }
    const ele = new Array(n); let j = 0;
    for (let i = 0; i < n; i++) {
      while (j < idx.length - 2 && idx[j + 1] < i) j++;
      const a = idx[j], b = idx[j + 1], f = b === a ? 0 : (i - a) / (b - a);
      ele[i] = Math.round((hs[j] + (hs[j + 1] - hs[j]) * f) * 10) / 10;
    }
    if (!trk.origEle) { trk.origEle = trk.ele.slice(); t.origUp = t.up; t.origDown = t.down; }
    trk.ele = ele;
    await DB.put('tracks', trk);
    t.elevFix = 1;
    return Tours.recalc(t.id, { eigen: true }).then(r => { r.elevFix = 1; delete r.elevSrc; r.origUp = t.origUp; r.origDown = t.origDown; return Tours.save(r).then(() => r); });
  },
  async restoreEle(t) {
    const trk = await DB.get('tracks', t.id);
    if (trk && trk.origEle) { trk.ele = trk.origEle; delete trk.origEle; await DB.put('tracks', trk); }
    const r = await Tours.recalc(t.id, { eigen: true });
    delete r.elevFix; delete r.elevSrc; delete r.origUp; delete r.origDown;
    await Tours.save(r); return r;
  },
  /** Höhen aus der Uhr (Zepp, Barometer) übernehmen. Zuordnung Training ↔ Tour wie beim Puls-Nachtrag (Import.Zepp.match), Originalhöhen
      landen wie bei demFix in trk.origEle und kommen über restoreEle zurück. Gibt die neue Tour zurück. */
  async zeppEle(t) {
    const Z = Import.Zepp, acc = await DB.kvGet('zepp', null);
    if (!acc || !acc.token) throw new Error('Zepp-Zugang fehlt – bitte unter Mehr → Touren importieren → Zepp einrichten');
    const trk = await DB.get('tracks', t.id);
    if (!trk || trk.lat.length < 5) throw new Error('Keine Streckenpunkte vorhanden');
    let sum = null, nxt = null;
    for (;;) {
      const j = await Z.req(acc, '/v1/sport/run/history.json', nxt != null ? { trackid: nxt } : {});
      sum = (j.data.summary || []).find(s => Z.match(s, [t]));
      nxt = j.data.next; if (sum || nxt == null || nxt === -1) break;
    }
    if (!sum) throw new Error('Keine passende Zepp-Tour zu dieser Tour gefunden');
    return Fix.zeppEleWith(t, trk, acc, sum, { eigen: true });
  },
  /** Kern des Abgleichs für ein bereits gefundenes Zepp-Training (wird auch vom Sammel-Abgleich und vom Zepp-Import genutzt).
      opts.det: schon geladene Einzelheiten des Trainings (spart den Abruf); opts.eigen: von Hand an einer Tour ausgelöst – dann gilt die eigene Rechnung
      (siehe Tours.recalc); opts.auto: vom Zepp-Import ausgelöst – der Versuch wird an der Tour vermerkt (zele), damit er sich nicht wiederholt. */
  async zeppEleWith(t, trk, acc, sum, opts) {
    opts = opts || {};
    const Z = Import.Zepp;
    const dj = opts.det || await Z.req(acc, '/v1/sport/run/detail.json', { trackid: sum.trackid, source: sum.source || '' });
    const t0 = trk.t.find(x => x != null);
    // Nur ganze Halbstunden ausgleichen (Zeitzonen-Versatz, z. B. bei Komoot-Zeiten); ein paar Minuten Startunterschied zwischen Uhr und Handy sind echte Zeit und dürfen die Höhenreihe nicht verschieben
    const shift = t0 != null ? Math.round((t0 - parseInt(sum.trackid, 10) * 1000) / 1800000) * 1800000 : 0;
    const zp = Z.decode(sum, dj.data).filter(p => p.ele != null).map(p => ({ t: p.t + shift, alt: p.ele }));
    const ele = Geo.alignAlt(trk.lat.map((_, i) => ({ t: trk.t[i], ele: trk.ele[i] })), zp);
    if (!ele) throw new Error('Die Zepp-Tour hat keine brauchbaren Höhendaten');
    if (!trk.origEle) { trk.origEle = trk.ele.slice(); t.origUp = t.up; t.origDown = t.down; }
    trk.ele = ele;
    await DB.put('tracks', trk);
    const r = await Tours.recalc(t.id, { eigen: !!opts.eigen });
    r.elevSrc = 'zepp'; delete r.elevFix; r.origUp = t.origUp; r.origDown = t.origDown;
    if (opts.auto) r.zele = 1;
    await Tours.save(r); return r;
  },
  /** Alle Touren mit passendem Zepp-Training abgleichen (Verlauf nur einmal laden). Schon abgeglichene oder mit Geländemodell korrigierte Touren bleiben unberührt. */
  async zeppEleAll(acc, onProgress) {
    const Z = Import.Zepp; let sums = [], nxt = null;
    for (;;) {
      const j = await Z.req(acc, '/v1/sport/run/history.json', nxt != null ? { trackid: nxt } : {});
      sums = sums.concat(j.data.summary || []);
      nxt = j.data.next; if (nxt == null || nxt === -1) break;
    }
    const mine = (await Tours.list()).filter(t => t.status !== 'planned' && !t.elevSrc && !t.elevFix);
    const todo = [];
    for (const s of sums) { const t = Z.match(s, mine); if (t && !todo.some(x => x.t.id === t.id)) todo.push({ s, t }); }
    const res = { done: 0, none: 0, fail: 0, total: todo.length };
    for (let i = 0; i < todo.length; i++) {
      const { s, t } = todo[i];
      if (onProgress) onProgress(i + 1, todo.length, F.dshort(s.trackid * 1000));
      try {
        const trk = await DB.get('tracks', t.id);
        if (!trk || trk.lat.length < 5) { res.none++; continue; }
        await Fix.zeppEleWith(t, trk, acc, s); res.done++;
      } catch (e) { if (/brauchbaren/.test(e.message)) res.none++; else res.fail++; }
    }
    return res;
  },
  /** Höhenangabe wirkt unglaubwürdig (mehr als 120 Höhenmeter je km und über 400 m). */
  suspicious: t => (t.dist || 0) > 500 && (t.up || 0) > 120 * (t.dist / 1000) && (t.up || 0) > 400,
  /** Schwellen für „zu schnell“ je Sportart (km/h). */
  maxSpeed: s => ({ hike: 9, walk: 9, mountaineering: 9, snowshoe: 9, climbing: 9, nordicwalking: 9, trailrun: 20, run: 20, gravel: 45, emtb: 45, bike: 45, mtb: 45, racebike: 60, ebike: 45,
    bikepacking: 45, kayak: 15, rowing: 20, dragonboat: 20, rafting: 25, boat: 80, inline: 35, skateboard: 30, horse: 45, paraglide: 90 }[Sports.anzeige(s)] || 80),
  /** Ausreißer (einzelne Punkte, die wegspringen) und zu schnelle Abschnitte finden. */
  detect(pts, sport) {
    const spike = [], fast = [];
    const lim = Fix.maxSpeed(sport) / 3.6;
    for (let i = 1; i < pts.length - 1; i++) {
      const a = pts[i - 1], b = pts[i], c = pts[i + 1];
      if (b.newSeg || c.newSeg || b.skip) continue;
      const d1 = Geo.dist(a.lat, a.lon, b.lat, b.lon), d2 = Geo.dist(b.lat, b.lon, c.lat, c.lon), d0 = Geo.dist(a.lat, a.lon, c.lat, c.lon);
      if (d1 > 50 && d2 > 50 && d1 + d2 > 3 * Math.max(d0, 10)) spike.push(i);
    }
    const bad = new Set(spike);
    let run = null;
    for (let i = 1; i < pts.length; i++) {
      const p = pts[i], q = pts[i - 1];
      const dt = p.t && q.t ? (p.t - q.t) / 1000 : 0;
      const isFast = !p.newSeg && !bad.has(i) && !bad.has(i - 1) && !p.skip && dt > 0 && Geo.dist(q.lat, q.lon, p.lat, p.lon) / dt > lim;
      if (isFast) { if (!run) { run = { from: i - 1, to: i }; fast.push(run); } else run.to = i; } else run = null;
    }
    return { spike, fast };
  },
  async backup(trk) {
    if (!trk.orig) trk.orig = { lat: trk.lat.slice(), lon: trk.lon.slice(), ele: trk.ele.slice(), t: trk.t.slice(), seg: (trk.seg || []).slice(), hr: trk.hr ? trk.hr.slice() : null, skip: trk.skip ? trk.skip.slice() : null };
  },
  async removePoints(id, drop) {
    const trk = await DB.get('tracks', id); await Fix.backup(trk);
    const keep = trk.lat.map((_, i) => !drop.has(i));
    for (const k of ['lat', 'lon', 'ele', 't', 'seg', 'hr', 'skip', 'gap']) if (trk[k]) trk[k] = trk[k].filter((_, i) => keep[i]);
    await DB.put('tracks', trk);
  },
  async excludeRuns(id, runs) {
    return Fix.applyRuns(id, runs, new Set());
  },
  /** 2.68.0: Fahrten (schnelle Abschnitte) aus der Wertung nehmen; die Nummern in entf (Stelle in runs) verschwinden auch aus dem Track, dazu eigene Stücke (stuecke: [[von, bis], …],
      Punktnummern des jetzigen Tracks, beide enthalten). Fahrt in der Mitte und eigenes Stück in der Mitte: die Punkte fallen weg, dahinter beginnt ein neues Teilstück (Lücke, keine Verbindungslinie);
      Fahrt am Ende/Anfang (danach/davor weniger als 300 m Weg): der Track wird gekürzt. Länge und Dauer ohne Doppelabzug, Auf-/Abstieg aus dem Rest. Start, Ende und Umgrenzung der Tour werden
      neu bestimmt (mit Sicherung für „Original wiederherstellen“). Original wird gesichert. Rechnung: js/calc-trackfahrt.js. Gibt { entfernt, luecken } zurück. */
  async applyRuns(id, runs, entf, stuecke) {
    const trk = await DB.get('tracks', id); await Fix.backup(trk);
    const n = trk.lat.length, pts = await Tours.points(id), TF = TrackFahrt;
    const arten = runs.map((r, k) => entf && entf.has(k) ? TF.trimArt(pts, r, Geo.dist) : null);
    const pl = TF.plan(n, runs, entf, arten);
    (stuecke || []).forEach(x => TF.stueck(pl.drop, n, x[0], x[1]));
    if (n - pl.drop.size < TF.MIN_PUNKTE) throw new Error('Es müssen mindestens ' + TF.MIN_PUNKTE + ' Punkte übrig bleiben.');
    const lk = TF.luecken(n, pl.drop), sk = trk.skip ? trk.skip.slice() : trk.lat.map(() => 0), seg = trk.seg ? trk.seg.slice() : trk.lat.map(() => 0), gap = trk.gap ? trk.gap.slice() : trk.lat.map(() => 0);
    pl.skip.forEach(i => { sk[i] = 1; });
    lk.forEach(i => { sk[i] = 1; seg[i] = 1; gap[i] = 1; });
    trk.skip = sk; trk.seg = seg; if (lk.size || trk.gap) trk.gap = gap;
    const t = await DB.get('tours', id);
    if (pl.drop.size) {
      if (t && !trk.orig.tour) trk.orig.tour = { start: t.start, end: t.end, lat: t.lat, lon: t.lon, bbox: t.bbox };      // für „Original wiederherstellen“
      for (const k of ['lat', 'lon', 'ele', 't', 'seg', 'hr', 'skip', 'gap']) if (trk[k] && trk[k].length === n) trk[k] = trk[k].filter((_, i) => !pl.drop.has(i));
      if (t && trk.lat.length) {
        t.bbox = Geo.bbox(trk.lat.map((la, i) => ({ lat: la, lon: trk.lon[i] })));      // Umgrenzung der Spur ohne das Entfernte
        const ts = (trk.t || []).filter(x => x), kopf = pl.drop.has(0), ende = pl.drop.has(n - 1);
        if (kopf) { t.lat = trk.lat[0]; t.lon = trk.lon[0]; }
        if (ts.length > 1 && (kopf || ende)) { t.start = ts[0]; t.end = ts[ts.length - 1]; }      // gekürzt: die Tour beginnt später bzw. endet früher
        await DB.put('tours', t);
      }
    }
    await DB.put('tracks', trk);
    return { entfernt: pl.drop.size, luecken: lk.size };
  },
  async restoreTrack(id) {
    const trk = await DB.get('tracks', id);
    if (!trk || !trk.orig) return false;
    const o = trk.orig, ke = trk.origEle;
    Object.assign(trk, { lat: o.lat, lon: o.lon, ele: ke && ke.length === o.lat.length ? ke : o.ele, t: o.t, seg: o.seg });
    if (o.hr) trk.hr = o.hr; else delete trk.hr;
    if (o.skip) trk.skip = o.skip; else delete trk.skip;
    delete trk.gap;
    delete trk.orig; await DB.put('tracks', trk);
    if (o.tour) { const t = await DB.get('tours', id); if (t) { Object.assign(t, o.tour); await DB.put('tours', t); } }      // 2.68.0: Start, Ende, Lage und Umgrenzung zurück
    return true;
  },
};

/** 2.68.0: Blatt „Stück entfernen“: der Nutzer legt selbst fest, was aus dem Track fällt. Drei Arten: Ende kürzen (der Normalfall: die Aufzeichnung lief nach der Wanderung weiter, z. B. Autofahrt),
    Anfang kürzen, Stück in der Mitte (dort entsteht eine Lücke, keine Linie). Die Regler laufen über die Punkte des Tracks; rot ist das Stück, das entfernt wird. onAdd({ r0, r1 }): Punktnummern (beide enthalten). */
function stueckBlatt(pts, found, onAdd) {
  const n = pts.length, last = n - 1, TF = TrackFahrt, km = [0];
  for (let i = 1; i < n; i++) km.push(km[i - 1] + (pts[i].newSeg ? 0 : Geo.dist(pts[i - 1].lat, pts[i - 1].lon, pts[i].lat, pts[i].lon)));
  const art = r => TF.trimArt(pts, r, Geo.dist), fe = found.fast.find(r => art(r) === 'end'), fs = found.fast.find(r => art(r) === 'start'), fm = found.fast.find(r => !art(r));
  const st = { mode: fs && !fe ? 'start' : 'end', e: fe ? fe.from : Math.max(0, last - 1), s: fs ? fs.to : Math.min(1, last), a: fm ? fm.from : Math.round(last / 3), b: fm ? fm.to : Math.round(last * 2 / 3) };
  const wo = k => F.km(km[k]) + (pts[k].t ? ' · ' + F.time(pts[k].t) + ' Uhr' : '') + (pts[k].ele != null ? ' · ' + Math.round(pts[k].ele) + '\u00a0m' : '');
  const bereich = () => {
    if (st.mode === 'end') return st.e < last ? { r0: st.e + 1, r1: last } : null;
    if (st.mode === 'start') return st.s > 0 ? { r0: 0, r1: st.s - 1 } : null;
    return st.b - st.a >= 2 ? { r0: st.a + 1, r1: st.b - 1 } : null;
  };
  const segBox = h('div', { id: 'fxc-art' }), r1 = h('input', { type: 'range', id: 'fxc-r1', min: 0, max: last, step: 1, value: 0 }), r2 = h('input', { type: 'range', id: 'fxc-r2', min: 0, max: last, step: 1, value: 0 });
  const l1 = h('label', { for: 'fxc-r1', id: 'fxc-l1' }), l2 = h('label', { for: 'fxc-r2', id: 'fxc-l2' }, 'Bis'), v1 = h('div', { class: 'muted', id: 'fxc-v1' }), v2 = h('div', { class: 'muted', id: 'fxc-v2' });
  const box2 = h('div', { id: 'fxc-m2' }, l2, r2, v2);
  const mapEl = h('div', { class: 'map fxcmap', id: 'fxc-map' }), sum = h('p', { class: 'fxsum', id: 'fxc-sum' });
  const ok = h('button', { class: 'btn pri', id: 'fxc-ok', onclick: () => { const r = bereich(); if (!r) return; sh.close(); onAdd(r); } }, 'Stück vormerken');
  const sh = sheet('Stück entfernen', h('div', null,
    h('p', { class: 'muted' }, 'Wähle, was aus dem Track fallen soll. Das Original bleibt erhalten. Rot ist das Stück, das entfernt wird.'),
    segBox, l1, r1, v1, box2, mapEl, sum,
    h('div', { class: 'row end' }, h('button', { class: 'btn', id: 'fxc-no', onclick: () => sh.close() }, 'Schließen'), ok)), { onclose: () => { try { MapKit.abbauen(mp); } catch (e) { /* ohne Karte */ } } });
  let mp = null, gKept = null, gCut = null;
  const zeichne = () => {
    if (!mp) return;
    if (gKept) mp.removeLayer(gKept);
    if (gCut) mp.removeLayer(gCut);
    const r = bereich(), teil = (a, b) => MapKit.line(pts.slice(a, b + 1), '#2e7d32', 4);
    gKept = L.layerGroup(r ? [r.r0 > 0 ? teil(0, r.r0 - 1) : null, r.r1 < last ? teil(r.r1 + 1, last) : null].filter(Boolean) : [teil(0, last)]).addTo(mp);
    gCut = r ? L.polyline(pts.slice(Math.max(0, r.r0 - 1), Math.min(n, r.r1 + 2)).map(p => [p.lat, p.lon]), { color: '#c62828', weight: 7, opacity: 0.9 }).addTo(mp) : null;
  };
  const upd = () => {
    segBox.replaceChildren(UI.seg([['end', 'Ende kürzen'], ['start', 'Anfang kürzen'], ['mid', 'Stück in der Mitte']], st.mode, k => { st.mode = k; upd(); }, { label: 'Art' }));
    box2.hidden = st.mode !== 'mid';
    const k1 = st.mode === 'end' ? st.e : st.mode === 'start' ? st.s : st.a;
    l1.textContent = st.mode === 'end' ? 'Der Track endet hier' : st.mode === 'start' ? 'Der Track beginnt hier' : 'Von';
    r1.value = k1; v1.textContent = wo(k1); r2.value = st.b; v2.textContent = wo(st.b);
    const r = bereich();
    if (!r) { sum.textContent = st.mode === 'mid' ? 'Wähle Anfang und Ende so, dass dazwischen Punkte liegen.' : 'Hier wird nichts entfernt. Verschiebe den Regler.'; ok.disabled = true; }
    else if (n - (r.r1 - r.r0 + 1) < TF.MIN_PUNKTE) { sum.textContent = 'Es müssen mindestens ' + TF.MIN_PUNKTE + ' Punkte übrig bleiben.'; ok.disabled = true; }
    else { const i = TF.stueckInfo(pts, r.r0, r.r1, Geo.dist); sum.textContent = `Rot: ${i.n} ${i.n === 1 ? 'Punkt' : 'Punkte'}, ${F.km(i.m)}${i.s ? ', ' + F.dur(i.s) : ''} werden entfernt – Original bleibt erhalten.`; ok.disabled = false; }
    zeichne();
  };
  r1.oninput = () => { const v = +r1.value; if (st.mode === 'end') st.e = v; else if (st.mode === 'start') st.s = v; else st.a = Math.min(v, st.b); upd(); };
  r2.oninput = () => { st.b = Math.max(+r2.value, st.a); upd(); };
  try { mp = MapKit.create(mapEl); mp.fitBounds(L.latLngBounds(pts.map(p => [p.lat, p.lon])), { padding: [16, 16] }); setTimeout(() => { try { mp.invalidateSize(); } catch (e) { /* Blatt schon zu */ } }, 80); } catch (e) { mp = null; }
  upd();
  return sh;
}

Views['/fix'] = async (root, [id]) => {
  const t = await DB.get('tours', id);
  if (!t) { root.append(topbar('GPS-Track korrigieren', { back: true }), UI.empty({ title: 'Diese Tour gibt es nicht mehr' })); return; }
  const pts = await Tours.points(id);
  const trk = await DB.get('tracks', id);
  const found = Fix.detect(pts, t.sport);
  found.fast = TrackFahrt.klassifiziere(pts, found.fast, t.sport, Geo.dist);      // 2.69.1: Fahrt (Ø >= 1,7 x Dauertempo, Mindestlänge) oder nur schneller Kandidat
  const skipped = pts.filter(p => p.skip).length;
  const mapEl = h('div', { class: 'map fixmap' });
  const info = h('div', { class: 'pad' });
  root.append(topbar('GPS-Track korrigieren', { back: true }), mapEl, info);
  const map = MapKit.create(mapEl);
  const layer = MapKit.line(pts, MapKit.routeColor(t.sport, '#2e7d32'), 4).addTo(map);
  if (pts.length) map.fitBounds(layer.getBounds(), { padding: [20, 20] });
  found.spike.forEach(i => L.circleMarker([pts[i].lat, pts[i].lon], { radius: 6, color: '#fff', weight: 2, fillColor: '#c62828', fillOpacity: 1 }).addTo(map));
  found.fast.forEach(r => L.polyline(pts.slice(r.from, r.to + 1).map(p => [p.lat, p.lon]), { color: '#ef6c00', weight: 7, opacity: 0.95 }).addTo(map));
  pts.forEach((p, i) => { if (p.skip && i && !p.newSeg) L.polyline([[pts[i - 1].lat, pts[i - 1].lon], [p.lat, p.lon]], { color: '#757575', weight: 6, dashArray: '2 8', opacity: 0.9 }).addTo(map); });
  setTimeout(() => { try { if (map.getContainer().isConnected) map.invalidateSize(); } catch (e) { /* Ansicht schon verlassen */ } }, 200);

  const done = async msg => { await Tours.recalc(id, { eigen: true }); toast(msg); Nav.render(); };
  /* 2.68.0: je schnellem Abschnitt eine Zeile mit Schalter „Auch aus dem Track entfernen“ (Vorgabe an: Auto, Bus; aus: Seilbahn, der Weg bleibt sichtbar). Reicht die Fahrt bis zum Ende
     (oder beginnt am Anfang), kürzt der Schalter den Track; in der Mitte entsteht eine Lücke (keine Linie). */
  const wahl = new Map();
  const zeile = (r, k, schluss) => {
    const b = TrackFahrt.beschreibe(pts, r, Geo.dist), art = TrackFahrt.trimArt(pts, r, Geo.dist);
    const fahrt = r.fahrt !== false;      // 2.69.1: Kandidaten (langsam/kurz) sind nicht vorgewählt
    wahl.set(r, fahrt);
    const hinweis = h('small', { class: 'muted', id: schluss + 'hint' + k }, art === 'end' ? 'Die Fahrt reicht bis zum Ende: der Track wird gekürzt, es bleibt keine Linie.' : art === 'start' ? 'Die Fahrt beginnt am Anfang: der Track wird gekürzt, es bleibt keine Linie.' : 'In der Mitte entsteht eine Lücke, keine gerade Linie.');
    const kopf = [(b.t0 ? F.time(b.t0) + ' Uhr · ' : '') + F.km(b.m) + (b.s > 0 ? ' in ' + F.dur(b.s) : ''), b.avg ? h('small', { class: 'muted' }, ' · Ø ' + Math.round(b.avg) + '\u00a0km/h, bis ' + Math.round(b.max) + '\u00a0km/h') : null];
    if (!fahrt) return h('div', { class: 'fxrun', id: schluss + k }, h('div', null, ...kopf), h('small', { class: 'muted', id: schluss + 'kand' + k }, 'langsam/kurz – vermutlich keine Fahrt'),
      UI.toggle('Trotzdem ausschließen', false, v => { wahl.set(r, !!v); knopf(); }, { id: schluss + 'sw' + k }));
    return h('div', { class: 'fxrun', id: schluss + k },
      h('div', null, ...kopf),
      UI.toggle('Auch aus dem Track entfernen', true, v => { wahl.set(r, !!v); hinweis.hidden = !v; }, { id: schluss + 'sw' + k }), hinweis);
  };
  const schnell = found.fast.map((r, k) => zeile(r, k, 'fx-run'));
  const altL = TrackFahrt.ausgeschlossene(pts), alt = altL.map((r, k) => zeile(r, k, 'fx-ex'));
  const cuts = [], cutBox = h('div', { id: 'fx-cuts' });
  const cutZeile = c => { const i = TrackFahrt.stueckInfo(pts, c.r0, c.r1, Geo.dist); return Object.assign({ art: c.r1 >= pts.length - 1 ? 'Ende gekürzt' : c.r0 <= 0 ? 'Anfang gekürzt' : 'Stück in der Mitte entfernt' }, i); };
  const cutOk = h('button', { class: 'btn pri', id: 'fx-cutok', hidden: true, onclick: async () => {
    const t = cuts.map(cutZeile).reduce((q, i) => ({ n: q.n + i.n, m: q.m + i.m }), { n: 0, m: 0 });
    if (!await confirmBox('Stück entfernen?', `${t.n} ${t.n === 1 ? 'Punkt' : 'Punkte'}, ${F.km(t.m)} werden entfernt – Original bleibt erhalten.`, 'Entfernen')) return;
    try { await Fix.applyRuns(id, [], new Set(), cuts.map(c => [c.r0, c.r1])); await done(cuts.length === 1 ? 'Stück entfernt' : cuts.length + ' Stücke entfernt'); } catch (e) { toastFehler('Stück entfernen', e); }
  } }, 'Stück entfernen');
  const cutListe = () => {
    cutBox.replaceChildren(...cuts.map((c, k) => { const i = cutZeile(c); return h('div', { class: 'fxrun', id: 'fx-cut' + k }, h('div', null, h('b', null, i.art), h('small', { class: 'muted' }, ` · ${i.n} ${i.n === 1 ? 'Punkt' : 'Punkte'}, ${F.km(i.m)}${i.s ? ', ' + F.dur(i.s) : ''}`)),
      h('button', { class: 'btn sm', id: 'fx-cutx' + k, onclick: () => { cuts.splice(k, 1); cutListe(); } }, 'Zurücknehmen')); }));
    cutOk.hidden = !cuts.length;
  };
  const knopf = () => { const b = document.getElementById('fx-fast'); if (b) b.disabled = !found.fast.some(r => r.fahrt || wahl.get(r)); };
  /* 2.69.1: Sammelknopf: Fahrten (vorgewählt) und, nur auf Wunsch („Trotzdem ausschließen“), Kandidaten; aus dem Track entfernt werden nur Fahrten (Schalter an). */
  const sammel = () => { const l = found.fast.filter(r => r.fahrt || wahl.get(r)); return { l, e: new Set(l.map((r, k) => r.fahrt && wahl.get(r) ? k : -1).filter(k => k >= 0)) }; };
  const gewaehlt = l => new Set(l.map((r, k) => wahl.get(r) ? k : -1).filter(k => k >= 0));
  info.append(
    h('p', { class: 'muted' }, 'Rote Punkte sind Ausreißer, orange Abschnitte sind für diese Sportart zu schnell (zum Beispiel Auto, Seilbahn oder GPS-Sprung). Grau gestrichelt ist bereits ausgeschlossen.'),
    h('p', { class: 'fxsum' }, h('b', { id: 'fx-sum' }, `${found.spike.length} Ausreißer · ${found.fast.length} schnelle Abschnitte` + (found.fast.length ? ' (' + found.fast.filter(r => r.fahrt).length + ' Fahrten)' : '') + (skipped ? ` · ${skipped} ausgeschlossene Punkte` : ''))),
    found.fast.length ? h('div', { id: 'fx-runs' }, h('p', { class: 'muted' }, 'Fahrten (Ø deutlich über dem Dauertempo, nicht zu kurz) werden aus Strecke und Dauer herausgerechnet. Schalter an: der Weg verschwindet auch aus dem Track, aus der Karte und aus der GPX-Datei (Auto, Bus). Schalter aus: der Weg bleibt sichtbar (Seilbahn). Langsame oder kurze schnelle Abschnitte (vermutlich keine Fahrt) bleiben zur Ansicht und werden nur auf Wunsch ausgeschlossen.'), ...schnell) : null,
    alt.length ? h('div', { id: 'fx-exs' }, h('p', { class: 'muted' }, 'Schon ausgeschlossene Abschnitte, deren Weg noch im Track steht:'), ...alt,
      h('button', { class: 'btn pri', id: 'fx-exrm', onclick: async () => { const e = gewaehlt(altL), k = (await Fix.applyRuns(id, altL, e)).entfernt; await done(k ? 'Aus dem Track entfernt: ' + k + (k === 1 ? ' Punkt' : ' Punkte') : 'Nichts entfernt'); } }, 'Aus dem Track entfernen')) : null,
    pts.length >= 8 ? h('div', { id: 'fx-cutsec' }, h('h3', null, 'Stück entfernen'), h('p', { class: 'muted' }, 'Lief die Aufzeichnung nach der Wanderung weiter (zum Beispiel die Autofahrt nach Hause), kürzt du hier das Ende. Auch den Anfang oder ein Stück in der Mitte kannst du selbst wählen; in der Mitte entsteht eine Lücke ohne Linie.'),
      h('button', { class: 'btn', id: 'fx-cut', onclick: () => stueckBlatt(pts, found, r => { cuts.push(r); cutListe(); }) }, 'Stück entfernen …'), cutBox, cutOk) : null,
    h('div', { class: 'col' },
      h('button', { class: 'btn pri', id: 'fx-spike', disabled: !found.spike.length, onclick: async () => { await Fix.removePoints(id, new Set(found.spike)); await done(found.spike.length + ' Ausreißer entfernt'); } }, 'Ausreißer entfernen'),
      h('button', { class: 'btn pri', id: 'fx-fast', disabled: !found.fast.some(r => r.fahrt), onclick: async () => { const { l, e } = sammel(); try { await Fix.applyRuns(id, l, e); } catch (x) { toastFehler('Korrigieren', x); return; } await done('Schnelle Abschnitte ausgeschlossen' + (e.size ? ', ' + e.size + (e.size === 1 ? ' Fahrt' : ' Fahrten') + ' aus dem Track entfernt' : '')); } }, 'Schnelle Abschnitte ausschließen'),
      trk && trk.orig ? h('button', { class: 'btn', id: 'fx-restore', onclick: async () => { if (await confirmBox('Original wiederherstellen?', 'Der Track wird wieder so, wie er importiert oder aufgezeichnet wurde.', 'Wiederherstellen')) { await Fix.restoreTrack(id); await done('Original wiederhergestellt'); } } }, 'Original wiederherstellen') : null));
  return () => MapKit.abbauen(map);
};

/* Namensvorschläge: Orte (Start, Ziel, weitester Punkt) und Gipfel in der Nähe des höchsten Punkts. */
const Suggest = {
  sportName: { hike: 'Wanderung', walk: 'Spaziergang', mtb: 'MTB-Tour', bike: 'Radtour', racebike: 'Rennradtour', ebike: 'E-Bike-Tour', run: 'Lauf', ski: 'Skitour', skitour: 'Skitour', skialpin: 'Skitag',
    nordic: 'Langlauftour', mountaineering: 'Bergtour', snowshoe: 'Schneeschuhtour', climbing: 'Klettertour', nordicwalking: 'Nordic-Walking-Runde', trailrun: 'Traillauf', gravel: 'Graveltour',
    emtb: 'E-MTB-Tour', bikepacking: 'Bikepacking-Tour', snowboard: 'Snowboardtag', kayak: 'Paddeltour', rowing: 'Rudertour', dragonboat: 'Drachenbootfahrt', rafting: 'Raftingtour',
    boat: 'Bootsfahrt', skateboard: 'Skaterunde', inline: 'Inlinerrunde', horse: 'Ausritt', paraglide: 'Gleitschirmflug' },
  async peak(lat, lon) {
    const q = `[out:json][timeout:10];(node(around:350,${lat},${lon})["natural"~"peak|saddle"]["name"];node(around:350,${lat},${lon})["tourism"="alpine_hut"]["name"];);out;`;
    const r = await Native.http({ url: 'https://overpass-api.de/api/interpreter?data=' + encodeURIComponent(q), headers: { 'User-Agent': 'MeinTourentagebuch/1.0' } });
    if (r.status !== 200) throw new Error('Overpass: HTTP ' + r.status);
    const els = (JSON.parse(r.body).elements || []).filter(e => e.tags && e.tags.name);
    els.sort((a, b) => Geo.dist(lat, lon, a.lat, a.lon) - Geo.dist(lat, lon, b.lat, b.lon));
    return els.length ? els[0].tags.name : null;
  },
  /** Liste von Namensvorschlägen (ohne den aktuellen Namen), höchstens 6. */
  async names(t, pts) {
    if (!pts.length) throw new Error('Keine Streckenpunkte vorhanden');
    const sp = Suggest.sportName[Sports.anzeige(t.sport)] || 'Tour', s = pts[0], e = pts[pts.length - 1];
    const far = pts.reduce((m, p) => Geo.dist(s.lat, s.lon, p.lat, p.lon) > Geo.dist(s.lat, s.lon, m.lat, m.lon) ? p : m, s);
    const hi = pts.reduce((m, p) => p.ele != null && (m == null || p.ele > m.ele) ? p : m, null);
    const loop = Geo.dist(s.lat, s.lon, e.lat, e.lon) < Math.max(500, 0.15 * (t.dist || 0));
    const errs = []; const safe = async f => { try { return await f(); } catch (x) { errs.push(x.message); return null; } };
    const a = await safe(() => Places.name(s.lat, s.lon));
    const b = loop ? null : await safe(() => Places.name(e.lat, e.lon));
    const f = loop && Geo.dist(s.lat, s.lon, far.lat, far.lon) > 2500 ? await safe(() => Places.name(far.lat, far.lon)) : null;
    const wantPeak = hi && s.ele != null && hi.ele - s.ele >= 150 && ['hike', 'mountaineering', 'snowshoe', 'climbing', 'trailrun', 'ski', 'skitour'].includes(Sports.anzeige(t.sport));
    const pk = wantPeak ? await safe(() => Suggest.peak(hi.lat, hi.lon)) : null;
    const out = [];
    if (!loop && a && b && a !== b) out.push(`${sp} von ${a} nach ${b}`);
    if (pk) out.push(a ? `${sp} ${a} – ${pk}` : `${sp} zum ${pk}`);
    if (a) out.push(`${sp} bei ${a}`);
    if (f && a && f !== a) out.push(`${sp} ${a} – ${f}`);
    if (loop && a) out.push(t.sport === 'hike' || t.sport === 'run' ? `Runde um ${a}` : `${sp}-Runde ${a}`);
    const res = [...new Set(out)].filter(x => x !== t.name).slice(0, 6);
    if (!res.length && errs.length) throw new Error(errs[0]);
    return res;
  },
};
