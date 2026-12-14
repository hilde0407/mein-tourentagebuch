'use strict';
/* Gleitschirmflug (2.51.0): Sonderansicht „Flug“ (#/tour/<id>/flug) – gleiche Namen und gleiches Bedienmuster wie in Meine Touren 3.105.0 bis 3.105.5 (Leitfaden: Regel „Flug“).
   Gilt für Touren mit der Sportart Gleitschirm (Schlüssel „paraglide“) und nur mit Zeit und Höhe in der Strecke. Die Tourseite bekommt nur die Einstiegskarte „Flug“
   (FlugAnsicht.eintrag, aufgerufen in js/v-tours.js, Knopf „Flug ansehen ›“); Bearbeiten, Fotos, Notiz, Bewertung und Teilen bleiben dort unverändert. Die Unterseite liest die Strecke in
   voller Auflösung aus den Aufzeichnungsdaten (Tours.points, nicht die gekürzte Anzeige-Strecke) und rechnet auf dem Gerät (js/calc-gleitschirm.js):
   Kennzahlen · 3D-Flug (js/v-gleitschirm-3d.js: Gelände mit Rückfall auf die einfache Ansicht) · Höhenprofil in Variofarben mit Zeitzeiger · Flugdaten · Thermiken mit Sprung zum Zeitpunkt ·
   Streckenwertung und Wind (Schätzung). Kamera Umkreisen, Verfolger, Pilotensicht, Kino (nur Gelände; 2.53.0: Kameras js/v-kamera3d.js, Vollbild js/v-vollbild.js, Höher/Flach); Tempo als stufenloser Regler (Echtzeit bis 480×) mit Schnellwahl 15× / 60× / 240×.
   Der allgemeine „3D-Flug“ der Tour heißt seit 2.51.0 „3D-Strecke“ (js/v-flug.js); „3D-Flug“ gehört nur noch zu dieser Seite. */
