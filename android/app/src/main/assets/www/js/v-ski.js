'use strict';
/* Ski Alpin: Sonderansicht „Ski“ (#/tour/<id>/ski) mit der Tagesübersicht – Aufbau und Namen wie in Meine Touren 3.110.0 (dort js/77-ski-ansicht.js; Leitfaden: Regel „Ski-Ansicht“).
   Gilt für Touren mit der Sportart Ski alpin (Schlüssel „skialpin“; steht eine Liste darin, zählt er, sobald „skialpin“ dabei ist), gemachte Touren. Die Tourseite bekommt nur die Einstiegskarte „Ski“
   (SkiAnsicht.eintrag, aufgerufen in js/v-tours.js, Knopf „Abfahrten ansehen ›“); die Unterseite liest die Strecke in voller Auflösung aus den Aufzeichnungsdaten (Tours.points mit Originalhöhen,
   nicht die gekürzte Anzeige-Strecke) und rechnet auf dem Gerät (js/calc-ski.js).
   Aufbau von oben nach unten: Kennzahlen (Abfahrten, Abstieg, Höchste Geschwindigkeit) · Tagesübersicht (3D-Gelände im Winterlook mit allen Abfahrten als Linien,
   Färben nach Geschwindigkeit, Gefälle oder Tageszeit mit Legende, Start- und Zielnummern der Abfahrten und Lifte mit Nummer als Marken im Bild, darunter die Wertekarte der gewählten Abfahrt mit Höhenprofil) ·
   Abfahrten (Liste in der Reihenfolge des Tages mit Balken der höchsten Geschwindigkeit; Antippen hebt die Abfahrt hervor und die Kamera fliegt hin) · Karte (Leaflet, dieselben Farben) · Höhenprofil ·
   Tagesbilanz · Lifte. Die Bühne (3D, Zoom, Vollbild) nutzt die Bausteine der Flug-Seite (GsTerrain3D / GsView3D in js/v-gleitschirm-3d.js, Vollbild3D in js/v-vollbild.js); ohne WebGL gilt die einfache Ansicht.
   Alles Ausgewertete ist eine Schätzung aus den GPS-Daten. Die Höhe stammt aus der Aufzeichnung (Uhr). Texte aus Daten (Tourname) werden nur als Text eingesetzt.
   2.56.0: wie Meine Touren 3.110.0 – Tagesfilm und „Einzelne Abfahrt“ entfallen, es bleibt die neu gestaltete Tagesübersicht.
   2.57.0: wie Meine Touren 3.111.0 – (A) Namen und Pistenfarben aus OpenStreetMap (die App fragt Overpass selbst über Native.http, Ergebnis je Tour im kv „skiosm:<id>“, Schalter „Pistennamen aus OpenStreetMap laden“,
   Rückfall still auf „Abfahrt 5“ / „L1“), (B) Bild (und, wo möglich, Video) der Tagesübersicht zum Speichern oder Teilen (js/v-ski-export.js), (C) Abschnitt „Zeitverteilung“ mit Tageszeitleiste und erweiterter Tagesbilanz. */
