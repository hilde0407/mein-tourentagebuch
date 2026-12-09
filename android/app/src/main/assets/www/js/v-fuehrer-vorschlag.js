'use strict';
/* Wanderführer: Vorschläge („Drei Touren für Samstag“, 2.50.0), Oberfläche – wie in Meine Touren 3.104.0. Rechnung in js/calc-fuehrer-vorschlag.js (gleiche Gewichte, gleiche Erkennung der Hinweise, gleiche Ziehung
   mit Seed). Leitfaden Regel „Vorschläge und Beschreibung im PDF“: Der Knopf heißt „Vorschläge …“ (neben „Einkehr …“), das Fenster „Vorschläge“, die Eingaben „Ausgangsort“ (Vorgabe: zuletzt gewählter Ort dieses
   Geräts, sonst der Heimatort aus Mehr → Einstellungen → Persönliches und Startseite; „Ändern …“ mit Ortssuche wie beim Heimatort, „Mein Standort“ nur auf Tippen und nie gespeichert, „Heimatort“), „Strecke“ (Beliebig, Bis 10/15/20 km;
   Obergrenze, kein „Länge“) und „Sportart“ (nur bei mehr als einer); ein Zug heißt „Anders würfeln“ und zeigt Gezeigtes nicht noch einmal, solange es andere gibt. Die Jahreszeit ist nur ein Gewicht und ein „Hinweis aus
   der Beschreibung“ mit dem Wortlaut aus dem Buch, nie ein Filter. Reine Berechnung und Anzeige: nichts wird geändert; gemerkt werden nur Ort und Strecke in diesem Browser bzw. dieser App (localStorage, nicht in der Sicherung).
   Dialog: „Schließen“ links, Hauptaktion „Anders würfeln“ rechts. */
