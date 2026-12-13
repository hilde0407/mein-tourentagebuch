/* 2.51.0: Rechnung der Flug-Ansicht der Gleitschirmflüge (js/calc-gleitschirm.js, Sportartenlogik in js/calc-namen.js) ohne Oberfläche und ohne Netz.
   Die Erwartungen stammen aus den Tests von Meine Touren 3.105.0 bis 3.105.5 (synthetischer Flug: 30 s Stand, Gleiten, zwei Rechtsthermiken, Wind 3 m/s nach Osten;
   synthetische Spirale für die Pilotensicht). Aufruf: node tests/test_gleitschirm.js. Echte Flüge, WebGL und Geräte prüft dieser Test nicht. */
process.env.TZ = 'Europe/Berlin';
const A = require('assert');
const W = __dirname + '/../android/app/src/main/assets/www/js/';
const G = require(W + 'calc-gleitschirm.js'), N = require(W + 'calc-namen.js');
let n = 0;
const ok = (c, m) => { n++; A.ok(c, m); };
const eq = (a, b, m) => { n++; A.deepStrictEqual(a, b, m); };
const nahe = (a, b, tol, m) => { n++; A.ok(Math.abs(a - b) <= tol, (m || '') + ' ' + a + ' ≠ ' + b + ' ± ' + tol); };

/* ---------- synthetischer Flug wie tests/flug_fixture.py in Meine Touren, als Punkte der Aufzeichnung (Tours.points: t in ms, ele) ---------- */
const START = Date.UTC(2026, 6, 4, 9, 0, 0);
function spur(wind, takt) {
  let lat = 47.0, lon = 11.0, alt = 1800, hdg = 90, t = 0; const out = [], r = Math.PI / 180;
  const stand = k => { for (let i = 0; i < k; i++) { t++; out.push([t, lat, lon, alt]); } };
  const schritt = (v, sink, turn) => { hdg = (hdg + turn + 360) % 360; lat += v * Math.cos(hdg * r) / 111320; lon += (v * Math.sin(hdg * r) + wind) / (111320 * Math.cos(lat * r)); alt += sink; t++; out.push([t, lat, lon, alt]); };
  stand(30); for (let i = 0; i < 60; i++) schritt(10, -1, 0); for (let i = 0; i < 120; i++) schritt(9, 2, 9); for (let i = 0; i < 90; i++) schritt(10, -1, 0);
  for (let i = 0; i < 100; i++) schritt(9, 1.5, 9); for (let i = 0; i < 80; i++) schritt(10, -1.1, 0); stand(40);
  return takt > 1 ? out.filter(p => p[0] % takt === 0) : out;
}
const pts = (sp, o) => sp.map(p => Object.assign({ lat: p[1], lon: p[2], ele: p[3], t: START + p[0] * 1000, newSeg: false, skip: false }, o || {}));
const flug = pts(spur(3, 1));
const P = G.ausPunkte(flug), pr = G.pruefe(P), a = G.analyze(P.fixes), s = a.summary;

/* Punkte der Aufzeichnung → Messpunkte */
eq(P.fixes.length, 520); eq(P.punkte, 520); eq(P.ohneZeit, 0); eq(P.ohneHoehe, 0);
eq(P.fixes[0].t, START + 1000); nahe(P.fixes[0].alt, 1800, 1e-9, 'erste Höhe'); ok(pr.ok === true, 'Prüfung ok');
nahe(G.takt(P.fixes), 1, 0.01, 'Takt');
/* Erwartung wie in Meine Touren: zwei Thermiken, Start/Landung, Höchststand, Wind aus West */
eq(a.thermals.length, 2);
eq(a.thermals.map(x => [x.startIdx, x.endIdx, Math.round(x.gain), +x.avgClimb.toFixed(1), x.direction, +x.turns.toFixed(1)]), [[93, 206, 226, 2.0, 'RIGHT', 2.9], [303, 399, 144, 1.5, 'RIGHT', 2.4]]);
eq(s.takeoffIdx, 29); eq(s.landingIdx, 479); nahe(s.maxAlt, 2040, 0.5, 'Höchststand'); eq(s.thermalCount, 2);
{ const w = G.wind(P.fixes, a.thermals); ok(w && Math.abs(w.kmh - 10.8) < 1.5 && (Math.abs(w.from - 270) < 12), 'Wind aus West ' + JSON.stringify(w)); eq(G.dirTxt(270), 'W'); eq(G.wind([], []), null); }
{ const sc = G.score(P.fixes, s.takeoffIdx, s.landingIdx); ok(Array.isArray(sc) && sc.length && sc[0].km > 0.5, 'Wertung vorhanden'); }

