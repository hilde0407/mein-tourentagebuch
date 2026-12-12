'use strict';
/* Erzählung: die Tour als Zeitleiste (Start, Fotogruppen, Ziel) mit Ortsnamen, Fotostandorten auf der Karte und Kommentaren zu Fotos (2.41.0: ein Kommentar je Foto, Feld `note` des Fotos; Bearbeiten wie in der Vollbild-Ansicht, KommentarUI). */
const Places = {
  last: 0,
  async name(lat, lon) {
    const key = lat.toFixed(3) + ',' + lon.toFixed(3), cache = await DB.kvGet('places', {});
    if (key in cache) return cache[key] || null;
    const wait = 1100 - (Date.now() - Places.last); if (wait > 0) await new Promise(r => setTimeout(r, wait));
    Places.last = Date.now();
    const r = await Native.http({ url: `https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=14&addressdetails=1&accept-language=de&lat=${lat.toFixed(3)}&lon=${lon.toFixed(3)}`, headers: { 'User-Agent': 'MeinTourentagebuch/1.0' } });
    if (r.status !== 200) throw new Error('Ortssuche: HTTP ' + r.status);
    const a = (JSON.parse(r.body).address) || {};
    const n = ['hamlet', 'village', 'suburb', 'town', 'city_district', 'city', 'municipality', 'county'].map(k => a[k]).find(Boolean) || '';
    const c2 = await DB.kvGet('places', {}); c2[key] = n; await DB.kvSet('places', c2);
    return n || null;
  },
};
Views['/story'] = async (root, [id]) => {
  const t = await DB.get('tours', id);
  if (!t) { root.append(topbar('Erzählung', { back: true }), UI.empty({ title: 'Diese Tour gibt es nicht mehr' })); return; }
  const pts = await Tours.points(id);
  const photos = (await DB.byIndex('photos', 'tour', id)).sort((a, b) => a.ts - b.ts);
  const ev = [{ ts: t.start, kind: 'start', txt: 'Start', pos: pts.length ? [pts[0].lat, pts[0].lon] : null }];
  let grp = null;
  photos.forEach(p => {
    if (grp && p.ts - grp.last < 600000) { grp.ph.push(p); grp.last = p.ts; if (!grp.pos && p.lat != null) grp.pos = [p.lat, p.lon]; return; }
    grp = { ts: p.ts, last: p.ts, kind: 'ph', ph: [p], pos: p.lat != null ? [p.lat, p.lon] : null };
    ev.push(grp);
  });
  ev.push({ ts: t.end || t.start, kind: 'end', txt: 'Ziel', pos: pts.length ? [pts[pts.length - 1].lat, pts[pts.length - 1].lon] : null });
  ev.sort((a, b) => a.ts - b.ts);
  const icon = k => ({ start: '🏁', end: '🎯', ph: '📷' })[k];
  const rel = ts => { const m = Math.max(0, Math.round((ts - t.start) / 60000)); return '+' + F.dur(m * 60); };
  const mapEl = h('div', { class: 'map tmap' });
  const tl = h('div', { class: 'stl pad' });
  const cmText = e => e.ph.filter(p => FotoKommentarCalc.von(p)).map(p => h('div', { class: 'scm' }, '💬 ' + FotoKommentarCalc.von(p)));
  const draw = () => {
    tl.innerHTML = '';
    ev.forEach((e, i) => {
      const body = h('div', { class: 'sbody' }, h('div', { class: 'stt' }, icon(e.kind) + ' ' + (e.kind === 'ph' ? e.ph.length + (e.ph.length > 1 ? ' Fotos' : ' Foto') : e.txt)), h('div', { class: 'splc muted' }, e.place ? '📌 ' + e.place : ''));
      if (e.kind === 'ph') {
        body.append(h('div', { class: 'sph-row' }, e.ph.slice(0, 8).map(p => h('button', { class: 'sph', 'aria-label': 'Foto öffnen', onclick: ev2 => { ev2.stopPropagation(); openPhoto(p); } },
          h('img', { src: Photos.thumb(p.id), alt: '', loading: 'lazy' }), FotoKommentarCalc.von(p) ? h('b', { 'aria-label': 'mit Kommentar' }, '💬') : null)), e.ph.length > 8 ? h('span', { class: 'muted' }, '+' + (e.ph.length - 8)) : null), ...cmText(e));
      }
      const row = h('div', { class: 'stev', 'data-e': i, onclick: () => { if (e.pos) { map.setView(e.pos, 16); mapEl.scrollIntoView({ behavior: 'smooth', block: 'center' }); } } },
        h('div', { class: 'stm' }, h('b', null, F.time(e.ts)), h('small', { class: 'muted' }, rel(e.ts))), body);
      tl.append(row);
    });
  };
  function openPhoto(p) {
    const e = KommentarUI.editor(p, { onsaved: () => sh.close() });
    const sh = sheet('Foto und Kommentar', h('div', null, h('img', { src: Photos.url(p.id), alt: '', style: { width: '100%', maxHeight: '45vh', objectFit: 'contain', borderRadius: '6px' } }), e.el), { onclose: () => { e.flush().then(() => draw()); } });      // schließen speichert
  }
  root.append(h('header', { class: 'top' }, h('button', { class: 'ico', 'aria-label': 'Zurück', onclick: () => Nav.back() }, '←'), h('h1', null, t.name), h('span', { class: 'sp' })), mapEl,
    h('div', { class: 'pad' }, h('div', { class: 'sub' }, `${F.date(t.start)} · ${F.km(t.dist)} · ↑ ${F.m(t.up)}${t.dur ? ' · ' + F.dur(t.dur) : ''}`)), tl);
  const map = MapKit.create(mapEl);
  if (pts.length) { const ln = MapKit.line(pts, MapKit.routeColor(t.sport, '#2e7d32'), 5).addTo(map); map.fitBounds(ln.getBounds(), { padding: [24, 24] }); }
  ev.forEach(e => { if (e.pos && e.kind !== 'ph') MapKit.dot(e.pos[0], e.pos[1], e.kind === 'start' ? '#2e7d32' : '#c62828', e.kind === 'start' ? 'S' : 'Z').addTo(map); });
  photos.filter(p => p.lat != null).forEach(p => MapKit.photoMarker(p, () => openPhoto(p)).addTo(map));
  setTimeout(() => { try { if (map.getContainer().isConnected) map.invalidateSize(); } catch (e) { /* Ansicht schon verlassen */ } }, 200);
  draw();
  let alive = true;
  (async () => {      // Ortsnamen der Stationen nachladen (zwischengespeichert; ohne Internet bleibt die Zeile leer)
    for (let i = 0; i < ev.length && alive; i++) {
      const e = ev[i]; if (!e.pos) continue;
      try { const n = await Places.name(e.pos[0], e.pos[1]); if (n && alive) { e.place = n; const box = tl.querySelector(`.stev[data-e="${i}"] .splc`); if (box) box.textContent = '📌 ' + n; } } catch (er) { return; }
    }
  })();
  return () => { alive = false; MapKit.abbauen(map); };
};