const FlugAnsicht = {
  KAMERAS: ['orbit', 'chase', 'pilot', 'cine'],
  HINT: 'Ziehen dreht und neigt, zwei Finger zoomen.',
  HINT_PILOT: 'Pilotensicht: Der Blick geht in Flugrichtung. Ziehen schaut sich um, zwei Finger zoomen, „Ansicht zurücksetzen“ richtet den Blick wieder nach vorn.',
  HINT_KINO: 'Kino: Die Kamera wechselt alle paar Sekunden die Einstellung. Ein Tipp aufs Bild springt zur nächsten.',
  HINT_HOEHE: 'Die Höhe ist überhöht dargestellt.',
  HINT_EINFACH: 'In der einfachen Ansicht gibt es nur diese Kamera: Umkreisen, Verfolger, Pilotensicht und Kino brauchen das Gelände.',
  KEINE: {
    'keine-zeit': 'Die Strecke dieser Tour hat keine Zeitangaben. Ohne Zeit lässt sich der Flug nicht auswerten.',
    'keine-hoehe': 'Die Strecke dieser Tour hat keine Höhenangaben. Ohne Höhe lässt sich der Flug nicht auswerten.',
    'zu-wenig': 'Die Strecke dieser Tour hat zu wenige Punkte für eine Flugauswertung.',
    'kein-flug': 'Die Aufzeichnung zeigt keinen Flug: Sie ist zu kurz oder die Höhe ändert sich kaum.',
    keine: 'Für diese Tour liegt keine Strecke vor.',
  },
  /** Gilt die Sonderansicht für diese Tour? (Rechnung: GsRechnung.istFlug) */
  istFlug: t => GsRechnung.istFlug(t),

  /** Einstiegskarte auf der Tourseite (nur bei Gleitschirmflügen mit Zeit und Höhe): lädt keine Flugdaten, zeigt nur den Weg zur Unterseite. Sonst null. */
  eintrag(t) {
    if (!GsRechnung.mitDaten(t)) return null;
    return h('section', { class: 'sec gsein', id: 'gsein', 'aria-labelledby': 'gseh' },
      h('span', { class: 'gseic', html: Ico.svg('paraglide', 26) }),
      h('div', { class: 'gseb' }, h('h3', { id: 'gseh' }, 'Flug'), h('p', { class: 'muted small' }, 'Flugdaten, Höhenprofil, Thermiken und 3D-Flug dieses Gleitschirmflugs')),
      h('a', { class: 'btn', id: 'gsego', href: '#/tour/' + encodeURIComponent(String(t.id)) + '/flug' }, 'Flug ansehen ›'));
  },

  /** Bedienleiste der 3D-Ansicht (Wiedergabe, Zeitregler, Tempo, Kamera, Karte). Wörter über o, damit andere Sportarten (js/v-ski.js) dieselbe Ansicht mit eigenen Beschriftungen bauen:
      o.pilot = Beschriftung der Kamera „pilot“ (Vorgabe „Pilotensicht“), o.opt = weitere Auswahlfelder neben „Kamera“ und „Karte“ (HTML),
      o.stil = {label, opts: [[Wert, Beschriftung], …]} (2.54.1, Ski: „Gelände“ mit Schnee, Karte, Satellit; Vorgabe „Karte“ mit Karte und Satellit). */
  bar3dHtml(dauerS, o) {
    o = o || {};
    const Z = FlugAnsicht;
    return `<div class="gsctl" id="gsctl"><div class="gsbar" id="gsbar"><button type="button" class="ico gsk gsplay" id="gsplay" aria-label="Abspielen" title="Abspielen">${Ico.svg('play', 24)}</button>
      <input type="range" class="gsseek" id="gsseek" min="0" max="1000" value="0" step="1" aria-label="Zeitregler"><span class="gstime" id="gstime" aria-hidden="true">0:00 / ${Z.ms(dauerS)}</span></div>
      <div class="gstempo" id="gstempo"><div class="gstk"><label for="gsspd">Tempo</label><output class="gsspdv" id="gsspdv" for="gsspd">60×</output></div>
      <input type="range" class="gsseek gsspd" id="gsspd" min="0" max="${GsRechnung.TEMPO.schritte}" step="1" value="66">
      <div class="gsstufen" id="gsstufen" role="group" aria-label="Schnellwahl">${GsRechnung.TEMPO.stufen.map(f => `<button type="button" class="chip gstb" id="gsspd-${f}" data-f="${f}" aria-pressed="false">${f}×</button>`).join('')}</div></div>
      <div class="gsopt">
      <label class="gsol" id="gscamw" hidden><span>Kamera</span><select id="gscam"><option value="orbit">Umkreisen</option><option value="chase">Verfolger</option><option value="pilot">${o.pilot || 'Pilotensicht'}</option><option value="cine">Kino</option></select></label>
      <label class="gsol" id="gsstylew" hidden><span>${(o.stil && o.stil.label) || 'Karte'}</span><select id="gsstyle">${(o.stil ? o.stil.opts : [['map', 'Karte'], ['sat', 'Satellit']]).map(x => `<option value="${x[0]}">${x[1]}</option>`).join('')}</select></label>${o.opt || ''}</div></div>`;
  },
  /** Bühne der 3D-Ansicht mit Bedienleiste (bar). o.label = Name der Bühne (Vorgabe „3D-Flug“), o.hud = Lesefeld im Bild (HTML), o.hint = Hinweis unter dem Bild (HTML). */
  stageHtml(bar, o) {
    o = o || {};
    const Z = FlugAnsicht, knopf = (id, label, sym) => `<button type="button" class="ico gsk" id="${id}" aria-label="${label}" title="${label}">${Ico.svg(sym, 24)}</button>`;
    return `<div class="gs3d" id="gs3d"><div class="gsstage" id="gsstage" tabindex="0" role="group" aria-label="${o.label || '3D-Flug'}" data-ansicht="laedt">
      <canvas class="gsgl" id="gsgl" hidden></canvas><canvas class="gsov" id="gsov"></canvas>
      <div class="gshud" id="gshud">${o.hud || '<span><i>Zeit</i> <b id="gshz">0:00</b></span><span><i>Höhe</i> <b id="gsha">–</b></span><span><i>Steigen</i> <b id="gshv">–</b></span><span id="gshgw" hidden><i>über Grund</i> <b id="gshg">–</b></span>'}</div>
      <div class="gstools" id="gstools">${knopf('gszoomin', 'Vergrößern', 'plus')}${knopf('gszoomout', 'Verkleinern', 'minus')}${knopf('gshoch', 'Höher: Gelände stärker überhöhen', 'hoeher')}${knopf('gsflach', 'Flach: Gelände weniger überhöhen', 'flacher')}${knopf('gsreset', 'Ansicht zurücksetzen', 'refresh')}${knopf('gsfs', 'Vollbild', 'expand')}</div>
      <div class="gsmsg" id="gsmsg" role="status" hidden></div><div class="gsattr" id="gsattr"></div></div>${bar}</div>
      <p class="muted small gshint" id="gshint">${o.hint || `<span>${Z.HINT}</span> <span>${Z.HINT_HOEHE}</span>`}</p>`;
  },

  zahl: (v, d) => (+v).toLocaleString('de-DE', { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 }),
  vor: (v, d) => (v >= 0 ? '+' : '−') + FlugAnsicht.zahl(Math.abs(v), d == null ? 1 : d),
  ms: s => Math.floor(Math.max(0, s) / 60) + ':' + String(Math.round(Math.max(0, s)) % 60).padStart(2, '0'),
  prozent: p => FlugAnsicht.zahl(p, 0) + ' %',
  hm: m => F.m(m),
  /** Höhenunterschied mit Vorzeichen („+240 m“) */
  hmDiff: m => (m >= 0 ? '+' : '−') + F.m(Math.abs(m)),
  himmel: grad => GsRechnung.dirTxt(grad),
  kmh: k => FlugAnsicht.zahl(k, 0) + ' km/h',
  webgl() {
    try {
      const c = document.createElement('canvas'), g = c.getContext('webgl') || c.getContext('experimental-webgl');
      if (!g) return false;
      const e = g.getExtension('WEBGL_lose_context'); if (e) e.loseContext();
      return true;
    } catch (e) { return false; }
  },
  /** Gemerkte Wahl (Einstellungen, Gerät): Tempo (Zahl), Kamera, Kartenbild. */
  wahl: { tempo: () => GsRechnung.tempoZahl(parseFloat(Set_.get('gsTempo')), 60), kamera: () => (FlugAnsicht.KAMERAS.includes(Set_.get('gsKamera')) ? Set_.get('gsKamera') : 'orbit'), stil: () => (Set_.get('gsStil') === 'sat' ? 'sat' : 'map') },
  merke(k, v, jetzt) { Set_.v[k] = v; if (jetzt) Set_.set(k, v).catch(() => {}); },

  /** Die Seite #/tour/<id>/flug. Gibt die Aufräumfunktion zurück (beendet die 3D-Ansicht). */
  async seite(root, id) {
    const t = await DB.get('tours', id);
    if (!t) { root.append(topbar('Flug', { back: true }), UI.empty({ title: 'Diese Tour gibt es nicht mehr', actions: [h('a', { class: 'btn', href: '#/' }, 'Zur Tourenliste')] })); return; }
    const gen = Nav.gen, kopf = topbar('Flug', { back: true });
    const body = h('div', { class: 'pad gsbody', id: 'gsbody' });
    root.append(kopf, body);
    body.append(h('p', { class: 'muted', id: 'gsload', role: 'status' }, 'Flug wird geladen …'));
    const ende = { f: null };
    const stopp = (titel, text) => {
      body.innerHTML = '';
      body.append(UI.empty({ title: titel, text, cls: 'gskeine' }));
      const e = body.querySelector('.empty'); e.id = 'gskeine'; e.setAttribute('role', 'status');
      e.append(h('div', { class: 'col' }, h('a', { class: 'btn', href: '#/tour/' + encodeURIComponent(String(t.id)) }, '‹ Zurück zur Tour')));
    };
    if (!GsRechnung.istFlug(t)) { stopp('Kein Gleitschirmflug', 'Die Flug-Ansicht gibt es nur für Touren mit der Sportart Gleitschirm. Auf der Tour änderst du die Sportart mit „Sportart ändern …“.'); return; }
    const pts = await Tours.points(t.id, { original: true });      /* 2.51.1: Flughöhe der Aufzeichnung, nicht die per „Höhe korrigieren“ gespeicherte Geländehöhe */
    if (gen !== Nav.gen) return;
    const p = GsRechnung.ausPunkte(pts), pr = GsRechnung.pruefe(p);
    if (!pr.ok) { stopp('Keine Flugdaten', FlugAnsicht.KEINE[pr.grund] || FlugAnsicht.KEINE.keine); return; }
    const fixes = p.fixes, a = GsRechnung.analyze(fixes), s = a.summary, takt = GsRechnung.takt(fixes), wind = GsRechnung.wind(fixes, a.thermals);
    let wertung = [];
    try { wertung = GsRechnung.score(fixes, s.takeoffIdx, s.landingIdx); } catch (e) { wertung = []; }
    if (gen !== Nav.gen) return;
    ende.f = FlugAnsicht.bauen(body, t, fixes, a, s, takt, wind, wertung);
    return () => { if (ende.f) ende.f(); };
  },

  bauen(body, t, fixes, a, s, takt, wind, wertung) {
    const Z = FlugAnsicht, th = a.thermals, t0 = fixes[s.takeoffIdx].t, t1 = fixes[s.landingIdx].t;
    const best = (th.length < 4 ? [] : th).map((x, i) => [x.avgClimb, i]).sort((x, y) => y[0] - x[0]).slice(0, Math.min(3, th.length)).map(x => x[1]);
    body.innerHTML = '';
    body.append(h('div', { class: 'gssub' }, h('b', null, t.name), h('span', { class: 'muted small' }, Sports.label(t.sport) + ' · ' + F.date(t.start))));

    /* --- Kennzahlen --- */
    body.append(UI.figs([[F.dur(s.durationS), 'Flugdauer'], [F.m(s.maxAlt), 'Max. Höhe'], ['↑ ' + F.m(s.totalClimb), 'Aufstieg']], { id: 'gsfigs', cls: 'gsfigs' }),
      UI.figs([[F.km(s.trackLengthM), 'Strecke'], [Z.vor(s.maxClimb) + ' m/s', 'Max. Steigen'], [String(s.thermalCount), 'Thermiken']], { id: 'gsfigs2', cls: 'gsfigs' }));

    /* --- 3D-Flug --- */
    const stage = Z.stageHtml(Z.bar3dHtml((t1 - t0) / 1000));
    body.append(UI.section('3D-Flug', h('div', { html: stage }), { id: 'gssec-3d' }));

    /* --- Höhenprofil --- */
    const prof = `<div class="gsprof" id="gsprof" role="img" aria-label="Höhenprofil des Flugs"><svg id="gsps" viewBox="0 0 1000 150" preserveAspectRatio="none" focusable="false"></svg>
      <span class="gsax gsax-hi" id="gsaxhi"></span><span class="gsax gsax-lo" id="gsaxlo"></span><span class="gsax gsax-t0" id="gsaxt0"></span><span class="gsax gsax-t1" id="gsaxt1"></span></div>
      <div class="gsleg"><span><i class="gsd gsl1"></i>Steigen ab +0,5 m/s</span><span><i class="gsd gsl0"></i>Gleiten</span><span><i class="gsd gsl2"></i>Sinken ab −2 m/s</span><span><i class="gsd gsdth"></i>Thermik</span></div>`;
    body.append(UI.section('Höhenprofil', h('div', { html: prof }), { id: 'gssec-prof' }));

    /* --- Flugdaten --- */
    const klein = x => `<small>${x}</small>`, row = (l, v, k) => `<div class="gsr"><dt>${l}</dt><dd>${v}${k ? klein(k) : ''}</dd></div>`;
    const daten = '<dl class="gsdl" id="gsdaten">' +
      row('Start', `${F.time(s.takeoffTimeMs)} · ${Z.hm(s.takeoffAlt)}`, F.koord(s.takeoffLat, s.takeoffLon, 4)) +
      row('Landung', `${F.time(s.landingTimeMs)} · ${Z.hm(s.landingAlt)}`, F.koord(s.landingLat, s.landingLon, 4)) +
      row('Flugdauer', F.dur(s.durationS)) +
      row('Höchster Punkt', Z.hm(s.maxAlt), `${Z.hmDiff(s.maxAlt - s.takeoffAlt)} über dem Start`) +
      row('Aufstieg', Z.hm(s.totalClimb)) +
      row('Strecke', F.km(s.trackLengthM)) +
      row('Luftlinie', F.km(s.straightDistM), 'Start bis Landung') +
      row('Größte Entfernung vom Start', F.km(s.maxDistFromTakeoffM)) +
      row('Max. Steigen', Z.vor(s.maxClimb) + ' m/s') +
      row('Max. Sinken', Z.vor(s.maxSink) + ' m/s') +
      (s.thermalCount ? row('Steigen in Thermiken', Z.vor(s.avgThermalClimb) + ' m/s', 'Durchschnitt') : '') +
      (s.glideRatio != null ? row('Gleitzahl', Z.zahl(s.glideRatio, 1), 'Durchschnitt aller Gleitphasen') : '') +
      row('Geschwindigkeit', Z.kmh(s.avgSpeedKmh), `Durchschnitt · ${Z.kmh(s.maxSpeedKmh)} Höchstwert`) +
      row('Kreisen', Z.prozent(s.circlingShare * 100)) +
      row('Gleiten', Z.prozent(s.glideShare * 100)) +
      row('Hangflug', Z.prozent((s.soaringS / Math.max(1, s.durationS)) * 100)) +
      row('Aufzeichnung', `${Z.zahl(fixes.length, 0)} Messpunkte`, `Abstand ${Z.zahl(takt, takt < 10 ? 1 : 0)} s`) +
      '</dl>';
    const hinweise =
      (s.detectedTakeoff ? '' : '<p class="muted small gsnote" id="gsnote-start">Start und Landung wurden nicht sicher erkannt. Die ganze Aufzeichnung gilt als Flug.</p>') +
      (takt > 5 ? '<p class="muted small gsnote" id="gsnote-grob">Die Strecke ist grob aufgezeichnet. Thermiken und Gleitzahl können deshalb abweichen.</p>' : '') +
      '<p class="muted small gsnote">Alle Werte sind aus den GPS-Daten berechnet (Schätzung).</p>';
    body.append(UI.section('Flugdaten', h('div', { html: daten + hinweise }), { id: 'gssec-daten' }));

    /* --- Thermiken --- */
    const vomStart = x => {
      const d = GsRechnung.distanceM(s.takeoffLat, s.takeoffLon, x.lat, x.lon), b = GsRechnung.bearing(s.takeoffLat, s.takeoffLon, x.lat, x.lon);
      return d < 50 ? 'am Start' : `${F.km(d)} ${Z.himmel(b)} vom Start`;
    }, richt = { LEFT: 'links', RIGHT: 'rechts', MIXED: 'gemischt' };
    const them = th.length
      ? '<ol class="gsthl" id="gsthl">' + th.map((x, i) =>
        `<li><button type="button" class="gsth" data-i="${i}" data-t="${fixes[x.startIdx].t}" aria-label="Thermik ${i + 1}: zum Zeitpunkt springen"><span class="gsthn">${i + 1}</span>
        <span class="gsthm"><b>${F.time(fixes[x.startIdx].t)}</b><span class="gsthv">${Z.hmDiff(x.gain)} · ${Z.vor(x.avgClimb)} m/s</span>${best.includes(i) ? '<span class="gsbest">beste</span>' : ''}</span>
        <small class="gsths">${F.dur(x.durationS)} · ${Z.zahl(x.turns, 1)} Kreise · ${richt[x.direction]} · ${vomStart(x)}</small></button></li>`).join('') + '</ol>'
      : '<p class="muted" id="gsthnone">In diesem Flug wurde keine Thermik erkannt.</p>';
    body.append(UI.section('Thermiken', h('div', { html: them }), { id: 'gssec-therm', sub: anz(th.length, 'Thermik', 'Thermiken') }));

    /* --- Streckenwertung und Wind (Schätzung), eingeklappt --- */
    const nm = { free: 'Freie Strecke', flat: 'Flaches Dreieck', fai: 'FAI-Dreieck' };
    const wr = wertung.length && wertung[0].km >= 0.3
      ? `<table class="gswt" id="gswt"><thead><tr><th scope="col">Wertung</th><th scope="col">Strecke</th><th scope="col">Punkte</th></tr></thead><tbody>${wertung.map((w, i) =>
        `<tr${i === 0 ? ' class="gsw0"' : ''}><th scope="row">${nm[w.kind]}</th><td>${F.km(w.km * 1000)}</td><td>${Z.zahl(w.points, 1)}</td></tr>`).join('')}</tbody></table><p class="muted small gsnote">Punkte nach den Faktoren von XContest (1,0 · 1,2 · 1,4 je km). Das ist eine Schätzung, keine offizielle Wertung.</p>`
      : '';
    const wd = wind
      ? `<div class="gswind" id="gswind"><span class="gswl">Wind</span> <b>${Z.himmel(wind.from)} ${Z.kmh(wind.kmh)}</b> <small>geschätzt aus dem Versatz der Thermikkreise (${anz(wind.n, 'Thermik', 'Thermiken')})</small></div>` : '';
    body.append(h('details', { class: 'gswert', id: 'gswert' }, h('summary', null, 'Streckenwertung und Wind (Schätzung)'),
      h('div', { html: wr || wd ? wr + wd : '<p class="muted">Für diesen Flug gibt es keine Wertung und keine Windschätzung.</p>' })));

    FlugAnsicht.profil(fixes, a, s, th);
    return FlugAnsicht.stage(t, fixes, a, s, body);
  },

  /** Höhenprofil: SVG in Variofarben, Thermiken hinterlegt, Zeitzeiger; Antippen und Ziehen springt zur Zeit */
  profil(fixes, a, s, th) {
    const i0 = s.takeoffIdx, i1 = s.landingIdx, t0 = fixes[i0].t, dt = Math.max(1, fixes[i1].t - t0), cols = GsRechnung.profil(fixes, a.vario, i0, i1, 600);
    let mn = 1e9, mx = -1e9;
    for (const c of cols) { mn = Math.min(mn, c.lo); mx = Math.max(mx, c.hi); }
    const H = 150, pad = 10, rg = Math.max(10, mx - mn), X = tm => ((tm - t0) / dt) * 1000, Y = alt => H - pad - ((alt - mn) / rg) * (H - 2 * pad);
    const pts = cols.map(c => [X(fixes[c.i].t), Y((c.lo + c.hi) / 2), GsRechnung.varioKlasse(c.v)]);
    let svg = `<path class="gsfl" d="M${pts[0][0].toFixed(1)},${H} ${pts.map(p => `L${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ')} L${pts[pts.length - 1][0].toFixed(1)},${H}Z"/>`;
    for (const x of th) svg += `<rect class="gsthr" x="${X(fixes[x.startIdx].t).toFixed(1)}" y="0" width="${Math.max(2, X(fixes[x.endIdx].t) - X(fixes[x.startIdx].t)).toFixed(1)}" height="${H}"/>`;
    let k = 0;
    while (k < pts.length - 1) {      // zusammenhängende Läufe gleicher Farbklasse in einem Pfad
      const c = pts[k][2]; let j = k;
      while (j + 1 < pts.length - 1 && pts[j + 1][2] === c) j++;
      svg += `<path class="gsl gsl${c}" d="M${pts.slice(k, j + 2).map(p => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' L')}"/>`;
      k = j + 1;
    }
    svg += `<line class="gscur" id="gscur" x1="0" x2="0" y1="0" y2="${H}"/>`;
    $('#gsps').innerHTML = svg;
    $('#gsaxhi').textContent = F.m(mx); $('#gsaxlo').textContent = F.m(mn); $('#gsaxt0').textContent = F.time(t0); $('#gsaxt1').textContent = F.time(fixes[i1].t);
  },

  /** 3D-Ansicht und Bedienung. Gibt die Aufräumfunktion zurück.
      opt (nur andere Sportarten, js/v-ski.js; ohne opt gilt alles wie beim Gleitschirm): opt.hooks = zusätzliche Hooks der 3D-Ansicht (Figur, Spur, Kamera, aufGelaende), opt.hud(z, set) = Lesefeld im Bild,
      opt.stil = {get(), key} (Kartenbild der Ansicht, gemerkt unter key; Vorgabe gsStil), opt.bereit(inst) = die 3D-Ansicht steht (2.55.0, Ski), opt.taste(e) = Tastendruck selbst behandeln (true = erledigt), opt.hinweise = {pilot, kino} Hinweistexte, opt.scrollen = false: ein Sprung in einer Liste scrollt nicht zur Bühne, opt.fehler = {gross, offline} Texte der einfachen Ansicht. */
  stage(t, fixes, a, s, body, opt) {
    opt = opt || {};
    const Z = FlugAnsicht, box = $('#gs3d'), st = $('#gsstage'), ov = $('#gsov'), msg = $('#gsmsg'), t0 = fixes[s.takeoffIdx].t, t1 = fixes[s.landingIdx].t;
    const set = (id, v) => { const e = document.getElementById(id); if (e && e.textContent !== v) e.textContent = v; };
    let inst = null, haltT = t0, gl = $('#gsgl'), glBenutzt = false, tot = false;
    window.GS_STAGE = null;
    /* Tempo: Faktor (Flugsekunden je Sekunde) bleibt in tempoF, unabhängig von Kamera, Pause und Neustart der Ansicht; gemerkt als Zahl */
    let tempoF = Z.wahl.tempo();
    const tempoText = f => (f === 1 ? 'Echtzeit' : `${Z.zahl(f, f < 10 && f % 1 ? 1 : 0)}×`);
    const tempoZeigen = mitRegler => {
      const r = $('#gsspd'), tx = tempoText(tempoF);
      if (mitRegler) r.value = String(GsRechnung.tempoStand(tempoF));
      set('gsspdv', tx); r.setAttribute('aria-valuetext', tx);
      document.querySelectorAll('#gsstufen .gstb').forEach(b => b.setAttribute('aria-pressed', String(+b.dataset.f === tempoF)));
      st.dataset.tempo = String(tempoF);
    };
    const tempoSetzen = (f, mitRegler, jetzt) => { tempoF = f; Z.merke('gsTempo', f, jetzt); if (inst) inst.speed = f; tempoZeigen(mitRegler); };
    tempoZeigen(true);
    $('#gsstyle').value = opt.stil ? opt.stil.get() : Z.wahl.stil();
    $('#gscam').value = Z.wahl.kamera();
    const hinweis = () => {      // Hinweis unter der Ansicht: je nach Kamera und Ansicht
      const terrain = !!inst && inst.kind === 'terrain', kam = $('#gscam').value;
      st.dataset.kamera = terrain ? kam : '';
      const hw = opt.hinweise || {}, teile = [terrain && kam === 'pilot' ? hw.pilot || Z.HINT_PILOT : terrain && kam === 'cine' ? hw.kino || Z.HINT_KINO : hw.sonst || Z.HINT, hw.hoehe || Z.HINT_HOEHE];
      if (opt.hinweisPlus) teile.push(opt.hinweisPlus);
      const orb = terrain && kam === 'orbit';
      for (const id of ['gshoch', 'gsflach']) { const b = document.getElementById(id); if (b) { b.disabled = !orb; b.hidden = !terrain; } }
      if (inst && !terrain) teile.push(Z.HINT_EINFACH);
      $('#gshint').innerHTML = teile.map(x => `<span>${x}</span>`).join(' ');
    };
    const frame = z => {      // Anzeige bei jedem Bild: Lesefeld, Regler, Zeit, Zeiger im Profil
      haltT = z.t;
      set('gshz', Z.ms((z.t - t0) / 1000));
      if (opt.hud) opt.hud(z, set);
      else {
        set('gsha', Z.hm(z.alt)); set('gshv', Z.vor(z.vario) + ' m/s');
        $('#gshgw').hidden = z.agl == null;
        if (z.agl != null) set('gshg', Z.hm(Math.max(0, z.agl)));
      }
      const f = (z.t - t0) / Math.max(1, t1 - t0);
      $('#gsseek').value = String(Math.round(f * 1000));
      set('gstime', `${Z.ms((z.t - t0) / 1000)} / ${Z.ms((t1 - t0) / 1000)}`);
      const c = $('#gscur'); if (c) { const x = (f * 1000).toFixed(1); c.setAttribute('x1', x); c.setAttribute('x2', x); }
      st.dataset.t = String(Math.round(z.t)); st.dataset.idx = String(z.idx);
    };
    const playIcon = on => {
      const b = $('#gsplay'); b.innerHTML = Ico.svg(on ? 'pause' : 'play', 24);
      const l = on ? 'Pause' : 'Abspielen'; b.setAttribute('aria-label', l); b.title = l; b.setAttribute('aria-pressed', String(on));
    };
    playIcon(false);
    const hooks = Object.assign({}, opt.hooks || {}, { onFrame: frame, onStop: () => playIcon(false), style: $('#gsstyle').value });
    const melde = (text, retry) => {
      msg.hidden = !text;
      msg.innerHTML = text ? `<span>${text}</span>${retry ? '<button type="button" class="btn sm" id="gsretry">Noch einmal versuchen</button>' : ''}` : '';
      if (retry && $('#gsretry')) $('#gsretry').onclick = () => starteGelaende();
    };
    const attr = () => { const e = document.getElementById('gsattr'); if (e && !tot) e.textContent = inst && inst.kind === 'terrain' ? inst.attribution() : ''; };      // nach dem Verlassen der Seite kann noch eine Antwort eintreffen
    const uebernehmen = neu => {
      if (inst) { haltT = inst.getT(); try { inst.destroy(); } catch (e) { /* egal */ } }
      inst = neu; GS_STAGE = inst; window.GS_STAGE = inst;
      inst.speed = tempoF; inst.setT(haltT); playIcon(false);
      $('#gscamw').hidden = $('#gsstylew').hidden = inst.kind !== 'terrain';
      st.dataset.ansicht = inst.kind === 'terrain' ? 'gelaende' : 'einfach';
      attr(); hinweis();
    };
    const einfach = (grund, retry) => {
      gl.hidden = true;
      const v = new GsView3D(ov, fixes, a.vario, s, hooks);
      uebernehmen(v); melde(grund, retry);
      if (opt.bereit) opt.bereit(v);
      v.now();
    };
    function starteGelaende() {
      if (tot) return;
      if (!Z.webgl()) return einfach('Dieses Gerät kann kein WebGL. Das 3D-Gelände ist nicht möglich, es gilt die einfache Ansicht ohne Gelände.', false);
      melde('Gelände wird geladen …', false);
      if (!inst) st.dataset.ansicht = 'laedt';
      if (glBenutzt) {      // ein beendeter WebGL-Kontext lässt sich auf derselben Leinwand nicht neu anlegen: frische Leinwand
        const n = document.createElement('canvas'); n.id = 'gsgl'; n.className = gl.className; gl.replaceWith(n); gl = n;
      }
      glBenutzt = true; gl.hidden = false;
      let fertig = false;
      const g = new GsTerrain3D(gl, ov, fixes, a.vario, s, Object.assign({}, hooks, {
        onReady: texOk => { if (tot) return; fertig = true; uebernehmen(g); melde(texOk ? '' : 'Das Kartenbild ist nicht erreichbar. Das Gelände wird ohne Karte gezeigt.', false); g.setMode($('#gscam').value); if (opt.bereit) opt.bereit(g); g.now(); },
        onFail: e => { if (fertig || tot) return; console.warn('Gelände:', e && e.message); g.destroy(); if (e && e.gross) einfach(opt.gross || 'Der Flug ist für das 3D-Gelände zu weit (mehr als 25 Höhenkacheln). Es gilt die einfache Ansicht ohne Gelände.', false); else einfach('Die Höhendaten sind nicht erreichbar (Internet nötig, wenn das Gelände noch nicht gemerkt ist). Es gilt die einfache Ansicht ohne Gelände.', true); },
        onStyleFail: () => { if (tot) return; melde('Das Satellitenbild ist nicht erreichbar.', false); const e = document.getElementById('gsstyle'); if (e) e.value = g.getStyle(); },
      }));
      GS_STAGE = g;
    }
    starteGelaende();

    /* Bedienung */
    const sk = $('#gsseek'), seek = ms => inst && inst.setT(ms);
    sk.oninput = () => seek(t0 + (+sk.value / 1000) * (t1 - t0));
    $('#gsplay').onclick = () => { if (!inst) return; inst.speed = tempoF; const on = !inst.isPlaying(); inst.play(on); playIcon(on); };
    $('#gsspd').oninput = () => tempoSetzen(GsRechnung.tempoVon(+$('#gsspd').value), false, false);
    $('#gsspd').onchange = () => Set_.set('gsTempo', tempoF).catch(() => {});
    $('#gsstufen').addEventListener('click', e => { const b = e.target.closest('.gstb'); if (b) tempoSetzen(+b.dataset.f, true, true); });
    $('#gscam').onchange = () => { Z.merke('gsKamera', $('#gscam').value, true); if (inst) inst.setMode($('#gscam').value); hinweis(); };
    $('#gsstyle').onchange = () => { Z.merke(opt.stil ? opt.stil.key : 'gsStil', $('#gsstyle').value, true); if (inst && inst.kind === 'terrain') inst.setStyle($('#gsstyle').value).then(attr); };
    $('#gszoomin').onclick = () => inst && inst.zoomBy(1.3);
    $('#gszoomout').onclick = () => inst && inst.zoomBy(1 / 1.3);
    $('#gsreset').onclick = () => inst && inst.resetView();
    /* Vollbild (2.53.0, Baustein js/v-vollbild.js): die ganze Seite als fixierte Ebene, in der App ohne Systemleisten (Native „fullscreen“), die Bedienung liegt über dem Bild und blendet sich aus */
    const vb = new Vollbild3D({
      box, bild: st, knopf: $('#gsfs'), bedienung: [$('#gsctl'), $('#gstools'), $('#skifbar')], zurueck: '__gsVoll',
      onGroesse: () => { if (inst && !inst.isDead()) inst.resize(); },
      onAender: on => { st.dataset.vollbild = String(on); if (on) st.focus({ preventScroll: true }); },
      tippEigen: () => !!inst && inst.kind === 'terrain' && inst.getMode() === 'cine',
      doppel: () => { if (inst && inst.kind === 'terrain' && inst.getMode() === 'orbit') inst.resetView(); },
    });
    st.dataset.vollbild = 'false';
    window.GS_VOLL = vb;
    $('#gshoch').onclick = () => inst && inst.exaggerate && inst.exaggerate(1.3);
    $('#gsflach').onclick = () => inst && inst.exaggerate && inst.exaggerate(1 / 1.3);
    st.addEventListener('keydown', e => {
      if (!inst) return;
      const k = e.key;
      if (k === 'Escape' && vb.istAn()) return (e.preventDefault(), vb.beenden());
      if (opt.taste && opt.taste(e)) return;      // 2.55.0: die Ski-Seite behandelt die Tasten von Tagesübersicht und Tagesfilm selbst
      const m = { ArrowLeft: [-0.12, 0], ArrowRight: [0.12, 0], ArrowUp: [0, -0.06], ArrowDown: [0, 0.06] }[k];
      if (m) return (e.preventDefault(), inst.turn(m[0], m[1]));
      if (k === '+' || k === '=') return (e.preventDefault(), inst.zoomBy(1.2));
      if (k === '-' || k === '_') return (e.preventDefault(), inst.zoomBy(1 / 1.2));
      if (k === 'Home') return (e.preventDefault(), inst.resetView());
      if (k === ' ') return (e.preventDefault(), $('#gsplay').click());
    });
    let ro = null;
    if (window.ResizeObserver) {
      let fr = 0;
      ro = new ResizeObserver(() => { cancelAnimationFrame(fr); fr = requestAnimationFrame(() => inst && !inst.isDead() && st.isConnected && inst.resize()); });
      ro.observe(st);
    }
    /* Profil: Antippen/Ziehen setzt die Zeit; die Zeilen der Thermik-Liste springen zum Beginn der Thermik */
    const prof = $('#gsprof');
    let drag = false;
    const aufProfil = e => { const r = prof.getBoundingClientRect(); seek(t0 + Math.max(0, Math.min(1, (e.clientX - r.left) / Math.max(1, r.width))) * (t1 - t0)); };
    prof.addEventListener('pointerdown', e => { drag = true; try { prof.setPointerCapture(e.pointerId); } catch (x) { /* egal */ } aufProfil(e); });
    prof.addEventListener('pointermove', e => drag && aufProfil(e));
    prof.addEventListener('pointerup', () => (drag = false));
    prof.addEventListener('pointercancel', () => (drag = false));
    $('#gsbody').addEventListener('click', e => {
      const b = e.target.closest('.gsth'); if (!b) return;
      seek(+b.dataset.t || t0);
      const r = st.getBoundingClientRect();
      if (opt.scrollen !== false && (r.top < 0 || r.bottom > innerHeight)) st.scrollIntoView({ block: 'nearest' });
    });
    /* Aufräumen beim Verlassen der Seite: Ansicht beenden, Vollbild und Wiedergabe lösen */
    return () => {
      tot = true;
      if (ro) ro.disconnect();
      if (inst) { try { inst.destroy(); } catch (e) { /* egal */ } }
      inst = null; GS_STAGE = null; window.GS_STAGE = null;
      vb.destroy(); window.GS_VOLL = null; window.__gsVoll = null;
    };
  },
};
let GS_STAGE = null;      // laufende 3D-Ansicht (Tests und Aufräumen)
