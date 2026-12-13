'use strict';
/* Ski Alpin (2.54.0): Sonderansicht „Ski“ (#/tour/<id>/ski) – gleiche Namen und gleiches Bedienmuster wie in Meine Touren 3.108.0 (Leitfaden: Regel „Ski-Ansicht“, dort Regel 41).
   Gilt für Touren mit der Sportart Ski alpin (Schlüssel „skialpin“; steht eine Liste darin, zählt er, sobald „skialpin“ dabei ist), gemachte Touren. Aufbau wie die Flug-Ansicht der Gleitschirmflüge (js/v-gleitschirm.js):
   Die Tourseite bekommt nur die Einstiegskarte „Ski“ (SkiAnsicht.eintrag, aufgerufen in js/v-tours.js, Knopf „Abfahrten ansehen ›“); die Unterseite liest die Strecke in voller Auflösung aus den Aufzeichnungsdaten
   (Tours.points mit Originalhöhen, nicht die gekürzte Anzeige-Strecke) und rechnet auf dem Gerät (js/calc-ski.js): Kennzahlen · Karte mit farbigen Abfahrten (Farbe nach Gefälle, Geschwindigkeit oder Abfahrt,
   Lifte grau gestrichelt, Legende mit Form und Linienbreite für Farbfehlsichtige) · Liste der Abfahrten (Antippen hebt auf der Karte hervor und springt in der 3D-Ansicht) · 3D-Abfahrten (die Bühne der Flug-Seite
   mit Skifahrer-Sicht, Kino und der Figur js/v-ski-figur.js) · Höhenprofil · Tagesbilanz · Lifte. Alles Ausgewertete ist eine Schätzung aus den GPS-Daten. Die Höhe stammt aus der Aufzeichnung (Uhr); die Spur wird
   nur zur Darstellung ans Gelände angepasst. Texte aus Daten (Tourname) werden nur als Text eingesetzt. */
