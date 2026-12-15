'use strict';
/* Ski Alpin (2.57.0): Dialog „Als Bild teilen“ der Tagesübersicht – Standbild der 3D-Ansicht (WebGL- und Beschriftungsleinwand der Bühne) mit Titel, Datum, Kennzahlen, Zeitverteilung, Legende und
   Quellenhinweis als PNG (Hochformat 1080 × 1350 oder Quadrat 1080 × 1080); Rechnung und Zeichnen in js/calc-ski-bild.js (SkiBild). Teilen über das Teilen-Menü der App (Zwischenspeicher, shareCache),
   Speichern in die Galerie (ab Android 10) oder nach „Download/Tourentagebuch“; im Browser als Download. Das Video (12 bis 15 s Kamerafahrt von der Gesamtansicht in einen Kreisflug) nimmt
   MediaRecorder von einer Leinwand auf, die die Bühne Bild für Bild abbildet; den Knopf gibt es nur, wenn Browser (WebView) und Gelände es können (Merkmalserkennung, SkiBild.videoMime).
   Namen aus OpenStreetMap werden nur als Text gezeichnet; die Quelle steht im Bild. Wie Meine Touren 3.111.0 (dort js/78-ski-export.js). */
const SkiExport = {
  VIDEO_S: 13,      // Dauer der Kamerafahrt in Sekunden (12 bis 15); ein Test darf sie über window.SKI_VIDEO_MS verkürzen
  format: () => (Set_.get('skiExFormat') === 'quadrat' ? 'quadrat' : 'hoch'),

  /** Knopf unter der Bühne verbinden */
  start() {
    const b = document.getElementById('skiexbtn');
    if (b) b.onclick = () => SkiExport.oeffne();
  },

  /** Bühnenbild: WebGL-Leinwand (Gelände) und Beschriftungsleinwand (Linien, Marken) zusammen, sofort frisch gezeichnet */
  buehnenBild() {
    const g = window.GS_STAGE, ov = document.getElementById('gsov'), gl = document.getElementById('gsgl');
    if (!g || !ov || !ov.width) return null;
    try { if (g.now) g.now(); } catch (e) { /* egal */ }
    const c = document.createElement('canvas');
    c.width = ov.width; c.height = ov.height;
    const x = c.getContext('2d');
    if (gl && !gl.hidden && gl.width > 0) x.drawImage(gl, 0, 0, c.width, c.height);
    x.drawImage(ov, 0, 0, c.width, c.height);
    return c;
  },

  /** „12,3 km“ → { v: '12,3', u: 'km' } */
  teile(text) { const m = String(text).match(/^([\d.,:]*\d)[\s ]*(.*)$/); return m ? { v: m[1], u: m[2] } : { v: String(text), u: '' }; },

  /** Texte und Werte des Bildes aus dem Zustand der Seite */
  daten(fid) {
    const Q = SkiAnsicht.S, A = Q.A, R = SkiRechnung, sm = A.summary, Z = sm.zeit;
    const dauer = SkiExport.teile(F.dur(Z.gesamt)), km = SkiExport.teile(F.km(sm.pistenM));
    const kz = [
      { v: SkiAnsicht.zahl(sm.abfahrtAnzahl, 0), u: '', l: 'Abfahrten' },
      { v: SkiAnsicht.zahl(sm.abstiegM, 0), u: 'm', l: 'Abstieg' },
      { v: km.v, u: km.u, l: 'Strecke Abfahrten' },
      { v: SkiAnsicht.zahl(sm.vMaxKmh, 0), u: 'km/h', l: 'Höchste Geschwindigkeit' },
      { v: SkiAnsicht.zahl(sm.hoechstM, 0), u: 'm', l: 'Höchster Punkt' },
      { v: dauer.v, u: dauer.u, l: 'Dauer' },
    ];
    const G = Math.max(1, Z.gesamt), zeit = SkiAnsicht.ZEIT.filter(z => Z[z[0]] >= 1).map(z => ({ k: z[0], name: z[1], wert: Z[z[0]], text: `${F.dur(Z[z[0]])} · ${SkiAnsicht.zahl((100 * Z[z[0]]) / G, 0)} %` }));
    let leg = [], bl = '';
    if (Q.modus === 'gefaelle') { bl = 'Gefälle'; leg = SkiAnsicht.STUFEN.map((s, i) => ({ farbe: i === 3 && Q.dunkel ? '#aab3c2' : R.FARBEN_GEF[i], text: `${s.n} ${s.bis}` })); }
    else if (Q.modus === 'tempo') { bl = 'Geschwindigkeit'; leg = SkiAnsicht.TEMPO.map((s, i) => ({ farbe: R.FARBEN_TEMPO[i], text: s })); }
    else { bl = 'Tageszeit'; const dt = Math.max(1, Q.t1 - Q.t0); leg = R.FARBEN_ZEIT.map((c, i) => ({ farbe: c, text: F.time(Q.t0 + (dt * i) / 5) })); }
    leg.push({ farbe: Q.dunkel ? R.FARBE_LIFT_NACHT : R.FARBE_LIFT, text: 'Lift', form: 'linie' });
    const g = window.GS_STAGE, attr = g && g.kind === 'terrain' && g.attribution ? g.attribution() : '',
      osm = Q.osm && (Q.osm.status === 'ok' || Q.osm.status === 'gespeichert') && (Q.osm.n.abfahrten || Q.osm.n.lifte);
    return {
      format: fid, dunkel: Q.dunkel, titel: Q.t.name, untertitel: `${F.date(Q.t.start)} · Skitag`, kennzahlen: kz, zeit, legende: leg, bildLegende: bl,
      fussL: 'Mein Tourentagebuch · Alle Werte sind aus den GPS-Daten berechnet (Schätzung).',
      fussR: [attr, osm ? 'Pistennamen © OpenStreetMap-Mitwirkende (ODbL)' : ''].filter(Boolean).join(' · '),
      tr: x => x,
    };
  },

  /** Ganzes Bild als Leinwand (skala 1 = volle Größe) */
  bild(fid, skala) {
    const d = SkiExport.daten(fid), L = SkiBild.layout(fid), c = document.createElement('canvas');
    c.width = Math.round(L.format.w * (skala || 1)); c.height = Math.round(L.format.h * (skala || 1));
    d.bild = SkiExport.buehnenBild();
    SkiBild.zeichne(c.getContext('2d'), d, { skala: skala || 1 });
    return c;
  },

  dateiName(ext, fid) { return ((SkiAnsicht.S && SkiAnsicht.S.t.name || 'skitag').replace(/[^\w\-äöüÄÖÜß ]+/g, '_').trim() || 'skitag') + (fid ? '-' + fid : '') + '.' + ext; },
  /** Dateiname für die Hülle: nur A–Z a–z 0–9 . _ - */
  sicher: n => n.replace(/[äÄ]/g, 'ae').replace(/[öÖ]/g, 'oe').replace(/[üÜ]/g, 'ue').replace(/ß/g, 'ss').replace(/[^A-Za-z0-9._-]+/g, '_'),
  blob: (c, typ, q) => new Promise(res => c.toBlob(res, typ, q)),
  /** Datei in den Zwischenspeicher der Hülle legen (stückweise, Base64) */
  async zwischen(blob, name) { await PdfUI.zwischenspeichern(new Uint8Array(await blob.arrayBuffer()), name); },
  /** Als Download im Browser (ohne Hülle) */
  laden(blob, name) { const a = h('a', { href: URL.createObjectURL(blob), download: name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); },

  /** Bild weitergeben (Teilen-Menü der App); im Browser als Download */
  async teilen(blob, name, titel) {
    if (!Native.available()) { SkiExport.laden(blob, name); return 'Bild gespeichert: ' + name; }
    const tmp = SkiExport.sicher(name);
    await SkiExport.zwischen(blob, tmp);
    await Native.call('shareCache', { name: tmp, mime: blob.type || 'image/png', title: titel + ' teilen' });
    return 'Das Teilen-Menü ist geöffnet.';
  },
  /** Bild speichern: Galerie (ab Android 10), sonst Download/Tourentagebuch; im Browser als Download */
  async speichern(blob, name) {
    if (!Native.available()) { SkiExport.laden(blob, name); return 'Bild gespeichert: ' + name; }
    const tmp = SkiExport.sicher(name);
    await SkiExport.zwischen(blob, tmp);
    let galerie = false;
    try { const r = await Native.json('imageGallery'); galerie = !!(r && r.supported); } catch (e) { galerie = false; }
    if (galerie && blob.type === 'image/png') return 'In der Galerie gespeichert: ' + await Native.json('saveImage', { name: tmp, mime: 'image/png' });
    return 'Gespeichert: ' + await Native.json('saveFile', { name: tmp, mime: blob.type || 'application/octet-stream', path: tmp });
  },
  /** Video speichern: nach Download/Tourentagebuch; im Browser als Download */
  async videoSpeichern(blob, name) {
    if (!Native.available()) { SkiExport.laden(blob, name); return 'Video gespeichert: ' + name; }
    const tmp = SkiExport.sicher(name);
    await SkiExport.zwischen(blob, tmp);
    return 'Video gespeichert: ' + await Native.json('saveFile', { name: tmp, mime: blob.type || 'video/webm', path: tmp });
  },

  /** Dialog */
  oeffne() {
    const Q = SkiAnsicht.S;
    if (!Q || !document.getElementById('gsov')) return;
    const g = window.GS_STAGE, videoMime = SkiBild.videoMime(window), videoOk = !!videoMime && !!g && g.kind === 'terrain' && !!g.getView && !!g.setView;
    let fid = SkiExport.format(), abbruch = false, laeuft = false, png = null, nr = 0;
    const msgEl = h('p', { class: 'muted small skiexm', id: 'skiexm', role: 'status' }), cvEl = h('canvas', { id: 'skiexc', class: 'skiexc', role: 'img', 'aria-label': 'Vorschau des Bildes' });
    const mk = (id, label, fn, cls) => h('button', { type: 'button', class: 'btn' + (cls ? ' ' + cls : ''), id, onclick: fn }, label);
    const bSave = mk('skiexs', 'Bild speichern', null), bShare = mk('skiext', 'Teilen …', null, 'pri'), bVid = mk('skiexv', 'Video aufnehmen', null);
    bSave.disabled = bShare.disabled = true; bVid.hidden = !videoOk;
    const msg = (t, fehler) => { msgEl.textContent = t || ''; msgEl.classList.toggle('skiexerr', !!fehler); };
    const seg = UI.seg(Object.values(SkiBild.FORMATE).map(f => [f.id, f.name + ' ' + f.w + ' × ' + f.h]), fid, k => { fid = k; Set_.v.skiExFormat = k; Set_.set('skiExFormat', k).catch(() => {}); vorschau(); }, { label: 'Format des Bildes' });
    const sh = sheet('Als Bild teilen', h('div', { id: 'skiex' },
      h('p', { class: 'muted small skiexl' }, 'Standbild der Tagesübersicht, so wie sie gerade auf dem Bildschirm steht (Färbung, gewählte Abfahrt, Blickwinkel).'),
      h('div', { class: 'skiexf', id: 'skiexf' }, seg), h('div', { class: 'skiexv' }, cvEl), msgEl,
      h('div', { class: 'row end wrap skiexfoot' }, bVid, bSave, bShare)), { onclose: () => { abbruch = true; } });
    const vorschau = () => {
      const my = ++nr; bSave.disabled = bShare.disabled = true; png = null; delete cvEl.dataset.fertig;
      const c = SkiExport.bild(fid, 0.4);
      cvEl.width = c.width; cvEl.height = c.height; cvEl.getContext('2d').drawImage(c, 0, 0);
      SkiExport.blob(SkiExport.bild(fid, 1), 'image/png').then(b => {
        if (my !== nr) return;
        if (!b) return msg('Das Bild konnte nicht erstellt werden.', true);
        png = b; bSave.disabled = bShare.disabled = false; cvEl.dataset.fertig = '1';
      });
    };
    bSave.onclick = async () => { if (!png) return; try { msg(await SkiExport.speichern(png, SkiExport.dateiName('png', fid))); } catch (e) { msg(fehlerText('Speichern', e), true); } };
    bShare.onclick = async () => { if (!png) return; try { msg(await SkiExport.teilen(png, SkiExport.dateiName('png', fid), Q.t.name)); } catch (e) { msg(fehlerText('Teilen', e), true); } };
    bVid.onclick = async () => {
      if (laeuft) { abbruch = true; return; }
      laeuft = true; abbruch = false;
      bVid.textContent = 'Video abbrechen'; bSave.disabled = bShare.disabled = true;
      try {
        const r = await SkiExport.videoAufnehmen(fid, videoMime, p => msg(`Video wird erstellt … ${Math.round(p * 100)} %`), () => abbruch);
        if (r && !abbruch) msg(await SkiExport.videoSpeichern(r, SkiExport.dateiName(videoMime.includes('mp4') ? 'mp4' : 'webm', fid)));
        else msg('Das Video wurde abgebrochen.');
      } catch (e) { msg(fehlerText('Video', e), true); }
      laeuft = false; bVid.textContent = 'Video aufnehmen'; bSave.disabled = bShare.disabled = !png;
    };
    vorschau();
    return sh;
  },

  /** Video: Bühne Bild für Bild auf eine Leinwand abbilden, Kamera nach SkiBild.kamera(p) führen. Gibt den Blob zurück (null bei Abbruch). */
  async videoAufnehmen(fid, mime, fortschritt, abgebrochen) {
    const g = window.GS_STAGE, L = SkiBild.layout(fid), k = 720 / L.format.w, v0 = g.getView(), dauer = Math.max(200, window.SKI_VIDEO_MS || SkiExport.VIDEO_S * 1000),
      rc = document.createElement('canvas'), d = SkiExport.daten(fid);
    rc.width = Math.round(L.format.w * k); rc.height = Math.round(L.format.h * k);
    const x = rc.getContext('2d'), fest = document.createElement('canvas');
    fest.width = rc.width; fest.height = rc.height;
    SkiBild.zeichne(fest.getContext('2d'), d, { ohneBuehne: true, skala: k });
    const th = SkiBild.THEMEN[d.dunkel ? 'dunkel' : 'hell'], bild = () => { x.drawImage(fest, 0, 0); SkiBild.buehne(x, L.buehne, SkiExport.buehnenBild(), th, k); };
    const mr = new MediaRecorder(rc.captureStream(30), { mimeType: mime, videoBitsPerSecond: 5e6 }), teile = [];
    mr.ondataavailable = e => e.data && e.data.size && teile.push(e.data);
    const ende = new Promise(res => (mr.onstop = res));
    bild();
    mr.start(250);
    const t0 = performance.now();
    await new Promise(res => {
      const schritt = now => {
        const p = Math.min(1, (now - t0) / dauer);
        g.setView(SkiBild.kamera(p, v0), true);
        bild();
        fortschritt(p);
        if (p < 1 && !abgebrochen()) requestAnimationFrame(schritt); else res();
      };
      requestAnimationFrame(schritt);
    });
    mr.stop();
    await ende;
    g.setView(v0);
    if (abgebrochen() || !teile.length) return null;
    return new Blob(teile, { type: mime.split(';')[0] });
  },
};
