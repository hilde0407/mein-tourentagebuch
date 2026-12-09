'use strict';
/* Wanderführer: Vorschläge („Drei Touren für Samstag“, 2.50.0), Rechenlogik ohne Oberfläche – gleiche Gewichte, gleiche Erkennung der Hinweise auf die Jahreszeit und gleiche Ziehung wie in
   Meine Touren 3.104.0 (app/wf_vorschlag.py), damit beide Apps bei gleichen Eingaben und gleichem Seed dieselben Buchtouren vorschlagen (geprüft mit Werten, die Meine Touren selbst gerechnet hat:
   tests/data/mt-3.104.0-erwartet.json, erzeugt mit tests/data/mt-3.104.0-erzeugen.py). Leitfaden Regel „Vorschläge und Beschreibung im PDF“. Reine Berechnung, ändert nie Daten.

   Aus allen Buchtouren, die noch NICHT gewandert sind (keine eigene Tour folgt ihr, und sie gehört zu keiner vorhandenen Tour eines eigenen Wanderführers), wählt die App bis zu drei aus. Jede Buchtour
   bekommt ein Gewicht; gezogen wird gewichtet ohne Zurücklegen mit dem Zufallsgenerator von Python (Mersenne Twister, `random.Random(seed)`, hier nachgebaut), den der Seed festlegt:
   - Entfernung: Luftlinie vom Ausgangsort zum Startpunkt der Buchtour, Gewicht 1 / (1 + (km / 25)²); ohne Ausgangsort zählt sie nicht, ohne Startpunkt gilt 0,05.
   - Strecke: Obergrenze (leer oder 0 = beliebig); Buchtouren ohne bekannte Strecke fallen dann heraus. Das ist ein Filter. Sportart: Filter (leer = alle); Buchtouren sind Wanderungen,
     nur die eines eigenen Wanderführers tragen die Sportart ihrer Auswahl.
   - Jahreszeit aus dem Monat (Dez–Feb Winter, Mär–Mai Frühling, Jun–Aug Sommer, Sep–Nov Herbst). Ein Hinweis im Beschreibungstext („nur im Sommer“, „im Winter gesperrt“, „nur von Mai bis Oktober“)
     kommt mit Wortlaut aus dem Buch in die Antwort und wertet die Buchtour auf 0,3 ab, wenn er nicht zum Monat passt; er schließt NIE aus.
   - Eigene Bewertung der Buchtour (nur die eigenen Felder, denn mit Tour wäre sie gewandert): Sterne 0 → 1,0 · 1 → 0,4 · 2 → 0,7 · 3 → 1,0 · 4 → 1,7 · 5 → 2,4.
   Läuft im Browser (globales `FuehrerVorschlag`) und in Node. */
