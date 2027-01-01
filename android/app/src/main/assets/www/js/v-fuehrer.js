'use strict';
/* Wanderführer (2.4.0): Bücher mit Buchtouren (je eine GPX-Datei), Fortschritt „x von y gewandert“, Titelbild, Startseiten-Zeile.
   Gespeichert wird in der Tabelle kv (das Datenbankschema bleibt unverändert, die Sicherung nimmt alles mit):
     guides           Liste der Bücher: {id, name, created, next, cover (0/1), touren: [{id, ord, title, km, up, la, lo, bb, n, f}]}   (ohne Punkte, klein)
     guidepts:<Buch>  Punkte aller Buchtouren des Buchs, platzsparend gepackt (Fuehrer.packe): {t0: {la, lo, e}, …}
     guidecover:<Buch> Titelbild als kleines JPEG (Daten-Adresse, ≈ 400 px Kante)
     guideMatch       Zwischenspeicher des Abgleichs (nicht Teil der Sicherung)
   Die Rechnung steht in js/calc-fuehrer.js. 2.30.0: ein Buch kann einen Ordner tragen (Feld ordner, kommt aus der Wanderführer-Datei; wird beim Import nur ergänzt, nie überschrieben).
   2.46.0: Die Seite gruppiert die Bücher in Ordnern wie Meine Touren (anlegen, umbenennen, löschen, Bücher verschieben, ein-/ausklappen; Rechnung in js/calc-fuehrer-ordner.js).
     guideFolders     Liste aller Ordnernamen (damit auch leere Ordner bleiben; kommt mit in die Sicherung und in die Wanderführer-Datei, Feld „ordnerListe“)
     guideFolderZu    eingeklappte Ordner (Schlüssel; nur dieses Gerät, nicht in der Sicherung – wie „folderZu“ bei Planen)
   2.47.0: Beschreibung und Bilder je Buchtour, Buchtext je Buch (kv „guidetext:<Buch>“ und „guideimg:<Buch>“, Teil der Sicherung; Speicher, Blatt und Austausch in js/v-fuehrer-text.js und js/calc-fuehrer-text.js).
   2.48.0: Eigener Wanderführer (js/v-fuehrer-eigen.js, Rechnung js/calc-fuehrer-eigen.js): ein Buch aus den am besten bewerteten Touren einer Region und Sportart. Neue optionale Felder in der Bücherliste: am Buch `auswahl`
   { region, regionName, sports, min, ts, gesehen }, an der Buchtour `tour` (Kennung der eigenen Tour, aus der sie entstand). Dazu kv „guidefoto:<Buch>“ (Herkunft der Bilder, siehe js/v-fuehrer-text.js). */
