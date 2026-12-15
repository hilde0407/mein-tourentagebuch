/* 2.57.0: Rechnung des Gerätechecks (js/calc-geraetecheck.js, wie Meine Touren 3.112.0 plus Zeile „Android“) ohne Oberfläche: Bildrate (bildStat), Bewertung je Zeile und gesamt (Ampel), Browser/WebView,
   Android-Angaben aus der Brücke, Fehlertexte ohne Adressen, Bericht zum Kopieren ohne persönliche Daten. Aufruf: node tests/test_geraetecheck.js. */
const A = require('assert');
const G = require(__dirname + '/../android/app/src/main/assets/www/js/calc-geraetecheck.js');
let n = 0;
const ok = (c, m) => { n++; A.ok(c, m); };
const eq = (a, b, m) => { n++; A.deepStrictEqual(a, b, m); };
const zeile = (e, k) => e.zeilen.find(z => z.k === k);

// Bildrate
eq(G.bildStat([16, 16, 16]), null, 'zu wenig Bilder');
const flott = Array.from({length: 90}, () => 16.7), s1 = G.bildStat([40, 50, 60].concat(flott));
ok(s1 && s1.n === 90 && Math.abs(s1.medianFps - 59.9) < 0.3, 'die ersten drei Bilder zählen nicht: ' + JSON.stringify(s1));
ok(G.bildStat([1, 1, 1].concat(flott, [2500, 4000])).n === 90, 'Ausreißer über 1 s (Tabwechsel) zählen nicht');
eq(G.perzentil([], 0.5), null);
eq(G.median([1, 2, 3, 4]), 2.5);

// Ampel je Zeile
const gut = {webgl: {version: 2, derivatives: true, maxTex: 16384, renderer: 'Adreno (TM) 740', anbieter: 'Qualcomm'}, fps: G.bildStat([1, 1, 1].concat(flott)), geraet: {speicherGB: 8, kerne: 8, breite: 1080, hoehe: 2400, dpr: 2.6},
  fehler: {anzahl: 0, abgelehnt: 0, ressource: 0, appZeilen: 0}, browser: {ua: 'Mozilla/5.0 (Linux; Android 15; Pixel 8; wv) Chrome/126.0.0.0 Mobile Safari/537.36', webview: '126.0.6478.122'}, online: true,
  android: {device: 'Google Pixel 8', android: '15 (API 35)', webview: 'com.google.android.webview 126.0.6478.122', textZoom: 100, fontScale: 1}, speicher: {quota: 50e9, belegt: 1e9}};
const g0 = G.bewerte(gut);
eq(g0.gesamt, 'gruen', JSON.stringify(g0.zeilen.filter(z => z.s !== 'gruen')));
eq(g0.zeilen.map(z => z.k), ['webgl', 'fps', 'geraet', 'fehler', 'browser', 'netz', 'android', 'speicher']);
const mit = o => G.bewerte(Object.assign({}, gut, o));
eq(zeile(mit({webgl: null}), 'webgl').s, 'rot'); eq(mit({webgl: null}).gesamt, 'rot');
eq(zeile(mit({webgl: {version: 1, derivatives: false, maxTex: 8192}}), 'webgl').s, 'gelb');
eq(zeile(mit({webgl: {version: 2, derivatives: true, maxTex: 1024}}), 'webgl').s, 'rot', 'Textur unter 2048');
eq(zeile(mit({webgl: Object.assign({}, gut.webgl, {renderer: 'Google SwiftShader'})}), 'webgl').s, 'gelb', 'Software-Grafik');
const langsam = n_ => G.bildStat([1, 1, 1].concat(Array.from({length: 60}, () => n_)));
eq(zeile(mit({fps: langsam(35)}), 'fps').s, 'gelb'); eq(zeile(mit({fps: langsam(80)}), 'fps').s, 'rot'); eq(zeile(mit({fps: null}), 'fps').s, 'grau'); eq(zeile(mit({fps: gut.fps, ungueltig: true}), 'fps').s, 'grau');
eq(zeile(mit({geraet: {speicherGB: 1, kerne: 8}}), 'geraet').s, 'rot'); eq(zeile(mit({geraet: {speicherGB: 2, kerne: 8}}), 'geraet').s, 'gelb'); eq(zeile(mit({geraet: {speicherGB: 8, kerne: 2}}), 'geraet').s, 'gelb');
eq(zeile(mit({fehler: {anzahl: 1, abgelehnt: 0, ressource: 0, appZeilen: 0}}), 'fehler').s, 'gelb'); eq(zeile(mit({fehler: {anzahl: 3, abgelehnt: 3, ressource: 0, appZeilen: 0}}), 'fehler').s, 'rot');
eq(zeile(mit({fehler: {anzahl: 0, abgelehnt: 0, ressource: 0, appZeilen: 2}}), 'fehler').s, 'gelb', 'Fehlerzeilen im Protokoll');
eq(zeile(mit({online: false}), 'netz').s, 'gelb'); eq(zeile(mit({online: true}), 'netz').wert, 'online');
eq(zeile(mit({speicher: {quota: 1e9, belegt: 0.97e9}}), 'speicher').s, 'rot'); eq(zeile(mit({speicher: null}), 'speicher').s, 'grau');
eq(G.bewerte({}).zeilen.length, 8, 'leere Eingabe: keine Ausnahme'); eq(G.bewerte(null).gesamt, 'rot');