/* fehlende Angaben: ohne Zeit, ohne Höhe, zu wenig, übersprungene Punkte, doppelte Zeiten, einzelne fehlende Höhe */
{ const o = G.ausPunkte(flug.map(p => Object.assign({}, p, { t: null }))); eq(o.fixes.length, 0); eq(G.pruefe(o).grund, 'keine-zeit'); }
{ const o = G.ausPunkte(flug.map(p => Object.assign({}, p, { ele: null }))); eq(G.pruefe(o).grund, 'keine-hoehe'); }
{ const o = G.ausPunkte(flug.slice(0, 8)); ok(!G.pruefe(o).ok && ['zu-wenig', 'kein-flug'].includes(G.pruefe(o).grund), 'zu wenige Punkte: ' + G.pruefe(o).grund); }
eq(G.pruefe(G.ausPunkte([])).ok, false);
{ const o = G.ausPunkte(flug.map((p, i) => Object.assign({}, p, { skip: i < 100 }))); eq(o.fixes.length, 420, 'ausgeschlossene Punkte zählen nicht'); }
{ const q = flug.map(p => Object.assign({}, p)); q[50].ele = null; q[51] = Object.assign({}, q[50], { t: q[50].t }); const o = G.ausPunkte(q);
  eq(o.ohneHoehe, 2); eq(o.fixes.length, 519, 'doppelte Zeit fällt weg'); nahe(o.fixes[50].alt, q[49].ele, 1e-9, 'fehlende Höhe: letzte bekannte'); }
{ const d = G.ausPunkte(pts(spur(3, 5))); ok(G.takt(d.fixes) >= 4.9 && G.pruefe(d).ok, 'dünne Aufzeichnung (5 s)'); }

/* istFlug / mitDaten: nur Sportart Gleitschirm (Schlüssel paraglide), nicht geplant, nur mit Zeit und Höhe */
ok(G.istFlug({ sport: 'paraglide' }) && !G.istFlug({ sport: 'hike' }) && !G.istFlug(null) && !G.istFlug({ sport: 'paraglide', status: 'planned' }), 'istFlug');
ok(G.istFlug({ sport: 'hike,paraglide' }), 'Sportart in Liste');
ok(G.mitDaten({ sport: 'paraglide', timed: true, maxAlt: 2000, minAlt: 1800 }) && !G.mitDaten({ sport: 'paraglide', timed: false, maxAlt: 2000, minAlt: 1800 }) && !G.mitDaten({ sport: 'paraglide', timed: true, maxAlt: null, minAlt: null }) && !G.mitDaten({ sport: 'run', timed: true, maxAlt: 1, minAlt: 0 }), 'mitDaten');

/* Profil in Variofarben, Index zur Zeit */
{ const f = P.fixes, i0 = s.takeoffIdx, i1 = s.landingIdx, cols = G.profil(f, a.vario, i0, i1, 300);
  ok(cols.length > 100 && cols.length <= 300 && cols.every(c => c.lo <= c.hi), 'Profilspalten'); ok(cols.some(c => G.varioKlasse(c.v) === 1) && cols.some(c => G.varioKlasse(c.v) === 0), 'Klassen Steigen/Gleiten');
  eq(G.varioKlasse(0.5), 1); eq(G.varioKlasse(0.49), 0); eq(G.varioKlasse(-2), 2); eq(G.varioKlasse(-1.99), 0);
  eq(G.idxAt(f, f[100].t), 100); eq(G.idxAt(f, f[0].t - 5000), 0); eq(G.idxAt(f, f[f.length - 1].t + 5000), f.length - 1); }

