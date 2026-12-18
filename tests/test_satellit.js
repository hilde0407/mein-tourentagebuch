/* 2.65.0: Satellit in Tagesübersicht (2.65.0) und Ski-Ansicht (2.66.0), wie Meine Touren 3.121.0 – Rechnung und Verdrahtung ohne Browser, ohne Netz, ohne Nutzerdaten.
   Prüft: Kachelplanung für den Satelliten (bis 256 Kacheln, Stufe bis 19, Höhenstufe + 5, Seitenzahl an das Geräte-Maximum gebunden), die unveränderte Planung für Karte und Flug,
   die Auswahl „Darstellung“ mit vier Werten, den Rückfall auf das Kartenbild und die Quellenangabe (statisch im Quelltext). Echte Kacheln, WebGL und Geräte prüft dieser Test nicht
   (Browser mit Attrappen-Kacheln: tests/test_web.py, Block wander_satellit_2650). Aufruf: node tests/test_satellit.js. */
const A = require('assert'), fs = require('fs'), vm = require('vm');
const W3 = __dirname + '/../android/app/src/main/assets/www/';
const lies = f => fs.readFileSync(W3 + 'js/' + f, 'utf8');
const sb = {}; sb.globalThis = sb; sb.window = sb; vm.createContext(sb);
vm.runInContext(lies('calc-gleitschirm.js'), sb);
const G = sb.GsRechnung; let n = 0;
const ok = (c, m) => { n++; A.ok(c, m); };
const eq = (a, b, m) => { n++; A.deepStrictEqual(JSON.parse(JSON.stringify(a)), JSON.parse(JSON.stringify(b)), m); };

ok(G && G.SAT_TEX, 'SAT_TEX vorhanden');
eq([G.KACHELN.SAT_TEX_MAX, G.KACHELN.SAT_Z, G.KACHELN.TEX_MAX, G.KACHELN.TEX_SEITE, G.KACHELN.PARALLEL], [256, 19, 144, 16, 4], 'Grenzen');
eq(G.SAT_TEX, {seite: 16, gesamt: 256, zmax: 19}, 'SAT_TEX');

// Karte und Flug bleiben unverändert (Stufe höchstens 18, Höhenstufe + 4, höchstens 144 Kacheln)
{ const t = G.texPlan({tw: 2, th: 2, zd: 14}, 4096); eq([t.zt, t.n], [16, 64], 'Karte 2 × 2: Stufe 16');
  const t1 = G.texPlan({tw: 1, th: 1, zd: 14}, 4096); eq([t1.zt, t1.n], [17, 64], 'Karte 1 × 1: Stufe 17 (144 Kacheln)'); }
// Satellit: feiner bei gleicher Höhenplanung, nie mehr als 256 Kacheln und nie mehr als 16 je Seite
{ const s = G.texPlan({tw: 2, th: 2, zd: 14}, 4096, G.SAT_TEX); eq([s.zt, s.ttw, s.tth, s.n], [17, 16, 16, 256], 'Satellit 2 × 2: Stufe 17, 256 Kacheln');
  const s1 = G.texPlan({tw: 1, th: 1, zd: 14}, 4096, G.SAT_TEX); eq([s1.zt, s1.n], [18, 256], 'Satellit 1 × 1 bei Stufe 14: Stufe 18');
  const s15 = G.texPlan({tw: 1, th: 1, zd: 15}, 4096, G.SAT_TEX); eq([s15.zt, s15.n], [19, 256], 'Satellit 1 × 1 bei Stufe 15: Stufe 19 (Höhenstufe + 4, mehr gäbe 32 je Seite)');
  const s13 = G.texPlan({tw: 1, th: 1, zd: 13}, 4096, G.SAT_TEX); ok(s13.zt === 17 && s13.n === 256, 'Satellit 1 × 1 bei Stufe 13: ' + s13.zt);
  const sg = G.texPlan({tw: 3, th: 2, zd: 12}, 4096, G.SAT_TEX); ok(sg.ttw <= 16 && sg.tth <= 16 && sg.n <= 256 && sg.zt >= 14, 'große Tour: ' + JSON.stringify(sg)); }
// Geräte-Maximum (MAX_TEXTURE_SIZE) begrenzt die Seitenzahl: 2048 px = 8 Kacheln, 4096 = 16, darüber nie mehr als 16 (Browser kappt maxTex auf 4096)
for (const [mt, seite] of [[2048, 8], [4096, 16], [8192, 32]]) {
  const s = G.texPlan({tw: 1, th: 1, zd: 14}, Math.min(mt, 4096), G.SAT_TEX);
  ok(s.ttw <= seite && s.tth <= seite && s.ttw <= 16, 'maxTex ' + mt + ': ' + s.ttw + ' Kacheln je Seite');
}
// kleine Pixelzahl des Geräts: sinnvolle Untergrenze
ok(G.texPlan({tw: 1, th: 1, zd: 14}, 0, G.SAT_TEX).ttw <= 8, 'ohne Angabe 2048 px');
// Umgebung bleibt grob (höchstens 64 Kacheln, 8 je Seite, Stufe 18)
{ const a = G.texPlan({tw: 2, th: 2, zd: 13}, 4096, G.AUSSEN_TEX); ok(a.n <= 64 && a.ttw <= 8 && a.zt <= 18, 'Umgebung ' + JSON.stringify(a)); }
// Stufe höchstens 19, nie unter die Höhenstufe
for (let zd = 6; zd <= 14; zd++) for (const tw of [1, 2, 3, 4]) { const s = G.texPlan({tw, th: tw, zd}, 4096, G.SAT_TEX); ok(s.zt <= 19 && s.zt >= zd && s.n <= 256 && s.ttw <= 16, 'Plan ' + zd + '/' + tw); }