// Browser und WebView
eq(G.webviewAusInfo('com.google.android.webview 120.0.6099.144').major, 120); eq(G.webviewAusInfo('unbekannt'), null); eq(G.webviewAusInfo(null), null);
eq(zeile(mit({browser: {ua: '', webview: '126.0.6478.122'}}), 'browser').wert, 'WebView (Chromium) 126', 'die WebView-Version aus der Brücke hat Vorrang');
eq(zeile(mit({browser: {ua: 'Mozilla/5.0 (Linux; Android 9; X) Chrome/80.0.1 Mobile Safari/537.36'}}), 'browser').s, 'rot', 'alte Version');
eq(G.browserAusUa('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1').name, 'Safari');
eq(G.browserAusUa('').name, 'unbekannt');
eq(G.handyAusUa('Mozilla/5.0 (Linux; Android 14; SM-S911B Build/UP1A) AppleWebKit').slice(0, 11), 'SM-S911B (A'); eq(G.handyAusUa('Windows NT 10'), 'Windows-Computer');

// Android-Zeile
const an = a => zeile(mit({android: a}), 'android');
eq(an(null).s, 'grau'); eq(an({}).wert, 'nicht in der App');
const a1 = an({device: 'Google Pixel 8', android: '15 (API 35)', webview: 'com.google.android.webview 126.0.6478.122', textZoom: 130, fontScale: 1.3});
ok(a1.s === 'gruen' && /Pixel 8/.test(a1.wert) && /Android 15/.test(a1.wert) && /WebView 126/.test(a1.wert) && /Schrift 130 %/.test(a1.wert), a1.wert);
eq(an({device: 'X', textZoom: 200}).s, 'gelb', 'sehr große Schrift'); ok(/Schrift 120 %/.test(an({device: 'X', fontScale: 1.2}).wert), 'Schriftfaktor ohne textZoom');
ok(an({device: 'x'.repeat(200)}).wert.length < 80, 'lange Namen werden gekürzt');

// Bericht ohne persönliche Daten
const erg = G.bewerte(Object.assign({}, gut, {fehler: {anzahl: 2, abgelehnt: 0, ressource: 1, appZeilen: 1}}));
const b = G.bericht(erg, {version: '2.57.0', handy: 'Google Pixel 8', zeit: new Date(Date.UTC(2026, 11, 15, 9, 5)), fehlerTexte: ['TypeError bei https://mein-nas.example.org:8443/api/tour/1?token=GEHEIM', 'Fehler von volker@example.org', '', 'x'.repeat(500)]});
ok(b.startsWith('Gerätecheck Mein Tourentagebuch\nApp: 2.57.0\nHandy: Google Pixel 8\nZeit: 2026-12-15 09:05 UTC'), b.slice(0, 120));
ok(/Gesamt: Eingeschränkt \(gelb\)/.test(b) || /Gesamt: /.test(b), 'Gesamtzeile');
for (const geheim of ['mein-nas', 'example.org', 'GEHEIM', 'volker', '8443', 'token']) ok(!b.toLowerCase().includes(geheim.toLowerCase()), 'im Bericht: ' + geheim);
ok(b.includes('Letzte Fehler:') && b.split('\n').filter(l => l.startsWith('- ')).length === 3, 'drei brauchbare Fehlertexte, leere weg');
ok(b.split('\n').every(l => l.length < 400), 'Zeilen bleiben kurz');
eq(G.kuerzeFehler('Fehler https://a.b/c/d.js?x=1#y'), 'Fehler d.js'); eq(G.kuerzeFehler(null), ''); ok(G.kuerzeFehler('a  b\n c') === 'a b c');
ok(!/[A-Za-z]:\\|\/home\/|\/storage\//.test(b), 'keine Pfade');
ok(G.bericht(erg).includes('App: unbekannt'), 'ohne Kontext keine Ausnahme');
console.log('test_geraetecheck.js: ' + n + ' Prüfungen ok');
