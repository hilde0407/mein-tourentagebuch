'use strict';
/* Startseite: die letzte Tour groß, die drei Hauptaktionen, das laufende Jahr, die letzten Touren.
   Die Seite besteht aus Bausteinen. Ein weiterer Baustein (Ziele, Serie, Fitness …) wird so angemeldet:
     Home.add('serie', 30, async ctx => UI.section('Serie', …));      // ctx: { all, now, year }
   Die Zahl bestimmt die Reihenfolge (Aufmacher 0, Hinweis 5, Aktionen 10, Dieses Jahr 20, Letzte Touren 40, An diesem Tag 50).
   Gibt ein Baustein null zurück, erscheint er nicht.
   2.43.0: Hinweiskästen (Aufzeichnung, Update, Sicherung, mögliche Doppelte, Neuberechnung, Frage zu Meine Touren) melden sich mit Home.hinweis an –
   unter dem Aufmacher steht immer höchstens EINER, nach fester Rangfolge (docs/LEITFADEN-BEGRIFFE.md, Abschnitt 4: „Startseite: höchstens ein Hinweiskasten“). */
const Home = {
  blocks: [],
  /** meta (optional): {label, sub, def} macht den Baustein in den Einstellungen („Startseite“) ein- und ausschaltbar; def = Vorgabe (an oder aus). */
  add(id, order, fn, meta) { Home.blocks = Home.blocks.filter(b => b.id !== id); Home.blocks.push({ id, order, fn, meta }); Home.blocks.sort((a, b) => a.order - b.order); },
  /** Zeigt die Startseite diesen Baustein? Bausteine ohne meta immer. */
  shown(b) { if (!b.meta) return true; const v = (Set_.get('homeShow') || {})[b.id]; return v == null ? !!b.meta.def : !!v; },
  /** 2.43.0: Hinweiskasten anmelden. rang: kleiner = wichtiger (10 Aufzeichnung, 20 Update, 30 Sicherung, 40 mögliche doppelte Touren, 50 Neuberechnung, 60 Frage zu Meine Touren).
      fn(ctx) liefert den Kasten oder null. Gezeigt wird nur der erste, der etwas liefert; ist er erledigt oder weggetippt (der Kasten nimmt sich selbst von der Seite), rückt der nächste nach. */
  hinweise: [],
  hinweis(id, rang, fn) { Home.hinweise = Home.hinweise.filter(x => x.id !== id); Home.hinweise.push({ id, rang, fn }); Home.hinweise.sort((x, y) => x.rang - y.rang); },

  /** Läuft gerade eine Aufzeichnung (oder ist sie pausiert)? */
  live() { try { const st = window.MTApp ? JSON.parse(MTApp.status()) : {}; return (st.state === 'recording' || st.state === 'paused') && !AufnahmeCalc.unterbrochen(st); } catch (e) { return false; } },
  /** Höhenprofil als Fläche (für den Aufmacher ohne Foto und Karte). */
  eleSvg(pts) {
    const src = pts.filter(p => p.ele != null && !isNaN(p.ele));
    if (src.length < 4) return '';
    const N = 90, v = [];
    for (let i = 0; i < N; i++) v.push(src[Math.round(i * (src.length - 1) / (N - 1))].ele);
    const mn = Math.min(...v), span = Math.max(Math.max(...v) - mn, 30);
    const d = v.map((e, i) => (i ? 'L' : 'M') + (i / (N - 1) * 100).toFixed(2) + ' ' + (14 - (e - mn) / span * 12).toFixed(2)).join('');
    return `<svg class="hero-ele" viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden="true"><path d="${d}L100 40L0 40Z"/></svg>`;
  },
  /** Kartenbild der letzten Tour; einmal erzeugt und gemerkt (kv „heroMap“), damit die Startseite sofort steht. */
  async heroMap(t, pts) {
    const memo = await DB.kvGet('heroMap', null);
    if (memo && memo.id === t.id && memo.n === pts.length && memo.data) return memo.data;
    const data = await tileMapImage(t, pts, { w: 800, h: 900, pad: 80, padTop: 130, padBottom: 390, dim: .06 });
    DB.kvSet('heroMap', { id: t.id, n: pts.length, data }).catch(() => {});
    return data;
  },
};

