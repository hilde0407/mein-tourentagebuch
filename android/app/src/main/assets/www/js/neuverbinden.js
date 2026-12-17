'use strict';
/* 2.64.2: „Mit Meine Touren neu verbinden …“ – für Touren, deren Gegenstück in Meine Touren nicht mehr existiert (dort gelöscht und wiederhergestellt, dann meist mit neuer Kennung
   und einer anderen Aufzeichnung, z. B. von der Uhr). Nur bei eingeschalteter Zusammenarbeit und nur bei NACHGEWIESEN toter Verknüpfung: der Server hat für die Kennung „Tour nicht
   gefunden“ gemeldet (Abgleich oder „Fotos an Meine Touren senden“ haben es gemerkt, kv „mtTot“); ein Netzfehler zählt nie. Einstiege: Blatt „Fotos an Meine Touren senden“,
   Blatt „Mit Meine Touren abgleichen“ und Tourmenü → Teilen & Export. Das Blatt fragt Meine Touren nach der Tourenliste (GET /api/tours, wie Senden und Import), bewertet Touren
   desselben Tages (js/calc-neuverbinden.js) und lässt wählen. „Verbinden“ setzt nur die Kennung (mtId, mtSent) in der App; in Meine Touren wird nichts angelegt, geändert oder gelöscht.
   Passt nichts, geht (nach Rückfrage) „Tour neu an Meine Touren senden …“ (Senden.eine: erkennt schon vorhandene Touren, legt sonst eine an). Bei Aus: kein Eintrag, kein Netzaufruf. */
