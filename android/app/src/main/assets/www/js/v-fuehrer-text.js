'use strict';
/* Beschreibung und Bilder der Buchtouren (2.47.0): Speicher, Blatt „Beschreibung“ (ansehen, bearbeiten, Bilder), Bausteine für Seite, Karte und Planung.
   Rechnung in js/calc-fuehrer-text.js; Austausch mit Meine Touren in js/calc-fuehrer-datei.js. Leitfaden Regel 34: Der Text einer Buchtour heißt „Beschreibung“, ihre „Bilder“ (das erste ist das Titelbild
   der Buchtour); nicht „Notiz“ (gehört zur Tour) und nicht „Kommentar“ (gehört zum Foto). Ein Text ohne Änderung kommt aus dem Import, ein geänderter trägt „von dir geändert“; der Import füllt nur Leeres;
   zurückholen aus dem Import nur über den Knopf „Aus Import wiederherstellen …“ mit Rückfrage. Die GPX-Werte gelten. Nur für den privaten Gebrauch.
   Speicher (kv, Teil der Sicherung):
     guidetext:<Buch>   { t: { <Buchtour>: { t, o?, e } }, b?: { t, o?, e } }      Beschreibungen (o = Stand aus dem Import, e = 1 von dir geändert), b = Buchtext
     guideimg:<Buch>    { <Buchtour>: [Daten-Adresse JPEG, …] }                    Bilder, höchstens 6 je Buchtour, ≈ 600 px und ≈ 60 KB
     guideimgIdx        { <Buch>: { n, z, t: { <Buchtour>: Anzahl } } }            Zähler (nur im Gerät, nicht in der Sicherung): so braucht die Seite die Bilder nicht zu laden
   2.48.0 (Eigener Wanderführer, js/v-fuehrer-eigen.js):
     guidefoto:<Buch>   { <Buchtour>: [Foto-Kennung oder '' je Bild] }                     woher ein Bild stammt (Foto der eigenen Tour), parallel zu guideimg – nur damit „Aus Tourfotos wählen …“ „schon dabei“ zeigen kann;
                        stimmt die Länge nicht mit der Bilderliste überein (z. B. nach dem Einspielen einer Sicherung), gilt die Herkunft als unbekannt */
