'use strict';
/* Startseite: kleine Karte „Letzter Skitag“ (2.58.0). Titel und Datum der jüngsten Tour der Sportart Ski alpin (nicht älter als 12 Monate), vier Kennzahlen (Abfahrten, Abstieg,
   Höchste Geschwindigkeit, Dauer) und eine schmale Leiste der Zeitverteilung (Auf der Piste, Im Lift, Warten am Lift, Übrige Zeit). Antippen öffnet die Ski-Seite der Tour (#/tour/<id>/ski).
   Rechnung: js/calc-skitag.js auf der vorhandenen Ski-Rechnung – ohne Netz, ohne WebGL, ohne Pistennamen. Das Ergebnis wird im kv „skitag“ zwischengehalten (Schlüssel: Tour und ihre Zahlen),
   damit die Startseite sofort steht. Keine Skitour oder zu alt: der Baustein erscheint nicht. Texte aus Daten (Tourname) nur als Text. */
Home.add('skitag', 35, async ({ all, now }) => {
  const t = SkiTag.waehle(all, now.getTime());
  if (!t) return null;
  let memo = null;
  try { memo = await DB.kvGet('skitag', null); } catch (e) { memo = null; }
  let d;
  if (SkiTag.gueltig(memo, t)) d = memo.d;
  else {
    d = SkiTag.ausPunkten(await Tours.points(t.id, { original: true }));      // ein Fehler hier bricht nur diesen Baustein ab (Home fängt ihn) und wird nicht gemerkt
    DB.kvSet('skitag', { k: SkiTag.schluessel(t), d }).catch(() => {});
  }
  if (!d) return null;
  const teile = SkiTag.anteile(d.zeit);
  const kmh = v => (+v).toLocaleString('de-DE', { maximumFractionDigits: 0 }) + ' km/h';
  const bar = h('div', { class: 'sktbar', role: 'img', 'aria-label': 'Zeitverteilung: ' + teile.map(x => x.name + ' ' + F.dur(x.s)).join(', ') },
    teile.map(x => h('i', { class: 'skiz skiz-' + (x.k === 'uebrig' ? 'sonst' : x.k), style: { flex: x.s.toFixed(1) } })));
  const leg = h('ul', { class: 'sktleg', 'aria-hidden': 'true' }, teile.map(x => h('li', null,
    h('i', { class: 'skizsw skiz skiz-' + (x.k === 'uebrig' ? 'sonst' : x.k) }), h('span', { class: 'sktn' }, x.name), h('b', { class: 'sktv' }, F.dur(x.s)))));
  const karte = h('a', { class: 'skitag', id: 'skitag-karte', href: '#/tour/' + encodeURIComponent(String(t.id)) + '/ski' },
    h('span', { class: 'skt-k' }, h('span', { class: 'skt-t' }, h('b', null, t.name), h('small', null, F.date(t.start))), h('span', { class: 'skt-p', html: Ico.svg('next', 20) || '›', 'aria-hidden': 'true' })),
    UI.figs([[String(d.abfahrten), 'Abfahrten'], [F.m(d.abstiegM), 'Abstieg'], [kmh(d.vMaxKmh), 'Höchste Geschwindigkeit'], [F.dur(d.dauerS), 'Dauer']], { cols: 2, cls: 'skt-figs', id: 'skitag-figs' }),
    bar, leg);
  return UI.section('Letzter Skitag', karte, { id: 'skitag' });
}, { label: 'Letzter Skitag', sub: 'Abfahrten, Abstieg, Zeitverteilung des jüngsten Skitags (höchstens 12 Monate alt)', def: true });
