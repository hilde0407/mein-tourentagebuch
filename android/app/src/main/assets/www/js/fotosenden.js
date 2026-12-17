'use strict';
/* 2.64.0: „Fotos an Meine Touren senden“ – einzelne Fotos gezielt senden (einseitig: Tagebuch → Meine Touren), nur auf Wunsch und nach Rückfrage.
   Zwei Einstiege, ein Blatt: Tourseite → Teilen & Export → „Fotos an Meine Touren senden …“ (Fotos dieser Tour) und Fotos → „Auswählen“ → „An Meine Touren senden …“
   (beliebige Fotos aus verschiedenen Touren). Das Blatt zeigt die Fotos je Tour als Raster: antippen = auswählen; „schon in Meine Touren“ und „dort gelöscht“ sind ausgegraut.
   Fotos ohne Tour gehen nicht (Hinweis); gehört ein Foto zu einer Tour, die noch nicht in Meine Touren ist, geht es erst nach „Tour mitsenden“ (Senden.eine, wie „An Meine Touren senden …“).
   Die Übertragung ist der Auftrag des Foto-Abgleichs (MedienAbgleich.mitFortschritt: Verkleinern auf 2200 px, Duplikat- und Löschregel, Kommentare der gesendeten Fotos, Fortschritt,
   Abbrechen, läuft bei gesperrtem Bildschirm weiter). Regeln: js/calc-fotosenden.js. Bei Aus („Mit Meine Touren zusammenarbeiten“): kein Eintrag, kein Netzaufruf. */
