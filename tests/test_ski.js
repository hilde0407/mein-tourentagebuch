/* 2.54.0, ab 2.56.0 wie Meine Touren 3.110.0: Rechnung der Ski-Ansicht (js/calc-ski.js) ohne Oberfläche und ohne Netz, an den künstlichen Skitagen von Meine Touren (tests/ski_fixture.js, Nachbau von tests/ski_fixture.py):
   (1) Kreuzprüfung: dieselben Tage durch die Rechnung von Meine Touren (tests/data/mt-3.110.0-ski-erwartet.json, erzeugt mit tests/data/mt-3.110.0-ski-erzeugen.py) und durch die des Tagebuchs – Anzahl, Grenzen (Indizes),
   Kennzahlen und Farbklassen müssen gleich sein; (2) die Sollwert-Prüfungen der Tests von Meine Touren (Strecke, Abstieg, Gefälle, Geschwindigkeit, Einstufung, Zeitbilanz, Rauschen, Lücken, Bus, Lift-Arten, GPX-Stile);
   (3) der Weg im Tagebuch: GPX → Parse.any → Tourpunkte (Tours.points) → SkiRechnung.ausPunkte. Aufruf: node tests/test_ski.js. Echte Skitage mit echten Uhren prüft dieser Test nicht. */
process.env.TZ = 'Europe/Berlin';
const A = require('assert'), fs = require('fs');
const W = __dirname + '/../android/app/src/main/assets/www/';
global.fflate = require(W + 'vendor/fflate.js');
const S = require(W + 'js/calc-ski.js'), {Parse} = require(W + 'js/parse.js'), F = require('./ski_fixture.js');
const ERW = JSON.parse(fs.readFileSync(__dirname + '/data/mt-3.110.0-ski-erwartet.json', 'utf8')).tage;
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

