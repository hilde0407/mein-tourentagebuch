'use strict';
/* Rechenlogik ohne Oberfläche (2.28.0): „Schon gelaufen?“ – zu einer Strecke (geplante Tour, Importvorschau, Buchtour) die eigenen gemachten Touren finden,
   die dieselbe Strecke gegangen oder gefahren sind. Regel (alle Schwellen in SCHWELLE):
     – Vorfilter: gemachte Tour (nicht geplant, nicht ausgeblendet, mit Startzeit), Umgrenzungen überlappen (mit Rand), Länge der Tour höchstens 2,5-mal die der
       Strecke (+ 500 m); eine viel längere Tour deckt die Strecke zwar ab, ist aber meist ein ganz anderer Weg im selben Wegenetz;
     – Deckung: die Strecke wird alle 25 m abgetastet (höchstens 800 Stützpunkte), die Tour alle 15 m verdichtet; ein Stützpunkt der Strecke ist gedeckt, wenn die Tour höchstens 40 m entfernt ist;
     – Treffer: mindestens 85 % der Stützpunkte gedeckt und Start und Ziel der Strecke höchstens 150 m von der Tour entfernt (Teilstück einer längeren Tour zählt, ein Stück der Strecke nicht);
     – „ganz“: mindestens 95 % gedeckt und die Tour nicht länger als 1,25-mal die Strecke (+ 300 m); sonst „überwiegend“.
   Die Richtung spielt keine Rolle. Ergebnis: Treffer mit Datum, Name, Deckungsgrad, neueste zuerst. Zwischenspeicher: abgetastete Touren (höchstens 150) und Ergebnisse je Strecke.
   Entschieden wird hier nichts: Die Funktionen liefern nur Treffer; Anzeige und Texte nutzen sie. Läuft im Browser (globales `SchonGelaufen`) und in Node. Kein DOM.
   Wortlaut nach Leitfaden: „Schon gelaufen“ (wie „Gelaufen am“ auf der Tourseite), Plural „Touren“. */
