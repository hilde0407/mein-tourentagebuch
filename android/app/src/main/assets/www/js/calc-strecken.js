'use strict';
/* Rechenlogik ohne Oberfläche (2.29.0): „Wie oft habe ich diese Strecke schon gemacht?“ – alle gemachten Touren in Gruppen „gleiche Strecke“ einteilen,
   EINMAL für den ganzen Bestand (nicht je Tour). Baut auf calc-schongelaufen.js auf (Abtasten, Raster, Abstandsfrage), entscheidet aber SYMMETRISCH.
   Zwei Touren A und B gehören zur selben Strecke, wenn ALLE Bedingungen zutreffen (Schwellen in SCHWELLE):
     – Vorfilter nur aus den Tourdaten (ohne die Strecke zu laden): Länge höchstens 1,25-mal so lang wie die andere (+ 300 m) und die vier Kanten der Umgrenzungen
       liegen höchstens 300 m (+ 5 % der größeren Ausdehnung, höchstens 3 km) auseinander. Ein Teilstück oder eine längere Tour fällt hier schon heraus;
     – Deckung in BEIDE Richtungen: mindestens 90 % der Stützpunkte (alle 25 m) von A liegen höchstens 40 m von B UND mindestens 90 % von B höchstens 40 m von A,
       und Start und Ziel jeder Tour liegen höchstens 150 m von der anderen. Die Bedingung ist in A und B vertauschbar: A deckt B ⇔ B deckt A, also kommt nie eine einseitige Gruppe heraus;
     – die Richtung spielt keine Rolle (Gegenrichtung ist dieselbe Strecke).
   Gruppen entstehen durch Zusammenfassen (Union-Find): wer mit einer Tour der Gruppe verbunden ist, gehört dazu (Reihenfolge der Touren ist ohne Einfluss).
   „Lauf“ = ein Mal gemacht: Touren derselben Gruppe, deren Zeiten sich überlappen oder die höchstens 5 Minuten nacheinander beginnen, sind dieselbe Aufzeichnung (z. B. zweimal importiert)
   und zählen einmal; zwei getrennte Aufzeichnungen am selben Tag zählen zwei Mal.
   Nur gemachte Touren zählen (nicht geplant, nicht ausgeblendet, mit Startzeit und mindestens 500 m Strecke).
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

  /** Zählt als gemachte Tour für Strecken: wie SchonGelaufen.zaehlt und mindestens 500 m lang. */
  const zaehlt = t => SG.zaehlt(t) && t.dist >= SCHWELLE.minLaenge;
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
  /** Deckt die Tour mit diesem Raster mindestens `min` der Stützpunkte `s` (höchstens 40 m) und liegen Start und Ziel höchstens 150 m daneben? Bricht früh ab. */
  function deckt(s, v, min) {
    const n = s.length / 2;
    if (n < 2 || !v || !v.n) return false;
    if (!SG.nah(v, s[0], s[1], SCHWELLE.endAbstand) || !SG.nah(v, s[2 * n - 2], s[2 * n - 1], SCHWELLE.endAbstand)) return false;
    const erlaubt = n - Math.ceil(min * n - 1e-9);
    let fehl = 0;
    for (let i = 0; i < n; i++) if (!SG.nah(v, s[2 * i], s[2 * i + 1], SCHWELLE.abstand) && ++fehl > erlaubt) return false;
    return true;
  }
  /** Gleiche Strecke? Beide Richtungen der Deckung (vertauschbar). sa, sb: Stützpunkte; ra, rb: Funktionen, die das Raster liefern. */
  const gleich = (sa, ra, sb, rb) => deckt(sa, rb(), SCHWELLE.gegenseitig) && deckt(sb, ra(), SCHWELLE.gegenseitig);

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
      const sp = new Map(); let geladen = 0, fertig = 0;
      for (const i of brauche) {
        let s = null;
        try { s = stuetz(await laden(L[i]) || []); } catch (e) { s = null; }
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
      return { sig: signatur(L), fps, gruppen, inkrementell: ink, paare, geprueft, geladen, ms: Math.round(jetzt() - t0), laengsteScheibe: Math.round(laengste) };
    } catch (e) { if (e === ABBRUCH) return null; throw e; }
  }

  /* ---------- Auswerten: aus Gruppen (Kennungen) und den aktuellen Touren die Anzeige-Daten ---------- */
  const endeVon = t => (t.end > t.start ? t.end : t.start);
  /** Aus den Touren einer Gruppe die „Läufe“: Touren derselben Aufzeichnung (Zeiten überlappen oder Start höchstens 5 Minuten später) zählen einmal. */
  function laeufe(members) {
    const s = members.slice().sort((a, b) => a.start - b.start || (a.id < b.id ? -1 : 1)), runs = [];
    for (const t of s) {
      const r = runs[runs.length - 1];
      if (r && (t.start < r.ende || t.start - r.start <= SCHWELLE.selbeAufnahme)) { r.mitglieder.push(t); r.ende = Math.max(r.ende, endeVon(t)); }
      else runs.push({ start: t.start, ende: endeVon(t), mitglieder: [t] });
    }
    for (const r of runs) {
      r.tour = r.mitglieder.slice().sort((a, b) => (b.dist || 0) - (a.dist || 0) || (a.id < b.id ? -1 : 1))[0];      // die vollständigste Aufzeichnung steht für den Lauf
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

  const api = { SCHWELLE, zaehlt, signatur, fp, vorpruefung, stuetz, raster, deckt, gleich, berechne, laeufe, auswerten, lieblinge, hinweisText, kennzeichen, kennzeichenTitel, mal, vergleich, ausgeblendet, zusatz, zusatzKurz, ausgeblendetTitel };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Strecken = api;
})(typeof window !== 'undefined' ? window : globalThis);
