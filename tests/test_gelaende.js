/* 2.64.3: Gelände der 3D-Ansicht – Höhenmodell: teiltransparente Pixel (Alpha < 255) ungültig und aufgefüllt, dünne Gräben/Rippen und Linien ersetzt, Stufen/Schluchten bleiben,
   Randangleich, Saum-Verdrahtung. Rechnung unter Node (js/v-gelaende-pruefung.js, GsDemNaht in js/v-gleitschirm-3d.js), künstliche Felder, kein Browser, keine Nutzerdaten.
   Aufruf: node tests/test_gelaende.js. Echte AWS-Kacheln, WebGL und Geräte prüft dieser Test nicht. */
const A = require('assert'), fs = require('fs'), vm = require('vm');
const W3 = __dirname + '/../android/app/src/main/assets/www/';
const sb = {}; sb.globalThis = sb; sb.window = sb; vm.createContext(sb);
const lade = f => vm.runInContext(fs.readFileSync(W3 + 'js/' + f, 'utf8'), sb);
lade('v-gelaende-pruefung.js');
// v-gleitschirm-3d.js braucht Browser-Umgebung beim Laden nur für Funktionsdefinitionen; fehlt etwas, die Datei trotzdem auswerten
try { lade('v-gleitschirm-3d.js'); } catch (e) { console.log('Hinweis beim Laden von v-gleitschirm-3d.js: ' + e.message); }
const D = sb.GsDemDiag, N = sb.GsDemNaht;
let n = 0;
const ok = (c, m) => { n++; A.ok(c, m); };

ok(D && N, 'GsDemDiag und GsDemNaht geladen');
let seed = 3; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 - 0.5; };
const feld = (tw, th, fn) => { const W = tw * 256, H = th * 256, h = new Float32Array(W * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) h[y * W + x] = fn(x, y); return { h, W, H }; };
const welt = (x, y) => 600 + 0.4 * (300 - y) + 8 * Math.sin(x / 37) * Math.sin(y / 50) + 0.3 * rnd();
const rgba = (h, W, H, alpha) => { const o = new Uint8ClampedArray(W * H * 4); for (let i = 0; i < W * H; i++) { const v = h[i] + 32768, r = Math.floor(v / 256), g = Math.floor(v - r * 256), b = Math.round((v - r * 256 - g) * 256); o.set([r, g, b > 255 ? 255 : b, alpha ? alpha(i % W, (i / W) | 0) : 255], i * 4); } return o; };
const maxAbw = (a, b) => { let m = 0; for (let i = 0; i < a.length; i++) m = Math.max(m, Math.abs(a[i] - b[i])); return m; };

/* ---- Alpha < 255 ist ungültig und wird aufgefüllt (Canvas speichert vormultipliziert: Alpha 128 gäbe um hunderte Meter falsche Höhen) ---- */
{
  const { h, W, H } = feld(2, 1, welt);
  const px = rgba(h, W, H, (x, y) => (x === 300 ? 128 : (x === 100 && y < 20 ? 0 : 255)));
  const st = {}, e = N.hoehen(px, W, H, st);
  ok(st.teil === 256 && st.leer === 20, 'Alpha-Statistik ' + JSON.stringify([st.teil, st.leer]));
  ok(e.filter(v => v !== v).length === 276, 'teiltransparente und leere Pixel sind NaN');
  N.fuell(e, W, H);
  ok(e.every(v => v === v), 'nach fuell keine NaN mehr');
  let m = 0; for (let y = 0; y < H; y++) m = Math.max(m, Math.abs(e[y * W + 300] - h[y * W + 300]));
  ok(m < 1.0, 'Spalte mit Alpha 128 aus den Nachbarn aufgefüllt, nicht 257 m daneben: ' + m);
  // über die Hälfte teiltransparent: Alpha gilt nicht
  const st2 = {}, e2 = N.hoehen(rgba(h, W, H, () => 254), W, H, st2);
  ok(st2.ignoriert === true && e2.filter(v => v !== v).length === 0, 'Quelle insgesamt teiltransparent: Alpha ignoriert');
  // ohne Statistikobjekt aufrufbar (so ruft makeMesh es auf)
  ok(N.hoehen(px, W, H).length === W * H, 'hoehen ohne stat');
}