(function (root) {
  const SCHWELLE = { abstand: 40, endAbstand: 150, ueberwiegend: 0.85, ganz: 0.95, maxLang: 2.5, maxLangPlus: 500, ganzLang: 1.25, ganzLangPlus: 300, schrittPlan: 25, maxPlan: 800, schrittTour: 15, maxTour: 6000, rand: 0.0006 };
  const M = 111195, ZELLE = 40, MAX_CACHE = 150;
  const gut = p => !!p && isFinite(p.lat) && isFinite(p.lon);
  const zaehlt = t => !!t && t.status !== 'planned' && !t.hidden && t.timed !== false && typeof t.start === 'number' && isFinite(t.start) && t.start > 0 && Array.isArray(t.bbox) && t.bbox.length === 4;
  const zk = (cx, cy) => cx * 100003 + cy;

  /** Umgrenzung [minLat, minLon, maxLat, maxLon] (wie Geo.bbox). */
  function umgrenzung(pts) {
    let a = 90, b = 180, c = -90, d = -180;
    for (const p of pts) { if (p.lat < a) a = p.lat; if (p.lat > c) c = p.lat; if (p.lon < b) b = p.lon; if (p.lon > d) d = p.lon; }
    return [a, b, c, d];
  }
  /** Länge in m (lokale Ebene, genügt für Streckenlängen). */
  function laenge(pts) {
    let s = 0;
    for (let i = 1; i < pts.length; i++) { const k = Math.cos((pts[i].lat + pts[i - 1].lat) / 2 * Math.PI / 180) * M; s += Math.hypot((pts[i].lon - pts[i - 1].lon) * k, (pts[i].lat - pts[i - 1].lat) * M); }
    return s;
  }
  /** Punkte gleichmäßig entlang der Strecke: alle `schritt` m, Anfang und Ende immer dabei, höchstens `max` Stück (dann größerer Schritt). Lücken (newSeg) werden nicht überbrückt. */
  function abtasten(pts, schritt, max) {
    const l = (pts || []).filter(gut);
    if (!l.length) return [];
    const gesamt = laenge(l), st = Math.max(schritt, gesamt / Math.max(1, max - 1)), out = [{ lat: l[0].lat, lon: l[0].lon }];
    let rest = st;
    for (let i = 1; i < l.length; i++) {
      const a = l[i - 1], b = l[i];
      if (b.newSeg) { out.push({ lat: b.lat, lon: b.lon }); rest = st; continue; }
      const k = Math.cos((a.lat + b.lat) / 2 * Math.PI / 180) * M, dx = (b.lon - a.lon) * k, dy = (b.lat - a.lat) * M, len = Math.hypot(dx, dy);
      let pos = rest;
      while (pos < len) { const u = pos / len; out.push({ lat: a.lat + (b.lat - a.lat) * u, lon: a.lon + (b.lon - a.lon) * u }); pos += st; }
      rest = pos - len;
    }
    const z = l[l.length - 1], o = out[out.length - 1];
    if (o.lat !== z.lat || o.lon !== z.lon) out.push({ lat: z.lat, lon: z.lon });
    return out;
  }
  /** Tour für schnelle Abstandsfragen vorbereiten: verdichtete Punkte in lokalen Metern, Raster mit 40-m-Zellen. */
  function vorbereiten(pts) {
    const d = abtasten(pts, SCHWELLE.schrittTour, SCHWELLE.maxTour), n = d.length, la0 = n ? d[0].lat : 0, lo0 = n ? d[0].lon : 0, k = Math.cos(la0 * Math.PI / 180) * M;
    const x = new Float64Array(n), y = new Float64Array(n), g = new Map();
    for (let i = 0; i < n; i++) {
      x[i] = (d[i].lon - lo0) * k; y[i] = (d[i].lat - la0) * M;
      const key = zk(Math.floor(x[i] / ZELLE), Math.floor(y[i] / ZELLE)); let l = g.get(key); if (!l) g.set(key, l = []); l.push(i);
    }
    return { n, la0, lo0, k, x, y, g, len: laenge((pts || []).filter(gut)), bb: n ? umgrenzung(d) : null };
  }
  /** Liegt der Punkt höchstens r Meter von einem Stützpunkt der Tour? */
  function nah(v, la, lo, r) {
    if (!v.n) return false;
    const px = (lo - v.lo0) * v.k, py = (la - v.la0) * M, cx = Math.floor(px / ZELLE), cy = Math.floor(py / ZELLE), z = Math.ceil(r / ZELLE), r2 = r * r;
    for (let a = -z; a <= z; a++) for (let b = -z; b <= z; b++) {
      const l = v.g.get(zk(cx + a, cy + b)); if (!l) continue;
      for (const i of l) if ((v.x[i] - px) ** 2 + (v.y[i] - py) ** 2 <= r2) return true;
    }
    return false;
  }
  /** Deckung einer Strecke (abgetastete Punkte) durch eine vorbereitete Tour: { anteil, start, ziel, laenge }. Richtungsunabhängig. */
  function deckung(probe, v) {
    const o = { anteil: 0, start: false, ziel: false, laenge: v ? v.len : 0 };
    if (!probe || !probe.length || !v || !v.n) return o;
    let hit = 0;
    for (const p of probe) if (nah(v, p.lat, p.lon, SCHWELLE.abstand)) hit++;
    o.anteil = hit / probe.length;
    o.start = nah(v, probe[0].lat, probe[0].lon, SCHWELLE.endAbstand); o.ziel = nah(v, probe[probe.length - 1].lat, probe[probe.length - 1].lon, SCHWELLE.endAbstand);
    return o;
  }
  /** Grad aus Deckung und Längen: 'ganz' | 'ueberwiegend' | null (kein Treffer). planLen: Länge der Strecke in m. */
  function grad(d, planLen) {
    if (!d || d.anteil < SCHWELLE.ueberwiegend || !d.start || !d.ziel) return null;
    if (d.anteil >= SCHWELLE.ganz && d.laenge <= SCHWELLE.ganzLang * planLen + SCHWELLE.ganzLangPlus) return 'ganz';
    return 'ueberwiegend';
  }
  /** Vorfilter: Umgrenzungen überlappen (mit Rand) und die Tour ist nicht viel länger als die Strecke. */
  function vorfilter(plan, tours) {
    const bb = plan.bbox, r = SCHWELLE.rand, rl = r / Math.max(0.2, Math.cos(((bb[0] + bb[2]) / 2) * Math.PI / 180));
    return (tours || []).filter(t => zaehlt(t) && t.id !== plan.id && !(t.bbox[0] - r > bb[2] || t.bbox[2] + r < bb[0] || t.bbox[1] - rl > bb[3] || t.bbox[3] + rl < bb[1])
      && !(t.dist > 0 && plan.dist > 0 && t.dist > SCHWELLE.maxLang * plan.dist + SCHWELLE.maxLangPlus));
  }

  const cache = new Map();      // Tour → vorbereitet (Schlüssel: Nummer, Länge, Start, Umgrenzung)
  const ergebnisse = new Map();      // Strecke → Treffer
  const schluessel = t => [t.id, Math.round(t.dist || 0), t.start, (t.bbox || []).map(x => Math.round(x * 1e5)).join(',')].join('|');
  const merke = (m, k, v, max) => { m.delete(k); m.set(k, v); while (m.size > max) m.delete(m.keys().next().value); return v; };
  function leereCache() { cache.clear(); ergebnisse.clear(); }
  /** Kennung des Bestands gemachter Touren: ändert sich, wenn Touren dazukommen, wegfallen oder anders werden. */
  function signatur(tours) {
    let n = 0, s = 0;
    for (const t of tours || []) if (zaehlt(t)) { n++; s = (s + Math.round(t.dist || 0) * 31 + Math.round(t.start / 1000)) % 1e12; }
    return n + ':' + s;
  }
  const pause = () => new Promise(r => (typeof setImmediate === 'function' ? setImmediate(r) : setTimeout(r, 0)));

  /** Findet die gemachten Touren, die dieser Strecke folgen. plan: { id, pts, bbox?, dist? } (id der geplanten Tour, damit sie sich nicht selbst findet);
      tours: alle Touren; laden(tour) → Punkte der Tour (auch asynchron). opts.sig: Kennung für den Ergebnis-Zwischenspeicher (nur mit plan.id).
      Gibt [{ id, name, start, sport, anteil, grad, tour }] zurück, neueste zuerst. */
  async function finde(plan, tours, laden, opts) {
    opts = opts || {};
    const pts = (plan.pts || []).filter(gut);
    if (pts.length < 2) return [];
    const p = { id: plan.id, bbox: plan.bbox && plan.bbox.length === 4 ? plan.bbox : umgrenzung(pts), dist: plan.dist > 0 ? plan.dist : laenge(pts) };
    const ek = opts.sig != null && plan.id ? plan.id + '|' + Math.round(p.dist) + '|' + opts.sig : null;
    if (ek && ergebnisse.has(ek)) return ergebnisse.get(ek);
    const probe = abtasten(pts, SCHWELLE.schrittPlan, SCHWELLE.maxPlan), out = [];
    let k = 0;
    for (const t of vorfilter(p, tours)) {
      if (++k % 8 === 0) await pause();
      const sk = schluessel(t);
      let v = cache.get(sk);
      if (!v) { const tp = await laden(t); v = merke(cache, sk, vorbereiten(tp || []), MAX_CACHE); } else merke(cache, sk, v, MAX_CACHE);
      const d = deckung(probe, v), g = grad(d, p.dist);
      if (g) out.push({ id: t.id, name: t.name || '', start: t.start, sport: t.sport, anteil: Math.round(d.anteil * 100) / 100, grad: g, tour: t });
    }
    out.sort((a, b) => b.start - a.start);
    if (ek) merke(ergebnisse, ek, out, 300);
    return out;
  }

  /* ---------- Wortlaut ---------- */
  const gradText = g => (g === 'ganz' ? 'ganz' : 'überwiegend');
  const anz = (n, e, m) => n + ' ' + (n === 1 ? e : m);
  /** Text für die Tourseite: { haupt: „Schon gelaufen: 12.05.2025 – Name (ganz)“, weitere: 2 } – datum: Formatfunktion (F.date). */
  function hinweis(treffer, datum) {
    if (!treffer || !treffer.length) return null;
    const t = treffer[0];
    return { haupt: 'Schon gelaufen: ' + datum(t.start) + ' – ' + t.name + ' (' + gradText(t.grad) + ')', weitere: treffer.length - 1, erste: t };
  }
  /** Zeile der Liste „weitere“: „12.05.2025 – Name (ganz)“. */
  const zeile = (t, datum) => datum(t.start) + ' – ' + t.name + ' (' + gradText(t.grad) + ')';
  /** Satz für die Abschlussmeldung eines Imports geplanter Touren. schon: [{ name, treffer: [..] }] (nur Strecken mit Treffer). */
  function importSatz(schon, datum) {
    if (!schon || !schon.length) return '';
    if (schon.length === 1) { const t = schon[0].treffer[0]; return 'Diese Strecke bist du schon gelaufen (am ' + datum(t.start) + ')'; }
    return 'Schon gelaufen: ' + schon.length + ' dieser Strecken';
  }

  const api = { SCHWELLE, gut, zaehlt, umgrenzung, laenge, abtasten, vorbereiten, nah, deckung, grad, vorfilter, signatur, leereCache, finde, gradText, hinweis, zeile, importSatz, anz };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.SchonGelaufen = api;
})(typeof window !== 'undefined' ? window : globalThis);