const SkiAnsicht = {
  KEINE: {
    'keine-zeit': 'Die Strecke dieser Tour hat keine Zeitangaben. Ohne Zeit lässt sich der Skitag nicht auswerten.',
    'keine-hoehe': 'Die Strecke dieser Tour hat keine Höhenangaben. Ohne Höhe lässt sich der Skitag nicht auswerten.',
    'zu-wenig': 'Die Strecke dieser Tour hat zu wenige Punkte für eine Ski-Auswertung.',
    'kein-ski': 'Die Aufzeichnung zeigt keinen Skitag: Sie ist zu kurz oder die Höhe ändert sich kaum.',
    'keine-abfahrt': 'In der Aufzeichnung wurde keine Abfahrt erkannt.',
    keine: 'Für diese Tour liegt keine Strecke vor.',
  },
  HINT_PILOT: 'Skifahrer-Sicht: Der Blick geht in Fahrtrichtung. Ziehen schaut sich um, zwei Finger zoomen, „Ansicht zurücksetzen“ richtet den Blick wieder nach vorn.',
  HINT_KINO: 'Kino: Die Kamera wechselt alle paar Sekunden die Einstellung, immer am Boden. Ein Tipp aufs Bild springt zur nächsten.',
  HINT_SONST: 'Ziehen dreht und neigt (beim Umkreisen), zwei Finger zoomen.',
  HINT_GELAENDE: 'Das Gelände ist überhöht dargestellt.',
  HINT_BODEN: 'Die Spur liegt für die Darstellung auf dem Schnee des Geländemodells; die Höhenwerte stammen aus der Datei.',
  STIL: { label: 'Gelände', opts: [['schnee', 'Schnee'], ['map', 'Karte'], ['sat', 'Satellit']] },
  STILE: ['schnee', 'map', 'sat'],
  GROSS: 'Der Skitag ist für das 3D-Gelände zu weit (mehr als 25 Höhenkacheln). Es gilt die einfache Ansicht ohne Gelände.',
  STUFEN: [
    { n: 'grün', bis: 'bis 15 %' },
    { n: 'blau', bis: '15 bis 25 %' },
    { n: 'rot', bis: '25 bis 40 %' },
    { n: 'schwarz', bis: 'ab 40 %' },
  ],
  TEMPO: ['unter 20 km/h', '20 bis 40 km/h', '40 bis 60 km/h', 'ab 60 km/h'],
  LIFT: { seilbahn: 'Seilbahn', gondel: 'Gondel oder Sessellift', schlepp: 'Schlepplift oder Sessellift' },
  ABSCHNITT: ['Abfahrt', 'Lift', 'Pause', 'Zwischenstück', 'Fahrt'],
  MODI: ['gefaelle', 'tempo', 'abfahrt'],
  S: null,      // Zustand der geöffneten Seite: {A, t, modus, spur, sel, map, layer, selLayer, bounds, …}

  /** Gilt die Sonderansicht für diese Tour? (Rechnung: SkiRechnung.istSki) */
  istSki: t => SkiRechnung.istSki(t),

  /** Einstiegskarte auf der Tourseite (nur bei Skitagen, Sportart Ski alpin): lädt keine Daten, zeigt nur den Weg zur Unterseite (und zur allgemeinen 3D-Strecke). Sonst null. */
  eintrag(t) {
    if (!SkiRechnung.istSki(t)) return null;
    const id = encodeURIComponent(String(t.id));
    return h('section', { class: 'sec gsein skiein', id: 'skiein', 'aria-labelledby': 'skieh' },
      h('span', { class: 'gseic', html: Ico.svg('skialpin', 26) }),
      h('div', { class: 'gseb' }, h('h3', { id: 'skieh' }, 'Ski'), h('p', { class: 'muted small' }, 'Abfahrten, Lifte, Geschwindigkeit, Gefälle und 3D-Abfahrten dieses Skitags')),
      h('a', { class: 'btn', id: 'skigo', href: '#/tour/' + id + '/ski' }, 'Abfahrten ansehen ›'),
      h('a', { class: 'btn sm', id: 'ski3dl', href: '#/flug/' + id, title: 'Die Strecke im 3D-Gelände ansehen' }, '3D-Strecke'));
  },

  /* ---------- Formate (Zahl und Einheit mit geschütztem Leerzeichen, Leitfaden Regel 10) ---------- */
  zahl: (v, d) => FlugAnsicht.zahl(v, d),
  kmh: k => FlugAnsicht.zahl(k, 0) + ' km/h',
  pct: p => FlugAnsicht.zahl(p, 0) + ' %',
  grad: g => FlugAnsicht.zahl(g, 0) + '°',
  gefaelle: (p, g) => SkiAnsicht.pct(p) + ' (' + SkiAnsicht.grad(g) + ')',
  sym: (stufe, farbe) => `<i class="skisym sk${stufe}" style="background:${farbe}" aria-hidden="true"></i>`,
  stufeHtml: s => `<span class="skistufe">${SkiAnsicht.sym(s, SkiRechnung.FARBEN_GEF[s])}<span>${SkiAnsicht.STUFEN[s].n}</span></span>`,

  /** Legende zur Einfärbung: Form (Kreis, Quadrat, Dreieck, Raute) und Name neben der Farbe, dazu die Breite der Linie; Lifte gestrichelt */
  legendeHtml(modus) {
    const R = SkiRechnung, Z = SkiAnsicht;
    let li = '';
    if (modus === 'gefaelle') li = Z.STUFEN.map((s, i) => `<li>${Z.sym(i, R.FARBEN_GEF[i])}<span class="skilt"><b>${s.n}</b> <small>${s.bis}</small></span></li>`).join('');
    else if (modus === 'tempo') li = Z.TEMPO.map((s, i) => `<li><i class="skisw" style="background:${R.FARBEN_TEMPO[i]};height:${3 + i * 1.5}px" aria-hidden="true"></i><span class="skilt"><small>${s}</small></span></li>`).join('');
    else li = `<li><span class="skipal" aria-hidden="true">${R.FARBEN_AB.map(c => `<i style="background:${c}"></i>`).join('')}</span><span class="skilt"><small>Farbe je Abfahrt, die Nummer steht an der Karte</small></span></li>`;
    return li + '<li><i class="skisw skiswl" aria-hidden="true"></i><span class="skilt"><b>Lift</b> <small>gestrichelt</small></span></li>';
  },
  farbeHtml: id => `<label class="gsol skifarbe"><span>Farbe</span><select id="${id}" class="skimod"><option value="gefaelle">Gefälle</option><option value="tempo">Geschwindigkeit</option><option value="abfahrt">Abfahrt</option></select></label>`,
  wahl: () => (SkiAnsicht.MODI.includes(Set_.get('skiFarbe')) ? Set_.get('skiFarbe') : 'gefaelle'),
  /** Gelände der 3D-Ansicht (Einstellung skiStil): Schnee (Vorgabe, ohne Kartenbild), Karte oder Satellit (stark entsättigt, nur zur Orientierung) */
  stil: () => (SkiAnsicht.STILE.includes(Set_.get('skiStil')) ? Set_.get('skiStil') : 'schnee'),
  /** Spur der Rechnung mit hellem Schnee angepasst: dunkler Rand statt des weißen (auf Schnee unsichtbar) */
  spurWinter: spur => Object.assign(spur, { halo: 'rgba(8,20,40,.82)' }),

  /** Die Seite #/tour/<id>/ski. Gibt die Aufräumfunktion zurück (beendet 3D-Ansicht und Karte). */
  async seite(root, id) {
    const t = await DB.get('tours', id);
    if (!t) { root.append(topbar('Ski', { back: true }), UI.empty({ title: 'Diese Tour gibt es nicht mehr', actions: [h('a', { class: 'btn', href: '#/' }, 'Zur Tourenliste')] })); return; }
    const gen = Nav.gen, kopf = topbar('Ski', { back: true });
    const body = h('div', { class: 'pad gsbody skibody', id: 'gsbody' });
    root.append(kopf, body);
    body.append(h('p', { class: 'muted', id: 'gsload', role: 'status' }, 'Skitag wird geladen …'));
    const stopp = (titel, text) => {
      body.innerHTML = '';
      body.append(UI.empty({ title: titel, text, cls: 'gskeine' }));
      const e = body.querySelector('.empty'); e.id = 'gskeine'; e.setAttribute('role', 'status');
      e.append(h('div', { class: 'col' }, h('a', { class: 'btn', href: '#/tour/' + encodeURIComponent(String(t.id)) }, '‹ Zurück zur Tour')));
    };
    if (!SkiRechnung.istSki(t)) { stopp('Kein Skitag', 'Die Ski-Ansicht gibt es nur für Touren mit der Sportart Ski alpin. Auf der Tour änderst du die Sportart mit „Sportart ändern …“.'); return; }
    const pts = await Tours.points(t.id, { original: true });      /* die Höhe der Aufzeichnung (Uhr), nicht die per „Höhe korrigieren“ gespeicherte Geländehöhe */
    if (gen !== Nav.gen) return;
    const p = SkiRechnung.ausPunkte(pts), pr = SkiRechnung.pruefe(p);
    if (!pr.ok) { stopp('Keine Skidaten', SkiAnsicht.KEINE[pr.grund] || SkiAnsicht.KEINE.keine); return; }
    const A = SkiRechnung.analyze(p.fixes);
    if (!A.abfahrten.length) { stopp('Keine Skidaten', SkiAnsicht.KEINE['keine-abfahrt']); return; }
    if (gen !== Nav.gen) return;
    return SkiAnsicht.bauen(body, t, A);
  },

  bauen(body, t, A) {
    const Z = SkiAnsicht, S = A.summary, fixes = A.fixes, t0 = fixes[A.startIdx].t, t1 = fixes[A.endeIdx].t, dauerS = (t1 - t0) / 1000;
    body.innerHTML = '';
    body.append(h('div', { class: 'gssub' }, h('b', null, t.name), h('span', { class: 'muted small' }, Sports.label(t.sport) + ' · ' + F.date(t.start))));

    /* --- Kennzahlen --- */
    body.append(UI.figs([[Z.zahl(S.abfahrtAnzahl, 0), 'Abfahrten'], [F.m(S.abstiegM), 'Abstieg'], [F.km(S.pistenM), 'Strecke Abfahrten']], { id: 'skifigs', cls: 'gsfigs skifigs' }),
      UI.figs([[Z.kmh(S.vMaxKmh), 'Höchste Geschwindigkeit'], [Z.pct(S.gefMaxPct), 'Steilstes Gefälle'], [Z.zahl(S.liftAnzahl, 0), 'Lifte']], { id: 'skifigs2', cls: 'gsfigs skifigs' }));

    /* --- Karte --- */
    const karte = `<div class="skiktl">${Z.farbeHtml('skimod')}<button type="button" class="btn sm" id="skiall" hidden>Ganzen Tag zeigen</button></div>
      <ul class="skileg" id="skileg" aria-label="Legende"></ul>
      <div class="skimap" id="skimap" role="group" aria-label="Karte der Abfahrten"></div>
      <p class="muted small gshint" id="skimaphint">Eine Abfahrt in der Liste oder auf der Karte antippen hebt sie hervor.</p>`;
    body.append(UI.section('Karte', h('div', { html: karte }), { id: 'skisec-map', sub: F.km(S.gesamtM) }));

    /* --- Abfahrten --- */
    const liste = '<ol class="gsthl skiabl" id="skiabl">' + A.abfahrten.map((s, i) => {
      const best = (S.schnellste === s ? '<span class="gsbest">schnellste</span>' : '') + (S.steilste === s ? '<span class="gsbest">steilste</span>' : '') + (S.laengste === s ? '<span class="gsbest">längste</span>' : '');
      return `<li><button type="button" class="gsth skiab" id="skiab-${s.nr}" data-i="${i}" data-t="${s.t0}" aria-pressed="false" aria-label="Abfahrt ${s.nr}: zum Zeitpunkt springen"><span class="gsthn">${s.nr}</span>
        <span class="gsthm"><b>${F.time(s.t0)}</b><span class="gsthv">${F.km(s.streckeM)} · ${F.m(s.verlustM)} Abstieg</span>${Z.stufeHtml(s.stufe)}${best}</span>
        <small class="gsths"><span>Geschwindigkeit Ø ${Z.kmh(s.vAvgKmh)}</span> · <span>max. ${Z.kmh(s.vMaxKmh)}</span> · <span>Gefälle Ø ${Z.gefaelle(s.gefMittelPct, s.gefMittelGrad)}</span> · <span>max. ${Z.gefaelle(s.gefMaxPct, s.gefMaxGrad)}</span>${s.luecke ? ' · <span class="skiluecke">enthält eine Lücke</span>' : ''}</small></button></li>`;
    }).join('') + '</ol>';
    body.append(UI.section('Abfahrten', h('div', { html: liste }), { id: 'skisec-ab', sub: anz(S.abfahrtAnzahl, 'Abfahrt', 'Abfahrten') }));

    /* --- 3D-Abfahrten --- */
    const hud = '<span><i>Zeit</i> <b id="gshz">0:00</b></span><span><i>Abschnitt</i> <b id="skihabs">–</b></span><span><i>Höhe</i> <b id="gsha">–</b></span><span><i>Geschwindigkeit</i> <b id="gshv">–</b></span><span id="gshgw" hidden><i>Gefälle</i> <b id="gshg">–</b></span>';
    const stage = FlugAnsicht.stageHtml(FlugAnsicht.bar3dHtml(dauerS, { pilot: 'Skifahrer-Sicht', opt: Z.farbeHtml('skimod3'), stil: Z.STIL }),
      { label: '3D-Abfahrten', hud, hint: `<span>${Z.HINT_SONST}</span> <span>${Z.HINT_GELAENDE}</span> <span>${Z.HINT_BODEN}</span>` });
    body.append(UI.section('3D-Abfahrten', h('div', { html: stage + '<ul class="skileg" id="skileg3" aria-label="Legende"></ul>' }), { id: 'skisec-3d' }));

    /* --- Höhenprofil --- */
    const prof = `<div class="gsprof" id="gsprof" role="img" aria-label="Höhenprofil des Skitags"><svg id="gsps" viewBox="0 0 1000 150" preserveAspectRatio="none" focusable="false"></svg>
      <span class="gsax gsax-hi" id="gsaxhi"></span><span class="gsax gsax-lo" id="gsaxlo"></span><span class="gsax gsax-t0" id="gsaxt0"></span><span class="gsax gsax-t1" id="gsaxt1"></span></div>
      <ul class="skileg" id="skileg2" aria-label="Legende"></ul>`;
    body.append(UI.section('Höhenprofil', h('div', { html: prof }), { id: 'skisec-prof' }));

    /* --- Tagesbilanz --- */
    const klein = x => `<small>${x}</small>`, row = (l, v, k) => `<div class="gsr"><dt>${l}</dt><dd>${v}${k ? klein(k) : ''}</dd></div>`;
    const nr = (s, w) => (s ? `<span>Abfahrt</span> ${s.nr} · ${w}` : '–'), mitA = S.abfahrtAnzahl > 0, takt = GsRechnung.takt(fixes);
    const daten = '<dl class="gsdl" id="skidaten">' +
      row('Dauer', F.dur(S.dauerS), `${F.time(t0)} <span>bis</span> ${F.time(t1)}`) +
      row('Aktive Zeit', F.dur(S.aktivS), '<span>Dauer ohne Pausen</span>') +
      row('Auf der Piste', F.dur(S.abfahrtS), '<span>in den Abfahrten</span>') +
      row('Im Lift', F.dur(S.liftS)) +
      row('Pausen', F.dur(S.pauseS)) +
      row('Übrige Zeit', F.dur(S.zwischenS + S.fahrtS), '<span>Zwischenstücke und Fahrten</span>') +
      row('Abfahrten', Z.zahl(S.abfahrtAnzahl, 0)) +
      row('Lifte', Z.zahl(S.liftAnzahl, 0)) +
      row('Abstieg', F.m(S.abstiegM), '<span>Summe der Abfahrten</span>') +
      row('Aufstieg in Liften', F.m(S.liftAufstiegM)) +
      row('Strecke Abfahrten', F.km(S.pistenM)) +
      row('Strecke gesamt', F.km(S.gesamtM)) +
      (mitA ? row('Längste Abfahrt', nr(S.laengste, F.km(S.laengste.streckeM))) : '') +
      (mitA ? row('Schnellste Abfahrt', nr(S.schnellste, Z.kmh(S.schnellste.vMaxKmh))) : '') +
      (mitA ? row('Steilste Abfahrt', nr(S.steilste, Z.gefaelle(S.steilste.gefMaxPct, S.steilste.gefMaxGrad))) : '') +
      (mitA ? row('Größter Abstieg', nr(S.groessteHoehe, F.m(S.groessteHoehe.verlustM))) : '') +
      row('Höchster Punkt', F.m(S.hoechstM)) +
      row('Tiefster Punkt', F.m(S.tiefstM)) +
      row('Aufzeichnung', `${Z.zahl(fixes.length, 0)} Messpunkte`, `Abstand ${Z.zahl(takt, takt < 10 ? 1 : 0)} s`) +
      '</dl>';
    const hinweise = (S.luecken ? '<p class="muted small gsnote" id="skinote-luecke">In der Aufzeichnung fehlen Stücke. Dort sind Strecke und Geschwindigkeit nur geschätzt.</p>' : '') +
      '<p class="muted small gsnote">Alle Werte sind aus den GPS-Daten berechnet (Schätzung). Die Farbe einer Abfahrt folgt dem Gefälle (grün bis 15 %, blau bis 25 %, rot bis 40 %, darüber schwarz); sie muss nicht die Farbe der ausgeschilderten Piste sein.</p>' +
      '<p class="muted small gsnote">Es gilt die Höhe aus der Aufzeichnung (Uhr).</p>';
    body.append(UI.section('Tagesbilanz', h('div', { html: daten + hinweise }), { id: 'skisec-bilanz' }));

    /* --- Lifte (eingeklappt) --- */
    const lifte = A.lifte.length
      ? '<ol class="gsthl skilifte" id="skilifte">' + A.lifte.map((s, i) => `<li><button type="button" class="gsth skili" data-i="${i}" data-t="${s.t0}" aria-label="Lift ${s.nr}: zum Zeitpunkt springen"><span class="gsthn skin2">${s.nr}</span>
        <span class="gsthm"><b>${F.time(s.t0)}</b><span class="gsthv">${F.m(s.gewinnM)} Aufstieg</span><span class="skistufe"><span>${Z.LIFT[s.liftArt]}</span></span></span>
        <small class="gsths"><span>${F.dur(s.dauerS)}</span> · <span>${F.km(s.streckeM)}</span>${s.luecke ? ' · <span class="skiluecke">enthält eine Lücke</span>' : ''}</small></button></li>`).join('') +
        '</ol><p class="muted small gsnote">Die Art des Lifts ist aus der Geschwindigkeit geschätzt.</p>'
      : '<p class="muted" id="skilinone">An diesem Tag wurde kein Lift erkannt.</p>';
    body.append(h('details', { class: 'gswert skilift', id: 'skili' }, h('summary', null, 'Lifte · ' + anz(S.liftAnzahl, 'Lift', 'Lifte')), h('div', { html: lifte })));

    const Q = { A, t, t0, t1, modus: Z.wahl(), spur: {}, sel: -1, map: null, layer: null, selLayer: null, bounds: null, stageEnde: null, tot: false };
    Z.S = Q;
    Object.assign(Q.spur, Z.spurWinter(SkiRechnung.spur(A, Q.modus)));
    Z.karte();
    Z.farbe(Q.modus, true);
    Z.stage();
    Z.bedienung();
    return () => {
      Q.tot = true;
      if (Q.stageEnde) Q.stageEnde();
      if (Q.map) MapKit.abbauen(Q.map);
      Q.map = null;
      if (Z.S === Q) Z.S = null;
    };
  },

  /* ---------- Farbe (Gefälle, Geschwindigkeit, Abfahrt) ---------- */
  farbe(modus, erst) {
    const Z = SkiAnsicht, Q = Z.S;
    if (!Q) return;
    Q.modus = modus;
    Set_.v.skiFarbe = modus; Set_.set('skiFarbe', modus).catch(() => {});
    Object.assign(Q.spur, Z.spurWinter(SkiRechnung.spur(Q.A, modus)));
    for (const id of ['skimod', 'skimod3']) { const e = document.getElementById(id); if (e) e.value = modus; }
    for (const id of ['skileg', 'skileg2', 'skileg3']) { const e = document.getElementById(id); if (e) e.innerHTML = Z.legendeHtml(modus); }
    if (!erst) {
      Z.zeichne();
      const g = window.GS_STAGE;
      if (g && g.setSpur) g.setSpur(Q.spur);
    }
    Z.profil();
  },

  /* ---------- Karte ---------- */
  karte() {
    const Q = SkiAnsicht.S, A = Q.A, fx = A.fixes;
    Q.map = MapKit.create(document.getElementById('skimap'));
    const bb = [];
    for (let i = A.startIdx; i <= A.endeIdx; i++) bb.push([fx[i].lat, fx[i].lon]);
    Q.bounds = L.latLngBounds(bb).pad(0.08);
    Q.map.fitBounds(Q.bounds);
    Q.layer = L.layerGroup().addTo(Q.map);
    Q.selLayer = L.layerGroup().addTo(Q.map);
    SkiAnsicht.zeichne();
  },
  /** Linienzüge nach Klasse: erst Rand (hell), dann Farbe; Lifte grau gestrichelt, Nummern an den Abfahrten */
  zeichne() {
    const Z = SkiAnsicht, Q = Z.S;
    if (!Q || !Q.layer) return;
    const A = Q.A, fx = A.fixes, sp = Q.spur;
    Q.layer.clearLayers();
    const runs = [];
    let a = A.startIdx;
    for (let i = A.startIdx + 1; i <= A.endeIdx + 1; i++) {
      if (i > A.endeIdx || sp.cls[i] !== sp.cls[a] || A.kindIdx[i] !== A.kindIdx[a] || A.abNr[i] !== A.abNr[a]) {
        runs.push([a, Math.min(i, A.endeIdx), sp.cls[a], A.kindIdx[a], A.abNr[a]]);
        a = i;
      }
    }
    const pts = (i0, i1) => {
      const o = []; let last = null;
      for (let i = i0; i <= i1; i++) {
        const p = fx[i];
        if (last && i < i1 && Math.abs(p.lat - last.lat) < 2e-5 && Math.abs(p.lon - last.lon) < 3e-5) continue;      // etwa 2 m: nichts Neues
        o.push([p.lat, p.lon]); last = p;
      }
      return o;
    };
    const sichtbar = r => r[3] === 0 || r[3] === 1 || r[3] === 3 || r[3] === 4;      // Pausen (Stand) bekommen keinen Strich
    for (const stufe of [3, 4, 1, 0]) {      // erst Zwischenstücke und Lifte, dann Abfahrten (oben)
      for (const r of runs) {
        if (r[3] !== stufe || !sichtbar(r) || r[1] <= r[0]) continue;
        const lat = pts(r[0], r[1]), w = sp.breite[r[2]] || 3, ab = r[3] === 0;
        if (lat.length < 2) continue;
        L.polyline(lat, { color: '#ffffff', weight: w + 3, opacity: 0.85, interactive: false, lineCap: 'round', lineJoin: 'round' }).addTo(Q.layer);
        const pl = L.polyline(lat, { color: sp.farben[r[2]], weight: w, opacity: 1, dashArray: sp.strich[r[2]] ? '8 7' : null, lineCap: 'round', lineJoin: 'round', interactive: ab });
        if (ab) pl.on('click', () => Z.springe(r[4] - 1, 'karte'));
        pl.addTo(Q.layer);
      }
    }
    for (const s of A.abfahrten) {
      const p = fx[s.a], m = L.marker([p.lat, p.lon], { icon: L.divIcon({ className: 'skinr', html: `<span>${s.nr}</span>`, iconSize: [26, 26], iconAnchor: [13, 13] }), keyboard: false, title: 'Abfahrt ' + s.nr });
      m.on('click', () => Z.springe(s.nr - 1, 'karte'));
      m.addTo(Q.layer);
    }
    Z.hebe();
  },
  /** Gewählte Abfahrt hervorheben (breite helle Linie mit Rand darunter) und die Karte darauf einpassen */
  hebe(passen) {
    const Q = SkiAnsicht.S;
    if (!Q || !Q.selLayer || !Q.map) return;
    Q.selLayer.clearLayers();
    const all = document.getElementById('skiall');
    if (all) all.hidden = Q.sel < 0;
    document.querySelectorAll('#skiabl .skiab').forEach(b => b.setAttribute('aria-pressed', String(+b.dataset.i === Q.sel)));
    if (Q.sel < 0) { if (passen) Q.map.fitBounds(Q.bounds); return; }
    const s = Q.A.abfahrten[Q.sel], lat = [];
    for (let i = s.a; i <= s.e; i++) lat.push([Q.A.fixes[i].lat, Q.A.fixes[i].lon]);
    L.polyline(lat, { color: '#000000', weight: 14, opacity: 0.55, interactive: false, lineCap: 'round' }).addTo(Q.selLayer);
    L.polyline(lat, { color: '#ffd400', weight: 10, opacity: 0.95, interactive: false, lineCap: 'round' }).addTo(Q.selLayer);
    Q.selLayer.eachLayer(l => l.bringToBack && l.bringToBack());
    if (passen) Q.map.fitBounds(L.latLngBounds(lat).pad(0.25), { maxZoom: 17 });
  },
  /** Eine Abfahrt wählen (Liste, Karte oder Marke): Karte hebt sie hervor, die 3D-Ansicht springt an ihren Anfang; nochmal antippen hebt die Wahl auf */
  springe(i, aus) {
    const Z = SkiAnsicht, Q = Z.S;
    if (!Q || i < 0 || i >= Q.A.abfahrten.length) return;
    Q.sel = Q.sel === i && aus !== 'karte' ? -1 : i;
    Z.hebe(true);
    if (Q.sel >= 0 && window.GS_STAGE) window.GS_STAGE.setT(Q.A.abfahrten[Q.sel].t0);
    const m = document.getElementById('skimap');
    if (m && Q.sel >= 0) { const r = m.getBoundingClientRect(); if (r.top < 0 || r.bottom > innerHeight) m.scrollIntoView({ block: 'nearest' }); }
  },

  /* ---------- Höhenprofil ---------- */
  profil() {
    const Q = SkiAnsicht.S, A = Q.A, sp = Q.spur, e = document.getElementById('gsps');
    if (!e) return;
    const i0 = A.startIdx, i1 = A.endeIdx, dt = Math.max(1, Q.t1 - Q.t0), cols = SkiRechnung.profil(A, i0, i1, 700);
    let mn = 1e9, mx = -1e9;
    for (const c of cols) { mn = Math.min(mn, c.lo); mx = Math.max(mx, c.hi); }
    const H = 150, pad = 10, rg = Math.max(10, mx - mn), X = tm => ((tm - Q.t0) / dt) * 1000, Y = alt => H - pad - ((alt - mn) / rg) * (H - 2 * pad);
    const pts = cols.map(c => [X(A.fixes[c.i].t), Y((c.lo + c.hi) / 2), sp.cls[c.i], c.kind]);
    let svg = `<path class="gsfl" d="M${pts[0][0].toFixed(1)},${H} ${pts.map(p => `L${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ')} L${pts[pts.length - 1][0].toFixed(1)},${H}Z"/>`;
    let k = 0;
    while (k < pts.length - 1) {
      const c = pts[k][2], kd = pts[k][3];
      let j = k;
      while (j + 1 < pts.length - 1 && pts[j + 1][2] === c && pts[j + 1][3] === kd) j++;
      if (kd !== 2) svg += `<path class="skil${kd === 1 ? ' skili2' : ''}" stroke="${sp.farben[c]}" stroke-width="${kd === 0 ? 3 : 2}"${sp.strich[c] ? ' stroke-dasharray="6 5"' : ''} d="M${pts.slice(k, j + 2).map(p => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' L')}"/>`;
      k = j + 1;
    }
    svg += `<line class="gscur" id="gscur" x1="0" x2="0" y1="0" y2="${H}"/>`;
    e.innerHTML = svg;
    document.getElementById('gsaxhi').textContent = F.m(mx);
    document.getElementById('gsaxlo').textContent = F.m(mn);
    document.getElementById('gsaxt0').textContent = F.time(Q.t0);
    document.getElementById('gsaxt1').textContent = F.time(Q.t1);
  },

  /* ---------- 3D (Bühne der Flug-Seite mit Hooks für Ski) ---------- */
  stage() {
    const Z = SkiAnsicht, Q = Z.S, A = Q.A;
    /* am Boden (2.54.1): ski = Winterlook, Kameras und Figur am Boden, Spur auf dem Schnee; abschnitt = Art des Abschnitts je Messpunkt (0 Abfahrt, 1 Lift) */
    const hooks = { ski: true, spur: Q.spur, figur: Object.assign({}, SkiFigur.hook, { kmax: 220, ziel: 48 }), look: SkiFigur.DEF, aufGelaende: true, abschnitt: i => A.kindIdx[Math.max(0, Math.min(A.fixes.length - 1, i))], liftArt: i => { const s = A.lifte.find(q => i >= q.a && i <= q.e); return s ? s.liftArt : ''; }, kamera: { skala: 1, auge: 1.7, zex: 1.3 } };
    const hud = (zs, set) => {
      const i = Math.max(0, Math.min(A.fixes.length - 1, zs.idx)), kd = A.kindIdx[i];
      set('skihabs', kd === 0 ? 'Abfahrt ' + A.abNr[i] : Z.ABSCHNITT[kd]);
      set('gsha', F.m(A.alt[i]));
      set('gshv', Z.kmh(A.vKmh[i]));
      document.getElementById('gshgw').hidden = kd !== 0;
      if (kd === 0) set('gshg', Z.pct(Math.max(0, A.gef[i])));
    };
    Q.stageEnde = FlugAnsicht.stage(Q.t, A.fixes, { vario: A.vz }, { takeoffIdx: A.startIdx, landingIdx: A.endeIdx }, null,
      { hooks, hud, stil: { get: Z.stil, key: 'skiStil' }, hinweise: { pilot: Z.HINT_PILOT, kino: Z.HINT_KINO, sonst: Z.HINT_SONST, hoehe: Z.HINT_GELAENDE }, hinweisPlus: Z.HINT_BODEN, scrollen: false, gross: Z.GROSS });
  },

  /* ---------- Bedienung ---------- */
  bedienung() {
    const Z = SkiAnsicht, Q = Z.S;
    for (const id of ['skimod', 'skimod3']) document.getElementById(id).onchange = e => Z.farbe(e.target.value);
    document.getElementById('skiall').onclick = () => { Q.sel = -1; Z.hebe(true); };
    document.getElementById('gsbody').addEventListener('click', e => {
      const b = e.target.closest('.skiab');
      if (b) Z.springe(+b.dataset.i);
    });
  },
};
