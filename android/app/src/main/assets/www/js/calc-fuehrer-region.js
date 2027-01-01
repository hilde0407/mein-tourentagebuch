'use strict';
/* Wanderführer nach Region ordnen (2.63.0), Rechenlogik ohne Oberfläche und ohne Netz.
   Aus den Büchern wird je Buch eine Region bestimmt und daraus ein Vorschlag „Ordner → Bücher“ gebaut. Nichts wird hier gespeichert; die Oberfläche zeigt den Vorschlag
   („Das wird angelegt: …“) und schreibt erst nach „Ordnen“ (v-fuehrer.js, Buecher.regionOrdnen).

   Region eines Buchs, in dieser Reihenfolge (die erste Quelle, die etwas findet):
     1. Auswahl (Eigener Wanderführer): der Regionsname der Auswahl, soweit nicht „alle Regionen“ (ein bekannter Name wird auf seinen Ordner abgebildet, z. B. Teneriffa → Kanarische Inseln).
     2. Name des Buchs: Wörter aus der Tabelle REGIONEN („Gran Canaria“, „Allgäu“, „Dolomiten“ …), ohne Umlaute und Schreibweise verglichen, am Wortanfang; das längste Wort gewinnt.
     3. Lage der Buchtouren: Mittelwert (Median) der Startpunkte; liegt er in einem Rechteck der Tabelle, gilt die Region mit dem kleinsten Rechteck.
   Regionsgröße: eine Insel­gruppe, ein Gebirge oder eine Landschaft (Kanarische Inseln, Balearen, Allgäu, Dolomiten und Südtirol, Pyrenäen, Schwarzwald …), nicht ein Land und nicht ein Ort.
   Eine Region bekommt einen eigenen Ordner, wenn mindestens MIN_BUECHER Bücher dazugehören oder der Ordner (auch unter ähnlichem Namen, siehe `stamm`) schon da ist; sonst sammelt der Ordner „Weitere“
   die Bücher aller kleinen Regionen (wieder erst ab MIN_BUECHER, sonst bleiben sie ohne Ordner). Bücher ohne erkennbare Region bleiben ohne Ordner.
   Nie angefasst werden Bücher, die schon in einem Ordner liegen (von Hand oder früher geordnet). Ein vorhandener Ordner wird weiter benutzt, wenn sein Name (ohne Groß-/Kleinschreibung und Umlaute)
   den Regionsnamen oder einen `stamm` enthält („Kanarische Insel“ gehört zu Kanarische Inseln); sonst entsteht ein neuer Ordner mit dem Regionsnamen. */
