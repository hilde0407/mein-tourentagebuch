'use strict';
/* Wandern, Rad und andere Touren: Sonderansicht „Tagesübersicht“ (#/tour/<id>/uebersicht) – Aufbau und Namen wie in Meine Touren 3.112.0 (dort js/81-wander-ansicht.js; Leitfaden: Regel „Tagesübersicht“).
   Gilt für gemachte Touren mit Strecke außer Skitagen (eigene Ansicht „Ski“) und Gleitschirmflügen (eigene Ansicht „Flug“) und nur mit Zeit und Höhe in der Strecke. Die Tourseite bekommt bei solchen
   Touren die Einstiegskarte „Tagesübersicht“ (WanderAnsicht.eintrag, aufgerufen in js/v-tours.js, Knopf „Tagesübersicht ansehen ›“); die Unterseite liest die Strecke in voller Auflösung aus den
   Aufzeichnungsdaten (Tours.points mit Originalhöhen, nicht die gekürzte Anzeige-Strecke) und rechnet auf dem Gerät (js/calc-wander.js).
   Aufbau von oben nach unten: Kennzahlen (Etappen, Pausen, Höchste Geschwindigkeit) · Tagesübersicht (3D-Gelände im Sommer- oder
   Winterlook oder als Karte, die Spur als Linie mit Schatten, Färben nach Geschwindigkeit, Steigung, Höhe oder Tageszeit mit Legende, Etappen als Nummernmarken, Gipfel, Pausen; darunter die Wertekarte
   der gewählten Etappe mit Höhenprofil) · Etappen (Liste in der Reihenfolge der Tour, bei Mehrtagestouren je Tag, mit Balken; Antippen hebt hervor und die Kamera fliegt hin) · Höhenprofil · Tourbilanz.
   Die Bühne (3D, Zoom, Vollbild) nutzt die Bausteine der Flug-Seite (GsTerrain3D / GsView3D in js/v-gleitschirm-3d.js, Vollbild3D in js/v-vollbild.js); ohne WebGL gilt die einfache Ansicht.
   Alles Ausgewertete ist eine Schätzung aus den GPS-Daten. Die Höhe stammt aus der Aufzeichnung (Uhr). Texte aus Daten (Tourname) werden nur als Text eingesetzt. */

/* ---------- Formate (Zahl und Einheit mit geschütztem Leerzeichen, Leitfaden Regel 10) ---------- */
const waZ = (v, d) => FlugAnsicht.zahl(v, d);
const waZahl = v => waZ(v, Number.isInteger(v) ? 0 : 1);
const waKm = km => F.km(km * 1000);
const waAuf = m => F.m(m) + ' Aufstieg';
const waAb = m => F.m(m) + ' Abstieg';
const waKmh = (v, o) => waZ(v, o && o.d != null ? o.d : 1) + ' km/h';
const waPct = p => waZ(p, 0) + ' %';
const waTagKurz = d => d.toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'numeric' });
const waLs = k => Set_.get(k);
const waLsSet = (k, v) => { Set_.v[k] = v; Set_.set(k, v).catch(() => {}); };

const WA_KEINE = {
  "keine-zeit": "Die Strecke dieser Tour hat keine Zeitangaben. Ohne Zeit lässt sich die Tour nicht auswerten.",
  "keine-hoehe": "Die Strecke dieser Tour hat keine Höhenangaben. Ohne Höhe lässt sich die Tour nicht auswerten.",
  "zu-wenig": "Die Strecke dieser Tour hat zu wenige Punkte für eine Tagesübersicht.",
  "zu-kurz": "Die Aufzeichnung ist zu kurz für eine Tagesübersicht.",
  keine: "Für diese Tour liegt keine Strecke vor.",
};
const WA_MODI = [
  ["tempo", "Geschwindigkeit"],
  ["steigung", "Steigung"],
  ["hoehe", "Höhe"],
  ["zeit", "Tageszeit"],
];
const WA_STEIG = ["steil bergab", "bergab", "flach", "bergauf", "steil bergauf"];
const WA_ENDE = {pause: "Pause", gipfel: "Gipfel", wende: "Wendepunkt", tag: "Tagesende", ziel: "Ziel"};
const WA_LOOKS = [
  ["sommer", "Sommer"],
  ["schnee", "Winter"],
  ["karte", "Kartenbild"],      // 2.62.1: „Karte“ meint sonst die Kartenart (Straße / Topografisch / Satellit)
  ["sat", "Satellit"],          // 2.65.0: Satellitenbild (Esri) als Textur, Kennung sat = Kartenstil des Geländes
];
const WA_HINT = "Ziehen dreht, zwei Finger oder das Mausrad zoomen. Eine Etappe antippen hebt sie hervor, ein Doppeltipp setzt die Ansicht zurück.";
const WA_MARK = {kreis: 8, ring: 7, gipfel: 7};

const waDunkel = () => !!(window.matchMedia && matchMedia("(prefers-color-scheme: dark)").matches);

const waLeise = () => !!(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches);

function waStandardLook(t, A) {
  const m = +String((t && t.date) || "").slice(5, 7) || new Date().getMonth() + 1,
    sued = A && A.fixes[A.startIdx].lat < 0,
    winter = m >= 11 || m <= 3;
  return winter !== !!sued ? "schnee" : "sommer";
}

const waLook = (t, A) => {
  const g = waLs("waLook");
  return WA_LOOKS.some(l => l[0] === g) ? g : waStandardLook(t, A);
};

const waUhrTag = (A, ms) => (A.tage.length > 1 ? `${waTagKurz(new Date(ms))}, ${F.time(ms)}` : F.time(ms));

const waFarbSym = (f, cls = "waswt") => `<i class="${cls}" data-c="${f}" aria-hidden="true"></i>`;

function waStufeText(modus, L, k, n) {
  const von = L.von,
    bis = L.bis;
  if (modus === "tempo") return von == null ? `unter ${waZahl(bis)} km/h` : bis == null ? `ab ${waZahl(von)} km/h` : `${waZahl(von)} bis ${waZahl(bis)} km/h`;
  if (modus === "hoehe") return von == null ? `unter ${waZ(bis, 0)} m` : bis == null ? `ab ${waZ(von, 0)} m` : `${waZ(von, 0)} bis ${waZ(bis, 0)} m`;
  return von == null ? `unter ${waPct(bis)}` : bis == null ? `ab ${waPct(von)}` : `${waPct(von)} bis ${waPct(bis)}`;
}

