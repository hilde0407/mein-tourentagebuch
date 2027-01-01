'use strict';
/* Datensicherung (.mtl): speichern, einspielen, und merken, wann zuletzt gesichert wurde (für den ruhigen Hinweis auf der Startseite).
   Eine Sicherung enthält Touren, Spuren, Foto-Einträge und die Merkliste (kv) ohne Zugangsdaten und ohne Zwischenspeicher.
   Beim Einspielen kommen auch die eigenen Angaben zurück: Ziele, Notizen und Links der Planung, Einstellungen (Geburtsjahr, Startseite …), Namen von Reisen.
   2.4.0: auch die Wanderführer (Bücher, Buchstrecken, Titelbilder; kv „guides“, „guidepts:…“, „guidecover:…“) – ohne den Zwischenspeicher des Abgleichs („guideMatch“).
   2.19.0: Statistik-Gruppen („statGruppen“) und Favoriten-Sportarten („favAkt“) stehen in den Einstellungen; ältere App-Versionen übergehen die unbekannten Schlüssel.
   2.47.0: auch die Beschreibungen und Bilder der Buchtouren und der Buchtext (kv „guidetext:…“ und „guideimg:…“; ohne den Zähler „guideimgIdx“). Beim Einspielen füllen sie nur Leeres (ein vorhandener Text und vorhandene Bilder bleiben);
   die Bilder sind klein (≈ 600 px, ≈ 60 KB, höchstens 40 Mio. Zeichen im Gerät), damit die Sicherung nicht unhandlich wird.
   2.49.0: eigene Bewertung und Notiz je Buchtour (Felder `ms` und `mn` in der Bücherliste „guides“; beim Wiederherstellen nur Leeres füllen).
   2.48.0: Eigener Wanderführer – die Auswahl (Feld `auswahl`) und die Verknüpfung (`tour`) stehen in der Bücherliste „guides“; dazu kv „guidefoto:…“ (woher ein Bild stammt, kommt nur zurück, wenn es noch keine gibt).
   Ältere Sicherungen ohne diese Angaben laden unverändert. */
