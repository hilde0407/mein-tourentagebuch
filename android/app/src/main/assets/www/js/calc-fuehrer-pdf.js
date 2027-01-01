'use strict';
/* Tourblatt (PDF) mit der Beschreibung der Buchtour (2.50.0), Rechenlogik ohne Oberfläche – wie in Meine Touren 3.104.0 (app/wf_pdf.py): Wo es eine Buchtour mit Beschreibung gibt, hängt das Tour-PDF sie hinten an:
   eine Seite (oder mehrere) „Beschreibung aus dem Wanderführer“ mit Buchtour, Buch, GPX-Werten des Buchs, einem kleinen Titelbild (höchstens 400 Pixel, ein Bild), allen Abschnitten und IMMER dem Abschnitt „Quellen“.
   Darunter der Hinweis „Nur für den privaten Gebrauch“. Ohne Beschreibung ändert sich am PDF nichts.
   Woher die Buchtour kommt: gelaufene Tour = die Buchtour, die der Streckenabgleich findet (dieselbe wie die Zeile „Aus dem Buch“ der Tourseite); geplante Tour = die Buchtour, aus der die Planung übernommen wurde
   (srcId „fuehrer:<Buch>:<Buchtour>“, wie der Knopf „Beschreibung ansehen“). Buchtouren eines eigenen Wanderführers (Buch mit Auswahl, Buchtour mit Feld `tour`) zählen nicht: ihr Text ist die eigene Tour.
   Hier steht nur, was sich ohne Oberfläche rechnen und prüfen lässt: die Wahl der Buchtour und der Seitenumbruch (mit einer Messfunktion); gezeichnet wird in js/v-pdf.js. Läuft im Browser (globales `FuehrerPdf`) und in Node. */