Object.assign(Buecher, {
  VS_ZEIT: { winter: 'Winter', fruehling: 'Frühling', sommer: 'Sommer', herbst: 'Herbst' },
  VS_KM: { 0: 'Beliebig', 10: 'Bis 10 km', 15: 'Bis 15 km', 20: 'Bis 20 km' },
  /** Neuer Zufallswert für einen Zug (die Prüfung ersetzt diese Funktion, damit der Zug bekannt ist). */
  vsNeuerSeed() { return 1 + Math.floor(Math.random() * 1e9); },
  /** Zuletzt gewählter Ort und Strecke: nur in diesem Gerät (localStorage); jeder Zugriff gesichert. */
  vsMerk(k, v) {
    try { if (v === undefined) return localStorage.getItem('fuvs_' + k); localStorage.setItem('fuvs_' + k, v); } catch (e) { /* ohne Speicher */ }
    return null;
  },
  /** Standort des Geräts, nur auf Tippen: { la, lo } oder { e: 1 (nicht erlaubt) | 0 (nicht verfügbar) }. Wird nicht gespeichert. */
  vsStandort() {
    return new Promise(ok => {
      const rueck = () => { try { const s = window.MTApp ? JSON.parse(MTApp.status() || '{}') : null; if (s && isFinite(s.lat) && isFinite(s.lon) && s.lat != null) return ok({ la: +s.lat, lo: +s.lon }); } catch (e) { /* ohne */ } ok(null); };
      if (!navigator.geolocation) return ok(rueck() || { e: 0 });
      let fertig = false; const tm = setTimeout(() => { if (!fertig) { fertig = true; ok({ e: 0 }); } }, 20000);
      navigator.geolocation.getCurrentPosition(p => { if (fertig) return; fertig = true; clearTimeout(tm); ok({ la: p.coords.latitude, lo: p.coords.longitude }); },
        e => { if (fertig) return; fertig = true; clearTimeout(tm); ok({ e: e && e.code === 1 ? 1 : 0 }); }, { enableHighAccuracy: false, maximumAge: 300000, timeout: 15000 });
    });
  },
  /** Ortssuche wie beim Heimatort (Nominatim über die Hülle): [{ n: Name, la, lo }]. Wirft mit verständlichem Grund. */
  async vsOrtSuche(q) {
    const r = await Native.http({ url: 'https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&accept-language=de&q=' + encodeURIComponent(q), headers: { 'User-Agent': 'MeinTourentagebuch/1.0' } });
    if (r.status !== 200) throw new Error('Ortssuche: HTTP ' + r.status);
    const l = JSON.parse(r.body);
    return (Array.isArray(l) ? l : []).filter(e => e && isFinite(+e.lat) && isFinite(+e.lon)).map(e => ({ n: String(e.display_name || '').split(',').slice(0, 2).join(',').trim(), voll: String(e.display_name || ''), la: +(+e.lat).toFixed(5), lo: +(+e.lon).toFixed(5) }));
  },
  /** Alles, was die Rechnung braucht, aus dem Gerät lesen (einmal beim Öffnen). */
  async vsDaten() {
    const buecher = await Buecher.liste(), texte = {};
    for (const b of buecher) texte[b.id] = await Buecher.texte(b.id);
    const bs = await Buecher.bilderStand(buecher), bilder = {}; for (const k of Object.keys(bs.buecher)) bilder[k] = bs.buecher[k].t;
    const st = await Buecher.stand(buecher), tm = {}; for (const t of await Tours.list()) tm[t.id] = t;
    return { buecher, texte, bilder, stand: st, tm };
  },
  /** 2.52.0: Ausgangsort wie im Blatt „Vorschläge“ (auch für „Als Nächstes“): { heim: Heimatort oder null, ort: zuletzt gewählter Ort dieses Geräts, sonst der Heimatort, sonst null }. */
  vsStart() {
    const FV = FuehrerVorschlag;
    const heim = FV.ortOk({ la: parseFloat(Set_.get('homeLat')), lo: parseFloat(Set_.get('homeLon')) }) ? { n: Set_.get('homeName') || 'Heimatort', la: parseFloat(Set_.get('homeLat')), lo: parseFloat(Set_.get('homeLon')) } : null;
    let merk = null; try { merk = JSON.parse(Buecher.vsMerk('ort') || 'null'); } catch (e) { merk = null; }
    return { heim, ort: merk && FV.ortOk(merk) ? merk : heim };
  },
  /** Blatt „Vorschläge“. o: { zeige(buchId, buchtourId) } zeigt eine Buchtour auf der Seite (öffnet ihre Beschreibung). */
  async vorschlagBlatt(o) {
    const FV = FuehrerVorschlag, D = await Buecher.vsDaten(), monat = new Date().getMonth() + 1;
    const { heim, ort } = Buecher.vsStart();
    const km0 = +Buecher.vsMerk('km') || 0;
    const S = { ort, km: FV.STRECKEN.includes(km0) ? km0 : 0, sp: '', seed: Buecher.vsNeuerSeed(), ausser: [], sportarten: [], offen: false };
    const ortName = h('b', { id: 'fu-vs-ort', translate: 'no' }), aendern = h('button', { type: 'button', class: 'btn sm', id: 'fu-vs-aendern', 'aria-expanded': 'false', 'aria-controls': 'fu-vs-ed', onclick: () => { S.offen = !S.offen; zeigeEd(); if (S.offen) q.focus(); } }, 'Ändern …');
    const q = h('input', { type: 'search', id: 'fu-vs-q', placeholder: 'Ort oder Adresse suchen', 'aria-label': 'Ort oder Adresse suchen', autocomplete: 'off', onkeydown: e => { if (e.key === 'Enter') { e.preventDefault(); suche(); } } });
    const res = h('div', { id: 'fu-vs-res', role: 'status', 'aria-live': 'polite' });
    const geo = h('button', { type: 'button', class: 'btn sm', id: 'fu-vs-geo', onclick: async () => {
      res.textContent = 'Standort wird gesucht …'; const g = await Buecher.vsStandort(); if (!ed.isConnected) return;
      if (g && g.la != null) return setOrt({ n: 'Mein Standort', la: g.la, lo: g.lo }, false);      // wird nicht gespeichert
      res.textContent = g && g.e ? 'Der Standort ist nicht erlaubt.' : 'Der Standort ist nicht verfügbar.';
    } }, 'Mein Standort');
    const hm = heim ? h('button', { type: 'button', class: 'btn sm', id: 'fu-vs-heim', onclick: () => setOrt({ n: heim.n, la: heim.la, lo: heim.lo }, false) }, 'Heimatort') : null;
    const ed = h('div', { class: 'fu-vs-ed', id: 'fu-vs-ed', hidden: true }, h('div', { class: 'row' }, q, h('button', { type: 'button', class: 'btn sm', id: 'fu-vs-suchen', onclick: () => suche() }, 'Suchen')), h('div', { class: 'row wrap' }, geo, hm), res);
    const kmSel = h('select', { id: 'fu-vs-km', onchange: e => { S.km = +e.target.value; Buecher.vsMerk('km', String(S.km)); neu(); } }, FV.STRECKEN.map(v => h('option', { value: v, selected: v === S.km }, Buecher.VS_KM[v])));
    const spSel = h('select', { id: 'fu-vs-sp', onchange: e => { S.sp = e.target.value; neu(); } }), spW = h('label', { class: 'fld', id: 'fu-vs-spw', hidden: true }, 'Sportart', spSel);
    const cnt = h('p', { class: 'muted small', id: 'fu-vs-cnt', role: 'status', 'aria-live': 'polite' }), list = h('div', { class: 'fu-vl', id: 'fu-vs-list' });
    const wuerfel = h('button', { type: 'button', class: 'btn pri', id: 'fu-vs-dice', onclick: () => { S.seed = Buecher.vsNeuerSeed(); zeichne(); } }, 'Anders würfeln');
    const s = sheet('Vorschläge', h('div', { id: 'fu-vs' },
      h('p', { class: 'muted small', id: 'fu-vs-lead' }, 'Bis zu drei Buchtouren, die du noch nicht gewandert bist. Es zählen Entfernung, Strecke, Jahreszeit und deine Bewertung.'),
      h('div', { class: 'fu-vs-o' }, h('span', { class: 'fu-vs-l' }, 'Ausgangsort'), ortName, aendern), ed,
      h('div', { class: 'fu-vs-sel' }, h('label', { class: 'fld' }, 'Strecke', kmSel), spW), cnt, list,
      h('div', { class: 'row fu-vs-foot' }, h('button', { type: 'button', class: 'btn', id: 'fu-vs-x', onclick: () => s.close() }, 'Schließen'), wuerfel)));
    const zeigeEd = () => { ed.hidden = !S.offen; aendern.setAttribute('aria-expanded', String(S.offen)); };
    const ortText = () => { ortName.textContent = ''; if (S.ort) ortName.textContent = S.ort.n || 'Heimatort'; else ortName.append(h('span', { class: 'muted' }, 'Kein Ausgangsort gewählt')); };
    const neu = () => { S.seed = Buecher.vsNeuerSeed(); S.ausser = []; zeichne(); };
    const setOrt = (ort, merken) => {
      S.ort = ort; if (merken) Buecher.vsMerk('ort', JSON.stringify(ort));
      ortText(); S.offen = false; zeigeEd(); res.textContent = ''; neu();
    };
    const suche = async () => {
      const t = q.value.trim(); if (t.length < 2) return;
      res.textContent = 'Suche …';
      try {
        const l = await Buecher.vsOrtSuche(t); if (!ed.isConnected) return; res.innerHTML = '';
        if (!l.length) { res.textContent = 'Nichts gefunden.'; return; }
        l.forEach(e => res.append(h('div', null, h('button', { type: 'button', class: 'btn sm fu-vs-r', translate: 'no', onclick: () => setOrt({ n: e.n, la: e.la, lo: e.lo }, true) }, e.voll.split(',').slice(0, 3).join(',')))));
      } catch (er) { res.textContent = fehlerText('Ortssuche', er); }
    };
    const zeichne = () => {
      const r = FV.vorschlaege({ buecher: D.buecher, texte: D.texte, bilder: D.bilder, stand: D.stand, tm: D.tm, ort: S.ort, km: S.km, sport: S.sp, monat }, S.seed, S.ausser);
      S.sportarten = r.sportarten; spW.hidden = S.sportarten.length < 2 && !S.sp;
      if (!spW.hidden) { spSel.innerHTML = ''; spSel.append(h('option', { value: '' }, 'Alle Sportarten'), S.sportarten.map(x => h('option', { value: x.k, selected: x.k === S.sp }, Sports.label(x.k)))); }
      S.ausser = [...new Set([...S.ausser, ...r.touren.map(t => t.id)])].slice(-45);
      cnt.innerHTML = '';
      if (r.touren.length) cnt.append(h('span', null, anz(r.touren.length, 'Vorschlag', 'Vorschläge')), ' · ', h('span', null, r.passend === 1 ? 'Aus 1 passenden Buchtour' : 'Aus ' + r.passend.toLocaleString('de-DE') + ' passenden Buchtouren'), ' · ');
      cnt.append(h('span', null, 'Jahreszeit: ' + (Buecher.VS_ZEIT[r.jahreszeit] || '')));
      if (!S.ort) cnt.append(' · Ohne Ausgangsort zählt die Entfernung nicht.');
      list.innerHTML = '';
      if (!r.touren.length) { list.append(h('p', { class: 'muted fu-vnone', id: 'fu-vs-none' }, D.buecher.length ? (S.km || S.sp ? 'Keine Buchtour passt. Wähle eine längere Strecke oder eine andere Sportart.' : 'Keine Buchtour zum Vorschlagen: Alle sind schon gewandert.') : 'Es gibt noch keine Bücher. Lege auf dieser Seite ein Buch an.')); return; }
      r.touren.forEach(t => {
        const meta = [t.km != null ? 'Strecke ' + F.km(t.km * 1000) : '', t.up != null ? 'Aufstieg ' + F.m(t.up) : ''].filter(Boolean).map(x => x.replace(/ /g, ' ')).join(' · ');
        list.append(h('article', { class: 'fu-vi', 'data-b': t.buchId, 'data-bt': t.tid },
          h('b', { class: 'fu-vt', translate: 'no' }, t.title), h('small', { class: 'muted', translate: 'no' }, (t.book || '(ohne Buch)') + (t.ordner ? ' · ' + t.ordner : '')),
          t.d != null ? h('small', { class: 'fu-vd' }, F.km(t.d * 1000).replace(/ /g, ' ') + ' entfernt') : null, meta ? h('small', { class: 'fu-vm' }, meta) : null, Buecher.meineSterne(t.ms),
          t.hinweis ? h('small', { class: 'fu-vh' }, h('span', null, 'Hinweis aus der Beschreibung: '), h('q', { translate: 'no' }, t.hinweis.text)) : null,
          h('div', { class: 'row fu-vact' }, h('button', { type: 'button', class: 'btn sm fu-vgo', 'data-a': 'zeige', onclick: () => { s.close(); if (o && o.zeige) o.zeige(t.buchId, t.tid); } }, t.beschr ? 'Beschreibung ansehen' : 'Zur Buchtour'))));
      });
      if (r.passend <= r.touren.length) list.append(h('p', { class: 'muted small fu-valle', id: 'fu-vs-alle' }, 'Das sind alle passenden Buchtouren.'));
    };
    ortText(); zeichne();
    return s;
  },
});