/* ---- Aufmacher: die letzte Tour, randlos bis an den oberen Rand ---- */
Home.add('hero', 0, async ({ all }) => {
  const t = all[0], pts = await Tours.points(t.id);
  const hero = h('a', { class: 'hero', id: 'hero', href: '#/tour/' + t.id, 'aria-label': 'Letzte Tour öffnen: ' + t.name });
  const drawn = () => {      // ohne Foto und ohne Karte: echte Daten der Tour – Strecke in Gelb über ihrem Höhenprofil
    hero.classList.remove('pic');
    hero.querySelectorAll('.hero-img').forEach(e => e.remove());
    if (!hero.querySelector('.hero-route') && pts.length > 1) {
      hero.insertAdjacentHTML('afterbegin', Home.eleSvg(pts) + '<div class="hero-route">' +
        previewSvg(pts, '#f2c230', { w: 360, h: 170, pad: 24, sw: 3.2, ends: 5, endsA: '#114042' }).replace('width="360" height="170"', 'preserveAspectRatio="xMidYMid meet"') + '</div>');
    }
  };
  const picture = (src, next) => {
    const img = h('img', { class: 'hero-img', alt: '', src });
    img.onerror = () => { img.remove(); next(); };
    hero.classList.add('pic'); hero.prepend(img);
  };
  const map = () => { drawn(); if (pts.length > 1) Home.heroMap(t, pts).then(d => { if (hero.isConnected) { hero.querySelectorAll('.hero-route,.hero-ele').forEach(e => e.remove()); picture(d, drawn); } }).catch(() => {}); };
  const ph = await pickPhoto(t.id).catch(() => null);
  if (ph) picture(Photos.url(ph.id), map); else map();
  hero.append(
    h('span', { class: 'brand', html: Ico.svg('peak', 26) + '<span>Tourentagebuch</span>' }),
    h('span', { class: 'hero-t' },
      h('small', null, 'Zuletzt: ' + F.date(t.start) + ' · ' + Sports.label(t.sport)),
      h('h2', null, t.name),
      h('span', { class: 'hero-k' }, UI.num(F.km(t.dist)), UI.num('↑ ' + F.m(t.up)), t.dur ? UI.num(F.dur(t.dur)) : null)));
  return hero;
});

/* ---- 2.43.0: Der eine Hinweiskasten gleich unter dem Aufmacher. Rangfolge: Aufzeichnung (unterbrochen / noch nicht gespeichert) > Update > Sicherung >
   mögliche doppelte Touren > Hinweis nach der Neuberechnung > Frage zu Meine Touren. Der nächste erscheint, sobald der gezeigte erledigt oder weggetippt ist. ---- */
Home.add('hinweis', 5, async ctx => {
  const wrap = h('div', { id: 'home-hinweis' });
  let laeuft = false;
  const fuelle = async () => {
    if (laeuft) return; laeuft = true;
    try {
      delete wrap.dataset.hinweis;
      for (const hw of Home.hinweise) {
        let el = null;
        try { el = await hw.fn(ctx); } catch (e) { console.error('Hinweis ' + hw.id, e); }      // ein kaputter Hinweis verdeckt nicht die folgenden
        if (el) { wrap.dataset.hinweis = hw.id; wrap.append(el); return; }
      }
    } finally { laeuft = false; }
  };
  await fuelle();
  if (!wrap.firstChild) return null;
  new MutationObserver(() => { if (wrap.isConnected && !wrap.firstChild) fuelle(); }).observe(wrap, { childList: true });
  return wrap;
});

/* ---- 2.12.0: Unterbrochene Aufzeichnung – deutlicher Hinweis gleich unter dem Aufmacher (Fortsetzen / Als Tour speichern / Verwerfen).
   2.43.0: dazu die beendete, noch nicht gespeicherte Aufzeichnung (bisher nur unter „Aufzeichnen“ zu sehen) – beides vor allen anderen Hinweisen. ---- */
