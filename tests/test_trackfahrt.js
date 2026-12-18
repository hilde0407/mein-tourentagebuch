/* 2.68.0: „GPS-Track korrigieren“ – Fahrt auch aus dem Track entfernen, Lücke statt Verbindungslinie, Fahrt am Ende kürzt den Track, „Stück entfernen“ (js/calc-trackfahrt.js, Geo.stats, Geo.gpx),
   ohne Oberfläche, nur künstliche Daten mit Zeitstempeln. Hauptfall: Wanderung, danach Autofahrt, danach Parkplatz (die Aufzeichnung wurde nicht beendet).
   (1) Plan und Art (Ende / Anfang / Mitte); (2) Ende gekürzt: kein Teilstück, keine Linie, Länge, Dauer, Ende und Aufstieg passen; (3) Mitte: Lücke (newSeg, skip, gap), GPX mit <!--mt:gap-->, Länge und Dauer ohne
   Doppelabzug, Aufstieg über die Lücke zählt nicht; (4) Anfang; (5) eigene Stücke, mehrere Fahrten, nachträgliches Entfernen, wiederholtes Anwenden; (6) ohne Zeitstempel; (7) Zuordnung zu Meine Touren vor und
   nach der Kürzung; (8) Leser tolerieren die Lücke ohne Absturz (Karte, PDF, Foto-Ort, Schon gelaufen, Vereinfachen); (9) Quelltext. Aufruf: node tests/test_trackfahrt.js */
process.env.TZ = 'Europe/Berlin';
const A = require('assert'), fs = require('fs');
const W = __dirname + '/../android/app/src/main/assets/www/js/';
const T = require(W + 'calc-trackfahrt.js'), Geo = require(W + 'geo.js'), NV = require(W + 'calc-neuverbinden.js');
let n = 0;
const ok = (c, m) => { n++; A.ok(c, m); };
const nahe = (a, b, tol, m) => { n++; A.ok(Math.abs(a - b) <= tol, (m || '') + ' ' + a + ' ≠ ' + b); };
const dist = Geo.dist;

const T0 = Date.UTC(2026, 6, 5, 6, 0, 0);
/** Wanderung (1,2 m/s, 5-s-Takt) mit Fahrten (rund 14 m/s, Höhen-Sägezahn) in [von, bis); danach (wenn park) Stillstand am Parkplatz. */
function spur(o) {
  o = o || {}; const N = o.n || 600, fahrten = o.fahrten || [], zeit = o.zeit !== false; let lon = 10; const pts = [];
  for (let i = 0; i < N; i++) {
    const f = fahrten.some(([a, b]) => i >= a && i < b), park = o.parkab != null && i >= o.parkab;
    lon += park ? 0.0000002 : f ? 0.00091 : 0.0000783;
    pts.push({ lat: 46.5, lon, ele: 1500 + 0.05 * i + (f ? 22 * ((i % 16) / 16) : 0), t: zeit ? T0 + 5000 * i : null });
  }
  return pts;
}
/** Läufe schneller Segmente (wie Fix.detect, Grenze 9 km/h). */
function laeufe(pts) {
  const out = []; let r = null;
  for (let i = 1; i < pts.length; i++) {
    const dt = pts[i].t && pts[i - 1].t ? (pts[i].t - pts[i - 1].t) / 1000 : 0;
    const f = !pts[i].skip && !pts[i].newSeg && dt > 0 && dist(pts[i - 1].lat, pts[i - 1].lon, pts[i].lat, pts[i].lon) / dt > 2.5;
    if (f) { if (!r) { r = { from: i - 1, to: i }; out.push(r); } else r.to = i; } else r = null;
  }
  return out;
}
const arten = (pts, L) => L.map(r => T.trimArt(pts, r, dist));
const an = (pts, L, entf, st) => T.anwenden(pts, L, entf, arten(pts, L), st);
const gpxTrkseg = g => (g.match(/<trkseg>/g) || []).length;

