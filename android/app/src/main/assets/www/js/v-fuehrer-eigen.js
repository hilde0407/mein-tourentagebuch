'use strict';
/* Eigener Wanderführer (2.48.0), Oberfläche und Speicher – wie in Meine Touren 3.102.0. Leitfaden Regel 35: Das Buch aus den eigenen besten Touren heißt „Eigener Wanderführer“ (Knopf „Eigenen Wanderführer anlegen …“),
   die gespeicherten Kriterien heißen „Auswahl“ (Region, Sportart, Mindestbewertung), neue passende Touren holt „Neue Touren hinzufügen …“, Bilder aus den Fotos der Tour wählt „Aus Tourfotos wählen …“.
   Das Ergebnis ist ein ganz normales Buch (kv guides / guidepts / guidetext / guideimg): die Strecke der Tour (auf 400 Punkte ausgedünnt), Titel = Tourname, Strecke, Aufstieg; neu sind nur die Felder
   `tour` an der Buchtour (die eigene Tour, aus der sie entstand) und `auswahl` am Buch { region, regionName, sports, min, ts, gesehen }. Die Beschreibung ist vorbelegt (Eckdaten und Notiz der Tour, als „aus Import“-Stand
   gemerkt, also nicht „von dir geändert“), dazu bis zu 6 Bilder aus den Fotos der Tour. Aktualisieren fügt nur NEUE Touren hinzu und löscht oder überschreibt nie etwas; was schon einmal vorgeschlagen war (auch abgewählt), kommt
   nicht noch einmal. Rechnung (Region, Auswahl, Beschreibung, Datei): js/calc-fuehrer-eigen.js. Dialoge: Blatt, „Abbrechen“ links, Hauptaktion rechts, Meldungen an der Stelle. */