const Backup = {
  /** Nicht in die Sicherung: Zugangsdaten (auch die Sitzung bei „Meine Touren“, kv „mt“) und Zwischenspeicher. */
  SKIP: ['komoot', 'strava', 'zepp', 'mt', 'smb', 'webdav', 'heroMap', 'tilebg', 'lastBackup', 'backupSnooze', 'calcVer', 'calcNote', 'posVer', 'skiVer', 'skitag', 'abgleich', 'guideMatch', 'mtOffen', 'recRoute', 'autoBackupDay', 'dupBasis', 'dupSpaeter', 'importSkip', 'folderZu', 'guideFolderZu', 'guideFolderAuto', 'guideimgIdx', 'mtFotoAuto', 'mtAbgleichLog'],
  /** 2.57.0: Zwischenspeicher mit Vorsilbe (Pistennamen je Tour aus OpenStreetMap, „skiosm:<id>“): nicht in die Sicherung, die App lädt sie bei Bedarf neu. */
  SKIP_PREFIX: ['skiosm:'],
  /** Diese Einträge werden beim Einspielen zurückgeholt, wenn es sie auf dem Gerät noch nicht gibt (Planung und Notizen einer Tour: die Sicherung gilt). */
  RESTORE_KEYS: ['goals', 'goals2', 'comments', 'places', 'tripHidden', 'tripNames', 'tripPeriod', 'tripRegion', 'tripSet', 'dupIgnore'],
  RESTORE_PREFIX: ['plan:', 'pn:'],
  /** Einstellungen, die zum Gerät gehören und beim Einspielen nie übernommen werden: automatische Sicherung (braucht den Ordner dieses Geräts, 2.10.0)
      und die Entscheidung „Mit Meine Touren zusammenarbeiten“ (2.15.0: ein frisches Gerät fragt selbst; eine eigene Entscheidung bleibt). */
  GERAET: ['backupAuto', 'mtAktiv', 'mtWahl', 'mtFotoAuto', 'mtFotoAutoOk', 'flugStufe', 'flugVideo', 'gsTempo', 'gsKamera', 'gsStil'],      // 2.51.0: Tempo, Kamera und Karte der Flug-Seite gehören zum Handy; 2.16.0: flugStufe hängt vom Handy ab; 2.17.0: flugVideo (Auflösung je nach Kodierer) ebenso

  /** 2.76.1: Der Schlüssel des Kartenanbieters ist ein Zugang und kommt nicht in die Sicherung – auch nicht, wenn er direkt in der Kachel-Adresse steht. */
  ohneSchluessel(e) {
    if (!e || e.k !== 'settings' || !e.v) return e;
    const v = Object.assign({}, e.v);
    delete v.tileKey;
    if (typeof v.tileUrl === 'string') v.tileUrl = v.tileUrl.replace(/([?&](?:api_?key|key|access_token|token)=)[^&#]+/gi, '$1{key}');
    return { k: e.k, v };
  },
  /** Inhalt der Sicherung (reines Objekt, noch nicht gepackt). */
  async collect() {
    return { app: 'tourentagebuch', v: 1, date: Date.now(), tours: await DB.all('tours'), tracks: await DB.all('tracks'), photos: await DB.all('photos'),
      kv: (await DB.all('kv')).filter(k => !Backup.SKIP.includes(k.k) && !Backup.SKIP_PREFIX.some(p => k.k.startsWith(p))).map(Backup.ohneSchluessel) };
  },
  /** Gepackte Sicherung als Base64 (für die Hülle). */
  async packB64() {
    const gz = fflate.gzipSync(new TextEncoder().encode(JSON.stringify(await Backup.collect())));
    let bin = ''; for (let i = 0; i < gz.length; i += 0x8000) bin += String.fromCharCode.apply(null, gz.subarray(i, i + 0x8000));
    return { gz, b64: btoa(bin) };
  },
  /** 2.10.0: „Automatisch in Ordner sichern“ – beim Start höchstens einmal am Tag eine neue .mtl in den Sicherungsordner (die Hülle behält die neuesten 5).
      Still: Erfolg ohne Meldung (zählt als Sicherung für die Erinnerung), ein Fehler nur einmal am Tag kurz. */
  async auto() {
    try {
      if (!window.MTApp || !Set_.get('backupAuto')) return null;
      const jetzt = Date.now(), tag = await DB.kvGet('autoBackupDay', '');
      if (!SicherungCalc.autoFaellig(true, true, tag, jetzt)) return null;
      if (!(await DB.count('tours'))) return null;
      await DB.kvSet('autoBackupDay', SicherungCalc.tagKey(jetzt));      // auch bei Fehler: heute nicht noch einmal versuchen
      const f = await Native.json('mediaFolder');
      if (!f || !f.tree || !f.ok) { toast('Automatische Sicherung: kein Zugriff auf den Sicherungsordner. Bitte unter Mehr → Einstellungen → Sicherung neu wählen.', 7000); return null; }
      const { b64 } = await Backup.packB64();
      const r = await Native.json('autoBackup', { name: SicherungCalc.autoName(jetzt), b64, keep: 5 });
      await DB.kvSet('lastBackup', Date.now()); await DB.kvSet('backupSnooze', 0);
      return r;
    } catch (e) { console.error('Automatische Sicherung', e); toastFehler('Automatische Sicherung', e, 7000); return null; }
  },
  /** Sicherung speichern; merkt bei Erfolg den Zeitpunkt. Gibt den Speicherort (Text) zurück. */
  async save() {
    const { gz, b64 } = await Backup.packB64();
    const name = 'Tourentagebuch-Sicherung-' + new Date().toISOString().slice(0, 10) + '.mtl';
    let where;
    try { where = await Native.json('saveFile', { name, mime: 'application/octet-stream', b64 }); toast('Sicherung gespeichert: ' + where, 6000); }
    catch (e) { const a = h('a', { href: URL.createObjectURL(new Blob([gz])), download: name }); document.body.append(a); a.click(); a.remove(); where = name; }
    await DB.kvSet('lastBackup', Date.now()); await DB.kvSet('backupSnooze', 0);
    return where;
  },
  /** Gepackte Sicherung lesen und prüfen. */
  parse(buf) {
    const data = JSON.parse(new TextDecoder().decode(fflate.gunzipSync(buf)));
    if (data.app !== 'tourentagebuch') throw new Error('Das ist keine Sicherung von Mein Tourentagebuch.');
    return data;
  },
  /** Eigene Angaben aus einer Sicherung zurückholen. Nichts Vorhandenes geht verloren: Einstellungen füllen nur, was auf dem Gerät noch Vorgabe ist; Ziele werden ergänzt. */
  async restoreKv(list) {
    let n = 0, cov = false;
    for (const e of Array.isArray(list) ? list : []) {
      if (!e || typeof e.k !== 'string' || Backup.SKIP.includes(e.k)) continue;
      try {
        if (e.k === 'settings' && e.v && typeof e.v === 'object') {
          let ch = 0;
          for (const k of Object.keys(e.v)) {
            if (!(k in Set_.defaults) || Backup.GERAET.includes(k)) continue;      // 2.10.0/2.15.0: Entscheidungen dieses Geräts – nicht mitnehmen
            if (k === 'statGruppen') {      // 2.19.0: Statistik-Gruppen bereinigt übernehmen – nur, wenn hier noch keine angelegt sind (calc-statgruppen.js)
              const neu = StatGruppen.einspielen(Set_.v[k], e.v[k]);
              if (JSON.stringify(neu) !== JSON.stringify(Set_.v[k])) { Set_.v[k] = neu; ch++; }
              continue;
            }
            const wert = k === 'favAkt' ? Aktiv.favoriten(e.v[k]) : e.v[k];      // 2.19.0: Favoriten-Sportarten bereinigt (unbekannte Sportarten fallen weg)
            if (JSON.stringify(Set_.v[k]) === JSON.stringify(Set_.defaults[k]) && JSON.stringify(wert) !== JSON.stringify(Set_.defaults[k])) { Set_.v[k] = wert; ch++; }
          }
          if (ch) { await DB.kvSet('settings', Set_.v); n++; }
        } else if (e.k === 'geloescht') {      // 2.24.1: Steine gelöschter Touren: beide Listen zusammen (neueste zuletzt) – eine gelöschte Tour kommt nach dem Einspielen nicht durch einen Import wieder
          const alt = (await DB.kvGet('geloescht', [])) || [], neu = (Array.isArray(e.v) ? e.v : []).filter(s => s && typeof s.n === 'string' && !alt.some(a => a.am === s.am && a.n === s.n));
          if (neu.length) { await DB.kvSet('geloescht', alt.concat(neu).sort((a, b) => (a.am || 0) - (b.am || 0)).slice(-ImportDup.MAX_STEINE)); Tours._steine = null; n++; }
        } else if (e.k === 'folders') {      // 2.25.0: Ordner geplanter Touren: Listen vereinigen (die Zugehörigkeit steht an der Tour, Feld „folder“)
          const alt = (await DB.kvGet('folders', [])) || [], neu = OrdnerCalc.vereinige(alt, e.v);
          if (JSON.stringify(neu) !== JSON.stringify(alt)) { await DB.kvSet('folders', neu); n++; }
        } else if (e.k === 'guideFolders') {      // 2.46.0: Ordner der Wanderführer-Bücher: Listen vereinigen (die Zugehörigkeit steht am Buch, Feld „ordner“)
          const alt = (await DB.kvGet('guideFolders', [])) || [], neu = FuehrerOrdner.vereinige(alt, e.v);
          if (JSON.stringify(neu) !== JSON.stringify(alt)) { await DB.kvSet('guideFolders', neu); n++; }
        } else if (e.k === 'guideSperre') {      // 2.79.0: gesperrte Wanderführer: Listen vereinigen (eine Sperre wird nie aufgehoben)
          const alt = (await DB.kvGet('guideSperre', [])) || [], neu = [...new Set(alt.concat((Array.isArray(e.v) ? e.v : []).filter(x => typeof x === 'string')))];
          if (neu.length !== alt.length) { await DB.kvSet('guideSperre', neu); n++; }
        } else if (e.k === 'goals' || e.k === 'goals2') {
          if (await Goals.mergeFrom(e.k, e.v)) n++;
        } else if (e.k === 'guides') { if (await Buecher.mergeFrom(e.v)) n++; }      // 2.4.0: Wanderführer: neue Bücher kommen dazu, vorhandene bleiben
        else if (e.k.startsWith('guidetext:')) {      // 2.47.0: Beschreibungen: nur Leeres füllen
          const id = e.k.slice(10), r = FuehrerText.mischeText(await DB.kvGet(e.k, null), e.v);
          if (r.geaendert) { await Buecher._seriell(() => Buecher._schreibeTexte(id, r.wert)); n++; }
        } else if (e.k.startsWith('guideimg:')) {      // 2.47.0: Bilder: nur Buchtouren ohne Bilder füllen (höchstens 6 je Buchtour, Gesamtgrenze beachten)
          const id = e.k.slice(9), alt = await Buecher.bilderBuch(id), neu = FuehrerText.mischeBilder(alt, e.v);
          if (neu.geaendert) {
            const st = await Buecher.bilderStand(), ok = FuehrerText.saubereBilder(alt); let platz = FuehrerText.GESAMT_ZEICHEN - st.z;
            for (const k of Object.keys(neu.wert)) { if (ok[k]) continue; const l = []; for (const u of neu.wert[k]) { if (u.length > platz) continue; platz -= u.length; l.push(u); } if (l.length) ok[k] = l; }
            if (FuehrerText.zeichen(ok) !== FuehrerText.zeichen(alt)) { await Buecher._seriell(() => Buecher._schreibeBilder(id, ok)); n++; }
          }
        }
        else if (e.k.startsWith('guidepts:') || e.k.startsWith('guidecover:') || e.k.startsWith('guidefoto:')) { if (e.k.startsWith('guidecover:')) cov = true; if ((await DB.get('kv', e.k)) === undefined && (!e.k.startsWith('guidecover:') || Buecher.coverOk(e.v))) { await DB.kvSet(e.k, e.v); n++; } }      // 2.63.0: ein vorhandenes Titelbild bleibt, ein unbrauchbares kommt nicht dazu
        else if (Backup.RESTORE_PREFIX.some(p => e.k.startsWith(p))) { await DB.kvSet(e.k, e.v); n++; }
        else if (e.k === 'comments') { await DB.kvSet('comments', FotoKommentarCalc.vereinigeListen(await DB.kvGet('comments', {}), e.v)); n++; }      // 2.41.0: alte Kommentar-Listen aus einer Sicherung: vereinigen, Tours.migrate übernimmt sie in das Feld „note“ der Fotos
        else if (Backup.RESTORE_KEYS.includes(e.k) && (await DB.get('kv', e.k)) === undefined) { await DB.kvSet(e.k, e.v); n++; }
      } catch (err) { console.error('Sicherung, Eintrag ' + e.k, err); }
    }
    if (cov) { try { Buecher.coverMem = {}; await Buecher.coverAbgleich(); } catch (err) { console.error('Sicherung, Titelbilder', err); } }      // 2.63.0: Merkmal „Titelbild“ am Buch nachziehen (sonst bliebe ein zurückgeholtes Bild unsichtbar)
    return n;
  },
  /** Datei wählen und einspielen (mit Rückfrage). */
  async restore() {
    try {
      const f = await Native.json('pickFiles'); if (!f.length) return;
      const data = Backup.parse(await Import.fetchBuf(f[0].url));
      const nb = ((data.kv || []).find(k => k && k.k === 'guides') || { v: [] }).v.length;
      if (!await confirmBox('Sicherung wiederherstellen?', `${anz(data.tours.length, 'Tour', 'Touren')} und ${anz(data.photos.length, 'Foto-Eintrag', 'Foto-Einträge')}${nb ? ' sowie ' + nb + (nb === 1 ? ' Wanderführer (Buch)' : ' Wanderführer (Bücher)') : ''} werden hinzugefügt. Vorhandene Daten bleiben erhalten. (Die Foto- und Videodateien selbst sind nicht Teil dieser Sicherung – sie kommen über „Fotos und Videos wiederherstellen“ zurück.)`, 'Wiederherstellen')) return;
      await Backup.apply(data);
      const dp = await Dup.stand().catch(() => null);      // 2.24.1: eine eingespielte Sicherung fügt hinzu; liegt dieselbe Tour dann zweimal vor, steht es hier
      toast('Sicherung wiederhergestellt' + (dp && dp.n ? ' · ' + dp.text + ' – prüfen unter Mehr → Aufräumen' : ''), dp && dp.n ? 6000 : undefined); Nav.render();
    } catch (e) { toastFehler('Wiederherstellen', e, 7000); }
  },
  async apply(data) {
    /* 2.25.0: Sicherungen ohne Feld „folder“ (vor 2.25.0) überschreiben den Ordner einer vorhandenen Tour nicht */
    const vor = new Map((await DB.all('tours')).filter(t => t.folder).map(t => [t.id, t.folder]));
    for (const t of data.tours || []) if (t && !t.folder && vor.has(t.id)) t.folder = vor.get(t.id);
    await DB.putMany('tours', data.tours); await DB.putMany('tracks', data.tracks || []); await DB.putMany('photos', data.photos || []);
    await Backup.restoreKv(data.kv);
    Tours.invalidate();
    await DB.kvSet('calcVer', 0); await DB.kvSet('posVer', 0); await DB.kvSet('skiVer', 0);      // alte Sicherungen: Aufstieg nach dem Einspielen neu rechnen (Touren mit calcV 2 werden übersprungen)
    Tours.migrate().then(r => { if (r && (r.up || r.sport || r.pos || r.ski)) Nav.render(); }).catch(() => {});
  },
};

/* 2.10.0: Sicherung der Foto- und Videodateien. Die Hülle schreibt ZIP-Dateien (ohne Kompression, Teile bis 1,5 GB) in einen einmal gewählten Ordner
   und merkt sich, was schon gesichert ist – beim nächsten Mal kommt nur Neues in eine weitere Datei „Medien_<Datum>.zip“. Wiederherstellen aus einer
   oder mehreren dieser Dateien; vorhandene Fotos bleiben unverändert. Läufe laufen in der Hülle (Vordergrunddienst), die Oberfläche fragt den Stand ab. */
const Medien = {
  /** Stand von der Hülle: { anzahl, bytes, neu, neuBytes, teile, last?, folder? } oder null (Browser, alte Hülle). */
  async status() {
    if (!window.MTApp) return null;
    try { const s = await Native.json('mediaStatus'); return s && typeof s.neu === 'number' ? s : null; } catch (e) { return null; }
  },
  /** Sicherungsordner: gemerkten nehmen, sonst (oder mit neu = true) wählen lassen. Gibt { tree, name } oder null zurück. */
  async ordner(neu) {
    let f = null;
    if (!neu) { try { f = await Native.json('mediaFolder'); } catch (e) { f = null; } }
    if (f && f.tree && f.ok) return f;
    if (!neu && f && f.tree && !f.ok) toast('Kein Zugriff mehr auf den Sicherungsordner – bitte neu wählen.', 5000);
    try { f = await Native.json('mediaFolder', { pick: true }); } catch (e) { toastFehler('Ordner wählen', e, 6000); return null; }
    if (!f || !f.tree) return null;
    if (!f.ok) { toast('Dieser Ordner erlaubt kein dauerhaftes Schreiben. Bitte einen anderen wählen.', 7000); return null; }
    return f;
  },
  async sichern() {
    if (!window.MTApp) { toast('Nur in der Android-App verfügbar.'); return null; }
    const st = await Medien.status();
    if (!st) { toast('Diese App-Version kann Fotos und Videos noch nicht sichern.', 5000); return null; }
    if (st.running) return Medien.follow();
    if (!st.neu) { toast(st.anzahl ? 'Alles gesichert – keine neuen Fotos oder Videos.' : 'Keine Fotos oder Videos vorhanden.', 5000); return null; }
    const f = await Medien.ordner(false); if (!f) return null;
    const txt = SicherungCalc.neuZeile(st.neu, st.neuBytes, st.last) + '. Sie werden als ' + (st.teile > 1 ? st.teile + ' ZIP-Dateien (je höchstens 1,5 GB)' : 'ZIP-Datei')
      + ' im Ordner „' + f.name + '“ gespeichert. Bei vielen Videos dauert das einige Minuten; die App muss dafür nicht offen bleiben.';
    if (!await confirmBox('Fotos und Videos sichern?', txt, 'Sichern')) return null;
    let r;
    try { r = await Native.json('mediaBackup', { tree: f.tree }); } catch (e) { toastFehler('Sichern', e, 7000); return null; }
    if (r && r.started === false) toast('Sicherung läuft schon', 4000);
    return Medien.follow();
  },
  async wiederherstellen() {
    if (!window.MTApp) { toast('Nur in der Android-App verfügbar.'); return null; }
    const st = await Medien.status();
    if (st && st.running) return Medien.follow();
    let l;
    try { l = await Native.json('mediaPickZips'); } catch (e) { toastFehler('Sicherung wählen', e, 6000); return null; }
    if (!Array.isArray(l) || !l.length) return null;
    const gross = l.reduce((s, x) => s + (+x.size || 0), 0);
    const txt = (l.length === 1 ? '1 Datei' : l.length + ' Dateien') + (gross ? ' (' + SicherungCalc.groesse(gross) + ')' : '') + ' werden gelesen. '
      + 'Fotos und Videos, die es auf dem Handy schon gibt, bleiben unverändert. Die Einträge (Zeit, Ort, Tour) kommen aus der normalen Sicherung (.mtl).';
    if (!await confirmBox('Fotos und Videos wiederherstellen?', txt, 'Wiederherstellen')) return null;
    let r;
    try { r = await Native.json('mediaRestore', { uris: l.map(x => x.uri) }); } catch (e) { toastFehler('Wiederherstellen', e, 7000); return null; }
    if (r && r.started === false) toast('Sicherung läuft schon', 4000);
    return Medien.follow();
  },
  /** Fortschrittsblatt mit „Abbrechen“, bis der Lauf der Hülle fertig ist; danach eine Zusammenfassung. Schließen bricht nicht ab. */
  follow() {
    if (Medien._s) return Medien._p;
    const bar = h('div', { class: 'prog', id: 'md-prog' }, h('i')), txt = h('p', { id: 'md-txt' }, 'Wird gestartet …');
    const stop = h('button', { class: 'btn', id: 'md-stop', onclick: async e => { e.currentTarget.disabled = true; e.currentTarget.textContent = 'Wird abgebrochen …'; try { await Native.call('mediaCancel'); } catch (x) { /* egal */ } } }, 'Abbrechen');
    let timer = null, fertig = false, titel = 'Fotos und Videos sichern';
    Medien._p = new Promise(res => {
      const aus = () => { fertig = true; Takt.weg(timer); Medien._s = null; };
      const s = Medien._s = sheet(titel, h('div', null, txt, bar,
        h('p', { class: 'muted small' }, 'Läuft im Hintergrund weiter, auch bei ausgeschaltetem Bildschirm (siehe Benachrichtigung). Schließen bricht nicht ab.'),
        h('div', { class: 'row end' }, stop)), { onclose: () => { if (!fertig) { aus(); res(null); } } });
      const poll = async () => {
        let j; try { j = await Native.json('mediaJob'); } catch (e) { return; }
        if (fertig || !j) return;
        if (j.kind === 'restore' && titel !== 'Fotos und Videos wiederherstellen') { titel = 'Fotos und Videos wiederherstellen'; const b = s.el.querySelector('.sheet-h b'); if (b) b.textContent = titel; s.el.setAttribute('aria-label', titel); }
        if (!j.running) {
          aus(); s.close();
          toast(SicherungCalc.ergebnis(j), 8000);
          if (j.kind === 'restore' && j.result && j.result.restored) window.dispatchEvent(new Event('photos-changed'));
          if (Medien.refresh) Medien.refresh().catch(() => {});
          res(j); return;
        }
        const p = SicherungCalc.fortschritt(j);
        txt.textContent = p.text; bar.firstChild.style.width = Math.round(p.anteil * 100) + '%';
      };
      timer = Takt.alle(poll, 700); poll();
    });
    return Medien._p;
  },
};