(function (root) {
  const node = typeof module !== 'undefined' && module.exports;
  const FT = node ? require('./calc-fuehrer-text.js') : root.FuehrerText;
  const PDF = () => (node ? require('./calc-pdf.js') : root.Pdf);

  const BILD_SEITE = 400;                  // längste Seite des Titelbilds auf dem Blatt (Pixel)
  const SEITEN_MAX = 12;                   // Sicherung gegen Ausufern (20.000 Zeichen füllen etwa 8 Seiten)
  const TITEL = 'Beschreibung aus dem Wanderführer';
  const HINWEIS = 'Nur für den privaten Gebrauch. Text und Bild stammen aus dem Wanderführer und sind nicht zur Weitergabe bestimmt.';

  /** Gehört die Buchtour zu einem eigenen Wanderführer? (Buch mit Auswahl oder Buchtour mit verknüpfter Tour) */
  const istEigen = (b, bt) => !!((b && b.auswahl) || (bt && bt.tour));
  const beschrText = (texte, b, bt) => String((((texte || {})[b.id] || { t: {} }).t[bt.id] || {}).t || '').trim();

  /** Buchtour mit Beschreibungstext (nicht aus einem eigenen Wanderführer) zu einer Tour: { buch, bt, text } oder null.
      treffer: Ergebnis von Buecher.fuerTour (beste Abdeckung zuerst, je {buchId, id}); sonst bei einer geplanten Tour die Herkunft aus t.srcId. buecher: Liste aus kv „guides“; texte { Buch: guidetext }. */
  function waehleBuchtour(t, treffer, buecher, texte) {
    const finde = (bid, tid) => { const b = (buecher || []).find(x => x.id === bid), bt = b && (b.touren || []).find(x => x.id === tid); return b && bt ? { b, bt } : null; };
    const cand = [];
    if (t && t.status === 'planned') { const m = /^fuehrer:([^:]+):(.+)$/.exec(String(t.srcId || '')); if (m) cand.push([m[1], m[2]]); }
    else for (const x of treffer || []) cand.push([x.buchId, x.id]);
    for (const [bid, tid] of cand) {
      const f = finde(bid, tid); if (!f || istEigen(f.b, f.bt) || (node ? require('./calc-fuehrer.js') : root.Fuehrer).gesperrt(f.b)) continue;      // 2.79.0: gesperrt = kein Buchtext im PDF
      const text = beschrText(texte, f.b, f.bt); if (text) return { buch: f.b, bt: f.bt, text };
    }
    return null;
  }

  /** Bildgröße auf dem Blatt: längste Seite höchstens `max` (nie hochgerechnet). */
  function bildGroesse(w, h, max) {
    max = max || BILD_SEITE; if (!(w > 0 && h > 0)) return null;
    const f = Math.min(1, max / Math.max(w, h)); return { w: Math.max(1, Math.round(w * f)), h: Math.max(1, Math.round(h * f)) };
  }

  /** Stile der Seiten (Pixel bei 150 dpi): fam 'D' = Überschriftenschrift, 'B' = Text. */
  const STIL = {
    titel: { w: 700, px: 46, fam: 'D', lh: 54 }, klein: { w: 400, px: 26, fam: 'B', lh: 36 }, kopf: { w: 600, px: 36, fam: 'D', lh: 46 },
    p: { w: 400, px: 30, fam: 'B', lh: 42 }, punkt: { w: 400, px: 30, fam: 'B', lh: 42 }, haupt: { w: 600, px: 40, fam: 'D', lh: 50 },
  };
  const RAND = { vorKopf: 30, nachKopf: 8, nachAbsatz: 14, einzug: 34 };

  /** Text eines Abschnitts als Blöcke: { punkt: Bool, text } (Leerzeile trennt, Zeilen mit „- “, „• “ oder „* “ sind Aufzählungspunkte, einfache Zeilenumbrüche bleiben). */
  function bloecke(text) {
    const out = []; let blk = [];
    const zu = () => { if (blk.length) { out.push({ punkt: false, text: blk.join('\n') }); blk = []; } };
    for (const z of String(text == null ? '' : text).split('\n')) {
      const s = z.trim();
      if (!s) zu();
      else if (/^(?:[-*•]\s)/.test(s) || s[0] === '•') { zu(); out.push({ punkt: true, text: (s[0] === '•' ? s.slice(1) : s.slice(2)).trim() }); }
      else blk.push(s);
    }
    zu(); return out;
  }

  /** Sachen, die auf die Seiten kommen: Kopf (Titel, Buch, GPX-Werte, Hinweis), dann je Abschnitt Überschrift und Blöcke, zuletzt „Quellen“ (immer). */
  function inhalt(bt, buch, text) {
    const abs = FT.abschnitte(text, bt.title), el = [];
    let quellen = null;
    for (const a of abs) {
      if (a.quellen) { quellen = a; continue; }
      if (a.titel) el.push({ stil: 'kopf', text: a.titel });
      for (const b of bloecke(a.text)) el.push({ stil: b.punkt ? 'punkt' : 'p', text: b.text });
    }
    el.push({ stil: 'kopf', text: 'Quellen' });
    if (quellen && quellen.text.trim()) for (const b of bloecke(quellen.text)) el.push({ stil: b.punkt ? 'punkt' : 'p', text: b.text });
    else el.push({ stil: 'p', text: 'Wanderführer' + (buch ? ' „' + buch + '“' : '') + (bt.title ? ', Buchtour „' + bt.title + '“' : '') + '. Im Text sind keine weiteren Quellen genannt.' });
    return el;
  }

  /** Seitenumbruch. o: { titel, buch, werte (Text oder ''), bild: { w, h } oder null (bereits auf höchstens 400 Pixel gerechnet), elemente (aus `inhalt`), mess(stil) → Messfunktion (Text → Breite),
      M, IW, TOP, BOT (Rand, Breite, erste und letzte Zeile in Pixeln) }. Gibt { seiten: [{ ops: [{ stil, s, x, y }], bild: { x, y, w, h } oder null }], gekuerzt: Bool } zurück; y ist die Grundlinie.
      Eine Überschrift steht nie allein am Seitenende; Absätze und Aufzählungen dürfen über die Seite laufen. Mehr als SEITEN_MAX Seiten gibt es nicht: dann bricht der Text mit einem Hinweis ab,
      „Quellen“ stehen trotzdem ganz hinten (höchstens eine Seite mehr). */
  function seiten(o) {
    const P = PDF(), { M, IW, TOP, BOT } = o, out = []; let seite = null, y = 0, gekuerzt = false, schwanz = false;
    const lh = k => STIL[k].lh;
    const neu = fort => {
      seite = { ops: [], bild: null }; out.push(seite); y = TOP;
      y += STIL.haupt.lh; seite.ops.push({ stil: 'haupt', s: fort ? TITEL + ' (Fortsetzung)' : TITEL, x: M, y: y - 12 }); y += 14;
      if (fort) { seite.ops.push({ stil: 'klein', s: P.kuerzen(o.titel, IW, o.mess('klein')), x: M, y: y + 22 }); y += STIL.klein.lh + 10; }
    };
    const grenze = () => (!schwanz && out.length >= SEITEN_MAX ? BOT - 300 : BOT);      // auf der letzten erlaubten Seite bleibt Platz für den Hinweis und „Quellen“
    const lege = (k, ls, x, punkt) => {      // Zeilen setzen, über Seitengrenzen hinweg (mit Aufzählungspunkt vor der ersten Zeile); false, wenn die Seitengrenze erreicht ist
      for (let i = 0; i < ls.length; i++) {
        if (y + lh(k) > grenze()) { if (!schwanz && out.length >= SEITEN_MAX) return false; if (schwanz && out.length >= SEITEN_MAX + 1) return false; neu(true); }
        if (i === 0 && punkt) seite.ops.push({ stil: k, s: '•', x: x - RAND.einzug + 4, y: y + lh(k) - 10 });
        seite.ops.push({ stil: k, s: ls[i], x, y: y + lh(k) - 10 }); y += lh(k);
      }
      return true;
    };
    neu(false);
    // Kopf: Bild links (höchstens 400 Pixel), Text rechts daneben
    const bw = o.bild ? o.bild.w : 0, tx = M + (bw ? bw + 36 : 0), tb = IW - (bw ? bw + 36 : 0), y0 = y;
    if (o.bild) seite.bild = { x: M, y: y0, w: o.bild.w, h: o.bild.h };
    const kopf = [['titel', o.titel || 'Buchtour'], o.buch ? ['klein', 'Buch: ' + o.buch] : null, o.werte ? ['klein', o.werte] : null, ['klein', HINWEIS]].filter(Boolean);
    for (const [k, t] of kopf) {
      for (const l of P.umbruch(t, tb, o.mess(k)).lines) { seite.ops.push({ stil: k, s: l, x: tx, y: y + lh(k) - 10 }); y += lh(k); }
      y += k === 'titel' ? 6 : 2;
    }
    y = Math.max(y, o.bild ? y0 + o.bild.h : y) + 20;
    const el = o.elemente;
    let qi = el.length - 1; while (qi > 0 && !(el[qi].stil === 'kopf' && el[qi].text === 'Quellen')) qi--;      // „Quellen“ (inhalt setzt sie immer)
    const zeilen = (k, text, breite) => P.umbruch(text, breite, o.mess(k)).lines;
    for (let i = 0; i < el.length; i++) {
      if (i === qi && !schwanz) {
        if (gekuerzt) { schwanz = true; if (y + lh('p') > BOT) neu(true); lege('p', zeilen('p', 'Der Text ist hier gekürzt; den ganzen Text zeigt die Beschreibung in der App.', IW), M); y += RAND.nachAbsatz; }
        schwanz = true;
      }
      if (gekuerzt && !schwanz) continue;
      const e = el[i], k = e.stil, einzug = k === 'punkt' ? RAND.einzug : 0, ls = zeilen(k, e.text, IW - einzug);
      if (!ls.length) continue;
      if (k === 'kopf') {
        const nxt = el[i + 1], bedarf = RAND.vorKopf + lh('kopf') + RAND.nachKopf + (nxt ? lh(nxt.stil) * Math.min(2, zeilen(nxt.stil, nxt.text, IW - (nxt.stil === 'punkt' ? RAND.einzug : 0)).length) : 0);
        if (y + bedarf > grenze()) { if (!schwanz && out.length >= SEITEN_MAX) { gekuerzt = true; continue; } neu(true); } else y += RAND.vorKopf;
        if (!lege(k, ls, M)) { gekuerzt = true; continue; } y += RAND.nachKopf; continue;
      }
      if (!lege(k, ls, M + einzug, k === 'punkt')) { gekuerzt = true; continue; }
      y += k === 'punkt' ? 4 : RAND.nachAbsatz;
    }
    return { seiten: out, gekuerzt };
  }

  const api = { BILD_SEITE, SEITEN_MAX, TITEL, HINWEIS, STIL, istEigen, waehleBuchtour, bildGroesse, bloecke, inhalt, seiten };
  if (node) module.exports = api; else root.FuehrerPdf = api;
})(typeof window !== 'undefined' ? window : globalThis);