const FotoSenden = {
  _busy: false,
  /** Eintrag/Knopf zeigen? Nur bei An und bestehender Verbindung. */
  sichtbar(acc) { return MT.aktiv() && FotoSendenCalc.AKTIV(acc); },
  /** Tourseite: alle Fotos dieser Tour. */
  async tour(t, after) { if (!MT.aktiv()) return null; return FotoSenden.oeffne({ fotos: await MedienAbgleich.lokal(t.id), vor: new Set(), tourId: t.id }, after); },
  /** Fotos-Seite: die ausgewählten Fotos (beliebige Touren), vorgewählt. */
  async fotos(liste, after) { if (!MT.aktiv()) return null; return FotoSenden.oeffne({ fotos: liste, vor: new Set(liste.filter(p => !p.video).map(p => p.id)) }, after); },

  async oeffne(o, after) {
    if (!MT.aktiv()) return null;
    if (FotoSenden._busy || MedienAbgleich._busy || Senden._busy) { toast('Senden läuft schon'); return null; }
    const acc = await Senden.konto(null); if (!acc) return null;
    const host = Senden.host(acc.base);
    FotoSenden._busy = true;
    const body = h('div', { id: 'fs-sheet' }, h('p', { class: 'muted', id: 'fs-laden' }, 'Stand in Meine Touren wird gelesen …'));
    let fertig = false;
    const s = sheet('Fotos an Meine Touren senden', body, { onclose: () => { fertig = true; FotoSenden._busy = false; } });
    let gr;
    try {
      const tours = Object.fromEntries((await Tours.list()).map(t => [t.id, t]));
      gr = FotoSendenCalc.gruppiere(o.fotos, tours, acc);
      let i = 0;
      for (const g of gr) {
        if (fertig) return null;
        $('#fs-laden', body).textContent = 'Stand in Meine Touren wird gelesen … ' + (++i) + ' von ' + gr.length;
        g.lokal = g.tid ? await MedienAbgleich.lokal(g.tid) : g.photos;
        g.mit = false; g.r = null;
        if (g.art === 'mt') {
          try { g.r = await MedienAbgleich.lese(acc, MedienCalc.mtId(g.tour)); }
          catch (e) {
            if (e.relogin || !e.dauerhaft) throw e;
            g.art = 'dortWeg'; g.grund = NeuVerbindenCalc.TEXT.tot;
            if (NeuVerbindenCalc.beweistTot(e)) { g.tot = true; await NeuVerbinden.merke(g.tour); }      // 2.64.2: nachgewiesen tot → Knopf „Mit Meine Touren neu verbinden …“
          }
          if (g.art === 'mt') await NeuVerbinden.vergiss(g.tour.id);
          if (g.r && g.r.darf_schreiben === false) { g.art = 'nichtMoeglich'; g.grund = 'Dieses Konto darf nur ansehen. Senden ist damit nicht möglich.'; }
        }
      }
    } catch (e) { s.close(); toastFehler('Senden', e, 8000); if (e.relogin && after) after(); return null; }
    if (fertig) return null;
    // 2.64.2: gehört ein Foto zu einer Tour ohne Kennung, liegt dort aber am selben Tag eine ähnliche (Handy hier, Uhr dort)? Dann verbinden statt „Tour mitsenden“ (keine zweite Tour)
    if (gr.some(g => g.art === 'neueTour')) {
      try {
        const liste = await Import.MT.tours(acc), lokal = await Tours.list();
        for (const g of gr) if (g.art === 'neueTour') { g.kand = NeuVerbindenCalc.zuordnung(g.tour, liste, lokal, NeuVerbinden.opt()); g.liste = liste; }
      } catch (e) { if (e.relogin) { s.close(); toastFehler('Senden', e, 8000); if (after) after(); return null; } }      // sonst: ohne Prüfung weiter, Senden.eine prüft noch einmal
    }
    if (fertig) return null;
    FotoSenden.blatt(s, body, gr, acc, host, o, after);
    return s;
  },

  blatt(s, body, gr, acc, host, o, after) {
    const pick = new Set(o.vor), zust = {};
    const rechne = () => { for (const g of gr) Object.assign(zust, FotoSendenCalc.zustaende(g, g.lokal, g.r, g.mit)); };
    const wlan = UI.toggle('Nur über WLAN (große Mengen)', Set_.get('mtWlan') !== false, v => Set_.set('mtWlan', !!v), { id: 'ab-wlan' });
    const cnt = h('p', { class: 'muted small', id: 'fs-zahl', 'aria-live': 'polite' }), liste = h('div', { id: 'fs-gruppen' });
    const go = h('button', { class: 'btn pri', id: 'fs-go', disabled: true }, 'Senden');
    const alle = h('button', { class: 'btn sm', id: 'fs-alle' }, 'Alle'), keine = h('button', { class: 'btn sm', id: 'fs-keine' }, 'Keine');
    const wirk = () => FotoSendenCalc.wirksam(pick, zust);
    const nWahl = () => Object.keys(zust).filter(id => FotoSendenCalc.waehlbar(zust[id])).length;
    const upd = () => {
      const n = wirk().length;
      go.disabled = !n; go.textContent = FotoSendenCalc.knopf(n);
      cnt.textContent = FotoSendenCalc.gewaehlt(n, nWahl());
      alle.disabled = !nWahl();
    };
    const zeichne = () => {
      rechne(); liste.innerHTML = '';
      gr.forEach((g, gi) => {
        const c = FotoSendenCalc.zaehle(Object.fromEntries(g.photos.map(p => [p.id, zust[p.id]])));
        const kopf = [h('h3', { class: 'sub fs-name', id: 'fs-g-' + gi }, g.tour ? g.tour.name : 'Ohne Tour'),
          h('p', { class: 'muted small fs-zeile' }, [g.tour ? F.dshort(g.tour.start) : '', FotoSendenCalc.zeile(c)].filter(Boolean).join(' · '))];
        if (g.art === 'neueTour' && g.kand && g.kand.length) kopf.push(h('p', { class: 'small', id: 'fs-zuordnen-' + gi }, NeuVerbindenCalc.TEXT.verbindenFotos),
          h('button', { class: 'btn fs-neu', id: 'fs-verbinden-' + gi, onclick: () => { s.close(); NeuVerbinden.zuordnen(g.tour, g.kand, g.liste, acc, () => { FotoSenden.oeffne(o, after); }, { modus: 'fotos' }); } }, NeuVerbindenCalc.TEXT.eintragZuordnen));
        else if (g.art === 'neueTour') kopf.push(UI.toggle('Tour „' + g.tour.name + '“ mitsenden', g.mit, v => { g.mit = !!v; zeichne(); }, { id: 'fs-mit-' + gi }),
          h('p', { class: 'muted small' }, 'Diese Tour ist noch nicht in Meine Touren. Ihre Fotos gehen erst, wenn die Tour mit Strecke, Name, Notiz und Sternen dort ist.'));
        else if (g.grund) {
          kopf.push(h('p', { class: 'small fs-grund', id: 'fs-grund-' + gi }, 'Nicht möglich: ' + g.grund));
          if (g.tot && NeuVerbindenCalc.sichtbar(g.tour, acc, { [g.tour.id]: { id: g.tour.mtId } })) kopf.push(h('button', { class: 'btn fs-neu', id: 'fs-neu-' + gi, onclick: () => { s.close(); NeuVerbinden.dialog(g.tour, () => { FotoSenden.oeffne(o, after); }); } }, NeuVerbindenCalc.TEXT.eintrag));
        }
        const grid = h('div', { class: 'fs-grid', role: 'group', 'aria-label': 'Fotos ' + (g.tour ? g.tour.name : 'ohne Tour') });
        g.photos.forEach((p, i) => {
          const z = zust[p.id], an = wirk().includes(p.id), ok = FotoSendenCalc.waehlbar(z);
          const b = h('button', { class: 'fs-t' + (an ? ' on' : '') + (ok ? '' : ' aus') + ' z-' + z, 'data-id': p.id, 'data-z': z, role: 'checkbox', 'aria-checked': an ? 'true' : 'false', 'aria-disabled': ok ? null : 'true',
            'aria-label': FotoSendenCalc.etikett(i, g.photos.length, z, an), onclick: () => {
              if (!ok) { toast(FotoSendenCalc.TEXT[z] ? 'Nicht wählbar: ' + FotoSendenCalc.TEXT[z] : 'Nicht wählbar'); return; }
              if (pick.has(p.id)) pick.delete(p.id); else pick.add(p.id);
              b.classList.toggle('on', pick.has(p.id)); b.setAttribute('aria-checked', pick.has(p.id) ? 'true' : 'false'); b.setAttribute('aria-label', FotoSendenCalc.etikett(i, g.photos.length, z, pick.has(p.id))); upd();
            } }, h('img', { src: Photos.thumb(p.id), alt: '', loading: 'lazy' }), UI.vidMark(p), h('span', { class: 'fs-h', html: an ? Ico.svg('check', 16) : '' }));
          grid.append(b);
        });
        liste.append(h('section', { class: 'fs-g' }, kopf, grid));
      });
      upd();
    };
    alle.onclick = () => { Object.keys(zust).filter(id => FotoSendenCalc.waehlbar(zust[id])).forEach(id => pick.add(id)); zeichne(); };
    keine.onclick = () => { pick.clear(); zeichne(); };
    const hatVideo = gr.some(g => g.photos.some(p => p.video));
    body.innerHTML = '';
    body.append(h('p', { id: 'fs-info' }, 'Tippe die Fotos an, die an ' + host + ' gesendet werden sollen. Es geht nur, was du markierst – erst nach „Senden“ und einer Rückfrage.'),
      h('p', { class: 'muted small', id: 'fs-info2' }, 'Kommentare zu den Fotos gehen mit. Was dort schon ist oder dort gelöscht wurde, bleibt ausgegraut.'),
      h('div', { class: 'row wrap fs-leiste' }, alle, keine), cnt, liste,
      hatVideo ? h('p', { class: 'muted small', id: 'fs-video' }, 'Videos gehören nicht dazu. Sie gleichst du mit „Mit Meine Touren abgleichen …“ ab (nur im WLAN, mit Größenprüfung).') : null,
      wlan,
      h('div', { class: 'row end fu-nbar' }, h('button', { class: 'btn', id: 'fs-abbr', onclick: () => s.close() }, 'Abbrechen'), go));
    go.onclick = () => FotoSenden.los(s, gr, pick, zust, acc, host, after);
    zeichne();
  },

  /** Rückfrage, dann (falls nötig) Touren mitsenden, dann der Auftrag des Foto-Abgleichs. */
  async los(s, gr, pick, zust, acc, host, after) {
    const aus = () => { s.close(); toast('Senden nicht möglich: Die Zusammenarbeit mit Meine Touren ist ausgeschaltet', 7000); };      // Schalter während des Dialogs ausgeschaltet: nichts senden
    if (!MT.aktiv()) { aus(); return; }
    const ids = new Set(FotoSendenCalc.wirksam(pick, zust));
    if (!ids.size) return;
    if (!await Senden.httpOk(acc)) return;
    if (!MT.aktiv()) { aus(); return; }
    const neue = gr.filter(g => g.art === 'neueTour' && g.mit && g.photos.some(p => ids.has(p.id)));
    const sel = gr.map(g => ({ g, fotos: g.photos.filter(p => ids.has(p.id)) })).filter(x => x.fotos.length);
    const bytes = MedienCalc.auswahl({ holen: [], senden: sel.flatMap(x => x.fotos), videosHolen: [], videosSenden: [], darfSchreiben: true }, 'senden', {}).bytes;
    const f = FotoSendenCalc.frage(ids.size, neue.map(g => g.tour.name), bytes, host, acc.name);
    if (!await confirmBox(f.titel, f.text, 'Senden')) return;
    if (!MT.aktiv()) { aus(); return; }
    s.close();
    FotoSenden._busy = true;
    const hinweise = [], items = [];
    try {
      if (neue.length) {      // Touren zuerst, mit demselben Baustein wie „An Meine Touren senden …“
        try {
          await PhotoSources.progress('Touren an Meine Touren senden', async upd => {
            const liste = await Import.MT.tours(acc), lokal = await Tours.list();
            for (let i = 0; i < neue.length; i++) {
              const g = neue[i]; upd(i, neue.length, g.tour.name);
              try { const r = await Senden.eine(acc, g.tour, { liste, lokal }); g.mtId = r.id; g.tour = (await DB.get('tours', g.tour.id)) || g.tour; }
              catch (e) { if (e.relogin || e.verboten) throw e; hinweise.push('Tour „' + g.tour.name + '“ nicht gesendet: ' + String(e.message || e).replace(/\.$/, '')); }
            }
          }, { note: 'Bitte die App geöffnet lassen, bis das Senden fertig ist.' });
        } catch (e) { FotoSenden._busy = false; toastFehler('Senden', e, 9000); Tours.invalidate(); if (after) after(); return; }
      }
      for (const { g, fotos } of sel) {
        if (g.art === 'mt') items.push(FotoSendenCalc.item(g.tour, MedienCalc.mtId(g.tour), g.r, fotos));
        else if (g.art === 'neueTour' && g.mtId) {
          let r = null; try { r = await MedienAbgleich.lese(acc, g.mtId); } catch (e) { if (e.relogin) throw e; }      // Tour gab es dort schon (Doppelte erkannt): was dort liegt, nicht noch einmal senden
          const plan = r ? MedienCalc.fotoPlan(await MedienAbgleich.lokal(g.tour.id), r, {}) : null, neu = plan ? new Set(plan.senden.map(p => p.id)) : null;
          const rest = neu ? fotos.filter(p => neu.has(p.id)) : fotos;
          if (rest.length) items.push(FotoSendenCalc.item(g.tour, g.mtId, r, rest));
        }
      }
    } catch (e) { FotoSenden._busy = false; toastFehler('Senden', e, 9000); if (e.relogin && after) after(); return; }
    FotoSenden._busy = false;
    if (!items.length) { toast(hinweise.length ? 'Senden nicht möglich: ' + hinweise[0] : 'Nichts zu senden: Die Fotos sind in Meine Touren schon vorhanden', 7000); Tours.invalidate(); if (after) after(); return; }
    await MedienAbgleich.mitFortschritt(acc, items, after, { titel: 'Fotos an Meine Touren senden', nurSenden: true, hinweise });
  },
};