Home.hinweis('aufzeichnung', 10, async () => {
  const st = RecRescue.status();
  if (!st) return null;
  if (AufnahmeCalc.unterbrochen(st)) return RecRescue.box(st);
  if (st.state === 'finished' || (st.unsent && st.state === 'idle')) return UI.banner([h('b', null, 'Aufzeichnung noch nicht gespeichert'),
    h('div', { class: 'muted small' }, 'Eine beendete Aufzeichnung liegt noch auf dem Handy. Speichere sie als Tour oder verwirf sie.')],
    [h('a', { class: 'btn sm pri', id: 'recoffen-go', href: '#/rec' }, 'Aufzeichnung öffnen')], { id: 'recoffen' });
  return null;
});

/* ---- Die Hauptaktionen. 2.43.0: Der gelbe Knopf „Aufzeichnung starten“ steht nur noch im Leerzustand (welcomeHero) – mit Touren sitzt der gelbe
   Aufzeichnen-Knopf direkt darunter in der unteren Leiste. Läuft eine Aufzeichnung, bleibt das rote Schild „Aufzeichnung läuft – öffnen“. ---- */
Home.add('actions', 10, async () => {
  const qs = await Import.Alles.quellen().catch(() => []);      // „Alles abgleichen“ nur, wenn mindestens eine Quelle verbunden ist – als ruhige Zweitaktion, ohne Gelb
  const last = qs.length ? await DB.kvGet('abgleich', null) : null;
  return h('div', { class: 'home-acts' },
    Home.live() ? UI.sign('Aufzeichnung läuft – öffnen', { href: '#/rec', id: 'startrec', cls: 'live' }) : null,
    /* 2.62.0: Mit verbundener Quelle stehen „Tour planen“, „Importieren“ und „Touren holen“ als drei gleich breite, gleich hohe Knöpfe in einer Zeile (Symbol über dem Wort, kein Umbruch);
       „Touren holen“ bleibt ohne Gelb, der Stand des letzten Abgleichs steht darunter. Ohne Quelle bleiben zwei Knöpfe mit dem vollen Namen „Touren importieren“. */
    h('div', { class: qs.length ? 'acts acts3' : 'acts actsv' },
      h('a', { class: 'btn', id: 'startplan', href: '#/plan', html: Ico.svg('route') + '<span>Tour planen</span>' }),
      h('a', { class: 'btn', id: 'startimport', href: '#/import', 'aria-label': 'Touren importieren', html: Ico.svg('download') + '<span>' + (qs.length ? 'Importieren' : 'Touren importieren') + '</span>' }),
      qs.length ? h('button', { class: 'btn', id: 'startsync', html: Ico.svg('refresh') + '<span>Touren holen</span>', onclick: () => AllesUI.start(() => Nav.render()) }) : null),
    qs.length ? h('small', { class: 'muted sync', id: 'lastsync' }, Abgleich.zeile(last) || 'Noch nicht abgeglichen') : null);
});

/* ---- 2.15.0: ruhige Frage „Nutzt du auch Meine Touren?“ – solange nicht entschieden (keine Blockade, jederzeit änderbar); 2.43.0: letzter Rang der Hinweise ---- */
Home.hinweis('mtfrage', 60, async () => MT.frageBox());

/* ---- Einmaliger Hinweis nach der Neuberechnung (Version 2.0.1) ---- */
Home.hinweis('calcnote', 50, async () => {
  const n = await DB.kvGet('calcNote', null);
  if (!n) return null;
  const parts = [];
  if (n.up) parts.push(MTCalc.aufstiegNeu(n.up, MT.aktiv()));      // 2.15.0: bei Aus ohne Nennung von Meine Touren
  if (n.sport) parts.push(n.sport + (n.sport === 1 ? ' Zepp-Tour' : ' Zepp-Touren') + ' „Spazieren“ zählt jetzt als Wandern.');
  if (n.ski) parts.push(MTCalc.skiNeu(n.ski, MT.aktiv()));
  if (n.pos) parts.push(n.pos + (n.pos === 1 ? ' Tour' : ' Touren') + ' aus FIT-Dateien: Lage der Spur berichtigt (westliche Länge), Strecke neu berechnet.');
  if (!parts.length) return null;
  const box = UI.banner(parts.map(x => h('div', null, x)), [h('button', { class: 'btn sm', id: 'calc-ok', onclick: async () => { await DB.kvSet('calcNote', null); box.remove(); } }, 'Verstanden')], { id: 'calcnote' });
  return box;
});

