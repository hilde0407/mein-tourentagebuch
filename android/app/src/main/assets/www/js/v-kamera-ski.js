'use strict';
/* Kamera-Baustein der Ski-Ansicht (2.54.1): Kameras am Boden statt Flugkameras. Gleiche Schnittstelle wie Kamera3D (js/v-kamera3d.js, bleibt für den Flug unverändert), aber ohne WebGL und ohne Oberfläche, damit in Node prüfbar.
   Benutzung: const kam = new KameraSki(env); kam.setMode("orbit"|"chase"|"pilot"|"cine"); je Bild: const k = kam.frame({tn, cur, now, playing, speed, W, H, zex, gCur}); daraus baut die Ansicht die Matrix.
   env: groundAt(x, y), atT(ms) → [x, y, z] des Skifahrers (z = Schnee + Höhe über dem Schnee), heading(ms, w), spur(), mitte(), zelle() (Gitterweite des Geländemodells in m), art(ms) (0 Abfahrt, 1 Lift, sonst anderes), skala (Maßstab der Abstände, Vorgabe 1).
   Alle Entfernungen stehen in Metern (Skifahrer 1,8 m groß), nicht mehr als Bruchteil der Flugabstände.
   Grundsatz (Regel „Kamera nie im Gelände“): jede Kamera (Umkreisen, Verfolger, Skifahrer-Sicht, Kino) liegt mindestens frei über dem Gelände UND hat freie Sicht zum Skifahrer (Strahlmarsch über das Höhenfeld).
   Ist die Sicht versperrt, wird zuerst angehoben, dann näher herangezogen, zuletzt steil von oben geschaut. Das Anheben und Heranziehen setzt sofort ein und löst sich weich (kein Ruckeln); die endgültige Lage wird noch einmal geprüft.
   Der Verfolger und alle Einstellungen des Kinos sind zeitlich zustandslos (Lage und Blick folgen nur aus der Zeit), nur die Sicherung hat ein weiches Gedächtnis; Kino schneidet hart zwischen den Einstellungen.
   Kino am Boden: Verfolger niedrig, Vorbeifahrt, Hang von oben, Gegenblick, Seite; im Lift: Ausblick aus dem Lift, Vorbeifahrt, Seite, Gegenblick. Alle 9 s wechselt die Einstellung. */
