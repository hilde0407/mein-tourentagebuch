'use strict';
/* Planen (2.44.0; vorher „Geplante Touren“, 2.24.3): EINE Seite für die Planung – oben der gelbe Hauptknopf „Neue Tour planen“ (öffnet den Editor #/plan, der hierher zurückkehrt), darunter alle geplanten Touren an einem Ort – je Zeile „Löschen“ (gleiche Rückfrage wie auf der Tourseite), Mehrfachauswahl, mögliche Doppelte gekennzeichnet.
   2.25.0: Ordner (anlegen, umbenennen, löschen, einklappen), Touren umbenennen und in Ordner verschieben (je Zeile und für mehrere). Die Rechenlogik steht in js/calc-ordner.js;
   die Zugehörigkeit steht an der Tour (Feld „folder“), die Ordnerliste in kv „folders“, eingeklappte Ordner in kv „folderZu“ (nur dieses Gerät).
   Erreichbar unter Mehr → Planen, Aufzeichnen → Außerdem → Planen und über den Chip „Geplant“ in der Tourenliste (die Adresse bleibt #/geplant). Die Erkennung der Doppelten steht in js/calc-doppelt.js (Grund „form“). */
/** 2.25.0: Ordner und Namen für geplante Touren (Speicherung: Tour.folder, kv „folders“, kv „folderZu“). */
const Ordner = {
  async liste() { return OrdnerCalc.alle(await DB.kvGet('folders', []), await Tours.list()); },
  async speichereListe(l) { await DB.kvSet('folders', OrdnerCalc.alle(l)); },
  /** Name erfragen und prüfen; bei einem Fehler Meldung „<Vorgang> nicht möglich: <Grund>“. Gibt den bereinigten Namen oder null zurück. */
  async frage(vorgang, titel, wert, okLabel, pruef) {
    const n = await askText(titel, 'Name', wert, okLabel); if (n == null) return null;
    const r = pruef(n); if (r.fehler) { toastFehler(vorgang, r.fehler); return null; }
    return r.name;
  },
  async anlegen() {
    const l = await Ordner.liste(), n = await Ordner.frage('Ordner anlegen', 'Neuer Ordner', '', 'Anlegen', x => OrdnerCalc.pruefeOrdner(x, l)); if (!n) return null;
    await Ordner.speichereListe(l.concat([n])); toast('Ordner „' + n + '“ gespeichert'); return n;
  },
  async umbenennen(alt) {
    const l = await Ordner.liste(), n = await Ordner.frage('Ordner umbenennen', 'Ordner umbenennen', alt, 'Speichern', x => OrdnerCalc.pruefeOrdner(x, l, alt)); if (!n) return false;
    if (n === alt) return false;
    try {
      for (const t of (await Tours.list()).filter(t => OrdnerCalc.hat(t, alt))) { t.folder = n; await Tours.save(t); }
      await Ordner.speichereListe(OrdnerCalc.umbenannt(l, alt, n));
      const zu = (await DB.kvGet('folderZu', [])) || [], k = OrdnerCalc.schluessel(alt);
      if (zu.includes(k)) await DB.kvSet('folderZu', zu.filter(x => x !== k).concat([OrdnerCalc.schluessel(n)]));
    } catch (e) { toastFehler('Ordner umbenennen', e); return false; }
    toast('Ordner „' + n + '“ gespeichert'); return true;
  },
  /** Löscht nur den Ordner; die Touren darin kommen zurück nach „Ohne Ordner“ (nie Touren löschen). */
  async loeschen(name) {
    const ts = (await Tours.list()).filter(t => OrdnerCalc.hat(t, name)), n = ts.length;
    if (!await confirmBox('Ordner „' + name + '“ löschen?', n ? (n === 1 ? 'Die Tour darin bleibt erhalten und kommt zurück nach „Ohne Ordner“.' : 'Die ' + n + ' Touren darin bleiben erhalten und kommen zurück nach „Ohne Ordner“.') : 'Der Ordner ist leer.', 'Löschen')) return false;
    try {
      for (const t of ts) { delete t.folder; await Tours.save(t); }
      await Ordner.speichereListe(OrdnerCalc.entfernt(await DB.kvGet('folders', []), name));
      const k = OrdnerCalc.schluessel(name), zu = (await DB.kvGet('folderZu', [])) || [];      // 2.45.0: auch der gemerkte Klappzustand geht mit (ein neuer Ordner gleichen Namens beginnt aufgeklappt)
      if (zu.includes(k)) await DB.kvSet('folderZu', zu.filter(x => x !== k));
    } catch (e) { toastFehler('Löschen', e); return false; }
    toast('Ordner gelöscht'); return true;
  },
  /** Touren (Objekte) in einen Ordner legen; name = null: aus dem Ordner entfernen. */
  async verschiebe(ts, name) {
    try {
      if (name) { const l = await Ordner.liste(); if (!l.some(x => OrdnerCalc.schluessel(x) === OrdnerCalc.schluessel(name))) await Ordner.speichereListe(l.concat([name])); }
      for (const t of ts) { if (name) t.folder = name; else delete t.folder; await Tours.save(t); }
    } catch (e) { toastFehler(name ? 'Verschieben' : 'Entfernen', e); return false; }
    const n = ts.length, w = n === 1 ? '1 Tour' : n + ' Touren';
    toast(name ? w + ' in „' + name + '“ verschoben' : w + ' aus dem Ordner entfernt'); return true;
  },
  /** Blatt „In Ordner verschieben“: vorhandene Ordner, „Neuer Ordner …“. Gibt true zurück, wenn verschoben wurde. */
  waehle(ts) {
    return new Promise(async res => {
      const l = await Ordner.liste(); let fertig = false;
      const ende = v => { fertig = true; s.close(); res(v); };
      const gib = name => async () => { fertig = true; s.close(); res(await Ordner.verschiebe(ts, name)); };
      const zeilen = l.map((n, i) => UI.row({ icon: 'folder', title: n, id: 'gp-ziel-' + i, onclick: gib(n) }));
      zeilen.push(UI.row({ icon: 'plus', title: 'Neuer Ordner …', id: 'gp-ziel-neu', onclick: async () => { fertig = true; s.close(); const n = await Ordner.anlegen(); res(n ? await Ordner.verschiebe(ts, n) : false); } }));
      const s = sheet('In Ordner verschieben', h('div', null, h('p', { class: 'muted small' }, ts.length === 1 ? '„' + ts[0].name + '“' : ts.length + ' Touren'), UI.list(zeilen, { cls: 'menu' })), { onclose: () => { if (!fertig) res(false); } });
    });
  },
  async umbenenneTour(t) {
    const n = await Ordner.frage('Umbenennen', 'Name der Tour', t.name, 'Speichern', OrdnerCalc.pruefeTour); if (!n || n === t.name) return false;
    try { t.name = n; await Tours.save(t); } catch (e) { toastFehler('Umbenennen', e); return false; }
    toast('Name gespeichert'); return true;
  },
};
Views['/geplant'] = async root => {
  const body = h('div', { class: 'pad' }), wahl = new Set();
  root.append(topbar('Planen', { back: true }), body);
  body.append(h('a', { class: 'btn pri gp-neu', id: 'gp-neu', href: '#/plan', html: Ico.svg('route') + '<span>Neue Tour planen</span>' }));      // 2.44.0: der eine Hauptknopf der Seite
  const all = await Tours.list(), ts = all.filter(t => t.status === 'planned').sort((a, b) => (b.created || b.start || 0) - (a.created || a.start || 0));
  const ordnerAlle = OrdnerCalc.alle(await DB.kvGet('folders', []), all);      // auch Ordner ohne Tour (und Ordner anderer, nicht geplanter Touren)
  if (!ts.length && !ordnerAlle.length) { body.append(UI.empty({ icon: 'route', title: 'Noch keine geplante Tour', text: 'Zeichne mit „Neue Tour planen“ eine Strecke auf der Karte oder öffne eine GPX-Datei von außen und wähle „Geplant“.' })); return; }
  const zu = new Set((await DB.kvGet('folderZu', [])) || []);
  const ign = (await DB.kvGet('dupIgnore', [])) || [], dupIds = new Set();
  for (const g of Doppelt.gruppen(all, { ignore: ign })) if (g.keep.status === 'planned') g.members.forEach(t => dupIds.add(t.id));
  const nameN = {}; ts.forEach(t => { const k = (t.name || '').trim().toLowerCase(); nameN[k] = (nameN[k] || 0) + 1; });
  ts.forEach(t => { if (nameN[(t.name || '').trim().toLowerCase()] > 1) dupIds.add(t.id); });      // gleicher Name zählt auch als Hinweis
  const nDup = ts.filter(t => dupIds.has(t.id)).length;
  /* 2.28.0: „schon gelaufen“ je geplanter Tour (leise nachgerechnet, die Liste steht sofort); Filter „Noch nie gelaufen“ blendet Strecken aus, die schon gelaufen sind. */
  const schon = new Map(); let nurNeu = false, schonFertig = false;
  const kopf = h('p', { id: 'gp-n' }), leiste = h('div', { class: 'row wrap gp-bar' }), liste = h('div', { class: 'list', id: 'gp-list' });
  body.append(kopf, nDup ? h('p', { class: 'muted small', id: 'gp-dup' }, nDup + ' ' + (nDup === 1 ? 'Tour ist' : 'Touren sind') + ' als „mögliche doppelte Tour“ gekennzeichnet. Zusammenführen unter Mehr → Aufräumen → Doppelte Touren prüfen.') : null, leiste, liste);
  const neu = () => { Tours.invalidate(); Nav.render(); };
  const zeichneLeiste = () => {
    leiste.innerHTML = '';
    const n = wahl.size, gew = ts.filter(t => wahl.has(t.id));
    leiste.append(h('button', { class: 'btn sm', id: 'gp-alle', onclick: () => { ts.forEach(t => wahl.add(t.id)); sync(); } }, 'Alle'),
      h('button', { class: 'btn sm', id: 'gp-keine', disabled: !n, onclick: () => { wahl.clear(); sync(); } }, 'Keine'),
      h('button', { class: 'btn sm', id: 'gp-ordner-neu', html: Ico.svg('plus', 16) + '<span>Neuer Ordner …</span>', onclick: async () => { if (await Ordner.anlegen()) neu(); } }),
      h('button', { class: 'btn sm', id: 'gp-move-n', hidden: !n, html: Ico.svg('folder', 16) + '<span>In Ordner verschieben …</span>', onclick: async () => { if (await Ordner.waehle(gew)) neu(); } }),
      h('button', { class: 'btn sm', id: 'gp-unfolder-n', hidden: !gew.some(t => t.folder), onclick: async () => { if (await Ordner.verschiebe(gew.filter(t => t.folder), null)) neu(); } }, 'Aus Ordner entfernen'),
      h('button', { class: 'btn sm danger', id: 'gp-del-n', hidden: !n, onclick: loescheWahl }, n === 1 ? '1 Tour löschen …' : n + ' Touren löschen …'));
  };
  const sync = () => { liste.querySelectorAll('.trow').forEach(r => { r.querySelector('input').checked = wahl.has(r.dataset.id); }); zeichneLeiste(); };
  async function loescheWahl() {
    const l = ts.filter(t => wahl.has(t.id)); if (!l.length) return;
    const namen = l.slice(0, 5).map(t => '„' + t.name + '“').join(', ') + (l.length > 5 ? ' …' : '');
    if (l.length === 1) { if (await TourUI.loeschen(l[0])) Nav.render(); return; }
    if (!await confirmBox(l.length + ' geplante Touren löschen?', namen + '. Die geplanten Touren werden von diesem Handy gelöscht. Zurückholen lässt sie sich nur aus einer Sicherung.', 'Löschen')) return;
    try { for (const t of l) await Tours.loesche(t.id); } catch (e) { toastFehler('Löschen', e); Nav.render(); return; }
    toast(l.length + ' geplante Touren gelöscht'); Nav.render();
  }
  kopf.append(h('b', null, ts.length === 1 ? '1 geplante Tour' : ts.length + ' geplante Touren'));
  const schonBadge = t => { const tr = schon.get(t.id); return tr && tr.length ? h('span', { class: 'gp-schon small', 'data-a': 'schon' }, h('span', { html: Ico.svg('check', 16), 'aria-hidden': 'true' }), 'schon gelaufen: ' + F.date(tr[0].start) + (tr.length > 1 ? ' (+ ' + (tr.length - 1) + ')' : '')) : null; };
  const zeile = t => {
    const dup = dupIds.has(t.id);
    const cb = h('input', { type: 'checkbox', 'aria-label': '„' + t.name + '“ auswählen', onchange: () => { if (cb.checked) wahl.add(t.id); else wahl.delete(t.id); zeichneLeiste(); } });
    return h('div', { class: 'trow gp-z' + (dup ? ' gp-dup' : ''), 'data-id': t.id },
      h('label', { class: 'ico gp-chk' }, cb), UI.tourRow(t, { year: true }),
      dup ? h('span', { class: 'gp-badge small' }, 'mögliche doppelte Tour') : null, schonBadge(t),
      h('button', { class: 'ico', 'data-a': 'more', 'aria-label': 'Weitere Aktionen für „' + t.name + '“', title: 'Weitere Aktionen', html: Ico.svg('more'), onclick: () => zeilenMenue(t) }),
      h('button', { class: 'ico trow-del', 'data-a': 'del', 'aria-label': 'Geplante Tour „' + t.name + '“ löschen', title: 'Löschen', html: Ico.svg('trash'), onclick: async () => { if (await TourUI.loeschen(t)) Nav.render(); } }));
  };
  function zeilenMenue(t) {
    const it = (ico, tx, fn, id) => UI.row({ icon: ico, title: tx, id, onclick: () => { m.close(); fn(); } });
    const m = sheet(t.name, UI.list([
      it('pencil', 'Umbenennen …', async () => { if (await Ordner.umbenenneTour(t)) neu(); }, 'gp-m-ren'),
      it('folder', 'In Ordner verschieben …', async () => { if (await Ordner.waehle([t])) neu(); }, 'gp-m-move'),
      t.folder ? it('close', 'Aus Ordner entfernen', async () => { if (await Ordner.verschiebe([t], null)) neu(); }, 'gp-m-un') : null].filter(Boolean), { cls: 'menu' }));
  }
  const hatOrdner = ordnerAlle.length > 0;
  const toggle = (k, el, kopfBtn, inhalt) => {
    const auf = !zu.has(k); kopfBtn.setAttribute('aria-expanded', String(auf)); inhalt.hidden = !auf; el.classList.toggle('zu', !auf);
  };
  const filt = h('div', { class: 'chips wrap', id: 'gp-filter', hidden: true });
  kopf.after(filt);
  const hatSchon = t => (schon.get(t.id) || []).length > 0;
  function zeichneFilter() {
    filt.innerHTML = ''; const n = ts.filter(hatSchon).length; filt.hidden = !n;
    if (n) filt.append(UI.chip('Noch nie gelaufen', nurNeu, () => { nurNeu = !nurNeu; zeichneFilter(); zeichneListe(); }, { id: 'gp-f-neu' }), h('span', { class: 'muted small', id: 'gp-f-n' }, anz(n, 'Tour', 'Touren') + ' schon gelaufen'));
  }
  function zeichneListe() {
  liste.innerHTML = '';
  const sicht = nurNeu ? ts.filter(t => !hatSchon(t)) : ts, gr = OrdnerCalc.gruppen(ordnerAlle, sicht);
  if (nurNeu && !sicht.length) liste.append(h('p', { class: 'muted', id: 'gp-f-leer' }, 'Alle geplanten Touren bist du schon gelaufen.'));
  gr.forEach(g => {
    if (!g.name && !g.touren.length) return;
    if (nurNeu && !g.touren.length) return;
    if (!hatOrdner) { g.touren.forEach(t => liste.append(zeile(t))); return; }
    const k = g.name ? OrdnerCalc.schluessel(g.name) : '\u0001', sec = h('div', { class: 'gp-ordner', 'data-ordner': g.name || '' });
    const inhalt = h('div', { class: 'gp-inhalt' });
    const label = g.name || OrdnerCalc.OHNE, n = g.touren.length, gesamt = nurNeu ? ts.filter(t => g.name ? OrdnerCalc.hat(t, g.name) : !t.folder).length : n;
    inhalt.id = 'gp-i-' + gr.indexOf(g);
    /* 2.45.0: Der Kopf ist ein Knopf; erst klappen (sofort, Fokus bleibt), dann merken (kv „folderZu“). Bei aktivem Filter zeigt der Kopf die Treffer („2 von 7“), damit zugeklappte Treffer nicht unsichtbar bleiben. */
    const kb = h('button', { class: 'gp-ot', 'data-a': 'toggle', 'aria-controls': inhalt.id, onclick: async () => {
      if (zu.has(k)) zu.delete(k); else zu.add(k);
      toggle(k, sec, kb, inhalt);
      try { await DB.kvSet('folderZu', [...zu]); } catch (e) { /* Zustand geht nur verloren */ } } },
      h('span', { class: 'gp-pfeil', html: Ico.svg('next', 18) }), h('span', { html: Ico.svg('folder', 20) }), h('b', null, label), h('span', { class: 'gp-anz muted' }, nurNeu ? n + ' von ' + gesamt : String(n)));
    kb.setAttribute('aria-label', label + ', ' + (nurNeu ? n + ' von ' + gesamt + ' Touren passen zum Filter' : (n === 1 ? '1 Tour' : n + ' Touren')));
    sec.append(h('div', { class: 'gp-oh' }, kb, g.name ? h('button', { class: 'ico', 'data-a': 'ren-ordner', 'aria-label': 'Ordner „' + g.name + '“ umbenennen', title: 'Umbenennen', html: Ico.svg('pencil'), onclick: async () => { if (await Ordner.umbenennen(g.name)) neu(); } }) : null,
      g.name ? h('button', { class: 'ico', 'data-a': 'del-ordner', 'aria-label': 'Ordner „' + g.name + '“ löschen', title: 'Löschen', html: Ico.svg('trash'), onclick: async () => { if (await Ordner.loeschen(g.name)) neu(); } }) : null), inhalt);
    if (!n) inhalt.append(h('p', { class: 'muted small gp-leer' }, 'Leer. Verschiebe Touren hierher mit „In Ordner verschieben …“.'));
    g.touren.forEach(t => inhalt.append(zeile(t)));
    toggle(k, sec, kb, inhalt); liste.append(sec);
  });
  sync();
  }
  zeichneListe();
  // leise nachrechnen (die Liste steht schon): Kennzeichen „schon gelaufen“ und Filter erscheinen, sobald das Ergebnis da ist
  (async () => {
    for (const t of ts) { if (!root.isConnected) return; schon.set(t.id, await Tours.schonGelaufen(t, undefined, all)); }
    if (!root.isConnected) return;
    schonFertig = true; zeichneFilter(); zeichneListe();
  })();
  void schonFertig;
};
