'use strict';
/* Kamera-Baustein für 3D-Ansichten (2.53.0): die Kameras „Umkreisen“, „Verfolger“ und „Kino“, eins zu eins aus der App „Flugbuch“ (js/terrain3d.js) übernommen, aber ohne WebGL und ohne Oberfläche,
   damit sie in Node prüfbar sind und später für andere Sportarten (Ski Alpin) wiederverwendet werden können. Die Pilotensicht gehört nicht dazu (sie hängt an der Flugrechnung, GsRechnung.pilotKamera).
   Benutzung: const kam = new Kamera3D(env); kam.setMode("orbit"|"chase"|"cine"); je Bild: const k = kam.frame({tn, cur, now, playing, speed, W, H, zex}); daraus baut die Ansicht die Matrix.
   env (Funktionen, die Ansicht und Gelände liefern):
     groundAt(x, y)   Höhe des Geländes in Metern (x, y in Metern vom Bezugspunkt)
     atT(ms)          Position [x, y, z] des Piloten zur Zeit ms (z in echten Metern)
     heading(ms, w)   Flugrichtung (Bogenmaß, 0 = Norden) aus dem Weg ± w Millisekunden oder null
     spur()           ausgedünnte Spurpunkte [[x, y, z], …] (für den Radius der Außenansicht)
     mitte()          {cx, cy, midZ, minZ, span}: Mitte des Flugs, mittlere Höhe (echte Meter), tiefster Punkt des Geländes, Ausdehnung in Metern
   frame() liefert {eye, target, up, fov, near, far, sky, fog, needDet, zv, ...} in Szenenkoordinaten (z = (Höhe − minZ) · zv); zv ist die Überhöhung (Umkreisen: zex, sonst 1).
   Kino: alle 9 s wechselt die Einstellung (Verfolger, Vorbeiflug, Umkreisen, Gegenblick, Überblick); Tipp (tap) springt zur nächsten; die Sichtprüfung hebt die Kamera, bis kein Gelände dazwischen liegt. */
