/* 2.57.0: Rechnung der Tagesübersicht für Wandern, Rad und andere Touren (js/calc-wander.js) ohne Oberfläche und ohne Netz.
   (1) Kreuzprüfung mit Meine Touren 3.112.0: dieselben künstlichen Touren (tests/data/mt-3.112.0-wander-erwartet.json, erzeugt mit tests/data/mt-3.112.0-wander-erzeugen.py) – Etappen, Pausen, Kennzahlen,
   Spuren müssen gleich sein; (2) Sollwerte (Wanderung mit zwei Pausen, Rad, Mehrtagestour, Rundweg, Hin und zurück); (3) der Weg im Tagebuch: Tourpunkte → ausPunkte → analyze, istTour (nur Touren mit Spur,
   nicht Ski, nicht Gleitschirm, nicht geplant), Ränder (zu wenig Punkte, ohne Zeit, ohne Höhe). Aufruf: node tests/test_wander.js. */
process.env.TZ = 'Europe/Berlin';
const A = require('assert'), fs = require('fs');
const W = __dirname + '/../android/app/src/main/assets/www/';
const R = require(W + 'js/calc-wander.js');
const D = JSON.parse(fs.readFileSync(__dirname + '/data/mt-3.112.0-wander-erwartet.json', 'utf8'));
let n = 0;
const ok = (c, m) => { n++; A.ok(c, m); };
const eq = (a, b, m) => { n++; A.deepStrictEqual(a, b, m); };
const nahe = (a, b, tol, m) => { n++; A.ok(Math.abs(a - b) <= tol, (m || '') + ' ' + a + ' ≠ ' + b + ' ± ' + tol); };

const fixesVon = e => e.pts.map(q => { const f = {t: e.start + q[0] * 1000, lat: q[1], lon: q[2], alt: q[3]}; if (e.mitV) f.v = q[4]; return f; });
const ptsVon = e => e.pts.map(q => { const p = {t: e.start + q[0] * 1000, lat: q[1], lon: q[2], ele: q[3]}; if (e.mitV) p.v = q[4]; return p; });
const rund = x => (typeof x === 'number' ? +x.toFixed(6) : x);
const glatt = o => JSON.parse(JSON.stringify(o, (k, v) => (typeof v === 'number' ? rund(v) : v)));
const kurz = (a, e) => ({
  et: a.etappen.map(x => ({nr: x.nr, tag: x.tag, an: x.anfang, en: x.ende, a: x.a, e: x.e, dauerS: x.dauerS, streckeM: x.streckeM, aufM: x.aufM, abM: x.abM, vAvgKmh: x.vAvgKmh, pauseDanachS: x.pauseDanachS || 0})),
  pausen: a.pausen.map(x => Math.round(x.dauerS)), gipfel: a.gipfel.length, n: a.n, startIdx: a.startIdx, endeIdx: a.endeIdx, art: a.art, tage: a.tage.length, s: a.summary,
  spur: R.MODI.map(m => { const s = R.spur(a, m); return {m, len: s && s.length}; }),
});

// (1) Kreuzprüfung
for (const k of Object.keys(D.eingabe)) {
  const e = D.eingabe[k], x = D.erwartet[k], fixes = fixesVon(e);
  const pr = R.pruefe({fixes, punkte: fixes.length, ohneZeit: 0, ohneHoehe: 0});
  eq(glatt(pr), glatt(x.pr), k + ': pruefe');
  const a = R.analyze(fixes), t = glatt(kurz(a, e)), w = glatt({et: x.et, pausen: x.pausen, gipfel: x.gipfel, n: x.n, startIdx: x.startIdx, endeIdx: x.endeIdx, art: x.art, tage: x.tage, s: x.s, spur: x.spur});
  eq(t.et, w.et, k + ': Etappen'); eq(t.pausen, w.pausen, k + ': Pausen'); eq(t.gipfel, w.gipfel, k + ': Gipfel'); eq(t.n, w.n, k + ': Punkte');
  eq([t.startIdx, t.endeIdx], [w.startIdx, w.endeIdx], k + ': Start und Ende'); eq([t.art, t.tage], [w.art, w.tage], k + ': Art und Tage'); eq(t.s, w.s, k + ': Kennzahlen'); eq(t.spur, w.spur, k + ': Spuren');
}

