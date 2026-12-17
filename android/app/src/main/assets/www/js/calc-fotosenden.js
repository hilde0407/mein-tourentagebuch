'use strict';
/* Rechenlogik ohne Oberfläche für „Fotos an Meine Touren senden“ (2.64.0). Netz und Oberfläche: js/fotosenden.js; die Übertragung selbst ist der Auftrag des Foto-Abgleichs
   (js/abgleich-medien.js, MedienAbgleich.mitFortschritt) – gleiche Wege, Reihenfolge, Größen (2200 px), Duplikaterkennung und Regel für in Meine Touren gelöschte Fotos.

   Senden und Abgleichen sind zwei Dinge: SENDEN schickt genau die Fotos, die du antippst, nur in eine Richtung (Tagebuch → Meine Touren), ohne Notiz und ohne Holen.
   ABGLEICHEN vergleicht beide Seiten und überträgt alles Neue in beide Richtungen (Tour: „Mit Meine Touren abgleichen …“, Einstellungen: Fotos automatisch abgleichen).

   Zustand je Foto (zustand/zustaende):
     neu          noch nicht in Meine Touren – wählbar
     vorhanden    schon in Meine Touren (gleiche Kennung, gleiche Fotonummer mtPid oder gleiche Aufnahme) – ausgegraut
     geloescht    in Meine Touren gelöscht (Server meldete „gelöscht“ oder das Foto fehlt dort, hatte aber eine Fotonummer) – kommt nicht erneut
     video        Videos gleicht man mit „Mit Meine Touren abgleichen …“ ab (Größen- und WLAN-Regeln dort) – nicht dabei
     ohneTour     das Foto gehört zu keiner Tour – ohne Tour kein Platz in Meine Touren
     tourNicht    die Tour lässt sich nicht senden (geplant, ohne Zeitstempel, Konto nur zum Ansehen, dort gelöscht) – Grund steht in der Gruppe
     tourFehlt    die Tour ist noch nicht in Meine Touren; wählbar erst, wenn „Tour mitsenden“ an ist (dann zählt das Foto als neu)
   Art der Gruppe (je Tour): 'mt' (verbunden), 'neueTour' (senden möglich), 'nichtMoeglich', 'ohne' (Fotos ohne Tour), 'dortWeg' (Tour dort gelöscht).
   Läuft im Browser (globales `FotoSendenCalc`) und in Node (tests/test_calc.js). */