const NeuVerbinden = {
  _busy: false,
  KV: 'mtTot',
  async stand() { return (await DB.kvGet(NeuVerbinden.KV, {})) || {}; },
  /** Merken: für diese Tour hat der Server die Kennung als nicht vorhanden gemeldet. */
  async merke(t) {
    if (!t || !t.mtId) return;
    const s = await NeuVerbinden.stand(); if (s[t.id] && String(s[t.id].id) === String(t.mtId)) return;
    s[t.id] = { id: String(t.mtId), ts: Date.now() }; await DB.kvSet(NeuVerbinden.KV, s);
  },
  async vergiss(tid) { const s = await NeuVerbinden.stand(); if (!(tid in s)) return; delete s[tid]; await DB.kvSet(NeuVerbinden.KV, s); },
  /** Eintrag im Tourmenü? */
  sichtbar(t, acc, tot) { return MT.aktiv() && NeuVerbindenCalc.sichtbar(t, acc, tot); },

  /** Sportart-Vergleich für die Bewertung (Sportart des Servers → Sportart der App). */
  opt() { return { sportVon: Import.MT.sport, sportGleich: Abgleich.sportGleich }; },

  /** Im Blatt „Mit Meine Touren abgleichen“ statt der Fehlermeldung. */
  ersatz(s, body, t, acc, after) {
    body.innerHTML = '';
    body.append(h('p', { id: 'nv-tot' }, NeuVerbindenCalc.TEXT.tot),
      h('p', { class: 'muted small' }, 'Du kannst sie mit einer Tour verbinden, die es in Meine Touren jetzt gibt.'),
      h('div', { class: 'row end wrap' }, h('button', { class: 'btn', id: 'nv-zu', onclick: () => s.close() }, 'Abbrechen'),
        h('button', { class: 'btn pri', id: 'nv-los', onclick: () => { s.close(); NeuVerbinden.dialog(t, after); } }, NeuVerbindenCalc.TEXT.eintrag)));
  },

  /** Das Blatt. after(): danach (Seite neu zeichnen). */
  async dialog(t, after) {
    if (!MT.aktiv()) return null;
    if (NeuVerbinden._busy || Senden._busy || MedienAbgleich._busy) { toast('Neu verbinden läuft schon'); return null; }
    const acc = await MedienAbgleich.konto(); if (!acc) return null;
    const C = NeuVerbindenCalc, T = C.TEXT, host = Senden.host(acc.base);
    t = (await DB.get('tours', t.id)) || t;
    if (!C.neuVerbindbar(t)) { toast('Neu verbinden nicht möglich: Diese Tour hat keine eigene Verbindung zu Meine Touren', 7000); return null; }
    NeuVerbinden._busy = true;
    const body = h('div', { id: 'nv-sheet' }, h('p', { class: 'muted', id: 'nv-laden' }, 'Meine Touren wird gefragt …'));
    let zu = false;
    const s = sheet(T.titel, body, { onclose: () => { zu = true; NeuVerbinden._busy = false; } });
    let liste, kand;
    try {
      try { await MedienAbgleich.lese(acc, C.mtId(t)); s.close(); await NeuVerbinden.vergiss(t.id); toast(T.nichtNoetig, 7000); return null; }      // doch vorhanden: nichts neu verbinden
      catch (e) { if (!C.beweistTot(e)) throw e; }
      if (zu) return null;
      await NeuVerbinden.merke(t);
      liste = await Import.MT.tours(acc);
      if (zu) return null;
      const lokal = await Tours.list();
      kand = C.kandidaten(t, liste, lokal, NeuVerbinden.opt());
    } catch (e) { if (!zu) { s.close(); toastFehler('Neu verbinden', e, 8000); } if (e.relogin && after) after(); return null; }
    NeuVerbinden.blatt(s, body, t, acc, host, liste, kand, after, { modus: 'tot' });
    return s;
  },

  /** Tour ohne Kennung, in Meine Touren liegt am selben Tag schon eine ähnliche (z. B. Handy hier, Uhr dort): Blatt mit den Kandidaten statt blind hochzuladen.
      o.modus: 'zuordnen' (Verbinden / Trotzdem senden: o.trotzdem()) oder 'fotos' (nur Verbinden). Gibt das Blatt zurück. */
  zuordnen(t, kand, liste, acc, after, o) {
    if (!MT.aktiv()) return null;
    o = Object.assign({ modus: 'zuordnen' }, o || {});
    const body = h('div', { id: 'nv-sheet' }), s = sheet(NeuVerbindenCalc.TEXT.titelZuordnen, body);
    NeuVerbinden.blatt(s, body, t, acc, Senden.host(acc.base), liste, kand, after, o);
    return s;
  },

  blatt(s, body, t, acc, host, liste, kand, after, o) {
    const C = NeuVerbindenCalc, T = C.TEXT, tot = !o || o.modus === 'tot';
    let wahl = C.vorauswahl(kand);
    const go = h('button', { class: 'btn pri', id: 'nv-go', disabled: true }, 'Verbinden'), box = h('div', { class: 'nv-liste', id: 'nv-liste', role: 'radiogroup', 'aria-label': 'Touren in Meine Touren' });
    const zeichne = () => {
      box.innerHTML = '';
      kand.forEach((k, i) => {
        const an = wahl === k.id, st = k.e.start_ts * 1000, en = k.e.end_ts > k.e.start_ts ? k.e.end_ts * 1000 : (k.e.dur_s > 0 ? st + k.e.dur_s * 1000 : 0);
        const zeit = F.date(st) + ' · ' + F.time(st) + (en ? '–' + F.time(en) : '');
        const zeile = [zeit, k.e.dist_m ? F.km(k.e.dist_m) : null, k.herkunft ? 'Herkunft: ' + k.herkunft : null].filter(Boolean).join(' · ');
        box.append(h('button', { class: 'nv-k' + (an ? ' on' : ''), 'data-id': k.id, role: 'radio', 'aria-checked': an ? 'true' : 'false', onclick: () => { wahl = k.id; zeichne(); } },
          h('span', { class: 'nv-t' }, h('b', null, k.e.name || 'Tour'), h('small', null, zeile), h('small', { class: 'nv-w' }, C.begruendung(k))),
          h('span', { class: 'nv-h', html: an ? Ico.svg('check', 18) : '' })));
      });
      go.disabled = !wahl;
    };
    const neu = tot ? h('button', { class: 'btn', id: 'nv-neu' }, T.neuSenden) : null;
    const trotz = !tot && o.modus === 'zuordnen' && o.trotzdem ? h('button', { class: 'btn', id: 'nv-trotzdem' }, 'Trotzdem senden') : null;
    const hier = C.herkunftHier(t);
    body.innerHTML = '';
    body.append(h('p', { id: 'nv-info' }, tot ? T.erklaerung(t.name, host) : T.zuordnenInfo(t.name, kand, host)),
      h('p', { class: 'muted small', id: 'nv-diese' }, [F.date(t.start), t.timed ? F.time(t.start) + '–' + F.time(t.end) : null, F.km(t.dist), hier ? 'Herkunft: ' + hier : 'hier aufgezeichnet'].filter(Boolean).join(' · ')),
      kand.length ? box : h('p', { id: 'nv-keine' }, T.keine),
      h('p', { class: 'muted small', id: 'nv-getrennt' }, T.getrennt),
      tot ? h('p', { class: 'muted small', id: 'nv-neu-t' }, T.nichtsPasst) : null, neu,
      h('div', { class: 'row end wrap fu-nbar' }, h('button', { class: 'btn', id: 'nv-abbr', onclick: () => s.close() }, 'Abbrechen'), trotz, go));
    go.onclick = () => NeuVerbinden.verbinde(s, t, kand.find(k => k.id === wahl), acc, host, after);
    if (neu) neu.onclick = () => NeuVerbinden.neuSenden(s, t, acc, host, liste, after);
    if (trotz) trotz.onclick = () => { s.close(); o.trotzdem(); };
    zeichne();
  },

  /** Die Wahl übernehmen: erst bestätigen lassen, Gegenstück bei Meine Touren lesen (beweist, dass es da ist), dann nur lokal die Kennung setzen. */
  async verbinde(s, t, k, acc, host, after) {
    if (!k || !MT.aktiv()) return;
    if (!await confirmBox('Mit dieser Tour verbinden?', NeuVerbindenCalc.TEXT.frageVerbinden(t.name, k, host), 'Verbinden')) return;
    if (!MT.aktiv()) { s.close(); toast('Neu verbinden nicht möglich: Die Zusammenarbeit mit Meine Touren ist ausgeschaltet', 7000); return; }
    let r;
    try { r = await MedienAbgleich.lese(acc, k.id); }
    catch (e) { toastFehler('Neu verbinden', e, 8000); if (e.relogin) { s.close(); if (after) after(); } return; }
    s.close();
    const n = await NeuVerbinden.setze(t, k.id, r);
    toast(NeuVerbindenCalc.TEXT.verbunden + (n ? ' · ' + NeuVerbindenCalc.TEXT.fotosHinweis(n) : ''), 8000);
    if (after) after();
  },

  /** Lokal umhängen: Kennung, Zeitstempel, Merker des alten Stands; Foto-Kennungen der alten Verbindung entfallen. Gibt die Zahl der freigegebenen Fotos zurück. */
  async setze(t, id, r) {
    const cur = (await DB.get('tours', t.id)) || t;
    cur.mtId = String(id); cur.mtSent = Date.now();
    for (const k of ['mtStand', 'noteMt', 'mtNotizBasis']) delete cur[k];      // alter Stand und alte Notiz-Basis gehören zur gelöschten Tour
    await Tours.save(cur);
    let n = 0;
    for (const p of NeuVerbindenCalc.verwaist(await MedienAbgleich.lokal(t.id), r)) { delete p.mtPid; delete p.mtGeloescht; await DB.put('photos', p); n++; }
    await NeuVerbinden.vergiss(t.id); Tours.invalidate();
    return n;
  },

  /** „Tour neu an Meine Touren senden …“: ausdrücklich bestätigt; die alte Verknüpfung wird erst nach Erfolg gelöst. */
  async neuSenden(s, t, acc, host, liste, after) {
    if (!MT.aktiv()) return;
    const T = NeuVerbindenCalc.TEXT, g = SendenCalc.pruefen(Object.assign({}, t, { mtId: null, mtSent: null }), acc);
    if (!g.ok) { toast('Senden nicht möglich: ' + g.grund, 9000); return; }
    if (!await Senden.httpOk(acc)) return;
    if (!await confirmBox('Tour neu senden?', T.frageNeu(t.name, host, NeuVerbindenCalc.amTag(t, liste)), 'Neu senden')) return;
    if (!MT.aktiv()) { s.close(); toast('Senden nicht möglich: Die Zusammenarbeit mit Meine Touren ist ausgeschaltet', 7000); return; }
    s.close(); NeuVerbinden._busy = true; Senden._busy = true;
    let r = null, err = null;
    try {
      const kopie = Object.assign({}, (await DB.get('tours', t.id)) || t); delete kopie.mtId; delete kopie.mtSent;      // so lehnt Senden.eine sie nicht als „schon vorhanden“ ab; erst bei Erfolg wird die DB-Tour umgehängt
      r = await PhotoSources.progress('Tour neu an Meine Touren senden', async upd => { let k = 0; return Senden.eine(acc, kopie, { trotzdem: true, upd: text => upd(Math.min(++k, 3), 4, null, text) }); }, { note: 'Bitte die App geöffnet lassen, bis das Senden fertig ist.' });
    } catch (e) { err = e; }
    finally { NeuVerbinden._busy = false; Senden._busy = false; }
    if (err) { toastFehler('Senden', err, 9000); if (err.relogin && after) after(); return; }
    let rr = null; try { rr = await MedienAbgleich.lese(acc, r.id); } catch (e) { rr = null; }
    await NeuVerbinden.setze(t, r.id, rr || { fotos: [], videos: [] });
    toast(r.status === 'gesendet' ? '„' + t.name + '“ an Meine Touren gesendet' + (r.warn ? ' · ' + r.warn : '') : '„' + t.name + '“ war dort schon vorhanden und ist jetzt verbunden', 7000);
    if (after) after();
  },
};
