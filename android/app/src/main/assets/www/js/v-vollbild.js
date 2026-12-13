'use strict';
/* Vollbild-Baustein für Bildflächen (2.53.0), nach der App „Flugbuch“ (setFs, poke, Tipp aufs Bild, exitFs3d) – ohne Bezug zur Flug-Ansicht, damit auch andere Sportarten ihn nutzen können (Ski Alpin).
   Benutzung: const vb = new Vollbild3D({box, bild, bedienung: [Elemente], knopf, ...}); vb.umschalten(); vb.destroy().
   Was er tut:
   · setzen(an): Klasse „gsfull“ auf box (fixierte Ebene über der ganzen Seite) und „gsfs“ auf <html>; in der App die Systemleisten aus-/einblenden (Native.call("fullscreen", {on}), dieselbe Brücke wie die Diashow;
     Drehen bleibt erlaubt); im Browser stattdessen die Fullscreen-API (Ersatz; die fixierte Ebene gilt in jedem Fall). Danach wird die Zeichenfläche neu berechnet (onGroesse), sofort, im nächsten Bild und danach alle 100 ms bis etwa 2 s.
   · Bedienung liegt im Vollbild über dem Bild: Tipp aufs Bild blendet sie ein/aus, nach 4 s (Test-Haken window.GS_AUSBLEND_MS) blendet sie sich von selbst aus (poke() startet die Zeit neu; jede Bedienung ruft poke()). Ausgeblendet = Klasse „gsoff“ auf box.
   · Kino (opt.tippEigen() gibt true zurück): der Tipp gehört dem Bild (nächste Einstellung), die Bedienung wird nur eingeblendet. Doppeltipp: opt.doppel().
   · opt.zurueck (Name auf window, Vorgabe „__gsVoll“): die Zurück-Taste der App ruft window[zurueck](false) und beendet so zuerst das Vollbild.
   Hinweis zur Sicherheit: keine Inline-Handler, kein innerHTML mit Daten. */
