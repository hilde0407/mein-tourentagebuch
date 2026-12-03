'use strict';
/* Statistik (2.44.0): vier Reiter statt sieben – Übersicht, Bestwerte, Auswertung, Kalender (alle vier passen ohne Wischen auf den Bildschirm).
   Aus „Vergleich“ und „Ziele“ wurden Abschnitte unter der Übersicht, „Fitness“ ist ein Abschnitt der Auswertung; der Jahresrückblick hängt als Knopf neben der Jahresauswahl.
   Adressen: #/stats/<reiter>[/<abschnitt>]; die alten Adressen bleiben gültig (STATS_ALT): vergleich → Übersicht, Abschnitt „Vergleich“; ziele → Übersicht, Abschnitt „Ziele“;
   fitness → Auswertung, Abschnitt „Fitness“; bestwerte → Bestwerte. Ein Abschnitt wird nach dem Aufbau in Sicht gerollt. */
const STATS_REITER = ['ueber', 'rekorde', 'auswertung', 'kalender'];
const STATS_ALT = { vergleich: ['ueber', 'vergleich'], ziele: ['ueber', 'ziele'], fitness: ['auswertung', 'fitness'], bestwerte: ['rekorde', null] };
Views['/stats'] = async (root, [tab0, sec0]) => {
  const all = (await Tours.list()).filter(Jahr.zaehlt);      // gleiche Filterregel und Kennzahlen wie der Jahresrückblick (calc-jahr.js)
  const years = [...new Set(all.map(t => new Date(t.start).getFullYear()))].sort((a, b) => b - a);
  let tab = 'ueber', ziel = ['vergleich', 'ziele', 'fitness'].includes(sec0) ? sec0 : null;
  if (STATS_REITER.includes(tab0)) tab = tab0; else if (STATS_ALT[tab0]) { tab = STATS_ALT[tab0][0]; ziel = STATS_ALT[tab0][1] || ziel; }
  if (!(tab === 'ueber' && ['vergleich', 'ziele'].includes(ziel)) && !(tab === 'auswertung' && ziel === 'fitness')) ziel = null;
  let year = years[0] || new Date().getFullYear(), sport = '';
  const gr = StatGruppen.aktuell();      // 2.19.0: eigene Statistik-Gruppen (Einstellungen → Sportarten → Statistik-Gruppen)
  const body = h('div', { class: 'pad' });
  root.append(topbar('Statistik', { back: true }), body);
  /** Abschnitt mit Überschrift (und Hinweis) und festem Anker; füllt `fn(el)` (darf ein Versprechen liefern). */
  const abschnitt = (id, titel, sub, fn) => { const el = h('section', { class: 'st-sec', id: 'st-sec-' + id }, ...(titel ? Ausw.sec(titel, sub) : [])); body.append(el); return fn(el); };
  const draw = async () => {
    body.innerHTML = '';
    const warte = [];
    const sel = h('select', { 'aria-label': 'Zeitraum', id: 'st-year', onchange: e => { year = e.target.value === 'all' ? 'all' : +e.target.value; draw(); } }, h('option', { value: 'all', selected: year === 'all' }, 'Gesamte Zeit'), years.map(y => h('option', { value: y, selected: y === year }, y)));
    // 2.19.0: jede Sportart einzeln (nach Kategorien), dazu die selbst angelegten Statistik-Gruppen; keine festen Gruppen mehr („Ski (alle Arten)“ entfällt)
    // 2.20.0: Chips statt Auswahlliste – dasselbe Muster „Sportart filtern“ wie Karte und Tourenliste (UI.sportChips), nur Sportarten mit Touren
    if (!StatGruppen.gueltig(sport, gr)) sport = '';
    const reiter = UI.reiter([['ueber', 'Übersicht'], ['rekorde', 'Bestwerte'], ['auswertung', 'Auswertung'], ['kalender', 'Kalender']], tab, k => { tab = k; ziel = null; draw(); }, { id: 'st-tabs', label: 'Statistik', cls: 'vier' });
    const zielSec = () => ziel ? body.querySelector('#st-sec-' + ziel) : null;
    const rolle = () => { const z = zielSec(); if (z) z.scrollIntoView({ block: 'start' }); };
    if (!all.length && tab !== 'ueber') { body.append(reiter, Ausw.leerKeine()); reiter.zeige(); return; }      // 2.24.0: noch gar keine Touren – derselbe Leerzustand mit Weg zu Aufzeichnung und Import
    const ss = UI.chips(UI.sportChips(StatGruppen.chipAuswahl(all.map(t => t.sport), gr), sport, k => { sport = k; draw(); }), { id: 'st-sport-f' });
    ss.setAttribute('role', 'group'); ss.setAttribute('aria-label', 'Sportart');
    const jahrKnopf = h('a', { class: 'btn sm st-jahrbtn', id: 'st-jahr', href: year === 'all' ? '#/jahr' : '#/jahr/' + year, html: Ico.svg('calendar', 18) + '<span>Jahresrückblick</span>' });
    if (all.length) body.append(h('div', { class: 'row st-zeit' }, sel, tab === 'ueber' ? jahrKnopf : null), ss);      // 2.44.0: der Jahresrückblick hängt in der Übersicht neben der Jahresauswahl
    const ts = all.filter(t => (year === 'all' || new Date(t.start).getFullYear() === year) && Sports.passt(sport, t.sport, gr));
    body.append(reiter); reiter.zeige();      // 2.24.0: den gewählten Reiter in Sicht holen (bisher fand die Suche den Chip „Alle Sportarten“ der Sportart-Leiste statt des Reiters)
    if (tab === 'auswertung') {
      Ausw.auswertung(body, ts, { all, year, sport });
      warte.push(abschnitt('fitness', null, null, el => Ausw.fitness(el, ts, { all, year, sport })));      // 2.44.0: „Fitness“ ist ein Abschnitt am Ende der Auswertung (gilt unabhängig von Zeitraum und Sportart)
    } else if (tab !== 'ueber') { Ausw[tab](body, ts, { all, year, sport }); }
    else {
      if (!all.length) body.append(Ausw.leerKeine());
      else if (!ts.length) body.append(Ausw.leerZeitraum());
      else uebersicht(ts);
      if (all.length) abschnitt('vergleich', 'Vergleich zweier Jahre', 'Strecke, Aufstieg, Dauer und Touren von zwei Jahren gegeneinander. Die Sportart oben gilt, den Zeitraum wählst du hier selbst.', el => Ausw.vergleich(el, ts, { all, year, sport }));
      warte.push(abschnitt('ziele', 'Ziele', 'Jahres- und Wochenziele mit Prognose. Zeitraum und Sportart oben gelten hier nicht.', el => Ausw.ziele(el, ts, { all, year, sport })));
    }
    if (ziel) { rolle(); await Promise.all(warte.filter(Boolean)).catch(() => {}); rolle(); ziel = null; }
  };
  const uebersicht = ts => {
    const k = Jahr.kennzahlen(ts);
    body.append(h('div', { class: 'kpis' },
      kpi(k.n, 'Touren'), kpi(F.km(k.dist), 'Strecke'), kpi(F.m(k.up), 'Aufstieg'), kpi(F.dur(k.zeit), 'Dauer'), kpi(k.tage, 'Aktive Tage'),
      kpi(F.km(k.dist / k.n), 'Ø pro Tour')));
    // Monatsbalken
    const mon = Array(12).fill(0); ts.forEach(t => { if (year !== 'all') mon[new Date(t.start).getMonth()] += t.dist; });
    if (year !== 'all') {
      const mx = Math.max(...mon, 1);
      body.append(h('h3', null, 'Strecke je Monat'), h('div', { class: 'bars' }, mon.map((v, i) => h('div', { class: 'bar' }, h('i', { style: { height: (v / mx * 100) + '%' }, title: F.km(v) }), h('small', null, 'JFMAMJJASOND'[i])))));
    } else {
      const by = {}; ts.forEach(t => { const y = new Date(t.start).getFullYear(); by[y] = (by[y] || 0) + t.dist; });
      const mx = Math.max(...Object.values(by), 1);
      body.append(h('h3', null, 'Strecke je Jahr'), h('div', { class: 'hbars' }, Object.keys(by).sort().reverse().map(y => h('div', { class: 'hb' }, h('span', null, y), h('div', null, h('i', { style: { width: (by[y] / mx * 100) + '%' } })), h('b', null, F.km(by[y]))))));
    }
    const bs = {}; ts.forEach(t => { const k = StatGruppen.schluessel(t.sport, gr); bs[k] = (bs[k] || 0) + t.dist; });      // 2.19.0: Gruppenmitglieder in einer Zeile
    const tot = Object.values(bs).reduce((a, b) => a + b, 0) || 1;
    body.append(h('h3', null, 'Sportarten'), h('div', { class: 'hbars', id: 'st-sport' }, Object.entries(bs).sort((a, b) => b[1] - a[1]).map(([k, v]) => h('div', { class: 'hb', 'data-sport': k, title: StatGruppen.titel(k, gr) || null }, h('span', null, StatGruppen.icon(k, gr) + ' ' + StatGruppen.beschriftung(k, gr)), h('div', null, h('i', { style: { width: (v / tot * 100) + '%', background: MapKit.sportColor[StatGruppen.farbSport(k, gr)] } })), h('b', null, F.km(v))))));
    // Puls: Mittelwerte und die Zeit in den Pulszonen über alle Touren des Zeitraums
    const hts = ts.filter(t => t.hrAvg);
    if (hts.length) {
      const zone = [0, 0, 0, 0, 0];
      hts.forEach(t => (t.hrZones || []).forEach((v, i) => { zone[i] += v; }));
      const ztot = zone.reduce((a, b) => a + b, 0) || 1;
      body.append(h('h3', null, 'Puls'), h('div', { class: 'kpis' },
        kpi(Math.round(hts.reduce((a, t) => a + t.hrAvg, 0) / hts.length) + ' bpm', 'Ø Puls'),
        kpi(Math.max(...hts.map(t => t.hrMax)) + ' bpm', 'Höchster Puls'),
        kpi(hts.length, hts.length === 1 ? 'Tour mit Puls' : 'Touren mit Puls')));
      body.append(h('div', { class: 'hbars' }, zone.map((v, i) => (v ? h('div', { class: 'hb' },
        h('span', null, MapKit.hrName[i]), h('div', null, h('i', { style: { width: (v / ztot * 100) + '%', background: MapKit.hrColor[i] } })), h('b', null, F.dur(v))) : null))));
      const hard = hts.slice().sort((a, b) => b.hrAvg - a.hrAvg).slice(0, 3);
      body.append(h('div', { class: 'list' }, hard.map(t => h('a', { class: 'li', href: '#/tour/' + t.id },
        h('span', { class: 'li-i hrt' }, '♥'), h('span', { class: 'li-t' }, h('b', null, t.hrAvg + ' bpm im Schnitt'), h('small', null, t.name + ' · ' + F.dshort(t.start)))))));
    }
  };
  const kpi = (v, l) => UI.fig(v, l);
  draw();
};