(function (root) {
  const node = typeof module !== 'undefined' && module.exports;
  const M = () => node ? require('./calc-abgleich-medien.js') : root.MedienCalc;
  const S = () => node ? require('./calc-senden.js') : root.SendenCalc;

  const anz = (n, e, m) => n + ' ' + (n === 1 ? e : m);
  const AKTIV = acc => !!(acc && (acc.token || acc.open));

  /** Texte je Zustand (für aria-label und Zeilen). */
  const TEXT = { neu: 'noch nicht in Meine Touren', vorhanden: 'schon in Meine Touren', geloescht: 'in Meine Touren gelöscht', video: 'Video',
    ohneTour: 'nicht möglich: ohne Tour', tourNicht: 'nicht möglich: Tour lässt sich nicht senden', tourFehlt: 'nicht möglich: Tour fehlt in Meine Touren' };
  /** Wählbar? Nur „neu“. */
  const waehlbar = z => z === 'neu';

  /** Art einer Gruppe nach der Tour. t: Tour der App oder null; acc: Konto. Gibt { art, grund } zurück. */
  function art(t, acc) {
    if (!t) return { art: 'ohne', grund: 'Diese Fotos gehören zu keiner Tour. Ordne sie zuerst einer Tour zu (Foto öffnen → Details → Tour zuordnen).' };
    if (M().mtId(t)) return { art: 'mt', grund: '' };
    const g = S().pruefen(t, acc);
    if (g.ok) return { art: 'neueTour', grund: '' };
    return { art: 'nichtMoeglich', grund: g.grund, code: g.code };
  }

  /** Fotos nach Tour gruppieren. photos: Fotos (aus Foto-Seite oder Tour); tours: { id → Tour }; acc: Konto. Reihenfolge: Touren mit dem neuesten Foto zuerst, „ohne Tour“ zuletzt;
      Fotos einer Gruppe nach Aufnahmezeit. Gibt [{ key, tid, tour, art, grund, code, photos }] zurück. */
  function gruppiere(photos, tours, acc) {
    const m = new Map();
    for (const p of photos || []) {
      const t = p.tour && tours && tours[p.tour] ? tours[p.tour] : null, key = t ? t.id : '';
      if (!m.has(key)) m.set(key, Object.assign({ key, tid: t ? t.id : null, tour: t, photos: [] }, art(t, acc)));
      m.get(key).photos.push(p);
    }
    const out = [...m.values()];
    out.forEach(g => g.photos.sort((a, b) => (a.ts || 0) - (b.ts || 0)));
    const neu = g => g.photos.reduce((x, p) => Math.max(x, p.ts || 0), 0);
    return out.sort((a, b) => (a.tour ? 0 : 1) - (b.tour ? 0 : 1) || neu(b) - neu(a));
  }

  /** Zustand aller Fotos einer Gruppe. g: Gruppe; lokal: ALLE Fotos der Tour in der App (für die Zuordnung zur Gegenseite); r: Antwort von GET /tagebuch (nur bei art 'mt');
      mit: „Tour mitsenden“ an (nur bei art 'neueTour'). Gibt { id → Zustand } zurück. */
  function zustaende(g, lokal, r, mit) {
    const z = {};
    for (const p of g.photos) {
      if (p.video) z[p.id] = 'video';
      else if (g.art === 'ohne') z[p.id] = 'ohneTour';
      else if (g.art === 'nichtMoeglich' || g.art === 'dortWeg') z[p.id] = 'tourNicht';
      else if (g.art === 'neueTour') z[p.id] = mit ? 'neu' : 'tourFehlt';
    }
    if (g.art === 'mt' && r) {
      const plan = M().fotoPlan(lokal || g.photos, r, {}), neu = new Set(plan.senden.map(p => p.id)), weg = new Set(plan.geloescht.concat(plan.dortGeloescht).map(p => p.id));
      for (const p of g.photos) z[p.id] = p.video ? 'video' : neu.has(p.id) ? 'neu' : weg.has(p.id) ? 'geloescht' : 'vorhanden';
    }
    return z;
  }

  /** Zähler je Zustand. */
  function zaehle(z) { const c = { neu: 0, vorhanden: 0, geloescht: 0, video: 0, ohneTour: 0, tourNicht: 0, tourFehlt: 0 }; for (const k of Object.values(z)) if (k in c) c[k] += 1; return c; }
  /** Zeile unter dem Namen der Tour: „3 neu · 2 schon in Meine Touren · 1 in Meine Touren gelöscht · 1 Video“. */
  function zeile(c) {
    const p = [];
    if (c.neu) p.push(c.neu + ' noch nicht in Meine Touren');
    if (c.vorhanden) p.push(c.vorhanden + ' schon in Meine Touren');
    if (c.geloescht) p.push(c.geloescht + ' in Meine Touren gelöscht');
    if (c.video) p.push(anz(c.video, 'Video', 'Videos'));
    if (c.tourFehlt) p.push(anz(c.tourFehlt, 'Foto', 'Fotos') + ': Tour fehlt in Meine Touren');
    if (c.ohneTour) p.push(anz(c.ohneTour, 'Foto', 'Fotos') + ' ohne Tour');
    if (c.tourNicht) p.push(anz(c.tourNicht, 'Foto', 'Fotos') + ' nicht möglich');
    return p.join(' · ');
  }
  /** Beschriftung eines Fotos für Vorlesehilfen: „Foto 3 von 8, schon in Meine Touren, ausgewählt“. */
  function etikett(i, n, z, an) {
    return (z === 'video' ? 'Video ' : 'Foto ') + (i + 1) + ' von ' + n + ', ' + (TEXT[z] || '') + (waehlbar(z) ? (an ? ', ausgewählt' : ', nicht ausgewählt') : '');
  }
  /** Knopf „3 Fotos senden“ (leer: „Senden“). */
  const knopf = n => n > 0 ? anz(n, 'Foto', 'Fotos') + ' senden' : 'Senden';
  /** Zählzeile „3 von 8 ausgewählt“. */
  const gewaehlt = (n, von) => n + ' von ' + von + ' ausgewählt';

  /** Ausgewählte Fotos, die wirklich gesendet werden: nur wählbare (neu). pick: Set der Kennungen; zust: { id → Zustand }. */
  const wirksam = (pick, zust) => [...pick].filter(id => waehlbar(zust[id]));

  /** Auftrag für den Foto-Abgleich (MedienAbgleich.mitFortschritt): nur Senden, nur diese Fotos. t: Tour der App; id: Kennung in Meine Touren; r: Stand dort; fotos: zu sendende Fotos. */
  function item(t, id, r, fotos) {
    const a = M().auswahl({ holen: [], senden: fotos, videosHolen: [], videosSenden: [], darfSchreiben: true }, 'senden', {});
    return { t, id: String(id), r: r || null, lage: null, notiz: 'nichts', a, force: false, wahl: 'senden', darf: true, k: null, kA: { hier: [], senden: [], n: 0 }, nur: fotos.map(p => p.id) };
  }

  /** Rückfrage vor dem Senden: Titel und Text. n: Fotos; touren: Namen der Touren, die mitgesendet werden; mb: Datenmenge in Bytes; host/konto: Ziel. */
  function frage(n, touren, mb, host, konto) {
    const z = [anz(n, 'Foto', 'Fotos') + ' gehen an ' + host + (konto ? ' (Konto ' + konto + ')' : '') + (mb ? ', etwa ' + M().mb(mb) : '') + '. Kommentare zu den Fotos gehen mit.'];
    if (touren && touren.length) z.push((touren.length === 1 ? 'Die Tour ' : 'Die Touren ') + touren.map(x => '„' + x + '“').join(', ') + ' wird zuerst mit Strecke, Name, Notiz und Sternen gesendet.');
    return { titel: anz(n, 'Foto', 'Fotos') + ' senden?', text: z.join(' ') };
  }

  /** Rückmeldung nach dem Senden. res: Ergebnis des Auftrags { gesendet: { neu, vorhanden, geloescht }, kommentare, fehler, stopped, hinweise }.
      Gibt { text, ok } zurück; ok = alles ohne Fehler und nicht abgebrochen (dann reicht eine kurze Meldung). */
  function meldung(res) {
    const g = res.gesendet || {}, neu = g.neu || 0, p = [];
    p.push(neu ? anz(neu, 'Foto', 'Fotos') + ' an Meine Touren gesendet' : 'Keine Fotos gesendet');
    if (g.vorhanden) p.push(g.vorhanden + (g.vorhanden === 1 ? ' war' : ' waren') + ' dort schon');
    if (g.geloescht) p.push(g.geloescht + ' dort gelöscht – nicht wieder aufgenommen');
    const kt = M().kommentarText(res.kommentare); if (kt) p.push(kt);
    for (const h of res.hinweise || []) p.push(h);
    if (res.fehler && res.fehler.length) p.push(res.fehler.length + ' nicht gesendet: ' + res.fehler[0]);
    if (res.stopped) p.push('abgebrochen – der Rest bleibt, wie er war');
    const ok = !(res.fehler && res.fehler.length) && !(res.hinweise && res.hinweise.length) && !res.stopped && (neu > 0 || (g.vorhanden || 0) > 0);
    return { text: p.join(' · '), ok };
  }

  /** Foto-Seite: Auswahlmodus. Zählzeile „3 Fotos ausgewählt“. */
  const ausgewaehlt = n => n === 0 ? 'Nichts ausgewählt' : anz(n, 'Foto', 'Fotos') + ' ausgewählt';

  const api = { TEXT, waehlbar, art, gruppiere, zustaende, zaehle, zeile, etikett, knopf, gewaehlt, wirksam, item, frage, meldung, ausgewaehlt, AKTIV };
  if (node) module.exports = api; else root.FotoSendenCalc = api;
})(typeof window !== 'undefined' ? window : globalThis);
