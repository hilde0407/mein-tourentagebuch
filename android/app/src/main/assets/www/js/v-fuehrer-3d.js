/* 2.74.0 Wanderführer: eine Buchtour in der 3D-Karte (Menü ⋮ der Buchtour und Blatt „Strecke auf der Karte“). Dieselbe Geländedarstellung wie in der Tagesübersicht (GsTerrain3D „am Boden“):
   die Strecke liegt auf dem Gelände, Höhen aus der Buchtour werden nicht gebraucht. Ohne WebGL oder Höhendaten gilt die einfache Ansicht. Wie in Meine Touren (js/84-wanderfuehrer-3d.js). */
let WF3D = null;

/* Stützpunkte höchstens 25 m auseinander, damit die Linie dem Gelände folgt */
function wf3dPunkte(pts) {
  const out = [];
  pts.forEach((p, i) => {
    if (i) {
      const a = pts[i - 1],
        d = Math.hypot((p.lat - a.lat) * 111320, (p.lon - a.lon) * 111320 * Math.cos((p.lat * Math.PI) / 180)),
        k = Math.min(200, Math.ceil(d / 25));
      for (let j = 1; j < k; j++) out.push({lat: a.lat + ((p.lat - a.lat) * j) / k, lon: a.lon + ((p.lon - a.lon) * j) / k});
    }
    out.push({lat: p.lat, lon: p.lon});
  });
  return out.map((f, i) => ({lat: f.lat, lon: f.lon, alt: 0, t: i}));
}

async function wf3dZeigen(b, bt) {
  const pts = (await Buecher.punkte(b.id))[bt.id] || [];
  if (pts.length < 2) return toast('Die Strecke dieser Buchtour ist nicht gespeichert.');
  wf3dOeffnen(bt.title, wf3dPunkte(pts));
}

function wf3dSchliessen() {
  const w = WF3D;
  if (!w) return;
  WF3D = null;
  if (w.inst) {
    try {
      w.inst.destroy();
    } catch (e) {
      /* egal */
    }
  }
  window.removeEventListener("hashchange", wf3dSchliessen);
  w.box.remove();
  document.body.style.overflow = w.overflow;
  window.__gsVoll = w.zurueck;
  if (w.fokus && w.fokus.isConnected) w.fokus.focus({preventScroll: true});
}

