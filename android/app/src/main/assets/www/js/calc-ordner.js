'use strict';
/* Ordner für geplante Touren (2.25.0), Rechenlogik ohne Oberfläche.
   Die Zugehörigkeit steht an der Tour (Feld „folder“ = Ordnername, fehlt = „Ohne Ordner“), die Liste der Ordner in kv „folders“ (damit auch leere Ordner bleiben).
   Gezeigt werden immer beide zusammen: alle Namen aus der Liste und alle, die eine Tour trägt (so geht nach einer Sicherung ohne Liste kein Ordner verloren).
   Namen sind eindeutig ohne Rücksicht auf Groß- und Kleinschreibung und doppelte Leerzeichen; Tourennamen allein sind nie Grundlage der Doppelt-Prüfung. */
(function (root) {
  const MAX_ORDNER = 60, MAX_TOUR = 120, OHNE = 'Ohne Ordner';
  const bereinige = s => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
  const schluessel = s => bereinige(s).toLocaleLowerCase('de');
  const sortiere = l => l.slice().sort((a, b) => a.localeCompare(b, 'de', { sensitivity: 'base', numeric: true }) || (a < b ? -1 : a > b ? 1 : 0));
  /** Alle Ordnernamen: Liste und Touren zusammen, ohne Doppelte (gleicher Schlüssel: die erste Schreibweise), alphabetisch. */
  function alle(liste, touren) {
    const seen = new Map();
    for (const n of (Array.isArray(liste) ? liste : []).concat((touren || []).map(t => t && t.folder)))
      { const b = bereinige(n).slice(0, MAX_ORDNER); if (b && !seen.has(schluessel(b))) seen.set(schluessel(b), b); }
    return sortiere([...seen.values()]);
  }
  /** Name eines Ordners prüfen. vorhandene = alle Ordnernamen, selbst = der Ordner, der gerade umbenannt wird (darf sich selbst auch in anderer Schreibweise heißen).
      Gibt { name } oder { fehler: '<Grund>' } zurück. */
  function pruefeOrdner(name, vorhandene, selbst) {
    const n = bereinige(name);
    if (!n) return { fehler: 'Der Name ist leer' };
    if (n.length > MAX_ORDNER) return { fehler: 'Der Name ist zu lang (höchstens ' + MAX_ORDNER + ' Zeichen)' };
    if (schluessel(n) === schluessel(OHNE)) return { fehler: '„' + OHNE + '“ ist kein Ordnername' };
    const k = schluessel(n);
    if ((vorhandene || []).some(v => schluessel(v) === k && (selbst == null || schluessel(v) !== schluessel(selbst)))) return { fehler: 'Einen Ordner „' + n + '“ gibt es schon' };
    return { name: n };
  }
  function pruefeTour(name) {
    const n = bereinige(name);
    if (!n) return { fehler: 'Der Name ist leer' };
    if (n.length > MAX_TOUR) return { fehler: 'Der Name ist zu lang (höchstens ' + MAX_TOUR + ' Zeichen)' };
    return { name: n };
  }
  /** Gruppen für die Anzeige: Ordner alphabetisch (auch leere), danach „Ohne Ordner“ (name = null). Touren behalten ihre Reihenfolge. */
  function gruppen(liste, touren) {
    const namen = alle(liste, touren), idx = new Map(namen.map((n, i) => [schluessel(n), i]));
    const out = namen.map(n => ({ name: n, touren: [] })), ohne = { name: null, touren: [] };
    for (const t of touren) { const k = t.folder ? idx.get(schluessel(t.folder)) : undefined; (k == null ? ohne : out[k]).touren.push(t); }
    return out.concat([ohne]);
  }
  /** Ordnerliste nach dem Umbenennen (sortiert) bzw. Löschen. */
  const umbenannt = (liste, alt, neu) => alle((liste || []).map(n => schluessel(n) === schluessel(alt) ? neu : n));
  const entfernt = (liste, name) => alle((liste || []).filter(n => schluessel(n) !== schluessel(name)));
  const hat = (t, name) => !!t.folder && schluessel(t.folder) === schluessel(name);
  /** Sicherung einspielen: Ordnerliste beider vereinigen. */
  const vereinige = (a, b) => alle((Array.isArray(a) ? a : []).concat(Array.isArray(b) ? b : []));
  const api = { MAX_ORDNER, MAX_TOUR, OHNE, bereinige, schluessel, alle, pruefeOrdner, pruefeTour, gruppen, umbenannt, entfernt, hat, vereinige };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.OrdnerCalc = api;
})(typeof window !== 'undefined' ? window : globalThis);
