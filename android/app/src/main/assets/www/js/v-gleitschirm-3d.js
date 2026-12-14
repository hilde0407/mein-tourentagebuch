'use strict';
/* Gleitschirmflug (2.51.0, erweitert 2.53.0): 3D-Flug – einfache Ansicht und Geländeansicht. Gleiche Bauart wie in Meine Touren (dort js/71-gleitschirm-3d.js) und der App „Flugbuch“ (view3d.js, terrain3d.js).
   Beide Ansichten haben dieselbe Schnittstelle:
     new GsView3D(overlayCanvas, fixes, vario, sum, hooks)                  einfache Ansicht (Canvas 2D, keine Netzabrufe, läuft überall, auch ohne WebGL und ohne Netz)
     new GsTerrain3D(glCanvas, overlayCanvas, fixes, vario, sum, hooks)     Gelände: Höhenmodell (AWS Terrain Tiles, Terrarium) als Netz, OSM-Karte oder Esri-Satellit als Textur, die Flugspur darüber.
   2.53.0 (eins zu eins nach Flugbuch): feines Netz im Fluggebiet (innen) UND deutlich größere, gröbere Umgebung (außen, im Hintergrund nachgeladen, Loch im Innennetz, Nebel); Mipmaps und anisotrope Filterung;
   zwei scharfe Bodenbilder (Stufe 17 und 18, je 4 × 4 Kacheln), die dem Piloten folgen (bei Satellit werden einfarbige „Keine Bilddaten“-Kacheln verworfen); Kameras in js/v-kamera3d.js (Umkreisen, Verfolger, Kino),
   Pilotensicht hier (GsRechnung.pilotKamera); die Figur im Kino ist der Gleitschirm aus js/glider.js oder hooks.figur = {draw(ctx, proj, look, bank, k)} (andere Sportarten).
   Kacheln (anders als in Meine Touren, wo ein Server sie vermittelt – das Tagebuch hat keinen): GsKacheln lädt sie direkt aus dem WebView (fetch mit CORS), bei einem Fehler des Browsers über die Hülle
   (Native.http, Java ohne CORS), und merkt sie im Zwischenspeicher der Oberfläche (Cache „gelaende-v1“ für Höhen und Satellit, „tiles-v1“ wie die Karten für die OSM-Karte; Einstellung „Gesehene Kacheln merken“).
   Nichts wird vorgeladen: es werden nur die Kacheln geholt, die die Ansicht gerade zeigt (innen höchstens 25 Höhen- und 144 Kartenkacheln, außen höchstens 16 und 64, scharfe Bodenbilder je 16; höchstens 4 gleichzeitig;
   im Arbeitsspeicher höchstens 160 Kacheln, GsKacheln.kachel). Planung: GsRechnung.demPlan / aussenPlan / texPlan / detPlan.
   hooks: onReady(texOk), onFail(error) → die Seite zeigt dann die einfache Ansicht, onStyleFail(stil), onFrame(zustand) bei jedem Bild, onStop() am Ende der Wiedergabe, figur, look.
   2.54.0 Parametrisierung für andere Sportarten (Ski Alpin, js/v-ski.js); ohne diese Hooks verhält sich alles wie bisher (Gleitschirm):
     hooks.spur = {cls (Klasse je Punkt, Uint8Array), farben, strich (gestrichelt je Klasse), breite (je Klasse), halo (Farbe des Rands, Vorgabe dunkel)} statt der Variofarben; Wechsel mit setSpur(spur). An jeder Klassengrenze liegt ein Spurpunkt.
     hooks.figur.groesse (Größe der Figur in m, Vorgabe 11), .ziel (Bildpunkte, Vorgabe 46), .kmin (kleinster Maßstab, Vorgabe 1,5) und .kmax (größter Maßstab, Vorgabe 12); hooks.aufGelaende = true: die Spur wird um die mittlere
     Abweichung zum Geländemodell verschoben (nur die Darstellung, die Zahlen bleiben); hooks.kamera = {skala (Abstände von Verfolger und Kino, Vorgabe 1), auge (Augenhöhe der Pilotensicht in m, Vorgabe 2)}.
   2.54.1 Ski-Ansicht am Boden (hooks.ski = true; ohne diesen Hook ändert sich nichts, die Flug-Ansicht bleibt wie sie war): Winterlook (Schnee mit Hillshade nach der wahren Neigung, steile Flanken als Fels, Dunst, Himmelskuppel hell
     und nachts; style „schnee“ lädt gar keine Kartenkacheln, „map“ und „sat“ erscheinen stark entsättigt und aufgehellt; Dunkelmodus folgt prefers-color-scheme), Kameras am Boden (js/v-kamera-ski.js: nie im Gelände, Sicht zum Skifahrer frei),
     Skifahrer und Spur auf dem Schnee (Höhe aus dem Geländemodell + 0,12 m; Lifte als Seil: + 4,5 m), Spur nur dort gezeichnet, wo sie nicht hinter dem Gelände liegt, Figur nach dem Hang geneigt (Normale), Kurvenlage und Hocke, keine Flug-Elemente
     (kein Lotstrich zum Boden). hooks.abschnitt(i) = Art des Abschnitts (0 Abfahrt, 1 Lift) für Kino und Seil, hooks.kamera = {skala, auge, zex}.
   3.109.0 (nur am Boden): setUebersicht({sel, fokus} | null) = ganzer Tag, keine Figur, Abfahrt gelb hervorgehoben; setFilm(Zeitraffer), setKinoUhr(ms), setView({yaw, pitch, zoom}), setTNow(ms), pick(x, y) → {nr, i, d}; hooks.onTap(treffer), hooks.boden.nr (Abfahrtsnummer je Punkt).
   Methoden: setT(ms) / getT(), play(an), speed (Flugsekunden je Sekunde), isPlaying(), zoomBy(f), turn(dyaw, dpitch), resetView(), exaggerate(f) („Höher“/„Flach“, nur Umkreisen),
   setMode("orbit"|"chase"|"pilot"|"cine") (nur Gelände; „pilot“ = Pilotensicht: Kamera am Gleitschirm, Blick in Flugrichtung, Kurs/Nick/Rollen aus GsRechnung.pilotKamera, Ziehen schaut sich um;
   „cine“ = Kino, Tipp aufs Bild wechselt die Einstellung), setStyle("map"|"sat"), resize(), destroy(), state() → {t, idx, alt, vario, agl}.
   Zeichnet nur, was sich geändert hat (Bild auf Abruf, in der Wiedergabe mit requestAnimationFrame). Die Spur wird ausgedünnt (Douglas-Peucker in 3D, höchstens ~1400 Punkte): Flüge mit Sekundentakt und mehreren Stunden bleiben flüssig. */