/* Pilotensicht: Kurs je Bild ohne Sprünge in der synthetischen Spirale (Rauschen eingeschlossen) */
const mk = rausch => { const f = []; const lat0 = 47, lon0 = 11; let t = 1.7e12, x = 0, y = 0, alt = 2000, s2 = 12345;
  const rnd = () => { s2 = (s2 * 1103515245 + 12345) & 0x7fffffff; return s2 / 0x7fffffff - 0.5; };
  const add = () => f.push({ t, lat: lat0 + (y + rausch * 2 * rnd()) / 111320, lon: lon0 + (x + rausch * 2 * rnd()) / (111320 * Math.cos(lat0 * Math.PI / 180)), alt });
  for (let i = 0; i < 60; i++) { add(); x += 10; alt -= 1; t += 1000; }
  const cx = x, cy = y + 40; let ph = -Math.PI / 2;
  for (let i = 0; i < 125; i++) { add(); ph += 2 * Math.PI / 25; x = cx + 40 * Math.cos(ph); y = cy + 40 * Math.sin(ph); alt += 1.5; t += 1000; }
  for (let i = 0; i < 60; i++) { add(); y += 10; alt -= 1; t += 1000; }
  return f; };
const grad = r => r * 180 / Math.PI;
for (const [name, f] of [['glatt', mk(0)], ['rauschen', mk(3)]]) {
  const t0 = f[0].t, t1 = f[f.length - 1].t;
  const natuerlich = sp => G.kursPruefung(f, t0, t1, sp * 1000 / 60, G.pilotFenster(sp)).max;      // Bild für Bild bei 60 Bildern/s und Tempo sp
  ok(grad(natuerlich(1)) < 1.0, name + ': Echtzeit unter 1 Grad je Bild'); ok(grad(natuerlich(15)) < 8, name + ': 15-fach'); ok(grad(G.kursPruefung(f, t0, t1, 1000, 4000).max) < 35, name + ': eine Sekunde je Schritt');
  for (const sp of [1, 15, 60, 240, 480]) {     // nachgeführt: nie mehr als 2,5 rad/s, auch bei 480-fach
    const w = G.pilotFenster(sp), dt = 1000 / 60; let ist = G.pilotKamera(f, t0, w).kurs, tm = t0, m = 0;
    while (tm < t1) { tm = Math.min(t1, tm + sp * dt); const nk = G.winkelFolgen(ist, G.pilotKamera(f, tm, w).kurs, dt); m = Math.max(m, Math.abs(G.bogenDiff(ist, nk))); ist = nk; }
    ok(m <= 2.5 / 60 + 1e-6, name + ': Kurswechsel je Bild bei ' + sp + '× = ' + grad(m).toFixed(2) + ' Grad');
  }
}
{ const f = mk(0), t0 = f[0].t, gl = G.pilotKamera(f, t0 + 30000, 4000), kr = G.pilotKamera(f, t0 + 100000, 4000), no = G.pilotKamera(f, t0 + 230000, 4000);
  nahe(gl.kurs, Math.PI / 2, 0.05, 'Gleiten nach Osten'); nahe(gl.rollen, 0, 0.02, 'geradeaus'); ok(gl.nick < 0 && kr.nick > 0, 'Sinken: Blick nach unten, Steigen: nach oben');
  ok(kr.rollen < -0.05 && Math.abs(kr.rollen) <= 0.3 + 1e-9 && Math.abs(kr.nick) <= 0.3 + 1e-9, 'Linkskreis: Neigung links, begrenzt'); nahe(Math.atan2(Math.sin(no.kurs), Math.cos(no.kurs)), 0, 0.05, 'am Ende nach Norden');
  eq([1, 15, 60, 240, 480].map(G.pilotFenster), [4000, 4000, 7200, 12000, 12000]); }
{ const f = P.fixes, t0 = f[0].t, t1 = f[f.length - 1].t, w = []; for (let tm = t0; tm <= t1; tm += 500) w.push(G.pilotKamera(f, tm, 4000));
  ok(w.every(c => [c.kurs, c.nick, c.rollen, c.alt].every(Number.isFinite)), 'alle Werte endlich'); ok(grad(G.kursPruefung(f, t0, t1, 1000, 4000).max) < 25, 'Kurs der Fixture ist stetig');
  const re = G.pilotKamera(f, f[150].t, 4000); ok(re.rollen > 0.03 && re.nick > 0, 'Rechtskreis mit Steigen'); }