/* ---- Sicherungs-Erinnerung: ruhiger Hinweis, wenn es Touren gibt und die letzte Sicherung zu alt ist (Schwelle in den Einstellungen) ---- */
/* 2.10.0: Touren (.mtl) und Fotos/Videos (Medien-Sicherung der Hülle) getrennt gezählt; gezeigt wird nur eine Zeile, die ältere (SicherungCalc.erinnerung). */
Home.hinweis('backup', 30, async ({ all, now }) => {
  const tage = Set_.get('backupDays');
  const m = +tage > 0 ? await Medien.status() : null;
  const r = SicherungCalc.erinnerung({ touren: all.length, letzteTouren: await DB.kvGet('lastBackup', null), medienNeu: m ? m.neu : 0, medienBytes: m ? m.neuBytes : 0,
    letzteMedien: m ? m.last : null, jetzt: now.getTime(), tage, spaeter: await DB.kvGet('backupSnooze', 0) });
  if (!r.zeigen) return null;
  const jetzt = r.art === 'medien'
    ? async () => { const j = await Medien.sichern(); if (j && !j.error) Nav.render(); }
    : async () => { try { await Backup.save(); Nav.render(); } catch (e) { toastFehler('Sicherung speichern', e, 7000); } };
  const box = UI.banner([h('b', null, r.text), h('div', { class: 'muted small' }, r.sub)], [
    h('button', { class: 'btn sm', id: 'bk-now', 'data-art': r.art, onclick: jetzt }, 'Jetzt sichern'),
    h('button', { class: 'btn sm', id: 'bk-later', onclick: async () => { await DB.kvSet('backupSnooze', Date.now() + 7 * 86400000); box.remove(); toast('Ich erinnere dich in 7 Tagen wieder.'); } }, 'Später')], { id: 'backupnote' });
  return box;
});