function wf3dOeffnen(titel, fixes) {
  wf3dSchliessen();
  const box = document.createElement("div");
  box.className = "gs3d gsfull wf3d";
  box.setAttribute("role", "dialog");
  box.setAttribute("aria-modal", "true");
  box.setAttribute("aria-label", "3D-Karte");
  const knopf = (id, label, sym) => `<button type="button" class="ico gsk" id="${id}" aria-label="${label}" title="${label}">${Ico.svg(sym, 24)}</button>`;
  box.innerHTML = `<div class="gsstage" id="gsstage" tabindex="0" role="group" aria-label="3D-Karte" data-ansicht="laedt">
    <canvas class="gsgl" id="gsgl" hidden></canvas><canvas class="gsov" id="gsov"></canvas>
    <div class="wf3dt" translate="no">${esc(titel)}</div>
    <div class="gstools" id="gstools">${knopf("wf3dx", "Schließen", "close")}${knopf("gszoomin", "Vergrößern", "plus")}${knopf("gszoomout", "Verkleinern", "minus")}${knopf("gsreset", "Ansicht zurücksetzen", "replay")}${knopf("gsexup", "Gelände stärker überhöhen", "hoeher")}${knopf("gsexdn", "Gelände weniger überhöhen", "flacher")}</div>
    <div class="gsmsg" id="gsmsg" role="status" hidden></div><div class="gsattr" id="gsattr"></div></div>
    <div class="gsctl" id="gsctl"><div class="gsopt">${waLookHtml()}<span class="wf3dleg">S = Start · Z = Ziel · Das Gelände ist überhöht dargestellt.</span></div></div>`;
  const fokus = document.activeElement,
    overflow = document.body.style.overflow;
  document.body.append(box);
  document.body.style.overflow = "hidden";
  const $$ = id => box.querySelector("#" + id),
    n = fixes.length,
    w = (WF3D = {box, inst: null, fokus, overflow, look: waLs("walook") || "sommer", dunkel: waDunkel()});
  if (!WA_LOOKS.some(l => l[0] === w.look)) w.look = "sommer";
  w.zurueck = window.__gsVoll;
  window.__gsVoll = wf3dSchliessen;                      // Zurück-Taste der App (window.mtBack) schließt zuerst die 3D-Karte
  window.addEventListener("hashchange", wf3dSchliessen);
  const gl = $$("gsgl"),
    st = $$("gsstage"),
    ov = $$("gsov"),
    msg = $$("gsmsg"),
    sum = {takeoffIdx: 0, landingIdx: n - 1},
    vz = new Float32Array(n);
  const marke = (o, p, text, farbe) => {
    o.beginPath();
    o.arc(p[0], p[1], 10, 0, 2 * Math.PI);
    o.fillStyle = farbe;
    o.fill();
    o.lineWidth = 2;
    o.strokeStyle = "#fff";
    o.stroke();
    o.fillStyle = "#fff";
    o.fillText(text, p[0], p[1] + 0.5);
  };
  const hooks = {
    spur: {cls: new Uint8Array(n), farben: ["#ffd400"], strich: [false], breite: [4], halo: "rgba(0,0,0,.75)", lift: -1, zwischen: 5},
    boden: {art: new Uint8Array(n), nr: new Uint16Array(n), ueberhoehung: 1.4, dunkel: () => w.dunkel, get look() { return w.look; }},
    zeichne: (o, a) => {
      o.save();
      o.font = "700 12px system-ui, sans-serif";
      o.textAlign = "center";
      o.textBaseline = "middle";
      const z = a.pt(n - 1),
        s = a.pt(0);
      if (z) marke(o, z, "Z", "#c62828");
      if (s) marke(o, s, "S", "#2e7d32");
      o.restore();
    },
    style: w.look === "sat" ? "sat" : "map",
  };
  const melde = text => {
    msg.hidden = !text;
    msg.textContent = text || "";
  };
  const quelle = i => {
    $$("gsattr").textContent = i && i.kind === "terrain" ? i.attribution() : "";
  };
  const uebernehmen = neu => {
    if (w.inst && w.inst !== neu) {
      try {
        w.inst.destroy();
      } catch (e) {
        /* egal */
      }
    }
    w.inst = neu;
    const ok = neu.kind === "terrain";
    $$("gsexup").hidden = $$("gsexdn").hidden = !ok;
    $$("walook").disabled = !ok;
    st.dataset.ansicht = ok ? "gelaende" : "einfach";
    quelle(neu);
    neu.setStartansicht({yaw: 0.6, pitch: 0.85, zoom: 0});
    neu.setUebersicht({sel: null, fliegen: false});
  };
  const einfach = grund => {
    gl.hidden = true;
    const v = new GsView3D(ov, fixes, vz, sum, hooks);
    uebernehmen(v);
    melde(grund);
    v.now();
  };
  const satZurueck = g => {
    w.look = "karte";
    $$("walook").value = "karte";
    if (g.setLook) g.setLook("karte");
    if (g.setStyle) Promise.resolve(g.setStyle("map")).then(() => quelle(g));
  };
  const starte = () => {
    if (!FlugAnsicht.webgl()) return einfach("Dieses Gerät kann kein WebGL. Das 3D-Gelände ist nicht möglich, es gilt die einfache Ansicht ohne Gelände.");
    melde("Gelände wird geladen …");
    gl.hidden = false;
    let fertig = false;
    const g = new GsTerrain3D(gl, ov, fixes, vz, sum, Object.assign({}, hooks, {
      onReady: texOk => {
        if (WF3D !== w) return g.destroy();
        fertig = true;
        uebernehmen(g);
        if (texOk) melde("");
        else if (w.look === "sat") {
          melde("Das Satellitenbild ist nicht erreichbar. Es gilt das Kartenbild.");
          satZurueck(g);
        } else melde("Das Kartenbild ist nicht erreichbar. Das Gelände wird ohne Karte gezeigt.");
        g.now();
      },
      onStyle: () => w.inst && quelle(w.inst),
      onStyleFail: stil => {
        if (WF3D !== w) return;
        if (stil !== "sat") return melde("Das Kartenbild ist nicht erreichbar. Das Gelände wird ohne Karte gezeigt.");
        melde("Das Satellitenbild ist nicht erreichbar. Es gilt das Kartenbild.");
        satZurueck(g);
      },
      onFail: e => {
        if (fertig || WF3D !== w) return;
        g.destroy();
        einfach(e && e.gross ? "Die Tour ist für das 3D-Gelände zu weit. Es gilt die einfache Ansicht ohne Gelände." : "Die Höhendaten sind nicht erreichbar. Es gilt die einfache Ansicht ohne Gelände.");
      },
    }));
    w.inst = g;
  };
  $$("walook").value = w.look;
  $$("walook").onchange = e => {
    w.look = e.target.value;
    waLsSet("walook", w.look);
    const i = w.inst;
    if (!i) return;
    if (i.setLook) i.setLook(w.look);
    if (i.setStyle) Promise.resolve(i.setStyle(w.look === "sat" ? "sat" : "map")).then(() => quelle(i));
  };
  $$("wf3dx").onclick = wf3dSchliessen;
  $$("gszoomin").onclick = () => w.inst && w.inst.zoomBy && w.inst.zoomBy(1.3);
  $$("gszoomout").onclick = () => w.inst && w.inst.zoomBy && w.inst.zoomBy(1 / 1.3);
  $$("gsreset").onclick = () => w.inst && w.inst.resetView && w.inst.resetView();
  $$("gsexup").onclick = () => w.inst && w.inst.exaggerate && w.inst.exaggerate(1.3);
  $$("gsexdn").onclick = () => w.inst && w.inst.exaggerate && w.inst.exaggerate(1 / 1.3);
  box.addEventListener("keydown", e => {
    if (e.key === "Escape") {
      e.preventDefault();
      wf3dSchliessen();
    }
  });
  $$("wf3dx").focus({preventScroll: true});
  starte();
}
