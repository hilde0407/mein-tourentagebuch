'use strict';
/* Tournamen an den Wanderführer angleichen (2.27.0), Rechenlogik ohne Oberfläche.
   Aus dem Abgleich „Buchtour ↔ eigene Tour“ (Fuehrer.stand) wird ein Vorschlag: Die gemachte Tour bekommt den Namen der Buchtour.
   Nur eindeutige Zuordnungen: Die Tour folgt genau einer Buchtour (über alle Bücher); Touren, die schon so heißen, entfallen; Titel über 120 Zeichen
   (Grenze wie bei jedem Tournamen, OrdnerCalc.MAX_TOUR) werden nicht gekürzt, sondern ausgelassen und gezählt.
   Gemerkt wird am Tour-Eintrag: nameAlt = der Name davor, nameBuch = der übernommene Buchtitel. „Rückgängig“ ist nur möglich, solange die Tour noch
   genau diesen Namen trägt (wer sie danach von Hand umbenennt, behält seinen Namen).
   Namen sind nie Grundlage der Doppelt-Prüfung (ImportDup, Doppelt-Gruppen). Beim Abgleich mit Meine Touren (Import.MT.takeName) gilt ein so geänderter Name als
   von Hand vergeben: Er bleibt, wird nicht zurückgeschrieben und nicht als Änderung gemeldet.
   Läuft im Browser (globales `NamenCalc`) und in Node. */