(function (root) {
  "use strict";
  const SHOT = 9000,
    MODI = ["orbit", "chase", "pilot", "cine"],
    LAUF = ["chase", "pass", "slope", "front", "side"],
    LIFT = ["liftview", "pass", "side", "front"];
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  function KameraSki(env) {
    const self = this,
      sk = env.skala || 1;
    let mode = "orbit",
      yaw = 0.6,
      pitch = 0.55,
      zoom = 1,
      lookYaw = 0,
      lookPitch = 0,
      camClock = 0,
      camLast = 0,
      camK = -1,
      shot = "",
      anchor = null,
      lastTn = null,
      frameLast = 0,
      hdg = 0,
      hdgOk = false,
      sPull = 1,
      sLift = 0,
      orbP = null,
      sphR = 1,
      sphZ = 0,
      letzte = null;
    const zelle = () => Math.max(4, (env.zelle && env.zelle()) || 12);

    /* Höchstes Gelände um einen Punkt (Mitte und vier Nachbarn im Abstand r): das Netz besteht aus Dreiecken, die Höhenabfrage mittelt zwischen den Gitterpunkten */
    function gmax(x, y, r) {
      const g = env.groundAt;
      return Math.max(g(x, y), g(x + r, y), g(x - r, y), g(x, y + r), g(x, y - r));
    }
    self.gmax = gmax;
    /* Hangebene am Skifahrer: Höhe der geneigten Ebene durch (px, py, pz) über (x, y); die Neigung aus dem Gelände im Abstand von etwas mehr als einer Zelle. Eine Kamera, die dieser Ebene folgt, bleibt auch am steilen Hang niedrig. */
    function ebene(px, py, pz) {
      const d = Math.max(10, zelle() * 1.2),
        gx = (env.groundAt(px + d, py) - env.groundAt(px - d, py)) / (2 * d),
        gy = (env.groundAt(px, py + d) - env.groundAt(px, py - d)) / (2 * d);
      return (x, y) => pz + gx * (x - px) + gy * (y - py);
    }
    /* Freie Sicht vom Ziel t (Brusthöhe des Skifahrers) zur Kamera e, Höhen in echten Metern. mE = Mindestabstand zum Gelände an der Kamera, mT am Ziel, dazwischen linear. */
    function frei(ex, ey, ez, tx, ty, tz, mE, mT, r) {
      if (ez < gmax(ex, ey, r) + mE) return false;
      const L = Math.hypot(ex - tx, ey - ty),
        N = clamp(Math.ceil(L / (zelle() * 0.5)), 24, 900);
      for (let k = 1; k < N; k++) {
        const u = (1 - Math.cos((Math.PI * k) / N)) / 2; // dicht am Skifahrer und an der Kamera (dort liegen Kämme und Kanten), dazwischen gröber
        if (tz + (ez - tz) * u < env.groundAt(tx + (ex - tx) * u, ty + (ey - ty) * u) + mT + (mE - mT) * u) return false;
      }
      return true;
    }
    self.frei = frei;

    /* Sichere Kameralage: gewünscht e0, Ziel (Brust) ch. Erst anheben, dann näher heranziehen, zuletzt steil von oben. Gibt {e, pull, lift} zurück. */
    function suche(e0, ch, mE, mT, r, liftMax) {
      const PULLS = [1, 0.8, 0.62, 0.48, 0.36, 0.26];
      for (const pull of PULLS) {
        const bx = ch[0] + (e0[0] - ch[0]) * pull,
          by = ch[1] + (e0[1] - ch[1]) * pull,
          bz = ch[2] + (e0[2] - ch[2]) * pull,
          gm = gmax(bx, by, r) + mE;
        let lift = 0,
          st = Math.max(1, liftMax / 14);
        for (let i = 0; i < 18; i++) {
          const ez = Math.max(bz + lift, gm);
          if (frei(bx, by, ez, ch[0], ch[1], ch[2], mE, mT, r)) return {e: [bx, by, ez], pull, lift: ez - bz};
          lift += st;
          st *= 1.25;
          if (lift > liftMax * (pull === 1 ? 1 : 1.6)) break;
        }
      }
      // steil von oben: senkrecht über dem Skifahrer (leicht dahinter, damit die Blickrichtung nicht entartet)
      const H = Math.max(liftMax, 30),
        dx = e0[0] - ch[0],
        dy = e0[1] - ch[1],
        dl = Math.hypot(dx, dy) || 1,
        ex = ch[0] + (dx / dl) * H * 0.12,
        ey = ch[1] + (dy / dl) * H * 0.12;
      return {e: [ex, ey, Math.max(ch[2] + H, gmax(ex, ey, r) + mE)], pull: 0.1, lift: H, oben: true};
    }
    /* Eigenes Gedächtnis der Sicherung: Anheben und Heranziehen sofort, Lösen weich (in Echtzeit); danach noch eine Prüfung der Lage */
    function sichern(e0, ch, mE, mT, r, liftMax, dtf, reset) {
      const need = suche(e0, ch, mE, mT, r, liftMax);
      if (reset) {
        sPull = need.pull;
        sLift = need.lift;
      } else {
        const a = dtf ? 1 - Math.exp(-dtf / 700) : 1;
        sPull = need.pull < sPull ? need.pull : sPull + (need.pull - sPull) * a;
        sLift = need.lift > sLift ? need.lift : sLift + (need.lift - sLift) * a;
      }
      const at = (p, l) => {
        const bx = ch[0] + (e0[0] - ch[0]) * p,
          by = ch[1] + (e0[1] - ch[1]) * p,
          bz = ch[2] + (e0[2] - ch[2]) * p;
        return [bx, by, Math.max(bz + l, gmax(bx, by, r) + mE)];
      };
      let e = need.oben ? need.e : at(sPull, sLift);
      if (!need.oben && !frei(e[0], e[1], e[2], ch[0], ch[1], ch[2], mE, mT, r)) {
        e = need.e; // Sicherheitsnetz: die gefundene Lage gilt sofort
        sPull = need.pull;
        sLift = need.lift;
      }
      return {e, pull: need.pull, lift: need.lift, oben: !!need.oben};
    }

    self.frei2 = (e, t, m) => frei(e[0], e[1], e[2], t[0], t[1], t[2], m, 0.2, 1);
    self.modi = MODI;
    self.getMode = () => mode;
    self.setMode = m => {
      mode = MODI.includes(m) ? m : "orbit";
      camK = -1;
      camLast = 0;
      anchor = null;
      frameLast = 0;
      zoom = 1;
      shot = "";
      lastTn = null;
      orbP = null;
      lookYaw = lookPitch = 0;
      sPull = 1;
      sLift = 0;
    };
    self.getView = () => ({yaw, pitch, zoom, mode, shot, lookYaw, lookPitch});
    self.setView = (y, p) => {
      yaw = y;
      pitch = clamp(p, 0.08, 1.45);
      orbP = null;
    };
    /* 3.109.0 Tagesfilm und Tagesübersicht: Kino-Uhr (ms) setzen (so wählt der Film die Einstellung selbst; die Uhr zählt je Bild noch die echte Bildzeit dazu), Ansicht {yaw, pitch, zoom} setzen (fehlende Werte bleiben), Umkreisen neu einpendeln */
    self.setKinoUhr = ms => {
      camClock = Math.max(0, +ms || 0);
    };
    self.setAnsicht = v => {
      if (v.yaw !== undefined) yaw = v.yaw;
      if (v.pitch !== undefined) pitch = clamp(v.pitch, 0.08, 1.45);
      if (v.zoom !== undefined) zoom = clamp(v.zoom, 0.3, 12);
    };
    self.neuOrbit = () => {
      orbP = null;
    };
    self.zoomBy = f => {
      zoom = clamp(zoom * f, mode === "pilot" ? 0.6 : 0.3, 12);
    };
    self.getZoom = () => zoom;
    self.reset = () => {
      yaw = 0.6;
      pitch = 0.55;
      zoom = 1;
      lookYaw = lookPitch = 0;
      orbP = null;
    };
    self.drag = (dx, dy) => {
      if (mode === "pilot") {
        // Umschauen: wie Greifen der Welt (nach rechts ziehen = nach links schauen), begrenzt
        lookYaw = clamp(lookYaw - dx * 0.006, -1.6, 1.6);
        lookPitch = clamp(lookPitch + dy * 0.004, -0.7, 0.7);
        return true;
      }
      if (mode !== "orbit") return false;
      yaw -= dx * 0.008;
      pitch = clamp(pitch + dy * 0.005, 0.08, 1.45);
      return true;
    };
    self.turn = (dyaw, dpitch) => {
      if (mode === "pilot") {
        lookYaw = clamp(lookYaw + dyaw, -1.6, 1.6);
        lookPitch = clamp(lookPitch - dpitch, -0.7, 0.7);
        return true;
      }
      if (mode !== "orbit") return false;
      yaw -= dyaw;
      pitch = clamp(pitch + dpitch, 0.08, 1.45);
      return true;
    };
    self.tap = () => {
      if (mode !== "cine") return false;
      camClock = (Math.floor(camClock / SHOT) + 1) * SHOT;
      return true;
    };
    self.vor = ms => {
      camClock += ms;
    };
    self.shotNow = () => shot;
    self.shotCount = () => (mode === "cine" ? camK : -1);
    self.heading = () => hdg;
    self.letzte = () => letzte;

    /* Kurs aus dem Weg ± w; steht der Skifahrer (kein Weg), wächst das Fenster; ohne jeden Weg gilt der letzte Kurs */
    function kurs(tn, w) {
      for (const f of [1, 4, 12, 40, 200]) {
        const h = env.heading(tn, w * f);
        if (h !== null) {
          hdg = h;
          hdgOk = true;
          return h;
        }
      }
      return hdg;
    }
    /* Kamera am Boden: Auge ez nie unter Gelände + m; Nahebene so, dass nichts abgeschnitten wird */
    const nahe = (abstandGelaende, dist) => clamp(Math.min(abstandGelaende * 0.45, dist * 0.08), 0.12, 3);

    /* c: {tn (ms), cur [x, y, z], now (ms), playing, speed, W, H, zex, gCur} */
    self.frame = c => {
      const m = env.mitte(),
        tn = c.tn,
        t0 = c.now,
        dtf = frameLast ? Math.min(120, t0 - frameLast) : 0;
      frameLast = t0;
      let reset = false;
      if (lastTn !== null && Math.abs(tn - lastTn) > Math.max(20000, (c.speed || 60) * 400)) {
        reset = true;
        anchor = null;
        orbP = null;
        camK = -1;
      }
      if (lastTn === null) reset = true;
      lastTn = tn;
      const gCur = c.gCur != null ? c.gCur : env.groundAt(c.cur[0], c.cur[1]),
        // Lift: die Spur liegt am Seil (4,5 m über dem Schnee), der Skifahrer hängt 3 m darunter; der Körper (Füße) ist die Bezugslage aller Kameras
        liftW = clamp((c.cur[2] - gCur - 0.12) / 4.38, 0, 1),
        cur = [c.cur[0], c.cur[1], c.cur[2] - 3 * liftW],
        sp = Math.max(1, c.playing ? c.speed : 1),
        w = clamp(1500 + 60 * sp, 1500, 9000),
        h = kurs(tn, w),
        fx = Math.sin(h),
        fy = Math.cos(h),
        rx = fy,
        ry = -fx,
        va = env.atT(tn - 1000),
        vb = env.atT(tn + 1000),
        v = Math.hypot(vb[0] - va[0], vb[1] - va[1]) / 2, // m/s
        ch = [cur[0], cur[1], cur[2] + 1.0]; // Brust des Skifahrers
      let out;
      if (mode === "orbit") out = orbit(c, m, cur, ch, dtf, reset);
      else if (mode === "pilot") out = pilot(c, tn, cur, gCur, fx, fy, rx, ry);
      else if (mode === "chase") out = chase(cur, ch, v, fx, fy, dtf, reset);
      else out = cine(c, tn, cur, ch, v, sp, fx, fy, rx, ry, dtf, reset);
      letzte = out;
      return out;
    };

    /* Verfolger: niedrig hinter dem Skifahrer in Fahrtrichtung, je schneller, desto weiter zurück */
    function chase(cur, ch, v, fx, fy, dtf, reset) {
      const D = (sk * (6.5 + Math.min(v, 30) * 0.3)) / zoom,
        hh = Math.max(1.8, 1.7 + D * 0.07),
        ex = cur[0] - fx * D,
        ey = cur[1] - fy * D,
        e0 = [ex, ey, ebene(cur[0], cur[1], cur[2])(ex, ey) + hh],
        tg = [cur[0] + fx * 5 * sk, cur[1] + fy * 5 * sk, cur[2] + 1.0];
      return fertig(e0, tg, ch, 1.9, 0.5, 40 * sk, dtf, reset, 1.0, "chase", D);
    }
    function fertig(e0, tg, ch, mE, mT, liftMax, dtf, reset, fov, art, D) {
      const r = Math.max(1.5, zelle() * 0.35),
        s = sichern(e0, ch, mE, mT, r, liftMax, dtf, reset),
        e = s.e,
        gE = gmax(e[0], e[1], r),
        dist = Math.hypot(e[0] - ch[0], e[1] - ch[1], e[2] - ch[2]);
      // steil von oben: das Ziel liegt unter der Kamera, die Blickrichtung zeigt auf den Skifahrer selbst
      const tz = s.oben ? ch : tg;
      return {eye: [e[0], e[1], e[2] - env.mitte().minZ], target: [tz[0], tz[1], tz[2] - env.mitte().minZ], up: [0, 0, 1], fov, near: nahe(e[2] - gE, dist), far: 80000, fog: 0.00016, needDet: true, zv: 1, art, D, pull: s.pull, lift: s.lift, oben: s.oben, eyeReal: e, ziel: ch};
    }

    /* Skifahrer-Sicht: Auge in Augenhöhe, Blick in Fahrtrichtung und entlang des Hangs, Umschauen durch Ziehen */
    function pilot(c, tn, cur, gCur, fx, fy, rx, ry) {
      const A = env.atT(tn - 1500),
        B = env.atT(tn + 1500),
        L = Math.hypot(B[0] - A[0], B[1] - A[1]),
        slope = L > 3 ? Math.atan2(B[2] - A[2], L) : 0,
        auge = 1.7 * sk,
        r = 1.5,
        ez = Math.max(cur[2] + auge, gmax(cur[0], cur[1], r) + 0.9),
        hy = Math.atan2(fx, fy) + lookYaw,
        pn = clamp(clamp(slope * 0.85, -0.7, 0.7) - 0.06 + lookPitch, -1.3, 1.3),
        e = [cur[0], cur[1], ez],
        dir = [Math.sin(hy) * Math.cos(pn), Math.cos(hy) * Math.cos(pn), Math.sin(pn)],
        fov = 2 * Math.atan(Math.tan(0.55) / clamp(zoom, 0.6, 4));
      void rx;
      void ry;
      const mz = env.mitte().minZ;
      return {eye: [e[0], e[1], e[2] - mz], target: [e[0] + dir[0] * 100, e[1] + dir[1] * 100, e[2] - mz + dir[2] * 100], up: [0, 0, 1], fov, near: 0.2, far: 80000, fog: 0.00016, needDet: true, zv: 1, art: "pilot", eyeReal: e, ziel: [cur[0], cur[1], cur[2] + 1.0], pull: 1, lift: 0, lookYaw, lookPitch, alt: ez};
    }

    /* Kino am Boden */
    function cine(c, tn, cur, ch, v, sp, fx, fy, rx, ry, dtf, reset) {
      const dtc = camLast ? Math.min(120, c.now - camLast) : 0;
      camLast = c.now;
      camClock += dtc;
      const k = Math.floor(camClock / SHOT);
      if (k !== camK || !anchor) {
        const neu = camK !== -1 || !anchor;
        camK = k;
        const liste = env.art && env.art(tn) === 1 ? LIFT : LAUF;
        shot = liste[k % liste.length];
        anchor = {sd: k % 2 ? 1 : -1};
        const lead = (7000 * Math.min(sp, 30)) / 10 + 3000,
          A = env.atT(tn + lead);
        const D0 = 1 + Math.min(sp, 300) / 220;
        if (shot === "pass") {
          const lat = 7 * sk * D0 * anchor.sd;
          anchor.p = [A[0] + rx * lat, A[1] + ry * lat, 0];
          anchor.p[2] = env.groundAt(anchor.p[0], anchor.p[1]) + 1.5;
        } else if (shot === "front") {
          const A2 = env.atT(tn + lead * 1.4),
            lat = 3.5 * sk * anchor.sd;
          anchor.p = [A2[0] + rx * lat, A2[1] + ry * lat, 0];
          anchor.p[2] = env.groundAt(anchor.p[0], anchor.p[1]) + 1.4;
        }
        void neu;
        reset = true;
      }
      const D = (1 + Math.min(sp, 300) / 220) / zoom,
        tg = [cur[0] + fx * 4 * sk, cur[1] + fy * 4 * sk, cur[2] + 1.0];
      let e0,
        look = tg,
        liftMax = 45 * sk * D,
        fov = 0.95;
      if (shot === "chase") {
        const d = (4.5 + Math.min(v, 30) * 0.2) * sk * D;
        const ex = cur[0] - fx * d,
          ey = cur[1] - fy * d;
        e0 = [ex, ey, ebene(cur[0], cur[1], cur[2])(ex, ey) + 1.3 + d * 0.04];
      } else if (shot === "pass" || shot === "front") {
        e0 = anchor.p.slice();
        look = ch;
        fov = shot === "pass" ? 0.8 : 0.9;
      } else if (shot === "slope") {
        // Hang von oben: von weiter oben am Hang (Fahrtrichtung zurück) und erhöht, Blick auf den Skifahrer
        const d = 26 * sk * D,
          gx = cur[0] - fx * d,
          gy = cur[1] - fy * d;
        e0 = [gx, gy, Math.max(ebene(cur[0], cur[1], cur[2])(gx, gy), env.groundAt(gx, gy)) + 15 * sk * D];
        look = ch;
        fov = 0.9;
        liftMax = 60 * sk * D;
      } else if (shot === "side") {
        const lat = 9 * sk * D * anchor.sd;
        e0 = [cur[0] + rx * lat + fx * 2, cur[1] + ry * lat + fy * 2, 0];
        e0[2] = Math.max(ebene(cur[0], cur[1], cur[2])(e0[0], e0[1]), env.groundAt(e0[0], e0[1])) + 1.7;
        look = ch;
        fov = 0.85;
      } else {
        // liftview: Ausblick aus dem Lift – das Auge am Lift, der Blick seitlich ins Tal und leicht nach vorn
        const hy = Math.atan2(fx, fy) + anchor.sd * 0.9,
          pn = -0.2,
          z = cur[2] + 1.45;
        e0 = [cur[0], cur[1], z];
        look = [e0[0] + Math.sin(hy) * Math.cos(pn) * 100, e0[1] + Math.cos(hy) * Math.cos(pn) * 100, z + Math.sin(pn) * 100];
        const mz = env.mitte().minZ,
          r = 1.5,
          ez = Math.max(z, gmax(e0[0], e0[1], r) + 0.9);
        return {eye: [e0[0], e0[1], ez - mz], target: [look[0], look[1], look[2] - mz], up: [0, 0, 1], fov: 1.05, near: 0.25, far: 80000, fog: 0.00016, needDet: true, zv: 1, shot, k, art: "cine", eyeReal: [e0[0], e0[1], ez], ziel: ch, pull: 1, lift: 0};
      }
      const o = fertig(e0, look, ch, shot === "pass" || shot === "front" ? 1.6 : 1.9, 0.5, liftMax, dtf, reset, fov, "cine", D);
      o.shot = shot;
      o.k = k;
      return o;
    }

    /* Umkreisen (Außenansicht um den ganzen Skitag): bei Zoom 1 passt alles ins Bild, ab Zoom 1,15 folgt die Kamera dem Skifahrer; die Neigung steigt, bis die Sicht zum Skifahrer UND zur Mitte frei ist */
    function orbit(c, m, cur, ch, dtf, reset) {
      const zex = c.zex,
        W = c.W,
        H = c.H,
        cx = m.cx,
        cy = m.cy,
        midZ = m.midZ,
        minZ = m.minZ,
        tz = v => (v - minZ) * zex;
      if (sphZ !== zex) {
        sphZ = zex;
        sphR = 300;
        for (const q of env.spur()) sphR = Math.max(sphR, Math.hypot(q[0] - cx, q[1] - cy, (q[2] - midZ) * zex));
      }
      const fol = clamp((zoom - 1.15) / 0.9, 0, 1),
        c0 = [cx, cy, (midZ - minZ) * zex],
        cz = tz(cur[2]),
        target = [c0[0] + (cur[0] - c0[0]) * fol, c0[1] + (cur[1] - c0[1]) * fol, c0[2] + (cz - c0[2]) * fol],
        hf = 2 * Math.atan((Math.tan(0.4) * W) / H),
        r = ((sphR / Math.sin(Math.min(0.8, hf) / 2)) * 1.05) / zoom,
        eyeAt = pe => [target[0] + r * Math.sin(yaw) * Math.cos(pe), target[1] - r * Math.cos(yaw) * Math.cos(pe), target[2] + r * Math.sin(pe)],
        real = e => [e[0], e[1], e[2] / zex + minZ],
        zr = Math.max(2, zelle() * 0.7),
        mE = Math.max(6, r * 0.01 / Math.max(1, zex)),
        ok = pe => {
          const e = real(eyeAt(pe));
          return frei(e[0], e[1], e[2], ch[0], ch[1], ch[2], mE, 0.5, zr); // die Mitte des Tages kann im Berg liegen: geprüft wird nur die Sicht zum Skifahrer
        };
      let pe = pitch;
      for (let it = 0; it < 40 && pe < 1.5; it++) {
        if (ok(pe)) break;
        pe = Math.min(1.5, pe + 0.04);
      }
      // anheben sofort, lösen weich (nur in der Wiedergabe; im Stand gilt sofort die freie Neigung)
      if (orbP === null || reset) orbP = pe;
      else if (pe > orbP) orbP = pe;
      else orbP += (pe - orbP) * (c.playing && dtf ? 1 - Math.exp(-dtf / 300) : 1);
      if (!ok(orbP)) orbP = pe;
      const eye = eyeAt(orbP),
        eR = real(eye),
        gE = gmax(eR[0], eR[1], zr);
      return {eye, target, up: [0, 0, 1], fov: 0.8, near: clamp((eR[2] - gE) * 0.4, 0.8, r * 0.02), far: r * 14 + 40000, fog: 0.1 / (r + m.span * 2 + 6000), needDet: zoom > 2.5, zv: zex, r, pe: orbP, art: "orbit", eyeReal: eR, ziel: ch, pull: 1, lift: 0};
    }
  }
  KameraSki.SHOT = SHOT;
  KameraSki.MODI = MODI;
  KameraSki.LAUF = LAUF;
  KameraSki.LIFT = LIFT;
  root.KameraSki = KameraSki;
  if (typeof module !== "undefined" && module.exports) module.exports = KameraSki;
})(typeof window !== "undefined" ? window : globalThis);
