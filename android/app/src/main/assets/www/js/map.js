'use strict';
/* Karten (Leaflet): Kartenquellen, Offline-Kacheln, Spuren, Foto-Marker, Höhenprofil. */
/* Leaflet-Absicherung: Wird eine Karte entfernt, während noch eine Zoom-/Schwenk-Animation läuft, rufen Zeitgeber später Funktionen
   einer schon abgebauten Karte auf und lösen einen Fehler aus. Diese Aufrufe werden dann übersprungen. */
['_onZoomTransitionEnd', '_animateZoom', '_tryAnimatedPan', '_catchTransitionEnd'].forEach(n => {
  const o = L.Map.prototype[n]; if (!o) return;
  L.Map.prototype[n] = function () { return this._mapPane ? o.apply(this, arguments) : undefined; };
});
const MapKit = {
  providers: {
    osm: { name: 'Straßenkarte (OpenStreetMap)', url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', max: 19, attr: '© OpenStreetMap-Mitwirkende' },
    topo: { name: 'Wanderkarte (OpenTopoMap)', url: 'https://tile.opentopomap.org/{z}/{x}/{y}.png', max: 17, attr: '© OpenStreetMap-Mitwirkende, SRTM | © OpenTopoMap (CC-BY-SA)' },
    custom: { name: 'Eigener Kartenserver', url: '', max: 19, attr: 'Kartendaten: siehe Anbieter' },
  },
  /* 2.76.0: fertige Adressen für „Eigener Kartenserver“; {key} bleibt stehen und wird erst beim Laden ersetzt. */
  vorlagen: [
    ['Thunderforest Outdoors', 'https://tile.thunderforest.com/outdoors/{z}/{x}/{y}.png?apikey={key}'],
    ['MapTiler Outdoor', 'https://api.maptiler.com/maps/outdoor-v2/256/{z}/{x}/{y}.png?key={key}'],
    ['IGN Plan (Frankreich, ohne Schlüssel)', 'https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2&STYLE=normal&TILEMATRIXSET=PM&FORMAT=image/png&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}'],
  ],
  quelle(url) { return /thunderforest\.com/.test(url) ? '© Thunderforest, © OpenStreetMap-Mitwirkende' : /maptiler\.com/.test(url) ? '© MapTiler, © OpenStreetMap-Mitwirkende' : /geopf\.fr/.test(url) ? '© IGN' : ''; },
  /* 2.76.1: Knopf „Mein Standort“ – sagt, dass gesucht wird, und warum es gegebenenfalls nicht geklappt hat (vorher blieb er einfach stumm). */
  standort(map) {
    const gefunden = () => map.off('locationerror', fehler);
    const fehler = e => {
      map.off('locationfound', gefunden);
      toast(e.code === 1 ? 'Kein Zugriff auf den Standort. Bitte in den Android-Einstellungen der App „Standort“ erlauben.'
        : e.code === 3 ? 'Standort nicht rechtzeitig gefunden. Ist der Standort am Handy eingeschaltet? Im Freien geht es besser.'
        : 'Standort nicht verfügbar. Ist der Standort am Handy eingeschaltet?');
    };
    map.off('locationfound').off('locationerror');
    map.on('locationfound', e => { if (map.mtOrt) map.mtOrt.remove(); map.mtOrt = L.circleMarker(e.latlng, { radius: 8, color: '#fff', weight: 3, fillColor: '#1565c0', fillOpacity: 1 }).addTo(map); });
    map.once('locationfound', gefunden); map.once('locationerror', fehler);
    toast('Standort wird gesucht …');
    map.locate({ setView: true, maxZoom: 15, enableHighAccuracy: true, timeout: 20000, maximumAge: 30000 });
  },
  sportColor: Sports.farben(),      // 2.19.0: Kartenfarben aus dem Sportarten-Katalog (js/parse.js)
  /** Streckenfarbe: eigene Wahl (Einstellungen) oder die Farbe der Sportart. */
  routeColor(sport, fb) { const c = Set_.get('routeColor'); return /^#[0-9a-f]{6}$/i.test(c || '') ? c : (MapKit.sportColor[sport] || fb || '#2e7d32'); },
  cacheName: 'tiles-v1',

  layer() {
    let id = Set_.get('tiles') || 'osm';
    // 2.11.0: ohne Netz die gespeicherte Wanderkarte zeigen, wenn die Straßenkarte gewählt ist (die darf nicht offline gespeichert werden)
    if (id === 'osm' && typeof Offline !== 'undefined' && Offline.lieberTopo()) id = 'topo';
    let p = MapKit.providers[id] || MapKit.providers.osm;
    let url = p.url;
    if (id === 'custom') url = (Set_.get('tileUrl') || '').replace('{key}', Set_.get('tileKey') || '') || MapKit.providers.osm.url;
    return new MapKit.CachedTiles(url, { maxZoom: p.max, attribution: (id === 'custom' && MapKit.quelle(url)) || p.attr, crossOrigin: true });
  },
  _tileLayerClass: null,
  /** 2.11.0: gesehene Kacheln im Zwischenspeicher der Oberfläche merken (Einstellung, Vorgabe an); höchstens OfflineCalc.MERKEN_MAX, die ältesten fallen heraus. */
  merken() { return Set_.get('tileMerken') !== false; },
  _neu: 0,
  gemerkt() { if (++MapKit._neu % 100 === 0) MapKit.kuerzen().catch(() => {}); },
  async kuerzen(max) {
    const lim = max == null ? OfflineCalc.MERKEN_MAX : max, c = await caches.open(MapKit.cacheName), k = await c.keys();
    for (const r of k.slice(0, Math.max(0, k.length - lim))) await c.delete(r);
    return Math.max(0, k.length - lim);
  },
  LEER: 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==',
  init() {
    if (MapKit.CachedTiles) return;
    /* 2.24.2: Leaflet-Eigenart beim Abbau mit Canvas-Zeichnung: Beim map.remove() wird zuerst die Zeichenfläche entfernt, danach die Linien darauf;
       jede entfernte Linie plant noch ein Neuzeichnen (requestAnimationFrame) auf der schon gelöschten Fläche: „Cannot read properties of undefined (reading 'clearRect')“.
       Ein Neuzeichnen ohne Zeichenfläche oder Karte tut jetzt nichts. */
    if (L.Canvas && !L.Canvas.prototype._mtGuard) {
      L.Canvas.prototype._mtGuard = true;
      for (const n of ['_redraw', '_update']) {
        const o = L.Canvas.prototype[n];
        L.Canvas.prototype[n] = function () { if (!this._ctx || !this._map) return undefined; return o.apply(this, arguments); };
      }
    }
    MapKit.CachedTiles = L.TileLayer.extend({
      createTile(coords, done) {
        const img = document.createElement('img');
        img.alt = ''; img.setAttribute('role', 'presentation');
        const url = this.getTileUrl(coords);
        const fin = (err) => done(err, img);
        const useBlob = b => { const u = URL.createObjectURL(b); img.onload = () => { URL.revokeObjectURL(u); fin(null); }; img.onerror = () => fin(null); img.src = u; };
        (async () => {
          let c = null;
          try { if (window.caches) c = await caches.open(MapKit.cacheName); } catch (e) { c = null; }
          try {
            let r = c ? await c.match(url) : null;
            if (!r) {
              // In der App liefert die Hülle gespeicherte Offline-Kacheln für diese Adresse selbst aus (X-MT-Offline) – die nicht doppelt merken
              r = await fetch(url, { mode: 'cors' }); if (!r.ok) throw 0;
              if (c && MapKit.merken() && !r.headers.get('X-MT-Offline')) c.put(url, r.clone()).then(MapKit.gemerkt, () => {});
            }
            useBlob(await r.blob());
          } catch (e) {
            // Ohne Netz: still eine leere Kachel statt eines zweiten vergeblichen Versuchs (keine Fehlerflut im Protokoll)
            if (navigator.onLine === false) { img.classList.add('tile-off'); img.onload = img.onerror = () => fin(null); img.src = MapKit.LEER; return; }
            img.onload = () => fin(null); img.onerror = () => fin(null); img.src = url;
          }
        })();
        return img;
      },
    });
  },
  create(el, opts) {
    MapKit.init();
    const m = L.map(el, { zoomControl: false, attributionControl: true, preferCanvas: true }).setView([47.5, 11.2], opts && opts.zoom || 8);
    MapKit.layer().addTo(m);
    L.control.zoom({ position: 'topright' }).addTo(m);
    return m;
  },
  /** 2.24.2: Karte sicher abbauen (der EINE Weg statt einzelner remove()-Aufrufe): Ortung und Animationen anhalten, alle Ereignisse abmelden,
   *  erst dann entfernen. Verhindert „Cannot read properties of undefined (reading '_leaflet_pos')“, wenn ein Zoom-/Schiebe-Ereignis
   *  nach dem Seitenwechsel noch einmal feuert. Mehrfaches Aufrufen schadet nicht. */
  abbauen(m) {
    if (!m || m._tot) return;
    m._tot = true;
    try { m.stopLocate(); } catch (e) { /* egal */ }
    try { m.stop(); } catch (e) { /* egal */ }
    try { m.off(); } catch (e) { /* egal */ }
    try { m.remove(); } catch (e) { /* schon weg */ }
  },
  /** Lebt die Karte noch (nicht abgebaut, Oberfläche geladen)? Für Ereignis-Handler. */
  lebt(m) { return !!(m && !m._tot && m._loaded && m._mapPane); },
  async cacheCount() { try { return (await (await caches.open(MapKit.cacheName)).keys()).length; } catch (e) { return 0; } },
  async clearCache() { try { if (window.GsKacheln) { GsKacheln.fliegt.clear(); GsKacheln.pool.clear(); } await caches.delete(MapKit.cacheName); await caches.delete('gelaende-v1'); } catch (e) { /* egal */ } },      // 2.69.2: auch die Kacheln, die die Flug-Ansicht 20 s im Arbeitsspeicher hält (sonst „Leeren“ wirkungslos bis dahin)      // 2.51.0: auch Höhen- und Satellitenkacheln der Flug-Ansicht

  line(pts, color, w) {
    const segs = []; let cur = [];
    pts.forEach((p, i) => { if (p.newSeg && cur.length) { segs.push(cur); cur = []; } cur.push([p.lat, p.lon]); });
    if (cur.length) segs.push(cur);
    return L.polyline(segs, { color, weight: w || 5, opacity: 0.9, lineJoin: 'round' });
  },
  /** Pulszonen: Farben und Namen (Zone 1 = ruhig … Zone 5 = maximal). */
  hrColor: ['#4fc3f7', '#66bb6a', '#ffca28', '#fb8c00', '#e53935'],
  hrName: ['Zone 1 · ruhig', 'Zone 2 · locker', 'Zone 3 · fordernd', 'Zone 4 · hart', 'Zone 5 · maximal'],
  hrMax() { const v = parseInt(Set_.get('hrMax'), 10); return v >= 120 && v <= 230 ? v : 190; },
  /** Strecke in Pulszonen-Farben. Abschnitte ohne Messwert bleiben grau. */
  lineHr(pts, w) {
    const hm = MapKit.hrMax(), g = L.layerGroup();
    let cur = [], z = -2;
    const flush = () => {
      if (cur.length > 1) g.addLayer(L.polyline(cur, { color: z < 0 ? '#9e9e9e' : MapKit.hrColor[z], weight: w || 5, opacity: 0.9, lineJoin: 'round' }));
      cur = cur.length ? [cur[cur.length - 1]] : [];
    };
    pts.forEach(p => {
      const nz = p.hr ? Tours.hrZone(p.hr, hm) : -1;
      if (p.newSeg) { flush(); cur = []; }
      if (nz !== z) { flush(); z = nz; }
      cur.push([p.lat, p.lon]);
    });
    flush();
    return g;
  },
  dot(lat, lon, color, label) {
    return L.marker([lat, lon], { icon: L.divIcon({ className: 'mk', html: `<span style="background:${esc(color)}">${esc(label || '')}</span>`, iconSize: [26, 26], iconAnchor: [13, 13] }) });
  },
  /** Pin mit Kommentar. */
  pin(p) {
    const k = L.marker([p.lat, p.lon], { icon: L.divIcon({ className: 'mk', html: '<span style="background:#6a1b9a">' + Ico.svg('pin', 15) + '</span>', iconSize: [26, 26], iconAnchor: [13, 13] }) });
    if (p.text) k.bindPopup(String(p.text).replace(/[<>&]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' }[c])));
    return k;
  },
  photoMarker(p, onclick) {
    const m = L.marker([p.lat, p.lon], { icon: L.divIcon({ className: 'pmk', html: `<img src="${Photos.thumb(p.id)}" alt="" loading="lazy" class="${p.pos === 'track' || p.pos === 'zeit' ? 'est' : ''}">`, iconSize: [38, 38], iconAnchor: [19, 19] }) });
    m.on('click', () => onclick(p));
    return m;
  },

  /** Höhenprofil auf ein Canvas zeichnen. onMove(index|null) wird beim Berühren aufgerufen. */
  profile(canvas, pts, onMove) {
    const dpr = window.devicePixelRatio || 1, W = canvas.clientWidth, H = canvas.clientHeight;
    canvas.width = W * dpr; canvas.height = H * dpr;
    const g = canvas.getContext('2d'); g.scale(dpr, dpr);
    const cs = getComputedStyle(document.documentElement);
    const ink = cs.getPropertyValue('--muted').trim() || '#666', acc = cs.getPropertyValue('--acc').trim() || '#2e7d32';
    const xs = [0]; for (let i = 1; i < pts.length; i++) xs.push(xs[i - 1] + (pts[i].newSeg ? 0 : Geo.dist(pts[i - 1].lat, pts[i - 1].lon, pts[i].lat, pts[i].lon)));
    const el = Geo.smooth(pts.map(p => p.ele), 3);
    const vals = el.filter(v => v != null);
    g.clearRect(0, 0, W, H);
    if (vals.length < 2) { g.fillStyle = ink; g.font = '13px sans-serif'; g.fillText('Keine Höhendaten', 12, H / 2); return null; }
    let mn = Math.min(...vals), mx = Math.max(...vals); if (mx - mn < 20) { mx = mn + 20; }
    const L_ = 38, B = 18, T = 6, tot = xs[xs.length - 1] || 1;
    const X = d => L_ + d / tot * (W - L_ - 6), Y = v => T + (1 - (v - mn) / (mx - mn)) * (H - T - B);
    g.strokeStyle = 'rgba(128,128,128,.25)'; g.fillStyle = ink; g.font = '11px sans-serif'; g.lineWidth = 1;
    for (let k = 0; k <= 3; k++) { const v = mn + (mx - mn) * k / 3, y = Y(v); g.beginPath(); g.moveTo(L_, y); g.lineTo(W - 6, y); g.stroke(); g.fillText(Math.round(v), 2, y + 4); }
    g.fillText(F.km(tot), W - 52, H - 3);
    g.beginPath(); let first = true, lastX = L_;
    el.forEach((v, i) => { if (v == null) return; const x = X(xs[i]), y = Y(v); if (first) { g.moveTo(x, y); first = false; } else g.lineTo(x, y); lastX = x; });
    g.strokeStyle = acc; g.lineWidth = 2; g.stroke();
    g.lineTo(lastX, H - B); g.lineTo(L_, H - B); g.closePath(); g.fillStyle = acc + '33'; g.fill();
    const hrs = pts.map(p => p.hr || null), hv = hrs.filter(Boolean);
    if (hv.length > 4) {                                          // Pulskurve über das Profil legen
      const hmn = Math.min(...hv), hmx = Math.max(...hv), hr0 = hmx - hmn < 10 ? hmn - 5 : hmn, hr1 = hmx - hmn < 10 ? hmx + 5 : hmx;
      g.beginPath();
      let st = true;
      hrs.forEach((v, i) => {
        if (!v) { st = true; return; }
        const x = X(xs[i]), y = T + (1 - (v - hr0) / (hr1 - hr0)) * (H - T - B);
        if (st) { g.moveTo(x, y); st = false; } else g.lineTo(x, y);
      });
      g.strokeStyle = '#e53935'; g.lineWidth = 1.6; g.stroke();
      g.fillStyle = '#e53935'; g.font = '11px sans-serif'; g.fillText(hmn + '–' + hmx + ' bpm', L_ + 4, T + 11);
    }
    let cur = null;
    const idxAt = ev => { const r = canvas.getBoundingClientRect(), x = (ev.touches ? ev.touches[0].clientX : ev.clientX) - r.left; const d = Math.max(0, Math.min(tot, (x - L_) / (W - L_ - 6) * tot)); let lo = 0, hi = xs.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (xs[m] < d) lo = m; else hi = m; } return lo; };
    const mv = ev => { const i = idxAt(ev); if (onMove) onMove(i, { dist: xs[i], ele: pts[i].ele, hr: pts[i].hr || null }); };
    canvas.onpointermove = mv; canvas.onpointerdown = mv; canvas.onpointerleave = () => onMove && onMove(null);
    return xs;
  },
};