/* Tempo-Regler: logarithmisch 1 bis 480, die Schnellwahl rastet ein */
{ const fk = []; for (let p = 0; p <= 100; p++) fk.push(G.tempoVon(p));
  ok(fk[0] === 1 && fk[100] === 480 && fk.every((v, i) => !i || v >= fk[i - 1]) && new Set(fk).size >= 85, 'stufenlos genug'); eq(fk[50], 22);
  eq(G.TEMPO.stufen, [15, 60, 240]); eq(G.TEMPO.stufen.map(G.tempoStand), [44, 66, 89]); eq(G.TEMPO.stufen.map(f => G.tempoVon(G.tempoStand(f))), [15, 60, 240]);
  eq([G.tempoVon(-5), G.tempoVon(500), G.tempoVon(NaN)], [1, 480, 1]); eq([G.tempoZahl('abc', 60), G.tempoZahl(0.5, 60), G.tempoZahl(1000, 60), G.tempoZahl(37, 60), G.tempoZahl(15, 60)], [60, 60, 60, 37, 15]); }

/* Kachelplanung: höchstens 25 Höhenkacheln innen, 144 Kartenkacheln innen, Umgebung höchstens 16 Höhenkacheln und 64 Kartenkacheln, auch bei einem sehr großen Flug und am Rand (180°, Pole) */
{ const f = P.fixes, g = G.gebiet(f, 0, f.length - 1);
  ok(g.a < g.b && g.c < g.d, 'Gebiet'); ok(g.a <= Math.min(...f.map(x => x.lat)) && g.b >= Math.max(...f.map(x => x.lat)) && g.c <= Math.min(...f.map(x => x.lon)) && g.d >= Math.max(...f.map(x => x.lon)), 'Gebiet umschließt den Flug');
  const d = G.demPlan(g), tex = G.texPlan(d, 4096); ok(d.n >= 1 && d.n <= 25 && d.zd <= 14, 'Höhenkacheln ' + d.n + ' bei Zoom ' + d.zd); ok(tex.n >= 1 && tex.n <= 144 && tex.ttw <= 16 && tex.tth <= 16, 'Kartenkacheln ' + tex.n);
  const ag = G.aussenGebiet(g), ap = G.aussenPlan(g, d.zd), at = G.texPlan(ap, 4096, G.AUSSEN_TEX);
  ok(ag.a < g.a && ag.b > g.b && ag.c < g.c && ag.d > g.d, 'Umgebung größer als das Fluggebiet'); ok((ag.b - ag.a) >= 3 * (g.b - g.a) - 1e-9 || (ag.b - ag.a) >= 0.1, 'Umgebung mindestens dreifach');
  ok(ap.n >= 1 && ap.n <= 16 && ap.zd <= Math.max(6, d.zd - 1), 'Umgebung: Höhenkacheln ' + ap.n + ' bei Zoom ' + ap.zd); ok(at.n <= 64 && at.ttw <= 8 && at.tth <= 8, 'Umgebung: Kartenkacheln ' + at.n);
  for (const [la0, lo0, la1, lo1] of [[40, 5, 48, 15], [-60, -170, 60, 170], [0, 0, 0.001, 0.001], [84, 0, 85, 1], [-85, 179, -84, 180]]) {
    const gg = G.gebiet([{ lat: la0, lon: lo0, alt: 0, t: 0 }, { lat: la1, lon: lo1, alt: 0, t: 1000 }], 0, 1), dd = G.demPlan(gg), tt = G.texPlan(dd, 4096), oo = G.aussenPlan(gg, dd.zd), ot = G.texPlan(oo, 4096, G.AUSSEN_TEX);
    ok((dd.n <= 25 ? tt.n <= 144 : dd.zd === 6 && la1 - la0 > 100) && dd.n >= 1 && Number.isFinite(dd.zd), 'Grenzfall ' + [la0, lo0, la1, lo1] + ': ' + dd.n + '/' + tt.n);
    ok(oo.n >= 1 && Number.isFinite(oo.zd) && oo.zd >= 5 && (dd.n > 25 || oo.zd === 5 || (ot.n <= 64 && oo.n <= 16)), 'Umgebung Grenzfall ' + [la0, lo0, la1, lo1] + ': ' + oo.n + '/' + ot.n); } }
