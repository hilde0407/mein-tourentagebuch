'use strict';
/* Beschreibung und Bilder der Buchtouren (2.47.0), Rechenlogik ohne Oberfläche – gleiche Regeln wie in Meine Touren 3.101.0 (app/wf_beschreibung.py).
   Je Buchtour ein Text (Beschreibung, höchstens 20 000 Zeichen) und bis zu 6 Bilder (das erste ist das Titelbild der Buchtour), je Buch ein Buchtext.
   Ein Text ohne Änderung kommt aus dem Import (Stand „o“ zum ausdrücklichen Wiederherstellen); ein geänderter trägt das Kennzeichen „von dir geändert“ (e = 1).
   Der Import füllt nur Leeres: ein vorhandener oder bearbeiteter Text und vorhandene Bilder bleiben, wie sie sind. Die Werte aus der GPX-Datei (Strecke, Aufstieg) gelten.
   Speicher (kv, Teil der Sicherung):  guidetext:<Buch> = { t: { <Buchtour>: { t, o?, e } }, b?: { t, o?, e } }   guideimg:<Buch> = { <Buchtour>: [Daten-Adresse JPEG, …] }
   Läuft im Browser (globales `FuehrerText`) und in Node. */
(function (root) {
  const node = typeof module !== 'undefined' && module.exports;
  const TEXT_MAX = 20000;                    // Zeichen je Beschreibung
  const BILD_MAX = 6;                        // Bilder je Buchtour
  const BILD_PX = 600, BILD_ZEICHEN = 80000; // gespeicherte Bilder: längste Kante, Ziel (Zeichen der Daten-Adresse, ≈ 60 KB)
  const BILD_MAX_ZEICHEN = 120000;           // so lang darf die Daten-Adresse eines gespeicherten Bilds höchstens sein
  const GESAMT_ZEICHEN = 40000000;           // alle Bilder aller Bücher im Gerät zusammen (damit die Sicherung handhabbar bleibt)
  const EXPORT_PX = 400, EXPORT_ZEICHEN = 47000;      // Bilder in der Austauschdatei: 400 px, ≈ 35 KB
  const EXPORT_GESAMT = 60000000;            // Bilder in der Austauschdatei insgesamt (Zeichen der Daten-Adressen); darüber bleiben weitere Bilder draußen
  const IMPORT_BILD_ZEICHEN = 300000;        // Daten-Adresse eines Bilds in der Austauschdatei (größere werden übersprungen)
  const ZIP_TEXT_MAX = 400000;               // Bytes einer Textdatei in der ZIP-Datei (größere werden übersprungen)
  const DATA_RX = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/;

  /* ---------- Text ---------- */
  /** Beschreibung bereinigen: Zeilenenden vereinheitlichen, Steuerzeichen raus, Leerraum am Zeilenende, höchstens eine Leerzeile in Folge, auf TEXT_MAX kürzen. */
  function textSauber(t) {
    t = String(t == null ? '' : t).replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    t = t.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, '');
    t = t.split('\n').map(z => z.replace(/\s+$/, '')).join('\n');
    t = t.replace(/\n{3,}/g, '\n\n').trim();
    return t.slice(0, TEXT_MAX).replace(/\s+$/, '');
  }
  const gross = c => c === c.toUpperCase() && c !== c.toLowerCase();
  const buchstabe = c => /\p{L}/u.test(c);
  /** Überschrift = Zeile in Großbuchstaben (ein Zusatz in Klammern darf klein sein: „START UND ANREISE (laut Broschüre)“). */
  function ueberschrift(zeile) {
    const z = String(zeile).trim();
    if (!z || z.length > 110 || '-•*'.includes(z[0]) || /[.:,]$/.test(z)) return false;
    const kopf = z.split(/\s\(/)[0];
    if (kopf.includes(':')) return false;
    const b = [...kopf].filter(buchstabe);
    return b.length >= 4 && b.every(gross);
  }
  const KLEIN = new Set(['bedeutet', 'und', 'von', 'laut', 'der', 'die', 'das', 'zu', 'im', 'in', 'am', 'an', 'auf', 'mit', 'für', 'vom', 'zum', 'zur', 'bei', 'nach', 'oder', 'des']);
  /** Überschrift in Großbuchstaben lesbar machen: „TIPPS UND BESONDERHEITEN“ → „Tipps und Besonderheiten“ (Wörter mit Punkt, z. B. Adressen, klein). */
  function schoen(kopf) {
    const m0 = /^([\s\S]*?)(\s\([\s\S]*)?$/.exec(kopf), rest = m0[2] || '', teile = m0[1].split(/(\s+)/), out = [];
    teile.forEach((w, i) => {
      if (!w.trim()) { out.push(w); return; }
      const m = /^([„“"(]*)([\s\S]*?)([“”")]*)$/.exec(w); let core = m[2];
      const low = core.toLowerCase();
      if (core.includes('.') || core.includes('/') || /\d/.test(core)) core = core.includes('.') ? low : core;
      else if (KLEIN.has(low) && i) core = low;
      else core = low.split('-').map(x => x.slice(0, 1).toUpperCase() + x.slice(1)).join('-');
      out.push(m[1] + core + m[3]);
    });
    return out.join('') + rest;
  }
  const schluesselText = s => String(s == null ? '' : s).replace(/[^\p{L}\p{N}_]+/gu, '').toLowerCase().replace(/ß/g, 'ss');
  /** Text in Abschnitte teilen: [{ titel, text, quellen }]. Ohne erkennbare Überschrift: ein Abschnitt mit dem ganzen Text. Text vor der ersten Überschrift ist der Einstieg (titel ''),
      die Kopfzeile „01 – Tourname“ davor entfällt (steht schon als Titel da). Der Abschnitt „Quellen“ wird immer offen gezeigt. */
  function abschnitte(text, titel) {
    let zeilen = String(text == null ? '' : text).split('\n');
    if (zeilen.length && zeilen[0].trim()) {
      const z0 = zeilen[0].trim(), n0 = schluesselText(z0), nt = schluesselText(titel || '');
      if (/^\d+\s*[–—-]/.test(z0) || (nt && n0.includes(nt) && z0.length < String(titel || '').length + 12)) zeilen = zeilen.slice(1);
    }
    const out = []; let cur = { titel: '', zeilen: [], quellen: false };
    for (const z of zeilen) {
      if (ueberschrift(z)) { out.push(cur); const kopf = z.trim(); cur = { titel: schoen(kopf), zeilen: [], quellen: kopf.toLowerCase().startsWith('quellen') }; }
      else cur.zeilen.push(z);
    }
    out.push(cur);
    // „Quelle: …“ als Schlusszeile ohne eigene Überschrift: ab dieser Zeile ein eigener Abschnitt „Quellen“
    if (!out.some(a => a.quellen)) {
      const letzte = out[out.length - 1], k = letzte.zeilen.findIndex(z => /^\s*Quellen?\s*:/.test(z));
      if (k >= 0) { out.push({ titel: 'Quellen', zeilen: letzte.zeilen.slice(k), quellen: true }); letzte.zeilen = letzte.zeilen.slice(0, k); }
    }
    const res = [];
    for (const a of out) { const t = a.zeilen.join('\n').replace(/^\n+|\n+$/g, '').trim(); if (t || a.titel) res.push({ titel: a.titel, text: t, quellen: a.quellen }); }
    if (!res.length && String(text == null ? '' : text).trim()) res.push({ titel: '', text: String(text).trim(), quellen: false });
    return res;
  }
  /** Vergleichsschlüssel für die Suche: klein, ohne Akzente (ä = a), ß = ss. */
  const normal = s => String(s == null ? '' : s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ß/g, 'ss');
  /** Findet die Suche (mindestens 2 Zeichen) den Text? */
  function treffer(text, q) { const n = normal(q).trim().slice(0, 80); return n.length >= 2 && !!text && normal(text).includes(n); }

  /* ---------- Einträge (Text mit Stand aus dem Import und Kennzeichen) ---------- */
  const leer = r => !r || !String(r.t || '').trim();
  /** Neue Fassung speichern: ein Text, der dem Stand aus dem Import entspricht, gilt wieder als unverändert. Gibt den neuen Eintrag zurück (null = Text leer und kein Importstand: Eintrag entfällt). */
  function setzeText(rec, text) {
    const t = textSauber(text), o = rec && typeof rec.o === 'string' ? rec.o : null;
    if (!t && o == null) return null;
    const e = { t, e: o != null && t === o ? 0 : 1 }; if (o != null) e.o = o;
    return e;
  }
  /** Aus dem Import wiederherstellen (nur mit Importstand). Gibt den neuen Eintrag zurück, sonst null. */
  const stelleWieder = rec => (rec && typeof rec.o === 'string' && rec.o ? { t: rec.o, o: rec.o, e: 0 } : null);
  const kannWieder = rec => !!(rec && typeof rec.o === 'string' && rec.o && rec.t !== rec.o);
  /** Import: nur Leeres füllen. Gibt den neuen Eintrag zurück, wenn gefüllt wird, sonst null. */
  function fuelleText(rec, text) {
    const t = textSauber(text); if (!t) return null;
    return leer(rec) && !(rec && rec.e) ? { t, o: t, e: 0 } : null;
  }
  const lesEintrag = r => (r && typeof r === 'object' && typeof r.t === 'string' ? Object.assign({ t: textSauber(r.t), e: r.e ? 1 : 0 }, typeof r.o === 'string' ? { o: textSauber(r.o) } : {}) : null);
  const sauber = o => { const out = { t: {} }; if (!o || typeof o !== 'object') return out; for (const k of Object.keys(o.t || {})) { const e = lesEintrag(o.t[k]); if (e && (e.t || e.o)) out.t[k] = e; } const b = lesEintrag(o.b); if (b && (b.t || b.o)) out.b = b; return out; };
  /** Zwei Speicherstände (guidetext) zusammenführen, ohne Vorhandenes zu ändern (Sicherung einspielen, Bücher zusammenführen): nur leere Stellen aus `neu` füllen. Gibt { wert, geaendert } zurück. */
  function mischeText(alt, neu) {
    const a = sauber(alt), n = sauber(neu); let ch = false;
    for (const k of Object.keys(n.t)) if (leer(a.t[k]) && !(a.t[k] && a.t[k].e) && !leer(n.t[k])) { a.t[k] = n.t[k]; ch = true; }
    if (n.b && !leer(n.b) && leer(a.b) && !(a.b && a.b.e)) { a.b = n.b; ch = true; }
    return { wert: a, geaendert: ch };
  }

  /* ---------- Bilder ---------- */
  const istAdresse = (s, max) => typeof s === 'string' && s.length <= (max || IMPORT_BILD_ZEICHEN) && DATA_RX.test(s);
  /** Gespeicherte Bilder einer Buchtour bereinigen: nur gültige Daten-Adressen, höchstens BILD_MAX. */
  const lesBilder = l => (Array.isArray(l) ? l : []).filter(s => istAdresse(s, BILD_MAX_ZEICHEN * 3)).slice(0, BILD_MAX);
  const saubereBilder = o => { const out = {}; if (o && typeof o === 'object') for (const k of Object.keys(o)) { const l = lesBilder(o[k]); if (l.length) out[k] = l; } return out; };
  const zeichen = o => { let s = 0; for (const k of Object.keys(o || {})) for (const x of o[k] || []) s += x.length; return s; };
  /** Zwei Speicherstände (guideimg) zusammenführen: nur Buchtouren ohne Bilder bekommen die aus `neu`. Gibt { wert, geaendert } zurück. */
  function mischeBilder(alt, neu) {
    const a = saubereBilder(alt), n = saubereBilder(neu); let ch = false;
    for (const k of Object.keys(n)) if (!(a[k] && a[k].length)) { a[k] = n[k]; ch = true; }
    return { wert: a, geaendert: ch };
  }
  /** Kann ein weiteres Bild (Zeichen) zu dieser Buchtour? → null oder der Grund. liste: Bilder der Buchtour; gesamt: Zeichen aller Bilder im Gerät. */
  function platzFuer(liste, gesamt, laenge) {
    if ((liste || []).length >= BILD_MAX) return 'Mehr als ' + BILD_MAX + ' Bilder je Buchtour sind nicht möglich';
    if ((gesamt || 0) + laenge > GESAMT_ZEICHEN) return 'Der Speicher für Wanderführer-Bilder ist voll (höchstens ' + Math.round(GESAMT_ZEICHEN / 1e6) + ' Mio. Zeichen, etwa ' + Math.round(GESAMT_ZEICHEN / BILD_ZEICHEN) + ' Bilder)';
    return null;
  }
  /** Bild in der Liste verschieben (delta −1 = nach vorn, +1 = nach hinten); das erste Bild ist das Titelbild. Gibt die neue Liste zurück (die alte, wenn es nicht geht). */
  function verschiebe(liste, i, delta) {
    const j = i + delta; if (i < 0 || i >= liste.length || j < 0 || j >= liste.length) return liste.slice();
    const l = liste.slice(); [l[i], l[j]] = [l[j], l[i]]; return l;
  }
  const entferne = (liste, i) => liste.filter((_, k) => k !== i);

  /* ---------- Bücher zusammenführen: Texte und Bilder wandern mit ---------- */
  /** Texte der Quelle ins Ziel: abbild { Buchtour der Quelle: Buchtour im Ziel }; gefüllt wird nur Leeres. Der Buchtext des Ziels bleibt, hat es keinen, kommt der der Quelle. Gibt { wert, geaendert } zurück. */
  function uebertrageText(ziel, quelle, abbild) {
    const z = sauber(ziel), q = sauber(quelle); let ch = false;
    for (const von of Object.keys(q.t)) { const nach = abbild && abbild[von]; if (nach && leer(z.t[nach]) && !(z.t[nach] && z.t[nach].e) && !leer(q.t[von])) { z.t[nach] = q.t[von]; ch = true; } }
    if (q.b && !leer(q.b) && leer(z.b) && !(z.b && z.b.e)) { z.b = q.b; ch = true; }
    return { wert: z, geaendert: ch };
  }
  function uebertrageBilder(ziel, quelle, abbild) {
    const z = saubereBilder(ziel), q = saubereBilder(quelle); let ch = false;
    for (const von of Object.keys(q)) { const nach = abbild && abbild[von]; if (nach && !(z[nach] && z[nach].length)) { z[nach] = q[von]; ch = true; } }
    return { wert: z, geaendert: ch };
  }
  /** Abbildung { Buchtour der Quelle: Buchtour im Ziel } aus dem Plan von FuehrerDatei.planeZusammen (idMap[Quelle]): neue Stelle (neu) oder vorhandene gleiche Buchtour (mit). */
  function abbildAus(idMapQuelle) { const m = {}; for (const k of Object.keys(idMapQuelle || {})) { const x = idMapQuelle[k]; const z = x && (x.neu || x.mit); if (z) m[k] = z; } return m; }

  /* ---------- Austauschdatei ---------- */
  /** Beschreibung aus einer Datei: Text oder ''. */
  const dateiText = t => (typeof t === 'string' ? textSauber(t) : '');
  /** Bilder einer Buchtour aus der Datei: gültige Daten-Adressen, höchstens BILD_MAX; `platz` { rest } begrenzt alle Bilder der Datei zusammen (Zeichen). Gibt { liste, weg } zurück. */
  function dateiBilder(l, platz) {
    const liste = []; let weg = 0;
    for (const s of Array.isArray(l) ? l : []) {
      if (liste.length >= BILD_MAX) { weg++; continue; }
      if (!istAdresse(s, IMPORT_BILD_ZEICHEN)) { weg++; continue; }
      if (platz && s.length > platz.rest) { weg++; continue; }
      if (platz) platz.rest -= s.length;
      liste.push(s);
    }
    return { liste, weg };
  }
  /** Bilder einer Buchtour für den Export: nur gültige, höchstens BILD_MAX, innerhalb der Gesamtgrenze (platz { rest }). */
  function exportBilder(l, platz) { return dateiBilder(l, platz).liste; }

  /* ---------- ZIP-Datei (Ordner je Buchtour: <Nr> - <Tour>/{Beschreibung.txt, *.gpx, Titelbild.jpg}) ---------- */
  const zn = n => String(n).replace(/\\/g, '/');
  const verz = n => { n = zn(n); const i = n.lastIndexOf('/'); return i < 0 ? '' : n.slice(0, i); };
  const basis = n => zn(n).split('/').pop();
  const verborgen = n => zn(n).split('/').some(p => p && (p.startsWith('.') || p === '__MACOSX'));
  const natuerlich = (a, b) => String(a).localeCompare(String(b), 'de', { numeric: true, sensitivity: 'base' });
  /** Zu jeder GPX-Datei der ZIP-Datei: Textdatei und Bilder im selben Unterordner (nur, wenn dort genau eine GPX-Datei liegt – sonst gehört nichts eindeutig dazu; lose Dateien im Hauptordner gehören dem Buch).
      Dazu der Buchtext (00-Übersicht.txt o. ä. in einem Ordner ohne GPX-Datei). namen: Dateinamen mit Pfad. Gibt { touren: { gpx: { text: Name|null, bilder: [Namen, Titelbild zuerst] } }, buchtext: Name|null, imTourordner: Menge der Bildnamen in Tourordnern } zurück. */
  function zipZuordnung(namen) {
    const alle = (namen || []).filter(n => !/\/$/.test(zn(n)) && !verborgen(n)), gpx = alle.filter(n => /\.gpx$/i.test(n));
    const out = { touren: {}, buchtext: null, imTourordner: new Set() };
    const gpxVerz = new Set(gpx.map(verz));
    for (const g of gpx) {
      const d = verz(g); if (!d) continue;
      const mine = alle.filter(n => verz(n) === d);
      if (mine.filter(n => /\.gpx$/i.test(n)).length !== 1) continue;
      const txt = mine.filter(n => /\.(txt|md)$/i.test(n)).sort((a, b) => ((/^beschreibung/i.test(basis(a)) ? 0 : 1) - (/^beschreibung/i.test(basis(b)) ? 0 : 1)) || natuerlich(zn(a), zn(b)))[0] || null;
      const bild = mine.filter(n => /\.(jpe?g|png)$/i.test(n)).sort((a, b) => ((/(titel|cover)/i.test(basis(a)) ? 0 : 1) - (/(titel|cover)/i.test(basis(b)) ? 0 : 1)) || natuerlich(basis(a), basis(b))).slice(0, BILD_MAX);
      out.touren[g] = { text: txt, bilder: bild }; bild.forEach(b => out.imTourordner.add(b));
    }
    const kand = alle.filter(n => /\.(txt|md)$/i.test(n) && !gpxVerz.has(verz(n)) && /^(00|übersicht|uebersicht|überblick|ueberblick)/i.test(basis(n)))
      .sort((a, b) => (zn(a).split('/').length - zn(b).split('/').length) || natuerlich(zn(a), zn(b)));
    out.buchtext = kand[0] || null;
    return out;
  }
  /** Text aus Bytes: UTF-8 (mit oder ohne Kennzeichen), sonst Windows-1252. */
  function textLesen(bytes) {
    try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes).replace(/^﻿/, ''); }
    catch (e) { return new TextDecoder('windows-1252').decode(bytes); }
  }

  const api = { TEXT_MAX, BILD_MAX, BILD_PX, BILD_ZEICHEN, BILD_MAX_ZEICHEN, GESAMT_ZEICHEN, EXPORT_PX, EXPORT_ZEICHEN, EXPORT_GESAMT, IMPORT_BILD_ZEICHEN, ZIP_TEXT_MAX,
    textSauber, ueberschrift, schoen, abschnitte, normal, treffer, leer, setzeText, stelleWieder, kannWieder, fuelleText, sauber, mischeText,
    istAdresse, lesBilder, saubereBilder, zeichen, mischeBilder, platzFuer, verschiebe, entferne, uebertrageText, uebertrageBilder, abbildAus, dateiText, dateiBilder, exportBilder, zipZuordnung, textLesen };
  if (node) module.exports = api; else root.FuehrerText = api;
})(typeof window !== 'undefined' ? window : globalThis);
