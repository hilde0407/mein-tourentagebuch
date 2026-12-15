'use strict';
/* Ski Alpin (2.57.0): Tagesübersicht als Bild und als Video zum Teilen, reiner Teil – dieselbe Rechnung wie Meine Touren 3.111.0 (dort js/78-ski-export.js).
   Der reine Teil (window.SkiBild, läuft auch unter Node: tests/test_ski.js) rechnet die Aufteilung der Bilder (Hochformat 1080 × 1350, Quadrat 1080 × 1080), die Kamerafahrt des Videos,
   die Farben für hell und dunkel und zeichnet auf eine Leinwand (zeichne, buehne). Der Seitenteil (js/v-ski-export.js) baut den Dialog „Als Bild teilen“: Standbild der 3D-Ansicht
   (WebGL- und Beschriftungsleinwand der Bühne) mit Titel, Datum, Kennzahlen, Zeitverteilung, Legende und Quellenhinweis; Speichern und Teilen über die Android-Hülle (Zwischenspeicher, Speichern-Dialog, Teilen-Menü; im Browser als Download). Das Video (12 bis 15 s, Kamerafahrt von der Gesamtansicht in einen Kreisflug) nimmt MediaRecorder von einer Leinwand auf,
   die die Bühne Bild für Bild abbildet; es gibt den Schalter nur, wenn Browser und Gelände es können (Merkmalserkennung). Keine Zeitabhängigkeit in der Rechnung: die Fahrt ist eine reine Funktion
   des Fortschritts p (0 bis 1). Alle Texte sind deutsch. */
