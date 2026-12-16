/* 2.58.0: Karte „Letzter Skitag“ auf der Startseite – Auswahl und Rechnung ohne Oberfläche (js/calc-skitag.js) an den künstlichen Skitagen (tests/ski_fixture.js), ohne Netz.
   (1) Auswahl: jüngste Tour der Sportart Ski alpin, höchstens 12 Monate alt; keine Skitour, zu alt, geplant, ausgeblendet, Zukunft; (2) Rechnung: vier Kennzahlen und Zeitverteilung
   stimmen mit der Ski-Rechnung überein, vier Teile ergeben den ganzen Tag; (3) Aufzeichnungen ohne Skitag liefern null; (4) Zwischenspeicher-Schlüssel; (5) Quelltext: kein Netz, kein WebGL,
   keine Pistennamen, Texte aus Daten nur als Text. Aufruf: node tests/test_skitag.js */
process.env.TZ = 'Europe/Berlin';
const A = require('assert'), fs = require('fs');
const W = __dirname + '/../android/app/src/main/assets/www/js/';
const S = require(W + 'calc-ski.js'), K = require(W + 'calc-skitag.js'), F = require('./ski_fixture.js');
let n = 0;
const ok = (c, m) => { n++; A.ok(c, m); };
const eq = (a, b, m) => { n++; A.deepStrictEqual(a, b, m); };
const nahe = (a, b, tol, m) => { n++; A.ok(Math.abs(a - b) <= tol, (m || '') + ' ' + a + ' ≠ ' + b); };

/* ---------- (1) Auswahl ---------- */
const JETZT = new Date(2026, 11, 16, 12, 0, 0).getTime(), TAG = 86400000;
const tour = (id, start, kw) => Object.assign({ id, name: 'T' + id, sport: 'skialpin', start, status: 'done', hidden: false, dist: 1000, dur: 3600, up: 10, down: 10 }, kw || {});
const vor = (tage, kw, id) => tour(id || 't' + tage, JETZT - tage * TAG, kw);
eq(K.waehle([], JETZT), null, 'leer');
eq(K.waehle(null, JETZT), null, 'ohne Liste');
eq(K.waehle([vor(3, { sport: 'hike' }), vor(5, { sport: 'skitour' }), vor(6, { sport: 'langlauf' }), vor(7, { sport: 'bike' })], JETZT), null, 'keine Skitour (Ski alpin) vorhanden');
eq(K.waehle([vor(3)], JETZT).id, 't3', 'eine Skitour');
eq(K.waehle([vor(30), vor(3), vor(100)], JETZT).id, 't3', 'die jüngste');
eq(K.waehle([vor(3, { sport: 'hike' }), vor(9)], JETZT).id, 't9', 'jüngere Tour anderer Sportart zählt nicht');
eq(K.waehle([vor(4, { sport: 'hike, skialpin' }), vor(9)], JETZT).id, 't4', 'Liste „Wandern, Ski alpin“ gilt');
eq(K.waehle([vor(2, { status: 'planned' }), vor(3, { hidden: true }), vor(9)], JETZT).id, 't9', 'geplant und ausgeblendet zählen nicht');
eq(K.waehle([vor(-30), vor(9)], JETZT).id, 't9', 'Beginn in der Zukunft zählt nicht');
eq(K.waehle([vor(0.5), vor(9)], JETZT).id, 't0.5', 'heute');
eq(K.waehle([tour('x', NaN), tour('y', undefined), tour('z', '2026-01-01')], JETZT), null, 'ohne gültigen Beginn');
// 12 Monate: Kalendergrenze in Ortszeit
const g = new Date(2025, 11, 16, 12, 0, 0).getTime();
eq(K.grenze(JETZT), g, 'Grenze: 12 Kalendermonate zurück');
eq(K.waehle([tour('grenze', g)], JETZT).id, 'grenze', 'genau 12 Monate alt zählt noch');
eq(K.waehle([tour('alt', g - 1)], JETZT), null, 'eine Millisekunde älter zählt nicht');
eq(K.waehle([tour('alt', JETZT - 400 * TAG), tour('alt2', JETZT - 800 * TAG)], JETZT), null, 'nur zu alte Skitage: nichts');
eq(K.grenze(new Date(2026, 2, 31, 12).getTime()), new Date(2025, 2, 31, 12).getTime(), 'Grenze Ende März');
const eingabe = [vor(30), vor(3)]; K.waehle(eingabe, JETZT); eq(eingabe.map(t => t.id), ['t30', 't3'], 'Eingabe bleibt unverändert');