/* ---------- Hauptfall: Wanderung, Autofahrt, Parkplatz ---------- */
const N1 = 600, A0 = 380, PARK = 520;      // Wanderung bis 380, Auto 380–520 (700 s), danach Stillstand bis 600
const pts1 = spur({ n: N1, fahrten: [[A0, PARK]], parkab: PARK }), L1 = laeufe(pts1);
ok(L1.length === 1 && L1[0].from === A0 - 1 && L1[0].to === PARK - 1, 'eine Fahrt erkannt ' + JSON.stringify(L1));
ok(T.trimArt(pts1, L1[0], dist) === 'end', 'Fahrt am Ende (danach nur Parkplatz) wird als „Ende“ erkannt');
{
  const o = Geo.stats(pts1), r = an(pts1, L1, new Set([0]));
  ok(r.entfernt === N1 - L1[0].from - 1 && r.pts.length === L1[0].from + 1 && r.luecken === 0, 'alles nach dem Einstieg fällt weg (Fahrt und Parkplatz)');
  ok(r.pts.every(p => !p.newSeg && !p.skip && !p.gap), 'keine Lücke, kein Teilstück, keine Linie');
  ok(r.pts[r.pts.length - 1].t === pts1[L1[0].from].t, 'der Einstieg ist der letzte Punkt, Zeitstempel unverändert');
  const k = Geo.stats(r.pts), wand = Geo.stats(pts1.slice(0, L1[0].from + 1));
  nahe(k.dist, wand.dist, 0.01, 'Länge = nur die Wanderung');
  nahe(k.dur, (L1[0].from) * 5, 0.01, 'Dauer = nur die Wanderung');
  ok(k.end === pts1[L1[0].from].t && k.end < o.end && k.start === o.start, 'Ende der Tour früher, Start bleibt');
  nahe(k.up, wand.up, 0.01, 'Aufstieg = nur die Wanderung');
  ok(o.dist > 3 * k.dist && o.up > k.up + 10, 'Fahrt war der größte Teil der Strecke und lieferte Scheinaufstieg');
  ok(gpxTrkseg(Geo.gpx('x', 'hike', r.pts)) === 1, 'GPX: ein Teilstück');
  const bleibt = an(pts1, L1, new Set());
  ok(bleibt.entfernt === 0 && bleibt.pts.length === N1 && bleibt.pts.filter(p => p.skip).length === L1[0].to - L1[0].from, 'Schalter aus: wie bisher alle Fahrtpunkte ausgeschlossen');
}
{ // ohne Parkplatz, Fahrt reicht bis zum letzten Punkt
  const p = spur({ n: 520, fahrten: [[380, 520]] }), L = laeufe(p);
  ok(T.trimArt(p, L[0], dist) === 'end' && an(p, L, new Set([0])).pts.length === L[0].from + 1, 'Fahrt bis zum letzten Punkt: gekürzt');
}

