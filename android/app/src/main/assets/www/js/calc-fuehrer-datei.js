'use strict';
/* Rechenlogik ohne Oberfläche: Wanderführer als Datei übertragen (2.13.0) – „Wanderführer exportieren“ und „Wanderführer importieren“.
   Die Datei ist JSON: Bücher mit ihren Buchtouren (Titel, Länge, Aufstieg, Dateiname, Strecke gepackt wie im Gerät), dazu je Buchtour als Auskunft, mit welchen
   eigenen Touren sie gewandert wurde (Datum und Name; beim Import wird das neu berechnet, es überschreibt nichts). Titelbilder nur, wenn man es beim Export wählt
   (es sind immer selbst gewählte Bilder; Vorgabe aus). Keine Spuren eigener Touren, keine Fotos, keine Zugangsdaten.
   Import führt zusammen, ohne zu überschreiben: neue Bücher kommen dazu, in vorhandenen Büchern (gleiche Kennung oder gleicher Name) kommen nur neue Buchtouren dazu;
   gleiche Buchtour (gleicher Titel, Länge auf 50 m gleich) zählt als schon da; gleicher Titel mit anderer Länge ist ein Konflikt und bleibt draußen.
   2.30.0: Bücher werden auch INHALTLICH zugeordnet (Überdeckung der Buchtouren, nicht nur der Name) und bereits doppelte Bücher lassen sich zusammenführen (Abschnitt unten).
   2.46.0: Ordner wie in Meine Touren: je Buch das Feld „ordner“ (so liest und schreibt es Meine Touren seit 3.74.0) und – NEU, optional – oben in der Datei „ordnerListe“ (alle Ordnernamen, auch leere;
   ältere Dateien und ältere Versionen ohne das Feld bleiben gültig, unbekannte Felder werden überall ignoriert; die Version bleibt 1). Ordnernamen gelten ohne Groß-/Kleinschreibung und doppelte Leerzeichen als gleich (FuehrerOrdner.schluessel).
   2.48.0: Eigener Wanderführer wie in Meine Touren 3.102.0 – je Buch optional `auswahl` { region, regionName, sports, minSterne, erstellt } (Kriterien; Werte siehe js/calc-fuehrer-eigen.js). Der Import liest sie nur, wenn sie gültig ist
   (sonst kommt das Buch ohne), und setzt sie nur für ein Buch ohne Auswahl (nie überschreiben). Die Version bleibt 1.
   2.47.0: Beschreibung und Bilder wie in Meine Touren 3.101.0 – je Buchtour optional `beschreibung` (Text, höchstens 20 000 Zeichen) und `bilder` (Base64-Daten-Adressen JPEG/PNG/WebP, im Export 400 px und nur auf Wunsch),
   je Buch optional `beschreibung` (Buchtext). Dateien ohne diese Felder gelten unverändert (die Version bleibt 1; ältere Leser ignorieren die Felder). Der Import füllt NUR Leeres: ein vorhandener oder bearbeiteter Text
   und vorhandene Bilder bleiben. Grenzen: Text 20 000 Zeichen, 6 Bilder je Buchtour, ein Bild höchstens 300 000 Zeichen, alle Bilder der Datei zusammen 60 Mio. Zeichen (Rest bleibt draußen und wird gezählt).
   2.49.0: Eigene Bewertung und Notiz wie in Meine Touren 3.103.0 – je Buchtour optional `meineSterne` (Ganzzahl 1–5) und `meineNotiz` (Text, höchstens 1000 Zeichen): die EIGENEN Felder der Buchtour (Eintrag `ms`/`mn` in der Bücherliste,
   nie die Bewertung oder Notiz einer verknüpften Tour). Ungültige Werte werden ignoriert, ältere Dateien ohne die Felder bleiben unverändert lesbar (die Version bleibt 1). Der Import füllt NUR Leeres: vorhandene Sterne oder eine
   vorhandene Notiz bleiben (auch einzeln); die Vorschau nennt „n eigene Bewertungen oder Notizen“.
   Läuft im Browser (globales `FuehrerDatei`) und in Node. */