// ---- Verdrahtung (statisch) ----
const w = lies('v-wander.js'), t = lies('v-gleitschirm-3d.js');
const looks = (w.match(/const WA_LOOKS = \[([\s\S]*?)\];/) || [])[1] || '';
eq([...looks.matchAll(/\["(\w+)", "([^"]+)"\]/g)].map(m => m[1] + ':' + m[2]), ['sommer:Sommer', 'schnee:Winter', 'karte:Kartenbild', 'sat:Satellit'], 'Darstellung: vier Werte in fester Reihenfolge');
ok(/waLook"\)[\s\S]{0,200}WA_LOOKS\.some/.test(w), 'gespeicherte Wahl wird gegen WA_LOOKS geprüft');
ok(t.includes('attr: "© Esri, Maxar, Earthstar"') && t.includes('" · Höhen: AWS Terrain Tiles"'), 'Quellenangabe Satellit');
ok(w.includes('Das Satellitenbild ist nicht erreichbar. Es gilt das Kartenbild.') && w.includes("onStyleFail") && w.includes("satZurueck"), 'Rückfall und Meldung');
ok(/Q\.look = 'karte'/.test(w) && !/Q\.look = 'karte'[^\n]*waLsSet/.test(w), 'Rückfall ändert die gespeicherte Wahl nicht');
ok(/l !== "sat"\)\) return;/.test(t) && /BD\.look === "sat"/.test(t), 'setLook und Anfangslook kennen sat');
ok(!/lookW === "sat"[^\n]*\? *\(/.test(t) && /schnee = lookW === "schnee" \|\| lookW === "sommer"/.test(t), 'kein Sommer- oder Schnee-Shading im Satellitenlook');
ok(/opt === undefined && bd && st === "sat"/.test(t) && /r\.zt > 18/.test(t), 'hohe Auflösung nur für Satellit am Boden, Rückfall auf Stufe 18');
ok(/fliegt: new Map\(\)/.test(t), 'dieselbe Kachel nie doppelt kurz nacheinander geholt');
// Ski-Ansicht bleibt bei Schnee / Kartenbild
const sk = lies('v-ski.js');
eq([...(sk.match(/<select id="skilook">([\s\S]*?)<\/select>/) || [])[1].matchAll(/value="(\w+)">([^<]+)</g)].map(m => m[1] + ':' + m[2]), ['schnee:Schnee', 'karte:Kartenbild', 'sat:Satellit'], 'Ski: Darstellung mit drei Werten');
ok(/v === 'karte' \|\| v === 'sat' \? v : 'schnee'/.test(sk) && /style: Z\.look\(\) === 'sat' \? 'sat' : 'map'/.test(sk) && /style: sat0 \? 'sat' : 'map'/.test(sk), 'Ski: sat als gespeicherte Wahl und als Kartenstil');
ok(sk.includes('Das Satellitenbild ist nicht erreichbar. Es gilt das Kartenbild.') && sk.includes('onStyleFail') && sk.includes('satZurueck') && /setStyle\(Z\.look\(\) === 'sat'/.test(sk), 'Ski: Rückfall, Meldung, Kartenstil folgt dem Look');
ok(!/Z\.merke\('skiLook', 'karte'\)/.test(sk) && !/satZurueck[^\n]*merke/.test(sk), 'Ski: Rückfall ändert die gespeicherte Wahl nicht');
ok(/g\.attribution\(\)/.test(lies('v-ski-export.js')), 'Bildexport nimmt die Quelle der Bühne (Esri bei Satellit)');
// Handbuch und Leitfaden
const hb = fs.readFileSync(__dirname + '/../docs/HANDBUCH.md', 'utf8'), lf = fs.readFileSync(__dirname + '/../docs/LEITFADEN-BEGRIFFE.md', 'utf8');
ok(/\*\*Satellit\*\*[^\n]*© Esri, Maxar, Earthstar/.test(hb), 'Handbuch nennt Satellit und die Quelle'); ok(/Satellit in Tagesübersicht und Ski \(ab 2\.65\.0, Ski ab 2\.66\.0\)/.test(lf) && /Ski-Ansicht hat \*\*drei\*\* Werte/.test(lf), 'Leitfaden-Regel');
ok(/Ski alpin[^\n]*\*\*Satellit\*\*/.test(hb), 'Handbuch Ski-Kapitel nennt Satellit');
console.log('test_satellit.js: ' + n + ' Prüfungen OK');