// (2) Sollwerte
const an = k => R.analyze(fixesVon(D.eingabe[k]));
{
  const a = an('wanderung'), s = a.summary;
  ok(a.art === 'fuss' && a.tage.length === 1 && a.etappen.length === 3 && a.pausen.length === 2, 'Wanderung: 3 Etappen, 2 Pausen');
  eq(a.pausen.map(x => Math.round(x.dauerS / 60)), [20, 35]);
  nahe(s.aufM, 1110, 140, 'Wanderung Aufstieg'); ok(s.hoechstM > 1990 && s.hoechstM < 2030, 'höchster Punkt'); ok(s.pauseS / 60 > 50 && s.bewegS < s.dauerS, 'Pausen zählen nicht zur Bewegungszeit');
  ok(s.streckeM / 1000 > 14 && s.streckeM / 1000 < 16.5, 'Strecke');
  eq(a.etappen.map(e => e.ende).slice(0, 2), ['pause', 'pause']); eq([a.etappen[0].anfang, a.etappen[2].ende], ['start', 'ziel']);
}
{ const a = an('rad'), s = a.summary; ok(a.art === 'rad' && a.etappen.length === 3 && a.pausen.length === 2, 'Rad'); nahe(s.streckeM / 1000, 62, 2.5, 'Rad Strecke'); nahe(s.aufM, 830, 100, 'Rad Aufstieg'); ok(s.vMaxKmh > 35 && s.vMaxKmh < 60 && s.mitGeschwindigkeit, 'Rad Geschwindigkeit der Uhr'); }
{ const a = an('mehrtag'), s = a.summary; ok(a.tage.length === 3 && s.tage === 3, 'Mehrtagestour: 3 Tage'); eq([...new Set(a.etappen.map(e => e.tag))].sort(), [1, 2, 3]); ok(s.aufM > 1500 && s.dauerS / 3600 < 24, 'Nächte zählen nicht zur Dauer'); }
{ const a = an('rund'); ok(a.etappen.length === 2 && a.gipfel.length >= 1 && a.pausen.length === 0, 'Rundweg: Gipfel schneidet'); ok(a.etappen[0].aufM > 500 && a.etappen[1].abM > 500, 'Auf und ab'); }
{ const a = an('hinzurueck'); ok(a.etappen.length === 2 && a.pausen.length === 0, 'Hin und zurück: Wendepunkt schneidet'); }
{ // Spuren: je Modus eine Farbe je Strecke, Länge passt zu den Punkten
  const a = an('wanderung');
  for (const m of R.MODI) { const s = R.spur(a, m); ok(s && (s.length > 0 || Object.keys(s).length > 0), 'Spur ' + m); }
}

// (3) Weg im Tagebuch
{
  const e = D.eingabe.wanderung, p = R.ausPunkte(ptsVon(e));
  eq(p.punkte, e.pts.length); eq(p.ohneZeit, 0); eq(p.ohneHoehe, 0); eq(p.fixes.length, e.pts.length);
  eq(glatt(R.analyze(p.fixes).summary), glatt(R.analyze(fixesVon(e)).summary), 'ausPunkte → analyze wie geparste Fixes');
  const pts = ptsVon(e); pts[5].skip = true; pts[7].t = null; pts[9].ele = undefined; pts[11].lat = NaN;
  const q = R.ausPunkte(pts); eq(q.fixes.length, e.pts.length - 3, 'ohne Übersprungene, ohne Zeit, ohne gültige Lage'); eq(q.ohneZeit, 1); eq(q.ohneHoehe, 1);
  ok(R.pruefe(R.ausPunkte(ptsVon(e).slice(0, 4))).ok === false, 'zu wenig Punkte');
  ok(R.pruefe(R.ausPunkte(ptsVon(e).map(x => Object.assign({}, x, {t: null})))).ok === false, 'ohne Zeit');
  ok(R.pruefe(R.ausPunkte(ptsVon(e).map(x => Object.assign({}, x, {ele: null})))).ok === false, 'ohne Höhe');
  eq(R.ausPunkte(null).fixes.length, 0);
}
{
  const T = o => Object.assign({id: 'x', sport: 'hike', dist: 5000, status: 'done'}, o);
  ok(R.istTour(T({})) === true && R.istTour(T({sport: 'bike'})) === true && R.istTour(T({sport: 'run'})) === true, 'Wandern, Rad, Laufen');
  ok(R.istTour(T({sport: 'skialpin'})) === false && R.istTour(T({sport: 'paraglide'})) === false, 'Ski und Gleitschirm haben eigene Ansichten');
  ok(R.istTour(T({status: 'planned'})) === false && R.istTour(T({dist: 0})) === false && R.istTour(null) === false, 'geplant, ohne Strecke, leer');
}
console.log('test_wander.js: ' + n + ' Prüfungen ok (' + Object.keys(D.eingabe).length + ' Touren, Vergleich mit Meine Touren 3.112.0)');