(function (root) {
  const MAX = 120;
  const GEKUERZT = '(gekürzt)';      // 2.34.0: Zusatz für Touren, die ihre Buchtour nur teilweise abdecken (unter 85 %); wird immer deutsch gespeichert (wie in Meine Touren 3.78.0)
  const bereinige = s => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();

  const gleichName = (a, b) => bereinige(a).toLocaleLowerCase('de') === bereinige(b).toLocaleLowerCase('de');
  /** Name für die Tour zu einer Buchtour: der Titel, bei nur teilweiser Abdeckung „<Titel> (gekürzt)“ (der Titel wird so weit gekürzt, dass alles in MAX passt). */
  function vorschlag(titel, teil) {
    const t = bereinige(titel); if (!t || !teil) return t;
    return (t.length + GEKUERZT.length + 1 > MAX ? t.slice(0, MAX - GEKUERZT.length - 1).trimEnd() : t) + ' ' + GEKUERZT;
  }
  /** Vorschlag für alle Touren. buecher: [{id, name, touren: [{id, title}]}]; st: Fuehrer.stand(…); touren: Liste der Touren (Karte id → Tour wird innen gebaut).
      Gibt { eintraege: [{tourId, alt, neu, buchId, buch, btId, start}], gleich, zuLang, mehrdeutig, unvollstaendig } zurück.
      unvollstaendig = der Abgleich ist noch nicht fertig (dann ist die Eindeutigkeit nicht sicher; es gibt keinen Vorschlag). */
  function plane(buecher, st, touren) {
    const out = { eintraege: [], gleich: 0, zuLang: 0, mehrdeutig: 0, unvollstaendig: false };
    if (!st || !Array.isArray(buecher)) return out;
    if (st.fehlendePaare) { out.unvollstaendig = true; return out; }
    const tm = new Map((touren || []).filter(Boolean).map(t => [t.id, t])), treffer = new Map();      // Tour → [{buch, bt}]
    for (const b of buecher) {
      const sb = st.buecher && st.buecher[b.id]; if (!sb) continue;
      for (const bt of b.touren || []) for (const tid of sb.touren[bt.id] || []) { let l = treffer.get(tid); if (!l) treffer.set(tid, l = []); l.push({ b, bt }); }
    }
    for (const [tid, l] of treffer) {
      const t = tm.get(tid); if (!t) continue;
      if (l.length > 1) { out.mehrdeutig++; continue; }
      const { b, bt } = l[0], titel = bereinige(bt.title);
      if (!titel) continue;
      if (titel.length > MAX) { out.zuLang++; continue; }
      const teil = !!(st.buecher[b.id].teil && (st.buecher[b.id].teil[bt.id] || []).includes(tid)), neu = vorschlag(titel, teil);
      if (gleichName(t.name, neu)) { out.gleich++; continue; }      // auch „… (gekürzt)“ an einer Teiltour; ohne Rücksicht auf Groß-/Kleinschreibung
      out.eintraege.push({ tourId: tid, alt: t.name || '', neu, titel, teil, buchId: b.id, buch: b.name, btId: bt.id, start: t.start || 0 });
    }
    out.eintraege.sort((a, c) => (c.start - a.start) || (a.neu < c.neu ? -1 : a.neu > c.neu ? 1 : 0));
    return out;
  }

  /** Neuen Namen prüfen: { name } oder { fehler }. */
  function pruefe(name) {
    const n = bereinige(name);
    if (!n) return { fehler: 'Der Name ist leer' };
    if (n.length > MAX) return { fehler: 'Der Name ist zu lang (höchstens ' + MAX + ' Zeichen)' };
    return { name: n };
  }

  /** Name der Tour auf `neu` setzen und den alten merken. Wer schon einen übernommenen Buchnamen trägt, behält den ersten alten Namen (kein Kettenverlust).
      Gibt true zurück, wenn etwas geändert wurde (false: gleicher Name oder ungültig). */
  function anwende(t, neu) {
    const p = pruefe(neu); if (!t || p.fehler || bereinige(t.name) === p.name) return false;
    const ketten = t.nameBuch != null && t.nameAlt != null && t.name === t.nameBuch;
    t.nameAlt = ketten ? t.nameAlt : (t.name || '');
    t.name = p.name; t.nameBuch = p.name;
    return true;
  }
  /** Lässt sich der alte Name zurückholen? Nur wenn die Tour noch genau den übernommenen Buchnamen trägt. */
  const kannZurueck = t => !!t && t.nameAlt != null && t.nameBuch != null && t.name === t.nameBuch;
  /** Alten Namen zurückholen; die Merkfelder verschwinden. Gibt true zurück, wenn der Name gewechselt hat. */
  function zurueck(t) {
    if (!kannZurueck(t)) return false;
    t.name = t.nameAlt; delete t.nameAlt; delete t.nameBuch;
    return true;
  }
  /** Wie viele Touren tragen einen übernommenen Buchnamen (und lassen sich zurücksetzen)? */
  const zaehleZurueck = touren => (touren || []).filter(kannZurueck).length;

  /** 2.51.0 (wie Meine Touren 3.105.4): Standardname nach „Sportart ändern“. Trägt die Tour noch genau einen Standardnamen („Wandern am Mittag · 19.11.2026“, auch mit dem Wort einer
      anderen Sportart des Katalogs), heißt sie danach so wie der Standardname der neuen Sportart bei gleichem Datum und gleicher Tageszeit; eigene Namen bleiben immer, Namen aus
      Komoot (src „komoot“ oder nameKomoot) ebenso. auto(sport, startMs) liefert den Standardnamen (Tours.autoName), keys alle Sportarten-Schlüssel. Gibt den neuen Namen oder null zurück. */
  function sportName(t, neu, auto, keys, frueher) {
    if (!t || !neu || neu === t.sport || typeof t.name !== 'string' || !t.name) return null;
    if (t.src === 'komoot' || t.nameKomoot != null || /^komoot:/.test(t.srcId || '')) return null;
    /* 2.51.1: frueher(sport, start) = Standardname mit dem früheren Wort („Gleitschirm am Mittag · …“ aus 2.51.0) – gilt weiter als Standardname und wird angepasst. */
    if (!(keys || []).some(k => auto(k, t.start) === t.name || (typeof frueher === 'function' && frueher(k, t.start) === t.name))) return null;
    const n = auto(neu, t.start);
    return n && n !== t.name ? n : null;
  }
  const api = { sportName, MAX, GEKUERZT, vorschlag, gleichName, bereinige, plane, pruefe, anwende, kannZurueck, zurueck, zaehleZurueck };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.NamenCalc = api;
})(typeof window !== 'undefined' ? window : globalThis);