/* ---------- (1) Kreuzprüfung gegen Meine Touren 3.110.0 ---------- */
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
        eq({gefaelle: h(S.spur(a, 'gefaelle')), tempo: h(S.spur(a, 'tempo')), zeit: h(S.spur(a, 'zeit'))}, e.spur, wo + ': Farbklassen je Punkt');
        eq(a.lifte.map(x => x.liftNr), e.liftNr, wo + ': Liftnummern'); eq(a.liftGruppen.map(g => [g.nr, g.fahrten]), e.liftGruppen, wo + ': Liftgruppen');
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

  /* Farbklassen, Stufen (3.110.0: Geschwindigkeit in Stufen 20/35/50 km/h, Gefälle, Tageszeit) */
  { const d = TAGE['muster'], a = S.analyze(S.parseGpx(d.gpx()).fixes), g = S.spur(a, 'gefaelle'), t = S.spur(a, 'tempo'), z = S.spur(a, 'zeit'), x = S.spur(a), mitte = s => s.a + ((s.e - s.a) >> 2);
    eq([g.farben.length, g.cls.length, g.lift, g.zwischen, g.strich], [6, d.pts.length, 4, 5, [false, false, false, false, true, false]]);
    const br = g.breite.slice(0, 4); eq(br, br.slice().sort((x, y) => x - y)); eq(new Set(br).size, 4, 'je steiler, desto breiter');
    eq(a.abfahrten.map(s => g.cls[mitte(s)]), [1, 2, 3]); eq(a.abfahrten.map(s => t.cls[mitte(s)]), [2, 1, 1]);
    const zm = a.abfahrten.map(s => z.cls[mitte(s)]); eq(zm, zm.slice().sort((p, q) => p - q), 'Tageszeit: spätere Abfahrt, spätere Farbe'); eq(z.farben.length, 7);
    ok(x.cls[mitte(a.abfahrten[0])] === t.cls[mitte(a.abfahrten[0])], 'Vorgabe ist die Geschwindigkeit'); eq(S.MODI, ['tempo', 'gefaelle', 'zeit']);
    ok(a.lifte.every(s => g.cls[mitte(s)] === 4 && t.cls[mitte(s)] === 4 && z.cls[mitte(s)] === z.lift && z.strich[z.lift]), 'Lifte gestrichelt'); eq(g.cls[10], 5);
    eq([0, 14.9, 15, 24.9, 25, 39.9, 40, 80].map(S.stufeGef), [0, 0, 1, 1, 2, 2, 3, 3]); eq([0, 19.9, 20, 34.9, 35, 49.9, 50, 120].map(S.stufeTempo), [0, 0, 1, 1, 2, 2, 3, 3]);
    eq(S.C.TEMPO_STUFEN, [20, 35, 50]); eq([S.C.STEIL_M, S.C.GEF_FENSTER_M, S.C.GEF_MAX, S.C.LIFT_GLEICH_M], [100, 100, 80, 150], 'Gefälle nur über Fenster ab 100 m, über 80 % zählt nicht');
    ok(S.FARBEN_GEF.every((c, i) => c !== S.FARBEN_GEF[(i + 1) % 4]), 'vier verschiedene Farben');
    ok(['FILM', 'filmPlan', 'filmAt', 'filmSprung', 'HL_ARTEN', 'highlights', 'FARBEN_AB'].every(k => !(k in S)), 'Tagesfilm und Farbe je Abfahrt sind entfernt');
    const pf = S.profil(a, a.startIdx, a.endeIdx, 300); ok(pf.length > 100 && pf.length <= 300 && pf.every(c => c.lo <= c.hi), 'Profilspalten');
    eq([S.idxAt(a.t, a.t[100]), S.idxAt(a.t, a.t[0] - 5000), S.idxAt(a.t, a.t[a.t.length - 1] + 5000)], [100, 0, a.t.length - 1]);
  }
  /* Gefälle ohne Ausreißer: ein Höhenfehler von 40 m auf 5 m Strecke darf keinen Spitzenwert machen (Fenster ab 100 m, über 80 % zählt nicht) */
  { const d = TAGE['muster'], a0 = S.analyze(S.parseGpx(d.gpx()).fixes); ok(a0.abfahrten.every(x => x.gefMaxPct < 60), 'Muster-Tag: kein Gefälle über 60 %');
    const pts = d.punkte().map(p => Object.assign({}, p)), k = (a0.abfahrten[0].a + a0.abfahrten[0].e) >> 1; pts[k].ele -= 40; pts[k + 1].ele -= 40;
    const a1 = S.analyze(S.ausPunkte(pts).fixes); ok(Math.max(...a1.abfahrten.map(x => x.gefMaxPct)) < 70, 'Höhensprung wird nicht zum Spitzenwert: ' + Math.max(...a1.abfahrten.map(x => x.gefMaxPct))); }
  /* Gleiche Lifte (Tal- und Bergstation am selben Ort) tragen dieselbe Nummer; der grobe Tag (Uhr, alle 14 s) fährt sechsmal dieselben drei Lifte */
  { const a = S.analyze(S.ausPunkte(F.groberTag().punkte()).fixes); eq([a.lifte.length, a.liftGruppen.length], [18, 3], 'Liftgruppen: 3 Nummern für 18 Fahrten (wie Meine Touren)');
    eq(a.liftGruppen.map(g => g.nr), [1, 2, 3]); eq(a.liftGruppen.reduce((q, g) => q + g.fahrten, 0), 18); eq(a.lifte.map(l => l.liftNr).slice(0, 4), [1, 2, 3, 1]); }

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

  /* ---------- Grob aufgezeichneter Tag (2.54.2, Ausflug im großen Skigebiet: alle 14 s ein Punkt, lange Lifte, ca. 1500 Punkte) ---------- */
  { const d = F.grobTag(20), p = S.ausPunkte(d.punkte()), a = S.analyze(p.fixes);
    ok(p.fixes.length > 1200 && p.fixes.length < 1700, 'rund 1500 Punkte: ' + p.fixes.length);
    eq([a.abfahrten.length, a.lifte.length], [20, 20], 'je 20 Abfahrten und Lifte bei grober Aufzeichnung');
    ok(a.lifte.every(l => l.b - l.a >= 30 && l.gewinnM > 450 && l.gewinnM < 560), 'lange Lifte mit mindestens 30 Punkten');
    ok(a.abfahrten.every(x => x.verlustM > 450 && x.verlustM < 560), 'Abfahrten vollständig erkannt');
    ok(a.lifte.some(l => l.liftArt === 'gondel') && a.lifte.some(l => l.liftArt === 'schlepp'), 'Liftarten gemischt'); }
  /* Echter Tag (nur zum Entwickeln, Daten des Nutzers, nie im Repository): ISCHGL=<GPX> node tests/test_ski.js; Kreuzprüfung gegen Meine Touren 3.110.0: 16 Abfahrten, 12 Lifte (11 Nummern), Abstieg 6825 m, steilstes Gefälle 57 % (unter 70 %) */
  if (process.env.ISCHGL) { const a = S.analyze(S.parseGpx(fs.readFileSync(process.env.ISCHGL, 'utf8')).fixes), m = a.summary;
    eq([m.abfahrtAnzahl, m.liftAnzahl, a.liftGruppen.length, Math.round(m.abstiegM), Math.round(m.groessteHoehe.verlustM), Math.round(m.vMaxKmh), Math.round(m.steilste.gefMaxPct)], [16, 12, 11, 6825, 1228, 54, 57], 'echter Skitag wie Meine Touren');
    ok(a.abfahrten.every(x => x.gefMaxPct < 70), 'kein Gefälle über 70 %'); }

  console.log('test_ski.js: ' + n + ' Prüfungen ok (' + verglichen + ' Vergleiche mit Meine Touren 3.110.0)');
})().catch(e => { console.error(e); process.exit(1); });