eq(G.KACHELN.DEM_MAX, 25); eq(G.KACHELN.TEX_MAX, 144); eq(G.KACHELN.TEX_SEITE, 16); eq(G.KACHELN.AUSSEN_DEM_MAX, 16); eq(G.KACHELN.AUSSEN_TEX_MAX, 64); eq(G.KACHELN.AUSSEN_TEX_SEITE, 8); eq(G.KACHELN.DET_Z, [17, 18]); eq(G.KACHELN.SPEICHER, 160); eq(G.KACHELN.PARALLEL, 4);
/* kleine Texturgrenze der Grafikeinheit: höchstens maxTex / 256 Kacheln je Seite */
{ const t2 = G.texPlan({ tw: 3, th: 3, zd: 14 }, 2048); ok(t2.ttw <= 8 && t2.tth <= 8, 'bei 2048 höchstens 8 Kacheln je Seite: ' + t2.ttw); const t4 = G.texPlan({ tw: 2, th: 2, zd: 14 }, 4096); eq([t4.zt, t4.ttw, t4.tth], [16, 8, 8]); }
/* Scharfes Bodenbild (4 × 4 Kacheln um den Piloten): nachgeladen, wenn er das mittlere Feld verlässt */
{ const d0 = G.detPlan(11.0, 47.0, 17, null); ok(!d0.bleibt, 'ohne Bild wird geladen'); eq([d0.X, d0.Y], [Math.round(d0.fx) - 2, Math.round(d0.fy) - 2]);
  ok(G.detPlan(11.0, 47.0, 17, { X: d0.X, Y: d0.Y }).bleibt, 'in der Mitte bleibt das Bild'); const grad = 360 / 2 ** 17;
  ok(!G.detPlan(11.0 + 1.6 * grad, 47.0, 17, { X: d0.X, Y: d0.Y }).bleibt, 'am Rand wird nachgeladen'); ok(!G.detPlan(11.0, 47.0 - 2.5 * grad / 1.46, 17, { X: d0.X, Y: d0.Y }).bleibt, 'nach Süden wird nachgeladen'); }
