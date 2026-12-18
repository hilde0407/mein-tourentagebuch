'use strict';
/* Rechenlogik ohne Oberfläche für „Mit Meine Touren neu verbinden“ (2.64.2). Netz und Oberfläche: js/neuverbinden.js.
   Anlass: Eine Tour im Tagebuch ist mit einer Tour in Meine Touren verbunden (Tour.mtId). Wird die Tour dort gelöscht und später wiederhergestellt (Sicherung, Zepp),
   hat sie dort eine andere Kennung – und oft eine andere Aufzeichnung (Uhr statt Handy). Der Server meldet für die alte Kennung dauerhaft „Tour nicht gefunden“.
   Hier: wann die Verknüpfung als tot gilt (nur nachgewiesen, nie bei Netzfehler), welche Touren aus Meine Touren dieselbe Wanderung sein können (Bewertung nach Tag,
   Zeit-Überlappung, Strecke, Sportart, Name), und welche Foto-Kennungen der alten Verknüpfung danach verfallen. Es wird nichts in Meine Touren verändert.
   Läuft im Browser (globales `NeuVerbindenCalc`) und in Node (tests/test_calc.js). */
(function (root) {
  const node = typeof module !== 'undefined' && module.exports;
  const AKTIV = acc => !!(acc && (acc.token || acc.open));
  const anz = (n, e, m) => n + ' ' + (n === 1 ? e : m);

  /** Kennung der Tour in Meine Touren (wie MedienCalc.mtId; hier eigenständig, damit die Rechnung ohne den Foto-Abgleich läuft). */
  function mtId(t) { if (!t) return null; if (t.mtId) return String(t.mtId); const m = /^mt:(.+)$/.exec(t.srcId || ''); return m ? m[1] : null; }

  /** Kann diese Tour überhaupt neu verbunden werden? Nur gemachte Touren des Tagebuchs mit eigener Kennung (mtId): Touren, die aus Meine Touren stammen (src „mt“), haben dort ihre
      Herkunft – für sie gilt „Aus Meine Touren holen“. */
  function neuVerbindbar(t) {
    return !!(t && t.status !== 'planned' && t.mtId && t.src !== 'mt' && !/^mt:/.test(t.srcId || ''));
  }
  /** Kann die Tour erstmals mit einer Tour aus Meine Touren verbunden werden (noch keine Kennung)? Gemachte Tour des Tagebuchs mit Zeitstempeln, nicht aus Meine Touren. */
  function zuordenbar(t) {
    return !!(t && t.status !== 'planned' && !t.mtId && t.timed && t.start > 0 && t.src !== 'mt' && !/^mt:/.test(t.srcId || ''));
  }
  /** Herkunft der Aufzeichnung im Tagebuch, soweit bekannt: eigene Aufzeichnung der App = Handy, aus Zepp = Uhr; sonst null. */
  function herkunftHier(t) {
    if (!t) return null;
    if (t.src === 'rec') return 'Handy';
    if (t.src === 'zepp' || /^zepp:/.test(t.srcId || '')) return 'Uhr';
    return null;
  }
  /** Zeigt die App „Mit Meine Touren neu verbinden …“? Nur bei bestehender Verbindung, verbindbarer Tour und nachgewiesen toter Verknüpfung.
      tot: Eintrag aus der Liste der toten Verknüpfungen { tourId → { id, ts } } (kv „mtTot“); er gilt nur, solange die Tour noch dieselbe Kennung hat. */
  function sichtbar(t, acc, tot) {
    if (!AKTIV(acc) || !neuVerbindbar(t)) return false;
    const e = tot && tot[t.id];
    return !!(e && String(e.id) === String(t.mtId));
  }
  /** Sendet das Tagebuch eine Tour ohne Kennung: Tour(en) aus Meine Touren, die schon dieselbe Wanderung sein dürften (nur gute Treffer, damit nie blind doppelt angelegt wird;
      schwächere Treffer zeigt das Blatt „Mit Meine Touren verbinden“, wenn man es selbst öffnet). Gibt die Kandidaten zurück (leer = unbedenklich hochladen). */
  function zuordnung(t, liste, lokal, o) {
    return kandidaten(t, liste, lokal, o).filter(k => k.gut);
  }
  /** Ein Fehler des Foto-Abgleichs beweist eine tote Verknüpfung nur, wenn der Server „Tour nicht gefunden“ gemeldet hat (404 mit Text) – nicht bei Netzfehler,
      Anmeldung abgelaufen, fehlendem Recht oder altem Server (404 ohne Text). */
  const beweistTot = e => !!(e && e.tot === true && !e.relogin && !e.verboten);

  /* ---- Zeit ---- */
  /** Tag (lokal) als Zahl JJJJMMTT. */
  function tag(ms) { const d = new Date(ms); return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate(); }
  /** Zeitraum der Tour im Tagebuch: [von, bis] in ms oder null (ohne Zeitstempel). */
  function spanne(t) {
    if (!t || !(t.start > 0)) return null;
    const bis = t.end > t.start ? t.end : (t.dur > 0 ? t.start + t.dur * 1000 : t.start);
    return [t.start, bis];
  }
  /** Zeitraum einer Tour aus der Liste von Meine Touren ({ start_ts, end_ts, dur_s } in Sekunden). */
  function spanneMt(e) {
    if (!e || !(e.start_ts > 0)) return null;
    const von = e.start_ts * 1000, bis = e.end_ts > e.start_ts ? e.end_ts * 1000 : (e.dur_s > 0 ? von + e.dur_s * 1000 : von);
    return [von, bis];
  }
  /** Gleicher Tag? Beginnt oder endet eine der beiden Touren am Tag der anderen (auch über Mitternacht). */
  function gleicherTag(a, b) {
    if (!a || !b) return false;
    const ta = [tag(a[0]), tag(a[1])], tb = [tag(b[0]), tag(b[1])];
    return ta.some(x => tb.includes(x));
  }
  /** Anteil der Überlappung an der kürzeren Tour (0 bis 1); 0, wenn eine Seite keine Dauer hat. */
  function ueberlappung(a, b) {
    if (!a || !b) return 0;
    const la = a[1] - a[0], lb = b[1] - b[0], kurz = Math.min(la, lb);
    if (!(kurz > 0)) return 0;
    return Math.max(0, Math.min(a[1], b[1]) - Math.max(a[0], b[0])) / kurz;
  }

  /* ---- Herkunft ---- */
  /** Woher stammt die Aufzeichnung in Meine Touren? Aus der Kennung: „z<Zahl>“ kommt über Zepp von der Uhr, „g<Zahl>“ vom Handy (Tagebuch oder App Meine Touren).
      Alles andere (Komoot, Datei …): unbekannt (null). */
  function herkunft(e) {
    const id = String(e && e.id != null ? e.id : '');
    if (/^z\d+$/.test(id)) return 'Uhr';
    if (/^g\d+$/.test(id)) return 'Handy';
    return null;
  }

  /* ---- Name ---- */
  const woerter = s => String(s || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/ß/g, 'ss').split(/[^a-z0-9]+/).filter(w => w.length > 2);
  /** Ähnlichkeit zweier Namen: 1 = gleich, sonst Anteil gemeinsamer Wörter an den Wörtern des kürzeren Namens (0 bis 1). */
  function namenAehnlich(a, b) {
    const x = woerter(a), y = woerter(b);
    if (!x.length || !y.length) return 0;
    if (x.join(' ') === y.join(' ')) return 1;
    const gem = x.filter(w => y.includes(w)).length;
    return gem / Math.min(x.length, y.length);
  }

  /* ---- Bewertung ---- */
  const GUT = 60, MIN = 25;
  /** Bewertet eine Tour aus Meine Touren (e) als Gegenstück zur Tour des Tagebuchs (t). o: { sportGleich(a, b), sportVon(schluessel) } – Sportart des Servers in die der App umsetzen.
      Gibt { punkte, gut, gruende: [...], moeglich } zurück. Punkte (höchstens 100): Zeit-Überlappung bis 40, Start nah beieinander bis 10, Strecke bis 25, Sportart +10 / −10,
      Name bis 10 (ohne Tageszeit- oder Zahlenvergleich: Namen sind oft nur automatisch vergeben). Ohne gleichen Tag: nicht möglich. */
  function bewerte(t, e, o) {
    o = o || {};
    const a = spanne(t), b = spanneMt(e), gr = [];
    if (!a || !b || !gleicherTag(a, b)) return { punkte: 0, gut: false, moeglich: false, gruende: [] };
    let p = 0;
    const ov = ueberlappung(a, b);
    if (ov > 0) { p += Math.round(40 * Math.min(1, ov)); gr.push(ov >= 0.75 ? 'Zeit überschneidet sich fast ganz' : 'Zeit überschneidet sich teilweise'); }
    const d = Math.abs(a[0] - b[0]);
    if (d <= 5 * 60000) { p += 10; gr.push('Start fast gleich'); } else if (d <= 30 * 60000) { p += 5; gr.push('Start nah beieinander'); } else if (ov === 0 && d <= 3 * 3600000) p += 2;
    const da = +t.dist || 0, db = +e.dist_m || 0;
    if (da > 0 && db > 0) {
      const q = Math.min(da, db) / Math.max(da, db);
      if (q >= 0.9) { p += 25; gr.push('Strecke fast gleich lang'); } else if (q >= 0.75) { p += 15; gr.push('Strecke ähnlich lang'); } else if (q >= 0.5) p += 5; else p -= 10;
    }
    const sv = o.sportVon ? o.sportVon(e.sport) : e.sport;
    if (t.sport && sv) {
      const gl = o.sportGleich ? o.sportGleich(t.sport, sv) : t.sport === sv;
      if (gl) { p += 10; gr.push('gleiche Sportart'); } else p -= 10;
    }
    const n = namenAehnlich(t.name, e.name);
    if (n >= 1) { p += 10; gr.push('gleicher Name'); } else if (n >= 0.5) { p += 5; gr.push('ähnlicher Name'); }
    p = Math.max(0, Math.min(100, p));
    return { punkte: p, gut: p >= GUT, moeglich: p >= MIN, gruende: gr };
  }

  /** Kandidaten für die Auswahl: Touren aus Meine Touren (liste: GET /api/tours), die dieselbe Wanderung sein können, beste zuerst (höchstens max, Vorgabe 6).
      Ausgeschlossen: die alte Kennung selbst, Touren, mit denen schon eine andere Tour der App verbunden ist (lokal), und Touren aus der Planung des Servers ohne Startzeit.
      Gibt [{ id, e, punkte, gut, gruende, herkunft }] zurück. */
  function kandidaten(t, liste, lokal, o) {
    o = o || {};
    const alt = t && t.mtId != null ? String(t.mtId) : null;
    const belegt = new Set();
    for (const x of lokal || []) { if (!x || x.id === (t && t.id)) continue; const id = mtId(x); if (id) belegt.add(String(id)); }
    const out = [];
    for (const e of liste || []) {
      if (!e || e.id == null || !(e.start_ts > 0)) continue;
      const id = String(e.id);
      if (id === alt || belegt.has(id)) continue;
      const r = bewerte(t, e, o);
      if (!r.moeglich) continue;
      out.push({ id, e, punkte: r.punkte, gut: r.gut, gruende: r.gruende, herkunft: herkunft(e) });
    }
    out.sort((x, y) => y.punkte - x.punkte || Math.abs(x.e.start_ts * 1000 - t.start) - Math.abs(y.e.start_ts * 1000 - t.start));
    return out.slice(0, o.max || 6);
  }
  /** 2.67.0: Gegenrichtung für „Touren holen“ (Meine Touren → Tagebuch): Tour(en) des Tagebuchs, die dieselbe Wanderung wie der Eintrag e aus Meine Touren sein können
      (Handy hier aufgezeichnet, Uhr dort), obwohl Start und Länge für die enge Zuordnung (±5 min, ±10 %) nicht reichen. Dieselbe Bewertung wie bei „Verbinden“ (bewerte),
      dazu zwei Schutzregeln gegen zwei verschiedene Touren am selben Tag: die Zeiträume müssen sich berühren (ohne Dauer: Start höchstens 30 min auseinander) und die Strecken
      mindestens zu 75 % übereinstimmen (wo beide eine haben). Nur gemachte Touren mit Zeitstempeln, die noch zu keiner Tour in Meine Touren gehören (mtId, srcId/alias „mt:“) und
      nicht in benutzt (Kennungen schon zugeordneter Touren) stehen. Gibt [{ tour, punkte, gut, gruende, herkunft }] zurück, beste zuerst (höchstens o.max, Vorgabe 4). */
  function holenKandidaten(e, lokal, benutzt, o) {
    o = o || {};
    const b = spanneMt(e), out = [];
    if (!b || !e || e.id == null) return out;
    for (const t of lokal || []) {
      if (!t || t.status === 'planned' || !(t.start > 0) || t.timed === false || t.mtId || t.src === 'mt' || (benutzt && benutzt.has(t.id))) continue;
      if ([t.srcId].concat(t.alias || []).some(k => /^mt:/.test(k || ''))) continue;
      const a = spanne(t), r = bewerte(t, e, o);
      if (!a || !r.moeglich) continue;
      const da = +t.dist || 0, db = +e.dist_m || 0;
      if (da > 0 && db > 0 && Math.min(da, db) / Math.max(da, db) < 0.75) continue;
      const ohneDauer = a[1] - a[0] <= 0 || b[1] - b[0] <= 0;
      if (ohneDauer ? Math.abs(a[0] - b[0]) > 30 * 60000 : !(ueberlappung(a, b) > 0)) continue;
      out.push({ tour: t, punkte: r.punkte, gut: r.gut, gruende: r.gruende, herkunft: herkunftHier(t) });
    }
    out.sort((x, y) => y.punkte - x.punkte || Math.abs(x.tour.start - e.start_ts * 1000) - Math.abs(y.tour.start - e.start_ts * 1000));
    return out.slice(0, o.max || 4);
  }
  /** Vorauswahl: nur der beste Kandidat, und nur wenn er gut passt und deutlich vor dem nächsten liegt (mindestens 15 Punkte Abstand). */
  function vorauswahl(kand) {
    if (!kand || !kand.length || !kand[0].gut) return null;
    if (kand.length > 1 && kand[0].punkte - kand[1].punkte < 15) return null;
    return kand[0].id;
  }
  /** Gibt es am selben Tag in Meine Touren überhaupt Touren, die eine neue Sendung doppelt machen könnten? (für die Rückfrage vor „Tour neu senden“) */
  function amTag(t, liste) {
    const a = spanne(t); if (!a) return 0;
    return (liste || []).filter(e => e && e.id != null && gleicherTag(a, spanneMt(e))).length;
  }

  /* ---- Fotos nach dem Verbinden ---- */
  /** Fotos der Tour, deren Foto-Kennung aus Meine Touren (mtPid) in der neuen Verknüpfung nicht vorkommt: die alte Kennung gehörte zur gelöschten Tour; sie gelten danach wieder als
      „noch nicht in Meine Touren“ (statt „dort gelöscht“). r: Antwort von GET /tagebuch der neuen Tour. Gibt die Fotos zurück, an denen mtPid und mtGeloescht entfallen. */
  function verwaist(lokal, r) {
    const f = new Set(((r && r.fotos) || []).map(x => 'f' + x.id)), v = new Set(((r && r.videos) || []).map(x => 'v' + x.id));
    return (lokal || []).filter(p => (p.mtPid != null || p.mtGeloescht) && !(p.mtPid != null && (p.video ? v : f).has((p.video ? 'v' : 'f') + p.mtPid)));
  }

  /* ---- Texte ---- */
  const TEXT = {
    titel: 'Mit Meine Touren neu verbinden',
    eintrag: 'Mit Meine Touren neu verbinden …',
    eintragSub: 'Die Tour gibt es dort nicht mehr',
    tot: 'Diese Tour gibt es in Meine Touren nicht mehr.',
    erklaerung: (name, host) => 'Die Tour „' + name + '“ war mit einer Tour in ' + host + ' verbunden. Die gibt es dort nicht mehr (zum Beispiel nach dem Löschen und Wiederherstellen aus einer Sicherung oder aus Zepp). Wähle die Tour, die dieselbe Wanderung zeigt. In Meine Touren wird dabei nichts geändert.',
    keine: 'In Meine Touren gibt es am Tag dieser Tour keine passende Tour. Stelle sie dort zuerst wieder her (Sicherung oder Zepp), lade die Liste dann neu und versuche es noch einmal.',
    nichtsPasst: 'Nichts passt? Dann kannst du die Tour dort neu anlegen lassen.',
    neuSenden: 'Tour neu an Meine Touren senden …',
    nichtNoetig: 'Die Tour ist in Meine Touren vorhanden. Neu verbinden ist nicht nötig.',
    verbunden: 'Verbindung zu Meine Touren gespeichert',
    titelZuordnen: 'Mit Meine Touren verbinden',
    eintragZuordnen: 'Mit Meine Touren verbinden …',
    zuordnenInfo: (name, k, host) => 'Das scheint dieselbe Tour zu sein: In ' + host + ' liegt am selben Tag ' + (k.length === 1 ? '„' + k[0].e.name + '“' : anz(k.length, 'ähnliche Tour', 'ähnliche Touren')) + (k.length === 1 && k[0].herkunft ? ' (' + k[0].herkunft + ')' : '')
      + '. Hast du „' + name + '“ hier und dort getrennt aufgezeichnet (zum Beispiel mit dem Handy und mit der Uhr), verbinde sie – dann entsteht keine zweite Tour.',
    getrennt: 'Beide Aufzeichnungen bleiben getrennt: Jede Seite behält ihre eigene Strecke. Abgeglichen werden nur Notizen und Fotos.',
    zuordnungNoetig: k => 'Zuordnung nötig: In Meine Touren liegt am selben Tag eine ähnliche Tour' + (k && k[0] && k[0].herkunft ? ' (' + k[0].herkunft + ')' : '') + '. Bitte auf der Tourseite unter „An Meine Touren senden …“ zuordnen',
    verbindenFotos: 'Es scheint dieselbe Tour in Meine Touren zu geben. Verbinde sie, dann gehen die Fotos dorthin – eine zweite Tour wird nicht angelegt.',
    fotosHinweis: n => n ? anz(n, 'Foto', 'Fotos') + ' der alten Verbindung ' + (n === 1 ? 'gilt' : 'gelten') + ' wieder als noch nicht in Meine Touren.' : '',
    holenTitel: (i, n) => n > 1 ? 'Dieselbe Wanderung? (' + i + ' von ' + n + ')' : 'Dieselbe Wanderung?',
    holenInfo: (z, host) => 'In ' + host + ' liegt „' + (z.name || 'Tour') + '“' + (z.herkunft ? ' (' + z.herkunft + ')' : '') + '. Im Tagebuch gibt es am selben Tag ' + (z.kand.length === 1 ? 'eine ähnliche Tour' : z.kand.length + ' ähnliche Touren')
      + '. Ist es dieselbe Wanderung (zum Beispiel mit dem Handy und mit der Uhr aufgezeichnet), verbinde sie – dann entsteht keine zweite Tour.',
    holenGetrennt: 'Beide Aufzeichnungen bleiben getrennt: Jede Seite behält ihre eigene Strecke. Nach dem Verbinden übernimmt „Touren holen“ Name, Sportart und Zahlen aus Meine Touren wie bei jeder verbundenen Tour.',
    holenNeu: 'Als neue Tour holen', holenSpaeter: 'Später', holenVerbinden: 'Verbinden',
    holenNoetig: n => anz(n, 'Zuordnung', 'Zuordnungen') + ' nötig: ' + (n === 1 ? 'Eine Tour aus Meine Touren sieht' : n + ' Touren aus Meine Touren sehen') + ' aus wie eine Aufzeichnung, die schon im Tagebuch ist. Es wurde nichts doppelt angelegt',
    frageVerbinden: (name, k, host) => 'Die Tour „' + name + '“ wird mit „' + k.e.name + '“ in ' + host + ' verbunden. Danach laufen Abgleich und „Fotos an Meine Touren senden“ wie sonst. Die Tour in Meine Touren bleibt unverändert; die Strecke hier auch. ' + 'Beide Aufzeichnungen bleiben getrennt, abgeglichen werden nur Notizen und Fotos.',
    frageNeu: (name, host, n) => 'Die Tour „' + name + '“ wird als neue Tour an ' + host + ' gesendet. Die alte Verbindung wird gelöst.'
      + (n ? ' Am selben Tag gibt es dort ' + anz(n, 'Tour', 'Touren') + ' – ist darunter dieselbe Wanderung, wählst du sie besser zum Verbinden, sonst entsteht sie doppelt.' : '')
      + ' Gibt es dort schon eine Tour mit fast gleichem Start und ähnlicher Strecke, wird keine zweite angelegt.',
  };
  /** Zeile je Kandidat unter dem Namen: „Uhr · passt gut: Zeit überschneidet sich fast ganz, Strecke fast gleich lang“. */
  function begruendung(k) {
    const kopf = k.gut ? 'passt gut' : 'könnte passen';
    return kopf + (k.gruende.length ? ': ' + k.gruende.join(', ') : '');
  }

  const api = { AKTIV, mtId, neuVerbindbar, zuordenbar, herkunftHier, zuordnung, holenKandidaten, sichtbar, beweistTot, tag, spanne, spanneMt, gleicherTag, ueberlappung, herkunft, namenAehnlich, bewerte, kandidaten, vorauswahl, amTag, verwaist, TEXT, begruendung, GUT, MIN };
  if (node) module.exports = api; else root.NeuVerbindenCalc = api;
})(typeof window !== 'undefined' ? window : globalThis);