function waLegendeHtml(modus, S) {
  const A = S.A,
    R = WanderRechnung;
  let li = "";
  if (modus === "zeit") {
    const t0 = A.tAkt[A.startIdx],
      dt = Math.max(1, A.tAkt[A.endeIdx] - t0);
    li = R.FARBEN.zeit
      .map((c, i) => {
        const ziel = t0 + (dt * i) / 5;
        let j = A.startIdx;
        while (j < A.endeIdx && A.tAkt[j] < ziel) j++;
        return `<li>${waFarbSym(c, "waswt waswz")}<span class="walt"><small>${waUhrTag(A, A.t[j])}</small></span></li>`;
      })
      .join("");
  } else {
    li = R.stufenListe(A, modus)
      .map(L => {
        const nm = modus === "steigung" ? `<b>${WA_STEIG[L.k]}</b> ` : "";
        return `<li>${waFarbSym(L.farbe, "waswt waswb" + L.k)}<span class="walt">${nm}<small>${waStufeText(modus, L)}</small></span></li>`;
      })
      .join("");
  }
  li += `<li><i class="wamk wamk1" aria-hidden="true"></i><span class="walt"><small>Start einer Etappe</small></span><i class="wamk wamk2" aria-hidden="true"></i><span class="walt"><small>Ende einer Etappe</small></span></li>`;
  li += `<li><i class="wamk wamk3" aria-hidden="true"></i><span class="walt"><small>Höchster Punkt</small></span><i class="wamk wamk4" aria-hidden="true"></i><span class="walt"><small>Pause</small></span></li>`;
  return li;
}

const waModusHtml = () =>
  `<div class="wamodus" id="wamodus" role="group" aria-label="Färben nach"><span class="waml">Färben nach</span>${WA_MODI.map(([k, l]) => `<button type="button" class="chip gstb wamb" data-m="${k}" aria-pressed="false">${l}</button>`).join("")}</div>`;

const waLookHtml = () => `<label class="gsol walook"><span>Darstellung</span><select id="walook">${WA_LOOKS.map(([k, l]) => `<option value="${k}">${l}</option>`).join("")}</select></label>`;

function waStile(root) {
  root.querySelectorAll("[data-c]").forEach(e => e.style.setProperty("--c", e.dataset.c));
  root.querySelectorAll("[data-f]").forEach(e => e.style.setProperty("--f", e.dataset.f));
  root.querySelectorAll("[data-x]").forEach(e => {
    e.style.left = e.dataset.x + "%";
    if (e.dataset.y) e.style.top = e.dataset.y + "%";
  });
  root.querySelectorAll("[data-b]").forEach(e => {
    e.style.left = e.dataset.b + "%";
    e.style.width = e.dataset.w + "%";
  });
}

function waBalkenFarbe(e, modus, A) {
  const R = WanderRechnung,
    K = R.FARBEN[modus],
    st = (v, s) => {
      let k = 0;
      while (k < s.length && v >= s[k]) k++;
      return K[k];
    };
  if (modus === "tempo") return st(e.vAvgKmh, A.skalen.tempo);
  if (modus === "steigung") return st(e.streckeM > 0 ? ((e.hEnde - e.hStart) / e.streckeM) * 100 : 0, A.skalen.steig);
  if (modus === "hoehe") return st((e.hMin + e.hMax) / 2, A.skalen.hoehe);
  const t0 = A.tAkt[A.startIdx],
    dt = Math.max(1, A.tAkt[A.endeIdx] - t0);
  return K[Math.max(0, Math.min(4, Math.floor(((A.tAkt[(e.a + e.e) >> 1] - t0) / dt) * 5)))];
}

function waStartansicht(A) {
  const fx = A.fixes,
    lat0 = fx[A.startIdx].lat,
    lon0 = fx[A.startIdx].lon,
    kx = 111320 * Math.cos((lat0 * Math.PI) / 180),
    ky = 111320,
    P = [];
  let n = 0,
    sx = 0,
    sy = 0,
    sz = 0;
  const schritt = Math.max(1, Math.floor((A.endeIdx - A.startIdx) / 3000));
  for (let i = A.startIdx; i <= A.endeIdx; i += schritt)
    if (A.kindIdx[i] === 0) {
      const p = [(fx[i].lon - lon0) * kx, (fx[i].lat - lat0) * ky, A.alt[i]];
      P.push(p);
      sx += p[0];
      sy += p[1];
      sz += p[2];
      n++;
    }
  let yaw = 0.6;
  if (n > 3) {
    sx /= n;
    sy /= n;
    sz /= n;
    let xx = 0,
      yy = 0,
      xy = 0,
      xz = 0,
      yz = 0;
    for (const p of P) {
      const x = p[0] - sx,
        y = p[1] - sy,
        z = p[2] - sz;
      xx += x * x;
      yy += y * y;
      xy += x * y;
      xz += x * z;
      yz += y * z;
    }
    const det = xx * yy - xy * xy;
    let b = 0,
      c = 0;
    if (Math.abs(det) > 1e-6) {
      b = (xz * yy - yz * xy) / det;
      c = (yz * xx - xz * xy) / det;
    }
    if (Math.hypot(b, c) > 0.05) yaw = Math.atan2(-b, c);
    else {
      // flach: quer zur Hauptrichtung der Strecke schauen, Blick möglichst nach Norden
      const ph = 0.5 * Math.atan2(2 * xy, xx - yy);
      let lb = -Math.sin(ph),
        lc = Math.cos(ph);
      if (lc < 0) {
        lb = -lb;
        lc = -lc;
      }
      yaw = Math.atan2(-lb, lc);
    }
  }
  return {yaw, pitch: 0.85, zoom: 0};
}