(function (root) {
  "use strict";
  const SHOT = 9000,
    SHOTS = ["chase", "side", "orbit", "front", "high"],
    MODI = ["orbit", "chase", "cine"],
    HIMMEL = [0.6, 0.77, 0.93];
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  function Kamera3D(env) {
    const self = this;
    let mode = "orbit",
      yaw = 0.6,
      pitch = 0.55,
      zoom = 1,
      camClock = 0,
      camLast = 0,
      camK = -1,
      camAnchor = null,
      camE = null,
      camT = null,
      camLift = 0,
      hdg = 0,
      orbP = null,
      frameLast = 0,
      sphR = 1,
      sphZ = 0,
      shot = "",
      lastTn = null;
    /* Freie Sicht von der Kamera (e) zum Ziel (t), Höhen in echten Metern. margin = Mindestabstand zum Gelände an der Kamera, zum Ziel hin abnehmend. */
    function los(ex, ey, ez, tx, ty, tzr, margin) {
      if (ez < env.groundAt(ex, ey) + margin) return false;
      for (let k = 1; k <= 22; k++) {
        const u = k / 24;
        if (ez + (tzr - ez) * u < env.groundAt(ex + (tx - ex) * u, ey + (ty - ey) * u) + margin * (1 - u)) return false;
      }
      return true;
    }
    self.los = los;
    self.modi = MODI;
    self.getMode = () => mode;
    self.setMode = m => {
      mode = MODI.includes(m) ? m : "orbit";
      camE = camT = null;
      camK = -1;
      camLast = 0;
      orbP = null;
      frameLast = 0;
      zoom = 1;
      shot = "";
      lastTn = null;
    };
    self.getView = () => ({yaw, pitch, zoom, mode, shot});
    self.setView = (y, p) => {
      yaw = y;
      pitch = clamp(p, 0.08, 1.45);
    };
    self.zoomBy = f => {
      zoom = clamp(zoom * f, 0.3, 12);
    };
    self.getZoom = () => zoom;
    self.reset = () => {
      yaw = 0.6;
      pitch = 0.55;
      zoom = 1;
      camE = camT = null;
      orbP = null;
    };
    /* Ziehen und Tasten: nur beim Umkreisen (Verfolger und Kino fahren selbst) */
    self.drag = (dx, dy) => {
      if (mode !== "orbit") return false;
      yaw -= dx * 0.008;
      pitch = clamp(pitch + dy * 0.005, 0.08, 1.45);
      return true;
    };
    self.turn = (dyaw, dpitch) => {
      if (mode !== "orbit") return false;
      yaw -= dyaw;
      pitch = clamp(pitch + dpitch, 0.08, 1.45);
      return true;
    };
    /* Tipp aufs Bild: beim Kino die nächste Einstellung; sonst nichts (gibt an, ob etwas geschah) */
    self.tap = () => {
      if (mode !== "cine") return false;
      camClock = (Math.floor(camClock / SHOT) + 1) * SHOT;
      return true;
    };
    self.vor = ms => { camClock += ms; }; // (Test) Kino-Uhr vorstellen
    self.shotNow = () => shot;
    self.shotCount = () => (mode === "cine" ? camK : -1);
    self.heading = () => hdg;

    /* c: {tn (ms), cur [x, y, z], now (ms, performance.now), playing, speed, W, H, zex, gCur (Gelände unter dem Piloten, optional)} */
    self.frame = c => {
      const m = env.mitte(),
        minZ = m.minZ,
        cur = c.cur,
        tn = c.tn,
        t0 = c.now,
        dtf = frameLast ? Math.min(120, t0 - frameLast) : 0;
      frameLast = t0;
      // Zeitsprung (Regler, Thermik-Liste): die Kamera springt sofort zum neuen Ort statt über die ganze Strecke zu gleiten (wie setPos in Flugbuch)
      if (lastTn !== null && Math.abs(tn - lastTn) > Math.max(20000, (c.speed || 60) * 400)) {
        camE = camT = null;
        camLift = 0;
        orbP = null;
        camK = -1;
      }
      lastTn = tn;
      if (mode === "cine") {
        // Kamerafahrt: wechselnde Einstellungen, weich nachgeführt
        const dtc = camLast ? Math.min(120, t0 - camLast) : 0;
        camLast = t0;
        camClock += dtc;
        const k = Math.floor(camClock / SHOT),
          kind = SHOTS[k % SHOTS.length],
          h = env.heading(tn, 5000);
        if (h !== null) hdg = h;
        const fx = Math.sin(hdg),
          fy = Math.cos(hdg),
          rx = fy,
          ry = -fx,
          sp = Math.max(1, c.playing ? c.speed : 1),
          D = (1 + Math.min(sp, 300) / 90) / zoom,
          P = cur,
          gCur = c.gCur != null ? c.gCur : env.groundAt(cur[0], cur[1]);
        shot = kind;
        if (k !== camK) {
          camK = k;
          const A = env.atT(tn + (7000 * Math.min(sp, 30)) / 10 + 3000),
            sd = k % 2 ? 1 : -1;
          camAnchor = kind === "side" ? [A[0] + rx * 150 * D * sd, A[1] + ry * 150 * D * sd, A[2] + 12 * D] : [A[0], A[1], A[2] + 25 * D];
        }
        let e;
        if (kind === "chase") e = [P[0] - fx * 110 * D, P[1] - fy * 110 * D, P[2] + 35 * D];
        else if (kind === "orbit") {
          const ang = camClock * 0.00032 + k;
          e = [P[0] + Math.sin(ang) * 170 * D, P[1] + Math.cos(ang) * 170 * D, P[2] + 55 * D];
        } else if (kind === "high") e = [P[0] - fx * 200 * D, P[1] - fy * 200 * D, P[2] + 260 * D];
        else e = camAnchor.slice();
        const tg = [P[0] + fx * 15, P[1] + fy * 15, P[2]];
        e[2] = Math.max(e[2], env.groundAt(e[0], e[1]) + 12);
        if (!camE) {
          camE = e.slice();
          camT = tg.slice();
          camLift = 0;
        } else {
          const a1 = 1 - Math.exp(-dtc / (800 / Math.max(1, sp / 6))),
            a2 = 1 - Math.exp(-dtc / (450 / Math.max(1, sp / 6)));
          for (let i = 0; i < 3; i++) {
            camE[i] += (e[i] - camE[i]) * a1;
            camT[i] += (tg[i] - camT[i]) * a2;
          }
        }
        // Freie Sicht auf den Piloten: Kamera so weit anheben, bis kein Gelände dazwischen liegt
        const ez0 = Math.max(camE[2], env.groundAt(camE[0], camE[1]) + 8);
        let lift = 0;
        while (lift < 500 * D && !los(camE[0], camE[1], ez0 + lift, camT[0], camT[1], Math.max(camT[2], gCur + 3), 6)) lift += 12 * D;
        camLift += (lift - camLift) * (dtc ? 1 - Math.exp(-dtc / 350) : 1);
        const ez = ez0 + camLift;
        return {eye: [camE[0], camE[1], ez - minZ], target: [camT[0], camT[1], camT[2] - minZ], up: [0, 0, 1], fov: 0.95, near: 5, far: 120000, sky: HIMMEL, fog: 0.00003, needDet: true, zv: 1, lift: camLift, shot: kind, k};
      }
      if (mode === "chase") {
        // Verfolger: hinter und über dem Piloten, weich nachgeführt (die Flugrichtung kommt aus dem Verlauf der Spur)
        const h = env.heading(tn, 5000);
        if (h !== null) hdg = h;
        const dtc = camLast ? Math.min(120, t0 - camLast) : 0;
        camLast = t0;
        const fx = Math.sin(hdg),
          fy = Math.cos(hdg),
          D = 1 / zoom,
          e = [cur[0] - fx * 110 * D, cur[1] - fy * 110 * D, cur[2] + 35 * D],
          tg = [cur[0] + fx * 15, cur[1] + fy * 15, cur[2]];
        e[2] = Math.max(e[2], env.groundAt(e[0], e[1]) + 12);
        if (!camE) {
          camE = e.slice();
          camT = tg.slice();
        } else {
          const a1 = 1 - Math.exp(-dtc / 500),
            a2 = 1 - Math.exp(-dtc / 300);
          for (let i = 0; i < 3; i++) {
            camE[i] += (e[i] - camE[i]) * a1;
            camT[i] += (tg[i] - camT[i]) * a2;
          }
        }
        return {eye: [camE[0], camE[1], Math.max(camE[2], env.groundAt(camE[0], camE[1]) + 8) - minZ], target: [camT[0], camT[1], camT[2] - minZ], up: [0, 0, 1], fov: 0.95, near: 5, far: 120000, sky: HIMMEL, fog: 0.00003, needDet: true, zv: 1};
      }
      // Umkreisen (Außenansicht): bei Zoom 1 passt der ganze Flug ins Bild; je weiter herangezoomt, desto mehr folgt die Kamera dem Piloten
      const zex = c.zex,
        W = c.W,
        H = c.H,
        cx = m.cx,
        cy = m.cy,
        midZ = m.midZ,
        tz = v => (v - minZ) * zex;
      if (sphZ !== zex) {
        sphZ = zex;
        sphR = 400;
        for (const q of env.spur()) sphR = Math.max(sphR, Math.hypot(q[0] - cx, q[1] - cy, (q[2] - midZ) * zex));
      }
      const fol = Math.max(0, Math.min(1, (zoom - 1.15) / 0.9)),
        c0 = [cx, cy, (midZ - minZ) * zex],
        cz = tz(cur[2]),
        target = [c0[0] + (cur[0] - c0[0]) * fol, c0[1] + (cur[1] - c0[1]) * fol, c0[2] + (cz - c0[2]) * fol],
        hf = 2 * Math.atan((Math.tan(0.4) * W) / H),
        r = ((sphR / Math.sin(Math.min(0.8, hf) / 2)) * 1.05) / zoom,
        eyeAt = pe => [target[0] + r * Math.sin(yaw) * Math.cos(pe), target[1] - r * Math.cos(yaw) * Math.cos(pe), target[2] + r * Math.sin(pe)];
      // Freie Sicht: liegt ein Berg zwischen Kamera und Ziel, steigt die Kamera, bis der Blick frei ist
      let pe = pitch;
      for (let it = 0; it < 24 && pe < 1.5; it++) {
        const e = eyeAt(pe);
        if (los(e[0], e[1], e[2] / zex + minZ, target[0], target[1], target[2] / zex + minZ, (r * 0.012) / zex)) break;
        pe = Math.min(1.5, pe + 0.05);
      }
      orbP = c.playing && orbP !== null && dtf ? orbP + (pe - orbP) * (1 - Math.exp(-dtf / 300)) : pe;
      const eye = eyeAt(orbP);
      return {eye, target, up: [0, 0, 1], fov: 0.8, near: r * 0.02, far: r * 14 + 40000, sky: [0.1, 0.2, 0.33], fog: 0.11 / (r + m.span * 2 + 6000), needDet: zoom > 2.5, zv: zex, r, pe: orbP};
    };
  }
  /* ---------------------------------------------------------------- Kamera am Boden (3.108.1, ab 3.110.0 nur noch Umkreisen)
     Für Ansichten am Boden (Ski-Tagesübersicht): Kamera3D.boden.orbit. Alles in echten Metern (x Ost, y Nord, z Höhe), nur Rechnung. Ergebnis wie bei den anderen Kameras ({eye, target, fov, near, far, needDet, …}), aber mit Gewähr:
       1. Die Kamera liegt über dem Gelände an ihrer Position (und im Umkreis von 2,5 m) um mindestens den Sicherheitsabstand.
       2. Die Sichtlinie Kamera → Ziel ist frei (Strahl über das Höhenfeld in Schritten von höchstens 3 m).
     Verletzt die Wunschposition eine der beiden, wird die Kamera zuerst steiler gestellt (bis fast senkrecht von oben), dann näher herangezogen. */
  const RING = 2.5; // m: auch das Gelände in diesem Umkreis der Kamera zählt
  const gmax = (g, x, y, rad) => {
    let m = g(x, y);
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4;
      m = Math.max(m, g(x + Math.cos(a) * rad, y + Math.sin(a) * rad));
    }
    return m;
  };
  /** Nötige senkrechte Anhebung der Kamera e, damit die Sicht e → t über das Gelände frei ist (0 = frei). marg: Abstand zum Gelände entlang der Sicht (läuft zum Ziel hin aus). */
  function anhebung(g, e, t, marg) {
    const dx = t[0] - e[0],
      dy = t[1] - e[1],
      dz = t[2] - e[2],
      d = Math.max(1, Math.hypot(dx, dy, dz)),
      n = Math.max(8, Math.min(1500, Math.ceil(d / 3))),
      mg = marg + 0.0006 * d, // bei großer Entfernung gröber abgetastet: etwas mehr Abstand
      end = Math.max(0.5, 1 - 4 / d);
    let L = 0;
    for (let k = 1; k <= n; k++) {
      const u = (k / n) * end,
        need = g(e[0] + dx * u, e[1] + dy * u) + Math.min(mg, 0.1 * (1 - u) * d) - (e[2] + dz * u); // Abstand zum Gelände: marg, zum Ziel hin höchstens 10 % der Entfernung zum Ziel
      if (need > 0) L = Math.max(L, need / (1 - u));
    }
    return L;
  }
  const Boden = {
    MIN: {orbit: 6}, // Sicherheitsabstand der Kamera zum Gelände (m)
    MARG: 1.0, // Abstand der Sichtlinie zum Gelände (m)
    RING,
    gmax,
    anhebung,
    /* Umkreisen um ein Blickziel mit Sichtgewähr. c: ground(x, y), target [x, y, z] (echte Meter), r (Abstand), yaw (Kamera steht auf der Seite (sin yaw, −cos yaw) des Ziels), pitch (Blickwinkel über dem Horizont).
       Reihenfolge, wenn die Wunschlage verletzt ist: erst steiler blicken (bis 57°), dann etwas näher heranrücken, zuletzt bis fast senkrecht von oben. Ergebnis {eye, target, fov, near, far, needDet, r, lift, frei}. */
    orbit(c) {
      const g = c.ground,
        target = c.target.slice(),
        r0 = c.r,
        eyeAt = (pe, r) => [target[0] + r * Math.sin(c.yaw) * Math.cos(pe), target[1] - r * Math.cos(c.yaw) * Math.cos(pe), target[2] + r * Math.sin(pe)],
        min = () => Math.max(Boden.MIN.orbit, r0 * 0.004),
        marg = Math.max(Boden.MARG, r0 * 0.002);
      let r = r0,
        pe = Math.max(0.2, c.pitch),
        e = null,
        ok = false;
      for (const [rr, lim] of [[0, 1.0], [1, 1.0], [2, 1.0], [0, 1.45], [1, 1.45], [2, 1.45], [3, 1.45], [4, 1.45], [5, 1.45]]) {
        r = r0 * Math.pow(0.8, rr);
        pe = Math.max(0.2, c.pitch);
        for (let it = 0; it < 40 && !ok; it++) {
          e = eyeAt(pe, r);
          if (e[2] >= gmax(g, e[0], e[1], RING) + min() && anhebung(g, e, target, marg) === 0) ok = true;
          else if (pe >= lim) break;
          else pe = Math.min(lim, pe + 0.07);
        }
        if (ok) break;
      }
      const eye = eyeAt(pe, r);
      // letzte Prüfung (nur anheben): nie in den Berg
      eye[2] = Math.max(eye[2], gmax(g, eye[0], eye[1], RING) + min());
      const L = anhebung(g, eye, target, marg);
      eye[2] += L > 0 ? L + 0.25 : 0;
      const frei = eye[2] - gmax(g, eye[0], eye[1], RING);
      return {eye, target, fov: 0.8, near: Math.max(0.5, Math.min(r0 * 0.02, 0.3 * frei)), far: r0 * 14 + 40000, needDet: r0 < 3000, r, lift: L, frei};
    },
  };
  Kamera3D.boden = Boden;
  Kamera3D.SHOT = SHOT;
  Kamera3D.SHOTS = SHOTS;
  Kamera3D.MODI = MODI;
  root.Kamera3D = Kamera3D;
  if (typeof module !== "undefined" && module.exports) module.exports = Kamera3D;
})(typeof window !== "undefined" ? window : globalThis);
