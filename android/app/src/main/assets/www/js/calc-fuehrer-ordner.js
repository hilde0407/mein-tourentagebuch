'use strict';
/* Ordner für Wanderführer-Bücher (2.46.0), Rechenlogik ohne Oberfläche – gleiche Regeln wie in Meine Touren (app/wanderfuehrer.py, Tabellen guide_folders und guide_book_folder)
   und wie die Ordner geplanter Touren (js/calc-ordner.js, dessen Namensregeln hier gelten).
   Die Zugehörigkeit steht am Buch (Feld „ordner“ = Ordnername, fehlt = „Ohne Ordner“; so steht sie auch in der Wanderführer-Datei, die Meine Touren schon liest und schreibt),
   die Liste aller Ordner in kv „guideFolders“ (damit auch leere Ordner bleiben; in der Datei optional als „ordnerListe“). Gezeigt werden immer beide zusammen.
   Namen sind eindeutig ohne Rücksicht auf Groß-/Kleinschreibung und doppelte Leerzeichen (schluessel). Ordner stehen alphabetisch (2 vor 10), „Ohne Ordner“ zuletzt. */
(function (root) {
  const node = typeof module !== 'undefined' && module.exports;
  const O = node ? require('./calc-ordner.js') : root.OrdnerCalc;
  const OHNE = O.OHNE, MAX = O.MAX_ORDNER, OHNE_KEY = '\u0001';
  const bereinige = O.bereinige, schluessel = O.schluessel;
  const sk = n => schluessel(bereinige(n).slice(0, MAX));      // wie O.alle: längere Namen (Dateien vor 2.46.0 ließen 120 Zeichen zu) zählen gekürzt
  /** Name eines Ordners aus einer Datei oder Sicherung: bereinigt, höchstens MAX Zeichen; leer oder „Ohne Ordner“ gibt ''. */
  function lesName(s) {
    if (typeof s !== 'string') return '';
    const n = bereinige(s).slice(0, MAX).trim();
    return !n || schluessel(n) === schluessel(OHNE) ? '' : n;
  }
  /** Liste aus einer Datei: nur Texte, bereinigt, ohne Doppelte (die erste Schreibweise gilt), höchstens 200. */
  function lesListe(l) {
    if (!Array.isArray(l)) return [];
    const seen = new Map();
    for (const x of l.slice(0, 1000)) { const n = lesName(x); if (n && !seen.has(schluessel(n))) seen.set(schluessel(n), n); }
    return [...seen.values()].slice(0, 200);
  }
  /** Alle Ordnernamen: gespeicherte Liste und die Ordner der Bücher zusammen, alphabetisch, ohne Doppelte. */
  const alle = (liste, buecher) => O.alle(liste, (buecher || []).map(b => ({ folder: b && b.ordner })));
  const hat = (b, name) => !!b && !!b.ordner && sk(b.ordner) === sk(name);
  /** Gruppen für die Anzeige: [{ name, eintraege }] für jeden Ordner aus `namen` (auch leere), danach „Ohne Ordner“ (name = null).
      eintraege: Liste von Dingen mit Feld buch (Buch mit Feld ordner), z. B. das Ergebnis von Fuehrer.ansicht; die Reihenfolge bleibt. */
  function gruppen(namen, eintraege) {
    const idx = new Map((namen || []).map((n, i) => [sk(n), i]));
    const out = (namen || []).map(n => ({ name: n, eintraege: [] })), ohne = { name: null, eintraege: [] };
    for (const e of eintraege || []) { const k = e.buch && e.buch.ordner ? idx.get(sk(e.buch.ordner)) : undefined; (k == null ? ohne : out[k]).eintraege.push(e); }
    return out.concat([ohne]);
  }
  /** Schlüssel zum Merken des eingeklappten Zustands (name = null: „Ohne Ordner“). */
  const zuSchluessel = name => (name == null ? OHNE_KEY : schluessel(name));
  /** Zahl am Ordnerkopf: bei Suche die Treffer, sonst alle Bücher des Ordners. Gibt { zahl, text }. */
  function zaehler(gesamt, treffer, suche) {
    return suche ? { zahl: treffer, text: treffer + ' Treffer' } : { zahl: gesamt, text: gesamt + (gesamt === 1 ? ' Buch' : ' Bücher') };
  }
  /** Gespeicherten Zustand „zu“ prüfen: Liste von Schlüsseln. */
  const zuListe = l => (Array.isArray(l) ? l.filter(x => typeof x === 'string') : []);
  /** Spiegelt `name` auf die schon bekannte Schreibweise (gleicher Schlüssel), sonst die bereinigte. bekannt: Map Schlüssel → Name; neue Namen werden eingetragen. */
  function kanon(name, bekannt) {
    const n = lesName(name); if (!n) return '';
    const k = schluessel(n); if (!bekannt.has(k)) bekannt.set(k, n);
    return bekannt.get(k);
  }
  /** Sicherung einspielen: beide Listen vereinigen (die eigene Schreibweise zuerst). */
  const vereinige = (a, b) => O.vereinige(a, lesListe(b));
  const api = { OHNE, OHNE_KEY, MAX, lesName, lesListe, alle, hat, gruppen, zuSchluessel, zaehler, zuListe, kanon, vereinige,
    schluessel, bereinige, pruefeOrdner: O.pruefeOrdner, umbenannt: O.umbenannt, entfernt: O.entfernt };
  if (node) module.exports = api; else root.FuehrerOrdner = api;
})(typeof window !== 'undefined' ? window : globalThis);
