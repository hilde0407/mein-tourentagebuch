'use strict';
/* Rechenlogik ohne Oberfläche: Karte „Letzter Skitag“ auf der Startseite (2.58.0). Wählt die jüngste Tour der Sportart Ski alpin (nur wenn sie höchstens 12 Monate zurückliegt),
   rechnet mit der vorhandenen Ski-Rechnung (js/calc-ski.js, ohne Netz, ohne Pistennamen) vier Kennzahlen und die Zeitverteilung und liefert ein kleines, zwischenspeicherbares Ergebnis.
   Zeitverteilung: Auf der Piste, Im Lift, Warten am Lift und Übrige Zeit; „Übrige Zeit“ ist hier der Rest des Tages (Pausen, Aufstiege zu Fuß, kurze Halte, Zwischenstücke, Fahrten).
   Läuft im Browser (globales `SkiTag`) und in Node (tests/test_skitag.js). */
(function (root) {
  const node = typeof module !== 'undefined' && module.exports;
  const SR = node ? require('./calc-ski.js') : root.SkiRechnung;

  const V = 1;      // Version des Ergebnisses; ändert sich die Rechnung, steigt sie und das Zwischengespeicherte wird neu gerechnet
  const MONATE = 12;      // so alt darf der Skitag höchstens sein
  const TAG_MS = 86400000;

  /** Frühester Beginn, der noch zählt: zwölf Kalendermonate vor jetzt (Ortszeit des Geräts). */
  const grenze = jetzt => { const d = new Date(jetzt); d.setMonth(d.getMonth() - MONATE); return d.getTime(); };

  /** Die jüngste gemachte Tour mit der Sportart Ski alpin, nicht älter als 12 Monate, sonst null (keine Skitour oder zu alt). Eine Tour mit Beginn in der Zukunft (falsche Uhr) zählt nicht. */
  function waehle(touren, jetzt) {
    const g = grenze(jetzt);
    let best = null;
    for (const t of touren || []) {
      if (!t || t.hidden || t.status === 'planned' || typeof t.start !== 'number' || !isFinite(t.start)) continue;
      if (!SR.istSki(t) || t.start > jetzt + TAG_MS || t.start < g) continue;
      if (!best || t.start > best.start) best = t;
    }
    return best;
  }

  /** Schlüssel des Zwischenspeichers: ändert sich etwas an der Tour (Spur, Dauer, Sportart …), wird neu gerechnet. */
  const schluessel = t => [V, t.id, t.start, t.dist, t.dur, t.up, t.down, t.sport, t.calcV].join('|');

  /** Zeitverteilung aus summary.zeit: vier Teile, die zusammen den ganzen Tag ergeben. */
  function zeit(zt) {
    const n = x => (isFinite(x) && x > 0 ? x : 0), gesamt = n(zt && zt.gesamt);
    const piste = Math.min(n(zt && zt.piste), gesamt), lift = Math.min(n(zt && zt.lift), gesamt - piste), warten = Math.min(n(zt && zt.warten), gesamt - piste - lift);
    return { piste, lift, warten, uebrig: Math.max(0, gesamt - piste - lift - warten), gesamt };
  }

  /** Die vier Kennzahlen und die Zeitverteilung eines ausgewerteten Skitags (Ergebnis von SkiRechnung.analyze); null ohne Abfahrt. */
  function ausAnalyse(A) {
    if (!A || !A.abfahrten || !A.abfahrten.length) return null;
    const S = A.summary, f = A.fixes, z = zeit(S.zeit);
    if (!(z.gesamt >= 1)) return null;
    return { v: V, abfahrten: S.abfahrtAnzahl, abstiegM: S.abstiegM, vMaxKmh: S.vMaxKmh, dauerS: Math.max(0, (f[A.endeIdx].t - f[A.startIdx].t) / 1000), zeit: z };
  }

  /** Aus den Punkten einer Tour (Tours.points mit Originalhöhen): Ergebnis oder null, wenn die Aufzeichnung keinen Skitag hergibt (keine Zeit, keine Höhe, zu kurz, keine Abfahrt). */
  function ausPunkten(pts) {
    const p = SR.ausPunkte(pts);
    if (!SR.pruefe(p).ok) return null;
    return ausAnalyse(SR.analyze(p.fixes));
  }

  /** Teile der Leiste in fester Reihenfolge; nur Teile von mindestens einer Sekunde. */
  const TEILE = [['piste', 'Auf der Piste'], ['lift', 'Im Lift'], ['warten', 'Warten am Lift'], ['uebrig', 'Übrige Zeit']];
  const anteile = z => (z ? TEILE.map(([k, name]) => ({ k, name, s: z[k] || 0, pct: z.gesamt > 0 ? (100 * (z[k] || 0)) / z.gesamt : 0 })).filter(x => x.s >= 1) : []);

  /** Ist ein gespeichertes Ergebnis (kv „skitag“) für diese Tour noch gültig? */
  const gueltig = (memo, t) => !!memo && memo.k === schluessel(t) && (memo.d === null || (!!memo.d && memo.d.v === V));

  const api = { V, MONATE, grenze, waehle, schluessel, zeit, ausAnalyse, ausPunkten, anteile, gueltig, TEILE };
  if (node) module.exports = api; else root.SkiTag = api;
})(typeof window !== 'undefined' ? window : globalThis);