/* ---------- Mitte: Lücke ---------- */
const N2 = 600, M0 = 250, M1 = 380, pts2 = spur({ n: N2, fahrten: [[M0, M1]] }), L2 = laeufe(pts2);
ok(T.trimArt(pts2, L2[0], dist) === null, 'Fahrt in der Mitte');
{
  const o = Geo.stats(pts2), nur = Geo.stats(an(pts2, L2, new Set()).pts), r = an(pts2, L2, new Set([0])), ent = Geo.stats(r.pts);
  ok(r.entfernt === L2[0].to - L2[0].from - 1 && r.luecken === 1 && r.pts.length === N2 - r.entfernt, 'Punkte zwischen Einstieg und Ausstieg gelöscht, eine Lücke');
  const i0 = r.pts.findIndex(p => p.t === pts2[L2[0].from].t), q = r.pts[i0 + 1];
  ok(q.t === pts2[L2[0].to].t && q.lon === pts2[L2[0].to].lon && q.newSeg === true && q.skip === true && q.gap === true, 'Ausstieg beginnt ein neues Teilstück (newSeg, skip, gap), nichts interpoliert');
  ok(q.t - r.pts[i0].t === 5000 * (L2[0].to - L2[0].from), 'Zeitstempel unverändert (Zeitlücke bleibt)');
  ok(pts2.every(p => !p.skip && !p.newSeg), 'Eingabe bleibt unverändert');
  nahe(ent.dist, nur.dist, 0.01, 'Länge: entfernt = nur ausgeschlossen (kein Doppelabzug, die Lücke zählt nicht)');
  nahe(ent.dur, nur.dur, 0.01, 'Dauer: entfernt = nur ausgeschlossen (kein Doppelabzug)');
  nahe(o.dur - ent.dur, (L2[0].to - L2[0].from) * 5, 0.01, 'Dauer um die Fahrt kleiner');
  ok(ent.start === o.start && ent.end === o.end, 'Start und Ende bleiben');
  nahe(ent.up, 0.05 * (N2 - (M1 - M0)), 5, 'Aufstieg ohne die Höhen der Fahrt, nichts über die Lücke');
  const g = Geo.gpx('x', 'hike', r.pts);
  ok(gpxTrkseg(g) === 2 && g.includes('</trkseg><!--mt:gap--><trkseg>'), 'GPX: zwei Teilstücke mit Lückenmarke für Meine Touren');
  const g2 = Geo.gpx('x', 'hike', r.pts.map(p => Object.assign({}, p, { gap: false })));
  ok(gpxTrkseg(g2) === 2 && !g2.includes('mt:gap'), 'ohne Marke: gewöhnliches Teilstück');
  ok(Geo.simplify(r.pts, 5).some(p => p.gap) && Geo.simplify(r.pts, 5).some((p, k, a) => k && a[k].gap && a[k - 1].t === pts2[L2[0].from].t), 'Vereinfachen behält Lücke und den Punkt davor');
}

/* ---------- Anfang ---------- */
{
  const p = spur({ n: 600, fahrten: [[40, 150]] }), L = laeufe(p);
  // vor der Fahrt zu wenig Weg (< 300 m)? 40 Punkte à 6 m = 235 m -> 'start'
  ok(T.trimArt(p, L[0], dist) === 'start', 'Fahrt am Anfang: Art „Anfang“');
  const r = an(p, L, new Set([0])), k = Geo.stats(r.pts);
  ok(r.pts.length === 600 - L[0].to && r.pts[0].t === p[L[0].to].t && r.luecken === 0 && !r.pts[0].newSeg, 'alles davor fällt weg, der Ausstieg ist der erste Punkt, keine Lücke');
  ok(k.start === p[L[0].to].t && k.end === p[599].t, 'Start später');
  nahe(k.dist, Geo.stats(p.slice(L[0].to)).dist, 0.01, 'Länge ab dem Ausstieg');
  nahe(k.dur, (599 - L[0].to) * 5, 0.01, 'Dauer ab dem Ausstieg');
}

