'use strict';
/* Rechenlogik ohne Oberfläche (2.29.0): „Wie oft habe ich diese Strecke schon gemacht?“ – alle gemachten Touren in Gruppen „gleiche Strecke“ einteilen,
   EINMAL für den ganzen Bestand (nicht je Tour). Baut auf calc-schongelaufen.js auf (Abtasten, Raster, Abstandsfrage), entscheidet aber SYMMETRISCH.
   Zwei Touren A und B gehören zur selben Strecke, wenn ALLE Bedingungen zutreffen (Schwellen in SCHWELLE):
     – Vorfilter nur aus den Tourdaten (ohne die Strecke zu laden): Länge höchstens 1,25-mal so lang wie die andere (+ 300 m) und die vier Kanten der Umgrenzungen
       liegen höchstens 300 m (+ 5 % der größeren Ausdehnung, höchstens 3 km) auseinander. Ein Teilstück oder eine längere Tour fällt hier schon heraus;
     – Deckung in BEIDE Richtungen: mindestens 90 % der Stützpunkte (alle 25 m) von A liegen höchstens 40 m von B UND mindestens 90 % von B höchstens 40 m von A,
       und (seit 2.44.2) Start und Ziel der KÜRZEREN Tour liegen höchstens 150 m von der längeren Tour (vorher: Start und Ziel jeder Tour höchstens 150 m von der anderen – eine Anfahrt oder Abkürzung
       von 200 bis 400 m an einem Ende machte aus derselben Strecke zwei). Wie weit Start und Ziel der längeren Tour von denen der kürzeren entfernt sind, ist ausdrücklich nicht gefordert; bei gleicher Länge
       gilt die Prüfung für beide. Die Bedingung ist in A und B vertauschbar: A deckt B ⇔ B deckt A, also kommt nie eine einseitige Gruppe heraus;
     – die Richtung spielt keine Rolle (Gegenrichtung ist dieselbe Strecke).
   Gruppen entstehen durch Zusammenfassen (Union-Find): wer mit einer Tour der Gruppe verbunden ist, gehört dazu (Reihenfolge der Touren ist ohne Einfluss).
   „Lauf“ = ein Mal gemacht: Touren derselben Gruppe, deren Zeiten sich überlappen oder die höchstens 5 Minuten nacheinander beginnen, sind dieselbe Aufzeichnung (z. B. zweimal importiert)
   und zählen einmal; zwei getrennte Aufzeichnungen am selben Tag zählen zwei Mal.
   2.44.2: Touren ohne Zeitstempel zählen, wenn sie ein gesetztes Datum haben (z. B. aus Meine Touren: Datum vom Server); dann gilt als eine Aufzeichnung nur, wenn BEIDE Zeiten haben (Überlappung / 5 Minuten);
   zeitlose Touren derselben Strecke am selben Kalendertag zählen als EIN Lauf (Schutz vor Doppelimport).
   Nur gemachte Touren zählen (nicht geplant, nicht ausgeblendet, mit Datum und mindestens 500 m Strecke).
   Rechenaufwand: Strecken werden nur für Touren geladen, die im Vorfilter einen Partner haben, und nur ein Mal je Tour (Stützpunkte werden im Speicher gehalten);
   die Rechnung gibt alle ~10 ms die Bedienung frei (`pause`) und ist abbrechbar. Wächst der Bestand nur (neue Touren), werden nur Paare mit neuen Touren geprüft
   (`opts.vorher`); fällt eine Tour weg oder ändert sich, wird neu gerechnet. Kennung des Bestands: `signatur`.
   Läuft im Browser (globales `Strecken`) und in Node. Kein DOM. Wortlaut nach Leitfaden: „3-mal gemacht“, „Mehrfach gelaufen“, „Lieblingsstrecken“. */
