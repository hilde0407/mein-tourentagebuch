'use strict';
/* Akku (2.68.1): Takt für wiederkehrende Aufgaben der Oberfläche (Fortschrittsabfragen, Sekundentakt der Aufzeichnen-Seite). Takt.alle(fn, ms[, {verdeckt}]) verhält sich wie setInterval,
   hält aber an, solange die App nicht sichtbar ist (document.visibilityState === 'hidden', z. B. Bildschirm aus oder andere App im Vordergrund), und ruft fn beim Zurückkehren sofort einmal auf.
   Mit opt.verdeckt (ms) läuft der Takt stattdessen im Hintergrund langsamer weiter (nötig, wo die Übergabe nicht warten darf). Takt.weg(h) beendet ihn (null und mehrfach erlaubt).
   Die Hülle (Dienste, Aufzeichnung) läuft unabhängig davon weiter – angehalten wird nur die Abfrage in der Oberfläche. Reine Logik mit austauschbarer Umgebung (Test: tests/test_takt.js). */
(function (root) {
  function neu(env) {
    const sichtbar = () => !env.doc || env.doc.visibilityState !== 'hidden';
    function alle(fn, ms, opt) {
      const h = { id: null, ms: null, weg: false, laeufe: 0 };
      const v = opt && opt.verdeckt > 0 ? opt.verdeckt : 0;
      const los = m => { if (h.id != null) env.clearI(h.id); h.id = null; h.ms = null; if (m > 0) { h.ms = m; h.id = env.setI(() => { h.laeufe++; fn(); }, m); } };
      const stand = () => { if (!h.weg) los(sichtbar() ? ms : v); };
      h.onVis = () => {
        if (h.weg) return;
        const war = h.ms;
        stand();
        if (sichtbar() && war !== ms) { h.laeufe++; fn(); }     // wieder sichtbar: sofort aktuell
      };
      h.stop = () => { h.weg = true; if (h.id != null) env.clearI(h.id); h.id = null; h.ms = null; if (env.doc) env.doc.removeEventListener('visibilitychange', h.onVis); };
      if (env.doc) env.doc.addEventListener('visibilitychange', h.onVis);
      stand();
      return h;
    }
    function weg(h) { if (h && typeof h.stop === 'function') h.stop(); }
    return { alle, weg, neu };
  }
  const echt = typeof document !== 'undefined' ? { doc: document, setI: (f, m) => setInterval(f, m), clearI: i => clearInterval(i) } : { doc: null, setI: setInterval, clearI: clearInterval };
  root.Takt = neu(echt);
  root.Takt.neu = neu;
  if (typeof module !== 'undefined' && module.exports) module.exports = root.Takt;
})(typeof window !== 'undefined' ? window : globalThis);