const Buecher = {
  KEY: 'guides', COVER_PX: 400, DATEI_MAX: 120 * 1024 * 1024,
  _q: Promise.resolve(), _run: null, _neu: false, _hoerer: new Set(), coverMem: {},
  ui: { filter: 'alle', suche: '', suchOffen: false, tab: 'buecher', sort: 'buch', offen: new Set(), karte: new Set(), ordnerZu: new Set() },      // Zustand der Seite (nur im Speicher)

  /* ---------- 2.52.0: Reiter der Seite ---------- */
  TABS: ['buecher', 'entdecken'],      // 2.63.0: der Reiter „Ordner“ ist im Reiter Bücher aufgegangen (ein gemerkter Wert „ordner“ fällt auf Bücher zurück)
  /** Zuletzt gewählter Reiter (Bücher · Entdecken); nur auf diesem Gerät gemerkt (localStorage „fu_tab“), nicht in der Sicherung. */
  tabLies() { let t = null; try { t = localStorage.getItem('fu_tab'); } catch (e) { /* ohne Speicher */ } return Buecher.TABS.includes(t) ? t : 'buecher'; },
  tabMerk(t) { try { localStorage.setItem('fu_tab', t); } catch (e) { /* ohne Speicher */ } },

  /* ---------- Speicher ---------- */
  async liste() {
    const l = await DB.kvGet(Buecher.KEY, []), sp = new Set(await DB.kvGet('guideSperre', []));
    const out = (Array.isArray(l) ? l : []).filter(b => b && typeof b.id === 'string' && typeof b.name === 'string' && Array.isArray(b.touren));
    for (const b of out) if (sp.has(Fuehrer.sperrName(b.name))) b.gesperrt = true;      // 2.79.0: auch nach Löschen und neuem Import
    return out;
  },
  /** Lesen–ändern–schreiben nacheinander (nie zwei Änderungen gleichzeitig). fn(liste) gibt die neue Liste zurück (oder undefined = unverändert). */
  async aendere(fn) {
    const p = Buecher._q.then(async () => { const l = await Buecher.liste(), r = await fn(l); if (r) await DB.kvSet(Buecher.KEY, r); Buecher.geaendert(); return r || l; });
    Buecher._q = p.catch(() => {}); return p;
  },
  /** Läuft gerade ein Abgleich, wird er abgebrochen und mit dem neuen Stand wiederholt. */
  geaendert() { if (Buecher._run) Buecher._neu = true; },
  async punkte(id) {      // → {buchtourId: [{lat, lon, ele}]}
    const o = await DB.kvGet('guidepts:' + id, {}), out = {};
    for (const k of Object.keys(o || {})) out[k] = Fuehrer.entpacke(o[k]);
    return out;
  },
  async cover(id) { if (id in Buecher.coverMem) return Buecher.coverMem[id]; const c = await DB.kvGet('guidecover:' + id, null); return (Buecher.coverMem[id] = typeof c === 'string' && c.startsWith('data:image/') ? c : null); },
  /** Gültiges Titelbild? (kleine Daten-Adresse eines Bildes) */
  coverOk: d => typeof d === 'string' && d.startsWith('data:image/') && d.length > 30,
  /** 2.63.0: Das erste Titelbild eines Buchs bleibt immer erhalten. Ersetzt wird es nur durch ein neues, gültiges Bild (setzeCover); ein leerer oder ungültiger Wert ändert nichts (false). */
  async setzeCover(id, dataUrl) {
    if (!Buecher.coverOk(dataUrl)) return false;
    await DB.kvSet('guidecover:' + id, dataUrl);
    Buecher.coverMem[id] = dataUrl;
    await Buecher.aendere(l => { const b = l.find(x => x.id === id); if (!b || b.cover === 1) return; b.cover = 1; return l; });
    return true;
  },
  /** 2.63.0: Titelbild nur setzen, wenn das Buch noch keins hat (Import, Sicherung, Zusammenführen, Bild in der ZIP-Datei); geprüft wird der Speicher selbst, nicht nur das Merkmal am Buch. true, wenn gesetzt. */
  async ergaenzeCover(id, dataUrl) {
    if (!Buecher.coverOk(dataUrl) || await Buecher.hatCover(id)) return false;
    return Buecher.setzeCover(id, dataUrl);
  },
  async hatCover(id) { Buecher.coverMem = Buecher.coverMem || {}; delete Buecher.coverMem[id]; return !!(await Buecher.cover(id)); },
  /** 2.63.0: Merkmal „cover“ am Buch mit dem Speicher abgleichen (ein Bild, das da ist, aber nicht angezeigt würde, etwa nach dem Einspielen einer Sicherung). Gibt true zurück, wenn etwas geändert wurde. */
  async coverAbgleich() {
    const ids = [];
    for (const b of await Buecher.liste()) if (b.cover !== 1 && await Buecher.hatCover(b.id)) ids.push(b.id);
    if (!ids.length) return false;
    await Buecher.aendere(l => { let ch = false; for (const b of l) if (ids.includes(b.id) && b.cover !== 1) { b.cover = 1; ch = true; } return ch ? l : undefined; });
    return true;
  },
  async entferne(id) {
    await Buecher.aendere(l => l.filter(b => b.id !== id));
    await DB.del('kv', 'guidepts:' + id); await DB.del('kv', 'guidecover:' + id); delete Buecher.coverMem[id]; Buecher.ui.offen.delete(id);      // nur mit dem ganzen Buch geht auch sein Titelbild
    await Buecher.textEntferne(id);      // 2.47.0: Beschreibungen und Bilder des Buchs
  },
  async umbenenne(id, name) {
    let merke = null;
    await Buecher.aendere(l => { const b = l.find(x => x.id === id); if (!b) return; const zu = Fuehrer.gesperrt(b); b.name = name.slice(0, 120); if (zu) { b.gesperrt = true; merke = b.name; } return l; });      // 2.79.0: Umbenennen hebt die Sperre nicht auf
    if (merke != null) await Buecher.sperrMerke(merke);
  },
  /** 2.79.0: Buch dauerhaft von der Weitergabe ausnehmen (bewusst ohne Gegenstück). Der Name bleibt in kv „guideSperre“, auch wenn das Buch gelöscht wird. */
  async sperrMerke(name) { const s = new Set(await DB.kvGet('guideSperre', [])); s.add(Fuehrer.sperrName(name)); await DB.kvSet('guideSperre', [...s]); },
  async sperre(id) {
    const b = (await Buecher.liste()).find(x => x.id === id); if (!b) return false;
    await Buecher.sperrMerke(b.name);
    await Buecher.aendere(l => { const x = l.find(y => y.id === id); if (!x) return; x.gesperrt = true; return l; });
    return true;
  },
  /** Aus einer Sicherung: Bücher, die es hier noch nicht gibt, kommen dazu (Vorhandenes bleibt). Gibt die Zahl der neuen Bücher zurück. */
  async mergeFrom(list) {
    if (!Array.isArray(list)) return 0;
    let n = 0, m = 0;
    await Buecher.aendere(l => {
      const ids = new Set(l.map(b => b.id));
      for (const b of list) if (b && typeof b.id === 'string' && typeof b.name === 'string' && Array.isArray(b.touren) && !ids.has(b.id)) { l.push(b); ids.add(b.id); n++; }
      for (const b of list) { const x = b && b.gesperrt === true && l.find(y => y.id === b.id); if (x && !x.gesperrt) { x.gesperrt = true; n++; } }      // 2.79.0: die Sperre aus einer Sicherung bleibt
      m = FuehrerMeine.mischeFelder(l, list);      // 2.49.0: eigene Bewertung/Notiz vorhandener Buchtouren: nur Leeres füllen
      return n || m ? l : undefined;
    });
    return n + m;
  },

  /* ---------- 2.46.0: Ordner (Rechnung in js/calc-fuehrer-ordner.js) ---------- */
  async ordnerListe() { return FuehrerOrdner.lesListe(await DB.kvGet('guideFolders', [])); },
  /** Alle Ordnernamen: gespeicherte Liste und Ordner der Bücher zusammen, alphabetisch. */
  async ordnerAlle(buecher) { return FuehrerOrdner.alle(await Buecher.ordnerListe(), buecher || await Buecher.liste()); },
  async ordnerSpeichere(l) { await DB.kvSet('guideFolders', FuehrerOrdner.alle(l)); },
  async ordnerZuListe() { return FuehrerOrdner.zuListe(await DB.kvGet('guideFolderZu', [])); },
  /** Name erfragen und prüfen; Fehler als „<Vorgang> nicht möglich: <Grund>“. Gibt den bereinigten Namen oder null zurück. */
  async ordnerFrage(vorgang, titel, wert, okLabel, pruef) {
    const n = await askText(titel, 'Name', wert, okLabel); if (n == null) return null;
    const r = pruef(n); if (r.fehler) { toastFehler(vorgang, r.fehler); return null; }
    return r.name;
  },
  async ordnerAnlegen() {
    const l = await Buecher.ordnerAlle(), n = await Buecher.ordnerFrage('Ordner anlegen', 'Neuer Ordner', '', 'Anlegen', x => FuehrerOrdner.pruefeOrdner(x, l)); if (!n) return null;
    try { await Buecher.ordnerSpeichere(l.concat([n])); } catch (e) { toastFehler('Ordner anlegen', e); return null; }
    toast('Ordner „' + n + '“ gespeichert'); return n;
  },
  async ordnerUmbenennen(alt) {
    const l = await Buecher.ordnerAlle(), n = await Buecher.ordnerFrage('Ordner umbenennen', 'Ordner umbenennen', alt, 'Speichern', x => FuehrerOrdner.pruefeOrdner(x, l, alt)); if (!n) return false;
    try {
      await Buecher.aendere(bl => { let ch = false; for (const b of bl) if (FuehrerOrdner.hat(b, alt)) { b.ordner = n; ch = true; } return ch ? bl : undefined; });
      await Buecher.ordnerSpeichere(FuehrerOrdner.umbenannt(l, alt, n));
      const zu = await Buecher.ordnerZuListe(), k = FuehrerOrdner.schluessel(alt);
      if (zu.includes(k)) await DB.kvSet('guideFolderZu', zu.filter(x => x !== k).concat([FuehrerOrdner.schluessel(n)]));
    } catch (e) { toastFehler('Ordner umbenennen', e); return false; }
    toast('Ordner „' + n + '“ gespeichert'); return true;
  },
  /** Löscht nur den Ordner; die Bücher darin kommen zurück nach „Ohne Ordner“ (nie Bücher löschen). */
  async ordnerLoeschen(name) {
    const l = await Buecher.ordnerAlle(), n = (await Buecher.liste()).filter(b => FuehrerOrdner.hat(b, name)).length;
    if (!await confirmBox('Ordner „' + name + '“ löschen?', n ? (n === 1 ? 'Das Buch darin bleibt erhalten und kommt zurück nach „Ohne Ordner“.' : 'Die ' + n + ' Bücher darin bleiben erhalten und kommen zurück nach „Ohne Ordner“.') : 'Der Ordner ist leer.', 'Löschen')) return false;
    try {
      await Buecher.aendere(bl => { let ch = false; for (const b of bl) if (FuehrerOrdner.hat(b, name)) { delete b.ordner; ch = true; } return ch ? bl : undefined; });
      await Buecher.ordnerSpeichere(FuehrerOrdner.entfernt(l, name));
      const zu = await Buecher.ordnerZuListe(), k = FuehrerOrdner.schluessel(name);
      if (zu.includes(k)) await DB.kvSet('guideFolderZu', zu.filter(x => x !== k));      // ein später neu angelegter Ordner gleichen Namens beginnt offen
    } catch (e) { toastFehler('Ordner löschen', e); return false; }
    toast('Ordner gelöscht'); return true;
  },
  /** Bücher (Kennungen) in einen Ordner legen; name = null: aus dem Ordner entfernen. Ein neuer Name legt den Ordner an; ein Ordner bleibt auch, wenn er danach leer ist. */
  async ordnerVerschiebe(ids, name) {
    let ziel = null, namen = '';
    try {
      const l = await Buecher.ordnerAlle(); ziel = name ? (l.find(x => FuehrerOrdner.schluessel(x) === FuehrerOrdner.schluessel(name)) || FuehrerOrdner.bereinige(name)) : null;
      await Buecher.ordnerSpeichere(ziel && !l.includes(ziel) ? l.concat([ziel]) : l);      // Ordner, die nur ein Buch trug, bleiben so auch leer erhalten
      await Buecher.aendere(bl => { const sel = bl.filter(b => ids.includes(b.id)); sel.forEach(b => { if (ziel) b.ordner = ziel; else delete b.ordner; }); namen = sel.length === 1 ? '„' + sel[0].name + '“' : sel.length + ' Bücher'; return sel.length ? bl : undefined; });
    } catch (e) { toastFehler(ziel ? 'Verschieben' : 'Entfernen', e); return false; }
    toast(ziel ? namen + ' in „' + ziel + '“ verschoben' : namen + ' aus dem Ordner entfernt'); return true;
  },
  /* ---------- 2.63.0: Bücher nach Region ordnen (Rechnung in js/calc-fuehrer-region.js, ohne Netz) ---------- */
  /** Vorschlag aus dem aktuellen Stand (nur Rechnung, ändert nichts). */
  async regionPlan() { const bl = await Buecher.liste(); return { plan: FuehrerRegion.plane(bl, await Buecher.ordnerAlle(bl)), buecher: bl }; },
  /** Vorschlag anwenden: neue Ordner anlegen, Bücher ohne Ordner einsortieren – nie ein Buch, das schon in einem Ordner liegt, nie löschen. Gibt { nOrdner, nBuecher } zurück; merkt sich zum Zurücknehmen (kv „guideFolderAuto“, nur dieses Gerät). */
  async regionOrdnen(plan) {
    const l = await Buecher.ordnerAlle(), ids = {}, neu = [];
    await Buecher.aendere(bl => {
      let ch = false;
      for (const g of plan.gruppen) {
        const name = l.find(x => FuehrerOrdner.schluessel(x) === FuehrerOrdner.schluessel(g.ordner)) || FuehrerOrdner.bereinige(g.ordner), hat = new Set(g.buecher.map(x => x.id));
        for (const b of bl) if (hat.has(b.id) && !b.ordner) { b.ordner = name; ids[b.id] = name; ch = true; }
        if (Object.values(ids).includes(name) && !l.includes(name) && !neu.includes(name)) neu.push(name);
      }
      return ch ? bl : undefined;
    });
    if (neu.length) await Buecher.ordnerSpeichere(l.concat(neu));
    await DB.kvSet('guideFolderAuto', { ts: Date.now(), ids, ordnerNeu: neu });
    return { nOrdner: neu.length, nBuecher: Object.keys(ids).length };
  },
  /** 2.73.0: Neue Bücher (und beim ersten Mal alle ohne Ordner) von selbst einsortieren. Jedes Buch wird nur einmal einsortiert (kv „guideFolderGesehen2“; 2.73.1: Bücher ohne erkannte Region gelten nicht als erledigt):
      wer es danach herausnimmt oder die Meldung „Rückgängig“ nutzt, behält seine Ordnung. */
  async autoOrdnen() {
    const l = await Buecher.liste(), g = new Set(await DB.kvGet('guideFolderGesehen2', [])), neu = l.filter(b => !g.has(b.id));
    if (!neu.length) return null;
    const plan = FuehrerRegion.plane(neu, await Buecher.ordnerAlle(l));
    const offen = new Set(plan.unbekannt.map(b => b.id));
    await DB.kvSet('guideFolderGesehen2', l.map(b => b.id).filter(id => !offen.has(id)));
    return plan.gruppen.length ? Buecher.regionOrdnen(plan) : null;
  },
  async autoMeldung(nachher) {
    let r; try { r = await Buecher.autoOrdnen(); } catch (e) { console.error('Ordner nach Region', e); return; }
    const t = document.getElementById('toast');      // eine sichtbare Meldung (z. B. „Importiert“) nicht verdrängen; zurücknehmen geht auch über das Menü
    if (r && r.nBuecher && !(t && t.classList.contains('on'))) toast(anz(r.nBuecher, 'Buch', 'Bücher') + ' nach Region einsortiert', 10000, { text: 'Rückgängig', fn: async () => {
      try { await Buecher.regionZurueck(); toast('Ordnung zurückgenommen'); } catch (e) { toastFehler('Rückgängig', e, 6000); }
      if (nachher) nachher();
    } });
  },
  async regionAuto() { const a = await DB.kvGet('guideFolderAuto', null); return a && typeof a === 'object' && a.ids && Object.keys(a.ids).length ? a : null; },
  /** Die letzte automatische Ordnung zurücknehmen: Bücher, die noch im gesetzten Ordner liegen, kommen zurück nach „Ohne Ordner“, die dabei angelegten und nun leeren Ordner verschwinden. Was du seither selbst verschoben hast, bleibt. */
  async regionZurueck() {
    const a = await Buecher.regionAuto(); if (!a) return 0;
    const z = FuehrerRegion.zurueck(a, await Buecher.liste());
    await Buecher.aendere(bl => { let ch = false; for (const b of bl) if (z.entfernen.includes(b.id)) { delete b.ordner; ch = true; } return ch ? bl : undefined; });
    let l = await Buecher.ordnerListe(); for (const n of z.ordnerWeg) l = FuehrerOrdner.entfernt(l, n);
    await Buecher.ordnerSpeichere(l);
    await DB.del('kv', 'guideFolderAuto');
    return z.entfernen.length;
  },
  /** Blatt „Bücher nach Region ordnen“: Vorschau „Das wird angelegt: …“, erst „Ordnen“ ändert etwas; danach „Rückgängig“ in der Meldung. o: { nachher } */
  async regionBlatt(o) {
    o = o || {};
    const { plan } = await Buecher.regionPlan(), nm = n => '„' + n + '“';
    const teile = [];
    if (plan.gruppen.length) {
      teile.push(h('p', { id: 'fu-rg-kopf' }, plan.ordnerNeu.length ? 'Das wird angelegt:' : 'Das wird einsortiert:'));
      teile.push(h('ul', { class: 'fu-rg', id: 'fu-rg-liste' }, plan.gruppen.map((g, i) => h('li', { 'data-ordner': g.ordner },
        h('b', null, g.ordner), h('span', { class: 'muted' }, ' · ' + anz(g.buecher.length, 'Buch', 'Bücher') + (g.neu ? ' · neu' : ' · Ordner ist schon da')),
        h('small', { class: 'muted fu-rg-b' }, g.buecher.slice(0, 6).map(b => b.name).join(', ') + (g.buecher.length > 6 ? ' … und ' + (g.buecher.length - 6) + ' weitere' : ''))))));
    } else teile.push(h('p', { id: 'fu-rg-leer' }, 'Es gibt nichts zu ordnen.' + (plan.geordnet ? ' Alle erkannten Bücher liegen schon in Ordnern.' : ' Zu keinem Buch ist eine Region erkennbar.')));
    if (plan.geordnet && plan.gruppen.length) teile.push(h('p', { class: 'muted small', id: 'fu-rg-fest' }, anz(plan.geordnet, 'Buch liegt', 'Bücher liegen') + (plan.geordnet === 1 ? ' schon in einem Ordner und bleibt dort.' : ' schon in einem Ordner und bleiben dort.')));
    if (plan.einzeln.length) teile.push(h('p', { class: 'muted small', id: 'fu-rg-einzeln' }, 'Bleibt ohne Ordner (zu wenige Bücher in dieser Region): ' + plan.einzeln.map(b => b.name).slice(0, 8).join(', ') + (plan.einzeln.length > 8 ? ' …' : '')));
    if (plan.unbekannt.length) teile.push(h('p', { class: 'muted small', id: 'fu-rg-unbekannt' }, 'Region nicht erkennbar, bleibt ohne Ordner: ' + plan.unbekannt.map(b => b.name).slice(0, 8).join(', ') + (plan.unbekannt.length > 8 ? ' …' : '')));
    teile.push(h('p', { class: 'muted small' }, 'Die Region kommt aus dem Namen des Buchs oder aus der Lage seiner Buchtouren; es wird nichts aus dem Netz geladen. Bücher in Ordnern werden nie verschoben, kein Buch wird gelöscht. Gleich danach lässt sich alles mit „Rückgängig“ zurücknehmen.'));
    const go = h('button', { class: 'btn pri', id: 'fu-rg-go', disabled: !plan.gruppen.length, onclick: async () => {
      go.disabled = true; let r;
      try { r = await Buecher.regionOrdnen(plan); } catch (e) { go.disabled = false; toastFehler('Ordnen', e, 6000); return; }
      s.close();
      toast((r.nOrdner ? anz(r.nOrdner, 'Ordner', 'Ordner') + ' gespeichert · ' : 'Zuordnung gespeichert · ') + anz(r.nBuecher, 'Buch', 'Bücher') + ' einsortiert', 10000, { text: 'Rückgängig', fn: async () => {
        try { await Buecher.regionZurueck(); toast('Ordnung zurückgenommen'); } catch (e) { toastFehler('Rückgängig', e, 6000); }
        if (o.nachher) o.nachher();
      } });
      if (o.nachher) o.nachher();
    } }, 'Ordnen');
    const s = sheet('Bücher nach Region ordnen', h('div', { id: 'fu-rg' }, ...teile, h('div', { class: 'row end' }, h('button', { class: 'btn', id: 'fu-rg-abbruch', onclick: () => s.close() }, 'Abbrechen'), go)));
    return s;
  },
  /** Blatt „In Ordner verschieben“: vorhandene Ordner und „Neuer Ordner …“. Gibt true zurück, wenn verschoben wurde. */
  ordnerWaehle(b) {
    return new Promise(async res => {
      const l = await Buecher.ordnerAlle(); let fertig = false;
      const gib = name => async () => { fertig = true; s.close(); res(name && FuehrerOrdner.hat(b, name) ? false : await Buecher.ordnerVerschiebe([b.id], name)); };
      const zeilen = l.map((n, i) => UI.row({ icon: 'folder', title: n, sub: FuehrerOrdner.hat(b, n) ? 'Hier liegt das Buch' : null, id: 'fu-ziel-' + i, onclick: gib(n) }));
      zeilen.push(UI.row({ icon: 'plus', title: 'Neuer Ordner …', id: 'fu-ziel-neu', onclick: async () => { fertig = true; s.close(); const n = await Buecher.ordnerAnlegen(); res(n ? await Buecher.ordnerVerschiebe([b.id], n) : false); } }));
      const s = sheet('In Ordner verschieben', h('div', null, h('p', { class: 'muted small' }, '„' + b.name + '“'), UI.list(zeilen, { cls: 'menu' })), { onclose: () => { if (!fertig) res(false); } });
    });
  },

  /* ---------- Dateien ---------- */
  /** Dateiauswahl: in der Android-Hülle der Auswahldialog des Systems (mehrere Dateien), sonst ein Dateifeld des Browsers. Gibt [{name, url}] zurück. */
  async waehle(accept, mehrere) {
    if (window.MTApp) return (await Native.json('pickFiles')) || [];
    return new Promise(res => {
      const inp = h('input', { type: 'file', accept, multiple: !!mehrere, hidden: true, id: 'fu-datei' });
      inp.onchange = () => { const fs = [...inp.files].map(f => ({ name: f.name, url: URL.createObjectURL(f) })); inp.remove(); res(fs); };
      inp.addEventListener('cancel', () => { inp.remove(); res([]); });
      document.body.append(inp); inp.click();
    });
  },
  /** Dateien lesen: GPX direkt, ZIP-Dateien werden ausgepackt (alle .gpx darin). → [{name, text}], die nicht lesbaren Namen und ein Bild fürs Titelbild (aus einer ZIP oder als einzelne Bilddatei), sonst null. */
  async lese(files, fort, entpackt) {
    const ok = [], bad = []; let bild = null, buchtext = null;
    const bud = { left: entpackt || Parse.LIMIT.entpackt, max: entpackt || Parse.LIMIT.entpackt };      // 2.52.1: entpackt insgesamt begrenzt (Zip-Bombe); zu groß → der ganze Import bricht mit verständlicher Meldung ab
    for (let i = 0; i < files.length; i++) {
      const f = files[i]; if (fort) fort(i + 1, files.length, f.name);
      try {
        const buf = await Import.fetchBuf(f.url), isZip = /\.zip$/i.test(f.name) || (buf[0] === 0x50 && buf[1] === 0x4b);
        if (isZip) {
          const z = Parse.unzip(buf, bud); let n = 0;
          const mat = Buecher.zipMaterial(z);      // 2.47.0: Ordner je Buchtour mit Beschreibung.txt, GPX-Datei und Bildern; 00-Übersicht.txt = Buchtext
          const bn = bild ? null : Fuehrer.bildWahl(Object.keys(z).filter(k => !mat.imTourordner.has(k))); if (bn && z[bn].length <= Fuehrer.BILD_MAX) bild = { name: bn, bytes: z[bn] };      // Bilder in Tourordnern gehören der Buchtour, nicht dem Buch
          if (!buchtext && mat.buchtext) buchtext = mat.buchtext;
          for (const k of Object.keys(z)) if (/\.gpx$/i.test(k) && !/(^|\/)(__MACOSX|\.)/.test(k)) { ok.push({ name: k, text: new TextDecoder('utf-8').decode(z[k]), material: mat.touren[k] || null }); n++; }
          if (!n) bad.push(f.name);
        } else if (Fuehrer.istBild(f.name)) { if (!bild && buf.length <= Fuehrer.BILD_MAX) bild = { name: f.name, bytes: buf }; }
        else ok.push({ name: f.name, text: new TextDecoder('utf-8').decode(buf) });
      } catch (e) { if (e && e.grenze) throw e; bad.push(f.name); }
      if (i % 5 === 4) await sleep(0);
    }
    return { ok, bad, bild, buchtext };
  },
  /** Buchtouren aus den gelesenen Dateien. Gibt {neu: [{meta, pts, material}], schon, bad: [Namen], vorMat: [{tid, material}]} zurück; `vorhanden` = schon vorhandene Buchtouren (gleicher Titel und gleiche Länge zählen nicht doppelt;
      2.47.0: bei einer vorhandenen Buchtour kommt das Material der ZIP-Datei (Beschreibung, Bilder) in vorMat – gefüllt wird später nur Leeres). */
  baue(gelesen, vorhanden, ord0) {
    const out = { neu: [], schon: 0, bad: gelesen.bad.slice(), vorMat: [] };
    const l = gelesen.ok.slice().sort((a, b) => Fuehrer.natuerlich(a.name, b.name));
    let ord = ord0;
    for (const f of l) {
      try {
        const g = Fuehrer.lies(f.text, f.name);
        const da = vorhanden.concat(out.neu.map(x => x.meta)).find(t => t.title === g.titel && Math.abs(t.km - g.km) < 0.05);
        if (da) { out.schon++; if (f.material && vorhanden.includes(da)) out.vorMat.push({ tid: da.id, material: f.material }); continue; }
        const nb = Fuehrer.buchtour(g, ord++, f.name); nb.material = f.material || null; out.neu.push(nb);
      } catch (e) { out.bad.push(f.name); }
    }
    return out;
  },
  /** Neues Buch mit den Dateien anlegen (name leer: Buch `id` ergänzen). Gibt {buch, anzahl, schon, bad} zurück. */
  async speichere(id, name, gelesen) {
    const alt = id ? (await Buecher.liste()).find(b => b.id === id) : null;
    const bid = id || uid().slice(-9), b = Buecher.baue(gelesen, alt ? alt.touren : [], alt ? alt.next : 0);
    if (!b.neu.length) {
      const mt = alt ? await Buecher.materialSpeichere(alt.id, b, gelesen.buchtext) : { beschr: 0, bilder: 0 };
      return { buch: alt, anzahl: 0, schon: b.schon, bad: b.bad, cover: alt && !alt.cover && gelesen.bild ? await Buecher.coverAusBild(alt.id, gelesen.bild) : null, beschr: mt.beschr, bilder: mt.bilder };
    }
    const pts = alt ? await DB.kvGet('guidepts:' + bid, {}) : {};
    for (const t of b.neu) pts[t.meta.id] = Fuehrer.packe(t.pts);
    await DB.kvSet('guidepts:' + bid, pts);
    let buch;
    await Buecher.aendere(l => {
      buch = l.find(x => x.id === bid);
      if (!buch) { buch = { id: bid, name: name.slice(0, 120), created: Date.now(), next: 0, cover: 0, touren: [] }; l.push(buch); }
      for (const t of b.neu) buch.touren.push(t.meta);
      buch.next = Math.max(buch.next || 0, ...buch.touren.map(t => t.ord + 1));
      return l;
    });
    // Ein Bild in der Datei wird das Titelbild – nur wenn das Buch noch keins hat (ein selbst gewähltes bleibt)
    const cover = gelesen.bild && !(alt && alt.cover) ? await Buecher.coverAusBild(bid, gelesen.bild) : null;
    const mt = await Buecher.materialSpeichere(bid, b, gelesen.buchtext);      // 2.47.0: Beschreibungen, Bilder und Buchtext aus der ZIP-Datei (nur Leeres)
    return { buch, anzahl: b.neu.length, schon: b.schon, bad: b.bad, cover, beschr: mt.beschr, bilder: mt.bilder };
  },
  /** 2.47.0: Material aus der ZIP-Datei speichern (neue Buchtouren und vorhandene, gefüllt wird nur Leeres). Gibt { beschr, bilder } zurück (übernommen). */
  async materialSpeichere(bid, b, buchtext) {
    const texte = [], bilder = [], ziele = b.neu.map(t => ({ tid: t.meta.id, material: t.material })).concat(b.vorMat);
    for (const z of ziele) {
      if (!z.material) continue;
      if (z.material.text) texte.push({ id: bid, tour: z.tid, text: z.material.text });
      const uris = []; for (const bi of z.material.bilder) { try { uris.push(await Buecher.bildAusBytes(bi.bytes, bi.name)); } catch (e) { /* unlesbares Bild bleibt draußen */ } }
      if (uris.length) bilder.push({ id: bid, tour: z.tid, uris });
    }
    if (!texte.length && !bilder.length && !buchtext) return { beschr: 0, bilder: 0 };
    const r = await Buecher.textAnwenden({ texte, bilder, buchtexte: buchtext ? [{ id: bid, text: buchtext }] : [] });
    return { beschr: r.beschr, bilder: r.bilder };
  },

  /* ---------- Titelbild ---------- */
  /** Bild aus einer Datei ({name, bytes}) als Titelbild des Buchs setzen (verkleinert, das Original wird nie gespeichert). true bei Erfolg, false wenn das Bild nicht lesbar ist – das Buch bleibt dann ohne Titelbild. */
  async coverAusBild(id, bild) {
    let url = null;
    try { url = URL.createObjectURL(new Blob([bild.bytes], { type: Fuehrer.bildTyp(bild.name) })); return await Buecher.ergaenzeCover(id, await Buecher.verkleinere(url, Buecher.COVER_PX)); }
    catch (e) { return false; }
    finally { if (url) URL.revokeObjectURL(url); }
  },
  /** Bild verkleinern (längste Kante höchstens px) und als kleines JPEG (Daten-Adresse) zurückgeben. Das Original wird nie gespeichert. */
  async verkleinere(url, px, ziel) {
    const blob = await (await fetch(url)).blob();
    let bmp;
    try { bmp = await createImageBitmap(blob); }
    catch (e) { bmp = await new Promise((ok, fail) => { const u = URL.createObjectURL(blob), im = new Image(); im.onload = () => { URL.revokeObjectURL(u); ok(im); }; im.onerror = () => { URL.revokeObjectURL(u); fail(new Error('Bild nicht lesbar')); }; im.src = u; }); }
    const w = bmp.width || bmp.naturalWidth, hh = bmp.height || bmp.naturalHeight; if (!w || !hh) throw new Error('Bild nicht lesbar');
    const s = Math.min(1, (px || Buecher.COVER_PX) / Math.max(w, hh)), cv = document.createElement('canvas');
    cv.width = Math.max(1, Math.round(w * s)); cv.height = Math.max(1, Math.round(hh * s));
    const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); g.drawImage(bmp, 0, 0, cv.width, cv.height);
    if (bmp.close) bmp.close();
    let q = .82, d = cv.toDataURL('image/jpeg', q);
    while (d.length > (ziel || 90000) && q > .45) { q -= .12; d = cv.toDataURL('image/jpeg', q); }
    if (!d.startsWith('data:image/jpeg')) throw new Error('Bild nicht lesbar');
    return d;
  },
  async waehleCover(b, nachher) {
    try {
      const f = await Buecher.waehle('image/*', false); if (!f.length) return;
      toast('Titelbild wird verkleinert …');
      if (!await Buecher.setzeCover(b.id, await Buecher.verkleinere(f[0].url, Buecher.COVER_PX))) throw new Error('Bild nicht lesbar');      // 2.63.0: erst das neue Bild, dann der Tausch – das alte bleibt, solange das neue nicht da ist
      toast('Titelbild gespeichert'); if (nachher) nachher();
    } catch (e) { toast('Dieses Bild lässt sich nicht lesen (JPEG, PNG oder WebP).'); }
  },

  /* ---------- Abgleich ---------- */
  /** Gleicht alle Touren mit allen Buchtouren ab (nur das Fehlende, in Blöcken). Mehrere Aufrufer teilen sich einen Lauf; hoerer: {fortschritt(anteil), teil(stand), ende(stand)}. */
  sync(hoerer) {
    if (hoerer) Buecher._hoerer.add(hoerer);
    if (!Buecher._run) Buecher._run = Buecher._lauf().finally(() => { Buecher._run = null; Buecher._hoerer.clear(); });
    return Buecher._run;
  },
  async _lauf() {
    let st = null;
    do {
      Buecher._neu = false;
      const buecher = await Buecher.liste();
      const touren = await Tours.list(), cache = await DB.kvGet('guideMatch', null);
      const res = await Fuehrer.rechne({ buecher, touren, cache,
        ladePunkte: async id => { const r = await DB.get('tracks', id); return r && r.lat ? r.lat.map((la, i) => ({ lat: la, lon: r.lon[i] })) : []; },
        ladeBuch: id => Buecher.punkte(id), pause: () => new Promise(r => setTimeout(r, 0)), abbrechen: () => Buecher._neu,
        fortschritt: a => Buecher._hoerer.forEach(hh => { try { if (hh.fortschritt) hh.fortschritt(a); } catch (e) { /* s. u. */ } }),
        teil: s => Buecher._hoerer.forEach(hh => { try { if (hh.teil) hh.teil(s); } catch (e) { /* ein Zuhörer stört den Lauf nicht */ } }) });
      await DB.kvSet('guideMatch', res.cache); st = res.stand;
    } while (Buecher._neu);
    Buecher._hoerer.forEach(hh => { try { if (hh.ende) hh.ende(st); } catch (e) { /* ein Zuhörer stört den Lauf nicht */ } });
    return st;
  },
  /** Stand aus dem Zwischenspeicher, ohne zu rechnen. */
  async stand(buecher) { return Fuehrer.stand(buecher || await Buecher.liste(), await Tours.list(), await DB.kvGet('guideMatch', null)); },

  /** Welchen Buchtouren folgt diese Tour? (Tourseite, Namensvorschlag) → [{buchId, buch, id, title, km, up, wert}], höchstens zwei. */
  async fuerTour(t, pts) {
    const l = await Buecher.liste(); if (!l.length) return [];
    return Fuehrer.fuerTour(t, pts, l, id => Buecher.punkte(id), 2);
  },
  /** Ruhige Zeile auf der Tourseite: „Aus dem Buch: Titel (Buch)“. */
  async zeile(t, pts, treffer) {
    const m = treffer || await Buecher.fuerTour(t, pts); if (!m.length) return null;
    return h('p', { class: 'muted small', id: 'imbuch' }, 'Aus dem Buch: ' + m.map(x => x.title + ' (' + x.buch + ')').join(' · '));
  },

  /* ---------- Bausteine ---------- */
  datum: ms => F.dshort(ms),
  zahlen: bt => [F.km(bt.km * 1000), bt.up != null ? '↑ ' + F.m(bt.up) : null].filter(Boolean).map(x => x.replace(/ /g, '\u00a0')).join(' · '),      // Zahl und Einheit bleiben zusammen

  /** Blatt „Buch anlegen“ (id leer) bzw. „GPX-Dateien hinzufügen“ (id gesetzt). */
  anlegen(id, fertig) {
    const name = h('input', { type: 'text', id: 'fu-name', placeholder: 'z. B. Rother Wanderführer Gran Canaria', maxlength: 120, 'aria-label': 'Name des Buchs' }), err = h('p', { class: 'err', id: 'fu-err', role: 'alert' });
    const box = h('div');
    const s = sheet(id ? 'GPX-Dateien hinzufügen' : 'Buch anlegen', box);
    const hinweis = h('p', { class: 'muted small' }, 'Wähle die GPX-Dateien des Buchs (bei Rother im Download-Bereich zum Buch). Du kannst mehrere auf einmal wählen; eine ZIP-Datei mit GPX-Dateien geht auch. Liegt ein Bild (JPG, PNG oder WebP) dabei, wird es das Titelbild des Buchs. Eine ZIP-Datei mit einem Ordner je Buchtour (Beschreibung.txt, GPX-Datei, Titelbild.jpg) bringt auch die Beschreibungen und Bilder der Buchtouren mit.');
    const go = h('button', { class: 'btn pri', id: 'fu-go', onclick: async () => {
      const nm = name.value.trim();
      if (!id && !nm) { err.textContent = 'Bitte einen Namen für das Buch eingeben.'; name.focus(); return; }
      err.textContent = '';
      let files; try { files = await Buecher.waehle('.gpx,.zip,application/gpx+xml,application/zip,application/octet-stream', true); } catch (e) { err.textContent = e.message; return; }
      if (!files.length) return;
      const txt = h('p', { id: 'fu-lese', role: 'status', 'aria-live': 'polite' }, 'Dateien werden gelesen …'), bar = h('div', { class: 'prog' }, h('i'));
      box.innerHTML = ''; box.append(txt, bar);
      try {
        const g = await Buecher.lese(files, (i, n, f) => { txt.textContent = 'Datei ' + i + ' von ' + n + ' wird gelesen …'; bar.firstChild.style.width = (i / n * 100) + '%'; });
        txt.textContent = 'Buchtouren werden gespeichert …';
        const r = await Buecher.speichere(id || null, nm, g);
        s.close();
        const teile = [r.anzahl + (r.anzahl === 1 ? ' Buchtour' : ' Buchtouren') + (id ? ' hinzugefügt' : ' angelegt')];
        if (r.schon) teile.push(r.schon + ' schon vorhanden');
        if (r.cover) teile.push('Titelbild übernommen'); else if (r.cover === false) teile.push('Titelbild nicht lesbar');
        if (r.beschr) teile.push(r.beschr + (r.beschr === 1 ? ' Beschreibung' : ' Beschreibungen'));
        if (r.bilder) teile.push(r.bilder + (r.bilder === 1 ? ' Bild' : ' Bilder'));
        if (r.bad.length) teile.push(r.bad.length + ' nicht lesbar (' + r.bad.slice(0, 2).join(', ') + (r.bad.length > 2 ? ' …' : '') + ')');
        toast(r.anzahl || id ? teile.join(' · ') : 'Keine Buchtour gefunden: ' + (r.bad.length ? r.bad.slice(0, 2).join(', ') + ' nicht lesbar' : 'die Dateien enthalten keine Strecke'), 6000);
        if (r.buch) Buecher.ui.offen.add(r.buch.id);
        if (fertig) fertig(r);
      } catch (e) { s.close(); toast((id ? 'GPX-Dateien hinzufügen' : 'Buch anlegen') + ' nicht möglich: ' + e.message, 6000); }
    } }, 'GPX-Dateien wählen');
    box.append(...(id ? [] : [h('label', { class: 'fld' }, 'Name des Buchs', name)]), hinweis, err,
      h('div', { class: 'row end' }, h('button', { class: 'btn', onclick: () => s.close() }, 'Abbrechen'), go));
    if (!id) setTimeout(() => name.focus(), 250);
    return s;
  },

  /* ---------- 2.13.0: als Datei übertragen (Rechnung in js/calc-fuehrer-datei.js) ---------- */
  /** Blatt „Wanderführer exportieren“: Schalter für die (selbst gewählten) Titelbilder, Vorgabe aus; dann JSON nach Download/Tourentagebuch. */
  exportBlatt() {
    let mitCover = false, mitBilder = false;
    const go = h('button', { class: 'btn pri', id: 'fu-ex-go', onclick: async () => {
      go.disabled = true;
      try { const r = await Buecher.exportieren({ mitCover, mitBilder }); s.close(); if (r) toast('Wanderführer exportiert: ' + r.ort + ' · ' + r.buecher + (r.buecher === 1 ? ' Buch' : ' Bücher') + (r.bilder ? ' · ' + r.bilder + (r.bilder === 1 ? ' Bild' : ' Bilder') : ''), 6000); }
      catch (e) { go.disabled = false; toastFehler('Export', e, 6000); }
    } }, 'Exportieren');
    const bz = h('p', { class: 'muted small', id: 'fu-ex-bsz' }), zu = h('p', { class: 'small', id: 'fu-ex-zu', translate: 'no' });
    Buecher.liste().then(l => { const n = l.filter(b => Fuehrer.gesperrt(b)).map(b => b.name); zu.textContent = n.length ? 'Nicht enthalten (gesperrt): ' + n.join(', ') : ''; }).catch(() => {});
    const s = sheet('Wanderführer exportieren', h('div', { id: 'fu-ex' },
      h('p', null, 'Speichert deine Bücher mit allen Buchtouren (Titel, Strecke mit Linie auf der Karte, Aufstieg) als Datei – zum Übertragen auf ein anderes Gerät oder zum Aufheben. Dabei steht auch, welche Buchtouren du gewandert bist (Datum und Name der Tour).'),
      h('p', { class: 'muted small' }, 'Keine Spuren deiner Touren, keine Fotos, keine Zugangsdaten. Die Datei bleibt auf dem Handy (Download/Tourentagebuch); weitergegeben wird sie nur, wenn du sie selbst verschickst.'),
      h('p', { class: 'muted small', id: 'fu-ex-ordner' }, 'Deine Ordner (auch leere) und welches Buch in welchem Ordner liegt, stehen mit in der Datei.'), zu,
      UI.toggle('Titelbilder mitnehmen (deine eigenen Bilder, größere Datei)', false, v => { mitCover = !!v; }, { id: 'fu-ex-cover' }),
      h('p', { class: 'muted small', id: 'fu-ex-text' }, 'Die Beschreibungen der Buchtouren und der Bücher stehen immer mit in der Datei. Text und Bilder aus Wanderführern sind nur für deinen privaten Gebrauch.'),
      UI.toggle('Bilder der Buchtouren mitnehmen (größere Datei)', false, v => { mitBilder = !!v; }, { id: 'fu-ex-bilder' }), bz,
      h('div', { class: 'row end' }, h('button', { class: 'btn', onclick: () => s.close() }, 'Abbrechen'), go)));
    Buecher.bilderStand().then(st => { bz.textContent = st.n ? st.n + (st.n === 1 ? ' Bild' : ' Bilder') + ' der Buchtouren, in der Datei auf 400 Pixel verkleinert (etwa ' + Math.max(0.1, st.n * FuehrerText.EXPORT_ZEICHEN * 0.75 / 1048576).toFixed(1).replace('.', ',') + ' MB).' : 'Noch keine Bilder bei den Buchtouren.'; }).catch(() => {});
    return s;
  },
  /** Exportdatei schreiben. Gibt { ort, buecher, bytes, bilder } zurück (null ohne Bücher). o: { mitCover, mitBilder } – die Beschreibungen sind immer dabei, die Bilder der Buchtouren (auf 400 px verkleinert) nur auf Wunsch. */
  async exportieren(o) {
    const alle = await Buecher.liste();
    if (!alle.length) { toast('Noch kein Buch angelegt.'); return null; }
    const buecher = alle.filter(b => !Fuehrer.gesperrt(b));
    if (!buecher.length) { toast('Alle Bücher sind gesperrt und werden nicht weitergegeben.', 5000); return null; }
    const pts = {}, covers = {}, gew = {}, st = await Buecher.stand(buecher), tm = Object.fromEntries((await Tours.list()).map(t => [t.id, t])), texte = {}, bilder = {};
    for (const b of buecher) {
      texte[b.id] = await Buecher.texte(b.id);
      if (o && o.mitBilder) {      // 2.47.0: Bilder der Buchtouren, auf 400 px (≈ 35 KB) neu gerechnet; alle Bilder der Datei zusammen höchstens 60 Mio. Zeichen
        const bm = await Buecher.bilderBuch(b.id); bilder[b.id] = {};
        for (const tid of Object.keys(bm)) { bilder[b.id][tid] = []; for (const u of bm[tid]) { try { bilder[b.id][tid].push(await Buecher.verkleinere(u, FuehrerText.EXPORT_PX, FuehrerText.EXPORT_ZEICHEN)); } catch (e) { /* unlesbares Bild bleibt draußen */ } } }
      }
      pts[b.id] = await DB.kvGet('guidepts:' + b.id, {});
      if (o && o.mitCover && b.cover) covers[b.id] = await Buecher.cover(b.id);
      const sb = (st.buecher[b.id] || { touren: {} }).touren; gew[b.id] = {};
      for (const k of Object.keys(sb)) gew[b.id][k] = (sb[k] || []).map(id => tm[id]).filter(Boolean).map(t => ({ start: t.start, name: t.name }));
    }
    const data = FuehrerDatei.exportiere(buecher, pts, covers, gew, { mitCover: !!(o && o.mitCover), texte, bilder, ordnerListe: await Buecher.ordnerAlle(buecher), app: 'Mein Tourentagebuch ' + (window.MTApp && MTApp.version ? MTApp.version() : '') });
    const text = JSON.stringify(data), name = FuehrerDatei.dateiname(Date.now());
    let ort;
    try { ort = await Native.json('saveFile', { name, mime: 'application/json', text }); }
    catch (e) { const a = h('a', { href: URL.createObjectURL(new Blob([text], { type: 'application/json' })), download: name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); ort = name; }
    return { ort, buecher: data.buecher.length, bytes: text.length, bilder: data.buecher.reduce((n, b) => n + b.touren.reduce((m, t) => m + (t.bilder ? t.bilder.length : 0), 0), 0) };
  },
  /** „Wanderführer importieren“: Datei wählen, prüfen, Rückfrage mit Zusammenfassung und Konflikten, dann zusammenführen (nichts wird überschrieben). */
  async importieren(fertig) {
    let files; try { files = await Buecher.waehle('.json,application/json', false); } catch (e) { toastFehler('Datei wählen', e, 5000); return; }
    if (!files || !files.length) return;
    let d;
    try {
      const buf = await Import.fetchBuf(files[0].url);
      if (buf.length > Buecher.DATEI_MAX) throw new Error('Die Datei ist zu groß (höchstens ' + Math.round(Buecher.DATEI_MAX / 1048576) + ' MB)');      // 2.47.0: mit Bildern kann die Datei groß werden
      d = FuehrerDatei.lies(new TextDecoder('utf-8').decode(buf));
    } catch (e) { toastFehler('Wanderführer importieren', e, 7000); return; }
    return Buecher.zeigePlan(d, 'Wanderführer importieren', fertig);
  },
  /** 2.15.0: „Aus Meine Touren holen“ – nur bei „Mit Meine Touren zusammenarbeiten“ und bestehender Verbindung. Gleicher Netzweg wie „Aus Meine Touren holen“
      bei den Touren (Import.MT.get mit der Sitzung, auch ein Betrachter-Konto genügt): GET /api/guides/export (Meine Touren ab 3.56.0), Titelbilder nur auf Wunsch (?cover=1).
      Danach dieselbe Rückfrage mit Zusammenfassung und Unterschieden wie beim Dateiimport; erst „Übernehmen“ ändert etwas. */
  async ausMt(fertig) {
    const acc = await MT.konto();
    if (!acc) { toast('Es besteht keine Verbindung zu Meine Touren.'); return; }
    let mitCover = false;
    const go = h('button', { class: 'btn pri', id: 'fu-mt-go', onclick: async () => {
      go.disabled = true;
      let d;
      try { d = await Buecher.holeMt(acc, mitCover); }
      catch (e) { go.disabled = false; s.close(); toastFehler('Wanderführer holen', e, 7000); if (e.relogin) Nav.render(); return; }      // Sitzung abgelaufen: der Knopf verschwindet, bis man sich unter „Touren importieren“ neu anmeldet
      s.close();
      return Buecher.zeigePlan(d, 'Aus Meine Touren holen', fertig);
    } }, 'Holen');
    const s = sheet('Aus Meine Touren holen', h('div', { id: 'fu-mt-blatt' },
      h('p', null, 'Holt deine Wanderführer (Bücher mit Buchtouren) von deinem Server „Meine Touren“. Vor dem Übernehmen siehst du, was dazukommt.'),
      UI.toggle('Titelbilder mitholen (größere Datenmenge)', false, v => { mitCover = !!v; }, { id: 'fu-mt-cover' }),
      h('div', { class: 'row end' }, h('button', { class: 'btn', onclick: () => s.close() }, 'Abbrechen'), go)));
    return s;
  },
  /** Wanderführer vom Server laden und prüfen (FuehrerDatei.lies). Wirft mit verständlicher Meldung; 401 → Anmeldung abgelaufen (e.relogin). */
  async holeMt(acc, mitCover) {
    if (!MT.aktiv()) throw new Error('Die Zusammenarbeit mit Meine Touren ist ausgeschaltet.');      // Sicherung: kein Netzaufruf bei Aus
    const r = await Import.MT.get(acc, MTCalc.fuehrerPfad(mitCover));      // 401: Sitzung vergessen, Meldung „Anmeldung abgelaufen“ (wie bei den Touren)
    if (r.status !== 200) throw new Error(MTCalc.fuehrerFehler(r.status));
    return FuehrerDatei.lies(r.body);
  },
  /** Rückfrage mit Zusammenfassung und Unterschieden, dann zusammenführen (nichts wird überschrieben). d: Ergebnis von FuehrerDatei.lies.
      2.30.0: Ein Buch aus der Datei wird auch nach seinem INHALT einem vorhandenen Buch zugeordnet (Buchtouren schon da, nicht nur gleicher Name); bei Unsicherheit steht eine Auswahl da. */
  async zeigePlan(d, titel, fertig) {
    const holen = /Meine Touren/.test(titel);
    const lokal = await Buecher.liste(), hat = {}, lokalPts = {}, ordnerListe = await Buecher.ordnerListe();
    for (const b of lokal) { if (b.cover) hat[b.id] = true; lokalPts[b.id] = await DB.kvGet('guidepts:' + b.id, {}); }
    const lokalText = {}, lokalBilder = {}; for (const b of lokal) lokalText[b.id] = await Buecher.texte(b.id);      // 2.47.0: nur Leeres füllen – dafür den Stand im Gerät kennen
    const bst = await Buecher.bilderStand(lokal); for (const k of Object.keys(bst.buecher)) lokalBilder[k] = bst.buecher[k].t;
    const bilderPlatz = FuehrerText.GESAMT_ZEICHEN - bst.z;
    const dub = {}; let pl = null, refokus = null;
    const ok = h('button', { class: 'btn pri', id: 'fu-im-ok', disabled: true, onclick: async () => {
      ok.disabled = true;
      try {
        const r = await Buecher.zusammenfuehren(pl); s.close();
        toast((holen ? 'Geholt: ' : 'Importiert: ') + FuehrerDatei.zusammenfassung(pl) + (FuehrerDatei.buecherText(pl) ? ' (Bücher: ' + FuehrerDatei.buecherText(pl) + ')' : '') + (r && r.bilderBad ? ' · ' + r.bilderBad + (r.bilderBad === 1 ? ' Bild nicht lesbar' : ' Bilder nicht lesbar') : ''), 7000);
        if (fertig) fertig();
      }
      catch (e) { ok.disabled = false; toastFehler(holen ? 'Holen' : 'Importieren', e, 6000); }
    } }, holen ? 'Holen' : 'Importieren');      // 2.20.0: die Hauptaktion nennt, was passiert (statt „Übernehmen“)
    const dyn = h('div', { id: 'fu-im-dyn' });
    const zeichne = () => {
      pl = FuehrerDatei.plane(lokal, d, hat, () => uid().slice(-9), { lokalPts, dub, standard: 'skip', ordnerListe, lokalText, lokalBilder, bilderPlatz });      // 2.37.0: Vorgabe bei Doppelten „Überspringen“
      ok.disabled = !pl.nTouren && !pl.cover.length && !pl.nNeu && !pl.ergaenzen.length && !pl.ordnerNeu.length && !pl.nBeschr && !pl.nBilder && !pl.nMeine;
      const fr = FuehrerDatei.doppelteAus(pl), bt = FuehrerDatei.buecherText(pl);
      dyn.innerHTML = '';
      dyn.append(h('p', { id: 'fu-im-sum' }, FuehrerDatei.zusammenfassung(pl) + '.'),
        bt ? h('p', { id: 'fu-im-buecher', class: 'small' }, 'Bücher: ' + bt) : null,
        pl.nMeine ? h('p', { class: 'muted small', id: 'fu-im-meine' }, 'Eigene Bewertungen und Notizen füllen nur Leeres: Was du schon eingetragen hast, bleibt.') : null,
        pl.nBeschr || pl.nBilder ? h('p', { class: 'muted small', id: 'fu-im-beschr' }, 'Beschreibungen und Bilder füllen nur Leeres: Was du schon hast oder selbst geändert hast, bleibt. Text und Bilder sind nur für deinen privaten Gebrauch.') : null,
        (d.bilderWeg || pl.bilderVoll) ? h('p', { class: 'muted small', id: 'fu-im-bweg' }, ((d.bilderWeg || 0) + (pl.bilderVoll || 0)) + (((d.bilderWeg || 0) + (pl.bilderVoll || 0)) === 1 ? ' Bild bleibt' : ' Bilder bleiben') + ' draußen (' + (pl.bilderVoll ? 'der Speicher für Bilder ist voll' : 'zu groß, kein gültiges Bild oder zu viele je Buchtour') + ').') : null,
        d.defekt ? h('p', { class: 'muted small', id: 'fu-im-defekt' }, d.defekt + (d.defekt === 1 ? ' Eintrag ist' : ' Einträge sind') + ' nicht lesbar und bleiben draußen.') : null,
        fr.length ? h('div', { id: 'fu-im-zu' }, h('h3', { class: 'sub' }, 'Mögliche Doppelte'),
          h('p', { class: 'muted small' }, (fr.length === 1 ? 'Dieses Buch aus der Datei ist schon vorhanden. ' : 'Diese ' + fr.length + ' Bücher aus der Datei sind schon vorhanden. ') + (fr.some(z => z.doppelt.material) ? 'Bringt die Datei Beschreibungen, Bilder oder eigene Bewertungen für Leeres mit, ist Zusammenführen vorgewählt, sonst Überspringen; nichts wird überschrieben.' : 'Standard ist Überspringen; nichts wird überschrieben.')), fr.map(z => {
          const k = z.doppelt, nm = 'fu-w-' + z.index;
          const radio = (wert, text, zusatz) => {
            const inp = h('input', { type: 'radio', name: nm, id: nm + '-' + wert, checked: z.wahl === wert, onchange: () => { dub[z.index] = wert; refokus = nm + '-' + wert; zeichne(); } });
            return h('label', { class: 'fu-nrow', for: nm + '-' + wert }, inp, h('span', { class: 'fu-ntx' }, h('b', null, text), zusatz ? h('small', null, zusatz) : null));
          };
          const zus = k.neue ? (k.neue === 1 ? '1 neue Buchtour kommt dazu' : k.neue + ' neue Buchtouren kommen dazu') + '; fehlende Angaben (Titelbild, Ordner, Beschreibungen, Bilder) werden ergänzt.' : 'Es kommt keine neue Buchtour dazu; fehlende Angaben (Titelbild, Ordner, Beschreibungen, Bilder) werden ergänzt.';
          return h('fieldset', { class: 'fu-wahl', 'data-i': z.index },
            h('legend', null, 'Buch „' + z.name + '“ aus der Datei'),
            h('p', { class: 'fu-wahl-t' }, 'Schon vorhanden als „' + k.name + '“ (' + FuehrerDatei.vonText(k.n, k.m) + ').'),
            radio('skip', 'Überspringen', 'Nichts ändert sich.'),
            radio('merge', 'Zusammenführen', zus + ' Dein Name bleibt.'),
            radio('neu', 'Trotzdem neu anlegen', 'Als zweites Buch mit allen Buchtouren der Datei.'));
        })) : null,
        pl.konflikte.length ? h('div', { id: 'fu-im-konf' }, h('h3', { class: 'sub' }, pl.konflikte.length === 1 ? '1 Unterschied' : pl.konflikte.length + ' Unterschiede'), h('ul', { class: 'fu-konf' }, pl.konflikte.slice(0, 30).map(kf => h('li', null, kf))),
          pl.konflikte.length > 30 ? h('p', { class: 'muted small' }, '… und ' + (pl.konflikte.length - 30) + ' weitere.') : null) : null);
      if (refokus) { const el = document.getElementById(refokus); if (el) el.focus(); refokus = null; }
    };
    const s = sheet(titel, h('div', { id: 'fu-im' }, dyn,
      h('p', { class: 'muted small' }, 'Vorhandenes bleibt, wie es ist: Es kommen nur neue Bücher und neue Buchtouren dazu. Welche Buchtouren gewandert sind, rechnet die App danach mit deinen Touren neu.'),
      h('div', { class: 'row end' }, h('button', { class: 'btn', onclick: () => s.close() }, 'Abbrechen'), ok)));
    zeichne();
  },
  /** Plan aus FuehrerDatei.plane anwenden: Punkte zuerst, dann die Bücherliste (eine Änderung), dann Titelbilder, dann (2.47.0) Beschreibungen und Bilder. Gibt { beschr, bilder, bilderBad } zurück (übernommen). */
  async zusammenfuehren(pl) {
    for (const x of pl.neu) if ((await DB.get('kv', 'guidepts:' + x.buch.id)) === undefined) await DB.kvSet('guidepts:' + x.buch.id, x.pts);
    for (const e of pl.ergaenzen) { const p = await DB.kvGet('guidepts:' + e.id, {}); for (const k of Object.keys(e.pts)) if (!p[k]) p[k] = e.pts[k]; await DB.kvSet('guidepts:' + e.id, p); }
    await Buecher.aendere(l => {
      const ids = new Set(l.map(b => b.id));
      for (const x of pl.neu) if (!ids.has(x.buch.id)) { l.push(JSON.parse(JSON.stringify(x.buch))); ids.add(x.buch.id); }
      for (const e of pl.ergaenzen) {
        const b = l.find(y => y.id === e.id); if (!b) continue;
        const da = new Set(b.touren.map(t => t.id));
        for (const t of e.touren) if (!da.has(t.id)) b.touren.push(t);
        if (e.ordner && !b.ordner) b.ordner = e.ordner;      // 2.30.0: Ordner nur ergänzen, nie überschreiben
        if (e.auswahl && !b.auswahl) b.auswahl = e.auswahl;      // 2.48.0: Auswahl (Eigener Wanderführer) nur für ein Buch ohne Auswahl
        b.next = Math.max(b.next || 0, e.next, ...b.touren.map(t => t.ord + 1));
      }
      for (const m of pl.meine || []) {      // 2.49.0: eigene Bewertung/Notiz vorhandener Buchtouren – nur Leeres (beim Schreiben noch einmal geprüft)
        const b = l.find(y => y.id === m.id), t = b && b.touren.find(x => x.id === m.tour); if (!t) continue;
        if (m.ms && !FuehrerMeine.sterneOk(t.ms)) t.ms = m.ms;
        if (m.mn && !(typeof t.mn === 'string' && t.mn.trim())) t.mn = m.mn;
      }
      return l;
    });
    for (const c of pl.cover) await Buecher.ergaenzeCover(c.id, c.data);      // 2.63.0: nie ein vorhandenes Titelbild ersetzen
    if (pl.ordnerNeu && pl.ordnerNeu.length) await Buecher.ordnerSpeichere((await Buecher.ordnerListe()).concat(pl.ordnerNeu));      // 2.46.0: auch leere Ordner aus der Datei
    return Buecher.textAnwenden(pl);
  },

  /* ---------- 2.30.0: doppelte Bücher finden und zusammenführen (Rechnung in js/calc-fuehrer-datei.js) ----------
     Scheinen zwei Bücher dasselbe zu sein (gleicher Name oder Buchtouren zu ≥ 80 % gleich), weist die Wanderführer-Seite ruhig darauf hin. „Bücher zusammenführen“ zeigt vorher,
     welche Buchtouren wohin gehen und welche doppelten wegfallen; erst nach Rückfrage ändert sich etwas, und „Rückgängig“ in der Meldung stellt den alten Stand wieder her.
     Deine Touren und angeglichene Tournamen (nameAlt, nameBuch) bleiben unberührt; „gewandert“ wandert mit den Buchtouren (Zwischenspeicher guideMatch wird umgeschrieben). */
  /** Streckenpunkte aller Bücher: { buchId: { buchtourId: [{ lat, lon, ele }] } }. */
  async punkteVon(buecher) { const o = {}; for (const b of buecher) o[b.id] = await Buecher.punkte(b.id); return o; },
  /** Bücher, die doppelt scheinen: { gruppen: [{ ids, paare }], anzahl }. */
  async doppelte(buecher) {
    buecher = buecher || await Buecher.liste();
    if (buecher.length < 2) return { gruppen: [], anzahl: 0 };
    const pm = await Buecher.punkteVon(buecher);
    return FuehrerDatei.doppelte(buecher, (b, t) => (pm[b.id] || {})[t.id] || null);
  },
  /** Plan anwenden: Buchtouren der Quellbücher ins Zielbuch, Quellbücher löschen. Gibt den alten Stand für „Rückgängig“ zurück. plan: FuehrerDatei.planeZusammen. */
  async zusammenfuehrenBuecher(plan) {
    const ids = [plan.zielId, ...plan.quellen.map(q => q.id)], liste = await Buecher.liste();
    if (!ids.every(id => liste.some(b => b.id === id))) throw new Error('Ein Buch ist inzwischen nicht mehr da');
    const snap = { ids, plan, pos: ids.map(id => liste.findIndex(b => b.id === id)), buecher: JSON.parse(JSON.stringify(ids.map(id => liste.find(b => b.id === id)))), pts: {}, cover: {}, cache: JSON.parse(JSON.stringify(await DB.kvGet('guideMatch', null))) };
    snap.text = {}; snap.img = {};
    for (const id of ids) { snap.pts[id] = await DB.kvGet('guidepts:' + id, {}); snap.cover[id] = await DB.kvGet('guidecover:' + id, null); snap.text[id] = await DB.kvGet('guidetext:' + id, null); snap.img[id] = await DB.kvGet('guideimg:' + id, null); }
    // 1. Strecken ins Ziel (zuerst: ohne Strecke wäre eine Buchtour leer), 2. Titelbild, 3. Bücherliste in einer Änderung, 4. Zwischenspeicher, 5. Quellbücher aufräumen
    const zp = JSON.parse(JSON.stringify(snap.pts[plan.zielId] || {}));
    for (const q of plan.quellen) for (const v of q.verschoben) { const p = snap.pts[q.id] && snap.pts[q.id][v.von]; if (p) zp[v.neu] = p; }
    await DB.kvSet('guidepts:' + plan.zielId, zp);
    const cov = plan.coverVon && !snap.cover[plan.zielId] ? snap.cover[plan.coverVon] : null;      // 2.63.0: ein vorhandenes Titelbild des Ziels bleibt immer
    if (cov && Buecher.coverOk(cov)) { await DB.kvSet('guidecover:' + plan.zielId, cov); snap.coverGesetzt = cov; }
    const weg = new Set(plan.quellen.map(q => q.id));
    await Buecher.aendere(l => {
      const z = l.find(b => b.id === plan.zielId); if (!z) throw new Error('Das Zielbuch ist inzwischen nicht mehr da');
      const da = new Set(z.touren.map(t => t.id));
      for (const t of plan.neueTouren) if (!da.has(t.id)) z.touren.push(JSON.parse(JSON.stringify(t)));
      for (const q of plan.quellen) {      // 2.49.0: eigene Bewertung/Notiz einer doppelten Buchtour, die entfällt: füllt nur Leeres der gleichen Buchtour im Ziel
        const qb = snap.buecher[ids.indexOf(q.id)];
        for (const k of Object.keys(plan.idMap[q.id] || {})) {
          const x = plan.idMap[q.id][k]; if (!x || !x.mit) continue;
          const von = qb && qb.touren.find(t => t.id === k), nach = z.touren.find(t => t.id === x.mit); if (von && nach) FuehrerMeine.mischeFelder([{ id: 'x', touren: [nach] }], [{ id: 'x', touren: [von] }]);
        }
      }
      z.next = Math.max(z.next || 0, plan.next, ...z.touren.map(t => (t.ord || 0) + 1));
      if (cov) z.cover = 1;
      if (plan.ordner && !z.ordner) z.ordner = plan.ordner;
      if (snap.buecher.some(b => Fuehrer.gesperrt(b))) z.gesperrt = true;      // 2.79.0: ein gesperrtes Buch bleibt auch nach dem Zusammenführen gesperrt
      return l.filter(b => !weg.has(b.id));
    });
    await DB.kvSet('guideMatch', FuehrerDatei.uebertrageCache(await DB.kvGet('guideMatch', null), plan));
    // 2.47.0: Beschreibungen, Buchtext und Bilder wandern mit (verschobene Buchtouren an die neue Stelle, doppelte füllen nur Leeres im Ziel)
    await Buecher._seriell(async () => {
      let zt = snap.text[plan.zielId], zb = snap.img[plan.zielId];
      for (const q of plan.quellen) { const ab = FuehrerText.abbildAus(plan.idMap[q.id]); zt = FuehrerText.uebertrageText(zt, snap.text[q.id], ab).wert; zb = FuehrerText.uebertrageBilder(zb, snap.img[q.id], ab).wert; }
      await Buecher._schreibeTexte(plan.zielId, FuehrerText.sauber(zt)); await Buecher._schreibeBilder(plan.zielId, FuehrerText.saubereBilder(zb));
    });
    for (const id of weg) { await DB.del('kv', 'guidepts:' + id); await DB.del('kv', 'guidecover:' + id); await Buecher.textEntferne(id); Buecher.ui.offen.delete(id); }
    Buecher.coverMem = {}; Buecher.ui.offen.add(plan.zielId);
    return snap;
  },
  /** Zusammenführen zurücknehmen (alter Stand aus zusammenfuehrenBuecher). Nur, wenn das Zielbuch seither nicht verändert wurde. */
  async zusammenRueckgaengig(snap) {
    const z = (await Buecher.liste()).find(b => b.id === snap.plan.zielId);
    if (!z || z.touren.length !== snap.buecher[0].touren.length + snap.plan.nVerschoben) throw new Error('Das Buch wurde inzwischen geändert');
    for (const id of snap.ids) {
      await DB.kvSet('guidepts:' + id, snap.pts[id] || {});
      if (snap.cover[id]) await DB.kvSet('guidecover:' + id, snap.cover[id]); else if (id === snap.plan.zielId && snap.coverGesetzt && (await DB.kvGet('guidecover:' + id, null)) === snap.coverGesetzt) await DB.del('kv', 'guidecover:' + id);      // 2.63.0: nur das Bild zurücknehmen, das das Zusammenführen selbst gesetzt hat
      await Buecher._seriell(async () => { await Buecher._schreibeTexte(id, FuehrerText.sauber(snap.text && snap.text[id])); await Buecher._schreibeBilder(id, FuehrerText.saubereBilder(snap.img && snap.img[id])); });      // 2.47.0
    }
    await Buecher.aendere(l => {
      const rest = l.filter(b => !snap.ids.includes(b.id));
      snap.ids.map((id, i) => [snap.pos[i], snap.buecher[i]]).sort((x, y) => x[0] - y[0]).forEach(([pos, b]) => rest.splice(Math.min(Math.max(pos, 0), rest.length), 0, JSON.parse(JSON.stringify(b))));
      return rest;
    });
    if (snap.cache) await DB.kvSet('guideMatch', snap.cache); else await DB.del('kv', 'guideMatch');
    Buecher.coverMem = {};
  },
  /** Blatt „Bücher zusammenführen“: Vorschau je Gruppe (welche Buchtouren wohin, was wegfällt), Wahl des Buchs, das bleibt, Rückfrage, dann zusammenführen mit „Rückgängig“.
      gruppen: [{ ids: [Kennungen], ziel?: Kennung, vorgewaehlt?: bool }]; o: { nachher }. Nichts passiert ohne „Zusammenführen“ und die Rückfrage. */
  async zusammenBlatt(gruppen, o) {
    o = o || {};
    const buecher = await Buecher.liste(), bm = Object.fromEntries(buecher.map(b => [b.id, b])), pm = {};
    gruppen = gruppen.map(g => ({ ids: g.ids.filter(id => bm[id]), ziel: g.ziel, vorgewaehlt: g.vorgewaehlt })).filter(g => g.ids.length > 1);
    if (!gruppen.length) { toast('Keine Bücher zum Zusammenführen'); return null; }
    for (const g of gruppen) for (const id of g.ids) if (!pm[id]) pm[id] = await Buecher.punkte(id);
    const pf = (b, t) => (pm[b.id] || {})[t.id] || null, ein = gruppen.length === 1;
    const zs = gruppen.map(g => ({ ids: g.ids, ziel: g.ziel && g.ids.includes(g.ziel) ? g.ziel : g.ids[0], an: ein || !!g.vorgewaehlt }));
    const planVon = z => FuehrerDatei.planeZusammen(bm[z.ziel], z.ids.filter(id => id !== z.ziel).map(id => bm[id]), pf);
    const dyn = h('div', { id: 'fu-zs-dyn' });
    const go = h('button', { class: 'btn pri danger', id: 'fu-zs-go', disabled: true, onclick: () => weiter() }, 'Zusammenführen');
    let refokus = null;
    const nm = n => '„' + n + '“';
    const zeichne = () => {
      dyn.innerHTML = '';
      zs.forEach((z, gi) => {
        const pl = planVon(z), grp = h('section', { class: 'fu-zgrp', 'data-g': gi, id: 'fu-zg-' + gi });
        if (!ein) {
          const cb = h('input', { type: 'checkbox', id: 'fu-zg-an-' + gi, checked: z.an, onchange: () => { z.an = cb.checked; refokus = cb.id; zeichne(); } });
          grp.append(h('label', { class: 'fu-nrow fu-zkopf', for: cb.id }, cb, h('span', { class: 'fu-ntx' }, h('b', null, z.ids.map(id => nm(bm[id].name)).join(' · ')), h('small', null, z.ids.length + ' Bücher zusammenführen'))));
        }
        grp.append(h('fieldset', { class: 'fu-wahl' }, h('legend', null, 'Behalten als'),
          z.ids.map(id => {
            const inp = h('input', { type: 'radio', name: 'fu-zz-' + gi, id: 'fu-zz-' + gi + '-' + id, checked: z.ziel === id, onchange: () => { z.ziel = id; refokus = inp.id; zeichne(); } });
            return h('label', { class: 'fu-nrow', for: inp.id }, inp, h('span', { class: 'fu-ntx' }, h('b', null, bm[id].name), h('small', null, FuehrerDatei.buchtourenText(bm[id].touren.length) + (bm[id].cover ? ' · mit Titelbild' : '') + (bm[id].ordner ? ' · Ordner ' + nm(bm[id].ordner) : ''))));
          })));
        for (const q of pl.quellen) {
          const zeilen = [];
          q.verschoben.forEach(v => zeilen.push(['Kommt dazu', v.title, F.km(v.km * 1000)]));
          q.doppelt.forEach(v => zeilen.push(['Entfällt, schon da', v.title, F.km(v.km * 1000)]));
          grp.append(h('div', { class: 'fu-zq', 'data-q': q.id },
            h('p', { class: 'fu-zq-t' }, nm(q.name) + ' geht in ' + nm(pl.zielName) + ' auf: ' + FuehrerDatei.zusammenText({ nVerschoben: q.verschoben.length, nDoppelt: q.doppelt.length }) + '.'),
            pl.coverVon === q.id ? h('p', { class: 'muted small' }, 'Das Titelbild von ' + nm(q.name) + ' wird übernommen (' + nm(pl.zielName) + ' hat keins).') : null,
            pl.ordner && bm[q.id].ordner === pl.ordner ? h('p', { class: 'muted small' }, 'Der Ordner ' + nm(pl.ordner) + ' wird übernommen.') : null,
            zeilen.length ? h('details', { class: 'fu-zdet' }, h('summary', null, 'Buchtouren ansehen (' + zeilen.length + ')'),
              h('ul', { class: 'fu-konf' }, zeilen.slice(0, 60).map(([w, t, k]) => h('li', null, h('b', null, w + ': '), t + ' · ' + k)),
                zeilen.length > 60 ? h('li', null, '… und ' + (zeilen.length - 60) + ' weitere') : null)) : null));
        }
        dyn.append(grp);
      });
      go.disabled = !zs.some(z => z.an);
      if (refokus) { const el = document.getElementById(refokus); if (el) el.focus(); refokus = null; }
    };
    const weiter = async () => {
      const wahl = zs.filter(z => z.an); if (!wahl.length) return;
      const pls = wahl.map(planVon), nQ = pls.reduce((a, p) => a + p.quellen.length, 0), nV = pls.reduce((a, p) => a + p.nVerschoben, 0), nD = pls.reduce((a, p) => a + p.nDoppelt, 0);
      const wer = pls.length === 1 ? nm(pls[0].zielName) + ' bleibt, ' + (nQ === 1 ? nm(pls[0].quellen[0].name) + ' geht' : nQ + ' Bücher gehen') + ' darin auf'
        : pls.length + ' Bücher bleiben, ' + nQ + ' weitere gehen darin auf';
      if (!await confirmBox('Bücher zusammenführen?', wer + ': ' + FuehrerDatei.zusammenText({ nVerschoben: nV, nDoppelt: nD }) + '. ' + (nQ === 1 ? 'Das aufgegangene Buch wird danach gelöscht.' : 'Die aufgegangenen Bücher werden danach gelöscht.')
        + ' Deine Touren bleiben unverändert. Gleich danach lässt es sich mit „Rückgängig“ zurücknehmen.', 'Zusammenführen', { gefahr: true })) return;
      go.disabled = true;
      const snaps = [];
      try { for (const p of pls) snaps.push(await Buecher.zusammenfuehrenBuecher(p)); }
      catch (e) {
        if (snaps.length) { for (const sn of snaps.reverse()) { try { await Buecher.zusammenRueckgaengig(sn); } catch (e2) { /* der Rest bleibt, wie er ist */ } } }
        go.disabled = false; toastFehler('Zusammenführen', e, 6000); if (o.nachher) o.nachher(); return;
      }
      s.close();
      toast('Bücher zusammengeführt · ' + FuehrerDatei.zusammenText({ nVerschoben: nV, nDoppelt: nD }), 10000, { text: 'Rückgängig', fn: async () => {
        try { for (const sn of snaps.slice().reverse()) await Buecher.zusammenRueckgaengig(sn); toast('Bücher wiederhergestellt'); }
        catch (e) { toastFehler('Rückgängig', e, 6000); }
        if (o.nachher) o.nachher();
      } });
      if (o.nachher) o.nachher();
    };
    const s = sheet('Bücher zusammenführen', h('div', { id: 'fu-zs' },
      h('p', null, ein ? 'Zwei oder mehr Bücher enthalten dieselben Buchtouren. Wähle das Buch, das bleibt; die anderen gehen darin auf.' : 'Diese Bücher scheinen doppelt zu sein. Wähle je Gruppe, was zusammengeführt wird, und das Buch, das bleibt.'),
      dyn,
      h('p', { class: 'muted small' }, 'Deine Touren, angeglichene Tournamen und „gewandert“ bleiben. Doppelte Buchtouren fallen weg; Titelbild und Ordner des bleibenden Buchs bleiben.'),
      h('div', { class: 'row end' }, h('button', { class: 'btn', onclick: () => s.close() }, 'Abbrechen'), go)));
    zeichne();
    return s;
  },
  /** Manuell: Buch `b` in ein anderes Buch zusammenführen – erst das andere Buch wählen, dann Vorschau. */
  async zusammenWahl(b, nachher) {
    const andere = (await Buecher.liste()).filter(x => x.id !== b.id);
    if (!andere.length) { toast('Es gibt kein anderes Buch'); return null; }
    return UI.menu('Mit anderem Buch zusammenführen', andere.map(x => ['book', x.name, () => Buecher.zusammenBlatt([{ ids: [b.id, x.id], ziel: x.id, vorgewaehlt: true }], { nachher }), FuehrerDatei.buchtourenText(x.touren.length) + ' · „' + b.name + '“ geht darin auf', 'fu-zw-' + x.id]));
  },

  /** 2.52.0: Buchtour als geplante Tour übernehmen („Planen“ in der Zeile und auf der Karte „Als Nächstes“, „Als Planung übernehmen“ im Fenster der Buchtour). pts: Punkte der Buchtour (sonst aus dem Speicher);
      schliesse: schließt vorher ein offenes Fenster. Gibt true zurück, wenn eine Planung angelegt wurde oder schon da war (dann ist die Seite gewechselt). */
  async planen(b, bt, pts, schliesse) {
    pts = pts || (await Buecher.punkte(b.id))[bt.id] || [];
    if (pts.length < 2) { toast('Die Strecke dieser Buchtour ist nicht gespeichert.'); return false; }
    try {
      // 2.24.1: eine Buchtour wird nur einmal zur Planung (Kennung „fuehrer:<Buch>:<Tour>“); wer sie gelöscht hat und erneut übernimmt, will sie (geloeschtOk)
      const r = await Tours.add({ name: bt.title, sport: 'hike', pts: pts.map(p => ({ lat: p.lat, lon: p.lon, ele: p.ele, t: null })), status: 'planned', src: 'plan', srcId: 'fuehrer:' + b.id + ':' + bt.id, geloeschtOk: true, stumm: true });
      if (r.dup) { if (schliesse) schliesse(); toast('Diese Buchtour ist schon eine geplante Tour'); Nav.go('/tour/' + r.tour.id); return true; }
      await PlanMeta.patch(r.tour.id, { quelle: { art: 'fuehrer', text: (b.name + ' – ' + bt.title).slice(0, Planhilfe.MAX_QTEXT) } });
      if (schliesse) schliesse(); toast('Als Planung übernommen'); Nav.go('/tour/' + r.tour.id); return true;
    } catch (e) { toastFehler('Als Planung übernehmen', e, 5000); return false; }
  },
  /** Karte einer Buchtour (Blatt) mit „Als Planung übernehmen“. */
  async karte(b, bt) {
    const pts = (await Buecher.punkte(b.id))[bt.id] || [];
    if (pts.length < 2) { toast('Die Strecke dieser Buchtour ist nicht gespeichert.'); return; }
    const mapEl = h('div', { class: 'map fu-map', id: 'fu-map' });
    let map = null;
    const plan = h('button', { class: 'btn pri', id: 'fu-plan', onclick: async () => {
      plan.disabled = true;
      if (!await Buecher.planen(b, bt, pts, () => s.close())) plan.disabled = false;
    } }, 'Als Planung übernehmen');
    let beschr = null;      // 2.47.0: gibt es Beschreibung oder Bilder, ein stiller Knopf neben „Als Planung übernehmen“
    try { const rec = (await Buecher.texte(b.id)).t[bt.id], n = ((await Buecher.bilderStand([b])).buecher[b.id] || { t: {} }).t[bt.id] || 0; if (!FuehrerText.leer(rec) || n) beschr = h('button', { class: 'btn', id: 'fu-kb-beschr', 'data-a': 'beschr', onclick: () => Buecher.blatt(b, bt) }, 'Beschreibung'); } catch (e) { /* ohne den Knopf */ }
    const s = sheet(bt.title, h('div', { class: 'fu-kb' }, h('p', { class: 'muted small' }, 'Aus dem Buch: ' + b.name),
      UI.figs([[F.km(bt.km * 1000), 'Strecke'], bt.up != null ? ['↑ ' + F.m(bt.up), 'Aufstieg'] : null]), mapEl, h('div', { class: 'row end' }, h('button', { class: 'btn', id: 'fu-kb-3d', onclick: () => { s.close(); wf3dZeigen(b, bt); } }, '3D-Karte'), beschr, plan)), { onclose: () => { MapKit.abbauen(map); } });
    try {
      map = MapKit.create(mapEl);
      const layer = MapKit.line(pts, '#1565c0', 5).addTo(map);
      MapKit.dot(pts[0].lat, pts[0].lon, '#2e7d32', 'S').addTo(map); MapKit.dot(pts[pts.length - 1].lat, pts[pts.length - 1].lon, '#c62828', 'Z').addTo(map);
      map.fitBounds(layer.getBounds(), { padding: [24, 24] });
      setTimeout(() => { try { if (map && map.getContainer().isConnected) { map.invalidateSize(); map.fitBounds(layer.getBounds(), { padding: [24, 24] }); } } catch (e) { /* Blatt schon zu */ } }, 300);
    } catch (e) { mapEl.append(h('p', { class: 'muted' }, 'Die Karte lässt sich nicht zeigen.')); }
  },

  /** 2.52.0: Punkt einer Buchtour auf einer Übersichtskarte: gewandert gefüllt grün, offen grauer Umriss (gleich bei „Buchtouren auf der Karte“ eines Buchs und „Alle Buchtouren auf der Karte“). */
  kartenMarker(m, p) {
    return L.circleMarker([p.la, p.lo], p.gewandert ? { radius: 10, weight: 3, color: '#fff', fillColor: '#2e7d32', fillOpacity: 1 } : { radius: 10, weight: 3, color: '#616161', fillColor: '#fff', fillOpacity: 0.9 }).addTo(m);
  },
  kartenLegende() { return h('ul', { class: 'fu-leg', 'aria-label': 'Legende' }, h('li', null, h('span', { class: 'fu-ld on', 'aria-hidden': 'true' }), 'gewandert'), h('li', null, h('span', { class: 'fu-ld off', 'aria-hidden': 'true' }), 'offen')); },
  /** 2.52.0: Fenster „Alle Buchtouren auf der Karte“ (Reiter Entdecken): die Startpunkte der Buchtouren ALLER Bücher wie „Buchtouren auf der Karte“ eines Buchs; ein Tipp auf einen gewanderten Punkt öffnet deine Tour,
      auf einen offenen die Buchtour (mit „Als Planung übernehmen“). st: Stand (Buecher.stand). Gibt das Blatt zurück (null ohne Buchtouren). */
  alleKarte(buecher, st) {
    const punkte = []; let fertig = 0, gesamt = 0, ohne = 0;
    for (const b of buecher || []) { const k = Fuehrer.buchKarte(b, st); fertig += k.fertig; gesamt += k.gesamt; ohne += k.ohne; k.punkte.forEach(p => punkte.push({ b, p })); }
    if (!gesamt) { toast('Noch keine Buchtour. Lege zuerst ein Buch an.'); return null; }
    const mapEl = h('div', { class: 'map fu-map fu-bmap', id: 'fu-amap', role: 'img', 'aria-label': 'Karte aller Buchtouren' });
    let map = null;
    const s = sheet('Alle Buchtouren auf der Karte', h('div', { class: 'fu-kmap', id: 'fu-akarte' },
      h('p', { class: 'fu-kz', id: 'fu-akz' }, fertig + ' von ' + gesamt + ' gewandert · ' + (buecher.length === 1 ? '1 Buch' : buecher.length + ' Bücher')), Buecher.kartenLegende(),
      punkte.length ? mapEl : h('p', { class: 'muted small fu-kleer' }, 'Keine Buchtour mit Position.'),
      ohne ? h('p', { class: 'muted small fu-kohne' }, ohne + ' ohne Position') : null,
      h('div', { class: 'row end' }, h('button', { class: 'btn', id: 'fu-akarte-x', onclick: () => s.close() }, 'Schließen'))), { onclose: () => { MapKit.abbauen(map); } });
    if (punkte.length) requestAnimationFrame(() => {
      if (!mapEl.isConnected) return;
      try {
        map = MapKit.create(mapEl);
        const tm = Object.fromEntries((Tours.cache || []).map(t => [t.id, t])), ll = [], mks = []; mapEl._karte = { map, marker: mks };      // für Tests (Punkte liegen auf Canvas)
        punkte.forEach(({ b, p }) => {
          const mk = Buecher.kartenMarker(map, p);
          mk.on('click', () => {
            const t = p.gewandert ? p.tour.map(id => tm[id]).filter(Boolean).sort((x, y) => (y.start || 0) - (x.start || 0))[0] : null;
            if (t) { s.close(); Nav.go('/tour/' + t.id); } else { const bt = b.touren.find(x => x.id === p.id); if (bt) { s.close(); Buecher.karte(b, bt); } }
          });
          mks.push({ id: p.id, buch: b.id, gewandert: p.gewandert, mk }); ll.push([p.la, p.lo]);
        });
        const fit = () => { if (MapKit.lebt(map)) { map.invalidateSize(); ll.length === 1 ? map.setView(ll[0], 13) : map.fitBounds(ll, { padding: [24, 24] }); } };
        fit(); setTimeout(fit, 300);
      } catch (e) { mapEl.append(h('p', { class: 'muted' }, 'Die Karte lässt sich nicht zeigen.')); }
    });
    return s;
  },

  /* ---------- 2.27.0: Tournamen an den Wanderführer angleichen (Rechnung in js/calc-namen.js) ----------
     Eine gemachte Tour, die genau einer Buchtour folgt, kann deren Titel als Namen bekommen. Immer mit Vorschau und Bestätigung; der alte Name bleibt in der Tour
     (nameAlt) und lässt sich zurückholen. Der Abgleich mit Meine Touren überschreibt den Namen danach nicht (er gilt als von Hand vergeben). */
  /** Namen setzen. eintraege: [{tourId, neu, alt}] – eine Tour, deren Name sich inzwischen geändert hat (alt stimmt nicht mehr), bleibt unberührt. Gibt {geaendert: [Kennungen], ausgelassen} zurück. */
  async namenSetzen(eintraege) {
    const geaendert = []; let aus = 0;
    for (const e of eintraege) {
      const t = await DB.get('tours', e.tourId);
      if (!t || t.status === 'planned' || (e.alt != null && NamenCalc.bereinige(t.name) !== NamenCalc.bereinige(e.alt))) { aus++; continue; }
      if (NamenCalc.anwende(t, e.neu)) { await DB.put('tours', t); geaendert.push(t.id); }
    }
    Tours.invalidate();
    return { geaendert, ausgelassen: aus };
  },
  /** Alte Namen zurückholen (nur wo die Tour noch den übernommenen Buchnamen trägt). ids leer = alle Touren. Gibt die Zahl zurück. */
  async namenZurueck(ids) {
    const alle = await Tours.list(), l = alle.filter(t => (!ids || ids.includes(t.id)) && NamenCalc.kannZurueck(t));
    let n = 0;
    for (const t of l) { const c = await DB.get('tours', t.id); if (c && NamenCalc.zurueck(c)) { await DB.put('tours', c); n++; } }
    Tours.invalidate();
    return n;
  },
  /** Meldung nach dem Umbenennen, mit „Rückgängig“. */
  namenMelde(r, nachher) {
    const n = r.geaendert.length;
    if (!n) { toast('Nichts umbenannt' + (r.ausgelassen ? ': ' + r.ausgelassen + (r.ausgelassen === 1 ? ' Tour hat' : ' Touren haben') + ' jetzt einen anderen Namen' : '')); return; }
    toast((n === 1 ? 'Name gespeichert' : n + ' Touren umbenannt') + (r.ausgelassen ? ' · ' + r.ausgelassen + ' ausgelassen' : ''), 8000, { text: 'Rückgängig', fn: async () => {
      try { const k = await Buecher.namenZurueck(r.geaendert); toast(k === 1 ? 'Name wiederhergestellt' : k + ' Namen wiederhergestellt'); if (nachher) nachher(); }
      catch (e) { toastFehler('Wiederherstellen', e); }
    } });
    if (nachher) nachher();
  },
  /** Vorschau „Alt → Neu“ mit Einzelauswahl. eintraege: [{tourId, alt, neu, buch, start}]; o: {titel, vorgewaehlt (alle angehakt), eine (genau eine wählen), nachher}.
      Nichts passiert ohne „Umbenennen“. */
  namenBlatt(eintraege, o) {
    o = o || {}; const wahl = new Set(o.vorgewaehlt ? eintraege.map((e, i) => i).filter(i => !eintraege[i].teil) : []), cbs = [];      // 2.34.0: nur teilweise gelaufene Touren (Name mit „(gekürzt)“) sind nie vorgewählt
    const sum = h('p', { class: 'muted small', id: 'fu-nm-sum', role: 'status', 'aria-live': 'polite' });
    const go = h('button', { class: 'btn pri', id: 'fu-nm-go', onclick: async () => {
      if (!wahl.size) return;
      go.disabled = true;
      try { const r = await Buecher.namenSetzen([...wahl].sort((a, b) => a - b).map(i => eintraege[i])); s.close(); Buecher.namenMelde(r, o.nachher); }
      catch (e) { go.disabled = false; toastFehler('Umbenennen', e, 6000); }
    } }, 'Umbenennen');
    const zeige = () => {
      cbs.forEach((c, i) => { c.checked = wahl.has(i); });
      sum.textContent = o.eine ? (wahl.size ? 'Gewählt' : 'Noch nichts gewählt') : wahl.size + ' von ' + eintraege.length + ' ausgewählt';
      go.disabled = !wahl.size;
    };
    const zeilen = eintraege.map((e, i) => {
      const cb = h('input', { type: o.eine ? 'radio' : 'checkbox', name: 'fu-nm-w', 'aria-label': 'Tour „' + (e.alt || 'ohne Namen') + '“ in „' + e.neu + '“ umbenennen',
        onchange: () => { if (o.eine) wahl.clear(); if (cb.checked) wahl.add(i); else wahl.delete(i); zeige(); } });
      cbs.push(cb);
      return h('label', { class: 'fu-nrow', 'data-i': i },
        cb, h('span', { class: 'fu-ntx' }, h('small', null, 'Alt: ' + (e.alt || '(ohne Namen)')), h('b', null, 'Neu: ' + e.neu), h('small', null, [e.start ? Buecher.datum(e.start) : null, e.buch, e.teil ? 'nur teilweise – Name mit „' + NamenCalc.GEKUERZT + '“' : null].filter(Boolean).join(' · '))));
    });
    const wahlLeiste = o.eine ? null : h('div', { class: 'row wrap fu-nall' },
      h('button', { class: 'btn sm', id: 'fu-nm-alle', onclick: () => { eintraege.forEach((e, i) => wahl.add(i)); zeige(); } }, 'Alle'),
      h('button', { class: 'btn sm', id: 'fu-nm-keine', onclick: () => { wahl.clear(); zeige(); } }, 'Keine'));
    const box = h('div', { id: 'fu-nm', onkeydown: e => { if (e.key === 'Enter' && e.target && e.target.matches && e.target.matches('input') && !go.disabled) { e.preventDefault(); go.click(); } } },
      h('p', null, o.hinweis || 'Die Touren bekommen den Namen ihrer Buchtour. Der alte Name wird in der Tour gemerkt; du kannst ihn danach wiederherstellen.'),
      wahlLeiste, sum, h('div', { class: 'fu-nlist' }, zeilen),
      h('div', { class: 'row end fu-nbar' }, h('button', { class: 'btn', onclick: () => s.close() }, 'Abbrechen'), go));
    const s = sheet(o.titel || 'Tournamen angleichen', box);
    zeige();
    return s;
  },
  /** Eine Tour: den Namen aus dem Wanderführer übernehmen. treffer: Buecher.fuerTour (höchstens zwei). Zwei Buchtouren: eine wählen. */
  namenEinzeln(t, treffer, nachher) {
    const l = (treffer || []).map(m => ({ tourId: t.id, alt: t.name || '', neu: NamenCalc.vorschlag(m.title, m.teil), titel: NamenCalc.bereinige(m.title), teil: !!m.teil, buch: m.buch, start: t.start || 0 }))
      .filter(e => e.neu && !NamenCalc.gleichName(e.neu, t.name));
    if (!l.length) { toast((treffer || []).length ? 'Der Name stimmt schon mit dem Wanderführer überein' : 'Keine Buchtour gefunden, der diese Tour folgt'); return null; }
    const ok = l.filter(e => e.titel.length <= NamenCalc.MAX);
    if (!ok.length) { toastFehler('Name übernehmen', 'Der Titel ist zu lang (höchstens ' + NamenCalc.MAX + ' Zeichen)'); return null; }
    return Buecher.namenBlatt(ok, { titel: 'Name aus Wanderführer übernehmen', vorgewaehlt: ok.length === 1, eine: ok.length > 1, nachher,
      hinweis: ok.length > 1 ? 'Die Tour folgt zwei Buchtouren. Wähle den Namen; der alte wird in der Tour gemerkt.' : 'Der alte Name wird in der Tour gemerkt; du kannst ihn danach wiederherstellen.' });
  },
  /** Alle übernommenen Namen zurückholen (mit Rückfrage). */
  async namenZurueckFrage(nachher) {
    const n = NamenCalc.zaehleZurueck(await Tours.list()); if (!n) { toast('Keine Namen zum Wiederherstellen'); return; }
    if (!await confirmBox('Alte Namen wiederherstellen?', (n === 1 ? 'Eine Tour bekommt' : n + ' Touren bekommen') + ' den Namen zurück, den sie vor dem Angleichen an den Wanderführer hatte' + (n === 1 ? '' : 'n') + '. Von Hand geänderte Namen bleiben.', 'Wiederherstellen')) return;
    try { const k = await Buecher.namenZurueck(); toast(k === 1 ? 'Name wiederhergestellt' : k + ' Namen wiederhergestellt'); if (nachher) nachher(); }
    catch (e) { toastFehler('Wiederherstellen', e); }
  },
};