/* „Keine Bilddaten“: einfarbige Kachel ist leer, ein echtes Bild nicht */
ok(G.bildLeer(new Array(256).fill(120)) && G.bildLeer(new Array(256).fill(0).map((v, i) => 120 + (i % 2))) === true && !G.bildLeer(new Array(256).fill(0).map((v, i) => (i * 7) % 90)), 'Bildprüfung');
/* ---------- Kamera-Baustein (2.53.0, js/v-kamera3d.js): Umkreisen, Verfolger, Kino wie in Flugbuch, ohne WebGL ---------- */
{ const K = require(W + 'v-kamera3d.js');
  const mk = (wand) => new K({ groundAt: (x, y) => 1000 + (wand && x > 700 && x < 900 ? 900 : 0) + 50 * Math.sin(y / 200), atT: t => [t / 100, 0, 1500], heading: () => Math.PI / 2, spur: () => [[0, 0, 1500], [3000, 0, 1500], [1500, 400, 1700]], mitte: () => ({ cx: 1500, cy: 0, midZ: 1300, minZ: 900, span: 3000 }) });
  const fr = (k, o) => k.frame(Object.assign({ tn: 70000, cur: [700, 0, 1500], now: 1000, playing: false, speed: 60, W: 390, H: 520, zex: 1.5 }, o || {}));
  eq(K.MODI, ['orbit', 'chase', 'cine']); eq(K.SHOTS, ['chase', 'side', 'orbit', 'front', 'high']); eq(K.SHOT, 9000);
  { const k = mk(false), f = fr(k); eq([f.fov, f.zv, f.up, f.needDet, f.sky], [0.8, 1.5, [0, 0, 1], false, [0.1, 0.2, 0.33]]); ok(f.far > f.near * 100 && f.fog > 0, 'Umkreisen: Nebel nach Entfernung');
    k.zoomBy(3); ok(fr(k).needDet === true, 'ab Zoom 2,5 scharfes Bodenbild'); ok(k.getZoom() <= 12, 'Zoom begrenzt'); for (let i = 0; i < 9; i++) k.zoomBy(3); nahe(k.getZoom(), 12, 1e-9, 'Zoom höchstens 12'); for (let i = 0; i < 20; i++) k.zoomBy(0.1); nahe(k.getZoom(), 0.3, 1e-9, 'Zoom mindestens 0,3');
    k.reset(); const y0 = k.getView().yaw; ok(k.drag(100, 50) && k.getView().yaw < y0, 'Ziehen dreht (Umkreisen)'); ok(k.getView().pitch > 0.55 && k.getView().pitch <= 1.45, 'Ziehen neigt');
    for (let i = 0; i < 50; i++) k.drag(0, 500); nahe(k.getView().pitch, 1.45, 1e-9, 'Nick höchstens 1,45'); ok(k.turn(0.1, -0.1) === true && k.tap() === false, 'Umkreisen: Tipp tut nichts'); }
  { const k = mk(false); k.setMode('chase'); const f = fr(k); eq([f.fov, f.zv, f.far, f.fog, f.needDet], [0.95, 1, 120000, 0.00003, true]); ok(k.drag(5, 5) === false && k.turn(1, 1) === false, 'Verfolger: Ziehen ohne Wirkung'); ok(f.eye[0] < 700 && f.eye[2] > 1500 - 900, 'Auge hinter dem Piloten'); }
  { const k = mk(false); k.setMode('cine'); let t = 1000, f = fr(k, { now: t }); const seq = [f.shot]; for (let i = 0; i < 600; i++) { t += 100; f = fr(k, { now: t }); if (seq[seq.length - 1] !== f.shot) seq.push(f.shot); }
    eq(seq.slice(0, 5), ['chase', 'side', 'orbit', 'front', 'high']); ok(seq.length >= 5 && seq[5] === 'chase', 'Einstellungen wiederholen sich: ' + seq);
    ok(f.zv === 1 && f.fov === 0.95 && f.sky[2] === 0.93 && f.needDet === true, 'Kino: Himmel, Nebel, Bodenbild');
    const n0 = k.shotCount(); ok(k.tap() === true, 'Tipp wechselt'); f = fr(k, { now: t + 100 }); eq(k.shotCount(), n0 + 1);
    // 9 s Takt: nach 8,9 s noch dieselbe, nach 9,1 s die nächste Einstellung (die Uhr läuft nur mit gezeichneten Bildern, je Bild höchstens 120 ms)
    const k2 = mk(false); k2.setMode('cine'); let t2 = 0, c = 0; while (t2 < 8900) { t2 += 100; fr(k2, { now: t2 }); } eq(k2.shotCount(), 0); while (t2 < 9100) { t2 += 100; fr(k2, { now: t2 }); } eq(k2.shotCount(), 1); }
  { // Sichtprüfung: eine Wand zwischen Kamera und Pilot hebt die Kamera
    const k = mk(true); k.setMode('cine'); let f; for (let i = 0; i < 60; i++) f = fr(k, { now: 1000 + i * 100, cur: [1000, 0, 1500], tn: 100000 });
    const kf = mk(false); kf.setMode('cine'); let g; for (let i = 0; i < 60; i++) g = fr(kf, { now: 1000 + i * 100, cur: [1000, 0, 1500], tn: 100000 });
    ok(f.lift >= g.lift && f.eye[2] >= g.eye[2] - 1e-9, 'Sichtprüfung hebt die Kamera (nie tiefer)'); ok(k.los(0, 0, 6000, 1000, 0, 1500, 6) === true && k.los(0, 0, 1200, 1500, 0, 1100, 6) === false, 'los: frei hoch oben, Wand im Weg'); }
  { // Zeitsprung: die Kamera springt zum neuen Ort (kein langes Gleiten über die Strecke)
    const k = mk(false); k.setMode('cine'); for (let i = 0; i < 20; i++) fr(k, { now: 1000 + i * 100, tn: 70000, cur: [700, 0, 1500] });
    const f = fr(k, { now: 3100, tn: 400000, cur: [4000, 0, 1500] }); ok(Math.abs(f.eye[0] - 4000) < 500, 'nach dem Zeitsprung sofort am neuen Ort: ' + f.eye[0]);
    const k2 = mk(false); k2.setMode('cine'); for (let i = 0; i < 20; i++) fr(k2, { now: 1000 + i * 100, tn: 70000, cur: [700, 0, 1500] });
    const g = fr(k2, { now: 3100, tn: 71000, cur: [710, 0, 1500] }); ok(Math.abs(g.eye[0] - 700) < 500, 'kleine Schritte gleiten weiter'); }
  { const k = mk(false); k.setMode('quatsch'); eq(k.getMode(), 'orbit'); k.setMode('cine'); k.setMode('orbit'); eq([k.getZoom(), k.getView().mode], [1, 'orbit']); }
}
nahe(G.kachelX(11, 10), (11 + 180) / 360 * 1024, 1e-9, 'Kachel-X'); ok(G.kachelY(47, 10) > 0 && G.kachelY(47, 10) < 1024, 'Kachel-Y'); nahe(G.kachelLon(G.kachelX(11, 10), 10), 11, 360 / 1024, 'Rückrechnung Länge');

