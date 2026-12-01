'use strict';
/* 2.28.1: Fotos mit Personen – Erkennung auf dem Gerät anstoßen, Ergebnis am Foto merken, Handwahl speichern, Diagnose „Gesichtserkennung testen“.
   Alles bleibt auf dem Handy: die Hülle prüft das gespeicherte Foto mit Google ML Kit (Modell in der App, seit 2.39.0), es geht nichts ins Netz. Logik: js/calc-personen.js.
   Die Erkennung ist ein Vorschlag. Sie findet Gesichter von vorn und leicht von der Seite, keine Rückenansichten; was du von Hand markierst, gilt immer. */
const Personen = {
  /** Ein Foto prüfen und das Ergebnis speichern (frisch lesen, damit zwischenzeitliche Änderungen nicht überschrieben werden). Gibt die Zahl zurück, -1 bei Fehler/ohne Hülle. */
  async erkenne(p) {
    if (!Native.available()) return -1;
    let n;
    try { n = parseInt(await Native.call('photoFaces', { id: p.id }), 10); } catch (e) { return -1; }
    const r = PersonenCalc.ergebnis(n);
    if (!r) return -1;
    try {
      const cur = await DB.get('photos', p.id);
      if (cur && cur.fman == null) { Object.assign(cur, r); await DB.put('photos', cur); }
    } catch (e) { /* nur nicht gemerkt */ }
    if (p.fman == null) Object.assign(p, r);
    return r.faces;
  },
  /** Fotos nachprüfen, bei denen es nötig ist (nie geprüft, Fehler, Ergebnis eines älteren Stands); nacheinander, höchstens MAX_NACH. fertig(p) nach jedem Foto. Gibt die Zahl der Änderungen zurück. */
  async nachzaehlen(fotos, fertig) {
    if (!Native.available()) return 0;
    let geaendert = 0;
    for (const p of fotos.filter(PersonenCalc.braucht).slice(0, PersonenCalc.MAX_NACH)) {
      const vor = PersonenCalc.mitPerson(p);
      const n = await Personen.erkenne(p);
      if (n < 0) continue;
      if (PersonenCalc.mitPerson(p) !== vor) geaendert++;
      if (fertig) fertig(p);
    }
    return geaendert;
  },
  /** Handwahl speichern: wert true = Person, false = keine Person. */
  async markiere(p, wert) {
    Object.assign(p, PersonenCalc.handwahl(wert));
    const cur = await DB.get('photos', p.id);
    if (cur) { Object.assign(cur, PersonenCalc.handwahl(wert)); await DB.put('photos', cur); }
  },
  /** Einstellungen → Über die App → „Gesichtserkennung testen …“: ein Foto der App wählen, Treffer als Kreise zeigen, Zahlen nennen. */
  async diagnose() {
    const fotos = (await DB.all('photos')).filter(p => !p.video).sort((a, b) => (b.ts || 0) - (a.ts || 0)).slice(0, 36);
    const out = h('div', { id: 'pd-ergebnis', 'aria-live': 'polite' }, h('p', { class: 'muted' }, 'Wähle ein Foto.'));
    const zeige = async p => {
      out.replaceChildren(h('p', { class: 'muted' }, 'Wird geprüft …'));
      let info;
      try { info = await Native.json('photoFacesInfo', { id: p.id }); } catch (e) { info = { n: -1, fehler: String(e && e.message || e) }; }
      const ring = (info.treffer || []).map(x => {
        const r = Math.max(0.02, x.r * 2.4) * 100;      // grob die Gesichtsgröße: ein Vielfaches des Augenabstands, in Prozent der langen Seite
        const w = info.w || 1, hh = info.h || 1, lang = Math.max(w, hh);
        return h('i', { class: 'pd-ring', style: 'left:' + (x.x * 100) + '%;top:' + (x.y * 100) + '%;width:' + (r * lang / w) + '%;height:' + (r * lang / hh) + '%' });
      });
      out.replaceChildren(
        h('div', { class: 'pd-bild' }, h('img', { src: Photos.thumb(p.id), alt: 'Geprüftes Foto ' + (p.name || '') }), ...ring),
        ...PersonenCalc.diagnose(info).map(t => h('p', { class: 'small' }, t)),
        h('p', { class: 'muted small' }, 'Zum Vergleich: In der Fotoauswahl des Komoot-Pakets steht ' + (PersonenCalc.mitPerson(p) ? 'dieses Foto als „mit Person“.' : 'dieses Foto ohne Hinweis.')));
    };
    const grid = h('div', { class: 'kp-grid', id: 'pd-fotos' }, ...fotos.map(p => h('button', { class: 'pd-f', type: 'button', 'data-id': p.id, 'aria-label': 'Foto ' + (p.name || '') + ' prüfen', onclick: () => zeige(p) },
      h('img', { src: Photos.thumb(p.id), alt: '', loading: 'lazy' }))));
    const s = sheet('Gesichtserkennung testen', h('div', { id: 'pd-sheet' },
      h('p', { class: 'muted' }, 'Prüft ein Foto dieser App noch einmal auf dem Gerät und zeigt, was die Erkennung findet. Es geht nichts ins Netz.'),
      fotos.length ? grid : h('p', null, 'Es sind noch keine Fotos in der App.'), out,
      h('div', { class: 'row end wrap' }, h('button', { class: 'btn', id: 'pd-zu', onclick: () => s.close() }, 'Schließen'))));
    return s;
  },
};
