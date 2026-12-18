'use strict';
/* Gerüst: Router, untere Leiste, Kopfzeile, Seite „Mehr“, Startablauf. Ansichten registrieren sich in Views[...]. */
const Views = {};
const Nav = {
  cleanup: null, cur: '', sperre: null,
  /* Fünf Reiter; „Aufzeichnen“ sitzt in der Mitte. Was nicht hier steht, liegt unter „Mehr“ oder ist von Start/Touren aus erreichbar. */
  tabs: [['/start', 'Start', 'home'], ['/', 'Touren', 'tours'], ['/rec', 'Aufzeichnen', 'rec'], ['/photos', 'Fotos', 'photo'], ['/mehr', 'Mehr', 'more']],
  /* Welcher Reiter ist auf welcher Seite markiert */
  home: { '/tour': '/', '/map': '/', '/story': '/', '/fix': '/', '/flug': '/',
    '/reisen': '/mehr', '/reise': '/mehr', '/album': '/mehr', '/stats': '/mehr', '/jahr': '/mehr', '/import': '/mehr', '/doppelt': '/mehr', '/geplant': '/mehr', '/aufraeumen': '/mehr', '/fotodoppelt': '/mehr', '/settings': '/mehr', '/sources': '/mehr', '/plan': '/mehr', '/fuehrer': '/mehr', '/offline': '/mehr', '/geraetecheck': '/mehr' },
  /* Seiten, auf denen man an einer Sache arbeitet: ohne untere Leiste, mit „Zurück“ */
  deep: ['/tour', '/story', '/settings', '/import', '/doppelt', '/geplant', '/aufraeumen', '/fotodoppelt', '/sources', '/reise', '/album', '/fix', '/flug', '/plan', '/offline', '/geraetecheck'],
  go(path) { if (location.hash === '#' + path) Nav.render(); else location.hash = '#' + path; },
  back() { if (history.length > 1 && Nav.depth > 0) { history.back(); } else Nav.go(Nav.oben() || Nav.home[Nav.cur] || '/start'); },
  /** 2.22.0: Eine Ebene höher innerhalb der Einstellungen (/settings/<gruppe>/<seite> → /settings/<gruppe> → /settings), sonst nichts. */
  oben() { const p = Nav.raw.split('/').filter(Boolean); return Nav.cur === '/plan' ? '/geplant' : Nav.cur === '/settings' && p.length > 1 ? '/' + p.slice(0, -1).join('/') : ''; },      // 2.44.0: aus dem Editor ohne Verlauf zurück zur Seite „Planen“
  depth: 0,
  /** Rendert nie zweimal gleichzeitig: Ein laufender Aufbau wird zu Ende geführt, danach wird höchstens einmal neu gezeichnet. */
  async render() {
    if (Nav._busy) { Nav._again = true; return; }
    Nav._busy = true;
    try {
      do { Nav._again = false; await Nav._render1(); } while (Nav._again);
    } finally { Nav._busy = false; }
  },
  async _render1() {
    const raw = location.hash.slice(1) || '/start';
    const parts = raw.split('/').filter(Boolean);
    let key = '/' + (parts[0] || '');
    if (!Views[key]) key = '/';      // unbekannte Adresse: Tourenliste
    const route = Views[key];
    /* 2.24.0: Sperre – eine Seite mit ungesicherter Arbeit (Planung) fragt nach, bevor man sie verlässt. Bei „Abbrechen“ bleibt man; die Adresse wird zurückgesetzt. */
    if (Nav.sperre && Nav.raw && raw !== Nav.raw) {
      const frei = await Nav.sperre();
      if (!frei) { history.replaceState(null, '', '#' + Nav.raw); return; }
      Nav.sperre = null;
    }
    if (Nav.cleanup) { try { Nav.cleanup(); } catch (e) { /* weiter */ } Nav.cleanup = null; }
    const gen = Nav.gen = (Nav.gen || 0) + 1;      // 2.24.2: Wurde währenddessen schon weiternavigiert, baut die ALTE Seite ihre Aufräumfunktion sofort selbst ab (sonst blieb eine Karte übrig)
    const root = $('#view');
    /* Rollposition je Adresse merken: Wer aus der Tourenliste eine Tour öffnet und zurückgeht, steht wieder an derselben Stelle (2.0.3).
       „Zurück“ erkennt man daran, dass die neue Adresse die vorletzte im eigenen Verlauf ist. */
    if (Nav.raw) Nav.pos[Nav.raw] = root.scrollTop;
    const st = Nav.stack, isBack = st.length > 1 && st[st.length - 2] === raw;
    if (isBack) st.pop(); else if (st[st.length - 1] !== raw) { st.push(raw); if (st.length > 60) st.shift(); }
    Nav.raw = raw;
    root.innerHTML = ''; root.scrollTop = 0;
    Nav.cur = key;
    const tab = Nav.home[key] || key, deep = Nav.deep.includes(key);
    $$('#tabs a').forEach(a => { const on = a.dataset.p === tab; a.classList.toggle('on', on); if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    $('#tabs').classList.toggle('hide', deep); root.classList.toggle('notabs', deep);
    Nav.syncRec();
    try { const c = await route(root, parts.slice(1).map(decodeURIComponent)); if (gen === Nav.gen) Nav.cleanup = c; else if (typeof c === 'function') { try { c(); } catch (e2) { /* weiter */ } } }
    catch (e) { root.append(UI.empty({ title: 'Anzeigen nicht möglich', text: String(e.message || e) })); console.error(e); }
    if (isBack && Nav.pos[raw] && Nav.raw === raw) root.scrollTop = Nav.pos[raw];
  },
  pos: {}, stack: [], raw: '',
  /** Die Scheibe „Aufzeichnen“ wird rot, solange eine Aufzeichnung läuft oder pausiert ist. */
  syncRec() {
    const a = $('#tabs a.rec'); if (!a) return;
    let live = false;
    try { const st = window.MTApp ? JSON.parse(MTApp.status()) : {}; live = (st.state === 'recording' || st.state === 'paused') && !AufnahmeCalc.unterbrochen(st); } catch (e) { /* ohne Hülle */ }      // 2.12.0: unterbrochen ist keine laufende Aufnahme
    a.classList.toggle('live', live);
    a.setAttribute('aria-label', live ? 'Aufzeichnen – Aufzeichnung läuft' : 'Aufzeichnen');
  },
};
/** Wegweiser-Zeichen – dasselbe Motiv wie bei „Meine Touren“. */
function logoMark() { return h('span', { class: 'logo', 'aria-hidden': 'true', html: Ico.svg('peak', 26) }); }
/** Kopfzeile. opts.back = Unterseite mit „Zurück“, opts.actions = Knöpfe rechts, opts.logo = Zeichen vor dem Titel. */
function topbar(title, opts) {
  opts = opts || {};
  return h('header', { class: 'top' },
    opts.back ? h('button', { class: 'ico', 'aria-label': 'Zurück', onclick: () => Nav.back() }, '←') : (opts.logo ? logoMark() : null),
    h('h1', null, title),
    h('span', { class: 'sp' }), opts.actions || null);
}
/* „Mehr“: alles aus der zweiten Reihe an einem Ort. */
Views['/mehr'] = async root => {
  const nT = (await Tours.list()).filter(t => !t.hidden && t.status !== 'planned').length, nP = await DB.count('photos');
  root.append(topbar('Mehr'), h('div', { class: 'pad' },
    UI.section('Unterwegs', UI.list([
      UI.row({ icon: 'route', title: 'Planen', sub: 'Touren zeichnen, geplante Touren ordnen', href: '#/geplant', id: 'm-geplant' }),      // 2.44.0: ein Eintrag statt „Tour planen“ und „Geplante Touren“
      UI.row({ icon: 'map', title: 'Karte', sub: 'Alle Touren auf einer Karte', href: '#/map', id: 'm-map' }),
      UI.row({ icon: 'mapdl', title: 'Offline-Karten', sub: 'Kartenausschnitt vor der Tour laden – für unterwegs ohne Netz', href: '#/offline', id: 'm-offline' }),
      UI.row({ icon: 'book', title: 'Wanderführer', sub: 'Bücher mit GPX-Dateien: welche Touren du schon gewandert bist', href: '#/fuehrer', id: 'm-fuehrer' })])),
    UI.section('Rückblick', UI.list([
      UI.row({ icon: 'bag', title: 'Reisen & Alben', sub: 'Reisen automatisch erkannt, Alben aus Schlagwörtern', href: '#/reisen', id: 'm-reisen' }),
      UI.row({ icon: 'chart', title: 'Statistik', sub: 'Zahlen, Bestwerte, Auswertung, Kalender, Ziele, Jahresrückblick', href: '#/stats', id: 'm-stats' })])),      // 2.44.0: der Jahresrückblick hängt in der Statistik-Übersicht
    UI.section('Daten', UI.list([
      UI.row({ icon: 'download', title: 'Touren importieren', sub: MTCalc.importSub(MT.aktiv()), href: '#/import', id: 'm-import' }),
      UI.row({ icon: 'photo', title: 'Foto-Quellen', sub: 'Galerie, Ordner, Netzwerkfreigabe, Nextcloud', href: '#/sources', id: 'm-sources' }),
      UI.row({ icon: 'swap', title: 'Aufräumen', sub: 'Doppelte Touren und Fotos, beim Import Übersprungenes, Videos umwandeln', href: '#/aufraeumen', id: 'm-aufraeumen' })])),      // 2.44.0
    h('section', { class: 'sec' }, UI.list([      // 2.58.2: Einstellungen gehören nicht zu „Daten“ – eigene Zeile ohne Überschrift
      UI.row({ icon: 'gear', title: 'Einstellungen', sub: 'Zusammenarbeit, Sportarten, Karte, Aufzeichnung, Persönliches, Sicherung', href: '#/settings', id: 'm-settings' })])),
    h('p', { class: 'muted small', style: { marginTop: '20px' } }, `${nT} ${nT === 1 ? 'Tour' : 'Touren'} · ${nP} ${nP === 1 ? 'Foto' : 'Fotos'} · alles nur auf diesem Handy`)));
};
window.mtBack = function () {
  sheet.stack = (sheet.stack || []).filter(x => x.el.isConnected);      // nur Blätter, die wirklich noch offen sind
  if (sheet.stack.length) { sheet.stack[sheet.stack.length - 1].close(); return true; }
  if (window.__gsVoll) { window.__gsVoll(false); return true; }      // 2.51.0: Vollbild der Flug-Ansicht zuerst beenden
  if (window.__lightbox) { window.__lightbox.close(); return true; }
  if (window.__recFull) { window.__recFull.close(); return true; }      // 2.40.0: große Karte der Aufzeichnung schließt zuerst
  if (window.__show) { window.__show.close(); return true; }
  if (Nav.deep.includes(Nav.cur) || ['/stats', '/jahr', '/reisen', '/map', '/fuehrer'].includes(Nav.cur)) { Nav.back(); return true; }
  if (Nav.cur !== '/start' && Nav.cur !== '') { Nav.go('/start'); return true; }
  return false;
};

async function boot() {
  try {
    await DB.open(); await Set_.load();
  } catch (e) {
    document.body.innerHTML = '<div class="empty"><h2>Die Daten lassen sich nicht öffnen</h2><p>' + esc(e.message) + '</p><p>Bitte die App schließen und neu starten.</p></div>'; return;
  }
  try { await MT.start(); } catch (e) { console.error('Meine Touren: Entscheidung', e); }      // 2.15.0: Bestandsnutzer einschalten, sonst die Frage vormerken
  try { await Dup.basis(); } catch (e) { console.error('Doppelte: Basis', e); }      // 2.23.0: ab jetzt zählen neue Touren für den Hinweis auf mögliche Doppelte
  const tabs = $('#tabs');
  Nav.tabs.forEach(([p, t, i]) => tabs.append(h('a', { href: '#' + p, 'data-p': p, class: p === '/rec' ? 'rec' : '', onclick: () => { if (location.hash === '#' + p) $('#view').scrollTop = 0; } },      // Tippen auf den schon offenen Reiter: zurück nach oben
     h('span', { class: 'ti', html: Ico.svg(i, 23) }), h('span', null, t))));
  if (!location.hash) history.replaceState(null, '', '#/start');      // ohne hashchange-Ereignis, sonst wird die Startseite doppelt aufgebaut
  window.addEventListener('hashchange', () => { Nav.depth++; Nav.render(); });
  window.addEventListener('mtshared', handleShared);
  window.addEventListener('mtphoto', handlePhotoQueue);
  window.addEventListener('mtvideo', () => Videos.poll());      // 2.7.1: Video-Umwandlung im Hintergrund meldet sich
  window.addEventListener('mtresume', () => Pano.check());      // 2.8.0: zurück aus der Kamera-App – Panorama übernehmen?
  window.addEventListener('mtresume', () => { MedienAbgleich.pruefeOffen().catch(e => console.error('Abgleich', e)); });      // 2.18.1: Ergebnisse des Abgleichs aus der Hülle übernehmen, unterbrochenen Abgleich fortsetzen?
  window.addEventListener('mtresume', () => { const e = $('#set-akku-stand'), r = $('#rec-akku small'); if (e) e.textContent = RecRescue.akkuZeile(); if (r) r.textContent = RecRescue.akkuZeile(); });      // 2.12.0: zurück aus den Akku-Einstellungen
  await Nav.render();
  setTimeout(() => { Tours.migP = Tours.migrate().then(r => { if (r && (r.up || r.sport || r.pos || r.ski) && ['/', '/start', ''].includes(Nav.cur)) Nav.render(); }).catch(e => console.error('Neuberechnung', e)); }, 1500);
  setTimeout(autoAbgleich, 6000);
  setTimeout(() => Update.start(), 8000);      // 2.21.0: neue Version? höchstens alle 12 Stunden, still
  setTimeout(() => Backup.auto().then(r => { if (r && Nav.cur === '/start' && $('#backupnote')) Nav.render(); }), 12000);      // 2.10.0: automatische Tagessicherung in den Ordner (nur wenn eingeschaltet)
  setTimeout(() => Medien.status().then(s => { if (s && s.running) Medien.follow(); }), 2500);      // 2.10.0: läuft noch eine Medien-Sicherung (Oberfläche neu geladen)? Fortschritt zeigen
  setTimeout(() => MedienAbgleich.auto().catch(e => console.error('Abgleich', e)), 20000);      // 2.42.0: Fotos und Kommentare automatisch abgleichen (nur mit Zusammenarbeit, WLAN, höchstens alle 6 Stunden)
  setTimeout(() => MedienAbgleich.pruefeOffen().catch(e => console.error('Abgleich', e)), 3000);      // 2.18.1: lief beim letzten Mal ein Abgleich mit Meine Touren? (Ergebnisse übernehmen, fortsetzen?)
  setTimeout(() => Senden.nachholen().catch(e => console.error('Senden', e)), 9000);      // 2.5.0: vorgemerkte Aufzeichnungen noch einmal versuchen (nur wenn eingeschaltet)      // 2.2.0: still im Hintergrund, nach dem Start und nach der Neuberechnung; nur wenn eingeschaltet
  setTimeout(() => { handleShared(); handlePhotoQueue(); checkUnsaved(); Videos.poll(); Videos.prefs(); Pano.check(); }, 600);      // Videos.prefs: 2.9.0 Einstellungen für Aufnahme und Galerie an die Hülle      // Pano.check: auch nach Prozessende während der Kamera      // Videos.poll: Ergebnisse, die fertig wurden, während die App zu war
}
/** „Beim Öffnen automatisch abgleichen“ (Vorgabe aus): bremst den Start nicht (6 s Abstand, wartet die Neuberechnung ab), stört keine Aufzeichnung, meldet nur Neues oder Fehler kurz. */
async function autoAbgleich() {
  try {
    if (!Set_.get('autoAbgleich')) return;
    if (Tours.migP) await Tours.migP.catch(() => {});
    const r = await Import.Alles.auto();
    if (!r) return;
    const last = await DB.kvGet('abgleich', null);
    const el = $('#lastsync'); if (el && last) el.textContent = Abgleich.zeile(last);
    const bad = r.items.filter(i => i.err);
    const zu = Abgleich.zuordnen(r.items);      // 2.67.0: nichts doppelt angelegt – die Frage kommt erst bei „Touren holen“ von Hand
    if (r.neu || bad.length || zu) toast('Touren geholt: ' + (r.neu ? (r.neu === 1 ? '1 neue Tour' : r.neu + ' neue Touren') : 'nichts Neues') + (zu ? ' · ' + NeuVerbindenCalc.TEXT.holenNoetig(zu) + ' (unter „Touren holen“)' : '') + (bad.length ? ' · ' + bad.map(i => i.name).join(', ') + ': Fehler (Einzelheiten unter „Touren holen“)' : '') + (r.neu ? await Dup.satz() : ''), 6000);
    if (r.neu && Nav.cur === '/start' && $('#view').scrollTop < 40) Nav.render();      // nicht mitten im Blättern
  } catch (e) { console.error('Automatischer Abgleich', e); }
}
async function handleShared() {
  if (!window.MTApp) return;
  try {
    const files = JSON.parse(MTApp.takeShared() || '[]');
    const txt = JSON.parse(MTApp.takeSharedText() || '[]');
    for (const t of txt) { const m = (t.text || '').match(/https?:\/\/\S+/); if (m && confirm_ok(m[0]) && await confirmBox('Link importieren?', 'Eine andere App möchte, dass Mein Tourentagebuch diesen Link lädt und als Tour einliest: ' + linkHost(m[0]) + ' – nur bestätigen, wenn du den Link kennst.', 'Importieren')) { toast('Link wird importiert …'); try { const r = await Import.fromUrl(m[0]); toast(Import.describe(r) + (r.added ? await Dup.satz() : ''), 6000); await Import.frageGeloeschte(r, null); } catch (e) { toastFehler('Link importieren', e); } } }
    if (!files.length) return;
    const photos = files.filter(f => /\.(jpe?g|png|heic|webp)$/i.test(f.name)), tracks = files.filter(f => !photos.includes(f));
    if (tracks.length) {
      const was = await frageGemachtGeplant(tracks.length);      // 2.6.2: von außen geöffnete Strecken nicht blind als „gemacht“ speichern
      if (!was) { try { await Native.call('clearCache'); } catch (e) { /* egal */ } toast('Nicht übernommen'); }
      else { toast('Import läuft …'); const r = await Import.cacheFiles(tracks, null, was === 'planned' ? { status: 'planned', src: 'plan', ohneZeit: true } : null); toast(Import.describe(r) + (r.added ? await Dup.satz() : ''), 6000); await Import.frageGeloeschte(r, null); Tours.invalidate(); if (Nav.cur === '/' || Nav.cur === '/start') Nav.render(); }
    }
    if (photos.length) {
      const m = await Native.json('importFiles', { paths: photos.map(f => f.path), src: 'geteilt' });
      const s0 = Photos.skipCount, n = await Photos.addMeta(m); toast(FotoDoppeltCalc.importText(n, Photos.skipCount - s0, 'übernommen'), 4000);
    }
  } catch (e) { toastFehler('Teilen', e); }
}
const confirm_ok = u => /^https?:\/\//.test(u);
/** 2.57.2 (Sicherheitsprüfung TD): Rechnername einer Adresse für die Rückfrage (die App wird von außen mit Text beschickt; nie ungefragt laden). */
const linkHost = u => { try { return new URL(u).host.slice(0, 80); } catch (e) { return String(u).slice(0, 80); } };
async function handlePhotoQueue() {
  if (!window.MTApp) return;
  try { const q = JSON.parse(MTApp.takePhotoQueue() || '[]'); if (q.length) { await Photos.addMeta(q); await applyPinNote(q); window.dispatchEvent(new Event('photos-changed')); } } catch (e) { /* ignorieren */ }
}
/** Wurde das Foto über „Foto mit Kommentar“ aufgenommen, ist der Text sein Kommentar (Feld `note` des Fotos; ein Kommentar je Foto, siehe FotoKommentar). */
async function applyPinNote(q) {
  try {
    const pn = JSON.parse(sessionStorage.getItem('pinNote') || 'null');
    if (!pn || Date.now() - pn.t > 10 * 60000) return;
    const m = q.find(x => !x.video) || q[0];
    const ph = m && await DB.get('photos', m.id);
    if (ph && pn.text) { ph.note = FotoKommentarCalc.zusammen(ph.note, pn.text); await DB.put('photos', ph); }
    sessionStorage.removeItem('pinNote');
  } catch (e) { /* ignorieren */ }
}
async function checkUnsaved() {
  if (!window.MTApp || window.__saving) return;
  try {
    const st = JSON.parse(MTApp.status());
    if (st.state === 'finished' || (st.unsent && st.state === 'idle')) { if (Nav.cur !== '/rec') { toast('Es gibt eine noch nicht gespeicherte Aufzeichnung.', 6000); Nav.go('/rec'); } }
    else if (AufnahmeCalc.unterbrochen(st)) { if (Nav.cur !== '/rec' && Nav.cur !== '/start') toast('Eine Aufzeichnung wurde unterbrochen – Hinweis auf der Startseite.', 6000); }      // 2.12.0: nicht wegspringen; Startseite und Aufnahme zeigen den Hinweis
    else if (st.state === 'recording' || st.state === 'paused') { if (Nav.cur !== '/rec') Nav.go('/rec'); }
  } catch (e) { /* ignorieren */ }
}
document.addEventListener('DOMContentLoaded', boot);