(function (root) {
  const node = typeof module !== 'undefined' && module.exports;
  const FT = node ? require('./calc-fuehrer-text.js') : root.FuehrerText;
  const FM = () => (node ? require('./calc-fuehrer-meine.js') : root.FuehrerMeine);      // erst beim Aufruf geholt (im Browser lädt die Datei eventuell später)

  const MAX_ANZAHL = 3;
  const ENTFERNUNG_HALB = 25.0;                 // km: bei dieser Entfernung halbiert sich das Gewicht
  const OHNE_START = 0.05;                      // Gewicht einer Buchtour ohne Startpunkt, wenn es einen Ausgangsort gibt
  const STERNE_GEWICHT = { 0: 1.0, 1: 0.4, 2: 0.7, 3: 1.0, 4: 1.7, 5: 2.4 };
  const SAISON_ABWERTUNG = 0.3;
  const KM_MAX = 1000;
  const STRECKEN = [0, 10, 15, 20];             // Auswahl „Strecke“ (0 = beliebig)

  /* ---------- Jahreszeit und Hinweise im Text ---------- */
  const JAHRESZEIT = { winter: [12, 1, 2, 3], fruehling: [3, 4, 5], sommer: [6, 7, 8, 9], herbst: [9, 10, 11] };      // wie in Meine Touren: „nur im Sommer“ gilt von Juni bis September usw.
  const NAME = { winter: 'winter', sommer: 'sommer', fruhling: 'fruehling', fruhjahr: 'fruehling', herbst: 'herbst' };
  const MONATE = { januar: 1, februar: 2, marz: 3, maerz: 3, april: 4, mai: 5, juni: 6, juli: 7, august: 8, september: 9, oktober: 10, november: 11, dezember: 12 };
  const ZEIT = '(winter|sommer|fr[uü]hling|fr[uü]hjahr|herbst)';
  const MON = '(januar|februar|m[aä]rz|april|mai|juni|juli|august|september|oktober|november|dezember)';
  const WORT0 = '(?<![\\p{L}\\p{N}_])', WORT1 = '(?![\\p{L}\\p{N}_])';      // Wortgrenze wie `\b` in Python (Unicode); `\b` in JavaScript kennt nur ASCII
  const W = '[\\p{L}\\p{N}_]';
  const RX_NUR = new RegExp(WORT0 + 'nur\\s+(?:im|in\\s+der|zur|während\\s+des|waehrend\\s+des)\\s+' + ZEIT + '(?:halbjahr)?' + WORT1, 'iu');
  const RX_GESPERRT = new RegExp(WORT0 + '(?:im|bei|ab)\\s+' + ZEIT + '\\s+(?:ist\\s+' + W + '+\\s+)?(?:gesperrt|geschlossen|nicht\\s+(?:begehbar|passierbar|zu\\s+empfehlen|ratsam)|lawinengef[äa]hrdet)', 'iu');
  const RX_MONATE = new RegExp(WORT0 + 'nur\\s+(?:von\\s+|zwischen\\s+)?' + MON + '\\s+(?:bis|und|–|-)\\s+' + MON + WORT1, 'iu');
  const normal = s => FT.normal(s);
  const eng = s => String(s).split(/\s+/).filter(Boolean).join(' ');

  /** Jahreszeit eines Monats (1–12): winter (Dez–Feb), fruehling (Mär–Mai), sommer (Jun–Aug), herbst (Sep–Nov). */
  const jahreszeit = m => (m === 12 || m === 1 || m === 2 ? 'winter' : m >= 3 && m <= 5 ? 'fruehling' : m >= 6 && m <= 8 ? 'sommer' : 'herbst');

  /** Hinweis aus der Beschreibung auf eine Jahreszeit („nur im Sommer“, „im Winter gesperrt“, „nur von Mai bis Oktober“): { text: Wortlaut, passt: Bool } oder null.
      „passt“ = der Monat liegt in der genannten Zeit (bei „gesperrt“: nicht in ihr). Nur eine Anzeige und eine Abwertung, nie ein Ausschluss. */
  function saisonHinweis(text, monat) {
    const t = String(text == null ? '' : text);
    let m = RX_NUR.exec(t);
    if (m) { const z = NAME[normal(m[1])]; if (z) return { text: eng(m[0]), passt: JAHRESZEIT[z].includes(monat) }; }
    m = RX_GESPERRT.exec(t);
    if (m) { const z = NAME[normal(m[1])]; if (z) return { text: eng(m[0]), passt: !JAHRESZEIT[z].includes(monat) }; }
    m = RX_MONATE.exec(t);
    if (m) {
      const a = MONATE[normal(m[1])], b = MONATE[normal(m[2])];
      if (a && b) {
        const rng = []; if (a <= b) for (let i = a; i <= b; i++) rng.push(i); else { for (let i = a; i <= 12; i++) rng.push(i); for (let i = 1; i <= b; i++) rng.push(i); }
        return { text: eng(m[0]), passt: rng.includes(monat) };
      }
    }
    return null;
  }

  /** Luftlinie in km. */
  function hav(la1, lo1, la2, lo2) {
    const r = Math.PI / 180, h = Math.sin((la2 - la1) * r / 2) ** 2 + Math.cos(la1 * r) * Math.cos(la2 * r) * Math.sin((lo2 - lo1) * r / 2) ** 2;
    return 12742.0 * Math.asin(Math.min(1.0, Math.sqrt(h)));
  }

  /** Gewicht einer Kandidatin: { d: Entfernung in km oder null, ort: Bool, ms: Sterne, hinweis }. */
  function gewicht(c) {
    let g = STERNE_GEWICHT[parseInt(c.ms || 0, 10)];
    if (g === undefined) g = 1.0;
    if (c.ort) g *= c.d != null ? 1.0 / (1.0 + (c.d / ENTFERNUNG_HALB) ** 2) : OHNE_START;
    if (c.hinweis && !c.hinweis.passt) g *= SAISON_ABWERTUNG;
    return g;
  }

  /* ---------- Zufall wie Python: Mersenne Twister (MT19937), Seed wie `random.Random(int)`, `random()` mit 53 Bit ---------- */
  function Zufall(seed) {
    const mt = new Uint32Array(624); let idx = 624;
    let s = BigInt(Math.trunc(Number(seed) || 0)); if (s < 0n) s = -s;
    const key = []; do { key.push(Number(s & 0xffffffffn)); s >>= 32n; } while (s > 0n);
    mt[0] = 19650218; for (let i = 1; i < 624; i++) mt[i] = (Math.imul(1812433253, mt[i - 1] ^ (mt[i - 1] >>> 30)) + i) >>> 0;
    let i = 1, j = 0;
    for (let k = Math.max(624, key.length); k > 0; k--) {
      mt[i] = ((mt[i] ^ Math.imul(mt[i - 1] ^ (mt[i - 1] >>> 30), 1664525)) + key[j] + j) >>> 0; i++; j++;
      if (i >= 624) { mt[0] = mt[623]; i = 1; } if (j >= key.length) j = 0;
    }
    for (let k = 623; k > 0; k--) {
      mt[i] = ((mt[i] ^ Math.imul(mt[i - 1] ^ (mt[i - 1] >>> 30), 1566083941)) - i) >>> 0; i++;
      if (i >= 624) { mt[0] = mt[623]; i = 1; }
    }
    mt[0] = 0x80000000;
    const next = () => {
      if (idx >= 624) {
        for (let k = 0; k < 624; k++) { const y = (mt[k] & 0x80000000) | (mt[(k + 1) % 624] & 0x7fffffff); mt[k] = mt[(k + 397) % 624] ^ (y >>> 1) ^ (y & 1 ? 0x9908b0df : 0); }
        idx = 0;
      }
      let y = mt[idx++]; y ^= y >>> 11; y ^= (y << 7) & 0x9d2c5680; y ^= (y << 15) & 0xefc60000; y ^= y >>> 18; return y >>> 0;
    };
    return { random: () => { const a = next() >>> 5, b = next() >>> 6; return (a * 67108864 + b) / 9007199254740992; } };
  }

  const vgl = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
  const ordnung = c => (c.o != null ? c.o : c.id);      // Reihenfolge der Kandidaten: ihre Stelle in den Büchern (in Meine Touren die Kennung)
  /** Bis zu n Kandidaten gewichtet ohne Zurücklegen ziehen (deterministisch bei gleichem Seed). Schon gezeigte (`ausser`) kommen nur dran, wenn sonst weniger als n übrig sind.
      Ergebnis nach Entfernung sortiert (ohne Entfernung nach Titel). */
  function waehle(cands, n, seed, ausser) {
    n = n == null ? MAX_ANZAHL : n;
    const rng = Zufall(seed || 0), aus = new Set(ausser || []), pool = [...cands].sort((a, b) => vgl(ordnung(a), ordnung(b)));
    const out = [];
    for (const g0 of [pool.filter(c => !aus.has(c.id)), pool.filter(c => aus.has(c.id))]) {
      const gruppe = [...g0];
      while (gruppe.length && out.length < n) {
        const ws = gruppe.map(c => Math.max(gewicht(c), 1e-9)), x = rng.random() * ws.reduce((a, b) => a + b, 0);
        let acc = 0, i = 0;
        for (i = 0; i < ws.length; i++) { acc += ws[i]; if (x <= acc) break; }
        if (i >= ws.length) i = ws.length - 1;
        out.push(gruppe.splice(i, 1)[0]);
      }
    }
    return out.sort((a, b) => (a.d == null) - (b.d == null) || vgl(a.d == null ? 0 : a.d, b.d == null ? 0 : b.d) || vgl(String(a.title || '').toLowerCase(), String(b.title || '').toLowerCase()) || vgl(ordnung(a), ordnung(b)));
  }

  const rund1 = x => Math.round(x * 10) / 10;
  /** Alle Buchtouren, die noch nicht gewandert sind und zu den Filtern (Strecke, Sportart) passen, mit Entfernung, Sternen und Hinweis zur Jahreszeit, dazu die Sportarten unter den offenen Buchtouren.
      o: { buecher (Liste aus kv „guides“), texte { Buch: guidetext }, bilder { Buch: { Buchtour: Zahl } }, stand (Fuehrer.stand), tm { Tour-Kennung: Tour }, starts { Buch: { Buchtour: [lat, lon] } } (freiwillig, sonst bt.la/bt.lo),
      ort { la, lo } oder null, km (Obergrenze, 0/leer = beliebig), sport ('' = alle), monat 1–12 }. Gibt { cands, sportarten: { Sportart: Zahl } } zurück. */
  function kandidaten(o) {
    const ort = !!o.ort && isFinite(o.ort.la) && isFinite(o.ort.lo), st = o.stand || { buecher: {} }, tm = o.tm || {}, out = [], sportarten = {};
    let nr = 0;
    for (const b of o.buecher || []) {
      const sp = String(((b.auswahl && Array.isArray(b.auswahl.sports) && b.auswahl.sports[0]) || 'hike'));
      const tx = ((o.texte || {})[b.id] || { t: {} }).t || {}, bz = ((o.bilder || {})[b.id]) || {}, ids = ((st.buecher || {})[b.id] || { touren: {} }).touren || {};
      for (const bt of b.touren || []) {
        const o1 = nr++;
        if (FM().tourVon(bt, ids[bt.id] || [], tm)) continue;                              // schon gewandert (Regel „gewandert“: folgende Tour oder Tour des eigenen Wanderführers)
        sportarten[sp] = (sportarten[sp] || 0) + 1;
        if (o.sport && sp !== o.sport) continue;
        if (o.km && (bt.km == null || !(bt.km <= o.km + 1e-9))) continue;
        const s = ((o.starts || {})[b.id] || {})[bt.id] || (bt.la != null && bt.lo != null ? [bt.la, bt.lo] : null);      // Startpunkt: erster Punkt der Buchtour (la/lo in der Bücherliste)
        const d = ort && s && s.length >= 2 ? hav(o.ort.la, o.ort.lo, +s[0], +s[1]) : null;
        const text = ((tx[bt.id] || {}).t) || '', h = text ? saisonHinweis(text, o.monat) : null;
        out.push({ id: b.id + '|' + bt.id, o: o1, buchId: b.id, tid: bt.id, book: b.name || '', ordner: b.ordner || '', title: bt.title || '', km: bt.km != null ? rund1(bt.km) : null,
          up: bt.up != null ? Math.round(bt.up) : null, d: d != null ? rund1(d) : null, ms: FM().sterneOk(bt.ms), sport: sp, hinweis: h, beschr: text.trim() || bz[bt.id] ? 1 : 0, ort });
      }
    }
    return { cands: out, sportarten };
  }

  /** Antwort wie die von Meine Touren: { touren, passend, monat, jahreszeit, sportarten: [{ k, n }] }. */
  function vorschlaege(o, seed, ausser) {
    const k = kandidaten(o), gew = waehle(k.cands, MAX_ANZAHL, seed, ausser);
    return { touren: gew.map(c => { const r = Object.assign({}, c); delete r.ort; return r; }), passend: k.cands.length, monat: o.monat, jahreszeit: jahreszeit(o.monat),
      sportarten: Object.keys(k.sportarten).sort().map(a => ({ k: a, n: k.sportarten[a] })) };
  }

  /** 2.52.0: „Als Nächstes“ (Wanderführer, Reiter Bücher): die EINE beste offene Buchtour – dieselben Kandidaten (nicht gewandert, Sportart/Strecke wie bei `kandidaten`) und dasselbe Gewicht wie die
      Vorschläge (Entfernung, eigene Sterne, Jahreszeit-Hinweis), nur ohne Ziehung: das höchste Gewicht gewinnt, bei Gleichstand die frühere Stelle in den Büchern. o wie bei `kandidaten`, dazu
      o.ausser: Kennungen „Buch|Buchtour“, die nicht vorkommen sollen (die Seite lässt schon geplante Buchtouren aus). Gibt { tour (Kandidat wie in `vorschlaege`, dazu `gewicht`), passend } oder null zurück. Ändert nie Daten. */
  function naechste(o) {
    const k = kandidaten(o), aus = new Set(o.ausser || []);
    let best = null, bg = -1;
    for (const c of k.cands) { if (aus.has(c.id)) continue; const g = gewicht(c); if (!best || g > bg + 1e-12) { best = c; bg = g; } }
    if (!best) return null;
    const t = Object.assign({}, best); delete t.ort; t.gewicht = bg;
    return { tour: t, passend: k.cands.filter(c => !aus.has(c.id)).length };
  }

  /** Eingaben prüfen: Zahl im Bereich oder null (leer). Wirft bei Ungültigem. */
  function zahl(v, lo, hi, name) {
    if (v == null || v === '') return null;
    const x = Number(v);
    if (!isFinite(x) || x < lo || x > hi) throw new Error(name + ': ungültiger Wert');
    return x;
  }
  /** Ausgangsort gültig? */
  const ortOk = ort => !!ort && isFinite(ort.la) && isFinite(ort.lo) && Math.abs(ort.la) <= 90 && Math.abs(ort.lo) <= 180 && !!(ort.la || ort.lo);

  const api = { MAX_ANZAHL, ENTFERNUNG_HALB, OHNE_START, STERNE_GEWICHT, SAISON_ABWERTUNG, KM_MAX, STRECKEN, jahreszeit, saisonHinweis, hav, gewicht, Zufall, waehle, kandidaten, vorschlaege, naechste, zahl, ortOk };
  if (node) module.exports = api; else root.FuehrerVorschlag = api;
})(typeof window !== 'undefined' ? window : globalThis);
