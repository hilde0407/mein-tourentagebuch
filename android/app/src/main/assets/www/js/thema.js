/* 2.75.0 Darstellung hell/dunkel: Wahl „wie das Handy“, „Hell“ oder „Dunkel“. Die Seite trägt dafür die Klasse „dunkel“ am <html> (app.css).
   In der App meldet die Hülle, ob das Handy dunkel eingestellt ist (MTApp.systemDunkel): die Webansicht selbst tut das nicht zuverlässig. Wird im <head> geladen. */
const Thema = {
  KEY: 'mt-thema',
  wahl() { try { const w = localStorage.getItem(Thema.KEY); return w === 'hell' || w === 'dunkel' ? w : 'system'; } catch (e) { return 'system'; } },
  systemDunkel() {
    if (window.MTApp && MTApp.systemDunkel) return !!MTApp.systemDunkel();
    return !!(window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches);
  },
  dunkel() { const w = Thema.wahl(); return w === 'dunkel' || (w === 'system' && Thema.systemDunkel()); },
  anwenden() {
    const d = Thema.dunkel(), el = document.documentElement;
    if (el.classList.contains('dunkel') === d) return;
    el.classList.toggle('dunkel', d);
    window.dispatchEvent(new Event('mtthema'));
  },
  setzen(w) {
    try { localStorage.setItem(Thema.KEY, w); } catch (e) { /* gilt dann nur bis zum Schließen */ }
    if (window.MTApp && MTApp.setThema) MTApp.setThema(w);
    Thema.anwenden();
  },
};
Thema.anwenden();
window.addEventListener('mtsystem', Thema.anwenden);
window.addEventListener('mtresume', Thema.anwenden);
if (window.matchMedia) matchMedia('(prefers-color-scheme: dark)').addEventListener('change', Thema.anwenden);