/* Standardname folgt der Sportart (Meine Touren 3.105.4): nur Standardnamen, nie eigene Namen, nie Komoot */
{ const auto = (sp, st) => ({ hike: 'Wandern', paraglide: 'Gleitschirm', run: 'Laufen' }[sp] || sp) + ' am Mittag · ' + new Date(st).getDate(), keys = ['hike', 'paraglide', 'run'], st = Date.UTC(2026, 6, 4, 11);
  eq(N.sportName({ sport: 'hike', name: auto('hike', st), start: st }, 'paraglide', auto, keys), auto('paraglide', st));
  eq(N.sportName({ sport: 'hike', name: 'Mein Tag am Berg', start: st }, 'paraglide', auto, keys), null, 'eigener Name bleibt');
  eq(N.sportName({ sport: 'hike', name: auto('run', st), start: st }, 'paraglide', auto, keys), auto('paraglide', st), 'Standardname einer anderen Sportart');
  eq(N.sportName({ sport: 'hike', name: auto('hike', st), start: st, src: 'komoot' }, 'paraglide', auto, keys), null, 'Komoot bleibt');
  eq(N.sportName({ sport: 'hike', name: auto('hike', st), start: st, srcId: 'komoot:5' }, 'paraglide', auto, keys), null, 'Komoot-Kennung bleibt');
  eq(N.sportName({ sport: 'paraglide', name: auto('paraglide', st), start: st }, 'paraglide', auto, keys), null, 'gleiche Sportart');
  eq(N.sportName({ sport: 'hike', name: '', start: st }, 'paraglide', auto, keys), null, 'leerer Name'); eq(N.sportName(null, 'run', auto, keys), null);
  const t = { sport: 'hike', name: auto('hike', st), start: st }; const nn = N.sportName(t, 'paraglide', auto, keys); t.sport = 'paraglide'; t.name = nn;
  eq(N.sportName(t, 'hike', auto, keys), auto('hike', st), 'Rückänderung stellt den Standardnamen wieder her'); }

