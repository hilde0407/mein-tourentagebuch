'use strict';
/* Rechenlogik ohne Oberfläche (2.68.0): „GPS-Track korrigieren“ – eine Fahrt (zu schneller Abschnitt: Auto, Bus, Seilbahn) aus der Wertung nehmen und, wenn gewünscht, auch aus dem Track entfernen;
   dazu eigene Stücke („Stück entfernen“). Wie in Meine Touren (3.125.0):
   – Fahrt in der Mitte: Die Punkte ZWISCHEN Einstieg und Ausstieg fallen weg (nichts interpoliert, Zeitstempel unverändert). Der erste Punkt hinter der Lücke beginnt ein neues Teilstück (newSeg),
     ist „ausgeschlossen“ (skip: die Zeit der Lücke zählt nicht zur Dauer, Auf-/Abstieg beginnt neu) und trägt die Lückenmarke (gap): Es bleibt KEINE gerade Verbindungslinie, Karte und GPX-Export
     zeigen zwei Teilstücke (in der GPX mit Kommentar <!--mt:gap--> für Meine Touren).
   – Fahrt am Ende (danach weniger als 300 m Weg: Parkplatz, Stillstand) oder am Anfang: Der Track wird gekürzt (alles danach bzw. davor fällt weg), es entsteht keine Lücke; Einstieg bzw. Ausstieg
     bleibt der letzte bzw. erste Punkt. Start, Ende, Länge, Dauer und Aufstieg gelten dann für den gekürzten Track.
   – Bleibt die Fahrt im Track (Schalter aus), sind wie bisher alle ihre Punkte ausgeschlossen (grau gestrichelt).
   Ein Lauf ist { from, to } wie bei Fix.detect (Segmente from+1 … to sind zu schnell). Läuft im Browser (globales `TrackFahrt`) und in Node. Kein DOM. */