(function (root) {
  "use strict";
  const ICO = {
    an: '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" focusable="false"><path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    aus: '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" focusable="false"><path d="M9 4v5H4M15 4v5h5M15 20v-5h5M9 20v-5H4" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  };
  function Vollbild3D(opt) {
    const self = this,
      box = opt.box,
      bild = opt.bild || box,
      bed = (opt.bedienung || []).filter(Boolean),
      knopf = opt.knopf || null,
      zeit = () => opt.ausblendenMs || root.GS_AUSBLEND_MS || 4000, // root.GS_AUSBLEND_MS: reiner Test-Haken (ms), in der Produktion nie gesetzt
      NACH = 20, // so oft wird die Größe nach dem Umschalten/Drehen nachgeprüft (alle 100 ms, also bis etwa 2 s)
      name = opt.zurueck || "__gsVoll";
    let an = false,
      hideT = null,
      nachT = null,
      tapS = null,
      lastTap = 0,
      tot = false,
      fsApi = false;
    const inApp = () => !!root.MTApp;
    const bruecke = on => {
      try {
        if (inApp() && typeof Native !== "undefined") Native.call("fullscreen", {on}).catch(() => {});
      } catch (e) {
        /* ohne Hülle egal */
      }
    };
    const zeigen = () => box.classList.remove("gsoff");
    const verbergen = () => {
      if (!an) return;
      box.classList.add("gsoff");
      if (opt.onAus) opt.onAus();
    };
    /* Größe der Zeichenfläche sicher nachziehen: sofort, im nächsten Bild und danach alle 100 ms (bis etwa 2 s), falls das Umschalten/Drehen verzögert wirkt (langsames Gerät, gedrosselte Bilder) –
       onGroesse ist billig, wenn sich nichts geändert hat */
    const groesse = () => {
      if (!opt.onGroesse || tot) return;
      clearInterval(nachT);
      opt.onGroesse();
      root.requestAnimationFrame(() => !tot && opt.onGroesse());
      let k = 0;
      nachT = setInterval(() => {
        if (tot || ++k > NACH) return clearInterval(nachT);
        opt.onGroesse();
      }, 100);
    };
    /* Bedienung zeigen und die Ausblendzeit neu starten (nur im Vollbild läuft die Zeit) */
    self.poke = () => {
      if (tot) return;
      zeigen();
      clearTimeout(hideT);
      if (an) hideT = setTimeout(verbergen, zeit());
    };
    self.istAn = () => an;
    self.bedienungSichtbar = () => !box.classList.contains("gsoff");
    self.setzen = on => {
      on = !!on;
      if (tot || on === an) return;
      an = on;
      clearTimeout(hideT);
      box.classList.toggle("gsfull", on);
      root.document.documentElement.classList.toggle("gsfs", on);
      root[name] = on ? self.setzen : null; // Zurück-Taste (mtBack in js/app.js)
      bruecke(on);
      if (!inApp() && box.requestFullscreen) {
        if (on) {
          try {
            const r = box.requestFullscreen();
            fsApi = true;
            if (r && r.catch) r.catch(() => (fsApi = false));
          } catch (e) {
            fsApi = false;
          }
        } else if (root.document.fullscreenElement) {
          try {
            const r = root.document.exitFullscreen();
            if (r && r.catch) r.catch(() => {});
          } catch (e) {
            /* egal */
          }
          fsApi = false;
        }
      }
      if (knopf) {
        knopf.innerHTML = on ? ICO.aus : ICO.an;
        const l = on ? "Vollbild beenden" : "Vollbild";
        knopf.setAttribute("aria-label", l);
        knopf.title = l;
        knopf.setAttribute("aria-pressed", String(on));
      }
      zeigen();
      self.poke();
      if (opt.onAender) opt.onAender(on);
      groesse();
    };
    self.umschalten = () => self.setzen(!an);
    self.beenden = () => {
      if (!an) return false;
      self.setzen(false);
      return true;
    };
    // Tipp aufs Bild (nicht auf die Bedienung): Bedienung ein/aus; beim Kino nur einblenden; Doppeltipp zurücksetzen
    const ignorieren = e => !!(e.target.closest && e.target.closest(opt.ignorieren || ".gsctl,.gstools,.gsmsg,button,input,select,label"));
    const down = e => {
      tapS = ignorieren(e) ? null : {x: e.clientX, y: e.clientY, t: Date.now()};
    };
    const up = e => {
      const t0 = tapS;
      tapS = null;
      if (!t0 || Date.now() - t0.t > 350 || Math.abs(e.clientX - t0.x) > 10 || Math.abs(e.clientY - t0.y) > 10) return;
      const now = Date.now(),
        dbl = now - lastTap < 320;
      lastTap = dbl ? 0 : now;
      if (dbl && opt.doppel) opt.doppel();
      if (!an) return;
      if (opt.tippEigen && opt.tippEigen()) return self.poke();
      if (box.classList.contains("gsoff")) self.poke();
      else {
        clearTimeout(hideT);
        verbergen();
      }
    };
    bild.addEventListener("pointerdown", down, true);
    bild.addEventListener("pointerup", up, true);
    // jede Bedienung hält die Bedienung sichtbar
    for (const b of bed) {
      b.addEventListener("pointerdown", () => self.poke(), true);
      b.addEventListener("input", () => self.poke(), true);
      b.addEventListener("click", () => self.poke(), true);
    }
    const fsc = () => {
      if (an && fsApi && !root.document.fullscreenElement) self.setzen(false); // Esc im Browser-Vollbild beendet auch unsere Ebene
    };
    root.document.addEventListener("fullscreenchange", fsc);
    // Drehen/Größenänderung des Fensters: Zeichenfläche neu berechnen
    const gr = groesse;
    root.addEventListener("resize", gr);
    root.addEventListener("orientationchange", gr);
    if (knopf) {
      knopf.innerHTML = ICO.an;
      knopf.onclick = self.umschalten;
    }
    self.destroy = () => {
      if (tot) return;
      self.setzen(false);
      tot = true;
      clearTimeout(hideT);
      clearInterval(nachT);
      bild.removeEventListener("pointerdown", down, true);
      bild.removeEventListener("pointerup", up, true);
      root.document.removeEventListener("fullscreenchange", fsc);
      root.removeEventListener("resize", gr);
      root.removeEventListener("orientationchange", gr);
      if (root[name] === self.setzen) root[name] = null;
      root.document.documentElement.classList.remove("gsfs");
    };
  }
  Vollbild3D.ICO = ICO;
  root.Vollbild3D = Vollbild3D;
})(typeof window !== "undefined" ? window : globalThis);
