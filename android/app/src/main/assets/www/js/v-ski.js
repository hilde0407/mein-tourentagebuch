'use strict';
/* Ski Alpin (2.54.0): Sonderansicht „Ski“ (#/tour/<id>/ski) – gleiche Namen und gleiches Bedienmuster wie in Meine Touren 3.108.0 (Leitfaden: Regel „Ski-Ansicht“, dort Regel 41).
   Gilt für Touren mit der Sportart Ski alpin (Schlüssel „skialpin“; steht eine Liste darin, zählt er, sobald „skialpin“ dabei ist), gemachte Touren. Aufbau wie die Flug-Ansicht der Gleitschirmflüge (js/v-gleitschirm.js):
   Die Tourseite bekommt nur die Einstiegskarte „Ski“ (SkiAnsicht.eintrag, aufgerufen in js/v-tours.js, Knopf „Abfahrten ansehen ›“); die Unterseite liest die Strecke in voller Auflösung aus den Aufzeichnungsdaten
   (Tours.points mit Originalhöhen, nicht die gekürzte Anzeige-Strecke) und rechnet auf dem Gerät (js/calc-ski.js): Kennzahlen · Karte mit farbigen Abfahrten (Farbe nach Gefälle, Geschwindigkeit oder Abfahrt,
   Lifte grau gestrichelt, Legende mit Form und Linienbreite für Farbfehlsichtige) · Liste der Abfahrten (Antippen hebt auf der Karte hervor und springt in der 3D-Ansicht) · 3D-Abfahrten (die Bühne der Flug-Seite
   mit Skifahrer-Sicht, Kino und der Figur js/v-ski-figur.js) · Höhenprofil · Tagesbilanz · Lifte. Alles Ausgewertete ist eine Schätzung aus den GPS-Daten. Die Höhe stammt aus der Aufzeichnung (Uhr); die Spur wird
   nur zur Darstellung ans Gelände angepasst. Texte aus Daten (Tourname) werden nur als Text eingesetzt.
   2.55.0 (wie Meine Touren 3.109.0): Über einer gemeinsamen 3D-Bühne stehen drei Reiter – Tagesübersicht (Standard: ganzer Tag im Gelände, Abfahrten nach Geschwindigkeit, Lifte dünn mit angedeuteten Masten, Antippen einer Abfahrt
   hebt sie hervor und zeigt ihre Werte), Tagesfilm (45 bis 60 s Zeitraffer der besten Stellen; Plan und Auswahl aus SkiRechnung.filmPlan, die Film-Uhr steht hier) und Einzelne Abfahrt (die bisherige Echtzeit-Ansicht). */