function waFarbe(modus, erst) {
  const S = WA;
  if (!S) return;
  S.modus = modus;
  waLsSet("waFarbe", modus);
  S.spur = WanderRechnung.spur(S.A, modus);
  document.querySelectorAll("#wamodus .wamb").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.m === modus)));
  for (const id of ["waleg", "waleg2"]) {
    const e = document.getElementById(id);
    if (e) {
      e.innerHTML = waLegendeHtml(modus, S);
      waStile(e);
    }
  }
  document.querySelectorAll("#waetl .watbar i").forEach((i, k) => i.style.setProperty("--c", waBalkenFarbe(S.A.etappen[k], modus, S.A)));
  if (!erst) {
    const g = window.GS_STAGE;
    if (g && g.setSpur) g.setSpur(S.spur);
    else if (g) g.redraw();
    waHebe(false);
  }
  waProfil();
}

function waWaehle(i, aus) {
  const S = WA;
  if (!S || i < -1 || i >= S.A.etappen.length) return;
  S.sel = S.sel === i && aus === "liste" ? -1 : i;
  waHebe(true);
  if (S.sel >= 0 && aus === "liste") {
    const st = document.getElementById("gsstage");
    if (st) {
      const r = st.getBoundingClientRect();
      if (r.top < 0 || r.bottom > innerHeight) st.scrollIntoView({block: "nearest", behavior: waLeise() ? "auto" : "smooth"});
    }
  }
}

function waHebe(fliegen) {
  const S = WA;
  if (!S) return;
  document.querySelectorAll("#waetl .waet").forEach(b => b.setAttribute("aria-pressed", String(+b.dataset.i === S.sel)));
  const e = S.sel >= 0 ? S.A.etappen[S.sel] : null,
    k = document.getElementById("wakarte"),
    k0 = document.getElementById("wakarte0"),
    hud = document.getElementById("gshud");
  if (k && k0) {
    k.hidden = !e;
    k0.hidden = !!e;
    if (e) {
      k.innerHTML = waKarteHtml(e);
      waStile(k);
    }
  }
  if (hud) {
    hud.hidden = !e;
    hud.innerHTML = e ? `<span><i>Etappe</i> <b>${e.nr}</b></span><span><i>Strecke</i> <b>${waKm(e.streckeM / 1000)}</b></span><span><i>Dauer</i> <b>${F.dur(e.dauerS)}</b></span>` : "";
  }
  const g = window.GS_STAGE;
  if (g && g.setUebersicht) g.setUebersicht({sel: e ? [e.a, e.e] : null, fliegen: fliegen === false ? false : undefined});
  else if (g) g.redraw();
  waProfil();
}

function waTipp(hit) {
  const S = WA;
  if (!S) return;
  const neu = hit && hit.nr ? hit.nr - 1 : -1;
  if (neu === S.sel) return;
  S.sel = neu;
  waHebe(true);
}

const waEndeText = e => (e.ende === "pause" && e.pauseDanachS ? `Pause ${F.dur(e.pauseDanachS)}` : WA_ENDE[e.ende] || "");

function waKarteHtml(e) {
  const dl = (l, v) => `<div class="wakr"><dt>${l}</dt><dd>${v}</dd></div>`,
    end = waEndeText(e);
  return `<div class="wakh"><span class="wakn" aria-hidden="true">${e.nr}</span><b>Etappe ${e.nr}</b><span class="wakz">${F.time(e.t0)}</span>${end ? `<span class="waende">${end}</span>` : ""}<button type="button" class="wakx" id="wakx" aria-label="Auswahl aufheben" title="Auswahl aufheben">${Ico.svg('close', 22)}</button></div>
    <dl class="wakdl">${dl("Strecke", waKm(e.streckeM / 1000))}${dl("Dauer", `${F.dur(e.dauerS)} <small>(Bewegungszeit ${F.dur(e.bewegS)})</small>`)}${dl("Aufstieg und Abstieg", `${waAuf(e.aufM)} · ${waAb(e.abM)}`)}${dl("Höhe", `${F.m(e.hStart)} → ${F.m(e.hEnde)} <small>(max. ${F.m(e.hMax)})</small>`)}${dl(
    "Geschwindigkeit",
    `Ø ${waKmh(e.vAvgKmh)} · max. ${waKmh(e.vMaxKmh)}`
  )}${dl("Steigung", `max. ${waPct(e.steigMaxPct)} bergauf · ${waPct(e.gefMaxPct)} bergab`)}</dl>
    <div class="wakprof" id="wakprof" role="img" aria-label="Höhenprofil der Etappe">${waProfilEt(e)}<span class="wakpa">${F.m(e.hStart)}</span><span class="wakpb">${F.m(e.hEnde)}</span></div>`;
}

function waProfilEt(e) {
  const S = WA,
    A = S.A,
    sp = S.spur,
    cols = WanderRechnung.profil(A, e.a, e.e, 110),
    W = 300,
    H = 64,
    pad = 5;
  let mn = 1e9,
    mx = -1e9;
  for (const c of cols) {
    mn = Math.min(mn, c.lo);
    mx = Math.max(mx, c.hi);
  }
  const L0 = Math.max(1, A.cum[e.e] - A.cum[e.a]),
    rg = Math.max(10, mx - mn),
    pts = cols.map(c => [((A.cum[c.i] - A.cum[e.a]) / L0) * W, H - pad - (((c.lo + c.hi) / 2 - mn) / rg) * (H - 2 * pad), sp.cls[c.i]]);
  if (pts.length < 2) return "";
  let svg = `<path class="wafa2" d="M${pts[0][0].toFixed(1)},${H} L${pts.map(p => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(" L")} L${pts[pts.length - 1][0].toFixed(1)},${H}Z"/>`;
  let k = 0;
  while (k < pts.length - 1) {
    const c = pts[k][2];
    let j = k;
    while (j + 1 < pts.length - 1 && pts[j + 1][2] === c) j++;
    svg += `<path class="wal" stroke="${sp.farben[c]}" stroke-width="3" d="M${pts.slice(k, j + 2).map(p => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(" L")}"/>`;
    k = j + 1;
  }
  return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" focusable="false" aria-hidden="true">${svg}</svg>`;
}

