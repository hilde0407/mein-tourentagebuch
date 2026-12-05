'use strict';
/* Wanderführer: eigene Bewertung und Notiz je Buchtour, Buch und deine Tour im Vergleich, Einkehr (2.49.0). Rechnung in js/calc-fuehrer-meine.js; Austausch mit Meine Touren in js/calc-fuehrer-datei.js.
   Leitfaden Regel „Bewertung, Notiz, Vergleich und Einkehr bei Buchtouren“ (Meine Touren Regel 36): Die Beschreibung (Text aus dem Buch, Regel 34) bleibt getrennt von deiner Bewertung (Sterne 1 bis 5) und Notiz
   (höchstens 1000 Zeichen). EINE QUELLE, NIE ZWEI: Folgt eine eigene Tour der Buchtour (oder gehört sie zu einem eigenen Wanderführer), gilt die Bewertung und Notiz der TOUR und „Bewertung und Notiz bearbeiten …“
   ändert die Tour; sonst sind es eigene Felder der Buchtour (kv „guides“, Felder ms und mn; Teil der Sicherung). Der Dialog sagt im ersten Satz, welcher Fall vorliegt.
   Speicher: kv „guides“ (Felder `ms`, `mn` je Buchtour) bzw. die Tour selbst (stars, starsMan, note). Dialoge: Blatt mit „Abbrechen“ links und „Speichern“ rechts. */