/* 2.51.1: Standardname mit Wort „Gleitschirmflug“; Namen aus 2.51.0 („Gleitschirm am …“) gelten weiter als Standardname (frueher) */
{ const wort = { hike: 'Wandern', paraglide: 'Gleitschirmflug', run: 'Laufen' }, kat = { hike: 'Wandern', paraglide: 'Gleitschirm', run: 'Laufen' }, tag = st => ' am Mittag · ' + new Date(st).getDate();
  const auto = (sp, st) => wort[sp] + tag(st), frueher = (sp, st) => kat[sp] + tag(st), keys = ['hike', 'paraglide', 'run'], st = Date.UTC(2026, 6, 4, 11);
  eq(N.sportName({ sport: 'hike', name: auto('hike', st), start: st }, 'paraglide', auto, keys, frueher), 'Gleitschirmflug am Mittag · 4', 'neues Wort');
  eq(N.sportName({ sport: 'paraglide', name: 'Gleitschirm am Mittag · 4', start: st }, 'hike', auto, keys, frueher), 'Wandern am Mittag · 4', 'Name aus 2.51.0 wird bei Sportwechsel erkannt');
  eq(N.sportName({ sport: 'paraglide', name: 'Gleitschirmflug am Mittag · 4', start: st }, 'hike', auto, keys, frueher), 'Wandern am Mittag · 4', 'zurück');
  eq(N.sportName({ sport: 'paraglide', name: 'Gleitschirm am Mittag · 4', start: st }, 'hike', auto, keys), null, 'ohne frueher bleibt der alte Name unerkannt');
  eq(N.sportName({ sport: 'paraglide', name: 'Mein Flug am Mittag · 4', start: st }, 'hike', auto, keys, frueher), null, 'eigener Name bleibt');
  eq(N.sportName({ sport: 'paraglide', name: 'Gleitschirm am Mittag · 5', start: st }, 'hike', auto, keys, frueher), null, 'anderes Datum = eigener Name'); }

/* 2.51.1: Flug-Seite nutzt die Originalhöhen (Tours.points mit original, js/store.js; hier mit gespielter Datenbank) */
{ const fs = require('fs'), vm = require('vm'); const src = fs.readFileSync(W + 'store.js', 'utf8');
  const m = src.match(/  hoehenOriginal\(trk, t\) \{[^\n]*\n  async points\(id, o\) \{[\s\S]*?\n  \},/);
  ok(m, 'Quelltext von Tours.points gefunden');
  const tracks = {}, tours = {}, Tours = {}; const DB = { get: async (s, id) => (s === 'tracks' ? tracks : tours)[id] };
  const ctx = { DB, Array }; vm.runInNewContext('Tours = ({' + m[0] + '})', ctx); Object.assign(Tours, ctx.Tours); ctx.Tours = Tours; Object.assign(tracks, { a: { lat: [1, 2], lon: [1, 2], ele: [1000, 1000], origEle: [1500, 1800], t: [1, 2] }, b: { lat: [1, 2], lon: [1, 2], ele: [1000, 1000], t: [1, 2] }, c: { lat: [1, 2], lon: [1, 2], ele: [1200, 1300], origEle: [1500, 1800], t: [1, 2] } });
  Object.assign(tours, { a: { elevFix: 1 }, b: { elevFix: 1 }, c: { elevSrc: 'zepp' } });
  (async () => {
    eq((await Tours.points('a', { original: true })).map(q => q.ele), [1500, 1800], 'Original bevorzugt');
    eq((await Tours.points('a')).map(q => q.ele), [1000, 1000], 'ohne Option die gespeicherten Höhen');
    eq((await Tours.points('b', { original: true })).map(q => q.ele), [1000, 1000], 'ohne Original die vorhandenen Höhen');
    eq((await Tours.points('c', { original: true })).map(q => q.ele), [1200, 1300], 'Höhen aus der Uhr (Barometer) bleiben');
    console.log('test_gleitschirm.js (Originalhöhen): ok');
  })().catch(e => { console.error(e); process.exit(1); }); }

console.log('test_gleitschirm.js: ' + n + ' Prüfungen ok');