function waProfil() {
  const S = WA,
    e = document.getElementById("gsps");
  if (!S || !e) return;
  const A = S.A,
    sp = S.spur,
    i0 = A.startIdx,
    i1 = A.endeIdx,
    L = Math.max(1, A.cum[i1] - A.cum[i0]),
    cols = WanderRechnung.profil(A, i0, i1, 700);
  let mn = 1e9,
    mx = -1e9;
  for (const c of cols) {
    mn = Math.min(mn, c.lo);
    mx = Math.max(mx, c.hi);
  }
  const H = 150,
    pad = 10,
    rg = Math.max(10, mx - mn),
    X = i => ((A.cum[i] - A.cum[i0]) / L) * 1000,
    Y = alt => H - pad - ((alt - mn) / rg) * (H - 2 * pad);
  const pts = cols.map(c => [X(c.i), Y((c.lo + c.hi) / 2), sp.cls[c.i], c.kind]);
  let svg = "";
  if (S.sel >= 0) {
    const s = A.etappen[S.sel];
    svg += `<rect class="wasel" x="${X(s.a).toFixed(1)}" y="0" width="${Math.max(2, X(s.e) - X(s.a)).toFixed(1)}" height="${H}"/>`;
  }
  svg += `<path class="gsfl" d="M${pts[0][0].toFixed(1)},${H} ${pts.map(p => `L${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(" ")} L${pts[pts.length - 1][0].toFixed(1)},${H}Z"/>`;
  for (const s of A.etappen.slice(1)) svg += `<path class="wasep" d="M${X(s.a).toFixed(1)},0 V${H}"/>`;
  let k = 0;
  while (k < pts.length - 1) {
    const c = pts[k][2];
    let j = k;
    while (j + 1 < pts.length - 1 && pts[j + 1][2] === c) j++;
    svg += `<path class="wal${pts[k][3] === 0 ? "" : " wal2"}" stroke="${sp.farben[c]}" stroke-width="${pts[k][3] === 0 ? 3 : 2}" d="M${pts.slice(k, j + 2).map(p => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(" L")}"/>`;
    k = j + 1;
  }
  e.innerHTML = svg;
  // Nummern der Etappen und Gipfel über dem Profil (HTML, damit die Schrift nicht gestreckt wird)
  const pm = document.getElementById("wapm");
  if (pm) {
    pm.innerHTML =
      A.etappen.map(s => `<span class="wapn${S.sel === s.nr - 1 ? " wapsel" : ""}" data-x="${(X(s.a) / 10).toFixed(2)}">${s.nr}</span>`).join("") +
      A.gipfel.filter(g => g.hoechst).map(g => `<span class="wapg" data-x="${(X(g.i) / 10).toFixed(2)}" data-y="${((Y(g.h) / H) * 100).toFixed(1)}" title="${F.m(g.h)}"></span>`).join("");
    waStile(pm);
  }
  $("#gsaxhi").textContent = F.m(mx);
  $("#gsaxlo").textContent = F.m(mn);
  $("#gsaxt0").textContent = "0\u00a0km";
  $("#gsaxt1").textContent = waKm(L / 1000);
}

const WA_OFFS = [[0, 0], [0, -15], [15, 0], [-15, 0], [0, 15], [11, -11], [-11, -11], [11, 11], [-11, 11], [0, -26], [26, 0], [-26, 0], [0, 26], [0, -36], [0, 36], [34, -20], [-34, -20], [34, 20], [-34, 20], [0, -48], [0, 48]];

