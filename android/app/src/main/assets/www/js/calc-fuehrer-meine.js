'use strict';
/* Eigene Bewertung und Notiz je Buchtour, Soll-Ist-Vergleich, Einkehr-Liste (2.49.0), Rechenlogik ohne Oberfläche – gleiche Regeln und gleiche Erkennung wie in Meine Touren 3.103.0 (app/wf_meine.py),
   damit beide Apps denselben Text gleich lesen (geprüft mit Werten, die Meine Touren selbst gerechnet hat: tests/data/mt-3.103.0-erwartet.json).

   EIGENE BEWERTUNG UND NOTIZ (Leitfaden Regel 36). Eine Buchtour kann eine eigene Bewertung (Sterne 1 bis 5) und eine kurze Notiz (höchstens 1000 Zeichen, z. B. „Parkplatz früh voll“) tragen – GETRENNT vom
   Buchtext (Beschreibung, Regel 34): im Eintrag der Buchtour in kv „guides“ die Felder `ms` (Ganzzahl 1–5, fehlt = keine) und `mn` (Text, fehlt = keine). Der Import überschreibt sie nie (füllt nur Leeres).
   EINE QUELLE, NIE ZWEI: Folgt eine eigene Tour der Buchtour (gewandert: vom Abgleich erkannt, die jüngste) oder gehört sie zu einem eigenen Wanderführer (Feld `tour`, Rückfall wie in Meine Touren),
   GILT die Bewertung und Notiz DER TOUR (Tour.stars, Tour.note); Bearbeiten ändert die Tour. Ohne Verknüpfung gelten `ms`/`mn`. Die eigenen Felder bleiben bei einer Verknüpfung unverändert gespeichert
   (und gelten wieder, falls die Verknüpfung entfällt), werden aber nicht gezeigt, solange die Tour gilt.
   AUSTAUSCH (Format tourentagebuch-wanderfuehrer, Version 1): optionale Felder je Buchtour `meineSterne` (Ganzzahl 1–5) und `meineNotiz` (Text ≤ 1000 Zeichen) – die EIGENEN Felder der Buchtour (nie die der Tour);
   Rechnung dafür in js/calc-fuehrer-datei.js.

   SOLL-IST (nur Anzeige): Länge, Aufstieg und Dauer laut Buch werden aus dem Beschreibungstext gelesen – nur eindeutige, beschriftete Angaben mit Einheit („Länge: 12,3 km“, „Aufstieg 250 m“, „Gehzeit 2 Std. 15 Min.“);
   „k. A.“, Mehrdeutiges („3.30 Std.“), Werte außerhalb sinnvoller Grenzen und Widersprüchliches (Angaben mehr als 6 % auseinander) ergeben nichts. Die Werte der gelaufenen Tour (GPX) gelten immer; nichts wird geändert.
   EINKEHR: alle Abschnitte „Einkehr …“ (Überschrift enthält „einkehr“ oder beginnt mit „Rast“) der Beschreibungen aller Bücher. Läuft im Browser (globales `FuehrerMeine`) und in Node. */
