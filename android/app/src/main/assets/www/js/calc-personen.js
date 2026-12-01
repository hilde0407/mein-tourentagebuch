'use strict';
/* Rechenlogik ohne Oberfläche: Fotos mit Personen (2.28.1). Die Hülle sucht Gesichter (seit 2.39.0 Google ML Kit Face Detection, gebündelt, nur auf dem Gerät); das ist ein Vorschlag.
   Hier steht, wann ein Foto als „mit Person“ gilt, wann neu gesucht wird, was die Nutzerin von Hand korrigiert hat und wie die Diagnose den Befund beschreibt.
   Am Foto: faces (Zahl erkannter Gesichter, null = noch nicht geprüft, -1 = Fehler), fv (Stand der Erkennung), fman (true = von dir als Person markiert,
   false = von dir als „keine Person“ markiert, fehlt = gilt die Erkennung). Von Hand gesetztes gilt immer, die Erkennung überschreibt es nie.
   Läuft im Browser (globales `PersonenCalc`) und in Node. */
(function (root) {
  const node = typeof module !== 'undefined' && module.exports;

  /** Stand der Erkennung (gleich FacePlan.VERSION der Hülle): 1 = nur Vorschaubild, 2 = alter FaceDetector mit Ausschnitten,
      3 = ML Kit mit Plausibilitätsfilter (2.39.0). Ältere Stände gelten als überholt und werden einmal neu gesucht. */
  const VERSION = 3;
  /** Höchstens so viele Fotos je Durchlauf nachprüfen (Dialog: im Hintergrund, nacheinander). */
  const MAX_NACH = 120;

  /** Gilt das Foto als „mit Person“? Von Hand gesetztes vor Erkennung. */
  const mitPerson = p => !!p && (p.fman === true || (p.fman !== false && p.faces > 0));
  const ohnePerson = p => !mitPerson(p);
  /** Muss die Erkennung (neu) laufen? Nie bei Videos und nie bei Foto mit Handwahl (die Wahl von Hand gilt immer und bleibt). Neu bei: nie geprüft, Fehler,
      oder Ergebnis eines älteren Stands (fv < VERSION), und zwar auch bei „1 Gesicht“: der alte FaceDetector lieferte viele Falschtreffer in Landschaft und übersah
      kleine Gesichter. Das neue Ergebnis ersetzt faces und fv; fman wird nie berührt. */
  const braucht = p => !!p && !p.video && p.fman !== true && p.fman !== false && (p.faces == null || p.faces < 0 || (p.fv || 1) < VERSION);
  /** Was am Foto zu speichern ist, wenn die Hülle n meldet; null bei Fehler (nicht merken, später wieder versuchen). */
  const ergebnis = n => (typeof n === 'number' && isFinite(n) && n >= 0) ? { faces: Math.min(4, Math.floor(n)), fv: VERSION } : null;
  /** Handwahl: wert true = Person, false = keine Person. */
  const handwahl = wert => ({ fman: !!wert });

  /** Hinweis an der Kachel; leer ohne Person. */
  const hinweis = p => !mitPerson(p) ? '' : p.fman === true ? 'Von dir als Person markiert – Rechte der Personen beachten' : 'Gesicht erkannt – Rechte der Personen beachten';
  /** Beschriftung des Korrekturknopfs. */
  const korrektur = p => mitPerson(p) ? 'Keine Person' : 'Person markieren';
  const korrekturLabel = (p, name) => 'Foto ' + (name || '') + (mitPerson(p) ? ': keine Person' : ': Person markieren');

  /** Vorschlag „alle ohne Person“: Fotos, keine Videos, nie eines mit Person, höchstens max. */
  const ohnePersonIds = (fotos, max) => (fotos || []).filter(p => !p.video && ohnePerson(p)).slice(0, max > 0 ? max : 60).map(p => p.id);
  /** Stand für eine Zeile: „2 von 12 Fotos mit Person (1 von dir markiert), 3 noch nicht geprüft“. */
  function stand(fotos) {
    const f = (fotos || []).filter(p => !p.video);
    const mit = f.filter(mitPerson).length, hand = f.filter(p => p.fman === true).length, offen = f.filter(braucht).length;
    return { n: f.length, mit, hand, offen };
  }

  const pct = v => Math.round(v * 100) + ' %';
  /** Zeilen der Diagnose zu einem Ergebnis der Hülle (photoFacesInfo). */
  function diagnose(info) {
    if (!info || info.n == null || info.n < 0) return ['Das Foto konnte nicht geprüft werden (' + ((info && info.fehler) || 'Fehler') + ').'];
    const z = [];
    const t = info.treffer || [];
    z.push(t.length ? (t.length === 1 ? '1 Gesicht gefunden.' : t.length + ' Gesichter gefunden.') : 'Kein Gesicht gefunden.');
    z.push('Geprüft in ' + info.geprueft + ' Pixeln (Foto ' + info.w + ' × ' + info.h + '), ' + info.durchgaenge + ' Durchgänge in ' + (Math.round(info.ms / 100) / 10).toString().replace('.', ',') + ' s.');
    if (info.abgebrochen) z.push('Zeitgrenze erreicht: nicht alle Ausschnitte wurden geprüft.');
    t.forEach((x, i) => z.push((i + 1) + '. Gesicht: ' + (x.c != null ? 'Sicherheit ' + pct(x.c) : 'Breite ' + pct(x.b || 0) + ' der langen Seite, Kopfdrehung ' + Math.round(x.yaw || 0) + ' Grad') + ', ' + x.stufe + '.'));
    const GRUND = { klein_px: 'zu klein', klein_rel: 'zu klein im Bild', format: 'Form passt nicht', winkel: 'Kopf zu stark gedreht', flaeche: 'füllt das ganze Bild', landmarken: 'Augen, Nase oder Mund fehlen', augenabstand: 'Augenabstand passt nicht', landmarken_ausserhalb: 'Merkmale außerhalb', ungueltig: 'ungültig' };
    const vw = Object.keys(info.verworfen || {});
    if (vw.length) z.push(vw.reduce((a, k) => a + info.verworfen[k], 0) + ' Treffer als unplausibel verworfen (' + vw.map(k => (GRUND[k] || k) + ': ' + info.verworfen[k]).join(', ') + ').');
    if (!t.length) z.push('Gefunden werden Gesichter, die zu mehr als etwa 2 % der Bildbreite sichtbar sind und von vorn oder leicht von der Seite kommen. Wanderer von hinten, mit Hut oder Sonnenbrille, im Gegenlicht oder ganz klein im Bild erkennt die Erkennung nicht.');
    return z;
  }

  const api = { VERSION, MAX_NACH, mitPerson, ohnePerson, braucht, ergebnis, handwahl, hinweis, korrektur, korrekturLabel, ohnePersonIds, stand, diagnose };
  if (node) module.exports = api; else root.PersonenCalc = api;
})(typeof window !== 'undefined' ? window : globalThis);