function waMarken(o, api) {
  const S = WA;
  if (!S) return;
  const A = S.A,
    sel = S.sel,
    nacht = api.dunkel,
    ink = nacht ? "#f2f5f9" : "#16202b",
    papier = nacht ? "#16202b" : "#ffffff",
    bel = [],
    gez = [];
  const frei = (x, y, r) => x > r && y > r && x < api.W - r && y < api.H - r && bel.every(b => Math.hypot(b.x - x, b.y - y) >= b.r + r + 1);
  const platz = (p, r, pflicht) => {
    for (const [dx, dy] of WA_OFFS) {
      const x = p[0] + dx,
        y = p[1] + dy;
      if (frei(x, y, r)) return [x, y];
    }
    return pflicht ? [p[0], p[1]] : null;
  };
  o.save();
  o.font = "700 11px system-ui, -apple-system, 'Segoe UI', sans-serif";
  o.textAlign = "center";
  o.textBaseline = "middle";
  const dimm = (i, gew) => (api.sichtbar(i) ? 1 : 0.5) * (sel >= 0 && !gew ? 0.7 : 1);
  const kapsel = (p, text, alpha, art, nr, fuell, schrift, symbol) => {
    const sw = symbol ? 14 : 0,
      w = o.measureText(text).width + 10 + sw;
    o.globalAlpha = alpha;
    o.beginPath();
    if (o.roundRect) o.roundRect(p[0] - w / 2, p[1] - 9, w, 18, 9);
    else o.rect(p[0] - w / 2, p[1] - 9, w, 18);
    o.fillStyle = fuell;
    o.fill();
    o.lineWidth = 2;
    o.strokeStyle = papier;
    o.stroke();
    o.fillStyle = schrift;
    const x0 = p[0] - w / 2 + 5 + sw;
    if (symbol === "pause") {
      o.fillRect(p[0] - w / 2 + 6, p[1] - 4, 2.5, 8);
      o.fillRect(p[0] - w / 2 + 10.5, p[1] - 4, 2.5, 8);
    } else if (symbol === "gipfel") {
      o.beginPath();
      o.moveTo(p[0] - w / 2 + 11, p[1] - 5);
      o.lineTo(p[0] - w / 2 + 16, p[1] + 4);
      o.lineTo(p[0] - w / 2 + 6, p[1] + 4);
      o.closePath();
      o.fill();
    }
    o.textAlign = "left";
    o.fillText(text, x0, p[1] + 0.5);
    o.textAlign = "center";
    bel.push({x: p[0], y: p[1], r: Math.max(w / 2, 9)});
    gez.push({art, nr, x: p[0], y: p[1], r: w / 2});
  };
  const kreis = (p, r, text, fuell, rand, schrift, alpha, art, nr) => {
    o.globalAlpha = alpha;
    o.beginPath();
    o.arc(p[0], p[1], r, 0, 7);
    o.fillStyle = fuell;
    o.fill();
    o.lineWidth = 2;
    o.strokeStyle = rand;
    o.stroke();
    o.fillStyle = schrift;
    o.fillText(text, p[0], p[1] + 0.5);
    bel.push({x: p[0], y: p[1], r});
    gez.push({art, nr, x: p[0], y: p[1], r});
  };
  const farbe = (gew, ziel) => (gew ? (ziel ? ["#fff3b0", "#16202b", "#16202b"] : ["#ffd400", "#16202b", "#16202b"]) : ziel ? [papier, ink, ink] : [ink, papier, papier]);
  const etappe = (e, ziel) => {
    const i = ziel ? e.e : e.a,
      p0 = api.pt(i);
    if (!p0) return;
    const gew = sel === e.nr - 1,
      r = ziel ? WA_MARK.ring : WA_MARK.kreis,
      p = platz(p0, r, gew);
    if (!p) return;
    const [fu, ra, sc] = farbe(gew, ziel);
    kreis(p, r, String(e.nr), fu, ra, sc, dimm(i, gew), ziel ? "ziel" : "start", e.nr);
  };
  // 1. die gewählte Etappe (immer), 2. Starts, 3. Gipfel, 4. Pausen, 5. Enden am Tagesende und am Ziel
  if (sel >= 0) {
    etappe(A.etappen[sel], false);
    etappe(A.etappen[sel], true);
  }
  for (const e of A.etappen) if (e.nr - 1 !== sel) etappe(e, false);
  const gipfelFarbe = nacht ? "#ffd166" : "#b34700";
  for (const g of A.gipfel) {
    const p0 = api.pt(g.i);
    if (!p0) continue;
    const text = g.hoechst ? F.m(g.h) : "",
      p = platz(p0, g.hoechst ? 13 : WA_MARK.gipfel, g.hoechst);
    if (!p) continue;
    if (g.hoechst) kapsel(p, text, dimm(g.i, false), "gipfel", 0, gipfelFarbe, nacht ? "#16202b" : "#ffffff", "gipfel");
    else {
      o.globalAlpha = dimm(g.i, false);
      o.beginPath();
      o.moveTo(p[0], p[1] - 8);
      o.lineTo(p[0] + 7.5, p[1] + 5);
      o.lineTo(p[0] - 7.5, p[1] + 5);
      o.closePath();
      o.fillStyle = gipfelFarbe;
      o.fill();
      o.lineWidth = 2;
      o.strokeStyle = papier;
      o.stroke();
      bel.push({x: p[0], y: p[1], r: 8});
      gez.push({art: "nebengipfel", nr: 0, x: p[0], y: p[1], r: 8});
    }
  }
  for (const pa of A.pausen) {
    const i = (pa.a + pa.e) >> 1,
      p0 = api.pt(i);
    if (!p0) continue;
    const p = platz(p0, 13, false);
    if (p) kapsel(p, F.dur(pa.dauerS), dimm(i, false), "pause", pa.nr, nacht ? "#dfe4ec" : "#323a47", nacht ? "#16202b" : "#ffffff", "pause");
  }
  for (const e of A.etappen) if (e.nr - 1 !== sel && (e.ende === "tag" || e.ende === "ziel")) etappe(e, true);
  o.restore();
  S.marken = gez;
}

let WA = null;      // Zustand der geöffneten Seite: {A, t, modus, sel, spur, start, marken, look, dunkel, …}

const WanderAnsicht = {
  GROSS: 'Die Tour ist für das 3D-Gelände zu weit (mehr als 25 Höhenkacheln). Es gilt die einfache Ansicht ohne Gelände.',

  /** Gilt die Tagesübersicht für diese Tour? (Rechnung: WanderRechnung.istTour; die Karte erscheint nur mit Zeit und Höhe in der Strecke: t.timed und Höchster Punkt bekannt) */
  istTour: t => WanderRechnung.istTour(t),
  mitDaten: t => WanderRechnung.istTour(t) && !!t.timed && Number.isFinite(t.maxAlt) && Number.isFinite(t.minAlt),

  /** Eintrag der Tourseite und des Blatts „Ansehen“ (Zeile und Wörter: FlugAnsicht.sonder; die Zeile erscheint nur mit Zeit und Höhe in der Strecke). Sonst null. */
  eintragDaten(t) {
    if (!WanderAnsicht.mitDaten(t)) return null;
    const sp = (String(t.sport || '').split(/[,;|+]/)[0] || '').trim();
    return { titel: 'Tagesübersicht', text: 'Tagesübersicht ansehen', sub: 'Etappen, Pausen, Geschwindigkeit, Steigung und Gelände in 3D', ico: Ico.svg(sp, 20) ? sp : 'route', pfad: '/tour/' + encodeURIComponent(String(t.id)) + '/uebersicht', id: 'waein', go: 'wago', cls: 'waein' };
  },

  /** Die Seite #/tour/<id>/uebersicht. Gibt die Aufräumfunktion zurück (beendet 3D-Ansicht). */
  async seite(root, id) {
    const t = await DB.get('tours', id);
    if (!t) { root.append(topbar('Tagesübersicht', { back: true }), UI.empty({ title: 'Diese Tour gibt es nicht mehr', actions: [h('a', { class: 'btn', href: '#/' }, 'Zur Tourenliste')] })); return; }
    const gen = Nav.gen, kopf = topbar('Tagesübersicht', { back: true });
    const body = h('div', { class: 'pad gsbody wabody', id: 'gsbody' });
    root.append(kopf, body);
    body.append(h('p', { class: 'muted', id: 'gsload', role: 'status' }, 'Tour wird geladen …'));
    const stopp = (titel, text) => {
      body.innerHTML = '';
      body.append(UI.empty({ title: titel, text, cls: 'gskeine' }));
      const e = body.querySelector('.empty'); e.id = 'gskeine'; e.setAttribute('role', 'status');
      e.append(h('div', { class: 'col' }, h('a', { class: 'btn', href: '#/tour/' + encodeURIComponent(String(t.id)) }, '‹ Zurück zur Tour')));
    };
    if (SkiRechnung.istSki(t)) { stopp('Keine Tagesübersicht', 'Für Skitage gibt es die Ansicht „Ski“ auf der Tourseite.'); return; }
    if (GsRechnung.istFlug(t)) { stopp('Keine Tagesübersicht', 'Für Gleitschirmflüge gibt es die Ansicht „Flug“ auf der Tourseite.'); return; }
    if (t.status === 'planned') { stopp('Keine Tagesübersicht', 'Für eine geplante Tour gibt es noch keine Aufzeichnung.'); return; }
    const pts = await Tours.points(t.id, { original: true });      /* die Höhe der Aufzeichnung (Uhr), nicht die per „Höhe korrigieren“ gespeicherte Geländehöhe */
    if (gen !== Nav.gen) return;
    const p = WanderRechnung.ausPunkte(pts), pr = (pts && pts.length) ? WanderRechnung.pruefe(p) : { ok: false, grund: 'keine' };
    if (!pr.ok) { stopp('Keine Tourdaten', WA_KEINE[pr.grund] || WA_KEINE.keine); return; }
    const A = WanderRechnung.analyze(p.fixes);
    if (gen !== Nav.gen) return;
    return waBauen(body, t, A);
  },
};