(function (root) {
  "use strict";
  const KLASSE = ["#ffffff", "#3ddc84", "#ff5a5f"], // Variofarben: normal / steigt / sinkt stark (wie im Höhenprofil)
    varioCls = v => (v >= 0.5 ? 1 : v <= -2 ? 2 : 0);
  /* Spur-Darstellung: Vorgabe sind die Variofarben (Klasse aus dem Steigen); hooks.spur ersetzt sie (Klasse je Punkt, Farben, Strich, Breite) */
  function spurHelfer(hooks, vario) {
    const H = {
      sp: hooks.spur || null,
      cls(i) {
        return H.sp ? H.sp.cls[i] : varioCls(vario[i]);
      },
      farbe(c) {
        return H.sp ? H.sp.farben[c] || "#ffffff" : KLASSE[c];
      },
      strich(c) {
        return H.sp ? (H.sp.strich && H.sp.strich[c] ? [7, 6] : []) : [];
      },
      halo() {
        return (H.sp && H.sp.halo) || "rgba(0,0,0,.65)";
      },
      breite(c, d) {
        return H.sp && H.sp.breite && H.sp.breite[c] ? H.sp.breite[c] * (d / 3.5) : d;
      },
    };
    return H;
  }
  const G = () => root.GsRechnung;
  const TEX = {
    map: {url: (z, x, y) => `https://tile.openstreetmap.org/${z}/${x}/${y}.png`, attr: "© OpenStreetMap-Mitwirkende", art: "osm"},
    sat: {url: (z, x, y) => `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`, attr: "Esri, Maxar, Earthstar", art: "sat"},
    schnee: {url: null, attr: "", art: null}, // 2.54.1 (nur Ski): Schneelandschaft aus dem Höhenmodell, ohne Kartenbild
  };
  const lonOf = (x, z) => G().kachelLon(x, z),
    latOf = (y, z) => G().kachelLat(y, z);

  /* Kachel-Lader (2.51.0): Zwischenspeicher, direkt aus dem WebView, sonst über die Hülle; höchstens PARALLEL Abrufe gleichzeitig */
  const GsKacheln = {
    URL: {
      dem: (z, x, y) => `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png`,
      osm: TEX.map.url,
      sat: TEX.sat.url,
    },
    cache: {dem: "gelaende-v1", sat: "gelaende-v1", osm: "tiles-v1"},
    laeuft: 0,
    wartend: [],
    neu: 0,
    zaehler: {netz: 0, speicher: 0, huelle: 0},
    merken: () => (typeof MapKit === "undefined" || typeof MapKit.merken !== "function" ? true : MapKit.merken()),
    /* höchstens PARALLEL Abrufe gleichzeitig: weitere warten in der Reihe (schont Handy und Kartenserver) */
    async platz() {
      if (GsKacheln.laeuft >= G().KACHELN.PARALLEL) await new Promise(ok => GsKacheln.wartend.push(ok));
      GsKacheln.laeuft++;
    },
    frei() {
      GsKacheln.laeuft--;
      const w = GsKacheln.wartend.shift();
      if (w) w();
    },
    /* Nur für „gelaende-v1“: die ältesten fallen heraus (OSM-Kacheln kürzt MapKit.gemerkt selbst) */
    async kuerzen(max) {
      try {
        const c = await caches.open(GsKacheln.cache.dem),
          k = await c.keys(),
          lim = max == null ? G().KACHELN.MERKEN : max;
        for (const r of k.slice(0, Math.max(0, k.length - lim))) await c.delete(r);
        return Math.max(0, k.length - lim);
      } catch (e) {
        return 0;
      }
    },
    /* Antwort über die Hülle (Java, kein CORS): nur in der App; sonst null */
    async ueberHuelle(url) {
      if (!root.MTApp || typeof Native === "undefined") return null;
      const r = await Native.http({url, bin: true});
      if (!r || r.status >= 400 || !r.b64) return null;
      const bin = atob(r.b64),
        u8 = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
      GsKacheln.zaehler.huelle++;
      return new Response(u8, {status: 200, headers: {"Content-Type": /arcgisonline/.test(url) ? "image/jpeg" : "image/png"}});
    },
    async blob(art, z, x, y) {
      const url = GsKacheln.URL[art](z, x, y),
        name = GsKacheln.cache[art];
      let c = null;
      try {
        if (root.caches) c = await root.caches.open(name);
      } catch (e) {
        c = null;
      }
      let r = null;
      try {
        r = c ? await c.match(url) : null;
      } catch (e) {
        r = null;
      }
      if (r) {
        GsKacheln.zaehler.speicher++;
        return r.blob();
      }
      await GsKacheln.platz();
      try {
        const ac = new AbortController(),
          to = setTimeout(() => ac.abort(), 20000);
        try {
          r = await fetch(url, {mode: "cors", signal: ac.signal, referrerPolicy: "strict-origin-when-cross-origin"});
          GsKacheln.zaehler.netz++;
        } catch (e) {
          r = await GsKacheln.ueberHuelle(url); // CORS gesperrt oder Netzfehler im Browser: die Hülle versucht es noch einmal
          if (!r) throw new Error("Kachel nicht erreichbar");
        } finally {
          clearTimeout(to);
        }
        if (!r.ok) throw new Error("Kachel (HTTP " + r.status + ")");
        if (c && GsKacheln.merken() && !r.headers.get("X-MT-Offline")) {
          c.put(url, r.clone()).then(
            () => {
              if (art === "osm" && typeof MapKit !== "undefined" && MapKit.gemerkt) MapKit.gemerkt();
              else if (++GsKacheln.neu % 40 === 0) GsKacheln.kuerzen();
            },
            () => {}
          );
        }
        return await r.blob();
      } finally {
        GsKacheln.frei();
      }
    },
    /* Kachel als Bild mit Arbeitsspeicher-Begrenzung (2.53.0, wie TILES in Flugbuch): höchstens KACHELN.SPEICHER Kacheln (Versprechen) bleiben im Speicher, danach wird geleert; gilt für Karte und Satellit bis Stufe 18 */
    pool: new Map(),
    kachel(art, z, x, y) {
      const k = art + "/" + z + "/" + x + "/" + y;
      let p = GsKacheln.pool.get(k);
      if (!p) {
        if (GsKacheln.pool.size > G().KACHELN.SPEICHER) GsKacheln.pool.clear();
        p = GsKacheln.bild(art, z, x, y);
        GsKacheln.pool.set(k, p);
        p.catch(() => GsKacheln.pool.delete(k));
      }
      return p;
    },
    /* Kachel als Bild (aus einem Blob der eigenen Herkunft: zeichnet die Leinwand nicht „verschmutzt“, getImageData bleibt erlaubt) */
    async bild(art, z, x, y) {
      const b = await GsKacheln.blob(art, z, x, y);
      return new Promise((res, rej) => {
        const u = URL.createObjectURL(b),
          i = new Image();
        i.onload = () => (URL.revokeObjectURL(u), res(i));
        i.onerror = () => (URL.revokeObjectURL(u), rej(new Error("Kachel (kein Bild)")));
        i.src = u;
      });
    },
  };
  root.GsKacheln = GsKacheln;
  // ---- kleine Matrix-Hilfen (spaltenweise, wie WebGL) ----
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
    dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
    cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
    norm = a => {
      const l = Math.hypot(a[0], a[1], a[2]) || 1;
      return [a[0] / l, a[1] / l, a[2] / l];
    };
  const mul = (a, b) => {
    const o = new Float32Array(16);
    for (let c = 0; c < 4; c++)
      for (let r = 0; r < 4; r++) {
        let s = 0;
        for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k];
        o[c * 4 + r] = s;
      }
    return o;
  };
  const persp = (fov, asp, n, f) => {
    const t = 1 / Math.tan(fov / 2),
      o = new Float32Array(16);
    o[0] = t / asp;
    o[5] = t;
    o[10] = (f + n) / (n - f);
    o[11] = -1;
    o[14] = (2 * f * n) / (n - f);
    return o;
  };
  function lookAt(e, c, up) {
    const z = norm(sub(e, c)),
      x = norm(cross(up, z)),
      y = cross(z, x),
      o = new Float32Array(16);
    o[0] = x[0];
    o[4] = x[1];
    o[8] = x[2];
    o[12] = -dot(x, e);
    o[1] = y[0];
    o[5] = y[1];
    o[9] = y[2];
    o[13] = -dot(y, e);
    o[2] = z[0];
    o[6] = z[1];
    o[10] = z[2];
    o[14] = -dot(z, e);
    o[15] = 1;
    return o;
  }

  /* Gemeinsame Grundlage: Zeit, Wiedergabe, Gesten, Bild auf Abruf. cfg.draw() zeichnet; cfg.drag(dx, dy) dreht; cfg.zoom(f) zoomt. */
  function grundlage(self, o) {
    const {fixes, sum, overlay, hooks} = o,
      n = fixes.length;
    let t = fixes[sum.takeoffIdx].t,
      playing = false,
      raf = 0,
      pend = false,
      dead = false,
      lastPlay = 0;
    const tMin = fixes[sum.takeoffIdx].t,
      tMax = fixes[sum.landingIdx].t;
    const idxOf = tm => {
      let lo = 0,
        hi = n - 1;
      while (lo < hi) {
        const m = (lo + hi + 1) >> 1;
        if (fixes[m].t <= tm) lo = m;
        else hi = m - 1;
      }
      return lo;
    };
    self.speed = 60; // Flugsekunden pro Sekunde
    self.minT = tMin;
    self.maxT = tMax;
    self.getT = () => t;
    self.idxAt = idxOf;
    self.isDead = () => dead;
    self.setT = ms => {
      t = Math.max(tMin, Math.min(tMax, ms));
      self.redraw();
    };
    /* 3.109.0 Zeit setzen und sofort zeichnen (Tagesfilm: ein Bild je Schritt der Film-Uhr, kein zweites Bild über redraw) */
    self.setTNow = ms => {
      t = Math.max(tMin, Math.min(tMax, ms));
      if (!dead && !playing) o.paint();
    };
    self.redraw = () => {
      if (dead || pend || playing) return;
      pend = true;
      requestAnimationFrame(() => {
        pend = false;
        if (!dead && !playing) o.paint();
      });
    };
    self.now = () => {
      // sofort zeichnen (Tests, erste Anzeige)
      if (!dead) o.paint();
    };
    self.play = on => {
      if (on === playing) return;
      playing = on;
      cancelAnimationFrame(raf);
      if (!on) {
        o.paint();
        return;
      }
      if (t >= tMax) t = tMin;
      lastPlay = performance.now();
      const step = now => {
        if (!playing || dead) return;
        t += self.speed * Math.min(100, now - lastPlay);
        lastPlay = now;
        if (t >= tMax) {
          t = tMax;
          playing = false;
          o.paint();
          if (hooks.onStop) hooks.onStop();
          return;
        }
        o.paint();
        raf = requestAnimationFrame(step);
      };
      raf = requestAnimationFrame(step);
    };
    self.isPlaying = () => playing;
    self.destroy = () => {
      dead = true;
      playing = false;
      cancelAnimationFrame(raf);
    };
    // Gesten: ein Finger/Maus dreht und neigt, zwei Finger zoomen; Rad zoomt; Tasten wie die Knöpfe
    const ptrs = new Map();
    let lastD = 0,
      lastTap = 0,
      downP = null;
    overlay.addEventListener("pointerdown", e => {
      try {
        overlay.setPointerCapture(e.pointerId);
      } catch (x) {
        /* egal */
      }
      downP = ptrs.size === 0 ? [e.clientX, e.clientY] : null; // Tipp: ein Finger, kaum bewegt (beim Kino die nächste Einstellung)
      ptrs.set(e.pointerId, [e.clientX, e.clientY]);
      lastD = 0;
    });
    overlay.addEventListener("pointermove", e => {
      const p = ptrs.get(e.pointerId);
      if (!p) return;
      if (ptrs.size === 1) {
        o.drag(e.clientX - p[0], e.clientY - p[1]);
        ptrs.set(e.pointerId, [e.clientX, e.clientY]);
      } else {
        ptrs.set(e.pointerId, [e.clientX, e.clientY]);
        const [u, v] = [...ptrs.values()],
          d = Math.hypot(u[0] - v[0], u[1] - v[1]);
        if (lastD) o.zoom(d / lastD);
        lastD = d;
      }
    });
    const up = e => {
      const tipp = e.type === "pointerup" && downP && ptrs.size === 1 && Math.hypot(e.clientX - downP[0], e.clientY - downP[1]) < 8;
      ptrs.delete(e.pointerId);
      lastD = 0;
      downP = null;
      if (tipp && o.tap) {
        // 3.109.0: Doppeltipp erkennen und den Tippunkt (Leinwandkoordinaten) mitgeben (Tagesübersicht: Abfahrt wählen, Doppeltipp setzt die Ansicht zurück)
        const now = Date.now(),
          dbl = now - lastTap < 320,
          rc = overlay.getBoundingClientRect();
        lastTap = dbl ? 0 : now;
        o.tap(dbl, e.clientX - rc.left, e.clientY - rc.top);
      }
    };
    overlay.addEventListener("pointerup", up);
    overlay.addEventListener("pointercancel", up);
    overlay.addEventListener(
      "wheel",
      e => {
        e.preventDefault();
        o.zoom(e.deltaY < 0 ? 1.15 : 0.87);
      },
      {passive: false}
    );
    self.zoomBy = f => o.zoom(f);
    self.turn = (dyaw, dpitch) => o.turnBy(dyaw, dpitch);
    return {idxOf, time: () => t, isDead: () => dead};
  }

  /* Bildzustand für die Anzeige: Zeit seit Start, Höhe, Steigen, Höhe über Grund (nur Gelände) */
  function zustand(fixes, vario, sum, t, idxOf, agl) {
    const i = idxOf(t);
    return {t, idx: i, sec: Math.round((t - fixes[sum.takeoffIdx].t) / 1000), alt: fixes[i].alt, vario: vario[i], agl};
  }

  /* =======================  Einfache Ansicht (Canvas 2D)  ======================= */
  function GsView3D(canvas, fixes, vario, sum, hooks) {
    hooks = hooks || {};
    const SPH = spurHelfer(hooks, vario),
      self = this,
      ctx = canvas.getContext("2d"),
      n = fixes.length,
      lat0 = fixes[0].lat,
      lon0 = fixes[0].lon,
      kx = 111320 * Math.cos((lat0 * Math.PI) / 180),
      ky = 111320,
      pts = fixes.map(f => [(f.lon - lon0) * kx, (f.lat - lat0) * ky, f.alt]);
    let minX = 1e9,
      maxX = -1e9,
      minY = 1e9,
      maxY = -1e9,
      minZ = 1e9,
      maxZ = -1e9;
    for (let i = sum.takeoffIdx; i <= sum.landingIdx; i++) {
      const p = pts[i];
      minX = Math.min(minX, p[0]);
      maxX = Math.max(maxX, p[0]);
      minY = Math.min(minY, p[1]);
      maxY = Math.max(maxY, p[1]);
      minZ = Math.min(minZ, p[2]);
      maxZ = Math.max(maxZ, p[2]);
    }
    const cx = (minX + maxX) / 2,
      cy = (minY + maxY) / 2,
      cz = (minZ + maxZ) / 2,
      span = Math.max(maxX - minX, maxY - minY, 1),
      zex = Math.max(1.5, Math.min(4, span / Math.max(maxZ - minZ, 1) / 3)); // Überhöhung
    let yaw = -0.6,
      pitch = 0.9,
      zoom = 1,
      W = 0,
      H = 0,
      dpr = 1;
    const size = () => {
      dpr = window.devicePixelRatio || 1;
      const r = canvas.getBoundingClientRect();
      W = r.width;
      H = r.height;
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
    };
    const proj = (x, y, z) => {
      x -= cx;
      y -= cy;
      z = (z - cz) * zex;
      const c = Math.cos(yaw),
        s = Math.sin(yaw),
        rx = x * c - y * s,
        ry = x * s + y * c,
        cp = Math.cos(pitch),
        sp = Math.sin(pitch),
        sy = ry * sp + z * cp,
        sc = (Math.min(W, H) / (span * 1.5)) * zoom;
      return [W / 2 + rx * sc, H * 0.55 - sy * sc];
    };
    const takeoff = sum.takeoffIdx,
      landing = sum.landingIdx,
      stp = Math.max(1, Math.ceil((landing - takeoff) / 1200)); // viele Punkte: nur jeden stp-ten zeichnen
    let base = {
      idxOf: null,
    };
    let ueb = null; // 3.109.0 Tagesübersicht (wie GsTerrain3D.setUebersicht, ohne Gelände): ganze Spur, gewählte Abfahrt gelb unterlegt, keine Marke der aktuellen Stelle
    function paint() {
      if (!W) size();
      if (!W || !H) return;
      const tn = base.time(),
        end = ueb ? landing : base.idxOf(tn),
        fr = !ueb && end < n - 1 && fixes[end + 1].t > fixes[end].t ? (tn - fixes[end].t) / (fixes[end + 1].t - fixes[end].t) : 0,
        cur = end < n - 1 && !ueb ? [0, 1, 2].map(k => pts[end][k] + (pts[end + 1][k] - pts[end][k]) * fr) : pts[end].slice();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
      // Bodenraster
      const raw = span / 3,
        mag = Math.pow(10, Math.floor(Math.log10(raw))),
        g = mag * (raw / mag > 5 ? 5 : raw / mag > 2 ? 2 : 1),
        ext = Math.ceil((span * 0.8) / g) * g;
      ctx.strokeStyle = "rgba(255,255,255,.14)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let u = -ext; u <= ext; u += g) {
        let a = proj(cx + u, cy - ext, minZ),
          b = proj(cx + u, cy + ext, minZ);
        ctx.moveTo(a[0], a[1]);
        ctx.lineTo(b[0], b[1]);
        a = proj(cx - ext, cy + u, minZ);
        b = proj(cx + ext, cy + u, minZ);
        ctx.moveTo(a[0], a[1]);
        ctx.lineTo(b[0], b[1]);
      }
      ctx.stroke();
      // Schatten (Spur auf dem Boden)
      ctx.strokeStyle = "rgba(0,0,0,.4)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let i = takeoff; i <= end; i += stp) {
        const p = proj(pts[i][0], pts[i][1], minZ);
        if (i === takeoff) ctx.moveTo(p[0], p[1]);
        else ctx.lineTo(p[0], p[1]);
      }
      const sh = proj(cur[0], cur[1], minZ);
      ctx.lineTo(sh[0], sh[1]);
      ctx.stroke();
      // Senkrechte Linien
      ctx.strokeStyle = "rgba(255,255,255,.1)";
      ctx.beginPath();
      for (let i = takeoff; i <= end; i += 30 * stp) {
        const a = proj(pts[i][0], pts[i][1], pts[i][2]),
          b = proj(pts[i][0], pts[i][1], minZ);
        ctx.moveTo(a[0], a[1]);
        ctx.lineTo(b[0], b[1]);
      }
      ctx.stroke();
      if (ueb && ueb.sel) {
        // gewählte Abfahrt: dunkler Rand und gelber Streifen unter der Spur
        for (const [fb, lw] of [["rgba(0,0,0,.6)", 11], ["#ffd400", 7]]) {
          ctx.strokeStyle = fb;
          ctx.lineWidth = lw;
          ctx.lineCap = "round";
          ctx.setLineDash([]);
          ctx.beginPath();
          for (let i = Math.max(takeoff, ueb.sel[0]); i <= Math.min(landing, ueb.sel[1]); i++) {
            const p = proj(pts[i][0], pts[i][1], pts[i][2]);
            if (i === Math.max(takeoff, ueb.sel[0])) ctx.moveTo(p[0], p[1]);
            else ctx.lineTo(p[0], p[1]);
          }
          ctx.stroke();
        }
      }
      // Flugbahn in Variofarben (je Farbklasse zusammenhängend)
      ctx.lineWidth = 3;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      let prev = proj(pts[takeoff][0], pts[takeoff][1], pts[takeoff][2]),
        run = -1,
        pen = false;
      for (let i = takeoff + stp; i <= end + stp - 1; i += stp) {
        const k = Math.min(i, end),
          p = proj(pts[k][0], pts[k][1], pts[k][2]),
          c = SPH.cls(k);
        if (c !== run || !pen) {
          if (pen) ctx.stroke();
          ctx.strokeStyle = SPH.farbe(c);
          ctx.setLineDash(SPH.strich(c));
          ctx.lineWidth = SPH.breite(c, 3);
          ctx.beginPath();
          ctx.moveTo(prev[0], prev[1]);
          run = c;
          pen = true;
        }
        ctx.lineTo(p[0], p[1]);
        prev = p;
        if (k === end) break;
      }
      const cp = proj(cur[0], cur[1], cur[2]);
      if (pen) {
        if (!ueb) ctx.lineTo(cp[0], cp[1]);
        ctx.stroke();
      }
      ctx.setLineDash([]);
      // Start und aktuelle Position
      const s0 = proj(pts[takeoff][0], pts[takeoff][1], pts[takeoff][2]);
      ctx.fillStyle = "#9fb";
      ctx.beginPath();
      ctx.arc(s0[0], s0[1], 5, 0, 7);
      ctx.fill();
      if (!ueb) {
        ctx.fillStyle = "#ffb703";
        ctx.strokeStyle = "#fff";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(cp[0], cp[1], 7, 0, 7);
        ctx.fill();
        ctx.stroke();
      }
      if (hooks.onFrame) hooks.onFrame(zustand(fixes, vario, sum, tn, base.idxOf, null));
    }
    base = grundlage(self, {
      fixes,
      sum,
      overlay: canvas,
      hooks,
      paint,
      drag: (dx, dy) => {
        yaw += dx * 0.01;
        pitch = Math.max(0.1, Math.min(1.5, pitch + dy * 0.006));
        self.redraw();
      },
      zoom: f => {
        zoom = Math.max(0.4, Math.min(6, zoom * f));
        self.redraw();
      },
      turnBy: (dy, dp) => {
        yaw += dy;
        pitch = Math.max(0.1, Math.min(1.5, pitch + dp));
        self.redraw();
      },
      tap: (dbl, px, py) => {
        if (!ueb) return;
        if (dbl) self.resetView();
        else if (hooks.onTap) hooks.onTap(self.pick(px, py));
      },
    });
    self.kind = "simple";
    self.setUebersicht = o => {
      if (!hooks.ski) return;
      ueb = o ? {sel: o.sel || null, fokus: o.fokus != null ? o.fokus : null} : null;
      self.redraw();
    };
    self.getUebersicht = () => (ueb ? {sel: ueb.sel ? ueb.sel.slice() : null, fokus: ueb.fokus} : null);
    self.setFilm = () => {};
    self.setKinoUhr = () => {};
    self.setView = (v, still) => {
      if (v.yaw !== undefined) yaw = v.yaw;
      if (v.pitch !== undefined) pitch = Math.max(0.1, Math.min(1.5, v.pitch));
      if (v.zoom !== undefined) zoom = Math.max(0.4, Math.min(6, v.zoom));
      if (!still) self.redraw();
    };
    self.pick = (px, py, maxD = 26) => {
      if (!hooks.ski || !hooks.abschnitt) return null;
      let best = null,
        pa = null;
      for (let i = takeoff; i <= landing; i++) {
        const ab = hooks.abschnitt(i) === 0,
          q = ab ? proj(pts[i][0], pts[i][1], pts[i][2]) : null,
          nr = hooks.abfahrtNr ? hooks.abfahrtNr(i) : 0;
        if (ab && pa && hooks.abschnitt(i - 1) === 0 && (!hooks.abfahrtNr || nr === hooks.abfahrtNr(i - 1))) {
          const dx = q[0] - pa[0],
            dy = q[1] - pa[1],
            L = dx * dx + dy * dy,
            u = L ? Math.max(0, Math.min(1, ((px - pa[0]) * dx + (py - pa[1]) * dy) / L)) : 0,
            d = Math.hypot(px - pa[0] - u * dx, py - pa[1] - u * dy);
          if (d <= maxD && (!best || d < best.d)) best = {nr, i: u < 0.5 ? i - 1 : i, d};
        }
        pa = q;
      }
      return best;
    };
    self.setSpur = sp => {
      SPH.sp = sp || null;
      self.redraw();
    };
    self.exaggeration = zex;
    self.setMode = () => {};
    self.setStyle = () => {};
    self.resetView = () => {
      yaw = -0.6;
      pitch = 0.9;
      zoom = 1;
      self.redraw();
    };
    self.resize = () => {
      const r = canvas.getBoundingClientRect(),
        d = window.devicePixelRatio || 1;
      if (Math.abs(r.width - W) < 0.5 && Math.abs(r.height - H) < 0.5 && d === dpr && canvas.width === Math.round(W * dpr)) return; // nichts geändert
      size();
      self.redraw();
    };
    self.state = () => zustand(fixes, vario, sum, base.time(), base.idxOf, null);
    self.getView = () => ({yaw, pitch, zoom});
    self.size = size;
    size();
    self.redraw();
  }

  /* =======================  Geländeansicht (WebGL)  =======================
     2.53.0: nach der App „Flugbuch“ (terrain3d.js): feines Netz im Fluggebiet (innen) UND gröbere, deutlich größere Umgebung (außen, wird im Hintergrund nachgeladen, mit Loch im Innennetz und Nebel),
     Mipmaps und anisotrope Filterung, dazu zwei scharfe Bodenbilder (Stufe 17 und 18, je 4 × 4 Kacheln), die dem Piloten folgen. Kameras: Umkreisen, Verfolger, Kino (js/v-kamera3d.js) und Pilotensicht. */
  /* Winterlook der Ski-Ansicht (2.54.1): Fragment-Shader mit Schnee, Hillshade aus der wahren Neigung (vn = Normale ohne Überhöhung; für das Licht wird die Überhöhung zef nachgerechnet),
     steilen Flanken als Fels (ab etwa 38° Neigung, voll ab 55°), Wald unterhalb der Baumgrenze (nur ohne Kartenbild), Feinstruktur nur in der Nähe, Dunst zur Himmelsfarbe. dk = 1 nachts. Karte und Satellit
     (hasTex) werden stark entsättigt und aufgehellt nur noch als Orientierung (dunkle Stellen dunkeln den Schnee ab) darübergelegt. Die Flug-Ansicht benutzt weiter ihren eigenen Shader. */
  const FRAG_SKI = [
    "#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif",
    "varying vec2 vt;varying vec3 vn;varying float vh;varying vec2 vw;varying float vd;uniform sampler2D s;uniform sampler2D d1;uniform sampler2D d2;uniform float hasTex;uniform float a1;uniform float a2;uniform float fog;uniform float zef;uniform float dk;uniform vec4 r1;uniform vec4 r2;uniform vec4 hole;uniform vec3 sky;uniform vec3 sunv;uniform vec3 eyep;",
    "float fp;",
    "float edge(vec2 u){vec2 q=min(u,1.0-u);return smoothstep(0.0,0.12,min(q.x,q.y));}",
    "float hsh(vec2 p){vec3 q=fract(vec3(p.xyx)*0.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}",
    "float vno(vec2 p){vec2 i=floor(p);vec2 f=fract(p);f=f*f*(3.0-2.0*f);return mix(mix(hsh(i),hsh(i+vec2(1.0,0.0)),f.x),mix(hsh(i+vec2(0.0,1.0)),hsh(i+vec2(1.0,1.0)),f.x),f.y);}",
    // Rauschen der Größe sc (m); verschwindet (0,5), sobald ein Bildpunkt (fp, m auf dem Boden) zu grob dafür ist: kein Flimmern in der Ferne und an flachen Blickwinkeln
    "float nz(float sc){return mix(0.5,vno(vw/sc),1.0-smoothstep(sc*0.18,sc*0.45,fp));}",
    "void main(){if(hole.z>hole.x&&vw.x>hole.x&&vw.x<hole.z&&vw.y>hole.y&&vw.y<hole.w)discard;",
    "vec3 n0=normalize(vn);vec3 ne=normalize(vec3(n0.xy*zef,n0.z));float lit=smoothstep(0.0,0.86,dot(ne,sunv));",
    "vec3 ev=eyep-vec3(vw,vh);float ed=length(ev);fp=vd*0.0024/max(abs(dot(ev/ed,n0)),0.10);float dm=mix(1.0,0.4,dk);",
    "vec3 litC=mix(vec3(1.0,0.99,0.965),vec3(0.34,0.41,0.57),dk);vec3 shC=mix(vec3(0.52,0.63,0.84),vec3(0.09,0.12,0.24),dk);vec3 col=mix(shC,litC,lit);",
    "col+=((nz(41.0)-0.5)*0.07+(nz(8.3)-0.5)*0.06+(nz(1.9)-0.5)*0.05)*dm;",
    // wahre Neigung: Schnee haftet bis etwa 45°, Fels ab etwa 55° (cos 0,57), dazwischen Flecken
    "float steep=1.0-smoothstep(0.42,0.72,n0.z);",
    "if(hasTex>0.5){vec3 tx=texture2D(s,vt).rgb;",
    "if(a1>0.0){vec2 u=vec2((vw.x-r1.x)*r1.z,(r1.y-vw.y)*r1.w);tx=mix(tx,texture2D(d1,u).rgb,edge(u)*a1);}",
    "if(a2>0.0){vec2 u=vec2((vw.x-r2.x)*r2.z,(r2.y-vw.y)*r2.w);tx=mix(tx,texture2D(d2,u).rgb,edge(u)*a2);}",
    "float gl=dot(tx,vec3(0.299,0.587,0.114));float feat=clamp((gl-0.26)/0.5,0.0,1.0);vec3 ds=mix(vec3(gl),tx,0.14);",
    "col=col*mix(0.62,1.0,feat);col=mix(col,ds*mix(0.55,1.0,lit),0.12*(1.0-0.5*feat));",
    "}else{float fz=1.0-smoothstep(1650.0,2150.0,vh);float cl=nz(130.0)*0.6+nz(37.0)*0.4;",
    "float fo=smoothstep(0.55,0.67,cl)*fz*(1.0-steep)*smoothstep(0.12,0.4,fp);",
    "float sp=smoothstep(0.47,0.68,nz(2.1)*0.55+nz(0.8)*0.45);float spk=mix(0.14,sp,1.0-smoothstep(0.5,1.6,fp));",
    "vec3 fc=mix(vec3(0.13,0.22,0.22),vec3(0.04,0.07,0.12),dk)*mix(0.7,1.0,lit);col=mix(col,fc,fo*spk*0.8);}",
    "float rk=smoothstep(0.38,0.62,steep*1.25+(nz(11.0)*0.6+nz(2.7)*0.4-0.5)*0.9);",
    "vec3 rc=mix(vec3(0.30,0.29,0.31),vec3(0.62,0.60,0.59),lit)*(0.68+0.65*nz(6.3))*(0.84+0.32*nz(27.0));rc=mix(rc,rc*0.35,dk);col=mix(col,rc,rk);",
    "gl_FragColor=vec4(mix(col,sky,1.0-exp(-vd*fog)),1.0);}",
  ].join("\n");
  /* Himmelskuppel (Ski): Verlauf vom Horizontdunst zum Zenit, gezeichnet vor dem Gelände */
  const VERT_HIMMEL = "attribute vec2 q;varying vec2 vq;void main(){vq=q;gl_Position=vec4(q,1.0,1.0);}";
  const FRAG_HIMMEL = [
    "#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif",
    "varying vec2 vq;uniform vec3 cf;uniform vec3 cr;uniform vec3 cu;uniform vec2 tn;uniform vec3 hz;uniform vec3 zn;uniform vec3 sun;uniform float dk;",
    "void main(){vec3 d=normalize(cf+cr*vq.x*tn.x+cu*vq.y*tn.y);float e=smoothstep(0.0,0.75,d.z);vec3 c=mix(hz,zn,pow(e,0.7));",
    "float g=pow(max(dot(d,sun),0.0),28.0);c+=g*mix(vec3(0.16,0.13,0.07),vec3(0.05,0.06,0.09),dk);gl_FragColor=vec4(c,1.0);}",
  ].join("\n");
  const HIMMEL_HELL = {hz: [0.85, 0.9, 0.96], zn: [0.42, 0.6, 0.86]},
    HIMMEL_NACHT = {hz: [0.1, 0.14, 0.24], zn: [0.014, 0.028, 0.075]};
  const SONNE = (() => {
    const v = [-0.5, 0.45, 0.62],
      l = Math.hypot(v[0], v[1], v[2]);
    return v.map(x => x / l);
  })();

  function GsTerrain3D(canvas, overlay, fixes, vario, sum, hooks) {
    hooks = hooks || {};
    const self = this,
      n = fixes.length,
      lat0 = fixes[0].lat,
      lon0 = fixes[0].lon,
      ky = 111320,
      kx = 111320 * Math.cos((lat0 * Math.PI) / 180),
      pts = fixes.map(f => [(f.lon - lon0) * kx, (f.lat - lat0) * ky, f.alt]),
      SPH = spurHelfer(hooks, vario),
      SKI = !!hooks.ski, // 2.54.1: Ski am Boden (Winterlook, Bodenkameras, Spur auf dem Schnee)
      KAM = Object.assign({skala: 1, auge: 2}, hooks.kamera || {});
    // ---- Flugspur ausdünnen (Douglas-Peucker in 3D, Meter), höchstens ~1400 Punkte; je Abschnitt Farbklasse nach mittlerem Steigen (mit hooks.spur: Klasse der Punkte, an jeder Klassengrenze ein Spurpunkt) ----
    const trkBauen = () => {
      const i0 = sum.takeoffIdx,
        i1 = Math.min(sum.landingIdx, n - 1),
        keep = new Uint8Array(n);
      const dp = tol => {
        keep.fill(0);
        keep[i0] = keep[i1] = 1;
        const st = [[i0, i1]];
        while (st.length) {
          const [i, j] = st.pop();
          if (j - i < 2) continue;
          const A = pts[i],
            B = pts[j],
            dx = B[0] - A[0],
            dy = B[1] - A[1],
            dz = B[2] - A[2],
            L = dx * dx + dy * dy + dz * dz;
          let md = 0,
            mi = -1;
          for (let k = i + 1; k < j; k++) {
            const P = pts[k];
            let t = L ? ((P[0] - A[0]) * dx + (P[1] - A[1]) * dy + (P[2] - A[2]) * dz) / L : 0;
            t = t < 0 ? 0 : t > 1 ? 1 : t;
            const d = Math.hypot(P[0] - A[0] - t * dx, P[1] - A[1] - t * dy, (P[2] - A[2] - t * dz) * 1.5);
            if (d > md) {
              md = d;
              mi = k;
            }
          }
          if (md > tol && mi > 0) {
            keep[mi] = 1;
            st.push([i, mi], [mi, j]);
          }
        }
        if (SPH.sp) for (let k = i0 + 1; k <= i1; k++) if (SPH.cls(k) !== SPH.cls(k - 1)) keep[k - 1] = keep[k] = 1; // Klassengrenzen (Gefälle, Lift …) bleiben scharf
        let c = 0;
        for (let k = i0; k <= i1; k++) c += keep[k];
        return c;
      };
      let tol = 1.2;
      while (dp(tol) > 1400 && tol < 80) tol *= 1.35;
      const idx = [];
      for (let k = i0; k <= i1; k++) if (keep[k]) idx.push(k);
      return idx;
    };
    const trkKlassen = trk => {
      const o = new Uint8Array(Math.max(0, trk.length - 1));
      for (let k = 0; k < o.length; k++) {
        if (SPH.sp) {
          o[k] = SPH.cls(trk[k]);
          continue;
        }
        let s2 = 0,
          c = 0;
        for (let i = trk[k]; i <= trk[k + 1]; i++) {
          s2 += vario[i];
          c++;
        }
        o[k] = varioCls(s2 / c);
      }
      return o;
    };
    let trk = trkBauen(),
      trkCls = trkKlassen(trk);
    let ready = false,
      W = 0,
      H = 0,
      dpr = 1,
      style = hooks.style && TEX[hooks.style] && (SKI || hooks.style !== "schnee") ? hooks.style : SKI ? "schnee" : "map",
      zex = SKI && KAM.zex ? KAM.zex : 1.5,
      mode = "orbit",
      dprCap = 2,
      ftAvg = 0,
      ftN = 0,
      frameLast = 0,
      bankS = 0,
      hdg = 0,
      pil = null, // Pilotensicht: {kurs, nick, rollen} (nachgeführt), pilT: Zeit des letzten Bildes, look*: Umschauen per Ziehen/Pfeiltasten, pilCam: letzter Kamerazustand (Tests)
      pilT = 0,
      pilLast = 0,
      pilNach = false,
      pilSpiel = false,
      lookYaw = 0,
      lookPitch = 0,
      pilCam = null,
      lastCam = null,
      ueb = null, // 3.109.0 Tagesübersicht (nur Ski): {sel: [i0, i1] | null, fokus: Punktindex | null}; ganze Spur, keine Figur, Umkreisen um die Mitte oder die gewählte Abfahrt
      filmSpeed = 0, // 3.109.0 Tagesfilm: Zeitraffer-Faktor (Aufzeichnungssekunden je Filmsekunde); > 0 behandelt die Kameras wie bei einer Wiedergabe mit diesem Tempo
      projFn = null,
      figurN = 0;
    const UEB_ANSICHT = {yaw: 0.6, pitch: 0.8, zoom: 1.2},
      spd = () => (filmSpeed > 0 ? filmSpeed : self.speed);
    let mastPx = 0, lastEyeR = null, testModus = 0, testPunkte = false, spurProbe = []; // (Test) 1 nur Seile und Masten, 2 nur die Spur zeichnen
    let skyProg = null, skyBuf = null, hovA = null, masten = [], mastN = 0, seile = [], seilF = null, seilK = null, wL = null, seilR = null, seilSicht = {ok: 0, weg: 0};
    const SEIL_MIN = 6, SEIL_SAG = 0.5, MAST_H = 8, MAST_MAX = 18; // Seil: Mindesthöhe über dem Gelände (m), Durchhang nach unten (m), Anfangshöhe und Höchstgrenze der Masten (m)
    // Ski: Himmelskuppel, Höhe der Spur über dem Schnee je Messpunkt
    const SU = {};
    let gl, prog, inner = null, outer = null, minZ = 1e9, maxZ = -1e9, cx = 0, cy = 0, span = 1, midZ = 0, maxTex = 2048, MAXG = 250, mvp = null;
    const U = {},
      DET = G().KACHELN.DET_Z.map(z => ({z, tex: null, rect: null, key: "", bad: "", busy: false, on: false, X: 0, Y: 0, st: ""}));

    // ---- Ausdehnung des Flugs ----
    const geb = G().gebiet(fixes, sum.takeoffIdx, sum.landingIdx);

    const size = () => {
      dpr = Math.min(window.devicePixelRatio || 1, dprCap);
      const r = canvas.getBoundingClientRect();
      W = r.width;
      H = r.height;
      for (const k of [canvas, overlay]) {
        k.width = Math.round(W * dpr);
        k.height = Math.round(H * dpr);
      }
      if (gl) gl.viewport(0, 0, canvas.width, canvas.height);
    };

    /** Höhenmodell für ein Gebiet laden und als Gitter aufbereiten. plan = GsRechnung.demPlan / aussenPlan, maxG = Gitterpunkte je Seite. */
    async function makeMesh(plan, maxG) {
      const {zd, tx0, ty0, tw, th} = plan,
        dem = document.createElement("canvas");
      dem.width = tw * 256;
      dem.height = th * 256;
      const dc = dem.getContext("2d", {willReadFrequently: true});
      await Promise.all(
        [...Array(tw * th)].map(async (_, k) => {
          const x = tx0 + (k % tw),
            y = ty0 + Math.floor(k / tw);
          dc.drawImage(await GsKacheln.bild("dem", zd, x, y), (x - tx0) * 256, (y - ty0) * 256);
        })
      );
      const px = dc.getImageData(0, 0, dem.width, dem.height).data,
        gnx = Math.min(maxG, tw * 256),
        gny = Math.min(maxG, th * 256),
        hgt = new Float32Array(gnx * gny),
        xs = new Float32Array(gnx),
        ys = new Float32Array(gny);
      const e = (x, y) => {
        const i = (y * dem.width + x) * 4;
        return px[i] * 256 + px[i + 1] + px[i + 2] / 256 - 32768;
      };
      const sample = (u, v) => {
        // u, v in 0..1 über das Kachelfeld
        const fx = u * (dem.width - 1),
          fy = v * (dem.height - 1),
          x0 = Math.floor(fx),
          y0 = Math.floor(fy),
          x1 = Math.min(dem.width - 1, x0 + 1),
          y1 = Math.min(dem.height - 1, y0 + 1),
          tx = fx - x0,
          ty = fy - y0;
        return (e(x0, y0) * (1 - tx) + e(x1, y0) * tx) * (1 - ty) + (e(x0, y1) * (1 - tx) + e(x1, y1) * tx) * ty;
      };
      for (let i = 0; i < gnx; i++) xs[i] = (lonOf(tx0 + (i / (gnx - 1)) * tw, zd) - lon0) * kx;
      for (let j = 0; j < gny; j++) ys[j] = (latOf(ty0 + (j / (gny - 1)) * th, zd) - lat0) * ky;
      let mn = 1e9,
        mxz = -1e9;
      for (let j = 0; j < gny; j++)
        for (let i = 0; i < gnx; i++) {
          const h = sample(i / (gnx - 1), j / (gny - 1));
          hgt[j * gnx + i] = h;
          if (h < mn) mn = h;
          if (h > mxz) mxz = h;
        }
      // Ecken: Position, Texturkoordinate, Normale (für die Schattierung)
      const inter = new Float32Array(gnx * gny * 8);
      for (let j = 0; j < gny; j++)
        for (let i = 0; i < gnx; i++) {
          const i0 = Math.max(0, i - 1),
            i1 = Math.min(gnx - 1, i + 1),
            j0 = Math.max(0, j - 1),
            j1 = Math.min(gny - 1, j + 1),
            hx = ((hgt[j * gnx + i1] - hgt[j * gnx + i0]) * (SKI ? 1 : zex)) / (xs[i1] - xs[i0] || 1), // Ski: wahre Neigung (die Überhöhung rechnet der Shader nach)
            hy = ((hgt[j1 * gnx + i] - hgt[j0 * gnx + i]) * (SKI ? 1 : zex)) / (ys[j1] - ys[j0] || -1),
            nn = norm([-hx, -hy, 1]),
            o = (j * gnx + i) * 8;
          inter[o] = xs[i];
          inter[o + 1] = ys[j];
          inter[o + 2] = hgt[j * gnx + i];
          inter[o + 3] = i / (gnx - 1);
          inter[o + 4] = j / (gny - 1);
          inter[o + 5] = nn[0];
          inter[o + 6] = nn[1];
          inter[o + 7] = nn[2];
        }
      return {zd, tx0, ty0, tw, th, gnx, gny, hgt, inter, x0: xs[0], x1: xs[gnx - 1], y0: ys[0], y1: ys[gny - 1], mn, mx: mxz, tex: null, texOk: false, hole: null};
    }
    function gpuMesh(M) {
      const {gnx, gny} = M,
        big = gnx * gny > 65535;
      M.buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, M.buf);
      gl.bufferData(gl.ARRAY_BUFFER, M.inter, gl.STATIC_DRAW);
      M.inter = null;
      const idx = big ? new Uint32Array((gnx - 1) * (gny - 1) * 6) : new Uint16Array((gnx - 1) * (gny - 1) * 6);
      let q = 0;
      for (let j = 0; j < gny - 1; j++)
        for (let i = 0; i < gnx - 1; i++) {
          const p0 = j * gnx + i,
            p1 = p0 + 1,
            p2 = p0 + gnx,
            p3 = p2 + 1;
          idx[q++] = p0;
          idx[q++] = p2;
          idx[q++] = p1;
          idx[q++] = p1;
          idx[q++] = p2;
          idx[q++] = p3;
        }
      M.idxBuf = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, M.idxBuf);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
      M.nIdx = idx.length;
      M.type = big ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT;
      M.tex = gl.createTexture();
    }
    function drawMesh(M) {
      gl.bindBuffer(gl.ARRAY_BUFFER, M.buf);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, M.idxBuf);
      gl.vertexAttribPointer(U.p, 3, gl.FLOAT, false, 32, 0);
      gl.vertexAttribPointer(U.t, 2, gl.FLOAT, false, 32, 12);
      gl.vertexAttribPointer(U.n, 3, gl.FLOAT, false, 32, 20);
      gl.bindTexture(gl.TEXTURE_2D, M.tex);
      gl.uniform1f(U.hasTex, M.texOk ? 1 : 0);
      const h = M.hole;
      gl.uniform4f(U.hole, h ? h[0] : 0, h ? h[1] : 0, h ? h[2] : 0, h ? h[3] : 0);
      gl.drawElements(gl.TRIANGLES, M.nIdx, M.type, 0);
    }
    // Textur eines Netzes: Karte bzw. Satellitenbild feiner als das Höhenmodell, begrenzt auf opt.seite Kacheln je Seite und opt.gesamt insgesamt (GsRechnung.texPlan)
    async function meshTex(M, st, opt) {
      if (st === "schnee") return {tc: null, texOk: false, zt: 0, schnee: true}; // Ski „Schnee“: kein Kartenbild, nichts zu laden
      const {tx0, ty0} = M,
        {zt, f, ttw, tth} = G().texPlan(M, maxTex, opt),
        tc = document.createElement("canvas");
      tc.width = ttw * 256;
      tc.height = tth * 256;
      const tcx = tc.getContext("2d");
      tcx.fillStyle = "#7a8f6a";
      tcx.fillRect(0, 0, tc.width, tc.height);
      let texOk = true;
      try {
        await Promise.all(
          [...Array(ttw * tth)].map(async (_, k) => {
            const x = tx0 * f + (k % ttw),
              y = ty0 * f + Math.floor(k / ttw);
            tcx.drawImage(await GsKacheln.bild(TEX[st].art, zt, x, y), (x - tx0 * f) * 256, (y - ty0 * f) * 256);
          })
        );
      } catch (e) {
        texOk = false;
      }
      if (texOk) {
        // auf Zweierpotenz skalieren, damit Mipmaps (scharf aus der Ferne, ohne Flimmern) möglich sind
        const pot = v => Math.min(maxTex, 2 ** Math.ceil(Math.log2(v))),
          pw = pot(tc.width),
          ph = pot(tc.height);
        if (pw === tc.width && ph === tc.height) return {tc, texOk, zt};
        const pc = document.createElement("canvas");
        pc.width = pw;
        pc.height = ph;
        const px2 = pc.getContext("2d");
        px2.imageSmoothingQuality = "high";
        px2.drawImage(tc, 0, 0, pw, ph);
        return {tc: pc, texOk, zt};
      }
      return {tc, texOk, zt};
    }
    function upload(t, tc, texOk) {
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, t);
      if (texOk) {
        try {
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, tc);
        } catch (e) {
          try {
            // zu wenig Speicher: halbe Auflösung versuchen
            const hc = document.createElement("canvas");
            hc.width = Math.max(256, tc.width >> 1);
            hc.height = Math.max(256, tc.height >> 1);
            hc.getContext("2d").drawImage(tc, 0, 0, hc.width, hc.height);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, hc);
          } catch (e2) {
            texOk = false;
          }
        }
      }
      if (!texOk) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([120, 140, 110, 255]));
      let mip = false;
      if (texOk) {
        try {
          gl.generateMipmap(gl.TEXTURE_2D);
          mip = true;
        } catch (e) {
          mip = false;
        }
      }
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      const ani = gl.getExtension("EXT_texture_filter_anisotropic") || gl.getExtension("WEBKIT_EXT_texture_filter_anisotropic");
      if (ani && texOk) gl.texParameterf(gl.TEXTURE_2D, ani.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(16, gl.getParameter(ani.MAX_TEXTURE_MAX_ANISOTROPY_EXT) || 1));
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return texOk;
    }
    /** Scharfes Bodenbild um den Piloten (4 × 4 Kacheln der Stufe L.z) nachladen, wenn er den mittleren Bereich verlässt. */
    async function detUpdate(L, lon, lat) {
      if (L.busy || style === "schnee") return;
      const pl = G().detPlan(lon, lat, L.z, L.on && L.st === style ? L : null);
      if (pl.bleibt) return;
      const {X, Y} = pl,
        st = style,
        key = st + L.z + "/" + X + "/" + Y;
      if (key === L.key || key === L.bad) return;
      L.busy = true;
      try {
        const cv = document.createElement("canvas");
        cv.width = cv.height = 1024;
        const c2 = cv.getContext("2d");
        await Promise.all(
          [...Array(16)].map(async (_, k) => {
            c2.drawImage(await GsKacheln.kachel(TEX[st].art, L.z, X + (k % 4), Y + (k >> 2)), (k % 4) * 256, (k >> 2) * 256);
          })
        );
        if (base.isDead() || st !== style) return;
        if (st === "sat") {
          // „Keine Bilddaten“-Kacheln sind einfarbig: dann lieber das gröbere Bild behalten
          const sc = document.createElement("canvas");
          sc.width = sc.height = 16;
          const s2 = sc.getContext("2d", {willReadFrequently: true});
          s2.drawImage(cv, 0, 0, 16, 16);
          const q = s2.getImageData(0, 0, 16, 16).data,
            gr = [];
          for (let i = 0; i < q.length; i += 4) gr.push(q[i + 1]);
          if (G().bildLeer(gr)) throw new Error("leer");
        }
        if (!L.tex) L.tex = gl.createTexture();
        if (!upload(L.tex, cv, true)) throw new Error("Textur");
        const xW = (lonOf(X, L.z) - lon0) * kx,
          yN = (latOf(Y, L.z) - lat0) * ky;
        L.rect = [xW, yN, 1 / ((lonOf(X + 4, L.z) - lon0) * kx - xW), 1 / (yN - (latOf(Y + 4, L.z) - lat0) * ky)];
        L.X = X;
        L.Y = Y;
        L.key = key;
        L.st = st;
        L.on = true;
        self.redraw();
      } catch (e) {
        L.bad = key;
      } finally {
        L.busy = false;
      }
    }
    /** Karte ↔ Satellit umschalten (Gelände bleibt). */
    self.setStyle = async st => {
      if (!ready || st === style || !TEX[st]) return;
      const r = await meshTex(inner, st);
      if (base.isDead()) return;
      if (!r.texOk && !r.schnee) {
        if (hooks.onStyleFail) hooks.onStyleFail(st);
        return;
      }
      style = st;
      inner.texOk = upload(inner.tex, r.tc, !r.schnee);
      self.texOk = inner.texOk || !!r.schnee;
      for (const L of DET) {
        L.on = false;
        L.key = L.bad = "";
      }
      self.redraw();
      if (outer) {
        const o = outer,
          r2 = await meshTex(o, st, G().AUSSEN_TEX);
        if (!base.isDead() && style === st) {
          o.texOk = upload(o.tex, r2.tc, r2.texOk);
          self.redraw();
        }
      }
    };
    self.getStyle = () => style;
    self.attribution = () => (TEX[style].attr ? TEX[style].attr + " · " : "") + "Höhen: AWS Terrain Tiles";

    async function build() {
      gl = canvas.getContext("webgl", {antialias: true, alpha: true, preserveDrawingBuffer: true});
      if (!gl) throw new Error("WebGL");
      const u32 = !!gl.getExtension("OES_element_index_uint");
      maxTex = Math.min(4096, gl.getParameter(gl.MAX_TEXTURE_SIZE) || 2048);
      MAXG = u32 ? 320 : 250; // Gitterpunkte je Seite (Uint16-Indizes erlauben nur 250)
      // Fluggebiet: höchstens 25 Höhenkacheln (GsRechnung.demPlan)
      const plan = G().demPlan(geb);
      if (plan.n > G().KACHELN.DEM_MAX) {
        // Auch bei Zoom 6 mehr als 25 Höhenkacheln (Flug über ein ganzes Land): kein Gelände, einfache Ansicht
        const e = new Error("Gebiet zu groß");
        e.gross = true;
        throw e;
      }
      const M = await makeMesh(plan, MAXG);
      if (base.isDead()) return;
      minZ = M.mn;
      maxZ = M.mx;
      const t0 = await meshTex(M, style);
      if (base.isDead()) return;
      // Zentrum / Größe
      let mnx = 1e9,
        mxx = -1e9,
        mny = 1e9,
        mxy = -1e9;
      for (let i = sum.takeoffIdx; i <= sum.landingIdx; i++) {
        mnx = Math.min(mnx, pts[i][0]);
        mxx = Math.max(mxx, pts[i][0]);
        mny = Math.min(mny, pts[i][1]);
        mxy = Math.max(mxy, pts[i][1]);
      }
      cx = (mnx + mxx) / 2;
      cy = (mny + mxy) / 2;
      span = Math.max(mxx - mnx, mxy - mny, 800);
      // WebGL
      const sh = (t, s) => {
        const o = gl.createShader(t);
        gl.shaderSource(o, s);
        gl.compileShader(o);
        if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o));
        return o;
      };
      prog = gl.createProgram();
      gl.attachShader(
        prog,
        sh(
          gl.VERTEX_SHADER,
          "attribute vec3 p;attribute vec2 t;attribute vec3 n;uniform mat4 m;uniform float ze;uniform float z0;varying vec2 vt;varying vec3 vn;varying float vh;varying vec2 vw;varying float vd;void main(){vt=t;vn=n;vh=p.z;vw=p.xy;gl_Position=m*vec4(p.xy,(p.z-z0)*ze,1.0);vd=gl_Position.w;}"
        )
      );
      gl.attachShader(
        prog,
        sh(
          gl.FRAGMENT_SHADER,
          SKI ? FRAG_SKI : "#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\nvarying vec2 vt;varying vec3 vn;varying float vh;varying vec2 vw;varying float vd;uniform sampler2D s;uniform sampler2D d1;uniform sampler2D d2;uniform float hasTex;uniform float zf0;uniform float zf1;uniform float a1;uniform float a2;uniform float fog;uniform vec4 r1;uniform vec4 r2;uniform vec4 hole;uniform vec3 sky;" +
            "float edge(vec2 u){vec2 q=min(u,1.0-u);return smoothstep(0.0,0.12,min(q.x,q.y));}" +
            "void main(){if(hole.z>hole.x&&vw.x>hole.x&&vw.x<hole.z&&vw.y>hole.y&&vw.y<hole.w)discard;" +
            "vec3 L=normalize(vec3(-0.5,-0.6,0.7));float l=0.45+0.75*max(dot(normalize(vn),L),0.0);vec3 tx=texture2D(s,vt).rgb;" +
            "if(a1>0.0){vec2 u=vec2((vw.x-r1.x)*r1.z,(r1.y-vw.y)*r1.w);tx=mix(tx,texture2D(d1,u).rgb,edge(u)*a1);}" +
            "if(a2>0.0){vec2 u=vec2((vw.x-r2.x)*r2.z,(r2.y-vw.y)*r2.w);tx=mix(tx,texture2D(d2,u).rgb,edge(u)*a2);}" +
            "vec3 base=mix(mix(vec3(0.35,0.5,0.3),vec3(0.62,0.58,0.5),clamp((vh-zf0)/(zf1-zf0),0.0,1.0)),tx,hasTex);gl_FragColor=vec4(mix(base*l,sky,1.0-exp(-vd*fog)),1.0);}"
        )
      );
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error("Shader");
      gl.useProgram(prog);
      for (const k of ["m", "ze", "z0", "hasTex", "zf0", "zf1", "a1", "a2", "fog", "r1", "r2", "hole", "sky", "s", "d1", "d2", "zef", "dk", "sunv", "eyep"]) U[k] = gl.getUniformLocation(prog, k);
      for (const k of ["p", "t", "n"]) {
        U[k] = gl.getAttribLocation(prog, k);
        gl.enableVertexAttribArray(U[k]);
      }
      gl.uniform1i(U.s, 0);
      gl.uniform1i(U.d1, 1);
      gl.uniform1i(U.d2, 2);
      if (SKI) {
        // Himmelskuppel: eigenes kleines Programm (ein Dreieck über den ganzen Bildschirm)
        skyProg = gl.createProgram();
        gl.attachShader(skyProg, sh(gl.VERTEX_SHADER, VERT_HIMMEL));
        gl.attachShader(skyProg, sh(gl.FRAGMENT_SHADER, FRAG_HIMMEL));
        gl.linkProgram(skyProg);
        if (!gl.getProgramParameter(skyProg, gl.LINK_STATUS)) throw new Error("Shader (Himmel)");
        for (const k of ["cf", "cr", "cu", "tn", "hz", "zn", "sun", "dk"]) SU[k] = gl.getUniformLocation(skyProg, k);
        SU.q = gl.getAttribLocation(skyProg, "q");
        skyBuf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, skyBuf);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
        gl.useProgram(prog);
      }
      gpuMesh(M);
      M.texOk = upload(M.tex, t0.tc, t0.texOk);
      self.texOk = M.texOk || style === "schnee";
      inner = M;
      if (SKI) {
        // Ski am Boden: jeder Messpunkt liegt auf dem Schnee des Geländemodells (+ 0,12 m); im Lift hängt er am Seil (+ 4,5 m, weich geblendet). Die Messwerte (Höhe, Gefälle, Geschwindigkeit) bleiben unverändert.
        const dz = [];
        for (let i = sum.takeoffIdx; i <= sum.landingIdx; i += Math.max(1, Math.round((sum.landingIdx - sum.takeoffIdx) / 400))) dz.push(groundAt(pts[i][0], pts[i][1]) - pts[i][2]);
        dz.sort((x, y) => x - y);
        self.hoehenVersatz = dz.length ? dz[dz.length >> 1] : 0;
        const art = hooks.abschnitt || (() => 0);
        // Seile der Lifte (2.54.2): Seil und Masten aus dem Höhenfeld gerechnet, nicht aus der Spur. Das Seil liegt auf der ganzen Strecke mindestens SEIL_MIN über dem Gelände, hängt zwischen
        // den Masten höchstens SEIL_SAG durch; die Masten stehen auf dem Gelände und werden angehoben, wo das Gelände zwischen ihnen ansteigt (engerer Abstand, wenn ein Mast sonst zu hoch würde).
        masten = [];
        seile = [];
        const Rn = new Float32Array(n),
          lw0 = new Float32Array(n);
        seilF = new Float32Array(n);
        seilK = new Int16Array(n).fill(-1);
        for (let i = 0; i < n; i++) Rn[i] = groundAt(pts[i][0], pts[i][1]) + SEIL_MIN;
        for (let i = 0; i < n; ) {
          if (art(i) !== 1) { i++; continue; }
          let e = i;
          while (e + 1 < n && art(e + 1) === 1) e++;
          for (let j = i; j <= e; j++) lw0[j] = 1;
          const sl = [0];
          for (let j = i + 1; j <= e; j++) sl.push(sl[sl.length - 1] + Math.hypot(pts[j][0] - pts[j - 1][0], pts[j][1] - pts[j - 1][1]));
          const L = sl[sl.length - 1];
          if (L >= 6) {
            const ns = Math.max(3, Math.ceil(L / Math.max(4, L / 700))) + 1,
              sx = new Float32Array(ns), sy = new Float32Array(ns), sg = new Float32Array(ns), sz = new Float32Array(ns);
            let q = 0;
            for (let k = 0; k < ns; k++) {
              const s = (L * k) / (ns - 1);
              while (q < sl.length - 2 && sl[q + 1] < s) q++;
              const d = sl[q + 1] - sl[q], u = d > 0 ? Math.max(0, Math.min(1, (s - sl[q]) / d)) : 0, A = pts[i + q], B = pts[i + q + 1];
              sx[k] = A[0] + (B[0] - A[0]) * u;
              sy[k] = A[1] + (B[1] - A[1]) * u;
              sg[k] = groundAt(sx[k], sy[k]);
            }
            let best = null;
            for (const sp of [80, 50, 30, 20]) {
              const mk = [0];
              for (let s = sp; s < L - sp * 0.4; s += sp) mk.push(Math.round((s / L) * (ns - 1)));
              mk.push(ns - 1);
              const top = mk.map(k => sg[k] + MAST_H);
              for (let it = 0; it < 12; it++) {
                let ch = false;
                for (let m = 0; m + 1 < mk.length; m++) {
                  const k0 = mk[m], k1 = mk[m + 1], len = (k1 - k0) * (L / (ns - 1));
                  let viol = 0;
                  for (let k = k0; k <= k1; k++) {
                    const u = k1 > k0 ? (k - k0) / (k1 - k0) : 0, r = top[m] + (top[m + 1] - top[m]) * u - (len > 20 ? SEIL_SAG * 4 * u * (1 - u) : 0);
                    viol = Math.max(viol, sg[k] + SEIL_MIN + 0.05 - r);
                  }
                  if (viol > 1e-4) { top[m] += viol; top[m + 1] += viol; ch = true; }
                }
                if (!ch) break;
              }
              best = {mk, top};
              let hmax = 0;
              for (let m = 0; m < mk.length; m++) hmax = Math.max(hmax, top[m] - sg[mk[m]]);
              if (hmax <= MAST_MAX) break;
            }
            const {mk, top} = best;
            for (let m = 0; m + 1 < mk.length; m++) {
              const k0 = mk[m], k1 = mk[m + 1], len = (k1 - k0) * (L / (ns - 1));
              for (let k = k0; k <= k1; k++) {
                const u = k1 > k0 ? (k - k0) / (k1 - k0) : 0;
                sz[k] = top[m] + (top[m + 1] - top[m]) * u - (len > 20 ? SEIL_SAG * 4 * u * (1 - u) : 0);
              }
            }
            for (let m = 0; m < mk.length; m++) masten.push({x: sx[mk[m]], y: sy[mk[m]], z: top[m]});
            seile.push({x: sx, y: sy, z: sz, g: sg, n: ns, a: i, b: e});
            for (let j = i; j <= e; j++) {
              const f = (sl[j - i] / L) * (ns - 1), k0 = Math.min(ns - 2, Math.floor(f)), u = f - k0;
              Rn[j] = sz[k0] + (sz[k0 + 1] - sz[k0]) * u;
              seilF[j] = f;
              seilK[j] = seile.length - 1;
            }
          } else for (let j = i; j <= e; j++) Rn[j] = groundAt(pts[j][0], pts[j][1]) + SEIL_MIN;
          for (let j = Math.max(0, i - 4); j < i; j++) Rn[j] = Rn[i];
          for (let j = e + 1; j <= Math.min(n - 1, e + 4); j++) Rn[j] = Rn[e];
          i = e + 1;
        }
        // Gewicht „am Seil“ je Messpunkt: bei dichter Aufzeichnung über ±4 Punkte weich, bei grober (z. B. 14 s) nur über den Nachbarn
        const dts = [];
        for (let i = 1; i < n; i++) dts.push(fixes[i].t - fixes[i - 1].t);
        dts.sort((x, y) => x - y);
        const rad = Math.max(1, Math.min(4, Math.round(4000 / Math.max(1, dts[dts.length >> 1] || 1000))));
        wL = new Float32Array(n);
        seilR = Rn;
        for (let i = 0; i < n; i++) {
          let sx = 0, c = 0;
          for (let j = Math.max(0, i - rad); j <= Math.min(n - 1, i + rad); j++) { sx += lw0[j]; c++; }
          wL[i] = sx / c;
        }
        for (let i = 0; i < n; i++) {
          const g = groundAt(pts[i][0], pts[i][1]) + 0.12;
          pts[i][2] = g + wL[i] * (Rn[i] - g);
        }
        hovA = new Float32Array(n);
        for (let i = 0; i < n; i++) hovA[i] = pts[i][2] - groundAt(pts[i][0], pts[i][1]);
        trk = trkBauen();
        trkCls = trkKlassen(trk);
        self.trackPoints = trk.length;
      } else if (hooks.aufGelaende) {
        // Darstellung: die Spur um die mittlere Abweichung (Median) zum Geländemodell verschieben, damit der Läufer auf dem Boden steht; die Messwerte bleiben unverändert
        const dz = [];
        for (let i = sum.takeoffIdx; i <= sum.landingIdx; i += Math.max(1, Math.round((sum.landingIdx - sum.takeoffIdx) / 400))) dz.push(groundAt(pts[i][0], pts[i][1]) - pts[i][2]);
        dz.sort((x, y) => x - y);
        self.hoehenVersatz = dz.length ? dz[dz.length >> 1] : 0;
        for (const p of pts) p[2] += self.hoehenVersatz;
      }
      gl.uniform1f(U.zf0, minZ);
      gl.uniform1f(U.zf1, maxZ + 1);
      gl.enable(gl.DEPTH_TEST);
      {
        let g = 0,
          t2 = 0,
          k = 0;
        for (let i = sum.takeoffIdx; i <= sum.landingIdx; i += 10) {
          g += groundAt(pts[i][0], pts[i][1]);
          t2 += pts[i][2];
          k++;
        }
        midZ = (g + t2) / (2 * k);
      }
      size();
      ready = true;
      if (hooks.onReady) hooks.onReady(self.texOk);
      self.now();
      loadOuter();
    }
    // Umgebung: deutlich größeres Gebiet in gröberer Auflösung, wird nachgeladen, sobald das Fluggebiet steht
    async function loadOuter() {
      try {
        const M = await makeMesh(G().aussenPlan(geb, inner.zd), G().KACHELN.AUSSEN_GITTER);
        if (base.isDead()) return;
        const t = await meshTex(M, style, G().AUSSEN_TEX);
        if (base.isDead()) return;
        gpuMesh(M);
        M.texOk = upload(M.tex, t.tc, t.texOk);
        // im Fluggebiet zeichnet nur das feine Netz; ein schmaler Rand überlappt, damit keine Lücke entsteht
        const cw = (Math.abs(M.x1 - M.x0) / (M.gnx - 1)) * 1.5,
          ch = (Math.abs(M.y0 - M.y1) / (M.gny - 1)) * 1.5;
        M.hole = [Math.min(inner.x0, inner.x1) + cw, Math.min(inner.y0, inner.y1) + ch, Math.max(inner.x0, inner.x1) - cw, Math.max(inner.y0, inner.y1) - ch];
        outer = M;
        self.hasSurround = true;
        if (hooks.onSurround) hooks.onSurround(M);
        self.redraw();
      } catch (e) {
        self.surroundError = String((e && e.message) || e);
        console.warn("Umgebung:", self.surroundError); // Umgebung ist Zugabe: ohne sie bleibt das feine Netz allein (Test liest den Grund)
      }
    }

    // Höhe des Geländes an Position (Meter-Koordinaten), zwischen den Gitterpunkten gemittelt
    function gAt(M, x, y, clamp) {
      let fx = ((x - M.x0) / (M.x1 - M.x0)) * (M.gnx - 1),
        fy = ((y - M.y0) / (M.y1 - M.y0)) * (M.gny - 1);
      if (fx < 0 || fy < 0 || fx > M.gnx - 1 || fy > M.gny - 1) {
        if (!clamp) return null;
        fx = Math.max(0, Math.min(M.gnx - 1, fx));
        fy = Math.max(0, Math.min(M.gny - 1, fy));
      }
      const i = Math.min(M.gnx - 2, Math.floor(fx)),
        j = Math.min(M.gny - 2, Math.floor(fy)),
        u = fx - i,
        v = fy - j,
        o = j * M.gnx + i,
        h = M.hgt;
      return (h[o] * (1 - u) + h[o + 1] * u) * (1 - v) + (h[o + M.gnx] * (1 - u) + h[o + M.gnx + 1] * u) * v;
    }
    function groundAt(x, y) {
      if (!inner) return minZ;
      let h = gAt(inner, x, y, false);
      if (h === null && outer) h = gAt(outer, x, y, false);
      return h === null ? gAt(inner, x, y, true) : h;
    }
    self.groundAt = groundAt;
    // Catmull-Rom-Kurve durch die Messpunkte: weiche Bewegung statt Knicken zwischen den Fixes
    const cr = (i, u) => {
      const a0 = pts[Math.max(0, i - 1)],
        a1 = pts[Math.min(n - 1, i)],
        a2 = pts[Math.min(n - 1, i + 1)],
        a3 = pts[Math.min(n - 1, i + 2)],
        u2 = u * u,
        u3 = u2 * u,
        f = k => 0.5 * (2 * a1[k] + (-a0[k] + a2[k]) * u + (2 * a0[k] - 5 * a1[k] + 4 * a2[k] - a3[k]) * u2 + (-a0[k] + 3 * a1[k] - 3 * a2[k] + a3[k]) * u3);
      return [f(0), f(1), f(2)];
    };
    /* Höhe der Figur und der Spur zwischen zwei Messpunkten (Ski): auf dem Schnee (+ 0,12 m), im Lift am Seil, dazwischen weich nach dem Gewicht wL */
    const zSki = (x, y, i, u) => {
      const g = groundAt(x, y) + 0.12, w = wL[i] + (wL[i + 1] - wL[i]) * u;
      let zr;
      if (seilK[i] >= 0 && seilK[i] === seilK[i + 1]) { // am Seil: die Höhe des Seils selbst (nicht die Sehne zwischen zwei Messpunkten, die unter einem Knick am Mast liegen kann)
        const z = seile[seilK[i]].z, f = seilF[i] + (seilF[i + 1] - seilF[i]) * u, k0 = Math.max(0, Math.min(z.length - 2, Math.floor(f)));
        zr = z[k0] + (z[k0 + 1] - z[k0]) * (f - k0);
      } else zr = seilR[i] + (seilR[i + 1] - seilR[i]) * u;
      return w <= 0 ? g : g + w * (zr - g);
    };
    const atT = tm => {
      tm = Math.max(fixes[sum.takeoffIdx].t, Math.min(fixes[sum.landingIdx].t, tm));
      const i = base.idxOf(tm);
      if (i >= n - 1) return pts[n - 1].slice();
      const dt = fixes[i + 1].t - fixes[i].t,
        u = dt > 0 ? (tm - fixes[i].t) / dt : 0,
        q = SKI && wL && wL[i] >= 1 && wL[i + 1] >= 1 ? [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * u, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * u, 0] : cr(i, u); // am Seil: gerade zwischen den Messpunkten (das Seil ist gerade)
      if (SKI && wL) q[2] = zSki(q[0], q[1], i, Math.max(0, Math.min(1, u))); // auf dem Schnee, nicht zwischen den Messpunkten im Boden; im Lift am Seil
      return q;
    };
    const heading = (tm, w) => {
      const A = atT(tm - w),
        B = atT(tm + w),
        dx = B[0] - A[0],
        dy = B[1] - A[1];
      return Math.hypot(dx, dy) > 1 ? Math.atan2(dx, dy) : null;
    };
    const toScreen = (x, y, z) => {
      const m = mvp,
        X = m[0] * x + m[4] * y + m[8] * z + m[12],
        Y = m[1] * x + m[5] * y + m[9] * z + m[13],
        Wc = m[3] * x + m[7] * y + m[11] * z + m[15];
      if (Wc <= 0.01) return null;
      return [(X / Wc * 0.5 + 0.5) * W, (1 - (Y / Wc * 0.5 + 0.5)) * H, Wc];
    };
    // Kameras Umkreisen, Verfolger, Kino (js/v-kamera3d.js)
    const kamEnv = {
      groundAt,
      atT,
      heading,
      spur: () => trk.map(k => pts[k]),
      mitte: () => ({cx, cy, midZ, minZ, span}),
      skala: KAM.skala,
      zelle: () => (inner ? Math.min(Math.abs(inner.x1 - inner.x0) / (inner.gnx - 1), Math.abs(inner.y0 - inner.y1) / (inner.gny - 1)) : 12),
      art: ms => (hooks.abschnitt ? hooks.abschnitt(base.idxOf(ms)) : 0),
    };
    const kam = SKI ? new KameraSki(kamEnv) : new Kamera3D(kamEnv);
    // Dunkelmodus (Ski): folgt der Einstellung des Geräts; ein Wechsel zeichnet neu
    const mq = SKI && typeof matchMedia === "function" ? matchMedia("(prefers-color-scheme: dark)") : null,
      dunkel = () => !!(mq && mq.matches),
      mqAender = () => self.redraw();
    if (mq && mq.addEventListener) mq.addEventListener("change", mqAender);
    // Figur im Kino-Bild: Vorgabe der Gleitschirm aus js/glider.js; andere Sportarten übergeben hooks.figur = {draw(ctx, proj, look, bank, k)} (Rückgabe true, wenn gezeichnet)
    const figur = hooks.figur !== undefined ? hooks.figur : root.FBGlider || null;

    /* Himmelskuppel (Ski): vor dem Gelände, ohne Tiefe */
    function himmel(cam, dk) {
      const e = cam.eye,
        f = norm(sub(cam.target, e)),
        r = norm(cross(f, cam.up)),
        u = cross(r, f),
        th = Math.tan(cam.fov / 2),
        pal = dk ? HIMMEL_NACHT : HIMMEL_HELL;
      gl.useProgram(skyProg);
      gl.uniform3f(SU.cf, f[0], f[1], f[2]);
      gl.uniform3f(SU.cr, r[0], r[1], r[2]);
      gl.uniform3f(SU.cu, u[0], u[1], u[2]);
      gl.uniform2f(SU.tn, th * (W / H), th);
      gl.uniform3f(SU.hz, pal.hz[0], pal.hz[1], pal.hz[2]);
      gl.uniform3f(SU.zn, pal.zn[0], pal.zn[1], pal.zn[2]);
      gl.uniform3f(SU.sun, SONNE[0], SONNE[1], SONNE[2]);
      gl.uniform1f(SU.dk, dk ? 1 : 0);
      gl.disable(gl.DEPTH_TEST);
      gl.depthMask(false);
      for (const k of ["p", "t", "n"]) gl.disableVertexAttribArray(U[k]);
      gl.enableVertexAttribArray(SU.q);
      gl.bindBuffer(gl.ARRAY_BUFFER, skyBuf);
      gl.vertexAttribPointer(SU.q, 2, gl.FLOAT, false, 0, 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.disableVertexAttribArray(SU.q);
      for (const k of ["p", "t", "n"]) gl.enableVertexAttribArray(U[k]);
      gl.depthMask(true);
      gl.enable(gl.DEPTH_TEST);
    }

    /* Überlagerung der Ski-Ansicht (2.54.1): Spur auf dem Schnee, nur dort gezeichnet, wo sie nicht hinter dem Gelände liegt (Strahl Kamera → Punkt gegen das Höhenfeld); der Skifahrer als Figur nach dem Hang
       geneigt (Normale des Geländes; im Lift senkrecht am Seil), Kurvenlage aus der Richtungsänderung, Hocke bei hohem Tempo. Keine Flug-Elemente: kein Lotstrich zum Boden, keine Fußpunkt-Linien. */
    let figLage = null; // (Test) letzte Lage der Figur: {up, fwd, nBoden, lift, hocke, bank, k}
    function skiZeichnen(o, cam, tn, pos, cur, tz, dtf) {
      const zv = cam.zv,
        eyeR = (lastEyeR = [cam.eye[0], cam.eye[1], cam.eye[2] / zv + minZ]),
        zl = Math.max(4, kamEnv.zelle()),
        sichtbar = (x, y, z) => {
          const dx = x - eyeR[0],
            dy = y - eyeR[1],
            dz = z - eyeR[2],
            L = Math.hypot(dx, dy),
            D = Math.hypot(L, dz),
            N = Math.max(3, Math.min(400, Math.ceil(L / (zl * 1.2)))),
            tol = 0.8 + 0.0012 * D,
            rest = 8 + 0.002 * D; // kurz vor dem Ziel zählt das Gelände nicht (der Punkt liegt selbst nah am Boden)
          for (let k = 1; k < N; k++) {
            const u = k / N;
            if ((1 - u) * D < rest) break;
            if (eyeR[2] + dz * u < groundAt(eyeR[0] + dx * u, eyeR[1] + dy * u) - tol) return false;
          }
          return true;
        },
        /* Sichtbarkeit einer Punktfolge (Linie): nur etwa alle 4 Bildpunkte wird der Strahl geprüft; wechselt der Zustand zwischen zwei geprüften Punkten, wird die Grenze durch Halbieren genau gesucht.
           Punkte hinter der Kamera gelten als verdeckt, Punkte weit außerhalb des Bildes als sichtbar (damit die Linie am Rand nicht abreißt). */
        sichtLauf = (X, Y, Z, P, dz) => {
          const m = P.length, T = new Int8Array(m).fill(-1);
          const test = i => (T[i] < 0 ? (T[i] = sichtbar(X[i], Y[i], Z[i] + dz) ? 1 : 0) : T[i]);
          let lp = null;
          for (let i = 0; i < m; i++) {
            const p = P[i];
            if (!p) T[i] = 0;
            else if (p[0] < -40 || p[0] > W + 40 || p[1] < -40 || p[1] > H + 40) T[i] = 1;
            else if (!lp || i === m - 1 || Math.abs(p[0] - lp[0]) + Math.abs(p[1] - lp[1]) >= 4) { test(i); lp = p; }
          }
          for (let a0 = 0; a0 < m; ) {
            if (T[a0] >= 0) { a0++; continue; }
            const a = a0 - 1;
            let b = a0;
            while (b < m && T[b] < 0) b++;
            if (a < 0 || b >= m) { for (let i = a0; i < b; i++) T[i] = a < 0 ? (b < m ? T[b] : 0) : T[a]; a0 = b; continue; }
            if (T[a] === T[b]) { for (let i = a0; i < b; i++) T[i] = T[a]; a0 = b; continue; }
            let lo = a, hi = b;
            while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (test(mid) === T[a]) lo = mid; else hi = mid; }
            for (let i = a0; i < b; i++) if (T[i] < 0) T[i] = i <= lo ? T[a] : T[b];
            a0 = b;
          }
          return T;
        },
        nah = mode !== "orbit",
        spurAb = nah ? tn - Math.max(45000, filmSpeed * 5000) : -1, // Tagesfilm: die zuletzt gefahrene Strecke (etwa fünf Filmsekunden) bleibt sichtbar
        P2 = [],
        C2 = [],
        TI2 = [], // Punktindex je Stück der Spur (für die Auswahl in der Tagesübersicht)
        V2 = [];
      projFn = (x, y, z) => toScreen(x, y, tz(z));
      const sel = ueb && ueb.sel ? ueb.sel : null,
        imSel = i => !!sel && TI2[i] >= sel[0] && TI2[i] <= sel[1];
      const SK = [], // Strecke (i−1 → i) wird nicht gezeichnet (Lift: dort zeichnet das Seil)
        isL = i => !!hooks.abschnitt && hooks.abschnitt(i) === 1;
      const X2 = [], Y2 = [], Z2 = [];
      const put = (x, y, z, c, skip, ti) => {
        const p = toScreen(x, y, tz(z));
        P2.push(p);
        TI2.push(ti);
        X2.push(x); Y2.push(y); Z2.push(z);
        C2.push(c);
        SK.push(!!skip);
      };
      /* Punkt der Spur; zwischen zwei Punkten mit mehr als 8 m Abstand (grobe Aufzeichnung, z. B. alle 14 s) liegen Zwischenpunkte, jeweils auf dem Schnee (Höhe über dem Gelände wird mitgenommen), und jeder Zwischenpunkt wird
         einzeln auf Verdeckung geprüft: eine Geländekante zwischen zwei sichtbaren Punkten schneidet die Linie dort ab */
      let lastW = null, needStart = false, lastTi = 0;
      const addPt = (x, y, z, c, ti) => {
        if (needStart && lastW) { put(lastW[0], lastW[1], lastW[2], lastW[3], true, lastTi); needStart = false; }
        if (lastW && P2.length) {
          const len = Math.hypot(x - lastW[0], y - lastW[1]);
          const m = Math.min(10, Math.ceil(len / 8));
          if (m > 1) {
            const h0 = lastW[2] - groundAt(lastW[0], lastW[1]), h1 = z - groundAt(x, y);
            for (let j = 1; j < m; j++) {
              const u = j / m, wx = lastW[0] + (x - lastW[0]) * u, wy = lastW[1] + (y - lastW[1]) * u;
              put(wx, wy, groundAt(wx, wy) + h0 + (h1 - h0) * u, c, false, lastTi);
            }
          }
        }
        put(x, y, z, c, false, ti);
        lastW = [x, y, z, c];
        lastTi = ti;
      };
      for (let k = 0; k < trk.length && trk[k] <= pos; k++) {
        if (fixes[trk[k]].t < spurAb) continue;
        const q = pts[trk[k]];
        if (SKI && k > 0 && isL(trk[k - 1]) && isL(trk[k])) { lastW = [q[0], q[1], q[2], trkCls[k - 1]]; lastTi = trk[k]; needStart = true; continue; }      // Lift: Seil statt Spur
        if (k > 0 && P2.length && trk[k] === trk[k - 1] + 1) {
          const dts = (fixes[trk[k]].t - fixes[trk[k - 1]].t) / 1000;
          if (dts > 3) {
            const kk = Math.min(12, Math.ceil(dts / 1.5));
            for (let j = 1; j < kk; j++) {
              const w = cr(trk[k - 1], j / kk);
              addPt(w[0], w[1], zSki(w[0], w[1], trk[k - 1], j / kk), trkCls[k - 1], trk[k - 1]);
            }
          }
        }
        addPt(q[0], q[1], q[2], k > 0 ? trkCls[k - 1] : 0, trk[k]);
      }
      if (cur && !ueb && !(SKI && isL(Math.min(pos, n - 1)))) addPt(cur[0], cur[1], cur[2], C2.length ? C2[C2.length - 1] : 0, Math.min(pos, n - 1));
      {
        const T = sichtLauf(X2, Y2, Z2, P2, 0.3);
        for (let i = 0; i < P2.length; i++) V2.push(!!T[i]);
        if (testPunkte && testModus === 2) for (let i = 0; i < P2.length; i++) { const p = P2[i]; if (!SK[i] && p && p[0] > 2 && p[0] < W - 2 && p[1] > 2 && p[1] < H - 2) spurProbe.push({x: X2[i], y: Y2[i], z: Z2[i], px: p[0], py: p[1], v: V2[i], m: 0}); }
      }
      if (testModus === 1 || testModus === 3) P2.length = V2.length = C2.length = SK.length = 0; // (Test) nur Seile bzw. nur Masten
      const ok = i => P2[i] && V2[i];
      // Rand (Halo) in einem Zug, unterbrochen wo die Spur verdeckt ist; dann die Farbläufe. Mit gewählter Abfahrt (Tagesübersicht): alles andere zurückgenommen, die Wahl liegt auf gelber Unterlage
      const dimm = sel ? 0.42 : 1,
        sl = i => imSel(i - 1) && imSel(i);
      const halo = nurSel => {
        o.beginPath();
        let pen = false;
        for (let i = 0; i < P2.length; i++) {
          if (nurSel !== null) {
            if (i === 0 || sl(i) !== nurSel || !ok(i - 1) || !ok(i) || SK[i]) { pen = false; continue; }
            if (!pen) o.moveTo(P2[i - 1][0], P2[i - 1][1]);
            o.lineTo(P2[i][0], P2[i][1]);
            pen = true;
            continue;
          }
          if (!ok(i) || SK[i]) {
            pen = false;
            if (!ok(i)) continue;
          }
          if (pen && ok(i - 1)) o.lineTo(P2[i][0], P2[i][1]);
          else o.moveTo(P2[i][0], P2[i][1]);
          pen = true;
        }
        o.stroke();
      };
      o.strokeStyle = SPH.halo();
      o.lineWidth = nah ? 4.6 : 6;
      if (testModus === 0 || testModus === 2) {
        if (sel) {
          o.globalAlpha = dimm;
          halo(false);
          o.globalAlpha = 1;
          halo(true);
        } else halo(null);
      }
      if (sel && testModus === 0) {
        // Unterlage der gewählten Abfahrt: dunkler Rand, gelber Streifen
        for (const [fb, lw] of [["rgba(0,0,0,.6)", 13], ["#ffd400", 9]]) {
          o.strokeStyle = fb;
          o.lineWidth = lw;
          o.beginPath();
          for (let i = 1; i < P2.length; i++) if (sl(i) && ok(i - 1) && ok(i) && !SK[i]) { o.moveTo(P2[i - 1][0], P2[i - 1][1]); o.lineTo(P2[i][0], P2[i][1]); }
          o.stroke();
        }
      }
      let runC = -1,
        runS = false,
        pen = false;
      for (let i = 1; i < P2.length; i++) {
        const c0 = C2[i] | 0,
          s0 = sl(i);
        if (!ok(i - 1) || !ok(i) || SK[i]) {
          if (pen) o.stroke();
          pen = false;
          continue;
        }
        if (c0 !== runC || s0 !== runS || !pen) {
          if (pen) o.stroke();
          o.globalAlpha = s0 || !sel ? 1 : dimm;
          o.strokeStyle = SPH.farbe(c0);
          o.setLineDash(SPH.strich(c0));
          o.lineWidth = SPH.breite(c0, nah ? 2.6 : 3.5);
          o.beginPath();
          o.moveTo(P2[i - 1][0], P2[i - 1][1]);
          runC = c0;
          runS = s0;
          pen = true;
        }
        o.lineTo(P2[i][0], P2[i][1]);
      }
      if (pen && (testModus === 0 || testModus === 2)) o.stroke();
      o.globalAlpha = 1;
      o.setLineDash([]);
      /* Seile und Masten der Lifte (2.54.2): jeder Seilpunkt und jeder Punkt eines Mastes wird einzeln gegen das Höhenfeld geprüft (Strahl vom Auge); verdeckte Stücke werden nicht gezeichnet.
         Das Seil ist eine eigene dichte Linie (alle 4 m und mehr), nicht die Spur der Messpunkte. */
      seilSicht = {ok: 0, weg: 0, punkte: []};
      const sc = hooks.spur ? hooks.spur.lift : 0, fernMax = ueb ? 1e9 : nah ? 4000 : 14000;
      if (SKI && seile.length && (testModus === 0 || testModus === 1)) {
        for (const [si, S] of seile.entries()) {
          const P = [];
          for (let k = 0; k < S.n; k++) P.push(Math.hypot(S.x[k] - eyeR[0], S.y[k] - eyeR[1]) > fernMax ? null : toScreen(S.x[k], S.y[k], tz(S.z[k])));
          const Vv = sichtLauf(S.x, S.y, S.z, P, 0);
          for (let k = 0; k < S.n; k++) {
            const p = P[k];
            if (p && p[0] >= -40 && p[0] <= W + 40 && p[1] >= -40 && p[1] <= H + 40) { if (Vv[k]) seilSicht.ok++; else seilSicht.weg++; if (testPunkte && p[0] > 2 && p[0] < W - 2 && p[1] > 2 && p[1] < H - 2) seilSicht.punkte.push({x: S.x[k], y: S.y[k], z: S.z[k], px: p[0], py: p[1], v: !!Vv[k], m: si}); }
          }
          const lauf = (breite, farbe, dash) => {
            o.strokeStyle = farbe; o.lineWidth = breite; o.setLineDash(dash);
            let on = false;
            o.beginPath();
            for (let k = 0; k < S.n; k++) {
              if (P[k] && Vv[k]) { if (on && P[k - 1] && Vv[k - 1]) o.lineTo(P[k][0], P[k][1]); else o.moveTo(P[k][0], P[k][1]); on = true; } else on = false;
            }
            o.stroke();
          };
          lauf(ueb ? 2.8 : 3.4, SPH.halo(), []);
          lauf(SPH.breite(sc, ueb ? 3.2 : nah ? 2.0 : 2.2), SPH.farbe(sc), SPH.strich(sc));
          o.setLineDash([]);
        }
      }
      // Masten: Stütze vom Gelände bis zum Seil (Querträger oben), in Stücken gezeichnet: nur was nicht hinter dem Gelände liegt
      mastN = 0;
      mastPx = 0;
      if (SKI && (testModus === 0 || testModus === 3)) for (const m of masten.map((q, mi) => Object.assign({mi}, q))) {
        if (Math.hypot(m.x - eyeR[0], m.y - eyeR[1]) > fernMax) continue;
        if (ueb && m.mi % 3) continue; // Übersicht: nur jeder dritte Mast (angedeutet)
        const gz = groundAt(m.x, m.y), hh = m.z - gz, NP = 6, Q = [];
        for (let k = 0; k <= NP; k++) {
          const z = gz + (hh * k) / NP + (k === 0 ? 0.15 : 0), p = toScreen(m.x, m.y, tz(z));
          const vis = !p || p[0] < -40 || p[0] > W + 40 || p[1] < -40 || p[1] > H + 40 ? false : sichtbar(m.x, m.y, z + (k === 0 ? 0.3 : 0));
          Q.push(p && vis ? p : null);
          if (testPunkte && p && p[0] > 2 && p[0] < W - 2 && p[1] > 2 && p[1] < H - 2) seilSicht.punkte.push({x: m.x, y: m.y, z: z + (k === 0 ? 0.3 : 0), px: p[0], py: p[1], v: vis, m: m.mi});
        }
        if (!Q.some(Boolean)) continue;
        { const p0 = toScreen(m.x, m.y, tz(gz)), p1 = toScreen(m.x, m.y, tz(m.z)); if (p0 && p1) mastPx = Math.max(mastPx, Math.hypot(p0[0] - p1[0], p0[1] - p1[1])); if (!testPunkte && p0 && p1 && Math.hypot(p0[0] - p1[0], p0[1] - p1[1]) < (ueb ? 2 : 3)) continue; } // aus der Ferne nur ein Strich: nicht zeichnen
        mastN++;
        const top = Q[NP], br = Math.max(1.5, Math.min(3, (Q[0] && top ? Math.hypot(Q[0][0] - top[0], Q[0][1] - top[1]) : 40) / 25));
        o.strokeStyle = "rgba(60,66,76,.95)";
        o.lineWidth = br;
        o.beginPath();
        for (let k = 0; k < NP; k++) if (Q[k] && Q[k + 1]) { o.moveTo(Q[k][0], Q[k][1]); o.lineTo(Q[k + 1][0], Q[k + 1][1]); }
        o.stroke();
        if (top) { o.beginPath(); o.moveTo(top[0] - br * 2.5, top[1]); o.lineTo(top[0] + br * 2.5, top[1]); o.stroke(); }
      }
      if (testModus) return;
      const s0 = pts[sum.takeoffIdx],
        sp0 = toScreen(s0[0], s0[1], tz(s0[2]));
      if (sp0 && sichtbar(s0[0], s0[1], s0[2] + 0.3) && (spurAb < 0 || fixes[sum.takeoffIdx].t >= spurAb)) {
        o.fillStyle = "#3ddc84";
        o.strokeStyle = "rgba(10,25,45,.8)";
        o.lineWidth = 1.5;
        o.beginPath();
        o.arc(sp0[0], sp0[1], 5, 0, 7);
        o.fill();
        o.stroke();
      }
      // Skifahrer
      const pc = toScreen(cur[0], cur[1], tz(cur[2]));
      let gezeichnet = false;
      if (mode !== "pilot" && !ueb && figur && pc) {
        const art = hooks.abschnitt ? hooks.abschnitt(Math.min(pos, n - 1)) : 0,
          lw = Math.max(0, Math.min(1, (cur[2] - groundAt(cur[0], cur[1]) - 0.12) / 4.38)), // 0 auf dem Schnee, 1 am Seil
          lift = art === 1 || lw > 0.5,
          hd = hdg2(),
          d = Math.max(3, zl * 0.9),
          gx = (groundAt(cur[0] + d, cur[1]) - groundAt(cur[0] - d, cur[1])) / (2 * d),
          gy = (groundAt(cur[0], cur[1] + d) - groundAt(cur[0], cur[1] - d)) / (2 * d),
          nB = norm([-gx, -gy, 1]),
          up = norm([nB[0] * (1 - lw), nB[1] * (1 - lw), nB[2] * (1 - lw) + lw]),
          f0 = [Math.sin(hd), Math.cos(hd), 0],
          fd = dot(f0, up),
          fwd = norm([f0[0] - up[0] * fd, f0[1] - up[1] * fd, f0[2] - up[2] * fd]),
          rt = cross(fwd, up),
          hA = heading(tn - 1500, 1500),
          hB = heading(tn + 1500, 1500),
          A = atT(tn - 1000),
          B = atT(tn + 1000),
          vms = Math.hypot(B[0] - A[0], B[1] - A[1]) / 2;
        let bank = 0;
        if (hA !== null && hB !== null) {
          const dh = Math.atan2(Math.sin(hB - hA), Math.cos(hB - hA)),
            v = Math.hypot(atT(tn + 1500)[0] - atT(tn - 1500)[0], atT(tn + 1500)[1] - atT(tn - 1500)[1]) / 3;
          bank = Math.max(-0.7, Math.min(0.7, Math.atan((v * (dh / 3)) / 9.81)));
        }
        bankS += (bank - bankS) * (dtf ? 1 - Math.exp(-dtf / 300) : 1);
        const hocke = lift ? 0 : Math.max(0, Math.min(1, (vms * 3.6 - 35) / 35)),
          fg = figur.groesse || 11,
          a3 = toScreen(cur[0] + up[0] * fg, cur[1] + up[1] * fg, tz(cur[2] + up[2] * fg)),
          px = a3 ? Math.hypot(a3[0] - pc[0], a3[1] - pc[1]) : 0,
          k = px > 0 ? Math.max(figur.kmin || 1.5, Math.min(figur.kmax || 12, (figur.ziel || 46) / px)) : figur.kmin || 1.5,
          // der Fuß steht auf dem Schnee: die Spur liegt 0,12 m darüber
          ox = -up[0] * 0.12 * (1 - lw),
          oy = -up[1] * 0.12 * (1 - lw),
          oz = -up[2] * 0.12 * (1 - lw);
        gezeichnet = !!figur.draw(o, p => toScreen(cur[0] + ox + rt[0] * p[0] + fwd[0] * p[1] + up[0] * p[2], cur[1] + oy + rt[1] * p[0] + fwd[1] * p[1] + up[1] * p[2], tz(cur[2] + oz + rt[2] * p[0] + fwd[2] * p[1] + up[2] * p[2])), hooks.look || null, bankS, k, {hocke, lift: lw, kabine: lw > 0.5 && /^(gondel|seilbahn)$/.test(hooks.liftArt ? hooks.liftArt(Math.min(pos, n - 1)) : "")});
        figLage = {up, fwd, nBoden: nB, lift, lw, hocke, bank: bankS, k, kabine: lw > 0.5 && /^(gondel|seilbahn)$/.test(hooks.liftArt ? hooks.liftArt(Math.min(pos, n - 1)) : "")};
        if (gezeichnet) figurN++;
        if (gezeichnet && px * k < 30) {
          // aus der Ferne ist die Figur klein: ein heller Ring zeigt, wo der Skifahrer ist
          o.strokeStyle = "#ffb703";
          o.lineWidth = 2.5;
          o.beginPath();
          o.arc(pc[0], pc[1], 13, 0, 7);
          o.stroke();
        }
      }
      if (!gezeichnet && pc && mode !== "pilot" && !ueb) {
        o.fillStyle = "#ffb703";
        o.strokeStyle = "#fff";
        o.lineWidth = 2;
        o.beginPath();
        o.arc(pc[0], pc[1], 6, 0, 7);
        o.fill();
        o.stroke();
      }
    }

    function paint() {
      if (!ready || base.isDead()) return;
      const t0 = performance.now(),
        tn = base.time(),
        pos = ueb ? n - 1 : base.idxOf(tn),
        playing = self.isPlaying() || filmSpeed > 0,
        cine = mode === "cine",
        pilot = mode === "pilot" && !!root.GsRechnung && !SKI,
        cur = ueb ? (ueb.fokus != null ? [pts[ueb.fokus][0], pts[ueb.fokus][1], groundAt(pts[ueb.fokus][0], pts[ueb.fokus][1])] : [cx, cy, midZ]) : atT(tn),
        gCur = groundAt(cur[0], cur[1]),
        agl = cur[2] - gCur,
        nowF = performance.now(),
        dtf = frameLast ? Math.min(120, nowF - frameLast) : 0;
      frameLast = nowF;
      let cam;
      if (pilot) {
        // Pilotensicht: Auge am Gleitschirm (Flughöhe + 2 m, nie unter dem Gelände), Blick in Flugrichtung; Kurs, Nick und Rollen kommen als Zeitfunktion aus den Messpunkten
        const G2 = root.GsRechnung,
          zoom = kam.getZoom();
        if (playing !== pilSpiel) {
          pilSpiel = playing; // Beginn oder Ende der Wiedergabe: die Zeit seit dem letzten Bild zählt nicht (kein Ruck)
          pilLast = 0;
        }
        const dtc = pilLast ? Math.min(50, t0 - pilLast) : 0,
          ziel = G2.pilotKamera(fixes, tn, G2.pilotFenster(self.speed));
        pilLast = t0;
        if (!pil || Math.abs(tn - pilT) > Math.max(20000, self.speed * 400)) pil = {kurs: ziel.kurs, nick: ziel.nick, rollen: ziel.rollen}; // erstes Bild oder großer Zeitsprung (Regler, Thermik-Liste): sofort
        else {
          pil.kurs = G2.winkelFolgen(pil.kurs, ziel.kurs, dtc);
          pil.nick = G2.winkelFolgen(pil.nick, ziel.nick, dtc);
          pil.rollen = G2.winkelFolgen(pil.rollen, ziel.rollen, dtc);
        }
        pilT = tn;
        // in der Pause weiter nachführen, bis das Ziel erreicht ist (weich, nie ein Sprung)
        if (!playing && Math.max(Math.abs(G2.bogenDiff(pil.kurs, ziel.kurs)), Math.abs(pil.nick - ziel.nick), Math.abs(pil.rollen - ziel.rollen)) > 0.002) pilNach = true;
        const h = pil.kurs + lookYaw,
          pn = Math.max(-1.3, Math.min(1.3, pil.nick + lookPitch)),
          ea = Math.max(cur[2] + KAM.auge, gCur + KAM.auge + 0.5),
          eye = [cur[0], cur[1], ea - minZ],
          dir = [Math.sin(h) * Math.cos(pn), Math.cos(h) * Math.cos(pn), Math.sin(pn)],
          sr = Math.sin(pil.rollen),
          fov = 2 * Math.atan(Math.tan(0.55) / Math.max(0.6, Math.min(4, zoom)));
        pilCam = {kurs: pil.kurs, nick: pil.nick, rollen: pil.rollen, lookYaw, lookPitch, alt: ea, fov};
        cam = {
          eye,
          target: [eye[0] + dir[0] * 100, eye[1] + dir[1] * 100, eye[2] + dir[2] * 100],
          up: [Math.cos(h) * sr, -Math.sin(h) * sr, Math.cos(pil.rollen)],
          fov,
          near: Math.max(1.2, Math.min(8, (ea - gCur) * 0.3)),
          far: 120000,
          sky: [0.6, 0.77, 0.93],
          fog: 0.00003,
          needDet: true,
          zv: 1,
        };
      } else cam = kam.frame({tn, cur, now: t0, playing, speed: spd(), W, H, zex, gCur});
      lastCam = cam;
      const zv = cam.zv,
        tz = v => (v - minZ) * zv,
        dk = SKI && dunkel();
      mvp = mul(persp(cam.fov, W / H, cam.near, cam.far), lookAt(cam.eye, cam.target, cam.up));
      const sky = SKI ? (dk ? HIMMEL_NACHT : HIMMEL_HELL).hz : cam.sky;
      gl.clearColor(sky[0], sky[1], sky[2], 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      if (SKI) himmel(cam, dk);
      gl.useProgram(prog);
      gl.uniformMatrix4fv(U.m, false, mvp);
      if (SKI) {
        gl.uniform1f(U.zef, zv);
        gl.uniform1f(U.dk, dk ? 1 : 0);
        gl.uniform3f(U.sunv, SONNE[0], SONNE[1], SONNE[2]);
        gl.uniform3f(U.eyep, cam.eye[0], cam.eye[1], cam.eye[2] / zv + minZ); // Auge in echten Metern (der Shader schätzt daraus die Größe eines Bildpunkts auf dem Boden)
      }
      gl.uniform1f(U.ze, zv);
      gl.uniform1f(U.z0, minZ);
      gl.uniform1f(U.fog, cam.fog);
      gl.uniform3f(U.sky, sky[0], sky[1], sky[2]);
      for (let k = 0; k < 2; k++) {
        const L = DET[k],
          on = cam.needDet && L.on;
        gl.uniform1f(k ? U.a2 : U.a1, on ? 1 : 0);
        if (on) {
          gl.activeTexture(gl.TEXTURE1 + k);
          gl.bindTexture(gl.TEXTURE_2D, L.tex);
          gl.uniform4f(k ? U.r2 : U.r1, L.rect[0], L.rect[1], L.rect[2], L.rect[3]);
        }
      }
      gl.activeTexture(gl.TEXTURE0);
      if (outer) {
        gl.enable(gl.POLYGON_OFFSET_FILL);
        gl.polygonOffset(2, 8);
        drawMesh(outer);
        gl.disable(gl.POLYGON_OFFSET_FILL);
      }
      drawMesh(inner);
      // Scharfes Bodenbild nachladen (nur bei ruhiger Wiedergabe, sonst wäre es veraltet, bevor es ankommt)
      if (cam.needDet && (!playing || spd() <= 20)) {
        const lon = lon0 + cur[0] / kx,
          lat = lat0 + cur[1] / ky;
        detUpdate(DET[0], lon, lat);
        if (agl < 300) detUpdate(DET[1], lon, lat);
      }
      // Überlagerung: Flugspur
      const o = overlay.getContext("2d");
      o.setTransform(dpr, 0, 0, dpr, 0, 0);
      o.clearRect(0, 0, W, H);
      o.lineCap = "round";
      o.lineJoin = "round";
      if (SKI) skiZeichnen(o, cam, tn, pos, cur, tz, dtf);
      else if (cine) {
        // Kino: die letzten 100 s der Spur in Variofarben, der Pilot als Figur (Gleitschirm mit Schräglage)
        const sec = 2000,
          tp2 = [];
        for (let tt = Math.max(fixes[sum.takeoffIdx].t, tn - 100000); tt < tn; tt += sec) {
          const q = atT(tt);
          q.push(SPH.cls(base.idxOf(tt)));
          tp2.push(q);
        }
        const qn = cur.slice();
        qn.push(SPH.cls(Math.min(pos, n - 1)));
        tp2.push(qn);
        for (const pass of [0, 1]) {
          let prev = null;
          for (let i = 0; i < tp2.length; i++) {
            const p = toScreen(tp2[i][0], tp2[i][1], tz(tp2[i][2]));
            if (prev && p) {
              o.strokeStyle = pass ? SPH.farbe(tp2[i][3]) : SPH.halo();
              o.setLineDash(pass ? SPH.strich(tp2[i][3]) : []);
              o.lineWidth = pass ? SPH.breite(tp2[i][3], 3) : 5.5;
              o.beginPath();
              o.moveTo(prev[0], prev[1]);
              o.lineTo(p[0], p[1]);
              o.stroke();
            }
            prev = p;
          }
        }
        o.setLineDash([]);
        const hx = Math.cos(hdg2()),
          hy = -Math.sin(hdg2()), // quer zur Flugrichtung (rechts)
          pc = toScreen(cur[0], cur[1], tz(cur[2])),
          gp = toScreen(cur[0], cur[1], tz(gCur));
        if (gp && pc) {
          o.strokeStyle = "rgba(255,255,255,.4)";
          o.lineWidth = 1;
          o.beginPath();
          o.moveTo(pc[0], pc[1]);
          o.lineTo(gp[0], gp[1]);
          o.stroke();
        }
        let gezeichnet = false;
        if (figur && pc) {
          // Gleitschirm; Schräglage aus der Drehrate, Größe so, dass er auch aus der Ferne erkennbar bleibt
          const hA = heading(tn - 1500, 1500),
            hB = heading(tn + 1500, 1500);
          let bank = 0;
          if (hA !== null && hB !== null) {
            const dh = Math.atan2(Math.sin(hB - hA), Math.cos(hB - hA)),
              A = atT(tn - 1500),
              B = atT(tn + 1500),
              v = Math.hypot(B[0] - A[0], B[1] - A[1]) / 3;
            bank = Math.max(-0.7, Math.min(0.7, Math.atan((v * (dh / 3)) / 9.81)));
          }
          bankS += (bank - bankS) * (dtf ? 1 - Math.exp(-dtf / 400) : 1);
          const fwx = Math.sin(hdg2()),
            fwy = Math.cos(hdg2()),
            fg = figur.groesse || 11, // Größe der Figur in Metern (Gleitschirm 11 m)
            a1 = toScreen(cur[0] - hx * fg * 0.5, cur[1] - hy * fg * 0.5, tz(cur[2] + fg * 0.36)),
            a2 = toScreen(cur[0] + hx * fg * 0.5, cur[1] + hy * fg * 0.5, tz(cur[2] + fg * 0.36)),
            a3 = toScreen(cur[0], cur[1], tz(cur[2] + fg)),
            px = a1 && a2 && a3 ? Math.max(Math.hypot(a1[0] - a2[0], a1[1] - a2[1]), Math.hypot(a3[0] - pc[0], a3[1] - pc[1])) : 0, // sichtbare Größe von fg Metern
            k = px > 0 ? Math.max(figur.kmin || 1.5, Math.min(figur.kmax || 12, (figur.ziel || 46) / px)) : figur.kmin || 1.5;
          gezeichnet = !!figur.draw(o, p => toScreen(cur[0] + hx * p[0] + fwx * p[1], cur[1] + hy * p[0] + fwy * p[1], tz(cur[2] + p[2])), hooks.look || null, bankS, k);
          if (gezeichnet) figurN++;
        }
        if (!gezeichnet && pc) {
          o.fillStyle = "#ffb703";
          o.strokeStyle = "#fff";
          o.lineWidth = 2;
          o.beginPath();
          o.arc(pc[0], pc[1], 6, 0, 7);
          o.fill();
          o.stroke();
        }
      } else {
        // Punkte bis zur aktuellen Position (ausgedünnt), am Ende der genaue aktuelle Punkt
        const P2 = [],
          C2 = [];
        for (let k = 0; k < trk.length && trk[k] <= pos; k++) {
          if (k > 0 && trk[k] === trk[k - 1] + 1) {
            // weit auseinanderliegende Messpunkte (seltene Aufzeichnung): weich dazwischen
            const dts = (fixes[trk[k]].t - fixes[trk[k - 1]].t) / 1000;
            if (dts > 3) {
              const kk = Math.min(10, Math.ceil(dts / 3));
              for (let j = 1; j < kk; j++) {
                const w = cr(trk[k - 1], j / kk);
                P2.push(toScreen(w[0], w[1], tz(w[2])));
                C2.push(trkCls[k - 1]);
              }
            }
          }
          const q = pts[trk[k]];
          P2.push(toScreen(q[0], q[1], tz(q[2])));
          if (k > 0) C2.push(trkCls[k - 1]);
        }
        const cs = pilot ? null : toScreen(cur[0], cur[1], tz(cur[2])); // in der Pilotensicht sitzt die Kamera im Punkt
        if (P2.length) {
          C2.push(C2.length ? C2[C2.length - 1] : 0);
          P2.push(cs);
        } else P2.push(cs);
        // Schatten (mit hooks.spur.halo ein heller Rand): ein Linienzug
        o.strokeStyle = SPH.halo();
        o.lineWidth = 6;
        o.beginPath();
        let pen = false;
        for (const p of P2) {
          if (!p) {
            pen = false;
            continue;
          }
          if (pen) o.lineTo(p[0], p[1]);
          else {
            o.moveTo(p[0], p[1]);
            pen = true;
          }
        }
        o.stroke();
        // Farbe: je Farbklasse zusammenhängende Läufe in einem Zug
        o.lineWidth = 3.5;
        let runC = -1;
        pen = false;
        for (let i = 1; i < P2.length; i++) {
          const a0 = P2[i - 1],
            b0 = P2[i],
            c0 = C2[i - 1] | 0;
          if (!a0 || !b0) {
            if (pen) {
              o.stroke();
              pen = false;
            }
            continue;
          }
          if (c0 !== runC || !pen) {
            if (pen) o.stroke();
            o.strokeStyle = SPH.farbe(c0);
            o.setLineDash(SPH.strich(c0));
            o.lineWidth = SPH.breite(c0, 3.5);
            o.beginPath();
            o.moveTo(a0[0], a0[1]);
            runC = c0;
            pen = true;
          }
          o.lineTo(b0[0], b0[1]);
        }
        if (pen) o.stroke();
        o.setLineDash([]);
        // Fußpunkt-Linien zum Gelände, etwa 40 über die Spur verteilt
        const stp = Math.max(1, Math.round(trk.length / 40));
        o.strokeStyle = "rgba(255,255,255,.3)";
        o.lineWidth = 1;
        o.beginPath();
        for (let k = 0; k < trk.length && trk[k] <= pos; k += stp) {
          const q = pts[trk[k]],
            p = P2[k],
            g = toScreen(q[0], q[1], tz(groundAt(q[0], q[1])));
          if (p && g) {
            o.moveTo(p[0], p[1]);
            o.lineTo(g[0], g[1]);
          }
        }
        o.stroke();
        const s0 = toScreen(pts[sum.takeoffIdx][0], pts[sum.takeoffIdx][1], tz(pts[sum.takeoffIdx][2]));
        if (s0) {
          o.fillStyle = "#9fb";
          o.beginPath();
          o.arc(s0[0], s0[1], 5, 0, 7);
          o.fill();
        }
        if (cs) {
          o.fillStyle = "#ffb703";
          o.strokeStyle = "#fff";
          o.lineWidth = 2;
          o.beginPath();
          o.arc(cs[0], cs[1], 7, 0, 7);
          o.fill();
          o.stroke();
        }
      }
      if (hooks.onFrame) hooks.onFrame(zustand(fixes, vario, sum, tn, base.idxOf, agl));
      if (pilNach) {
        pilNach = false;
        self.redraw();
      }
      // Bei langsamer Darstellung die Auflösung schrittweise senken (nie unter 1×)
      const dtm = performance.now() - t0;
      ftAvg = ftAvg ? ftAvg * 0.9 + dtm * 0.1 : dtm;
      if (++ftN >= 25) {
        ftN = 0;
        if (ftAvg > 26 && dprCap > 1) {
          dprCap = Math.max(1, dprCap - 0.35);
          size();
          ftAvg = 0;
        }
      }
    }
    const hdg2 = () => kam.heading();
    const base = grundlage(self, {
      fixes,
      sum,
      overlay,
      hooks,
      paint,
      drag: (dx, dy) => {
        if (mode === "pilot" && !SKI) {
          // Umschauen: wie Greifen der Welt (nach rechts ziehen = nach links schauen), begrenzt, damit man nie die Orientierung verliert
          lookYaw = Math.max(-1.6, Math.min(1.6, lookYaw - dx * 0.006));
          lookPitch = Math.max(-0.7, Math.min(0.7, lookPitch + dy * 0.004));
          self.redraw();
          return;
        }
        if (kam.drag(dx, dy)) self.redraw();
      },
      zoom: f => {
        kam.zoomBy(f);
        self.redraw();
      },
      turnBy: (dy, dp) => {
        if (mode === "pilot" && !SKI) {
          lookYaw = Math.max(-1.6, Math.min(1.6, lookYaw + dy));
          lookPitch = Math.max(-0.7, Math.min(0.7, lookPitch - dp));
          self.redraw();
          return;
        }
        if (kam.turn(dy, dp)) self.redraw();
      },
      tap: (dbl, px, py) => {
        if (ueb) {
          // Tagesübersicht: Tipp wählt die Abfahrt unter dem Finger (oder hebt die Wahl auf), Doppeltipp setzt die Ansicht zurück
          if (dbl) self.resetView();
          else if (hooks.onTap) hooks.onTap(self.pick(px, py));
          return;
        }
        if (kam.tap()) self.redraw();
      },
    });
    self.kind = "terrain";
    self.trackPoints = trk.length; // (Test) Zahl der gezeichneten Spurpunkte
    self.hoehenVersatz = 0; // (Test) Verschiebung der Spur zum Gelände (nur mit hooks.aufGelaende)
    self.setSpur = sp => {
      SPH.sp = sp || null;
      trk = trkBauen();
      trkCls = trkKlassen(trk);
      self.trackPoints = trk.length;
      self.redraw();
    };
    self.setMode = m => {
      mode = m === "chase" || m === "cine" || m === "pilot" ? m : "orbit";
      kam.setMode(mode === "pilot" && !SKI ? "orbit" : mode);
      pil = null;
      lookYaw = lookPitch = 0;
      pilLast = 0;
      frameLast = 0;
      self.redraw();
    };
    self.getMode = () => mode;
    /* 3.109.0 Tagesübersicht (nur Ski): o = {sel: [Punktindex von, bis] | null (hervorgehobene Abfahrt), fokus: Punktindex | null (Umkreisen und Heranzoomen um diese Stelle statt um die Mitte)} oder null (aus: Einzelansicht mit Figur).
       Die ganze Spur ist sichtbar (unabhängig von der Zeit), keine Figur, die Lifte dünn mit angedeuteten Masten. */
    self.setUebersicht = o => {
      if (!SKI) return;
      ueb = o ? {sel: o.sel || null, fokus: o.fokus != null ? o.fokus : null} : null;
      if (kam.neuOrbit) kam.neuOrbit();
      self.redraw();
    };
    self.getUebersicht = () => (ueb ? {sel: ueb.sel ? ueb.sel.slice() : null, fokus: ueb.fokus} : null);
    /* Tagesfilm: Zeitraffer-Faktor (Aufzeichnungssekunden je Filmsekunde, 0 = aus); die Kameras rechnen dann wie bei einer Wiedergabe mit diesem Tempo, ohne dass die Zeit von selbst läuft */
    self.setFilm = f => {
      filmSpeed = Math.max(0, +f || 0);
    };
    self.getFilm = () => filmSpeed;
    /* Kino-Uhr (ms) setzen: so wählt der Film die Einstellung (Verfolger, Seite, Hang von oben) selbst; die Uhr zählt je Bild noch die echte Bildzeit dazu */
    self.setKinoUhr = ms => kam.setKinoUhr(ms);
    /* Ansicht (Umkreisen) setzen: {yaw, pitch, zoom}; fehlende Werte bleiben */
    self.setView = (v, still) => {
      kam.setAnsicht(v);
      if (!still) self.redraw();
    };
    /* Abfahrt unter dem Finger (Bildpunkt px, py in der Leinwand): {nr, i (Punktindex des nächsten Stücks), d (Bildpunkte)} oder null; nur Stücke, die als Abfahrt gelten (hooks.abschnitt = 0, hooks.abfahrtNr = Nummer) */
    self.projiziere = i => (projFn && pts[i] ? projFn(pts[i][0], pts[i][1], groundAt(pts[i][0], pts[i][1]) + 0.12) : null); // (Test) Bildpunkt eines Messpunkts im letzten Bild
    self.pick = (px, py, maxD = 26) => {
      if (!SKI || !projFn || !hooks.abschnitt) return null;
      let best = null,
        pa = null;
      for (let i = sum.takeoffIdx; i <= sum.landingIdx; i++) {
        const ab = hooks.abschnitt(i) === 0,
          q = ab ? projFn(pts[i][0], pts[i][1], groundAt(pts[i][0], pts[i][1]) + 0.12) : null,
          nr = hooks.abfahrtNr ? hooks.abfahrtNr(i) : 0;
        if (ab && pa && q && hooks.abschnitt(i - 1) === 0 && (!hooks.abfahrtNr || nr === hooks.abfahrtNr(i - 1))) {
          const dx = q[0] - pa[0],
            dy = q[1] - pa[1],
            L = dx * dx + dy * dy,
            u = L ? Math.max(0, Math.min(1, ((px - pa[0]) * dx + (py - pa[1]) * dy) / L)) : 0,
            d = Math.hypot(px - pa[0] - u * dx, py - pa[1] - u * dy);
          if (d <= maxD && (!best || d < best.d)) best = {nr, i: u < 0.5 ? i - 1 : i, d};
        }
        pa = q;
      }
      return best;
    };
    self.resetView = () => {
      if (ueb) kam.setAnsicht(UEB_ANSICHT);
      else kam.reset();
      lookYaw = lookPitch = 0;
      self.redraw();
    };
    /** Überhöhung des Geländes (nur Umkreisen), wie in Flugbuch „Höher“ / „Flach“ */
    self.exaggerate = f => {
      zex = Math.max(1, Math.min(4, zex * f));
      self.redraw();
    };
    self.getExaggeration = () => zex;
    self.resize = () => {
      const r = canvas.getBoundingClientRect(),
        d = Math.min(window.devicePixelRatio || 1, dprCap);
      if (Math.abs(r.width - W) < 0.5 && Math.abs(r.height - H) < 0.5 && d === dpr && canvas.width === Math.round(W * dpr)) return; // nichts geändert
      size();
      self.redraw();
    };
    self.state = () => {
      const t = base.time(),
        c2 = ready ? atT(t) : null;
      return zustand(fixes, vario, sum, t, base.idxOf, ready ? c2[2] - groundAt(c2[0], c2[1]) : null);
    };
    self.getView = () => (SKI ? Object.assign(kam.getView(), {mode}) : Object.assign(kam.getView(), {mode, lookYaw, lookPitch}));
    self.getPilot = () => pilCam; // (Test) letzter Kamerazustand der Pilotensicht
    self.getCam = () => lastCam; // (Test) letzter Kamerazustand (Auge, Ziel, Nebel, Himmel …)
    self.camera = kam;
    self.kinoVor = ms => { kam.vor(ms); self.redraw(); }; // (Test) Kino-Uhr vorstellen; sie zählt je Bild höchstens 120 ms
    self.figurCount = () => figurN; // (Test) wie oft die Figur gezeichnet wurde
    self.figurLage = () => figLage; // (Test, Ski) Lage der Figur: Aufwärtsrichtung, Fahrtrichtung, Gelände-Normale, Lift, Hocke, Kurvenlage
    self.liftInfo = () => {
      // (Test, Ski) Masten und Seile der Lifte: Anzahl, gezeichnete Masten, geringster Abstand des Seils zum Gelände (über alle Seilpunkte), höchster Mast über dem Gelände, Seilpunkte im Bild (sichtbar / verdeckt)
      let mn = 1e9, mh = 0, np = 0;
      for (const S of seile) for (let k = 0; k < S.n; k++) { mn = Math.min(mn, S.z[k] - groundAt(S.x[k], S.y[k])); np++; }
      for (const m of masten) mh = Math.max(mh, m.z - groundAt(m.x, m.y));
      return {masten: masten.length, gezeichnet: mastN, kabine: !!(figLage && figLage.kabine), seile: seile.length, seilPunkte: np, seilMin: seile.length ? mn : null, mastMax: mh, seilSichtbar: seilSicht.ok, seilVerdeckt: seilSicht.weg, mastPx};
    };
    self.seilProbe = (modus, an) => { testModus = modus | 0; testPunkte = !!an; spurProbe = []; self.now(); return modus === 2 ? spurProbe : seilSicht.punkte; }; // (Test, Ski) modus 1: nur Seile und Masten, 2: nur die Spur zeichnen (0: alles); liefert die Punkte im Bild {x, y, z, px, py, v}
    self.augeSeil = () => lastEyeR; // (Test, Ski) Auge der letzten Ski-Überlagerung in Metern
    self.seilLinie = () => seile.map(S => ({x: Array.from(S.x), y: Array.from(S.y), z: Array.from(S.z)})); // (Test, Ski) Seile als Punktlisten (Meter)
    self.maststellen = () => masten.map(m => ({x: m.x, y: m.y, z: m.z})); // (Test, Ski)
    self.minZ = () => minZ; // (Test) Bezugshöhe der Szene
    /* (Test, Ski) Kamera, Skifahrer und Gelände in echten Metern: {eye, ziel (Brust), skier, bodenSkier, bodenAuge, art, near, pull, lift} */
    self.sicht = () => {
      if (!ready || !lastCam) return null;
      const tn = base.time(),
        cur = atT(tn),
        e = lastCam.eyeReal || [lastCam.eye[0], lastCam.eye[1], lastCam.eye[2] / lastCam.zv + minZ];
      return {mode, eye: e, ziel: [cur[0], cur[1], cur[2] + 1.0], skier: cur, bodenSkier: groundAt(cur[0], cur[1]), bodenAuge: groundAt(e[0], e[1]), art: lastCam.art, shot: lastCam.shot || "", near: lastCam.near, pull: lastCam.pull, lift: lastCam.lift, oben: !!lastCam.oben, zelle: kamEnv.zelle()};
    };
    self.detail = () => DET.map(L => ({z: L.z, on: L.on, key: L.key, bad: L.bad, busy: L.busy})); // (Test)
    self.meshInfo = () => ({inner: inner && {zd: inner.zd, gnx: inner.gnx, gny: inner.gny}, outer: outer && {zd: outer.zd, gnx: outer.gnx, gny: outer.gny, hole: outer.hole}});
    const destroy0 = self.destroy;
    self.destroy = () => {
      destroy0();
      if (mq && mq.removeEventListener) mq.removeEventListener("change", mqAender);
      try {
        const e = gl && gl.getExtension("WEBGL_lose_context");
        if (e) e.loseContext();
      } catch (e) {
        /* egal */
      }
    };
    size();
    build().catch(e => {
      if (ready) console.warn("Gelände nach dem Start:", e && e.stack ? e.stack : e);
      if (!base.isDead() && hooks.onFail) hooks.onFail(e);
    });
  }

  root.GsView3D = GsView3D;
  root.GsTerrain3D = GsTerrain3D;
})(typeof window !== "undefined" ? window : globalThis);