/* ---- dünne Gräben und Rippen werden ersetzt; Stufe, breite Wand und Schlucht bleiben ---- */
{
  const faelle = {
    graben1: [(x, y) => welt(x, y) - (x === 300 ? 60 : 0), 1],
    graben3: [(x, y) => welt(x, y) - (x >= 300 && x < 303 ? 60 : 0), 3],
    rippe2: [(x, y) => welt(x, y) + (y >= 200 && y < 202 ? 40 : 0), 2],
    diagonal: [(x, y) => welt(x, y) - (Math.abs(x - y - 100) <= 1 ? 50 : 0), 3],
    breit4: [(x, y) => welt(x, y) - (x >= 300 && x < 304 ? 60 : 0), 0],
    stufe30: [(x, y) => welt(x, y) + (x >= 300 ? 30 : 0), 0],
    schlucht: [(x, y) => welt(x, y) - (x >= 300 && x < 330 ? 60 : 0), 0],
    sauber: [welt, 0],
  };
  for (const [k, [f, w]] of Object.entries(faelle)) {
    const { h, W, H } = feld(3, 2, f), alt = Float32Array.from(h), g = D.duenne(h, W, H, {});
    if (w) {
      ok(g.n >= 256, k + ': dünne Struktur erkannt (' + g.n + ')');
      ok(g.breite[w] === g.n, k + ': Breite ' + w);
      // danach kein Sprung mehr über 15 m zwischen Nachbarpixeln
      let mx = 0; for (let y = 0; y < H - 1; y++) for (let x = 0; x < W - 1; x++) mx = Math.max(mx, Math.abs(h[y * W + x] - h[y * W + x + 1]), Math.abs(h[y * W + x] - h[(y + 1) * W + x]));
      ok(mx < 15, k + ': nach dem Ersetzen kein Sprung über 15 m (' + mx + ')');
    } else ok(g.n === 0 && maxAbw(h, alt) === 0, k + ': unverändert (' + g.n + ')');
  }
}

/* ---- gerade Linie (Stufe über die ganze Länge, mitten in der Kachel) wird abgebaut ---- */
{
  const { h, W, H } = feld(3, 2, (x, y) => welt(x, y) + (x >= 300 ? 40 : 0));
  const vor = Math.abs(h[100 * W + 300] - h[100 * W + 299]);
  const r = D.linien(h, W, H, { T: 256 });
  ok(r.liste.length >= 1, 'Linie gefunden');
  ok(Math.abs(h[100 * W + 300] - h[100 * W + 299]) < vor / 4, 'Sprung an der Linie abgebaut');
}

/* ---- Naht an Kachelgrenzen und Randangleich ---- */
{
  const { h, W, H } = feld(2, 2, (x, y) => welt(x, y) + (x >= 256 ? 30 : 0));
  const g = N.naht(h, W, H, 2, 2, 256);
  ok(g > 20, 'Naht erkannt ' + g);
  ok(Math.abs(h[100 * W + 256] - h[100 * W + 255]) < 8, 'Naht geglättet');
  // Randangleich: Umgebungsnetz bekommt am Rand des Innenrechtecks die Höhe des Innennetzes
  const gn = 11, xs = Float32Array.from({ length: gn }, (_, i) => i * 100), ys = xs, hg = new Float32Array(gn * gn).fill(500);
  const cnt = N.randAngleich(hg, xs, ys, gn, gn, { x0: 300, y0: 300, x1: 700, y1: 700 }, () => 530, 300);
  ok(cnt > 0 && Math.abs(hg[5 * gn + 5] - 530) < 1e-3 && Math.abs(hg[0] - 500) < 1e-3, 'Randangleich: innen 530, ganz außen unverändert');
}

/* ---- Verdrahtung in der Ansicht (WebGL selbst prüft der Browser-Test gleitschirm_2510) ---- */
{
  const s = fs.readFileSync(W3 + 'js/v-gleitschirm-3d.js', 'utf8'), idx = fs.readFileSync(W3 + 'index.html', 'utf8');
  ok(/DemNaht\.hoehen\(/.test(s) && /DemNaht\.fuell\(/.test(s), 'makeMesh nutzt hoehen und fuell');
  ok(/DG\.duenne\(/.test(s) && /DG\.linien\(/.test(s), 'makeMesh nutzt duenne und linien');
  ok(/saumBauen\(\);/.test(s) && /for \(const R of saum\)/.test(s), 'Saum wird gebaut und gezeichnet');
  ok(!/cw = \(Math\.abs\(M\.x1 - M\.x0\)/.test(s), 'alter Überlappungsstreifen entfernt');
  ok(idx.indexOf('js/v-gelaende-pruefung.js') > 0 && idx.indexOf('js/v-gelaende-pruefung.js') < idx.indexOf('js/v-gleitschirm-3d.js'), 'Prüfung vor der Ansicht eingebunden');
  ok(!/gsdiag|gsgitter|diagnose\s*=/.test(s + fs.readFileSync(W3 + 'js/v-wander.js', 'utf8')), 'keine Diagnose-/Gitter-Knöpfe (bewusst nicht in Tourentagebuch)');
}
console.log('test_gelaende.js: ' + n + ' Prüfungen ok');