(function (root) {
  "use strict";
  const FORMATE = {
    hoch: {id: "hoch", w: 1080, h: 1350, name: "Hochformat 4:5"},
    quadrat: {id: "quadrat", w: 1080, h: 1080, name: "Quadrat 1:1"},
  };
  /* Kennfarben der Zeit-Rollen (wie style.css, .skiz-…) */
  const ZEITFARBEN = {piste: "#2f7fe0", lift: "#5b6575", warten: "#f08c00", pause: "#8e44ad", aufstieg: "#2e9e4f", sonst: "#9aa1ab"};
  const THEMEN = {
    hell: {bg: "#f6f8f3", karte: "#ffffff", ink: "#0e2a2b", mut: "#5b6f6c", rule: "#c9d3cc", soft: "#dbe3dc", akz: "#f2c230", akzInk: "#241d00"},
    dunkel: {bg: "#0b1718", karte: "#10272a", ink: "#e3ece8", mut: "#8aa5a1", rule: "#25403f", soft: "#183234", akz: "#f2c230", akzInk: "#241d00"},
  };
  const R = (x, y, w, h) => ({x, y, w, h});

  /* Aufteilung: Rechtecke von Kopf, Bühne, Legende, Kennzahlen (Kacheln), Zeitverteilung (Balken, Legende) und Fuß. Alles in Bildpunkten des Formats (1080 breit). */
  function layout(id) {
    const f = FORMATE[id] || FORMATE.hoch,
      m = 48,
      W = f.w - 2 * m;
    let L;
    if (f.id === "quadrat") {
      L = {
        kopf: R(m, 34, W, 100),
        buehne: R(m, 142, W, 410),
        legende: R(m, 560, W, 34),
        zahlen: {x: m, y: 602, w: W, h: 182, sp: 3, ze: 2, kh: 86, gap: 10, wert: 34, label: 20},
        zeitBalken: R(m, 802, W, 22),
        zeitLegende: R(m, 836, W, 120),
        fuss: R(m, 972, W, 70),
        titel: 50,
        sub: 28,
        legZ: 2,
      };
    } else {
      L = {
        kopf: R(m, 44, W, 120),
        buehne: R(m, 176, W, 660),
        legende: R(m, 846, W, 40),
        zahlen: {x: m, y: 904, w: W, h: 190, sp: 3, ze: 2, kh: 88, gap: 14, wert: 44, label: 22},
        zeitBalken: R(m, 1112, W, 26),
        zeitLegende: R(m, 1152, W, 112),
        fuss: R(m, 1282, W, 50),
        titel: 56,
        sub: 30,
        legZ: 2,
      };
    }
    L.format = f;
    L.kacheln = [];
    const z = L.zahlen,
      kw = (z.w - (z.sp - 1) * z.gap) / z.sp;
    for (let i = 0; i < z.sp * z.ze; i++) L.kacheln.push(R(Math.round(z.x + (i % z.sp) * (kw + z.gap)), z.y + Math.floor(i / z.sp) * (z.kh + z.gap), Math.round(kw), z.kh));
    return L;
  }

  /* Rechteck, in das ein Bild von sw × sh ganz hineinpasst (Mitte, ohne Verzerrung) */
  function passe(sw, sh, r) {
    if (!(sw > 0 && sh > 0)) return R(r.x, r.y, r.w, r.h);
    const k = Math.min(r.w / sw, r.h / sh),
      w = sw * k,
      h = sh * k;
    return R(r.x + (r.w - w) / 2, r.y + (r.h - h) / 2, w, h);
  }

  /* Text auf die Breite kürzen (mit …); mess(text) → Breite */
  function kuerze(mess, text, maxW) {
    text = String(text == null ? "" : text);
    if (mess(text) <= maxW) return text;
    let lo = 0,
      hi = text.length;
    while (lo < hi) {
      const m = (lo + hi + 1) >> 1;
      if (mess(text.slice(0, m).trimEnd() + "…") <= maxW) lo = m;
      else hi = m - 1;
    }
    return lo > 0 ? text.slice(0, lo).trimEnd() + "…" : "…";
  }

  /* Kamerafahrt des Videos: Fortschritt p (0 bis 1) und Ausgangsansicht v0 {yaw, pitch, zoom, x, y, z} → Ansicht. Erst fährt die Kamera aus der Gesamtansicht näher heran (bis p = 0,22),
     dann kreist sie einmal um den Tag (Kurs +360° mit weichem Anfang und Ende), zuletzt geht sie zurück in die Ausgangsansicht (ab p = 0,88), damit die Aufnahme zum Anfang passt. */
  const glatt = x => {
    x = Math.max(0, Math.min(1, x));
    return x * x * (3 - 2 * x);
  };
  function kamera(p, v0) {
    p = Math.max(0, Math.min(1, p));
    const nah = glatt(p / 0.22) * (1 - glatt((p - 0.88) / 0.12)),
      kreis = glatt(p);
    return {
      yaw: v0.yaw + 2 * Math.PI * kreis,
      pitch: v0.pitch + 0.09 * Math.sin(Math.PI * p),
      zoom: v0.zoom * (1 + 0.45 * nah),
      x: v0.x,
      y: v0.y,
      z: v0.z,
    };
  }

  /* Videoformat wählen: das erste, das MediaRecorder kann (MP4 mit H.264 zuerst, dann WebM); null = Browser kann es nicht */
  const VIDEO_MIME = ["video/mp4;codecs=avc1.42E01E", "video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"];
  function videoMime(win) {
    try {
      if (!win || !win.MediaRecorder || !win.HTMLCanvasElement || !win.HTMLCanvasElement.prototype.captureStream) return null;
      return VIDEO_MIME.find(x => win.MediaRecorder.isTypeSupported(x)) || null;
    } catch (e) {
      return null;
    }
  }

  const rund = (c, x, y, w, h, r) => {
    c.beginPath();
    if (c.roundRect) c.roundRect(x, y, w, h, r);
    else c.rect(x, y, w, h);
  };

  /* Bühnenbild in das Rechteck der Bühne: verschwommener Hintergrund aus demselben Bild (verkleinern und wieder vergrößern, ohne ctx.filter), davor das Bild ganz sichtbar (keine Verzerrung, nichts abgeschnitten) */
  function buehne(c, r, bild, th, sk) {
    sk = sk || 1;
    const rx = r.x * sk,
      ry = r.y * sk,
      rw = r.w * sk,
      rh = r.h * sk,
      rad = 18 * sk;
    c.save();
    rund(c, rx, ry, rw, rh, rad);
    c.clip();
    c.fillStyle = th.soft;
    c.fillRect(rx, ry, rw, rh);
    if (bild && bild.width > 0 && bild.height > 0) {
      const kl = typeof document !== "undefined" ? document.createElement("canvas") : null;
      if (kl) {
        kl.width = 48;
        kl.height = Math.max(8, Math.round((48 * rh) / rw));
        const k = kl.getContext("2d");
        const cov = Math.max(kl.width / bild.width, kl.height / bild.height);
        k.drawImage(bild, (kl.width - bild.width * cov) / 2, (kl.height - bild.height * cov) / 2, bild.width * cov, bild.height * cov);
        c.imageSmoothingEnabled = true;
        c.imageSmoothingQuality = "high";
        c.globalAlpha = 0.9;
        c.drawImage(kl, rx, ry, rw, rh);
        c.globalAlpha = 0.5; // milchiger Schleier: der verschwommene Rand bleibt ruhig
        c.fillStyle = th.bg;
        c.fillRect(rx, ry, rw, rh);
        c.globalAlpha = 1;
      }
      const q = passe(bild.width, bild.height, R(rx, ry, rw, rh));
      c.drawImage(bild, q.x, q.y, q.w, q.h);
    }
    c.restore();
    c.save();
    rund(c, rx, ry, rw, rh, rad);
    c.lineWidth = 2 * sk;
    c.strokeStyle = th.rule;
    c.stroke();
    c.restore();
  }

  /* Ganzes Bild zeichnen. d = {format, dunkel, titel, untertitel, kennzahlen: [{v, u, l}], zeit: [{k, name, wert, anteil}], legende: [{farbe, text, form}], bildLegende, fussL, fussR, bild (Bühnenbild),
     tr (Übersetzung)}; opt = {ohneBuehne, skala}. Alle sichtbaren Wörter gehen durch d.tr. */
  function zeichne(c, d, opt) {
    opt = opt || {};
    const sk = opt.skala || 1,
      L = layout(d.format),
      th = THEMEN[d.dunkel ? "dunkel" : "hell"],
      tr = d.tr || (x => x),
      FONT = "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";
    c.save();
    c.scale(sk, sk);
    c.fillStyle = th.bg;
    c.fillRect(0, 0, L.format.w, L.format.h);
    // Kopf: gelber Streifen, Titel, Datum
    c.fillStyle = th.akz;
    c.fillRect(L.kopf.x, L.kopf.y - 24, 84, 8);
    c.textBaseline = "alphabetic";
    c.textAlign = "left";
    c.fillStyle = th.ink;
    c.font = `700 ${L.titel}px ${FONT}`;
    c.fillText(kuerze(t => c.measureText(t).width, d.titel, L.kopf.w), L.kopf.x, L.kopf.y + L.titel - 4);
    c.fillStyle = th.mut;
    c.font = `500 ${L.sub}px ${FONT}`;
    c.fillText(kuerze(t => c.measureText(t).width, d.untertitel, L.kopf.w), L.kopf.x, L.kopf.y + L.titel + L.sub + 6);
    // Bühne
    if (!opt.ohneBuehne) buehne(c, L.buehne, d.bild, th, 1);
    // Legende der Färbung (eine Zeile)
    c.font = `500 ${L.format.id === "quadrat" ? 20 : 22}px ${FONT}`;
    c.textBaseline = "middle";
    let lx = L.legende.x;
    const ly = L.legende.y + L.legende.h / 2;
    c.fillStyle = th.mut;
    if (d.bildLegende) {
      const t = tr(d.bildLegende) + ":";
      c.fillText(t, lx, ly);
      lx += c.measureText(t).width + 14;
    }
    for (const e of d.legende || []) {
      const t = e.text;
      const w = 30 + c.measureText(t).width + 18;
      if (lx + w > L.legende.x + L.legende.w + 4) break;
      c.fillStyle = e.farbe;
      if (e.form === "linie") c.fillRect(lx, ly - 3, 24, 6);
      else {
        c.beginPath();
        c.arc(lx + 9, ly, 9, 0, 7);
        c.fill();
      }
      c.fillStyle = th.ink;
      c.fillText(t, lx + 30, ly);
      lx += w;
    }
    // Kennzahlen: Kacheln mit Wert, Einheit und Name
    L.kacheln.forEach((r, i) => {
      const z = (d.kennzahlen || [])[i];
      if (!z) return;
      c.fillStyle = th.karte;
      rund(c, r.x, r.y, r.w, r.h, 14);
      c.fill();
      c.strokeStyle = th.rule;
      c.lineWidth = 2;
      c.stroke();
      c.textBaseline = "alphabetic";
      c.fillStyle = th.ink;
      c.font = `700 ${L.zahlen.wert}px ${FONT}`;
      c.fillText(z.v, r.x + 18, r.y + L.zahlen.wert + 8);
      const vw = c.measureText(z.v).width;
      if (z.u) {
        c.fillStyle = th.mut;
        c.font = `500 ${Math.round(L.zahlen.wert * 0.5)}px ${FONT}`;
        c.fillText(" " + z.u, r.x + 18 + vw, r.y + L.zahlen.wert + 8);
      }
      c.fillStyle = th.mut;
      c.font = `500 ${L.zahlen.label}px ${FONT}`;
      c.fillText(kuerze(t => c.measureText(t).width, tr(z.l), r.w - 30), r.x + 18, r.y + r.h - 12);
    });
    // Zeitverteilung: Balken und Legende (zwei Zeilen)
    const zb = L.zeitBalken,
      sum = (d.zeit || []).reduce((q, e) => q + e.wert, 0) || 1;
    c.save();
    rund(c, zb.x, zb.y, zb.w, zb.h, zb.h / 2);
    c.clip();
    c.fillStyle = th.soft;
    c.fillRect(zb.x, zb.y, zb.w, zb.h);
    let bx = zb.x;
    for (const e of d.zeit || []) {
      const w = (e.wert / sum) * zb.w;
      c.fillStyle = ZEITFARBEN[e.k] || th.mut;
      c.fillRect(bx, zb.y, Math.max(0, w - 2), zb.h);
      bx += w;
    }
    c.restore();
    const zl = L.zeitLegende,
      sp = 3,
      zw = zl.w / sp,
      fz = L.format.id === "quadrat" ? 20 : 22,
      zh = zl.h / L.legZ;
    c.textBaseline = "alphabetic";
    (d.zeit || []).forEach((e, i) => {
      if (i >= sp * L.legZ) return;
      const x = zl.x + (i % sp) * zw,
        y = zl.y + Math.floor(i / sp) * zh;
      c.fillStyle = ZEITFARBEN[e.k] || th.mut;
      c.fillRect(x, y + 6, 16, 16);
      c.fillStyle = th.ink;
      c.font = `600 ${fz}px ${FONT}`;
      c.fillText(kuerze(t => c.measureText(t).width, tr(e.name), zw - 34), x + 26, y + fz + 2);
      c.fillStyle = th.mut;
      c.font = `500 ${fz}px ${FONT}`;
      c.fillText(e.text, x + 26, y + 2 * fz + 8);
    });
    // Fuß: Quelle und Hinweise
    c.textBaseline = "alphabetic";
    c.fillStyle = th.mut;
    c.font = `500 ${L.format.id === "quadrat" ? 17 : 18}px ${FONT}`;
    const f = L.fuss;
    c.fillText(kuerze(t => c.measureText(t).width, d.fussL || "", f.w), f.x, f.y + 18);
    c.fillText(kuerze(t => c.measureText(t).width, d.fussR || "", f.w), f.x, f.y + 44);
    c.restore();
    return L;
  }

  const api = {FORMATE, ZEITFARBEN, THEMEN, layout, passe, kuerze, kamera, videoMime, buehne, zeichne, VIDEO_MIME, glatt};
  root.SkiBild = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