(function (root) {
  const node = typeof module !== 'undefined' && module.exports;
  const Fu = node ? require('./calc-fuehrer.js') : root.Fuehrer;
  const FO = node ? require('./calc-fuehrer-ordner.js') : root.FuehrerOrdner;
  const FT = node ? require('./calc-fuehrer-text.js') : root.FuehrerText;
  const FE = node ? require('./calc-fuehrer-eigen.js') : root.FuehrerEigen;      // 2.48.0: Auswahl eines eigenen Wanderführers
  const FM = node ? require('./calc-fuehrer-meine.js') : root.FuehrerMeine;      // 2.49.0: eigene Bewertung und Notiz
  const FORMAT = 'tourentagebuch-wanderfuehrer', VERSION = 1;
  const COVER_MAX = 200000;           // Zeichen der Daten-Adresse (das Titelbild ist ≈ 400 px und meist unter 90 000)
  const MAX_BUECHER = 200, MAX_TOUREN = 500;

  const p2 = n => String(n).padStart(2, '0');
  const tag = ms => { const d = new Date(ms); return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()); };
  const norm = s => String(s == null ? '' : s).replace(/\s+/g, ' ').trim().toLocaleLowerCase('de');
  const istCover = c => typeof c === 'string' && c.startsWith('data:image/jpeg;base64,') && c.length <= COVER_MAX;

  /** Die Exportdatei als Objekt. buecher: Liste aus kv „guides“; pts: { buchId: { buchtourId: gepackt } }; covers: { buchId: Daten-Adresse } (nur bei opts.mitCover);
      gewandert: { buchId: { buchtourId: [{ start, name }] } } (Auskunft, optional). opts.ordnerListe (2.46.0): alle Ordnernamen, auch leere (Feld „ordnerListe“ der Datei).
      2.47.0: opts.texte { buchId: { t: { buchtourId: { t } }, b: { t } } } (Beschreibungen, immer mit) und opts.bilder { buchId: { buchtourId: [Daten-Adresse] } } (nur auf Wunsch, schon auf 400 px verkleinert). */
  function exportiere(buecher, pts, covers, gewandert, opts) {
    opts = opts || {};
    const out = { format: FORMAT, version: VERSION, app: opts.app || 'Mein Tourentagebuch', erstellt: new Date(opts.now || Date.now()).toISOString(), buecher: [] };
    const ol = FO.lesListe(opts.ordnerListe); if (ol.length) out.ordnerListe = ol;
    const platz = { rest: FT.EXPORT_GESAMT };
    for (const b of buecher || []) {
      if (Fu.gesperrt(b)) continue;      // 2.79.0: gesperrte Bücher verlassen die App nie als Datei
      const bp = (pts && pts[b.id]) || {}, gw = (gewandert && gewandert[b.id]) || {}, tx = (opts.texte && opts.texte[b.id]) || {}, bi = (opts.bilder && opts.bilder[b.id]) || {};
      const e = { id: b.id, name: b.name, touren: [] };
      if (b.created) e.created = b.created;
      if (FO.lesName(b.ordner)) e.ordner = FO.lesName(b.ordner);
      for (const t of (b.touren || []).slice().sort((x, y) => x.ord - y.ord)) {
        if (!bp[t.id]) continue;      // ohne Strecke ist die Buchtour nicht übertragbar
        const r = { id: t.id, ord: t.ord, title: t.title, km: t.km, up: t.up == null ? null : t.up, f: t.f || '', pts: bp[t.id] };
        const g = (gw[t.id] || []).filter(x => x && x.start).map(x => ({ datum: tag(x.start), name: String(x.name || '').slice(0, 200) }));
        if (g.length) r.gewandert = g;
        const bt = FT.dateiText(tx.t && tx.t[t.id] && tx.t[t.id].t); if (bt) r.beschreibung = bt;
        const bl = FT.exportBilder(bi[t.id], platz); if (bl.length) r.bilder = bl;
        const eg = FM.eigene(t); if (eg.sterne) r.meineSterne = eg.sterne; if (eg.notiz.trim()) r.meineNotiz = eg.notiz.slice(0, FM.NOTIZ_MAX);      // 2.49.0: die EIGENEN Felder der Buchtour (nie die der verknüpften Tour)
        e.touren.push(r);
      }
      if (opts.mitCover && covers && istCover(covers[b.id])) e.cover = covers[b.id];
      const buchtext = FT.dateiText(tx.b && tx.b.t); if (buchtext) e.beschreibung = buchtext;
      const au = FE.auswahlExport(b.auswahl); if (au) e.auswahl = au;      // 2.48.0: optional, Kriterien eines eigenen Wanderführers (Meine Touren 3.102.0 liest dasselbe Feld; ältere Leser ignorieren es)
      out.buecher.push(e);
    }
    return out;
  }
  /** Dateiname „Tourentagebuch-Wanderfuehrer-2026-11-22.json“. */
  const dateiname = now => 'Tourentagebuch-Wanderfuehrer-' + tag(now || Date.now()) + '.json';

  /** Datei lesen und prüfen. text: Inhalt. Wirft mit verständlicher Meldung; gibt die geprüften Bücher zurück: [{ id, name, created, cover, touren: [{ title, km, up, f, pts (gepackt), punkte }] }]
      und die Zahl der Buchtouren, die nicht lesbar waren. */
  function lies(text) {
    let d;
    try { d = typeof text === 'string' ? JSON.parse(text) : text; } catch (e) { throw new Error('Die Datei ist keine Wanderführer-Datei (kein JSON).'); }
    if (!d || d.format !== FORMAT) throw new Error('Das ist keine Wanderführer-Datei von Mein Tourentagebuch.');
    if (!(d.version >= 1) || d.version > VERSION) throw new Error('Die Datei stammt aus einer neueren Version der App. Bitte die App aktualisieren.');
    if (!Array.isArray(d.buecher)) throw new Error('In der Datei stehen keine Bücher.');
    let defekt = 0, bilderWeg = 0;
    const buecher = [], platz = { rest: FT.EXPORT_GESAMT };
    for (const b of d.buecher.slice(0, MAX_BUECHER)) {
      if (!b || typeof b.name !== 'string' || !b.name.trim() || !Array.isArray(b.touren)) { defekt++; continue; }
      const touren = [];
      for (const t of b.touren.slice(0, MAX_TOUREN)) {
        const ok = t && typeof t.title === 'string' && t.title.trim() && typeof t.km === 'number' && isFinite(t.km) && t.km >= 0;
        const punkte = ok ? Fu.entpacke(t.pts).filter(p => isFinite(p.lat) && isFinite(p.lon) && Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180) : [];
        if (!ok || punkte.length < 3) { defekt++; continue; }
        const db = FT.dateiBilder(t.bilder, platz); bilderWeg += db.weg;      // 2.47.0: Beschreibung und Bilder (optional; nur gültige Daten-Adressen)
        touren.push({ title: t.title.trim().slice(0, 200), km: Math.round(t.km * 1000) / 1000, up: typeof t.up === 'number' && isFinite(t.up) ? Math.round(t.up) : null, f: typeof t.f === 'string' ? t.f.slice(0, 200) : '', pts: t.pts, punkte,
          beschr: FT.dateiText(t.beschreibung), bilder: db.liste,
          ms: FM.sterneOk(t.meineSterne), mn: typeof t.meineNotiz === 'string' ? FT.textSauber(t.meineNotiz).slice(0, FM.NOTIZ_MAX) : '' });      // 2.49.0: eigene Bewertung/Notiz (ungültig = leer)
      }
      buecher.push({ id: typeof b.id === 'string' && /^[\w-]{1,40}$/.test(b.id) ? b.id : null, name: b.name.trim().slice(0, 120), created: typeof b.created === 'number' ? b.created : null,
        cover: istCover(b.cover) ? b.cover : null, ordner: FO.lesName(b.ordner) || null, beschr: FT.dateiText(b.beschreibung), auswahl: FE.auswahlLesen(b.auswahl), touren });
    }
    return { buecher, defekt, bilderWeg, erstellt: typeof d.erstellt === 'string' ? d.erstellt : null, ordnerListe: FO.lesListe(d.ordnerListe) };
  }

  /* ---------- 2.30.0: Wann ist es dieselbe Buchtour, wann dasselbe Buch? ---------- */
  /** Titel und Namen zum Vergleichen: ohne Groß/Klein, Akzente, Satzzeichen, Bindestriche und Mehrfach-Leerzeichen („Bad-Tölz“ = „bad tolz“, „Rother  Gran Canaria“ = „rother gran canaria“). */
  const normT = s => {
    const t = String(s == null ? '' : s).normalize('NFKD').replace(/[̀-ͯ]/g, '').toLocaleLowerCase('de').replace(/ß/g, 'ss').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
    return t || norm(s);
  };
  const KM_ABS = 0.05, KM_REL = 0.02;                    // Länge gleich: höchstens 50 m oder 2 % Unterschied (das Größere zählt)
  const R_STRECKE = 60, ANT_STRECKE = 0.9, N_STUETZ = 40; // gleiche Strecke: 90 % der Stützpunkte (40) beider Strecken liegen höchstens 60 m von der anderen
  const SICHER = 0.8, UNSICHER = 0.5;                    // Überdeckung eines Buchs aus der Datei: ab 80 % „passt“ (Vorgabe: hinzufügen), ab 50 % „könnte passen“ (Vorgabe: neues Buch)
  const kmNah = (a, b) => { a = a || 0; b = b || 0; return Math.abs(a - b) <= Math.max(KM_ABS, KM_REL * Math.max(a, b)) + 1e-9; };

  const vorCache = new WeakMap();
  const vor = pts => { let v = vorCache.get(pts); if (!v) vorCache.set(pts, v = Fu.vorbereiten(pts)); return v; };
  const stuetz = n => { const m = Math.min(N_STUETZ, n), o = []; for (let i = 0; i < m; i++) o.push(Math.floor(i * (n - 1) / Math.max(1, m - 1))); return o; };
  /** Streckenvergleich: dieselbe Linie (in beiden Richtungen, auch aus verschieden dünn gesetzten Punkten)? pa, pb: [{ lat, lon }]. */
  function gleicheStrecke(pa, pb) {
    if (!pa || !pb || pa.length < 3 || pb.length < 3) return false;
    const a = vor(pa), b = vor(pb);
    if (!Fu.nahe(a.bb, b.bb)) return false;
    return Fu.abdeckung(a, stuetz(a.n), b, R_STRECKE) >= ANT_STRECKE && Fu.abdeckung(b, stuetz(b.n), a, R_STRECKE) >= ANT_STRECKE;
  }
  /** Dieselbe Buchtour? Länge gleich (± 50 m oder ± 2 %) UND (Titel normalisiert gleich ODER Strecke gleich). a, b: { title, km }; pa, pb: Funktionen, die die Punkte liefern (oder null). */
  function gleicheBuchtour(a, b, pa, pb) {
    if (!kmNah(a.km, b.km)) return false;
    if (normT(a.title) === normT(b.title)) return true;
    return !!(pa && pb) && gleicheStrecke(pa(), pb());
  }
  /** Überdeckung zweier Buchtour-Listen. tF, tC: [{ title, km }]; pF(i), pC(j): Punkte (oder null). Gibt { n, nC, mF, mC, quote, quoteC } zurück:
      n = wie viele Buchtouren von tF in tC schon da sind, nC = wie viele von tC in tF, quote = n ÷ mF, quoteC = nC ÷ mC. */
  function ueberdeckung(tF, tC, pF, pC) {
    const mF = new Set(), mC = new Set();
    for (let i = 0; i < tF.length; i++) for (let j = 0; j < tC.length; j++) {
      if (!kmNah(tF[i].km, tC[j].km)) continue;
      if (gleicheBuchtour(tF[i], tC[j], pF ? () => pF(i) : null, pC ? () => pC(j) : null)) { mF.add(i); mC.add(j); }
    }
    return { n: mF.size, nC: mC.size, mF: tF.length, mC: tC.length, quote: tF.length ? mF.size / tF.length : 0, quoteC: tC.length ? mC.size / tC.length : 0 };
  }
  const gleicheTour = (a, b) => gleicheBuchtour(a, b, null, null);
  const kmText = km => (Math.round(km * 10) / 10).toFixed(1).replace('.', ',') + ' km';
  const buchtourenText = n => n + (n === 1 ? ' Buchtour' : ' Buchtouren');
  /** „12 von 14 Buchtouren schon da“. */
  const vonText = (n, m) => n + ' von ' + m + (m === 1 ? ' Buchtour' : ' Buchtouren') + ' schon da';

  /** Was der Import täte – ohne etwas zu ändern. lokal: Bücher im Gerät; datei: Ergebnis von lies(); hatCover: { buchId: true } (Titelbilder im Gerät); neueId(): neue Buchkennung.
      opts (2.30.0): lokalPts { buchId: { buchtourId: gepackt } } (für den Streckenvergleich; ohne sie zählen nur Titel und Länge), wahl { Nummer des Buchs in der Datei: 'zu' | 'neu' } (Auswahl in der Vorschau).
      Ein Buch aus der Datei kommt in ein vorhandenes Buch, wenn (1) die Kennung gleich ist, (2) der Name normalisiert gleich ist oder (3) seine Buchtouren schon überwiegend da sind (Überdeckung ≥ 80 %: Vorgabe „hinzufügen“;
      50 bis 80 %: Auswahl, Vorgabe „neues Buch“). Nichts wird überschrieben: Es kommen nur neue Buchtouren dazu.
      2.37.0 (Mögliche Doppelte): Für jedes Buch der Datei, das ein vorhandenes Gegenstück hat (Kennung, Name oder Inhalt), gilt eine Wahl opts.dub { Nummer: 'skip' | 'merge' | 'neu' }:
      'skip' = Überspringen (Vorgabe in der Oberfläche, opts.standard), 'merge' = Zusammenführen (nur Fehlendes ergänzen, nichts überschreiben), 'neu' = Trotzdem neu anlegen.
      Ohne dub und standard gilt wie vor 2.37.0: Kennung/Name führen zusammen, Inhalt nach Überdeckung (≥ 80 % zusammenführen, sonst neu); opts.wahl 'zu'/'neu' bleibt als Kurzform für 'merge'/'neu'.
      2.46.0: opts.ordnerListe = die Ordnerliste im Gerät (leere Ordner); der Ordner eines Buchs aus der Datei erscheint in der Schreibweise, die es hier schon gibt (gleicher Schlüssel), und `ordnerNeu` nennt die Ordner der Datei-Liste, die hier fehlen.
      2.47.0: opts.lokalText (guidetext je Buch), opts.lokalBilder { buchId: { buchtourId: Anzahl } }, opts.bilderPlatz (Zeichen, die im Gerät noch frei sind); gibt zusätzlich texte [{ id, tour, text }], bilder [{ id, tour, uris }],
      buchtexte [{ id, text }], nBeschr, nBilder, bilderVoll zurück (nur Leeres wird gefüllt; Buchtouren mit eigenem Text oder eigenen Bildern bleiben unberührt).
      Gibt { neu: [{ buch, pts }], ergaenzen: [{ id, name, touren: [meta], pts: { id: gepackt }, next, ordner? }], cover: [{ id, data }], konflikte: [Text], schon, nNeu, nTouren,
      zuordnung: [{ index, name, art: 'kennung' | 'name' | 'inhalt' | 'neu', ziel: { id, name } | null, kandidat: { id, name, n, m, quote, stufe } | null, gewaehlt: 'zu' | 'neu',
      doppelt: { id, name, grund: 'kennung' | 'name' | 'inhalt', n, m, neue } | null (2.37.0: das vorhandene Gegenstück; n von m Buchtouren schon da, neue = so viele kämen bei „Zusammenführen“ dazu), wahl: 'skip' | 'merge' | 'neu' | null (null = kein Gegenstück) }],
      buecher: { uebersprungen, zusammengefuehrt, neu } (2.37.0, Zähler je Buch der Datei) } zurück. */
  function plane(lokal, datei, hatCover, neueId, opts) {
    lokal = lokal || []; hatCover = hatCover || {}; opts = opts || {};
    const wahl = opts.wahl || {}, lp = opts.lokalPts || {};
    const out = { neu: [], ergaenzen: [], cover: [], konflikte: [], schon: 0, nNeu: 0, nTouren: 0, zuordnung: [], buecher: { uebersprungen: 0, zusammengefuehrt: 0, neu: 0 } };
    const dub = opts.dub || {};
    const kn = new Map(), bekanntK = new Set();      // 2.46.0: bekannte Ordner (Schlüssel → Schreibweise hier); der Ordner eines Buchs aus der Datei übernimmt die hiesige Schreibweise
    FO.alle(opts.ordnerListe, lokal).forEach(n => { FO.kanon(n, kn); bekanntK.add(FO.schluessel(n)); });
    const dl = (datei.ordnerListe || []).map(n => FO.kanon(n, kn));
    const jetzt = typeof opts.jetzt === 'number' ? opts.jetzt : Date.now();
    out.meine = []; out.nMeine = 0;      // 2.49.0: eigene Bewertungen/Notizen: { id: Buch, tour: Buchtour, ms, mn } nur für vorhandene Buchtouren, die noch keine haben (nur Leeres); neue Buchtouren bringen sie in ihrem Eintrag mit
    out.nAuswahl = 0;      // 2.48.0: Auswahlen (Eigener Wanderführer), die gesetzt würden – nur für Bücher ohne Auswahl
    out.texte = []; out.bilder = []; out.buchtexte = []; out.nBeschr = 0; out.nBilder = 0; out.bilderVoll = 0;      // 2.47.0: Beschreibungen und Bilder, die gefüllt würden (nur Leeres)
    const lt = opts.lokalText || {}, lb = opts.lokalBilder || {}, gefuellt = new Set(); let platzBilder = typeof opts.bilderPlatz === 'number' ? opts.bilderPlatz : Infinity;
    const lokalEintrag = (bid, tid) => (lt[bid] && lt[bid].t && lt[bid].t[tid]) || null, lokalAnzahl = (bid, tid) => ((lb[bid] && lb[bid][tid]) || 0);
    const nimmBilder = (bid, tid, l) => {      // nur ganze Listen für Buchtouren ohne Bilder; was nicht mehr in den Speicher passt, bleibt draußen
      const k = bid + '\u0001' + tid; if (!l.length || gefuellt.has('b' + k)) return; gefuellt.add('b' + k);
      const ok = []; for (const u of l) { if (u.length > platzBilder) { out.bilderVoll++; continue; } platzBilder -= u.length; ok.push(u); }
      if (ok.length) { out.bilder.push({ id: bid, tour: tid, uris: ok }); out.nBilder += ok.length; }
    };
    /** 2.49.0: eigene Felder der Datei für eine vorhandene Buchtour: nur, was dort noch fehlt (Sterne und Notiz einzeln). */
    const nimmMeine = (bid, da, t) => {
      const k = 'm' + bid + '\u0001' + da.id; if (gefuellt.has(k)) return;
      const ms = t.ms && !FM.sterneOk(da.ms) ? t.ms : 0, mn = t.mn && !(typeof da.mn === 'string' && da.mn.trim()) ? t.mn : '';
      if (!ms && !mn) return; gefuellt.add(k); out.meine.push({ id: bid, tour: da.id, ms, mn }); out.nMeine++;
    };
    const nimmText = (bid, tid, text, rec) => {
      const k = 't' + bid + '\u0001' + tid; if (!text || gefuellt.has(k) || !FT.fuelleText(rec, text)) return; gefuellt.add(k);
      out.texte.push({ id: bid, tour: tid, text }); out.nBeschr++;
    };
    out.ordnerNeu = []; for (const n of dl) if (!bekanntK.has(FO.schluessel(n)) && !out.ordnerNeu.includes(n)) out.ordnerNeu.push(n);
    const vergeben = new Set(lokal.map(b => b.id)), punkteNeu = new Map(), pc = new Map();
    const ptsLokal = (bid, tid) => {
      const k = bid + '\u0001' + tid; if (pc.has(k)) return pc.get(k);
      const p = lp[bid] && lp[bid][tid], v = p ? (Array.isArray(p) ? p : Fu.entpacke(p)) : null;
      pc.set(k, v && v.length ? v : null); return pc.get(k);
    };
    // Arbeitsliste: vorhandene Bücher und, sobald sie geplant sind, die neuen (so findet ein zweites Buch der Datei das erste)
    const arb = lokal.map(b => ({ id: b.id, name: b.name, lokal: b, touren: b.touren.slice(), zuwachs: [], pts: {}, next: Math.max(b.next || 0, ...b.touren.map(t => (t.ord || 0) + 1), 0), ordner: null }));
    const ptsVon = (a, t) => punkteNeu.get(t) || (a.lokal ? ptsLokal(a.id, t.id) : null);
    const fuege = (a, fb) => {
      const belegt = new Set(a.touren.map(t => t.id));
      for (const t of fb.touren) {
        const da = a.touren.find(x => gleicheBuchtour(x, t, () => ptsVon(a, x), () => t.punkte));
        if (da) {
          out.schon++;
          if (a.lokal && a.lokal.touren.includes(da)) { nimmText(a.id, da.id, t.beschr, lokalEintrag(a.id, da.id)); if (!lokalAnzahl(a.id, da.id)) nimmBilder(a.id, da.id, t.bilder || []); nimmMeine(a.id, da, t); }      // vorhandene Buchtour: nur Leeres füllen
          continue;
        }
        const gleicherName = a.lokal && a.touren.find(x => normT(x.title) === normT(t.title));
        if (gleicherName) { out.konflikte.push('„' + t.title + '“ in „' + a.name + '“: in der Datei ' + kmText(t.km) + ', bei dir ' + kmText(gleicherName.km) + ' – nicht übernommen.'); continue; }
        while (belegt.has('t' + a.next)) a.next++;
        const meta = metaVon(t, a.next++); belegt.add(meta.id); if (meta.ms || meta.mn) out.nMeine++; a.touren.push(meta); a.zuwachs.push(meta); a.pts[meta.id] = t.pts; punkteNeu.set(meta, t.punkte);
        nimmText(a.id, meta.id, t.beschr, null); nimmBilder(a.id, meta.id, t.bilder || []);
      }
    };
    /** 2.47.0: Bringt dieses Buch aus der Datei Beschreibungen oder Bilder mit, die bei einer vorhandenen Buchtour (oder dem Buch) noch fehlen? Dann ist „Zusammenführen“ vorgewählt (es kommt nur Leeres dazu, nie etwas Überschriebenes). */
    const fuellbar = (a, fb) => {
      if (!a || !a.lokal) return false;
      const br = lt[a.id] && lt[a.id].b; if (fb.beschr && FT.leer(br) && !(br && br.e)) return true;
      for (const t of fb.touren) {
        if (!t.beschr && !(t.bilder || []).length && !t.ms && !t.mn) continue;
        const da = a.touren.find(x => a.lokal.touren.includes(x) && gleicheBuchtour(x, t, () => ptsVon(a, x), () => t.punkte)); if (!da) continue;
        const r = lokalEintrag(a.id, da.id); if (t.beschr && FT.leer(r) && !(r && r.e)) return true;
        if ((t.ms && !FM.sterneOk(da.ms)) || (t.mn && !(typeof da.mn === 'string' && da.mn.trim()))) return true;      // 2.49.0: eigene Bewertung/Notiz für Leeres
        if ((t.bilder || []).length && !lokalAnzahl(a.id, da.id)) return true;
      }
      return false;
    };
    datei.buecher.forEach((fb, i) => {
      let ziel = null, art = 'neu', kandidat = null;
      const byId = fb.id && arb.find(a => a.id === fb.id);
      if (byId) { ziel = byId; art = 'kennung'; } else { ziel = arb.find(a => normT(a.name) === normT(fb.name)) || null; if (ziel) art = 'name'; }
      if (!ziel && fb.touren.length) {
        let best = null;
        for (const a of arb) {
          if (!a.touren.length) continue;
          const u = ueberdeckung(fb.touren, a.touren, k => fb.touren[k].punkte, k => ptsVon(a, a.touren[k]));
          if (!u.n) continue;
          const stufe = u.quote >= SICHER ? 'sicher' : (u.quote >= UNSICHER || (u.quoteC >= SICHER && u.n >= 3)) ? 'unsicher' : null;     // 2.30.0: auch ein Buch, das fast ganz in der Datei steckt (Teilbuch)
          if (stufe && (!best || u.n > best.n || (u.n === best.n && u.quote > best.quote))) best = { a, n: u.n, m: u.mF, quote: u.quote, stufe };
        }
        if (best) kandidat = { id: best.a.id, name: best.a.name, n: best.n, m: best.m, quote: best.quote, stufe: best.stufe, _a: best.a };
      }
      // 2.37.0: Gibt es ein vorhandenes Gegenstück (Kennung, Name oder Inhalt), entscheidet die Wahl: skip, merge oder neu
      const gegen = ziel || (kandidat && kandidat._a) || null;
      let wahlDub = null, doppelt = null;
      if (gegen) {
        const u = ueberdeckung(fb.touren, gegen.touren, null, null);       // nur zur Anzeige: Titel und Länge genügen
        const nDa = ziel ? u.n : kandidat.n, mDa = fb.touren.length;
        doppelt = { id: gegen.id, name: gegen.name, grund: ziel ? art : 'inhalt', n: nDa, m: mDa, neue: Math.max(0, mDa - nDa) };
        const alt = ziel ? 'merge' : (kandidat.stufe === 'sicher' ? 'merge' : 'neu');      // wie vor 2.37.0
        const kurz = wahl[i] === 'zu' ? 'merge' : wahl[i] === 'neu' ? 'neu' : null;
        const gueltig = v => v === 'skip' || v === 'merge' || v === 'neu' ? v : null;
        const material = fuellbar(gegen, fb); doppelt.material = material;
        wahlDub = gueltig(dub[i]) || kurz || (material && opts.standard === 'skip' ? 'merge' : null) || gueltig(opts.standard) || alt;      // 2.47.0: bringt die Datei Beschreibungen/Bilder für Leeres mit: Vorgabe „Zusammenführen“
        if (wahlDub === 'merge') { ziel = gegen; if (art === 'neu') art = 'inhalt'; }
        else { ziel = null; if (wahlDub === 'neu') art = 'neu'; }
      }
      const gewaehlt = wahlDub === 'merge' ? 'zu' : 'neu';
      if (wahlDub === 'skip') {
        out.buecher.uebersprungen++;
        out.zuordnung.push({ index: i, name: fb.name, art: 'uebersprungen', ziel: null, kandidat: kandidat ? { id: kandidat.id, name: kandidat.name, n: kandidat.n, m: kandidat.m, quote: kandidat.quote, stufe: kandidat.stufe } : null, gewaehlt, doppelt, wahl: wahlDub });
        return;
      }
      if (ziel) {
        if (art === 'kennung' && normT(fb.name) !== normT(ziel.name)) out.konflikte.push('Buch „' + ziel.name + '“ heißt in der Datei „' + fb.name + '“ – dein Name bleibt.');
        out.buecher.zusammengefuehrt++;
        fuege(ziel, fb);
        if (fb.beschr && !out.buchtexte.some(x => x.id === ziel.id) && FT.fuelleText(ziel.lokal ? (lt[ziel.id] && lt[ziel.id].b) : null, fb.beschr)) out.buchtexte.push({ id: ziel.id, text: fb.beschr });
        if (fb.ordner && !ziel.ordner && !(ziel.lokal && ziel.lokal.ordner)) ziel.ordner = FO.kanon(fb.ordner, kn);
        if (fb.auswahl && !ziel.auswahl && !(ziel.lokal && ziel.lokal.auswahl) && !(ziel.buch && ziel.buch.auswahl)) { const au = FE.ausDatei(fb.auswahl, jetzt); if (ziel.buch) ziel.buch.auswahl = au; else ziel.auswahl = au; out.nAuswahl++; }      // 2.48.0: nur für ein Buch ohne Auswahl, nie überschreiben
        if (fb.cover) {
          if (ziel.lokal) { if (!hatCover[ziel.id] && !ziel.lokal.cover && !out.cover.some(c => c.id === ziel.id)) out.cover.push({ id: ziel.id, data: fb.cover }); else out.konflikte.push('Titelbild von „' + ziel.name + '“: deines bleibt.'); }
          else if (!out.cover.some(c => c.id === ziel.id)) out.cover.push({ id: ziel.id, data: fb.cover });
        }
      } else {
        let id = fb.id && !vergeben.has(fb.id) ? fb.id : null;
        while (!id || vergeben.has(id)) id = neueId();
        vergeben.add(id);
        const buch = { id, name: fb.name, created: fb.created || Date.now(), next: 0, cover: 0, touren: [] };
        if (fb.ordner) buch.ordner = FO.kanon(fb.ordner, kn);
        if (fb.auswahl) { buch.auswahl = FE.ausDatei(fb.auswahl, jetzt); out.nAuswahl++; }
        const a = { id, name: fb.name, lokal: null, buch, touren: buch.touren, zuwachs: [], pts: {}, next: 0, ordner: null };
        arb.push(a); fuege(a, fb); buch.next = a.next;
        if (fb.beschr) out.buchtexte.push({ id, text: fb.beschr });
        out.neu.push({ buch, pts: a.pts }); out.nNeu++; out.buecher.neu++;
        if (fb.cover) out.cover.push({ id, data: fb.cover });
        ziel = a;
      }
      out.zuordnung.push({ index: i, name: fb.name, art, ziel: art === 'neu' ? null : { id: ziel.id, name: ziel.name },
        kandidat: kandidat ? { id: kandidat.id, name: kandidat.name, n: kandidat.n, m: kandidat.m, quote: kandidat.quote, stufe: kandidat.stufe } : null, gewaehlt, doppelt, wahl: wahlDub });
    });
    for (const a of arb) {
      out.nTouren += a.zuwachs.length;
      if (a.lokal && (a.zuwachs.length || a.ordner || a.auswahl)) { const e = { id: a.id, name: a.name, touren: a.zuwachs, pts: a.pts, next: a.next }; if (a.ordner) e.ordner = a.ordner; if (a.auswahl) e.auswahl = a.auswahl; out.ergaenzen.push(e); }
    }
    for (const x of out.neu) x.buch.next = Math.max(x.buch.next, ...x.buch.touren.map(t => t.ord + 1), 0);
    out.nBeschr += out.buchtexte.length;      // „n Beschreibungen“ zählt die Texte der Buchtouren und der Bücher
    return out;
  }
  /** Kennzahlen einer Buchtour aus der Datei, wie Fuehrer.buchtour sie anlegt (Umrandung und Startpunkt aus der Strecke neu gerechnet). */
  function metaVon(t, ord) {
    const p = t.punkte;
    const m = { id: 't' + ord, ord, title: t.title, km: t.km, up: t.up, la: p[0].lat, lo: p[0].lon, bb: Fu.umrandung(p), n: p.length, f: t.f || '' };
    if (t.ms) m.ms = t.ms; if (t.mn) m.mn = t.mn;      // 2.49.0: eigene Bewertung/Notiz einer neuen Buchtour kommen mit (sie ist neu, es gibt nichts zu überschreiben)
    return m;
  }
  /** Kurze Zusammenfassung für die Rückfrage. */
  function zusammenfassung(pl) {
    const t = [];
    if (pl.nNeu) t.push(pl.nNeu === 1 ? '1 neues Buch' : pl.nNeu + ' neue Bücher');
    const ni = (pl.zuordnung || []).filter(z => z.art === 'inhalt').length;      // 2.30.0: nach Inhalt zugeordnet
    if (ni) t.push(ni === 1 ? '1 Buch gehört zu einem vorhandenen Buch' : ni + ' Bücher gehören zu vorhandenen Büchern');
    const erg = pl.nTouren - pl.neu.reduce((a, x) => a + x.buch.touren.length, 0);
    if (erg) t.push(erg === 1 ? '1 neue Buchtour in einem vorhandenen Buch' : erg + ' neue Buchtouren in vorhandenen Büchern');
    if (pl.schon) t.push(pl.schon === 1 ? '1 Buchtour ist schon da' : pl.schon + ' Buchtouren sind schon da');
    if (pl.cover.length) t.push(pl.cover.length === 1 ? '1 Titelbild' : pl.cover.length + ' Titelbilder');
    if (pl.nBeschr) t.push(pl.nBeschr === 1 ? '1 Beschreibung' : pl.nBeschr + ' Beschreibungen');      // 2.47.0
    if (pl.nBilder) t.push(pl.nBilder === 1 ? '1 Bild' : pl.nBilder + ' Bilder');
    if (pl.ordnerNeu && pl.ordnerNeu.length) t.push(pl.ordnerNeu.length === 1 ? '1 neuer Ordner' : pl.ordnerNeu.length + ' neue Ordner');
    if (pl.nMeine) t.push(pl.nMeine === 1 ? '1 eigene Bewertung oder Notiz' : pl.nMeine + ' eigene Bewertungen oder Notizen');      // 2.49.0
    if (pl.nAuswahl) t.push(pl.nAuswahl === 1 ? '1 Auswahl (Eigener Wanderführer)' : pl.nAuswahl + ' Auswahlen (Eigener Wanderführer)');      // 2.48.0
    return t.length ? t.join(' · ') : 'Nichts Neues in der Datei';
  }


  /** 2.37.0: Zähler je Buch der Datei: „3 übersprungen, 1 zusammengeführt, 2 neu“ (nur, was vorkommt). Leer, wenn die Datei kein Buch enthält. */
  function buecherText(pl) {
    const b = (pl && pl.buecher) || {}, t = [];
    if (b.uebersprungen) t.push(b.uebersprungen + ' übersprungen');
    if (b.zusammengefuehrt) t.push(b.zusammengefuehrt + ' zusammengeführt');
    if (b.neu) t.push(b.neu + ' neu');
    return t.join(', ');
  }
  /** Die Doppelten der Vorschau: Bücher der Datei mit vorhandenem Gegenstück (plan.zuordnung mit doppelt). */
  const doppelteAus = pl => ((pl && pl.zuordnung) || []).filter(z => z.doppelt);

  /* ---------- 2.30.0: Bücher, die doppelt vorhanden sind, finden und zusammenführen ---------- */
  const buchBb = b => { let bb = null; for (const t of b.touren) { if (!Array.isArray(t.bb) || t.bb.length !== 4) continue; bb = bb ? [Math.min(bb[0], t.bb[0]), Math.min(bb[1], t.bb[1]), Math.max(bb[2], t.bb[2]), Math.max(bb[3], t.bb[3])] : t.bb.slice(); } return bb; };
  /** Scheinen zwei vorhandene Bücher dasselbe Buch zu sein? Gleicher Name (normalisiert) oder die Buchtouren des kleineren stecken zu ≥ 80 % im anderen (mindestens zwei) bzw. beide haben genau dieselben.
      ptsVon(buch, buchtour) → Punkte [{ lat, lon }] oder null. Gibt null oder { grund: 'name' | 'inhalt', n, m } zurück (m = Buchtouren des kleineren Buchs). */
  function scheintDoppelt(a, b, ptsVon) {
    const gleichName = normT(a.name) === normT(b.name);
    if (!a.touren.length || !b.touren.length) return gleichName ? { grund: 'name', n: 0, m: Math.min(a.touren.length, b.touren.length) } : null;
    if (!gleichName && !Fu.nahe(buchBb(a), buchBb(b))) return null;
    const u = ueberdeckung(a.touren, b.touren, ptsVon ? k => ptsVon(a, a.touren[k]) : null, ptsVon ? k => ptsVon(b, b.touren[k]) : null);
    const m = Math.min(u.mF, u.mC), n = u.mF <= u.mC ? u.n : u.nC;
    if (gleichName) return { grund: 'name', n, m };
    if (n >= 2 && n / m >= SICHER) return { grund: 'inhalt', n, m };
    if (n >= 1 && u.n === u.mF && u.nC === u.mC) return { grund: 'inhalt', n, m };      // genau dieselben Buchtouren
    return null;
  }
  /** Gruppen von Büchern, die doppelt scheinen: [{ ids: [Kennungen, größtes Buch zuerst], paare: [{ a, b, grund, n, m }] }] und die Zahl der beteiligten Bücher. */
  function doppelte(buecher, ptsVon) {
    buecher = buecher || [];
    const root = buecher.map((_, i) => i), find = i => { while (root[i] !== i) { root[i] = root[root[i]]; i = root[i]; } return i; };
    const paare = [];
    for (let i = 0; i < buecher.length; i++) for (let j = i + 1; j < buecher.length; j++) {
      const r = scheintDoppelt(buecher[i], buecher[j], ptsVon);
      if (r) { paare.push({ i, j, a: buecher[i].id, b: buecher[j].id, grund: r.grund, n: r.n, m: r.m }); root[find(i)] = find(j); }
    }
    const g = new Map();
    for (const p of paare) { const k = find(p.i); if (!g.has(k)) g.set(k, new Set()); g.get(k).add(p.i).add(p.j); }
    const gruppen = [...g.values()].map(set => {
      const l = [...set].map(i => buecher[i]).sort((x, y) => (y.touren.length - x.touren.length) || ((x.created || 0) - (y.created || 0)) || String(x.id).localeCompare(String(y.id)));
      const ids = new Set(l.map(b => b.id));
      return { ids: l.map(b => b.id), paare: paare.filter(p => ids.has(p.a) && ids.has(p.b)).map(({ a, b, grund, n, m }) => ({ a, b, grund, n, m })) };
    }).sort((x, y) => y.ids.length - x.ids.length || String(x.ids[0]).localeCompare(String(y.ids[0])));
    return { gruppen, anzahl: gruppen.reduce((s, x) => s + x.ids.length, 0) };
  }
  /** Was „Bücher zusammenführen“ täte, ohne etwas zu ändern. ziel: das Buch, das bleibt; quellen: die Bücher, die darin aufgehen; ptsVon(buch, buchtour) → Punkte oder null (für den Streckenvergleich).
      Buchtouren, die im Ziel schon da sind (gleicher Titel und gleiche Länge oder gleiche Strecke), fallen weg; die übrigen bekommen im Ziel neue Kennungen und kommen ans Ende.
      Name, Titelbild und Ordner des Ziels bleiben; hat das Ziel kein Titelbild bzw. keinen Ordner, wird das des ersten Buchs übernommen, das eins hat.
      Gibt { zielId, zielName, quellen: [{ id, name, nTouren, verschoben: [{ von, neu, ord, title, km }], doppelt: [{ von, title, km, mit }] }], neueTouren: [meta], next, nVerschoben, nDoppelt, coverVon, ordner, idMap } zurück. */
  function planeZusammen(ziel, quellen, ptsVon) {
    const herkunft = new Map(), punkte = (b, t) => (herkunft.has(t) ? ptsVon && ptsVon(herkunft.get(t).buch, herkunft.get(t).t) : ptsVon && ptsVon(b, t));
    const touren = ziel.touren.slice(), neueTouren = [], belegt = new Set(ziel.touren.map(t => t.id)), idMap = {};
    let next = Math.max(ziel.next || 0, ...ziel.touren.map(t => (t.ord || 0) + 1), 0);
    const out = { zielId: ziel.id, zielName: ziel.name, quellen: [], neueTouren, next, nVerschoben: 0, nDoppelt: 0, coverVon: null, ordner: null, idMap };
    for (const q of quellen) {
      const qo = { id: q.id, name: q.name, nTouren: q.touren.length, verschoben: [], doppelt: [] }; idMap[q.id] = {};
      for (const bt of q.touren.slice().sort((x, y) => (x.ord || 0) - (y.ord || 0))) {
        const da = touren.find(x => gleicheBuchtour(x, bt, () => punkte(ziel, x), () => ptsVon ? ptsVon(q, bt) : null));
        if (da) { qo.doppelt.push({ von: bt.id, title: bt.title, km: bt.km, mit: da.title }); idMap[q.id][bt.id] = { ord: bt.ord, neu: null, neuOrd: null, mit: da.id }; continue; }
        while (belegt.has('t' + next)) next++;
        const meta = Object.assign({}, bt, { id: 't' + next, ord: next }); next++; belegt.add(meta.id);
        touren.push(meta); neueTouren.push(meta); herkunft.set(meta, { buch: q, t: bt });
        qo.verschoben.push({ von: bt.id, neu: meta.id, ord: meta.ord, title: bt.title, km: bt.km }); idMap[q.id][bt.id] = { ord: bt.ord, neu: meta.id, neuOrd: meta.ord };
      }
      out.nVerschoben += qo.verschoben.length; out.nDoppelt += qo.doppelt.length; out.quellen.push(qo);
      if (!out.coverVon && !ziel.cover && q.cover) out.coverVon = q.id;
      if (!out.ordner && !ziel.ordner && typeof q.ordner === 'string' && q.ordner) out.ordner = q.ordner;
    }
    out.next = next;
    return out;
  }
  /** Der Zwischenspeicher des Abgleichs „gewandert“ (kv guideMatch) nach dem Zusammenführen: die Ergebnisse der verschobenen Buchtouren wandern mit (neue Stelle im Ziel), die der gelöschten Bücher entfallen.
      Dadurch bleibt „gewandert“ stehen, ohne neu zu rechnen. Gibt den Zwischenspeicher zurück (verändert). */
  function uebertrageCache(cache, plan) {
    const c = Fu.sauber(cache);
    for (const tid of Object.keys(c.t)) {
      const e = c.t[tid]; if (!e || !e.b) continue;
      for (const qid of Object.keys(plan.idMap)) {
        const s = e.b[qid]; if (typeof s !== 'string') continue;
        for (const k of Object.keys(plan.idMap[qid])) { const m = plan.idMap[qid][k]; if (m.neu == null) continue; const z = s[m.ord]; if (z === '1' || z === '0' || z === 'k') Fu.setze(c, tid, e.s, plan.zielId, m.neuOrd, z); }
        delete e.b[qid];
      }
    }
    return c;
  }
  /** „3 neue Buchtouren, 35 doppelte entfallen“ – Kurztext für Vorschau und Meldung. */
  function zusammenText(plan) {
    const t = [];
    t.push(plan.nVerschoben === 0 ? 'keine neue Buchtour' : plan.nVerschoben === 1 ? '1 neue Buchtour' : plan.nVerschoben + ' neue Buchtouren');
    if (plan.nDoppelt) t.push(plan.nDoppelt === 1 ? '1 doppelte entfällt' : plan.nDoppelt + ' doppelte entfallen');
    return t.join(', ');
  }

  const api = { FORMAT, VERSION, COVER_MAX, exportiere, dateiname, lies, plane, metaVon, zusammenfassung, gleicheTour,
    normT, kmNah, gleicheStrecke, gleicheBuchtour, ueberdeckung, vonText, buchtourenText, buecherText, doppelteAus, scheintDoppelt, doppelte, planeZusammen, uebertrageCache, zusammenText, SICHER, UNSICHER, KM_ABS, KM_REL, R_STRECKE, ANT_STRECKE };
  if (node) module.exports = api; else root.FuehrerDatei = api;
})(typeof window !== 'undefined' ? window : globalThis);
