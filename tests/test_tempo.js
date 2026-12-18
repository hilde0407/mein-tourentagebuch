/* 2.69.0: Tempo-Warnung bei der Aufzeichnung – Teil Oberfläche/Rechnung (js/calc-trackfahrt.js: dauertempo, endeFahrt) und Abgleich mit der Hülle (TempoWache.java).
   Die Erkennung selbst (Wanderung + Autofahrt, Stau, einmal je Fahrt, später, Schalter) prüft tests/android/TempoWacheCheck.java mit javac.
   Hier: (1) Grenzen je Sportart wie in Java (Listen und Werte gleich), (2) Vorschlag „Fahrt am Ende abschneiden“ auf künstlichen Touren (Wanderung + Autofahrt + Parkplatz,
   Stau, Bus unter 2 Minuten, Rad ausgenommen, Fahrt in der Mitte, Wanderung danach), (3) Quelltext-Prüfung der Verdrahtung. Aufruf: node tests/test_tempo.js */
const A = require('assert'), fs = require('fs');
const W = __dirname + '/../android/app/src/main/assets/www/js/', D = __dirname + '/../android/app/src/main/java/de/tourentagebuch/app/';
const T = require(W + 'calc-trackfahrt.js'), Geo = require(W + 'geo.js');
let n = 0;
const ok = (c, m) => { n++; A.ok(c, m); };
const dist = Geo.dist;