(function (root) {
  const node = typeof module !== 'undefined' && module.exports;
  const FT = node ? require('./calc-fuehrer-text.js') : root.FuehrerText;
  const AB = () => (node ? require('./calc-abgleich.js') : root.Abgleich);      // erst beim Aufruf geholt (im Browser lädt calc-abgleich.js eventuell später)
  const NOTIZ_MAX = 1000;                    // Zeichen der eigenen Notiz einer Buchtour
  const TOUR_NOTIZ_MAX = 20000;              // Zeichen der Notiz einer Tour (wie in Meine Touren und beim Abgleich der Notizen)
  const TOLERANZ = 1.06;                     // mehrere Angaben im Text, die sich um höchstens 6 % unterscheiden, gelten als dieselbe Angabe (Website 8,04 km, Broschüre 8,1 km)

  /* ---------- eigene Felder ---------- */
  /** Sterne aus einem Wert: Ganzzahl 1–5, sonst 0 (keine). Wahrheitswerte und Texte zählen nicht. */
  const sterneOk = v => (typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 5 ? v : 0);
  /** Notiz bereinigen wie die Beschreibung (Zeilenenden, Steuerzeichen, höchstens eine Leerzeile); Rückgabe { text, zuLang } – zuLang: länger als `max` Zeichen (dann nicht kürzen, sondern melden). */
  function notizPruefe(text, max) {
    const t = FT.textSauber(text); return { text: t, zuLang: t.length > (max || NOTIZ_MAX) };
  }
  /** Eigene Felder einer Buchtour (ohne Verknüpfung): { sterne 0–5, notiz }. */
  const eigene = bt => ({ sterne: sterneOk(bt && bt.ms), notiz: bt && typeof bt.mn === 'string' ? bt.mn : '' });
  /** Eigene Felder setzen (verändert den Eintrag): Sterne 0 / Notiz '' entfernen das Feld. Fehlende Teile bleiben unverändert (o.sterne / o.notiz undefined). */
  function setzeEigene(bt, o) {
    if (o.sterne !== undefined) { const s = sterneOk(o.sterne); if (s) bt.ms = s; else delete bt.ms; }
    if (o.notiz !== undefined) { const n = FT.textSauber(o.notiz).slice(0, NOTIZ_MAX); if (n.trim()) bt.mn = n; else delete bt.mn; }
    return bt;
  }
  /** Die Tour, die für die Buchtour gilt: die jüngste folgende Tour (ids: Kennungen aus dem Stand, jüngste zuerst), sonst die Tour, aus der sie als Buchtour eines eigenen Wanderführers entstand (bt.tour).
      tm: { Tour-Kennung: Tour } (nur vorhandene). Gibt die Tour oder null zurück. */
  function tourVon(bt, ids, tm) {
    for (const id of ids || []) if (tm && tm[id]) return tm[id];
    return bt && bt.tour && tm && tm[bt.tour] ? tm[bt.tour] : null;
  }
  /** Was zeigt die Zeile, was ändert „Bewertung und Notiz bearbeiten“? { quelle: 'tour' | 'buch', tour: Tour | null, sterne 0–5, notiz, max }. */
  function gilt(bt, tour) {
    if (tour) return { quelle: 'tour', tour, sterne: AB().sterne(tour), notiz: String(tour.note || ''), max: TOUR_NOTIZ_MAX };
    const e = eigene(bt); return { quelle: 'buch', tour: null, sterne: e.sterne, notiz: e.notiz, max: NOTIZ_MAX };
  }
  /** Bewertung einer Tour auf einen bestimmten Wert setzen (0 = entfernen); wie ein Antippen in der Tourseite („von Hand“), aber ohne das Zurücknehmen beim zweiten Antippen. true, wenn sich etwas geändert hat. */
  function setzeTourSterne(t, n) {
    n = sterneOk(n); if (AB().sterne(t) === n) return false;
    if (n) t.stars = n; else delete t.stars;
    t.starsMan = 1; return true;
  }
  /** Notiz in einer Zeile für die Suche: Treffer in der Notiz (eigene der Buchtour oder die der Tour)? */
  function notizTrifft(bt, tour, q) { const n = gilt(bt, tour).notiz; return !!n && FT.treffer(n, q); }

  /* ---------- Soll-Ist: Werte laut Buch ---------- */
  const W = '\\p{L}\\p{N}_';
  const ZAHL = '(\\d{1,3}(?:[.,]\\d{1,2})?)';
  const VOR = '\\s*[:=]?\\s*(?:ca\\.?|circa|etwa|rund|~)?\\s*';
  const LABEL_KM = '(?<![' + W + '])(?:länge|laenge|weglänge|weglaenge|streckenlänge|streckenlaenge|strecke|gesamtstrecke|distanz)(?:\\s+laut\\s+[' + W + ']+)?';
  const LABEL_UP = '(?<![' + W + '/-])(?:höhenmeter|hoehenmeter|aufstieg|anstieg)(?:\\s+laut\\s+[' + W + ']+)?';
  const LABEL_T = '(?<![' + W + '])(?:gehzeit|wanderzeit|laufzeit|gesamtzeit|gesamtdauer|dauer)(?:\\s+laut\\s+[' + W + ']+)?';
  const NB = '(?![' + W + '])';
  const RX_KM = () => new RegExp(LABEL_KM + VOR + ZAHL + '\\s*km\\b', 'giu');
  const RX_UP = () => new RegExp(LABEL_UP + VOR + '(\\d{1,2}\\.\\d{3}|\\d{1,4})\\s*(?:hm|m|höhenmeter)' + NB, 'giu');
  const RX_T = () => new RegExp(LABEL_T + VOR + '(?:(\\d{1,2}):(\\d{2})\\s*(?:h|std\\.?|stunden)?(?![' + W + ':])|(\\d{1,2})\\s*(?:h|std\\.?|stunden?)(?:\\s*(\\d{1,2})\\s*(?:min\\.?|minuten)?)?' + NB + '|(\\d{1,2},\\d)\\s*(?:h|std\\.?|stunden?)' + NB + '|(\\d{2,3})\\s*min(?:\\.|uten)?' + NB + ')', 'giu');

  /** Erster Wert, wenn alle gefundenen Werte (im sinnvollen Bereich) höchstens um TOLERANZ auseinanderliegen; sonst null (widersprüchlich, also nicht sicher). */
  function eindeutig(werte, lo, hi) {
    const w = werte.filter(x => x >= lo && x <= hi);
    if (!w.length || Math.max(...w) / Math.min(...w) > TOLERANZ) return null;
    return w[0];
  }
  /** Länge (km), Aufstieg (m) und Dauer (Sekunden) laut Beschreibungstext; nicht Gefundenes oder Widersprüchliches ist null. */
  function buchwerte(text) {
    const t = String(text == null ? '' : text), km = [], up = [], du = [];
    for (const m of t.matchAll(RX_KM())) km.push(parseFloat(m[1].replace(',', '.')));
    for (const m of t.matchAll(RX_UP())) up.push(parseFloat(m[1].replace('.', '')));
    for (const m of t.matchAll(RX_T())) {
      const [, h1, m1, h2, m2, dez, mi] = m;
      if (h1 !== undefined) { if (+m1 > 59) continue; du.push(+h1 * 3600 + +m1 * 60); }
      else if (h2 !== undefined) { if (m2 !== undefined && +m2 > 59) continue; du.push(+h2 * 3600 + +(m2 || 0) * 60); }
      else if (dez !== undefined) du.push(Math.round(parseFloat(dez.replace(',', '.')) * 3600));
      else if (mi !== undefined) du.push(+mi * 60);
    }
    return { km: eindeutig(km, 0.3, 300), up: eindeutig(up, 5, 9000), dauer: eindeutig(du, 300, 48 * 3600) };
  }
  /** Runden auf ganze Zahlen wie in Meine Touren (Python: bei genau .5 zur geraden Zahl), damit beide Apps dieselbe Prozentzahl zeigen. */
  function runde(x) { const f = Math.floor(x); return x - f === 0.5 ? (f % 2 === 0 ? f : f + 1) : Math.round(x); }
  /** Abweichung der echten Tour vom Buchwert in ganzen Prozent (positiv = die Tour ist größer/länger als im Buch); null ohne gültige Werte. */
  function abweichung(buch, echt) {
    if (!buch || echt == null || !isFinite(echt) || buch <= 0) return null;
    return runde((echt - buch) / buch * 100);
  }
  /** Zeilen [{ k: 'km' | 'up' | 'dauer', buch, echt, abw }] für eine Buchtour mit gelaufener Tour. Leer ohne Beschreibung, ohne Tour, bei Buchtouren eines eigenen Wanderführers (der Text nennt dort die eigenen Werte)
      und wenn nichts sicher lesbar ist. echt: { dist (m), up (m), dur (s) } – die Werte der Tour (GPX). Nur Anzeige. */
  function sollIst(text, echtTour, eigenesBuch) {
    if (eigenesBuch || !String(text || '').trim() || !echtTour) return [];
    const b = buchwerte(text), t = echtTour;
    const echt = { km: t.dist ? t.dist / 1000 : null, up: t.up != null && isFinite(t.up) ? t.up : null, dauer: t.dur || null }, out = [];
    for (const k of ['km', 'up', 'dauer']) {
      const a = abweichung(b[k], echt[k]);
      if (a !== null) out.push({ k, buch: b[k], echt: k === 'km' ? Math.round(echt[k] * 1000) / 1000 : echt[k], abw: a });
    }
    return out;
  }
  /** Abweichung als Text: „+10 %“, „−10 %“, „0 %“ (geschütztes Leerzeichen, Minus als „−“). */
  const abwText = n => (n === 0 ? '0' : (n > 0 ? '+' : '−') + Math.abs(n).toLocaleString('de-DE')) + ' %';

  /* ---------- Einkehr ---------- */
  const LEER = /^(?:[-•*]\s*)?(?:einkehr\s*:?\s*)?(?:nicht angegeben|keine(?: angabe| angaben| genannt| angegeben)?|k\.\s?a\.|-)\.?$/i;
  /** Ist das ein Abschnitt „Einkehr …“ (Überschrift enthält „einkehr“ oder beginnt mit „Rast“)? */
  function einkehrTitel(titel) { const n = FT.normal(titel); return n.includes('einkehr') || n.startsWith('rast ') || n === 'rast'; }
  /** Die Einkehr-Abschnitte eines Beschreibungstexts: [{ titel, text }] – ohne „Quellen“ und ohne Platzhalter wie „Einkehr: keine genannt.“ (Abschnitte ohne echten Inhalt entfallen). */
  function einkehrAbschnitte(text, titel) {
    const out = [];
    for (const a of FT.abschnitte(text, titel)) {
      if (!a.titel || !einkehrTitel(a.titel) || a.quellen) continue;
      const zeilen = a.text.split('\n').filter(z => z.trim() && !LEER.test(z.trim()));
      if (zeilen.length) out.push({ titel: a.titel, text: zeilen.join('\n') });
    }
    return out;
  }
  const koll = (a, b) => String(a).localeCompare(String(b), 'de', { numeric: true, sensitivity: 'base' });
  /** Einkehr-Liste über alle Bücher. buecher: Liste aus kv „guides“; texte: { buchId: guidetext }; tourVon(buch, buchtour) → Tour oder null (Verknüpfung, nur für den Link). Nach Buch, dann Buchreihenfolge.
      Gibt [{ buchId, book, ordner, id (Buchtour), title, tour (Kennung oder null), abschnitte }] zurück; höchstens `max` Einträge. */
  function einkehrListe(buecher, texte, tourVon_, max) {
    const out = [], lim = max || 3000;
    for (const b of (buecher || []).slice().sort((x, y) => koll(x.name, y.name))) {
      const tx = (texte && texte[b.id] && texte[b.id].t) || {};
      for (const bt of b.touren.slice().sort((x, y) => (x.ord || 0) - (y.ord || 0))) {
        const rec = tx[bt.id]; if (!rec || !String(rec.t || '').trim()) continue;
        const ab = einkehrAbschnitte(rec.t, bt.title); if (!ab.length) continue;
        const t = tourVon_ ? tourVon_(b, bt) : null;
        out.push({ buchId: b.id, book: b.name, ordner: typeof b.ordner === 'string' ? b.ordner : '', id: bt.id, title: bt.title || '', tour: t ? t.id : null, abschnitte: ab });
        if (out.length >= lim) return out;
      }
    }
    return out;
  }
  /** Filter und Suche der Liste. filt: '' (alle) | 'f:<Ordner>' ('f:' = ohne Ordner) | 'b:<Buch>'; q: Suchtext (ohne Groß/Klein und Akzente, durchsucht Titel, Buch und Abschnitte). */
  function einkehrFilter(items, q, filt) {
    const n = FT.normal(q).trim();
    return (items || []).filter(i => {
      if (filt && filt.startsWith('f:') && (i.ordner || '') !== filt.slice(2)) return false;
      if (filt && filt.startsWith('b:') && i.book !== filt.slice(2)) return false;
      return !n || FT.normal([i.title, i.book, ...i.abschnitte.map(a => a.titel + ' ' + a.text)].join(' ')).includes(n);
    });
  }

  /* ---------- Sicherung und Zusammenführen: nur Leeres füllen ---------- */
  /** Bücherliste aus einer Sicherung in die vorhandene: bei gleicher Buchtour (Buch und Kennung gleich) werden fehlende eigene Felder ergänzt, nichts überschrieben. Verändert `alt`; gibt die Zahl der ergänzten Buchtouren zurück. */
  function mischeFelder(alt, neu) {
    let n = 0; const nb = new Map((Array.isArray(neu) ? neu : []).filter(b => b && b.id && Array.isArray(b.touren)).map(b => [b.id, b]));
    for (const b of alt || []) {
      const q = nb.get(b.id); if (!q) continue;
      for (const bt of b.touren) {
        const x = (q.touren || []).find(t => t && t.id === bt.id); if (!x) continue;
        let ch = false;
        if (!sterneOk(bt.ms) && sterneOk(x.ms)) { bt.ms = x.ms; ch = true; }
        if (!(typeof bt.mn === 'string' && bt.mn.trim()) && typeof x.mn === 'string' && x.mn.trim()) { bt.mn = FT.textSauber(x.mn).slice(0, NOTIZ_MAX); ch = true; }
        if (ch) n++;
      }
    }
    return n;
  }

  const api = { NOTIZ_MAX, TOUR_NOTIZ_MAX, TOLERANZ, sterneOk, notizPruefe, eigene, setzeEigene, tourVon, gilt, setzeTourSterne, notizTrifft, buchwerte, runde, abweichung, sollIst, abwText,
    einkehrTitel, einkehrAbschnitte, einkehrListe, einkehrFilter, mischeFelder };
  if (node) module.exports = api; else root.FuehrerMeine = api;
})(typeof window !== 'undefined' ? window : globalThis);