const SkiAnsicht = {
  KEINE: {
    'keine-zeit': 'Die Strecke dieser Tour hat keine Zeitangaben. Ohne Zeit lässt sich der Skitag nicht auswerten.',
    'keine-hoehe': 'Die Strecke dieser Tour hat keine Höhenangaben. Ohne Höhe lässt sich der Skitag nicht auswerten.',
    'zu-wenig': 'Die Strecke dieser Tour hat zu wenige Punkte für eine Ski-Auswertung.',
    'kein-ski': 'Die Aufzeichnung zeigt keinen Skitag: Sie ist zu kurz oder die Höhe ändert sich kaum.',
    'keine-abfahrt': 'In der Aufzeichnung wurde keine Abfahrt erkannt.',
    keine: 'Für diese Tour liegt keine Strecke vor.',
  },
  STUFEN: [
    { n: 'grün', bis: 'bis 15 %' },
    { n: 'blau', bis: '15 bis 25 %' },
    { n: 'rot', bis: '25 bis 40 %' },
    { n: 'schwarz', bis: 'ab 40 %' },
  ],
  TEMPO: ['unter 20 km/h', '20 bis 35 km/h', '35 bis 50 km/h', 'ab 50 km/h'],
  MODI: [['tempo', 'Geschwindigkeit'], ['gefaelle', 'Gefälle'], ['zeit', 'Tageszeit']],
  HINT: 'Ziehen dreht, zwei Finger oder das Mausrad zoomen. Eine Abfahrt antippen hebt sie hervor, ein Doppeltipp setzt die Ansicht zurück.',
  HINT_GELAENDE: 'Das Gelände ist überhöht dargestellt.',
  GROSS: 'Der Skitag ist für das 3D-Gelände zu weit (mehr als 25 Höhenkacheln). Es gilt die einfache Ansicht ohne Gelände.',
  LIFT: { seilbahn: 'Seilbahn', gondel: 'Gondel oder Sessellift', schlepp: 'Schlepplift oder Sessellift' },
  LIFT_OSM: { sessel: 'Sessellift', gondel: 'Gondelbahn', seilbahn: 'Seilbahn', schlepp: 'Schlepplift', band: 'Förderband', kombi: 'Kombibahn', standseil: 'Standseilbahn' },      // Art laut OpenStreetMap
  /* Rollen der Zeit: Schlüssel wie in SkiRechnung (summary.zeit), Name, Erklärung; Farben und Muster stehen in app.css (skiz-…) */
  ZEIT: [['piste', 'Auf der Piste', 'in den Abfahrten'], ['lift', 'Im Lift', 'Fahrten im Lift'], ['warten', 'Warten am Lift', 'Stillstand an der Talstation'], ['pause', 'Pausen', 'Stillstand ab 3 Minuten'],
    ['aufstieg', 'Aufstieg zu Fuß', 'langsam bergauf ohne Lift'], ['sonst', 'Übrige Zeit', 'kurze Halte, Zwischenstücke, Fahrten']],
  MARK: { kreis: 8, ring: 7, stat: 4 },      // Halbmesser der Marken im Bild (Bildpunkte)
  OFFS: [[0, 0], [0, -15], [15, 0], [-15, 0], [0, 15], [11, -11], [-11, -11], [11, 11], [-11, 11], [0, -26], [26, 0], [-26, 0], [0, 26]],
  S: null,      // Zustand der geöffneten Seite: {A, t, modus, sel, spur, start, marken, map, layer, selLayer, bounds, …}

  /** Gilt die Sonderansicht für diese Tour? (Rechnung: SkiRechnung.istSki) */
  istSki: t => SkiRechnung.istSki(t),

  /** Eintrag der Tourseite und des Blatts „Ansehen“ (nur bei Skitagen, Sportart Ski alpin; Zeile und Wörter: FlugAnsicht.sonder). Sonst null. */
  eintragDaten(t) {
    if (!SkiRechnung.istSki(t)) return null;
    return { titel: 'Ski', text: 'Ski: Abfahrten ansehen', sub: 'Abfahrten, Lifte, Geschwindigkeit, Gefälle und Tagesübersicht in 3D', ico: 'skialpin', pfad: '/tour/' + encodeURIComponent(String(t.id)) + '/ski', id: 'skiein', go: 'skigo', cls: 'skiein' };
  },

  /* ---------- Formate (Zahl und Einheit mit geschütztem Leerzeichen, Leitfaden Regel 10) ---------- */
  zahl: (v, d) => FlugAnsicht.zahl(v, d),
  kmh: k => FlugAnsicht.zahl(k, 0) + ' km/h',
  pct: p => FlugAnsicht.zahl(p, 0) + ' %',
  grad: g => FlugAnsicht.zahl(g, 0) + '°',
  gefaelle: (p, g) => SkiAnsicht.pct(p) + ' (' + SkiAnsicht.grad(g) + ')',
  sym: (stufe, farbe) => `<i class="skisym sk${stufe}" style="background:${farbe}" aria-hidden="true"></i>`,
  stufeHtml: s => `<span class="skistufe">${SkiAnsicht.sym(s, SkiRechnung.FARBEN_GEF[s])}<span>${SkiAnsicht.STUFEN[s].n}</span></span>`,
  /* Namen aus OpenStreetMap: s.osm kommt aus SkiRechnung.osmAnwenden; ohne Treffer ist es null und es bleibt bei „Abfahrt 5“ / „L1“. Namen sind Daten: nur mit esc() in HTML. */
  pisteName: n => (n.name ? n.name : n.ref ? 'Piste ' + n.ref : ''),
  namen: s => (s && s.osm && s.osm.namen ? s.osm.namen.map(SkiAnsicht.pisteName).filter(Boolean) : []),
  abName: s => SkiAnsicht.namen(s).join(' › '),      // mehrere Pisten einer Abfahrt in der Reihenfolge der Fahrt
  nameHtml: s => { const t = SkiAnsicht.abName(s); return t ? `<span class="skinm" translate="no">${esc(t)}</span>` : ''; },
  liftName: s => (s && s.osm && s.osm.name) || '',
  liftArt: s => (s.osm && s.osm.art && SkiAnsicht.LIFT_OSM[s.osm.art]) || SkiAnsicht.LIFT[s.liftArt],
  kurz: (t, n) => (t.length > n ? t.slice(0, n - 1).trimEnd() + '…' : t),
  /** Farbe der ausgeschilderten Piste (OpenStreetMap) statt der Farbe aus dem Gefälle, wenn bekannt */
  pisteStufeHtml: st => `<span class="skistufe skiosm" title="Farbe der Piste laut OpenStreetMap">${SkiAnsicht.sym(st, SkiRechnung.FARBEN_GEF[st])}<span>${SkiAnsicht.STUFEN[st].n}</span></span>`,
  stufeAb: s => (s.osm && s.osm.stufe >= 0 ? SkiAnsicht.pisteStufeHtml(s.osm.stufe) : SkiAnsicht.stufeHtml(s.stufe)),
  dunkel: () => !!(window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches),
  leise: () => !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches),
  /** Gemerkte Wahl (Einstellungen, Gerät): Färbung (tempo | gefaelle | zeit) und Darstellung des Geländes (schnee | karte | sat) */
  wahl: () => (SkiRechnung.MODI.includes(Set_.get('skiFarbe')) ? Set_.get('skiFarbe') : 'tempo'),
  look: () => { const v = Set_.get('skiLook'); return v === 'karte' || v === 'sat' ? v : 'schnee'; },      // 2.66.0: dritter Wert sat (Satellit)
  merke(k, v) { Set_.v[k] = v; Set_.set(k, v).catch(() => {}); },

  /** Legende zur gewählten Färbung: Farbe, Breite bzw. Form und Name; dazu Lifte und die Marken im Bild */
  legendeHtml(modus, Q) {
    const R = SkiRechnung, Z = SkiAnsicht;
    let li = '';
    if (modus === 'gefaelle') li = Z.STUFEN.map((s, i) => `<li>${Z.sym(i, R.FARBEN_GEF[i])}<span class="skilt"><b>${s.n}</b> <small>${s.bis}</small></span></li>`).join('');
    else if (modus === 'tempo') li = Z.TEMPO.map((s, i) => `<li><i class="skisw" style="background:${R.FARBEN_TEMPO[i]};height:${3 + i * 1.5}px" aria-hidden="true"></i><span class="skilt"><small>${s}</small></span></li>`).join('');
    else {
      const dt = Math.max(1, Q.t1 - Q.t0);
      li = R.FARBEN_ZEIT.map((c, i) => `<li><i class="skisw" style="background:${c}" aria-hidden="true"></i><span class="skilt"><small>${F.time(Q.t0 + (dt * i) / 5)}</small></span></li>`).join('');
    }
    li += '<li><i class="skisw skiswl" aria-hidden="true"></i><span class="skilt"><b>Lift</b> <small>gestrichelt, Nummer L1, L2 …</small></span></li>';
    li += '<li><i class="skimk skimk1" aria-hidden="true"></i><span class="skilt"><small>Start</small></span><i class="skimk skimk2" aria-hidden="true"></i><span class="skilt"><small>Ziel einer Abfahrt</small></span></li>';
    return li;
  },
  modusHtml: () => `<div class="skimodus" id="skimodus" role="group" aria-label="Färben nach"><span class="skiml">Färben nach</span>${SkiAnsicht.MODI.map(([k, l]) => `<button type="button" class="chip gstb skimb" data-m="${k}" aria-pressed="false">${l}</button>`).join('')}</div>`,
  lookHtml: () => '<label class="gsol skilook"><span>Darstellung</span><select id="skilook"><option value="schnee">Schnee</option><option value="karte">Kartenbild</option><option value="sat">Satellit</option></select></label>',

  /** Schalter „Pistennamen aus OpenStreetMap laden“ (Standard an) mit Zustand und Quelle */
  osmHtml: () => `<div class="skiosmb" id="skiosmb"><label class="sw skiosmt"><input type="checkbox" id="skiosm" checked> <span>Pistennamen aus OpenStreetMap laden</span></label>
    <p class="muted small skiosmz" id="skiosmz" role="status"></p><p class="muted small skiosmu" id="skiosmu" hidden></p><button type="button" class="btn sm skiosmn" id="skiosmneu" hidden>Neu laden</button>
    <p class="muted small skiosmq">Quelle: © OpenStreetMap-Mitwirkende (ODbL). Abgefragt wird nur der Kartenausschnitt des Skitags, nichts über dich oder die Tour.</p></div>`,
  exportHtml: () => '<div class="skiexp" id="skiexp"><button type="button" class="btn sm skiexb" id="skiexbtn">Als Bild teilen …</button></div>',

  /** Zeilen der Abfahrtsliste (neu gezeichnet, sobald die Namen aus OpenStreetMap da sind) */
  abListe(A) {
    const Z = SkiAnsicht, R = SkiRechnung, S = A.summary, vTop = Math.max(1, ...A.abfahrten.map(s => s.vMaxKmh));
    return A.abfahrten.map(s => {
      const best = (S.schnellste === s ? '<span class="gsbest">schnellste</span>' : '') + (S.steilste === s ? '<span class="gsbest">steilste</span>' : '') + (S.laengste === s ? '<span class="gsbest">längste</span>' : ''), nm = Z.abName(s);
      return `<li><button type="button" class="gsth skiab" id="skiab-${s.nr}" data-i="${s.nr - 1}" aria-pressed="false" aria-label="Abfahrt ${s.nr}${nm ? ` (${esc(nm)})` : ''}: hervorheben"><span class="gsthn">${s.nr}</span>
        <span class="gsthm"><b>${F.time(s.t0)}</b>${Z.nameHtml(s)}<span class="gsthv">${F.km(s.streckeM)} · ${F.m(s.verlustM)} Abstieg</span>${Z.stufeAb(s)}${best}</span>
        <span class="skitb"><span class="skitbar" aria-hidden="true"><i style="--f:${(s.vMaxKmh / vTop).toFixed(3)};--c:${R.FARBEN_TEMPO[R.stufeTempo(s.vMaxKmh)]}"></i></span><span class="skitv">${Z.kmh(s.vMaxKmh)}</span></span>
        <small class="gsths"><span>Ø Tempo ${Z.kmh(s.vAvgKmh)}</span> · <span>Gefälle Ø ${Z.gefaelle(s.gefMittelPct, s.gefMittelGrad)}</span> · <span>max. ${Z.gefaelle(s.gefMaxPct, s.gefMaxGrad)}</span>${s.luecke ? ' · <span class="skiluecke">enthält eine Lücke</span>' : ''}</small></button></li>`;
    }).join('');
  },
  /** Zeilen der Liftliste (gleiche Lifte tragen dieselbe Nummer) */
  liftListe(A) {
    const Z = SkiAnsicht;
    return A.lifte.map(s => {
      const nm = Z.liftName(s);
      return `<li><button type="button" class="gsth skili" data-i="${s.nr - 1}" aria-label="Lift ${s.liftNr}${nm ? ` (${esc(nm)})` : ''}: zeigen"><span class="gsthn skin2">L${s.liftNr}</span>
        <span class="gsthm"><b>${F.time(s.t0)}</b>${nm ? `<span class="skinm" translate="no">${esc(nm)}</span>` : ''}<span class="gsthv">${F.m(s.gewinnM)} Aufstieg</span><span class="skistufe"><span>${Z.liftArt(s)}</span></span></span>
        <small class="gsths"><span>${F.dur(s.dauerS)}</span> · <span>${F.km(s.streckeM)}</span>${s.luecke ? ' · <span class="skiluecke">enthält eine Lücke</span>' : ''}</small></button></li>`;
    }).join('');
  },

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
    const Z = SkiAnsicht, R = SkiRechnung, S = A.summary, fixes = A.fixes, t0 = fixes[A.startIdx].t, t1 = fixes[A.endeIdx].t;
    body.innerHTML = '';
    body.append(h('div', { class: 'gssub' }, h('b', null, t.name), h('span', { class: 'muted small' }, Sports.label(t.sport) + ' · ' + F.date(t.start))));

    /* --- Kennzahlen (drei; 2.60.0: nur, was die Tourseite nicht zeigt – Strecke Abfahrten, Höchster Punkt und Dauer stehen in der Tagesbilanz) --- */
    body.append(UI.figs([[Z.zahl(S.abfahrtAnzahl, 0), 'Abfahrten'], [F.m(S.abstiegM), 'Abstieg'], [Z.kmh(S.vMaxKmh), 'Höchste Geschwindigkeit']], { id: 'skifigs', cls: 'gsfigs skifigs' }));

    /* --- Tagesübersicht (Bühne, Färbung, Legende, Wertekarte) --- */
    const knopf = (id, label, sym) => `<button type="button" class="ico gsk" id="${id}" aria-label="${label}" title="${label}">${Ico.svg(sym, 24)}</button>`;
    const stage = `<div class="gs3d skibuehne" id="gs3d"><div class="gsstage" id="gsstage" tabindex="0" role="group" aria-label="Tagesübersicht in 3D" data-ansicht="laedt">
      <canvas class="gsgl" id="gsgl" hidden></canvas><canvas class="gsov" id="gsov"></canvas>
      <div class="gshud skiwahl" id="gshud" hidden></div>
      <div class="gstools" id="gstools">${knopf('gszoomin', 'Vergrößern', 'plus')}${knopf('gszoomout', 'Verkleinern', 'minus')}${knopf('gsreset', 'Ansicht zurücksetzen', 'replay')}${knopf('gshoch', 'Höher: Gelände stärker überhöhen', 'hoeher')}${knopf('gsflach', 'Flach: Gelände weniger überhöhen', 'flacher')}<button type="button" class="ico gsk" id="gsfs" aria-label="Vollbild" title="Vollbild"></button></div>
      <div class="gsmsg" id="gsmsg" role="status" hidden></div><div class="gsattr" id="gsattr"></div></div>
      <div class="gsctl skictl" id="gsctl"><div class="gsopt skiopt">${Z.modusHtml()}${Z.lookHtml()}</div><ul class="skileg" id="skileg" aria-label="Legende"></ul></div></div>
      ${Z.osmHtml()}${Z.exportHtml()}
      <p class="muted small gshint" id="gshint"><span>${Z.HINT}</span> <span>${Z.HINT_GELAENDE}</span></p>
      <div class="skikarte" id="skikarte" hidden></div><p class="muted small skikarte0" id="skikarte0">Eine Abfahrt antippen zeigt ihre Werte.</p>`;
    body.append(UI.section('Tagesübersicht', h('div', { html: stage }), { id: 'skisec-tag' }));

    /* --- Zeitverteilung (Piste, Lift, Warten, Pause, Aufstieg zu Fuß) --- */
    body.append(UI.section('Zeitverteilung', h('div', { html: Z.zeitHtml(A) }), { id: 'skisec-zeit', sub: F.dur(S.zeit.gesamt) }));

    /* --- Abfahrten (Reihenfolge des Tages, Balken der höchsten Geschwindigkeit) --- */
    const liste = `<ol class="gsthl skiabl" id="skiabl">${Z.abListe(A)}</ol>`;
    body.append(UI.section('Abfahrten', h('div', { html: liste }), { id: 'skisec-ab', sub: anz(S.abfahrtAnzahl, 'Abfahrt', 'Abfahrten') }));

    /* --- Karte (eingeklappt) --- */
    const karte = `<div class="skiktl"><button type="button" class="btn sm" id="skiall" hidden>Ganzen Tag zeigen</button></div>
      <div class="skimap" id="skimap" role="group" aria-label="Karte der Abfahrten"></div>
      <p class="muted small gshint" id="skimaphint">Eine Abfahrt in der Liste oder auf der Karte antippen hebt sie hervor.</p>`;
    body.append(h('details', { class: 'gswert skikartesec', id: 'skisec-map' }, h('summary', null, 'Karte · ' + F.km(S.gesamtM)), h('div', { html: karte })));

    /* --- Höhenprofil --- */
    const prof = `<div class="gsprof" id="gsprof" role="img" aria-label="Höhenprofil des Skitags"><svg id="gsps" viewBox="0 0 1000 150" preserveAspectRatio="none" focusable="false"></svg>
      <span class="gsax gsax-hi" id="gsaxhi"></span><span class="gsax gsax-lo" id="gsaxlo"></span><span class="gsax gsax-t0" id="gsaxt0"></span><span class="gsax gsax-t1" id="gsaxt1"></span></div>
      <ul class="skileg" id="skileg2" aria-label="Legende"></ul>`;
    body.append(UI.section('Höhenprofil', h('div', { html: prof }), { id: 'skisec-prof' }));

    /* --- Tagesbilanz --- */
    const klein = x => `<small>${x}</small>`, row = (l, v, k) => `<div class="gsr"><dt>${l}</dt><dd>${v}${k ? klein(k) : ''}</dd></div>`;
    const nr = (s, w) => (s ? `<span>Abfahrt</span> ${s.nr} · ${w}` : '–'), mitA = S.abfahrtAnzahl > 0, takt = GsRechnung.takt(fixes);
    const daten = '<dl class="gsdl" id="skidaten">' +
      row('Dauer', F.dur(S.zeit.gesamt), `${F.time(t0)} <span>bis</span> ${F.time(t1)}`) +
      row('Aktive Zeit', F.dur(S.zeit.gesamt - S.zeit.pause), '<span>Dauer ohne Pausen</span>') +
      Z.ZEIT.filter(z => z[0] !== 'aufstieg' || S.zeit.aufstieg > 0).map(z => row(z[1], F.dur(S.zeit[z[0]]), `<span>${z[2]}</span>`)).join('') +
      row('Abfahrten', Z.zahl(S.abfahrtAnzahl, 0)) +
      row('Lifte', Z.zahl(S.liftAnzahl, 0)) +
      (S.aufstiegAnzahl ? row('Aufstiege zu Fuß', Z.zahl(S.aufstiegAnzahl, 0), F.m(S.aufstiegM)) : '') +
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
      '<p class="muted small gsnote">Alle Werte sind aus den GPS-Daten berechnet (Schätzung). Das Gefälle wird über Stücke von mindestens 100 m Strecke gemessen, Ausreißer über 80 % zählen nicht. Die Gefälle-Farbe (grün bis 15 %, blau bis 25 %, rot bis 40 %, darüber schwarz) muss nicht die Farbe der ausgeschilderten Piste sein.</p>' +
      '<p class="muted small gsnote">Es gilt die Höhe aus der Aufzeichnung (Uhr).</p>';
    body.append(UI.section('Tagesbilanz', h('div', { html: daten + hinweise }), { id: 'skisec-bilanz' }));

    /* --- Lifte (eingeklappt; gleiche Lifte tragen dieselbe Nummer) --- */
    const lifte = A.lifte.length
      ? `<ol class="gsthl skilifte" id="skilifte">${Z.liftListe(A)}</ol><p class="muted small gsnote" id="skilihint">Die Art des Lifts ist aus der Geschwindigkeit geschätzt. Gleiche Lifte (Tal- und Bergstation am selben Ort) tragen dieselbe Nummer.</p>`
      : '<p class="muted" id="skilinone">An diesem Tag wurde kein Lift erkannt.</p>';
    body.append(h('details', { class: 'gswert skilift', id: 'skili' }, h('summary', null, 'Lifte · ' + anz(S.liftAnzahl, 'Lift', 'Lifte')), h('div', { html: lifte })));

    const Q = { A, t, t0, t1, modus: Z.wahl(), spur: null, sel: -1, marken: [], start: Z.startansicht(A), dunkel: Z.dunkel(), map: null, layer: null, selLayer: null, bounds: null, stageEnde: null, tot: false, osm: { status: '', n: { abfahrten: 0, lifte: 0 }, daten: null } };
    Z.S = Q;
    Q.spur = R.spur(A, Q.modus, Q.dunkel);
    Z.karte();
    Z.farbe(Q.modus, true);
    Z.stage();
    Z.bedienung();
    Z.hebe();
    Z.zeitStile();
    Z.osmStart();
    if (typeof SkiExport !== 'undefined') SkiExport.start();
    return () => {
      Q.tot = true;
      if (Q.stageEnde) Q.stageEnde();
      if (Q.map) MapKit.abbauen(Q.map);
      Q.map = null;
      if (Z.S === Q) Z.S = null;
    };
  },

  /* ---------- Namen aus OpenStreetMap laden und zuordnen (2.57.0) ----------
     Rückfall still: ohne Verbindung, bei Fehler des Kartendienstes, ohne passende Wege oder bei ausgeschaltetem Schalter bleibt alles wie bisher („Abfahrt 5“, „L1“, Farbe aus dem Gefälle).
     Die App fragt Overpass selbst (Native.http, vier Server, Wartezeit OSM_MS je Server, Wiederholung bei 429/5xx und „remark“-Abbruch); gesendet wird nur das Rechteck um den Skitag. Das Ergebnis liegt je Tour im kv „skiosm:<id>“ und ist offline nutzbar. */
  OSM_SERVER: ['https://overpass-api.de/api/interpreter', 'https://lz4.overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://overpass.kumi.systems/api/interpreter', 'https://overpass.openstreetmap.fr/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter'],
  OSM_MS: 30000,      // Wartezeit je Server (ein Test darf sie verkürzen)
  OSM_RUNDEN: 3,      // zweite Runde mit kurzer Pause bei 429/502/503/504 und bei Abbruch (remark)
  OSM_PAUSE_MS: 1500,
  OSM_GESAMT_MS: 110000,
  OSM_RUHE_MS: 20000,      // nach einem Fehler des Dienstes so lange nicht erneut fragen (keine Dauerschleife); „Neu laden“ ignoriert sie
  ruheBis: 0,
  osmAn: () => Set_.get('skiOsm') !== false,
  /** Kurzer Servername für die Ursache: „overpass-api.de“, „lz4.overpass-api.de“, „kumi.systems“ */
  osmHost(u) { const h = u.split('//')[1].split('/')[0]; return h.startsWith('overpass.') && h !== 'overpass.private.coffee' ? h.slice(9) : h; },
  /** Wege im Rechteck holen (Overpass-Elemente, reduziert). Wirft bei Fehler aller Server einen Error mit der Ursache je Server
      („Overpass: HTTP 429 (overpass-api.de); Zeitüberschreitung (kumi.systems)“). HTTP 200 mit „remark“ ohne Elemente (Overpass bricht so ab) zählt als Fehler. */
  async osmHole(box) {
    const Z = SkiAnsicht, q = SkiRechnung.osmAnfrage(box), fehler = [], ende = Date.now() + Z.OSM_GESAMT_MS;
    const WIEDER = [429, 502, 503, 504];
    for (let runde = 0; runde < Z.OSM_RUNDEN; runde++) {
      let wieder = false;
      for (const u of Z.OSM_SERVER) {
        if (Date.now() >= ende) break;
        const h = Z.osmHost(u);
        try {
          const r = await Promise.race([
            Native.http({ url: u + '?data=' + encodeURIComponent(q), headers: { 'User-Agent': 'MeinTourentagebuch/2.57 (privat; +https://github.com/hilde0407/mein-tourentagebuch)', 'Accept': 'application/json' } }),
            new Promise((ok, no) => setTimeout(() => no(new Error('Zeitüberschreitung')), Z.OSM_MS)),
          ]);
          if (r.status !== 200) {
            fehler.push('HTTP ' + r.status + ' (' + h + ')');
            if (WIEDER.includes(r.status)) { wieder = true; if (Z.OSM_RUNDEN > 1) await new Promise(f => setTimeout(f, Z.OSM_PAUSE_MS * (runde + 1))); }
            continue;
          }
          let js;
          try { js = JSON.parse(r.body); } catch (e) { const kopf = String(r.body || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 50); fehler.push('keine JSON-Antwort (' + h + (kopf ? ': ' + kopf : '') + ')'); continue; }
          const els = (js && js.elements) || [], rem = String((js && js.remark) || '').trim();
          if (rem && !els.length) { fehler.push('Abbruch: ' + rem.slice(0, 60) + ' (' + h + ')'); wieder = true; continue; }
          return SkiRechnung.osmReduziere(els);
        } catch (e) { fehler.push(String((e && e.message) || e || 'Fehler').slice(0, 60) + ' (' + h + ')'); }
      }
      if (!wieder || Date.now() >= ende) break;
    }
    throw new Error('Overpass: ' + (fehler.length ? fehler.join('; ') : 'keine Antwort'));
  },
  osmStart() {
    const Z = SkiAnsicht, cb = document.getElementById('skiosm'), neu = document.getElementById('skiosmneu');
    if (!cb) return;
    cb.checked = Z.osmAn();
    cb.onchange = () => { Z.merke('skiOsm', !!cb.checked); Z.osmLaden(false); };
    if (neu) neu.onclick = () => Z.osmLaden(true);
    Z.osmLaden(false);
  },
  async osmLaden(neu) {
    const Z = SkiAnsicht, Q = Z.S;
    if (!Q) return;
    const o = Q.osm, A = Q.A, R = SkiRechnung;
    const fertig = () => { if (Z.S !== Q) return; Z.osmZustand(); Z.namenAktualisieren(); };
    const ohne = status => { R.osmAnwenden(A, null); o.status = status; o.n = { abfahrten: 0, lifte: 0 }; return fertig(); };
    if (!Z.osmAn()) return ohne('aus');
    const box = R.osmRahmen(A);
    if (!box) return ohne('fehler');
    o.status = 'laedt';
    Z.osmZustand();
    const key = 'skiosm:' + Q.t.id;
    let alt = null;
    try { alt = await DB.kvGet(key, null); } catch (e) { alt = null; }
    if (Z.S !== Q) return;
    if (!alt || !Array.isArray(alt.ways)) alt = null;
    let ways = null, gespeichert = false;
    o.ursache = '';
    if (alt && !neu && R.osmDeckt(alt.bbox, box) && Date.now() / 1000 - alt.ts < R.OSM_GUELTIG_S) { ways = alt.ways; gespeichert = true; }
    else if (neu || Date.now() >= Z.ruheBis) {      // „Neu laden“ ignoriert die Ruhezeit nach einem Ausfall
      try {
        ways = await Z.osmHole(box);
        try { await DB.kvSet(key, { v: 1, bbox: box, ts: Math.floor(Date.now() / 1000) - (ways.length ? 0 : R.OSM_GUELTIG_S - 86400), ways }); } catch (e) { /* Speicher voll: egal, dann nur ohne Merken */ }      // leeres Ergebnis ist verdächtig: nur einen Tag merken (ts zurückdatiert)
      } catch (e) { ways = null; o.ursache = String((e && e.message) || e || '').slice(0, 300); Z.ruheBis = Date.now() + Z.OSM_RUHE_MS; if (typeof console !== 'undefined') console.warn('Pistennamen: ' + o.ursache); }      // keine Verbindung oder Dienst gestört: still zurück auf die Nummern
    }
    if (Z.S !== Q) return;
    if (!ways && alt) { ways = alt.ways; gespeichert = true; }      // veraltet oder kleineres Rechteck, aber besser als nichts
    if (!ways) return ohne('fehler');
    o.daten = { ways, gespeichert };
    o.n = R.osmAnwenden(A, { ways });
    o.status = !ways.length ? 'leer' : o.n.abfahrten + o.n.lifte ? (gespeichert ? 'gespeichert' : 'ok') : 'keine';
    fertig();
  },
  osmZustand() {
    const Z = SkiAnsicht, Q = Z.S, z = document.getElementById('skiosmz'), neu = document.getElementById('skiosmneu');
    if (!Q || !z) return;
    const o = Q.osm, A = Q.A;
    let t = '';
    if (o.status === 'laedt') t = 'Pistennamen werden geladen …';
    else if (o.status === 'ok' || o.status === 'gespeichert') t = `Zugeordnet: ${Z.zahl(o.n.abfahrten, 0)}\u00a0${o.n.abfahrten === 1 ? 'Abfahrt' : 'Abfahrten'}, ${Z.zahl(o.n.lifte, 0)}\u00a0${o.n.lifte === 1 ? 'Lift' : 'Lifte'} (von ${Z.zahl(A.abfahrten.length, 0)} und ${Z.zahl(A.lifte.length, 0)})${o.status === 'gespeichert' ? ' · gespeichert' : ''}`;
    else if (o.status === 'keine') t = 'In OpenStreetMap passt hier keine Piste und kein Lift sicher zur Spur. Es gelten die Nummern.';
    else if (o.status === 'leer') t = 'In OpenStreetMap gibt es hier keine Pisten und Lifte. Es gelten die Nummern.';
    else if (o.status === 'fehler') t = 'Die Pistennamen sind gerade nicht erreichbar. Es gelten die Nummern.';
    z.textContent = t;
    z.hidden = !t;
    const u = document.getElementById('skiosmu');
    if (u) { u.textContent = o.status === 'fehler' && o.ursache ? 'Ursache: ' + o.ursache : ''; u.hidden = !u.textContent; }
    if (neu) neu.hidden = !['ok', 'gespeichert', 'keine', 'leer', 'fehler'].includes(o.status);
  },
  /** Listen, Karte, Marken und Wertekarte mit den (neuen oder entfernten) Namen neu zeichnen */
  namenAktualisieren() {
    const Z = SkiAnsicht, Q = Z.S;
    if (!Q) return;
    const ab = document.getElementById('skiabl'), li = document.getElementById('skilifte'), hint = document.getElementById('skilihint');
    if (ab) ab.innerHTML = Z.abListe(Q.A);
    if (li) li.innerHTML = Z.liftListe(Q.A);
    if (hint) hint.textContent = Q.A.lifte.some(l => l.osm)
      ? 'Name und Art des Lifts stammen, wo vorhanden, aus OpenStreetMap, sonst ist die Art aus der Geschwindigkeit geschätzt. Gleiche Lifte (Tal- und Bergstation am selben Ort) tragen dieselbe Nummer.'
      : 'Die Art des Lifts ist aus der Geschwindigkeit geschätzt. Gleiche Lifte (Tal- und Bergstation am selben Ort) tragen dieselbe Nummer.';
    Z.zeichne();
    Z.hebe();
  },

  /* ---------- Zeitverteilung: Balken der Anteile, Legende mit Werten, Tageszeitleiste ----------
     Rollen aus SkiRechnung (summary.zeit, zeitleiste). Farben und Muster stehen in app.css (skiz-…), die Werte stehen immer im Text daneben. */
  /** Breiten und Lagen als Eigenschaften setzen (data-fl, data-l, data-w) */
  zeitStile() {
    document.querySelectorAll('#skizeit [data-fl], #skizeit [data-l]').forEach(e => {
      if (e.dataset.fl) e.style.flex = e.dataset.fl;
      if (e.dataset.l) e.style.setProperty('--l', e.dataset.l);
      if (e.dataset.w) e.style.setProperty('--w', e.dataset.w);
    });
  },
  zeitHtml(A) {
    const Z = SkiAnsicht, ZT = A.summary.zeit, G = Math.max(1, ZT.gesamt), t0 = A.t[A.startIdx], dt = Math.max(1, A.t[A.endeIdx] - t0), teile = Z.ZEIT.filter(z => ZT[z[0]] >= 1);
    const bar = teile.map(z => `<i class="skiz skiz-${z[0]}" data-fl="${ZT[z[0]].toFixed(1)}"></i>`).join('');
    const leg = teile.map(z => `<li><i class="skizsw skiz-${z[0]}" aria-hidden="true"></i><span class="skizn">${z[1]}<small>${z[2]}</small></span><b class="skizv">${F.dur(ZT[z[0]])}</b><span class="skizp">${Z.zahl((100 * ZT[z[0]]) / G, 0)} %</span></li>`).join('');
    const seg = A.zeitleiste.map(l => `<i class="skiz skiz-${l.rolle}" data-l="${(((l.t0 - t0) / dt) * 100).toFixed(3)}%" data-w="${(((l.t1 - l.t0) / dt) * 100).toFixed(3)}%"></i>`).join('');
    // Beschriftung zu runden Uhrzeiten: Abstand 15, 30, 60, 120 oder 180 Minuten, so dass höchstens sechs Marken entstehen
    const schrittMin = [15, 30, 60, 120, 180].find(m => dt / 60000 / m <= 6) || 240, ticks = [], hh = new Date(t0);
    if (schrittMin < 60) hh.setMinutes(Math.floor(hh.getMinutes() / schrittMin) * schrittMin, 0, 0);
    else { hh.setMinutes(0, 0, 0); hh.setHours(Math.floor(hh.getHours() / (schrittMin / 60)) * (schrittMin / 60)); }
    for (let m = hh.getTime(); m < t0 + dt && ticks.length < 12; m += schrittMin * 60000) {
      if (m > t0 + dt * 0.04 && m < t0 + dt * 0.96) ticks.push(`<span class="skizx" data-l="${(((m - t0) / dt) * 100).toFixed(3)}%">${F.time(m)}</span>`);
    }
    const lifte = A.lifte.length, wn = A.summary.wartenAnzahl, notiz = [];
    if (ZT.warten >= 1 && lifte) notiz.push(`<p class="muted small gsnote" id="skizwarten">Gewartet wurde an ${Z.zahl(wn, 0)} von ${Z.zahl(lifte, 0)} Liftfahrten, Wartezeit im Schnitt: ${F.dur(ZT.warten / Math.max(1, wn))}</p>`);
    if (ZT.pauseOhneAufzeichnung >= 60) notiz.push(`<p class="muted small gsnote" id="skizluecke">Von den Pausen sind ${F.dur(ZT.pauseOhneAufzeichnung)} ohne Aufzeichnung (Uhr aus oder kein Empfang).</p>`);
    return `<div class="skizeit" id="skizeit">
      <div class="skizbar" id="skizbar" role="img" aria-label="Anteile der Zeit am Tag">${bar}</div>
      <ul class="skizleg" id="skizleg" aria-label="Zeitverteilung">${leg}</ul>
      <p class="skizkopf"><b>Der Tag im Verlauf</b> <span class="muted">${F.time(t0)} <span>bis</span> ${F.time(t0 + dt)}</span></p>
      <div class="skizlt" id="skizlt" role="img" aria-label="Tageszeitleiste"><div class="skizseg">${seg}</div>${ticks.join('')}</div>
      ${notiz.join('')}
      <p class="muted small gsnote">Warten am Lift ist Stillstand bis 10 Minuten nahe der Talstation, unmittelbar vor einem Lift. Eine Pause ist Stillstand ab 3 Minuten sonst, auch eine Lücke über 10 Minuten ohne Aufzeichnung. Aufstieg zu Fuß ist langsames Steigen ohne Lift (Tour, Fellaufstieg). Alles ist aus den GPS-Daten geschätzt.</p>
    </div>`;
  },

  /** Startansicht: Kamera talwärts vom Tag (Ebene durch die Höhen der Abfahrten: bergab zeigt −(b, c)), 49° Blickwinkel; zoom 0 = so nah, dass der ganze Tag das Bild füllt */
  startansicht(A) {
    const fx = A.fixes, lat0 = fx[A.startIdx].lat, lon0 = fx[A.startIdx].lon, kx = 111320 * Math.cos(lat0 * Math.PI / 180), ky = 111320;
    let n = 0, sx = 0, sy = 0, sz = 0;
    const P = [];
    for (let i = A.startIdx; i <= A.endeIdx; i++) if (A.kindIdx[i] === 0) {
      const p = [(fx[i].lon - lon0) * kx, (fx[i].lat - lat0) * ky, A.alt[i]];
      P.push(p); sx += p[0]; sy += p[1]; sz += p[2]; n++;
    }
    let yaw = 0.6;
    if (n > 3) {
      sx /= n; sy /= n; sz /= n;
      let xx = 0, yy = 0, xy = 0, xz = 0, yz = 0;
      for (const p of P) {
        const x = p[0] - sx, y = p[1] - sy, z = p[2] - sz;
        xx += x * x; yy += y * y; xy += x * y; xz += x * z; yz += y * z;
      }
      const det = xx * yy - xy * xy;
      if (Math.abs(det) > 1e-6) {
        const b = (xz * yy - yz * xy) / det, c = (yz * xx - xz * xy) / det;
        if (Math.hypot(b, c) > 0.02) yaw = Math.atan2(-b, c);      // Kamera auf der Talseite: Blick bergauf
      }
    }
    return { yaw, pitch: 0.85, zoom: 0 };
  },

  /* ---------- Färben nach Geschwindigkeit, Gefälle oder Tageszeit ---------- */
  farbe(modus, erst) {
    const Z = SkiAnsicht, Q = Z.S;
    if (!Q) return;
    Q.modus = modus;
    Z.merke('skiFarbe', modus);
    Q.spur = SkiRechnung.spur(Q.A, modus, Q.dunkel);
    document.querySelectorAll('#skimodus .skimb').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.m === modus)));
    for (const id of ['skileg', 'skileg2']) { const e = document.getElementById(id); if (e) e.innerHTML = Z.legendeHtml(modus, Q); }
    if (!erst) {
      Z.zeichne();
      const g = window.GS_STAGE;
      if (g && g.setSpur) g.setSpur(Q.spur);
    }
    Z.profil();
    if (Q.sel >= 0) Z.kartenFuellen();
  },

  /* ---------- Karte ---------- */
  karte() {
    const Z = SkiAnsicht, Q = Z.S, A = Q.A, fx = A.fixes;
    Q.map = MapKit.create(document.getElementById('skimap'));
    const bb = [];
    for (let i = A.startIdx; i <= A.endeIdx; i++) bb.push([fx[i].lat, fx[i].lon]);
    Q.bounds = L.latLngBounds(bb).pad(0.08);
    Q.map.fitBounds(Q.bounds);
    Q.layer = L.layerGroup().addTo(Q.map);
    Q.selLayer = L.layerGroup().addTo(Q.map);
    Z.zeichne();
    const d = document.getElementById('skisec-map');      // die Karte steckt in einem Abschnitt, der zugeklappt sein kann: beim Aufklappen neu messen
    if (d) d.addEventListener('toggle', () => { if (d.open && Q.map) { Q.map.invalidateSize(); Q.map.fitBounds(Q.bounds); } });
  },
  /** Liftname zu einem Punkt des Tages (Lifte tragen ihr Ergebnis in s.osm) */
  liftNameBei(A, i) {
    const l = A.lifte.find(x => i >= x.a && i <= x.e), nm = l ? SkiAnsicht.liftName(l) : '';
    return nm ? `L${l.liftNr} ${nm}` : '';
  },
  /** Text für eine Leaflet-Hilfe: als Textknoten, nie als HTML (Namen sind Daten) */
  tipText(t) { const e = document.createElement('span'); e.textContent = t; e.setAttribute('translate', 'no'); return e; },
  /** Linienzüge nach Klasse: erst Rand (hell), dann Farbe; Lifte gestrichelt, Nummern an den Abfahrten */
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
        const lnm = ab ? Z.abName(A.abfahrten[r[4] - 1]) : r[3] === 1 ? Z.liftNameBei(A, r[0]) : '';
        const pl = L.polyline(lat, { color: sp.farben[r[2]], weight: w, opacity: 1, dashArray: sp.strich[r[2]] ? '8 7' : null, lineCap: 'round', lineJoin: 'round', interactive: ab || !!lnm });
        if (ab) pl.on('click', () => Z.waehle(r[4] - 1, 'karte'));
        if (lnm) pl.bindTooltip(Z.tipText(lnm), { sticky: true, direction: 'top' });
        pl.addTo(Q.layer);
      }
    }
    for (const s of A.abfahrten) {
      const p = fx[s.a], nm = Z.abName(s), st = s.osm && s.osm.stufe >= 0 ? ` skin${s.osm.stufe}` : '';      // Rand in der Farbe der Piste (OpenStreetMap)
      const m = L.marker([p.lat, p.lon], { icon: L.divIcon({ className: 'skinr' + st, html: `<span>${s.nr}</span>`, iconSize: [26, 26], iconAnchor: [13, 13] }), keyboard: false, title: nm ? `Abfahrt ${s.nr}: ${nm}` : 'Abfahrt ' + s.nr });
      m.on('click', () => Z.waehle(s.nr - 1, 'karte'));
      m.addTo(Q.layer);
    }
    Z.hebeKarte();
  },
  /** Gewählte Abfahrt auf der Karte hervorheben (breite helle Linie mit Rand darunter); passen: die Karte darauf einpassen */
  hebeKarte(passen) {
    const Q = SkiAnsicht.S;
    if (!Q || !Q.selLayer || !Q.map) return;
    Q.selLayer.clearLayers();
    const all = document.getElementById('skiall');
    if (all) all.hidden = Q.sel < 0;
    if (Q.sel < 0) { if (passen) Q.map.fitBounds(Q.bounds); return; }
    const s = Q.A.abfahrten[Q.sel], lat = [];
    for (let i = s.a; i <= s.e; i++) lat.push([Q.A.fixes[i].lat, Q.A.fixes[i].lon]);
    L.polyline(lat, { color: '#000000', weight: 14, opacity: 0.55, interactive: false, lineCap: 'round' }).addTo(Q.selLayer);
    L.polyline(lat, { color: '#ffd400', weight: 10, opacity: 0.95, interactive: false, lineCap: 'round' }).addTo(Q.selLayer);
    Q.selLayer.eachLayer(l => l.bringToBack && l.bringToBack());
    if (passen) Q.map.fitBounds(L.latLngBounds(lat).pad(0.25), { maxZoom: 17 });
  },

  /* ---------- Auswahl einer Abfahrt (Liste, Bild, Karte) ---------- */
  /** i = Index in A.abfahrten (−1 = keine). aus: „liste“ (nochmal antippen hebt die Wahl auf), „karte“ */
  waehle(i, aus) {
    const Z = SkiAnsicht, Q = Z.S;
    if (!Q || i < -1 || i >= Q.A.abfahrten.length) return;
    Q.sel = Q.sel === i && aus === 'liste' ? -1 : i;
    Z.hebe(true);
    if (Q.sel >= 0 && aus === 'liste') {      // aus der Liste: die Bühne in den Blick holen
      const st = document.getElementById('gsstage');
      if (st) { const r = st.getBoundingClientRect(); if (r.top < 0 || r.bottom > innerHeight) st.scrollIntoView({ block: 'nearest', behavior: Z.leise() ? 'auto' : 'smooth' }); }
    }
  },
  hebe(passen) {
    const Z = SkiAnsicht, Q = Z.S;
    if (!Q) return;
    document.querySelectorAll('#skiabl .skiab').forEach(b => b.setAttribute('aria-pressed', String(+b.dataset.i === Q.sel)));
    Z.hebeKarte(passen);
    const s = Q.sel >= 0 ? Q.A.abfahrten[Q.sel] : null, k = document.getElementById('skikarte'), k0 = document.getElementById('skikarte0'), hud = document.getElementById('gshud');
    if (k && k0) { k.hidden = !s; k0.hidden = !!s; if (s) Z.kartenFuellen(); }
    if (hud) {
      hud.hidden = !s;
      hud.innerHTML = s ? `<span><i>Abfahrt</i> <b>${s.nr}</b>${Z.abName(s) ? ` <b class="skihudn" translate="no">${esc(Z.abName(s))}</b>` : ''}</span><span><i>Geschwindigkeit</i> <b>${Z.kmh(s.vMaxKmh)}</b></span><span><i>Gefälle</i> <b>${Z.pct(s.gefMaxPct)}</b></span>` : '';
    }
    const g = window.GS_STAGE;
    if (g && g.setUebersicht) g.setUebersicht({ sel: s ? [s.a, s.e] : null });
    else if (g) g.redraw();
  },
  /** Tipp ins Bild: hit = {nr, i, d} der Abfahrt unter dem Finger oder null (Wahl aufheben) */
  tipp(hit) {
    const Z = SkiAnsicht, Q = Z.S;
    if (!Q) return;
    const neu = hit && hit.nr ? hit.nr - 1 : -1;
    if (neu === Q.sel) return;
    Q.sel = neu;
    Z.hebe(true);
  },
  kartenFuellen() {
    const Z = SkiAnsicht, Q = Z.S, s = Q.sel >= 0 ? Q.A.abfahrten[Q.sel] : null, k = document.getElementById('skikarte');
    if (k && s) k.innerHTML = Z.kartenHtml(s);
  },
  /** Wertekarte der gewählten Abfahrt: Werte und Höhenprofil (nach der gewählten Färbung) */
  kartenHtml(s) {
    const Z = SkiAnsicht, dl = (l, v) => `<div class="skikr"><dt>${l}</dt><dd>${v}</dd></div>`;
    return `<div class="skikh"><span class="skikn" aria-hidden="true">${s.nr}</span><b>Abfahrt ${s.nr}</b>${Z.nameHtml(s)}<span class="skikz">${F.time(s.t0)}</span>${Z.stufeAb(s)}<button type="button" class="skikx" id="skikx" aria-label="Auswahl aufheben" title="Auswahl aufheben">${Ico.svg('close', 22)}</button></div>
      <dl class="skikdl">${dl('Geschwindigkeit', `Ø ${Z.kmh(s.vAvgKmh)} · max. ${Z.kmh(s.vMaxKmh)}`)}${dl('Höhe', `${F.m(s.hStart)} → ${F.m(s.hEnde)} <small>(${F.m(s.verlustM)} Abstieg)</small>`)}${dl('Gefälle', `Ø ${Z.gefaelle(s.gefMittelPct, s.gefMittelGrad)} · max. ${Z.pct(s.gefMaxPct)}`)}${s.osm && s.osm.stufe >= 0 ? dl('Gefälle-Farbe', Z.stufeHtml(s.stufe)) : ''}${dl('Strecke', F.km(s.streckeM))}${dl('Dauer', F.dur(s.dauerS))}</dl>
      <div class="skikprof" id="skikprof" role="img" aria-label="Höhenprofil der Abfahrt">${Z.profilAb(s)}<span class="skikpa">${F.m(s.hStart)}</span><span class="skikpb">${F.m(s.hEnde)}</span></div>`;
  },
  /** Höhenprofil einer Abfahrt (SVG, x = Strecke, Farbe nach der gewählten Färbung) */
  profilAb(s) {
    const Q = SkiAnsicht.S, A = Q.A, sp = Q.spur, cols = SkiRechnung.profil(A, s.a, s.e, 110), W = 300, H = 64, pad = 5;
    let mn = 1e9, mx = -1e9;
    for (const c of cols) { mn = Math.min(mn, c.lo); mx = Math.max(mx, c.hi); }
    const L0 = Math.max(1, A.cum[s.e] - A.cum[s.a]), rg = Math.max(10, mx - mn);
    const pts = cols.map(c => [((A.cum[c.i] - A.cum[s.a]) / L0) * W, H - pad - (((c.lo + c.hi) / 2 - mn) / rg) * (H - 2 * pad), sp.cls[c.i]]);
    if (pts.length < 2) return '';
    let svg = `<path class="skifa2" d="M${pts[0][0].toFixed(1)},${H} L${pts.map(p => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' L')} L${pts[pts.length - 1][0].toFixed(1)},${H}Z"/>`;
    let k = 0;
    while (k < pts.length - 1) {
      const c = pts[k][2];
      let j = k;
      while (j + 1 < pts.length - 1 && pts[j + 1][2] === c) j++;
      svg += `<path class="skil" stroke="${sp.farben[c]}" stroke-width="3" d="M${pts.slice(k, j + 2).map(p => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' L')}"/>`;
      k = j + 1;
    }
    return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" focusable="false" aria-hidden="true">${svg}</svg>`;
  },

  /* ---------- Höhenprofil des Tages ---------- */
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
    e.innerHTML = svg;
    document.getElementById('gsaxhi').textContent = F.m(mx);
    document.getElementById('gsaxlo').textContent = F.m(mn);
    document.getElementById('gsaxt0').textContent = F.time(Q.t0);
    document.getElementById('gsaxt1').textContent = F.time(Q.t1);
  },

  /* ---------- Marken im Bild: Start- und Zielnummern der Abfahrten, Lifte mit Stationen und Nummer ----------
     Wird von der 3D-Ansicht nach den Linien aufgerufen (hooks.zeichne). Überlappungsarm: jede Marke sucht einen freien Platz im Ring um ihren Punkt; die gewählte Abfahrt wird immer gezeichnet,
     alles andere nur, wo Platz ist (zuerst Starts, dann Lifte, zuletzt Ziele). Verdeckte Punkte (hinter dem Gelände) sind abgeblendet. */
  marken(o, api) {
    const Z = SkiAnsicht, Q = Z.S;
    if (!Q) return;
    const A = Q.A, sel = Q.sel, nacht = api.dunkel, ink = nacht ? '#f2f5f9' : '#16202b', papier = nacht ? '#16202b' : '#ffffff', MK = Z.MARK, bel = [], gez = [];
    const frei = (x, y, r) => x > r && y > r && x < api.W - r && y < api.H - r && bel.every(b => Math.hypot(b.x - x, b.y - y) >= b.r + r + 1);
    const platz = (p, r, pflicht) => {
      for (const [dx, dy] of Z.OFFS) { const x = p[0] + dx, y = p[1] + dy; if (frei(x, y, r)) return [x, y]; }
      return pflicht ? [p[0], p[1]] : null;
    };
    o.save();
    o.font = "700 11px system-ui, -apple-system, 'Segoe UI', sans-serif";
    o.textAlign = 'center';
    o.textBaseline = 'middle';
    for (const g of A.liftGruppen) {      // Stationen der Lifte (kleine Punkte, ohne Kollisionsprüfung): Tal gefüllt, Berg hohl
      const l = g.erste, lo = A.alt[l.a] <= A.alt[l.e] ? [l.a, l.e] : [l.e, l.a], dim = sel >= 0 ? 0.6 : 1;
      [[lo[0], true], [lo[1], false]].forEach(([i, tal]) => {
        const p = api.pt(i);
        if (!p) return;
        o.globalAlpha = (api.sichtbar(i) ? 1 : 0.5) * dim;
        o.beginPath(); o.arc(p[0], p[1], MK.stat, 0, 7);
        o.fillStyle = tal ? ink : papier; o.fill();
        o.lineWidth = 2; o.strokeStyle = tal ? papier : ink; o.stroke();
        gez.push({ art: tal ? 'tal' : 'berg', nr: g.nr, x: p[0], y: p[1], r: MK.stat });
      });
    }
    const kreis = (p, r, text, fuell, rand, schrift, alpha, art, nr) => {
      o.globalAlpha = alpha;
      o.beginPath(); o.arc(p[0], p[1], r, 0, 7);
      o.fillStyle = fuell; o.fill();
      o.lineWidth = 2; o.strokeStyle = rand; o.stroke();
      o.fillStyle = schrift; o.fillText(text, p[0], p[1] + 0.5);
      bel.push({ x: p[0], y: p[1], r });
      gez.push({ art, nr, x: p[0], y: p[1], r });
    };
    const kapsel = (p, text, alpha, nr, w) => {
      o.globalAlpha = alpha;
      o.beginPath();
      if (o.roundRect) o.roundRect(p[0] - w / 2, p[1] - 8, w, 16, 8); else o.rect(p[0] - w / 2, p[1] - 8, w, 16);
      o.fillStyle = nacht ? '#dfe4ec' : '#323a47'; o.fill();
      o.lineWidth = 2; o.strokeStyle = nacht ? '#16202b' : '#ffffff'; o.stroke();
      o.fillStyle = nacht ? '#16202b' : '#ffffff'; o.fillText(text, p[0], p[1] + 0.5);
      bel.push({ x: p[0], y: p[1], r: Math.max(w / 2, 9) });
      gez.push({ art: 'lift', nr, x: p[0], y: p[1], r: w / 2 });
    };
    const farbeKreis = (s, ziel) => {
      if (sel === s.nr - 1) return ziel ? ['#fff3b0', '#16202b', '#16202b'] : ['#ffd400', '#16202b', '#16202b'];
      const pf = s.osm && s.osm.stufe >= 0 ? SkiRechnung.FARBEN_GEF[s.osm.stufe] : null;      // Rand in der Farbe der Piste (OpenStreetMap), sonst hell bzw. dunkel
      return ziel ? [papier, pf || ink, ink] : [ink, pf || papier, papier];
    };
    const abfahrt = (s, ziel) => {
      const i = ziel ? s.e : s.a, p0 = api.pt(i);
      if (!p0) return;
      const gew = sel === s.nr - 1, r = ziel ? MK.ring : MK.kreis, p = platz(p0, r, gew);
      if (!p) return;
      const [fu, ra, sc] = farbeKreis(s, ziel);
      kreis(p, r, String(s.nr), fu, ra, sc, (api.sichtbar(i) ? 1 : 0.5) * (sel >= 0 && !gew ? 0.7 : 1), ziel ? 'ziel' : 'start', s.nr);
      const nm = !ziel && gew ? Z.abName(s) : '';      // Name der gewählten Abfahrt neben dem Start (nur dort, sonst wird das Bild unruhig)
      if (nm) {
        const t = Z.kurz(nm, 26), w = o.measureText(t).width + 12;
        o.globalAlpha = 1;
        o.beginPath();
        const lx = p[0] + r + 4 + w > api.W - 2 ? p[0] - r - 4 - w : p[0] + r + 4;
        if (o.roundRect) o.roundRect(lx, p[1] - 9, w, 18, 9); else o.rect(lx, p[1] - 9, w, 18);
        o.fillStyle = papier; o.fill();
        o.lineWidth = 1.5; o.strokeStyle = s.osm && s.osm.stufe >= 0 ? SkiRechnung.FARBEN_GEF[s.osm.stufe] : ink; o.stroke();
        o.fillStyle = ink; o.textAlign = 'left'; o.fillText(t, lx + 6, p[1] + 0.5); o.textAlign = 'center';
      }
    };
    if (sel >= 0) { abfahrt(A.abfahrten[sel], false); abfahrt(A.abfahrten[sel], true); }      // 1. die gewählte Abfahrt (immer), 2. Starts, 3. Lifte, 4. Ziele
    for (const s of A.abfahrten) if (s.nr - 1 !== sel) abfahrt(s, false);
    for (const g of A.liftGruppen) {
      const l = g.erste, i = (l.a + l.e) >> 1, p0 = api.pt(i);
      if (!p0) continue;
      const nm = g.osm && g.osm.name ? Z.kurz(g.osm.name, 16) : '', text = nm ? `L${g.nr} ${nm}` : `L${g.nr}`, w = o.measureText(text).width + 8, p = platz(p0, Math.max(10, w / 2), false);
      if (p) kapsel(p, text, (api.sichtbar(i) ? 1 : 0.5) * (sel >= 0 ? 0.7 : 1), g.nr, w);
    }
    for (const s of A.abfahrten) if (s.nr - 1 !== sel) abfahrt(s, true);
    o.restore();
    Q.marken = gez;
  },

  /* ---------- 3D (Bausteine der Flug-Seite: GsTerrain3D, GsView3D, Vollbild3D) ---------- */
  stage() {
    const Z = SkiAnsicht, Q = Z.S, A = Q.A, box = document.getElementById('gs3d'), st = document.getElementById('gsstage'), ov = document.getElementById('gsov'), msg = document.getElementById('gsmsg');
    const $ = id => document.getElementById(id);
    let inst = null, gl = $('gsgl'), glBenutzt = false;
    GS_STAGE = window.GS_STAGE = null;
    const sumo = { takeoffIdx: A.startIdx, landingIdx: A.endeIdx };
    /* Ansicht am Boden: Spur auf dem Schnee, Lifte am Seil, Kamera über dem Gelände mit freier Sicht, Winterdarstellung (Schnee oder Karte, bei dunklem Modus Nacht) */
    const hooks = {
      spur: Q.spur, zeichne: Z.marken, onTap: hit => Z.tipp(hit), style: Z.look() === 'sat' ? 'sat' : 'map',
      boden: { art: A.kindIdx, nr: A.abNr, ueberhoehung: 1.3, dunkel: () => Q.dunkel, get look() { return Z.look(); } },
    };
    const melde = (text, retry) => {
      msg.hidden = !text;
      msg.innerHTML = text ? `<span>${text}</span>${retry ? '<button type="button" class="btn sm" id="gsretry">Noch einmal versuchen</button>' : ''}` : '';
      if (retry && $('gsretry')) $('gsretry').onclick = () => starteGelaende();
    };
    const attr = () => { const e = $('gsattr'); if (e && !Q.tot) e.textContent = inst && inst.kind === 'terrain' ? inst.attribution() : ''; };
    /* 2.66.0 Satellit fällt aus: Look und Kartenstil zurück auf das Kartenbild (die gespeicherte Wahl skiLook bleibt) */
    const satZurueck = g => {
      if (Q.lookJetzt !== 'sat') return;
      Q.lookJetzt = 'karte'; const lk = $('skilook'); if (lk) lk.value = 'karte';
      if (g.setLook) g.setLook('karte');
      if (g.setStyle) Promise.resolve(g.setStyle('map')).then(attr);
    };
    Q.satZurueck = satZurueck; Q.attr = attr;
    const uebernehmen = neu => {
      if (inst) { try { inst.destroy(); } catch (e) { /* egal */ } }
      inst = neu; GS_STAGE = window.GS_STAGE = inst;
      const ok = inst.kind === 'terrain';
      $('gshoch').hidden = $('gsflach').hidden = !ok;
      st.dataset.ansicht = ok ? 'gelaende' : 'einfach';
      attr();
      inst.setStartansicht(Q.start);
      inst.setUebersicht({ sel: Q.sel >= 0 ? [A.abfahrten[Q.sel].a, A.abfahrten[Q.sel].e] : null, fliegen: false });
      $('skilook').disabled = !ok;      // Schnee oder Kartenbild gibt es nur mit Gelände
    };
    const einfach = (grund, retry) => {
      gl.hidden = true;
      const v = new GsView3D(ov, A.fixes, A.vz, sumo, hooks);
      uebernehmen(v); melde(grund, retry); v.now();
    };
    function starteGelaende() {
      if (Q.tot) return;
      if (!FlugAnsicht.webgl()) return einfach('Dieses Gerät kann kein WebGL. Das 3D-Gelände ist nicht möglich, es gilt die einfache Ansicht ohne Gelände.', false);
      melde('Gelände wird geladen …', false);
      if (!inst) st.dataset.ansicht = 'laedt';
      if (glBenutzt) {      // ein beendeter WebGL-Kontext lässt sich auf derselben Leinwand nicht neu anlegen: frische Leinwand
        const n = document.createElement('canvas'); n.id = 'gsgl'; n.className = gl.className; gl.replaceWith(n); gl = n;
      }
      glBenutzt = true; gl.hidden = false;
      let fertig = false;
      Q.lookJetzt = Z.look();
      const sat0 = Q.lookJetzt === 'sat';
      const g = new GsTerrain3D(gl, ov, A.fixes, A.vz, sumo, Object.assign({}, hooks, {
        style: sat0 ? 'sat' : 'map',
        onReady: texOk => {
          if (Q.tot) return; fertig = true; uebernehmen(g);
          if (texOk) melde('', false);
          else if (sat0) { melde('Das Satellitenbild ist nicht erreichbar. Es gilt das Kartenbild.', false); satZurueck(g); }      // ehrlich melden, mit Kartenbild weiter (Wahl bleibt gespeichert)
          else melde('Das Kartenbild ist nicht erreichbar. Das Gelände wird ohne Karte gezeigt.', false);
          g.now();
        },
        onStyle: () => attr(),
        onStyleFail: stil => {
          if (Q.tot) return;
          if (stil !== 'sat') return melde('Das Kartenbild ist nicht erreichbar. Das Gelände wird ohne Karte gezeigt.', false);
          melde('Das Satellitenbild ist nicht erreichbar. Es gilt das Kartenbild.', false); satZurueck(g);
        },
        onFail: e => {
          if (fertig || Q.tot) return;
          console.warn('Gelände:', e && e.message); g.destroy();
          if (e && e.gross) einfach(Z.GROSS, false); else einfach('Die Höhendaten sind nicht erreichbar (Internet nötig, wenn sie nicht schon gemerkt sind). Es gilt die einfache Ansicht ohne Gelände.', true);
        },
      }));
      GS_STAGE = window.GS_STAGE = g;
    }
    starteGelaende();

    $('gszoomin').onclick = () => inst && inst.zoomBy(1.3);
    $('gszoomout').onclick = () => inst && inst.zoomBy(1 / 1.3);
    $('gsreset').onclick = () => inst && inst.resetView();
    $('gshoch').onclick = () => inst && inst.exaggerate && inst.exaggerate(1.3);
    $('gsflach').onclick = () => inst && inst.exaggerate && inst.exaggerate(1 / 1.3);
    /* Vollbild (Baustein js/v-vollbild.js): die Bühne als fixierte Ebene, die Bedienung liegt über dem Bild und blendet sich aus */
    const vb = new Vollbild3D({
      box, bild: st, knopf: $('gsfs'), bedienung: [$('gsctl'), $('gstools')], zurueck: '__gsVoll',
      onGroesse: () => { if (inst && !inst.isDead()) inst.resize(); },
      onAender: on => { st.dataset.vollbild = String(on); if (on) st.focus({ preventScroll: true }); },
      doppel: () => { if (inst) inst.resetView(); },
    });
    st.dataset.vollbild = 'false';
    window.GS_VOLL = vb;
    st.addEventListener('keydown', e => {
      if (!inst) return;
      const k = e.key;
      if (k === 'Escape' && vb.istAn()) return (e.preventDefault(), vb.beenden());
      const m = { ArrowLeft: [-0.12, 0], ArrowRight: [0.12, 0], ArrowUp: [0, -0.06], ArrowDown: [0, 0.06] }[k];
      if (m) return (e.preventDefault(), inst.turn(m[0], m[1]));
      if (k === '+' || k === '=') return (e.preventDefault(), inst.zoomBy(1.2));
      if (k === '-' || k === '_') return (e.preventDefault(), inst.zoomBy(1 / 1.2));
      if (k === 'Home') return (e.preventDefault(), inst.resetView());
    });
    let ro = null;
    if (window.ResizeObserver) {
      let fr = 0;
      ro = new ResizeObserver(() => { cancelAnimationFrame(fr); fr = requestAnimationFrame(() => inst && !inst.isDead() && st.isConnected && inst.resize()); });
      ro.observe(st);
    }
    let mq = null;      // Wechsel zwischen hellem und dunklem Modus: Lifte und Marken in der passenden Farbe
    const wechsel = () => { Q.dunkel = Z.dunkel(); Z.farbe(Q.modus); };
    if (window.matchMedia) { mq = matchMedia('(prefers-color-scheme: dark)'); mq.addEventListener('change', wechsel); }
    Q.stageEnde = () => {
      if (ro) ro.disconnect();
      if (mq) mq.removeEventListener('change', wechsel);
      if (inst) { try { inst.destroy(); } catch (e) { /* egal */ } }
      inst = null; GS_STAGE = window.GS_STAGE = null;
      vb.destroy(); window.GS_VOLL = null; window.__gsVoll = null;
    };
  },

  /* ---------- Bedienung ---------- */
  bedienung() {
    const Z = SkiAnsicht, Q = Z.S, $ = id => document.getElementById(id);
    $('skimodus').addEventListener('click', e => { const b = e.target.closest('.skimb'); if (b) Z.farbe(b.dataset.m); });
    const lk = $('skilook');
    lk.value = Z.look();
    lk.onchange = () => {
      Z.merke('skiLook', lk.value === 'karte' || lk.value === 'sat' ? lk.value : 'schnee');
      const g = window.GS_STAGE; Q.lookJetzt = Z.look();
      if (g && g.setLook) g.setLook(Z.look());
      if (g && g.setStyle) Promise.resolve(g.setStyle(Z.look() === 'sat' ? 'sat' : 'map')).then(() => Q.attr && Q.attr());      // Kartenstil folgt dem Look, Quelle wird nachgezogen
    };
    $('skiall').onclick = () => { Q.sel = -1; Z.hebe(true); if (window.GS_STAGE) window.GS_STAGE.resetView(); };
    $('gsbody').addEventListener('click', e => {
      const b = e.target.closest('.skiab');
      if (b) return Z.waehle(+b.dataset.i, 'liste');
      if (e.target.closest('#skikx')) { Q.sel = -1; Z.hebe(true); return; }
      const li = e.target.closest('.skili');
      if (li) {      // ein Lift: die Kamera fliegt hin, die Karte zeigt ihn
        const l = Q.A.lifte[+li.dataset.i], g = window.GS_STAGE;
        if (g && g.fliegeZu && g.ansichtFuer) g.fliegeZu(g.ansichtFuer([l.a, l.e]), 700);
        if (Q.map) Q.map.fitBounds(L.latLngBounds([[Q.A.fixes[l.a].lat, Q.A.fixes[l.a].lon], [Q.A.fixes[l.e].lat, Q.A.fixes[l.e].lon]]).pad(0.3), { maxZoom: 17 });
        const st = $('gsstage');
        if (st) { const r = st.getBoundingClientRect(); if (r.top < 0 || r.bottom > innerHeight) st.scrollIntoView({ block: 'nearest', behavior: Z.leise() ? 'auto' : 'smooth' }); }
      }
    });
  },
};
