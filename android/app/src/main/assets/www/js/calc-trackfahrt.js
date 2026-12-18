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
  /* 2.69.1: Was ist eine „Fahrt“? Wie in Meine Touren 3.126.1: Ein schneller Abschnitt ist nur bei Ø >= 1,7 x Dauertempo-Grenze eine Fahrt (Wandern 12 -> 20,4 km/h; Laufen 25 -> 42,5 km/h; Rad 50 -> 85 km/h),
     dazu Mitte >= 1500 m und >= 240 s, Ende/Anfang >= 800 m und >= 90 s, mindestens 8 Punkte; ein Stück unter 60 s mit Spitze über 100 km/h ist ein Ausreißer. Das Zeitfenster wird auf das Teilstück mit dem
     größten Überschuss über die Grenze gekürzt (Kadane), damit Ø nie unter der Grenze liegt. Die übrigen schnellen Abschnitte bleiben Kandidaten (fahrt = false), werden aber nicht vorgewählt.
     Gilt für „GPS-Track korrigieren“ (klassifiziere) und den Vorschlag auf der Tourseite (endeFahrt). Die Tempo-Warnung der Aufzeichnung (TempoWache.java) hat eigene Grenzen und bleibt unverändert. */
  const FAHRT_FAKTOR = 1.7, FAHRT_MITTE = [1500, 240], FAHRT_RAND = [800, 90], FAHRT_PUNKTE = 8, SPRUNG_KMH = 100, SPRUNG_S = 60, STAU_S = 300;
  const RAD = 'bike,mtb,gravel,racebike,ebike,emtb,bikepacking', RAD_KMH = 50;
  /** Grenze in km/h, ab der Ø x 1,7 eine Fahrt verrät (Wandern 12, Laufen 25, Rad 50); 0 = keine (Ski, Wasser, Gleitschirm …: nie als Fahrt). */
  function dauertempo(sport) { return FUSS.split(',').includes(sport) ? FUSS_KMH : LAUF.split(',').includes(sport) ? LAUF_KMH : 0; }
  function fahrtGrenze(sport) { return dauertempo(sport) || (RAD.split(',').includes(sport) ? RAD_KMH : 0); }
  /** Teilstück des Laufs r (Segmente from+1 … to) mit dem größten Überschuss über die Grenze g: { from, to } oder null (Ø nirgends über g). */
  function kern(pts, r, g, dist) {
    const v0 = g / 3.6; let best = 0, cur = 0, c0 = r.from, b0 = -1, b1 = -1;
    for (let x = r.from; x < r.to; x++) {
      const a = pts[x], b = pts[x + 1];
      if (!a.t || !b.t) { cur = 0; c0 = x + 1; continue; }
      if (cur <= 0) { cur = 0; c0 = x; }
      cur += dist(a.lat, a.lon, b.lat, b.lon) - v0 * (b.t - a.t) / 1000;
      if (cur > best) { best = cur; b0 = c0; b1 = x + 1; }
    }
    return b0 < 0 ? null : { from: b0, to: b1 };
  }
  /** Ist der Lauf r (schon auf den Kern gekürzt) eine sichere Fahrt? Regel siehe oben; art = trimArt ('end' / 'start' / null). */
  function istFahrt(pts, r, g, dist) {
    if (!g || r.to - r.from + 1 < FAHRT_PUNKTE) return false;
    const b = beschreibe(pts, r, dist);
    if (b.avg < g * FAHRT_FAKTOR || (b.s < SPRUNG_S && b.max > SPRUNG_KMH)) return false;
    const [m, s] = trimArt(pts, r, dist) ? FAHRT_RAND : FAHRT_MITTE;
    return b.m >= m && b.s >= s;
  }
  /** Läufe (wie Fix.detect) einordnen: je Lauf { from, to, fahrt }. Eine Fahrt wird auf ihren Kern gekürzt (der Rest davor/danach bleibt Kandidat, wenn mindestens 2 Schritte);
      alles andere bleibt unverändert und ist ein Kandidat (fahrt = false: langsam/kurz, vermutlich keine Fahrt). Sportarten ohne Grenze: nie eine Fahrt. */
  function klassifiziere(pts, laeufe, sport, dist) {
    const g = fahrtGrenze(sport), out = [];
    (laeufe || []).forEach(r => {
      const k = g ? kern(pts, r, g, dist) : null;
      if (k && istFahrt(pts, k, g, dist)) {
        if (k.from - r.from >= 2) out.push({ from: r.from, to: k.from, fahrt: false });
        out.push({ from: k.from, to: k.to, fahrt: true });
        if (r.to - k.to >= 2) out.push({ from: k.to, to: r.to, fahrt: false });
      } else out.push({ from: r.from, to: r.to, fahrt: false });
    });
    return out;
  }
  /** Fahrt am Ende der Aufzeichnung (vergessenes Beenden): schnelle Schritte über dem Dauertempo, durch kurze langsame Stücke (Stau, Ampel, bis 5 Minuten) verbunden, auf den Kern gekürzt (2.69.1),
      danach höchstens Parkplatz (< 300 m, wie trimArt) und eine Fahrt nach der Regel oben (Ende: Ø >= 1,7 x Grenze, >= 800 m, >= 90 s, >= 8 Punkte). Gibt { from, to, t0, m, s, avg, max, n } oder null. */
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
    cur = kern(pts, cur, g, dist);
    if (!cur || trimArt(pts, cur, dist) !== 'end' || !istFahrt(pts, cur, g, dist)) return null;
    return Object.assign({ from: cur.from, to: cur.to }, beschreibe(pts, cur, dist));
  }
  const api = { PARK_M, MIN_PUNKTE, FUSS, LAUF, FUSS_KMH, LAUF_KMH, weg, trimArt, plan, stueck, luecken, ausgeschlossene, anwenden, beschreibe, stueckInfo, dauertempo, fahrtGrenze, kern, istFahrt, klassifiziere, endeFahrt, FAHRT_FAKTOR, FAHRT_MITTE, FAHRT_RAND, FAHRT_PUNKTE, SPRUNG_KMH, SPRUNG_S };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.TrackFahrt = api;
})(typeof window !== 'undefined' ? window : globalThis);