/* (1) Grenzen wie in Java */
const J = fs.readFileSync(D + 'TempoWache.java', 'utf8');
const jf = J.match(/FUSS = "([^"]+)"/)[1], jl = J.match(/LAUF = "([^"]+)"/)[1];
ok(jf === T.FUSS && jl === T.LAUF, 'Sportartenlisten in Java und JS gleich');
ok(+J.match(/FUSS_KMH = (\d+)/)[1] === T.FUSS_KMH && +J.match(/LAUF_KMH = (\d+)/)[1] === T.LAUF_KMH, 'Grenzwerte gleich');
['hike', 'walk', 'mountaineering', 'climbing', 'nordicwalking', 'snowshoe'].forEach(s => ok(T.dauertempo(s) === 12, s));
['run', 'trailrun'].forEach(s => ok(T.dauertempo(s) === 25, s));
['bike', 'racebike', 'mtb', 'gravel', 'ebike', 'emtb', 'bikepacking', 'skialpin', 'skitour', 'nordic', 'snowboard', 'ski', 'kayak', 'rowing', 'dragonboat', 'rafting', 'boat', 'skateboard', 'inline', 'horse', 'paraglide', 'other', 'xyz', undefined]
  .forEach(s => ok(T.dauertempo(s) === 0, 'ausgenommen ' + s));
/* alle Sportarten des Katalogs sind entweder Fuß/Lauf oder ausgenommen (kein Schlüssel vergessen) */
const kat = [...fs.readFileSync(W + 'parse.js', 'utf8').matchAll(/^\s*\['(?:fuss|rad|winter|wasser|sonst)', '(\w+)'/gm)].map(m => m[1]);
ok(kat.length >= 29, 'Katalog gelesen: ' + kat.length);
ok(kat.filter(s => T.dauertempo(s)).sort().join() === (T.FUSS + ',' + T.LAUF).split(',').sort().join(), 'nur Fuß- und Laufarten haben eine Grenze');

/* (2) Vorschlag Fahrt am Ende */
const T0 = Date.UTC(2026, 6, 5, 6, 0, 0);
/** Segmente: [Sekunden, km/h]; Takt 5 s; Breitengrad fest, Länge wächst. */
function spur(teile) {
  let t = T0, lon = 10; const pts = [{ lat: 46.5, lon, t, ele: 1000 }];
  teile.forEach(([sek, kmh]) => { for (let s = 0; s < sek; s += 5) { t += 5000; lon += kmh / 3.6 * 5 / 76500; pts.push({ lat: 46.5, lon, t, ele: 1000 }); } });
  return pts;
}
const wand = [3600, 4.5];
let p = spur([wand, [900, 50], [60, 0]]);
let e = T.endeFahrt(p, 'hike', dist);
ok(e && e.s >= 900 && e.m > 11000 && e.avg > 40 && e.avg < 60, 'Wanderung + Autofahrt + Parkplatz: ' + JSON.stringify(e));
ok(e && e.from === 720 && e.to >= 900 && p.length - 1 - e.to <= 13, 'Lauf beginnt am Ende der Wanderung: ' + (e && e.from));
const k = T.anwenden(p, [{ from: e.from, to: e.to }], new Set([0]), ['end']);
ok(k.pts.length === e.from + 1 && k.luecken === 0, 'Anwenden kürzt auf den Wanderweg');
/* Stau: 50 – Stau 2 min mit 5 km/h – 50 */
p = spur([wand, [400, 50], [150, 5], [400, 60], [30, 0]]);
e = T.endeFahrt(p, 'hike', dist);
ok(e && e.m > 8000 && e.from <= 722, 'Stau in der Fahrt wird zusammengefasst: ' + JSON.stringify(e && { from: e.from, m: Math.round(e.m) }));
/* 2.69.1: Regel wie in „GPS-Track korrigieren“ (Ende: >= 800 m und >= 90 s, Ø >= 1,7 x 12 = 20,4 km/h, >= 8 Punkte) */
ok(T.endeFahrt(spur([wand, [60, 40], [20, 0]]), 'hike', dist) === null, 'Bus 60 s (667 m): nichts');
ok(T.endeFahrt(spur([wand, [100, 40], [20, 0]]), 'hike', dist) !== null, 'Bus 100 s (1100 m) am Ende: Fahrt');
ok(T.endeFahrt(spur([wand, [600, 18], [20, 0]]), 'hike', dist) === null, 'Laufschritt 18 km/h über 10 min: keine Fahrt');
ok(T.endeFahrt(spur([wand, [600, 20], [20, 0]]), 'hike', dist) === null, '20 km/h (unter 20,4): keine Fahrt');
ok(T.endeFahrt(spur([wand, [600, 22], [20, 0]]), 'hike', dist) !== null, '22 km/h über 10 min: Fahrt');
ok(T.endeFahrt(spur([[1800, 11], [600, 40], [30, 0]]), 'run', dist) === null, 'Laufen 40 km/h (unter 42,5): keine Fahrt');
/* Rad und andere: ausgenommen */
['bike', 'ebike', 'skitour', 'paraglide', 'other'].forEach(s => ok(T.endeFahrt(spur([wand, [900, 50], [60, 0]]), s, dist) === null, 'ausgenommen ' + s));
/* Fahrt in der Mitte, danach wieder zu Fuß: kein Ende */
ok(T.endeFahrt(spur([wand, [900, 50], [1800, 4.5]]), 'hike', dist) === null, 'Fahrt in der Mitte: kein Vorschlag für das Ende');
/* nach der Fahrt noch lange gegangen (über 300 m): kein Ende */
ok(T.endeFahrt(spur([wand, [900, 50], [300, 4.5]]), 'hike', dist) === null, 'nach der Fahrt weiter zu Fuß: nichts');
/* zügiges Wandern/Abstieg 13 km/h kurz: unter 2 min nichts; reine Wanderung nichts */
ok(T.endeFahrt(spur([[3600, 4.5]]), 'hike', dist) === null, 'nur Wandern');
ok(T.endeFahrt(spur([wand, [90, 14]]), 'hike', dist) === null, 'kurz zügig: nichts');
/* ohne Zeitstempel / zu wenige Punkte */
ok(T.endeFahrt(spur([wand, [900, 50]]).map(q => Object.assign({}, q, { t: null })), 'hike', dist) === null, 'ohne Zeit');
ok(T.endeFahrt(spur([[20, 4]]), 'hike', dist) === null, 'zu kurz');
/* Lauf: 20 km/h Tempoläufer nichts, Auto ja */
ok(T.endeFahrt(spur([[1800, 11], [600, 20], [30, 0]]), 'run', dist) === null, 'Laufen 20 km/h nichts');
ok(!!T.endeFahrt(spur([[1800, 11], [600, 50], [30, 0]]), 'run', dist), 'Laufen + Auto');
/* bereits ausgeschlossen (skip): kein neuer Vorschlag */
p = spur([wand, [900, 50], [60, 0]]).map((q, i) => i >= 720 ? Object.assign({}, q, { skip: true }) : q);
ok(T.endeFahrt(p, 'hike', dist) === null, 'schon ausgeschlossene Fahrt: kein Vorschlag');

/* (3) Verdrahtung im Quelltext */
const R = fs.readFileSync(D + 'Recorder.java', 'utf8'), S = fs.readFileSync(D + 'RecorderService.java', 'utf8'), M = fs.readFileSync(D + 'MainActivity.java', 'utf8');
const V = fs.readFileSync(W + 'v-record.js', 'utf8'), TO = fs.readFileSync(W + 'v-tours.js', 'utf8'), I = fs.readFileSync(W + 'v-import.js', 'utf8'), X = fs.readFileSync(W + 'ui.js', 'utf8');
ok(/tempo\.fix\(/.test(R) && /tempo_ask/.test(R) && /tempoEin\(/.test(R) && /tempoAntwort\(/.test(R), 'Recorder speist und meldet die Wache');
ok(!/^import android/m.test(J), 'TempoWache ohne Android-Importe');
ok(!/Handler|Timer|AlarmManager|requestLocationUpdates|WakeLock/.test(J), 'TempoWache ohne eigene Takte oder Abfragen');
ok(/ACT_TEMPO_ENDE/.test(S) && /ACT_TEMPO_WEITER/.test(S) && /ACT_TEMPO_SPAETER/.test(S) && /tempoNeu\(\)/.test(S), 'Dienst: drei Aktionen und neue Frage');
ok(/setTempoAsk/.test(M) && /tempoAnswer/.test(M), 'Brücke: Schalter und Antwort');
ok(/recTempo/.test(V) && /tempo_ask/.test(V) && /tempoAnswer/.test(V) && /Du bewegst dich schnell/.test(V), 'App: Frage aus dem Zustand der Hülle');
ok(/recTempo/.test(I) && /Bei schneller Fahrt fragen/.test(I), 'Einstellung „Bei schneller Fahrt fragen“');
ok(/endeFahrt/.test(TO) && /Fahrt am Ende abschneiden/.test(TO), 'Tourseite: Vorschlag');
console.log('test_tempo: ' + n + ' Prüfungen ok');