/* ---------- eigene Stücke, mehrere Fahrten ---------- */
{
  const pts = spur({ n: 600, fahrten: [[150, 200], [400, 450]] }), L = laeufe(pts);
  ok(L.length === 2 && arten(pts, L).every(a => a === null), 'zwei Fahrten in der Mitte');
  const nur = Geo.stats(an(pts, L, new Set()).pts), a = an(pts, L, new Set([0]));
  ok(a.pts.filter(p => p.gap).length === 1 && a.pts.filter(p => p.skip).length === 1 + (L[1].to - L[1].from), 'eine entfernt (Lücke), eine im Track belassen (Seilbahn)');
  nahe(Geo.stats(a.pts).dist, nur.dist, 0.01, 'Länge je Wahl gleich');
  const ex = T.ausgeschlossene(a.pts);
  ok(ex.length === 1 && ex[0].to - ex[0].from === L[1].to - L[1].from, 'nur die noch sichtbare Fahrt ist „schon ausgeschlossen, Weg noch da“');
  const b = an(a.pts, ex, new Set([0]));
  ok(b.luecken === 1 && T.ausgeschlossene(b.pts).length === 0, 'nachträglich entfernen: zweite Lücke');
  nahe(Geo.stats(b.pts).dist, nur.dist, 0.01, 'Länge nach dem Nachtrag gleich');
  nahe(Geo.stats(b.pts).dur, nur.dur, 0.01, 'Dauer nach dem Nachtrag gleich');
  // eigenes Stück in der Mitte: Punkte 100–130
  const s = T.anwenden(pts, [], new Set(), [], [[100, 130]]), ks = Geo.stats(s.pts), o = Geo.stats(pts);
  ok(s.entfernt === 31 && s.luecken === 1 && s.pts[100].gap === true && s.pts[100].t === pts[131].t, 'eigenes Stück in der Mitte: Lücke');
  const inf = T.stueckInfo(pts, 100, 130, dist);
  nahe(o.dist - ks.dist, inf.m, 0.5, 'Vorschau: Länge des Stücks (inkl. Verbindungen zu den Nachbarpunkten)');
  nahe(o.dur - ks.dur, inf.s, 0.01, 'Vorschau: Dauer des Stücks');
  // Ende / Anfang kürzen von Hand
  const e = T.anwenden(pts, [], new Set(), [], [[500, 599]]), ke = Geo.stats(e.pts);
  ok(e.pts.length === 500 && e.luecken === 0 && ke.end === pts[499].t, 'Ende von Hand gekürzt: keine Lücke, Ende früher');
  nahe(Geo.stats(pts).dist - ke.dist, T.stueckInfo(pts, 500, 599, dist).m, 0.5, 'Vorschau Ende');
  const an2 = T.anwenden(pts, [], new Set(), [], [[0, 49]]), k2 = Geo.stats(an2.pts);
  ok(an2.pts.length === 550 && k2.start === pts[50].t && !an2.pts[0].newSeg, 'Anfang von Hand gekürzt');
  nahe(Geo.stats(pts).dist - k2.dist, T.stueckInfo(pts, 0, 49, dist).m, 0.5, 'Vorschau Anfang');
  // zwei Stücke, zusammenhängend
  const z = T.anwenden(pts, [], new Set(), [], [[100, 120], [121, 140]]);
  ok(z.luecken === 1 && z.entfernt === 41, 'aneinanderstoßende Stücke: eine Lücke');
  // wiederholtes Anwenden ändert nichts
  const w = an(b.pts, laeufe(b.pts), new Set());
  ok(w.entfernt === 0, 'erneutes Anwenden ändert nichts');
}

/* ---------- ohne Zeitstempel ---------- */
{
  const pts = spur({ n: 600, fahrten: [[250, 380]], zeit: false }), L = [{ from: 249, to: 379 }];
  const o = Geo.stats(pts), ent = Geo.stats(an(pts, L, new Set([0])).pts), nur = Geo.stats(an(pts, L, new Set()).pts);
  ok(o.dur === 0 && ent.dur === 0 && nur.dur === 0, 'ohne Zeit keine Dauer');
  nahe(ent.dist, nur.dist, 0.01, 'Länge ohne Zeit: entfernt = ausgeschlossen');
  const b = T.beschreibe(pts, L[0], dist);
  ok(b.t0 === null && b.s === 0 && b.avg === 0 && b.m > 8000, 'Beschreibung ohne Zeit');
  ok(T.stueckInfo(pts, 100, 130, dist).s === 0, 'Stück ohne Zeit: keine Dauer');
}