const SkiAnsicht = {
  KEINE: {
    'keine-zeit': 'Die Strecke dieser Tour hat keine Zeitangaben. Ohne Zeit lässt sich der Skitag nicht auswerten.',
    'keine-hoehe': 'Die Strecke dieser Tour hat keine Höhenangaben. Ohne Höhe lässt sich der Skitag nicht auswerten.',
    'zu-wenig': 'Die Strecke dieser Tour hat zu wenige Punkte für eine Ski-Auswertung.',
    'kein-ski': 'Die Aufzeichnung zeigt keinen Skitag: Sie ist zu kurz oder die Höhe ändert sich kaum.',
    'keine-abfahrt': 'In der Aufzeichnung wurde keine Abfahrt erkannt.',
    keine: 'Für diese Tour liegt keine Strecke vor.',
  },
  TABS: [['tag', 'Tagesübersicht'], ['film', 'Tagesfilm'], ['einzel', 'Einzelne Abfahrt']],
  HINT_TAG: 'Ziehen dreht, zwei Finger oder das Mausrad zoomen. Eine Abfahrt antippen hebt sie hervor, ein Doppeltipp setzt die Ansicht zurück.',
  HINT_FILM: 'Der Tagesfilm zeigt die besten Stellen des Tages im Zeitraffer, nicht in Echtzeit. Jede Abfahrt in Echtzeit gibt es unter „Einzelne Abfahrt“.',
  FILM_OHNE: 'Der Tagesfilm braucht das 3D-Gelände. In der einfachen Ansicht gibt es ihn nicht.',
  HL: { schnellste: 'Schnellste Abfahrt', laengste: 'Längste Abfahrt', steilste: 'Steilste Abfahrt', hoechste: 'Höchste Stelle', beste: 'Beste Abfahrt', gut: 'Gute Abfahrt' },
  /* Einstellung des Kinos je Schnitt des Films: Nummer in den Listen von KameraSki (Lauf: Verfolger 0, Vorbeifahrt 1, Hang von oben 2, Gegenblick 3, Seite 4; Lift: Ausblick 0, Vorbeifahrt 1, Seite 2, Gegenblick 3), je 9 s */
  SCHUSS: { chase: 0, side: 4, slope: 2, lift: 0, tal: 2 },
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

    /* --- Skitag in 3D: drei Reiter über einer gemeinsamen Bühne (2.55.0) --- */
    const hud = '<span><i>Zeit</i> <b id="gshz">0:00</b></span><span><i>Abschnitt</i> <b id="skihabs">–</b></span><span><i>Höhe</i> <b id="gsha">–</b></span><span><i>Geschwindigkeit</i> <b id="gshv">–</b></span><span id="gshgw" hidden><i>Gefälle</i> <b id="gshg">–</b></span>';
    const knopf = (k, l) => `<button type="button" class="ico gsk" id="skif${k}" aria-label="${l}" title="${l}">${Ico.svg(k === 'play' ? 'play' : 'skip' + k, 24)}</button>`;
    const panels = `<div class="skipn" id="skip-tag"><div class="skitagleg"><b>Geschwindigkeit</b><ul class="skileg" id="skileg4" aria-label="Legende"></ul></div>
      <div class="skikarte" id="skikarte" hidden></div><p class="muted small skikarte0" id="skikarte0">Eine Abfahrt antippen zeigt ihre Werte.</p></div>
      <div class="skipn" id="skip-film" hidden><div class="skifbar" id="skifbar">${knopf('prev', 'Voriges Highlight')}${knopf('play', 'Abspielen')}${knopf('next', 'Nächstes Highlight')}<div class="skifseekw"><input type="range" class="gsseek" id="skifseek" min="0" max="1000" value="0" step="1" aria-label="Zeitleiste"><span class="skifticks" id="skifticks" aria-hidden="true"></span></div>
      <span class="gstime" id="skiftime" aria-hidden="true">0:00 / 0:00</span></div><p class="muted small skifnote" id="skifnote" hidden></p></div>
      <div class="skipn" id="skip-einzel" hidden>${FlugAnsicht.bar3dHtml(dauerS, { pilot: 'Skifahrer-Sicht', opt: Z.farbeHtml('skimod3'), stil: Z.STIL })}<ul class="skileg" id="skileg3" aria-label="Legende"></ul></div>`;
    const stage = FlugAnsicht.stageHtml(panels, { label: 'Skitag in 3D', hud, hint: `<span>${Z.HINT_TAG}</span>` });
    const tabs = `<div class="skitabs" id="skitabs" role="tablist" aria-label="Ansicht">${Z.TABS.map(([k, l]) => `<button type="button" role="tab" class="skitab" id="skitab-${k}" data-tab="${k}" aria-selected="${k === 'tag'}" tabindex="${k === 'tag' ? 0 : -1}" aria-controls="skipanel">${esc(l)}</button>`).join('')}</div>`;
    body.append(h('section', { class: 'skitag', id: 'skitag', 'aria-label': 'Skitag in 3D' }, h('div', { html: tabs }), h('div', { id: 'skipanel', role: 'tabpanel', 'aria-labelledby': 'skitab-tag', html: stage })));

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

    const Q = { A, t, t0, t1, modus: Z.wahl(), spur: {}, sel: -1, map: null, layer: null, selLayer: null, bounds: null, stageEnde: null, tot: false, tab: 'tag' };
    Z.S = Q;
    Object.assign(Q.spur, Z.spurWinter(SkiRechnung.spur(A, Q.modus)));
    Z.tagBauen();
    Z.karte();
    Z.farbe(Q.modus, true);
    Z.stage();
    Z.bedienung();
    Z.tabBedienung();
    return () => {
      Q.tot = true;
      cancelAnimationFrame(Q.film.raf);
      Q.film.play = false;
      window.SKI_FILM = null;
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
    const lt = document.getElementById('skileg4'); if (lt) lt.innerHTML = Z.legendeHtml('tempo');      // Tagesübersicht: immer nach Geschwindigkeit
    if (!erst) {
      Z.zeichne();
      const g = window.GS_STAGE;
      if (g && g.setSpur && Q.tab === 'einzel') g.setSpur(Q.spur);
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
    SkiAnsicht.tagSync();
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
    if (Q.tab === 'film') Z.tab('tag');
    Z.hebe(true);
    if (Q.sel >= 0 && window.GS_STAGE && Q.tab === 'einzel') window.GS_STAGE.setT(Q.A.abfahrten[Q.sel].t0);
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
    const hooks = { ski: true, spur: Q.spur, abfahrtNr: i => A.abNr[Math.max(0, Math.min(A.fixes.length - 1, i))], onTap: hit => Z.tagTipp(hit), figur: Object.assign({}, SkiFigur.hook, { kmax: 220, ziel: 48 }), look: SkiFigur.DEF, aufGelaende: true, abschnitt: i => A.kindIdx[Math.max(0, Math.min(A.fixes.length - 1, i))], liftArt: i => { const s = A.lifte.find(q => i >= q.a && i <= q.e); return s ? s.liftArt : ''; }, kamera: { skala: 1, auge: 1.7, zex: 1.3 } };
    const hud = (zs, set) => {
      const i = Math.max(0, Math.min(A.fixes.length - 1, zs.idx)), kd = A.kindIdx[i];
      set('skihabs', kd === 0 ? 'Abfahrt ' + A.abNr[i] : Z.ABSCHNITT[kd]);
      set('gsha', F.m(A.alt[i]));
      set('gshv', Z.kmh(A.vKmh[i]));
      document.getElementById('gshgw').hidden = kd !== 0;
      if (kd === 0) set('gshg', Z.pct(Math.max(0, A.gef[i])));
    };
    Q.stageEnde = FlugAnsicht.stage(Q.t, A.fixes, { vario: A.vz }, { takeoffIdx: A.startIdx, landingIdx: A.endeIdx }, null,
      { hooks, hud, stil: { get: Z.stil, key: 'skiStil' }, hinweise: { pilot: Z.HINT_PILOT, kino: Z.HINT_KINO, sonst: Z.HINT_SONST, hoehe: Z.HINT_GELAENDE }, hinweisPlus: Z.HINT_BODEN, scrollen: false, gross: Z.GROSS, bereit: () => Z.tabAnwenden(), taste: e => Z.taste(e) });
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

  /* =====================  2.55.0 Tagesübersicht und Tagesfilm (wie Meine Touren 3.109.0)  ===================== */
  /** Vorbereitung nach dem Aufbau der Seite: Spur nach Geschwindigkeit, Filmplan, Einblendungen im Bild */
  tagBauen() {
    const Z = SkiAnsicht, Q = Z.S, R = SkiRechnung, t = Q.t, S = Q.A.summary;
    Q.spurTag = Z.spurWinter(R.spur(Q.A, 'tempo'));
    Q.spurTag.breite = Q.spurTag.breite.slice();
    Q.spurTag.breite[Q.spurTag.lift] = 1.6;      // Lifte nur als dünne Linie
    Q.plan = R.filmPlan(Q.A);
    Q.film = { f: 0, play: false, raf: 0, last: 0, seg: -1, orb: null, prof: null };
    const fig = (v, u, l) => `<div class="skiffg"><b>${v}${u ? `<small>${u}</small>` : ''}</b><span>${l}</span></div>`,
      km = fig(Z.zahl(S.pistenM / 1000, S.pistenM < 100000 ? 1 : 0), 'km', 'Strecke Abfahrten');
    const titel = `<span class="skifeb">Skitag</span><h3 class="skifh1">${esc(t.name)}</h3><p class="skifsub"><span>${esc(F.date(t.start))}</span></p>
      <div class="skiffigs">${fig(Z.zahl(S.abfahrtAnzahl, 0), '', 'Abfahrten')}${fig(Z.zahl(S.abstiegM, 0), 'm', 'Abstieg')}${km}</div>`;
    const ende = `<span class="skifeb">Tagesbilanz</span><div class="skiffigs skiffigs6">${fig(Z.zahl(S.abfahrtAnzahl, 0), '', 'Abfahrten')}${fig(Z.zahl(S.abstiegM, 0), 'm', 'Abstieg')}${km}${fig(Z.zahl(S.vMaxKmh, 0), 'km/h', 'Höchste Geschwindigkeit')}${fig(Z.zahl(S.gefMaxPct, 0), '%', 'Steilstes Gefälle')}${fig(esc(F.dur(S.aktivS)), '', 'Aktive Zeit')}</div>`;
    document.getElementById('gsstage').insertAdjacentHTML('beforeend',
      `<div class="skifov" id="skifov" hidden><div class="skifcap" id="skifcap" hidden></div>
        <div class="skifhud" id="skifhud" hidden><div class="skifwerte"><span><i>Geschwindigkeit</i><b id="skifv">–</b></span><span><i>Höhe</i><b id="skifh">–</b></span><span id="skifgw"><i>Gefälle</i><b id="skifg">–</b></span></div>
          <div class="skifprof" aria-hidden="true"><svg id="skifprof" viewBox="0 0 300 56" preserveAspectRatio="none" focusable="false"></svg><span class="skifdot" id="skifdot"></span></div></div>
        <div class="skifkarte skiftitel" id="skiftitel" hidden>${titel}</div><div class="skifkarte skifende" id="skifende" hidden>${ende}</div><div class="skifade" id="skifade"></div></div>`);
    const D = Math.max(1, Q.plan.dauerS);      // Marken der Highlights auf der Zeitleiste
    document.getElementById('skifticks').innerHTML = Q.plan.marken.filter(m => m.art === 'highlight').map(m => `<i style="left:${((m.f / D) * 100).toFixed(2)}%"></i>`).join('');
    Z.filmZeit();
    window.SKI_FILM = { plan: () => Q.plan, seek: f => Z.filmSetze(f), zustand: () => ({ f: Q.film.f, seg: Q.film.seg, tab: Q.tab, spielt: Q.film.play }), play: on => Z.filmAn(on) };
  },

  kartenHtml(s) {
    const Z = SkiAnsicht, dl = (l, v) => `<div class="skikr"><dt>${l}</dt><dd>${v}</dd></div>`;
    return `<div class="skikh"><span class="skikn" aria-hidden="true">${s.nr}</span><b>Abfahrt ${s.nr}</b><span class="skikz">${F.time(s.t0)}</span>${Z.stufeHtml(s.stufe)}<button type="button" class="skikx" id="skikx" aria-label="Auswahl aufheben" title="Auswahl aufheben">${Ico.svg('close', 22)}</button></div>
      <dl class="skikdl">${dl('Geschwindigkeit', `Ø ${Z.kmh(s.vAvgKmh)} · max. ${Z.kmh(s.vMaxKmh)}`)}${dl('Höhe', `${F.m(s.hStart)} → ${F.m(s.hEnde)} <small>(Abstieg ${F.m(s.verlustM)})</small>`)}${dl('Gefälle', `Ø ${Z.gefaelle(s.gefMittelPct, s.gefMittelGrad)} · max. ${Z.pct(s.gefMaxPct)}`)}${dl('Strecke', F.km(s.streckeM))}${dl('Dauer', F.dur(s.dauerS))}</dl>
      <button type="button" class="btn alt sm" id="skikecht">In Echtzeit ansehen</button>`;
  },
  /** Karte der gewählten Abfahrt und Hervorhebung im 3D-Bild */
  tagSync() {
    const Q = SkiAnsicht.S;
    if (!Q) return;
    const k = document.getElementById('skikarte'), k0 = document.getElementById('skikarte0');
    if (!k || !k0) return;
    const s = Q.sel >= 0 ? Q.A.abfahrten[Q.sel] : null;
    k.hidden = !s; k0.hidden = !!s;
    if (s) k.innerHTML = SkiAnsicht.kartenHtml(s);
    const g = window.GS_STAGE;
    if (g && g.setUebersicht && Q.tab === 'tag') g.setUebersicht({ sel: s ? [s.a, s.e] : null, fokus: s ? (s.a + s.e) >> 1 : null });
  },
  /** Tipp ins Bild der Tagesübersicht: hit = {nr, i, d} der Abfahrt unter dem Finger oder null (Wahl aufheben) */
  tagTipp(hit) {
    const Z = SkiAnsicht, Q = Z.S;
    if (!Q || Q.tab !== 'tag') return;
    const neu = hit && hit.nr ? hit.nr - 1 : -1;
    if (neu === Q.sel) return;
    Q.sel = neu;
    Z.hebe(true);
  },

  /* ---------- Reiter ---------- */
  tab(name) {
    const Z = SkiAnsicht, Q = Z.S;
    if (!Q || !Z.TABS.some(x => x[0] === name)) return;
    const inst = window.GS_STAGE;
    if (Q.tab === 'film' && name !== 'film') Z.filmAn(false);
    if (Q.tab === 'einzel' && name !== 'einzel' && inst) Q.einzelT = inst.getT();
    Q.tab = name;
    for (const [k] of Z.TABS) {
      const b = document.getElementById('skitab-' + k), pn = document.getElementById('skip-' + k);
      b.setAttribute('aria-selected', String(k === name)); b.tabIndex = k === name ? 0 : -1; pn.hidden = k !== name;
    }
    document.getElementById('skipanel').setAttribute('aria-labelledby', 'skitab-' + name);
    Z.tabAnwenden();
  },
  tabAnwenden() {
    const Z = SkiAnsicht, Q = Z.S, inst = window.GS_STAGE;
    if (!Q) return;
    const st = document.getElementById('gsstage');
    st.dataset.tab = Q.tab;
    document.getElementById('skifov').hidden = Q.tab !== 'film';
    if (!inst || (inst.isDead && inst.isDead())) return;
    const hw = html => (document.getElementById('gshint').innerHTML = `<span>${html}</span>`);
    if (Q.tab !== 'einzel' && inst.isPlaying()) document.getElementById('gsplay').click();      // die Echtzeit-Wiedergabe hält an
    if (Q.tab === 'tag') {
      Q.film.orb = null;
      inst.setFilm(0);
      inst.setMode('orbit');
      inst.setSpur(Q.spurTag);
      inst.setView({ yaw: 0.6, pitch: 0.8, zoom: 1.2 });
      Z.tagSync();
      hw(Z.HINT_TAG);
    } else if (Q.tab === 'film') {
      const ok = inst.kind === 'terrain', note = document.getElementById('skifnote');
      Q.film.orb = null; Q.film.seg = -1;
      inst.setSpur(Q.spurTag);
      note.hidden = ok;
      if (!ok) note.textContent = Z.FILM_OHNE;
      for (const id of ['skifprev', 'skifplay', 'skifnext', 'skifseek']) document.getElementById(id).disabled = !ok;
      hw(Z.HINT_FILM);
      if (ok) Z.filmSetze(Q.film.f);
    } else {
      inst.setFilm(0);
      inst.setUebersicht(null);
      inst.setSpur(Q.spur);
      document.getElementById('gscam').onchange();      // Kamera und Hinweis der Einzelansicht wie zuvor
      if (Q.einzelT) inst.setT(Q.einzelT);
    }
  },
  tabBedienung() {
    const Z = SkiAnsicht, Q = Z.S, $ = id => document.getElementById(id);
    $('skitabs').addEventListener('click', e => { const b = e.target.closest('.skitab'); if (b) Z.tab(b.dataset.tab); });
    $('skitabs').addEventListener('keydown', e => {
      const i = Z.TABS.findIndex(x => x[0] === Q.tab), d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (!d) return;
      e.preventDefault();
      const n = Z.TABS[(i + d + Z.TABS.length) % Z.TABS.length][0];
      Z.tab(n); $('skitab-' + n).focus();
    });
    $('skitag').addEventListener('click', e => {
      if (e.target.closest('#skikx')) { Q.sel = -1; Z.hebe(true); }
      else if (e.target.closest('#skikecht') && Q.sel >= 0) {
        const t0 = Q.A.abfahrten[Q.sel].t0;
        Z.tab('einzel');
        if (window.GS_STAGE) window.GS_STAGE.setT(t0);
      }
    });
    $('skifplay').onclick = () => Z.filmAn(!Q.film.play);
    $('skifprev').onclick = () => Z.filmSetze(SkiRechnung.filmSprung(Q.plan, Q.film.f, -1));
    $('skifnext').onclick = () => Z.filmSetze(SkiRechnung.filmSprung(Q.plan, Q.film.f, 1));
    $('skifseek').oninput = () => { Q.film.last = 0; Z.filmSetze((+$('skifseek').value / 1000) * Q.plan.dauerS); };
  },
  /** Tasten im Bild (true = behandelt): Tagesfilm Leertaste und Pfeile; Tagesübersicht nur die Leertaste (kein Abspielen) */
  taste(e) {
    const Z = SkiAnsicht, Q = Z.S;
    if (!Q || Q.tab === 'einzel') return false;
    if (Q.tab === 'film') {
      if (e.key === ' ') Z.filmAn(!Q.film.play);
      else if (e.key === 'ArrowRight') Z.filmSetze(SkiRechnung.filmSprung(Q.plan, Q.film.f, 1));
      else if (e.key === 'ArrowLeft') Z.filmSetze(SkiRechnung.filmSprung(Q.plan, Q.film.f, -1));
      else return false;
      e.preventDefault();
      return true;
    }
    if (e.key === ' ') { e.preventDefault(); return true; }
    return false;
  },

  /* ---------- Tagesfilm ---------- */
  ms: s => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s)) % 60).padStart(2, '0')}`,
  filmZeit() {
    const Z = SkiAnsicht, Q = Z.S;
    document.getElementById('skiftime').textContent = `${Z.ms(Q.film.f)} / ${Z.ms(Q.plan.dauerS)}`;
    document.getElementById('skifseek').value = String(Math.round((Q.film.f / Math.max(0.001, Q.plan.dauerS)) * 1000));
  },
  filmAn(on) {
    const Z = SkiAnsicht, Q = Z.S;
    if (!Q) return;
    const F0 = Q.film;
    if (on === F0.play) return;
    const inst = window.GS_STAGE;
    if (on && (!inst || inst.kind !== 'terrain' || Q.tab !== 'film')) return;
    F0.play = on;
    const b = document.getElementById('skifplay'), l = on ? 'Pause' : 'Abspielen';
    b.innerHTML = Ico.svg(on ? 'pause' : 'play', 24);
    b.setAttribute('aria-label', l); b.title = l; b.setAttribute('aria-pressed', String(on));
    cancelAnimationFrame(F0.raf);
    if (!on) { Z.filmSetze(F0.f); return; }
    if (F0.f >= Q.plan.dauerS - 0.01) F0.f = 0;
    F0.last = 0;
    const step = now => {
      if (!F0.play || Z.S !== Q) return;
      const dt = F0.last ? Math.min(0.1, (now - F0.last) / 1000) : 0;
      F0.last = now;
      Z.filmSetze(F0.f + dt);
      if (F0.f >= Q.plan.dauerS - 1e-6) return Z.filmAn(false);
      F0.raf = requestAnimationFrame(step);
    };
    F0.raf = requestAnimationFrame(step);
  },
  /** Höhe, Geschwindigkeit und Gefälle zu einer Zeit, linear zwischen den Messpunkten */
  werteAt(tm) {
    const A = SkiAnsicht.S.A, i = SkiRechnung.idxAt(A.t, tm), j = Math.min(A.t.length - 1, i + 1), u = j > i ? Math.max(0, Math.min(1, (tm - A.t[i]) / (A.t[j] - A.t[i]))) : 0;
    return { alt: A.alt[i] + (A.alt[j] - A.alt[i]) * u, v: A.vKmh[i] + (A.vKmh[j] - A.vKmh[i]) * u, gef: A.gef[i] + (A.gef[j] - A.gef[i]) * u, kind: A.kindIdx[i] };
  },
  /** Einblendungen eines Abschnitts (Beschriftung, Profil, Karten) – nur beim Wechsel des Abschnitts */
  filmSeg(z) {
    const Z = SkiAnsicht, Q = Z.S, F0 = Q.film, seg = Q.plan.segmente[z.seg], A = Q.A, $ = id => document.getElementById(id), cap = $('skifcap');
    for (const k of ['skiftitel', 'skifende', 'skifhud']) $(k).hidden = true;
    cap.hidden = true;
    F0.prof = null;
    if (seg.art === 'titel') { $('skiftitel').hidden = false; return; }
    if (seg.art === 'ende') { $('skifende').hidden = false; return; }
    const nHl = Q.plan.highlights.length;
    let eins, zwei;
    if (seg.art === 'lift') {
      const l = A.lifte[seg.nr - 1];
      eins = '<span>Lift</span>';
      zwei = `<span>Aufstieg ${F.m(l.gewinnM)}</span>`;
    } else {
      const h = Q.plan.highlights[seg.hl], s = A.abfahrten[h.nr - 1], erste = h.arten[0];
      const wert = { schnellste: Z.kmh(s.vMaxKmh), laengste: F.km(s.streckeM), steilste: Z.pct(s.gefMaxPct), hoechste: F.m(s.hoechstM), beste: `Ø ${Z.pct(s.gefMittelPct)} · ${Z.kmh(s.vAvgKmh)}`, gut: F.km(s.streckeM) }[erste];
      eins = h.arten.map(a => `<span>${Z.HL[a]}</span>`).join(' · ');
      zwei = `<span>Abfahrt ${h.nr}</span> · <span>${wert}</span>`;
    }
    cap.innerHTML = `<span class="skifc1">${eins}</span><span class="skifc2">${zwei}</span>${seg.art === 'highlight' ? `<span class="skifc3">${seg.hl + 1}/${nHl}</span>` : ''}`;
    cap.hidden = false;
    $('skifhud').hidden = false;
    $('skifgw').hidden = seg.art === 'lift';
    // kleines Höhenprofil des Abschnitts
    const cols = SkiRechnung.profil(A, seg.i0, seg.i1, 90), t0 = seg.t0, dt = Math.max(1, seg.t1 - seg.t0);
    let mn = 1e9, mx = -1e9;
    for (const c of cols) { mn = Math.min(mn, c.lo); mx = Math.max(mx, c.hi); }
    const rg = Math.max(10, mx - mn), W = 300, H = 56,
      pts = cols.map(c => [Math.max(0, Math.min(W, ((A.fixes[c.i].t - t0) / dt) * W)), H - 4 - (((c.lo + c.hi) / 2 - mn) / rg) * (H - 8)]),
      d = pts.map(p => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' L');
    $('skifprof').innerHTML = `<path class="skifa" d="M${pts[0][0].toFixed(1)},${H} L${d} L${pts[pts.length - 1][0].toFixed(1)},${H}Z"/><path class="skifl" d="M${d}"/>`;
    F0.prof = { mn, rg, t0, dt, H };
  },
  /** Film-Uhr auf f (Sekunden) setzen: Anzeige und Bühne; reine Funktion von f (SkiRechnung.filmAt), nichts hängt an der Bildrate */
  filmSetze(f) {
    const Z = SkiAnsicht, Q = Z.S;
    if (!Q || !Q.plan) return;
    const F0 = Q.film, z = SkiRechnung.filmAt(Q.plan, f), inst = window.GS_STAGE, $ = id => document.getElementById(id);
    F0.f = z.f;
    Z.filmZeit();
    if (Q.tab !== 'film') return;
    if (z.seg !== F0.seg) { F0.seg = z.seg; Z.filmSeg(z); }
    $('gsstage').dataset.film = `${z.seg}`;
    $('skifade').style.opacity = F0.play ? String((z.blende * 0.85).toFixed(3)) : '0';
    const seg = Q.plan.segmente[z.seg];
    if (seg.art === 'highlight' || seg.art === 'lift') {
      const a = Z.werteAt(z.t);
      $('skifv').textContent = Z.kmh(a.v);
      $('skifh').textContent = F.m(a.alt);
      $('skifg').textContent = Z.pct(Math.max(0, a.gef));
      if (F0.prof) {
        const dot = $('skifdot');
        dot.style.left = `${(Math.max(0, Math.min(1, (z.t - F0.prof.t0) / F0.prof.dt)) * 100).toFixed(2)}%`;
        dot.style.top = `${((1 - (4 + ((a.alt - F0.prof.mn) / F0.prof.rg) * (F0.prof.H - 8)) / F0.prof.H) * 100).toFixed(2)}%`;
      }
    }
    if (!inst || inst.kind !== 'terrain') return;
    const orb = seg.art === 'titel' || seg.art === 'ende';
    if (orb !== F0.orb) {
      F0.orb = orb;
      if (orb) { inst.setFilm(0); inst.setUebersicht({}); inst.setMode('orbit'); }
      else { inst.setUebersicht(null); inst.setMode('cine'); }
    }
    if (orb) {
      inst.setView({ yaw: 0.4 + 0.08 * z.f, pitch: 0.75, zoom: 1 }, true);
      inst.setTNow(z.t);
    } else {
      inst.setFilm(z.lapse);
      inst.setKinoUhr((Z.SCHUSS[z.schuss] || 0) * 9000 + z.u * seg.dauerS * 1000);
      inst.setTNow(z.t);
    }
  },
};