(function (root) {
  const node = typeof module !== 'undefined' && module.exports;
  const FO = node ? require('./calc-fuehrer-ordner.js') : root.FuehrerOrdner;
  const MIN_BUECHER = 1, WEITERE = 'Weitere';      // 2.73.0: auch ein einzelnes Buch bekommt seinen Ordner (vorher ab 2)
  /** 2.73.0: Großräume – der Ordner, in den die kleinteiligeren Regionen der Tabelle kommen. Was hier fehlt, behält seinen Namen. */
  const GROSS = {};
  for (const [gross, fein] of [
    ['Alpen', ['Allgäu', 'Bayerische Alpen', 'Tirol', 'Vorarlberg', 'Salzburger Land und Salzkammergut', 'Steiermark und Kärnten', 'Dolomiten und Südtirol', 'Schweiz', 'Französische Alpen', 'Slowenien']],
    ['Deutsche Mittelgebirge', ['Schwarzwald', 'Harz', 'Sächsische Schweiz', 'Eifel', 'Bayerischer Wald', 'Fränkische Schweiz und Rhön', 'Rhein und Taunus', 'Pfalz']],
    ['Frankreich', ['Vogesen', 'Auvergne und Cevennen', 'Provence']],
    ['Italien', ['Toskana', 'Ligurien und Cinque Terre', 'Sardinien', 'Sizilien']],
    ['Spanien und Pyrenäen', ['Pyrenäen', 'Andalusien']],
    ['Portugal', ['Algarve', 'Madeira', 'Azoren']],
    ['Griechenland und Zypern', ['Kreta', 'Zypern', 'Peloponnes']],
    ['Nordeuropa', ['Norwegen', 'Island', 'Schottland und Irland']],
  ]) for (const f of fein) GROSS[f] = gross;
  /** [Name des Ordners, [Wörter im Buchnamen (ohne Umlaute, klein)], Rechteck [Süd, Nord, West, Ost] (grob) oder null, stamm (Teil eines vorhandenen Ordnernamens) – fehlt: erstes Wort]. */
  const REGIONEN = [
    ['Kanarische Inseln', ['kanaren', 'kanarisch', 'teneriffa', 'tenerife', 'gran canaria', 'la palma', 'la gomera', 'gomera', 'el hierro', 'fuerteventura', 'lanzarote'], [27.55, 29.45, -18.25, -13.3], ['kanar']],
    ['Balearen', ['balearen', 'mallorca', 'menorca', 'ibiza', 'formentera'], [38.6, 40.15, 1.1, 4.4], ['balear', 'mallorca']],
    ['Madeira', ['madeira', 'porto santo'], [32.55, 33.15, -17.35, -16.25], ['madeira']],
    ['Azoren', ['azoren', 'sao miguel', 'terceira', 'pico'], [36.85, 39.8, -31.4, -24.9], ['azoren']],
    ['Korsika', ['korsika', 'corsica', 'gr 20'], [41.3, 43.1, 8.5, 9.6], ['korsika']],
    ['Sardinien', ['sardinien', 'sardegna'], [38.8, 41.3, 8.1, 9.9], ['sardin']],
    ['Sizilien', ['sizilien', 'sicilia', 'aeolische', 'liparische', 'aetna', 'stromboli'], [36.6, 38.95, 12.3, 15.7], ['sizil']],
    ['Malta', ['malta', 'gozo'], [35.75, 36.1, 14.1, 14.6], ['malta']],
    ['Kreta', ['kreta', 'crete'], [34.75, 35.75, 23.4, 26.4], ['kreta']],
    ['Zypern', ['zypern', 'cyprus'], [34.5, 35.75, 32.2, 34.7], ['zypern']],
    ['Ostsee', ['ostsee', 'ostseekueste', 'baltic', 'ruegen', 'usedom', 'hiddensee', 'fehmarn', 'darss', 'fischland', 'ostholstein', 'luebecker bucht', 'flensburger foerde', 'bornholm'], [53.75, 54.95, 9.4, 19.0], ['ostsee', 'baltic']],
    ['La Réunion', ['reunion', 'mauritius'], [-21.5, -19.9, 55.2, 57.85], ['reunion']],
    ['Island', ['island', 'iceland'], [63.2, 66.7, -24.7, -13.3], ['island']],
    ['Allgäu', ['allgaeu', 'allgaeuer', 'oberstdorf', 'kleinwalsertal', 'oberallgaeu'], [47.25, 47.85, 9.9, 10.8], ['allg']],
    ['Bayerische Alpen', ['bayerische alpen', 'bayerischen alpen', 'chiemgau', 'berchtesgaden', 'karwendel', 'wetterstein', 'zugspitze', 'tegernsee', 'ammergau', 'oberbayern', 'mangfall'], [47.4, 47.85, 10.8, 13.1], ['bayer', 'oberbay']],
    ['Tirol', ['tirol', 'zillertal', 'stubai', 'oetztal', 'kitzbuehel', 'innsbruck', 'osttirol', 'achensee', 'wilder kaiser', 'tuxer'], [46.95, 47.6, 10.1, 12.4], ['tirol']],
    ['Vorarlberg', ['vorarlberg', 'bregenzerwald', 'montafon', 'arlberg', 'bodensee'], [46.85, 47.65, 9.5, 10.2], ['vorarlberg', 'bodensee']],
    ['Salzburger Land und Salzkammergut', ['salzburg', 'salzkammergut', 'pongau', 'pinzgau', 'lungau', 'hohe tauern', 'gesaeuse', 'dachstein'], [47.0, 48.05, 12.85, 14.3], ['salzburg', 'salzkammergut']],
    ['Steiermark und Kärnten', ['steiermark', 'kaernten', 'nockberge', 'schladming', 'koralpe'], [46.35, 47.8, 13.5, 16.2], ['steiermark', 'kaernten', 'kärnten']],
    ['Dolomiten und Südtirol', ['dolomiten', 'suedtirol', 'trentino', 'seiser alm', 'vinschgau', 'meran', 'brenta', 'cortina', 'gardasee'], [45.6, 46.95, 10.4, 12.6], ['dolomit', 'suedtirol', 'südtirol', 'trentino']],
    ['Schweiz', ['schweiz', 'wallis', 'berner oberland', 'graubuenden', 'engadin', 'tessin', 'zermatt', 'jungfrau', 'appenzell'], [45.8, 47.7, 5.95, 10.5], ['schweiz']],
    ['Französische Alpen', ['franzoesische alpen', 'savoyen', 'mont blanc', 'dauphine', 'vanoise', 'ecrins', 'tour du mont blanc'], [44.0, 46.5, 5.7, 7.3], ['alpen franz', 'franz', 'savoy']],
    ['Pyrenäen', ['pyrenaeen', 'pyrenees', 'pirineos'], [42.2, 43.35, -2.0, 3.2], ['pyren']],
    ['Toskana', ['toskana', 'toscana', 'chianti', 'elba'], [42.3, 44.1, 10.0, 11.9], ['toskana']],
    ['Ligurien und Cinque Terre', ['ligurien', 'cinque terre', 'riviera'], [43.75, 44.5, 7.5, 10.2], ['ligur', 'cinque']],
    ['Rhein und Taunus', ['rhein', 'rheingau', 'rheinsteig', 'rheinhessen', 'taunus', 'wisper', 'wispertrails', 'hiwwel', 'aar schleifen', 'traumpfade', 'odenwald', 'westerwald', 'lahn'], [49.65, 50.65, 7.3, 9.3], ['rhein', 'taunus']],
    ['Pfalz', ['pfalz', 'pfaelzer', 'pfaelzerwald'], [49.0, 49.65, 7.3, 8.45], ['pfalz', 'pfaelz']],
    ['Vogesen', ['vogesen', 'vosges', 'elsass'], [47.7, 48.95, 6.5, 7.6], ['voges', 'elsass']],
    ['Auvergne und Cevennen', ['auvergne', 'cevennen', 'ardeche', 'zentralmassiv', 'massif central'], [43.8, 46.4, 2.0, 4.8], ['auvergne', 'cevenn']],
    ['Provence', ['provence', 'cote d azur', 'verdon'], [43.0, 44.4, 4.6, 7.5], ['provence']],
    ['Peloponnes', ['peloponnes', 'griechenland'], [36.35, 38.3, 21.1, 23.6], ['peloponn', 'griechen']],
    ['Schwarzwald', ['schwarzwald'], [47.5, 49.0, 7.5, 8.8], ['schwarzwald']],
    ['Harz', ['harz'], [51.5, 51.95, 10.1, 11.1], ['harz']],
    ['Sächsische Schweiz', ['saechsische schweiz', 'elbsandstein', 'erzgebirge'], [50.4, 51.2, 12.6, 14.5], ['saechs', 'sächs', 'erzgeb']],
    ['Eifel', ['eifel', 'mosel', 'hunsrueck'], [49.7, 50.8, 6.0, 7.5], ['eifel', 'mosel']],
    ['Bayerischer Wald', ['bayerischer wald', 'bayerischen wald', 'oberpfaelzer wald'], [48.7, 49.5, 12.4, 13.9], ['bayerischer wald']],
    ['Fränkische Schweiz und Rhön', ['fraenkische schweiz', 'rhoen', 'frankenwald', 'thueringer wald', 'rennsteig', 'steigerwald'], [49.6, 50.8, 9.7, 11.6], ['fränk', 'fraenk', 'rhön', 'rhoen']],
    ['Andalusien', ['andalusien', 'sierra nevada', 'costa del sol', 'alpujarras', 'caminito del rey'], [36.0, 38.7, -7.5, -1.6], ['andalus']],
    ['Algarve', ['algarve'], [36.9, 37.5, -9.0, -7.3], ['algarve']],
    ['Slowenien', ['slowenien', 'julische alpen', 'triglav'], [45.4, 46.9, 13.4, 16.6], ['sloven']],
    ['Kroatien', ['kroatien', 'dalmatien', 'istrien', 'velebit'], [42.3, 45.6, 13.4, 19.0], ['kroat', 'dalmat']],
    ['Norwegen', ['norwegen', 'lofoten', 'jotunheimen'], [58.0, 71.0, 4.5, 31.0], ['norweg']],
    ['Schottland und Irland', ['schottland', 'irland', 'west highland', 'ireland', 'kerry'], [51.4, 58.7, -10.6, -2.0], ['schott', 'irland']],
  ];
  const norm = s => String(s == null ? '' : s).toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  const flaeche = r => (r[1] - r[0]) * (r[3] - r[2]);
  const median = a => { const s = a.slice().sort((x, y) => x - y), n = s.length; return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2; };
  const regionByName = n => REGIONEN.find(r => FO.schluessel(r[0]) === FO.schluessel(n));
  /** Region aus einem Namen (Buchname oder Regionsname der Auswahl): { name, wort } mit dem längsten passenden Wort, oder null. */
  function ausName(text) {
    const t = norm(text); if (!t) return null;
    const tt = ' ' + t + ' '; let best = null;
    for (const r of REGIONEN) for (const w of r[1]) {
      const k = ' ' + w, i = tt.indexOf(k); if (i < 0) continue;
      const nach = tt.charAt(i + k.length);      // am Wortanfang; kurze Wörter (unter 5 Buchstaben) nur als ganzes Wort, längere auch mit Endung („allgaeuer“)
      if (w.length < 5 && nach !== ' ') continue;
      if (!best || w.length > best.wort.length) best = { name: r[0], wort: w };
    }
    return best;
  }
  /** Region aus der Lage der Buchtouren (Median der Startpunkte): Name der Region mit dem kleinsten passenden Rechteck, oder null. */
  function ausLage(buch) {
    const la = [], lo = [];
    for (const t of (buch && buch.touren) || []) if (t && Number.isFinite(t.la) && Number.isFinite(t.lo) && Math.abs(t.la) <= 90 && Math.abs(t.lo) <= 180) { la.push(t.la); lo.push(t.lo); }
    if (!la.length) return null;
    const a = median(la), o = median(lo);
    let best = null;
    for (const r of REGIONEN) { const b = r[2]; if (a >= b[0] && a <= b[1] && o >= b[2] && o <= b[3] && (!best || flaeche(b) < flaeche(best[2]))) best = r; }
    return best ? { name: best[0] } : null;
  }
  /** Region eines Buchs: { name, quelle: 'auswahl' | 'name' | 'lage' } oder null. */
  function regionVon(buch) {
    if (!buch) return null;
    const au = buch.auswahl && typeof buch.auswahl.regionName === 'string' ? buch.auswahl.regionName.trim() : '';
    if (au && !/^alle\b/i.test(au)) { const r = ausName(au); return r ? { name: r.name, quelle: 'auswahl' } : { name: FO.bereinige(au).slice(0, FO.MAX), quelle: 'auswahl' }; }
    const n = ausName(buch.name); if (n) return { name: n.name, quelle: 'name' };
    const l = ausLage(buch); return l ? { name: l.name, quelle: 'lage' } : null;
  }
  /** Passt der vorhandene Ordner `ordner` zur Region `name`? Gleicher Name, oder der Ordnername enthält einen Stamm der Region. */
  function ordnerPasst(ordner, name) {
    if (FO.schluessel(ordner) === FO.schluessel(name)) return true;
    const r = regionByName(name); if (!r) return false;
    const o = norm(ordner);
    return (r[3] || []).some(s => o.includes(norm(s)));
  }
  /** Vorschlag. buecher: Bücherliste (Felder id, name, ordner, auswahl, touren[{la, lo}]); ordnerListe: vorhandene Ordnernamen (auch leere).
      opts.min: kleinste Zahl Bücher für einen neuen Ordner (Vorgabe 2).
      Gibt { gruppen: [{ ordner, neu, weitere?, buecher: [{ id, name, region }] }], ordnerNeu: [Namen], zahl (Bücher, die einsortiert werden), geordnet (schon in einem Ordner, unberührt), unbekannt: [{ id, name }], einzeln: [{ id, name }] (kleine Region, bleibt ohne Ordner) }. */
  function plane(buecher, ordnerListe, opts) {
    const min = Math.max(1, (opts && opts.min) || MIN_BUECHER), vorhanden = FO.alle(ordnerListe || [], []);
    const out = { gruppen: [], ordnerNeu: [], zahl: 0, geordnet: 0, unbekannt: [], einzeln: [] }, nachRegion = new Map();
    for (const b of buecher || []) {
      if (!b || typeof b.id !== 'string') continue;
      if (b.ordner && FO.lesName(b.ordner)) { out.geordnet++; continue; }      // schon in einem Ordner: nie umsortieren
      const r = regionVon(b);
      if (!r || !r.name) { out.unbekannt.push({ id: b.id, name: b.name }); continue; }
      const alt = GROSS[r.name] && vorhanden.find(o => ordnerPasst(o, r.name)), name = alt ? r.name : GROSS[r.name] || r.name;      // eigener Ordner „Allgäu“ geht vor „Alpen“
      const k = FO.schluessel(name); if (!nachRegion.has(k)) nachRegion.set(k, { name, buecher: [] });
      nachRegion.get(k).buecher.push({ id: b.id, name: b.name, region: r.name });
    }
    const klein = [], reihe = [];
    for (const g of nachRegion.values()) {
      const da = vorhanden.find(o => ordnerPasst(o, g.name));
      if (da) reihe.push({ ordner: da, neu: false, buecher: g.buecher });
      else if (g.buecher.length >= min) reihe.push({ ordner: g.name, neu: true, buecher: g.buecher });
      else klein.push(...g.buecher);
    }
    if (klein.length) {
      const da = vorhanden.find(o => FO.schluessel(o) === FO.schluessel(WEITERE));
      if (da) reihe.push({ ordner: da, neu: false, weitere: true, buecher: klein });
      else if (klein.length >= min) reihe.push({ ordner: WEITERE, neu: true, weitere: true, buecher: klein });
      else out.einzeln.push(...klein.map(x => ({ id: x.id, name: x.name })));
    }
    reihe.sort((a, b) => (a.weitere ? 1 : 0) - (b.weitere ? 1 : 0) || a.ordner.localeCompare(b.ordner, 'de', { numeric: true, sensitivity: 'base' }));
    for (const g of reihe) { out.gruppen.push(g); out.zahl += g.buecher.length; if (g.neu) out.ordnerNeu.push(g.ordner); }
    return out;
  }
  /** Rückgängig-Satz zu einem angewandten Vorschlag: { ids: { Buch-Kennung: Ordnername }, ordnerNeu: [Namen] } (nur das, was die Funktion gesetzt hat). */
  function merke(p) {
    const ids = {}; for (const g of p.gruppen) for (const b of g.buecher) ids[b.id] = g.ordner;
    return { ids, ordnerNeu: p.ordnerNeu.slice() };
  }
  /** Zurücknehmen: aus dem Satz von `merke` und dem aktuellen Stand die Änderungen: { entfernen: [Buch-Kennungen] (liegen noch im Ordner, den die Funktion gesetzt hat),
      ordnerWeg: [Namen] (von der Funktion angelegt und danach leer) }. Bücher, die du inzwischen anders einsortiert hast, bleiben, wo sie sind. */
  function zurueck(satz, buecher) {
    const s = satz && typeof satz === 'object' ? satz : {}, ids = s.ids && typeof s.ids === 'object' ? s.ids : {}, entfernen = [];
    for (const b of buecher || []) if (b && Object.prototype.hasOwnProperty.call(ids, b.id) && b.ordner && FO.schluessel(b.ordner) === FO.schluessel(String(ids[b.id]))) entfernen.push(b.id);
    const rest = (buecher || []).filter(b => b && !entfernen.includes(b.id));
    const ordnerWeg = (Array.isArray(s.ordnerNeu) ? s.ordnerNeu : []).filter(n => typeof n === 'string' && !rest.some(b => b.ordner && FO.schluessel(b.ordner) === FO.schluessel(n)));
    return { entfernen, ordnerWeg };
  }
  const api = { GROSS, MIN_BUECHER, WEITERE, REGIONEN, norm, ausName, ausLage, regionVon, ordnerPasst, plane, merke, zurueck };
  if (node) module.exports = api; else root.FuehrerRegion = api;
})(typeof window !== 'undefined' ? window : globalThis);