Object.assign(Buecher, {
  /** Die Tour, die für die Buchtour gilt: die jüngste folgende (Stand st) oder die Tour, aus der sie in einem eigenen Wanderführer entstand. tm: { Kennung: Tour }. */
  tourFuer(b, bt, st, tm) { return FuehrerMeine.tourVon(bt, ((st && st.buecher[b.id]) || { touren: {} }).touren[bt.id] || [], tm); },
  /** Kleine Sterne unter dem Namen (nur mit Bewertung); null ohne. */
  meineSterne(n) {
    if (!n) return null;
    return h('small', { class: 'fu-ms', role: 'img', 'aria-label': 'Meine Bewertung: ' + n + ' von 5 Sternen' }, h('span', { 'aria-hidden': 'true', html: Ico.svg('star', 14).repeat(n) }));
  },
  /** Die Notiz unter der Zeile (eingeklappt, bis man sie öffnet): Text, darunter woher sie kommt. */
  meineNotizBox(b, bt, g, id) {
    const w = h('div', { class: 'fu-nw', id, 'data-bt': bt.id, hidden: !Buecher.ui.nopen.has(b.id + '\u0001' + bt.id) },
      h('div', { class: 'fu-btt fu-nt' }, Buecher.verlinke(g.notiz)),
      h('p', { class: 'muted small fu-nq' }, g.tour ? ['Notiz aus deiner Tour: ', h('a', { href: '#/tour/' + g.tour.id }, g.tour.name || 'Tour')] : 'Deine Notiz zu dieser Buchtour. Sie steht nicht im Buch.'));
    return w;
  },
  /** Knopf „Notiz“ (nur mit Notiz): klappt die Notiz unter der Zeile auf und zu. */
  meineNotizKnopf(b, bt, w, treffer) {
    const k = h('button', { class: 'btn sm fu-nk' + (treffer ? ' treffer' : ''), 'data-a': 'notiz', 'aria-expanded': w.hidden ? 'false' : 'true', 'aria-controls': w.id,
      onclick: () => { const auf = w.hidden; w.hidden = !auf; k.setAttribute('aria-expanded', String(auf)); const key = b.id + '\u0001' + bt.id; if (auf) Buecher.ui.nopen.add(key); else Buecher.ui.nopen.delete(key); } },
      h('span', { 'aria-hidden': 'true', html: Ico.svg('note', 18) }), h('span', null, 'Notiz' + (treffer ? ' · Treffer' : '')));
    k.setAttribute('aria-label', 'Notiz zu „' + bt.title + '“ ' + (w.hidden ? 'zeigen' : 'ausblenden'));
    return k;
  },
  /** Speichern: mit verknüpfter Tour ändert es die Tour (stars, note), sonst die eigenen Felder der Buchtour. Wirft mit verständlichem Grund. */
  async meineSpeichere(b, bt, tour, sterne, notiz) {
    if (tour) {
      const t = await DB.get('tours', tour.id); if (!t) throw new Error('Die Tour ist inzwischen nicht mehr da');
      let ch = FuehrerMeine.setzeTourSterne(t, sterne);
      const n = String(notiz).replace(/\r\n/g, '\n').trim();
      if (n.length > FuehrerMeine.TOUR_NOTIZ_MAX) throw new Error('Die Notiz ist zu lang (höchstens ' + FuehrerMeine.TOUR_NOTIZ_MAX.toLocaleString('de-DE') + ' Zeichen)');
      if (n !== String(t.note || '').trim()) { t.note = n; ch = true; }
      if (ch) await Tours.save(t);
      return ch;
    }
    const p = FuehrerMeine.notizPruefe(notiz);
    if (p.zuLang) throw new Error('Die Notiz ist zu lang (höchstens ' + FuehrerMeine.NOTIZ_MAX.toLocaleString('de-DE') + ' Zeichen)');
    let ch = false;
    await Buecher.aendere(l => {
      const x = l.find(y => y.id === b.id), e = x && x.touren.find(y => y.id === bt.id); if (!e) throw new Error('Die Buchtour ist inzwischen nicht mehr da');
      const vor = JSON.stringify([e.ms, e.mn]); FuehrerMeine.setzeEigene(e, { sterne, notiz: p.text });
      ch = JSON.stringify([e.ms, e.mn]) !== vor; return ch ? l : undefined;
    });
    return ch;
  },
  /** Blatt „Bewertung und Notiz“ einer Buchtour. tour: die geltende Tour oder null. nachher: nach dem Speichern (Seite neu lesen). */
  meineBlatt(b, bt, tour, nachher) {
    const g = FuehrerMeine.gilt(bt, tour); let sterne = g.sterne;
    const lead = tour ? h('p', { class: 'fu-ml', id: 'fu-mn-lead' }, 'Diese Buchtour gehört zu deiner Tour „' + (tour.name || 'Tour') + '“. Bewertung und Notiz gelten für die Tour und erscheinen auch dort.')
      : h('p', { class: 'fu-ml', id: 'fu-mn-lead' }, 'Deine eigene Bewertung und Notiz zu dieser Buchtour. Sie stehen nicht im Buch. Wenn du die Tour gewandert bist, gelten Bewertung und Notiz deiner Tour.');
    const rate = h('div', { class: 'rate fu-rate', id: 'fu-mn-rate', role: 'radiogroup', 'aria-label': 'Meine Bewertung' }), clr = h('button', { class: 'btn sm', id: 'fu-mn-clr', hidden: true, onclick: () => { sterne = 0; zeigeSterne(); } }, 'Bewertung entfernen');
    const knoepfe = [1, 2, 3, 4, 5].map(i => h('button', { class: 'star', type: 'button', role: 'radio', 'data-n': i, 'aria-label': i + (i === 1 ? ' Stern' : ' Sterne'), onclick: () => { sterne = sterne === i ? 0 : i; zeigeSterne(); } }));
    const zeigeSterne = () => { knoepfe.forEach((k, j) => { const i = j + 1; k.classList.toggle('on', i <= sterne); k.setAttribute('aria-checked', i === sterne ? 'true' : 'false'); k.innerHTML = Ico.svg(i <= sterne ? 'star' : 'staro', 24); }); clr.hidden = !sterne; };
    rate.append(...knoepfe); zeigeSterne();
    const ta = h('textarea', { id: 'fu-mn-text', rows: 4, maxlength: g.max, spellcheck: 'true', 'aria-label': 'Notiz', placeholder: 'z. B. Parkplatz früh voll' }), zahl = h('small', { class: 'muted', id: 'fu-mn-zahl' }), err = h('p', { class: 'err', id: 'fu-mn-err', role: 'alert' });
    ta.value = g.notiz;
    const z = () => { zahl.textContent = ta.value.length.toLocaleString('de-DE') + ' von ' + g.max.toLocaleString('de-DE') + ' Zeichen'; }; ta.oninput = z; z();
    const save = h('button', { class: 'btn pri', id: 'fu-mn-save', onclick: async () => {
      save.disabled = true; err.textContent = '';
      try {
        const ch = await Buecher.meineSpeichere(b, bt, tour, sterne, ta.value);
        s.close(); if (ch) { toast('Bewertung und Notiz gespeichert'); if (nachher) await nachher(); }
      } catch (e) { save.disabled = false; err.textContent = fehlerText('Speichern', e); }
    } }, 'Speichern');
    const s = sheet('Bewertung und Notiz', h('div', { id: 'fu-mn' }, h('p', { class: 'muted small fu-mt', id: 'fu-mn-tour' }, bt.title), lead,
      h('div', { class: 'fu-mst' }, h('span', { class: 'fu-mlbl' }, 'Meine Bewertung'), rate, clr),
      h('label', { class: 'fld' }, 'Notiz', ta), zahl, err,
      h('div', { class: 'row end' }, h('button', { class: 'btn', id: 'fu-mn-abbr', onclick: () => s.close() }, 'Abbrechen'), save)));
    return s;
  },

  /* ---------- Buch und deine Tour im Vergleich (nur Anzeige) ---------- */
  /** Zeilen für den Vergleich, wenn die Buchtour gelaufen ist (die jüngste folgende Tour) und der Text die Werte sicher nennt; sonst []. */
  async sollIst(b, bt, text) {
    if (!bt || b.auswahl || bt.tour || !String(text || '').trim()) return [];
    const st = await Buecher.stand([b]), ids = ((st.buecher[b.id] || { touren: {} }).touren[bt.id]) || [];
    if (!ids.length) return [];
    const t = (await Tours.list()).find(x => x.id === ids[0]);
    return FuehrerMeine.sollIst(text, t, false);
  },
  /** Die kleine Tabelle „Buch und deine Tour im Vergleich“ (null ohne Zeilen). */
  sollIstTabelle(zeilen) {
    if (!zeilen || !zeilen.length) return null;
    const nm = { km: 'Strecke', up: 'Aufstieg', dauer: 'Dauer' }, f = (k, v) => (k === 'km' ? F.km(v * 1000) : k === 'up' ? F.m(v) : F.dur(v));
    return h('section', { class: 'fu-si', id: 'fu-si' }, h('h4', null, 'Buch und deine Tour im Vergleich'),
      h('table', { class: 'fu-sit' }, h('thead', null, h('tr', null, h('th', { scope: 'col' }, h('span', { class: 'vh' }, 'Angabe')), h('th', { scope: 'col' }, 'Laut Buch'), h('th', { scope: 'col' }, 'Deine Tour'), h('th', { scope: 'col' }, 'Abweichung'))),
        h('tbody', null, zeilen.map(r => h('tr', { 'data-k': r.k }, h('th', { scope: 'row' }, nm[r.k]), h('td', null, f(r.k, r.buch)), h('td', null, f(r.k, r.echt)), h('td', { class: 'fu-sia' }, FuehrerMeine.abwText(r.abw)))))),
      h('p', { class: 'muted small' }, 'Die Werte deiner Tour (GPX) gelten. Die Angaben aus dem Buch sind nur ein Hinweis.'));
  },

  /* ---------- Einkehr ---------- */
  EK_BLOCK: 40,
  /** Blatt „Einkehr und Rast“: alle Abschnitte „Einkehr …“ der Beschreibungen aller Bücher, durchsuchbar, Filter Buch/Ordner; der Name der Buchtour ist ein Link (o.zeige(buchId, buchtourId) zeigt sie auf der Seite). */
  async einkehrBlatt(o) {
    const buecher = await Buecher.liste(), texte = {};
    for (const b of buecher) texte[b.id] = await Buecher.texte(b.id);
    const items = FuehrerMeine.einkehrListe(buecher, texte, null), koll = (a, c) => String(a).localeCompare(String(c), 'de', { numeric: true, sensitivity: 'base' });
    const ordner = [...new Set(items.map(i => i.ordner).filter(Boolean))].sort(koll), namen = [...new Set(items.map(i => i.book))].sort(koll), mitOhne = ordner.length && items.some(i => !i.ordner);
    let q = '', filt = '', lim = Buecher.EK_BLOCK;
    const list = h('div', { class: 'fu-el', id: 'fu-el' }), cnt = h('p', { class: 'muted small', id: 'fu-ecnt', role: 'status', 'aria-live': 'polite' });
    const suche = h('input', { type: 'search', id: 'fu-eq', placeholder: 'Einkehr suchen', 'aria-label': 'Einkehr suchen', autocomplete: 'off', oninput: e => { q = e.target.value.trim().slice(0, 80); lim = Buecher.EK_BLOCK; zeichne(); } });
    const wahl = h('select', { id: 'fu-ef', 'aria-label': 'Buch oder Ordner', onchange: e => { filt = e.target.value; lim = Buecher.EK_BLOCK; zeichne(); } },
      h('option', { value: '' }, 'Alle Bücher'),
      ordner.length ? h('optgroup', { label: 'Ordner' }, ordner.map(n => h('option', { value: 'f:' + n }, n)), mitOhne ? h('option', { value: 'f:' }, 'Ohne Ordner') : null) : null,
      h('optgroup', { label: 'Bücher' }, namen.map(n => h('option', { value: 'b:' + n }, n))));
    const zeichne = () => {
      const t = FuehrerMeine.einkehrFilter(items, q, filt), zeige = t.slice(0, lim);
      cnt.textContent = t.length === items.length && !q && !filt ? anz(t.length, 'Buchtour', 'Buchtouren') : t.length ? anz(t.length, 'Treffer', 'Treffer') : '';
      list.innerHTML = '';
      if (!t.length) { list.append(h('p', { class: 'muted fu-enone', id: 'fu-enone' }, 'Keine Einkehr zu „' + q + '“ gefunden.')); return; }
      zeige.forEach(i => list.append(h('article', { class: 'fu-ei', 'data-bt': i.id, 'data-b': i.buchId },
        h('div', { class: 'fu-eh' }, h('button', { class: 'fu-et', type: 'button', onclick: () => { s.close(); if (o && o.zeige) o.zeige(i.buchId, i.id); } }, i.title), h('small', { class: 'muted' }, i.book + (i.ordner ? ' · ' + i.ordner : ''))),
        i.abschnitte.map(a => h('div', { class: 'fu-es' }, h('b', { class: 'muted small' }, a.titel), h('div', { class: 'fu-btt' }, Buecher.verlinke(a.text)))))));
      if (t.length > lim) list.append(h('div', { class: 'row fu-emore' }, h('button', { class: 'btn sm', id: 'fu-emore', onclick: () => { lim += Buecher.EK_BLOCK; zeichne(); } }, 'Mehr anzeigen'), h('span', { class: 'muted small' }, zeige.length + ' von ' + t.length)));
    };
    const s = sheet('Einkehr und Rast', h('div', { id: 'fu-ek' }, h('p', { class: 'muted small', id: 'fu-ek-hinweis' }, 'Öffnungszeiten prüfen, Angaben aus dem Buch.'),
      items.length ? h('div', { class: 'fu-ebar' }, suche, wahl) : null, items.length ? cnt : null,
      items.length ? list : h('p', { class: 'muted fu-enone', id: 'fu-enone' }, 'In den Beschreibungen steht noch keine Einkehr. Sie erscheint hier, sobald eine Beschreibung einen Abschnitt „Einkehr …“ hat.'),
      h('div', { class: 'row end' }, h('button', { class: 'btn pri', id: 'fu-ek-x', onclick: () => s.close() }, 'Schließen'))));
    if (items.length) zeichne();
    return s;
  },
});
Buecher.ui.nopen = new Set();      // geöffnete Notizen (Buch + Buchtour), nur im Speicher