/* ---- Dieses Jahr: Strecke, Touren, Aufstieg; Monate als Balken; Jahresziele ---- */
Home.add('year', 20, async ({ all, now, year: yr }) => {
  const inYear = (t, y) => new Date(t.start).getFullYear() === y;
  const tillToday = (t, y) => inYear(t, y) && new Date(t.start) <= new Date(y, now.getMonth(), now.getDate(), 23, 59, 59);
  const sum = (ts, k) => ts.reduce((a, t) => a + (t[k] || 0), 0);
  const cmp = (a, b) => {
    if (!a || !b) return null;      // leeres Jahr: kein „−100 %“ anzeigen
    const d = Math.round((a - b) / b * 100);
    return h('p', { class: 'hcmp ' + (d >= 0 ? 'up' : 'down') }, (d >= 0 ? d + ' % mehr' : -d + ' % weniger') + ' Strecke als ' + (yr - 1) + ' um diese Zeit');
  };
  const gr = StatGruppen.aktuell();      // 2.19.0: Statistik-Gruppen sind ein Chip (statt eines je Sportart)
  const usedSp = [...new Set(all.filter(t => inYear(t, yr)).map(t => t.sport))];
  const used = [...new Set(Sports.list.map(s => s[0]).filter(k => usedSp.some(u => Sports.anzeige(u) === k)).map(k => StatGruppen.schluessel(k, gr)))];      // Schlüssel außerhalb des Katalogs unter ihrem Rückfall
  let sport = '';      // nur Seitenzustand: filtert allein diesen Abschnitt
  const chips = UI.chips([]), box = h('div'), goalBox = h('div', { class: 'ygoals' });
  let mine = [];
  const draw = () => {
    const ok = t => StatGruppen.passt(sport, t.sport, gr);
    const cur = all.filter(t => inYear(t, yr) && ok(t)), prev = all.filter(t => tillToday(t, yr - 1) && ok(t));
    chips.innerHTML = ''; box.innerHTML = '';
    chips.hidden = used.length < 2;      // bei nur einer Sportart gäbe es nichts zu wählen
    if (used.length > 1) {
      // 2.20.0: dasselbe Muster „Sportart filtern“ wie Karte, Tourenliste und Statistik (UI.sportChips)
      chips.append(...UI.sportChips(StatGruppen.chipAuswahl(usedSp, gr), sport, k => { sport = k; draw(); }));
    }
    const mon = Array(12).fill(0);
    cur.forEach(t => { mon[new Date(t.start).getMonth()] += t.dist; });
    const mx = Math.max(...mon, 1), nowM = now.getMonth();
    box.append(UI.figs([[F.km(sum(cur, 'dist')), 'Strecke'], [cur.length, cur.length === 1 ? 'Tour' : 'Touren'], ['↑ ' + F.m(sum(cur, 'up')), 'Aufstieg']], { big: true }));
    if (cur.length) {
      const c = cmp(sum(cur, 'dist'), sum(prev, 'dist')); if (c) box.append(c);
      box.append(h('div', { class: 'bars', role: 'img', 'aria-label': 'Strecke je Monat' }, mon.map((v, i) => h('div', { class: 'bar' + (i === nowM ? ' now' : '') },
        h('i', { style: { height: Math.max(v ? 6 : 2, v / mx * 100) + '%' }, title: F.km(v) }), h('small', null, 'JFMAMJJASOND'[i])))));
    } else box.append(h('p', { class: 'muted' }, yr + ' steht noch keine Tour im Tagebuch.'));
    // Ziele folgen der Auswahl: „Alle Sportarten“ zeigt alle Ziele, eine Sportart nur Ziele, die genau für sie (oder ihre Gruppe) gelten – ein Ziel „Alle Sportarten“ zählt auch andere Touren und würde neben den Zahlen oben falsch wirken
    goalBox.innerHTML = '';
    const grp = StatGruppen.gruppe(sport, gr);      // Gruppen-Chip: Ziele genau für die Gruppe oder solche, die alle ihre Sportarten zählen
    const shown = sport ? mine.filter(g => g.sport && (grp ? g.sport === sport || grp.sports.every(m => Ziele.sportPasst(g, m, gr)) : Ziele.sportPasst(g, sport, gr))) : mine;
    if (shown.length) goalBox.append(...shown.slice(0, 3).map(g => Goals.row(g, all, now)), h('a', { class: 'ylink', id: 'ylink', href: '#/stats/ziele' }, shown.length > 3 ? 'Alle ' + shown.length + ' Ziele' : 'Ziele ändern'));
    else if (mine.length) goalBox.append(h('p', { class: 'muted small', id: 'ynogoal' }, 'Kein Ziel nur für diese Sportart. Die Ziele für alle Sportarten siehst du unter „Alle Sportarten“.'), h('a', { class: 'ylink', id: 'ylink', href: '#/stats/ziele' }, 'Ziele ändern'));
    else goalBox.append(h('a', { class: 'ylink', id: 'yset', href: '#/stats/ziele' }, 'Ziele für ' + yr + ' festlegen'));
  };
  mine = Ziele.fuerJahr(await Goals.list(), yr, yr).sort((a, b) => (a.period === 'week') - (b.period === 'week'));
  draw();
  // 2.43.0: Im Dezember (und im Januar, solange das Vorjahr leer ist) führt der Knopf von hier zum Jahresrückblick – die Zahlen stehen nur einmal da (kein zweiter Block „Dein Jahr …“).
  const jv = Jahr.vorschlag(all, now), jb = Home.blocks.find(b => b.id === 'jahr');
  const rueck = jv.hervor && jv.year === yr && (!jb || Home.shown(jb)) ? h('a', { class: 'btn jahr-knopf', id: 'jahr-hoch', href: '#/jahr/' + yr }, 'Jahresrückblick ansehen') : null;
  return UI.section('Dieses Jahr', [chips, box, goalBox, rueck], { cls: 'year', id: 'year', link: '#/stats', linkText: 'Statistik' });
}, { label: 'Dieses Jahr und Ziele', sub: 'Strecke, Touren, Aufstieg, Monate, Ziele', def: true });