function waBauen(body, t, A) {
  const R = WanderRechnung, S = A.summary, fixes = A.fixes, t0 = A.t[A.startIdx], t1 = A.t[A.endeIdx];
  body.innerHTML = '';
  body.append(h('div', { class: 'gssub' }, h('b', null, t.name), h('span', { class: 'muted small' }, Sports.label(t.sport) + ' · ' + F.date(t.start))));

  /* --- Kennzahlen (drei; 2.60.0: nur, was die Tourseite nicht zeigt – alles andere steht dort und in der Tourbilanz) --- */
  body.append(UI.figs([[waZ(S.etappenAnzahl, 0), 'Etappen'], [waZ(S.pausenAnzahl, 0), 'Pausen'], [waKmh(S.vMaxKmh), 'Höchste Geschwindigkeit']], { id: 'wafigs', cls: 'gsfigs wafigs' }));

  /* --- Tagesübersicht (Bühne, Färbung, Legende, Wertekarte) --- */
  const knopf = (id, label, sym) => `<button type="button" class="ico gsk" id="${id}" aria-label="${label}" title="${label}">${Ico.svg(sym, 24)}</button>`;
  const stage = `<div class="gs3d wabuehne" id="gs3d"><div class="gsstage" id="gsstage" tabindex="0" role="group" aria-label="Tagesübersicht in 3D" data-ansicht="laedt">
    <canvas class="gsgl" id="gsgl" hidden></canvas><canvas class="gsov" id="gsov"></canvas>
    <div class="gshud wawahl" id="gshud" hidden></div>
    <div class="gstools" id="gstools">${knopf('gszoomin', 'Vergrößern', 'plus')}${knopf('gszoomout', 'Verkleinern', 'minus')}${knopf('gsreset', 'Ansicht zurücksetzen', 'replay')}${knopf('gsexup', 'Gelände stärker überhöhen', 'hoeher')}${knopf('gsexdn', 'Gelände weniger überhöhen', 'flacher')}<button type="button" class="ico gsk" id="gsfs" aria-label="Vollbild" title="Vollbild"></button></div>
    <div class="gsmsg" id="gsmsg" role="status" hidden></div><div class="gsattr" id="gsattr"></div></div>
    <div class="gsctl wactl" id="gsctl"><div class="gsopt waopt">${waModusHtml()}${waLookHtml()}</div><ul class="waleg" id="waleg" aria-label="Legende"></ul></div></div>
    <p class="muted small gshint" id="gshint"><span>${WA_HINT}</span> <span>Das Gelände ist überhöht dargestellt.</span></p>
    <div class="wakarte" id="wakarte" hidden></div><p class="muted small wakarte0" id="wakarte0">Eine Etappe antippen zeigt ihre Werte.</p>`;
  body.append(UI.section('Tagesübersicht', h('div', { html: stage }), { id: 'wasec-tag' }));

  /* --- Etappen (Reihenfolge der Tour, Balken nach der Strecke) --- */
  const sMax = Math.max(1, ...A.etappen.map(e => e.streckeM)), laengste = A.etappen.reduce((b, e) => (e.streckeM > b.streckeM ? e : b), A.etappen[0]),
    hoechste = A.etappen.find(e => S.hoechstIdx >= e.a && S.hoechstIdx <= e.e);
  let liste = '<ol class="gsthl waetl" id="waetl">', tagAlt = 0;
  A.etappen.forEach((e, i) => {
    if (A.tage.length > 1 && e.tag !== tagAlt) {
      tagAlt = e.tag;
      const d = A.tage[e.tag - 1];
      liste += `<li class="watagk" id="watagk-${d.nr}"><b>Tag ${d.nr}</b> <span>${F.date(d.t0)}</span> <small>${waKm(d.streckeM / 1000)} · ${waAuf(d.aufM)} · ${waAb(d.abM)}</small></li>`;
    }
    const ende = waEndeText(e);
    liste += `<li><button type="button" class="gsth waet" id="waet-${e.nr}" data-i="${i}" aria-pressed="false" aria-label="Etappe ${e.nr}: hervorheben"><span class="gsthn">${e.nr}</span>
      <span class="gsthm"><b>${F.time(e.t0)}</b><span class="gsthv">${waKm(e.streckeM / 1000)} · ${waAuf(e.aufM)} · ${waAb(e.abM)}</span>${laengste === e && A.etappen.length > 2 ? '<span class="gsbest">längste</span>' : ''}${hoechste === e && A.etappen.length > 1 ? '<span class="gsbest">Höchster Punkt</span>' : ''}</span>
      <span class="watb"><span class="watbar" aria-hidden="true"><i data-f="${(e.streckeM / sMax).toFixed(3)}" data-c="${waBalkenFarbe(e, 'tempo', A)}"></i></span><span class="watv">${F.dur(e.dauerS)}</span></span>
      <small class="gsths"><span>Ø Tempo ${waKmh(e.vAvgKmh)}</span> · <span>Höhe ${F.m(e.hStart)} → ${F.m(e.hEnde)}</span>${ende ? ` · <span class="waende">${esc(ende)}</span>` : ''}</small></button></li>`;
  });
  liste += '</ol>';
  body.append(UI.section('Etappen', h('div', { html: liste }), { id: 'wasec-et', sub: anz(S.etappenAnzahl, 'Etappe', 'Etappen') }));

  /* --- Höhenprofil --- */
  const prof = `<div class="gsprof waprof" id="gsprof" role="img" aria-label="Höhenprofil der Tour"><svg id="gsps" viewBox="0 0 1000 150" preserveAspectRatio="none" focusable="false"></svg><div class="wapm" id="wapm"></div>
    <span class="gsax gsax-hi" id="gsaxhi"></span><span class="gsax gsax-lo" id="gsaxlo"></span><span class="gsax gsax-t0" id="gsaxt0"></span><span class="gsax gsax-t1" id="gsaxt1"></span></div>
    <ul class="waleg" id="waleg2" aria-label="Legende"></ul>`;
  body.append(UI.section('Höhenprofil', h('div', { html: prof }), { id: 'wasec-prof', sub: waKm(S.streckeM / 1000) }));

  /* --- Tourbilanz (eingeklappt) --- */
  const row = (l, v, k) => `<div class="gsr"><dt>${l}</dt><dd>${v}${k ? `<small>${k}</small>` : ''}</dd></div>`, mehr = A.tage.length > 1;
  const daten = '<dl class="gsdl" id="wadaten">' +
    row('Dauer', F.dur(S.dauerS), mehr ? `<span>${anz(A.tage.length, 'Tag', 'Tage')}</span>` : `${F.time(t0)} <span>bis</span> ${F.time(t1)}`) +
    row('Bewegungszeit', F.dur(S.bewegS), '<span>Dauer ohne Halte</span>') +
    row('Pausen', F.dur(S.pauseS), `<span>${anz(S.pausenAnzahl, 'Pause', 'Pausen')}</span>`) +
    row('Etappen', waZ(S.etappenAnzahl, 0)) +
    row('Strecke', waKm(S.streckeM / 1000)) +
    row('Aufstieg', F.m(S.aufM)) +
    row('Abstieg', F.m(S.abM)) +
    row('Höchster Punkt', F.m(S.hoechstM)) +
    row('Tiefster Punkt', F.m(S.tiefstM)) +
    row('Ø Tempo', waKmh(S.vAvgKmh), '<span>Strecke durch Bewegungszeit</span>') +
    row('Höchste Geschwindigkeit', waKmh(S.vMaxKmh)) +
    row('Aufzeichnung', `${waZ(fixes.length, 0)} <span>Messpunkte</span>`, S.mitGeschwindigkeit ? '<span>mit Geschwindigkeit der Uhr</span>' : '') +
    '</dl>';
  const hinweise = (S.luecken ? '<p class="muted small gsnote" id="wanote-luecke">In der Aufzeichnung fehlen Stücke. Dort sind Strecke und Geschwindigkeit nur geschätzt.</p>' : '') +
    '<p class="muted small gsnote">Alle Werte sind aus den GPS-Daten berechnet (Schätzung). Eine Pause ist ein Halt von mindestens 10 Minuten; kürzere Halte bleiben in der Etappe, zählen aber nicht zur Bewegungszeit. Weitere Etappen entstehen an Gipfeln und am Wendepunkt einer Tour hin und zurück. Ab 5 Stunden Stillstand beginnt ein neuer Tag.</p>' +
    '<p class="muted small gsnote">Es gilt die Höhe aus der Aufzeichnung (Uhr). Aufstieg und Abstieg zählen Höhenänderungen ab 3 m.</p>';
  body.append(h('details', { class: 'gswert wabilanz', id: 'wasec-bilanz' }, h('summary', null, 'Tourbilanz'), h('div', { html: daten + hinweise })));
  waStile(body);

  const m0 = waLs('waFarbe');
  WA = { A, t, t0, t1, modus: R.MODI.includes(m0) ? m0 : 'tempo', spur: null, sel: -1, marken: [], start: waStartansicht(A), dunkel: waDunkel(), look: waLook(t, A), stageEnde: null, tot: false };
  const Q = WA;
  Q.spur = R.spur(A, Q.modus);
  waFarbe(Q.modus, true);
  waStage();
  waBedienung();
  waHebe();
  return () => {
    Q.tot = true;
    if (Q.stageEnde) Q.stageEnde();
    if (WA === Q) WA = null;
  };
}