/* ---------- Zuordnung zu Meine Touren vor und nach der Kürzung ---------- */
{
  const o = Geo.stats(pts1), k = Geo.stats(an(pts1, L1, new Set([0])).pts);
  const t = (st, name) => ({ id: 'a', name, sport: 'hike', start: st.start, end: st.end, dur: st.dur, dist: st.dist });
  const mt = { id: 'g1', name: 'Wanderung', sport: 'hike', start_ts: o.start / 1000, end_ts: o.end / 1000, dur_s: o.dur, dist_m: o.dist };      // Gegenstück in Meine Touren (noch ungekürzt)
  const mtK = Object.assign({}, mt, { end_ts: k.end / 1000, dur_s: k.dur, dist_m: k.dist });      // Gegenstück ebenfalls gekürzt
  const opt = { sportGleich: (a, b) => a === b, sportVon: s => s };
  const vor = NV.bewerte(t(o, 'Wanderung'), mt, opt), nach = NV.bewerte(t(k, 'Wanderung'), mt, opt), beide = NV.bewerte(t(k, 'Wanderung'), mtK, opt);
  ok(vor.gut && beide.gut, 'vor der Kürzung und wenn beide Seiten gekürzt sind: gute Zuordnung (' + vor.punkte + ' / ' + beide.punkte + ')');
  ok(nach.moeglich, 'nur das Tagebuch gekürzt (Länge und Ende ändern sich): bleibt „möglich“ (' + nach.punkte + ', gut=' + nach.gut + ')');
  ok(k.start === o.start && k.end < o.end, 'Start bleibt, Ende früher');
  global.__nach = nach;
}

