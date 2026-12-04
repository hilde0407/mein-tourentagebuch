'use strict';
/* 2.29.0: Oberfläche zu „Wie oft habe ich diese Strecke gemacht?“ – Rechnung in js/calc-strecken.js, Gruppen aus Tours.streckenGruppen().
   Drei Stellen nutzen sie: Tourseite (ruhiger Hinweis „Diese Strecke hast du 3-mal gemacht“), Tourenliste (Kennzeichen „3×“, Filter „Mehrfach gelaufen“, Sortierung „Häufigkeit“)
   und Statistik → Bestwerte („Lieblingsstrecken“). Alles erscheint erst, wenn die Gruppen fertig sind (die Seiten stehen vorher); ohne Treffer bleibt alles unsichtbar. */
const StreckenUI = {
  /** Kleines Kennzeichen „3×“ für eine Tourzeile (Liniensymbol + Zahl; Sprachausgabe: „3-mal gemacht“).
      2.32.0: Stehen nicht alle Touren der Strecke in der Liste, folgt „(1 weitere nicht in der Liste)“, am Handy kurz „+1 ausgeblendet“; Tooltip und Sprachausgabe nennen Daten (und abweichende Namen) der ausgeblendeten Touren.
      hid: Touren der Strecke, die nicht in der Liste stehen (Strecken.ausgeblendet); name: Name der Zeile. */
  kennzeichen(n, hid, name) {
    const k = hid ? hid.length : 0, titel = Strecken.kennzeichenTitel(n) + (k ? '. ' + Strecken.ausgeblendetTitel(hid, name, F.date) : '');
    return h('span', { class: 'mal' + (k ? ' malw' : ''), role: 'img', 'aria-label': titel, title: titel },
      h('span', { html: Ico.svg('loop', 14) }), h('span', { 'aria-hidden': 'true' }, Strecken.kennzeichen(n)),
      k ? h('span', { class: 'mal-l', 'aria-hidden': 'true' }, ' ' + Strecken.zusatz(k)) : null, k ? h('span', { class: 'mal-s', 'aria-hidden': 'true' }, ' ' + Strecken.zusatzKurz(k)) : null);
  },
  /** Blatt „Diese Strecke: 3-mal gemacht“: alle Läufe (neueste zuerst) mit Datum und Wochentag, Name, Dauer, Strecke. aktuell: Kennung der gerade gezeigten Tour (wird markiert, Tipp schließt das Blatt),
      jede andere Zeile öffnet ihre Tour. Darunter, wenn es mindestens zwei Touren derselben Sportart mit Dauer gibt, kürzeste und längste Dauer. */
  liste(g, aktuell) {
    const wrap = h('div', { id: 'mal-blatt' });
    let m = null;
    const zeilen = g.runs.map(r => {
      const t = r.tour, hier = r.ids.includes(aktuell);
      const sub = [t.name, t.dur > 0 ? F.dur(t.dur) : null, t.dist > 0 ? F.km(t.dist) : null].filter(Boolean).join(' · ');
      return UI.row({ icon: hier ? 'check' : 'loop', title: F.date(t.start), sub, id: 'mal-z-' + t.id, trail: hier ? 'Diese Tour' : null, onclick: () => { m.close(); if (!hier) Nav.go('/tour/' + t.id); } });
    });
    wrap.append(UI.list(zeilen, { cls: 'menu', id: 'mal-liste' }));
    const bezug = g.runs.find(r => r.ids.includes(aktuell));
    const v = bezug ? Strecken.vergleich(g, bezug.tour) : null;
    if (v) {
      wrap.append(h('h3', { class: 'sub' }, 'Vergleich'), UI.list([
        UI.row({ icon: 'trophy', title: 'Kürzeste Dauer: ' + F.dur(v.schnellste.dur), sub: F.date(v.schnellste.start) + ' · ' + v.schnellste.name, id: 'mal-schnell', onclick: () => { m.close(); if (v.schnellste.id !== aktuell) Nav.go('/tour/' + v.schnellste.id); } }),
        UI.row({ icon: 'clock', title: 'Längste Dauer: ' + F.dur(v.langsamste.dur), sub: F.date(v.langsamste.start) + ' · ' + v.langsamste.name, id: 'mal-lang', onclick: () => { m.close(); if (v.langsamste.id !== aktuell) Nav.go('/tour/' + v.langsamste.id); } })], { cls: 'menu' }));
      if (v.n < g.n) wrap.append(h('p', { class: 'muted small' }, 'Verglichen werden nur Touren derselben Sportart (' + Sports.label(bezug.tour.sport) + ').'));
    }
    m = sheet('Diese Strecke: ' + Strecken.mal(g.n) + ' gemacht', wrap);
    return m;
  },
  /** Hinweis auf der Tourseite einer gemachten Tour: „Diese Strecke hast du 3-mal gemacht“, Tipp öffnet die Liste. Füllt `box`, sobald die Gruppen fertig sind; ohne weitere Treffer bleibt `box` leer. */
  async hinweis(box, t) {
    const au = await Tours.streckenGruppen();
    const g = au && au.byTour.get(t.id);
    if (!g) { if (au) await StreckenUI.warum(box, t); return; }
    box.append(h('button', { class: 'banner schon mal', id: 'mal', 'aria-haspopup': 'dialog', onclick: () => StreckenUI.liste(g, t.id) },
      h('span', { class: 'sg-i', html: Ico.svg('loop', 20) }), h('span', { class: 'mal-t' }, Strecken.hinweisText(g.n)), h('span', { class: 'mal-c', html: Ico.svg('next', 18) })));
  },
  /** 2.44.1: Ruhige Zeile unter dem Hinweis, wenn die Strecke nur einmal gefunden wurde, es aber ähnliche Touren gibt: „Diese Strecke wurde nur einmal gefunden. Ähnliche Touren: … zählt nicht, weil …“.
      Ohne nahe Kandidaten bleibt `box` leer; bei einem Fehler auch (der Hinweis ist nie Pflicht, aber der Fehler steht im Protokoll). */
  async warum(box, t) {
    try {
      const alle = await Tours.list(), w = await Strecken.warum(t, alle, x => Tours.points(x.id));
      try {      // kennt Meine Touren (falls verbunden) mehr Läufe dieser Strecke als das Tagebuch? Nur ein Zusatz: Fehler und fehlende Verbindung bleiben still
        const acc = Strecken.mtIdVon(t) ? await MT.konto() : null;
        if (acc) { const r = await Import.MT.get(acc, '/api/repeats'); if (r.status === 200) w.mt = Strecken.nurInMT(JSON.parse(r.body), t, alle); }
      } catch (e) { /* Zusatz fehlt */ }
      const text = Strecken.warumText(w, F.date);
      if (text) box.append(h('p', { class: 'muted small', id: 'mal-warum' }, text));
    } catch (e) { console.error('Strecken: warum', e); }
  },
  /** Abschnitt „Lieblingsstrecken“ (Statistik → Bestwerte): die zehn meistgemachten Strecken der gewählten Touren (Zeitraum, Sportart). all: alle Touren (für die Gruppen), ts: die gewählten.
      Der Abschnitt steht sofort da und füllt sich, sobald die Gruppen fertig sind; ohne Mehrfach-Strecken erscheint der leere Zustand. */
  lieblinge(ts) {
    const box = h('div', { id: 'lieblinge-box' }, h('p', { class: 'muted small', id: 'lieblinge-rechnet' }, 'Wird berechnet …'));
    const sec = UI.section('Lieblingsstrecken', box, { id: 'lieblinge', sub: 'Die Strecken, die du am häufigsten gemacht hast – gleiche Strecke, auch in Gegenrichtung.' });
    Tours.streckenGruppen(ts).then(au => {
      box.innerHTML = '';
      const top = au ? Strecken.lieblinge(au) : [];
      if (!top.length) { box.append(h('p', { class: 'muted', id: 'lieblinge-leer' }, au ? 'Noch keine Strecke mehrfach gemacht. Sobald du eine Strecke zum zweiten Mal gehst oder fährst, erscheint sie hier.' : 'Die Strecken konnten nicht berechnet werden.')); return; }
      box.append(h('div', { class: 'list', id: 'lieblinge-liste' }, top.map((g, i) => {
        const d = F.date;
        const zeile2 = 'Erstes Mal ' + d(g.erste) + ' · Letztes Mal ' + d(g.letzte) + (g.schnellste ? ' · Kürzeste Dauer ' + F.dur(g.schnellste.dur) : '');
        return h('button', { class: 'li lieb', 'data-n': g.n, id: 'lieb-' + i, onclick: () => StreckenUI.liste(g, null) },
          h('span', { class: 'li-i', html: Ico.svg('loop', 22) }),
          h('span', { class: 'li-t' }, h('b', null, g.name || 'Tour'), h('small', null, Strecken.mal(g.n) + ' gemacht · ' + F.km(g.dist) + ' gesamt'), h('small', null, zeile2)),
          h('span', { class: 'li-r' }, Strecken.kennzeichen(g.n)));
      })));
    }).catch(() => { box.innerHTML = ''; });
    return sec;
  },
};