/* ---------- Seite „Wanderführer“ ---------- */
Views['/fuehrer'] = async root => {
  const U = Buecher.ui, body = h('div', { class: 'pad fu', id: 'fuehrer' });
  await Buecher.autoMeldung(() => ordnerNeu());
  let gone = false, buecher = await Buecher.liste(), st = await Buecher.stand(buecher), prog = null, tmap = {}, tmSrc = null;
  let olist = await Buecher.ordnerListe(), zuSet = new Set(await Buecher.ordnerZuListe());      // 2.46.0: Ordnerliste (auch leere Ordner) und eingeklappte Ordner
  try { if (await Buecher.coverAbgleich()) { buecher = await Buecher.liste(); } } catch (e) { console.error('Titelbilder', e); }      // 2.63.0: ein Titelbild im Speicher, das am Buch nicht vermerkt ist, wird wieder gezeigt
  let bs = await Buecher.beschrStand(buecher);      // 2.47.0: Beschreibungen (Texte) und Zähler der Bilder, für die Zeile „Beschreibung“, die Suche und die Zeile zur Sicherung
  const mtKonto = await MT.konto();      // 2.15.0: „Aus Meine Touren holen“ nur bei „Mit Meine Touren zusammenarbeiten“ und bestehender Verbindung
  U.tab = Buecher.tabLies();      // 2.52.0: der zuletzt gewählte Reiter (Bücher · Entdecken · Ordner), nur auf diesem Gerät gemerkt
  /* 2.52.0: Kopfzeile = Titel, Suche und Menü (⋯); darunter drei Reiter. Die Seite hat einen Hauptknopf „＋ Buch“ (unten im Reiter Bücher). */
  const suchBtn = h('button', { class: 'ico', id: 'fu-suche', 'aria-label': 'Suchen', 'aria-expanded': 'false', title: 'Suchen', html: Ico.svg('search'), onclick: () => toggleSuche() });
  const menuBtn = h('button', { class: 'ico', id: 'fu-menu', 'aria-label': 'Menü', 'aria-haspopup': 'dialog', title: 'Menü', html: Ico.svg('dots'), onclick: () => kopfMenue() });
  let reiter = null; const panel = h('div', { id: 'fu-panel', role: 'tabpanel' });
  root.append(topbar('Wanderführer', { back: true, actions: [suchBtn, menuBtn] }), body);
  const sum = h('p', { class: 'muted', id: 'fu-sum' }), sync = h('div', { class: 'fu-sync', id: 'fu-sync', role: 'status', 'aria-live': 'polite', hidden: true }), list = h('div', { id: 'fu-list' });
  const ctl = h('div', { id: 'fu-ctl' }), nm = h('div', { id: 'fu-namen' }), dp = h('div', { id: 'fu-doppelt' }), nextBox = h('div', { id: 'fu-next-box' }), ordKopf = h('div', { id: 'fu-ordkopf' });
  let dpTok = 0;
  let np = new Map();      // 2.27.0: Vorschlag „Name angleichen“ je Tour (nur eindeutige Zuordnungen)

  async function reload() { await Buecher.autoMeldung(ordnerNeu); buecher = await Buecher.liste(); st = await Buecher.stand(buecher); olist = await Buecher.ordnerListe(); zuSet = new Set(await Buecher.ordnerZuListe()); bs = await Buecher.beschrStand(buecher); if (gone) return; drawAll(); start(); drawDoppelt(); drawBsz(); }
  /** 2.47.0: nach einer Änderung an Beschreibung oder Bildern nur den Stand neu lesen und die Liste neu zeichnen. */
  async function bsNeu() { bs = await Buecher.beschrStand(buecher); if (gone) return; drawList(); drawBsz(); }
  const bsz = h('p', { class: 'muted small', id: 'fu-bsz', hidden: true });
  function drawBsz() { const t = Buecher.beschrText(bs); bsz.hidden = !t; bsz.textContent = t ? 'Beschreibungen und Bilder: ' + t + ' – sie stehen mit in der Sicherung.' : ''; }
  /** 2.46.0: nach einer Ordner-Aktion nur Bücher und Ordner neu lesen und die Liste neu zeichnen (der Abgleich „gewandert“ bleibt, wie er ist). */
  async function ordnerNeu() { buecher = await Buecher.liste(); olist = await Buecher.ordnerListe(); zuSet = new Set(await Buecher.ordnerZuListe()); if (gone) return; drawAll(); }
  const tourMap = () => { if (Tours.cache && tmSrc !== Tours.cache) { tmSrc = Tours.cache; tmap = Object.fromEntries(tmSrc.map(t => [t.id, t])); } return tmap; };      // folgt dem Tourenspeicher (der sich bei Änderungen erneuert)

  /** 2.52.0: Suchzeile (nur nach Tipp auf das Suche-Symbol oder mit Suchtext) und die Filterzeile Alle · Offen · Gewandert; gilt für die Reiter Bücher und Ordner. */
  const suchOffen = () => U.suchOffen || U.suche !== '';
  function drawCtl() {
    ctl.innerHTML = ''; suchBtn.setAttribute('aria-expanded', String(suchOffen() && !!buecher.length));
    suchBtn.hidden = !buecher.length;
    if (!buecher.length) return;
    const q = h('input', { type: 'search', id: 'fu-q', placeholder: 'Tour oder Buch suchen', 'aria-label': 'Buchtouren suchen', value: U.suche, oninput: e => { U.suche = e.target.value; U.ordnerZu = new Set(); drawList(); } });      // 2.46.0: neue Suche – ein vorübergehend zugeklappter Ordner mit Treffern geht wieder auf
    ctl.append(suchOffen() ? h('div', { class: 'row fu-find' }, q) : null,
      UI.chips([['alle', 'Alle'], ['offen', 'Offen'], ['gewandert', 'Gewandert']].map(([k, tx]) => UI.chip(tx, U.filter === k, () => { U.filter = k; U.ordnerZu = new Set(); drawCtl(); drawList(); }, { id: 'fu-f-' + k }))));
  }
  /** 2.52.0: Suche öffnen/schließen (Schließen löscht den Suchtext). Aus „Entdecken“ führt sie zu „Bücher“. */
  function toggleSuche() {
    if (!buecher.length) return;
    if (suchOffen() && U.tab !== 'entdecken') { U.suchOffen = false; U.suche = ''; U.ordnerZu = new Set(); drawCtl(); drawList(); return; }
    U.suchOffen = true; if (U.tab === 'entdecken') setzeTab('buecher'); else drawCtl();
    const q = document.getElementById('fu-q'); if (q) q.focus();
  }
  /** 2.52.0: Reiter wählen (und merken). */
  function setzeTab(t) {
    U.tab = t; Buecher.tabMerk(t); drawTabs(); zeigeTab();
  }
  function drawTabs() {
    const neu = UI.reiter([['buecher', 'Bücher'], ['entdecken', 'Entdecken']], U.tab, k => { if (k === U.tab) return; setzeTab(k); const b = document.getElementById('fu-tabs-' + k); if (b) b.focus(); }, { id: 'fu-tabs', label: 'Wanderführer', cls: 'drei' });
    if (reiter && reiter.isConnected) reiter.replaceWith(neu); reiter = neu;
  }
  /** 2.52.0: Inhalt des gewählten Reiters aufbauen. */
  function zeigeTab() {
    const t = U.tab; kartenAb();
    panel.setAttribute('aria-labelledby', 'fu-tabs-' + t); panel.dataset.tab = t;
    panel.replaceChildren(...(t === 'entdecken' ? [entdecken()] : [nextBox, nm, dp, sum, ordKopf, ctl, list, addRow, bsz]));
    drawAll(); if (t === 'buecher') drawBsz();
  }
  function drawSum() {
    drawNamen(); drawNext();
    const tot = buecher.length;
    sum.textContent = tot ? tot + (tot === 1 ? ' Buch' : ' Bücher') + ' · ' + st.fertig + ' von ' + st.gesamt + ' Buchtouren gewandert' : '';
    sum.hidden = !tot;
  }
  function drawSync() {
    sync.hidden = prog == null; sync.innerHTML = '';
    if (prog == null) return;
    sync.append(h('span', null, 'Buchtouren werden mit deinen Touren verglichen … ' + Math.round(prog * 100) + ' %'), h('div', { class: 'prog' }, h('i', { style: { width: Math.round(prog * 100) + '%' } })));
  }
  /** 2.27.0: ruhiger Hinweis über der Liste: Touren, die anders heißen als ihre Buchtour (Vorschau erst nach „Tournamen angleichen …“), und übernommene Namen zum Wiederherstellen. */
  function drawNamen() {
    nm.innerHTML = ''; np = new Map();
    if (!buecher.length) return;
    const ts = Object.values(tourMap()), p = NamenCalc.plane(buecher, st, ts), nz = NamenCalc.zaehleZurueck(ts), n = p.eintraege.length, teile = [], acts = [];
    p.eintraege.forEach(e => np.set(e.tourId, e));
    if (n) {
      teile.push(h('p', { id: 'fu-nm-text' }, n + '\u00a0' + (n === 1 ? 'Tour heißt' : 'Touren heißen') + ' anders als ihre Buchtour.'));
      acts.push(h('button', { class: 'btn sm', id: 'fu-nm-open', onclick: () => Buecher.namenBlatt(p.eintraege, { titel: 'Tournamen angleichen', nachher: reload }) }, 'Tournamen angleichen …'));
    }
    if (nz) {
      teile.push(h('p', { id: 'fu-nm-zt' }, nz + '\u00a0' + (nz === 1 ? 'Tour trägt' : 'Touren tragen') + ' einen Namen aus dem Wanderführer.'));
      acts.push(h('button', { class: 'btn sm', id: 'fu-nm-undo', onclick: () => Buecher.namenZurueckFrage(reload) }, 'Alte Namen wiederherstellen …'));
    }
    if (teile.length) nm.append(UI.banner(teile, acts, { id: 'fu-nm-banner' }));
  }
  /** 2.30.0: ruhiger Hinweis, wenn Bücher doppelt scheinen (gleicher Name oder dieselben Buchtouren); rechnet nach dem Aufbau der Seite, nie blockierend. */
  async function drawDoppelt() {
    const mein = ++dpTok; dp.innerHTML = '';
    if (buecher.length < 2) return;
    await sleep(0);
    let r; try { r = await Buecher.doppelte(buecher); } catch (e) { console.error('Doppelte Bücher', e); return; }
    if (gone || mein !== dpTok) return;
    dp.innerHTML = '';
    if (!r.anzahl) return;
    dp.append(UI.banner([h('p', { id: 'fu-dp-text' }, r.anzahl + '\u00a0' + (r.anzahl === 1 ? 'Buch scheint' : 'Bücher scheinen') + ' doppelt vorhanden.')],
      [h('button', { class: 'btn sm', id: 'fu-dp-open', onclick: () => Buecher.zusammenBlatt(r.gruppen, { nachher: reload }) }, 'Bücher zusammenführen …')], { id: 'fu-dp-banner' }));
  }
  /** 2.52.0: Zeile einer Buchtour: Status-Symbol, Name, Zahlen (und eigene Sterne) – rechts bei einer offenen Buchtour EINE Hauptaktion „Planen“, bei jeder das Menü ⋮ mit allen weiteren Aktionen
      (Beschreibung und Bilder, Bewertung und Notiz, Notiz zeigen, Strecke auf der Karte, Name aus Wanderführer übernehmen). Die Notiz selbst steht, wenn geöffnet, unter der Zeile. */
  function row(b, bt) {
    const z = zeile(b, bt), tx = (bs.texte[b.id] || { t: {} }).t[bt.id], n = (bs.bilder[b.id] || {})[bt.id] || 0, q = U.suche.trim(), FT = FuehrerText;
    const trifft = q.length >= 2 && !FT.leer(tx) && FT.treffer(tx.t, q) && !Fuehrer.klein(bt.title).includes(Fuehrer.klein(q));
    /* 2.49.0: eigene Bewertung und Notiz – mit gelaufener Tour (oder eigenem Wanderführer) gelten die der Tour, sonst die eigenen Felder der Buchtour */
    const tour = Buecher.tourFuer(b, bt, st, tourMap()), g = FuehrerMeine.gilt(bt, tour), kopf = z.el.querySelector('.li-t'), ms = Buecher.meineSterne(g.sterne);
    if (kopf && ms) kopf.append(ms);
    const hatNotiz = !!g.notiz.trim(), nw = hatNotiz ? Buecher.meineNotizBox(b, bt, g, 'fu-nw-' + b.id + '-' + bt.id) : null;
    const nTrifft = hatNotiz && q.length >= 2 && FuehrerMeine.notizTrifft(bt, tour, q) && !Fuehrer.klein(bt.title).includes(Fuehrer.klein(q));
    if (kopf && (trifft || nTrifft)) kopf.append(h('small', { class: 'fu-tr' }, trifft ? 'Treffer in der Beschreibung' : 'Treffer in der Notiz'));
    const notizKey = b.id + '\u0001' + bt.id, stand = { text: !FT.leer(tx), bilder: n };
    const menue = () => UI.menu(bt.title, [
      ['book', 'Beschreibung' + (stand.text || stand.bilder ? '' : ' hinzufügen'), () => Buecher.blatt(b, bt, bsNeu), [stand.bilder ? stand.bilder + (stand.bilder === 1 ? ' Bild' : ' Bilder') : null, trifft ? 'Treffer' : null].filter(Boolean).join(' · ') || 'Text und Bilder aus dem Buch oder von dir', 'fu-ta-beschr'],
      ['star', 'Bewertung und Notiz bearbeiten …', () => Buecher.meineBlatt(b, bt, tour, meineNeu), g.sterne ? g.sterne + ' von 5 Sternen' : null, 'fu-ta-meine'],
      hatNotiz ? ['note', nw.hidden ? 'Notiz zeigen' : 'Notiz ausblenden', () => { const auf = nw.hidden; nw.hidden = !auf; if (auf) U.nopen.add(notizKey); else U.nopen.delete(notizKey); }, nTrifft ? 'Treffer' : null, 'fu-ta-notiz'] : null,
      ['map', 'Strecke auf der Karte', () => Buecher.karte(b, bt), 'Mit „Als Planung übernehmen“', 'fu-ta-karte'],
      ['map', '3D-Karte', () => wf3dZeigen(b, bt), 'Strecke im Gelände ansehen', 'fu-ta-3d'],
      z.e ? ['pencil', 'Name aus Wanderführer übernehmen', () => Buecher.namenBlatt([z.e], { titel: 'Name aus Wanderführer übernehmen', vorgewaehlt: !z.e.teil, nachher: reload, hinweis: 'Der alte Name wird in der Tour gemerkt; du kannst ihn danach wiederherstellen.' }), 'Die Tour bekommt den Namen der Buchtour', 'fu-ta-name'] : null]);
    const mb = h('button', { class: 'ico fu-tm', 'data-a': 'tmenu', 'aria-haspopup': 'dialog', 'aria-label': 'Aktionen für „' + bt.title + '“', title: 'Aktionen', html: Ico.svg('dots'), onclick: menue });
    const pl = z.offen ? h('button', { class: 'btn sm fu-pl', 'data-a': 'planen', 'aria-label': 'Planen: „' + bt.title + '“ als Planung übernehmen', onclick: async () => { pl.disabled = true; if (!await Buecher.planen(b, bt)) pl.disabled = false; } }, 'Planen') : null;
    return h('div', { class: 'fu-trow', 'data-b': bt.id }, h('div', { class: 'fu-tr1' }, z.el, pl, mb), nw);
  }
  /** 2.49.0: nach einer Änderung an Bewertung oder Notiz (auch der Tour) Bücher, Stand und Tourenspeicher neu lesen und die Liste neu zeichnen. */
  async function meineNeu() { buecher = await Buecher.liste(); await Tours.list(); st = await Buecher.stand(buecher); if (gone) return; drawSum(); drawList(); }
  /** 2.49.0: Link in der Einkehr-Liste: Suche und Filter zurücksetzen, Buch (und seinen Ordner) aufklappen, die Buchtour zeigen und ihre Beschreibung öffnen. */
  async function zeigeBuchtour(bid, tid) {
    const b = buecher.find(x => x.id === bid), bt = b && b.touren.find(x => x.id === tid); if (!bt) return;
    if (U.tab !== 'buecher') setzeTab('buecher');      // 2.52.0: aus Vorschläge/Einkehr (Reiter Entdecken) zeigt die Seite die Buchtour im Reiter Bücher
    U.suche = ''; U.filter = 'alle'; U.ordnerZu = new Set(); U.offen.add(bid); zuSet.delete(FuehrerOrdner.zuSchluessel(b.ordner || null));      // der Ordner geht nur in dieser Ansicht auf (gespeichert wird nichts)
    drawCtl(); drawList();
    const el = list.querySelector('.fu-book[data-id="' + bid + '"] .fu-trow[data-b="' + tid + '"]'); if (el) { try { el.scrollIntoView({ block: 'center' }); } catch (e) { /* egal */ } }
    Buecher.blatt(b, bt, bsNeu);
  }
  function zeile(b, bt) {
    const tm = tourMap(), hit = ((st.buecher[b.id] || { touren: {} }).touren[bt.id] || []).map(id => tm[id]).filter(Boolean).sort((x, y) => (y.start || 0) - (x.start || 0));
    if (hit.length) {
      const t = hit[0], e = np.get(t.id);
      const a = h('a', { class: 'li fu-t done', href: '#/tour/' + t.id, 'data-bt': bt.id },
        h('span', { class: 'li-i fu-ok', html: Ico.svg('check', 22) }),
        h('span', { class: 'li-t' }, h('b', null, bt.title), h('small', null, 'gewandert am ' + Buecher.datum(t.start) + ' · ' + Buecher.zahlen(bt) + (hit.length > 1 ? ' · +' + (hit.length - 1) + ' weitere' : ''))));
      if (!e || e.btId !== bt.id || e.buchId !== b.id) return { el: a };      // 2.27.0: heißt die Tour anders (und folgt nur dieser Buchtour), steht im Menü der Zeile „Name aus Wanderführer übernehmen“
      return { el: a, e };
    }
    return { offen: true, el: h('button', { class: 'li fu-t open', 'data-bt': bt.id, onclick: () => Buecher.karte(b, bt) },
      h('span', { class: 'li-i' }, h('span', { class: 'fu-circ', 'aria-hidden': 'true' })),
      h('span', { class: 'li-t' }, h('b', null, bt.title), h('small', null, 'offen · ' + Buecher.zahlen(bt)))) };
  }
  const karten = new Map();      // 2.38.0: Buch-Id → Karte (nur offene Bücher mit eingeschalteter Karte); wird bei jedem Neuzeichnen abgebaut und neu aufgebaut
  function kartenAb() { karten.forEach(m => MapKit.abbauen(m)); karten.clear(); }
  /** 2.38.0: Karte „gewandert/offen“ eines Buchs: Zähler, Legende, Hinweis „n ohne Position“, Punkte antippbar (gewandert: Tour, offen: Buchtour). */
  function buchKarte(b) {
    const k = Fuehrer.buchKarte(b, st), mapEl = h('div', { class: 'map fu-map fu-bmap', 'data-b': b.id, role: 'img', 'aria-label': 'Karte der Buchtouren von „' + b.name + '“' });
    const box = h('div', { class: 'fu-kmap', 'data-b': b.id },
      h('p', { class: 'fu-kz' }, k.fertig + ' von ' + k.gesamt + ' gewandert'),
      Buecher.kartenLegende(),
      k.punkte.length ? mapEl : h('p', { class: 'muted small fu-kleer' }, 'Keine Buchtour mit Position.'),
      k.ohne ? h('p', { class: 'muted small fu-kohne' }, k.ohne + ' ohne Position') : null);
    if (k.punkte.length) requestAnimationFrame(() => {
      if (gone || !mapEl.isConnected) return;
      try {
        const m = MapKit.create(mapEl); karten.set(b.id, m);
        const tm = tourMap(), ll = [], mks = []; mapEl._karte = { map: m, marker: mks };      // mapEl._karte: für Tests (Punkte liegen auf Canvas)
        k.punkte.forEach(p => {
          const mk = Buecher.kartenMarker(m, p);
          mk.on('click', () => {
            const t = p.gewandert ? p.tour.map(id => tm[id]).filter(Boolean).sort((x, y) => (y.start || 0) - (x.start || 0))[0] : null;
            if (t) Nav.go('/tour/' + t.id); else { const bt = b.touren.find(x => x.id === p.id); if (bt) Buecher.karte(b, bt); }
          });
          mks.push({ id: p.id, gewandert: p.gewandert, mk }); ll.push([p.la, p.lo]);
        });
        const fit = () => { if (MapKit.lebt(m)) { m.invalidateSize(); ll.length === 1 ? m.setView(ll[0], 13) : m.fitBounds(ll, { padding: [24, 24] }); } };
        fit(); setTimeout(fit, 300);
      } catch (e) { mapEl.append(h('p', { class: 'muted' }, 'Die Karte lässt sich nicht zeigen.')); }
    });
    return box;
  }
  function drawList() {
    kartenAb(); list.innerHTML = '';
    addRow.hidden = !buecher.length;      // 2.58.2: ohne Buch steht „Buch anlegen“ schon im Leerzustand – nicht zweimal derselbe gelbe Knopf
    if (U.tab === 'entdecken') return;
    if (!buecher.length) { list.append(UI.empty({ icon: 'book', title: 'Noch kein Wanderführer', text: 'Lege ein Buch an und wähle die GPX-Dateien dazu (bei Rother im Download-Bereich zum Buch). Danach siehst du, welche Touren aus dem Buch du schon gewandert bist.',
      actions: [h('button', { class: 'btn pri', id: 'fu-add2', onclick: () => Buecher.anlegen(null, reload) }, 'Buch anlegen'), h('button', { class: 'btn', id: 'fu-eigen2', 'aria-haspopup': 'dialog', onclick: () => Buecher.eigenAnlegen(reload) }, 'Eigenen Wanderführer anlegen …')] })); return; }
    const sq = U.suche.trim(), FT = FuehrerText, bmap = new Map(buecher.map(b => [b.id, b])), tm = tourMap();      // 2.47.0: die Suche findet auch Beschreibungstexte (Buchtouren und Bücher)
    const v = Fuehrer.ansicht(buecher, st, { filter: U.filter, suche: U.suche, sort: U.sort,
      textTrifft: (bid, tid) => { const r = bs.texte[bid] && bs.texte[bid].t[tid]; if (r && FT.treffer(r.t, sq)) return true; if (sq.length < 2) return false; const b = bmap.get(bid), bt = b && b.touren.find(x => x.id === tid); return !!bt && FuehrerMeine.notizTrifft(bt, Buecher.tourFuer(b, bt, st, tm), sq); },      // 2.49.0: auch die Notiz
      buchTrifft: bid => { const r = bs.texte[bid] && bs.texte[bid].b; return !!r && FT.treffer(r.t, sq); } }), suche = U.suche.trim() !== '', ordnerAlle = FuehrerOrdner.alle(olist, buecher);
    if (!v.length && buecher.length) list.append(h('p', { class: 'muted', id: 'fu-leer' }, suche ? 'Nichts gefunden.' : U.filter === 'offen' ? 'Alles gewandert: Es ist keine Buchtour mehr offen.' : 'Noch keine Buchtour gewandert.'));
    const buchSektion = ({ buch: b, touren, gesamt, fertig }, mitOrdner) => {
      const open = suche || U.offen.has(b.id), cov = h('span', { class: 'fu-cov', html: Ico.svg('book', 22), 'aria-hidden': 'true' });
      if (b.cover) Buecher.cover(b.id).then(d => { if (d && cov.isConnected) { cov.innerHTML = ''; cov.append(h('img', { src: d, alt: '' })); } }).catch(() => {});
      /* 2.52.0: schmale Zeile (eingeklappt, wenn nichts anderes gewählt ist): kleines Titelbild, Name, „x von y“, Prozent, Pfeil */
      const head = h('button', { class: 'fu-head', 'aria-expanded': open ? 'true' : 'false', 'aria-controls': 'fu-b-' + b.id, 'data-book': b.id, onclick: () => { if (U.offen.has(b.id)) U.offen.delete(b.id); else U.offen.add(b.id); drawList(); } },
        cov, h('span', { class: 'fu-tx' }, h('span', { class: 'fu-name' }, b.name), h('span', { class: 'fu-sub' }, fertig + ' von ' + gesamt + ' gewandert' + (Fuehrer.gesperrt(b) ? ' · nur privat' : '') + (mitOrdner && b.ordner ? ' · Ordner „' + b.ordner + '“' : ''))),
        h('span', { class: 'fu-r fu-pz' }, Fuehrer.prozent(fertig, gesamt) + '\u00a0%'), h('span', { class: 'fu-chev', 'aria-hidden': 'true' }));
      const sec = h('section', { class: 'fu-book' + (open ? ' open' : ''), 'data-id': b.id }, head);
      if (open) {
        sec.append(h('div', { class: 'fu-body', id: 'fu-b-' + b.id },
          h('div', { class: 'fu-acts' },
            h('button', { class: 'btn sm', 'data-a': 'manage', 'aria-haspopup': 'dialog', onclick: () => verwalten(b) }, 'Aktionen …'),
            h('button', { class: 'btn sm', 'data-a': 'map', 'aria-expanded': U.karte.has(b.id) ? 'true' : 'false', onclick: () => { if (U.karte.has(b.id)) U.karte.delete(b.id); else U.karte.add(b.id); drawList(); } }, 'Buchtouren auf der Karte')),
          b.auswahl ? h('p', { class: 'muted small fu-auswahl', 'data-b': b.id }, Buecher.eigenAuswahlText(b)) : null,
          U.karte.has(b.id) ? buchKarte(b) : null,
          UI.list(touren.map(bt => row(b, bt)))));
      }
      return sec;
    };
    if (!ordnerAlle.length) { v.forEach(e => list.append(buchSektion(e, false))); return; }      // 2.63.0: ohne Ordner bleibt die Liste flach, mit Ordnern zeigt der Reiter Bücher sie gruppiert (bis 2.62 nur im Reiter Ordner)
    /* 2.46.0: Ordner wie in Meine Touren – Ordner alphabetisch (auch leere), danach „Ohne Ordner“. Bei Suche oder Filter nur Ordner mit Treffern, und die bleiben offen (nichts Gefundenes steckt in einem zugeklappten Ordner);
       ein Zuklappen dort gilt nur, solange Suche und Filter gleich bleiben, und wird nicht gemerkt. */
    const gefiltert = suche || U.filter !== 'alle', alleGr = FuehrerOrdner.gruppen(ordnerAlle, buecher.map(b => ({ buch: b })));
    FuehrerOrdner.gruppen(ordnerAlle, v).forEach((g, i) => {
      const n = alleGr[i].eintraege.length, treffer = g.eintraege.length;
      if (gefiltert && !treffer) return;
      if (g.name === null && !treffer) return;
      const k = FuehrerOrdner.zuSchluessel(g.name), label = g.name === null ? FuehrerOrdner.OHNE : g.name, z = FuehrerOrdner.zaehler(n, treffer, suche), id = 'fu-oc-' + (i + 1);
      const zu = () => (gefiltert ? U.ordnerZu.has(k) : zuSet.has(k));
      const sec = h('div', { class: 'fu-ordner', 'data-ordner': g.name || '' }), inhalt = h('div', { class: 'fu-oc', id });
      const zeige = () => { const auf = !zu(); kb.setAttribute('aria-expanded', String(auf)); inhalt.hidden = !auf; sec.classList.toggle('zu', !auf); };
      const kb = h('button', { class: 'fu-ot', 'data-a': 'toggle', 'aria-controls': id, onclick: async () => {
        const set = gefiltert ? U.ordnerZu : zuSet;
        if (set.has(k)) set.delete(k); else set.add(k);
        zeige();
        if (!gefiltert) { try { await DB.kvSet('guideFolderZu', [...zuSet]); } catch (e) { /* Zustand geht nur verloren */ } }
      } }, h('span', { class: 'fu-pfeil', 'aria-hidden': 'true', html: Ico.svg('next', 18) }), h('span', { 'aria-hidden': 'true', html: Ico.svg('folder', 20) }), h('b', null, label), h('span', { class: 'fu-anz muted' }, suche ? z.text : String(z.zahl)));
      kb.setAttribute('aria-label', label + ', ' + z.text);
      sec.append(h('div', { class: 'fu-oh' }, kb,
        g.name ? h('button', { class: 'ico', 'data-a': 'ren-ordner', 'aria-label': 'Ordner „' + g.name + '“ umbenennen', title: 'Umbenennen', html: Ico.svg('pencil'), onclick: async () => { if (await Buecher.ordnerUmbenennen(g.name)) ordnerNeu(); } }) : null,
        g.name ? h('button', { class: 'ico', 'data-a': 'del-ordner', 'aria-label': 'Ordner „' + g.name + '“ löschen', title: 'Löschen', html: Ico.svg('trash'), onclick: async () => { if (await Buecher.ordnerLoeschen(g.name)) ordnerNeu(); } }) : null), inhalt);
      if (!n) inhalt.append(h('p', { class: 'muted small fu-oleer' }, 'Leer. Lege Bücher hierher mit „Aktionen … → In Ordner verschieben …“.'));
      g.eintraege.forEach(e => inhalt.append(buchSektion(e, false)));
      zeige(); list.append(sec);
    });
  }
  function verwalten(b) {
    UI.menu(b.name, [
      ['pencil', 'Umbenennen …', async () => { const n = await askText('Name des Buchs', 'Name', b.name, 'Speichern'); if (n && n.trim()) { await Buecher.umbenenne(b.id, n.trim()); await reload(); } }, null, 'fu-m-ren'],
      ['folder', 'In Ordner verschieben …', async () => { if (await Buecher.ordnerWaehle(b)) ordnerNeu(); }, 'Ordner sind wie in Meine Touren; ein Buch liegt in höchstens einem Ordner.', 'fu-m-ordner'],
      b.ordner ? ['close', 'Aus Ordner entfernen', async () => { if (await Buecher.ordnerVerschiebe([b.id], null)) ordnerNeu(); }, null, 'fu-m-unordner'] : null,
      ['book', 'Beschreibung des Buchs …', () => Buecher.buchBlatt(b, bsNeu), 'Ein Text zum ganzen Buch, zum Beispiel die Übersicht. Die Beschreibungen der Buchtouren stehen bei den Buchtouren.', 'fu-m-beschr'],
      ['photo', b.cover ? 'Titelbild ändern …' : 'Titelbild wählen …', () => Buecher.waehleCover(b, reload), 'Du wählst das Bild selbst aus deiner Galerie oder aus einer Datei.', 'fu-m-cov'],
      ['plus', 'GPX-Dateien hinzufügen …', () => Buecher.anlegen(b.id, reload), null, 'fu-m-add'],
      Fuehrer.gesperrt(b) ? null : ['close', 'Nicht weitergeben …', async () => {
        if (await confirmBox('„' + b.name + '“ nicht weitergeben?', 'Das Buch kommt nie in die Wanderführer-Datei, und sein Buchtext nie in ein PDF. Ansehen, Planen und Sicherungen bleiben. Das lässt sich nicht zurücknehmen.', 'Dauerhaft sperren') && await Buecher.sperre(b.id)) { toast('Buch gesperrt'); await reload(); }
      }, 'Für Bücher, die du nicht weitergeben darfst', 'fu-m-sperre'],
      b.auswahl ? ['spark', 'Neue Touren hinzufügen …', () => Buecher.eigenNeuBlatt(b, reload), 'Touren, die seit dem Anlegen zur Auswahl passen', 'fu-m-neu'] : null,      // 2.48.0: nur Bücher mit Auswahl (Eigener Wanderführer); bis 2.51 ein Knopf im Buch
      buecher.length > 1 ? ['swap', 'Mit anderem Buch zusammenführen …', () => Buecher.zusammenWahl(b, reload), 'Das Buch geht in einem anderen auf; doppelte Buchtouren fallen weg.', 'fu-m-merge'] : null,
      ['trash', 'Buch löschen …', async () => {      // 2.20.0: ehrlich „löschen“ – das Buch ist danach weg (bis 2.19 „Buch entfernen“)
        if (await confirmBox('Buch „' + b.name + '“ löschen?', 'Das Buch mit ' + b.touren.length + (b.touren.length === 1 ? ' Buchtour' : ' Buchtouren') + ' wird von diesem Handy gelöscht. Deine Touren bleiben unverändert. Zurückholen lässt es sich aus einer Sicherung oder einer exportierten Wanderführer-Datei.', 'Löschen')) { await Buecher.entferne(b.id); toast('Buch gelöscht'); await reload(); }
      }, null, 'fu-m-del']]);
  }
  function drawAll() { drawCtl(); drawOrdKopf(); drawSum(); drawList(); }
  /** 2.63.0: Zeile über der Liste mit „Neuer Ordner …“ und „Nach Region ordnen …“ (kleine Knöpfe, nie gelb) – sobald es einen Ordner oder mindestens drei Bücher gibt; sonst nur im Menü ⋯. */
  function drawOrdKopf() {
    ordKopf.innerHTML = ''; if (!FuehrerOrdner.alle(olist, buecher).length && buecher.length < 3) return;
    ordKopf.append(h('div', { class: 'row wrap fu-obar' },
      h('button', { class: 'btn sm', id: 'fu-ordner-neu', 'aria-haspopup': 'dialog', html: Ico.svg('plus', 16) + '<span>Neuer Ordner …</span>', onclick: async () => { if (await Buecher.ordnerAnlegen()) ordnerNeu(); } }),
      h('button', { class: 'btn sm', id: 'fu-region', 'aria-haspopup': 'dialog', html: '<span>Nach Region ordnen …</span>', onclick: () => Buecher.regionBlatt({ nachher: ordnerNeu }) })));
  }
  /** 2.52.0: Karte „Als Nächstes“ (Reiter Bücher, ganz oben): die beste offene Buchtour nach der Rechnung der Vorschläge (Entfernung vom Ausgangsort, eigene Sterne, Jahreszeit; ohne Ziehung), ohne schon geplante.
      Zeigt Name, Buch, Strecke, Aufstieg und – mit Ausgangsort – die Entfernung; Hauptaktion „Planen“. Nur Berechnung und Anzeige. */
  function drawNext() {
    nextBox.innerHTML = ''; nextBox.hidden = true;
    if (!buecher.length) return;
    const tm = tourMap(), plan = new Set(Object.values(tm).filter(t => t.status === 'planned' && /^fuehrer:/.test(t.srcId || '')).map(t => t.srcId)), ausser = [];
    for (const b of buecher) for (const bt of b.touren) if (plan.has('fuehrer:' + b.id + ':' + bt.id)) ausser.push(b.id + '|' + bt.id);
    let r = null; try { r = FuehrerVorschlag.naechste({ buecher, texte: bs.texte, bilder: bs.bilder, stand: st, tm, ort: Buecher.vsStart().ort, km: 0, sport: '', monat: new Date().getMonth() + 1, ausser }); } catch (e) { console.error('Als Nächstes', e); }
    if (!r) return;
    const t = r.tour, b = buecher.find(x => x.id === t.buchId), bt = b && b.touren.find(x => x.id === t.tid); if (!bt) return;
    const meta = [t.km != null ? F.km(t.km * 1000) : null, t.up != null ? '↑ ' + F.m(t.up) : null, t.d != null ? F.km(t.d * 1000) + ' entfernt' : null].filter(Boolean).map(x => x.replace(/ /g, '\u00a0')).join(' · ');
    const pl = h('button', { class: 'btn pri fu-nx-go', id: 'fu-next-plan', 'data-a': 'planen', 'aria-label': 'Planen: „' + t.title + '“ als Planung übernehmen', onclick: async () => { pl.disabled = true; if (!await Buecher.planen(b, bt)) pl.disabled = false; } }, 'Planen');
    nextBox.append(h('section', { class: 'fu-next', id: 'fu-next', 'aria-labelledby': 'fu-next-k', 'data-b': t.buchId, 'data-bt': t.tid },
      h('span', { class: 'fu-nx-k', id: 'fu-next-k' }, 'Als Nächstes'),
      h('button', { class: 'fu-nx-t', id: 'fu-next-open', 'aria-haspopup': 'dialog', onclick: () => Buecher.karte(b, bt) }, h('b', { translate: 'no' }, t.title), h('small', { class: 'muted', translate: 'no' }, t.book || '(ohne Buch)')),
      h('div', { class: 'fu-nx-f' }, h('span', { class: 'fu-nx-z', id: 'fu-next-meta' }, meta), pl)));
    nextBox.hidden = false;
  }
  const addRow = h('div', { class: 'fu-addrow' }, h('button', { class: 'btn', id: 'fu-add', 'aria-haspopup': 'dialog', html: Ico.svg('plus') + '<span>Buch</span>', onclick: () => Buecher.anlegen(null, reload) }));
  /** 2.52.0: Reiter Entdecken: vier große Zeilen – Vorschläge, Einkehr und Rast, Eigener Wanderführer, Alle Buchtouren auf der Karte; jede öffnet die bisherige Ansicht. */
  function entdecken() {
    const z = (icon, title, sub, id, fn, dialog) => { const r = UI.row({ icon, title, sub, id, onclick: fn, trail: h('span', { 'aria-hidden': 'true', html: Ico.svg('next', 20) }) }); if (dialog) r.setAttribute('aria-haspopup', 'dialog'); return r; };
    return h('div', { id: 'fu-ent' }, h('p', { class: 'muted small fu-ent-t' }, 'Ideen und Übersichten aus deinen Büchern und Touren.'),
      UI.list([
        z('wuerfel', 'Vorschläge', 'Drei Buchtouren, die du noch nicht gewandert bist', 'fu-vorschlag', () => Buecher.vorschlagBlatt({ zeige: zeigeBuchtour }), true),      // 2.50.0
        z('einkehr', 'Einkehr und Rast', 'Alle Einkehr-Hinweise aus deinen Büchern', 'fu-einkehr', () => Buecher.einkehrBlatt({ zeige: zeigeBuchtour }), true),      // 2.49.0
        z('book', 'Eigener Wanderführer', 'Ein Buch aus deinen am besten bewerteten Touren', 'fu-eigen', () => Buecher.eigenAnlegen(async () => { await reload(); setzeTab('buecher'); }), true),      // 2.48.0
        z('map', 'Alle Buchtouren auf der Karte', 'Gewanderte und offene Buchtouren aller Bücher', 'fu-allkarte', () => Buecher.alleKarte(buecher, st), true)], { cls: 'fu-ent' }));
  }
  /** 2.52.0: Menü ⋯ in der Kopfzeile: alles, was nicht die tägliche Hauptaktion ist – Ordner, Reihenfolge, Übertragen als Datei. */
  async function kopfMenue() {
    const auto = buecher.length ? await Buecher.regionAuto() : null;
    UI.menu('Wanderführer', [
      ['folder', 'Neuer Ordner …', async () => { if (await Buecher.ordnerAnlegen()) ordnerNeu(); }, 'Ordner sammeln Bücher', 'fu-mm-ordner'],
      buecher.length ? ['spark', 'Nach Region ordnen …', () => Buecher.regionBlatt({ nachher: ordnerNeu }), 'Legt Ordner an und sortiert Bücher ohne Ordner ein', 'fu-mm-region'] : null,
      auto ? ['close', 'Ordnung nach Region zurücknehmen …', async () => { if (await confirmBox('Ordnung nach Region zurücknehmen?', 'Die ' + anz(Object.keys(auto.ids).length, 'Buch', 'Bücher') + ', die zuletzt einsortiert wurden, kommen zurück nach „Ohne Ordner“, soweit du sie nicht inzwischen selbst verschoben hast. Dabei angelegte leere Ordner verschwinden. Bücher werden nie gelöscht.', 'Zurücknehmen')) { try { const n = await Buecher.regionZurueck(); toast(anz(n, 'Buch', 'Bücher') + ' zurückgelegt'); } catch (e) { toastFehler('Zurücknehmen', e, 6000); } ordnerNeu(); } }, 'Nur was die letzte Ordnung gesetzt hat', 'fu-mm-regionweg'] : null,
      ['list', 'Reihenfolge …', () => sortMenue(), U.sort === 'laenge' ? 'Jetzt: Nach Strecke' : 'Jetzt: Buchreihenfolge', 'fu-mm-sort'],
      ['file', 'Wanderführer exportieren …', () => Buecher.exportBlatt(), 'Bücher als Datei sichern oder übertragen', 'fu-mm-export'],
      ['file', 'Wanderführer importieren …', () => Buecher.importieren(reload), 'Vorhandenes bleibt unverändert', 'fu-mm-import'],
      mtKonto ? ['cloud', 'Aus Meine Touren holen …', () => Buecher.ausMt(reload), null, 'fu-mm-mt'] : null]);
  }
  /** 2.52.0: Reihenfolge der Buchtouren im Buch (bis 2.51 ein Umschalter unter der Suche). */
  function sortMenue() {
    UI.menu('Reihenfolge der Buchtouren', [['check', 'Buchreihenfolge', () => { U.sort = 'buch'; drawList(); }, U.sort === 'buch' ? 'Gewählt' : 'Wie im Buch', 'fu-sort-buch'],
      ['check', 'Nach Strecke', () => { U.sort = 'laenge'; drawList(); }, U.sort === 'laenge' ? 'Gewählt' : 'Kürzeste zuerst', 'fu-sort-laenge']]);
  }
  let letzte = 0;
  const hoerer = {
    fortschritt: a => { if (gone) return; prog = a; drawSync(); },
    teil: s => { if (gone || Date.now() - letzte < 900) return; letzte = Date.now(); st = s; drawSum(); drawList(); },
    ende: s => { if (gone) return; prog = null; st = s; drawSync(); drawSum(); drawList(); },
  };
  function start() {
    if (!buecher.length) { prog = null; drawSync(); return; }
    if (st.fehlendePaare) { prog = 0; drawSync(); } else prog = null;
    Buecher.sync(hoerer).catch(e => { console.error('Wanderführer-Abgleich', e); if (!gone) { prog = null; drawSync(); toastFehler('Vergleich mit deinen Touren', e, 5000); } });
  }
  drawTabs(); body.append(reiter, sync, panel);
  zeigeTab(); start(); drawDoppelt(); drawBsz();
  return () => { gone = true; kartenAb(); Buecher._hoerer.delete(hoerer); };
};

/* ---------- Startseite: eine ruhige Zeile ---------- */
Home.add('fuehrer', 45, async () => {
  const buecher = await Buecher.liste(); if (!buecher.length) return null;
  const st = await Buecher.stand(buecher), nB = buecher.length;
  const titel = s => 'Wanderführer: ' + s.fertig + ' von ' + s.gesamt + ' gewandert';
  const t = h('b', null, titel(st)), row = h('a', { class: 'li', href: '#/fuehrer', id: 'fuehrer-home-row' }, h('span', { class: 'li-i', html: Ico.svg('book', 22) }), h('span', { class: 'li-t' }, t, h('small', null, nB + (nB === 1 ? ' Buch' : ' Bücher'))));
  const sec = h('section', { class: 'sec', id: 'fuehrer-home' }, UI.list([row]));
  if (st.fehlendePaare) Buecher.sync({ ende: s => { if (t.isConnected) t.textContent = titel(s); } }).catch(() => {});      // fehlt noch etwas, rechnet es im Hintergrund; die Zeile aktualisiert sich selbst
  return sec;
}, { label: 'Wanderführer', sub: 'Wie viele Buchtouren aus deinen Büchern du schon gewandert bist (nur mit mindestens einem Buch)', def: true });
