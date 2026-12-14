/* 2.54.0: Rechnung der Ski-Ansicht (js/calc-ski.js, Figur js/v-ski-figur.js) ohne Oberfläche und ohne Netz, an den künstlichen Skitagen von Meine Touren 3.108.0 (tests/ski_fixture.js, Nachbau von tests/ski_fixture.py):
   (1) Kreuzprüfung: dieselben Tage durch die Rechnung von Meine Touren (tests/data/mt-3.108.0-ski-erwartet.json, erzeugt mit tests/data/mt-3.108.0-ski-erzeugen.py) und durch die des Tagebuchs – Anzahl, Grenzen (Indizes),
   Kennzahlen und Farbklassen müssen gleich sein; (2) die Sollwert-Prüfungen der Tests von Meine Touren (Strecke, Abstieg, Gefälle, Geschwindigkeit, Einstufung, Zeitbilanz, Rauschen, Lücken, Bus, Lift-Arten, GPX-Stile);
   (3) der Weg im Tagebuch: GPX → Parse.any → Tourpunkte (Tours.points) → SkiRechnung.ausPunkte. Aufruf: node tests/test_ski.js. Echte Skitage mit echten Uhren prüft dieser Test nicht. */
process.env.TZ = 'Europe/Berlin';
const A = require('assert'), fs = require('fs');
const W = __dirname + '/../android/app/src/main/assets/www/';
global.fflate = require(W + 'vendor/fflate.js');
const S = require(W + 'js/calc-ski.js'), Fig = require(W + 'js/v-ski-figur.js'), {Parse} = require(W + 'js/parse.js'), F = require('./ski_fixture.js');
const ERW = JSON.parse(fs.readFileSync(__dirname + '/data/mt-3.108.0-ski-erwartet.json', 'utf8')).tage;
let n = 0;
const ok = (c, m) => { n++; A.ok(c, m); };
const eq = (a, b, m) => { n++; A.deepStrictEqual(a, b, m); };
const nahe = (a, b, tol, m) => { n++; A.ok(Math.abs(a - b) <= tol, (m || '') + ' ' + a + ' ≠ ' + b + ' ± ' + tol); };
const rel = (a, b, r, m) => nahe(a, b, Math.abs(b) * r, m);

const slim = a => ({
  abs: a.abschnitte.map(s => ({k: s.kind, a: s.a, e: s.e, dauer: s.dauerS, strecke: s.streckeM, dh: s.dHoehe, luecke: s.luecke})),
  ab: a.abfahrten.map(s => ({nr: s.nr, a: s.a, e: s.e, dauer: s.dauerS, strecke: s.streckeM, verlust: s.verlustM, gm: s.gefMittelPct, gmg: s.gefMittelGrad, gx: s.gefMaxPct, gxg: s.gefMaxGrad,
    typ: s.gefTypischPct, stufe: s.stufe, vmax: s.vMaxKmh, vavg: s.vAvgKmh, luecke: s.luecke, bewegt: s.bewegtS})),
  li: a.lifte.map(s => ({nr: s.nr, dauer: s.dauerS, gewinn: s.gewinnM, art: s.liftArt, strecke: s.streckeM, vavg: s.vAvgKmh, luecke: s.luecke})),
  sum: Object.assign({}, a.summary, {laengste: a.summary.laengste && a.summary.laengste.nr, schnellste: a.summary.schnellste && a.summary.schnellste.nr, steilste: a.summary.steilste && a.summary.steilste.nr,
    groessteHoehe: a.summary.groessteHoehe && a.summary.groessteHoehe.nr}),
  fahrten: a.fahrten.length,
});
const auswerten = gpx => slim(S.analyze(S.parseGpx(gpx).fixes));
const soll = (d, art) => d.soll.filter(s => s.art === art);
const TAGE = F.tage();
const r3 = (x, k) => Math.round(x * 10 ** k) / 10 ** k;