/* ---------- 3D (Bausteine der Flug-Seite: GsTerrain3D, GsView3D, Vollbild3D) ---------- */
function waStage() {
  const Q = WA, A = Q.A, box = document.getElementById('gs3d'), st = document.getElementById('gsstage'), ov = document.getElementById('gsov'), msg = document.getElementById('gsmsg');
  const $$ = id => document.getElementById(id);
  let inst = null, gl = $$('gsgl'), glBenutzt = false;
  GS_STAGE = window.GS_STAGE = null;
  const sumo = { takeoffIdx: A.startIdx, landingIdx: A.endeIdx }, vz = new Float32Array(A.n), hSpanne = A.summary.hoechstM - A.summary.tiefstM;
  /* Ansicht am Boden: Spur auf dem Boden (Wiese oder Schnee), Kamera über dem Gelände mit freier Sicht, Sommer-, Winterdarstellung oder Karte (bei dunklem Modus Nacht) */
  const hooks = {
    spur: Q.spur, zeichne: waMarken, onTap: hit => waTipp(hit), style: Q.look === 'sat' ? 'sat' : 'map',
    boden: { art: A.kindIdx, nr: A.etNr, ueberhoehung: hSpanne > 1500 ? 1.2 : hSpanne > 400 ? 1.4 : 1.8, dunkel: () => Q.dunkel, get look() { return Q.look; } },
  };
  /* Quelle unten im Bild: Karte „© OpenStreetMap-Mitwirkende“, Satellit „© Esri, Maxar, Earthstar“, dazu die Höhen */
  const quelle = i => { const at = $$('gsattr'); if (at && !Q.tot) at.textContent = i && i.kind === 'terrain' ? i.attribution() : ''; };
  /* Satellit fällt aus: Look und Kartenstil zurück auf das Kartenbild (die gespeicherte Wahl bleibt) */
  const satZurueck = g => {
    if (Q.look !== 'sat') return;
    Q.look = 'karte'; const lk = $$('walook'); if (lk) lk.value = 'karte';
    if (g.setLook) g.setLook('karte');
    if (g.setStyle) Promise.resolve(g.setStyle('map')).then(() => quelle(g));
  };
  Q.quelle = quelle; Q.satZurueck = satZurueck;
  const melde = (text, retry) => {
    msg.hidden = !text;
    msg.innerHTML = text ? `<span>${esc(text)}</span>${retry ? '<button type="button" class="btn sm" id="gsretry">Noch einmal versuchen</button>' : ''}` : '';
    if (retry && $$('gsretry')) $$('gsretry').onclick = () => starteGelaende();
  };
  const uebernehmen = neu => {
    if (inst) { try { inst.destroy(); } catch (e) { /* egal */ } }
    inst = neu; GS_STAGE = window.GS_STAGE = inst;
    const ok = inst.kind === 'terrain';
    $$('gsexup').hidden = $$('gsexdn').hidden = !ok;
    st.dataset.ansicht = ok ? 'gelaende' : 'einfach';
    quelle(inst);
    inst.setStartansicht(Q.start);
    const e = Q.sel >= 0 ? A.etappen[Q.sel] : null;
    inst.setUebersicht({ sel: e ? [e.a, e.e] : null, fliegen: false });
    $$('walook').disabled = !ok;      // Sommer, Winter, Kartenbild oder Satellit gibt es nur mit Gelände
  };
  const einfach = (grund, retry) => {
    gl.hidden = true;
    const v = new GsView3D(ov, A.fixes, vz, sumo, hooks);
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
    const sat0 = Q.look === 'sat';
    const g = new GsTerrain3D(gl, ov, A.fixes, vz, sumo, Object.assign({}, hooks, {
      style: sat0 ? 'sat' : 'map',
      onReady: texOk => {
        if (Q.tot) return; fertig = true; uebernehmen(g);
        if (texOk) melde('', false);
        else if (sat0) { melde('Das Satellitenbild ist nicht erreichbar. Es gilt das Kartenbild.', false); satZurueck(g); }   // ehrlich melden, mit Kartenbild weiter (Wahl bleibt gespeichert)
        else melde('Das Kartenbild ist nicht erreichbar. Das Gelände wird ohne Karte gezeigt.', false);
        g.now();
      },
      onStyle: () => { if (inst) quelle(inst); },
      onStyleFail: stil => {
        if (Q.tot) return;
        if (stil !== 'sat') return melde('Das Kartenbild ist nicht erreichbar. Das Gelände wird ohne Karte gezeigt.', false);
        melde('Das Satellitenbild ist nicht erreichbar. Es gilt das Kartenbild.', false); satZurueck(g);
      },
      onFail: e => {
        if (fertig || Q.tot) return;
        console.warn('Gelände:', e && e.message); g.destroy();
        if (e && e.gross) einfach(WanderAnsicht.GROSS, false); else einfach('Die Höhendaten sind nicht erreichbar (Internet nötig, wenn sie nicht schon gemerkt sind). Es gilt die einfache Ansicht ohne Gelände.', true);
      },
    }));
    GS_STAGE = window.GS_STAGE = g;
  }
  starteGelaende();

  $$('gszoomin').onclick = () => inst && inst.zoomBy(1.3);
  $$('gszoomout').onclick = () => inst && inst.zoomBy(1 / 1.3);
  $$('gsreset').onclick = () => inst && inst.resetView();
  $$('gsexup').onclick = () => inst && inst.exaggerate && inst.exaggerate(1.3);
  $$('gsexdn').onclick = () => inst && inst.exaggerate && inst.exaggerate(1 / 1.3);
  /* Vollbild (Baustein js/v-vollbild.js): die Bühne als fixierte Ebene, die Bedienung liegt über dem Bild und blendet sich aus */
  const vb = new Vollbild3D({
    box, bild: st, knopf: $$('gsfs'), bedienung: [$$('gsctl'), $$('gstools')], zurueck: '__gsVoll',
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
  let mq = null;      // Wechsel zwischen hellem und dunklem Modus: Marken in der passenden Farbe
  const wechsel = () => { Q.dunkel = waDunkel(); waFarbe(Q.modus); };
  if (window.matchMedia) { mq = matchMedia('(prefers-color-scheme: dark)'); mq.addEventListener('change', wechsel); }
  Q.stageEnde = () => {
    if (ro) ro.disconnect();
    if (mq) mq.removeEventListener('change', wechsel);
    if (inst) { try { inst.destroy(); } catch (e) { /* egal */ } }
    inst = null; GS_STAGE = window.GS_STAGE = null;
    vb.destroy(); window.GS_VOLL = null; window.__gsVoll = null;
  };
}

/* ---------- Bedienung ---------- */
function waBedienung() {
  const S = WA;
  document.getElementById('wamodus').addEventListener('click', e => { const b = e.target.closest('.wamb'); if (b) waFarbe(b.dataset.m); });
  const lk = document.getElementById('walook');
  lk.value = S.look;
  lk.onchange = () => {
    S.look = lk.value; waLsSet('waLook', lk.value);
    const g = window.GS_STAGE;
    if (g && g.setLook) g.setLook(lk.value);
    if (g && g.setStyle) Promise.resolve(g.setStyle(lk.value === 'sat' ? 'sat' : 'map')).then(() => S.quelle && S.quelle(g));   // Kartenstil folgt dem Look, Quelle wird nachgezogen
  };
  document.getElementById('gsbody').addEventListener('click', e => {
    const b = e.target.closest('.waet');
    if (b) return waWaehle(+b.dataset.i, 'liste');
    if (e.target.closest('#wakx')) { S.sel = -1; waHebe(true); }
  });
}