(function (root) {
  const PARK_M = 300, MIN_PUNKTE = 5;
  /** Länge des Wegs (m) zwischen den Punkten a und b (Nummern, a ≤ b). */
  function weg(pts, a, b, dist) { let s = 0; for (let i = Math.max(0, a); i < Math.min(pts.length - 1, b); i++) s += dist(pts[i].lat, pts[i].lon, pts[i + 1].lat, pts[i + 1].lon); return s; }
  /** 'end' (nach der Fahrt höchstens Parkplatz, < 300 m Weg), 'start' (vor der Fahrt < 300 m) oder null (mitten im Track; auch wenn dann zu wenige Punkte blieben). */
  function trimArt(pts, r, dist) {
    const n = pts.length;
    if (weg(pts, r.to, n - 1, dist) < PARK_M) return r.from >= MIN_PUNKTE - 1 ? 'end' : null;
    if (weg(pts, 0, r.from, dist) < PARK_M) return n - r.to >= MIN_PUNKTE ? 'start' : null;
    return null;
  }
  /** Plan für n Punkte: drop = zu löschende Punkt-Nummern, skip = Nummern, die „ausgeschlossen“ werden (Fahrt bleibt im Track).
      laeufe: [{ from, to }], entf: Menge der Nummern (in laeufe), die auch aus dem Track entfernt werden, arten: Array je Lauf aus trimArt (fehlt = Mitte). */
  function plan(n, laeufe, entf, arten) {
    const drop = new Set(), skip = new Set();
    (laeufe || []).forEach((r, k) => {
      const a = Math.max(0, Math.min(n - 1, r.from | 0)), b = Math.max(0, Math.min(n - 1, r.to | 0));
      if (b <= a) return;
      if (entf && entf.has(k)) {
        const art = arten && arten[k];
        if (art === 'end') for (let i = a + 1; i < n; i++) drop.add(i);
        else if (art === 'start') for (let i = 0; i < b; i++) drop.add(i);
        else if (b - a >= 2) for (let i = a + 1; i < b; i++) drop.add(i);
        else skip.add(b);
      } else for (let i = a + 1; i <= b; i++) skip.add(i);
    });
    skip.forEach(i => { if (drop.has(i)) skip.delete(i); });
    return { drop, skip };
  }
  /** Eigenes Stück (Punkt-Nummern r0 … r1, beide enthalten) zu den zu löschenden Punkten legen. */
  function stueck(drop, n, r0, r1) { for (let i = Math.max(0, r0 | 0); i <= Math.min(n - 1, r1 | 0); i++) drop.add(i); return drop; }
  /** Erste behaltene Punkte hinter einem gelöschten Stück, vor dem noch ein behaltener Punkt liegt: dort beginnt ein neues Teilstück (Lücke). */
  function luecken(n, drop) {
    const out = new Set(); let da = false, hat = false;
    for (let i = 0; i < n; i++) {
      if (drop.has(i)) { da = da || hat; continue; }
      if (da && hat) out.add(i);
      da = false; hat = true;
    }
    return out;
  }
  /** Läufe zusammenhängender ausgeschlossener Punkte (skip) mit Punkten dazwischen: [{ from, to }]. Neue Teilstücke (newSeg, Lücke) trennen; ein einzelner Schritt hat nichts mehr dazwischen. */
  function ausgeschlossene(pts) {
    const out = []; let r = null;
    for (let i = 1; i < pts.length; i++) {
      if (pts[i].skip && !pts[i].newSeg) { if (!r) { r = { from: i - 1, to: i }; out.push(r); } else r.to = i; } else r = null;
    }
    return out.filter(x => x.to - x.from >= 2);
  }
  /** Wendet den Plan auf Punkte an (Kopie): gelöschte Punkte fehlen, Lückenpunkte haben newSeg, skip und gap, ausgeschlossene skip. Gibt { pts, entfernt, luecken } zurück. */
  function anwenden(pts, laeufe, entf, arten, stuecke) {
    const p = plan(pts.length, laeufe, entf, arten);
    (stuecke || []).forEach(s => stueck(p.drop, pts.length, s[0], s[1]));
    const lk = luecken(pts.length, p.drop), out = [];
    pts.forEach((q, i) => {
      if (p.drop.has(i)) return;
      if (lk.has(i)) out.push(Object.assign({}, q, { newSeg: true, skip: true, gap: true }));
      else out.push(p.skip.has(i) ? Object.assign({}, q, { skip: true }) : q);
    });
    return { pts: out, entfernt: p.drop.size, luecken: lk.size };
  }
  /** Beschreibung eines Laufs für die Liste: { t0, m, s, avg, max, n }. dist(lat1, lon1, lat2, lon2) in Metern. */
  function beschreibe(pts, r, dist) {
    let m = 0, mx = 0;
    for (let i = r.from + 1; i <= r.to; i++) {
      const q = pts[i - 1], p = pts[i], d = dist(q.lat, q.lon, p.lat, p.lon), dt = p.t && q.t ? (p.t - q.t) / 1000 : 0;
      m += d; if (dt > 0) mx = Math.max(mx, d / dt * 3.6);
    }
    const a = pts[r.from], b = pts[r.to], s = a.t && b.t ? (b.t - a.t) / 1000 : 0;
    return { t0: a.t || null, m, s, avg: s > 0 ? m / s * 3.6 : 0, max: mx, n: Math.max(0, r.to - r.from - 1) };
  }
  /** Was ein Stück (Punkte r0 … r1) kostet: { n, m (Meter des Wegs, inkl. der Verbindungen zu den Nachbarpunkten), s (Sekunden) }. */
  function stueckInfo(pts, r0, r1, dist) {
    const a = Math.max(0, r0 - 1), b = Math.min(pts.length - 1, r1 + 1), t0 = pts[a].t, t1 = pts[b].t;
    return { n: r1 - r0 + 1, m: weg(pts, a, b, dist), s: t0 && t1 ? Math.max(0, (t1 - t0) / 1000) : 0 };
  }
  /* 2.69.0: Tempo-Warnung der Aufzeichnung und Vorschlag „Fahrt am Ende abschneiden“. Dauertempo-Grenzen je Sportart (km/h); dieselben Listen stehen in der Hülle
     (TempoWache.java, Test tests/test_tempo.js vergleicht sie). Alle anderen Sportarten (Rad, Ski, Wasser, Skateboard, Inline, Reiten, Gleitschirm, Sonstiges) sind ausgenommen. */
  const FUSS = 'hike,walk,mountaineering,climbing,nordicwalking,snowshoe', LAUF = 'run,trailrun', FUSS_KMH = 12, LAUF_KMH = 25;
  const FAHRT_MIN_S = 120, FAHRT_MIN_M = 500, STAU_S = 300;
  /** Grenze in km/h, über der bei dieser Sportart über längere Zeit ein Fahrzeug anzunehmen ist; 0 = ausgenommen. */
  function dauertempo(sport) { return FUSS.split(',').includes(sport) ? FUSS_KMH : LAUF.split(',').includes(sport) ? LAUF_KMH : 0; }
  /** Fahrt am Ende der Aufzeichnung (vergessenes Beenden): schnelle Schritte über dem Dauertempo, durch kurze langsame Stücke (Stau, Ampel, bis 5 Minuten) verbunden,
      danach höchstens Parkplatz (< 300 m, wie trimArt). Mindestens 2 Minuten und 500 m, Mittel über dem Dauertempo. Gibt { from, to, t0, m, s, avg, max, n } (wie beschreibe) oder null. */
  function endeFahrt(pts, sport, dist) {
    const g = dauertempo(sport), n = pts ? pts.length : 0;
    if (!g || n < MIN_PUNKTE + 2) return null;
    const lauf = []; let r = null;
    for (let i = 1; i < n; i++) {
      const p = pts[i], q = pts[i - 1], dt = p.t && q.t ? (p.t - q.t) / 1000 : 0;
      const schnell = !p.newSeg && !p.skip && dt > 0 && dist(q.lat, q.lon, p.lat, p.lon) / dt * 3.6 > g;
      if (schnell) { if (!r) { r = { from: i - 1, to: i }; lauf.push(r); } else r.to = i; } else r = null;
    }
    if (!lauf.length) return null;
    let cur = { from: lauf[lauf.length - 1].from, to: lauf[lauf.length - 1].to };
    for (let k = lauf.length - 2; k >= 0; k--) {
      const l = lauf[k], luecke = pts[cur.from].t && pts[l.to].t ? (pts[cur.from].t - pts[l.to].t) / 1000 : 1e9;
      let seg = false; for (let i = l.to + 1; i <= cur.from; i++) if (pts[i].newSeg) seg = true;
      if (luecke > STAU_S || seg) break;
      cur = { from: l.from, to: cur.to };
    }
    if (trimArt(pts, cur, dist) !== 'end') return null;
    const b = beschreibe(pts, cur, dist);
    if (b.s < FAHRT_MIN_S || b.m < FAHRT_MIN_M || b.avg <= g) return null;
    return Object.assign({ from: cur.from, to: cur.to }, b);
  }
  const api = { PARK_M, MIN_PUNKTE, FUSS, LAUF, FUSS_KMH, LAUF_KMH, weg, trimArt, plan, stueck, luecken, ausgeschlossene, anwenden, beschreibe, stueckInfo, dauertempo, endeFahrt };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.TrackFahrt = api;
})(typeof window !== 'undefined' ? window : globalThis);
