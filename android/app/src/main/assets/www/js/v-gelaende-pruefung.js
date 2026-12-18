/* Gelände-Prüfung (aus Meine Touren 3.120.2): gerade Linien (Stufe oder Spitze) und dünne Gräben/Rippen im Höhenfeld erkennen und beseitigen.
   Eigenständig: kein DOM, kein Netz; unter Node und im Browser nutzbar. Eingabe ist ein Höhenfeld h (Float32Array, Zeile für Zeile, W × H Pixel, Meter; ungültige Werte vorher auffüllen).
     linien(h, W, H, opt) → {liste, korrigiert}: gerade Linien (Pixelspalte/-zeile) mit Stufe oder Spitze über mindestens 128 Pixel finden und beseitigen (opt.korrigieren !== false).
     duenne(h, W, H, opt) → dünne Läufe (1 bis 3 Pixel) mit Sprung über 15 m durch die Verbindung ihrer Ränder ersetzen.
   Diagnose-Bericht und Knöpfe aus Meine Touren gibt es hier bewusst nicht. */
(function (root) {
  const BLOCK = 64, // Länge eines Messblocks entlang der Linie (Pixel); 256er-Kachelgrenzen fallen auf Blockgrenzen
    MINLEN = 2, // mindestens so viele aufeinanderfolgende Blöcke (128 Pixel) bzw. die ganze Länge, wenn das Feld kürzer ist
    FAKTOR = 8, // Schwelle: Vielfaches der robusten Streuung aller Blockmediane
    MINSTUFE = 1.0, // m: darunter nie eine Linie
    MAXLISTE = 24;

  const median = a => {
    if (!a.length) return NaN;
    const s = Float32Array.from(a).sort();
    return s[s.length >> 1];
  };

  /** Messwert an Position p der Achse, Zeile/Spalte t: Stufe (Sprung zwischen p-1 und p ohne den Hangverlauf) oder Spitze (p gegen den Mittelwert der Nachbarn). */
  function messen(h, A, B, p, t, art) {
    const o = p * A + t * B;
    if (art === 1) {
      // Spitze (Rippe oder Graben von einem Pixel Breite): Anstieg und Abstieg gleich groß und entgegengesetzt; eine Stufe hat nur einen Anstieg und zählt hier nicht
      const d1 = h[o] - h[o - A],
        d2 = h[o + A] - h[o];
      const a1 = Math.abs(d1),
        a2 = Math.abs(d2);
      if (d1 * d2 >= 0 || Math.min(a1, a2) < 0.5 * Math.max(a1, a2)) return 0; // Stufe am Hang (zweiter Schritt nur der Hang) oder ungleiche Flanken: keine Spitze
      return d1 > 0 ? Math.min(a1, a2) : -Math.min(a1, a2);
    }
    return h[o] - h[o - A] - (h[o - A] - h[o - 2 * A] + (h[o + A] - h[o])) / 2;
  }

  /** Eine Achse und eine Art prüfen. vert = Linien sind Pixelspalten (Sprung in x-Richtung). Gibt die gefundenen Linien zurück und korrigiert sie bei korr. */
  function achse(h, W, H, vert, art, korr, T, ausg) {
    const A = vert ? 1 : W,
      B = vert ? W : 1,
      nA = vert ? W : H,
      nB = vert ? H : W,
      nb = Math.max(1, Math.ceil(nB / BLOCK)),
      lo = art === 1 ? 1 : 2,
      hi = art === 1 ? nA - 2 : nA - 3;
    if (nA < 6 || nB < 16) return 0;
    const med = new Float32Array(nA * nb).fill(NaN);
    const alle = [];
    for (let p = lo; p <= hi; p++)
      for (let k = 0; k < nb; k++) {
        const t0 = k * BLOCK,
          t1 = Math.min(nB, t0 + BLOCK);
        if (t1 - t0 < 8) continue;
        const v = new Float32Array((t1 - t0 + 1) >> 1); // jede zweite Zeile genügt (Linien sind mindestens 128 Pixel lang) und halbiert die Rechenzeit
        for (let t = t0, q = 0; t < t1; t += 2) v[q++] = messen(h, A, B, p, t, art);
        const m = median(v);
        med[p * nb + k] = m;
        alle.push(Math.abs(m));
      }
    if (!alle.length) return 0;
    // robuste Streuung: Median der Beträge (die meisten Blöcke enthalten keine Linie)
    const sigma = Math.max(0.05, 1.4826 * median(alle)),
      thr = Math.max(MINSTUFE, FAKTOR * sigma);
    const cand = [];
    for (let p = lo; p <= hi; p++) {
      let k = 0;
      while (k < nb) {
        const m0 = med[p * nb + k];
        // nur lokale Maxima gelten (eine Stufe wirft einen halb so großen Schatten auf die Nachbarlinien, eine Spitze ebenso)
        const gipfel = k2 => {
          const m = med[p * nb + k2],
            l = p > lo ? Math.abs(med[(p - 1) * nb + k2]) : 0,
            r = p < hi ? Math.abs(med[(p + 1) * nb + k2]) : 0;
          return Math.abs(m) >= l && Math.abs(m) > r;
        };
        if (!(Math.abs(m0) > thr) || !gipfel(k)) {
          k++;
          continue;
        }
        let e = k;
        while (e + 1 < nb) {
          const m = med[p * nb + e + 1];
          if (!(Math.abs(m) > thr) || Math.sign(m) !== Math.sign(m0) || Math.abs(m) < 0.5 * Math.abs(m0) || Math.abs(m) > 2 * Math.abs(m0) || !gipfel(e + 1)) break;
          e++;
        }
        const blocks = e - k + 1;
        if (blocks >= Math.min(MINLEN, nb)) {
          const werte = [];
          for (let q = k; q <= e; q++) werte.push(med[p * nb + q]);
          const s = median(werte);
          cand.push({a: vert ? "x" : "y", art: art === 1 ? "spitze" : "stufe", p, s: Math.round(s * 10) / 10, von: k * BLOCK, bis: Math.min(nB, (e + 1) * BLOCK), kachelgrenze: p % T === 0, k, e});
        }
        k = e + 1;
      }
    }
    // Graben/Damm: zwei gegenläufige Stufen gleicher Größe dicht beieinander über denselben Bereich sind ein echtes Merkmal (Kanal, Bahndamm), kein Quellenwechsel
    const echt = new Set();
    for (const c of cand)
      if (c.art === "stufe")
        for (const d of cand)
          if (d !== c && d.art === "stufe" && d.p > c.p && d.p - c.p <= 24 && Math.sign(d.s) !== Math.sign(c.s) && Math.abs(d.s) > 0.6 * Math.abs(c.s) && Math.abs(d.s) < 1.67 * Math.abs(c.s) && d.von < c.bis && c.von < d.bis) {
            echt.add(c);
            echt.add(d);
          }
    let n = 0;
    for (const c of cand) {
      if (echt.has(c)) continue;
      n++;
      ausg.push({a: c.a, art: c.art, p: c.p, s: c.s, von: c.von, bis: c.bis, kachelgrenze: c.kachelgrenze});
      if (korr) korrigieren(h, A, B, c.p, c.k, c.e, med, nb, nB, art, nA);
    }
    return n;
  }

  /** Linie p in den Blöcken k..e beseitigen: Wert je Position t aus den Blockmedianen (linear zwischen den Blockmitten) */
  function korrigieren(h, A, B, p, k, e, med, nb, nB, art, nA) {
    const mitte = q => q * BLOCK + Math.min(BLOCK, nB - q * BLOCK) / 2,
      wert = t => {
        const q = Math.max(k, Math.min(e, Math.floor(t / BLOCK)));
        let q0 = t < mitte(q) ? q - 1 : q,
          q1 = q0 + 1;
        if (q0 < k) return med[p * nb + k];
        if (q1 > e) return med[p * nb + e];
        const u = (t - mitte(q0)) / (mitte(q1) - mitte(q0));
        return med[p * nb + q0] * (1 - u) + med[p * nb + q1] * u;
      },
      t0 = k * BLOCK,
      t1 = Math.min(nB, (e + 1) * BLOCK);
    if (art === 1) {
      for (let t = t0; t < t1; t++) h[p * A + t * B] -= wert(t);
      return;
    }
    // Stufe: beiderseits der Linie abbauen, über so viele Pixel, dass auf ebener Fläche (Wasser) nur eine sanfte Neigung bleibt
    for (let t = t0; t < t1; t++) {
      const s = wert(t),
        R = Math.max(12, Math.min(48, Math.round(12 + Math.abs(s)))),
        o = p * A + t * B;
      for (let d = 0; d < R; d++) {
        const w = 0.5 * (1 + Math.cos((Math.PI * d) / R)) * (s / 2);
        if (p - 1 - d >= 0) h[o - (d + 1) * A] += w;
        if (p + d < nA) h[o + d * A] -= w;
      }
    }
  }

  const GsDemDiag = {
    linien(h, W, H, opt) {
      opt = opt || {};
      const T = opt.T || 256,
        korr = opt.korrigieren !== false,
        liste = [];
      let k = 0;
      // erst Spitzen (Rippen/Gräben von einem Pixel Breite), dann Stufen, jeweils Spalten und Zeilen
      for (const art of [1, 0])
        for (const vert of [true, false]) k += achse(h, W, H, vert, art, korr, T, liste);
      liste.sort((a, b) => Math.abs(b.s) * (b.bis - b.von) - Math.abs(a.s) * (a.bis - a.von));
      return {liste: liste.slice(0, MAXLISTE), anzahl: k, korrigiert: korr ? k : 0};
    },
    /** 3.120.2 Dünne Gräben und Rippen (bis 3 Pixel breit, in Zeilen- oder Spaltenrichtung, beliebig lang, auch an Kachelkanten): ein Lauf von w Pixeln, der beiderseits der Läufe-Enden (Pixel davor und danach)
        um mehr als die Schwelle von der Verbindungsgeraden zwischen diesen beiden Pixeln abweicht (alle mit demselben Vorzeichen), wird durch diese Gerade ersetzt. Stufen (Pixel davor und danach verschieden hoch)
        und breitere Wände/Schluchten (ab 4 Pixel) bleiben. Schwelle: mindestens 15 m und das Achtfache der robusten Streuung der zweiten Differenzen. Gibt {n, breite: {1, 2, 3}, schwelle} zurück. */
    duenne(h, W, H, opt) {
      opt = opt || {};
      const korr = opt.korrigieren !== false;
      const sd = [];
      for (let y = 1; y < H - 1; y += 3) for (let x = 1; x < W - 1; x += 3) sd.push(Math.abs(h[y * W + x - 1] - 2 * h[y * W + x] + h[y * W + x + 1]));
      const schwelle = Math.max(opt.schwelle || 15, 8 * 1.4826 * (median(sd) || 0)),
        aus = {n: 0, breite: {1: 0, 2: 0, 3: 0}, schwelle: Math.round(schwelle * 10) / 10, beispiele: []};
      const durch = (vert) => {
        const A = vert ? 1 : W, // Schritt quer zur Linie
          nA = vert ? W : H,
          B = vert ? W : 1, // Schritt entlang der Linie
          nB = vert ? H : W;
        for (let t = 0; t < nB; t++)
          for (let p = 1; p < nA - 1; p++) {
            const o = t * B + p * A;
            for (let w = 1; w <= 3; w++) {
              if (p + w >= nA) break;
              const ha = h[o - A],
                hb = h[o + w * A];
              let ok = true,
                vz = 0,
                emin = 1e9;
              for (let k = 0; k < w && ok; k++) {
                const e = h[o + k * A] - (ha + ((hb - ha) * (k + 1)) / (w + 1));
                if (!(Math.abs(e) > schwelle) || (vz && Math.sign(e) !== vz)) ok = false;
                vz = Math.sign(e);
                emin = Math.min(emin, Math.abs(e));
              }
              if (ok && !(Math.abs(hb - ha) < 0.5 * emin)) ok = false; // die beiden Randpixel müssen zueinander passen (sonst ist es eine Stufe oder der Rand einer breiteren Struktur)
              if (!ok) continue;
              aus.n++;
              aus.breite[w]++;
              if (aus.beispiele.length < 3) {
                const px = vert ? p : t,
                  py = vert ? t : p;
                aus.beispiele.push({achse: vert ? "Spalte" : "Zeile", x: px, y: py, w, abw: Math.round(h[o] - (ha + (hb - ha) / (w + 1))), rand: Math.round(hb - ha)});
              }
              if (korr) for (let k = 0; k < w; k++) h[o + k * A] = ha + ((hb - ha) * (k + 1)) / (w + 1);
              p += w; // hinter dem Lauf weitersuchen
              break;
            }
          }
      };
      durch(true);
      durch(false);
      return aus;
    },
  };
  root.GsDemDiag = GsDemDiag;
})(typeof window !== "undefined" ? window : globalThis);