Object.assign(Buecher, {
  TEXT: 'guidetext:', BILD: 'guideimg:', IDX: 'guideimgIdx',
  _tq: Promise.resolve(),
  /** Änderungen an Texten und Bildern nacheinander (nie zwei gleichzeitig). */
  _seriell(fn) { const p = Buecher._tq.then(fn); Buecher._tq = p.catch(() => {}); return p; },

  /* ---------- Speicher: Texte ---------- */
  async texte(id) { return FuehrerText.sauber(await DB.kvGet(Buecher.TEXT + id, null)); },
  async _schreibeTexte(id, o) {
    if (!Object.keys(o.t).length && !o.b) await DB.del('kv', Buecher.TEXT + id); else await DB.kvSet(Buecher.TEXT + id, o);
  },
  /** Beschreibung speichern (tid = null: Buchtext). Gibt den neuen Eintrag oder null (Text leer) zurück. */
  setzeText(id, tid, text) {
    return Buecher._seriell(async () => {
      const o = await Buecher.texte(id), n = FuehrerText.setzeText(tid == null ? o.b : o.t[tid], text);
      if (tid == null) { if (n) o.b = n; else delete o.b; } else if (n) o.t[tid] = n; else delete o.t[tid];
      await Buecher._schreibeTexte(id, o); return n;
    });
  },
  /** Aus dem Import wiederherstellen (nur mit Importstand). Gibt den Eintrag oder null zurück. */
  stelleTextWieder(id, tid) {
    return Buecher._seriell(async () => {
      const o = await Buecher.texte(id), n = FuehrerText.stelleWieder(tid == null ? o.b : o.t[tid]); if (!n) return null;
      if (tid == null) o.b = n; else o.t[tid] = n;
      await Buecher._schreibeTexte(id, o); return n;
    });
  },

  /* ---------- Speicher: Bilder ---------- */
  async bilderBuch(id) { return FuehrerText.saubereBilder(await DB.kvGet(Buecher.BILD + id, {})); },
  async _idx() { const i = await DB.kvGet(Buecher.IDX, {}); return i && typeof i === 'object' ? i : {}; },
  async _schreibeBilder(id, o) {
    if (!Object.keys(o).length) await DB.del('kv', Buecher.BILD + id); else await DB.kvSet(Buecher.BILD + id, o);
    const idx = await Buecher._idx();
    if (!Object.keys(o).length) delete idx[id]; else idx[id] = Buecher._zaehle(o);
    await DB.kvSet(Buecher.IDX, idx);
  },
  _zaehle(o) { const t = {}; let n = 0; for (const k of Object.keys(o)) { t[k] = o[k].length; n += o[k].length; } return { n, z: FuehrerText.zeichen(o), t }; },
  /** Zähler aller Bilder im Gerät: { n, z, buecher: { <Buch>: { n, z, t } } } – fehlende Zähler werden einmal aus den Bildern gerechnet. */
  async bilderStand(buecher) {
    buecher = buecher || await Buecher.liste();
    const idx = await Buecher._idx(); let ch = false; const out = {}; let n = 0, z = 0;
    for (const b of buecher) {
      if (!idx[b.id]) { const o = await Buecher.bilderBuch(b.id); if (!Object.keys(o).length) continue; idx[b.id] = Buecher._zaehle(o); ch = true; }
      out[b.id] = idx[b.id]; n += idx[b.id].n; z += idx[b.id].z;
    }
    for (const k of Object.keys(idx)) if (!buecher.some(b => b.id === k)) { delete idx[k]; ch = true; }
    if (ch) { try { await DB.kvSet(Buecher.IDX, idx); } catch (e) { /* nur ein Zähler */ } }
    return { n, z, buecher: out };
  },
  /** Bild (Daten-Adresse) ans Ende der Liste der Buchtour. Wirft mit verständlichem Grund (voll, zu viele). */
  bildPlus(id, tid, uri, foto) {
    return Buecher._seriell(async () => {
      const o = await Buecher.bilderBuch(id), liste = o[tid] || [], st = await Buecher.bilderStand();
      const grund = FuehrerText.platzFuer(liste, st.z, uri.length); if (grund) throw new Error(grund);
      const f = await Buecher._herkunft(id, tid, liste.length);      // 2.48.0: Herkunft vor dem Schreiben lesen (Länge muss zur Liste passen)
      o[tid] = liste.concat([uri]); await Buecher._schreibeBilder(id, o); await Buecher._schreibeHerkunft(id, tid, f.concat([foto || ''])); return o[tid];
    });
  },
  bildWeg(id, tid, i) {
    return Buecher._seriell(async () => {
      const o = await Buecher.bilderBuch(id), f = await Buecher._herkunft(id, tid, (o[tid] || []).length), l = FuehrerText.entferne(o[tid] || [], i);
      if (l.length) o[tid] = l; else delete o[tid];
      await Buecher._schreibeBilder(id, o); await Buecher._schreibeHerkunft(id, tid, l.length ? FuehrerText.entferne(f, i) : []); return l;
    });
  },
  bildVersch(id, tid, i, delta) {
    return Buecher._seriell(async () => {
      const o = await Buecher.bilderBuch(id), f = await Buecher._herkunft(id, tid, (o[tid] || []).length), l = FuehrerText.verschiebe(o[tid] || [], i, delta);
      if (l.length) o[tid] = l; await Buecher._schreibeBilder(id, o); await Buecher._schreibeHerkunft(id, tid, FuehrerText.verschiebe(f, i, delta)); return l;
    });
  },
  /** 2.48.0: Bilder per Ziehen sortieren. reihe: die alten Stellen (0-basiert) in der neuen Reihenfolge, z. B. [2, 0, 1]; nur eine echte Umordnung aller Bilder gilt, sonst bleibt alles. Gibt die neue Liste zurück. */
  bildReihe(id, tid, reihe) {
    return Buecher._seriell(async () => {
      const o = await Buecher.bilderBuch(id), l = o[tid] || [], f = await Buecher._herkunft(id, tid, l.length);
      if (!Array.isArray(reihe) || reihe.length !== l.length || new Set(reihe).size !== l.length || reihe.some(k => !Number.isInteger(k) || k < 0 || k >= l.length)) throw new Error('Ungültige Reihenfolge');
      if (reihe.every((k, i) => k === i)) return l;
      o[tid] = reihe.map(k => l[k]); await Buecher._schreibeBilder(id, o); await Buecher._schreibeHerkunft(id, tid, reihe.map(k => f[k])); return o[tid];
    });
  },
  /** 2.48.0: Herkunft der Bilder einer Buchtour (Foto-Kennungen, '' = unbekannt); n = Zahl der Bilder (stimmt die gespeicherte Länge nicht, gilt alles als unbekannt). */
  async _herkunft(id, tid, n) { const o = await DB.kvGet('guidefoto:' + id, null), l = o && Array.isArray(o[tid]) ? o[tid] : []; return l.length === n ? l.map(x => (typeof x === 'string' ? x : '')) : Array(n).fill(''); },
  async _schreibeHerkunft(id, tid, l) {
    const o = (await DB.kvGet('guidefoto:' + id, null)) || {};
    if (l.some(x => x)) o[tid] = l; else delete o[tid];
    if (Object.keys(o).length) await DB.kvSet('guidefoto:' + id, o); else await DB.del('kv', 'guidefoto:' + id);
  },
  async fotoIds(id, tid) { const n = ((await Buecher.bilderBuch(id))[tid] || []).length; return (await Buecher._herkunft(id, tid, n)).filter(Boolean); },
  /** Alle Texte und Bilder eines Buchs entfernen (Buch gelöscht). */
  async textEntferne(id) { await DB.del('kv', Buecher.TEXT + id); await DB.del('kv', Buecher.BILD + id); await DB.del('kv', 'guidefoto:' + id); const idx = await Buecher._idx(); if (idx[id]) { delete idx[id]; await DB.kvSet(Buecher.IDX, idx); } },

  /** Bild aus einer Datei (URL, auch Daten-Adresse) als JPEG für den Speicher: längste Kante 600 px, ≈ 60 KB; ist es nach dem Verkleinern noch zu groß, wird es kleiner gerechnet. */
  async bildAus(url, px, ziel) {
    px = px || FuehrerText.BILD_PX; ziel = ziel || FuehrerText.BILD_ZEICHEN;
    let d = null;
    for (let k = 0; k < 4; k++) { d = await Buecher.verkleinere(url, px, ziel); if (d.length <= ziel * 1.5) return d; px = Math.round(px * 0.8); }
    if (d.length > FuehrerText.BILD_MAX_ZEICHEN) throw new Error('Das Bild ist zu groß');
    return d;
  },
  /** Bild aus der Austauschdatei übernehmen: ein kleines JPEG bleibt, wie es ist; PNG, WebP und Größeres werden verkleinert (nie hochgerechnet). */
  async bildAusDatei(uri) {
    if (/^data:image\/jpeg/.test(uri) && uri.length <= FuehrerText.BILD_MAX_ZEICHEN) return uri;
    return Buecher.bildAus(uri);
  },
  /** Bild aus Bytes (ZIP-Datei) übernehmen. */
  async bildAusBytes(bytes, name) {
    const url = URL.createObjectURL(new Blob([bytes], { type: Fuehrer.bildTyp(name) }));
    try { return await Buecher.bildAus(url); } finally { URL.revokeObjectURL(url); }
  },

  /* ---------- Austausch: Plan anwenden ---------- */
  /** Aus dem Plan von FuehrerDatei.plane: Beschreibungen, Buchtexte und Bilder (nur Leeres; beim Schreiben noch einmal geprüft). Gibt { beschr, bilder, bilderBad } zurück (tatsächlich übernommen). */
  async textAnwenden(pl) {
    let nb = 0, ni = 0, bad = 0;
    const je = new Map(); const nimm = id => { if (!je.has(id)) je.set(id, { texte: [], buch: null, bilder: [] }); return je.get(id); };
    for (const x of pl.texte || []) nimm(x.id).texte.push(x);
    for (const x of pl.buchtexte || []) nimm(x.id).buch = x.text;
    for (const x of pl.bilder || []) nimm(x.id).bilder.push(x);
    for (const [id, e] of je) {
      const neu = await Buecher._seriell(async () => {
        const o = await Buecher.texte(id); let ch = 0;
        for (const x of e.texte) { const n = FuehrerText.fuelleText(o.t[x.tour], x.text); if (n) { o.t[x.tour] = n; ch++; } }
        if (e.buch) { const n = FuehrerText.fuelleText(o.b, e.buch); if (n) { o.b = n; ch++; } }
        if (ch) await Buecher._schreibeTexte(id, o);
        return ch;
      });
      nb += neu;
      for (const x of e.bilder) {
        const liste = [];
        for (const u of x.uris) { try { liste.push(await Buecher.bildAusDatei(u)); } catch (er) { bad++; } }
        if (!liste.length) continue;
        ni += await Buecher._seriell(async () => {
          const o = await Buecher.bilderBuch(id); if (o[x.tour] && o[x.tour].length) return 0;      // nur Leeres
          const st = await Buecher.bilderStand(); let platz = FuehrerText.GESAMT_ZEICHEN - st.z, k = 0; const ok = [];
          for (const u of liste.slice(0, FuehrerText.BILD_MAX)) { if (u.length > platz) { bad++; continue; } platz -= u.length; ok.push(u); k++; }
          if (!ok.length) return 0; o[x.tour] = ok; await Buecher._schreibeBilder(id, o); return k;
        });
      }
    }
    return { beschr: nb, bilder: ni, bilderBad: bad };
  },

  /* ---------- Bausteine ---------- */
  /** Text mit Web-Adressen als Links (öffnen erst auf Tipp; in der Android-App über MTApp.openUrl). Gibt eine Liste aus Text und Links zurück. */
  verlinke(text) {
    const out = []; let last = 0;
    String(text).replace(/https?:\/\/[^\s<>]+/g, (m, i) => {
      const tail = (m.match(/[.,;:!?)”“"']+$/) || [''])[0], u = m.slice(0, m.length - tail.length);
      out.push(text.slice(last, i), h('a', { href: u, rel: 'noopener', onclick: e => { e.preventDefault(); if (window.MTApp && MTApp.openUrl) MTApp.openUrl(u); else window.open(u, '_blank', 'noopener'); } }, u), tail);
      last = i + m.length; return m;
    });
    out.push(String(text).slice(last));
    return out.filter(x => x !== '');
  },
  /** Beschreibung als Abschnitte: der Einstieg als Absatz, jeder Abschnitt mit Überschrift einklappbar (zu), „Quellen“ immer offen. */
  textAnsicht(text, titel) {
    const ab = FuehrerText.abschnitte(text, titel), box = h('div', { class: 'fu-bt', id: 'fu-bt-text' });
    for (const a of ab) {
      const t = h('div', { class: 'fu-btt' }, Buecher.verlinke(a.text));
      if (a.quellen) box.append(h('section', { class: 'fu-btq' }, h('h4', null, a.titel || 'Quellen'), t));
      else if (!a.titel) box.append(h('div', { class: 'fu-btt fu-bte' }, Buecher.verlinke(a.text)));
      else box.append(h('details', { class: 'fu-bts' }, h('summary', null, a.titel), t));
    }
    return box;
  },
  /** Bild vergrößern: Blatt mit dem Bild; bei mehreren Bildern Vorheriges/Nächstes (auch mit den Pfeiltasten). */
  bildGross(bilder, i, titel) {
    let k = i; const img = h('img', { alt: '', class: 'fu-gimg' }), n = h('p', { class: 'muted small', role: 'status', id: 'fu-gross-n' });
    const zeige = () => { k = (k + bilder.length) % bilder.length; img.src = bilder[k]; img.alt = 'Bild ' + (k + 1) + ' von ' + bilder.length + ': ' + titel; n.textContent = bilder.length > 1 ? 'Bild ' + (k + 1) + ' von ' + bilder.length : ''; };
    const s = sheet(titel, h('div', { class: 'fu-gross', id: 'fu-gross', onkeydown: e => { if (bilder.length > 1 && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) { k += e.key === 'ArrowLeft' ? -1 : 1; zeige(); } } },
      h('div', { class: 'fu-gbox' }, img), n,
      h('div', { class: 'row end wrap' }, bilder.length > 1 ? [h('button', { class: 'btn', id: 'fu-gross-p', onclick: () => { k--; zeige(); } }, 'Vorheriges Bild'), h('button', { class: 'btn', id: 'fu-gross-n2', onclick: () => { k++; zeige(); } }, 'Nächstes Bild')] : null,
        h('button', { class: 'btn pri', id: 'fu-gross-x', onclick: () => s.close() }, 'Schließen'))));
    zeige(); return s;
  },
  /** Bilder wählen und speichern (verkleinert; das Original wird nie gespeichert). Gibt die neue Liste zurück (oder null). */
  async bilderWaehlen(id, tid, schon) {
    let f; try { f = await Buecher.waehle('image/*', true); } catch (e) { toastFehler('Bild wählen', e); return null; }
    if (!f.length) return null;
    let ok = 0, bad = 0, grund = null, liste = null;
    for (const x of f) {
      try {
        if ((liste ? liste.length : schon) >= FuehrerText.BILD_MAX) { grund = 'Mehr als ' + FuehrerText.BILD_MAX + ' Bilder je Buchtour sind nicht möglich'; break; }
        toast('Bild wird verkleinert …');
        liste = await Buecher.bildPlus(id, tid, await Buecher.bildAus(x.url)); ok++;
      } catch (e) { if (/Speicher|Mehr als/.test(e.message)) { grund = e.message; break; } bad++; }
    }
    if (grund) toast('Bild hinzufügen nicht möglich: ' + grund, 6000);
    else if (bad) toast((ok ? ok + (ok === 1 ? ' Bild gespeichert' : ' Bilder gespeichert') + ' · ' : '') + bad + (bad === 1 ? ' Bild lässt sich nicht lesen' : ' Bilder lassen sich nicht lesen') + ' (JPEG, PNG oder WebP)', 6000);
    else if (ok) toast(ok === 1 ? 'Bild gespeichert' : ok + ' Bilder gespeichert');
    return liste;
  },
  /** 2.48.0: Bilder per Ziehen sortieren (zusätzlich zu den Pfeilen, die für die Tastatur bleiben): am Griff ziehen (Maus, Finger, Stift – Zeiger-Ereignisse); die Zeile wandert beim Ziehen live in der Liste,
      beim Loslassen ruft fertig(reihe) auf – reihe: die alten Stellen in der neuen Reihenfolge (nur, wenn sich etwas geändert hat). Ein Abbruch stellt die alte Reihenfolge wieder her. */
  ziehen(row, box, fertig) {
    const grip = row.querySelector('.fu-grip'); if (!grip) return;
    const reihe = () => [...box.querySelectorAll('.fu-bz')].map(r => +r.dataset.i);
    grip.addEventListener('pointerdown', e => {
      if (e.button) return;
      e.preventDefault();
      const alt = reihe(), pid = e.pointerId;
      box.setPointerCapture(pid);      // Capture am Behälter: die Zeile selbst wird beim Ziehen im DOM verschoben (dabei ginge ein Capture an ihr verloren)
      row.classList.add('ziehen');
      const bewegt = ev => {
        const rest = [...box.querySelectorAll('.fu-bz')].filter(r => r !== row), nach = rest.find(r => { const b = r.getBoundingClientRect(); return ev.clientY < b.top + b.height / 2; });
        if (nach) { if (row.nextElementSibling !== nach) box.insertBefore(row, nach); } else if (box.lastElementChild !== row) box.append(row);
      };
      let aus = false;
      const ende = abbruch => {
        if (aus) return; aus = true;
        box.removeEventListener('pointermove', bewegt); box.removeEventListener('pointerup', hoch); box.removeEventListener('pointercancel', abbr); box.removeEventListener('lostpointercapture', abbr);
        try { box.releasePointerCapture(pid); } catch (x) { /* schon frei */ }
        row.classList.remove('ziehen');
        const neu = reihe();
        if (abbruch || neu.join() === alt.join()) { if (abbruch) alt.forEach(i => box.append(box.querySelector('.fu-bz[data-i="' + i + '"]'))); return; }
        fertig(neu);
      };
      const hoch = () => ende(false), abbr = () => ende(true);
      box.addEventListener('pointermove', bewegt); box.addEventListener('pointerup', hoch); box.addEventListener('pointercancel', abbr); box.addEventListener('lostpointercapture', abbr);
    });
  },
  /** Knopf „Beschreibung“ an einer Buchtour. stand: { text: bool, bilder: Zahl }; treffer: die Suche fand den Text. */
  beschrKnopf(b, bt, stand, nachher, treffer) {
    stand = stand || {}; const teile = [];
    if (stand.bilder) teile.push(stand.bilder + (stand.bilder === 1 ? ' Bild' : ' Bilder'));
    const k = h('button', { class: 'btn sm fu-bk' + (treffer ? ' treffer' : ''), 'data-a': 'beschr', 'data-has': stand.text || stand.bilder ? '1' : '0', 'aria-haspopup': 'dialog', onclick: () => Buecher.blatt(b, bt, nachher) },
      h('span', { 'aria-hidden': 'true', html: Ico.svg('book', 18) }), h('span', null, 'Beschreibung' + (treffer ? ' · Treffer' : (stand.text || stand.bilder ? '' : ' hinzufügen')) + (teile.length && !treffer ? ' · ' + teile.join(' · ') : '')));
    k.setAttribute('aria-label', 'Beschreibung von „' + bt.title + '“' + (stand.text ? ', vorhanden' : ', noch keine') + (stand.bilder ? ', ' + stand.bilder + (stand.bilder === 1 ? ' Bild' : ' Bilder') : ''));
    return k;
  },

  /** Blatt „Beschreibung“ einer Buchtour (bt) bzw. des Buchs (bt = null): ansehen, bearbeiten (Text mit „Speichern“, Bilder sofort), „Aus Import wiederherstellen …“. nachher: nach dem Schließen, wenn sich etwas geändert hat. */
  async blatt(b, bt, nachher) {
    const id = b.id, tid = bt ? bt.id : null, FT = FuehrerText, titel = bt ? bt.title : b.name;
    let rec = null, bilder = [], edit = false, entwurf = '', geaendert = false, vergleich = [];
    const laden = async () => { const o = await Buecher.texte(id); rec = tid == null ? o.b || null : o.t[tid] || null; bilder = tid == null ? [] : ((await Buecher.bilderBuch(id))[tid] || []); vergleich = bt && rec ? await Buecher.sollIst(b, bt, rec.t).catch(() => []) : []; };      // 2.49.0: Buch und deine Tour im Vergleich
    await laden();
    const box = h('div', { id: 'fu-bs', 'data-tid': tid == null ? '' : tid });
    const s = sheet(bt ? bt.title : 'Beschreibung des Buchs', box, { onclose: () => { if (geaendert && nachher) nachher(); } });
    const kopf = () => h('p', { class: 'muted small', id: 'fu-bs-kopf' }, bt ? 'Aus dem Buch: ' + b.name + ' · ' + Buecher.zahlen(bt) : '„' + b.name + '“');
    const hinweis = () => h('p', { class: 'muted small', id: 'fu-bs-hinweis' }, 'Es gelten die GPX-Werte (Strecke, Aufstieg); Angaben im Text können abweichen. Text und Bilder stammen aus dem Wanderführer und sind nur für deinen privaten Gebrauch.');
    const grossKnopf = i => h('button', { class: 'fu-th', 'data-i': i, 'aria-label': 'Bild ' + (i + 1) + ' von ' + bilder.length + ' vergrößern', onclick: () => Buecher.bildGross(bilder, i, titel) }, h('img', { src: bilder[i], alt: '', loading: 'lazy' }));
    const ansichtBilder = () => !bilder.length ? null : h('div', { class: 'fu-bilder', id: 'fu-bs-bilder' }, bilder.map((_, i) => grossKnopf(i)));
    const bearbeiteBilder = () => {
      const ds = h('div', { class: 'fu-bl', id: 'fu-bs-bilder' });
      bilder.forEach((u, i) => ds.append(h('div', { class: 'fu-bz', 'data-i': i },
        h('span', { class: 'fu-grip', title: 'Zum Sortieren ziehen', 'aria-hidden': 'true', html: '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><circle cx="9" cy="6" r="1.6"/><circle cx="15" cy="6" r="1.6"/><circle cx="9" cy="12" r="1.6"/><circle cx="15" cy="12" r="1.6"/><circle cx="9" cy="18" r="1.6"/><circle cx="15" cy="18" r="1.6"/></svg>' }),      // 2.48.0: Ziehen (die Pfeile bleiben für die Tastatur)
        grossKnopf(i), h('div', { class: 'fu-bs2' }, h('b', null, i === 0 ? 'Titelbild' : 'Bild ' + (i + 1)),
          h('div', { class: 'fu-bk2' },
            h('button', { class: 'ico', 'data-a': 'hoch', disabled: i === 0, 'aria-label': 'Bild ' + (i + 1) + ' nach vorn schieben', title: 'Nach vorn', html: Ico.svg('up'), onclick: () => aendere(() => Buecher.bildVersch(id, tid, i, -1)) }),
            h('button', { class: 'ico', 'data-a': 'runter', disabled: i === bilder.length - 1, 'aria-label': 'Bild ' + (i + 1) + ' nach hinten schieben', title: 'Nach hinten', html: Ico.svg('down'), onclick: () => aendere(() => Buecher.bildVersch(id, tid, i, 1)) }),
            h('button', { class: 'ico', 'data-a': 'weg', 'aria-label': 'Bild ' + (i + 1) + ' entfernen', title: 'Entfernen', html: Ico.svg('trash'), onclick: async () => {
              if (await confirmBox('Bild entfernen?', 'Das Bild wird von diesem Handy gelöscht. Deine Touren bleiben unverändert.', 'Entfernen', { gefahr: true })) await aendere(() => Buecher.bildWeg(id, tid, i));
            } }))))));
      ds.querySelectorAll('.fu-bz').forEach(r => Buecher.ziehen(r, ds, reihe => aendere(() => Buecher.bildReihe(id, tid, reihe))));
      return ds;
    };
    const aendere = async fn => { try { bilder = await fn(); geaendert = true; } catch (e) { toastFehler('Bild ändern', e, 6000); } zeichne(); };
    const ansicht = () => {
      const si = Buecher.sollIstTabelle(vergleich); if (si) box.append(si);      // 2.49.0: nur Anzeige – die GPX-Werte gelten
      const bb = ansichtBilder(); if (bb) box.append(bb);
      if (rec && rec.e) box.append(h('p', { class: 'fu-chg', id: 'fu-bs-chg' }, h('small', { class: 'fu-chip' }, 'von dir geändert')));
      if (rec && rec.t) box.append(Buecher.textAnsicht(rec.t, titel));
      else box.append(h('p', { class: 'muted', id: 'fu-bs-leer' }, bt ? 'Noch keine Beschreibung. Mit „Bearbeiten“ schreibst du eine und fügst Bilder hinzu; aus einer Wanderführer-Datei oder einer ZIP-Datei kommen sie beim Importieren von selbst.' : 'Noch keine Beschreibung des Buchs.'));
      box.append(hinweis(), h('div', { class: 'row end' }, h('button', { class: 'btn pri', id: 'fu-bs-edit', onclick: () => { edit = true; entwurf = rec ? rec.t : ''; zeichne(); } }, 'Bearbeiten')));
    };
    const bearbeiten = () => {
      const ta = h('textarea', { id: 'fu-bs-text', rows: 12, maxlength: FT.TEXT_MAX, spellcheck: 'true', 'aria-label': 'Beschreibung', placeholder: 'Beschreibung der Tour …' }), zahl = h('small', { class: 'muted', id: 'fu-bs-zahl' });
      ta.value = entwurf;
      const z = () => { zahl.textContent = ta.value.length.toLocaleString('de-DE') + ' von ' + FT.TEXT_MAX.toLocaleString('de-DE') + ' Zeichen'; };
      ta.oninput = () => { entwurf = ta.value; z(); }; z();
      box.append(h('p', { class: 'muted small' }, 'Der Text gilt erst mit „Speichern“' + (bt ? '; Bilder werden sofort gespeichert.' : '.')), h('label', { class: 'fld' }, bt ? 'Beschreibung' : 'Beschreibung des Buchs', ta), zahl);
      if (bt) {
        box.append(h('h3', { class: 'sub' }, 'Bilder'), bilder.length ? bearbeiteBilder() : h('p', { class: 'muted small', id: 'fu-bs-keinbild' }, 'Noch keine Bilder. Das erste Bild ist das Titelbild der Buchtour.'),
          h('div', { class: 'row wrap' }, h('button', { class: 'btn sm', id: 'fu-bs-bild', disabled: bilder.length >= FT.BILD_MAX, onclick: async () => { const l = await Buecher.bilderWaehlen(id, tid, bilder.length); if (l) { bilder = l; geaendert = true; } zeichne(); } },
            h('span', { 'aria-hidden': 'true', html: Ico.svg('plus', 16) }), h('span', null, 'Bild hinzufügen …')),
          bt.tour ? h('button', { class: 'btn sm', id: 'fu-bs-foto', 'aria-haspopup': 'dialog', disabled: bilder.length >= FT.BILD_MAX, onclick: async () => { const l = await Buecher.eigenFotos(b, bt, bilder.length); if (l) { bilder = l; geaendert = true; zeichne(); } } },      // 2.48.0: Eigener Wanderführer – Fotos der Tour
            h('span', { 'aria-hidden': 'true', html: Ico.svg('plus', 16) }), h('span', null, 'Aus Tourfotos wählen …')) : null,
          h('small', { class: 'muted', id: 'fu-bs-bz' }, bilder.length + ' von ' + FT.BILD_MAX)));
      }
      const wieder = FT.kannWieder(rec) ? h('button', { class: 'btn sm', id: 'fu-bs-wieder', onclick: async () => {
        if (!await confirmBox('Aus Import wiederherstellen?', 'Deine Fassung der Beschreibung geht verloren; es gilt wieder der Text aus dem Import' + (bt ? '. Die Bilder bleiben.' : '.'), 'Wiederherstellen', { gefahr: true })) return;
        try { await Buecher.stelleTextWieder(id, tid); await laden(); entwurf = rec ? rec.t : ''; geaendert = true; edit = false; toast('Beschreibung wiederhergestellt'); } catch (e) { toastFehler('Wiederherstellen', e, 6000); }
        zeichne();
      } }, 'Aus Import wiederherstellen …') : null;
      const save = h('button', { class: 'btn pri', id: 'fu-bs-save', onclick: async () => {
        save.disabled = true;
        try { await Buecher.setzeText(id, tid, entwurf); await laden(); geaendert = true; edit = false; toast('Beschreibung gespeichert'); } catch (e) { save.disabled = false; toastFehler('Speichern', e, 6000); return; }
        zeichne();
      } }, 'Speichern');
      box.append(wieder ? h('div', { class: 'row' }, wieder) : null, h('div', { class: 'row end' }, h('button', { class: 'btn', id: 'fu-bs-abbr', onclick: () => { edit = false; zeichne(); } }, 'Abbrechen'), save));
    };
    const zeichne = () => { box.innerHTML = ''; box.append(kopf()); if (edit) bearbeiten(); else ansicht(); };
    zeichne();
    return s;
  },
  async buchBlatt(b, nachher) { return Buecher.blatt(b, null, nachher); },

  /** Was zeigt die Seite? { texte: { <Buch>: guidetext }, bilder: { <Buch>: { <Buchtour>: Anzahl } }, z, n } (Texte ganz, von den Bildern nur die Zähler). */
  async beschrStand(buecher) {
    const texte = {}, bilder = {};
    for (const b of buecher) texte[b.id] = await Buecher.texte(b.id);
    const st = await Buecher.bilderStand(buecher);
    for (const k of Object.keys(st.buecher)) bilder[k] = st.buecher[k].t;
    return { texte, bilder, n: st.n, z: st.z };
  },
  /** Zusammenfassung aller Beschreibungen und Bilder: „3 Beschreibungen, 5 Bilder (etwa 0,4 MB)“ oder ''. */
  beschrText(bs) {
    let nt = 0; for (const k of Object.keys(bs.texte)) { nt += Object.values(bs.texte[k].t).filter(r => !FuehrerText.leer(r)).length + (bs.texte[k].b && !FuehrerText.leer(bs.texte[k].b) ? 1 : 0); }
    if (!nt && !bs.n) return '';
    const mb = bs.z * 0.75 / 1048576;
    return [nt ? nt + (nt === 1 ? ' Beschreibung' : ' Beschreibungen') : null, bs.n ? bs.n + (bs.n === 1 ? ' Bild' : ' Bilder') + ' (etwa ' + (mb < 0.1 ? '< 0,1' : mb.toFixed(1).replace('.', ',')) + ' MB)' : null].filter(Boolean).join(', ');
  },

  /** Kleiner Link bei einer geplanten Tour, die aus einer Buchtour übernommen wurde (srcId „fuehrer:<Buch>:<Buchtour>“): „Beschreibung aus dem Buch“. Null, wenn es nichts zu zeigen gibt. */
  async planZeile(t) {
    const m = /^fuehrer:([^:]+):(.+)$/.exec(String(t.srcId || '')); if (!m) return null;
    const b = (await Buecher.liste()).find(x => x.id === m[1]); if (!b) return null;
    const bt = b.touren.find(x => x.id === m[2]); if (!bt) return null;
    const rec = (await Buecher.texte(b.id)).t[bt.id], n = ((await Buecher.bilderStand([b])).buecher[b.id] || { t: {} }).t[bt.id] || 0;
    if (FuehrerText.leer(rec) && !n) return null;
    return h('div', { class: 'row wrap fu-planb', id: 'plan-beschr' }, h('p', { class: 'muted small', id: 'imbuch' }, 'Aus dem Buch: ' + bt.title + ' (' + b.name + ')'),
      h('button', { class: 'btn sm', id: 'plan-beschr-auf', 'data-a': 'beschr', onclick: () => Buecher.blatt(b, bt) }, 'Beschreibung ansehen'));
  },

  /* ---------- ZIP-Datei: Beschreibung, Bilder und Buchtext je Buchtour ---------- */
  /** Material einer ZIP-Datei lesen: zu jeder GPX-Datei Text und Bilder desselben Ordners (nur, wenn dort genau eine GPX-Datei liegt), dazu der Buchtext. z: entpackte Dateien { Name: Bytes }.
      Gibt { touren: { gpx: { text, bilder: [{ name, bytes }] } }, buchtext, imTourordner } zurück. */
  zipMaterial(z) {
    const zu = FuehrerText.zipZuordnung(Object.keys(z)), out = { touren: {}, buchtext: null, imTourordner: zu.imTourordner };
    const text = n => { if (!n || z[n].length > FuehrerText.ZIP_TEXT_MAX) return null; try { return FuehrerText.textSauber(FuehrerText.textLesen(z[n])) || null; } catch (e) { return null; } };
    for (const g of Object.keys(zu.touren)) {
      const m = zu.touren[g];
      out.touren[g] = { text: text(m.text), bilder: m.bilder.filter(n => z[n].length <= 8 * 1048576).map(n => ({ name: n, bytes: z[n] })) };
    }
    out.buchtext = text(zu.buchtext);
    return out;
  },
});
