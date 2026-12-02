'use strict';
/* 2.41.0: Rechenlogik ohne Oberfläche für den Kommentar zu einem Foto (oder Video). Ein Foto hat genau einen Kommentar (Text, höchstens 500 Zeichen
   beim Schreiben). Er steht im Feld `note` des Foto-Eintrags (Speicher „photos“; dasselbe Feld füllt „Foto mit Kommentar“ beim Aufzeichnen).
   Früher gab es zusätzlich eine Liste je Foto im kv-Eintrag „comments“ ({ Foto-Nr: [{ id, ts, text }] }, nur in der Erzählung): Sie wird beim Start
   (und nach dem Einspielen einer Sicherung) in `note` übernommen, ohne Verlust – siehe migrieren(). Läuft im Browser (globales `FotoKommentarCalc`) und in Node. */
(function (root) {
  const node = typeof module !== 'undefined' && module.exports;
  const MAX = 500;

  /** Text vereinheitlichen: Zeilenenden \n, Leerraum am Rand weg; Nicht-Text → ''. */
  function norm(s) { return (typeof s === 'string' ? s : s == null ? '' : String(s)).replace(/\r\n?/g, '\n').trim(); }
  /** Auf höchstens max Zeichen kürzen (ohne ein Zeichenpaar zu zerreißen). */
  function kuerzen(s, max) {
    s = norm(s); max = max || MAX;
    if (s.length <= max) return s;
    let t = s.slice(0, max); const c = t.charCodeAt(t.length - 1);
    if (c >= 0xD800 && c <= 0xDBFF) t = t.slice(0, -1);
    return t.trim();
  }
  /** Zähler unter dem Textfeld: { n, max, rest, text: '12 / 500', voll }. Ist ein übernommener Kommentar länger als max, gilt seine Länge als Grenze. */
  function zaehler(text, max) {
    const n = String(text == null ? '' : text).length, m = Math.max(max || MAX, n);
    return { n, max: m, rest: m - n, text: n + ' / ' + m, voll: n >= m };
  }
  /** Zwei Kommentare zu einem: gleich oder enthalten → der längere; sonst untereinander (Leerzeile). */
  function zusammen(a, b) {
    const x = norm(a), y = norm(b);
    if (!y) return x; if (!x) return y;
    if (x.includes(y)) return x; if (y.includes(x)) return y;
    return x + '\n\n' + y;
  }
  /** Der Kommentar eines Foto-Eintrags ('' wenn keiner). */
  function von(p) { return p ? norm(p.note) : ''; }
  /** Kommentar-Liste der alten Form ([{ ts, text }]) in der Reihenfolge ihrer Zeit zu einem Text. */
  function ausListe(list) {
    return (Array.isArray(list) ? list : []).filter(c => c && typeof c.text === 'string').slice().sort((a, b) => (a.ts || 0) - (b.ts || 0)).reduce((t, c) => zusammen(t, c.text), '');
  }
  /** Übernahme der alten Liste (kv „comments“) in `note`. photos: Liste oder Map/Objekt id → Foto; comments: { id: [..] }.
      Gibt { fotos: [geänderte Foto-Einträge als Kopien], rest: { id: [..] } (Einträge zu Fotos, die es (noch) nicht gibt), n: Zahl der übernommenen Listen } zurück.
      Nichts geht verloren: Ein vorhandener Kommentar bleibt, die alten Texte kommen dahinter (schon enthaltene Texte nicht doppelt). Rechnet die Eingaben nicht um. */
  function migrieren(photos, comments) {
    const get = photos instanceof Map ? id => photos.get(id) : Array.isArray(photos) ? (m => id => m.get(id))(new Map(photos.map(p => [p.id, p]))) : id => photos && photos[id];
    const fotos = [], rest = {}; let n = 0;
    Object.keys(comments || {}).forEach(id => {
      const l = comments[id], p = get(id);
      if (!p) { if (Array.isArray(l) && l.length) rest[id] = l; return; }
      n++;
      const neu = zusammen(p.note, ausListe(l));
      if (p.note !== neu) fotos.push(Object.assign({}, p, { note: neu }));
    });
    return { fotos, rest, n };
  }
  /** Zwei kv-Einträge „comments“ vereinigen (Sicherung einspielen): je Foto beide Listen, gleiche Kennungen nur einmal. */
  function vereinigeListen(a, b) {
    const out = {}; [a, b].forEach(o => Object.keys(o || {}).forEach(id => {
      const l = (out[id] = out[id] || []);
      (Array.isArray(o[id]) ? o[id] : []).forEach(c => { if (c && !l.some(x => x.id === c.id && x.text === c.text)) l.push(c); });
    }));
    return out;
  }

  const api = { MAX, norm, kuerzen, zaehler, zusammen, von, ausListe, migrieren, vereinigeListen };
  if (node) module.exports = api; else root.FotoKommentarCalc = api;
})(typeof window !== 'undefined' ? window : globalThis);
