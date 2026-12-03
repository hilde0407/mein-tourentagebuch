'use strict';
/* Aufräumen (2.44.0): alles zum Aufräumen an EINEM Ort – Mehr → Daten → Aufräumen (#/aufraeumen). Vorher verteilt auf „Touren importieren“ (Aufräumen) und „Foto-Quellen“.
   Vier Zeilen: Doppelte Touren prüfen (mit Stand), Doppelte Fotos prüfen, Beim Import übersprungen (Liste im Blatt), Vorhandene Videos umwandeln (nur in der App). */
Views['/aufraeumen'] = async root => {
  const body = h('div', { class: 'pad' });
  root.append(topbar('Aufräumen', { back: true }), body);
  body.append(h('p', { class: 'muted' }, 'Hier prüfst du, was doppelt oder übrig ist. Nichts wird von selbst geändert oder gelöscht.'));
  const zeilen = [];
  /* 2.23.0: „Doppelte Touren prüfen“ zeigt den Stand („3 mögliche doppelte Touren“ bzw. „Keine doppelten Touren“); billig berechnet, ohne Fotos */
  const dupRow = UI.row({ icon: 'swap', title: 'Doppelte Touren prüfen', sub: 'Gleiche Tour aus mehreren Quellen finden und zusammenführen', href: '#/doppelt', id: 'au-dup' });
  Dup.stand().then(st => { const sub = dupRow.querySelector('.li-s, small, .sub'); if (sub) sub.textContent = st.text + ' · Gleiche Tour aus mehreren Quellen zusammenführen'; dupRow.dataset.n = st.n; }).catch(() => {});
  /* 2.24.1: Liste „Beim Import übersprungen“ (schon vorhanden oder früher gelöscht); gehört zum Gerät, nicht zur Sicherung */
  const skipRow = UI.row({ icon: 'list', title: 'Beim Import übersprungen', sub: 'Nichts übersprungen', id: 'au-skip', onclick: () => skipBlatt().catch(e => toastFehler('Liste öffnen', e)) });
  const skipSub = l => { const sub = skipRow.querySelector('small'); if (sub) sub.textContent = l.length ? (l.length === 1 ? '1 Tour' : l.length + ' Touren') + ' · zuletzt ' + F.date(l[0].am) + ' · schon vorhanden oder früher gelöscht' : 'Nichts übersprungen'; };
  ImportLog.liste().then(skipSub).catch(() => {});
  async function skipBlatt() {
    const l = await ImportLog.liste(), da = new Set((await Tours.list()).map(t => t.id)), liste = h('div', { class: 'list', id: 'skip-list' });
    for (const e of l) {
      const grund = e.art === 'geloescht' ? 'früher gelöscht, nicht importiert' : 'schon vorhanden' + (e.mn ? ' als „' + e.mn + '“' : '') + (ImportDup.GRUND[e.g] ? ' (' + ImportDup.GRUND[e.g] + ')' : '');
      const sub = [e.s ? F.date(e.s) : '', e.d ? F.km(e.d) : '', grund].filter(Boolean).join(' · ');
      liste.append(e.mit && da.has(e.mit) ? UI.row({ title: e.n || 'Tour', sub, onclick: () => { s.close(); Nav.go('/tour/' + e.mit); } }) : UI.row({ title: e.n || 'Tour', sub }));
    }
    const s = sheet('Beim Import übersprungen', h('div', null,
      h('p', { class: 'muted small' }, 'Diese Touren hat die App beim Import nicht angelegt, weil es sie schon gab oder weil du sie gelöscht hast. Die letzten 100 stehen hier.'),
      l.length ? liste : h('p', { class: 'muted', id: 'skip-leer' }, 'Beim Import wurde noch nichts übersprungen.'),
      h('div', { class: 'row end' },
        l.length ? h('button', { class: 'btn', id: 'skip-clear', onclick: async () => { if (await confirmBox('Liste leeren?', 'Die Liste der beim Import übersprungenen Touren wird geleert. Die Touren selbst bleiben unberührt.', 'Leeren')) { await ImportLog.leeren(); s.close(); skipSub([]); toast('Liste geleert'); } } }, 'Liste leeren') : null,
        h('button', { class: 'btn pri', onclick: () => s.close() }, 'Fertig'))));
  }

  zeilen.push(dupRow, UI.row({ icon: 'photo', title: 'Doppelte Fotos prüfen', sub: 'Gleiche Fotos und Videos finden und aufräumen', href: '#/fotodoppelt', id: 'au-fotodup' }), skipRow);
  if (window.MTApp) zeilen.push(UI.row({ icon: 'video', title: 'Vorhandene Videos umwandeln', sub: 'HEVC-Videos in H.264, damit sie hier abspielen', onclick: () => Videos.alle(), id: 'au-vconv' }));
  body.append(UI.list(zeilen, { id: 'au-liste' }));
};