/* ---------- (2) Rechnung ---------- */
const TAGE = F.tage();
for (const name of ['muster', 'muster-rausch', 'muster-takt5']) {
  const pts = TAGE[name].punkte(), ref = S.analyze(S.ausPunkte(pts).fixes), E = K.ausPunkten(pts), s = ref.summary, f = ref.fixes;
  ok(E && E.v === K.V, name + ': Ergebnis');
  eq(E.abfahrten, s.abfahrtAnzahl, name + ': Abfahrten'); nahe(E.abstiegM, s.abstiegM, 1e-6, name + ': Abstieg'); nahe(E.vMaxKmh, s.vMaxKmh, 1e-6, name + ': Höchste Geschwindigkeit');
  nahe(E.dauerS, (f[ref.endeIdx].t - f[ref.startIdx].t) / 1000, 1e-6, name + ': Dauer wie auf der Ski-Seite');
  const z = E.zeit;
  nahe(z.gesamt, s.zeit.gesamt, 1e-6, name + ': Gesamtzeit'); nahe(z.piste, s.zeit.piste, 1e-6, name + ': Piste'); nahe(z.lift, s.zeit.lift, 1e-6, name + ': Lift'); nahe(z.warten, s.zeit.warten, 1e-6, name + ': Warten');
  nahe(z.uebrig, s.zeit.pause + s.zeit.aufstieg + s.zeit.sonst, 1e-6, name + ': Übrige Zeit = Pause + Aufstieg zu Fuß + Übriges');
  nahe(z.piste + z.lift + z.warten + z.uebrig, z.gesamt, 1e-6, name + ': vier Teile ergeben den Tag');
  ok(z.piste > 0 && z.lift > 0, name + ': Piste und Lift gezählt');
  // das Ergebnis ist klein und lässt sich zwischenspeichern (JSON)
  eq(JSON.parse(JSON.stringify(E)), E, name + ': JSON-fest'); ok(JSON.stringify(E).length < 300, name + ': klein');
}
{ const E = K.ausPunkten(TAGE['muster'].punkte()); eq(E.abfahrten, 3, 'Muster-Tag: drei Abfahrten'); ok(E.zeit.warten > 0, 'Muster-Tag: Warten am Lift');
  const a = K.anteile(E.zeit); eq(a.map(x => x.name), ['Auf der Piste', 'Im Lift', 'Warten am Lift', 'Übrige Zeit'], 'Teile in fester Reihenfolge, Wörter wie im Leitfaden');
  nahe(a.reduce((q, x) => q + x.pct, 0), 100, 1e-6, 'Anteile ergeben 100 %'); nahe(a.reduce((q, x) => q + x.s, 0), E.zeit.gesamt, 1e-6, 'Sekunden ergeben den Tag');
  eq(K.anteile({ piste: 600, lift: 0, warten: 0.4, uebrig: 60, gesamt: 660.4 }).map(x => x.k), ['piste', 'uebrig'], 'Teile unter einer Sekunde entfallen');
  eq(K.anteile(null), [], 'ohne Ergebnis keine Teile'); }
eq(K.zeit({ gesamt: 100, piste: 70, lift: 50, warten: 10 }), { piste: 70, lift: 30, warten: 0, uebrig: 0, gesamt: 100 }, 'Teile nie größer als der Tag');
eq(K.zeit({ gesamt: NaN, piste: 5 }), { piste: 0, lift: 0, warten: 0, uebrig: 0, gesamt: 0 }, 'ungültige Zahlen');
eq(K.zeit(null).gesamt, 0, 'ohne Zeiten');

/* ---------- (3) keine Skidaten: null ---------- */
{ const p = TAGE['muster'].punkte();
  eq(K.ausPunkten([]), null, 'keine Punkte'); eq(K.ausPunkten(p.slice(0, 10)), null, 'zu wenige Punkte');
  eq(K.ausPunkten(p.map(q => Object.assign({}, q, { t: null }))), null, 'ohne Zeit');
  eq(K.ausPunkten(p.map(q => Object.assign({}, q, { ele: null }))), null, 'ohne Höhe');
  eq(K.ausPunkten(p.map(q => Object.assign({}, q, { ele: 1500 }))), null, 'flach: kein Skitag');
  eq(K.ausAnalyse(null), null, 'ohne Analyse'); eq(K.ausAnalyse({ abfahrten: [] }), null, 'ohne Abfahrt'); }

/* ---------- (4) Zwischenspeicher ---------- */
{ const t = vor(3, { id: 'a1' }, 'a1'), k = K.schluessel(t);
  ok(k.startsWith(K.V + '|a1|'), 'Schlüssel beginnt mit Version und Tour');
  ok(K.gueltig({ k, d: { v: K.V } }, t), 'gleicher Schlüssel gilt'); ok(K.gueltig({ k, d: null }, t), 'gemerkt „kein Skitag“ gilt (nicht jedes Mal neu rechnen)');
  ok(!K.gueltig(null, t) && !K.gueltig({}, t), 'ohne Eintrag neu rechnen');
  for (const kw of [{ dist: 2000 }, { dur: 7200 }, { start: t.start + 1 }, { sport: 'hike' }, { up: 99 }, { down: 99 }, { id: 'b' }, { calcV: 9 }]) ok(K.schluessel(Object.assign({}, t, kw)) !== k, 'Änderung ' + Object.keys(kw)[0] + ' rechnet neu');
  ok(!K.gueltig({ k, d: { v: K.V + 1 } }, t), 'andere Version rechnet neu'); }

/* ---------- (5) Quelltext ---------- */
{ const q = fs.readFileSync(W + 'calc-skitag.js', 'utf8') + fs.readFileSync(W + 'v-skitag.js', 'utf8'), v = fs.readFileSync(W + 'v-skitag.js', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  ok(!/Native\.http|fetch\(|XMLHttpRequest|overpass|osmAnfrage|osmAnwenden|WebGL|webgl|GsView3D|GsTerrain3D/i.test(q.replace(/\/\*[\s\S]*?\*\//g, '')), 'kein Netz, kein WebGL, keine Pistennamen');
  ok(!/innerHTML|insertAdjacentHTML|<script|onclick=|\son[a-z]+=/.test(v), 'keine Zeichenketten-HTML-Einsätze oder Inline-Handler');
  ok(/html: Ico\.svg\('next'/.test(v) && (v.match(/html:/g) || []).length === 1, 'html: nur für das eigene Symbol, Namen und Datum nur als Text');
  const idx = fs.readFileSync(W + '../index.html', 'utf8'), i1 = idx.indexOf('calc-skitag.js'), i2 = idx.indexOf('v-skitag.js');
  ok(i1 > idx.indexOf('calc-ski.js') && i2 > idx.indexOf('v-ski.js') && i2 > idx.indexOf('v-start.js') && i2 > i1, 'index.html: Reihenfolge der Skripte'); }

console.log('OK test_skitag.js (' + n + ' Prüfungen)');