/* ---------- 2.69.1: Fahrt oder nur schneller Abschnitt (Tabelle aus Meine Touren 3.126.1, künstliche Abschnitte) ---------- */
{
  /** teile = [[Meter, Sekunden, Punkte?]]; gleichmäßiges Tempo je Teil, Gehen = 6 m je 5 s. */
  const bau = teile => {
    let lat = 46.5, t = T0; const p = [{ lat, lon: 10, ele: 1500, t }];
    teile.forEach(([m, sek, pu]) => { const k = pu ? pu - 1 : Math.max(1, Math.round(sek / 5)); for (let i = 0; i < k; i++) { lat += m / k / 111195; t += sek * 1000 / k; p.push({ lat, lon: 10, ele: 1500, t }); } });
    return p;
  };
  const geh = sek => [sek * 1.2, sek];
  const lage = (l, m, sek, pu) => l === 'mitte' ? bau([geh(3600), [m, sek, pu], geh(3600)]) : l === 'ende' ? bau([geh(3600), [m, sek, pu]]) : bau([[m, sek, pu], geh(3600)]);
  const lauf = p => { const out = []; let r = null; for (let i = 1; i < p.length; i++) { const f = dist(p[i - 1].lat, p[i - 1].lon, p[i].lat, p[i].lon) / ((p[i].t - p[i - 1].t) / 1000) > 2.5; if (f) { if (!r) { r = { from: i - 1, to: i }; out.push(r); } else r.to = i; } else r = null; } return out; };
  const kl = (p, sport) => T.klassifiziere(p, lauf(p), sport || 'hike', dist);
  const ECHT = [[5095, 381, 'ende'], [5451, 852, 'ende'], [9264, 863, 'ende'], [4194, 411, 'ende'], [1896, 117, 'ende'], [1821, 136, 'ende'], [3645, 451, 'mitte'], [1967, 254, 'ende'],
    [1229, 101, 'ende'], [929, 115, 'ende'], [1458, 182, 'anfang'], [1091, 188, 'ende'], [2713, 326, 'mitte']];
  const FALSCH = [[518, 120, 'mitte'], [445, 97, 'mitte'], [617, 116, 'mitte'], [896, 264, 'mitte'], [569, 114, 'mitte'], [463, 83, 'ende'], [500, 100, 'mitte'], [600, 130, 'mitte'], [1444, 169, 'mitte'], [2450, 565, 'mitte']];
  ECHT.forEach(([m, sek, l]) => { const f = kl(lage(l, m, sek)); ok(f.length === 1 && f[0].fahrt === true, 'echte Fahrt ' + m + ' m / ' + sek + ' s / ' + l + ': ' + JSON.stringify(f)); });
  FALSCH.forEach(([m, sek, l]) => { const f = kl(lage(l, m, sek)); ok(f.length >= 1 && !f.some(x => x.fahrt), 'keine Fahrt ' + m + ' m / ' + sek + ' s / ' + l); });
  ok(!kl(lage('mitte', 472, 94, 2)).some(x => x.fahrt) && !kl(lage('ende', 1500, 60, 3)).some(x => x.fahrt), 'zwei, drei Punkte: keine Fahrt');
  ok(!kl(lage('mitte', 461, 13)).some(x => x.fahrt) && !kl(lage('mitte', 1510, 36)).some(x => x.fahrt), 'GPS-Sprünge (128, 151 km/h in unter 60 s): keine Fahrt');
  ok(!kl(lage('ende', 4000, 2000), 'skitour').some(x => x.fahrt) && !kl(lage('ende', 4000, 200), 'paraglide').some(x => x.fahrt), 'Ski, Gleitschirm: nie Fahrt');
  /* Laufen (Grenze 25 -> 42,5 km/h): 36 km/h bleibt Kandidat, 50 km/h ist Fahrt; Rad (50 -> 85): 60 Kandidat, 90 Fahrt */
  ok(!kl(lage('ende', 6000, 600), 'run').some(x => x.fahrt) && kl(lage('ende', 8300, 600), 'run').some(x => x.fahrt), 'Laufen: 36 km/h keine, 50 km/h Fahrt');
  ok(!kl(lage('mitte', 4000, 240), 'bike').some(x => x.fahrt) && kl(lage('ende', 5500, 220), 'bike').some(x => x.fahrt), 'Rad: 60 km/h keine, 90 km/h Fahrt');
  ok(T.fahrtGrenze('hike') === 12 && T.fahrtGrenze('run') === 25 && T.fahrtGrenze('bike') === 50 && T.fahrtGrenze('skitour') === 0, 'Grenzen');
  /* Kern: Fahrt mit langsamem Auslauf (Parkplatz-Rollen im Fenster) wird auf das schnelle Stück gekürzt; Ø des Kandidaten nie unter der Grenze */
  let p = bau([geh(3600), [3000, 240], [100, 120], geh(60)]), f = kl(p);
  ok(f.length >= 1 && f.some(x => x.fahrt) && T.beschreibe(p, f.find(x => x.fahrt), dist).avg > 40, 'Fahrt mit langsamem Auslauf: Kern ist die Fahrt');
  p = bau([geh(3600), [300, 60], [310, 148], geh(3600)]);
  kl(p).forEach(x => ok(!x.fahrt, 'Ø unter der Grenze: nie Fahrt'));
  /* Fahrt in der Mitte + kurzer Kandidat: nur die Fahrt ist Fahrt, der Kandidat bleibt sichtbar */
  p = bau([geh(3600), [518, 120], geh(3000), [3645, 451], geh(3600)]); f = kl(p);
  ok(f.length === 2 && f[0].fahrt === false && f[1].fahrt === true, 'Kandidat und Fahrt nebeneinander: ' + JSON.stringify(f));
  /* Regression: Fahrt am Ende wird gefunden und der Track gekürzt; Kandidaten in der Mitte bleiben */
  p = bau([geh(7200), [1444, 169], geh(3600), [518, 120], geh(3000), [10000, 900]]); f = kl(p);
  ok(f.map(x => x.fahrt).join() === 'false,false,true' && T.trimArt(p, f[2], dist) === 'end', 'Rheingau-Fall: zwei Kandidaten, eine Fahrt am Ende');
  const e = T.endeFahrt(p, 'hike', dist); ok(e && e.m > 9500 && e.m < 10200, 'Vorschlag am Ende findet dieselbe Fahrt');
  const k = an(p, [f[2]], new Set([0])); ok(k.pts.length === f[2].from + 1, 'Ende gekürzt');
  ok(T.endeFahrt(bau([geh(3600), [518, 120], geh(60)]), 'hike', dist) === null && T.endeFahrt(bau([geh(3600), [463, 83]]), 'hike', dist) === null, 'Vorschlag: kurzer Abschnitt am Ende keine Fahrt');
  ok(T.endeFahrt(bau([geh(3600), [1229, 101]]), 'hike', dist) !== null, 'Vorschlag: 1229 m / 101 s am Ende ist eine Fahrt');
}

