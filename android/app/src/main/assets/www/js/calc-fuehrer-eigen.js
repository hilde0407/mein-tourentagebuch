'use strict';
/* Eigener Wanderführer (2.48.0), Rechenlogik ohne Oberfläche – gleiche Regeln wie in Meine Touren 3.102.0 (app/wf_eigen.py). Aus den am besten bewerteten eigenen Touren einer Region und
   Sportart entsteht ein ganz normales Buch (Strecke, „gewandert“, Ordner, Export/Import im Format tourentagebuch-wanderfuehrer, Version 1).
   Auswahl (am Buch, Feld `auswahl`): { region, regionName, sports: [Sportart-Schlüssel], min (Sterne 1–5, Vorgabe 4), ts (ms), gesehen: [Tour-Kennungen] }.
   In der Austauschdatei steht sie als { region, regionName, sports, minSterne, erstellt: 'JJJJ-MM-TT' } (ohne `gesehen`).

   REGION. Das Tagebuch kennt – anders als Meine Touren – keine „Gebiete“ (Gebirge, Täler …), sondern je Tour eine Region: eine Insel aus der eingebauten Liste (Reisen.ISLANDS) oder
   das Bundesland (Deutschland, Österreich, Schweiz, Italien) bzw. das Land aus der Ortssuche (Reisen.regionOf). In der Datei gelten die Werte von Meine Touren:
     g:<Kennung>          Gebiet – hier nur die 16 Inseln, die beide Apps unter demselben Namen kennen (Tabelle INSELN; „Mallorca“ = g:mallorca)
     s|<Land>|<Bundesland> Bundesland (Tabelle BUNDESLAENDER: Name → Land; ein Name, der dort fehlt, gilt als Land)
     c|<Land>             Land (auch ein Tour auf einer Insel oder in einem Bundesland zählt zu ihrem Land: Tabellen INSELN und BUNDESLAENDER)
     ''                   alle Regionen
   Aus einer Datei von Meine Touren bleibt der Wert, wie er ist (auch ein Gebiet wie g:pfaelzerwald, das das Tagebuch nicht prüfen kann: dann findet „Neue Touren hinzufügen“ nichts,
   und die Auswahl geht beim Export unverändert zurück). Läuft im Browser (globales `FuehrerEigen`) und in Node. */