(function (root) {
  const SG = (typeof module !== 'undefined' && module.exports) ? require('./calc-schongelaufen.js') : root.SchonGelaufen;
  const SCHWELLE = { abstand: SG.SCHWELLE.abstand, endAbstand: SG.SCHWELLE.endAbstand, gegenseitig: 0.9, langFaktor: 1.25, langPlus: 300, minLaenge: 500, bboxTol: 300, bboxAnteil: 0.05, bboxMax: 3000,
    zelle: 0.1, schritt: 25, maxPunkte: 800, selbeAufnahme: 5 * 60000, top: 10, scheibe: 10, lruRaster: 300 };
  const M = 111195, ABBRUCH = { abbruch: true };
  const jetzt = () => (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now());
  const pause = () => new Promise(r => {
    if (typeof setImmediate === 'function') return setImmediate(r);
    if (typeof MessageChannel !== 'undefined') { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); r(); }; c.port2.postMessage(0); return; }
    setTimeout(r, 0);
  });

  /** Hat die Tour ein verlässliches Datum? Gültiger Start (Zahl > 0), und der Start ist nicht nur der Zeitpunkt des Anlegens: Ohne Zeitstempel in der Datei setzt Tours.add den Start auf „jetzt“
      (dann liegen Start und `created` wenige Millisekunden auseinander) – das ist kein Datum der Tour. Aus Meine Touren kommt das Datum vom Server (Start liegt weit vor `created`). */
  const datumGesetzt = t => !!t && typeof t.start === 'number' && isFinite(t.start) && t.start > 0 && !(t.timed === false && typeof t.created === 'number' && Math.abs(t.start - t.created) <= 5000);
  /** Zählt als gemachte Tour für Strecken: nicht geplant, nicht ausgeblendet, Umgrenzung, mindestens 500 m lang und ein Datum; Touren ohne Zeitstempel (timed false) zählen seit 2.44.2 mit,
      wenn das Datum verlässlich ist. (SchonGelaufen.zaehlt bleibt bei „mit Zeitstempel“.) */
  const zaehlt = t => !!t && t.status !== 'planned' && !t.hidden && datumGesetzt(t) && Array.isArray(t.bbox) && t.bbox.length === 4 && t.dist >= SCHWELLE.minLaenge;
  const hash = s => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0; return h; };
  /** Kennung einer Tour: ändert sich, wenn sich Länge, Start oder Umgrenzung ändern. */
  const fp = t => [t.id, Math.round(t.dist || 0), t.start, (t.bbox || []).map(x => Math.round(x * 1e4)).join(',')].join('|');
  /** Kennung des Bestands (unabhängig von der Reihenfolge): ändert sich, wenn Touren dazukommen, wegfallen oder anders werden. */
  function signatur(tours) {
    let n = 0, a = 0, b = 0;
    for (const t of tours || []) if (zaehlt(t)) { n++; const h = hash(fp(t)); a = (a + h) >>> 0; b = (b ^ h) >>> 0; }
    return n + ':' + a.toString(36) + ':' + b.toString(36);
  }

  /** Vorfilter nur aus den Tourdaten: ähnlich lang und fast gleiche Umgrenzung. Symmetrisch in a und b. */
  function vorpruefung(a, b) {
    const hi = Math.max(a.dist, b.dist), lo = Math.min(a.dist, b.dist);
    if (hi > SCHWELLE.langFaktor * lo + SCHWELLE.langPlus) return false;
    const ba = a.bbox, bb = b.bbox, cos = Math.max(0.2, Math.cos(((ba[0] + ba[2] + bb[0] + bb[2]) / 4) * Math.PI / 180));
    const ausd = Math.max((ba[2] - ba[0]) * M, (ba[3] - ba[1]) * M * cos, (bb[2] - bb[0]) * M, (bb[3] - bb[1]) * M * cos);
    const tol = Math.min(SCHWELLE.bboxMax, SCHWELLE.bboxTol + SCHWELLE.bboxAnteil * ausd), tl = tol / M, tn = tol / (M * cos);
    return Math.abs(ba[0] - bb[0]) <= tl && Math.abs(ba[2] - bb[2]) <= tl && Math.abs(ba[1] - bb[1]) <= tn && Math.abs(ba[3] - bb[3]) <= tn;
  }
  /** Stützpunkte einer Strecke als Float64Array [lat, lon, lat, lon …] (alle 25 m, höchstens 800). */
  function stuetz(pts) {
    const p = SG.abtasten(pts, SCHWELLE.schritt, SCHWELLE.maxPunkte), o = new Float64Array(p.length * 2);
    for (let i = 0; i < p.length; i++) { o[2 * i] = p[i].lat; o[2 * i + 1] = p[i].lon; }
    return o;
  }
  /** Raster für Abstandsfragen aus den Stützpunkten (SchonGelaufen.vorbereiten, Tour wird alle 15 m verdichtet). */
  function raster(s) {
    const pts = new Array(s.length / 2);
    for (let i = 0; i < pts.length; i++) pts[i] = { lat: s[2 * i], lon: s[2 * i + 1] };
    return SG.vorbereiten(pts);
  }
  /** Länge der Strecke aus den Stützpunkten in m. */
  function laengeS(s) {
    const n = s.length / 2; if (n < 2) return 0;
    const k = Math.cos(s[0] * Math.PI / 180) * M; let l = 0;
    for (let i = 1; i < n; i++) l += Math.hypot((s[2 * i + 1] - s[2 * i - 1]) * k, (s[2 * i] - s[2 * i - 2]) * M);
    return l;
  }
  /** Deckt die Tour mit diesem Raster mindestens `min` der Stützpunkte `s` (höchstens 40 m) und – wenn `mitEnde` (Standard) – liegen Start und Ziel von `s` höchstens 150 m daneben? Bricht früh ab. */
  function deckt(s, v, min, mitEnde) {
    const n = s.length / 2;
    if (n < 2 || !v || !v.n) return false;
    if (mitEnde !== false && (!SG.nah(v, s[0], s[1], SCHWELLE.endAbstand) || !SG.nah(v, s[2 * n - 2], s[2 * n - 1], SCHWELLE.endAbstand))) return false;
    const erlaubt = n - Math.ceil(min * n - 1e-9);
    let fehl = 0;
    for (let i = 0; i < n; i++) if (!SG.nah(v, s[2 * i], s[2 * i + 1], SCHWELLE.abstand) && ++fehl > erlaubt) return false;
    return true;
  }
  /** Gleiche Strecke? Beide Richtungen der Deckung (vertauschbar). sa, sb: Stützpunkte; ra, rb: Funktionen, die das Raster liefern.
      2.44.2: Start und Ziel werden nur für die kürzere Tour gegen die längere geprüft (bei gleicher Länge für beide); die Deckung (90 % / 40 m) gilt weiter beidseitig. */
  function gleich(sa, ra, sb, rb) {
    const la = laengeS(sa), lb = laengeS(sb);
    return deckt(sa, rb(), SCHWELLE.gegenseitig, la <= lb) && deckt(sb, ra(), SCHWELLE.gegenseitig, lb <= la);
  }

  /** Berechnet die Gruppen „gleiche Strecke“ für den ganzen Bestand.
      tours: alle Touren; laden(tour) → Punkte (auch asynchron); opts: vorher { fps, gruppen } (für den inkrementellen Weg), abbruch() → true bricht ab (Ergebnis null),
      fortschritt(i, n), scheibe (ms bis zur Pause, Standard 10).
      Ergebnis: { sig, fps, gruppen: [[id, …], …] (nur Gruppen mit mindestens 2 Touren), inkrementell, paare, geladen, ms, laengsteScheibe }. */
  async function berechne(tours, laden, opts) {
    opts = opts || {};
    const t0 = jetzt(), budget = opts.scheibe || SCHWELLE.scheibe;
    let last = t0, laengste = 0;
    const tick = async () => {
      const d = jetzt() - last;
      if (d >= budget) { if (d > laengste) laengste = d; await pause(); last = jetzt(); }
      if (opts.abbruch && opts.abbruch()) throw ABBRUCH;
    };
    try {
      const L = (tours || []).filter(t => zaehlt(t)), N = L.length, fps = {};
      for (const t of L) fps[t.id] = fp(t);
      const vor = opts.vorher, ink = !!(vor && vor.fps && vor.gruppen && Object.keys(vor.fps).every(id => fps[id] === vor.fps[id]));
      const idx = new Map(); L.forEach((t, i) => idx.set(t.id, i));
      const eltern = new Int32Array(N).map((_, i) => i);
      const wurzel = i => { while (eltern[i] !== i) { eltern[i] = eltern[eltern[i]]; i = eltern[i]; } return i; };
      const vereine = (a, b) => { a = wurzel(a); b = wurzel(b); if (a !== b) eltern[Math.max(a, b)] = Math.min(a, b); };
      const istNeu = new Uint8Array(N);
      if (ink) {
        for (const g of vor.gruppen) for (let k = 1; k < g.length; k++) if (idx.has(g[0]) && idx.has(g[k])) vereine(idx.get(g[0]), idx.get(g[k]));
        L.forEach((t, i) => { if (!(t.id in vor.fps)) istNeu[i] = 1; });
      } else istNeu.fill(1);
      // 1. Kandidatenpaare aus den Tourdaten (Raster über die Umgrenzungsmitte)
      const zk = (x, y) => (x + 20000) * 40000 + (y + 20000), zelle = new Map();
      const mitte = t => [Math.floor((t.bbox[0] + t.bbox[2]) / 2 / SCHWELLE.zelle), Math.floor((t.bbox[1] + t.bbox[3]) / 2 / SCHWELLE.zelle)];
      L.forEach((t, i) => { const [x, y] = mitte(t), k = zk(x, y); let l = zelle.get(k); if (!l) zelle.set(k, l = []); l.push(i); });
      const proJ = new Map(); let paare = 0;
      for (let i = 0; i < N; i++) {
        if (!istNeu[i]) continue;
        const [x, y] = mitte(L[i]);
        for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
          const l = zelle.get(zk(x + a, y + b)); if (!l) continue;
          for (const j of l) {
            if (j === i || (istNeu[j] && j < i)) continue;      // ein Paar nur einmal
            if (!vorpruefung(L[i], L[j])) continue;
            let q = proJ.get(j); if (!q) proJ.set(j, q = []); q.push(i); paare++;
          }
        }
        await tick();
      }
      // 2. Stützpunkte nur der Touren mit Partner, je Tour einmal laden
      const brauche = new Set(); for (const [j, q] of proJ) { brauche.add(j); for (const i of q) brauche.add(i); }
      const sp = new Map(), offen = []; let geladen = 0, fertig = 0;
      for (const i of brauche) {
        let s = null;
        try { s = stuetz(await laden(L[i]) || []); } catch (e) { s = null; offen.push(L[i].id); }      // 2.44.1: ein Ladefehler (nicht: keine Punkte) wird gemerkt und später noch einmal versucht
        last = jetzt(); geladen++;
        if (s && s.length >= 4) sp.set(i, s);
        if (opts.fortschritt && (++fertig % 25 === 0)) opts.fortschritt(fertig, brauche.size);
        await tick();
      }
      // 3. Paare prüfen; Raster nur kurz im Speicher (letzte 300)
      const lru = new Map();
      const rasterVon = i => { let v = lru.get(i); if (v) { lru.delete(i); lru.set(i, v); return v; } v = raster(sp.get(i)); lru.set(i, v); while (lru.size > SCHWELLE.lruRaster) lru.delete(lru.keys().next().value); return v; };
      let geprueft = 0;
      for (const [j, q] of [...proJ.entries()].sort((a, b) => a[0] - b[0])) {
        if (!sp.has(j)) continue;
        for (const i of q) {
          if (!sp.has(i) || wurzel(i) === wurzel(j)) continue;
          geprueft++;
          if (gleich(sp.get(i), () => rasterVon(i), sp.get(j), () => rasterVon(j))) vereine(i, j);
          await tick();
        }
      }
      const gr = new Map();
      for (let i = 0; i < N; i++) { const w = wurzel(i); let l = gr.get(w); if (!l) gr.set(w, l = []); l.push(L[i].id); }
      const gruppen = [...gr.values()].filter(g => g.length >= 2);
      for (const id of offen) delete fps[id];      // gilt als noch nicht gerechnet: beim nächsten (inkrementellen) Lauf wieder wie eine neue Tour behandelt
      return { sig: signatur(L), fps, gruppen, offen, inkrementell: ink, paare, geprueft, geladen, ms: Math.round(jetzt() - t0), laengsteScheibe: Math.round(laengste) };
    } catch (e) { if (e === ABBRUCH) return null; throw e; }
  }

  /* ---------- Auswerten: aus Gruppen (Kennungen) und den aktuellen Touren die Anzeige-Daten ---------- */
  const endeVon = t => (t.end > t.start ? t.end : t.start);
  const zeitlos = t => t.timed === false;
  const tagVon = ms => { const d = new Date(ms); return d.getFullYear() * 10000 + d.getMonth() * 100 + d.getDate(); };
  /** Aus den Touren einer Gruppe die „Läufe“: Touren derselben Aufzeichnung (Zeiten überlappen oder Start höchstens 5 Minuten später) zählen einmal – das gilt nur, wenn BEIDE Touren Zeiten haben.
      2.44.2: Touren ohne Zeitstempel haben keine echte Dauer; sie zählen mit einer Tour derselben Strecke am selben Kalendertag (mit oder ohne Zeiten) als ein Lauf (Schutz vor Doppelimport). */
  function laeufe(members) {
    const s = members.slice().sort((a, b) => a.start - b.start || (a.id < b.id ? -1 : 1)), runs = [];
    for (const t of s) {
      if (zeitlos(t)) continue;
      const r = runs[runs.length - 1];
      if (r && (t.start < r.ende || t.start - r.start <= SCHWELLE.selbeAufnahme)) { r.mitglieder.push(t); r.ende = Math.max(r.ende, endeVon(t)); }
      else runs.push({ start: t.start, ende: endeVon(t), mitglieder: [t] });
    }
    for (const t of s) {
      if (!zeitlos(t)) continue;
      const tag = tagVon(t.start), r = runs.find(x => tagVon(x.start) === tag);
      if (r) r.mitglieder.push(t); else runs.push({ start: t.start, ende: t.start, mitglieder: [t] });
    }
    runs.sort((a, b) => a.start - b.start);
    for (const r of runs) {
      r.tour = r.mitglieder.slice().sort((a, b) => (zeitlos(a) ? 1 : 0) - (zeitlos(b) ? 1 : 0) || (b.dist || 0) - (a.dist || 0) || (a.id < b.id ? -1 : 1))[0];      // die vollständigste Aufzeichnung steht für den Lauf (mit Zeiten vor ohne)
      r.ids = r.mitglieder.map(t => t.id);
    }
    return runs.reverse();      // neueste zuerst
  }
  /** Gruppen für die Anzeige. gruppenIds: [[id, …]]; tours: die Touren, die zählen sollen (z. B. eines Jahres; nicht gemachte, ausgeblendete werden ignoriert).
      Ergebnis: { gruppen: [{ n, runs, tour (neueste), name, dist (Summe der Läufe), erste, letzte, schnellste, langsamste, einSport }] nach n absteigend, byTour: Map Tour-Kennung → Gruppe }.
      Nur Gruppen mit mindestens 2 Läufen. */
  function auswerten(gruppenIds, tours) {
    const byId = new Map(); for (const t of tours || []) if (zaehlt(t)) byId.set(t.id, t);
    const out = [], byTour = new Map();
    for (const ids of gruppenIds || []) {
      const mem = ids.map(id => byId.get(id)).filter(Boolean);
      if (mem.length < 2) continue;
      const runs = laeufe(mem);
      if (runs.length < 2) continue;
      const reps = runs.map(r => r.tour), neu = reps[0], sport = reps.every(t => t.sport === neu.sport);
      const mitDauer = reps.filter(t => t.dur > 0);
      const g = { n: runs.length, runs, tour: neu, name: neu.name || '', dist: reps.reduce((a, t) => a + (t.dist || 0), 0), erste: runs[runs.length - 1].start, letzte: runs[0].start, einSport: sport,
        schnellste: sport && mitDauer.length >= 2 ? mitDauer.reduce((a, t) => (t.dur < a.dur ? t : a)) : null, langsamste: sport && mitDauer.length >= 2 ? mitDauer.reduce((a, t) => (t.dur > a.dur ? t : a)) : null };
      out.push(g); for (const t of mem) byTour.set(t.id, g);
    }
    out.sort((a, b) => b.n - a.n || b.letzte - a.letzte || (a.tour.id < b.tour.id ? -1 : 1));
    return { gruppen: out, byTour };
  }
  /** Die zehn meistgemachten Strecken (Lieblingsstrecken). */
  const lieblinge = (aus, n) => aus.gruppen.slice(0, n || SCHWELLE.top);

  /* ---------- Wortlaut (Leitfaden: „n-mal gemacht“, „Mehrfach gelaufen“) ---------- */
  const mal = n => n + '-mal';
  const hinweisText = n => 'Diese Strecke hast du ' + mal(n) + ' gemacht';
  const kennzeichen = n => n + '×';
  const kennzeichenTitel = n => mal(n) + ' gemacht';
  /** 2.32.0: Touren dieser Strecke, die nicht in der Liste stehen (Suche, Filter): g = Gruppe aus auswerten, sichtbar = Menge der Kennungen der gerade gefilterten Liste.
      Gezählt werden Läufe wie bei „n-mal gemacht“ (dieselbe Aufzeichnung zweimal zählt einmal); ein Lauf mit einer sichtbaren Tour gilt als sichtbar. Ergebnis: stellvertretende Touren, neueste zuerst. */
  function ausgeblendet(g, sichtbar) {
    if (!g || !g.runs) return [];
    return g.runs.filter(r => !r.ids.some(id => sichtbar.has(id))).map(r => r.tour);
  }
  const zusatz = k => '(' + k + ' weitere nicht in der Liste)';
  const zusatzKurz = k => '+' + k + ' ausgeblendet';
  /** Tooltip und Sprachausgabe: Daten der ausgeblendeten Touren (höchstens 5, dann „und n weitere“), der Name nur, wenn er vom Namen der Zeile `name` abweicht. fmt: Datumsformat. */
  function ausgeblendetTitel(hid, name, fmt) {
    const k = hid.length, fd = fmt || (x => String(x));
    if (!k) return '';
    const l = hid.slice(0, 5).map(t => fd(t.start) + (t.name && t.name !== name ? ' (' + t.name + ')' : '')), rest = k - l.length;
    return (k === 1 ? 'Weitere Tour dieser Strecke, nicht in der Liste: ' : 'Weitere Touren dieser Strecke, nicht in der Liste: ') + l.join('; ') + (rest > 0 ? ' und ' + rest + ' weitere' : '');
  }
  /** Vergleich auf der Tourseite: schnellste/langsamste Dauer der Läufe derselben Sportart wie `tour` (mindestens zwei Läufe mit Dauer), sonst null. */
  function vergleich(g, tour) {
    const r = g.runs.map(x => x.tour).filter(t => t.sport === tour.sport && t.dur > 0);
    if (r.length < 2) return null;
    return { schnellste: r.reduce((a, t) => (t.dur < a.dur ? t : a)), langsamste: r.reduce((a, t) => (t.dur > a.dur ? t : a)), n: r.length };
  }

  /* ---------- 2.44.1: Warum zählt eine Tour NICHT als Wiederholung? ---------- */
  const R = { kandidatLang: 2, kandidatPlus: 500, kandidatRand: 0.01, deckungMind: 0.5, ausschlussMind: 0.7, max: 8, zeigen: 3 };
  const rund = (m, schritt) => Math.max(schritt, Math.round(m / schritt) * schritt);
  /** Kleinster Abstand (m) vom Punkt (la, lo) zu den Stützpunkten s (Float64Array). */
  function naechster(s, la, lo) {
    const k = Math.cos(la * Math.PI / 180) * M; let best = Infinity;
    for (let i = 0; i < s.length; i += 2) { const d = Math.hypot((s[i + 1] - lo) * k, (s[i] - la) * M); if (d < best) best = d; }
    return best;
  }
  /** Gleiche Gegend, ähnliche Länge (großzügiger als der Vorfilter): Umgrenzungen überlappen mit 1 km Rand, Länge höchstens doppelt (+ 500 m). */
  function nahe(a, b) {
    if (!Array.isArray(a.bbox) || !Array.isArray(b.bbox) || !(a.dist > 0) || !(b.dist > 0)) return false;
    const hi = Math.max(a.dist, b.dist), lo = Math.min(a.dist, b.dist);
    if (hi > R.kandidatLang * lo + R.kandidatPlus) return false;
    const r = 1000 / M, rl = r / Math.max(0.2, Math.cos(((a.bbox[0] + a.bbox[2]) / 2) * Math.PI / 180));
    return !(b.bbox[0] - r > a.bbox[2] || b.bbox[2] + r < a.bbox[0] || b.bbox[1] - rl > a.bbox[3] || b.bbox[3] + rl < a.bbox[1]);
  }
  /** Warum die eigene Tour selbst nicht zählt (oder ''), in Alltagssprache. */
  function selbstGrund(t) {
    if (!t || t.status === 'planned') return '';
    if (t.hidden) return 'ausgeblendet';
    if (!datumGesetzt(t)) return 'ohne Zeiten';      // 2.44.2: nur noch, wenn auch kein verlässliches Datum da ist (Touren ohne Zeitstempel mit Datum zählen mit)
    if (!(t.dist >= SCHWELLE.minLaenge)) return 'unter 500 m';
    return '';
  }
  /** Grund, warum die Tour `b` nicht zur Strecke der Tour `a` gerechnet wird – aus der Geometrie (sa, sb: Stützpunkte, ra, rb: Raster) und den Angaben. Liste von Sätzen, wichtigste zuerst; leer, wenn alles passt. */
  function gruende(a, b, sa, sb, ra, rb) {
    const out = [], ca = anteil(sa, rb), cb = anteil(sb, ra), c = Math.min(ca, cb);
    const hi = Math.max(a.dist, b.dist), lo = Math.min(a.dist, b.dist);
    if (hi > SCHWELLE.langFaktor * lo + SCHWELLE.langPlus) out.push('Strecke ' + Math.round(Math.abs(b.dist / a.dist - 1) * 100) + ' % ' + (b.dist > a.dist ? 'länger' : 'kürzer'));
    const n = sa.length / 2, m = sb.length / 2;
    const la = laengeS(sa), lb = laengeS(sb);      // 2.44.2: Start und Ziel der kürzeren Tour gegen die längere (bei gleicher Länge beide)
    const sA = naechster(sb, sa[0], sa[1]), sB = naechster(sa, sb[0], sb[1]), zA = naechster(sb, sa[2 * n - 2], sa[2 * n - 1]), zB = naechster(sa, sb[2 * m - 2], sb[2 * m - 1]);
    const ds = la < lb ? sA : lb < la ? sB : Math.max(sA, sB), dz = la < lb ? zA : lb < la ? zB : Math.max(zA, zB);
    if (ds > SCHWELLE.endAbstand) out.push('Start ' + rund(ds, 50) + ' m entfernt');
    if (dz > SCHWELLE.endAbstand) out.push('Ziel ' + rund(dz, 50) + ' m entfernt');
    if (c < SCHWELLE.gegenseitig) out.push('nur ' + Math.floor(c * 100) + ' % deckungsgleich');
    return { gruende: out, deckung: c };
  }
  /** Anteil der Stützpunkte s, die höchstens 40 m vom Raster v entfernt liegen. */
  function anteil(s, v) {
    const n = s.length / 2; let h = 0;
    for (let i = 0; i < n; i++) if (SG.nah(v, s[2 * i], s[2 * i + 1], SCHWELLE.abstand)) h++;
    return n ? h / n : 0;
  }
  /** Ähnliche Touren, die NICHT zur Strecke der Tour `t` gezählt werden, mit dem Grund. tours: alle Touren (auch ausgeblendete); laden(tour) → Punkte.
      Nur nahe Kandidaten (gleiche Gegend, ähnliche Länge, mindestens halb deckungsgleich; ausgeblendete und zeitlose Touren erst ab 70 %). Höchstens R.max werden geladen.
      Ergebnis: { selbst: Grund oder '', liste: [{ tour, gruende: [..] }] } (neueste zuerst), nur Einträge mit Grund. Ändert nichts an der Entscheidung. */
  async function warum(t, tours, laden) {
    const selbst = selbstGrund(t), out = { selbst, liste: [] };
    if (!t || !Array.isArray(t.bbox)) return out;
    const kand = (tours || []).filter(b => b && b.id !== t.id && b.status !== 'planned' && nahe(t, b))
      .sort((x, y) => Math.abs(Math.log(x.dist / t.dist)) - Math.abs(Math.log(y.dist / t.dist))).slice(0, R.max);
    if (!kand.length) return out;
    let sa = null;
    try { sa = stuetz(await laden(t) || []); } catch (e) { return out; }
    if (sa.length < 4) return out;
    const ra = raster(sa);
    for (const b of kand) {
      let sb = null;
      try { sb = stuetz(await laden(b) || []); } catch (e) { continue; }
      if (sb.length < 4) continue;
      const rb = raster(sb), r = gruende(t, b, sa, sb, ra, rb), eigen = selbstGrund(b);
      let g = r.gruende;
      if (eigen) { if (r.deckung < R.ausschlussMind) continue; g = [eigen].concat(g); }
      else if (r.deckung < R.deckungMind) continue;
      else if (!g.length) {      // passt geometrisch: nur noch dieselbe Aufzeichnung zählt nicht doppelt
        if (selbst) g = []; else if (zeitlos(t) || zeitlos(b)) { if (tagVon(b.start) === tagVon(t.start)) g = ['am selben Tag, zählt als ein Lauf']; }
        else if (b.start < endeVon(t) && t.start < endeVon(b) || Math.abs(b.start - t.start) <= SCHWELLE.selbeAufnahme) g = ['dieselbe Aufzeichnung (Zeiten überlappen)'];
      }
      if (g.length) out.liste.push({ tour: b, gruende: g });
    }
    out.liste.sort((x, y) => (y.tour.start || 0) - (x.tour.start || 0));
    return out;
  }
  /** Kennung der Tour in Meine Touren (mtId oder srcId „mt:…“), sonst ''. */
  const mtIdVon = t => String((t && (t.mtId || (/^mt:/.test(t.srcId || '') ? t.srcId.slice(3) : ''))) || '');
  /** Läufe, die Meine Touren zu dieser Strecke kennt (rep: Antwort von /api/repeats, Schlüssel = Meine-Touren-Nummer), aber im Tagebuch fehlen (weder als Quelle, Zuordnung noch Alias).
      Gibt [{ id, start_ts }] zurück, neueste zuerst; leer ohne Angabe. */
  function nurInMT(rep, t, tours) {
    const id = mtIdVon(t), e = rep && id && rep[id];
    if (!e || !Array.isArray(e.with)) return [];
    const da = new Set();
    for (const x of tours || []) { const k = mtIdVon(x); if (k) da.add(k); for (const a of x.alias || []) if (/^mt:/.test(a)) da.add(String(a).slice(3)); }
    return e.with.filter(w => w && w.id != null && !da.has(String(w.id))).sort((a, b) => (b.start_ts || 0) - (a.start_ts || 0));
  }
  /** Zeile für die Tourseite („Diese Strecke wurde nur einmal gefunden. Ähnliche Touren: …“), fmt: Datumsformat; '' ohne etwas zu sagen. */
  function warumText(w, fmt) {
    const fehlt = (w && w.mt) || [];
    if (!w || (!w.liste.length && !w.selbst && !fehlt.length)) return '';
    const fd = fmt || (x => String(x)), l = w.liste.slice(0, R.zeigen).map(e => fd(e.tour.start) + (e.tour.name ? ' „' + e.tour.name + '“' : '') + ' – zählt nicht: ' + e.gruende.slice(0, 2).join(', ')), rest = w.liste.length - l.length;
    const kopf = w.selbst ? 'Diese Tour zählt nicht mit: ' + w.selbst + '.' : 'Diese Strecke wurde nur einmal gefunden.';
    const mt = fehlt.length ? ' In Meine Touren gibt es dazu ' + (fehlt.length === 1 ? 'noch einen Lauf' : 'noch ' + fehlt.length + ' Läufe') + ', die hier fehlen (' + fehlt.slice(0, 3).map(x => fd(x.start_ts * 1000)).join(', ') + (fehlt.length > 3 ? ' …' : '') + '): Mehr → Touren importieren → Meine Touren.' : '';
    return kopf + (l.length ? ' Ähnliche Touren: ' + l.join('; ') + (rest > 0 ? '; außerdem ' + rest + ' weitere' : '') + '.' : '') + mt;
  }

  const api = { SCHWELLE, zaehlt, datumGesetzt, laengeS, signatur, fp, vorpruefung, stuetz, raster, deckt, gleich, berechne, laeufe, auswerten, lieblinge, hinweisText, kennzeichen, kennzeichenTitel, mal, vergleich, warum, warumText, nurInMT, mtIdVon, selbstGrund, nahe, ausgeblendet, zusatz, zusatzKurz, ausgeblendetTitel };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Strecken = api;
})(typeof window !== 'undefined' ? window : globalThis);