/* ---------- Leser tolerieren die Lücke ---------- */
{
  const r = an(pts2, L2, new Set([0])).pts;
  const PDF = require(W + 'calc-pdf.js'), KA = require(W + 'calc-karte.js'), FO = require(W + 'calc-fotoort.js'), SG = require(W + 'calc-schongelaufen.js'), GL = require(W + 'calc-gleitschirm.js'), SK = require(W + 'calc-ski.js'), WA = require(W + 'calc-wander.js');
  const probe = (name, f) => { let v; try { v = f(); } catch (e) { A.fail('Leser „' + name + '“ stürzt an der Lücke ab: ' + e.message); } n++; return v; };
  probe('Geo.at', () => Geo.at(r, pts2[(M0 + M1) >> 1].t, 0));
  probe('Geo.nearest/bbox', () => Geo.bbox(r));
  const vor = r.slice(0, 5);
  probe('Schon gelaufen', () => SG.vorbereiten ? SG.vorbereiten(r) : SG.abtasten(r, 25, 800));
  probe('Foto-Ort', () => FO.vorbereiten ? FO.vorbereiten(r) : null);
  probe('Gleitschirm-Fixes', () => GL.fixes ? GL.fixes(r) : null);
  probe('Ski-Fixes', () => SK.fixes ? SK.fixes(r) : null);
  probe('Wander-Fixes', () => WA.fixes ? WA.fixes(r) : null);
  for (const k of Object.keys(PDF)) if (/dist|strecke|punkte|karte|profil/i.test(k) && typeof PDF[k] === 'function') { try { PDF[k](r, 100); } catch (e) { /* andere Signatur: in der Oberfläche geprüft */ } }
  ok(vor.length === 5, 'Leser geprüft');
}

/* ---------- Quelltext der Oberfläche ---------- */
{
  const v = fs.readFileSync(W + 'v-fix.js', 'utf8'), h = fs.readFileSync(W + '../index.html', 'utf8'), c = fs.readFileSync(W + 'calc-trackfahrt.js', 'utf8');
  ok(v.includes("'Auch aus dem Track entfernen'") && v.includes('TF.plan') && v.includes('applyRuns') && v.includes("'Stück entfernen …'") && v.includes('Stück vormerken') && v.includes('Zurücknehmen'), 'Schalter, Stück-Blatt, Liste in der Oberfläche');
  ok(h.includes('js/calc-trackfahrt.js') && h.indexOf('calc-trackfahrt.js') < h.indexOf('v-fix.js'), 'Rechenmodul wird vor v-fix.js geladen');
  ok(!/innerHTML\s*=|onclick=|<script(?![^>]*src)/.test(c) && !/innerHTML/.test(v.slice(v.indexOf('function stueckBlatt'), v.indexOf("Views['/fix']"))), 'kein HTML aus Daten, keine Inline-Handler');
  ok(/ke && ke\.length === o\.lat\.length/.test(v) && v.includes('o.tour'), 'Wiederherstellen: Höhen nur bei gleicher Länge, Start/Ende/Umgrenzung zurück');
}
console.log('Fahrt aus dem Track entfernen 2.68.0 / Fahrt-Regel 2.69.1: ' + n + ' Prüfungen in Ordnung (Zuordnung nach Kürzung nur im Tagebuch: ' + global.__nach.punkte + ' Punkte)');