(function (root) {
  const node = typeof module !== 'undefined' && module.exports;
  const FT = node ? require('./calc-fuehrer-text.js') : root.FuehrerText;
  const Fu = node ? require('./calc-fuehrer.js') : root.Fuehrer;
  const PC = () => (node ? require('./calc-personen.js') : root.PersonenCalc);      // erst beim Aufruf geholt (im Browser lädt calc-personen.js nach dieser Datei)
  const MIN_VORGABE = 4, MAX_TOUREN = 300, BILDER = 6;
  const REGION_RX = /^(g:[A-Za-z0-9_\-.]{1,60}|c\|[^|]{1,80}|s\|[^|]{1,80}\|[^|]{1,80})$/, SPORT_RX = /^[A-Za-z0-9_]{1,40}$/;

  /* Inseln: Name im Tagebuch → [Kennung des Gebiets in Meine Touren, Land] */
  const INSELN = {
    'La Gomera': ['la-gomera', 'Spanien'], 'Teneriffa': ['teneriffa', 'Spanien'], 'La Palma': ['la-palma', 'Spanien'], 'El Hierro': ['el-hierro', 'Spanien'], 'Gran Canaria': ['gran-canaria', 'Spanien'],
    'Fuerteventura': ['fuerteventura', 'Spanien'], 'Lanzarote': ['lanzarote', 'Spanien'], 'Mallorca': ['mallorca', 'Spanien'], 'Menorca': ['menorca', 'Spanien'], 'Ibiza': ['ibiza', 'Spanien'],
    'Madeira': ['madeira', 'Portugal'], 'La Réunion': ['reunion', 'Frankreich'], 'Mauritius': ['mauritius', 'Mauritius'], 'Korsika': ['korsika', 'Frankreich'], 'Sardinien': ['sardinien', 'Italien'], 'Sizilien': ['sizilien', 'Italien'],
  };
  /* Bundesländer, Kantone und Regionen, so wie die Ortssuche sie auf Deutsch nennt (Reisen.resolveRegions: nur für D, A, CH, I gilt der „state“) */
  const BUNDESLAENDER = {
    Deutschland: ['Baden-Württemberg', 'Bayern', 'Berlin', 'Brandenburg', 'Bremen', 'Hamburg', 'Hessen', 'Mecklenburg-Vorpommern', 'Niedersachsen', 'Nordrhein-Westfalen', 'Rheinland-Pfalz', 'Saarland', 'Sachsen', 'Sachsen-Anhalt', 'Schleswig-Holstein', 'Thüringen'],
    'Österreich': ['Burgenland', 'Kärnten', 'Niederösterreich', 'Oberösterreich', 'Salzburg', 'Steiermark', 'Tirol', 'Vorarlberg', 'Wien'],
    Schweiz: ['Aargau', 'Appenzell Ausserrhoden', 'Appenzell Innerrhoden', 'Basel-Landschaft', 'Basel-Stadt', 'Bern', 'Freiburg', 'Genf', 'Glarus', 'Graubünden', 'Jura', 'Luzern', 'Neuenburg', 'Nidwalden', 'Obwalden', 'Schaffhausen', 'Schwyz', 'Solothurn', 'St. Gallen', 'Tessin', 'Thurgau', 'Uri', 'Waadt', 'Wallis', 'Zug', 'Zürich'],
    Italien: ['Abruzzen', 'Aostatal', 'Apulien', 'Basilikata', 'Emilia-Romagna', 'Friaul-Julisch Venetien', 'Kalabrien', 'Kampanien', 'Latium', 'Ligurien', 'Lombardei', 'Marken', 'Molise', 'Piemont', 'Toskana', 'Trentino-Südtirol', 'Umbrien', 'Venetien'],
  };
  const LAND_VON = {}; for (const l of Object.keys(BUNDESLAENDER)) for (const b of BUNDESLAENDER[l]) LAND_VON[b] = l;
  const INSEL_ID = {}; for (const n of Object.keys(INSELN)) INSEL_ID[INSELN[n][0]] = n;
  /** Titel zum Vergleichen: wie FuehrerDatei.normT (ohne Groß/Klein, Akzente, Satzzeichen; „Bad-Tölz“ = „bad tolz“). */
  const norm = s => String(s == null ? '' : s).normalize('NFKD').replace(/[̀-ͯ]/g, '').toLocaleLowerCase('de').replace(/ß/g, 'ss').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

  /** Wert der Austauschdatei zu einer Region des Tagebuchs (Name wie Reisen.regionOf): Insel g:<Kennung>, Bundesland s|<Land>|<Name>, sonst Land c|<Name>; leer = alle. */
  function regionWert(name) {
    const n = String(name == null ? '' : name).trim(); if (!n) return '';
    if (INSELN[n]) return 'g:' + INSELN[n][0];
    if (LAND_VON[n]) return 's|' + LAND_VON[n] + '|' + n;
    return 'c|' + n.replace(/\|/g, ' ').slice(0, 80);
  }
  /** Anzeigename zu einem Wert (regionName = Name aus der Datei, falls der Wert ihn nicht selbst nennt, z. B. ein Gebiet). */
  function regionName(wert, name) {
    const v = String(wert || ''); if (!v) return '';
    if (v.startsWith('g:')) return INSEL_ID[v.slice(2)] || String(name || '');
    if (v.startsWith('c|')) return v.slice(2);
    if (v.startsWith('s|')) return v.split('|')[2] || '';
    return '';
  }
  /** Kann das Tagebuch diesen Wert prüfen? (Alle Regionen, Land, Bundesland, bekannte Insel; ein anderes Gebiet aus Meine Touren nicht.) */
  const pruefbar = wert => { const v = String(wert || ''); return !v || v.startsWith('c|') || v.startsWith('s|') || (v.startsWith('g:') && !!INSEL_ID[v.slice(2)]); };
  /** Liegt eine Tour mit der Region `name` (Reisen.regionOf) in der Region `wert`? Nicht prüfbare Werte treffen nie. */
  function regionPasst(wert, name) {
    const v = String(wert || ''), n = String(name || '');
    if (!v) return true;
    if (!pruefbar(v) || !n) return false;
    if (v.startsWith('g:')) return n === INSEL_ID[v.slice(2)];
    if (v.startsWith('s|')) return n === v.split('|')[2];
    const land = v.slice(2);
    return n === land || (INSELN[n] && INSELN[n][1] === land) || LAND_VON[n] === land;
  }

  /* ---------- Auswahl: Prüfen, Datei ---------- */
  const minOk = v => { const n = Math.round(Number(v)); return isFinite(n) ? Math.max(1, Math.min(5, n)) : MIN_VORGABE; };
  const p2 = n => String(n).padStart(2, '0');
  const tag = ms => { const d = new Date(ms); return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()); };
  const sportenOk = l => (Array.isArray(l) ? l : []).filter(x => typeof x === 'string' && SPORT_RX.test(x)).filter((x, i, a) => a.indexOf(x) === i).slice(0, 40);
  /** Neue Auswahl (gespeichert am Buch). gesehen: alle Touren, die schon vorgeschlagen waren – auch abgewählte. */
  function neueAuswahl(o, jetzt, gesehen) {
    const region = String(o.region || ''), v = region && REGION_RX.test(region) ? region : '';
    return { region: v, regionName: regionName(v, o.regionName).slice(0, 120), sports: sportenOk(o.sports), min: minOk(o.min), ts: jetzt, gesehen: (gesehen || []).slice() };
  }
  /** „auswahl“ aus einer Datei lesen: nur Gültiges, sonst null (das Buch kommt trotzdem). Ergebnis ohne ts und gesehen (die setzt der Import). */
  function auswahlLesen(a) {
    if (!a || typeof a !== 'object' || Array.isArray(a)) return null;
    const region = typeof a.region === 'string' ? a.region : '';
    if (region && !REGION_RX.test(region)) return null;
    const mn = a.minSterne;
    return { region, regionName: typeof a.regionName === 'string' ? FT.textSauber(a.regionName).replace(/\n/g, ' ').slice(0, 120) : '', sports: sportenOk(a.sports),
      min: Number.isInteger(mn) && mn >= 1 && mn <= 5 ? mn : MIN_VORGABE };
  }
  /** „auswahl“ eines Buchs für die Datei (ohne gesehen); null ohne gültige Auswahl. */
  function auswahlExport(a) {
    if (!a || typeof a !== 'object') return null;
    const region = typeof a.region === 'string' && (!a.region || REGION_RX.test(a.region)) ? a.region : '';
    const o = { region, regionName: String(a.regionName || regionName(region, '')).slice(0, 120), sports: sportenOk(a.sports), minSterne: minOk(a.min) };
    if (typeof a.ts === 'number' && a.ts > 0) o.erstellt = tag(a.ts);
    return o;
  }
  /** Ein Buch aus der Datei bekommt die Auswahl nur, wenn es noch keine hat. */
  const ausDatei = (a, jetzt) => (a ? { region: a.region, regionName: a.regionName, sports: a.sports.slice(), min: a.min, ts: jetzt, gesehen: [] } : null);

  /* ---------- Vorschlagsliste ---------- */
  const imWort = (n, e, m) => n + ' ' + (n === 1 ? e : m);
  const zeit = s => { s = Math.round(s || 0); return Math.floor(s / 3600) + ':' + p2(Math.floor(s % 3600 / 60)) + ' h'; };
  const hatStrecke = t => Fu.zaehlt(t) && t.dist > 0;
  /** Eintrag der Vorschlagsliste aus einer Tour. fotos: Zahl der Fotos der Tour. stars: Bewertung (Abgleich.sterne). */
  const eintrag = (t, stars, fotos) => ({ tour: t.id, name: t.name || '', sport: t.sport, ts: t.start || 0, stars: stars || 0, km: Math.round((t.dist || 0) / 100) / 10, up: t.up != null ? Math.round(t.up) : null,
    dauer: t.dur || t.moving || 0, note: !!String(t.note || '').trim(), fotos: fotos || 0 });
  const ordnung = (a, b) => (b.stars || 0) - (a.stars || 0) || (b.ts || 0) - (a.ts || 0) || (a.tour < b.tour ? -1 : a.tour > b.tour ? 1 : 0);
  /** Passende Touren (Region, Sportart, Mindestbewertung): beste Bewertung zuerst, dann neueste. Gelaufene Touren aller Quellen (aufgezeichnet, importiert, aus Büchern übernommen), nicht geplant, nicht ausgeblendet.
      k: { region, sports: [Schlüssel einfacher Sportarten, leer = alle], min }; ctx: { sterne(t), regionVon(t) → Name, anzeige(sport) → Schlüssel, fotos: { tourId: Anzahl } }.
      Gibt { items, ohneStrecke } zurück (ohneStrecke: passende Touren ohne Strecke, die nicht dabei sein können). */
  function kandidaten(touren, k, ctx) {
    const sp = new Set(sportenOk(k.sports).map(ctx.anzeige)), mn = minOk(k.min), items = []; let ohne = 0;      // Schlüssel außerhalb des Katalogs zählen als ihre Rückfall-Sportart (Sports.anzeige)
    for (const t of touren || []) {
      if (!t || t.status === 'planned' || t.hidden || !t.start) continue;
      const st = ctx.sterne(t); if (!(st >= mn)) continue;
      if (sp.size && !sp.has(ctx.anzeige(t.sport))) continue;
      if (k.region && !regionPasst(k.region, ctx.regionVon(t))) continue;
      if (!hatStrecke(t)) { ohne++; continue; }
      items.push(eintrag(t, st, (ctx.fotos || {})[t.id]));
    }
    items.sort(ordnung);
    return { items, ohneStrecke: ohne };
  }
  /** „Weitere Tour hinzufügen“: eigene Touren mit Strecke, deren Name q enthält (ohne Groß-/Kleinschreibung und Akzente), beste Bewertung zuerst. */
  function suche(touren, q, ctx, limit) {
    const n = FT.normal(q).trim(), out = [];
    for (const t of touren || []) {
      if (!hatStrecke(t) || t.status === 'planned' || t.hidden || !t.start) continue;
      if (n && !FT.normal(t.name || '').includes(n)) continue;
      out.push(eintrag(t, ctx.sterne(t), (ctx.fotos || {})[t.id]));
    }
    return out.sort(ordnung).slice(0, Math.max(1, Math.min(limit || 40, 100)));
  }
  /** Die gewählten Touren (beliebige eigene Touren mit Strecke) in der Reihenfolge der Vorschlagsliste; Unbekanntes fällt weg. */
  function eintraege(touren, ids, ctx) {
    const set = new Set(Array.isArray(ids) ? ids.map(String) : []);
    return (touren || []).filter(t => set.has(t.id) && hatStrecke(t) && t.status !== 'planned' && !t.hidden && t.start).map(t => eintrag(t, ctx.sterne(t), (ctx.fotos || {})[t.id])).sort(ordnung);
  }
  /** Ist die Tour schon im Buch? Über die Verknüpfung (Feld `tour` der Buchtour) oder – wie beim Import – über Titel und Länge (50 m). buch: { touren: [{ tour?, title, km }] } */
  function drin(c, buch) {
    const ids = new Set((buch.touren || []).map(b => b.tour).filter(Boolean)); if (ids.has(c.tour)) return true;
    return (buch.touren || []).some(b => (norm(b.title) || String(b.title).trim().toLocaleLowerCase('de')) === (norm(c.name) || String(c.name).trim().toLocaleLowerCase('de')) && typeof b.km === 'number' && Math.abs(b.km - c.km) < 0.05);
  }
  /** „Neue Touren hinzufügen …“: passende Touren, die noch nicht im Buch sind und noch nie vorgeschlagen waren (auch abgewählte nicht). */
  function neue(items, buch) {
    const a = buch.auswahl || {}, ges = new Set(a.gesehen || []);
    return items.filter(c => !ges.has(c.tour) && !drin(c, buch));
  }
  /** Was im Buch „gesehen“ gilt, nachdem diese Vorschläge gezeigt wurden: das Bisherige und alle jetzt passenden Touren (auch abgewählte), die nicht schon im Buch sind. */
  const gesehenNach = (alt, items) => [...new Set((alt || []).concat(items.map(c => c.tour)))];

  /* ---------- Beschreibung, Name, Fotos ---------- */
  const km1 = km => km.toFixed(1).replace('.', ',');
  /** Vorbelegte Beschreibung: Eckdaten (eine Zeile) und darunter die Notiz der Tour. */
  function beschreibung(c, notiz) {
    const t = ['Strecke: ' + km1(c.km) + ' km'];
    if (c.up != null) t.push('Aufstieg: ' + c.up + ' m');
    if (c.dauer) t.push('Dauer: ' + zeit(c.dauer));
    if (c.stars) t.push('Bewertung: ' + c.stars + ' von 5 Sternen');
    if (c.ts) { const d = new Date(c.ts); t.push('Datum: ' + p2(d.getDate()) + '.' + p2(d.getMonth() + 1) + '.' + d.getFullYear()); }
    const n = String(notiz || '').trim();
    return FT.textSauber(t.join(' | ') + (n ? '\n\n' + n : ''));
  }
  /** Namensvorschlag „Beste <Sportart> – <Region>“ (nur eine Sportart wird genannt, sonst „Touren“; ohne Region „Beste <Sportart>“). */
  function buchname(sportName, regionN) { const s = sportName || 'Touren', r = String(regionN || '').trim(); return (r ? 'Beste ' + s + ' – ' + r : 'Beste ' + s).slice(0, 80); }
  /** Bis zu n Fotos der Tour für die Buchtour (Standard 6): das Titelfoto zuerst (das erste ohne erkannte Person, wie die Kachel), dann gleichmäßig über die Tour verteilt, erst danach Personenfotos.
      Videos zählen nicht. Gibt Foto-Einträge in dieser Reihenfolge zurück. */
  function fotoAuswahl(fotos, n) {
    n = Math.max(0, Math.min(BILDER, n == null ? BILDER : n));
    const ps = (fotos || []).filter(p => p && !p.video && typeof p.id === 'string' && !/v$/.test(p.id)).slice().sort((a, b) => (a.ts || 0) - (b.ts || 0) || (a.id < b.id ? -1 : 1));
    if (!n || !ps.length) return [];
    const gut = ps.filter(p => !PC().mitPerson(p)), rest = ps.filter(p => PC().mitPerson(p)), titel = gut[0] || ps[0], out = [titel];
    const verteilt = (arr, k) => { if (k <= 0 || !arr.length) return []; if (arr.length <= k) return arr.slice(); return Array.from({ length: k }, (_, i) => arr[Math.round(i * (arr.length - 1) / Math.max(1, k - 1))]).filter((p, i, a) => a.indexOf(p) === i); };
    out.push(...verteilt(gut.filter(p => p !== titel), n - out.length));
    if (out.length < n) out.push(...verteilt(rest.filter(p => !out.includes(p)), n - out.length));
    return out.slice(0, n);
  }
  /** Zeile „Auswahl: Region · Sportart · ab ★★★★“ als Teile [Region, Sportart, Mindestbewertung]; sportName(key) liefert den Namen einer Sportart. */
  /** Mindestbewertung in Worten wie im Filter der Tourenliste: „5 Sterne“, „ab 4 Sternen“, „ab 1 Stern“. */
  const minText = n => { n = minOk(n); return n === 5 ? '5 Sterne' : 'ab ' + n + (n === 1 ? ' Stern' : ' Sternen'); };
  function auswahlTeile(a, sportName) {
    const sp = (a.sports || []).map(sportName);
    return [regionName(a.region, a.regionName) || 'Alle Regionen', sp.length ? sp.join(', ') : 'Alle Sportarten', minText(a.min)];
  }

  const api = { MIN_VORGABE, MAX_TOUREN, BILDER, INSELN, BUNDESLAENDER, REGION_RX, SPORT_RX, regionWert, regionName, regionPasst, pruefbar, minOk, minText, neueAuswahl, auswahlLesen, auswahlExport, ausDatei, tag,
    kandidaten, suche, eintraege, drin, neue, gesehenNach, beschreibung, buchname, fotoAuswahl, auswahlTeile, hatStrecke, imWort, norm };
  if (node) module.exports = api; else root.FuehrerEigen = api;
})(typeof window !== 'undefined' ? window : globalThis);