/* ---------- (1) Kreuzprüfung gegen Meine Touren 3.108.0 ---------- */
(async () => {
  let verglichen = 0;
  eq(Object.keys(ERW).sort(), Object.keys(TAGE).sort(), 'dieselben Tage');
  for (const [name, d] of Object.entries(TAGE)) {
    const e = ERW[name], wege = {
      'GPX (parseGpx)': () => S.parseGpx(d.gpx({stil: 'schlicht'})),
      'Tourpunkte (ausPunkte)': () => S.ausPunkte(d.punkte().map(q => Object.assign({}, q, {lat: +q.lat.toFixed(6), lon: +q.lon.toFixed(6), ele: q.ele == null ? q.ele : +q.ele.toFixed(1)}))),
    };
    // dritter Weg wie im Tagebuch: GPX-Datei → Import (Parse.any) → Punkte der Tour
    const imp = await Parse.any('tag.gpx', new TextEncoder().encode(d.gpx({stil: 'schlicht'})));
    wege['Import (Parse.any → ausPunkte)'] = () => S.ausPunkte(imp[0].pts);
    for (const [weg, lies] of Object.entries(wege)) {
      const p = lies(), pr = S.pruefe(p), wo = name + ' · ' + weg;
      // Rundung der Messwerte wie in der Datei (Lage 6, Höhe 1 Nachkommastelle): bei den Tourpunkten ohne Rundung weichen Kennzahlen minimal ab
      const gerundet = weg !== 'Tourpunkte (ausPunkte)', tol = gerundet ? 1e-6 : null;
      eq(pr, e.pruefung, wo + ': Prüfung');
      if (!pr.ok) continue;
      eq(p.punkte, e.punkte, wo + ': Punkte'); eq(p.fixes.length, e.fixes, wo + ': Messpunkte');
      const a = S.analyze(p.fixes), s = a.summary;
      eq(a.abschnitte.map(x => [x.kind, x.a, x.e]), e.abs, wo + ': Abschnitte (Art, Grenzen)');
      eq(a.abfahrten.map(x => x.stufe), e.ab.map(x => x.stufe), wo + ': Einstufung');
      eq(a.abfahrten.map(x => [x.a, x.e]), e.ab.map(x => [x.a, x.e]), wo + ': Grenzen der Abfahrten');
      eq(a.lifte.map(x => [x.a, x.e, x.liftArt]), e.li.map(x => [x.a, x.e, x.art]), wo + ': Lifte');
      const t = gerundet ? 1e-3 : 0.05;      // Zehntelmeter-Rundung der Datei gegen ungerundete Punkte
      a.abfahrten.forEach((x, i) => { const y = e.ab[i];
        nahe(x.streckeM, y.strecke, t * Math.max(1, y.strecke) / 10, wo + ' Strecke ' + i); nahe(x.verlustM, y.verlust, t, wo + ' Abstieg ' + i); nahe(x.gefMittelPct, y.gm, t, wo + ' Gefälle Ø ' + i); nahe(x.gefMaxPct, y.gx, t, wo + ' Gefälle max. ' + i);
        nahe(x.gefTypischPct, y.typ, t, wo + ' typisch ' + i); nahe(x.vMaxKmh, y.vmax, t, wo + ' v max. ' + i); nahe(x.vAvgKmh, y.vavg, t, wo + ' v Ø ' + i); nahe(x.dauerS, y.dauer, 1e-6, wo + ' Dauer ' + i); eq(x.luecke, y.luecke, wo + ' Lücke ' + i); });
      a.lifte.forEach((x, i) => { const y = e.li[i]; nahe(x.gewinnM, y.gewinn, t, wo + ' Aufstieg ' + i); nahe(x.streckeM, y.strecke, t * Math.max(1, y.strecke) / 10, wo + ' Lift-Strecke ' + i); nahe(x.dauerS, y.dauer, 1e-6, wo + ' Lift-Dauer ' + i); });
      for (const k of ['punkte', 'abfahrtAnzahl', 'liftAnzahl', 'startIdx', 'endeIdx', 'mitGeschwindigkeit', 'luecken']) eq(s[k], e.sum[k], wo + ': ' + k);
      for (const k of ['dauerS', 'aktivS', 'abfahrtS', 'liftS', 'pauseS', 'zwischenS', 'fahrtS']) nahe(s[k], e.sum[k], 1e-6, wo + ': ' + k);
      for (const k of ['abstiegM', 'liftAufstiegM', 'hoechstM', 'tiefstM', 'vMaxKmh', 'gefMaxPct']) nahe(s[k], e.sum[k], t, wo + ': ' + k);
      for (const k of ['pistenM', 'gesamtM']) nahe(s[k], e.sum[k], t * Math.max(1, e.sum[k]) / 10, wo + ': ' + k);
      for (const k of ['laengste', 'schnellste', 'steilste', 'groessteHoehe']) eq(s[k] && s[k].nr, e.sum[k], wo + ': ' + k);
      eq(a.fahrten.length, e.fahrten, wo + ': Fahrten');
      if (gerundet) {      // Farbklassen je Punkt: gleiche Summenprüfung wie in der Erzeugung
        const h = c => { let x = 0; for (const v of c.cls) x = (x * 31 + v) >>> 0; return x; };
        eq({gefaelle: h(S.spur(a, 'gefaelle')), tempo: h(S.spur(a, 'tempo')), abfahrt: h(S.spur(a, 'abfahrt'))}, e.spur, wo + ': Farbklassen je Punkt');
      }
      verglichen++;
    }
  }
  eq(verglichen, 3 * (Object.keys(TAGE).length - 0) - 3 * Object.values(ERW).filter(x => !x.pruefung.ok).length, 'alle Tage auf drei Wegen verglichen');
  eq([Object.keys(ERW).length, Object.values(ERW).filter(x => x.pruefung.ok).length], [23, 22], '23 Tage, einer ohne Skiabfahrt');

  /* ---------- (2) Sollwerte (Tests von Meine Touren) ---------- */
  { // der Muster-Tag ohne Rauschen
    const d = TAGE['muster'], r = auswerten(d.gpx()), sa = soll(d, 'abfahrt'), sl = soll(d, 'lift'), s = r.sum;
    eq([r.ab.length, r.li.length], [3, 3]);
    r.ab.forEach((x, i) => { rel(x.strecke, sa[i].strecke, 0.01, 'Strecke'); nahe(x.verlust, sa[i].verlust, 2, 'Abstieg'); nahe(x.gm, sa[i].gefaelle, 0.5, 'Gefälle'); nahe(x.gmg, Math.atan(sa[i].gefaelle / 100) * 180 / Math.PI, 0.4, 'Grad'); nahe(x.vmax, sa[i].v * 3.6, 0.6, 'v max. (Uhr)'); });
    eq(r.ab.map(x => Math.round(x.gx)), [22, 30, 45]); eq(r.ab.map(x => x.stufe), [1, 2, 3]);
    r.li.forEach((x, i) => { nahe(x.gewinn, sl[i].gewinn, 3); rel(x.strecke, sl[i].strecke, 0.02); });
    eq(r.li.map(x => x.art), ['gondel', 'schlepp', 'seilbahn']);
    nahe(s.pauseS, 60 + 90 + 45 + 600 + 60, 40, 'Pausen'); nahe(r.li[1].dauer, 1000 / 2.6 + 100, 20, 'Halt im Sessellift bleibt im Lift');
    eq([s.abfahrtAnzahl, s.liftAnzahl], [3, 3]); nahe(s.abstiegM, sa.reduce((q, x) => q + x.verlust, 0), 5); nahe(s.liftAufstiegM, sl.reduce((q, x) => q + x.gewinn, 0), 8); rel(s.pistenM, sa.reduce((q, x) => q + x.strecke, 0), 0.01);
    eq([s.laengste, s.schnellste, s.steilste, s.groessteHoehe], [1, 1, 3, 2]); nahe(s.vMaxKmh, 11 * 3.6, 0.6); nahe(s.hoechstM, 1942, 6); nahe(s.tiefstM, 1342, 6);
    eq([s.mitGeschwindigkeit, s.luecken], [true, false], 'Garmin-GPX hat die Geschwindigkeit der Uhr');
  }
  for (const kw of [{}, {rauschLage: 1.5, rauschHoehe: 1.0}]) { // Tagesbilanz: die Zeit geht auf
    const r = auswerten(F.musterTag(kw).gpx()), s = r.sum;
    nahe(s.abfahrtS + s.liftS + s.pauseS + s.zwischenS + s.fahrtS, s.dauerS, 0.001, 'Dauer = Teile'); nahe(s.aktivS, s.dauerS - s.pauseS, 0.001);
    nahe(r.abs.reduce((q, x) => q + x.dauer, 0), s.dauerS, 0.001, 'Abschnitte');
    ok(r.abs.every((x, i) => i === r.abs.length - 1 || x.e === r.abs[i + 1].a), 'Abschnitte schließen lückenlos an'); eq([r.abs[0].a, r.abs[r.abs.length - 1].e], [0, s.punkte - 1]);
  }
  { // GPS-Rauschen
    const d = TAGE['muster-rausch'], r = auswerten(d.gpx()), sa = soll(d, 'abfahrt');
    eq([r.ab.length, r.li.length], [3, 3]);
    r.ab.forEach((x, i) => { rel(x.strecke, sa[i].strecke, 0.04); nahe(x.verlust, sa[i].verlust, 5); nahe(x.gm, sa[i].gefaelle, 1.5); nahe(x.vmax, sa[i].v * 3.6, 3); });
    eq(r.ab.map(x => x.stufe), [1, 2, 3]); ok(r.sum.pistenM < 1.05 * sa.reduce((q, x) => q + x.strecke, 0), 'Zittern bläht die Strecke nicht auf'); nahe(r.sum.pauseS, 855, 45);
    eq(r.abs.filter(x => x.k === 'S').reduce((q, x) => q + x.strecke, 0), 0, 'im Stand kein Weg');
  }
  { // starkes Rauschen, ohne Geschwindigkeit der Uhr
    const r = auswerten(TAGE['muster-stark'].gpx({stil: 'schlicht'}));
    eq([r.ab.length, r.li.length], [3, 3]); eq(r.sum.mitGeschwindigkeit, false); nahe(r.sum.abstiegM, 1165, 25); ok(r.ab.every(x => x.vmax > 0));
  }
  { // Geschwindigkeit aus der Lage (die Uhr schreibt keine mit)
    const d = TAGE['muster'], r = auswerten(d.gpx({stil: 'schlicht'}));
    eq(r.sum.mitGeschwindigkeit, false); r.ab.forEach((x, i) => { rel(x.vmax, soll(d, 'abfahrt')[i].v * 3.6, 0.06, 'Sehne'); ok(x.vavg < x.vmax + 0.01); });
  }
  { const r = auswerten(TAGE['muster-takt5'].gpx()); eq([r.ab.length, r.li.length], [3, 3], '5-s-Takt'); }
  { // langer Tag: 24 Abfahrten und Lifte, schnell genug für den Browser
    const d = TAGE['lang']; ok(d.pts.length > 19000);
    const p = S.parseGpx(d.gpx({stil: 'schlicht'})), t0 = Date.now(), a = S.analyze(p.fixes), ms = Date.now() - t0, r = slim(a);
    eq([r.ab.length, r.li.length], [24, 24]); rel(r.sum.abstiegM, soll(d, 'abfahrt').reduce((q, x) => q + x.verlust, 0), 0.02); ok(ms < 3000, 'Rechenzeit ' + ms + ' ms');
    console.log('   langer Tag: ' + d.pts.length + ' Punkte in ' + ms + ' ms');
  }
  { const r = auswerten(TAGE['nur-abfahrt'].gpx()); eq([r.ab.length, r.li.length], [1, 0]); nahe(r.ab[0].gm, 25, 0.5); nahe(r.ab[0].gmg, Math.atan(0.25) * 180 / Math.PI, 0.4); eq([r.sum.liftS, r.sum.liftAufstiegM], [0, 0]); }
  for (const g of [8, 18, 33, 55]) { const a = auswerten(TAGE['gefaelle-' + g].gpx()).ab; eq(a.length, 1); nahe(a[0].gm, g, 0.4); nahe(a[0].gx, g, 0.6); eq(a[0].stufe, g < 15 ? 0 : g < 25 ? 1 : g < 40 ? 2 : 3, 'Stufe ' + g + ' %'); }
  { const r = auswerten(TAGE['luecke-pause'].gpx()); eq([r.ab.length, r.li.length], [2, 0]); ok(r.sum.pauseS >= 630, 'Pause über die Lücke'); eq(r.sum.luecken, true); }
  { const r = auswerten(TAGE['luecke-lift'].gpx()); eq([r.li.length, r.ab.length], [1, 1]); nahe(r.li[0].gewinn, 300, 8); eq(r.li[0].luecke, true, 'Lücke im Lift: Lift mit Aufstieg'); eq(r.ab[0].luecke, false); }
  eq([auswerten(TAGE['halt-40'].gpx()).ab.length, auswerten(TAGE['halt-150'].gpx()).ab.length], [1, 2], 'kurzer Halt zerteilt nicht, langer schon');
  { const r = auswerten(TAGE['gegenanstieg'].gpx()); eq([r.ab.length, r.li.length], [1, 0]); nahe(r.ab[0].verlust, 0.28 * 1200 - 9, 3, 'Gegenanstieg zerteilt nicht'); }
  eq([auswerten(TAGE['zu-kurz'].gpx()).ab.length, auswerten(TAGE['lang-flach'].gpx()).ab.length], [0, 1], 'zu kurzer Abfall ist keine Abfahrt, 240 m schon');
  { const r = auswerten(TAGE['bus'].gpx()); eq(r.ab.length, 1); ok(r.fahrten >= 1 && r.sum.fahrtS > 300, 'Bus ist eine Fahrt'); nahe(r.ab[0].gm, 22, 0.6); }
  eq(['lift-2.4', 'lift-5.0', 'lift-9.0'].map(k => auswerten(TAGE[k].gpx()).li[0].art), ['schlepp', 'gondel', 'seilbahn'], 'Lift-Arten nach der Geschwindigkeit');
  { const r = auswerten(TAGE['nur-lift'].gpx()); eq([r.sum.abfahrtAnzahl, r.sum.liftAnzahl], [0, 1]); }
  { const r = auswerten(TAGE['sprung'].gpx()), ref = auswerten(TAGE['muster'].gpx()); eq(r.ab.length, 3); eq(r.sum.punkte, ref.sum.punkte - 1, 'GPS-Sprung entfällt'); rel(r.sum.gesamtM, ref.sum.gesamtM, 0.01); }

  /* Prüfung: Gründe */
  { const d = TAGE['muster'], pr = x => S.pruefe(S.parseGpx(x));
    eq(pr(d.gpx()), {ok: true}); eq(pr(d.gpx({zeit: false})), {ok: false, grund: 'keine-zeit'}); eq(pr(d.gpx({hoehe: false})), {ok: false, grund: 'keine-hoehe'}); eq(pr('<gpx></gpx>'), {ok: false, grund: 'zu-wenig'});
    eq(S.pruefe({fixes: S.parseGpx(d.gpx()).fixes.slice(0, 10), punkte: 10, ohneZeit: 0, ohneHoehe: 0}), {ok: false, grund: 'zu-wenig'}); eq(pr(F.flach().gpx()), {ok: false, grund: 'kein-ski'}); }

  /* GPX im Stil der Uhren: gleiche Abfahrten, drei Dateiformen */
  { const d = F.musterTag({rauschLage: 1.0, rauschHoehe: 0.5}), e = {};
    for (const stil of ['garmin', 'zepp', 'schlicht']) {
      const p = S.parseGpx(d.gpx({stil})); e[stil] = {p, r: slim(S.analyze(p.fixes)), v: p.fixes.filter(f => f.v != null).length, hr: p.fixes.filter(f => f.hr != null).length};
      eq([p.fixes.length, e[stil].r.ab.length, e[stil].r.li.length], [d.pts.length, 3, 3], stil);
    }
    eq([e.garmin.v, e.garmin.hr], [d.pts.length, d.pts.length]); eq(e.garmin.p.fixes[3].hr, 95 + (3 * 7) % 60); nahe(e.garmin.p.fixes[100].v, d.pts[100].v, 0.01);
    eq([e.zepp.v, e.zepp.hr], [0, d.pts.length]); eq([e.schlicht.v, e.schlicht.hr], [0, 0]);
    for (const st of ['zepp', 'schlicht']) e.garmin.r.ab.forEach((a, i) => { rel(a.strecke, e[st].r.ab[i].strecke, 0.001); nahe(a.gm, e[st].r.ab[i].gm, 0.01); });
  }
  { // Eigenheiten beim Lesen
    const g = "<gpx><trk><trkseg><trkpt lat='47' lon='11'><ele>1000</ele><time>2027-01-16T09:00:00Z</time></trkpt><trkpt lat='47' lon='11.0001'><time>2027-01-16T09:00:01Z</time></trkpt>" +
      "<trkpt lat='47' lon='11.0002'><ele>1001</ele><time>2027-01-16T09:00:01Z</time></trkpt><trkpt lat='47' lon='11.0003'><ele>1002</ele><time>2027-01-16T09:00:02Z</time><extensions><ns3:TrackPointExtension><ns3:speed>3.5</ns3:speed><ns3:hr>101</ns3:hr></ns3:TrackPointExtension></extensions></trkpt>" +
      "<trkpt lat='47' lon='11.0004'><ele>1003</ele></trkpt></trkseg></trk></gpx>", p = S.parseGpx(g);
    eq([p.fixes.length, p.fixes.map(f => f.alt), p.ohneZeit, p.ohneHoehe, p.punkte], [3, [1000, 1000, 1002], 1, 1, 5]); eq([p.fixes[2].v, p.fixes[2].hr, p.fixes[0].v], [3.5, 101, undefined]);
  }

  /* Farbklassen, Stufen */
  { const d = TAGE['muster'], a = S.analyze(S.parseGpx(d.gpx()).fixes), g = S.spur(a, 'gefaelle'), t = S.spur(a, 'tempo'), b = S.spur(a, 'abfahrt'), mitte = s => s.a + ((s.e - s.a) >> 2);
    eq([g.farben.length, g.cls.length, g.lift, g.zwischen, g.strich], [6, d.pts.length, 4, 5, [false, false, false, false, true, false]]);
    const br = g.breite.slice(0, 4); eq(br, br.slice().sort((x, y) => x - y)); eq(new Set(br).size, 4, 'je steiler, desto breiter');
    eq(a.abfahrten.map(s => g.cls[mitte(s)]), [1, 2, 3]); eq(a.abfahrten.map(s => t.cls[mitte(s)]), [1, 1, 1]); eq(a.abfahrten.map(s => b.cls[mitte(s)]), [0, 1, 2]);
    ok(a.lifte.every(s => g.cls[mitte(s)] === 4 && t.cls[mitte(s)] === 4 && b.cls[mitte(s)] === 8), 'Lifte grau gestrichelt'); eq([g.cls[10], b.farben.length, b.lift], [5, 10, 8]);
    eq([0, 14.9, 15, 24.9, 25, 39.9, 40, 80].map(S.stufeGef), [0, 0, 1, 1, 2, 2, 3, 3]); eq([0, 19.9, 20, 39.9, 40, 59.9, 60, 120].map(S.stufeTempo), [0, 0, 1, 1, 2, 2, 3, 3]);
    ok(S.FARBEN_GEF.every((c, i) => c !== S.FARBEN_GEF[(i + 1) % 4]), 'vier verschiedene Farben');
    const pf = S.profil(a, a.startIdx, a.endeIdx, 300); ok(pf.length > 100 && pf.length <= 300 && pf.every(c => c.lo <= c.hi), 'Profilspalten');
    eq([S.idxAt(a.t, a.t[100]), S.idxAt(a.t, a.t[0] - 5000), S.idxAt(a.t, a.t[a.t.length - 1] + 5000)], [100, 0, a.t.length - 1]);
  }

  /* ---------- (3) Tagebuch: Tourpunkte, Sportart, ausgeschlossene Punkte ---------- */
  { const d = TAGE['muster'], pts = d.punkte();
    const P = S.ausPunkte(pts), a = S.analyze(P.fixes); eq([P.fixes.length, P.punkte, P.ohneZeit, P.ohneHoehe, S.pruefe(P).ok], [d.pts.length, d.pts.length, 0, 0, true]); eq([a.abfahrten.length, a.lifte.length], [3, 3]); eq(a.summary.mitGeschwindigkeit, false, 'das Tagebuch speichert keine Geschwindigkeit der Uhr');
    eq(S.ausPunkte(pts.map(p => Object.assign({}, p, {t: null}))).fixes.length, 0); eq(S.pruefe(S.ausPunkte(pts.map(p => Object.assign({}, p, {t: null})))).grund, 'keine-zeit');
    eq(S.pruefe(S.ausPunkte(pts.map(p => Object.assign({}, p, {ele: null})))).grund, 'keine-hoehe'); eq(S.pruefe(S.ausPunkte([])).ok, false); eq(S.pruefe(S.ausPunkte(pts.slice(0, 8))).grund, 'zu-wenig');
    eq(S.ausPunkte(pts.map((p, i) => Object.assign({}, p, {skip: i < 100}))).fixes.length, pts.length - 100, 'ausgeschlossene Punkte zählen nicht');
    { const q = pts.map(p => Object.assign({}, p)); q[50].ele = null; q[51] = Object.assign({}, q[50]); const o = S.ausPunkte(q); eq([o.ohneHoehe, o.fixes.length], [2, pts.length - 1]); nahe(o.fixes[50].alt, q[49].ele, 1e-9, 'fehlende Höhe: letzte bekannte'); }
    eq(S.ausPunkte(d.punkte({mitV: true})).fixes[100].v, d.pts[100].v, 'Geschwindigkeit der Uhr bleibt, wenn vorhanden');
    // Ski-Zuordnung
    ok(S.istSki({sport: 'skialpin'}) && !S.istSki({sport: 'skitour'}) && !S.istSki({sport: 'hike'}) && !S.istSki({sport: 'snowboard'}) && !S.istSki(null) && !S.istSki({sport: 'skialpin', status: 'planned'}) && S.istSki({sport: 'hike,skialpin'}), 'istSki');
    eq((await Parse.any('x.gpx', new TextEncoder().encode(d.gpx({stil: 'garmin'}))))[0].sport, 'skialpin', 'GPX-Typ „alpine_skiing“ ist Ski alpin');
  }

  /* ---------- Figur ---------- */
  { const P0 = Fig.parts(null, 0, 1), PR = Fig.parts(null, 0.5, 1), PL = Fig.parts(null, -0.5, 1);
    const alle = P => P.prims.flatMap(p => p.pts || [p.a, p.b, p.p].filter(Boolean)), xs = P => alle(P).map(q => q[0]), mid = P => (Math.max(...xs(P)) + Math.min(...xs(P))) / 2, maxZ = P => Math.max(...alle(P).map(q => q[2]));
    ok(maxZ(P0) >= 1.5 && maxZ(P0) <= 1.9 && Fig.hook.groesse === 1.8, 'Größe 1,8 m'); ok(P0.prims.some(p => p.col === '#d62828'), 'rote Jacke');
    eq([Fig.look(null).jacke, Fig.look({jacke: 'rot;x'}).jacke], ['#d62828', '#d62828'], 'ungültige Farbe wird ersetzt'); ok(mid(PR) !== mid(P0) && Math.abs(mid(PR) + mid(PL) - 2 * mid(P0)) < 1e-9, 'spiegelsymmetrische Neigung');
    const log = []; const ctx = new Proxy({}, {get: (t, k) => (k in t ? t[k] : () => { log.push(k); }), set: (t, k, v) => { t[k] = v; if (k === 'fillStyle') log.push('fill:' + v); return true; }});
    eq(Fig.draw(ctx, p => [200 + p[0] * 50, 300 - p[2] * 50, 1], null, 0.4, 1), true); ok(log.some(s => /d62828|rgb\(214/.test(String(s))), 'zeichnet die rote Jacke');
    eq(Fig.draw(ctx, () => null, null, 0, 1), false, 'hinter der Kamera: nichts'); }

  /* ---------- Figur am Boden und im Lift (2.54.1) ---------- */
  { const hoch = P => Math.max(...P.prims.flatMap(p => (p.pts || [p.a, p.b, p.p].filter(Boolean)).map(q => q[2])));
    const H0 = Fig.parts(null, 0, 1), HK = Fig.parts(null, 0, 1, {hocke: 1}), HL = Fig.parts(null, 0, 1, {lift: true}), HW = Fig.parts(null, 0, 1, {lift: 0.4});
    ok(hoch(HK) < hoch(H0) - 0.2 && hoch(HK) > 1.2, 'Hocke ist niedriger als die Haltung (Kopf unter 1,5 m, über 1,2 m)'); ok(hoch(Fig.parts(null, 0, 1, {hocke: 0})) === hoch(H0), 'hocke 0 = wie 2.54.0');
    ok(HL.prims.some(p => p.col === '#2a2d33') && HL.schatten.length === 0, 'im Lift: Sessel, Seil, kein Schatten'); ok(Math.abs(hoch(HL)) < 0.01 && Math.min(...HL.prims.flatMap(p => (p.pts || [p.a, p.b, p.p].filter(Boolean)).map(q => q[2]))) < -2.2, 'im Lift hängt die Figur 3 m unter dem Seil');
    { const HG = Fig.parts(null, 0, 1, {lift: 1, kabine: true}), alle = HG.prims.flatMap(p => (p.pts || [p.a, p.b, p.p].filter(Boolean)));
      ok(HG.prims.filter(p => p.t === 'poly' && /^rgba\(214,40,40/.test(p.col)).length === 4, 'Gondel: vier rote Wände'); ok(HG.prims.some(p => p.col === '#b01e1e'), 'Gondel: Dach'); ok(HG.schatten.length === 0, 'Gondel: kein Schatten');
      ok(Math.max(...alle.map(q => q[2])) <= 0.001 && Math.min(...alle.map(q => q[2])) < -2.9, 'Gondel hängt am Seil (nichts über dem Seil, Boden der Kabine 3 m darunter)');
      ok(HG.prims.length > HL.prims.length - 3 && HG.prims.some(p => p.t === 'dot' && p.col === Fig.DEF.helm), 'Gondel: Figur sitzt darin'); }
    ok(HW.schatten.length === 14 && HW.schatten[0][2] < 0, 'Schatten folgt den Füßen beim Einsteigen'); }

  /* ---------- Kameras am Boden (2.54.1, js/v-kamera-ski.js): nie im Gelände, Sicht zum Skifahrer frei ---------- */
  { const K = require(W + 'js/v-kamera-ski.js'), Z0 = 12, N = 500, X0 = -3000;
    // Gelände als Gitter (Zelle 12 m, bilinear wie das Netz der Ansicht): 30° Hang, scharfer Kamm bei x = 150 (Flanken über 60°), zweiter Kamm quer bei y = -400, Buckel
    const grid = new Float32Array(N * N);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const x = X0 + i * Z0, y = X0 + j * Z0;
      grid[j * N + i] = 2000 - 0.55 * y + 380 * Math.exp(-Math.abs(x - 150) / 80) + 220 * Math.exp(-Math.abs(y + 400) / 60) * Math.exp(-Math.abs(x) / 700) + 18 * Math.sin(x / 70) * Math.cos(y / 55); }
    const gAt = (x, y) => { const fx = Math.max(0, Math.min(N - 1.001, (x - X0) / Z0)), fy = Math.max(0, Math.min(N - 1.001, (y - X0) / Z0)), i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j, o = j * N + i;
      return (grid[o] * (1 - u) + grid[o + 1] * u) * (1 - v) + (grid[o + N] * (1 - u) + grid[o + N + 1] * u) * v; };
    let seed = 12345; const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
    let pruef = 0, lift = 0, oben = 0;
    for (let cfg = 0; cfg < 120; cfg++) {
      const x0 = -300 + rnd() * 600, y0 = -700 + rnd() * 900, h = rnd() * 6.28, v = 3 + rnd() * 22, kr = (rnd() - 0.5) * 0.004, inLift = rnd() < 0.2;
      const xy = ms => { const t = ms / 1000, a = h + kr * v * t; return [x0 + Math.sin(a) * v * t, y0 + Math.cos(a) * v * t]; };
      const atT = ms => { const p = xy(ms); return [p[0], p[1], gAt(p[0], p[1]) + (inLift ? 4.5 : 0.12)]; };
      const heading = (ms, w) => { const a = atT(ms - w), b = atT(ms + w), dx = b[0] - a[0], dy = b[1] - a[1]; return Math.hypot(dx, dy) > 1 ? Math.atan2(dx, dy) : null; };
      const spur = Array.from({length: 40}, (_, i) => atT(i * 3000));
      const env = {groundAt: gAt, atT, heading, spur: () => spur, mitte: () => ({cx: x0, cy: y0, midZ: 1800, minZ: 900, span: 2500}), zelle: () => Z0, art: () => (inLift ? 1 : 0)};
      for (const mode of K.MODI) {
        const kam = new K(env); kam.setMode(mode); if (mode === 'orbit') kam.setView(rnd() * 6.28, 0.08 + rnd() * 0.3);
        const speed = [1, 60, 240][cfg % 3];
        for (let f = 0; f < 14; f++) {
          if (mode === 'cine' && f % 3 === 0) kam.vor(9100);
          const tn = 20000 + f * 450 * (speed > 1 ? 4 : 1), cur = atT(tn), c = kam.frame({tn, cur, now: 1000 + f * 16, playing: true, speed, W: 360, H: 420, zex: 1.3, gCur: gAt(cur[0], cur[1])}), e = c.eyeReal, ch = [cur[0], cur[1], cur[2] + (inLift ? -2.0 : 1.0)];
          const mz = 900; if (mode !== 'orbit') nahe(c.eye[2] + mz, e[2], 1e-6, 'Szenenhöhe = echte Höhe − minZ (zv 1 außer Umkreisen)'); else nahe(c.eye[2] / 1.3 + mz, e[2], 1e-6, 'Umkreisen: Szene mit Überhöhung');
          const augeAmSki = mode === 'pilot' || c.shot === 'liftview'; // Auge sitzt am Skifahrer: nur der Boden darunter zählt
          const klar = e[2] - (augeAmSki ? gAt(e[0], e[1]) : Math.max(gAt(e[0], e[1]), gAt(e[0] + 2, e[1]), gAt(e[0] - 2, e[1]), gAt(e[0], e[1] + 2), gAt(e[0], e[1] - 2)));
          ok(klar >= (augeAmSki ? 0.85 : mode === 'orbit' ? 6 : 1.5), `${mode} cfg ${cfg} f ${f}: Kamera ${klar.toFixed(2)} m über dem Gelände`);
          ok(c.near > 0 && c.near <= Math.max(0.2, klar * 0.6) + (mode === 'orbit' ? 1e9 : 0), `${mode}: Nahebene ${c.near} passt zum Abstand ${klar.toFixed(1)}`);
          if (mode !== 'pilot' && !(mode === 'cine' && c.shot === 'liftview')) {
            const L = Math.hypot(e[0] - ch[0], e[1] - ch[1], e[2] - ch[2]), M = 600; let frei = true, worst = 1e9;
            for (let k = 1; k < M * 0.97; k++) { const u = k / M, z = ch[2] + (e[2] - ch[2]) * u, g = gAt(ch[0] + (e[0] - ch[0]) * u, ch[1] + (e[1] - ch[1]) * u); worst = Math.min(worst, z - g); if (z < g - 0.6) { frei = false; break; } }
            ok(frei, `${mode}${c.shot ? '/' + c.shot : ''} cfg ${cfg} f ${f}: Sicht zum Skifahrer frei (schlechtester Abstand ${worst.toFixed(2)} m, Entfernung ${L.toFixed(0)} m)`); ok(L > c.near * 1.5, `Skifahrer liegt hinter der Nahebene (${L.toFixed(1)} m > ${c.near})`);
            if (mode !== 'orbit') ok(c.far > L && c.fov > 0.5 && c.fov < 1.3, 'Ferne und Blickwinkel');
          }
          if (c.oben) oben++; pruef++; if (inLift) lift++;
        }
      }
    }
    ok(pruef > 6000 && lift > 500, `Kameraprüfungen: ${pruef} (davon ${lift} im Lift), ${oben} Mal steil von oben`);
    // einzelne Eigenschaften: Verfolger niedrig hinter dem Skifahrer in Fahrtrichtung, Skifahrer-Sicht in Augenhöhe, Kino mit bodennahen Einstellungen und Abschnitten des Lifts
    { const atT = ms => { const t = ms / 1000; return [20 * t * 0.5, 20 * t * 0.866, 1700 - 3 * t]; }, G = (x, y) => 1700 - 0.2 * Math.hypot(x, y) * 0.3 - 0; // Hang: Skifahrer 0,12 m darüber
      const gl = (x, y) => 1700 - 0.01 * Math.hypot(x, y) * 3; const at2 = ms => { const t = ms / 1000, x = 10 * t * 0.5, y = 10 * t * 0.866; return [x, y, gl(x, y) + 0.12]; };
      const env = {groundAt: gl, atT: at2, heading: (ms, w) => 0.5236, spur: () => [at2(0), at2(60000)], mitte: () => ({cx: 0, cy: 0, midZ: 1700, minZ: 1500, span: 600}), zelle: () => 10, art: () => 0};
      const kam = new K(env); kam.setMode('chase'); const c = kam.frame({tn: 30000, cur: at2(30000), now: 100, playing: false, speed: 1, W: 360, H: 420, zex: 1, gCur: gl(...at2(30000))}), P = at2(30000);
      const hinter = (P[0] - c.eyeReal[0]) * Math.sin(0.5236) + (P[1] - c.eyeReal[1]) * Math.cos(0.5236); ok(hinter > 4 && hinter < 16, `Verfolger ${hinter.toFixed(1)} m hinter dem Skifahrer`); ok(c.eyeReal[2] - P[2] < 5, 'Verfolger niedrig (unter 5 m über dem Skifahrer)'); ok(c.fov < 1.2, 'Verfolger: normaler Blickwinkel');
      kam.setMode('pilot'); const p = kam.frame({tn: 30000, cur: P, now: 100, playing: false, speed: 1, W: 360, H: 420, zex: 1, gCur: gl(P[0], P[1])}); nahe(p.eyeReal[2] - P[2], 1.7, 0.2, 'Skifahrer-Sicht in Augenhöhe'); ok(Math.hypot(p.eyeReal[0] - P[0], p.eyeReal[1] - P[1]) < 1e-9, 'Auge am Skifahrer');
      kam.setMode('cine'); const gesehen = new Set(), liftEnv = Object.assign({}, env, {art: () => 1}); for (let k = 0; k < 10; k++) { const r = kam.frame({tn: 30000, cur: P, now: 100 + k, playing: false, speed: 1, W: 360, H: 420, zex: 1, gCur: gl(P[0], P[1])}); gesehen.add(r.shot); kam.vor(9100); }
      eq([...gesehen].sort(), ['chase', 'front', 'pass', 'side', 'slope'], 'Kino am Boden: Verfolger niedrig, Vorbeifahrt, Hang von oben, Gegenblick, Seite (keine Flug-Einstellungen wie Überblick oder Kreisen)');
      const k2 = new K(liftEnv); k2.setMode('cine'); const ls = new Set(); for (let k = 0; k < 8; k++) { const r = k2.frame({tn: 30000, cur: [P[0], P[1], P[2] + 4.4], now: 100 + k, playing: false, speed: 1, W: 360, H: 420, zex: 1, gCur: gl(P[0], P[1])}); ls.add(r.shot); k2.vor(9100); }
      eq([...ls].sort(), ['front', 'liftview', 'pass', 'side'], 'Kino im Lift: Ausblick aus dem Lift, Vorbeifahrt, Seite, Gegenblick');
      ok(!K.LAUF.includes('high') && !K.LAUF.includes('orbit') && !K.LIFT.includes('high'), 'kein Überblick aus der Luft'); }
    // Zeitsprung und Wechsel der Kamera setzen die Sicherung zurück; Tipp springt zur nächsten Einstellung
    { const env = {groundAt: gAt, atT: ms => [0, ms / 100, gAt(0, ms / 100) + 0.12], heading: () => 0, spur: () => [[0, 0, 2000], [0, 500, 1800]], mitte: () => ({cx: 0, cy: 250, midZ: 1900, minZ: 900, span: 600}), zelle: () => Z0, art: () => 0};
      const kam = new K(env); kam.setMode('cine'); const a = kam.frame({tn: 30000, cur: env.atT(30000), now: 100, playing: true, speed: 60, W: 360, H: 420, zex: 1, gCur: gAt(0, 300)}); const k0 = kam.shotCount(); ok(kam.tap() && kam.shotCount() >= 0, 'Tipp im Kino'); kam.frame({tn: 30000, cur: env.atT(30000), now: 116, playing: true, speed: 60, W: 360, H: 420, zex: 1, gCur: gAt(0, 300)}); ok(kam.shotCount() === k0 + 1, 'Tipp springt zur nächsten Einstellung');
      kam.setMode('chase'); ok(!kam.tap() && kam.shotCount() === -1, 'kein Tipp außerhalb des Kinos'); kam.setMode('orbit'); ok(kam.drag(10, 4) && kam.getView().yaw !== 0.6, 'Ziehen dreht beim Umkreisen'); kam.setMode('pilot'); ok(kam.drag(20, 0) && kam.getView().lookYaw < 0, 'Ziehen schaut sich um in der Skifahrer-Sicht'); kam.reset(); eq(kam.getView().lookYaw, 0, 'Zurücksetzen'); } }

  /* ---------- Tagesfilm (2.55.0, wie Meine Touren 3.109.0): Highlights und Filmplan; Rechnung 1:1 übernommen, Kreuzprüfung gegen Meine Touren und Sollwerte ---------- */
  { const FE = JSON.parse(fs.readFileSync(__dirname + '/data/mt-3.109.0-ski-film-erwartet.json', 'utf8')).tage, R = x => JSON.parse(JSON.stringify(x, (k, v) => (typeof v === 'number' ? Math.round(v * 1e6) / 1e6 : v)));
    let tage = 0;
    for (const [name, d] of Object.entries(TAGE)) {
      const a = S.analyze(S.parseGpx(d.gpx({stil: 'schlicht'})).fixes), e = FE[name];
      if (!e) { ok(!S.pruefe(S.parseGpx(d.gpx({stil: 'schlicht'}))).ok || !a.abfahrten.length, name + ': ohne Abfahrt kein Film'); continue; }
      const plan = S.filmPlan(a), seg = plan.segmente, wo = name + ': ';
      eq(R(plan), e.plan, wo + 'Filmplan wie in Meine Touren'); eq(R(S.highlights(a)), e.highlights, wo + 'Highlights wie in Meine Touren');
      eq(R(S.filmPlan(a)), R(plan), wo + 'deterministisch');
      eq([-3, 0, 0.7, 3.99, 4, 9.5, plan.dauerS / 2, plan.dauerS - 0.01, plan.dauerS, plan.dauerS + 5].map(f => R(S.filmAt(plan, f))), e.at, wo + 'filmAt');
      { const vor = []; let f = 0, g = 0; while (g++ < 30) { const nn = S.filmSprung(plan, f, 1); vor.push(nn); if (nn >= plan.dauerS) break; f = nn; } eq(R(vor), e.vor, wo + 'Vor'); }
      { const zur = []; let f = plan.dauerS, g = 0; while (g++ < 30) { const nn = S.filmSprung(plan, f, -1); zur.push(nn); if (nn <= 0) break; f = nn; } eq(R(zur), e.zur, wo + 'Zurück'); }
      // Zeitplan lückenlos, Dauer, Lifte nur kurz vor einem Highlight
      ok(seg[0].art === 'titel' && seg[seg.length - 1].art === 'ende' && seg[0].f0 === 0, wo + 'Titel bis Schluss'); nahe(seg[seg.length - 1].f1, plan.dauerS, 1e-9, wo + 'Dauer');
      seg.forEach((x, i) => { if (i) nahe(x.f0, seg[i - 1].f1, 1e-9, wo + 'lückenlos'); nahe(x.dauerS, x.f1 - x.f0, 1e-9, wo + 'Segmentdauer');
        if (x.art === 'highlight') { ok(x.dauerS >= 5 - 1e-9 && x.dauerS <= 8 + 1e-9, wo + 'Highlight 5 bis 8 s'); nahe(x.lapse, (x.t1 - x.t0) / 1000 / x.dauerS, 1e-9, wo + 'Zeitraffer'); }
        if (x.art === 'lift') { eq(x.dauerS, 2, wo + 'Lift 2 s'); ok(seg[i + 1].art === 'highlight' && x.t1 <= seg[i + 1].t0 + 1000, wo + 'Lift direkt vor dem Highlight'); } });
      ok(plan.dauerS <= 60 + 1e-9 && plan.highlights.length >= 1 && plan.highlights.length <= 5, wo + 'höchstens 60 s, 1 bis 5 Highlights');
      if (plan.highlights.length >= 4) ok(plan.dauerS >= 45, wo + 'ab vier Highlights 45 bis 60 s: ' + plan.dauerS);
      const hl = plan.highlights; ok(hl.every((h, i) => !i || hl[i - 1].t0 <= h.t0) && new Set(hl.map(h => h.nr)).size === hl.length, wo + 'zeitliche Reihenfolge, jede Abfahrt einmal');
      hl.forEach(h => { const ab = a.abfahrten[h.nr - 1]; ok(ab.a <= h.i0 && h.i0 < h.i1 && h.i1 <= ab.e, wo + 'Stück in der Abfahrt'); if (h.arten.includes('laengste')) ok(h.ganz, wo + 'längste ganz'); else ok(h.spanS <= 255, wo + 'Fenster'); });
      tage++;
    }
    ok(tage >= 18, 'Film an ' + tage + ' Tagen verglichen');
    { const r = S.highlights(S.analyze(S.parseGpx(TAGE['muster'].gpx()).fixes)); eq(r.length, 3, 'Muster-Tag: drei Abfahrten, drei Highlights'); ok(['schnellste', 'laengste', 'steilste', 'hoechste'].every(k => r.some(h => h.arten.includes(k))), 'Kennungen verteilt'); }
    { const k = new F.Tag(); k.stand(30); k.lift(1500, 300, 3.0); k.stand(20); k.abfahrt(1500, 25, 10.0); k.stand(30);
      const a = S.analyze(S.parseGpx(F.gpx(k.pts)).fixes), pl = S.filmPlan(a); eq(a.abfahrten.length, 1); eq(pl.highlights.length, 1); eq(pl.highlights[0].arten.slice().sort(), ['beste', 'hoechste', 'laengste', 'schnellste', 'steilste']); eq(pl.segmente.map(x => x.art), ['titel', 'lift', 'highlight', 'ende']); ok(pl.dauerS < 25, 'ein Tag mit einer Abfahrt: kurzer Film'); }
    { const a = S.analyze(S.parseGpx(F.langerTag(12).gpx()).fixes), pl = S.filmPlan(a); ok(a.abfahrten.length >= 20 && pl.highlights.length >= 4 && pl.highlights.length <= 5 && pl.dauerS <= 60, 'langer Tag: höchstens fünf Highlights, bis 60 s'); }
    n += 0; }

  /* ---------- Grob aufgezeichneter Tag (2.54.2, Ausflug im großen Skigebiet: alle 14 s ein Punkt, lange Lifte, ca. 1500 Punkte) ---------- */
  { const d = F.grobTag(20), p = S.ausPunkte(d.punkte()), a = S.analyze(p.fixes);
    ok(p.fixes.length > 1200 && p.fixes.length < 1700, 'rund 1500 Punkte: ' + p.fixes.length);
    eq([a.abfahrten.length, a.lifte.length], [20, 20], 'je 20 Abfahrten und Lifte bei grober Aufzeichnung');
    ok(a.lifte.every(l => l.b - l.a >= 30 && l.gewinnM > 450 && l.gewinnM < 560), 'lange Lifte mit mindestens 30 Punkten');
    ok(a.abfahrten.every(x => x.verlustM > 450 && x.verlustM < 560), 'Abfahrten vollständig erkannt');
    ok(a.lifte.some(l => l.liftArt === 'gondel') && a.lifte.some(l => l.liftArt === 'schlepp'), 'Liftarten gemischt'); }
  /* Echter Tag (nur zum Entwickeln, Daten des Nutzers, nie im Repository): ISCHGL=<GPX> node tests/test_ski.js; Kreuzprüfung gegen Meine Touren: 16 Abfahrten, 12 Lifte, Abstieg 6825 m, längste Abfahrt 1228 m, Vmax 54 km/h */
  if (process.env.ISCHGL) { const a = S.analyze(S.parseGpx(fs.readFileSync(process.env.ISCHGL, 'utf8')).fixes), m = a.summary;
    eq([m.abfahrtAnzahl, m.liftAnzahl, Math.round(m.abstiegM), Math.round(m.groessteHoehe.verlustM), Math.round(m.vMaxKmh)], [16, 12, 6825, 1228, 54], 'echter Skitag wie Meine Touren'); }

  console.log('test_ski.js: ' + n + ' Prüfungen ok (' + verglichen + ' Vergleiche mit Meine Touren 3.108.0, Tagesfilm 3.109.0)');
})().catch(e => { console.error(e); process.exit(1); });