/* ---- Wochen-Serie: Wochen in Folge mit mindestens einer Tour (standardmäßig aus; einschaltbar unter Einstellungen → Persönliches und Startseite → Startseite) ---- */
Home.add('serie', 30, async ({ all, now }) => {
  const s = Serie.berechne(all, now);
  return UI.section('Wochen-Serie', [UI.figs([[Ausw.wk(s.aktuell), 'aktuelle Serie'], [Ausw.wk(s.rekord), 'Bestwert']]),
    h('p', { class: 'muted small' }, s.offen ? 'Diese Woche fehlt noch eine Tour.' : s.aktuell ? 'Diese Woche ist geschafft.' : 'Keine laufende Serie. Eine Tour diese Woche beginnt eine neue.')],
    { id: 'serie', link: '#/stats/bestwerte', linkText: 'Bestwerte' });
}, { label: 'Wochen-Serie', sub: 'Wochen in Folge mit mindestens einer Tour', def: false });

/* ---- Letzte Touren (die allerletzte steht schon oben) ---- */
Home.add('recent', 40, async ({ all }) => {
  if (all.length < 2) return null;
  const memo = await DB.kvGet('tilebg', {});
  return UI.section('Letzte Touren', h('div', { class: 'recent' }, all.slice(1, 5).map(t => UI.tourRow(t, { year: true, memo }))),
    { id: 'recent', link: '#/', linkText: 'Alle ' + all.length });
}, { label: 'Letzte Touren', sub: 'Die nächsten vier nach der letzten', def: true });

/* ---- An diesem Tag: Touren vom gleichen Kalendertag früherer Jahre ---- */
Home.add('memo', 50, async ({ all, now, year }) => {
  const dd = now.getDate(), mm = now.getMonth();
  const memo = all.filter(t => { const d = new Date(t.start); return d.getDate() === dd && d.getMonth() === mm && d.getFullYear() < year; });
  if (!memo.length) return null;
  return UI.section('An diesem Tag', UI.list(memo.slice(0, 5).map(t => UI.row({ icon: Sports.icon(t.sport), title: t.name, sub: new Date(t.start).getFullYear() + ' · ' + F.km(t.dist), href: '#/tour/' + t.id }))), { id: 'memo' });
}, { label: 'An diesem Tag', sub: 'Touren vom gleichen Datum früherer Jahre', def: true });

Views['/start'] = async root => {
  const all = (await Tours.list()).filter(t => t.status !== 'planned' && !t.hidden);
  if (!all.length) {      // noch nichts im Tagebuch: sagen, wie es losgeht
    root.append(topbar('Start', { logo: true }), h('div', { class: 'pad' }, welcomeHero(), MT.frageBox()));      // 2.20.0: Seitentitel = Name des Reiters      // 2.15.0: beim Erststart die Frage unter dem Willkommen
    return;
  }
  const body = h('div', { class: 'home' }, h('h1', { class: 'vh', id: 'start-h' }, 'Start'));      // 2.24.0: Seitentitel = Name des Reiters (Leitfaden), für Hilfstechnik; sichtbar bleibt der Aufmacher
  root.append(body);
  const now = new Date(), ctx = { all, now, year: now.getFullYear() };
  for (const b of Home.blocks) {
    if (!Home.shown(b)) continue;
    try { const el = await b.fn(ctx); if (el) body.append(el); }
    catch (e) { console.error('Baustein ' + b.id, e); }      // ein kaputter Baustein nimmt nicht die ganze Startseite mit
  }
};