Object.assign(Buecher, {
  /* ---------- Daten ---------- */
  /** Touren, Regionen und Bewertung für die Auswahl. Gibt { touren, ctx, cells } zurück; ctx wie FuehrerEigen.kandidaten es braucht. */
  async eigenKontext() {
    const touren = (await Tours.list()).filter(t => t.status !== 'planned' && !t.hidden), cells = await DB.kvGet('regionCells', {}), fotos = {};
    for (const p of await DB.all('photos')) if (p.tour && !p.video) fotos[p.tour] = (fotos[p.tour] || 0) + 1;
    return { touren, cells, ctx: { sterne: t => Abgleich.sterne(t), regionVon: t => Reisen.regionOf(t, cells), anzeige: s => Sports.anzeige(s), fotos } };
  },
  /** Zeile einer Tour mit Häkchen (Anlegen, Hinzufügen, Suche): Name, darunter Bewertung · Strecke · Aufstieg · Datum · Fotos · Notiz. */
  eigenZeile(c, an, zusatz, onchange) {
    const inp = h('input', { type: 'checkbox', checked: !!an, 'aria-label': '„' + (c.name || 'ohne Namen') + '“ wählen', onchange: e => onchange && onchange(e.target.checked) });
    const teile = [c.stars ? '★'.repeat(c.stars) : '', F.km(c.km * 1000), c.up != null ? '↑ ' + F.m(c.up) : '', F.dshort(c.ts), c.fotos ? c.fotos + (c.fotos === 1 ? ' Foto' : ' Fotos') : '', c.note ? 'mit Notiz' : '', zusatz || ''].filter(Boolean);
    const r = h('label', { class: 'fu-nrow fu-er', 'data-t': c.tour }, inp, h('span', { class: 'fu-ntx' }, h('b', null, c.name || '(ohne Namen)'), h('small', null, teile.join(' · '))));
    return r;
  },
  /** Ordnerwahl im Anlegen: Auswahlfeld mit den vorhandenen Ordnern und „Neuer Ordner …“. */
  eigenOrdnerFeld(namen, onchange) {
    const sel = h('select', { id: 'fue-or', 'aria-label': 'Ordner', onchange: () => { nl.hidden = sel.value !== '\u0001'; onchange(); if (!nl.hidden) nn.focus(); } },
      h('option', { value: '' }, 'Ohne Ordner'), namen.map(n => h('option', { value: n }, n)), h('option', { value: '\u0001' }, 'Neuer Ordner …'));
    const nn = h('input', { type: 'text', id: 'fue-nn', maxlength: 60, autocomplete: 'off', oninput: onchange }), nl = h('label', { class: 'fld', id: 'fue-nl', hidden: true }, 'Name des neuen Ordners', nn);
    return { el: h('div', null, h('label', { class: 'fld' }, 'Ordner', sel), nl), wert: () => (sel.value === '\u0001' ? { neu: nn.value.trim() } : { name: sel.value }), neu: () => sel.value === '\u0001' };
  },

  /* ---------- Anlegen ---------- */
  /** Blatt „Eigenen Wanderführer anlegen“. fertig(): nach dem Anlegen (Seite neu lesen). */
  async eigenAnlegen(fertig) {
    const K = await Buecher.eigenKontext(), FE = FuehrerEigen, gr = StatGruppen.aktuell();
    const E = { region: '', sport: '', min: FE.MIN_VORGABE, items: [], ohne: 0, ab: new Set(), extra: new Map(), nameEdit: false, seq: 0, busy: false, cells: K.cells, fertigGeladen: false };
    const usedSp = [...new Set(K.touren.map(t => t.sport))];
    const sportenVon = sel => (sel ? [...new Set(usedSp.map(s => Sports.anzeige(s)))].filter(k => StatGruppen.passt(sel, k, gr)) : []);
    const ordnerNamen = await Buecher.ordnerAlle(), buecher = await Buecher.liste();
    let gone = false;
    const rgSel = h('select', { id: 'fue-rg', 'aria-label': 'Region', onchange: () => { E.region = rgSel.value; E.ab.clear(); nameVorschlag(); laden(); } });
    const regionen = () => {      // Regionen der gelaufenen Touren mit Zahl, nach Name
      const n = {}; K.touren.forEach(t => { const r = Reisen.regionOf(t, E.cells); if (r) n[r] = (n[r] || 0) + 1; });
      return { n, ohne: K.touren.filter(t => t.lat != null && !Reisen.regionOf(t, E.cells)).length };
    };
    const rgInfo = h('p', { class: 'muted small', id: 'fue-rg-info', role: 'status', hidden: true });
    const fuelleRegionen = () => {
      const { n, ohne } = regionen();
      rgSel.innerHTML = ''; rgSel.append(h('option', { value: '' }, 'Alle Regionen'), ...Object.keys(n).sort((a, b) => a.localeCompare(b, 'de')).map(r => h('option', { value: r, selected: r === E.region }, r + ' (' + n[r] + ')')));
      if (E.region && !(E.region in n)) E.region = '';
      rgSel.value = E.region;
      rgInfo.hidden = !ohne; rgInfo.textContent = ohne ? (ohne === 1 ? '1 Tour hat noch keine Region' : ohne + ' Touren haben noch keine Region') + ' – die Regionen werden mit der Ortssuche ergänzt, sobald du online bist.' : '';
    };
    const sportBox = UI.chips([], { wrap: true, id: 'fue-sp' });
    const zeichneSport = () => {
      sportBox.innerHTML = '';
      sportBox.setAttribute('role', 'group'); sportBox.setAttribute('aria-label', 'Sportart');
      sportBox.append(...UI.sportChips(StatGruppen.chipAuswahl(usedSp, gr), E.sport, k => { E.sport = k; E.ab.clear(); zeichneSport(); nameVorschlag(); laden(); }));
    };
    const minSel = h('select', { id: 'fue-min', 'aria-label': 'Mindestbewertung', onchange: () => { E.min = +minSel.value; E.ab.clear(); laden(); } },
      [5, 4, 3, 2, 1].map(n => h('option', { value: n, selected: n === E.min }, FE.minText(n))));
    const list = h('div', { class: 'fu-nlist', id: 'fue-list', role: 'group', 'aria-label': 'Touren', 'aria-busy': 'true' }), cnt = h('p', { class: 'muted small', id: 'fue-cnt', role: 'status', 'aria-live': 'polite' }), info = h('p', { class: 'muted small', id: 'fue-info', role: 'status', hidden: true });
    const nm = h('input', { type: 'text', id: 'fue-nm', maxlength: 120, autocomplete: 'off', 'aria-label': 'Name des Buchs', oninput: () => { E.nameEdit = true; upd(); } });
    const ord = Buecher.eigenOrdnerFeld(ordnerNamen, () => upd()), err = h('p', { class: 'err', id: 'fue-err', role: 'alert', hidden: true });
    const go = h('button', { class: 'btn pri', id: 'fue-go', disabled: true }, 'Wanderführer anlegen');
    const alle = () => E.items.concat([...E.extra.values()].filter(x => !E.items.some(y => y.tour === x.tour)));
    const fehler = t => { err.textContent = t || ''; err.hidden = !t; };
    const upd = () => {
      const n = list.querySelectorAll('input:checked').length, tot = list.querySelectorAll('input').length, o = ord.wert();
      cnt.textContent = tot ? n + ' von ' + tot + ' gewählt' : '';
      go.disabled = E.busy || !n || !nm.value.trim() || (ord.neu() && !o.neu);
    };
    const nameVorschlag = () => {
      if (E.nameEdit) return;
      const sp = E.sport ? StatGruppen.beschriftung(E.sport, gr) : 'Touren';
      nm.value = FE.buchname(sp, E.region);
      upd();
    };
    const zeichneListe = () => {
      const rows = alle().sort((a, b) => (b.stars || 0) - (a.stars || 0) || (b.ts || 0) - (a.ts || 0));
      list.innerHTML = ''; list.removeAttribute('aria-busy');
      if (!rows.length) list.append(h('p', { class: 'muted fu-none', id: 'fue-none', role: 'status' }, 'Keine Tour passt. Senke die Mindestbewertung oder wähle eine andere Region oder Sportart. Mit „Weitere Tour hinzufügen …“ kannst du auch einzelne Touren wählen.'));
      rows.forEach((c, i) => {
        const zus = E.extra.has(c.tour) && !E.items.some(y => y.tour === c.tour);
        list.append(Buecher.eigenZeile(c, !E.ab.has(c.tour) && (zus || i < FE.MAX_TOUREN), zus ? 'zusätzlich' : '', an => { if (an) E.ab.delete(c.tour); else E.ab.add(c.tour); upd(); }));
      });
      const t = [E.ohne ? (E.ohne === 1 ? '1 Tour ohne Strecke ist nicht dabei.' : E.ohne + ' Touren ohne Strecke sind nicht dabei.') : '', E.total > FE.MAX_TOUREN ? 'Höchstens ' + FE.MAX_TOUREN + ' Touren je Buch: die am besten bewerteten sind gewählt.' : ''].filter(Boolean).join(' ');
      info.textContent = t; info.hidden = !t;
      upd();
    };
    const laden = () => {      // rechnet auf dem Gerät (kein Netz); die Nummer verwirft veraltete Antworten
      const my = ++E.seq; list.setAttribute('aria-busy', 'true'); cnt.textContent = 'Wird geladen …';
      const r = FE.kandidaten(K.touren, { region: E.region ? FE.regionWert(E.region) : '', sports: sportenVon(E.sport), min: E.min }, K.ctx);
      if (my !== E.seq || gone) return;
      E.items = r.items; E.ohne = r.ohneStrecke; E.total = r.items.length; zeichneListe();
    };
    const body = h('div', { id: 'fue' },
      h('p', { class: 'muted small' }, 'Wähle Region, Sportart und Mindestbewertung. Deine am besten bewerteten Touren kommen als Buchtouren in ein neues Buch, mit Beschreibung (Eckdaten und deine Notiz) und Bildern aus deinen Fotos. Alles lässt sich danach ändern.'),
      h('label', { class: 'fld' }, 'Region', rgSel), rgInfo,
      h('div', { class: 'fld' }, h('span', { id: 'fue-sp-l' }, 'Sportart'), sportBox),
      h('label', { class: 'fld' }, 'Mindestbewertung', minSel),
      h('h3', { class: 'sub' }, 'Touren'),
      h('div', { class: 'row wrap fu-nall' }, h('button', { class: 'btn sm', id: 'fue-alle', onclick: () => { E.ab.clear(); list.querySelectorAll('input').forEach(c => { c.checked = true; }); upd(); } }, 'Alle'),
        h('button', { class: 'btn sm', id: 'fue-keine', onclick: () => { list.querySelectorAll('input').forEach(c => { c.checked = false; E.ab.add(c.closest('label').dataset.t); }); upd(); } }, 'Keine')),
      cnt, list, info,
      h('div', { class: 'row' }, h('button', { class: 'btn sm', id: 'fue-plus', 'aria-haspopup': 'dialog', onclick: async () => {
        const add = await Buecher.eigenWeitere(K, alle().map(c => c.tour)); if (!add || !add.length) return;
        add.forEach(c => { E.extra.set(c.tour, c); E.ab.delete(c.tour); }); zeichneListe();
      } }, h('span', { 'aria-hidden': 'true', html: Ico.svg('plus', 16) }), h('span', null, 'Weitere Tour hinzufügen …'))),
      h('h3', { class: 'sub' }, 'Buch'),
      h('label', { class: 'fld' }, 'Name des Buchs', nm), ord.el, err,
      h('div', { class: 'row end fu-nbar' }, h('button', { class: 'btn', id: 'fue-abbr', onclick: () => s.close() }, 'Abbrechen'), go));
    const s = sheet('Eigenen Wanderführer anlegen', body, { onclose: () => { gone = true; } });
    go.onclick = async () => {
      fehler('');
      const name = nm.value.trim(), o = ord.wert(), ids = [...list.querySelectorAll('input:checked')].map(c => c.closest('label').dataset.t);
      if (buecher.some(b => FuehrerDatei.normT(b.name) === FuehrerDatei.normT(name))) { fehler('Anlegen nicht möglich: Ein Buch „' + name + '“ gibt es schon'); nm.focus(); return; }
      let ordner = o.name || '';
      if (o.neu != null) { const r = FuehrerOrdner.pruefeOrdner(o.neu, ordnerNamen); if (r.fehler) { fehler('Anlegen nicht möglich: ' + r.fehler); return; } ordner = r.name; }
      E.busy = true; go.disabled = true; list.setAttribute('aria-busy', 'true');
      const fort = (i, n) => { go.textContent = 'Tour ' + i + ' von ' + n + ' …'; };
      try {
        const r = await Buecher.eigenSpeichere(name, ordner, { region: E.region ? FE.regionWert(E.region) : '', sports: sportenVon(E.sport), min: E.min }, alle().filter(c => ids.includes(c.tour)), E.items.map(c => c.tour), fort);
        s.close();
        toast(['Wanderführer „' + name + '“ angelegt', r.touren + (r.touren === 1 ? ' Buchtour' : ' Buchtouren'), r.bilder ? r.bilder + (r.bilder === 1 ? ' Bild' : ' Bilder') : ''].filter(Boolean).join(' · '), 6000);
        if (fertig) fertig(r);
      } catch (e) { E.busy = false; go.textContent = 'Wanderführer anlegen'; list.removeAttribute('aria-busy'); fehler('Anlegen nicht möglich: ' + e.message); upd(); }
    };
    fuelleRegionen(); zeichneSport(); nameVorschlag(); laden();
    // fehlende Regionen per Ortssuche ergänzen (höchstens eine Anfrage pro Sekunde, nur online; ohne Netz bleibt es bei den bekannten)
    if (regionen().ohne) Reisen.resolveRegions(K.touren, E.cells, () => { if (!gone) { fuelleRegionen(); } }, () => gone).catch(() => {});
    setTimeout(() => rgSel.focus({ preventScroll: true }), 250);
    return s;
  },
  /** „Weitere Tour hinzufügen …“: Suche über alle eigenen Touren mit Strecke (auch ohne Bewertung oder außerhalb der Auswahl). Gibt die gewählten Touren zurück (oder null). K: Ergebnis von eigenKontext; haben: schon aufgeführte Touren. */
  eigenWeitere(K, haben) {
    return new Promise(res => {
      const sel = new Map(); let done = false;
      const q = h('input', { type: 'search', id: 'fue-wq', placeholder: 'Tour suchen', 'aria-label': 'Tour suchen', autocomplete: 'off' }), l = h('div', { class: 'fu-nlist', id: 'fue-wl', role: 'group', 'aria-label': 'Touren' });
      const ok = h('button', { class: 'btn pri', id: 'fue-wok', disabled: true }, 'Hinzufügen');
      const fin = v => { if (done) return; done = true; s.close(); res(v); };
      const upd = () => { ok.disabled = !sel.size; ok.textContent = sel.size ? sel.size + ' hinzufügen' : 'Hinzufügen'; };
      const suche = () => {
        l.innerHTML = '';
        const rows = FuehrerEigen.suche(K.touren, q.value, K.ctx, 40).filter(c => !haben.includes(c.tour));
        if (!rows.length) l.append(h('p', { class: 'muted fu-none', role: 'status' }, 'Keine weitere Tour gefunden.'));
        rows.forEach(c => l.append(Buecher.eigenZeile(c, sel.has(c.tour), '', an => { if (an) sel.set(c.tour, c); else sel.delete(c.tour); upd(); })));
      };
      let t = 0; q.oninput = () => { clearTimeout(t); t = setTimeout(suche, 150); };
      ok.onclick = () => fin([...sel.values()]);
      const s = sheet('Weitere Tour hinzufügen', h('div', { id: 'fue-w' }, h('label', { class: 'fld' }, 'Suche', q), l,
        h('div', { class: 'row end fu-nbar' }, h('button', { class: 'btn', id: 'fue-wabbr', onclick: () => fin(null) }, 'Abbrechen'), ok)), { onclose: () => { if (!done) { done = true; res(null); } } });
      suche(); setTimeout(() => q.focus({ preventScroll: true }), 250);
    });
  },

  /* ---------- Buchtouren aus eigenen Touren bauen ---------- */
  /** Aus den gewählten Touren (Einträge von FuehrerEigen.kandidaten) Buchtouren für das Buch bid bauen und speichern: Strecke, Beschreibung (Eckdaten + Notiz), Bilder aus den Fotos der Tour.
      ord0: nächste Nummer. Die Bücherliste ändert der Aufrufer (metas). Gibt { metas, texte: Zahl, bilder: Zahl } zurück; eine Tour ohne brauchbare Strecke fällt weg. */
  async eigenTouren(bid, ord0, gew, fort) {
    const metas = [], pts = await DB.kvGet('guidepts:' + bid, {}), texte = [], fotoPlan = [], alleTouren = await Tours.list(), tm = Object.fromEntries(alleTouren.map(t => [t.id, t]));
    let ord = ord0, i = 0;
    for (const c of gew) {
      if (fort) fort(++i, gew.length);
      const t = tm[c.tour]; let p = []; try { p = await Tours.points(c.tour); } catch (e) { p = []; }
      p = p.filter(x => isFinite(x.lat) && isFinite(x.lon) && Math.abs(x.lat) <= 90 && Math.abs(x.lon) <= 180);
      if (p.length < 3) continue;
      const g = { titel: String(c.name || 'Tour').slice(0, 200), pts: p.map(x => ({ lat: x.lat, lon: x.lon, ele: x.ele != null && isFinite(x.ele) ? x.ele : null })), km: Math.round(Fuehrer.laenge(p)) / 1000, up: c.up };
      const bt = Fuehrer.buchtour(g, ord++, ''); bt.meta.tour = c.tour; bt.meta.f = '';
      metas.push(bt.meta); pts[bt.meta.id] = Fuehrer.packe(bt.pts);
      const text = FuehrerEigen.beschreibung(c, t && t.note); if (text) texte.push({ id: bid, tour: bt.meta.id, text });
      const fotos = FuehrerEigen.fotoAuswahl(await DB.byIndex('photos', 'tour', c.tour), FuehrerEigen.BILDER); if (fotos.length) fotoPlan.push({ tid: bt.meta.id, fotos });
      if (i % 5 === 0) await sleep(0);
    }
    if (metas.length) await DB.kvSet('guidepts:' + bid, pts);
    return { metas, texte, fotoPlan };
  },
  /** Nach dem Speichern der Bücherliste: Beschreibungen (als „aus Import“-Stand, nicht „von dir geändert“) und Bilder der Buchtouren. Gibt { beschr, bilder } zurück. */
  async eigenMaterial(bid, plan, fort) {
    const r = await Buecher.textAnwenden({ texte: plan.texte, bilder: [], buchtexte: [] });
    let bilder = 0, k = 0;
    for (const f of plan.fotoPlan) {
      if (fort) fort(++k, plan.fotoPlan.length);
      for (const p of f.fotos) {
        try { await Buecher.bildPlus(bid, f.tid, await Buecher.bildAus(Photos.url(p.id)), p.id); bilder++; }
        catch (e) { if (/Speicher/.test(e.message)) break; /* ein unlesbares Foto wird übersprungen */ }
      }
    }
    return { beschr: r.beschr, bilder };
  },
  /** Neues Buch anlegen. k: { region, sports, min }; gew: gewählte Einträge; vorgeschlagen: Kennungen aller Vorschläge der Liste (auch abgewählte: gelten als gesehen). Gibt { buch, touren, beschr, bilder } zurück. */
  async eigenSpeichere(name, ordner, k, gew, vorgeschlagen, fort) {
    const FE = FuehrerEigen;
    if (!gew.length) throw new Error('Keine Tour gewählt');
    if (gew.length > FE.MAX_TOUREN) throw new Error('Zu viele Touren (höchstens ' + FE.MAX_TOUREN + ' je Buch)');
    const bid = uid().slice(-9), plan = await Buecher.eigenTouren(bid, 0, gew, fort);
    if (!plan.metas.length) throw new Error('Keine der Touren hat eine Strecke');
    const buch = { id: bid, name: name.slice(0, 120), created: Date.now(), next: plan.metas.length, cover: 0, touren: plan.metas, auswahl: FE.neueAuswahl(Object.assign({ regionName: FE.regionName(k.region, '') }, k), Date.now(), vorgeschlagen) };
    if (ordner) buch.ordner = ordner;
    try {
      if (ordner) { const l = await Buecher.ordnerAlle(); if (!l.includes(ordner)) await Buecher.ordnerSpeichere(l.concat([ordner])); const zu = await Buecher.ordnerZuListe(), sk = FuehrerOrdner.schluessel(ordner); if (zu.includes(sk)) await DB.kvSet('guideFolderZu', zu.filter(x => x !== sk)); }
      await Buecher.aendere(l => { l.push(buch); return l; });
    } catch (e) { await DB.del('kv', 'guidepts:' + bid); throw e; }
    Buecher.ui.offen.add(bid);
    const m = await Buecher.eigenMaterial(bid, plan, null);
    return { buch, touren: plan.metas.length, beschr: m.beschr, bilder: m.bilder };
  },

  /* ---------- Aktualisieren ---------- */
  /** Passende Touren der Auswahl des Buchs, die noch nicht im Buch sind und noch nie vorgeschlagen waren. Gibt { items, ohne, pruefbar, k } zurück. */
  async eigenNeu(b) {
    const K = await Buecher.eigenKontext(), a = b.auswahl, FE = FuehrerEigen;
    if (!FE.pruefbar(a.region)) return { items: [], ohne: 0, pruefbar: false, K };
    const r = FE.kandidaten(K.touren, { region: a.region, sports: a.sports, min: a.min }, K.ctx);
    return { items: FE.neue(r.items, b), alle: r.items, ohne: r.ohneStrecke, pruefbar: true, K };
  },
  /** Gewählte neue Touren zum Buch hinzufügen (nie etwas löschen oder überschreiben). alle: alle passenden Touren, die jetzt vorgeschlagen waren (auch Abgewähltes) – sie werden nicht noch einmal gefragt. Gibt { touren, beschr, bilder } zurück. */
  async eigenHinzu(bid, gew, alle, fort) {
    const FE = FuehrerEigen, b0 = (await Buecher.liste()).find(x => x.id === bid);
    if (!b0 || !b0.auswahl) throw new Error('Dieses Buch hat keine Auswahl');
    gew = gew.filter(c => !FE.drin(c, b0)).slice(0, FE.MAX_TOUREN);      // was schon im Buch ist, kommt nie noch einmal
    const plan = await Buecher.eigenTouren(bid, Math.max(b0.next || 0, ...b0.touren.map(t => (t.ord || 0) + 1), 0), gew, fort);
    await Buecher.aendere(l => {
      const b = l.find(x => x.id === bid); if (!b) throw new Error('Das Buch ist inzwischen nicht mehr da');
      const da = new Set(b.touren.map(t => t.id));
      for (const t of plan.metas) if (!da.has(t.id)) b.touren.push(t);
      b.next = Math.max(b.next || 0, ...b.touren.map(t => (t.ord || 0) + 1));
      b.auswahl = Object.assign({}, b.auswahl, { gesehen: FE.gesehenNach(b.auswahl.gesehen, alle) });      // alles, was jetzt vorgeschlagen war (auch Abgewähltes), wird nicht noch einmal gefragt
      return l;
    });
    const m = await Buecher.eigenMaterial(bid, plan, null);
    return { touren: plan.metas.length, beschr: m.beschr, bilder: m.bilder };
  },
  /** Blatt „Neue Touren der Auswahl hinzufügen?“ am Buch. fertig(): nach dem Hinzufügen. */
  async eigenNeuBlatt(b, fertig) {
    const FE = FuehrerEigen, box = h('div', { id: 'fue-neu' }, h('p', { class: 'muted', role: 'status' }, 'Wird geladen …'));
    const s = sheet('Neue Touren der Auswahl hinzufügen?', h('div', null, h('p', { class: 'muted small', id: 'fue-neu-buch' }, '„' + b.name + '“'), box));
    const schliesse = () => h('div', { class: 'row end fu-nbar' }, h('button', { class: 'btn pri', id: 'fue-neu-x', onclick: () => s.close() }, 'Schließen'));
    const zeile = () => h('p', { class: 'muted small', id: 'fue-neu-ai' }, Buecher.eigenAuswahlText(b));
    let d;
    try { d = await Buecher.eigenNeu(b); } catch (e) { box.innerHTML = ''; box.append(h('p', { class: 'err', role: 'alert' }, 'Neue Touren suchen nicht möglich: ' + e.message), schliesse()); return s; }
    box.innerHTML = '';
    if (!d.pruefbar) { box.append(zeile(), h('p', { id: 'fue-neu-nopr' }, 'Diese Auswahl bezieht sich auf „' + (FE.regionName(b.auswahl.region, b.auswahl.regionName) || b.auswahl.region) + '“ aus Meine Touren. Das Tagebuch kennt diese Region nicht und kann deshalb keine neuen Touren dazu vorschlagen.'), schliesse()); return s; }
    if (!d.items.length) { box.append(zeile(), h('p', { id: 'fue-neu-keine' }, 'Keine neuen Touren, die zur Auswahl passen.'), h('p', { class: 'muted small' }, 'Hier erscheinen Touren, die seit dem Anlegen dazugekommen sind oder inzwischen zur Auswahl passen.'), schliesse()); return s; }
    const list = h('div', { class: 'fu-nlist', id: 'fue-nl', role: 'group', 'aria-label': 'Touren' }), cnt = h('p', { class: 'muted small', id: 'fue-ncnt', role: 'status', 'aria-live': 'polite' }), err = h('p', { class: 'err', id: 'fue-nerr', role: 'alert', hidden: true });
    const ok = h('button', { class: 'btn pri', id: 'fue-nok', disabled: true }, 'Hinzufügen');
    const upd = () => { const n = list.querySelectorAll('input:checked').length; cnt.textContent = n + ' von ' + d.items.length + ' gewählt'; ok.disabled = !n; };
    d.items.forEach(c => list.append(Buecher.eigenZeile(c, true, '', upd)));
    box.append(zeile(), h('p', { class: 'muted small' }, 'Diese Touren passen zur Auswahl und sind noch nicht im Buch.'),
      h('div', { class: 'row wrap fu-nall' }, h('button', { class: 'btn sm', id: 'fue-nalle', onclick: () => { list.querySelectorAll('input').forEach(c => { c.checked = true; }); upd(); } }, 'Alle'),
        h('button', { class: 'btn sm', id: 'fue-nkeine', onclick: () => { list.querySelectorAll('input').forEach(c => { c.checked = false; }); upd(); } }, 'Keine')),
      cnt, list, h('p', { class: 'muted small' }, 'Nicht gewählte Touren werden nicht noch einmal vorgeschlagen. Vorhandene Buchtouren bleiben unverändert.'), err,
      h('div', { class: 'row end fu-nbar' }, h('button', { class: 'btn', id: 'fue-nabbr', onclick: () => s.close() }, 'Später'), ok));
    ok.onclick = async () => {
      ok.disabled = true; err.hidden = true;
      const ids = [...list.querySelectorAll('input:checked')].map(c => c.closest('label').dataset.t);
      try {
        const r = await Buecher.eigenHinzu(b.id, d.items.filter(c => ids.includes(c.tour)), d.alle, (i, n) => { ok.textContent = 'Tour ' + i + ' von ' + n + ' …'; });
        s.close();
        toast([r.touren + (r.touren === 1 ? ' Buchtour' : ' Buchtouren') + ' hinzugefügt', r.bilder ? r.bilder + (r.bilder === 1 ? ' Bild' : ' Bilder') : ''].filter(Boolean).join(' · '), 6000);
        if (fertig) fertig(r);
      } catch (e) { err.textContent = 'Hinzufügen nicht möglich: ' + e.message; err.hidden = false; ok.textContent = 'Hinzufügen'; ok.disabled = false; }
    };
    upd();
    return s;
  },
  /** Text der Auswahl: „Auswahl: Pfälzerwald · Wandern · ab 4 Sternen“. */
  eigenAuswahlText(b) {
    const t = FuehrerEigen.auswahlTeile(b.auswahl, k => Sports.label(Sports.anzeige(k)));
    return 'Auswahl: ' + t.join(' · ');
  },

  /* ---------- Fotos der Tour für „Beschreibung“ ---------- */
  /** Blatt „Fotos der Tour wählen“ (aus „Beschreibung bearbeiten“): Fotos der verknüpften Tour, schon als Bild verwendete markiert. schonAnzahl: Zahl der Bilder der Buchtour. Gibt die neue Bilderliste zurück (oder null). */
  async eigenFotos(b, bt, schonAnzahl) {
    const FT = FuehrerText, frei = Math.max(0, FT.BILD_MAX - schonAnzahl);
    const fotos = (await DB.byIndex('photos', 'tour', bt.tour)).filter(p => !p.video).sort((a, c) => (a.ts || 0) - (c.ts || 0) || (a.id < c.id ? -1 : 1)), schon = new Set(await Buecher.fotoIds(b.id, bt.id));
    const nur = fotos.filter(p => !schon.has(p.id));
    return new Promise(res => {
      const sel = new Set(); let done = false;
      const infoP = h('p', { class: 'muted small', id: 'fue-fi', role: 'status' }), ok = h('button', { class: 'btn pri', id: 'fue-fok', disabled: true }, 'Hinzufügen'), err = h('p', { class: 'err', id: 'fue-ferr', role: 'alert', hidden: true });
      const grid = h('div', { class: 'fu-pg', id: 'fue-pg', role: 'group', 'aria-label': 'Fotos der Tour' });
      const fin = v => { if (done) return; done = true; s.close(); res(v); };
      const upd = () => {
        infoP.textContent = !fotos.length ? '' : !frei ? 'Die Buchtour hat schon ' + FT.BILD_MAX + ' Bilder. Entferne zuerst ein Bild.' : !nur.length ? 'Alle Fotos der Tour sind schon dabei.' : sel.size + ' von ' + frei + ' möglichen Bildern gewählt';
        grid.querySelectorAll('.fu-pf:not([data-schon])').forEach(x => { x.disabled = !sel.has(x.dataset.id) && sel.size >= frei; });
        ok.disabled = !sel.size;
      };
      fotos.forEach((p, i) => {
        const an = schon.has(p.id), x = h('button', { type: 'button', class: 'fu-pf', 'data-id': p.id }, h('img', { src: Photos.thumb(p.id), alt: '', loading: 'lazy' }), h('span', { class: 'fu-pk', 'aria-hidden': 'true' }), an ? h('small', null, 'schon dabei') : null);
        x.setAttribute('aria-label', 'Foto ' + (i + 1) + ' von ' + fotos.length + (an ? ', schon dabei' : ''));
        if (an || !frei) { x.disabled = true; if (an) x.dataset.schon = '1'; }
        else { x.setAttribute('aria-pressed', 'false'); x.onclick = () => { const on = !sel.has(p.id); if (on) sel.add(p.id); else sel.delete(p.id); x.setAttribute('aria-pressed', String(on)); x.classList.toggle('on', on); upd(); }; }
        grid.append(x);
      });
      ok.onclick = async () => {
        ok.disabled = true; err.hidden = true; let l = null, bad = 0, n = 0;
        try {
          for (const id of fotos.map(p => p.id).filter(id => sel.has(id))) {
            ok.textContent = 'Bild ' + (n + 1) + ' von ' + sel.size + ' …';
            try { l = await Buecher.bildPlus(b.id, bt.id, await Buecher.bildAus(Photos.url(id)), id); n++; }
            catch (e) { if (/Speicher|Mehr als/.test(e.message)) throw e; bad++; }
          }
          if (n) toast(n === 1 ? 'Bild gespeichert' : n + ' Bilder gespeichert');
          if (bad) toast((n ? n + ' gespeichert · ' : '') + bad + (bad === 1 ? ' Foto lässt sich nicht lesen' : ' Fotos lassen sich nicht lesen'), 6000);
          fin(l);
        } catch (e) { err.textContent = 'Bilder hinzufügen nicht möglich: ' + e.message; err.hidden = false; ok.textContent = 'Hinzufügen'; ok.disabled = !sel.size; if (l) { done = true; s.close(); res(l); } }
      };
      const s = sheet('Fotos der Tour wählen', h('div', { id: 'fue-f' }, h('p', { class: 'muted small', id: 'fue-f-buch' }, bt.title), infoP,
        fotos.length ? grid : h('p', { class: 'muted', id: 'fue-fkeine' }, 'Zu dieser Tour gibt es keine Fotos.'), err,
        h('div', { class: 'row end fu-nbar' }, h('button', { class: 'btn', id: 'fue-fabbr', onclick: () => fin(null) }, 'Abbrechen'), ok)), { onclose: () => { if (!done) { done = true; res(null); } } });
      upd();
    });
  },
});
