/* Tests der Rechenlogik ohne Oberfläche (js/calc-*.js). Erwartete Werte stammen aus den Python-Vorbildern der Schwester-App „Meine Touren“
   (tests/data/calc-erwartet.json, erzeugt mit tests/data/calc-erwartet-erzeugen.py); die übrigen Fälle sind eigene Grenzfälle.
   Aufruf: node tests/test_calc.js (setzt die Zeitzone selbst auf Europe/Berlin, damit Zeitumstellung und Ortszeit reproduzierbar sind). */
process.env.TZ = 'Europe/Berlin';
const A = require('assert');
const W = __dirname + '/../android/app/src/main/assets/www/js/';
const PH = require(W + 'calc-planhilfe.js'), Z = require(W + 'calc-ziele.js'), R = require(W + 'calc-rueckblick.js'), F = require(W + 'calc-fitness.js');
const E = require(__dirname + '/data/calc-erwartet.json');
let n = 0;
const ok = (c, m) => { n++; A.ok(c, m); };
/* Zeitprüfungen messen die CPU-Zeit dieses Prozesses (user + system), nicht die Wanduhr: Läuft die Maschine unter Last (CI, parallele Läufe), verlängert sich die Wanduhr um die Zeit, die der Prozess
   gar nicht rechnen darf; die CPU-Zeit bleibt gleich und prüft weiter, dass die Rechnung selbst nicht ausufert (Schwellen unverändert). */
const cpu = () => { const u = process.cpuUsage(); return Math.round((u.user + u.system) / 1000); };
const close = (a, b, m) => { n++; if (a === null || b === null || a === undefined || b === undefined) A.strictEqual(a === undefined ? null : a, b === undefined ? null : b, m); else A.ok(Math.abs(a - b) < 1e-6, (m || '') + ': ' + a + ' ≠ ' + b); };
const day = (y, m, d, h) => new Date(y, m - 1, d, h || 12, 0).getTime();
const tour = (sport, start, dist, dur, up, extra) => Object.assign({ id: 't' + Math.random().toString(36).slice(2), sport, start, dist, dur, up }, extra);

/* ---------- Tageslicht gegen die Python-Werte (Zeitumstellung, Polartag, Mitternacht) ---------- */
for (const c of E.tageslicht) {
  const [lat, lng, datum, start, dauer, puffer] = c.in, o = c.out;
  const r = PH.tageslicht(lat, lng, datum, start, dauer, puffer, new Date(2026, 10, 20, 12));
  A.strictEqual(r.status, o.status, JSON.stringify(c.in));
  for (const k of ['aufgang_min', 'untergang_min', 'daemm_bis_min', 'rueckkehr_min', 'rueckkehr_tag_plus', 'reserve_min', 'start_min', 'dauer_min', 'puffer_min']) if (k in o) close(r[k], o[k], k + ' ' + JSON.stringify(c.in));
  for (const k of ['ampel', 'start_vor_aufgang', 'start_nach_untergang', 'datum', 'start', 'puffer_pct']) if (k in o) A.strictEqual(r[k], o[k], k + ' ' + JSON.stringify(c.in));
}
n += E.tageslicht.length;
// Zeitumstellung ausdrücklich: 29.03.2026 01:00 + 4 h = 06:00 (nicht 05:00); 25.10.2026 00:30 + 5 h = 04:30 (nicht 05:30)
ok(PH.tageslicht(47.5, 11.2, '2026-03-29', '01:00', 4, 0).rueckkehr_min === 360, 'Frühjahr: Uhr springt vor');
ok(PH.tageslicht(47.5, 11.2, '2026-10-25', '00:30', 5, 0).rueckkehr_min === 270, 'Herbst: Uhr springt zurück');
// Ampel: 60 Minuten sind noch „Reserve“, 59 „knapp“, 0 „knapp“, −1 „nach Sonnenuntergang“
(() => {
  const base = PH.tageslicht(47.5, 11.2, '2026-06-21', '09:00', 5, 0), unter = base.untergang_min;      // Sonnenuntergang in Minuten seit Mitternacht
  for (const [res, amp] of [[61, 'reserve'], [60, 'reserve'], [59, 'knapp'], [1, 'knapp'], [-2, 'nach_untergang'], [-120, 'nach_untergang']]) {
    const dauerMin = unter - res - 9 * 60, r = PH.tageslicht(47.5, 11.2, '2026-06-21', '09:00', dauerMin / 60, 0);
    ok(Math.abs(r.reserve_min - res) <= 1 && (Math.abs(r.reserve_min - res) === 0 ? r.ampel === amp : true), 'Reserve ' + res + ' → ' + r.reserve_min + ' ' + r.ampel);
  }
})();
A.strictEqual(PH.tageslicht(null, 11, null, null, 3, null).status, 'keine_position'); n++;
A.strictEqual(PH.tageslicht(0, 0, null, null, 3, null).status, 'keine_position'); n++;
A.strictEqual(PH.tageslicht(95, 11, null, null, 3, null).status, 'keine_position'); n++;
A.strictEqual(PH.tageslicht(47, 11, null, null, 0, null).status, 'keine_dauer'); n++;
A.strictEqual(PH.tageslicht(47, 11, '2026-06-21', null, null, null).status, 'keine_dauer'); n++;
ok(PH.tageslicht(47.5, 11.2, '2026-06-21', null, 3, null).start === '09:00' && PH.tageslicht(47.5, 11.2, '2026-06-21', null, 3, null).puffer_pct === 20, 'Standard 09:00 und 20 %');
ok(PH.tageslicht(47.5, 11.2, '2026-06-21', '09:00', 3, 0).puffer_min === 0, 'Puffer 0 ist erlaubt und bleibt 0');
ok(PH.polarArt(2026, 6, 21, 70) === 'tag' && PH.polarArt(2026, 12, 21, 70) === 'nacht' && PH.polarArt(2026, 12, 21, -70) === 'tag' && PH.polarArt(2026, 6, 21, 47) === null, 'Polar-Art');

/* ---------- Einordnung (Median-Verhältnis, Perzentil, Schwellen 0,80 / 1,25) ---------- */
for (const c of E.metrik) {
  const r = PH.metrik(c.in[0], c.in[1]), o = c.out;
  if (o === null) { A.strictEqual(r, null); n++; continue; }
  for (const k of Object.keys(o)) { if (typeof o[k] === 'number') close(r[k], o[k], k + ' ' + JSON.stringify(c.in)); else A.strictEqual(r[k], o[k], k + ' ' + JSON.stringify(c.in)); n++; }
}
ok(PH.metrik(10, [1, 2, 3, 4]) === null, 'unter 5 Vergleichswerte: null');
ok(PH.metrik(null, [1, 2, 3, 4, 5]) === null && PH.metrik(-1, [1, 2, 3, 4, 5]) === null, 'fehlender Planwert: null, nie 0');
ok(PH.metrik(8, [10, 10, 10, 10, 10]).einordnung === 'aehnlich' && PH.metrik(7.99, [10, 10, 10, 10, 10]).einordnung === 'unter', 'Schwelle 80 %');
ok(PH.metrik(12.5, [10, 10, 10, 10, 10]).einordnung === 'aehnlich' && PH.metrik(12.51, [10, 10, 10, 10, 10]).einordnung === 'ueber', 'Schwelle 125 %');
ok(PH.pyRound(0.5) === 0 && PH.pyRound(1.5) === 2 && PH.pyRound(2.5) === 2 && PH.pyRound(62.5) === 62, 'gerundet wie Python');

/* ---------- Form des Plans ---------- */
const ft = E.form_tours.map(t => ({ sport: t.sport, start: t.start_ts * 1000, dist: t.dist_m, dur: t.dur_s, up: t.up_m })), fnow = E.form_now * 1000;
for (const c of E.form) {
  const [km, up, est, sp] = c.in, r = PH.form(km, up, est, sp, ft, fnow), o = c.out;
  A.strictEqual(r.status, o.status); A.strictEqual(r.n, o.n); A.deepStrictEqual(r.deutlich_ueber, o.deutlich_ueber); n += 3;
  for (const k of ['km', 'up', 'dauer']) {
    if (o[k] === null) { A.strictEqual(r[k], null, k + ' ' + c.in); n++; continue; }
    for (const f of ['wert', 'median', 'max', 'n', 'verhaeltnis_median_pct', 'perzentil', 'vs_max_pct']) close(r[k][f], o[k][f], k + '.' + f + ' ' + c.in);
    A.strictEqual(r[k].einordnung, o[k].einordnung); A.strictEqual(r[k].max_stufe, o[k].max_stufe); n += 2;
  }
}
ok(PH.form(10, 100, 2, 'hike', ft.slice(0, 4), fnow).status === 'zu_wenig' && PH.form(10, 100, 2, 'hike', ft.slice(0, 4), fnow).km === null, 'zu wenig Touren: kein Teilwert');
ok(PH.gleicheGruppe('hike', 'mountaineering') && PH.gleicheGruppe('mtb', 'racebike') && !PH.gleicheGruppe('hike', 'bike') && PH.gleicheGruppe('walk', 'walk') && !PH.gleicheGruppe('walk', 'hike') && PH.gleicheGruppe('other', 'other'), 'Sportgruppen');
ok(Math.abs(PH.schaetzDauer('hike', 9, 500) - (9 / 4.5 + 1)) < 1e-9 && Math.abs(PH.schaetzDauer('bike', 32, 450) - (2 + 0.5)) < 1e-9, 'Dauerschätzung wie im Planer');
ok(PH.zeitName('hike') === 'Gehzeit' && PH.zeitName('skitour') === 'Gehzeit' && PH.zeitName('mtb') === 'Fahrzeit' && PH.zeitName('ebike') === 'Fahrzeit' && PH.zeitName('bikepacking') === 'Fahrzeit', 'Geschätzte Zeit: Gehzeit zu Fuß, Fahrzeit mit dem Rad (Leitfaden)');

/* ---------- Links ---------- */
for (const c of E.links) {
  if (c.err) { A.throws(() => PH.pruefeUrl(c.in), e => e.message === c.err, 'Link ' + c.in.slice(0, 30)); n++; }
  else { A.strictEqual(PH.pruefeUrl(c.in), c.out); n++; }
}
for (const bad of ['javascript:alert(1)', 'JavaScript:alert(1)', ' javascript:alert(1)', 'data:text/html;base64,AAAA', 'file:///sdcard/x', 'content://x', 'intent://x#Intent;end', 'vbscript:x', 'https://a b.de', 'https://a.de/\nx']) A.throws(() => PH.pruefeUrl(bad), 'abgelehnt: ' + bad), n++;
ok(PH.pruefeLinks([{ url: 'https://www.komoot.de/x' }])[0].titel === 'www.komoot.de' && PH.pruefeLinks([{ url: 'https://a.de', titel: '  Mein   Titel ', art: 'wetter' }])[0].titel === 'Mein Titel', 'Titel bereinigt, leer = Servername');
A.throws(() => PH.pruefeLinks([{ url: 'https://a.de', art: 'geheim' }]), /Art unbekannt/); n++;
A.throws(() => PH.pruefeLinks(Array.from({ length: 21 }, () => ({ url: 'https://a.de' }))), /Höchstens 20/); n++;
ok(PH.pruefeLinks(Array.from({ length: 20 }, () => ({ url: 'https://a.de' }))).length === 20, '20 Links erlaubt');
A.throws(() => PH.pruefeLinks([{ url: 'https://a.de', titel: 'x'.repeat(121) }]), /Titel zu lang/); n++;
A.throws(() => PH.pruefeLinks([{ url: 'javascript:alert(1)' }]), /Link 1: Nur Adressen/); n++;
ok(PH.ladeLinks([{ url: 'javascript:x' }, { url: 'https://ok.de', titel: 'ok' }, 5, null]).length === 1, 'Beim Lesen werden ungültige Links still ausgelassen');
ok(PH.pruefeQuelle('komoot', ' Tour  123 ').text === 'Tour 123' && PH.pruefeQuelle('', '').art === null, 'Herkunft');
A.throws(() => PH.pruefeQuelle('geheim', ''), /Herkunft unbekannt/); n++;
A.throws(() => PH.pruefeQuelle('eigen', 'x'.repeat(201)), /zu lang/); n++;
A.throws(() => PH.pruefeNotiz('x'.repeat(4001)), /zu lang/); n++;
ok(PH.pruefeDatum('2026-02-28') === '2026-02-28' && PH.pruefeDatum('') === null, 'Datum');
A.throws(() => PH.pruefeDatum('2026-02-30')); A.throws(() => PH.pruefeDatum('28.02.2026')); A.throws(() => PH.pruefeStart('24:00')); A.throws(() => PH.pruefePuffer('101')); A.throws(() => PH.pruefePuffer('1.5')); n += 5;
ok(PH.pruefeStart('07:05') === '07:05' && PH.pruefePuffer('0') === 0 && PH.pruefePuffer('') === null && PH.pruefePuffer('25') === 25, 'Start und Puffer');

/* ---------- Rückblick ---------- */
{
  const rows = E.rueckblick.rows.map(r => ({ dist: r.dist_m, dur: r.dur_s, up: r.up_m })), cur = R.werte({ dist: E.rueckblick.cur_in.dist_m, dur: E.rueckblick.cur_in.dur_s, up: E.rueckblick.cur_in.up_m }), o = E.rueckblick.out;
  for (const k of ['dauer', 'strecke', 'auf', 'tempo']) close(cur[k], E.rueckblick.cur[k], 'werte ' + k);
  const r = R.einordnen(cur, rows);
  for (const k of Object.keys(o)) { for (const f of ['wert', 'median', 'n', 'verhaeltnis_median_pct', 'perzentil']) ok(Math.abs(r[k][f] - o[k][f]) < 1e-3, k + '.' + f);      // das Vorbild rundet Wert und Median auf drei Stellen
    A.strictEqual(r[k].einordnung, o[k].einordnung); n++; }
  ok(R.werte({ dist: 500, dur: 30, up: 10 }).tempo === null && R.werte({ dist: 500, dur: 30, up: 10 }).dauer === null && R.werte({ dist: 500, dur: 30, up: 10 }).strecke === 0.5, 'Platzhalter-Dauer und kurze Strecke: kein Tempo, nie 0');
  ok(R.werte({ dist: 5000, dur: 3600, up: null }).auf === null && R.werte({ dist: 5000 }).dauer === null, 'fehlender Aufstieg und fehlende Dauer sind null');
  const t0 = day(2026, 6, 10), mk = (i, sp) => tour(sp || 'hike', t0 - (i + 1) * 5 * 86400000, 8000 + 500 * i, 7200 + 300 * i, 300 + 20 * i);
  const all = Array.from({ length: 6 }, (_, i) => mk(i)), t = tour('hike', t0, 14000, 14400, 800);
  const rb = R.rueckblick(t, all.concat(t));
  ok(rb.status === 'ok' && rb.n === 6 && rb.kennzahlen.strecke.einordnung === 'ueber' && rb.kennzahlen.dauer.einordnung === 'ueber', 'Rückblick ok');
  ok(R.rueckblick(t, all.slice(0, 4).concat(t)).status === 'zu_wenig' && R.rueckblick(t, all.slice(0, 4)).kennzahlen === null, 'unter 5 Vergleichstouren: zu wenig, kein Platzhalter');
  ok(R.rueckblick(t, all.map(x => Object.assign({}, x, { sport: 'bike' })).concat(t)).status === 'zu_wenig', 'andere Sportgruppe zählt nicht');
  ok(R.rueckblick(t, all.map(x => Object.assign({}, x, { sport: 'mountaineering' })).concat(t)).status === 'ok', 'Bergsteigen gehört zur Gruppe Wandern');
  ok(R.rueckblick(t, all.map(x => Object.assign({}, x, { start: x.start - 400 * 86400000 })).concat(t)).status === 'zu_wenig', 'ältere als 12 Monate zählen nicht');
  ok(R.rueckblick(t, all.map(x => Object.assign({}, x, { start: t0 + 86400000 })).concat(t)).status === 'zu_wenig', 'spätere Touren zählen nicht');
  ok(R.rueckblick(Object.assign({}, t, { plan: 'p1' }), all).status === 'hat_plan', 'mit Plan: Plan und Ergebnis ist maßgeblich');
  ok(R.rueckblick(t, all.map(x => Object.assign({}, x, { status: 'planned' })).concat(t)).status === 'zu_wenig', 'geplante Touren zählen nicht');
  ok(R.rueckblick(Object.assign({}, t, { start: null }), all).status === 'zu_wenig', 'ohne Startzeit keine Einordnung');
  const nodauer = R.rueckblick(Object.assign({}, t, { dur: null }), all.concat(t));
  ok(nodauer.status === 'ok' && nodauer.kennzahlen.dauer === null && nodauer.kennzahlen.tempo === null && nodauer.kennzahlen.strecke !== null, 'Tour ohne Dauer: Dauer und Tempo entfallen, der Rest bleibt');
}

/* ---------- Fitness gegen die Python-Werte ---------- */
const heute = new Date(2026, 10, 20, 12);
const dn = s => { const [y, m, d] = s.split('-').map(Number); return Math.round(Date.UTC(y, m - 1, d) / 864e5); };
for (const [k, c] of Object.entries(E.fitness)) {
  const r = F.berechne(c.in.touren.map(t => ({ tag: dn(t.tag), dauer_s: t.dauer_s, up_m: t.up_m, hist: t.hist })), c.in.geburtsjahr, heute), o = c.out;
  A.strictEqual(r.status, o.status, k);
  for (const f of ['gesamt', 'vorher', 'alter', 'touren']) if (f in o) close(r[f], o[f], k + '.' + f);
  for (const f of ['einordnung', 'trend', 'von', 'bis']) if (f in o) A.strictEqual(r[f], o[f], k + '.' + f);
  for (const t of ['umfang', 'regel', 'intensitaet']) if (o[t]) for (const f of Object.keys(o[t])) { if (typeof o[t][f] === 'number') close(r[t][f], o[t][f], k + '.' + t + '.' + f); else A.strictEqual(r[t][f], o[t][f], k + '.' + t + '.' + f); }
  n += 5;
}
for (const [m, v] of E.fitness_units.umfang) close(F.teilwertUmfang(m), v, 'umfang ' + m);
for (const [l, v] of E.fitness_units.regel) close(F.teilwertRegel(l), v, 'regel ' + l);
for (const [a, v] of E.fitness_units.hfmax) close(F.hfmax(a), v, 'hfmax ' + a);
for (const [a, v] of E.fitness_units.faktor) close(F.faktorAlter(a), v, 'faktor ' + a);
for (const [args, v] of E.fitness_units.aufstieg) { const r = F.teilwertAufstieg(...args); if (v === null) A.strictEqual(r, null); else close(r.wert, v.wert, 'aufstieg ' + args); n++; }
// Altersabhängigkeit: derselbe Aufstieg je Stunde ergibt für Ältere einen höheren Teilwert und einen niedrigeren Richtwert; HFmax sinkt mit dem Alter
ok(F.teilwertAufstieg(400, 7200, 70).wert > F.teilwertAufstieg(400, 7200, 30).wert && F.teilwertAufstieg(400, 7200, 30).ref_m_h === 400 && F.teilwertAufstieg(400, 7200, 100).ref_m_h === 200, 'Aufstiegs-Richtwert hängt vom Alter ab (nie unter 200 m/h)');
ok(F.hfmax(20) > F.hfmax(60) && Math.round(F.hfmax(50)) === 173, 'HFmax = 208 − 0,7 × Alter');
// gleiche Pulsverteilung, anderes Alter: andere Zone
{
  const h = { 130: 700, 150: 700 };      // 23 Minuten
  ok(F.teilwertPuls(h, 30).zone_pct === 100 && F.teilwertPuls(h, 70).zone_pct === 50, 'Zonenanteil hängt vom Alter ab (HFmax 187 gegen 159)');
  ok(F.teilwertPuls({ 130: 599 }, 40) === null && F.teilwertPuls({ 130: 600 }, 40) !== null, 'unter 10 Minuten Pulsdaten: kein Pulswert (Rückfall auf Aufstieg)');
  ok(F.teilwertPuls({ 20: 5000, 250: 5000 }, 40) === null, 'unplausible Pulswerte zählen nicht');
}
// Geburtsjahr prüfen: Alter 10 bis 110
ok(F.pruefeJahr('1976', 2026) === 1976 && F.pruefeJahr(2016, 2026) === 2016 && F.pruefeJahr(1916, 2026) === 1916, 'Geburtsjahr an den Grenzen (Alter 10 und 110)');
for (const bad of ['2017', '1915', 'abcd', '76', '', null, '19 76', '1976.5']) { A.throws(() => F.pruefeJahr(bad, 2026), /Geburtsjahr/, String(bad)); n++; }
ok(F.berechne([{ tag: 1, dauer_s: 1, up_m: 1 }], null, heute).status === 'kein_geburtsjahr' && Object.keys(F.berechne([], '', heute)).length === 1, 'ohne Geburtsjahr nur der Status, keine Werte');
ok(F.berechne([], 1980, heute).status === 'keine_touren', 'ohne Touren');
{
  const sp = (hr, dt) => Array.from({ length: 10 }, (_, i) => ({ t: i * dt * 1000, hr }));
  const h = F.histAusSpur(sp(130, 20)); ok(h[130] === 180, 'Pulsverlauf: Sekunden je Wert');
  ok(F.histAusSpur(sp(130, 100))[130] === 270, 'Lücken zählen höchstens 30 Sekunden');
  ok(F.histAusSpur([{ t: 0, hr: null }, { t: 1000, hr: null }]) === null, 'ohne Puls: null');
}

/* ---------- Ziele ---------- */
{
  const now = new Date(2026, 6, 1, 12), ts = [tour('hike', day(2026, 2, 1), 100000, 7200, 600), tour('hike', day(2026, 4, 1), 10000, 9000, 900)];
  const g = o => Object.assign({ id: 'x', period: 'year', year: 2026, metric: 'km', target: 200, sport: '' }, o);
  const s1 = Z.stand(g({ target: 200 }), ts, now);      // 110 km, Prognose 220,6 ≥ 200
  ok(s1.status === 'im_plan' && close(s1.ist, 110) === undefined, 'im Plan');
  ok(Z.stand(g({ target: 230 }), ts, now).status === 'knapp', 'Prognose 220,6 von 230 = 96 %: knapp');
  ok(Z.stand(g({ target: 300 }), ts, now).status === 'dahinter', 'Prognose 73 %: dahinter');
  ok(Z.stand(g({ target: 100 }), ts, now).status === 'erreicht', 'erreicht');
  ok(Z.stand(g({ target: 245 }), ts, now).status === 'knapp' && Z.stand(g({ target: 245.2 }), ts, now).status === 'dahinter', 'Grenze 90 %');
  ok(Z.stand(g({ year: 2025, target: 200 }), ts, now).status === 'verfehlt' && Z.stand(g({ year: 2027 }), ts, now).status === 'offen', 'Vorjahr: verfehlt, Folgejahr: offen');
  ok(Z.stand(g({ metric: 'up', target: 2000 }), ts, now).ist === 1500 && Z.stand(g({ metric: 'count', target: 10 }), ts, now).ist === 2, 'Aufstieg und Touren');
  close(Z.stand(g({ metric: 'hours', target: 10 }), ts, now).ist, 2 + 2.5, 'Zeit in Stunden');
  ok(Z.stand(g({ sport: 'bike' }), ts, now).ist === 0 && Z.stand(g({ sport: 'grp:foot' }), ts, now).ist === 110, 'Sportart und Sportgruppe');
  ok(Z.stand(g({ target: 200 }), ts, new Date(2026, 0, 10)).status === 'offen' && Z.stand(g({ target: 200 }), ts, new Date(2026, 0, 14)).status !== 'offen', 'Prognose erst ab dem 14. Tag');
  ok(Z.stand(g({ target: 200 }), [], new Date(2026, 5, 1)).status === 'dahinter' && Z.stand(g({ target: 200 }), [], new Date(2026, 5, 1)).ist === 0, 'ohne Touren: dahinter, ist 0 (kein Fehler)');
}
{
  // Wochenziel: Mittwoch, 1. Juli 2026; die Woche beginnt am Montag, 29. Juni
  const now = new Date(2026, 6, 1, 12), w = o => Object.assign({ id: 'w', period: 'week', year: 0, metric: 'count', target: 2, sport: '' }, o);
  const ts = [tour('hike', day(2026, 6, 29, 8), 5000, 3600, 100), tour('hike', day(2026, 6, 28, 8), 5000, 3600, 100), tour('hike', day(2026, 7, 5, 8), 5000, 3600, 100)];
  let s = Z.stand(w(), ts, now);
  ok(s.ist === 1 && s.status === 'offen' && s.restTage === 4, 'Woche: Sonntag davor und Sonntag danach zählen nicht; noch 4 Tage');
  ok(Z.stand(w({ target: 1 }), ts, now).status === 'erreicht', 'Wochenziel erreicht');
  ok(Z.stand(w(), ts, new Date(2026, 6, 5, 20)).ist === 2 && Z.stand(w(), ts, new Date(2026, 6, 5, 20)).restTage === 0, 'Sonntag ist der letzte Tag');
  ok(Z.stand(w({ metric: 'km', target: 10 }), ts, now).ist === 5, 'Wochenziel in km');
  ok(Z.fuerJahr([w(), { period: 'year', year: 2025 }, { period: 'year', year: 2026 }], 2026, 2026).length === 2 && Z.fuerJahr([w(), { period: 'year', year: 2025 }], 2025, 2026).length === 1, 'Wochenziele nur im laufenden Jahr');
}
{
  // Ältere Jahresziele (kv „goals“) bleiben lesbar; erneutes Einlesen verdoppelt nichts
  const l = Z.legacy({ 2026: { km: 800, up: 15000, n: 40 }, 2025: { km: 500 }, kaputt: { km: 1 }, 2024: { km: 'viel', up: -5 } });
  ok(l.length === 4 && l.find(g => g.id === 'alt-2026-n').target === 40 && l.find(g => g.id === 'alt-2026-up').metric === 'up', 'altes Format gelesen');
  const z = Z.zusammen(Z.zusammen([], l), l); ok(z.length === 4, 'idempotent');
  ok(Z.zusammen([{ id: 'a', period: 'year', year: 2026, metric: 'km', target: 5, sport: '' }], [{ id: 'a', period: 'year', year: 2026, metric: 'km', target: 9 }]).length === 1, 'vorhandene Kennung bleibt');
  ok(Z.sauber({ id: 'q', period: 'year', year: 2026, metric: 'xx', target: 5 }) === null && Z.sauber({ id: 'q', period: 'year', year: 2026, metric: 'km', target: 0 }) === null && Z.sauber({ id: 'q', period: 'year', year: 1000, metric: 'km', target: 5 }) === null && Z.sauber(null) === null && Z.sauber({ id: 'q', period: 'week', metric: 'km', target: 5 }).year === 0, 'ungültige Ziele werden abgelehnt');
}

/* ---------- Wochen-Serie ---------- */
{
  const now = new Date(2026, 6, 1, 12);      // Mittwoch der Woche ab 29.06.
  const wk = (k) => day(2026, 6, 29 - 7 * k, 9);      // Montag, k Wochen vor der laufenden
  let s = Z.serie([tour('hike', wk(1)), tour('hike', wk(2)), tour('hike', wk(3)), tour('hike', wk(5))], now);
  ok(s.aktuell === 3 && s.offen === true && s.diese === false && s.rekord === 3, 'Serie läuft weiter, diese Woche fehlt noch eine Tour');
  s = Z.serie([tour('hike', wk(0)), tour('hike', wk(1)), tour('hike', wk(1)), tour('hike', wk(4)), tour('hike', wk(5)), tour('hike', wk(6)), tour('hike', wk(7))], now);
  ok(s.aktuell === 2 && s.offen === false && s.rekord === 4 && s.wochenMit === 6, 'Rekord 4, aktuelle Serie 2, 6 Wochen in den letzten 26');
  s = Z.serie([tour('hike', wk(2))], now); ok(s.aktuell === 0 && s.offen === false, 'Serie abgerissen: nichts zu retten');
  s = Z.serie([], now); ok(s.aktuell === 0 && s.rekord === 0 && s.wochenMit === 0, 'ohne Touren');
  // Sonntag 23:30 gehört noch zur alten, Montag 00:30 zur neuen Woche; Jahreswechsel und Zeitumstellung stören nicht
  const a = Z.weekIdx(new Date(2026, 5, 28, 23, 30).getTime()), b = Z.weekIdx(new Date(2026, 5, 29, 0, 30).getTime());
  ok(b === a + 1, 'Wochenwechsel um Mitternacht (Montag)');
  ok(Z.weekIdx(new Date(2026, 2, 29, 12).getTime()) === Z.weekIdx(new Date(2026, 2, 23, 0, 5).getTime()) && Z.weekIdx(new Date(2026, 2, 30, 0, 5).getTime()) === Z.weekIdx(new Date(2026, 2, 29, 12).getTime()) + 1, 'Zeitumstellung (29.03.2026) verschiebt keine Woche');
  ok(Z.weekIdx(new Date(2026, 0, 1).getTime()) === Z.weekIdx(new Date(2025, 11, 29).getTime()), 'Jahreswechsel: 29.12.2025 bis 04.01.2026 ist eine Woche');
}

/* ---------- Bestwerte ---------- */
{
  const ts = [tour('hike', day(2026, 1, 5), 20000, 7200, 600, { maxAlt: 1500, name: 'a' }), tour('hike', day(2026, 1, 20), 30000, 9000, 900, { maxAlt: 2100 }), tour('bike', day(2026, 3, 1), 60000, 7200, 400, { maxAlt: 700 }),
    tour('hike', day(2026, 3, 9), 15000, 20000, 0, { maxAlt: 0 }), tour('hike', day(2026, 3, 9, 14), 5000, 3600, 100, { maxAlt: 900 })];
  let b = Z.bestwerte(ts, 1);
  ok(b.strecke.length === 1 && b.strecke[0].dist === 60000 && b.aufstieg[0].up === 900 && b.dauer[0].dur === 20000 && b.hoehe[0].maxAlt === 2100, 'jeweils die beste Tour');
  ok(b.monat.length === 1 && b.monat[0].m === 2 && b.monat[0].dist === 80000 && b.monat[0].n === 3, 'stärkster Monat: März 2026 mit 80 km (3 Touren)');
  b = Z.bestwerte(ts, 3);
  ok(b.strecke.length === 3 && b.strecke.map(t => t.dist).join() === '60000,30000,20000' && b.monat.length === 2 && b.monat[1].m === 0, 'die besten drei');
  ok(b.aufstieg.length === 3 && b.aufstieg.every(t => t.up > 0) && Z.bestwerte(ts.slice(3, 4), 3).aufstieg.length === 0 && Z.bestwerte(ts.slice(3, 4), 3).hoehe.length === 0, 'Werte von 0 zählen nicht');
  ok(Z.bestwerte([], 3).strecke.length === 0 && Z.bestwerte([], 1).monat.length === 0, 'ohne Touren leer');
  ok(Z.bestwerte(ts, 7).strecke.length === 1, 'nur 1 oder 3 erlaubt');
  const tie = Z.bestwerte([tour('hike', day(2026, 5, 1), 9000, 1, 1), tour('hike', day(2026, 4, 1), 9000, 1, 1)], 1);
  ok(tie.strecke[0].start === day(2026, 4, 1), 'Gleichstand: die frühere Tour');
}

/* ---------- Sicherungs-Erinnerung ---------- */
{
  const now = new Date(2026, 10, 20, 12).getTime(), d = k => now - k * 86400000;
  ok(Z.sicherungHinweis(5, null, now, 14, null).zeigen && Z.sicherungHinweis(5, null, now, 14, null).text === 'Noch keine Sicherung gemacht', 'nie gesichert');
  ok(!Z.sicherungHinweis(0, null, now, 14, null).zeigen, 'ohne Touren nichts zu sichern');
  ok(!Z.sicherungHinweis(5, d(14), now, 14, null).zeigen && Z.sicherungHinweis(5, d(14) - 60000, now, 14, null).zeigen, 'älter als 14 Tage');
  ok(Z.sicherungHinweis(5, d(23), now, 14, null).text === 'Letzte Sicherung vor 23 Tagen' && Z.sicherungHinweis(5, d(15), now, 14, null).tage === 15, 'Text');
  ok(Z.sicherungHinweis(5, d(7.5), now, 7, null).text === 'Letzte Sicherung vor 7 Tagen' && Z.sicherungHinweis(5, d(1.2) - 1, now, 1, null).text === 'Letzte Sicherung vor 1 Tag', 'Einzahl');
  ok(!Z.sicherungHinweis(5, d(8), now, 30, null).zeigen && Z.sicherungHinweis(5, d(31), now, 30, null).zeigen && Z.sicherungHinweis(5, d(8), now, 7, null).zeigen, 'Schwelle 7 / 14 / 30');
  ok(!Z.sicherungHinweis(5, d(99), now, 0, null).zeigen && !Z.sicherungHinweis(5, null, now, 0, null).zeigen && !Z.sicherungHinweis(5, null, now, '', null).zeigen, 'aus');
  ok(!Z.sicherungHinweis(5, d(30), now, 14, now + 1000).zeigen && Z.sicherungHinweis(5, d(30), now, 14, now - 1000).zeigen && Z.sicherungHinweis(5, d(30), now, 14, now).zeigen, '„Später“: Ruhe bis zum gemerkten Zeitpunkt');
  ok(Z.sicherungHinweis(5, d(30), now, '14', null).zeigen, 'Schwelle als Text');
}

/* ---------- Aufstieg/Abstieg wie in Meine Touren (js/calc-hoehe.js gegen app/elev.py) ---------- */
(() => {
  const H = require(W + 'calc-hoehe.js'), Geo = require(W + 'geo.js');
  let maxAbw = 0;
  const abw = (a, b, m) => { n++; const d = Math.abs(a - b); maxAbw = Math.max(maxAbw, d); A.ok(d < 0.01, m + ': ' + a + ' ≠ ' + b); };
  for (const c of E.hoehe) {
    const v = c.in.filter(x => x !== null);
    const cl = H.clean(v); A.strictEqual(cl.length, c.clean.length, c.name); n++;
    cl.forEach((x, i) => abw(x, c.clean[i], c.name + ' clean ' + i));
    const sm = H.smooth(cl, 3, 3); sm.forEach((x, i) => abw(x, c.smooth[i], c.name + ' smooth ' + i));
    const [u, d] = H.ascent(sm); abw(u, c.up, c.name + ' auf'); abw(d, c.down, c.name + ' ab');
    const l = H.lauf(c.in); abw(l[0], c.up, c.name + ' lauf auf'); abw(l[1], c.down, c.name + ' lauf ab');       // Lücken (null) werden übersprungen
  }
  console.log('Höhenrechnung: ' + E.hoehe.length + ' Reihen gegen Python, größte Abweichung ' + maxAbw.toExponential(2) + ' m');
  // Läufe: ein ausgeschlossener Abschnitt trennt die Höhenreihen, jeder Lauf für sich (kein Sprung zwischen den Läufen)
  const a = E.hoehe.find(x => x.name === 'verrauscht_anstieg'), b = E.hoehe.find(x => x.name === 'abstieg');
  const r = H.aufstieg([a.in, b.in.map(x => x + 5000)]);
  abw(r.up, a.up + b.up, 'Läufe auf'); abw(r.down, a.down + b.down, 'Läufe ab'); ok(r.n === 300, 'Punkte mit Höhe');
  ok(H.aufstieg([[], [null, null]]).n === 0 && H.aufstieg([[], [null]]).up === 0, 'leer');
  ok(H.brauchbar(6) && !H.brauchbar(5), 'mehr als 5 Punkte mit Höhe');
  // Geo.stats nutzt dieselbe Rechnung und trennt Läufe an p.skip
  const pts = []; for (let i = 0; i < 40; i++) pts.push({ lat: 47 + i * 1e-4, lon: 11, ele: 500 + i * 2, t: 1e12 + i * 10000 });
  for (let i = 0; i < 40; i++) pts.push({ lat: 47.01 + i * 1e-4, lon: 11, ele: 1500 + i * 2, t: 1e12 + 500000 + i * 10000, skip: i === 0 });   // Seilbahn: 1000 m Sprung zählt nicht
  const st = Geo.stats(pts), e1 = H.lauf(pts.slice(0, 40).map(p => p.ele)), e2 = H.lauf(pts.slice(40).map(p => p.ele));
  abw(st.up, e1[0] + e2[0], 'Geo.stats Läufe'); ok(st.up < 200 && st.nEle === 80, 'Seilbahn zählt nicht: ' + st.up);
  ok(Geo.stats(pts.map(p => ({ lat: p.lat, lon: p.lon, ele: null, t: p.t }))).nEle === 0, 'ohne Höhen');
  // 2.7.0: Abstieg = gespiegelte Aufstiegsrechnung (gleiche Glättung, gleiche Schwelle). Jede Python-Reihe gespiegelt (Vorzeichen): Auf und Ab tauschen.
  // Nicht auf den Zentimeter: Am Rand nimmt der Median über 2 Werte den oberen (wie in Python) – das verschiebt höchstens eine Schwellenstufe.
  for (const c of E.hoehe) {
    const cl = H.clean(c.in.filter(x => x !== null)).map(x => -x);
    const [u, d] = H.ascent(H.smooth(cl, 3, 3)); n += 2;
    A.ok(Math.abs(u - c.down) <= 12 && Math.abs(d - c.up) <= 12, c.name + ' gespiegelt: ↑ ' + u + ' / ↓ ' + c.down + ', ↓ ' + d + ' / ↑ ' + c.up);
  }
  // Reiner Abstieg mit Rauschen unter der Schwelle: rund 500 m ab (der letzte Rest unter 4 m zählt nicht), kein Aufstieg; Wellen unter 4 m zählen gar nicht
  const ab = Array.from({ length: 251 }, (_, i) => 1500 - i * 2 + (i % 2 ? 1.2 : -1.2));
  const [ua, da] = H.lauf(ab); ok(Math.abs(da - 500) < 12 && ua < 1, 'Abstieg 500 m: ↑ ' + ua + ' ↓ ' + da);
  const welle = Array.from({ length: 100 }, (_, i) => 800 + (i % 4 < 2 ? 0 : 3)); ok(H.lauf(welle)[1] === 0 && H.lauf(welle)[0] === 0, 'Wellen unter der Schwelle');
  // Hin und zurück: gleicher Weg zurück → Abstieg ≈ Aufstieg; Geo.stats liefert beides
  const hz = []; for (let i = 0; i <= 60; i++) hz.push({ lat: 47 + i * 1e-4, lon: 11, ele: 600 + i * 5, t: 1e12 + i * 10000 });
  for (let i = 59; i >= 0; i--) hz.push({ lat: 47 + i * 1e-4, lon: 11.0001, ele: 600 + i * 5, t: 1e12 + 700000 + (59 - i) * 10000 });
  const sh = Geo.stats(hz); ok(Math.abs(sh.up - 300) < 15 && Math.abs(sh.down - 300) < 15 && Math.abs(sh.up - sh.down) < 1e-6, 'Hin und zurück: ↑ ' + sh.up + ' ↓ ' + sh.down);
})();

// Zepp-Typen: Gehen (6, 7) und 22 zählen als Wandern, Laufen (1, 8) bleibt getrennt
(() => {
  const src = require('fs').readFileSync(W + 'import.js', 'utf8'), m = src.match(/TYPEN: (\{[^}]*\})/);
  ok(!!m, 'Zepp-Typtabelle gefunden');
  const t = eval('(' + m[1] + ')');
  for (const k of [6, 7, 13, 15, 22]) ok(t[k] === 'hike', 'Typ ' + k + ' → Wandern');
  for (const k of [1, 8]) ok(t[k] === 'run', 'Typ ' + k + ' → Laufen');
  ok(t[9] === 'bike' && !(14 in t), 'Rad unverändert; 2.19.0: Typ 14 gibt es nicht mehr (wie im Server: unbekannt → Sonstiges)');
  n++; A.deepStrictEqual(Object.keys(t).map(Number).sort((a, b) => a - b), [1, 6, 7, 8, 9, 13, 15, 22, 43, 105, 178, 206], 'genau die bekannten Zepp-Typen der endgültigen Auswahl');
  // 2.2.0: wie die Zuordnung des Servers (app/gpxtools.py ZEPP_SPORT): 43 und 105 Ski alpin, 178 Schneeschuh (2.19.0: eigene Sportart + Schlagwort), 206 E-Bike
  ok(t[43] === 'skialpin' && t[105] === 'skialpin' && t[178] === 'snowshoe' && t[206] === 'ebike', 'neue Zepp-Typen');
  const sc = src.match(/SCHNEESCHUH: (\[[^\]]*\])/); ok(!!sc && eval(sc[1]).join() === '178', 'Schneeschuh-Typ vermerkt');
})();

/* ---------- Doppelte Touren (2.1.0): Paar-Erkennung, Vorschlag „welche bleibt“, Zusammenlegen der Angaben ---------- */
(() => {
  const D = require(W + 'calc-doppelt.js'), MIN = 60000, T0 = day(2026, 8, 14, 9);
  const t = (id, start, dist, durMin, x) => Object.assign({ id, start, end: start + durMin * MIN, dur: durMin * 60, dist, status: 'done', timed: true, created: 1000, name: id }, x);
  // gleiche Startzeit: ± 5 Minuten und Länge ± 10 %
  ok(D.grund(t('a', T0, 10000, 180), t('b', T0 + 5 * MIN, 10900, 30)) === 'start', '5 min, +9 %');
  ok(D.grund(t('a', T0, 10000, 180), t('b', T0 + 5 * MIN + 1000, 10000, 30)) !== 'start', 'über 5 min ist nicht mehr „start“');
  ok(D.grund(t('a', T0, 10000, 180), t('b', T0, 11200, 180)) === null, 'Länge 12 % daneben');
  ok(D.grund(t('a', T0, 1000, 20), t('b', T0, 1290, 20)) === 'start', 'kurze Touren: 300 m Spielraum');
  ok(D.grund(t('a', T0, 1000, 20), t('b', T0, 1310, 20)) === null, 'kurze Touren: über 300 m');
  ok(D.grund(t('a', T0, 0, 180), t('b', T0, 0, 180)) === null, 'ohne Strecke kein Urteil');
  // stark überlappende Zeitspanne: mindestens 80 % der kürzeren Tour
  ok(D.grund(t('a', T0, 12000, 240), t('b', T0 + 20 * MIN, 11500, 215)) === 'zeit', 'Uhr 20 min später gestartet');
  ok(D.grund(t('a', T0, 12000, 240), t('b', T0 + 20 * MIN, 11500, 300)) === 'zeit', 'läuft länger, überlappt 220 von 240 min');
  ok(D.grund(t('a', T0, 12000, 240), t('b', T0 + 60 * MIN, 11500, 215)) === 'zeit', '180 von 215 min sind 84 %');
  ok(D.grund(t('a', T0, 12000, 240), t('b', T0 + 100 * MIN, 11500, 215)) === null, '140 von 215 min sind 65 %');
  ok(D.grund(t('a', T0, 12000, 240), t('b', T0 + 240 * MIN, 12000, 240)) === null, 'nacheinander: Hin- und Rückweg am selben Tag');
  ok(D.grund(t('a', T0, 12000, 240), t('b', T0 + 30 * MIN, 3000, 60)) === null, 'Teilstück: Länge passt nicht');
  // Zeitzonen-Versatz einer Quelle: Länge (1 %) und Dauer (60 s) gleich, Start bis 3 h daneben
  ok(D.grund(t('a', T0, 12000, 100), t('b', T0 + 120 * MIN, 12050, 100.5)) === 'versatz', '2 h versetzt');
  ok(D.grund(t('a', T0, 12000, 100), t('b', T0 + 120 * MIN, 12200, 100)) === null, 'Länge 1,7 % daneben');
  ok(D.grund(t('a', T0, 12000, 100), t('b', T0 + 120 * MIN, 12000, 103)) === null, 'Dauer 3 min daneben');
  ok(D.grund(t('a', T0, 12000, 100), t('b', T0 + 181 * MIN, 12000, 100)) === null, 'über 3 h');
  // was nicht zählt: geplant, ausgeblendet, ohne Zeit, dieselbe Tour
  const a = t('a', T0, 10000, 180);
  for (const x of [{ status: 'planned' }, { hidden: true }, { timed: false }, { start: null }]) ok(D.grund(a, t('b', T0, 10000, 180, x)) === null, 'zählt nicht: ' + JSON.stringify(x));
  ok(D.grund(a, a) === null, 'dieselbe Tour');
  ok(D.grund(a, t('b', T0, 10000, 0, { end: null, dur: 0 })) === 'start', 'ohne Ende/Dauer: Startzeit genügt');
  // Paare: sortiert (neueste zuerst), jedes Paar einmal, gemerkte Paare fehlen, kein Paar über die Tage hinweg
  const liste = [t('k1', T0, 10000, 180, { src: 'komoot' }), t('z1', T0 + 2 * MIN, 10300, 178, { src: 'zepp', hrAvg: 120 }),
    t('k2', T0 + 86400000, 8000, 120), t('z2', T0 + 86400000 + 30 * MIN, 8100, 95), t('x', T0 + 3 * 86400000, 8000, 120), t('y', T0 + 9 * 86400000, 8000, 120),
    t('p', T0, 10000, 180, { status: 'planned' })];
  let p = D.paare(liste);
  ok(p.length === 2 && p[0].key === 'k2|z2' && p[0].grund === 'zeit' && p[1].key === 'k1|z1' && p[1].grund === 'start', 'zwei Paare: ' + JSON.stringify(p.map(x => [x.key, x.grund])));
  ok(D.paare(liste.slice().reverse()).map(x => x.key).join() === p.map(x => x.key).join(), 'Reihenfolge der Eingabe egal');
  ok(D.paare(liste, { ignore: ['k1|z1'] }).length === 1 && D.paare(liste, { ignore: new Set(['k1|z1', 'k2|z2']) }).length === 0, '„Keine Doppelten“ gemerkt');
  ok(D.key('z1', 'k1') === 'k1|z1', 'Schlüssel unabhängig von der Reihenfolge');
  ok(D.paare([]).length === 0 && D.paare(null).length === 0 && D.paare([a]).length === 0, 'leer');
  // drei Einträge derselben Tour: drei Paare (nach dem ersten Zusammenführen bleibt eines)
  ok(D.paare([t('a', T0, 10000, 180), t('b', T0 + MIN, 10000, 180), t('c', T0 + 2 * MIN, 10000, 180)]).length === 3, 'Dreifache');
  // Vorschlag, welche bleibt: mehr Daten gewinnen; bei Gleichstand die früher angelegte
  ok(p[1].keep.id === 'z1' && p[1].drop.id === 'k1' && p[1].wk === 3 && p[1].wd === 0, 'Puls gewinnt');
  p = D.paare(liste, { fotos: { k1: 4 }, hand: x => x.id === 'k1' });
  ok(p[1].keep.id === 'k1' && p[1].wk === 5, 'Fotos und Name von Hand (5) schlagen Puls (3)');
  ok(D.paare([t('n', T0, 10000, 180, { created: 2000 }), t('m', T0, 10000, 180, { created: 1000 })])[0].keep.id === 'm', 'Gleichstand: die ältere bleibt');
  ok(D.paare([t('n', T0, 10000, 180, { note: ' ' }), t('m', T0, 10000, 180, { note: 'Schön', created: 5000 })])[0].keep.id === 'm', 'Notiz zählt, Leerzeichen nicht');
  ok(D.wert(t('w', T0, 1, 1, { hrAvg: 100, note: 'x', pins: [{}], tags: ['a'], fav: true, plan: 'p', elevSrc: 'zepp' }), { fotos: 2, hand: true }) === 15, 'alle Punkte');
  ok(D.hat(t('w', T0, 1, 1, { hrAvg: 100, note: 'x', pins: [{}, {}], fav: true }), { fotos: 1, hand: true }).join() === 'Puls,1 Foto,Notiz,von Hand benannt,2 Pins,Lieblingstour', 'in Worten');      // 2.20.0: „Lieblingstour“ statt „Favorit“
  // Zusammenlegen: Spur und Zahlen von keep; Notiz, Pins, Schlagworte, Favorit, Name und Zuordnungen von drop
  const keep = t('z', T0, 10300, 178, { src: 'zepp', srcId: 'zepp:111', name: 'Wandern am Morgen · 14.08.26', note: 'Von der Uhr', hrAvg: 120, up: 600, pins: [{ id: 'p1', ts: 5, text: 'A' }], tags: ['Alpen'] });
  const drop = t('k', T0, 10000, 180, { src: 'komoot', srcId: 'komoot:777', name: 'Kramerspitz', nameKomoot: 'Kramerspitz', note: 'Schöne Runde', upKomoot: 640, downKomoot: 630, fav: true, plan: 'plan1',
    pins: [{ id: 'p1', ts: 5, text: 'A' }, { id: 'p2', ts: 3, text: 'B' }], tags: ['Alpen', 'Gipfel'], alias: ['strava:9'] });
  let m = D.zusammen(keep, drop, { handKeep: false, handDrop: true });
  ok(m.id === 'z' && m.srcId === 'zepp:111' && m.dist === 10300 && m.up === 600 && m.hrAvg === 120, 'Spur und Zahlen der bleibenden Tour');
  ok(m.name === 'Kramerspitz' && m.nameKomoot === 'Kramerspitz' && m.komootId === '777' && m.upKomoot === 640 && m.downKomoot === 630, 'Name und Komoot-Zuordnung');
  ok(m.note === 'Von der Uhr\n\nSchöne Runde' && m.fav === true && m.plan === 'plan1' && m.tags.join() === 'Alpen,Gipfel', 'Notiz, Favorit, Plan, Schlagworte');
  ok(m.pins.length === 2 && m.pins[0].id === 'p2' && m.pins[1].id === 'p1', 'Pins ohne Doppelte, nach Zeit');
  ok(m.alias.join() === 'komoot:777,strava:9', 'Kennungen der gelöschten Tour bleiben als alias');
  ok(keep.name === 'Wandern am Morgen · 14.08.26' && !keep.alias && keep.pins.length === 1, 'Eingaben bleiben unverändert');
  ok(D.zusammen(keep, drop, { handKeep: true, handDrop: true }).name === keep.name, 'eigener Name der bleibenden Tour hat Vorrang');
  ok(D.zusammen(Object.assign({}, keep, { note: 'Schöne Runde, wirklich' }), drop, {}).note === 'Schöne Runde, wirklich', 'gleiche Notiz nicht doppelt');
  ok(D.zusammen(Object.assign({}, keep, { note: '' }), drop, {}).note === 'Schöne Runde', 'leere Notiz wird ersetzt');
  // Meine Touren: Kennung und maßgebliche Zahlen wandern mit; eine eigene Zuordnung der bleibenden Tour bleibt
  m = D.zusammen(keep, t('m', T0, 10100, 180, { src: 'mt', srcId: 'mt:g1', upMt: 655, downMt: 650, distMt: 10100, zMt: 1, nameMt: 'Kramerspitz', starsMt: 4 }), {});
  ok(m.mtId === 'g1' && m.zMt === 1 && m.up === 655 && m.down === 650 && m.dist === 10100 && m.upSrc === 'mt' && m.starsMt === 4 && m.alias.join() === 'mt:g1', 'Meine-Touren-Werte an der bleibenden Tour');
  m = D.zusammen(Object.assign({}, keep, { mtId: 'eigen', upMt: 600, zMt: 1 }), t('m', T0, 10100, 180, { mtId: 'g1', upMt: 655, zMt: 1 }), {});
  ok(m.mtId === 'eigen' && m.upMt === 600 && m.up === 600, 'vorhandene Zuordnung bleibt');
  m = D.zusammen(t('k', T0, 10000, 180, { srcId: 'komoot:777' }), t('k2', T0, 10000, 180, { komootId: '888' }), {});
  ok(m.komootId === undefined, 'Komoot-Tour behält ihre eigene Nummer');
  // 2.23.0: Gruppen – drei Einträge derselben Tour sind eine Gruppe, kein Paar-Gewirr
  const g3 = [t('a', T0, 10000, 180, { created: 100 }), t('b', T0 + MIN, 10000, 180, { created: 200, hrAvg: 110 }), t('c', T0 + 2 * MIN, 10000, 180, { created: 300 }), t('e', T0 + 86400000, 8000, 60, { created: 50 }), t('f', T0 + 86400000 + MIN, 8050, 60, { created: 60 })];
  let gr = D.gruppen(g3);
  ok(gr.length === 2 && gr[0].members.length === 2 && gr[1].members.length === 3, 'eine Gruppe mit drei, ein Paar: ' + JSON.stringify(gr.map(x => x.id)));
  ok(gr[1].keep.id === 'b' && gr[1].drops.map(x => x.id).join() === 'a,c' && gr[1].id === 'a|b|c' && gr[1].keys.length === 3 && gr[1].key === 'a|b', 'Vorschlag: mit Puls; Rest nach Start; Kennung; drei Paar-Schlüssel');
  ok(gr[0].keep.id === 'e' && gr[0].drops[0].id === 'f' && gr[0].key === 'e|f' && gr[0].members.length === 2, 'Gruppe aus zwei = Paar (gleicher Schlüssel)');
  ok(D.paare(g3).filter(x => x.key === gr[0].key).length === 1 && gr[0].keep.id === D.paare(g3).find(x => x.key === gr[0].key).keep.id, 'gleicher Vorschlag wie bei Paaren');
  // Kette: a~b, b~c, aber a~c nicht – eine Gruppe, alle Paare bleiben auffindbar
  const kette = [t('a', T0, 10000, 30), t('b', T0 + 4 * MIN, 10000, 30), t('c', T0 + 8 * MIN, 10000, 30)];
  ok(D.grund(kette[0], kette[2]) === 'zeit' || D.gruppen(kette).length === 1, 'Kette bleibt eine Gruppe');
  ok(D.gruppen(g3, { ignore: ['a|b', 'a|c', 'b|c'] }).length === 1 && D.gruppen(g3, { ignore: gr[1].keys.concat(gr[0].keys) }).length === 0, '„Keine Doppelten“ für alle Paare der Gruppe');
  ok(D.gruppen([]).length === 0 && D.gruppen(null).length === 0, 'leer');
  // Neu und „Später“: nur Gruppen mit mindestens einer neuen Tour; verworfene Gruppen kommen nicht wieder, wohl aber eine erweiterte
  ok(D.mitNeuen(gr, 250).length === 1 && D.mitNeuen(gr, 250)[0].id === 'a|b|c' && D.mitNeuen(gr, 1e6).length === 0 && D.mitNeuen(gr, 0).length === 2, 'nur mit neuer Tour (created nach der Basis)');
  ok(D.offen(gr, ['a|b|c']).length === 1 && D.offen(gr, ['a|b|c'])[0].id === 'e|f' && D.offen(gr, null).length === 2, '„Später“ gilt je Gruppe');
  ok(D.offen(D.gruppen(g3.concat(t('d', T0 + 3 * MIN, 10000, 180))), ['a|b|c']).some(x => x.members.length === 4), 'kommt eine Tour dazu, ist es eine neue Gruppe');
  // Zählung: Zahl und Wort mit geschütztem Leerzeichen, eine Gruppe = eine mögliche doppelte Tour
  ok(D.text(1) === '1\u00a0mögliche doppelte Tour' && D.text(3) === '3\u00a0mögliche doppelte Touren', 'Text Ein-/Mehrzahl');
  const sd = D.stand(gr);
  ok(sd.n === 2 && sd.gross === 1 && sd.text === '2\u00a0mögliche doppelte Touren' && sd.extra === 'davon 1\u00a0mit drei oder mehr Einträgen', 'Stand: ' + JSON.stringify(sd));
  ok(D.stand([]).text === 'Keine doppelten Touren' && D.stand([]).n === 0 && D.stand(null).extra === '', 'Stand ohne Doppelte');
})();

/* ---------- 2.2.0: Wintersportarten, Bewertung, Alles abgleichen ---------- */
(() => {
  const AB = require(W + 'calc-abgleich.js'), D = require(W + 'calc-doppelt.js'), H = 3600000;
  // Skigruppe: die drei neuen Arten plus „Ski (allgemein)“; Schneeschuh gehört zu Wandern (nicht mehr zu Ski)
  ok(PH.SPORT_GRP.ski.slice().sort().join() === 'nordic,ski,skialpin,skitour,snowboard', 'Gruppe Ski (2.19.0: mit Snowboard)');
  ok(PH.gleicheGruppe('skitour', 'skialpin') && PH.gleicheGruppe('nordic', 'ski') && !PH.gleicheGruppe('skitour', 'hike') && PH.gleicheGruppe('hike', 'mountaineering'), 'gleiche Gruppe: Ski unter sich, Wandern unter sich');
  ok(PH.TEMPO.skitour === 5 && PH.AUFSTIEG.skitour === 400 && PH.TEMPO.ski === 5 && PH.AUFSTIEG.ski === 400, 'Skitour und „Ski (allgemein)“ wie bisher');
  close(PH.schaetzDauer('nordic', 18, 300), 18 / 9 + 300 / 600, 'Langlauf'); close(PH.schaetzDauer('skialpin', 36, 1500), 36 / 18 + 1500 / 3000, 'Ski alpin mit Liften');
  close(PH.schaetzDauer('skitour', 10, 800), 10 / 5 + 800 / 400, 'Skitour'); close(PH.schaetzDauer('hike', 9, 500), 9 / 4.5 + 1, 'Wandern unverändert'); close(PH.schaetzDauer('unbekannt', 10, 900), 10 / 5 + 1, 'Rückfall');
  // Ziele: „grp:ski“ zählt alle Skiarten, ein altes Ziel „ski“ ebenfalls, Schneeschuh (jetzt Wandern) nicht
  for (const sp of ['skialpin', 'skitour', 'nordic', 'ski']) ok(Z.sportPasst({ sport: 'grp:ski' }, sp) && Z.sportPasst({ sport: 'ski' }, sp), 'Ziel Ski zählt ' + sp);
  ok(!Z.sportPasst({ sport: 'grp:ski' }, 'hike') && !Z.sportPasst({ sport: 'ski' }, 'hike') && Z.sportPasst({ sport: 'skitour' }, 'skitour') && !Z.sportPasst({ sport: 'skitour' }, 'nordic'), 'Ziel einzelne Art / nicht Wandern');
  const jetzt = day(2026, 11, 20, 12), zt = [tour('skitour', day(2026, 2, 1), 9000, 14000, 900), tour('nordic', day(2026, 2, 8), 15000, 5000, 100), tour('hike', day(2026, 2, 9), 8000, 9000, 300)];
  close(Z.stand({ id: 'x', period: 'year', year: 2026, metric: 'km', target: 100, sport: 'grp:ski' }, zt, new Date(jetzt)).ist, 24, 'Jahresziel Ski: 9 + 15 km');
  close(Z.stand({ id: 'x', period: 'year', year: 2026, metric: 'km', target: 100, sport: 'ski' }, zt, new Date(jetzt)).ist, 24, 'altes Ziel „Ski“ zählt alle Skiarten');

  // Bewertung: eigene Sterne gehen vor, übernommene gelten, solange nicht von Hand geändert
  ok(AB.sterne({}) === 0 && AB.sterne(null) === 0 && AB.sterne({ starsMt: 4 }) === 4 && AB.sterne({ stars: 3, starsMt: 4 }) === 3 && AB.sterne({ stars: 2, starsMan: 1, starsMt: 5 }) === 2, 'Sterne lesen');
  ok(AB.sterne({ starsMan: 1, starsMt: 5 }) === 0 && AB.sterne({ stars: 9 }) === 5 && AB.sterne({ stars: 0, starsMt: 0 }) === 0, 'von Hand entfernt = keine; zu groß = 5; 0 = keine');
  let e = {};
  ok(AB.sterneUebernehmen(e, 4) === true && e.stars === 4 && e.starsMt === 4 && !e.starsMan, 'Server-Sterne übernehmen');
  ok(AB.sterneUebernehmen(e, 4) === false, 'unverändert: keine Änderung');
  ok(AB.sterneUebernehmen(e, 2) === true && e.stars === 2 && e.starsMt === 2, 'Server ändert: zieht nach');
  ok(AB.sterneUebernehmen(e, null) === true && e.stars === undefined && e.starsMt === undefined, 'Server nimmt die Bewertung weg: weg');
  AB.sterneUebernehmen(e, 5); ok(AB.sterneSetzen(e, 3) === 3 && e.stars === 3 && e.starsMan === 1 && e.starsMt === 5, 'von Hand: 3 (Merker gesetzt, Wert des Servers bleibt als Angabe)');
  ok(AB.sterneUebernehmen(e, 1) === true && e.stars === 3 && e.starsMt === 1, 'Abgleich überschreibt die Handbewertung nie');
  ok(AB.sterneSetzen(e, 3) === 0 && e.stars === undefined && e.starsMan === 1 && AB.sterne(e) === 0, 'derselbe Stern nochmal: Bewertung entfernt (bleibt „von Hand“)');
  ok(AB.sterneUebernehmen(e, 4) === true && e.stars === undefined && AB.sterne(e) === 0, 'nach dem Entfernen von Hand holt der Abgleich sie nicht zurück');
  const e2 = {}; ok(AB.sterneSetzen(e2, 7) === 5 && AB.sterneSetzen(e2, -1) === 0 && AB.sterneSetzen(e2, 'x') === 0 && AB.sterneSetzen(e2, 2.6) === 3, 'Eingaben begrenzt');
  // Zusammenführen: von Hand gesetzte Bewertung gilt; sonst die vorhandene
  const tz = (id, x) => Object.assign({ id, start: day(2026, 8, 14, 9), end: day(2026, 8, 14, 12), dur: 10800, dist: 10000, status: 'done', timed: true, created: 1000, name: id }, x);
  ok(D.zusammen(tz('k', {}), tz('d', { stars: 4, starsMan: 1 }), {}).stars === 4 && D.zusammen(tz('k', {}), tz('d', { stars: 4, starsMan: 1 }), {}).starsMan === 1, 'Bewertung von Hand der anderen Tour kommt mit');
  ok(D.zusammen(tz('k', { stars: 2, starsMan: 1 }), tz('d', { stars: 5, starsMan: 1 }), {}).stars === 2, 'bleibende Tour mit Handbewertung behält sie');
  ok(D.zusammen(tz('k', { stars: 2 }), tz('d', { stars: 5, starsMan: 1 }), {}).stars === 5, 'Handbewertung der anderen schlägt eine übernommene');
  ok(D.zusammen(tz('k', {}), tz('d', { starsMt: 3, stars: 3 }), {}).stars === 3 && !D.zusammen(tz('k', {}), tz('d', { starsMt: 3, stars: 3 }), {}).starsMan, 'übernommene Bewertung der anderen, wenn die bleibende keine hat');
  ok(D.zusammen(tz('k', { stars: 4 }), tz('d', { stars: 1 }), {}).stars === 4 && AB.sterne(D.zusammen(tz('k', {}), tz('d', {}), {})) === 0, 'sonst bleibt es bei der bleibenden / keiner');
  // Ski zählen (Migration): nur unbestimmte „Ski (allgemein)“-Touren ohne Handwahl, keine geplanten
  ok(AB.skiOffen([{ sport: 'ski' }, { sport: 'ski', sportMan: 1 }, { sport: 'ski', status: 'planned' }, { sport: 'skitour' }, { sport: 'hike' }, null]) === 1 && AB.skiOffen(null) === 0, 'Ski offen');

  // Alles abgleichen: Reihenfolge, Anzeige, wann automatisch
  ok(AB.REIHENFOLGE.join() === 'zepp,komoot,mt' && AB.NAMEN.mt === 'Meine Touren', 'Reihenfolge Zepp → Komoot → Meine Touren');
  const nowT = day(2026, 11, 20, 12);
  ok(AB.wann(day(2026, 11, 20, 8) + 12 * 60000, nowT) === 'heute 08:12' && AB.wann(day(2026, 11, 19, 12), nowT) === 'gestern 12:00' && AB.wann(day(2026, 11, 3, 7), nowT) === '03.11. 07:00' && AB.wann(day(2025, 12, 24, 18), nowT) === '24.12.2025 18:00' && AB.wann(0, nowT) === '', 'Zeitangabe');
  ok(AB.wann(new Date(2026, 10, 20, 0, 5).getTime(), new Date(2026, 10, 20, 23, 0).getTime()) === 'heute 00:05' && AB.wann(new Date(2026, 10, 19, 23, 59).getTime(), new Date(2026, 10, 20, 0, 1).getTime()) === 'gestern 23:59', 'um Mitternacht');
  ok(AB.zeile({ t: day(2026, 11, 20, 8) + 12 * 60000, neu: 2, fehler: 0 }, nowT) === 'Zuletzt geholt: heute 08:12 · 2 neue Touren', 'Zeile 2 neue');
  ok(AB.zeile({ t: day(2026, 11, 20, 8), neu: 1 }, nowT) === 'Zuletzt geholt: heute 08:00 · 1 neue Tour' && AB.zeile({ t: day(2026, 11, 20, 8), neu: 0 }, nowT) === 'Zuletzt geholt: heute 08:00 · nichts Neues', 'Zeile 1 / 0');
  ok(AB.zeile({ t: day(2026, 11, 20, 8), neu: 3, fehler: 1 }, nowT).endsWith('· 3 neue Touren · 1 Quelle mit Fehler') && AB.zeile({ t: day(2026, 11, 20, 8), neu: 0, fehler: 2 }, nowT).endsWith('2 Quellen mit Fehler') && AB.zeile(null) === '' && AB.zeile({}) === '', 'Zeile mit Fehlern / leer');
  ok(AB.neue([{ res: { added: 2 } }, { err: new Error('x') }, { res: { added: 1 } }, { skipped: true }, null]) === 3 && AB.neue(null) === 0, 'neue Touren zählen');
  const er = x => Object.assign(new Error('x'), x);
  ok(/Meine Touren neu anmelden/.test(AB.fehlerText('mt', er({ relogin: true }))) && /Mehr → Touren importieren → Meine Touren/.test(AB.fehlerText('mt', er({ relogin: true }))), 'Anmeldung abgelaufen: Meine Touren, mit Ort');
  ok(/Komoot neu anmelden/.test(AB.fehlerText('komoot', new Error('Tourenliste: HTTP 401'))) && /Zepp neu anmelden/.test(AB.fehlerText('zepp', new Error('Zepp-Anfrage nicht möglich (403). Zugang abgelaufen? Bitte neu anmelden.'))), 'Anmeldung abgelaufen: Komoot, Zepp');
  ok(AB.fehlerText('mt', new Error('Meine Touren ist unter https://x nicht erreichbar. Bitte Adresse und Verbindung prüfen (WLAN, Tailscale).')).startsWith('Meine Touren ist unter') && AB.fehlerText('komoot', new Error('Tourenliste: HTTP 500')) === 'Tourenliste: HTTP 500' && AB.fehlerText('zepp', null) === 'Unbekannter Fehler', 'andere Fehler im Wortlaut');
  const desc = r => (r.added ? r.added + ' neu' : 'Nichts gefunden');
  ok(AB.quellZeile({ id: 'zepp', res: { added: 2 } }, desc) === '2 neu' && AB.quellZeile({ id: 'zepp', res: {} }, desc) === 'Nichts Neues' && AB.quellZeile({ id: 'mt', skipped: true }, desc) === 'Nicht ausgeführt (abgebrochen)' && /Komoot neu anmelden/.test(AB.quellZeile({ id: 'komoot', err: new Error('HTTP 401') }, desc)), 'Zeile je Quelle');
  const f = o => AB.faellig(Object.assign({ an: true, quellen: 2, live: false, last: nowT - 25 * H, lastTry: nowT - 25 * H, now: nowT }, o));
  ok(f({}) === true && f({ last: undefined, lastTry: undefined }) === true, 'fällig nach 25 h / noch nie');
  ok(f({ an: false }) === false && f({ quellen: 0 }) === false && f({ live: true }) === false, 'aus, keine Quelle, Aufzeichnung läuft: nie');
  ok(f({ last: nowT - 23 * H, lastTry: nowT - 23 * H }) === false && f({ last: nowT - 24 * H, lastTry: nowT - 24 * H }) === true && f({ last: nowT - 24 * H + 1000, lastTry: nowT - 24 * H }) === false, 'höchstens einmal je 24 h (Grenze)');
  ok(f({ lastTry: nowT - 30 * 60000 }) === false && f({ lastTry: nowT - 61 * 60000 }) === true, 'nach Fehlversuch frühestens nach einer Stunde');
  ok(f({ last: nowT + 5 * H, lastTry: nowT + 5 * H }) === true, 'Uhr zurückgestellt: nicht für immer gesperrt');
  ok(AB.faellig(null) === false && AB.faellig({}) === false, 'ohne Angaben nicht fällig');
})();


/* ---------- 2.3.0 Jahresrückblick (calc-jahr.js) ---------- */
(() => {
  const J = require(W + 'calc-jahr.js'), AB = require(W + 'calc-abgleich.js');
  const T = (id, sport, start, dist, up, o) => Object.assign({ id, name: id, sport, start, dist, up, dur: dist / 1.2, moving: dist / 1.5, maxAlt: 1000 + (up || 0), status: 'done', timed: true }, o);
  const eq = (a, b, m) => { n++; A.deepStrictEqual(a, b, m); };

  // Leeres Jahr, ohne Daten, nur geplante/ausgeblendete Touren: nichts Erfundenes
  const leer = J.berechne([], 2026, new Date(2026, 10, 20));
  ok(leer.leer && leer.n === 0 && leer.hoehepunkte === null && leer.vorjahr === null && leer.sportarten.length === 0 && leer.monate.length === 12 && leer.monate.every(m => m.n === 0), 'Jahr ohne Touren');
  ok(J.berechne(null, 2026).leer && J.berechne(undefined, 2026).leer, 'ohne Liste: leer, kein Absturz');
  ok(J.berechne([T('p', 'hike', day(2026, 5, 1), 5000, 100, { status: 'planned' }), T('h', 'hike', day(2026, 5, 2), 5000, 100, { hidden: true })], 2026).leer, 'geplant und ausgeblendet zählen nicht');
  ok(!J.zaehlt(null) && !J.zaehlt(T('x', 'hike', undefined, 1, 1)) && !J.zaehlt(T('x', 'hike', NaN, 1, 1)) && !J.zaehlt(T('x', 'hike', day(2026, 1, 1), 1, 1, { status: 'planned' })) && J.zaehlt(T('x', 'hike', day(2026, 1, 1), 1, 1)), 'zaehlt');
  ok(J.zaehlt(T('u', 'hike', day(2026, 1, 1), 1, 1, { timed: false })), 'Touren ohne Uhrzeit zählen mit (wie in der Statistik)');

  // Kennzahlen: Zeit = Summe „in Bewegung“, ersatzweise Summe der Dauer (wie die Statistik); aktive Tage = verschiedene Kalendertage
  const A1 = [T('a', 'hike', day(2026, 3, 7, 8), 10000, 500), T('b', 'hike', day(2026, 3, 7, 15), 5000, 200), T('c', 'run', day(2026, 3, 9, 7), 8000, 50)];
  const k = J.kennzahlen(A1);
  ok(k.n === 3 && k.dist === 23000 && k.up === 750 && k.tage === 2 && Math.abs(k.zeit - 23000 / 1.5) < 1e-6, 'Kennzahlen');
  ok(Math.abs(J.kennzahlen(A1.map(t => Object.assign({}, t, { moving: 0 }))).zeit - 23000 / 1.2) < 1e-6, 'Zeit: ohne „in Bewegung“ die Dauer');
  ok(Math.abs(J.kennzahlen(A1.map((t, i) => i ? Object.assign({}, t, { moving: 0 }) : t)).zeit - 10000 / 1.5) < 1e-6, 'Zeit: wie die Statistik die Summe der Bewegungszeit, wenn es sie gibt (nicht je Tour gemischt)');
  eq(J.kennzahlen([]), { n: 0, dist: 0, up: 0, zeit: 0, tage: 0 }, 'Kennzahlen leer');
  ok(J.kennzahlen([T('n', 'hike', day(2026, 1, 1), undefined, undefined, { dur: undefined, moving: undefined })]).dist === 0, 'fehlende Werte zählen 0');

  // Jahreswechsel nach Startzeit (Ortszeit): 31.12. 23:30 gehört zum alten, 01.01. 00:30 zum neuen Jahr; 31.12.23:59:59.999 / 1.1. 00:00:00
  const sylv = new Date(2025, 11, 31, 23, 30).getTime(), neujahr = new Date(2026, 0, 1, 0, 30).getTime();
  const W2 = [T('s', 'hike', sylv, 12000, 300), T('j', 'hike', neujahr, 8000, 100), T('e', 'hike', new Date(2025, 11, 31, 23, 59, 59, 999).getTime(), 1000, 0), T('f', 'hike', new Date(2026, 0, 1, 0, 0, 0, 0).getTime(), 2000, 0)];
  ok(J.berechne(W2, 2025, new Date(2026, 5, 1)).n === 2 && J.berechne(W2, 2026, new Date(2026, 5, 1)).n === 2 && J.berechne(W2, 2025, new Date(2026, 5, 1)).ids.join() === 's,e', 'Jahreswechsel nach Startzeit');
  ok(J.jahre(W2).join() === '2026,2025' && J.jahre([]).length === 0 && J.jahre(null).length === 0, 'Jahre, neueste zuerst');
  // Zeitzone: dieselbe Tour (UTC 31.12.2025 23:30) liegt in Madrid schon im neuen, in Los Angeles noch im alten Jahr – wie die App sonst Tage bestimmt (Ortszeit des Geräts)
  const utc = Date.UTC(2025, 11, 31, 23, 30), tz0 = process.env.TZ;
  const inJahr = tz => { process.env.TZ = tz; try { return [J.berechne([T('z', 'hike', utc, 5000, 10)], 2025, new Date(2026, 5, 1)).n, J.berechne([T('z', 'hike', utc, 5000, 10)], 2026, new Date(2026, 5, 1)).n]; } finally { process.env.TZ = tz0; } };
  eq(inJahr('Europe/Madrid'), [0, 1], 'Europe/Madrid: 00:30 am 1. Januar');
  eq(inJahr('America/Los_Angeles'), [1, 0], 'Los Angeles: noch der 31. Dezember');
  eq(inJahr('Europe/Berlin'), [0, 1], 'Berlin wie Madrid');
  process.env.TZ = 'Europe/Madrid';
  { const k2 = J.kennzahlen([T('m1', 'hike', Date.UTC(2026, 5, 10, 21, 30), 1, 1), T('m2', 'hike', Date.UTC(2026, 5, 10, 22, 30), 1, 1)]); ok(k2.tage === 2, 'Madrid: 23:30 und 00:30 Ortszeit sind zwei Tage (UTC: ein Tag)'); }
  process.env.TZ = tz0;
  ok(process.env.TZ === 'Europe/Berlin', 'Zeitzone zurückgestellt');

  // Vorjahr: nur wenn das Vorjahr Touren hat; im laufenden Jahr bis zum gleichen Kalendertag, sonst volles Jahr
  const V = [T('v1', 'hike', day(2025, 3, 1), 20000, 400), T('v2', 'hike', day(2025, 11, 25), 30000, 900), T('c1', 'hike', day(2026, 3, 1), 25000, 500), T('c2', 'hike', day(2026, 6, 1), 15000, 100)];
  const lauf = J.berechne(V, 2026, new Date(2026, 10, 20, 9));
  ok(lauf.vorjahr && lauf.vorjahr.bisHeute && lauf.vorjahr.year === 2025 && lauf.vorjahr.kennzahlen.n === 1 && lauf.vorjahr.diff.n === 1 && lauf.vorjahr.diff.dist === 40000 - 20000 && lauf.vorjahr.diff.up === 600 - 400, 'laufendes Jahr: Vorjahr bis zum 20.11. (die Tour vom 25.11. fehlt noch)');
  const fertig = J.berechne(V, 2025, new Date(2026, 10, 20, 9));
  ok(fertig.vorjahr === null, 'Vorjahr ohne Touren: kein Vergleich');
  const voll = J.berechne(V.concat([T('v0', 'hike', day(2024, 5, 5), 10000, 0)]), 2025, new Date(2026, 10, 20));
  ok(voll.vorjahr && !voll.vorjahr.bisHeute && voll.vorjahr.diff.n === 1 && voll.vorjahr.diff.dist === 50000 - 10000, 'abgeschlossenes Jahr: ganzes Jahr gegen ganzes Jahr');
  ok(J.berechne([T('a', 'hike', day(2025, 2, 28), 1000, 0), T('b', 'hike', day(2026, 1, 5), 1000, 0)], 2026, new Date(2026, 1, 28, 12)).vorjahr.kennzahlen.n === 1, 'Vorjahr bis 28.02.');
  ok(J.berechne([T('a', 'hike', day(2024, 2, 10), 1000, 0), T('a2', 'hike', day(2024, 2, 29), 1000, 0), T('b', 'hike', day(2024, 3, 1), 1000, 0), T('c', 'hike', day(2025, 1, 5), 1000, 0)], 2025, new Date(2025, 1, 28, 12)).vorjahr.kennzahlen.n === 1, 'Vorjahr (Schaltjahr) bis 28.02.: der 29.02. und spätere fehlen noch');
  ok(J.berechne([T('a', 'hike', day(2023, 2, 28), 1000, 0), T('c', 'hike', day(2024, 1, 5), 1000, 0)], 2024, new Date(2024, 1, 29, 12)).vorjahr.kennzahlen.n === 1, 'Stichtag 29.02.: Vorjahr bis 28.02.');
  ok(J.berechne([T('a', 'hike', day(2025, 3, 1), 1000, 0), T('c', 'hike', day(2026, 1, 5), 1000, 0)], 2026, new Date(2026, 1, 1, 12)).vorjahr === null, 'Vorjahr ohne Touren bis zum Stichtag: kein Vergleich');
  ok(J.berechne([T('a', 'hike', day(2025, 12, 1), 1000, 0), T('c', 'hike', day(2026, 1, 5), 1000, 0)], 2026, new Date(2026, 0, 10)).vorjahr === null, 'Vorjahr hat erst später im Jahr Touren: kein Vergleich im Januar');

  // Sportarten (2.19.0): ohne eigene Gruppen steht jede Sportart für sich; mit den drei Vorschlägen (Wandern+Bergsteigen+Schneeschuh, Rad, Ski) wie die festen Gruppen bis 2.18
  const S = [T('w1', 'hike', day(2026, 1, 10), 10000, 300, { tags: ['Schneeschuh'] }), T('w2', 'walk', day(2026, 1, 11), 2000, 10), T('w3', 'mountaineering', day(2026, 1, 12), 6000, 900),
    T('r1', 'mtb', day(2026, 5, 1), 40000, 800), T('r2', 'ebike', day(2026, 5, 2), 20000, 200), T('l1', 'run', day(2026, 6, 1), 10000, 50),
    T('s1', 'skitour', day(2026, 2, 1), 9000, 1200), T('s2', 'nordic', day(2026, 2, 2), 3000, 20), T('s3', 'ski', day(2026, 2, 3), 1000, 0), T('o1', 'other', day(2026, 7, 1), 1000, 0), T('o2', 'unbekannt', day(2026, 7, 2), 1000, 0)];
  const sp0 = J.nachSportart(S);
  eq(sp0.map(g => [g.key, g.label, g.n]), [['mtb', 'Mountainbike', 1], ['ebike', 'E-Bike', 1], ['hike', 'Wandern', 1], ['run', 'Laufen', 1], ['skitour', 'Skitour', 1], ['mountaineering', 'Bergsteigen', 1],
    ['nordic', 'Langlauf', 1], ['sonst', 'Sonstiges', 2], ['walk', 'Spazieren / Gehen', 1], ['ski', 'Ski (allgemein)', 1]], 'ohne Gruppen: jede Sportart einzeln, nach Strecke');
  const SGm = require(W + 'calc-statgruppen.js'), vor = SGm.vorschlaege([]);
  const sp = J.nachSportart(S.concat([T('w4', 'snowshoe', day(2026, 1, 13), 0, 0, { tags: ['Schneeschuh'] })]), vor);
  eq(sp.map(g => [g.key, g.n]), [['sgrp:rad', 2], ['sgrp:berg', 3], ['sgrp:ski', 3], ['run', 1], ['sonst', 2], ['walk', 1]], 'mit den Vorschlägen: zusammengefasst nach Strecke');
  ok(sp.find(g => g.key === 'sgrp:berg').dist === 16000 && sp.find(g => g.key === 'sgrp:berg').up === 1200 && Math.abs(sp.reduce((a, g) => a + g.anteil, 0) - 1) < 1e-9, 'Gruppe enthält Wandern, Bergsteigen, Schneeschuh; Anteile ergeben 1');
  ok(J.nachSportart([]).length === 0, 'keine Touren: keine Gruppen');
  ok(J.nachSportart([T('z', 'hike', day(2026, 1, 1), 0, 0), T('y', 'run', day(2026, 1, 2), 0, 0)]).every(g => g.anteil === 0.5), 'ohne Strecke teilt die Zahl der Touren');

  // Monate und aktivster Monat
  const M = J.nachMonat(S.concat([T('x', 'hike', day(2026, 5, 20), 1000, 0)]));
  ok(M.length === 12 && M[4].n === 3 && M[4].dist === 61000 && M[0].name === 'Januar' && M[11].n === 0, 'Monate');
  ok(J.aktivsterMonat(M).m === 4 && J.aktivsterMonat(J.nachMonat([])) === null, 'aktivster Monat nach Strecke');
  ok(J.aktivsterMonat(J.nachMonat([T('a', 'hike', day(2026, 3, 1), 0, 0), T('b', 'hike', day(2026, 8, 1), 0, 0), T('c', 'hike', day(2026, 8, 2), 0, 0)])).m === 7, 'Gleichstand bei der Strecke: mehr Touren');

  // Höhepunkte (Bestwerte wiederverwendet), Serie, schönste Tour
  const hp = J.berechne(S, 2026, new Date(2027, 0, 5)).hoehepunkte;
  ok(hp.laengste.id === 'r1' && hp.aufstieg.id === 's1' && hp.hoechster.id === 's1' && hp.monat.m === 4, 'Höhepunkte');
  eq(J.berechne(S, 2026, new Date(2027, 0, 5)).hoehepunkte.laengste, Z.bestwerte(S, 1).strecke[0], 'längste Tour = Bestwerte');
  ok(J.berechne([T('a', 'hike', day(2026, 1, 1), 0, 0, { maxAlt: null })], 2026).hoehepunkte.hoechster === null && J.berechne([T('a', 'hike', day(2026, 1, 1), 0, 0)], 2026).hoehepunkte.laengste === null, 'ohne Werte keine Höhepunkte');
  ok(hp.schoenste === null, 'nichts bewertet: keine schönste Tour');
  const R = [T('a', 'hike', day(2026, 4, 1), 1000, 0, { stars: 4, starsMan: 1 }), T('b', 'hike', day(2026, 4, 2), 5000, 0, { starsMt: 5 }), T('c', 'hike', day(2026, 4, 3), 9000, 0, { starsMt: 5 }), T('d', 'hike', day(2026, 4, 4), 99000, 0)];
  const sc = J.schoenste(R);
  ok(sc.tour.id === 'c' && sc.sterne === 5 && sc.gleiche === 2, 'schönste: 5 Sterne (aus Meine Touren), bei Gleichstand die längere');
  ok(J.schoenste([T('a', 'hike', day(2026, 4, 1), 1, 0, { stars: 5, starsMan: 1 }), T('b', 'hike', day(2026, 4, 1), 1, 0, { starsMt: 3, stars: 0, starsMan: 1 })]).tour.id === 'a' && AB.sterne(R[0]) === 4, 'von Hand gesetzte Sterne gelten');
  ok(J.schoenste([T('a', 'hike', day(2026, 4, 1), 1, 0, { stars: 0 })]) === null && J.schoenste([]) === null, 'Bewertung 0 zählt nicht');
  // Serie: Wochen (Mo–So) in Folge, nur Touren des Jahres; über die Jahresgrenze gezählt jede Woche für sich
  const wk = (y, m, d) => T('w' + y + m + d, 'hike', day(y, m, d), 1000, 0);
  const serie = (ts, y) => J.berechne(ts, y, new Date(y + 1, 5, 1)).hoehepunkte.serieWochen;
  ok(serie([wk(2026, 1, 5), wk(2026, 1, 12), wk(2026, 1, 20), wk(2026, 2, 16)], 2026) === 3 && serie([wk(2026, 3, 2)], 2026) === 1, 'Serie: drei Wochen in Folge, dann Lücke');
  ok(serie([wk(2026, 1, 5), wk(2026, 1, 7), wk(2026, 1, 11)], 2026) === 1, 'mehrere Touren in einer Woche (Mo–So) zählen einmal');
  ok(serie([wk(2025, 12, 15), wk(2025, 12, 22), wk(2025, 12, 29), wk(2026, 1, 5), wk(2026, 1, 12)], 2026) === 2 && serie([wk(2025, 12, 15), wk(2025, 12, 22), wk(2025, 12, 29), wk(2026, 1, 5), wk(2026, 1, 12)], 2025) === 3, 'Serie über die Jahresgrenze: jedes Jahr zählt nur seine eigenen Touren (29.12. liegt in der Woche bis 4.1.)');
  ok(serie([wk(2025, 12, 30), wk(2026, 1, 2)], 2026) === 1 && serie([wk(2025, 12, 30), wk(2026, 1, 2)], 2025) === 1, 'dieselbe Kalenderwoche über Silvester: in beiden Jahren eine Woche');
  ok(serie([wk(2026, 12, 21), wk(2026, 12, 28)], 2026) === 2 && serie([wk(2026, 12, 21), wk(2026, 12, 28), wk(2027, 1, 4)], 2026) === 2, 'Serie bis zum Jahresende');
  eq(J.berechne(S, 2026, new Date(2027, 0, 5)).hoehepunkte.serieWochen, Z.serie(S, new Date(2026, 11, 31)).rekord, 'Serie = vorhandene Wochen-Serie (Rekord)');

  // Regionen: nur bekannte, nichts erfunden
  const rg = J.regionen([T('a', 'hike', 1, 3000, 0), T('b', 'hike', 2, 5000, 0), T('c', 'hike', 3, 1000, 0), T('d', 'hike', 4, 1000, 0)], t => ({ a: 'Tirol', b: 'Tirol', c: 'Südtirol' })[t.id] || '');
  eq(rg, [{ name: 'Tirol', n: 2, dist: 8000 }, { name: 'Südtirol', n: 1, dist: 1000 }], 'Regionen: Tour d ohne Ort fehlt');
  ok(J.regionen([T('a', 'hike', 1, 1, 0)], () => '').length === 0 && J.regionen([T('a', 'hike', 1, 1, 0)], null).length === 0 && J.regionen([], t => 'x').length === 0, 'ohne Ortsangaben: leer');
  ok(J.regionen(Array.from({ length: 9 }, (_, i) => T('t' + i, 'hike', i, 1, 0)), t => 'R' + t.id).length === 5 && J.regionen(Array.from({ length: 9 }, (_, i) => T('t' + i, 'hike', i, 1, 0)), t => 'R' + t.id, 3).length === 3, 'höchstens fünf (oder die gewünschte Zahl)');

  // Jahr wählen und Startseiten-Eintrag
  const jj = [T('a', 'hike', day(2025, 6, 1), 1, 0), T('b', 'hike', day(2026, 1, 20), 1, 0)];
  ok(J.vorgabe(jj, new Date(2026, 10, 20)) === 2026 && J.vorgabe(jj, new Date(2026, 0, 31, 23, 59)) === 2025 && J.vorgabe(jj, new Date(2026, 1, 1)) === 2026, 'Vorgabe: im Januar das Vorjahr, ab 1. Februar das laufende');
  ok(J.vorgabe([T('b', 'hike', day(2026, 1, 20), 1, 0)], new Date(2026, 0, 31)) === 2026 && J.vorgabe([], new Date(2026, 0, 3)) === 2026, 'Januar ohne Touren im Vorjahr: das laufende Jahr');
  ok(J.waehle('2024', jj, new Date(2026, 10, 20)) === 2024 && J.waehle('abc', jj, new Date(2026, 10, 20)) === 2026 && J.waehle(undefined, jj, new Date(2026, 10, 20)) === 2026 && J.waehle('99999', jj, new Date(2026, 10, 20)) === 2026 && J.waehle('1850', jj, new Date(2026, 10, 20)) === 2026 && J.waehle('2025 ', jj, new Date(2026, 0, 5)) === 2025 && J.waehle('2025-1', jj, new Date(2026, 0, 5)) === 2025, 'Jahr aus der Adresse');
  eq(J.vorschlag(jj, new Date(2026, 10, 20)), { year: 2026, n: 1, hervor: false }, 'Nov: ruhig');
  eq(J.vorschlag(jj, new Date(2026, 11, 2)), { year: 2026, n: 1, hervor: true }, 'Dez: hervorgehoben');
  eq(J.vorschlag(jj, new Date(2026, 0, 15)), { year: 2025, n: 1, hervor: true }, 'Jan: Vorjahr, hervorgehoben');
  eq(J.vorschlag([T('a', 'hike', day(2025, 6, 1), 1, 0)], new Date(2026, 11, 2)), { year: 2026, n: 0, hervor: false }, 'Dez ohne Touren im Jahr: nicht hervorgehoben');
  eq(J.vorschlag([], new Date(2026, 11, 2)), { year: 2026, n: 0, hervor: false }, 'ohne Touren');

  // Gleiche Zahlen wie die Jahresstatistik: v-stats.js filtert mit Jahr.zaehlt und rechnet mit Jahr.kennzahlen (Quelltext geprüft); hier die Zahlen gegen eine unabhängige Nachrechnung nach dem alten Text der Statistik
  const fs = require('fs'), stats = fs.readFileSync(W + 'v-stats.js', 'utf8');
  ok(/filter\(Jahr\.zaehlt\)/.test(stats) && /Jahr\.kennzahlen\(ts\)/.test(stats) && !/status !== 'planned'/.test(stats), 'v-stats.js benutzt Jahr.zaehlt und Jahr.kennzahlen');
  const alt = (all, year) => { const ts = all.filter(t => t.status !== 'planned' && !t.hidden).filter(t => new Date(t.start).getFullYear() === year); const sm = k => ts.reduce((a, t) => a + (t[k] || 0), 0);
    return { n: ts.length, dist: sm('dist'), up: sm('up'), zeit: sm('moving') || sm('dur'), tage: new Set(ts.map(t => new Date(t.start).toDateString())).size }; };
  let seed = 7; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  const viele = Array.from({ length: 400 }, (_, i) => T('r' + i, ['hike', 'run', 'mtb', 'skitour', 'walk', 'other'][i % 6], new Date(2024 + (i % 3), Math.floor(rnd() * 12), 1 + Math.floor(rnd() * 28), Math.floor(rnd() * 24), Math.floor(rnd() * 60)).getTime(), Math.round(rnd() * 30000), Math.round(rnd() * 900),
    { status: i % 17 === 0 ? 'planned' : 'done', hidden: i % 23 === 0, moving: i % 5 === 0 ? 0 : Math.round(rnd() * 20000) }));
  for (const y of [2024, 2025, 2026]) eq(J.berechne(viele, y, new Date(2030, 0, 1)).kennzahlen, alt(viele, y), 'Jahr ' + y + ' = Statistik');
  eq(J.berechne(viele, 2025, new Date(2030, 0, 1)).kennzahlen, J.kennzahlen(viele.filter(J.zaehlt).filter(t => new Date(t.start).getFullYear() === 2025)), 'berechne = kennzahlen');
  ok(J.berechne(viele, 2025, new Date(2030, 0, 1)).sportarten.reduce((a, g) => a + g.n, 0) === alt(viele, 2025).n && Math.abs(J.berechne(viele, 2025, new Date(2030, 0, 1)).sportarten.reduce((a, g) => a + g.dist, 0) - alt(viele, 2025).dist) < 1e-6, 'Sportarten ergeben zusammen die Gesamtzahlen');
  ok(Math.abs(J.berechne(viele, 2025, new Date(2030, 0, 1)).monate.reduce((a, g) => a + g.dist, 0) - alt(viele, 2025).dist) < 1e-6 && J.berechne(viele, 2025, new Date(2030, 0, 1)).monate.reduce((a, g) => a + g.n, 0) === alt(viele, 2025).n, 'Monate ergeben zusammen die Gesamtzahlen');
})();

/* ---------- 2.14.0 Doppelte Fotos (calc-fotodoppelt.js): Abdruck wie MediaPrintCheck.java und die Empfangsseite, Gruppen, Auswahl, Übernahme, Import ---------- */
(() => {
  const FD = require(W + 'calc-fotodoppelt.js'), fs = require('fs');
  const daten = n => { const b = new Uint8Array(n); let r = 12345; for (let i = 0; i < n; i++) { r = (Math.imul(r, 1103515245) + 12345) & 0x7fffffff; b[i] = (r >>> 16) & 255; } return b; };
  // gleiche erwartete Werte wie tests/android/MediaPrintCheck.java
  const erw = [[0, 'p1:0:ab3e7c0b0578ab1b'], [1000, 'p1:1000:eef021298246a447'], [196608, 'p1:196608:e863b2d179bd6e61'], [300001, 'p1:300001:9d71ed57e4f9f842']];
  for (const [n0, w] of erw) ok(FD.abdruckVon(daten(n0)) === w, 'Abdruck ' + n0 + ' B = Java: ' + FD.abdruckVon(daten(n0)));
  ok(JSON.stringify(FD.abschnitte(300001)) === JSON.stringify([[0, 65536], [117232, 182768], [234465, 300001]]), 'Abschnitte');
  // dieselbe Rechnung in der Empfangsseite des WLAN-Imports (UploadServer.PAGE, fpr): aus dem Java-Quelltext holen und mit einem nachgebauten File-Objekt laufen lassen
  const src = fs.readFileSync(W + '../../../java/de/tourentagebuch/app/UploadServer.java', 'utf8'), m = src.match(/"(function fpr\(fl\)\{[^"]*\})"/);
  ok(!!m, 'fpr in der Empfangsseite');
  const fpr = new Function(m[1] + '; return fpr;')();
  const datei = b => ({ size: b.length, slice: (x, y) => ({ arrayBuffer: async () => b.slice(x, y).buffer }) });
  Promise.all(erw.map(([n0]) => fpr(datei(daten(n0))))).then(r => { r.forEach((v, i) => { if (v !== erw[i][1]) { console.error('fpr ' + erw[i][0] + ': ' + v); process.exit(1); } }); });
  n += erw.length;
  // Grauraster und Abstand (Helligkeit bereinigt)
  const grau = Array.from({ length: 64 }, (_, i) => (i * 37) % 251), r1 = FD.raster(grau);
  ok(/^[0-9a-f]{128}$/.test(r1) && FD.abstand(r1, r1) === 0 && FD.abstand(r1, null) === Infinity, 'Raster');
  ok(FD.abstand(r1, FD.raster(grau.map(v => v + 3))) === 0, 'heller: gleich');
  ok(FD.abstand(r1, FD.raster(grau.map((v, i) => v + (i % 2 ? 4 : -4)))) <= 6, 'Rauschen ± 4: fast gleich');
  ok(FD.abstand(r1, FD.raster(grau.slice().reverse())) > 30, 'anderes Bild: weit weg');
  // Namen
  ok(FD.grundName('Urlaub/IMG_0001.JPG') === 'img_0001' && FD.grundName('IMG_0001 (1).jpg') === 'img_0001' && FD.grundName('IMG_0001 - Kopie.jpg') === 'img_0001', 'Grundname');
  ok(FD.grundName('Kamera.jpg') === '' && FD.grundName('Video.mp4') === '' && FD.grundName('ab12cd.jpg', 'ab12cd') === '', 'allgemeine Namen zählen nicht');
  // Paare (A0/A1: fast gleiches Raster, A2: anderes Motiv)
  const A0 = FD.raster(grau), A1 = FD.raster(grau.map((v, i) => v + (i === 5 ? 20 : 0))), A2 = FD.raster(grau.slice().reverse());
  const T = 1700000000000, f = (id, o) => Object.assign({ id, name: 'IMG_' + id + '.JPG', ts: T, w: 2400, h: 1800, video: false }, o);
  ok(FD.gleich(f('a', { fp: 'p1:1:x' }), f('b', { fp: 'p1:1:x', ts: T + 9e9, name: 'z.jpg' })) === 'datei', 'gleicher Abdruck unabhängig von Zeit und Name');
  ok(FD.gleich(f('a', { fpd: 'p1:1:y' }), f('b', { fp: 'p1:1:y' })) === 'datei', 'Originaldatei = gespeicherte Datei');
  ok(FD.gleich(f('a', { name: 'IMG_1.JPG' }), f('b', { name: 'img_1 (1).jpg', ts: T + 1500 })) === 'name', 'gleicher Name, Zeit, Größe');
  ok(FD.gleich(f('a', { name: 'IMG_1.JPG' }), f('b', { name: 'IMG_1.JPG', ts: T + 3000 })) === null, 'gleicher Name, 3 s daneben: nicht');
  ok(FD.gleich(f('a', { name: 'IMG_1.JPG' }), f('b', { name: 'IMG_1.JPG', w: 1600, h: 1200 })) === null, 'gleicher Name, andere Größe, ohne Bild: nicht');
  ok(FD.gleich(f('a', { name: 'Kamera.jpg' }), f('b', { name: 'Kamera.jpg' })) === null, 'zwei Kamera-Fotos derselben Sekunde: nicht');
  ok(FD.gleich(f('a', { gr: A0 }), f('b', { gr: A1, w: 1600, h: 1200 })) === 'bild', 'fast gleiches Bild, andere Größe');
  ok(FD.gleich(f('a', { gr: A0 }), f('b', { gr: A0, w: 1800, h: 2400 })) === null, 'andere Ausrichtung: nicht');
  ok(FD.gleich(f('a', { gr: A0 }), f('b', { gr: A2 })) === null, 'anderes Bild: nicht');
  ok(FD.gleich(f('a', { gr: A0 }), f('b', { gr: A0, ts: T + 2 * 3600000 + 1000 })) === 'bild', 'Zeitzonen-Versatz 2 h mit gleichem Bild');
  ok(FD.gleich(f('a', { gr: A0 }), f('b', { gr: A0, ts: T + 2 * 3600000 + 60000 })) === null, '2 h 1 min daneben: nicht');
  ok(FD.gleich(f('a', { gr: A0 }), f('b', { gr: A0, ts: T + 15 * 3600000 })) === null, 'mehr als 14 h: nicht');
  ok(FD.gleich(f('a', { fp: 'p1:1:x' }), f('b', { fp: 'p1:1:x', video: true })) === null, 'Foto und Video: nie');
  ok(FD.gleich(f('a', { video: true, dur: 5000, gr: A0 }), f('b', { video: true, dur: 9000, gr: A0 })) === null, 'Videos verschiedener Länge: nicht');
  ok(FD.gleich(f('a', { ts: 0, name: 'x.jpg' }), f('b', { ts: 0, name: 'x.jpg' })) === null, 'ohne Zeit nur über Abdruck');
  // Gruppen: Kette über drei Fotos, stärkster Grund zählt; Einzelne fallen weg
  const ps = [f('a', { fp: 'p1:9:q' }), f('b', { fp: 'p1:9:q', ts: T + 5e6 }), f('c', { ts: T + 5e6 + 500, name: 'IMG_b.JPG' }), f('d', { ts: T + 1e7 }), f('e', { ts: T + 2e7, gr: A0 }), f('g', { ts: T + 2e7, gr: A1, name: 'anders.jpg' })];
  const gr = FD.gruppen(ps);
  ok(gr.length === 2 && gr[0].ids.join() === 'a,b,c' && gr[0].grund === 'datei' && gr[1].ids.join() === 'e,g' && gr[1].grund === 'bild', 'Gruppen: ' + JSON.stringify(gr));
  ok(FD.gruppen([f('a'), f('b', { ts: T + 9e6 })]).length === 0, 'keine Doppelten');
  ok(JSON.stringify(FD.brauchtBild([f('a', { name: 'x1.jpg' }), f('b', { ts: T + 1000, name: 'x2.jpg' }), f('c', { ts: T + 9e5 }), f('d', { ts: T + 1000, gr: A0, name: 'x3.jpg' })])) === '["a","b"]', 'brauchtBild: nur Fotos mit Nachbarn ohne gr');
  // viele Fotos: Gruppierung bleibt schnell
  const viel = Array.from({ length: 20000 }, (_, i) => f('v' + i, { ts: T + i * 37000, gr: i % 7 ? A0 : A2, name: 'IMG_' + i + '.JPG' }));
  const z0 = cpu(); FD.gruppen(viel); ok(cpu() - z0 < 4000, '20000 Fotos in ' + (cpu() - z0) + ' ms');
  // Auswahl: Ort > Tour > Titelfoto > Notiz; Gleichstand: größeres Bild, nicht aus dem Browser verkleinert, kleinere Kennung
  ok(FD.behalten([f('b', { lat: 47 }), f('a', { tour: 't' })]).id === 'b', 'mit Ort bleibt');
  ok(FD.behalten([f('a'), f('b', { tour: 't' })]).id === 'b', 'mit Tour bleibt');
  ok(FD.behalten([f('a'), f('b')], { titel: new Set(['b']) }).id === 'b', 'Titelfoto bleibt');
  ok(FD.behalten([f('a', { w: 1600, h: 1200 }), f('b')]).id === 'b', 'größeres Bild bleibt');
  ok(FD.behalten([f('a', { src: 'rechner' }), f('b', { src: 'smb' })]).id === 'b' && FD.behalten([f('b'), f('a')]).id === 'a', 'Gleichstand: feste Wahl');
  const vs = FD.vorschlag([{ ids: ['a', 'b', 'c'], grund: 'datei' }], { a: f('a'), b: f('b', { lat: 1 }), c: f('c') });
  ok(vs[0].keep === 'b' && vs[0].drop.join() === 'a,c', 'Vorschlag');
  // Übernahme: nur wo leer (Kommentare: 2.41.0 beide behalten, untereinander); Abdrücke der Gelöschten wandern mit
  const ue = FD.uebernehmen(f('a', { fp: 'p1:1:a', note: '' }), [f('b', { lat: 47.1, lon: 11.1, pos: 'track', tour: 't1', note: 'Gipfel', fp: 'p1:1:b', fpd: 'p1:1:bd', stars: 4 }), f('c', { lat: 1, lon: 1, note: 'nein' })]);
  ok(ue.foto.lat === 47.1 && ue.foto.pos === 'track' && ue.foto.tour === 't1' && ue.foto.note === 'Gipfel\n\nnein' && ue.foto.stars === 4 && ue.felder.join() === 'Ort,Tour,Kommentar,Bewertung', 'Übernahme: ' + JSON.stringify(ue));
  ok(ue.foto.fpx.join() === 'p1:1:b,p1:1:bd' && ue.foto.fp === 'p1:1:a', 'Abdrücke der Gelöschten gemerkt');
  const ue2 = FD.uebernehmen(f('a', { lat: 2, lon: 2, pos: 'exif', tour: 't2', note: 'eigen' }), [f('b', { lat: 47, lon: 11, tour: 't1', note: 'x' })]);
  ok(ue2.foto.lat === 2 && ue2.foto.tour === 't2' && ue2.foto.note === 'eigen\n\nx' && ue2.felder.join() === 'Kommentar', 'eigene Angaben bleiben, verschiedene Kommentare beider Fotos bleiben beide');
  const ue3 = FD.uebernehmen(f('a', { note: 'Gipfel' }), [f('b', { note: 'gipfel' }), f('c', { note: '  Gipfel\r\n' }), f('d', { note: '' })]);
  ok(ue3.foto.note === 'Gipfel\n\ngipfel' && ue3.felder.join() === 'Kommentar', 'gleicher Kommentar wird nicht doppelt: ' + JSON.stringify(ue3));
  // Verweise: Kommentare wandern, Titelfoto zeigt auf das behaltene (gleiche Tour) oder wird neu gewählt
  const vw = FD.verweise({ id: 'a', tour: 't1' }, ['b', 'c'], { b: [{ ts: 2, text: 'B' }], a: [{ ts: 1, text: 'A' }], x: [{ ts: 0 }] }, { t1: { kind: 'photo', ph: 'b' }, t2: { kind: 'photo', ph: 'c' }, t3: { kind: 'svg', n: 2 } });
  ok(vw.comments.a.map(c => c.text).join() === 'A,B' && !vw.comments.b && vw.comments.x && vw.tilebg.t1.ph === 'a' && !vw.tilebg.t2 && vw.tilebg.t3.kind === 'svg', 'Verweise: ' + JSON.stringify(vw));
  // Zusammenfassung
  ok(FD.summeText(FD.summe([{ drop: ['a', 'b'] }, { drop: ['c'] }, { drop: [] }], { a: 1048576, b: 1048576, c: 524288 })) === '3 Fotos in 2 Gruppen · 2,5 MB frei', 'Summe');
  ok(FD.summeText(FD.summe([{ drop: ['a'] }], {})) === '1 Foto in 1 Gruppe' && FD.summeText(FD.summe([], {})) === 'Nichts zum Löschen ausgewählt', 'Summe Einzahl/leer');
  // Import: gleiche Kennung, gleicher Abdruck (auch der gelöschter Kopien), Name+Zeit+Größe; sonst neu
  const ix = FD.index([f('a', { fp: 'p1:1:a', fpd: 'p1:1:ad', fpx: ['p1:1:old'] }), f('k', { name: 'Kamera.jpg', ts: T + 7e6 })]);
  ok(FD.bekannt(ix, f('a')) === 'gleich' && FD.bekannt(ix, f('n', { fp: 'p1:1:a', name: 'x.jpg', ts: 5 })) === 'datei' && FD.bekannt(ix, f('n', { fp: 'p1:1:old', name: 'y.jpg' })) === 'datei', 'Import: Kennung/Abdruck');
  ok(FD.bekannt(ix, f('n', { fp: 'p1:1:a', video: true })) === null, 'Import: Video mit gleichem Foto-Abdruck nicht');
  ok(FD.bekannt(ix, f('n', { name: 'IMG_a.JPG', ts: T + 900 })) === 'name' && FD.bekannt(ix, f('n', { name: 'IMG_a.JPG', ts: T + 5000 })) === null, 'Import: Name+Zeit+Größe (± 1 s)');
  ok(FD.bekannt(ix, f('n', { name: 'Kamera.jpg', ts: T + 7e6 })) === null, 'Import: allgemeiner Name nicht');
  FD.merke(ix, f('n2', { fp: 'p1:1:n2' })); ok(FD.bekannt(ix, f('n3', { fp: 'p1:1:n2', name: 'q.jpg' })) === 'datei', 'Import: innerhalb desselben Imports');
  ok(FD.importText(3, 2) === '3 Fotos hinzugefügt · 2 schon vorhanden, übersprungen' && FD.importText(1, 0, 'empfangen') === '1 Foto empfangen', 'Importtext');
})();

/* ---------- Wanderführer 2.26.0: Titelbild aus der ZIP-Datei ---------- */
(function () {
  const F = require(W + 'calc-fuehrer.js');
  ok(F.bildWahl(['01 - A/A.gpx', '01 - A/A.gpx.bak']) === null, 'Titelbild: ohne Bild keins');
  ok(F.bildWahl(null) === null && F.bildWahl([]) === null, 'Titelbild: leere Liste');
  ok(F.bildWahl(['a/x.gpx', 'foto.png', 'Titelbild.jpg']) === 'Titelbild.jpg', 'Titelbild: Name mit „titel“ gewinnt');
  ok(F.bildWahl(['sub/b.jpg', 'a.jpeg']) === 'a.jpeg', 'Titelbild: sonst das am wenigsten tief liegende');
  ok(F.bildWahl(['__MACOSX/._Titelbild.jpg', '.versteckt.png', 'x/y/cover.WEBP']) === 'x/y/cover.WEBP', 'Titelbild: __MACOSX und versteckte Dateien zählen nicht, Endung ohne Groß-/Kleinschreibung');
  ok(F.bildWahl(['bild10.jpg', 'bild2.jpg']) === 'bild2.jpg', 'Titelbild: natürliche Reihenfolge');
  ok(F.bildWahl(['karte.pdf', 'beschreibung.txt']) === null, 'Titelbild: PDF und Text sind keine Bilder');
  ok(F.istBild('a.JPG') && F.istBild('a.png') && F.istBild('x/a.webp') && !F.istBild('a.gif') && !F.istBild('a.gpx') && !F.istBild(null), 'Titelbild: erlaubte Endungen');
  ok(F.bildTyp('a.png') === 'image/png' && F.bildTyp('a.WEBP') === 'image/webp' && F.bildTyp('a.jpg') === 'image/jpeg', 'Titelbild: Bildtyp');
  ok(F.BILD_MAX === 15 * 1024 * 1024, 'Titelbild: Größengrenze 15 MB');
})();

/* ---------- Wanderführer 2.38.0: Karte gewandert/offen je Buch ---------- */
(function () {
  const F = require(W + 'calc-fuehrer.js');
  const b = { id: 'b1', name: 'B', touren: [
    { id: 'a', title: 'A', la: 47.5, lo: 11.2 }, { id: 'c', title: 'C', la: 47.6, lo: 11.3 }, { id: 'd', title: 'D' },
    { id: 'e', title: 'E', la: 0, lo: 0 }, { id: 'f', title: 'F', la: NaN, lo: 11 }, { id: 'g', title: 'G', la: '47.1', lo: 11 }, { id: 'h', title: 'H', la: 95, lo: 11 }] };
  const st = { buecher: { b1: { touren: { a: ['t1', 't2'], d: ['t3'], c: [] } } } };
  const k = F.buchKarte(b, st);
  A.deepStrictEqual(k.punkte.map(p => [p.id, p.gewandert]), [['a', true], ['c', false]]); n++;
  ok(k.gesamt === 7 && k.fertig === 2 && k.ohne === 5, 'Buchkarte: Zähler zählen alle Buchtouren, ohne Position fehlen nur auf der Karte');
  A.deepStrictEqual(k.punkte[0].tour, ['t1', 't2']); n++;
  const k0 = F.buchKarte({ id: 'x', touren: [] }, null); ok(k0.gesamt === 0 && k0.ohne === 0 && k0.punkte.length === 0, 'Buchkarte: leeres Buch');
  const k1 = F.buchKarte(b, null); ok(k1.fertig === 0 && k1.punkte.every(p => !p.gewandert), 'Buchkarte: ohne Stand ist alles offen');
  ok(F.gueltigePos(0.0001, 0) && !F.gueltigePos(0, 0) && !F.gueltigePos(null, 1) && !F.gueltigePos(91, 0) && !F.gueltigePos(0, 181), 'Position: gültig/ungültig');
})();

/* ---------- Wanderführer (2.4.0): Buchtouren lesen, Abgleich „folgt der Tour der Buchstrecke?“, Zwischenspeicher, Blöcke, Anzeige ---------- */
const Fu = require(W + 'calc-fuehrer.js');
let fseed = 11; const frnd = () => (fseed = (fseed * 1103515245 + 12345) % 2147483648) / 2147483648;
const FM = 111195, LA0 = 47.5, LO0 = 11.2, KOS = Math.cos(LA0 * Math.PI / 180);
/** Geschwungene Strecke von `laenge` m mit n Punkten; Anfang bei (dx, dy) m; Rauschen in m; form = Verlauf der Breite. */
const strecke = (laenge, n, o) => {
  o = o || {}; const dx = o.dx || 0, dy = o.dy || 0, noise = o.noise || 0, amp = o.amp == null ? 0.12 : o.amp, ph = o.ph || 0;
  return Array.from({ length: n }, (_, i) => { const t = i / (n - 1), x = laenge * t, y = laenge * amp * Math.sin(4 * Math.PI * t + ph) + laenge * 0.05 * t;
    return { lat: LA0 + (y + dy + (frnd() - .5) * 2 * noise) / FM, lon: LO0 + (x + dx + (frnd() - .5) * 2 * noise) / (FM * KOS), ele: 800 + 300 * t }; });
};
const teil = (p, a, b) => p.slice(Math.round(a * (p.length - 1)), Math.round(b * (p.length - 1)) + 1);
const umk = p => p.slice().reverse();
const prep = p => Fu.vorbereiten(Fu.duenne(p, Fu.MAX_TOUR));
const buchP = p => Fu.vorbereiten(Fu.duenne(p, Fu.MAX_BUCH));
const folgt = (buch, tour) => Fu.vergleiche(buchP(buch), prep(tour));

/* ---------- 2.5.0 PDF: Aufbau, Querverweistabelle, Seitenaufteilung, Raster, Skizze, Profil, Text ---------- */
(() => {
  const P = require(W + 'calc-pdf.js');
  // Ein kleines echtes JPEG (1 × 1 Pixel, 3 Kanäle) und eines mit 1 Kanal – von Hand gebaut genügt für den Aufbau; die echte Lesbarkeit prüft test_web.py mit pypdf.
  const jpg = (w, h, comps, fill) => { const body = new Uint8Array(40).fill(fill || 7); const sof = [0xFF, 0xC0, 0x00, 8 + 3 * comps, 8, h >> 8, h & 255, w >> 8, w & 255, comps]; for (let i = 0; i < comps; i++) sof.push(i + 1, 0x11, 0); return Uint8Array.from([0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x04, 0, 0, ...sof, ...body, 0xFF, 0xD9]); };
  const J = jpg(1240, 1754, 3), G = jpg(100, 50, 1);
  A.deepStrictEqual(P.jpegInfo(J), { w: 1240, h: 1754, comps: 3 }); n++;
  A.deepStrictEqual(P.jpegInfo(G), { w: 100, h: 50, comps: 1 }); n++;
  A.throws(() => P.jpegInfo(new Uint8Array([1, 2, 3, 4])), /JPEG/); n++;
  A.throws(() => P.jpegInfo(Uint8Array.from([0xFF, 0xD8, 0xFF, 0xD9])), /JPEG/); n++;
  const pdf = P.build([J, J, G], { title: 'Hüttenrunde – März ß', created: new Date(Date.UTC(2026, 10, 20, 14, 30, 5)) });
  const txt = Buffer.from(pdf).toString('latin1');
  ok(txt.startsWith('%PDF-1.4\n') && txt.endsWith('%%EOF\n'), 'Anfang %PDF-1.4, Ende %%EOF');
  ok(pdf[10] > 127 && pdf[11] > 127, 'Binärkommentar nach der Kopfzeile');
  // Querverweistabelle: jeder Eintrag zeigt wirklich auf „<n> 0 obj“; startxref zeigt auf „xref“
  const sx = +/startxref\n(\d+)\n%%EOF\n$/.exec(txt)[1];
  ok(txt.slice(sx, sx + 5) === 'xref\n', 'startxref zeigt auf die Tabelle');
  const m = /xref\n0 (\d+)\n((?:\d{10} \d{5} [nf] \n)+)trailer/.exec(txt.slice(sx)); const cnt = +m[1], entries = m[2].match(/[\s\S]{20}/g);
  ok(cnt === 4 + 3 * 3 && entries.length === cnt && entries[0] === '0000000000 65535 f \n', 'Zahl der Einträge: ' + cnt);
  for (let i = 1; i < cnt; i++) { const off = +entries[i].slice(0, 10); ok(txt.slice(off).startsWith(i + ' 0 obj\n') && entries[i].endsWith(' 00000 n \n'), 'xref-Eintrag ' + i + ' zeigt auf Objekt ' + i); }
  ok(/\/Size 13 \/Root 1 0 R \/Info 3 0 R/.test(txt), 'Trailer');
  ok(/\/Count 3/.test(txt) && (txt.match(/\/Type \/Page /g) || []).length === 3 && (txt.match(/\/Subtype \/Image/g) || []).length === 3 && (txt.match(/\/Filter \/DCTDecode/g) || []).length === 3, 'drei Seiten mit je einem DCT-Bild');
  ok(/\/ColorSpace \/DeviceGray/.test(txt) && (txt.match(/\/ColorSpace \/DeviceRGB/g) || []).length === 2, 'Farbraum nach Kanälen');
  ok(/\/MediaBox \[0 0 595\.2 841\.92\]/.test(txt), 'A4 bei 150 dpi: ' + /MediaBox \[[^\]]*\]/.exec(txt)[0]);
  ok(txt.includes('/Title <FEFF') && txt.includes('00FC') && txt.includes('00DF') && txt.includes('/CreationDate (D:20261120143005Z)'), 'Titel als UTF-16 (Umlaute), Erstellungsdatum');
  // jeder Strom hat die richtige Länge
  for (const mm of txt.matchAll(/\/Length (\d+) >>\nstream\n/g)) { const s = mm.index + mm[0].length; ok(txt.slice(s + +mm[1], s + +mm[1] + 10) === '\nendstream', 'Stromlänge ' + mm[1]); }
  ok(pdf.length === 0 || (pdf.length > 3 * 40 && pdf.length < 5000), 'Größe: ' + pdf.length + ' Bytes');
  A.throws(() => P.build([], {}), /mindestens eine Seite/); n++;
  const wr = P.writer({}); wr.addPage(J); wr.finish(); A.throws(() => wr.addPage(J), /fertig/); A.throws(() => wr.finish(), /fertig/); n += 2;
  // Seite für Seite: Zähler und Größe wachsen
  { const w2 = P.writer({}); const s0 = w2.size; w2.addPage(J); ok(w2.pages === 1 && w2.size > s0, 'writer zählt Seiten und Bytes'); }
  // optional mit echtem Werkzeug (poppler), wenn vorhanden – die Browser-Prüfung nimmt pypdf
  try {
    const cp = require('child_process'), fs = require('fs'), tmp = require('os').tmpdir() + '/mt-pdf-test-' + process.pid + '.pdf';
    const jp = Buffer.from(require('child_process').execSync('python3 -c "import io,sys; from PIL import Image; b=io.BytesIO(); Image.new(\'RGB\',(1240,1754),(250,250,244)).save(b,\'JPEG\',quality=80); sys.stdout.buffer.write(b.getvalue())"', { maxBuffer: 1 << 26 }));
    fs.writeFileSync(tmp, P.build([new Uint8Array(jp), new Uint8Array(jp)], { title: 'Test' }));
    const info = cp.execSync('pdfinfo ' + tmp, { encoding: 'utf8' });
    ok(/Pages:\s+2/.test(info) && /Page size:\s+595\.2 x 841\.92 pts \(A4\)/.test(info) && /PDF version:\s+1\.4/.test(info), 'pdfinfo liest das PDF: ' + info.split('\n').filter(l => /Pages|Page size|PDF version/.test(l)).join(' | '));
    fs.unlinkSync(tmp);
  } catch (e) { console.log('(pdfinfo/Pillow nicht vorhanden – Prüfung mit echtem Werkzeug übersprungen: ' + String(e.message).split('\n')[0] + ')'); }

  // Tourenliste: Seitenaufteilung
  const T0 = new Date(2026, 0, 3, 9).getTime(), tl = Array.from({ length: 100 }, (_, i) => ({ id: 't' + i, start: T0 + i * 3.4 * 86400000 }));
  const plan = P.zeilenPlan(tl, 78, 70, 1400), alle = plan.flat();
  ok(alle.filter(z => z.art === 'tour').length === 100 && new Set(alle.filter(z => z.art === 'tour').map(z => z.tour.id)).size === 100, 'jede Tour genau einmal');
  ok(plan.every(s => s.length && s.reduce((a, z) => a + (z.art === 'monat' ? 70 : 78), 0) <= 1400), 'keine Seite läuft über');
  ok(plan.every(s => s[0].art === 'monat') && plan.every(s => s[s.length - 1].art === 'tour'), 'jede Seite beginnt mit einer Monatsüberschrift, keine endet mit einer');
  ok(plan.slice(1).every(s => !s[0].fort || plan[plan.indexOf(s) - 1].flat().length > 0), 'Fortsetzung markiert');
  ok(plan.length >= 5 && plan.length <= 8, '100 Touren ohne Fotos: ' + plan.length + ' Seiten');
  const plan2 = P.zeilenPlan(tl, 150, 70, 1400); ok(plan2.length > plan.length, 'mit Fotos mehr Seiten: ' + plan2.length);
  const kette = alle.filter(z => z.art === 'tour').map(z => z.tour.start); ok(kette.every((v, i) => !i || v >= kette[i - 1]), 'nach Datum geordnet');
  ok(P.zeilenPlan([], 78, 70, 1400).length === 0 && P.zeilenPlan([tl[0]], 78, 70, 1400).length === 1, 'leer und eine Tour');
  { const mon = P.zeilenPlan([{ id: 'a', start: new Date(2026, 4, 2).getTime() }, { id: 'b', start: new Date(2026, 5, 2).getTime() }], 78, 70, 78 + 70 + 78 + 40);   // Platz: Überschrift + 1 Tour + ein bisschen
    ok(mon.length === 2 && mon[1][0].text === 'Juni 2026', 'Überschrift nie allein am Seitenende: Juni rückt auf die nächste Seite'); }
  // Fotoraster
  for (const k of [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 12]) {
    const r = P.fotoRaster(k, 1060, 20); ok(r.length === Math.min(k, 9), 'Raster ' + k + ' → ' + r.length);
    ok(r.every(c => c.x >= -1e-9 && c.x + c.w <= 1060 + 1e-6 && c.w > 100 && c.h > 100), 'Zellen liegen in der Breite');
    for (let i = 0; i < r.length; i++) for (let j = i + 1; j < r.length; j++) ok(r[i].x + r[i].w <= r[j].x + 1e-6 || r[j].x + r[j].w <= r[i].x + 1e-6 || r[i].y + r[i].h <= r[j].y + 1e-6 || r[j].y + r[j].h <= r[i].y + 1e-6, 'Zellen überlappen nicht');
  }
  ok(P.fotoRaster(9, 1060, 20, 700).every(c => c.y + c.h <= 700 + 1e-6), 'Raster passt in die Höhe');
  const zu = P.zuschnitt(4000, 3000, 300, 300); ok(Math.abs(zu.sw - 3000) < 1e-9 && zu.sh === 3000 && zu.sx === 500 && zu.sy === 0, 'Zuschnitt quer → quadratisch');
  const zh = P.zuschnitt(3000, 4000, 300, 300); ok(zh.sw === 3000 && zh.sh === 3000 && zh.sx === 0 && zh.sy === 500, 'Zuschnitt hoch → quadratisch');
  // Skizze und Profil
  const rt = Array.from({ length: 500 }, (_, i) => ({ lat: 47 + i * 0.0003, lon: 11 + 0.004 * Math.sin(i / 25), ele: 800 + 200 * Math.sin(i / 160) + (i % 7) * 0.4 }));
  const sk = P.skizze(rt, 1000, 500, 30);
  ok(sk.punkte.length >= 2 && sk.punkte.every(p => p[0] >= 30 - 1e-6 && p[0] <= 970 + 1e-6 && p[1] >= 30 - 1e-6 && p[1] <= 470 + 1e-6), 'Skizze liegt im Rand');
  { const xs = sk.punkte.map(p => p[0]), ys = sk.punkte.map(p => p[1]); ok(Math.max(...ys) - Math.min(...ys) > 400 && Math.min(...ys) < 31, 'Skizze füllt die Höhe (schmale lange Strecke)'); void xs; }
  { // seitentreu: ein Quadrat auf dem Boden (gleiche Meter) bleibt quadratisch, auch bei 47° Breite
    const k = Math.cos(47 * Math.PI / 180), q = [{ lat: 47, lon: 11 }, { lat: 47, lon: 11 + 0.01 / k }, { lat: 47.01, lon: 11 + 0.01 / k }, { lat: 47.01, lon: 11 }], s = P.skizze(q, 600, 600, 0);
    const bw = Math.max(...s.punkte.map(p => p[0])) - Math.min(...s.punkte.map(p => p[0])), bh = Math.max(...s.punkte.map(p => p[1])) - Math.min(...s.punkte.map(p => p[1])); ok(Math.abs(bw / bh - 1) < 0.01, 'Skizze seitentreu: ' + (bw / bh).toFixed(3)); }
  ok(sk.start[1] > sk.ziel[1] && P.skizze([], 100, 100).punkte.length === 0 && P.skizze([rt[0]], 100, 100).punkte.length === 0, 'Start unten, Ziel oben; ohne Punkte leer');
  ok(P.skizze(Array.from({ length: 5000 }, (_, i) => ({ lat: 47 + i * 1e-5, lon: 11 })), 100, 100).punkte.length <= 800, 'höchstens 800 Punkte');
  const pr = P.profil(rt, 1000, 200);
  ok(pr && pr.punkte.length >= 2 && pr.punkte.length <= 300 && pr.punkte[0][0] === 0 && Math.abs(pr.punkte[pr.punkte.length - 1][0] - 1000) < 1e-6 && pr.punkte.every(p => p[1] >= -1e-6 && p[1] <= 200 + 1e-6), 'Profil in der Fläche');
  ok(pr.min < 700 || pr.min > 600, 'Profil min/max'); ok(pr.max > 900 && pr.dist > 100, 'Profil max/Strecke: ' + pr.max.toFixed(0) + ' m, ' + pr.dist.toFixed(0) + ' m');
  ok(P.profil(rt.map(p => ({ lat: p.lat, lon: p.lon, ele: null })), 100, 100) === null && P.profil(rt.slice(0, 1), 100, 100) === null, 'ohne Höhen kein Profil');
  { const flach = P.profil(rt.map(p => ({ lat: p.lat, lon: p.lon, ele: 500 })), 100, 100); ok(flach.punkte.every(p => Math.abs(p[1] - 50) < 1e-6), 'flache Strecke liegt in der Mitte'); }
  // Text
  const mess = s => s.length * 10;
  { const u = P.umbruch('Früh los, oben Gämsen gesehen. Sehr schöne Tour mit viel Sonne.', 200, mess); ok(u.lines.every(l => mess(l) <= 200) && u.lines.join(' ') === 'Früh los, oben Gämsen gesehen. Sehr schöne Tour mit viel Sonne.' && !u.cut, 'Umbruch: ' + JSON.stringify(u.lines)); }
  { const u = P.umbruch('Eins\n\nZwei Drei', 1000, mess); A.deepStrictEqual(u.lines, ['Eins', '', 'Zwei Drei']); n++; }
  { const u = P.umbruch('Donaudampfschifffahrtsgesellschaftskapitän', 100, mess); ok(u.lines.length >= 4 && u.lines.every(l => mess(l) <= 100) && u.lines.join('') === 'Donaudampfschifffahrtsgesellschaftskapitän', 'lange Wörter werden getrennt'); }
  { const u = P.umbruch('a '.repeat(200), 100, mess, 3); ok(u.lines.length === 3 && u.cut && u.lines[2].endsWith('…') && mess(u.lines[2]) <= 100, 'maxLines mit Auslassungszeichen'); }
  ok(P.umbruch('', 100, mess).lines.length === 0 && P.umbruch(null, 100, mess).lines.length === 0, 'leerer Text');
  ok(P.kuerzen('Kurz', 100, mess) === 'Kurz' && P.kuerzen('Ein sehr langer Tourenname', 100, mess).endsWith('…') && mess(P.kuerzen('Ein sehr langer Tourenname', 100, mess)) <= 100, 'kürzen');
  ok(P.dateiname('Hüttenrunde am Wank (März) ß!', 'Tour') === 'Tour_Huettenrunde_am_Wank_Maerz_ss.pdf' && P.dateiname('', 'Jahr', 'pdf') === 'Jahr.pdf' && /^[A-Za-z0-9._-]+$/.test(P.dateiname('Ça va? 日本', 'X')), 'Dateiname');
  ok(P.datum(new Date(2026, 10, 20)) === '20.11.2026', 'Datum');
})();


/* ---------- 2.6.0 Karte im Tour-PDF (calc-karte.js) und Zusatzbild/Text im PDF-Schreiber (calc-pdf.js) ---------- */
(() => {
  const K = require(W + 'calc-karte.js'), P = require(W + 'calc-pdf.js');
  // Projektion: bekannte Werte (Zoom 0: Welt 256 px; Greenwich/Äquator in der Mitte), Kachel von Garmisch bei z = 12 wie MapKit.tileXY, Hin und zurück
  { const [x, y] = K.welt(0, 0, 0); close(x, 128, 'Mitte x'); close(y, 128, 'Mitte y'); }
  { const [x, y] = K.welt(85.0511287798, -180, 3); close(x, 0, 'Ecke x'); ok(Math.abs(y) < 1e-6, 'Ecke oben'); ok(K.welt(89.9, 0, 0)[1] === K.welt(85.06, 0, 0)[1], 'Breite über 85,05° wird begrenzt'); }
  { const lat = 47.49, lon = 11.1, z = 12, n = 2 ** z, tx = Math.floor((lon + 180) / 360 * n), ty = Math.floor((1 - Math.log(Math.tan(lat * Math.PI / 180) + 1 / Math.cos(lat * Math.PI / 180)) / Math.PI) / 2 * n);
    const [x, y] = K.welt(lat, lon, z); ok(Math.floor(x / 256) === tx && Math.floor(y / 256) === ty && tx === 2174 && ty === 1432, 'Kachel wie MapKit.tileXY: ' + Math.floor(x / 256) + '/' + Math.floor(y / 256)); }
  for (const [la, lo, z] of [[47.6, 11.2, 14], [-33.9, 151.2, 9], [64.1, -21.9, 5]]) { const [x, y] = K.welt(la, lo, z), [b, l] = K.geo(x, y, z); ok(Math.abs(b - la) < 1e-9 && Math.abs(l - lo) < 1e-9, 'hin und zurück ' + la + ',' + lo); }
  // Maßstab und Kachelgrenze: ein Feld braucht im schlimmsten Fall höchstens 12 Kacheln, nie mehr als 16
  for (const [w, h] of [[1060, 560], [1060, 820], [1060, 240], [500, 500], [2000, 1400]]) {
    const k = K.massstab(w, h); ok(k >= 1.5 && K.hoechstens(w, h, k) <= 12, 'Maßstab ' + w + '×' + h + ': ' + k + ' → höchstens ' + K.hoechstens(w, h, k) + ' Kacheln');
  }
  ok(K.massstab(1060, 560) === 1.5, 'Standardfeld: Maßstab 1,5 (12 Kacheln)');
  // Strecke wie im Web-Test: Runde am Wank (etwa 3 × 2,5 km)
  const rund = Array.from({ length: 420 }, (_, i) => { const a = i / 419 * Math.PI * 2; return { lat: 47.60 + 0.011 * Math.sin(a) + 0.004 * Math.sin(3 * a), lon: 11.20 + 0.019 * Math.cos(a) * (1 + 0.25 * Math.sin(2 * a)) }; });
  const inFeld = (pl, w, h, pad) => pl.punkte.every(p => p[0] >= pad - 1e-6 && p[0] <= w - pad + 1e-6 && p[1] >= pad - 1e-6 && p[1] <= h - pad + 1e-6);
  const deckt = (pl, w, h) => {      // die Kacheln decken das ganze Feld lückenlos ab
    for (const [x, y] of [[0, 0], [w - 1, 0], [0, h - 1], [w - 1, h - 1], [w / 2, h / 2], [w / 3, h * 0.7]]) if (!pl.kacheln.some(t => x >= t.dx - 1e-6 && x < t.dx + t.s && y >= t.dy - 1e-6 && y < t.dy + t.s)) return false;
    return true;
  };
  { const pl = K.plan(rund, 1060, 560);
    ok(pl && pl.z >= 12 && pl.z <= 15, 'Runde: Zoom ' + (pl && pl.z)); ok(pl.kacheln.length >= 2 && pl.kacheln.length <= 12, 'Runde: ' + pl.kacheln.length + ' Kacheln');
    ok(inFeld(pl, 1060, 560, 56) && deckt(pl, 1060, 560), 'Runde liegt mit Rand im Feld, Kacheln decken das Feld');
    // größtmöglicher Zoom: eine Stufe mehr passt nicht mehr
    const xs = pl.punkte.map(p => p[0]), ys = pl.punkte.map(p => p[1]); ok((Math.max(...xs) - Math.min(...xs)) * 2 > 1060 - 112 || (Math.max(...ys) - Math.min(...ys)) * 2 > 560 - 112, 'Zoom ist der größte, der passt');
    ok(new Set(pl.kacheln.map(t => t.z + '/' + t.x + '/' + t.y)).size === pl.kacheln.length && pl.kacheln.every(t => t.z === pl.z), 'Kacheln verschieden, gleiche Zoomstufe');
    ok(pl.punkte.length < 420 && pl.punkte.length > 30, 'Linie vereinfacht: ' + pl.punkte.length + ' von 420 Punkten');
    ok(pl.start === pl.punkte[0] && pl.ziel === pl.punkte[pl.punkte.length - 1] && pl.quelle === '© OpenStreetMap-Mitwirkende', 'Start, Ziel, Quellenangabe');
    ok(K.url(pl.kacheln[0]) === 'https://tile.openstreetmap.org/' + pl.z + '/' + pl.kacheln[0].x + '/' + pl.kacheln[0].y + '.png', 'Kacheladresse'); }
  { const pl = K.plan(rund, 1060, 820); ok(pl.kacheln.length <= 12 && inFeld(pl, 1060, 820, 56) && deckt(pl, 1060, 820), 'hohes Feld: ' + pl.kacheln.length + ' Kacheln'); }
  // kurze Tour (50 m) und Strecke mit nur einem Ort: höchster Zoom 17, trotzdem Karte
  { const kurz = [{ lat: 47.5, lon: 11.1 }, { lat: 47.5003, lon: 11.1004 }], pl = K.plan(kurz, 1060, 560); ok(pl && pl.z === 17 && pl.kacheln.length <= 12 && inFeld(pl, 1060, 560, 56), 'kurze Tour: Zoom 17'); }
  { const pl = K.plan([{ lat: 47.5, lon: 11.1 }, { lat: 47.5, lon: 11.1 }], 1060, 560); ok(pl && pl.z === 17 && Math.abs(pl.start[0] - 530) < 1e-6 && Math.abs(pl.start[1] - 280) < 1e-6, 'zwei gleiche Punkte: Mitte'); }
  // sehr lange Tour (Fernradweg München–Venedig, etwa 560 km) und eine quer durch Europa: kleiner Zoom, Kachelgrenze hält
  { const lang = Array.from({ length: 20000 }, (_, i) => ({ lat: 48.14 - i / 19999 * 2.7 + 0.2 * Math.sin(i / 900), lon: 11.58 + i / 19999 * 0.76 }));
    const pl = K.plan(lang, 1060, 560); ok(pl && pl.z >= 6 && pl.z <= 9 && pl.kacheln.length <= 12 && inFeld(pl, 1060, 560, 56) && deckt(pl, 1060, 560), 'lange Tour: Zoom ' + pl.z + ', ' + pl.kacheln.length + ' Kacheln');
    ok(pl.punkte.length < 2500, 'lange Tour vereinfacht: ' + pl.punkte.length + ' Punkte'); }
  { const eu = [{ lat: 38.7, lon: -9.1 }, { lat: 59.3, lon: 18.1 }], pl = K.plan(eu, 1060, 560); ok(pl && pl.z <= 5 && pl.kacheln.length <= 12 && pl.kacheln.every(t => t.y >= 0 && t.y < 2 ** t.z && t.x >= 0 && t.x < 2 ** t.z), 'Lissabon–Stockholm: Zoom ' + pl.z); }
  for (const w of [300, 700, 1060]) for (const h of [240, 400, 560, 820]) { const pl = K.plan(rund, w, h); ok(pl.kacheln.length <= 12 && pl.kacheln.length <= K.GRENZE && deckt(pl, w, h), 'Feld ' + w + '×' + h + ': ' + pl.kacheln.length + ' Kacheln'); }
  // ohne GPS: keine Karte
  ok(K.plan([], 1060, 560) === null && K.plan(null, 1060, 560) === null && K.plan([{ lat: 47, lon: 11 }], 1060, 560) === null, 'leer oder ein Punkt: keine Karte');
  ok(K.plan([{ lat: null, lon: null, ele: 500 }, { lat: undefined, lon: 11 }, { lat: NaN, lon: 1 }], 1060, 560) === null, 'Punkte ohne Position: keine Karte');
  ok(K.plan(rund, 0, 560) === null, 'Feld ohne Fläche: keine Karte');
  // Vereinfachung: gerade Linie → zwei Punkte; Lücken (neues Stück) bleiben erhalten; Abweichungen über der Toleranz bleiben
  { const g = Array.from({ length: 100 }, (_, i) => [i, 2 * i, false]); A.deepStrictEqual(K.vereinfachen(g, 0.5).map(p => [p[0], p[1]]), [[0, 0], [99, 198]]); n++; }
  { const g = Array.from({ length: 100 }, (_, i) => [i, 0, i === 50]), v = K.vereinfachen(g, 0.5); ok(v.length === 4 && v[2][2] === true && v[2][0] === 50 && !v[1][2], 'Lücke bleibt: ' + JSON.stringify(v)); }
  { const zack = [[0, 0, false], [5, 3, false], [10, 0, false]]; ok(K.vereinfachen(zack, 0.5).length === 3 && K.vereinfachen(zack, 4).length === 2, 'Toleranz'); }
  // Schreiber: Seite mit Karte (zweites Bild, runde Ecken) und echtem Text (Helvetica, WinAnsi) – Querverweise stimmen weiter
  const jpg = (w, h) => { const sof = [0xFF, 0xC0, 0x00, 17, 8, h >> 8, h & 255, w >> 8, w & 255, 3, 1, 0x11, 0, 2, 0x11, 0, 3, 0x11, 0]; return Uint8Array.from([0xFF, 0xD8, ...sof, ...new Uint8Array(30).fill(9), 0xFF, 0xD9]); };
  const wr = P.writer({ created: new Date(Date.UTC(2026, 10, 21)) });
  wr.addPage(jpg(1240, 1754), { bilder: [{ jpeg: jpg(1060, 560), x: 90, y: 700, w: 1060, h: 560, r: 8 }], texte: [{ s: '© OpenStreetMap-Mitwirkende', x: 800, y: 1240, size: 20, rgb: [0, 0, 0] }] });
  wr.addPage(jpg(1240, 1754));
  const txt = Buffer.from(wr.finish()).toString('latin1');
  ok((txt.match(/\/Subtype \/Image/g) || []).length === 3 && (txt.match(/\/Type \/Page /g) || []).length === 2, 'zwei Seiten, drei Bilder');
  ok(/\/XObject << \/Im0 6 0 R \/Im1 7 0 R >> \/Font << \/F1 8 0 R >> \/ProcSet \[\/PDF \/Text \/ImageC\]/.test(txt), 'Ressourcen der Kartenseite');
  ok(/\/BaseFont \/Helvetica \/Encoding \/WinAnsiEncoding/.test(txt) && txt.includes('<A9204F70656E5374726565744D61702D4D69747769726B656E6465> Tj'), 'Quellenangabe als echter Text (© in WinAnsi)');
  ok(/ W n 508\.8 0 0 268\.8 43\.2 /.test(txt) && / c h W n /.test(txt), 'Karte an ihrer Stelle, mit runden Ecken beschnitten');
  { const sx = +/startxref\n(\d+)\n%%EOF\n$/.exec(txt)[1], m = /xref\n0 (\d+)\n((?:\d{10} \d{5} [nf] \n)+)trailer/.exec(txt.slice(sx)), cnt = +m[1], e = m[2].match(/[\s\S]{20}/g);
    ok(cnt === 12, 'Objekte: ' + cnt); for (let i = 1; i < cnt; i++) ok(txt.slice(+e[i].slice(0, 10)).startsWith(i + ' 0 obj\n'), 'xref ' + i);
    for (const mm of txt.matchAll(/\/Length (\d+) >>\nstream\n/g)) { const s = mm.index + mm[0].length; ok(txt.slice(s + +mm[1], s + +mm[1] + 10) === '\nendstream', 'Stromlänge'); } }
  ok(Math.abs(P.textBreite('© OpenStreetMap-Mitwirkende', 20) - 274.82) < 0.01 && P.winAnsi('Ä–€') === '<C4963F>', 'Textbreite und WinAnsi');
})();

/* ---------- 2.8.0 Panorama (calc-pano.js): Erkennung am Seitenverhältnis, Verfall des Kamera-Starts nach 12 h, Rückfall ohne Aufnahmezeit ---------- */
{
  const P = require(W + 'calc-pano.js'), H = 3600000, now = Date.UTC(2026, 10, 21, 12, 0);
  // Erkennung: deutlich breiter als 2,2 : 1 ja, übliche Formate (4:3, 3:2, 16:9, 2:1) und Hochformat nein; Videos und fehlende Größe nie
  for (const [w, hh] of [[12000, 3000], [6000, 1200], [4096, 1024], [9000, 2000]]) ok(P.ist(w, hh), 'Panorama ' + w + '×' + hh);
  for (const [w, hh] of [[4000, 3000], [3000, 2000], [1920, 1080], [2000, 1000], [3000, 12000], [0, 0], [null, 10], [10, undefined]]) ok(!P.ist(w, hh), 'kein Panorama ' + w + '×' + hh);
  ok(P.ist({ w: 6000, h: 1200 }) && !P.ist({ w: 6000, h: 1200, video: true }) && !P.ist({}), 'als Objekt, Video nie');
  ok(P.GRENZE === 2.2, 'Grenze 2,2');
  // Verfall: 1 h und 11 h offen, 13 h und 2 Tage verfallen; kein Start, kaputter Start und Start weit in der Zukunft nicht offen
  ok(P.offen({ ts: now - H }, now) && P.offen({ ts: now - 11 * H }, now) && P.offen({ ts: now - 60000 }, now), 'innerhalb von 12 h offen');
  ok(!P.offen({ ts: now - 13 * H }, now) && !P.offen({ ts: now - 48 * H }, now), 'nach 12 h verfallen');
  ok(P.verfallen({ ts: now - 13 * H }, now) && !P.verfallen({ ts: now - H }, now) && !P.verfallen({}, now) && !P.verfallen(null, now), 'verfallen nur bei vorhandenem, altem Start');
  ok(!P.offen(null, now) && !P.offen({}, now) && !P.offen({ ts: 0 }, now) && !P.offen({ ts: 'x' }, now), 'ohne Start nichts offen');
  ok(!P.offen({ ts: now + 2 * H }, now) && P.offen({ ts: now + 60000 }, now), 'Zukunft: nur kleine Uhrabweichung zählt');
  ok(P.offen({ ts: Date.now() - H }), 'ohne now: jetzt');
  // Rückfall: ohne Aufnahmezeit (exif false) Zeit und Ort des Kamera-Starts; mit Zeit oder alter Hülle (exif fehlt) unverändert; GPS im Bild bleibt
  const pend = { ts: now - 2 * H, lat: 47.5, lon: 11.2 };
  const r = P.rueckfall([{ id: 'a', ts: 5, exif: false }, { id: 'b', ts: 7, exif: true }, { id: 'c', ts: 9 }, { id: 'd', ts: 0, exif: false, lat: 46, lon: 10 }], pend);
  ok(r[0].ts === pend.ts && r[0].lat === 47.5 && r[0].lon === 11.2 && r[0].pos === 'start', 'ohne Zeit: Start als Rückfall ' + JSON.stringify(r[0]));
  ok(r[1].ts === 7 && r[1].lat == null && r[2].ts === 9 && r[2].lat == null, 'mit Zeit bzw. ohne Angabe unverändert');
  ok(r[3].ts === pend.ts && r[3].lat === 46 && !r[3].pos, 'Position aus dem Bild bleibt');
  const r2 = P.rueckfall([{ id: 'e', ts: 3, exif: false }], { ts: now });
  ok(r2[0].ts === now && r2[0].lat == null, 'Start ohne Position: nur die Zeit');
  ok(P.rueckfall([{ id: 'f', ts: 3, exif: false }], {})[0].ts === 3 && P.rueckfall(null, pend).length === 0, 'ohne Start nichts ändern');
}

/* ---------- 2.9.0 Videos (calc-video.js): Dauer „m:ss“, Aufnahmelänge → Sekunden, Speicherangabe ---------- */
{
  const V = require(W + 'calc-video.js');
  for (const [ms, s] of [[7000, '0:07'], [125000, '2:05'], [760000, '12:40'], [3723000, '1:02:03'], [59600, '1:00'], [400, '0:01'], [1499, '0:01'], [1500, '0:02']]) ok(V.dauer(ms) === s, 'Dauer ' + ms + ' → ' + V.dauer(ms));
  ok(V.dauer(0) === '' && V.dauer(null) === '' && V.dauer(undefined) === '' && V.dauer(-5) === '' && V.dauer('x') === '', 'unbekannte Dauer: leer');
  ok(V.dauerText(125000) === 'Video, 2 Minuten 5 Sekunden' && V.dauerText(60000) === 'Video, 1 Minute' && V.dauerText(0) === 'Video', 'vorlesbare Dauer');
  ok(V.limitSek('30') === 30 && V.limitSek('120') === 120 && V.limitSek('300') === 300 && V.limitSek('0') === 0 && V.limitSek(300) === 300, 'Aufnahmelänge');
  ok(V.limitSek(undefined) === 120 && V.limitSek('') === 120 && V.limitSek('45') === 120 && V.limitSek(null) === 120, 'unbekannt: 2 Minuten');
  ok(V.VORGABE === '120' && V.LIMITS.length === 4 && V.LIMITS.map(l => l[0]).join() === '30,120,300,0', 'Auswahl wie in VideoPlan.limitSeconds');
  const s1 = V.speicher({ photos: 10, photoBytes: 5e6, videos: 2, videoBytes: 7e7, bytes: 7.5e7, vids: { a1v: 3e7 } });
  ok(s1.fotos === 10 && s1.fotoBytes === 5e6 && s1.videos === 2 && s1.videoBytes === 7e7 && s1.vids.a1v === 3e7, 'Speicher getrennt');
  const s2 = V.speicher({ photos: 12, bytes: 9e6 });
  ok(s2.fotos === 12 && s2.fotoBytes === 9e6 && s2.videos === null && Object.keys(s2.vids).length === 0, 'alte Hülle: Videos unbekannt');
  ok(V.speicher(null) === null && V.speicher('x') === null, 'ohne Angabe');
}

/* ---------- 2.21.0 Auf neue Version prüfen (calc-update.js): Versionen lesen und vergleichen, GitHub-Antwort auswerten, Abstand, Hinweis ---------- */
{
  const U = require(W + 'calc-update.js'), H = 3600000, t0 = day(2026, 11, 27, 10);
  ok(U.lesen('v2.20.2').join('.') === '2.20.2' && U.lesen('2.21').join('.') === '2.21.0' && U.lesen(' V3.0.1 ').join('.') === '3.0.1', 'Versionen lesen');
  for (const s of ['', null, undefined, 5, 'abc', 'v2', '2.21.0-rc1', '2.21.0.1', '2.x.0', 'latest', '2..1', '99999.1.1', {}]) ok(U.lesen(s) === null, 'kein Versionsschrott: ' + JSON.stringify(s));
  ok(U.vergleich('2.20.2', 'v2.21.0') === -1 && U.vergleich('2.21.0', '2.21.0') === 0 && U.vergleich('2.21.1', '2.21.0') === 1, 'Vergleich');
  ok(U.vergleich('2.9.0', '2.10.0') === -1 && U.vergleich('2.20.2', '2.3.9') === 1 && U.vergleich('3.0.0', '2.99.99') === 1, 'numerisch, nicht als Text');
  ok(U.vergleich('test', '2.21.0') === null && U.neuer('test', '2.21.0') === false && U.neuer('2.20.2', 'quatsch') === false, 'unlesbar: nie neuer');
  ok(U.neuer('2.20.2', 'v2.21.0') && !U.neuer('2.21.0', 'v2.21.0') && !U.neuer('2.21.1', 'v2.21.0') && !U.neuer('2.20.2', '2.21.0-beta'), 'neuer / gleich / älter / Vorabversion');
  const A = (o, st) => U.auswerten({ status: st == null ? 200 : st, body: typeof o === 'string' ? o : JSON.stringify(o) });
  const gut = A({ tag_name: 'v2.21.0', html_url: 'https://github.com/hilde0407/mein-tourentagebuch/releases/tag/v2.21.0', body: '## Neu\r\n- **Updates** prüfen\n\n- zweite Zeile' });
  ok(gut.ok && gut.latest === '2.21.0' && gut.url === 'https://github.com/hilde0407/mein-tourentagebuch/releases/tag/v2.21.0' && gut.notes === 'Neu\nUpdates prüfen\nzweite Zeile', 'Antwort ausgewertet: ' + JSON.stringify(gut));
  ok(A({ tag_name: 'v2.21.0', html_url: 'https://boese.example/x' }).url === 'https://github.com/hilde0407/mein-tourentagebuch/releases/tag/v2.21.0', 'fremder Verweis wird ersetzt');
  ok(A({ tag_name: 'v2.21.0', html_url: 'javascript:alert(1)' }).url.startsWith(U.SEITE), 'kein javascript:-Verweis');
  ok(!A({ tag_name: 'v2.21.0' }, 403).ok && !A({}, 429).ok && !A({ tag_name: 'v2.21.0' }, 500).ok && !A('<html>', 200).ok && !A('null').ok && !A('[]').ok && !A({ tag_name: 'v9.9.9', prerelease: true }).ok && !A({ tag_name: 'v9.9.9', draft: true }).ok && !A({ tag_name: 'nightly' }).ok, 'Fehler, Rate-Limit, Schrott, Entwurf, Vorabversion: nichts');
  ok(!U.auswerten(null).ok && !U.auswerten({}).ok && !U.auswerten({ status: 200, body: 5 }).ok, 'ohne Antwort: nichts');
  ok(A({ tag_name: '2.21.0', body: 'x'.repeat(900) }).notes.length <= 410, 'Änderungen gekürzt');
  ok(U.faellig(null, t0) && U.faellig(0, t0) && !U.faellig(t0 - 11.9 * H, t0) && U.faellig(t0 - 12 * H, t0) && U.faellig(t0 + 5 * H, t0), 'alle 12 Stunden; falsche Uhr zählt als fällig');
  const st = { latest: '2.21.0' };
  ok(U.zeigen('2.20.2', st, '') && U.zeigen('2.20.2', st, undefined) && U.zeigen('2.20.2', st, 'Schrott'), 'Hinweis bei neuer Version');
  ok(!U.zeigen('2.21.0', st, '') && !U.zeigen('2.22.0', st, '') && !U.zeigen('2.20.2', null, '') && !U.zeigen('test', st, ''), 'kein Hinweis bei gleicher, älterer, fehlender, unlesbarer Version');
  ok(!U.zeigen('2.20.2', st, '2.21.0') && !U.zeigen('2.20.2', st, 'v2.21.0') && U.zeigen('2.20.2', { latest: '2.21.1' }, '2.21.0') && U.zeigen('2.20.2', { latest: '2.22.0' }, '2.21.0'), '„Später“ gilt nur bis eine noch neuere Version kommt');
}

/* ---------- 2.10.0 Sicherung (calc-sicherung.js): Tage seit, eine Erinnerungszeile für Touren und Medien, Texte, Fortschritt, „einmal am Tag“ ---------- */
{
  const S = require(W + 'calc-sicherung.js'), D = 86400000, now = day(2026, 11, 22, 10);
  ok(S.tageSeit(null, now) === null && S.tageSeit(0, now) === null && S.tageSeit(now - 3.9 * D, now) === 3 && S.tageSeit(now + 5000, now) === 0, 'Tage seit');
  ok(S.groesse(0) === '0,0 MB' && S.groesse(419430) === '0,4 MB' && S.groesse(12.4 * 1048576) === '12 MB' && S.groesse(1.6 * 1073741824) === '1,6 GB', 'Größe ' + S.groesse(419430));
  ok(S.neuZeile(5, 12 * 1048576, now - D) === '5 neue Dateien seit der letzten Medien-Sicherung (12 MB)', S.neuZeile(5, 12 * 1048576, now - D));
  ok(S.neuZeile(1, 1048576, now - D) === '1 neue Datei seit der letzten Medien-Sicherung (1,0 MB)' && S.neuZeile(0, 0, now - D) === 'Keine neuen Dateien seit der letzten Medien-Sicherung', 'Einzahl / nichts neu');
  ok(S.neuZeile(3, 3 * 1048576, null) === '3 Dateien noch nicht gesichert (3,0 MB)' && S.neuZeile(0, 0, null) === 'Keine Fotos oder Videos vorhanden', 'nie gesichert');
  const E = o => S.erinnerung(Object.assign({ touren: 5, letzteTouren: now, medienNeu: 0, medienBytes: 0, letzteMedien: null, jetzt: now, tage: 14, spaeter: 0 }, o));
  ok(!E({}).zeigen, 'alles frisch, keine neuen Medien: nichts');
  // nur Touren (wie bis 2.9.1, gleiche Texte)
  ok(E({ letzteTouren: null }).text === 'Noch keine Sicherung gemacht' && E({ letzteTouren: null }).art === 'touren', 'Touren nie gesichert');
  ok(E({ letzteTouren: now - 23 * D }).text === 'Letzte Sicherung vor 23 Tagen' && !E({ letzteTouren: now - 14 * D }).zeigen && E({ letzteTouren: now - 14 * D - 60000 }).zeigen, 'Touren: Schwelle 14');
  ok(!E({ touren: 0, letzteTouren: null }).zeigen, 'ohne Touren keine Touren-Zeile');
  ok(E({ letzteTouren: now - 1.5 * D, tage: 1 }).text === 'Letzte Sicherung vor 1 Tag', 'Einzahl Tag');
  // Gleiche Ergebnisse wie die alte Regel (calc-ziele.js) für alle Touren-Fälle
  for (const [nT, last, tg, sn] of [[5, null, 14, 0], [0, null, 14, 0], [5, now - 14 * D, 14, 0], [5, now - 23 * D, 14, 0], [5, now - 8 * D, 7, 0], [5, now - 99 * D, 0, 0], [5, now - 30 * D, 14, now + 1000], [5, now - 30 * D, '14', 0], [5, now - 30 * D, '', 0]]) {
    const a = Z.sicherungHinweis(nT, last, now, tg, sn), b = S.erinnerung({ touren: nT, letzteTouren: last, jetzt: now, tage: tg, spaeter: sn });
    ok(a.zeigen === b.zeigen && (!a.zeigen || a.text === b.text), 'wie bisher: ' + JSON.stringify([nT, last && (now - last) / D, tg, !!sn]));
  }
  // nur Medien
  const m1 = E({ medienNeu: 5, medienBytes: 12 * 1048576 });
  ok(m1.zeigen && m1.art === 'medien' && m1.text === 'Fotos und Videos noch nie gesichert' && m1.sub.startsWith('5 Dateien noch nicht gesichert (12 MB)'), 'Medien nie gesichert: ' + JSON.stringify(m1));
  const m2 = E({ medienNeu: 2, medienBytes: 2097152, letzteMedien: now - 20 * D });
  ok(m2.art === 'medien' && m2.text === 'Fotos und Videos: letzte Sicherung vor 20 Tagen' && m2.sub.startsWith('2 neue Dateien seit der letzten Medien-Sicherung (2,0 MB)'), 'Medien 20 Tage: ' + m2.text);
  ok(!E({ medienNeu: 0, letzteMedien: now - 99 * D }).zeigen, 'alte Medien-Sicherung, aber nichts Neues: nichts');
  ok(!E({ medienNeu: 3, letzteMedien: now - 10 * D }).zeigen, 'Medien unter der Schwelle');
  // beide fällig: die ältere; Gleichstand und „nie“ beider: Touren
  ok(E({ letzteTouren: now - 30 * D, medienNeu: 1, letzteMedien: now - 20 * D }).art === 'touren', 'Touren älter');
  ok(E({ letzteTouren: now - 20 * D, medienNeu: 1, letzteMedien: now - 30 * D }).art === 'medien', 'Medien älter');
  ok(E({ letzteTouren: now - 20 * D, medienNeu: 1, letzteMedien: null }).art === 'medien', 'Medien nie: älter als jede Touren-Sicherung');
  ok(E({ letzteTouren: null, medienNeu: 1, letzteMedien: null }).art === 'touren' && E({ letzteTouren: now - 20 * D, medienNeu: 1, letzteMedien: now - 20 * D }).art === 'touren', 'Gleichstand: Touren');
  // Aus und „Später“ gelten für beide
  ok(!E({ tage: 0, letzteTouren: null, medienNeu: 9 }).zeigen && !E({ tage: '', medienNeu: 9 }).zeigen, 'Erinnerung aus');
  ok(!E({ spaeter: now + 1, medienNeu: 9 }).zeigen && E({ spaeter: now - 1, medienNeu: 9 }).zeigen, '„Später“ für beide');
  ok(E({ tage: '7', medienNeu: 1, letzteMedien: now - 8 * D }).zeigen && !E({ tage: 30, medienNeu: 1, letzteMedien: now - 8 * D }).zeigen, 'Schwelle 7 / 30');
  // einmal am Tag automatisch
  ok(S.tagKey(day(2026, 1, 5, 0)) === '2026-01-05' && S.tagKey(day(2026, 12, 31, 23)) === '2026-12-31', 'örtliches Datum');
  ok(S.autoName(now) === 'Tourentagebuch-Auto-2026-11-22.mtl', 'Name ' + S.autoName(now));
  ok(S.autoFaellig(true, true, '', now) && S.autoFaellig(true, true, '2026-11-21', now) && !S.autoFaellig(true, true, '2026-11-22', now), 'einmal am Tag');
  ok(!S.autoFaellig(false, true, '', now) && !S.autoFaellig(true, false, '', now) && !S.autoFaellig(true, '', '', now), 'aus / ohne Ordner nie');
  ok(S.autoFaellig(true, true, '2026-11-22', day(2026, 11, 23, 0) + 60000), 'nach Mitternacht wieder');
  // Fortschritt und Ergebnis
  const MB = 1048576;
  const f1 = S.fortschritt({ kind: 'backup', running: true, done: 300 * MB, total: 1200 * MB, part: 1, parts: 2 });
  ok(Math.abs(f1.anteil - 0.25) < 1e-9 && f1.text === 'Teil 1 von 2 · 150 MB von 600 MB · 25 %', f1.text);
  ok(S.fortschritt({ kind: 'backup', done: 0, total: 0, parts: 1 }).text === '0,0 MB von 0,0 MB · 0 %' && S.fortschritt(null).anteil === 0, 'Anfang');
  ok(S.fortschritt({ kind: 'restore', done: 50, total: 200, file: 2, files: 3 }).text === 'Datei 2 von 3 · 25 %' && S.fortschritt({ kind: 'restore', done: 5, total: 2 }).anteil === 1, 'Wiederherstellen');
  ok(S.fortschritt({ kind: 'restore', phase: 'vorschau' }).text === 'Vorschaubilder werden geprüft …', 'Vorschaubilder');
  ok(S.ergebnis({ kind: 'backup', result: { files: 12, bytes: 40 * MB, parts: 1, folder: 'Documents/Sicherung' } }) === 'Gesichert: 12 Dateien (40 MB) in „Documents/Sicherung“', 'Ergebnis Sichern');
  ok(S.ergebnis({ kind: 'backup', result: { files: 3, bytes: 3 * MB, parts: 2 } }) === 'Gesichert: 3 Dateien (3,0 MB) in 2 Teilen', 'in Teilen');
  ok(S.ergebnis({ kind: 'backup', cancelled: true }) === 'Abgebrochen. Es wurde nichts gespeichert.' && S.ergebnis({ kind: 'backup', error: 'voll' }) === 'Sichern nicht möglich: voll', 'Abbruch / Fehler');
  ok(S.ergebnis({ kind: 'restore', result: { restored: 3, existing: 1, rejected: 2, thumbs: 1, bad: 1 } }) === '3 Dateien wiederhergestellt · 1 schon vorhanden · 2 abgelehnt (unsichere Namen) · 1 Sicherung nicht lesbar · 1 Vorschaubild neu erstellt', 'Ergebnis Wiederherstellen');
  ok(S.ergebnis({ kind: 'restore', cancelled: true, result: { restored: 2, cancelled: true } }) === 'Abgebrochen · 2 Dateien wiederhergestellt', 'Wiederherstellen abgebrochen');
  ok(S.ergebnis({ kind: 'backup', cancelled: true, result: { files: 4, parts: 1 } }) === 'Abgebrochen. Fertige Teile bleiben gültig.', 'Sichern nach einem Teil abgebrochen');
}

/* ---------- 2.8.1 Tourenkarte (calc-kartenpunkte.js): Startpunkte, Raster-Gruppen, Jahresfilter, Linien-Zoom, Ausschnitt ---------- */
{
  const K = require(W + 'calc-kartenpunkte.js');
  // Startpunkt: gespeicherte Lage, sonst erster Punkt mit Position, sonst keiner
  ok(JSON.stringify(K.startpunkt({ lat: 28.1, lon: -15.4 }, [{ lat: 1, lon: 2 }])) === '{"lat":28.1,"lon":-15.4}', 'Startpunkt aus der Tour');
  ok(JSON.stringify(K.startpunkt({ lat: null, lon: null }, [{ lat: null, lon: null }, { lat: 47.1, lon: 11.2 }])) === '{"lat":47.1,"lon":11.2}', 'Startpunkt: erster Punkt mit Position');
  ok(K.startpunkt({}, []) === null && K.startpunkt(null, null) === null && K.startpunkt({ lat: 95, lon: 0 }, [{ lat: NaN, lon: 1 }]) === null, 'ohne Position kein Startpunkt');
  const P = (lat, lon, id, start) => ({ lat, lon, id, start: start || Date.UTC(2024, 5, 1, 10) });
  // Eine Tour: in jeder Zoomstufe genau eine Gruppe mit n = 1
  for (const z of [0, 3, 9, 18]) { const g = K.gruppieren([P(47.5, 11.2, 'a')], z); ok(g.length === 1 && g[0].n === 1 && g[0].lat === 47.5 && g[0].punkte[0].id === 'a', 'eine Tour, Zoom ' + z); }
  ok(K.gruppieren([], 5).length === 0 && K.gruppieren(null, 5).length === 0 && K.gruppieren([{ lat: null, lon: 3 }], 5).length === 0, 'leer bzw. ohne Position: keine Gruppe');
  // Alle am selben Ort: auch im höchsten Zoom eine Gruppe, Rahmen ohne Ausdehnung
  const gleich = Array.from({ length: 25 }, (_, i) => P(28.05, -15.6, 's' + i));
  for (const z of [2, 12, 19]) { const g = K.gruppieren(gleich, z); ok(g.length === 1 && g[0].n === 25 && g[0].sued === g[0].nord && g[0].west === g[0].ost, 'selber Ort, Zoom ' + z); }
  ok(K.spanneKm(gleich) === 0, 'selber Ort: Spanne 0');
  // Weltweit verteilt: bei Zoom 2 mehrere Gruppen (Kontinente getrennt, Nachbarn in Europa zusammen), bei Zoom 12 jede Tour einzeln
  const welt = [P(47.5, 11.2, 'alpen1'), P(47.45, 11.3, 'alpen2'), P(47.6, 11.0, 'alpen3'), P(28.0, -15.6, 'gc1'), P(28.1, -15.5, 'gc2'), P(-33.9, 151.2, 'sydney'), P(40.7, -74.0, 'ny'), P(64.1, -21.9, 'island'), P(-13.2, -72.5, 'peru'), P(35.36, 138.7, 'fuji')];
  const g2 = K.gruppieren(welt, 2), g12 = K.gruppieren(welt, 12);
  ok(g2.reduce((s, g) => s + g.n, 0) === 10 && g12.reduce((s, g) => s + g.n, 0) === 10, 'jede Tour genau einmal gezählt');
  const alpen = g2.find(g => g.punkte.some(p => p.id === 'alpen1'));
  ok(alpen.n === 3 && g2.length >= 6 && g2.length <= 8, 'Zoom 2: Alpen als eine Gruppe, insgesamt ' + g2.length + ' Gruppen');
  ok(g2.find(g => g.punkte.some(p => p.id === 'sydney')).n === 1 && g2.find(g => g.punkte.some(p => p.id === 'gc1')).n === 2, 'Zoom 2: Sydney allein, Gran Canaria zu zweit');
  ok(g12.length === 10, 'Zoom 12: alle einzeln (' + g12.length + ')');
  ok(alpen.sued === 47.45 && alpen.nord === 47.6 && alpen.west === 11.0 && alpen.ost === 11.3 && Math.abs(alpen.lat - 47.516667) < 1e-5, 'Rahmen und Mitte der Gruppe');
  ok(K.gruppieren(welt, 2).map(g => g.punkte[0].id).join() === g2.map(g => g.punkte[0].id).join() && g2[0].punkte[0].id === 'alpen1', 'Reihenfolge stabil');
  // Mehr Zoom → nie weniger Gruppen; größere Zellen → nie mehr Gruppen (bei 2^k-Vielfachen der Zelle exakt verschachtelt)
  let vor = 0; for (let z = 0; z <= 14; z++) { const n = K.gruppieren(welt, z).length; ok(n >= vor, 'Zoom ' + z + ': ' + n + ' Gruppen ≥ ' + vor); vor = n; }
  ok(K.gruppieren(welt, 6, 80).length <= K.gruppieren(welt, 6, 40).length && K.gruppieren(welt, 6, 0).length === K.gruppieren(welt, 6).length, 'Zellgröße');
  // Datumsgrenze und Pole: ganz links und ganz rechts getrennte Gruppen, keine Fehler bei ±90°
  ok(K.gruppieren([P(0, -179.99, 'w'), P(0, 179.99, 'o'), P(90, 0, 'n'), P(-90, 0, 's')], 3).length === 4, 'Datumsgrenze und Pole');
  // Jahresfilter: wirkt auf die Punkte, leer = alle, Zahl und Text
  const tj = [P(47, 11, 'j1', new Date(2023, 0, 1, 0, 30).getTime()), P(47, 11, 'j2', new Date(2023, 11, 31, 23, 30).getTime()), P(28, -15, 'j3', new Date(2024, 6, 1).getTime()), { id: 'ohne' }];
  ok(K.jahrFilter(tj, '2023').map(t => t.id).join() === 'j1,j2' && K.jahrFilter(tj, 2024).map(t => t.id).join() === 'j3', 'Jahresfilter (Ortszeit, Jahresgrenzen)');
  ok(K.jahrFilter(tj, '').length === 4 && K.jahrFilter(tj, null).length === 4 && K.jahrFilter(tj, '1999').length === 0 && K.jahrFilter(null, '').length === 0, 'kein Filter bzw. leeres Jahr');
  ok(K.gruppieren(K.jahrFilter(tj, '2023'), 2).length === 1 && K.gruppieren(K.jahrFilter(tj, '2023'), 2)[0].n === 2, 'Jahresfilter wirkt auf die Gruppen');
  // Spanne und Linien-Zoom: Alpen (unter 1000 km) wie bisher, weltweit erst ab Zoom 9
  ok(Math.abs(K.km({ lat: 52.52, lon: 13.405 }, { lat: 48.137, lon: 11.575 }) - 504) < 5 && K.km({ lat: 47.5, lon: 11.2 }, { lat: 28.0, lon: -15.6 }) > 3000, 'Entfernung Berlin–München ≈ 504 km, Alpen–Gran Canaria über 3000 km');
  ok(K.spanneKm(welt.slice(0, 3)) < 50 && K.spanneKm(welt) > 10000 && K.spanneKm([P(47.5, 11.2)]) === 0, 'Spanne');
  ok(K.linienAb(300, 7) === 7 && K.linienAb(300, 11) === 9 && K.linienAb(1000, 6) === 6 && K.linienAb(1001, 6) === 9 && K.linienAb(5000, 2) === 9 && K.linienAb(10, 3) === 5 && K.linienAb(10, NaN) === 9, 'Linien-Zoom');
  // Ausschnitt: Rahmen [süd, west, nord, ost] schneidet { s, w, n, e }; Zählen der Punkte darin
  const v = { s: 27.5, w: -16, n: 28.5, e: -15 };
  ok(K.imAusschnitt([27.9, -15.7, 28.0, -15.6], v) && K.imAusschnitt([28.4, -15.1, 29, -14], v) && !K.imAusschnitt([47, 11, 47.5, 11.5], v) && !K.imAusschnitt(null, v), 'Rahmen im Ausschnitt');
  ok(K.zaehlen(welt, v) === 2 && K.zaehlen(welt, { s: -90, w: -180, n: 90, e: 180 }) === 10 && K.zaehlen([], v) === 0, 'Touren im Ausschnitt zählen');
  ok(K.anzahlText(0) === 'Keine Touren' && K.anzahlText(1) === '1 Tour' && K.anzahlText(12) === '12 Touren' && K.anzahlText(1234) === '1.234 Touren', 'Anzahl als Text');
  // Schriftfarbe auf Gruppen: jede Sportfarbe mindestens 4,5 : 1, helle eigene Farben bekommen dunkle Schrift
  for (const c of ['#2e7d32', '#e65100', '#1565c0', '#6a1b9a', '#00838f', '#c62828', '#37474f', '#3949ab', '#ad1457', '#00796b', '#4e342e', '#546e7a', '#ffeb3b', '#80deea', '#d81b60', '#888888']) {
    ok(K.kontrast(c, K.textFarbe(c)) >= 4.5 || (c === '#e65100' && K.kontrast(c, K.textFarbe(c)) >= 3), 'Schrift auf ' + c + ': ' + K.kontrast(c, K.textFarbe(c)).toFixed(2));
  }
  ok(K.textFarbe('#ffeb3b') === '#0c2526' && K.textFarbe('#1565c0') === '#ffffff' && K.textFarbe('kaputt') === '#ffffff', 'Weiß oder Dunkel');
  ok(K.haeufigste(['hike', 'bike', 'bike']) === 'bike' && K.haeufigste(['run', 'hike']) === 'run' && K.haeufigste([]) === null, 'häufigste Sportart');
  ok(K.groesse(2) === 30 && K.groesse(1000) === 46 && K.groesse(8) === 38 && K.groesse(1) === 30, 'Markergröße');
  // Viele Touren: 5000 Startpunkte in jedem Zoom schnell gruppiert
  const viel = Array.from({ length: 5000 }, (_, i) => P(-60 + (i * 7919 % 12000) / 100, -180 + (i * 104729 % 36000) / 100, 'v' + i));
  const t0 = cpu(); for (let z = 0; z <= 18; z++) K.gruppieren(viel, z); const ms = cpu() - t0;
  ok(ms < 3000, '5000 Touren × 19 Zoomstufen in ' + ms + ' ms');
}

/* ---------- 2.15.0 Schalter „Mit Meine Touren zusammenarbeiten“ (calc-mt.js): Bestand oder neu, Texte bei Aus ohne Meine Touren, Reihenfolge, Fehler ---------- */
{
  const M = require(W + 'calc-mt.js'), AB = require(W + 'calc-abgleich.js'), D = require(W + 'calc-doppelt.js');
  const RX = /meine\s*touren|betrachter|tailscale/i;
  // Verbindung
  ok(M.verbunden({ token: 'x' }) && M.verbunden({ open: true }) && !M.verbunden({ base: 'https://a' }) && !M.verbunden(null), 'verbunden');
  ok(M.eingerichtet({ base: 'https://a', name: 'V' }) && !M.eingerichtet(null) && !M.eingerichtet({}), 'eingerichtet (auch nach „Verbindung trennen“)');
  // Bestand: kv „mt“ oder Touren mit Bezug → an, keine Frage; sonst Frage
  const neu = { aktiv: false, wahl: 'offen', frage: true }, bestand = { aktiv: true, wahl: 'auto', frage: false };
  A.deepStrictEqual(M.entscheidung(null, []), neu); n++;
  A.deepStrictEqual(M.entscheidung(undefined, [{ src: 'file' }, { src: 'komoot', srcId: 'komoot:1' }]), neu); n++;
  A.deepStrictEqual(M.entscheidung({ base: 'https://mt', token: 't' }, []), bestand); n++;
  A.deepStrictEqual(M.entscheidung({ base: 'https://mt', name: 'V' }, []), bestand); n++;
  for (const t of [{ src: 'mt' }, { mtId: '5' }, { zMt: 1 }, { mtSent: 1700000000000 }, { srcId: 'mt:9' }, { alias: ['zepp:1', 'mt:3'] }]) { A.deepStrictEqual(M.entscheidung(null, [{ src: 'file' }, t]), bestand, JSON.stringify(t)); n++; }
  ok(!M.beruehrt({ src: 'file', srcId: 'file:mt.gpx', alias: ['komoot:mt'] }) && !M.beruehrt(null), 'kein Bezug: Datei mit „mt“ im Namen');
  ok(M.frage('offen') && !M.frage('') && !M.frage('ja') && !M.frage('nein') && !M.frage('auto'), 'Frage nur bei „offen“');
  // Zahlen: nur bei An und angeglichen
  ok(M.zahlenGelten({ zMt: 1 }, true) && !M.zahlenGelten({ zMt: 1 }, false) && !M.zahlenGelten({}, true), 'Zahlen aus Meine Touren nur bei An');
  // Texte: bei Aus neutral, bei An wie bisher
  for (const an of [false, true]) {
    const tx = [M.importSub(an), M.keineQuelle(an), M.aufstiegNeu(3, an), M.aufstiegNeu(1, an), M.skiNeu(2, an), M.sterneZusatz({ starsMt: 4 }, an), M.umschaltText(an)];
    ok(an ? tx.slice(0, 6).every(x => RX.test(x)) : tx.every(x => !RX.test(x)), (an ? 'An' : 'Aus') + ': Texte ' + JSON.stringify(tx));
  }
  ok(M.aufstiegNeu(1, false) === 'Aufstieg neu berechnet. 1 Tour geändert.' && M.aufstiegNeu(3, true) === 'Aufstieg neu berechnet – gleiche Rechnung wie in Meine Touren. 3 Touren geändert.', 'Aufstieg-Hinweis');
  ok(M.sterneZusatz({ starsMt: 4, starsMan: true }, true) === '' && M.sterneZusatz({ starsMt: 4 }, true) === ' · aus Meine Touren', 'Sterne-Herkunft');
  ok(M.importSub(false) === 'Dateien, Komoot, Strava, Zepp, Garmin', 'Importzeile bei Aus');
  // Reihenfolge „Alles abgleichen“: bei Aus ohne Meine Touren, Zepp → Komoot bleibt
  A.deepStrictEqual(M.reihenfolge(AB.REIHENFOLGE, false), ['zepp', 'komoot']); n++;
  A.deepStrictEqual(M.reihenfolge(AB.REIHENFOLGE, true), ['zepp', 'komoot', 'mt']); n++;
  // Wanderführer aus Meine Touren: Pfad und Fehler
  ok(M.fuehrerPfad(false) === '/api/guides/export' && M.fuehrerPfad(true) === '/api/guides/export?cover=1', 'Pfad Wanderführer-Export');
  ok(/3\.56\.0/.test(M.fuehrerFehler(403)) && /3\.56\.0/.test(M.fuehrerFehler(404)) && /HTTP 500/.test(M.fuehrerFehler(500)) && /HTTP 418/.test(M.fuehrerFehler(418)), 'Fehlertexte Wanderführer');
  // Server-Format (Meine Touren 3.56.0) wird von FuehrerDatei.lies/plane toleriert: key, mt_id, app, erstellt, cover_v, gewandert
  const FDm = require(W + 'calc-fuehrer-datei.js');
  const srv = { format: 'tourentagebuch-wanderfuehrer', version: 1, app: 'Meine Touren 3.56.0', erstellt: '2026-11-22T14:03:00+01:00', buecher: [{ id: 'mt-3f2a1b2c', key: 'Rosner Testgebirge', name: 'Rosner Testgebirge', cover_v: null,
    touren: [{ id: 't1', ord: 1, mt_id: 12, title: '2 Tour 2', km: 4.0, up: 210, f: '', pts: { la: [4752000, 50, 50], lo: [1100000, 40, 40] }, gewandert: [{ datum: '2026-11-19', name: 'Meine Runde am See' }] }] }] };
  const dm = FDm.lies(JSON.stringify(srv));
  ok(dm.defekt === 0 && dm.buecher.length === 1 && dm.buecher[0].id === 'mt-3f2a1b2c' && dm.buecher[0].touren[0].punkte.length === 3 && Math.abs(dm.buecher[0].touren[0].punkte[2].lat - 47.521) < 1e-9, 'Serverformat gelesen');
  const pm = FDm.plane([], dm, {}, () => 'neu1');
  ok(pm.nNeu === 1 && pm.nTouren === 1 && pm.neu[0].buch.id === 'mt-3f2a1b2c' && FDm.zusammenfassung(pm) === '1 neues Buch', 'Serverformat: Plan');
  const pm2 = FDm.plane([pm.neu[0].buch], dm, {}, () => 'neu2');
  ok(pm2.nTouren === 0 && pm2.schon === 1, 'zweites Holen: nichts doppelt');
  // Doppelte zusammenführen: bei Aus bleibt die eigene Rechnung, die Werte aus Meine Touren kommen mit
  const keep = { id: 'k', srcId: 'zepp:1', up: 300, down: 290, dist: 5000 }, drop = { id: 'd', srcId: 'mt:7', upMt: 333, downMt: 320, distMt: 5100, zMt: 1 };
  const zAn = D.zusammen(keep, drop, {}), zAus = D.zusammen(keep, drop, { mt: false });
  ok(zAn.up === 333 && zAn.dist === 5100 && zAn.upSrc === 'mt', 'Zusammenführen bei An: Zahlen aus Meine Touren');
  ok(zAus.up === 300 && zAus.dist === 5000 && zAus.upSrc === undefined && zAus.upMt === 333 && zAus.zMt === 1 && zAus.mtId === '7', 'Zusammenführen bei Aus: eigene Rechnung, Werte gespeichert');
}

/* ---------- Mit Meine Touren neu verbinden (calc-neuverbinden.js, 2.64.2) ---------- */
{
  const NV = require(W + 'calc-neuverbinden.js'), AB = require(W + 'calc-abgleich.js');
  const acc = { base: 'https://mt.test', token: 'k', role: 'user' }, t0 = new Date(2026, 7, 12, 9, 10).getTime();      // Ortszeit (Europe/Berlin)
  const tr = x => Object.assign({ id: 'a', name: 'Wanderung Hochalm', status: 'done', timed: true, start: t0, end: t0 + 4 * 3600000, dur: 14400, dist: 11000, sport: 'hike', mtId: 'g111', src: 'file' }, x);
  const sv = (id, x) => Object.assign({ id, name: 'Wanderung Hochalm', sport: 'hike', start_ts: t0 / 1000 + 300, end_ts: t0 / 1000 + 300 + 4 * 3600 - 600, dur_s: 14400, dist_m: 11400 }, x);
  const o = { sportGleich: AB.sportGleich }, AB2 = x => ({ touringbicycle: 'bike' }[x] || x);
  // Sichtbarkeit: nur bei Verbindung, eigener Kennung und nachgewiesen toter Verknüpfung (zur selben Kennung)
  const tot = { a: { id: 'g111', ts: 1 } };
  A.strictEqual(NV.sichtbar(tr(), acc, tot), true); A.strictEqual(NV.sichtbar(tr(), acc, {}), false, 'nicht nachgewiesen'); A.strictEqual(NV.sichtbar(tr(), acc, { a: { id: 'g999' } }), false, 'Marke einer früheren Kennung');
  A.strictEqual(NV.sichtbar(tr(), null, tot), false); A.strictEqual(NV.sichtbar(tr({ mtId: null }), acc, tot), false); A.strictEqual(NV.sichtbar(tr({ src: 'mt', srcId: 'mt:g111' }), acc, tot), false); A.strictEqual(NV.sichtbar(tr({ status: 'planned' }), acc, tot), false); n += 7;
  // Beweis nur bei „Tour nicht gefunden“ (tot), nie bei Netzfehler, abgelaufener Anmeldung, 403, altem Server (404 ohne Text)
  A.strictEqual(NV.beweistTot({ tot: true, dauerhaft: true }), true); A.strictEqual(NV.beweistTot({ message: 'Netz', wieder: true }), false); A.strictEqual(NV.beweistTot({ dauerhaft: true }), false);
  A.strictEqual(NV.beweistTot({ tot: true, relogin: true }), false); A.strictEqual(NV.beweistTot({ tot: true, verboten: true }), false); A.strictEqual(NV.beweistTot(null), false); n += 6;
  // Herkunft aus der Kennung
  A.strictEqual(NV.herkunft({ id: 'z8812' }), 'Uhr'); A.strictEqual(NV.herkunft({ id: 'g1786000000' }), 'Handy'); A.strictEqual(NV.herkunft({ id: 4711 }), null); A.strictEqual(NV.herkunft({ id: 'komoot1' }), null); n += 4;
  // Bewertung: Uhr-Aufzeichnung (Start 5 min später, 400 m länger) passt gut
  { const r = NV.bewerte(tr(), sv('z1'), o); ok(r.gut && r.punkte >= 85, 'Uhr-Track passt gut: ' + r.punkte); ok(r.gruende.includes('gleiche Sportart') && r.gruende.includes('gleicher Name'), r.gruende.join()); }
  // anderer Tag: nie; derselbe Tag, aber andere Tageszeit ohne Überlappung: schwach
  A.strictEqual(NV.bewerte(tr(), sv('z2', { start_ts: t0 / 1000 + 86400 * 2, end_ts: t0 / 1000 + 86400 * 2 + 3600 }), o).moeglich, false); n++;
  { const abend = NV.bewerte(tr({ name: 'Anders' }), sv('z3', { name: 'Abendrunde', start_ts: t0 / 1000 + 9 * 3600, end_ts: t0 / 1000 + 10 * 3600, dist_m: 2000, sport: 'run' }), o); ok(!abend.gut && !abend.moeglich, 'Abendrunde passt nicht: ' + abend.punkte); }
  // Kandidaten: beste zuerst; alte Kennung und von anderer Tour belegte ausgeschlossen
  { const liste = [sv('z1'), sv('g111'), sv('z5', { name: 'Kurze Runde', dist_m: 3000, start_ts: t0 / 1000 + 1800, end_ts: t0 / 1000 + 4000 }), sv('z6'), sv('z7', { start_ts: t0 / 1000 + 86400 * 3 })];
    const lokal = [tr(), { id: 'b', mtId: 'z6' }], k = NV.kandidaten(tr(), liste, lokal, o);
    A.deepStrictEqual(k.map(x => x.id), ['z1', 'z5'], 'Kandidaten: ' + k.map(x => x.id + ':' + x.punkte)); A.strictEqual(k[0].herkunft, 'Uhr'); A.strictEqual(k[0].gut, true); n += 3;
    A.strictEqual(NV.vorauswahl(k), 'z1', 'klarer Favorit vorgewählt'); n++;
    A.strictEqual(NV.vorauswahl(NV.kandidaten(tr(), [sv('z1'), sv('z9')], [tr()], o)), null, 'zwei gleich gute: keine Vorauswahl'); n++;
    A.strictEqual(NV.vorauswahl([]), null); A.deepStrictEqual(NV.kandidaten(tr(), [], [tr()], o), []); A.strictEqual(NV.amTag(tr(), liste), 4); A.strictEqual(NV.amTag(tr({ start: 0 }), liste), 0); n += 3; }
  // über Mitternacht: Nachttour, die am Vortag begann
  { const nacht = tr({ start: new Date(2026, 7, 11, 23, 0).getTime(), end: new Date(2026, 7, 12, 2, 0).getTime(), dur: 10800 });
    ok(NV.gleicherTag(NV.spanne(nacht), NV.spanneMt(sv('z1'))), 'Nachttour reicht in den Tag'); }
  // 2.64.2: dieselbe Wanderung, zwei Aufzeichnungen (Handy hier, Uhr dort): Start 7 min später, Ende 12 min später, Strecke durch GPS-Abweichung 8 % länger, anderer Name
  { const hier = tr({ id: 'h', mtId: null, src: 'rec', name: 'Wanderung 12.08.2026', end: t0 + 4 * 3600000, dist: 11000 });
    const uhr = sv('z77', { name: 'Hochalm-Runde', start_ts: t0 / 1000 + 7 * 60, end_ts: t0 / 1000 + 4 * 3600 + 12 * 60, dist_m: 11880 });
    const r = NV.bewerte(hier, uhr, o); ok(r.gut && r.punkte >= 70, 'zwei Tracks derselben Wanderung erkannt: ' + r.punkte + ' ' + r.gruende.join());
    A.deepStrictEqual(NV.zuordnung(hier, [uhr], [hier], o).map(k => k.id), ['z77']); A.strictEqual(NV.zuordnung(hier, [uhr], [hier], o)[0].herkunft, 'Uhr'); n += 2;
    // auch mit 15 % Streckenabweichung und ohne Namensähnlichkeit noch „gut“; mit 40 % Abweichung nicht mehr sicher
    A.strictEqual(NV.bewerte(hier, sv('z77', { name: 'Ganz anders', start_ts: t0 / 1000 + 420, end_ts: t0 / 1000 + 4 * 3600 + 720, dist_m: 12650 }), o).gut, true);
    A.strictEqual(NV.bewerte(hier, sv('z77', { name: 'Ganz anders', start_ts: t0 / 1000 + 420, end_ts: t0 / 1000 + 4 * 3600 + 720, dist_m: 15400 }), o).gut, false); n += 2;
    // andere Touren am selben Tag: Abendrunde ohne Überschneidung; kurze Runde mitten in der langen Tour; Radtour zur gleichen Zeit mit anderer Länge – nie gut
    const abend = sv('g1', { name: 'Abendrunde', start_ts: t0 / 1000 + 8 * 3600, end_ts: t0 / 1000 + 9 * 3600, dist_m: 5000 }), mitten = sv('g2', { name: 'Kaffee', start_ts: t0 / 1000 + 3600, end_ts: t0 / 1000 + 5400, dist_m: 1500 }), rad = sv('g3', { name: 'Radtour', sport: 'touringbicycle', dist_m: 40000, start_ts: t0 / 1000 + 600 });
    for (const x of [abend, mitten, rad]) ok(!NV.bewerte(hier, x, Object.assign({ sportVon: AB2 }, o)).gut, 'nicht dieselbe Tour: ' + x.name + ' ' + NV.bewerte(hier, x, Object.assign({ sportVon: AB2 }, o)).punkte);
    A.deepStrictEqual(NV.zuordnung(hier, [abend, mitten], [hier], o), []); n++; }
  A.strictEqual(NV.herkunftHier({ src: 'rec' }), 'Handy'); A.strictEqual(NV.herkunftHier({ srcId: 'zepp:5' }), 'Uhr'); A.strictEqual(NV.herkunftHier({ src: 'file' }), null);
  A.strictEqual(NV.zuordenbar(tr({ mtId: null })), true); A.strictEqual(NV.zuordenbar(tr()), false); A.strictEqual(NV.zuordenbar(tr({ mtId: null, timed: false })), false); A.strictEqual(NV.zuordenbar(tr({ mtId: null, src: 'mt' })), false); n += 7;
  ok(/Zuordnung nötig/.test(NV.TEXT.zuordnungNoetig([{ herkunft: 'Uhr' }])) && /Uhr/.test(NV.TEXT.zuordnungNoetig([{ herkunft: 'Uhr' }])) && /getrennt/.test(NV.TEXT.getrennt) && /Notizen und Fotos/.test(NV.TEXT.frageVerbinden('X', { e: { name: 'Y' } }, 'h')), 'Texte 2.64.2');
  // Fotos der alten Verbindung: mtPid, das es in der neuen Tour nicht gibt, entfällt; gleiche Kennung bleibt; ohne Kennung unberührt
  { const lokal = [{ id: 'p1', mtPid: 5 }, { id: 'p2', mtPid: 6, mtGeloescht: true }, { id: 'p3' }, { id: 'v1', video: true, mtPid: 5 }, { id: 'p4', mtGeloescht: true }];
    A.deepStrictEqual(NV.verwaist(lokal, { fotos: [{ id: 5 }], videos: [] }).map(p => p.id), ['p2', 'v1', 'p4']); A.deepStrictEqual(NV.verwaist(lokal, { fotos: [], videos: [{ id: 5 }] }).map(p => p.id), ['p1', 'p2', 'p4']); n += 2; }
  // Texte
  ok(/nichts geändert/.test(NV.TEXT.erklaerung('X', 'mt.test')) && /^Mit Meine Touren neu verbinden/.test(NV.TEXT.eintrag) && /doppelt/.test(NV.TEXT.frageNeu('X', 'h', 2)) && !/doppelt/.test(NV.TEXT.frageNeu('X', 'h', 0)), 'Texte');
}

/* ---------- „Touren holen“: dieselbe Wanderung schon im Tagebuch (calc-neuverbinden.js holenKandidaten, 2.67.0) ---------- */
{
  const NV = require(W + 'calc-neuverbinden.js'), AB = require(W + 'calc-abgleich.js');
  const t0 = new Date(2026, 7, 12, 9, 10).getTime(), o = { sportGleich: AB.sportGleich };      // Ortszeit
  const hier = x => Object.assign({ id: 'h', name: 'Wanderung 12.08.2026', status: 'done', timed: true, start: t0, end: t0 + 3 * 3600000, dur: 10800, dist: 12000, sport: 'hike', src: 'rec' }, x);
  const dort = x => Object.assign({ id: 'z1', name: 'Wandern', sport: 'hike', start_ts: t0 / 1000, end_ts: t0 / 1000 + 10800, dur_s: 10800, dist_m: 12000 }, x);
  // Handy-1-s-Aufzeichnung gegen Uhr-Aufzeichnung: Start ±2–5 min, Dauer ±10 % (Pausen), Strecke ±1–3 %: immer gefunden und „gut“ (mit anderem Namen)
  let treffer = 0, gut = 0, alle = 0;
  for (const ds of [-300, -120, 0, 120, 300]) for (const du of [-0.1, 0, 0.1]) for (const dd of [-0.03, -0.01, 0.01, 0.03]) {
    alle++;
    const e = dort({ start_ts: t0 / 1000 + ds, end_ts: t0 / 1000 + ds + Math.round(10800 * (1 + du)), dur_s: Math.round(10800 * (1 + du)), dist_m: 12000 * (1 + dd) });
    const k = NV.holenKandidaten(e, [hier()], new Set(), o);
    if (k.length === 1) treffer++; if (k.length && k[0].gut) gut++;
  }
  A.strictEqual(treffer, alle, 'alle Paare gefunden'); A.strictEqual(gut, alle, 'alle Paare „gut“ (' + gut + '/' + alle + ')'); n += 2;
  // Uhr startet 20 min später (die enge Zuordnung ±5 min greift nicht mehr): noch als Kandidat, „gut“ oder mindestens „möglich“
  { const k = NV.holenKandidaten(dort({ start_ts: t0 / 1000 + 1200, end_ts: t0 / 1000 + 1200 + 9000, dur_s: 9000, dist_m: 11500 }), [hier()], new Set(), o); ok(k.length === 1 && k[0].punkte >= 25, 'Start 20 min später: ' + JSON.stringify(k.map(x => x.punkte))); n++; }
  // zwei verschiedene Touren am selben Tag: keine Kandidaten (Abendrunde ohne Überschneidung, dreifache Länge, Hälfte der Länge, andere Tour mitten drin)
  A.deepStrictEqual(NV.holenKandidaten(dort({ start_ts: t0 / 1000 + 9 * 3600, end_ts: t0 / 1000 + 10 * 3600, dur_s: 3600, dist_m: 12000 }), [hier()], new Set(), o), []);
  A.deepStrictEqual(NV.holenKandidaten(dort({ dist_m: 36000 }), [hier()], new Set(), o), []);
  A.deepStrictEqual(NV.holenKandidaten(dort({ dist_m: 6000 }), [hier()], new Set(), o), []);
  A.deepStrictEqual(NV.holenKandidaten(dort({ id: 'z2', start_ts: t0 / 1000 + 3600, end_ts: t0 / 1000 + 5400, dur_s: 1800, dist_m: 2500, name: 'Kaffeerunde' }), [hier()], new Set(), o), []); n += 4;
  // anderer Tag: nie
  A.deepStrictEqual(NV.holenKandidaten(dort({ start_ts: t0 / 1000 + 86400 * 2, end_ts: t0 / 1000 + 86400 * 2 + 10800 }), [hier()], new Set(), o), []); n++;
  // nur gemachte Touren mit Zeit, die noch zu keiner Tour in Meine Touren gehören und nicht schon zugeordnet sind
  const e = dort({ start_ts: t0 / 1000 + 600, end_ts: t0 / 1000 + 600 + 10800 });
  for (const x of [hier({ status: 'planned' }), hier({ timed: false }), hier({ mtId: 'g9' }), hier({ src: 'mt', srcId: 'mt:g9' }), hier({ srcId: 'mt:g9' }), hier({ alias: ['mt:z5'] }), hier({ start: 0 })]) A.deepStrictEqual(NV.holenKandidaten(e, [x], new Set(), o), [], JSON.stringify(x)); n += 7;
  A.deepStrictEqual(NV.holenKandidaten(e, [hier()], new Set(['h']), o), []); n++;
  // Uhr-Tour (Zepp) im Tagebuch und Handy-Eintrag in Meine Touren: Herkunft „Uhr“ bzw. „Handy“, beste zuerst
  { const l = [hier({ id: 'a', name: 'Andere', start: t0 + 1500000, end: t0 + 1500000 + 9000000, dist: 9500 }), hier({ id: 'b', src: 'zepp', srcId: 'zepp:1' })], k = NV.holenKandidaten(dort({ id: 'g5', start_ts: t0 / 1000 + 120 }), l, new Set(), o);
    A.strictEqual(k[0].tour.id, 'b'); A.strictEqual(k[0].herkunft, 'Uhr'); A.strictEqual(NV.herkunft(dort({ id: 'g5' })), 'Handy'); n += 3; }
  // ohne Dauer in Meine Touren: nur bei Start höchstens 30 min auseinander und ähnlicher Strecke
  { const x = dort({ start_ts: t0 / 1000 + 300, end_ts: undefined, dur_s: undefined });
    A.strictEqual(NV.holenKandidaten(x, [hier()], new Set(), o).length, 1); A.deepStrictEqual(NV.holenKandidaten(dort({ start_ts: t0 / 1000 + 3600, end_ts: undefined, dur_s: undefined }), [hier()], new Set(), o), []); n += 2; }
  // Zuordnung nötig: Zählung und Texte
  A.strictEqual(AB.zuordnen([{ res: { zuordnen: [1, 2] } }, { res: {} }, { err: 1 }, null]), 2); A.strictEqual(AB.zuordnen(null), 0); n += 2;
  ok(/^1 Zuordnung nötig/.test(NV.TEXT.holenNoetig(1)) && /^3 Zuordnungen nötig/.test(NV.TEXT.holenNoetig(3)) && /nichts doppelt angelegt/i.test(NV.TEXT.holenNoetig(2)), NV.TEXT.holenNoetig(1));
  ok(/keine zweite Tour/.test(NV.TEXT.holenInfo({ name: 'Wandern', herkunft: 'Uhr', kand: [1] }, 'mt.test')) && /Uhr/.test(NV.TEXT.holenInfo({ name: 'Wandern', herkunft: 'Uhr', kand: [1] }, 'mt.test')));
  A.strictEqual(NV.TEXT.holenTitel(1, 1), 'Dieselbe Wanderung?'); A.strictEqual(NV.TEXT.holenTitel(2, 3), 'Dieselbe Wanderung? (2 von 3)'); n += 2;
}

/* ---------- Fotos an Meine Touren senden (calc-fotosenden.js, 2.64.0) ---------- */
{
  const FS = require(W + 'calc-fotosenden.js'), MC = require(W + 'calc-abgleich-medien.js');
  const acc = { base: 'https://mt.test', token: 'k', role: 'user' }, t0 = Date.UTC(2026, 5, 1, 7, 0);
  const tr = x => Object.assign({ id: 'a', name: 'A', status: 'done', timed: true, start: t0, dist: 10000, sport: 'hike', tags: [] }, x);
  const ph = (id, tour, ts, x) => Object.assign({ id, tour, ts, name: id + '.jpg', size: 2500000, w: 4000, h: 3000 }, x);
  // Art der Gruppe
  A.strictEqual(FS.art(null, acc).art, 'ohne'); A.strictEqual(FS.art(tr({ mtId: '5' }), acc).art, 'mt'); A.strictEqual(FS.art(tr({ srcId: 'mt:7' }), acc).art, 'mt');
  A.strictEqual(FS.art(tr(), acc).art, 'neueTour'); A.strictEqual(FS.art(tr({ status: 'planned' }), acc).art, 'nichtMoeglich'); A.strictEqual(FS.art(tr({ timed: false }), acc).code, 'zeit'); n += 6;
  // Gruppieren: neueste Tour zuerst, ohne Tour zuletzt, Fotos nach Zeit
  const tours = { a: tr({ id: 'a', mtId: '5' }), b: tr({ id: 'b', name: 'B' }) };
  const gr = FS.gruppiere([ph('p3', null, 900), ph('p2', 'a', 300), ph('p1', 'a', 100), ph('p4', 'b', 500), ph('p5', 'gibtsnicht', 50)], tours, acc);
  A.deepStrictEqual(gr.map(g => g.key), ['b', 'a', ''], 'Reihenfolge'); n++;
  A.deepStrictEqual(gr.map(g => g.art), ['neueTour', 'mt', 'ohne']); A.deepStrictEqual(gr[1].photos.map(p => p.id), ['p1', 'p2']); A.deepStrictEqual(gr[2].photos.map(p => p.id), ['p5', 'p3']); n += 3;
  // Zustände bei verbundener Tour: neu / vorhanden (Kennung, mtPid, gleiche Aufnahme) / gelöscht (Flag, mtPid fehlt dort) / Video
  const r = { fotos: [{ id: 11, ref: 'v1', taken_ts: 0 }, { id: 12, ref: null, taken_ts: 1000, name: null }], videos: [], darf_schreiben: true };
  const lokal = [ph('v1', 'a', 1), ph('v2', 'a', 1000000, { mtPid: 12 }), ph('v3', 'a', 2000000), ph('v4', 'a', 3000000, { mtGeloescht: true }), ph('v5', 'a', 4000000, { mtPid: 99 }), ph('v6', 'a', 5000000, { video: true }), ph('v7', 'a', 1000)];
  const g = { art: 'mt', photos: lokal };
  const z = FS.zustaende(g, lokal, r);
  A.deepStrictEqual(z, { v1: 'vorhanden', v2: 'vorhanden', v3: 'neu', v4: 'geloescht', v5: 'geloescht', v6: 'video', v7: 'neu' }); n++;
  // Teilmenge (Fotos-Seite): Zuordnung nutzt alle Fotos der Tour, bewertet werden nur die gewählten
  A.deepStrictEqual(FS.zustaende({ art: 'mt', photos: [lokal[2], lokal[0]] }, lokal, r), { v3: 'neu', v1: 'vorhanden' }); n++;
  // andere Arten
  A.deepStrictEqual(FS.zustaende({ art: 'ohne', photos: [ph('x', null, 1), ph('y', null, 2, { video: true })] }, null, null), { x: 'ohneTour', y: 'video' });
  A.deepStrictEqual(FS.zustaende({ art: 'neueTour', photos: [ph('x', 'b', 1)] }, null, null, false), { x: 'tourFehlt' }); A.deepStrictEqual(FS.zustaende({ art: 'neueTour', photos: [ph('x', 'b', 1)] }, null, null, true), { x: 'neu' });
  A.deepStrictEqual(FS.zustaende({ art: 'nichtMoeglich', photos: [ph('x', 'b', 1)] }, null, null), { x: 'tourNicht' }); A.deepStrictEqual(FS.zustaende({ art: 'dortWeg', photos: [ph('x', 'b', 1)] }, null, null), { x: 'tourNicht' }); n += 4;
  // wählbar ist nur „neu“; wirksam filtert die Auswahl
  ok(FS.waehlbar('neu') && !['vorhanden', 'geloescht', 'video', 'ohneTour', 'tourNicht', 'tourFehlt'].some(FS.waehlbar), 'nur neu wählbar');
  A.deepStrictEqual(FS.wirksam(new Set(['v3', 'v1', 'v4', 'nix']), z), ['v3']); n++;
  // Texte
  A.strictEqual(FS.knopf(0), 'Senden'); A.strictEqual(FS.knopf(1), '1 Foto senden'); A.strictEqual(FS.knopf(3), '3 Fotos senden'); A.strictEqual(FS.gewaehlt(3, 8), '3 von 8 ausgewählt');
  A.strictEqual(FS.ausgewaehlt(0), 'Nichts ausgewählt'); A.strictEqual(FS.ausgewaehlt(1), '1 Foto ausgewählt'); A.strictEqual(FS.ausgewaehlt(4), '4 Fotos ausgewählt');
  A.strictEqual(FS.zeile(FS.zaehle(z)), '2 noch nicht in Meine Touren · 2 schon in Meine Touren · 2 in Meine Touren gelöscht · 1 Video'); n += 8;
  A.strictEqual(FS.etikett(2, 8, 'vorhanden', false), 'Foto 3 von 8, schon in Meine Touren'); A.strictEqual(FS.etikett(0, 2, 'neu', true), 'Foto 1 von 2, noch nicht in Meine Touren, ausgewählt'); n += 2;
  // Auftrag: nur Senden, nur die gewählten Fotos, keine Notiz, kein Holen
  const it = FS.item(tours.a, '5', r, [lokal[2]]);
  A.strictEqual(it.notiz, 'nichts'); A.strictEqual(it.wahl, 'senden'); A.deepStrictEqual(it.a.holen, []); A.deepStrictEqual(it.a.senden.map(p => p.id), ['v3']); A.deepStrictEqual(it.nur, ['v3']); A.strictEqual(it.a.n, 1); n += 6;
  const job = MC.auftrag([it], 'https://mt.test');
  A.deepStrictEqual(job.map(x => x.art), ['foto-senden', 'stand']); A.strictEqual(job[0].url, 'https://mt.test/api/tours/5/photo'); A.strictEqual(job[0].maxPx, 2200); A.strictEqual(job[0].fields.ref, 'v3'); A.ok(!('force' in job[0].fields)); n += 4;
  A.ok(!MC.auswahl({ holen: [], senden: [lokal[2]], videosHolen: [], videosSenden: [], darfSchreiben: true }, 'senden', {}).wlan, 'ein Foto: nicht nur WLAN'); n++;
  // Rückfrage und Meldungen
  const f = FS.frage(3, ['B', 'C'], 4 * 1048576, 'mt.test', 'Volker');
  A.strictEqual(f.titel, '3 Fotos senden?'); ok(/mt\.test \(Konto Volker\), etwa 4 MB/.test(f.text) && /Die Touren „B“, „C“ wird zuerst/.test(f.text) && /Kommentare zu den Fotos gehen mit/.test(f.text), f.text);
  A.strictEqual(FS.frage(1, [], 0, 'h', '').titel, '1 Foto senden?'); n++;
  A.deepStrictEqual(FS.meldung({ gesendet: { neu: 3 }, fehler: [] }), { text: '3 Fotos an Meine Touren gesendet', ok: true });
  A.strictEqual(FS.meldung({ gesendet: { neu: 1, vorhanden: 2, geloescht: 1 }, fehler: [] }).text, '1 Foto an Meine Touren gesendet · 2 waren dort schon · 1 dort gelöscht – nicht wieder aufgenommen');
  A.strictEqual(FS.meldung({ gesendet: { neu: 2 }, kommentare: { gesendet: 2 }, fehler: ['Foto senden: HTTP 500'], stopped: true }).text, '2 Fotos an Meine Touren gesendet · 2 Kommentare gesendet · 1 nicht gesendet: Foto senden: HTTP 500 · abgebrochen – der Rest bleibt, wie er war');
  A.strictEqual(FS.meldung({ gesendet: { neu: 2 }, fehler: [], hinweise: ['Tour „B“ nicht gesendet: x'] }).ok, false);
  A.strictEqual(FS.meldung({ gesendet: { vorhanden: 1 }, fehler: [] }).text, 'Keine Fotos gesendet · 1 war dort schon'); n += 6;
}

/* ---------- An Meine Touren senden (calc-senden.js) ---------- */
{
  const S = require(W + 'calc-senden.js');
  const acc = { base: 'https://mt.test', token: 'k', role: 'admin' }, viewer = Object.assign({}, acc, { role: 'viewer' });
  const t0 = Date.UTC(2026, 5, 1, 7, 0), tr = (x) => Object.assign({ id: 'a', status: 'done', timed: true, start: t0, dist: 10000, sport: 'hike', tags: [] }, x);
  A.strictEqual(S.sport(tr()), 'hike'); A.strictEqual(S.sport(tr({ sport: 'walk' })), 'hike'); A.strictEqual(S.sport(tr({ tags: ['Schneeschuh'] })), 'snowshoe');
  A.strictEqual(S.sport(tr({ sport: 'run' })), 'jogging'); A.strictEqual(S.sport(tr({ sport: 'bike' })), 'touringbicycle'); A.strictEqual(S.sport(tr({ sport: 'ebike' })), 'e_touringbicycle');
  A.strictEqual(S.sport(tr({ sport: 'other' })), null); A.strictEqual(S.sport(tr({ sport: 'ski' })), null); A.strictEqual(S.sport(null), null); n += 7;
  ok(S.pruefen(tr(), acc).ok, 'normal'); ok(S.pruefen(tr(), null).code === 'verbindung', 'keine Verbindung'); ok(S.pruefen(tr(), { base: 'x' }).code === 'verbindung', 'ohne Schlüssel');
  ok(S.pruefen(tr(), { base: 'x', open: true, role: 'admin' }).ok, 'Server ohne Anmeldung');
  ok(S.pruefen(tr({ status: 'planned' }), acc).code === 'geplant', 'geplant'); ok(S.pruefen(tr({ src: 'mt' }), acc).code === 'schon', 'aus MT');
  ok(S.pruefen(tr({ mtId: '5' }), acc).code === 'schon', 'mtId'); ok(S.pruefen(tr({ srcId: 'mt:7' }), acc).code === 'schon', 'srcId');
  ok(S.pruefen(tr({ timed: false }), acc).code === 'zeit', 'ohne Zeit'); ok(S.pruefen(tr(), viewer).code === 'betrachter', 'Betrachter');
  ok(/Schreibrechten/.test(S.pruefen(tr(), viewer).grund), 'Betrachter-Text'); ok(S.pruefen(null, acc).code === 'spur', 'keine Tour');
  ok(S.sichtbar(tr(), acc) && S.sichtbar(tr(), viewer), 'sichtbar auch für Betrachter'); ok(!S.sichtbar(tr(), null), 'unsichtbar ohne Verbindung');
  ok(!S.sichtbar(tr({ src: 'mt' }), acc) && !S.sichtbar(tr({ mtId: '1' }), acc) && !S.sichtbar(tr({ status: 'planned' }), acc), 'unsichtbar bei MT-Herkunft / geplant');
  const ks = S.kandidaten([tr({ id: 'x', start: t0 }), tr({ id: 'y', start: t0 + 1e8 }), tr({ id: 'z', hidden: true }), tr({ id: 'v', mtId: '3' })], viewer);
  ok(ks.map(x => x.id).join() === 'y,x', 'Kandidaten: neueste zuerst, ohne ausgeblendete und gesendete');
  const liste = [{ id: 1, start_ts: t0 / 1000 + 120, dist_m: 10500 }, { id: 2, start_ts: t0 / 1000 + 4000, dist_m: 10000 }, { id: 3, start_ts: t0 / 1000, dist_m: 30000 }];
  ok(S.passend(tr(), liste).id === 1, 'Start ± 5 min, ähnliche Länge'); ok(S.passend(tr({ start: t0 + 1e7 }), liste) === null, 'anderer Start');
  ok(S.passend(tr({ dist: 0 }), liste.slice(2)).id === 3, 'ohne eigene Länge zählt der Start'); ok(S.passend(tr(), [liste[2]]) === null, 'Länge passt nicht');
  ok(S.passend(tr(), []) === null && S.passend(tr({ start: 0 }), liste) === null, 'leer');
  ok(/Schreibrechten/.test(S.fehlerText(403, '')) && /abgelaufen/.test(S.fehlerText(401)) && /zu groß/.test(S.fehlerText(413)) && /nicht angenommen: kaputt/.test(S.fehlerText(400, 'kaputt')) && /HTTP 502/.test(S.fehlerText(502)), 'Fehlertexte');
  ok(S.WIEDER(0) && S.WIEDER(null) && S.WIEDER(503) && !S.WIEDER(403) && !S.WIEDER(400) && !S.WIEDER(401), 'WIEDER');
  let q = S.queueAdd(null, 'a'); q = S.queueAdd(q, 'a'); q = S.queueAdd(q, 'b'); ok(q.length === 2, 'Warteschlange ohne Doppelte');
  for (let i = 0; i < S.MAX_VERSUCHE - 1; i++) q = S.queueNach(q, 'a', { ok: false, wieder: true });
  ok(q.some(e => e.id === 'a' && e.n === S.MAX_VERSUCHE - 1), 'noch drin'); q = S.queueNach(q, 'a', { ok: false, wieder: true }); ok(!q.some(e => e.id === 'a'), 'nach dem letzten Versuch raus');
  q = S.queueNach(q, 'b', { ok: false, wieder: false }); ok(q.length === 0, 'dauerhafter Fehler: raus'); ok(S.queueNach(S.queueAdd([], 'c'), 'c', { ok: true }).length === 0, 'Erfolg: raus');
  ok(S.zusammen({ gesendet: 2, vorhanden: 1, fehler: [], stopped: false }) === '2 Touren gesendet · 1 war schon vorhanden', 'zusammen'); ok(/abgebrochen/.test(S.zusammen({ gesendet: 0, vorhanden: 0, fehler: [], stopped: true })), 'abgebrochen');
  ok(S.zusammen({ gesendet: 1, vorhanden: 0, fehler: [{ name: 'x', text: 'nope' }] }) === '1 Tour gesendet · 1 nicht gesendet: nope', 'zusammen mit Fehler');
}

/* ---------- 2.11.0 Offline-Karten (calc-offline.js): Kachelrechnung, Rechteck, Strecke mit Rand, Grenzen, Pfade (gleiche Zahlen wie TilePlanCheck.java) ---------- */
{
  const O = require(W + 'calc-offline.js');
  const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), (m || '') + ': ' + JSON.stringify(a) + ' ≠ ' + JSON.stringify(b));
  eq(O.kachelXY(47.5, 11.2, 15), [17403, 11458], 'z15'); eq(O.kachelXY(47.42, 10.98, 12), [2172, 1433], 'z12');
  eq(O.kachelXY(-33.86, 151.21, 10), [942, 614], 'Sydney'); eq(O.kachelXY(89, -180, 3), [0, 0], 'Nordwestecke'); eq(O.kachelXY(-89, 180, 3), [7, 7], 'Südostecke begrenzt');
  const b = { s: 47.40, w: 11.00, n: 47.50, e: 11.15 };
  eq([13, 15, 16, 18].map(z => O.zaehleRechteck(b, 10, z)), [23, 275, 1059, 1059], 'Rechteck je Detailstufe (über 16 nie)');
  ok(O.zaehleRechteck(b, 15, 12) === 0 && O.zaehleRechteck(b, 10.5, 13) === 0, 'ungültige Zoomstufen: nichts');
  const rl = O.rechteck(b, 10, 15);
  ok(rl.length === 275 && rl[0][0] === 10 && rl[rl.length - 1][0] === 15 && new Set(rl.map(String)).size === 275, 'Rechteckliste vollständig und eindeutig');
  ok(O.rechteck({ s: 46, w: 10, n: 48, e: 13 }, 10, 16) === null && O.zaehleRechteck({ s: 46, w: 10, n: 48, e: 13 }, 10, 16) > O.MAX_KACHELN, 'großes Rechteck: keine Liste');
  const pts = [[47.40, 11.00], [47.45, 11.05], [47.47, 11.12], [47.47, 11.12], [47.50, 11.20]];
  ok(O.stuetzen(pts, 2000).length === 12, 'Stützpunkte');
  eq([13, 15, 16].map(z => O.korridor(pts, 2000, 10, z).anzahl), [38, 306, 1023], 'Strecke mit 2 km Rand');
  const k15 = O.korridor(pts, 2000, 10, 15);
  eq(k15.kacheln.slice(0, 2), [[10, 543, 357], [10, 543, 358]], 'erste Kacheln wie in Java');
  eq(O.abdeckung(k15.kacheln), ['2172/1433', '2172/1434', '2173/1432', '2173/1433', '2173/1434', '2174/1432', '2174/1433', '2175/1431', '2175/1432'], 'Abdeckung z12');
  ok(O.korridor(pts, 2000, 10, 15, 100).kacheln === null && O.korridor(pts, 2000, 10, 15, 100).anzahl === 306, 'Grenze: Zahl ja, Liste nein');
  ok(O.korridor([], 2000, 10, 15).anzahl === 0 && O.korridor([[NaN, 1], [95, 11]], 2000, 10, 15).anzahl === 0, 'leere/ungültige Strecke');
  const lang = O.korridor([[46, 8], [48, 16]], 5000, 10, 16);
  ok(lang.kacheln === null && lang.anzahl > O.MAX_KACHELN, 'sehr lange Strecke abgelehnt (' + lang.anzahl + (lang.mehr ? '+' : '') + ')');
  const r = O.rahmen(pts, 2000); ok(r.s < 47.40 && r.n > 47.50 && r.w < 11 && r.e > 11.2 && r.s > 47.38, 'Rahmen mit Rand');
  // Liegt ein Ort offline vor?
  const g = [{ src: 'topo', cover: O.abdeckung(k15.kacheln) }, { src: 'topo', bbox: [46.0, 7.0, 46.1, 7.1] }];
  ok(O.abgedeckt(g, 47.45, 11.05) && O.abgedeckt(g, 46.05, 7.05) && !O.abgedeckt(g, 48.2, 11.5) && !O.abgedeckt(g, NaN, 1) && !O.abgedeckt([], 47.45, 11.05), 'abgedeckt');
  ok(!O.abgedeckt(g, 47.45, 11.05, 'osm'), 'nur die gewünschte Quelle');
  // Grenzen und Texte
  ok(O.pruefen('topo', 275, 0).ok && O.pruefen('osm', 275, 0).grund === 'quelle' && O.pruefen('x', 1, 0).grund === 'quelle', 'Quellen');
  ok(O.pruefen('topo', 2000, 0).ok && O.pruefen('topo', 2001, 0).grund === 'zuviel' && O.pruefen('topo', 0, 0).grund === 'leer', 'Grenze 2000');
  ok(O.pruefen('topo', 2000, O.MAX_GESAMT - 1000).grund === 'speicher', 'Gesamtgrenze');
  ok(O.schaetzung('topo', 1000) === 25600000 && O.schaetzung('osm', 1) === 20480, 'Schätzung wie in Java');
  eq([0, 2000, 400000, 25600000, 2e9].map(O.mb), ['0 MB', '0,1 MB', '0,4 MB', '24 MB', '1,9 GB'], 'Größen');
  ok(O.umfang('topo', 1234) === '≈ 1.234 Kacheln, ≈ 30 MB' && O.umfang('topo', 1) === '≈ 1 Kachel, ≈ 0,1 MB' && O.umfang('topo', 60000, true).startsWith('mehr als 60.000'), 'Umfang: ' + O.umfang('topo', 1234));
  eq(O.STUFEN.map(s => O.zmaxVon(s[0])), [13, 15, 16], 'Detailstufen'); ok(O.zmaxVon('quatsch') === 15, 'Vorgabe Normal (bis 15)');
  // Pfade: nur ganze Zahlen, Quelle aus der Liste, im Raster
  ok(O.pfad('topo', 15, 17403, 11458) === 'topo/15/17403/11458.png' && O.lokal('topo', 15, 17403, 11458) === '/tiles/topo/15/17403/11458.png', 'Pfad');
  ok([['topo', 3, 8, 0], ['topo', -1, 0, 0], ['topo', 1.5, 0, 0], ['../x', 1, 0, 0], ['topo', 1, '0', 0], ['constructor', 1, 0, 0], ['topo', 20, 0, 0]].every(a => O.pfad(...a) === null), 'ungültige Pfade');
  // Fortschritt und Zusammenfassung eines Laufs der Hülle
  const fp = O.fortschritt({ done: 69, total: 275 }); ok(fp.text === '69 von 275 Kacheln' && Math.abs(fp.anteil - 69 / 275) < 1e-9, 'Fortschritt');
  ok(O.fortschritt({ done: 5, total: 0 }).text === 'Wird vorbereitet …' && O.fortschritt({ done: 3000, total: 1500 }).anteil === 1, 'Fortschritt Ränder');
  ok(O.ergebnis({ name: 'Karwendel', loaded: 1270, skipped: 5, failed: 0 }) === 'Offline-Karte „Karwendel“: 1.275 Kacheln gespeichert (5 waren schon da).', O.ergebnis({ name: 'Karwendel', loaded: 1270, skipped: 5 }));
  ok(O.ergebnis({ name: 'X', loaded: 10, failed: 2 }) === 'Offline-Karte „X“: 10 Kacheln gespeichert, 2 fehlen.' && O.ergebnis({ cancelled: true }).startsWith('Abgebrochen.') && O.ergebnis({ error: 'Kein WLAN', cancelled: true }) === 'Kein WLAN', 'Ergebnis');
  ok(O.name('  Karwendel\n Runde ') === 'Karwendel Runde' && O.name('', 'X') === 'X' && O.name('x'.repeat(80)).length === 60, 'Namen');
}

/* ---------- 2.12.0 Unterbrochene Aufzeichnung (calc-aufnahme.js): gleiche 12-Stunden-Regel wie RecoveryPlanCheck.java, Hinweistext ---------- */
{
  const AU = require(W + 'calc-aufnahme.js'), H = 3600000, now = day(2026, 11, 22, 18);
  ok(AU.FORTSETZEN_MAX_MS === 12 * H && AU.UHR_SPIEL_MS === 10 * 60000, 'Grenzen wie in der Hülle');
  ok(AU.fortsetzenErlaubt(now - 5 * 60000, now) && AU.fortsetzenErlaubt(now - (12 * H - 60000), now), 'bis knapp 12 h');
  ok(!AU.fortsetzenErlaubt(now - 12 * H, now) && !AU.fortsetzenErlaubt(now - 30 * H, now), 'ab 12 h nicht mehr');
  ok(AU.fortsetzenErlaubt(now + 5 * 60000, now) && !AU.fortsetzenErlaubt(now + H, now) && !AU.fortsetzenErlaubt(0, now) && !AU.fortsetzenErlaubt(null, now), 'Uhr zurück, ohne Zeit');
  ok(AU.unterbrochen({ state: 'recording', interrupted: true }) && !AU.unterbrochen({ state: 'recording', interrupted: false }) && !AU.unterbrochen({ state: 'recording' }), 'unterbrochen nur mit Meldung der Hülle');
  ok(!AU.unterbrochen({ state: 'paused', interrupted: true }) && !AU.unterbrochen(null) && !AU.unterbrochen({ state: 'idle' }), 'Pause/nichts ist nicht unterbrochen');
  const z = AU.zeile({ start: day(2026, 11, 22, 9) + 14 * 60000, count: 1234, dist_m: 12345 });
  ok(z === 'Aufzeichnung vom 22.11.2026, 09:14 Uhr wurde unterbrochen (1.234 Punkte, 12,3 km)', z);
  ok(AU.zeile({ start: day(2026, 3, 29, 3), count: 1, dist_m: 40 }) === 'Aufzeichnung vom 29.03.2026, 03:00 Uhr wurde unterbrochen (1 Punkt, 0,0 km)', 'Sommerzeit-Tag, ein Punkt');
  ok(AU.alter(now - 20000, now) === 'gerade eben' && AU.alter(now - 60000, now) === 'vor 1 Minute' && AU.alter(now - 25 * 60000, now) === 'vor 25 Minuten', 'Alter Minuten');
  ok(AU.alter(now - 3 * H, now) === 'vor 3 Stunden' && AU.alter(now - H, now) === 'vor 1 Stunde' && AU.alter(now - 50 * H, now) === 'vor 2 Tagen', 'Alter Stunden/Tage');
}

/* ---------- 2.12.0 Orte aus der Tour ergänzen (calc-fotoort.js): Interpolation, Pausen, Zeitfenster mit Toleranz, Verschiebung, Zeitzone/Sommerzeit, Rückgängig ---------- */
{
  const FO = require(W + 'calc-fotoort.js'), MIN = 60000, H = 3600000;
  const T0 = Date.UTC(2026, 6, 12, 7, 0);      // 12.07.2026, 09:00 Uhr Ortszeit (Sommerzeit, UTC+2)
  // Spur: 61 Punkte, alle 60 s, je 0.001° nach Norden (≈ 111 m); nach Punkt 30 eine Pause von 20 min (neuer Abschnitt, gleicher Ort)
  const pts = [];
  for (let i = 0; i <= 60; i++) pts.push({ lat: 47 + i * 0.001 - (i > 30 ? 0.001 : 0), lon: 11, t: T0 + i * MIN + (i > 30 ? 20 * MIN : 0), newSeg: i === 31 });
  const s = FO.spur(pts), tEnd = T0 + 80 * MIN;
  ok(s.p.length === 61 && s.t0 === T0 && s.t1 === tEnd, 'Spur vorbereitet');
  ok(Math.abs(s.m[30] - 30 * 111.19) < 5 && Math.abs(s.m[31] - s.m[30]) < 1e-9, 'Strecke kumuliert, Lücke zählt nicht: ' + s.m[30] + ' / ' + s.m[31]);
  // Interpolation in der Mitte zwischen zwei Punkten
  const o = FO.ortBei(s, T0 + 10 * MIN + 30000, 0);
  close(o.lat, 47.0105, 'halbe Strecke zwischen Punkt 10 und 11'); ok(Math.abs(o.m - 10.5 * 111.19) < 5 && o.rand === null, 'km dazwischen');
  // in der Pause: Ort des letzten Punkts davor, Strecke steht
  const op = FO.ortBei(s, T0 + 40 * MIN, 0);
  close(op.lat, 47.030, 'Pause: letzter Punkt davor'); close(op.m, s.m[30], 'Pause: Strecke steht');
  // Ränder mit Toleranz: vor dem Start → Startpunkt, nach dem Ende → Endpunkt; außerhalb der Toleranz → null
  ok(FO.ortBei(s, T0 - 9 * MIN, 10 * MIN).rand === 'vor' && FO.ortBei(s, T0 - 9 * MIN, 10 * MIN).m === 0, 'kurz vor dem Start');
  ok(FO.ortBei(s, tEnd + 10 * MIN, 10 * MIN).rand === 'nach' && FO.ortBei(s, tEnd + 10 * MIN + 1000, 10 * MIN) === null, 'Toleranz genau 10 min');
  ok(FO.ortBei(s, T0 - 1, 0) === null && FO.ortBei(s, T0, 0).m === 0 && FO.ortBei(FO.spur([]), T0, 0) === null, 'ohne Toleranz, leere Spur');
  // Verschiebung
  ok(FO.versatz('+', 1, 30) === 90 * MIN && FO.versatz('-', 0, 45) === -45 * MIN && FO.versatz('+', 0, 0) === 0 && FO.versatz('-', 'x', '') === 0, 'Verschiebung');
  ok(FO.versatz('+', 99, 99) === (48 * 60 + 59) * MIN, 'Verschiebung begrenzt');
  ok(FO.versatzText(90 * MIN) === '+1 Std. 30 Min.' && FO.versatzText(-45 * MIN) === '−45 Min.' && FO.versatzText(-2 * H) === '−2 Std.' && FO.versatzText(0) === 'keine', 'Verschiebung als Text');
  // Vorschlag: Fotos im Fenster, knapp davor (in der Toleranz), außerhalb, ohne Zeit
  const fotos = [{ id: 'a', ts: T0 + 20 * MIN }, { id: 'b', ts: T0 - 5 * MIN }, { id: 'c', ts: tEnd + 25 * MIN }, { id: 'd', ts: 0 }, { id: 'e', ts: T0 - 2 * H - 5 * MIN }];
  let v = FO.vorschlag(fotos, pts, {});
  ok(v.spur && v.treffer.map(x => x.id).join() === 'a,b' && v.ausserhalb.map(x => x.id).join() === 'c,e' && v.ohneZeit.join() === 'd', 'Vorschlag mit 10 min Toleranz: ' + JSON.stringify(v.treffer.map(x => x.id)));
  ok(Math.abs(v.treffer[0].km - 20 * 0.11119) < 0.01, 'km des ersten Fotos: ' + v.treffer[0].km);
  ok(v.ausserhalb[0].min === 25 && v.ausserhalb[0].seite === 'nach' && FO.abstandText(v.ausserhalb[0]) === '25 Min. nach dem Ende', 'Abstand außerhalb');
  ok(FO.abstandText(v.ausserhalb[1]) === '2 Std. 5 Min. vor dem Start', FO.abstandText(v.ausserhalb[1]));
  ok(FO.zusammenfassung(v) === '2 Fotos bekommen einen Ort · 3 liegen außerhalb', FO.zusammenfassung(v));
  // Toleranz 30 min: c kommt dazu (Endpunkt); Toleranz 0: b fällt weg
  ok(FO.vorschlag(fotos, pts, { tolMin: 30 }).treffer.map(x => x.id).join() === 'a,b,c' && FO.vorschlag(fotos, pts, { tolMin: 0 }).treffer.map(x => x.id).join() === 'a', 'Toleranz einstellbar');
  // Kamera-Uhr 2 h 5 min nach (Foto e): mit +2 h 5 min liegt es genau am Start
  v = FO.vorschlag([fotos[4]], pts, { versatz: FO.versatz('+', 2, 5), tolMin: 0 });
  ok(v.treffer.length === 1 && v.treffer[0].km === 0 && FO.beispiel(1, v.treffer[0].km) === 'Foto 1 liegt dann bei km 0,0', 'Verschiebung bringt das Foto auf die Spur');
  ok(FO.beispiel(1, 3.24) === 'Foto 1 liegt dann bei km 3,2' && FO.beispiel(2, 12.96, true) === 'Video 2 liegt dann bei km 13,0', 'Beispieltext');
  // Zeitzone/Sommerzeit: Kamera ohne Zeitzonenangabe, deren Uhr noch auf Winterzeit steht (Ortszeit 10:20 echte Sommerzeit → Kamera zeigt 09:20).
  // Die Hülle liest „09:20“ in der Zeitzone des Handys (Sommerzeit, UTC+2) → eine Stunde zu früh. Mit +1 h stimmt es wieder.
  const lokal = (y, mo, d, hh, mm) => new Date(y, mo - 1, d, hh, mm).getTime();      // Node läuft hier mit TZ=Europe/Berlin
  ok(lokal(2026, 7, 12, 9, 0) === T0, 'Ortszeit 09:00 im Sommer = 07:00 UTC');
  const winter = { id: 'w', ts: lokal(2026, 7, 12, 9, 20) };      // eigentlich 10:20 Ortszeit, also Spurminute 80 = Ende
  ok(FO.vorschlag([winter], pts, { tolMin: 0 }).treffer[0].km < FO.vorschlag([winter], pts, { versatz: FO.versatz('+', 1, 0), tolMin: 0 }).treffer[0].km, 'Winterzeit-Kamera: +1 h verschiebt nach hinten');
  ok(Math.abs(FO.vorschlag([winter], pts, { versatz: H, tolMin: 0 }).treffer[0].km - s.m[60] / 1000) < 1e-9, 'Winterzeit-Kamera: mit +1 h am Ende der Tour');
  // Tag der Zeitumstellung (25.10.2026, 03:00 → 02:00): ms-Zeiten laufen durch, die Uhrzeit springt – die Zuordnung bleibt richtig
  const D0 = lokal(2026, 10, 25, 1, 30), pz = [0, 1, 2].map(i => ({ lat: 47 + i * 0.01, lon: 11, t: D0 + i * H }));
  ok(pz[2].t - pz[0].t === 2 * H && new Date(pz[2].t).getHours() === 2, 'Zeitumstellung: 01:30 + 2 h = 02:30 Winterzeit');
  close(FO.ortBei(FO.spur(pz), D0 + 90 * MIN, 0).lat, 47.015, 'Zeitumstellung: Mitte zwischen zweitem und drittem Punkt');
  // Kandidaten: nur ohne eigenen Ort; dieser Tour oder unzugeordnet nahe der Tour
  const tour = { id: 't1', start: T0, end: tEnd };
  const alle = [{ id: 'k1', tour: 't1', ts: T0, lat: null, pos: 'none' }, { id: 'k2', tour: 't1', ts: T0, lat: 47, lon: 11, pos: 'exif' }, { id: 'k3', tour: 't1', ts: T0, lat: 47, lon: 11, pos: 'track' },
    { id: 'k4', tour: '', ts: T0 - 20 * H, lat: null }, { id: 'k5', tour: '', ts: T0 - 30 * H, lat: null }, { id: 'k6', tour: 'x', ts: T0, lat: null }, { id: 'k7', tour: '', ts: T0, lat: 47, lon: 11 }, { id: 'k8', tour: 't1', ts: T0, lat: 47, lon: 11, pos: 'zeit' }];
  ok(FO.kandidaten(alle, tour).map(p => p.id).join() === 'k4,k1,k3,k8', FO.kandidaten(alle, tour).map(p => p.id).join());
  ok(!FO.eigenerOrt({ lat: null }) && FO.eigenerOrt({ lat: 1, lon: 2 }) && FO.eigenerOrt({ lat: 1, lon: 2, pos: 'exif' }) && !FO.eigenerOrt({ lat: 1, lon: 2, pos: 'track' }), 'eigener Ort');
  // 2.72.0: auf Wunsch auch Fotos dieser Tour mit eigenem Ort; fremde und unzugeordnete mit eigenem Ort bleiben außen vor
  ok(FO.kandidaten(alle, tour, null, true).map(p => p.id).join() === 'k4,k1,k2,k3,k8', FO.kandidaten(alle, tour, null, true).map(p => p.id).join());
  { const e = { id: 'e', tour: 't1', lat: 47.5, lon: 11.5 }, u = FO.sichern([e])[0]; ok(FO.eigenerOrt(FO.zurueck(FO.anwenden(e, { lat: 1, lon: 2 }, 't1', 0), u)), 'Rückgängig: eigener Ort bleibt eigener Ort'); }
  // Übernehmen und Rückgängig: alte Werte genau zurück (auch „kein Ort“, „keine Tour“, Verschiebung)
  const vorher = [{ id: 'k1', tour: '', ts: T0, lat: null, lon: null, pos: 'none' }, { id: 'k3', tour: 't1', ts: T0, lat: 47.5, lon: 11.5, pos: 'track', camShift: 5 * MIN }];
  const undo = FO.sichern(vorher);
  const nach = vorher.map(p => FO.anwenden(p, { lat: 47.01, lon: 11 }, 't1', H));
  ok(nach.every(p => p.pos === 'zeit' && p.tour === 't1' && p.camShift === H && p.lat === 47.01) && vorher[0].lat === null, 'Übernahme (Original unverändert)');
  ok(FO.anwenden(vorher[1], { lat: 1, lon: 2 }, 't1', 0).camShift === undefined, 'ohne Verschiebung kein camShift');
  const back = nach.map((p, i) => FO.zurueck(p, undo[i]));
  ok(JSON.stringify(back) === JSON.stringify(vorher), 'Rückgängig stellt alles her: ' + JSON.stringify(back));
}

/* ---------- 2.12.0 Video zuschneiden (calc-video.js): gleiche Zahlen wie VideoPlanCheck.java; Zeitfelder; Galerie-Auswahl ---------- */
{
  const V = require(W + 'calc-video.js'), keys = [0, 2000, 4000, 6000, 8000];
  ok(V.schnittStart(keys, 3200) === 2000 && V.schnittStart(keys, 4000) === 4000 && V.schnittStart(keys, 0) === 0 && V.schnittStart(keys, 99000) === 8000, 'Start aufs Schlüsselbild davor');
  ok(V.schnittStart([500, 3000], 200) === 500 && V.schnittStart(null, 3000) === 0 && V.schnittStart([], 3000) === 0, 'vor dem ersten / ohne Schlüsselbilder');
  ok(V.schnittEnde(10000, 7300) === 7300 && V.schnittEnde(10000, 12000) === 10000 && V.schnittEnde(10000, 0) === 10000, 'Ende genau, höchstens Länge');
  ok(V.schnittOk(2000, 7300, 10000) && V.schnittOk(2000, 3000, 10000) && !V.schnittOk(2000, 2900, 10000), 'mindestens 1 s');
  ok(!V.schnittOk(0, 10000, 10000) && !V.schnittOk(10000, 12000, 10000) && !V.schnittOk(5000, 4000, 10000), 'ganzes Video / hinter dem Ende / verkehrt');
  ok(V.zeitText(3249) === '0:03,2' && V.zeitText(0) === '0:00,0' && V.zeitText(125000) === '2:05,0' && V.zeitText(3723400) === '1:02:03,4' && V.zeitText(-5) === '0:00,0', 'Zeit als Text');
  ok(V.zeitLesen('0:03,2') === 3200 && V.zeitLesen('1:05.5') === 65500 && V.zeitLesen('12,3') === 12300 && V.zeitLesen(' 7 ') === 7000 && V.zeitLesen('1:02:03,4') === 3723400, 'Zeit lesen');
  ok(V.zeitLesen('') === null && V.zeitLesen('abc') === null && V.zeitLesen('1:75') === null && V.zeitLesen('-3') === null && V.zeitLesen('1:2:3:4') === null, 'Unlesbares');
  ok(V.zeitLesen(V.zeitText(65400)) === 65400, 'hin und zurück');
  ok(JSON.stringify(V.galerieOffen(['av', 'bv', 'av', 'cv', '', null], ['bv'])) === '["av","cv"]' && V.galerieOffen(null, null).length === 0, 'Galerie: noch nicht kopierte');
}

/* ---------- 2.13.0 Tour als Bild teilen (calc-teilen.js): Maße, Titel setzen, Fotoauswahl, Kennzahlen, Dateiname ---------- */
(() => {
  const T = require(W + 'calc-teilen.js');
  const mAt = size => s => s.length * size * 0.5;      // Messung wie eine gleichbreite Schrift: halbe Schriftgröße je Zeichen
  // Titel: kurz → größte Schrift, eine Zeile; länger → zwei Zeilen in der größten Schrift; sehr lang → kleiner, dann gekürzt
  let r = T.titel('Hüttenrunde', 952, mAt, 'hoch'); ok(r.size === 72 && r.lines.length === 1 && !r.cut, 'kurzer Titel ' + JSON.stringify(r));
  r = T.titel('Über den Grat zur Hütte und zurück durchs Tal', 952, mAt, 'hoch'); ok(r.size === 72 && r.lines.length === 2 && !r.cut, 'zwei Zeilen ' + JSON.stringify(r));
  const lang = 'Sehr lange Rundtour über sieben Gipfel mit Einkehr in der Hütte am See und Abstieg über die Klamm bis zum Bahnhof im Tal';
  r = T.titel(lang, 952, mAt, 'hoch'); ok(r.size === 54 && r.lines.length === 2 && r.cut && /…$/.test(r.lines[1]) && r.lines.every(l => mAt(54)(l) <= 952), 'gekürzt ' + JSON.stringify(r));
  r = T.titel(lang, 952, mAt, 'quadrat'); ok(r.lines.length === 1 && r.cut && r.size === 46, 'Quadrat: eine Zeile');
  ok(T.titel('', 952, mAt, 'hoch').lines[0] === 'Tour' && T.titel('  a   b ', 952, mAt, 'hoch').lines[0] === 'a b', 'leerer Titel → „Tour“, Leerraum zusammengefasst');
  // Layout: alles im Bild, Reihenfolge Titel → Zahlen → Karte → Profil → Fotos, Karte nie zu klein
  for (const f of ['hoch', 'quadrat']) for (const z of [1, 2]) for (const nF of [0, 1, 2, 3]) for (const pr of [true, false]) {
    const L = T.layout(f, { zeilen: z, titelSize: T.TITEL[f].sizes[0], fotos: nF, profil: pr }), tag = f + ' ' + z + ' ' + nF + ' ' + pr;
    ok(L.W === 1080 && L.H === (f === 'hoch' ? 1350 : 1080), 'Größe ' + tag);
    ok(L.titel.y.length === Math.min(z, T.TITEL[f].zeilen) && L.unter > L.titel.y[L.titel.y.length - 1] && L.zahlen.y > L.unter && L.karte.y > L.zahlen.ly, 'Reihenfolge ' + tag);
    ok(L.karte.h >= (f === 'quadrat' ? 220 : 260) && L.karte.x === L.M && L.karte.w === L.IW, 'Karte ' + tag + ' ' + L.karte.h);
    const last = L.fotos.length ? L.fotos[0] : L.profil || L.karte;
    ok(last.y + last.h <= L.H - 30, 'unten Platz für die Fußzeile ' + tag);
    ok(L.fotos.length === nF && L.fotos.every(c => c.x >= L.M && c.x + c.w <= L.W - L.M + 1 && c.w > 200), 'Fotozellen ' + tag);
    ok(!!L.profil === pr && (!pr || L.profil.y > L.karte.y + L.karte.h), 'Profil ' + tag);
    ok(L.zahlen.cols.length === 3 && L.zahlen.cols[2].x + L.zahlen.cols[2].w <= L.W - L.M + 1, 'drei Spalten ' + tag);
  }
  ok(T.layout('quatsch', {}).format === 'hoch', 'unbekanntes Format → Hochformat');
  // Fotoauswahl: Videos raus, Titelfoto zuerst, ohne Gesicht bevorzugt und verteilt, Aufnahmereihenfolge
  const ph = (id, ts, extra) => Object.assign({ id, ts }, extra);
  const ps = [ph('a', 1, { faces: 2 }), ph('b', 2, { faces: 0 }), ph('c', 3), ph('dv', 4, { video: true }), ph('e', 5, { faces: -1 }), ph('f', 6, { faces: 1 }), ph('g', 7, { faces: 0 }), ph('h', 8, { faces: 0 })];
  A.deepStrictEqual(T.fotoAuswahl(ps, 3).map(p => p.id), ['b', 'e', 'h']); n++;
  A.deepStrictEqual(T.fotoAuswahl(ps, 3, 'c').map(p => p.id), ['b', 'c', 'h']); n++;
  A.deepStrictEqual(T.fotoAuswahl(ps, 1, 'f').map(p => p.id), ['f']); n++;
  A.deepStrictEqual(T.fotoAuswahl([ph('a', 1, { faces: 2 }), ph('b', 2, { faces: 3 })], 3).map(p => p.id), ['a', 'b']); n++;      // nur Personenfotos: trotzdem welche
  A.deepStrictEqual(T.fotoAuswahl([ph('x', 1, { faces: 2 }), ph('y', 2, { faces: 0 })], 3).map(p => p.id), ['x', 'y']); n++;      // Personenfoto füllt auf
  ok(T.fotoAuswahl([], 3).length === 0 && T.fotoAuswahl(ps, 0).length === 0 && T.fotoAuswahl([ph('1v', 1, { video: true })], 3).length === 0 && T.fotoAuswahl(ps, 9).length === 3, 'Randfälle Fotoauswahl');
  // Kennzahlen und Dateiname
  A.deepStrictEqual(T.kennzahlen({ dist: 12345, up: 0, dur: 3600, moving: 3000 }), { dist: 12345, up: 0, zeit: 3600 }); n++;
  A.deepStrictEqual(T.kennzahlen({ dist: 0, moving: 900 }), { dist: null, up: null, zeit: 900 }); n++;
  ok(T.dateiname('Über den Grat', 'hoch') === 'Tourentagebuch-Tour_ueber_den_Grat.jpg' && T.dateiname('Über den Grat', 'quadrat') === 'Tourentagebuch-Tour_ueber_den_Grat-quadrat.jpg' && /^[A-Za-z0-9._-]+$/.test(T.dateiname('ä/ö?*"x', 'hoch')), 'Dateiname');
})();

/* ---------- 2.13.0 Jahresvergleich (calc-vergleich.js): Monate aufsummiert, gleicher Kalendertag, Schaltjahr, Jahr ohne Touren, nur ein Jahr ---------- */
(() => {
  const V = require(W + 'calc-vergleich.js');
  const tt = (y, m, d, dist, up, extra) => tour('hike', day(y, m, d), dist, 3600, up, extra);
  const all = [tt(2025, 1, 10, 10000, 100), tt(2025, 3, 1, 5000, 50), tt(2025, 11, 20, 20000, 500), tt(2026, 1, 5, 12000, 200, { moving: 1800 }), tt(2026, 2, 28, 8000, 0),
    tt(2026, 11, 21, 3000, 30), tour('bike', day(2026, 5, 5), 40000, 7200, 300), tt(2026, 6, 1, 1, 1, { status: 'planned' }), tt(2026, 6, 2, 1, 1, { hidden: true })];
  // vergangene Jahre: ganzes Jahr gegen ganzes Jahr
  let v = V.berechne(all, 2025, 2024, new Date(2026, 10, 22));
  ok(!v.bisHeute && v.a.summe.n === 3 && v.a.summe.dist === 35000 && v.b.leer && v.diff.dist.pct === null && V.pctText(v.diff.dist) === 'neu', 'Jahr gegen Jahr ohne Touren');
  ok(v.a.kum.dist[0] === 10000 && v.a.kum.dist[2] === 15000 && v.a.kum.dist[11] === 35000 && v.a.ende === 11 && v.b.kum.dist.every(x => x === 0), 'aufsummiert');
  // laufendes Jahr: Vorjahr bis zum gleichen Tag (22.11.), Linie endet im November
  v = V.berechne(all, 2026, 2025, new Date(2026, 10, 22, 9));
  ok(v.bisHeute && v.a.ende === 10 && v.a.kum.dist[10] === 63000 && v.a.kum.dist[11] === null && v.b.ende === 11, 'laufendes Jahr endet im laufenden Monat');
  ok(v.a.summe.dist === 63000 && v.b.summe.dist === 35000 && V.pctText(v.diff.dist) === '+80 %' && v.a.summe.n === 4 && v.b.summe.n === 3, 'Summen bis heute ' + JSON.stringify(v.diff.dist));
  ok(v.a.summe.zeit === 1800 + 3600 + 3600 + 7200, 'Zeit: in Bewegung, sonst Dauer');
  v = V.berechne(all, 2026, 2025, new Date(2026, 10, 19, 9));      // vor dem 20.11.: die Novembertour 2025 zählt noch nicht mit
  ok(v.b.summe.n === 2 && v.b.summe.dist === 15000 && v.b.kum.dist[10] === 35000, 'Stichtag vor der Vorjahrestour, Linie bleibt ganz');
  // Sportart-Filter
  v = V.berechne(all, 2026, 2025, new Date(2026, 10, 22), s => s === 'bike');
  ok(v.a.summe.n === 1 && v.b.leer && V.pctText(v.diff.n) === 'neu', 'Sportart-Filter');
  // Schaltjahr: 29.02.2028 gegen 2027 → bis 28.02.2027; umgekehrt 28.02.2027 (laufend) gegen 2028 → bis 28.02.2028 (der 29. nicht)
  const sj = [tt(2027, 2, 28, 1000, 0), tt(2027, 3, 1, 1000, 0), tt(2028, 2, 29, 2000, 0), tt(2028, 2, 28, 500, 0)];
  v = V.berechne(sj, 2028, 2027, new Date(2028, 1, 29, 12));
  ok(v.b.summe.n === 1 && v.a.summe.n === 2 && v.stichtag.tag === 28 && v.stichtag.monat === 1, 'Schaltjahr: 29.02. gegen 28.02.');
  v = V.berechne(sj, 2027, 2028, new Date(2027, 1, 28, 12));
  ok(v.a.summe.n === 1 && v.b.summe.n === 1 && v.b.summe.dist === 500 && v.b.ende === -1 && v.b.kum.dist.every(x => x === null), 'Zukunftsjahr: keine Linie, gleicher Tag');
  ok(V.tageImMonat(2028, 1) === 29 && V.tageImMonat(2027, 1) === 28 && V.tageImMonat(2100, 1) === 28 && V.tageImMonat(2000, 1) === 29, 'Schaltjahre');
  // nur ein Jahr vorhanden: Auswahl hat das laufende Jahr dazu; gleiches Jahr gegen sich: gleich
  ok(JSON.stringify(V.jahre([tt(2024, 5, 5, 1, 1)], new Date(2026, 0, 2))) === '[2026,2024]' && JSON.stringify(V.jahre([], new Date(2026, 0, 2))) === '[2026]', 'Jahre');
  v = V.berechne([tt(2024, 5, 5, 1000, 10)], 2024, 2024, new Date(2026, 0, 2));
  ok(v.gleich && V.pctText(v.diff.dist) === '±0 %', 'gleiches Jahr');
  v = V.berechne([], 2026, 2025, new Date(2026, 0, 2));
  ok(v.a.leer && v.b.leer && V.pctText(v.diff.dist) === null && v.a.kum.n[0] === 0, 'keine Touren');
  ok(V.pctText({ a: 90, b: 100, pct: -0.1 }) === '−10 %' && V.pctText({ a: 1, b: 300, pct: (1 - 300) / 300 }) === '−100 %' && V.pctText({ a: 100.4, b: 100, pct: 0.004 }) === '±0 %', 'Prozenttexte');
  A.deepStrictEqual(V.vorgabe(new Date(2026, 4, 1)), { a: 2026, b: 2025 }); n++;
})();

/* ---------- 2.13.0 Bestwerte je Sportart (calc-ziele.js): Rangliste, Tempo nur wo sinnvoll, Mindestzahl ---------- */
(() => {
  const ts = [tour('hike', day(2026, 1, 1), 10000, 4 * 3600, 800, { moving: 3 * 3600, maxAlt: 1800 }), tour('hike', day(2026, 2, 1), 15000, 5 * 3600, 600, { moving: 4 * 3600, maxAlt: 2100 }),
    tour('hike', day(2026, 3, 1), 15000, 3 * 3600, 900, { moving: 300 }), tour('run', day(2026, 1, 2), 8000, 2400, 50, { moving: 2400 }),
    tour('skialpin', day(2026, 1, 3), 30000, 6 * 3600, 3000, { moving: 3 * 3600 }), tour('skialpin', day(2026, 1, 4), 25000, 5 * 3600, 2000, { moving: 2 * 3600 }), tour('hike', day(2026, 4, 1), 0, 100, 0)];
  const r1 = Z.jeSportart(ts, 1, 2, []), r3 = Z.jeSportart(ts, 3, 2, []);      // 2.19.0: ohne Statistik-Gruppen (jede Sportart für sich)
  ok(r1.map(g => g.sport).join() === 'hike,skialpin' && r1[0].n === 3, 'Sportarten mit mindestens 2 Touren, meiste zuerst');
  ok(r1[0].strecke.length === 1 && r1[0].strecke[0].start === day(2026, 2, 1), 'Gleichstand: frühere Tour zuerst');
  ok(r3[0].strecke.length === 3 && r3[0].aufstieg.map(t => t.up).join() === '900,800,600' && r3[0].hoehe[0].maxAlt === 2100 && r3[0].dauer[0].dur === 5 * 3600, 'beste drei');
  ok(r3[0].tempo.length === 2 && Math.abs(Z.tempo(r3[0].tempo[0]) - 15000 / 14400) < 1e-9, 'Tempo nur mit Zeit in Bewegung über 10 min');
  ok(r1[1].tempo.length === 0 && r1[1].strecke[0].dist === 30000, 'Ski alpin ohne Tempo');
  ok(Z.jeSportart(ts, 1, 1, []).some(g => g.sport === 'run') && Z.jeSportart([], 1).length === 0, 'Mindestzahl einstellbar, leer');
})();

/* ---------- 2.13.0 Wanderführer als Datei (calc-fuehrer-datei.js): Export, Prüfen, Zusammenführen ohne Überschreiben, Konflikte ---------- */
(() => {
  const FD = require(W + 'calc-fuehrer-datei.js'), FuL = require(W + 'calc-fuehrer.js');
  const linie = (la, lo, k) => Array.from({ length: 12 }, (_, i) => ({ lat: la + i * 0.001 * k, lon: lo + i * 0.0012, ele: 500 + i * 10 }));
  const meta = (id, ord, title, km) => ({ id, ord, title, km, up: 100, la: 47, lo: 11, bb: [47, 11, 47.1, 11.1], n: 12, f: title + '.gpx' });
  const lokal = [{ id: 'buchA', name: 'Rosner Karwendel', created: 1, next: 2, cover: 1, touren: [meta('t0', 0, 'Soiernhaus', 12.3), meta('t1', 1, 'Pleisenspitze', 15)] }];
  const pts = { buchA: { t0: FuL.packe(linie(47.4, 11.3, 1)), t1: FuL.packe(linie(47.3, 11.4, 2)) } };
  const ex = FD.exportiere(lokal, pts, { buchA: 'data:image/jpeg;base64,AAAA' }, { buchA: { t1: [{ start: day(2026, 7, 4), name: 'Pleisen' }] } }, { now: day(2026, 11, 22) });
  ok(ex.format === FD.FORMAT && ex.version === 1 && ex.buecher.length === 1 && ex.buecher[0].touren.length === 2 && !('cover' in ex.buecher[0]), 'Export ohne Titelbild (Vorgabe)');
  ok(ex.buecher[0].touren[1].gewandert[0].datum === '2026-07-04' && ex.buecher[0].touren[1].gewandert[0].name === 'Pleisen' && !ex.buecher[0].touren[0].gewandert, 'Auskunft „gewandert“');
  ok(FD.exportiere(lokal, pts, { buchA: 'data:image/jpeg;base64,AAAA' }, null, { mitCover: true }).buecher[0].cover === 'data:image/jpeg;base64,AAAA', 'Titelbild nur auf Wunsch');
  ok(FD.exportiere(lokal, pts, { buchA: 'data:image/png;base64,AAAA' }, null, { mitCover: true }).buecher[0].cover === undefined, 'nur JPEG-Titelbilder');
  ok(FD.dateiname(day(2026, 11, 22)) === 'Tourentagebuch-Wanderfuehrer-2026-11-22.json', 'Dateiname');
  // Prüfen
  for (const [bad, rx] of [['kein json', /kein JSON/], ['{"format":"x"}', /keine Wanderführer-Datei/], [JSON.stringify({ format: FD.FORMAT, version: 9, buecher: [] }), /neueren Version/], [JSON.stringify({ format: FD.FORMAT, version: 1 }), /keine Bücher/]]) {
    let m = ''; try { FD.lies(bad); } catch (e) { m = e.message; } ok(rx.test(m), 'Prüfung: ' + m);
  }
  const roh = JSON.parse(JSON.stringify(ex));
  roh.buecher[0].touren.push({ title: 'kaputt', km: 3, pts: { la: [1], lo: [1] } }, { title: '', km: 3, pts: roh.buecher[0].touren[0].pts });
  roh.buecher.push({ name: 'Rosner Allgäu', id: 'buchB', cover: 'data:image/jpeg;base64,BBBB', touren: [{ title: 'Grünten', km: 9.5, up: 700, pts: FuL.packe(linie(47.6, 10.4, 1)) }, { title: 'Grünten', km: 9.52, up: 700, pts: FuL.packe(linie(47.6, 10.4, 1)) }] });
  roh.buecher.push({ name: 'rosner karwendel ', id: 'andereId', touren: [{ title: 'Soiernhaus', km: 13.9, pts: roh.buecher[0].touren[0].pts }, { title: 'Schöttelkarspitze', km: 11, pts: FuL.packe(linie(47.45, 11.25, 1)) }] });
  roh.buecher[0].name = 'Karwendel (Rosner)';
  const d = FD.lies(JSON.stringify(roh));
  ok(d.buecher.length === 3 && d.defekt === 2 && d.buecher[0].touren.length === 2 && d.buecher[0].touren[0].punkte.length === 12, 'unlesbare Buchtouren gezählt');
  // Zusammenführen
  let k = 0; const pl = FD.plane(lokal, d, { buchA: true }, () => 'neu' + (k++));
  ok(pl.nNeu === 1 && pl.neu[0].buch.id === 'buchB' && pl.neu[0].buch.touren.length === 1 && pl.schon === 3, 'neues Buch, doppelte Buchtour im Buch zählt einmal ' + JSON.stringify([pl.nNeu, pl.schon]));
  ok(pl.cover.length === 1 && pl.cover[0].id === 'buchB', 'Titelbild nur für das neue Buch');
  ok(pl.ergaenzen.length === 1 && pl.ergaenzen[0].id === 'buchA' && pl.ergaenzen[0].touren.length === 1 && pl.ergaenzen[0].touren[0].title === 'Schöttelkarspitze' && pl.ergaenzen[0].touren[0].id === 't2' && pl.ergaenzen[0].touren[0].ord === 2, 'gleicher Name → vorhandenes Buch ergänzt');
  ok(pl.konflikte.length === 2 && /heißt in der Datei/.test(pl.konflikte[0]) && /Soiernhaus.*13,9 km.*12,3 km.*nicht übernommen/.test(pl.konflikte[1]), 'Konflikte ' + JSON.stringify(pl.konflikte));
  ok(pl.ergaenzen[0].pts.t2 && Math.abs(pl.ergaenzen[0].touren[0].la - 47.45) < 1e-9 && pl.ergaenzen[0].touren[0].bb.length === 4, 'Kennzahlen neu gerechnet');
  ok(/1 neues Buch · 1 neue Buchtour in einem vorhandenen Buch · 3 Buchtouren sind schon da · 1 Titelbild/.test(FD.zusammenfassung(pl)), FD.zusammenfassung(pl));
  // gleiche Datei noch einmal nach dem Import: nichts Neues; Kennung schon vergeben → neue Kennung
  const lokal2 = lokal.concat([pl.neu[0].buch]); lokal2[0] = Object.assign({}, lokal2[0], { touren: lokal2[0].touren.concat(pl.ergaenzen[0].touren) });
  const pl2 = FD.plane(lokal2, d, { buchA: true, buchB: true }, () => 'x');
  ok(pl2.nTouren === 0 && FD.zusammenfassung(pl2).indexOf('neu') < 0, 'zweiter Import ändert nichts: ' + FD.zusammenfassung(pl2));
  const pl3 = FD.plane([{ id: 'buchB', name: 'Ganz anders', next: 0, touren: [] }], { buecher: [{ id: null, name: 'Neu', touren: [] }, { id: 'buchB', name: 'Ganz anders', touren: [] }] }, {}, (() => { let i = 0; return () => 'id' + (i++); })());
  ok(pl3.neu.length === 1 && pl3.neu[0].buch.id === 'id0', 'ohne Kennung: neue Kennung');
})();


/* ---------- 2.30.0 Bücher inhaltlich zuordnen, doppelte Bücher finden und zusammenführen (calc-fuehrer-datei.js) ---------- */
(() => {
  const FD = require(W + 'calc-fuehrer-datei.js'), FuL = require(W + 'calc-fuehrer.js');
  const TIT = ['Roque Nublo', 'Pico de las Nieves', 'Tejeda', 'Barranco de Guayadeque', 'Mogán', 'Cruz de Tejeda', 'Presa de las Niñas', 'Artenara', 'Ayacata', 'Tamadaba'];
  const linie = (i, dx) => Array.from({ length: 14 }, (_, k) => ({ lat: 28.0 + i * 0.05 + k * 0.001 + (dx || 0), lon: -15.6 + i * 0.03 + k * 0.0012, ele: 500 + k * 10 }));
  const km = i => 5 + i * 1.5;
  const meta = (i, titel) => { const p = linie(i); return { id: 't' + i, ord: i, title: titel || TIT[i], km: km(i), up: 100, la: p[0].lat, lo: p[0].lon, bb: FuL.umrandung(p), n: p.length, f: '' }; };
  const buch = (id, name, idx, extra) => Object.assign({ id, name, created: 1, next: Math.max(...idx) + 1, cover: 0, touren: idx.map(i => meta(i)) }, extra || {});
  const ptsVon = (b) => Object.fromEntries(b.touren.map(t => [t.id, FuL.packe(linie(+t.id.slice(1)))]));
  const dateiBuch = (id, name, idx, o) => Object.assign({ id, name, touren: idx.map(i => ({ title: (o && o.titel && o.titel(i)) || TIT[i], km: km(i) * ((o && o.faktor) || 1), up: 100, pts: FuL.packe(linie(i, o && o.dx)) })) }, o && o.extra || {});
  const datei = (...bs) => FD.lies(JSON.stringify({ format: FD.FORMAT, version: 1, buecher: bs }));
  const neueId = () => { let i = 0; return () => 'neu' + (i++); };
  const alle = [0, 1, 2, 3, 4];
  // Auswirkung eines Plans auf die Bücherliste (wie Buecher.zusammenfuehren), um zweimaliges Importieren zu prüfen
  const anwenden = (lokal, pl) => {
    const l = lokal.map(b => Object.assign({}, b, { touren: b.touren.slice() }));
    for (const x of pl.neu) l.push(JSON.parse(JSON.stringify(x.buch)));
    for (const e of pl.ergaenzen) { const b = l.find(y => y.id === e.id); for (const t of e.touren) b.touren.push(t); b.next = e.next; if (e.ordner && !b.ordner) b.ordner = e.ordner; }
    return l;
  };
  const lp = (...bs) => Object.fromEntries(bs.map(b => [b.id, ptsVon(b)]));

  // Ursache: gleicher Inhalt, anderer Buchname – bisher (nur Name) ein zweites Buch, jetzt „passt zu“
  const A = buch('x1', 'Rosner Gran Canaria', alle);
  const f1 = datei(dateiBuch('Rosner Wanderführer Gran Canaria', 'Rosner Wanderführer Gran Canaria', alle));
  const p1 = FD.plane([A], f1, {}, neueId(), { lokalPts: lp(A) });
  ok(p1.nNeu === 0 && p1.nTouren === 0 && p1.ergaenzen.length === 0 && p1.schon === 5, 'anderer Buchname, gleiche Buchtouren: kein neues Buch ' + FD.zusammenfassung(p1));
  ok(p1.zuordnung[0].art === 'inhalt' && p1.zuordnung[0].ziel.id === 'x1' && p1.zuordnung[0].kandidat.n === 5 && p1.zuordnung[0].kandidat.m === 5 && p1.zuordnung[0].kandidat.stufe === 'sicher' && p1.zuordnung[0].gewaehlt === 'zu', 'Zuordnung nach Inhalt (5 von 5)');
  ok(FD.vonText(12, 14) === '12 von 14 Buchtouren schon da' && FD.vonText(1, 1) === '1 von 1 Buchtour schon da', 'Text „n von m“');
  ok(/1 Buch gehört zu einem vorhandenen Buch/.test(FD.zusammenfassung(FD.plane([A], datei(dateiBuch('b', 'Anders', [0, 1, 2, 3, 4, 5])), {}, neueId(), {}))), 'Zusammenfassung nennt die inhaltliche Zuordnung');
  // dein Buchname bleibt, nur Neues kommt dazu
  const f2 = datei(dateiBuch('Gran Canaria (Rosner)', 'Gran Canaria (Rosner)', [0, 1, 2, 3, 4, 5, 6]));
  const p2v = FD.plane([A], f2, {}, neueId(), { lokalPts: lp(A) });      // 5 von 7 = 71 %: Auswahl, Vorgabe neues Buch
  ok(p2v.zuordnung[0].kandidat.stufe === 'unsicher' && p2v.zuordnung[0].gewaehlt === 'neu' && p2v.nNeu === 1, '5 von 7: Auswahl, Vorgabe neues Buch');
  const p2 = FD.plane([A], f2, {}, neueId(), { lokalPts: lp(A), wahl: { 0: 'zu' } });
  ok(p2.nNeu === 0 && p2.ergaenzen.length === 1 && p2.ergaenzen[0].id === 'x1' && p2.ergaenzen[0].name === 'Rosner Gran Canaria' && p2.ergaenzen[0].touren.map(t => t.title).join() === 'Cruz de Tejeda,Presa de las Niñas' && p2.ergaenzen[0].touren[0].id === 't5' && p2.ergaenzen[0].next === 7, 'nur die neuen Buchtouren, Name bleibt: ' + JSON.stringify(p2.zuordnung[0]));
  ok(p2.zuordnung[0].kandidat.n === 5 && p2.zuordnung[0].kandidat.m === 7, '5 von 7');
  // Schreibweise: Groß/Klein, Leerzeichen, Bindestriche, Akzente; Länge ± 50 m bzw. ± 2 %
  const f3 = datei(dateiBuch('Irgendein Name', 'Irgendein Name', alle, { titel: i => ['ROQUE  NUBLO', 'pico-de-las-nieves', ' Tejeda ', 'Barranco de Guayadeque.', 'Mogan'][i], faktor: 1.015 }));
  const p3 = FD.plane([A], f3, {}, neueId(), {});
  ok(p3.nNeu === 0 && p3.schon === 5 && p3.zuordnung[0].art === 'inhalt', 'Schreibweise und 1,5 % Längenunterschied: schon da (ohne Strecken)');
  const f3b = datei(dateiBuch('Irgendein Name', 'Irgendein Name', alle, { faktor: 1.03 }));
  ok(FD.plane([A], f3b, {}, neueId(), {}).nNeu === 1, '3 % Längenunterschied: nicht dieselbe Buchtour');
  ok(FD.kmNah(10, 10.05) && FD.kmNah(0.2, 0.25) && FD.kmNah(20, 20.4) && !FD.kmNah(20, 20.5) && !FD.kmNah(10, 10.3), 'Länge: ± 0,05 km oder ± 2 %');
  ok(FD.normT('Bad-Tölz  Rundweg') === 'bad tolz rundweg' && FD.normT('Straße') === 'strasse' && FD.normT('!!!') === '!!!'.toLocaleLowerCase('de'), 'Normalisieren');
  // Strecken-Vergleich: anderer Titel, gleiche Strecke (leicht versetzt) – nur mit den gespeicherten Strecken
  const f4 = datei(dateiBuch('Fremd', 'Fremdes Buch', alle, { titel: i => 'Tour ' + (i + 1), dx: 0.0002 }));
  const p4 = FD.plane([A], f4, {}, neueId(), { lokalPts: lp(A) });
  ok(p4.nNeu === 0 && p4.schon === 5 && p4.zuordnung[0].art === 'inhalt', 'andere Titel, gleiche Strecke: schon da');
  ok(FD.plane([A], f4, {}, neueId(), {}).nNeu === 1, 'ohne Strecken im Gerät zählen nur Titel und Länge');
  const f4b = datei(dateiBuch('Fremd', 'Fremdes Buch', alle, { titel: i => 'Tour ' + (i + 1), dx: 0.05 }));
  ok(FD.plane([A], f4b, {}, neueId(), { lokalPts: lp(A) }).nNeu === 1, 'andere Strecke (5 km versetzt): nicht dieselbe Buchtour');
  const pa = linie(2), pb = pa.slice().reverse();
  ok(FD.gleicheStrecke(pa, pb) && FD.gleicheStrecke(pa, linie(2, 0.0003)) && !FD.gleicheStrecke(pa, linie(3)) && !FD.gleicheStrecke(pa, null), 'Streckenvergleich: auch rückwärts, nicht bei anderer Strecke');
  // Schwellen: 8 von 10 = 80 % → hinzufügen; 7 von 10 = Auswahl (Vorgabe neues Buch); 5 von 10 = Auswahl; 4 von 10 = neues Buch ohne Frage
  const L = buch('l10', 'Mein Buch', alle.concat([5, 6, 7, 8, 9]));
  const mit = (n, ...mehr) => datei(dateiBuch('fremd', 'Ganz anderer Name', Array.from({ length: n }, (_, i) => i).concat(mehr), {}));
  const fremde = (k, n) => datei({ id: 'fremd', name: 'Ganz anderer Name', touren: Array.from({ length: 10 }, (_, i) => i < k ? { title: TIT[i], km: km(i), up: 1, pts: FuL.packe(linie(i)) } : { title: 'Fremde Tour ' + i, km: 30 + i, up: 1, pts: FuL.packe(linie(20 + i)) }) });
  const sw = k => FD.plane([L], fremde(k, 10), {}, neueId(), { lokalPts: lp(L) });
  ok(sw(8).zuordnung[0].gewaehlt === 'zu' && sw(8).zuordnung[0].kandidat.stufe === 'sicher' && sw(8).nNeu === 0 && sw(8).nTouren === 2, '80 %: Vorgabe hinzufügen');
  ok(sw(10).zuordnung[0].gewaehlt === 'zu' && sw(10).nTouren === 0, '100 %');
  ok(sw(7).zuordnung[0].kandidat.stufe === 'unsicher' && sw(7).zuordnung[0].gewaehlt === 'neu' && sw(7).nNeu === 1, '70 %: Auswahl, Vorgabe neues Buch');
  ok(sw(5).zuordnung[0].kandidat && sw(5).zuordnung[0].kandidat.stufe === 'unsicher' && sw(5).zuordnung[0].kandidat.n === 5, '50 %: noch Auswahl');
  ok(sw(4).zuordnung[0].kandidat === null && sw(4).nNeu === 1 && sw(4).zuordnung[0].art === 'neu', '40 %: neues Buch, keine Frage');
  const wz = FD.plane([L], fremde(7, 10), {}, neueId(), { lokalPts: lp(L), wahl: { 0: 'zu' } });
  ok(wz.nNeu === 0 && wz.zuordnung[0].art === 'inhalt' && wz.zuordnung[0].gewaehlt === 'zu' && wz.ergaenzen[0].touren.length === 3, '70 % mit Wahl „hinzufügen“: 3 neue Buchtouren in „Mein Buch“');
  const wn = FD.plane([L], fremde(10, 10), {}, neueId(), { lokalPts: lp(L), wahl: { 0: 'neu' } });
  ok(wn.nNeu === 1 && wn.zuordnung[0].gewaehlt === 'neu' && wn.zuordnung[0].kandidat.stufe === 'sicher', 'Wahl „neues Buch“ gilt auch bei 100 %');
  // Teilbuch: vorhandenes Buch steckt zu ≥ 80 % (mindestens 3 Buchtouren) in der Datei
  const kl = buch('kl', 'Auswahl', [0, 1, 2, 3]);
  const gross = datei(dateiBuch('gr', 'Das ganze Buch', [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]));
  const pt = FD.plane([kl], gross, {}, neueId(), { lokalPts: lp(kl) });
  ok(pt.zuordnung[0].kandidat && pt.zuordnung[0].kandidat.stufe === 'unsicher' && pt.zuordnung[0].kandidat.n === 4, 'Teilbuch: Auswahl');
  // Kennung und Name gelten weiterhin (ohne Auswahl)
  const pk = FD.plane([A], datei(dateiBuch('x1', 'ROSNER  Gran-Canaria', [0, 1, 2, 3, 4, 5])), {}, neueId(), {});
  ok(pk.zuordnung[0].art === 'kennung' && pk.zuordnung[0].kandidat === null && pk.nTouren === 1, 'gleiche Kennung; Name nur anders geschrieben: kein Hinweis');
  const pn = FD.plane([A], datei(dateiBuch('zz', 'rosner gran canaria', [0, 1, 5])), {}, neueId(), {});
  ok(pn.zuordnung[0].art === 'name' && pn.ergaenzen[0].touren.length === 1, 'gleicher Name, anders geschrieben');
  // zweimal importieren ergibt nichts Neues (Inhalt, Name, neues Buch, Auswahl „neues Buch“)
  const dat = datei(dateiBuch('Gran Canaria (Rosner)', 'Gran Canaria (Rosner)', [0, 1, 2, 3, 4, 5], { extra: { ordner: ' Kanaren ' } }), dateiBuch('neuesB', 'Ganz neues Buch', [7, 8, 9]));
  const l0 = [A], q1 = FD.plane(l0, dat, {}, neueId(), { lokalPts: lp(A) });
  ok(q1.nNeu === 1 && q1.nTouren === 4 && q1.ergaenzen[0].ordner === 'Kanaren' && q1.neu[0].buch.touren.length === 3, 'erster Import ' + FD.zusammenfassung(q1));
  const l1 = anwenden(l0, q1), pts1 = Object.assign(lp(A), { x1: Object.assign(ptsVon(A), q1.ergaenzen[0].pts) }, { neuesB: q1.neu[0].pts });
  const q2 = FD.plane(l1, dat, {}, neueId(), { lokalPts: pts1 });
  ok(q2.nNeu === 0 && q2.nTouren === 0 && q2.ergaenzen.length === 0 && q2.cover.length === 0 && /9 Buchtouren sind schon da/.test(FD.zusammenfassung(q2)) && !/neue/.test(FD.zusammenfassung(q2)), 'zweiter Import: nichts Neues ' + FD.zusammenfassung(q2));
  // Auswahl „neues Buch“ (Vorgabe bei 70 %), danach noch einmal importieren
  const l1u = anwenden([L], FD.plane([L], fremde(7, 10), {}, neueId(), { lokalPts: lp(L) }));
  const u2 = FD.plane(l1u, fremde(7, 10), {}, neueId(), { lokalPts: Object.assign(lp(L), { neu0: {} }) });
  ok(l1u.length === 2 && u2.nNeu === 0 && u2.nTouren === 0, 'nach „neues Buch“ findet der nächste Import das Buch am Namen wieder');
  // Ordner nur ergänzen, nie überschreiben; Konflikt „gleicher Titel, andere Länge“ bleibt
  ok(FD.plane([buch('x1', 'Rosner Gran Canaria', alle, { ordner: 'Eigener' })], dat, {}, neueId(), {}).ergaenzen[0].ordner === undefined, 'vorhandener Ordner bleibt');
  ok(FD.exportiere([buch('o', 'Mit Ordner', [0], { ordner: 'Kanaren' })], { o: { t0: FuL.packe(linie(0)) } }, {}, null, {}).buecher[0].ordner === 'Kanaren', 'Ordner im Export');
  const pkonf = FD.plane([A], datei(dateiBuch('x1', 'Rosner Gran Canaria', [0, 1], { faktor: 1 }), { id: 'x1', name: 'Rosner Gran Canaria', touren: [{ title: 'Tejeda', km: 40, up: 1, pts: FuL.packe(linie(2)) }] }), {}, neueId(), {});
  ok(pkonf.konflikte.some(k => /Tejeda.*40,0 km.*7,9? ?km|Tejeda.*nicht übernommen/.test(k)), 'gleicher Titel, andere Länge: Unterschied, nicht übernommen ' + JSON.stringify(pkonf.konflikte));
  // Titelbild: nur wo keins ist, auch bei inhaltlicher Zuordnung
  const cv = 'data:image/jpeg;base64,AAAA';
  ok(FD.plane([A], datei(dateiBuch('c', 'Cover Buch', alle, { extra: { cover: cv } })), {}, neueId(), {}).cover[0].id === 'x1', 'Titelbild geht an das vorhandene Buch');
  ok(FD.plane([A], datei(dateiBuch('c', 'Cover Buch', alle, { extra: { cover: cv } })), { x1: true }, neueId(), {}).cover.length === 0, 'vorhandenes Titelbild bleibt');
  // zwei Bücher der Datei mit demselben Inhalt: das zweite findet das erste
  const zw = FD.plane([], datei(dateiBuch('a', 'Buch Eins', alle), dateiBuch('b', 'Buch Zwei', alle)), {}, neueId(), {});
  ok(zw.nNeu === 1 && zw.zuordnung[1].art === 'inhalt' && zw.neu[0].buch.touren.length === 5 && zw.schon === 5, 'zwei gleiche Bücher in der Datei werden eins');

  // ---------- 2.37.0 Mögliche Doppelte: Überspringen / Zusammenführen / Trotzdem neu anlegen ----------
  {
    const L1 = buch('x1', 'Rosner Gran Canaria', [0, 1, 2], { ordner: '' }), L2 = buch('y1', 'Allgäu', [7, 8, 9]);
    const std = { standard: 'skip', lokalPts: lp(L1, L2) };
    // Datei: (0) Name mit anderer Schreibweise + zwei neue Buchtouren + Ordner + Titelbild, (1) ganz neues Buch, (2) Buch mit anderer Kennung, aber gleichem Namen wie Allgäu
    const D = () => datei(dateiBuch('k0', 'ROSNER  Gran-Canaria', [0, 1, 2, 3, 4], { extra: { ordner: 'Kanaren', cover: 'data:image/jpeg;base64,AAAA' } }), dateiBuch('k1', 'Pyrenäen', [5, 6]), dateiBuch('k2', 'allgäu', [7, 8, 9]));
    const sk = FD.plane([L1, L2], D(), {}, neueId(), std);
    ok(sk.buecher.uebersprungen === 2 && sk.buecher.zusammengefuehrt === 0 && sk.buecher.neu === 1 && FD.buecherText(sk) === '2 übersprungen, 1 neu', 'Vorgabe Überspringen: ' + FD.buecherText(sk));
    ok(sk.nTouren === 2 && sk.ergaenzen.length === 0 && sk.cover.length === 0 && sk.neu.length === 1 && sk.neu[0].buch.name === 'Pyrenäen', 'Überspringen ändert vorhandene Bücher nicht (nur das neue Buch)');
    ok(FD.doppelteAus(sk).length === 2 && sk.zuordnung[0].doppelt.name === 'Rosner Gran Canaria' && sk.zuordnung[0].doppelt.grund === 'name' && sk.zuordnung[0].doppelt.n === 3 && sk.zuordnung[0].doppelt.m === 5 && sk.zuordnung[0].doppelt.neue === 2 && sk.zuordnung[1].doppelt === null, 'Doppelte erkannt (Groß/Klein, Leerzeichen, Bindestrich): 3 von 5, 2 neue');
    ok(sk.zuordnung[0].wahl === 'skip' && sk.zuordnung[1].wahl === null && sk.zuordnung[2].doppelt.name === 'Allgäu' && sk.zuordnung[2].doppelt.neue === 0, 'Wahl je Eintrag, kein Gegenstück: keine Wahl');
    const mg = FD.plane([L1, L2], D(), {}, neueId(), Object.assign({ dub: { 0: 'merge' } }, std));
    ok(mg.buecher.zusammengefuehrt === 1 && mg.buecher.uebersprungen === 1 && mg.buecher.neu === 1 && FD.buecherText(mg) === '1 übersprungen, 1 zusammengeführt, 1 neu', 'Zusammenführen gewählt: ' + FD.buecherText(mg));
    ok(mg.ergaenzen.length === 1 && mg.ergaenzen[0].id === 'x1' && mg.ergaenzen[0].touren.length === 2 && mg.ergaenzen[0].ordner === 'Kanaren' && mg.cover.some(c => c.id === 'x1') && mg.schon === 3, 'Zusammenführen ergänzt Buchtouren, Ordner und Titelbild');
    const nach = anwenden([L1, L2], mg), x1 = nach.find(b => b.id === 'x1');
    ok(x1.name === 'Rosner Gran Canaria' && x1.touren.length === 5 && x1.touren.slice(0, 3).every((t, i) => t.title === L1.touren[i].title && t.km === L1.touren[i].km), 'nichts überschrieben: Name und vorhandene Buchtouren bleiben');
    // Ordner und Titelbild des Geräts werden nie überschrieben
    const mitO = buch('x1', 'Rosner Gran Canaria', [0, 1, 2], { ordner: 'Meiner', cover: 1 });
    const m2 = FD.plane([mitO], D(), { x1: true }, neueId(), { dub: { 0: 'merge' }, lokalPts: lp(mitO) });
    ok(m2.ergaenzen[0].ordner === undefined && m2.cover.length === 0 && m2.konflikte.some(k => /Titelbild von „Rosner Gran Canaria“: deines bleibt/.test(k)), 'vorhandener Ordner und Titelbild bleiben');
    const nn = FD.plane([L1, L2], D(), {}, neueId(), Object.assign({ dub: { 0: 'neu', 2: 'neu' } }, std));
    ok(nn.buecher.neu === 3 && nn.buecher.uebersprungen === 0 && nn.nNeu === 3 && nn.neu.every(x => x.buch.id !== 'x1' && x.buch.id !== 'y1') && new Set(nn.neu.map(x => x.buch.id)).size === 3, 'Trotzdem neu anlegen: eigene neue Kennungen');
    ok(nn.neu[0].buch.touren.length === 5 && nn.zuordnung[0].art === 'neu' && nn.zuordnung[0].ziel === null && nn.zuordnung[0].wahl === 'neu', 'neu angelegtes Buch hat alle Buchtouren der Datei');
    // zweimal importieren: Vorgabe ändert nichts, auch nach „Zusammenführen“
    ok(FD.plane(anwenden([L1, L2], mg), D(), {}, neueId(), Object.assign({ lokalPts: lp(L1, L2) }, { standard: 'merge' })).nTouren === 0, 'nach Zusammenführen kommt beim zweiten Import nichts mehr dazu');
    const dn = anwenden([L1, L2], sk);
    ok(FD.plane(dn, D(), {}, neueId(), std).buecher.neu === 0, 'zweiter Import: Pyrenäen ist jetzt „doppelt“ und wird übersprungen');
    // Randfälle
    const leer = FD.plane([L1], datei(dateiBuch('k', 'Leer', [])), {}, neueId(), std);
    ok(leer.buecher.neu === 1 && FD.doppelteAus(leer).length === 0, 'Buch ohne Buchtouren, kein Gegenstück: neu');
    ok(FD.buecherText(FD.plane([], datei(), {}, neueId(), std)) === '' && FD.buecherText(null) === '', 'leere Datei: leerer Text');
    const gleichK = FD.plane([L1], datei(dateiBuch('x1', 'Ganz anderer Name', [0, 1, 2])), {}, neueId(), std);
    ok(gleichK.zuordnung[0].doppelt.grund === 'kennung' && gleichK.buecher.uebersprungen === 1, 'gleiche Kennung, anderer Name: Doppeltes');
    const gleichKM = FD.plane([L1], datei(dateiBuch('x1', 'Ganz anderer Name', [0, 1, 2, 3])), {}, neueId(), { dub: { 0: 'merge' }, lokalPts: lp(L1) });
    ok(gleichKM.konflikte.some(k => /heißt in der Datei „Ganz anderer Name“ – dein Name bleibt/.test(k)) && gleichKM.ergaenzen[0].touren.length === 1, 'Name aus der Datei überschreibt nichts');
    const gleichT = FD.plane([L1], datei(dateiBuch('x1', 'Rosner Gran Canaria', [0, 1, 2], { faktor: 1.5 })), {}, neueId(), { dub: { 0: 'merge' }, lokalPts: lp(L1) });
    ok(gleichT.nTouren === 0 && gleichT.konflikte.filter(k => /in der Datei .* bei dir/.test(k)).length === 3, 'gleicher Titel, andere Länge: nicht übernommen, aber ausdrücklich gemeldet (3 Unterschiede)');
    const inh = FD.plane([L1], datei(dateiBuch('q', 'Völlig anders', [0, 1, 2, 3])), {}, neueId(), { standard: 'skip', lokalPts: lp(L1) });
    ok(inh.zuordnung[0].doppelt.grund === 'inhalt' && inh.zuordnung[0].doppelt.n === 3 && inh.buecher.uebersprungen === 1, 'Doppeltes nach Inhalt (3 von 4)');
    const unb = FD.plane([L1], D(), {}, neueId(), { dub: { 0: 'quatsch', 7: 'merge' }, standard: 'nix', lokalPts: lp(L1) });
    ok(unb.zuordnung[0].wahl === 'merge', 'ungültige Wahl und Vorgabe: fällt auf das frühere Verhalten zurück (Name → zusammenführen)');
    // zwei Bücher der Datei mit gleichem Namen
    const zz = FD.plane([], datei(dateiBuch('a', 'Eins', alle), dateiBuch('b', 'eins', alle.concat([5]))), {}, neueId(), { standard: 'skip' });
    ok(zz.buecher.neu === 1 && zz.buecher.uebersprungen === 1 && zz.zuordnung[1].doppelt.name === 'Eins', 'zweites Buch gleichen Namens in der Datei: Doppeltes zum ersten');
    const zm = FD.plane([], datei(dateiBuch('a', 'Eins', alle), dateiBuch('b', 'eins', alle.concat([5]))), {}, neueId(), { dub: { 1: 'merge' } });
    ok(zm.neu[0].buch.touren.length === 6 && zm.buecher.zusammengefuehrt === 1, 'Zusammenführen ins erste Buch der Datei ergänzt die sechste Buchtour');
  }

  // ---------- Doppelte Bücher finden ----------
  const B1 = buch('b1', 'Rosner Gran Canaria', alle), B2 = buch('b2', 'Rosner Wanderführer Gran Canaria', alle.concat([5]));
  const B3 = buch('b3', 'Allgäu', [7, 8, 9]), B4 = buch('b4', 'rosner  gran-canaria', []);
  const pv = (b, t) => FuL.entpacke(ptsVon(b)[t.id]);
  const dd = FD.doppelte([B1, B2, B3], pv);
  ok(dd.anzahl === 2 && dd.gruppen.length === 1 && dd.gruppen[0].ids.join() === 'b2,b1' && dd.gruppen[0].paare[0].grund === 'inhalt' && dd.gruppen[0].paare[0].n === 5, 'zwei doppelte Bücher, größtes zuerst: ' + JSON.stringify(dd.gruppen));
  const dd2 = FD.doppelte([B1, B2, B3, B4], pv);
  ok(dd2.anzahl === 3 && dd2.gruppen[0].ids.length === 3, 'dritter mit gleichem Namen (leer) gehört in die Gruppe');
  ok(FD.doppelte([B1, B3], pv).anzahl === 0 && FD.doppelte([], pv).anzahl === 0 && FD.doppelte([B1], pv).gruppen.length === 0, 'verschiedene Bücher: keine Gruppe');
  ok(FD.doppelte([B1, buch('b5', 'Fünf von zehn', [0, 1, 7, 8, 9])], pv).anzahl === 0, 'wenig Gemeinsames (2 von 5): nicht doppelt');
  ok(FD.doppelte([B1, B2], null).anzahl === 2, 'auch ohne Strecken (Titel und Länge)');
  // Geschwindigkeit: 60 Bücher mit je 40 Buchtouren
  const viele = Array.from({ length: 60 }, (_, b) => ({ id: 'v' + b, name: 'Buch ' + b, created: b, next: 40, cover: 0, touren: Array.from({ length: 40 }, (_, i) => { const p = linie(b * 3 + (i % 7)); return { id: 't' + i, ord: i, title: 'Tour ' + b + '-' + i, km: 4 + i * 0.37, up: 1, la: p[0].lat, lo: p[0].lon, bb: FuL.umrandung(p), n: 14, f: '' }; }) }));
  const t0 = cpu(), dv = FD.doppelte(viele, (b, t) => FuL.entpacke(FuL.packe(linie(+b.id.slice(1) * 3 + (+t.id.slice(1) % 7))))); ok(dv.anzahl === 0 && cpu() - t0 < 4000, '60 Bücher × 40 Buchtouren in ' + (cpu() - t0) + ' ms');

  // ---------- Zusammenführen ----------
  const Z = buch('z', 'Rosner Wanderführer Gran Canaria', [0, 1, 2], { cover: 0, ordner: '' }), Q = buch('q', 'Rosner Gran Canaria', [0, 1, 2, 3, 4], { cover: 1, ordner: 'Kanaren' });
  const pz = FD.planeZusammen(Z, [Q], pv);
  ok(pz.nVerschoben === 2 && pz.nDoppelt === 3 && pz.quellen[0].verschoben.map(x => x.neu).join() === 't3,t4' && pz.quellen[0].doppelt.map(x => x.title).join() === 'Roque Nublo,Pico de las Nieves,Tejeda' && pz.next === 5, 'Plan: 2 neue, 3 doppelte');
  ok(pz.coverVon === 'q' && pz.ordner === 'Kanaren' && pz.zielName === 'Rosner Wanderführer Gran Canaria' && FD.zusammenText(pz) === '2 neue Buchtouren, 3 doppelte entfallen', 'Titelbild und Ordner kommen vom Buch, das sie hat; Name des Ziels bleibt');
  ok(pz.neueTouren.every(t => t.bb.length === 4 && t.km > 0) && pz.neueTouren[0].title === 'Barranco de Guayadeque', 'Kennzahlen der Buchtouren bleiben');
  ok(FD.planeZusammen(buch('z2', 'Z', [0], { cover: 1, ordner: 'Eigener' }), [Q], pv).coverVon === null && FD.planeZusammen(buch('z2', 'Z', [0], { cover: 1, ordner: 'Eigener' }), [Q], pv).ordner === null, 'Titelbild und Ordner des Ziels bleiben');
  // Titel verschieden, gleiche Strecke → doppelt; gleiche Titel, andere Strecke und Länge → bleibt
  const Qs = buch('qs', 'Quelle', [0, 1], {}); Qs.touren[0].title = 'Ganz anderer Titel';
  ok(FD.planeZusammen(Z, [Qs], pv).nDoppelt === 2, 'gleiche Strecke trotz anderem Titel: doppelt');
  ok(FD.planeZusammen(Z, [Qs], null).nDoppelt === 1 && FD.planeZusammen(Z, [Qs], null).nVerschoben === 1, 'ohne Strecken: nur Titel und Länge');
  // zwei Quellen: die zweite findet auch das, was die erste mitgebracht hat
  const Q2 = buch('q2', 'Noch ein Buch', [3, 4, 5]);
  const pz2 = FD.planeZusammen(Z, [Q, Q2], pv);
  ok(pz2.nVerschoben === 3 && pz2.nDoppelt === 5 && pz2.next === 6 && pz2.quellen[1].verschoben.map(x => x.title).join() === 'Cruz de Tejeda', 'zwei Quellen nacheinander');
  // belegte Kennungen im Ziel werden übersprungen
  const Zb = buch('zb', 'Z', [0]); Zb.touren.push(Object.assign(meta(9), { id: 't3', ord: 9 })); Zb.next = 2;
  ok(FD.planeZusammen(Zb, [Q], pv).neueTouren.every(t => !['t0', 't3'].includes(t.id) || t.title === TIT[0]) && new Set(FD.planeZusammen(Zb, [Q], pv).neueTouren.map(t => t.id)).size === FD.planeZusammen(Zb, [Q], pv).neueTouren.length, 'keine doppelten Kennungen im Ziel');
  // Zwischenspeicher „gewandert“ wandert mit
  const cache = { v: FuL.VERSION, t: { tour1: { s: 'sg', b: { q: '1-01-', z: '10-' } }, tour2: { s: 'sg2', b: { q: '--1-1' } } } };
  const c2 = FD.uebertrageCache(JSON.parse(JSON.stringify(cache)), pz);
  ok(c2.t.tour1.b.q === undefined && c2.t.tour1.b.z.slice(0, 3) === '10-', 'Einträge des gelöschten Buchs entfallen, die des Ziels bleiben');
  ok(c2.t.tour1.b.z[3] === '1' && c2.t.tour2.b.z[3] === '-' && c2.t.tour2.b.z[4] === '1' && !c2.t.tour2.b.q, 'gewandert-Zeichen der verschobenen Buchtouren stehen an der neuen Stelle ' + JSON.stringify(c2.t));
})();


/* ---------- 2.41.0 Kommentar zum Foto (calc-fotokommentar.js): ein Kommentar je Foto im Feld note, Übernahme der alten Liste (kv „comments“) ohne Verlust ---------- */
{
  const K = require(W + 'calc-fotokommentar.js');
  ok(K.MAX === 500, 'höchstens 500 Zeichen');
  ok(K.norm('  a\r\nb \r') === 'a\nb' && K.norm(null) === '' && K.norm(undefined) === '' && K.norm(5) === '5', 'norm: Zeilenenden, Rand, Nicht-Text');
  ok(K.kuerzen('x'.repeat(600)).length === 500 && K.kuerzen('kurz') === 'kurz', 'kürzen auf 500');
  ok(K.kuerzen('a'.repeat(499) + '😀').length === 499, 'kürzen zerreißt kein Zeichenpaar');
  ok(K.zaehler('abc').text === '3 / 500' && K.zaehler('abc').rest === 497 && !K.zaehler('abc').voll && K.zaehler('a'.repeat(500)).voll, 'Zähler');
  ok(K.zaehler('a'.repeat(620)).max === 620 && K.zaehler('a'.repeat(620)).rest === 0, 'ein übernommener, längerer Kommentar wird nicht abgeschnitten (Zähler richtet sich nach ihm)');
  ok(K.zusammen('', 'B') === 'B' && K.zusammen('A', '') === 'A' && K.zusammen('A', 'B') === 'A\n\nB' && K.zusammen('Gipfel am Morgen', 'Gipfel') === 'Gipfel am Morgen' && K.zusammen('Gipfel', 'Gipfel am Morgen') === 'Gipfel am Morgen', 'zusammen: leer, verschieden, enthalten');
  ok(K.von({ note: ' x ' }) === 'x' && K.von({}) === '' && K.von(null) === '', 'von');
  ok(K.ausListe([{ ts: 2, text: 'zweiter' }, { ts: 1, text: 'erster' }, { ts: 3 }, null, { ts: 4, text: 'erster' }]) === 'erster\n\nzweiter', 'alte Liste nach Zeit, ohne Doppelte und ohne Kaputtes');
  // Übernahme: vorhandener Kommentar bleibt, alte Texte kommen dahinter; Fotos ohne Eintrag bleiben in der Liste; Eingaben unverändert
  const ph = [{ id: 'a', note: 'Foto + Text' }, { id: 'b', note: '' }, { id: 'c' }, { id: 'd', note: 'schon da' }];
  const cm = { a: [{ id: '1', ts: 5, text: 'später' }, { id: '2', ts: 1, text: 'früher' }], b: [{ id: '3', ts: 1, text: 'nur Liste' }], d: [{ id: '4', ts: 1, text: 'schon da' }], z: [{ id: '5', ts: 1, text: 'Foto fehlt' }], y: [] };
  const kopie = JSON.stringify([ph, cm]);
  const m = K.migrieren(ph, cm);
  const nach = Object.fromEntries(m.fotos.map(p => [p.id, p.note]));
  ok(nach.a === 'Foto + Text\n\nfrüher\n\nspäter' && nach.b === 'nur Liste' && !('d' in nach) && !('c' in nach), 'Übernahme: ' + JSON.stringify(nach));
  ok(Object.keys(m.rest).join() === 'z' && m.rest.z[0].text === 'Foto fehlt' && m.n === 3, 'Rest und Zahl: ' + JSON.stringify(m));
  ok(JSON.stringify([ph, cm]) === kopie, 'Eingaben nicht verändert');
  // idempotent: zweiter Lauf mit dem Ergebnis ändert nichts mehr; erneut eingespielte alte Liste (Sicherung) doppelt nichts
  const ph2 = ph.map(p => m.fotos.find(x => x.id === p.id) || p), m2 = K.migrieren(ph2, m.rest), m3 = K.migrieren(new Map(ph2.map(p => [p.id, p])), cm);
  ok(!m2.fotos.length && Object.keys(m2.rest).join() === 'z', 'zweiter Lauf ändert nichts');
  ok(!m3.fotos.length, 'dieselbe alte Liste nochmals (Sicherung eingespielt): kein Doppeltes');
  ok(K.migrieren({ a: { id: 'a', note: '' } }, { a: [{ ts: 1, text: 'X' }] }).fotos[0].note === 'X' && K.migrieren([], null).n === 0, 'Objekt als Foto-Quelle; leere Liste');
  // Sicherung: kv „comments“ vereinigen
  const v = K.vereinigeListen({ a: [{ id: '1', text: 'A' }] }, { a: [{ id: '1', text: 'A' }, { id: '2', text: 'B' }], c: [{ id: '3', text: 'C' }] });
  ok(v.a.length === 2 && v.c.length === 1 && K.vereinigeListen(null, undefined) && Object.keys(K.vereinigeListen(null, undefined)).length === 0, 'Listen vereinigen');
  // Dubletten-Zusammenführung bleibt funktionsfähig (Kommentar beider Fotos, alte Liste wandert weiter)
  const FD2 = require(W + 'calc-fotodoppelt.js'), kk = FD2.uebernehmen({ id: 'k', note: 'eins' }, [{ id: 'd1', note: 'zwei' }, { id: 'd2', note: 'eins' }]);
  ok(kk.foto.note === 'eins\n\nzwei' && kk.felder.join() === 'Kommentar', 'Dubletten: beide Kommentare bleiben');
  ok(FD2.wert({ id: 'x', note: 'k' }) === 1 && FD2.wert({ id: 'y' }, { kommentare: { y: 2 } }) === 1, 'Dubletten: Kommentar zählt für „behalten“ (neu und alt)');
}

/* ---------- 2.16.0 3D-Flug (calc-flug.js): Stufen, pixelRatio, Ausdünnen, Hysterese der Anpassung, Kamera als reine Funktion ---------- */
{
  const FC = require(W + 'calc-flug.js');
  // Stufen: Vorgabe auf Handys „Flüssig“, sonst „Normal“; Unbekanntes → Vorgabe; jede Stufe vollständig
  ok(FC.stufe('', true) === 'fluessig' && FC.stufe(undefined, false) === 'normal' && FC.stufe('quatsch', true) === 'fluessig' && FC.stufe('schoen', true) === 'schoen', 'Stufe/Vorgabe');
  for (const k of FC.FOLGE) { const s = FC.STUFEN[k]; ok(['pr', 'dem', 'ueber', 'neig', 'hud', 'spur', 'tol'].every(x => typeof s[x] === 'number') && typeof s.schatten === 'boolean', 'Stufe ' + k + ' vollständig'); }
  ok(FC.WAHL.map(w => w[0]).join() === 'fluessig,normal,schoen', 'Auswahl in der Reihenfolge Flüssig, Normal, Schön');
  // Flüssiger = weniger Last: Auflösung, Höhenkacheln, Neigung fallen; Takte werden länger
  const [a, b, c] = ['fluessig', 'normal', 'schoen'].map(k => FC.STUFEN[k]);
  ok(a.pr < b.pr && b.pr < c.pr && a.dem <= b.dem && b.dem <= c.dem && a.neig < c.neig && a.hud >= b.hud && b.hud >= c.hud && a.spur > c.spur && a.tol > c.tol && !a.schatten && c.schatten, 'Stufen sind geordnet');
  // pixelRatio: höchstens das des Geräts und höchstens die Grenze der Stufe
  A.deepStrictEqual([FC.pixelRatio('fluessig', 3), FC.pixelRatio('normal', 3), FC.pixelRatio('schoen', 3), FC.pixelRatio('schoen', 2), FC.pixelRatio('normal', 1), FC.pixelRatio('fluessig', 0), FC.pixelRatio('x', 2.75)], [1, 1.5, 2.5, 2, 1, 1, 1]); n++;
  ok(FC.tiefer('schoen') === 'normal' && FC.tiefer('normal') === 'fluessig' && FC.tiefer('fluessig') === null && FC.tiefer('x') === null, 'eine Stufe tiefer');
  // Ausdünnen: Gerade → 2 Punkte; Zickzack über Toleranz bleibt; lange, gleichmäßig abgetastete Spur deutlich kleiner; Ränder immer dabei
  const gerade = Array.from({ length: 500 }, (_, i) => [11 + i * 1e-4, 47 + i * 5e-5]);
  ok(FC.duenneIdx(gerade, 1).join() === '0,499', 'Gerade auf zwei Punkte');
  const zz = Array.from({ length: 11 }, (_, i) => [11 + i * 1e-3, 47 + (i % 2 ? 1e-3 : 0)]);      // 110 m Zacken
  ok(FC.duenneIdx(zz, 5).length === 11 && FC.duenneIdx(zz, 500).length === 2, 'Zacken bleiben über der Toleranz, verschwinden darunter');
  const lang = Array.from({ length: 900 }, (_, i) => { const t = i / 899 * Math.PI * 2; return [11.35 + 0.05 * Math.sin(t) + 0.004 * Math.sin(t * 9), 47.25 + 0.03 * Math.cos(t)]; });
  for (const [k, min] of [['fluessig', 60], ['normal', 50], ['schoen', 35]]) {
    const r = FC.duenneIdx(lang, FC.STUFEN[k].tol), pct = Math.round(100 * (1 - r.length / lang.length));
    ok(pct >= min && r[0] === 0 && r[r.length - 1] === 899 && r.every((x, i) => !i || x > r[i - 1]), 'lange Spur ' + k + ': ' + pct + ' % weniger Punkte (≥ ' + min + ' %)');
  }
  // Abweichung der ausgedünnten Linie bleibt unter der Toleranz (Stichprobe: Abstand jedes Originalpunkts zum Polygonzug)
  (() => {
    const tol = 3, r = FC.duenneIdx(lang, tol), kx = 111320 * Math.cos(47.25 * Math.PI / 180), ky = 110540; let worst = 0;
    for (let j = 0; j < r.length - 1; j++) for (let i = r[j]; i <= r[j + 1]; i++) {
      const [ax, ay] = [lang[r[j]][0] * kx, lang[r[j]][1] * ky], [bx, by] = [lang[r[j + 1]][0] * kx, lang[r[j + 1]][1] * ky], [px, py] = [lang[i][0] * kx, lang[i][1] * ky];
      const L = (bx - ax) ** 2 + (by - ay) ** 2, t = L ? Math.max(0, Math.min(1, ((px - ax) * (bx - ax) + (py - ay) * (by - ay)) / L)) : 0;
      worst = Math.max(worst, Math.hypot(px - ax - t * (bx - ax), py - ay - t * (by - ay)));
    }
    ok(worst <= tol + 1e-6, 'größte Abweichung ' + worst.toFixed(2) + ' m ≤ ' + tol + ' m');
  })();
  ok(FC.duenneIdx([[1, 1]], 5).join() === '0' && FC.duenneIdx([], 5).length === 0 && FC.duenneIdx([[1, 1], [1, 1], [1, 1]], 5).join() === '0,2', 'Randfälle');
  ok(FC.faellig(null, 5, 200) && !FC.faellig(100, 299, 200) && FC.faellig(100, 300, 200), 'Drosselung fällig');
  // Anpassung: 30 Bilder Ø > 40 ms → eine Stufe tiefer; dann Ruhe (60 Bilder) + neues volles Fenster; nie hoch; Ausreißer zählen nicht
  (() => {
    const s = FC.adaptiv('schoen'); let wechsel = [];
    const feed = (k, ms) => { for (let i = 0; i < k; i++) { const r = FC.adaptivSchritt(s, ms); if (r) wechsel.push([r, i]); } };
    feed(29, 55); ok(!wechsel.length && s.stufe === 'schoen', 'unter einem vollen Fenster keine Änderung');
    feed(1, 55); ok(wechsel.length === 1 && wechsel[0][0] === 'normal' && s.stufe === 'normal', 'nach 30 langsamen Bildern → Normal');
    wechsel = []; feed(60 + 29, 55); ok(!wechsel.length && s.stufe === 'normal', 'Hysterese: Ruhezeit und neues Fenster');
    feed(1, 55); ok(wechsel.length === 1 && s.stufe === 'fluessig', 'danach → Flüssig');
    wechsel = []; feed(500, 80); ok(!wechsel.length && s.stufe === 'fluessig', 'unter Flüssig geht es nicht');
    const g = FC.adaptiv('schoen'); for (let i = 0; i < 300; i++) FC.adaptivSchritt(g, i % 2 ? 38 : 41); ok(g.stufe === 'schoen', 'Ø knapp unter der Grenze (39,5 ms): bleibt');
    const h = FC.adaptiv('normal'); for (let i = 0; i < 300; i++) FC.adaptivSchritt(h, i % 10 ? 16 : 2000); ok(h.stufe === 'normal', 'einzelne sehr lange Abstände (Pause, Hintergrund) zählen nicht');
    const w = FC.adaptiv('schoen'); for (let i = 0; i < 1000; i++) FC.adaptivSchritt(w, 16); ok(w.stufe === 'schoen', 'schnelle Bilder: nie hochschalten/kein Wechsel');
  })();
  // Kamera: reine Funktion der Position – gleiches u → gleiche Kamera, egal in welcher Reihenfolge/wie oft abgefragt (Bild-für-Bild-Export)
  (() => {
    const N = 400, S = Array.from({ length: N }, (_, i) => ({ lat: 47 + 0.01 * Math.sin(i / 40), lng: 11 + i * 2e-4 })), P = S.map(s => Object.assign({ trans: false }, s));
    const B = { S, P, brg: FC.peilungen(S, 8, 4), neig: FC.neigTabelle(N, 4) };
    const o = { neigung: 'auto', basis: 60, zBase: 14.8, set: false, rec: false };
    const vor = [0, 0.13, 0.5, 0.77, 1].map(u => JSON.stringify(FC.kamera(u, B, o)));
    for (let k = 0; k < 2000; k++) FC.kamera(Math.random(), B, o);
    const nach = [1, 0.77, 0.5, 0.13, 0].map(u => JSON.stringify(FC.kamera(u, B, o))).reverse();
    ok(vor.join() === nach.join(), 'Kamera hängt nur von u ab');
    const k0 = FC.kamera(0.5, B, o); ok(k0.zoom === null && k0.pitch === 60 && Math.abs(k0.center[1] - (47 + 0.01 * Math.sin(199.5 / 40))) < 1e-3, 'Einzelflug: Zoom frei, Grundneigung ohne Tabelle');
    ok(FC.kamera(0.5, B, Object.assign({}, o, { neigung: 'fest' })).pitch === null, 'feste Neigung: Kamera lässt sie stehen');
    ok(FC.kamera(0.5, B, Object.assign({}, o, { rec: true })).zoom === 14.8 + 0.9, 'Aufnahme etwas näher');
    // Berg in der Tabelle: Neigung sinkt schon vor der Stelle und steigt danach wieder
    B.neig.w[50] = 40; const at = i => FC.kamera(i / (N - 1), B, o).pitch;
    ok(at(186) === 60 && at(190) < 60 && at(190) > 40 && at(194) === 40 && at(200) === 40 && at(206) > 40 && at(212) === 60, 'Berg früh vorweggenommen: ' + [at(186), at(190), at(194), at(200), at(206), at(212)].join('/'));
    // Blickrichtung ohne Sprung über 0°/360°
    const ring = Array.from({ length: 100 }, (_, i) => ({ lat: 47 + 0.01 * Math.cos(i / 99 * 2 * Math.PI), lng: 11 + 0.015 * Math.sin(i / 99 * 2 * Math.PI) })), br = FC.peilungen(ring, 3, 2);
    let maxd = 0; for (let i = 1; i < 97; i++) maxd = Math.max(maxd, Math.abs(((br[i] - br[i - 1] + 540) % 360) - 180));
    ok(maxd < 15, 'geglättete Blickrichtung ohne Sprung (größter Schritt ' + maxd.toFixed(1) + '°)');
    ok(Math.abs(FC.winkelLerp(350, 10, 0.5) % 360) < 1e-9 && FC.winkelLerp(10, 350, 0.25) === 5, 'Winkel über 0° interpoliert');
    // Reiseflug-Übergang: Zoom heraus und flacher in der Mitte
    const P2 = P.map((p, i) => Object.assign({}, p, i >= 100 && i <= 140 ? { trans: true, tq: (i - 99) / 42 } : {}));
    const kt = FC.kamera(120 / (N - 1), Object.assign({}, B, { P: P2, neig: null }), Object.assign({}, o, { set: true }));
    ok(kt.zoom < 14.8 - 3.5 && kt.pitch < 60 - 20, 'Übergang: höher und flacher');
  })();
  // freie Sicht: flaches Land → Grundneigung, voll; Berg hinter dem Punkt → flacher; fehlende Höhen → voll = false
  const flach = FC.freieNeigung(() => 500, 11, 47, 0, 64, 1500), berg = FC.freieNeigung((lng, lat) => (lat < 47 ? 1400 : 0), 11, 47, 0, 64, 1500), leer = FC.freieNeigung(() => null, 11, 47, 0, 64, 1500);
  ok(flach.th === 28 || flach.voll, 'flach berechnet'); ok(FC.freieNeigung(() => 0, 11, 47, 0, 64, 1500).th === 64, 'ohne Hindernis Grundneigung');
  ok(berg.th < 64 && berg.voll, 'Berg im Rücken der Kamera → flacher (' + berg.th + '°)'); ok(leer.th === 64 && !leer.voll, 'ohne Höhendaten: Grundneigung, später nachrechnen');
}

/* ---------- 2.17.0 Video-Export (calc-flug.js FlugCalc.video, calc-mp4.js): Auflösung, Datenrate, Bildzahl, Zeitstempel, Grenzen, MP4-Verpackung ---------- */
{
  const V = require(W + 'calc-flug.js').video, M = require(W + 'calc-mp4.js');
  // Größen: kurze Seite × Format; alle gerade; dieselben Zahlen stehen in VideoExportPlanCheck.java
  A.deepStrictEqual([720, 1080, 1440, 2160].map(k => V.groesse(k, 'quer')), [{ w: 1280, h: 720 }, { w: 1920, h: 1080 }, { w: 2560, h: 1440 }, { w: 3840, h: 2160 }]); n++;
  A.deepStrictEqual([V.groesse(1080, 'hoch'), V.groesse(1080, 'quadrat'), V.groesse(2160, 'hoch')], [{ w: 1080, h: 1920 }, { w: 1080, h: 1080 }, { w: 2160, h: 3840 }]); n++;
  // Kartenfeld: immer 720 CSS-Pixel kurze Seite, Zeichenfläche genau w × h
  for (const k of [720, 1080, 1440, 2160]) for (const f of ['quer', 'hoch', 'quadrat']) {
    const s = V.groesse(k, f), fe = V.feld(s.w, s.h);
    ok(Math.min(fe.cw, fe.ch) === 720 && Math.round(fe.cw * fe.pr) === s.w && Math.round(fe.ch * fe.pr) === s.h, 'Feld ' + k + ' ' + f + ': ' + JSON.stringify(fe));
  }
  // Datenrate: 1080p 18, 1440p 30, 2160p 50 Mbit/s; 60 Bilder/s × 1,5; HEVC kleiner; quadratisch kleiner; steigt mit der Auflösung
  A.deepStrictEqual([[1280, 720], [1920, 1080], [2560, 1440], [3840, 2160]].map(([w, h]) => V.bitrate(w, h, 30, 'avc') / 1e6), [8, 18, 30, 50]); n++;
  ok(V.bitrate(1920, 1080, 60, 'avc') === 27e6 && V.bitrate(1080, 1920, 30, 'avc') === 18e6 && V.bitrate(1080, 1080, 30, 'avc') === 10e6, 'Datenrate 60 fps / hoch / quadratisch: ' + V.bitrate(1080, 1080, 30, 'avc'));
  ok(V.bitrate(3840, 2160, 30, 'hevc') === 32.5e6 && V.bitrate(320, 240, 30, 'avc') >= 1e6, 'HEVC und Kleinstgröße');
  // Bildzahl und Zeitstempel: 60 s × 30 + 1 s Standbild; Zeitstempel ganzzahlig, gleichmäßig, Bild i bei i/fps
  ok(V.bilder(60, 30) === 1830 && V.bilder(100, 60) === 6060 && V.bilder(10, 30) === 330, 'Bildzahl');
  ok(V.zeitUs(0, 30) === 0 && V.zeitUs(1, 30) === 33333 && V.zeitUs(30, 30) === 1e6 && V.zeitUs(3, 60) === 50000 && V.zeitUs(1829, 30) === 60966667, 'Zeitstempel µs');
  let mono = true; for (let i = 1; i < 9000; i++) { const d = V.zeitUs(i, 30) - V.zeitUs(i - 1, 30); if (d < 33333 || d > 33334) mono = false; } ok(mono, 'Zeitstempel gleichmäßig (33333/33334 µs)');
  // Flugzeit je Bild: Videozeit gestreckt auf die Flugdauer, danach Standbild auf dem Ende
  ok(V.flugZeit(0, 30, 60, 100) === 0 && Math.abs(V.flugZeit(900, 30, 60, 100) - 50) < 1e-9 && V.flugZeit(1800, 30, 60, 100) === 100 && V.flugZeit(1829, 30, 60, 100) === 100, 'Flugzeit');
  // Größe, Platzbedarf, Rechenzeit
  ok(Math.abs(V.mb(18e6, 61) - 139.995) < 0.01 && V.bedarfMB(140) === 780, 'Größe/Bedarf: ' + V.mb(18e6, 61));
  ok(V.rechenzeit(1830, 500) === 915 && V.rechenzeit(100, 0, 2160) === 120 && V.rechenzeit(100, null, 999) === 40, 'Rechenzeit');
  // Prüfung: passt, zu lang, zu viele Bilder, Kodierer/Grafik zu klein, Speicher, 4K-Warnung bei wenig Arbeitsspeicher
  let r = V.pruefe({ kurz: 1080, format: 'quer', fps: 30, dauer: 60, codec: 'avc' }, { encLang: 3840, encKurz: 2160, glMax: 8192, freiMB: 50000, ramGB: 16 });
  ok(r.w === 1920 && r.h === 1080 && r.n === 1830 && r.bitrate === 18e6 && !r.fehler.length && !r.warn.length, 'gültig: ' + JSON.stringify(r));
  ok(V.pruefe({ kurz: 1080, format: 'quer', fps: 60, dauer: 300 }, {}).fehler.some(f => /Zu viele Bilder \(18060\)/.test(f)), 'mehr als 9000 Bilder');
  ok(V.pruefe({ kurz: 1080, format: 'quer', fps: 30, dauer: 300 }, {}).n === 9030 && V.pruefe({ kurz: 1080, format: 'quer', fps: 30, dauer: 299 }, {}).fehler.length === 0, 'Grenze 9000: 299 s geht, 300 s + Standbild nicht');
  ok(V.pruefe({ kurz: 1080, format: 'quer', fps: 30, dauer: 3 }, {}).fehler.length === 1 && V.pruefe({ kurz: 1080, format: 'quer', fps: 30, dauer: 400 }, {}).fehler.length >= 1, 'zu kurz / zu lang');
  ok(/Kodierer/.test(V.pruefe({ kurz: 2160, format: 'quer', fps: 30, dauer: 30 }, { encLang: 1920, encKurz: 1088 }).fehler.join()), 'Kodierer zu klein');
  ok(V.pruefe({ kurz: 1080, format: 'hoch', fps: 30, dauer: 30 }, { encLang: 1920, encKurz: 1088 }).fehler.length === 0, 'Hochformat: lange/kurze Seite zählen');
  ok(/Grafik/.test(V.pruefe({ kurz: 2160, format: 'quer', fps: 30, dauer: 30 }, { glMax: 2048 }).fehler.join()), 'Grafik zu klein');
  r = V.pruefe({ kurz: 1080, format: 'quer', fps: 30, dauer: 60 }, { freiMB: 600 }); ok(/Zu wenig freier Speicher: etwa 780 MB nötig, 600 MB frei/.test(r.fehler.join()), 'Speicher: ' + r.fehler);
  ok(V.pruefe({ kurz: 2160, format: 'quer', fps: 30, dauer: 30 }, { ramGB: 6 }).warn.length === 1 && V.pruefe({ kurz: 1440, format: 'quer', fps: 30, dauer: 30 }, { ramGB: 6 }).warn.length === 0, '4K-Warnung unter 8 GB');
  A.deepStrictEqual(V.angebot('quer', { encLang: 1920, encKurz: 1088, glMax: 4096 }).map(a => a.ok), [true, true, false, false]); n++;
  A.deepStrictEqual(V.angebot('quer', { encLang: 4096, encKurz: 2304, glMax: 3000 }).map(a => a.grund), ['', '', '', 'Grafik zu klein']); n++;
  // Dateiname
  ok(V.name('Über die Zugspitze (Höllental)', new Date(2026, 6, 4).getTime()) === 'Flug_Ueber_die_Zugspitze_Hoellental_2026-07-04.mp4', V.name('Über die Zugspitze (Höllental)', new Date(2026, 6, 4).getTime()));
  ok(V.name('', new Date(2026, 0, 2).getTime()) === 'Flug_Tour_2026-01-02.mp4' && V.name('a/b\\c:..', new Date(2026, 0, 2).getTime()) === 'Flug_a_b_c_2026-01-02.mp4' && V.name('x'.repeat(100), 1).length === 'Flug__1970-01-01.mp4'.length + 60, 'Dateiname sicher und kurz');
  // Fotos: erscheinen beim Vorbeiflug, bleiben 4,5 s, das nächste löst ab
  const fu = [0.1, 0.12, 0.5];      // bei 60 s: 6 s, 7,2 s, 30 s
  A.deepStrictEqual([0, 5.99, 6, 7, 7.2, 11.6, 11.8, 30, 34.4, 34.6].map(t => V.fotoBei(fu, t, 60)), [-1, -1, 0, 0, 1, 1, -1, 2, 2, -1]); n++;
  ok(/OpenStreetMap/.test(V.quelle('osm')) && /OpenTopoMap/.test(V.quelle('topo')) && /Esri/.test(V.quelle('sat')) && /Höhen/.test(V.quelle('x')), 'Kartenquelle immer');
  // Codec-Kennungen mit passender Stufe
  A.deepStrictEqual([[1280, 720, 30, 8e6], [1920, 1080, 30, 18e6], [1920, 1080, 60, 27e6], [2560, 1440, 30, 30e6], [3840, 2160, 30, 50e6], [3840, 2160, 60, 75e6]].map(a => V.avcCodec(...a)),
    ['avc1.64001F', 'avc1.640028', 'avc1.64002A', 'avc1.640032', 'avc1.640033', 'avc1.640034']); n++;
  ok(V.avcCodec(1920, 1080, 30, 18e6, 'base') === 'avc1.42E028' && V.avcCodec(1920, 1080, 30, 18e6, 'main') === 'avc1.4D4028', 'Profile');
  A.deepStrictEqual([[1280, 720, 30], [1920, 1080, 30], [1920, 1080, 60], [3840, 2160, 30], [3840, 2160, 60]].map(a => V.hevcCodec(...a)), ['hvc1.1.6.L93.B0', 'hvc1.1.6.L120.B0', 'hvc1.1.6.L123.B0', 'hvc1.1.6.L150.B0', 'hvc1.1.6.L153.B0']); n++;

  // MP4: Kopf, Bilder, Ende – Kästen lesbar, Größen, Schlüsselbilder, Zeiten, Offsets zeigen auf die Bilddaten
  const mp = (codec, nB, fps, keyAlle, umsortiert) => {
    const s = M.schreiber({ codec, w: 640, h: 360, fps }), parts = [s.kopf()];
    for (let i = 0; i < nB; i++) {
      const len = 100 + (i * 37) % 900, b = new Uint8Array(len).fill(i & 255); b[0] = 0xAB; b[1] = i & 255;
      const j = umsortiert && i > 0 ? (i % 2 ? i + 1 : i - 1) : i;      // B-Bild-artig: Darstellung vertauscht
      parts.push(b); s.probe(len, keyAlle || i % 30 === 0, V.zeitUs(Math.min(j, nB - 1), fps));
    }
    const e = s.ende(Uint8Array.of(1, 0x64, 0, 0x28, 0xff, 0xe1, 0, 0)), all = new Uint8Array(parts.reduce((a, p) => a + p.length, 0) + e.moov.length);
    let k = 0; for (const p of parts) { all.set(p, k); k += p.length; } all.set(e.moov, k); all.set(e.patch, e.patchAt);
    return { all, e };
  };
  const { all, e } = mp('avc', 95, 30, false, false), bx = M.boxen(all);
  ok(bx.map(x => x.type).join() === 'ftyp,mdat,moov' && e.bytes === all.length, 'Reihenfolge ftyp, mdat, moov');
  const dv = new DataView(all.buffer), rd = (b, o) => dv.getUint32(b.at + o);
  ok(String.fromCharCode(...all.subarray(8, 12)) === 'isom' && bx[1].head === 16 && bx[1].size === all.length - bx[0].size - e.moov.length, 'mdat-Größe (64 Bit) nachgetragen');
  const stsz = M.finde(bx, 'moov/trak/mdia/minf/stbl/stsz'), stco = M.finde(bx, 'moov/trak/mdia/minf/stbl/stco'), stts = M.finde(bx, 'moov/trak/mdia/minf/stbl/stts'), stss = M.finde(bx, 'moov/trak/mdia/minf/stbl/stss');
  ok(rd(stsz, 16) === 95 && rd(stco, 12) === 95 && rd(stts, 12) === 1 && rd(stts, 16) === 95 && rd(stts, 20) === 3000, 'Tabellen: 95 Bilder, je 3000/90000 s');
  let alleTreffen = true; for (let i = 0; i < 95; i++) { const off = rd(stco, 16 + 4 * i), len = rd(stsz, 20 + 4 * i); if (all[off] !== 0xAB || all[off + 1] !== (i & 255) || len !== 100 + (i * 37) % 900) alleTreffen = false; }
  ok(alleTreffen, 'jeder Offset zeigt auf sein Bild');
  ok(rd(stss, 12) === 4 && rd(stss, 16) === 1 && rd(stss, 20) === 31, 'Schlüsselbilder 1, 31, 61, 91');
  const mdhd = M.finde(bx, 'moov/trak/mdia/mdhd'), mvhd = M.finde(bx, 'moov/mvhd'), tkhd = M.finde(bx, 'moov/trak/tkhd');
  ok(rd(mdhd, 20) === 90000 && rd(mdhd, 24) === 95 * 3000 && rd(mvhd, 24) === 3167 && rd(tkhd, 84) === 640 * 65536 && rd(tkhd, 88) === 360 * 65536, 'Dauer 3,167 s, 640 × 360');
  ok(String.fromCharCode(...all.subarray(M.finde(bx, 'moov/trak/mdia/minf/stbl/stsd').at + 20, M.finde(bx, 'moov/trak/mdia/minf/stbl/stsd').at + 24)) === 'avc1' && !M.finde(bx, 'moov/trak/mdia/minf/stbl/ctts') && !M.finde(bx, 'moov/trak/edts'), 'avc1, ohne ctts/edts');
  const h = mp('hevc', 10, 60, true, false), hb = M.boxen(h.all);
  ok(!M.finde(hb, 'moov/trak/mdia/minf/stbl/stss') && rd.call(null, M.finde(hb, 'moov/trak/mdia/minf/stbl/stts'), 20) !== undefined, 'HEVC: nur Schlüsselbilder → kein stss');
  const hd = new DataView(h.all.buffer), stsdH = M.finde(hb, 'moov/trak/mdia/minf/stbl/stsd');
  ok(String.fromCharCode(...h.all.subarray(stsdH.at + 20, stsdH.at + 24)) === 'hvc1' && hd.getUint32(M.finde(hb, 'moov/trak/mdia/minf/stbl/stts').at + 20) === 1500, 'hvc1, 60 Bilder/s = 1500/90000');
  const u = mp('avc', 11, 30, false, true), ub = M.boxen(u.all), ct = M.finde(ub, 'moov/trak/mdia/minf/stbl/ctts'), ud = new DataView(u.all.buffer);
  ok(ct && M.finde(ub, 'moov/trak/edts') && ud.getUint32(ct.at + 12) === 11, 'umsortierte Bilder: ctts und Verschiebung (edts)');
  let ctOk = true; for (let i = 0; i < 11; i++) if (ud.getUint32(ct.at + 20 + 8 * i) > 6000) ctOk = false; ok(ctOk, 'ctts nicht negativ');
  A.throws(() => M.schreiber({ codec: 'avc', w: 2, h: 2, fps: 30 }).ende(Uint8Array.of(1)), /Keine Bilder/); n++;
  const s2 = M.schreiber({ codec: 'avc', w: 2, h: 2, fps: 30 }); s2.kopf(); s2.probe(5, true, 0); A.throws(() => s2.ende(null), /Kopfdaten/); n++;
  ok(M.schreiber({ codec: 'avc', w: 2, h: 2, fps: 24 }).timescale === 90000 && M.schreiber({ codec: 'avc', w: 2, h: 2, fps: 7 }).timescale === 7000, 'Zeitbasis');
}

/* ---------- 2.18.0 Abgleich von Notizen und Fotos mit Meine Touren (calc-abgleich-medien.js): Notiz-Regel wie der Server, Holen spiegelbildlich, Lage, Fotoplan ---------- */
(() => {
  const M = require(W + 'calc-abgleich-medien.js');
  const W0 = new Date(2026, 10, 22, 14, 5).getTime(), TZ = '——— Aus Mein Tourentagebuch, 22.11.2026 14:05 ———', TH = '——— Aus Meine Touren, 22.11.2026 14:05 ———';
  // Server-Regel: alle Fälle der Tabelle in docs/versionen/3.57.0.md (Meine Touren)
  const sm = (c, ct, n, b) => M.serverMerge(c, ct, n, b, W0);
  A.deepStrictEqual(sm('Alt', 5, '', 5), { status: 'leer', text: 'Alt' }); n++;
  A.deepStrictEqual(sm('Alt', 5, '   \n ', null), { status: 'leer', text: 'Alt' }, 'nur Leerraum löscht nie'); n++;
  A.deepStrictEqual(sm('Gleich', 5, 'Gleich', null), { status: 'gleich', text: 'Gleich' }); n++;
  A.deepStrictEqual(sm('Zeile\r\nzwei  ', 5, 'Zeile\nzwei', null), { status: 'gleich', text: 'Zeile\nzwei' }, 'Zeilenenden und Leerzeichen am Ende zählen nicht'); n++;
  A.deepStrictEqual(sm('', null, 'Neu', null), { status: 'uebernommen', text: 'Neu' }); n++;
  A.deepStrictEqual(sm('Server', 7, 'App', 7), { status: 'uebernommen', text: 'App' }, 'basis = Stempel: am Server seither nichts geändert'); n++;
  A.deepStrictEqual(sm('Server', 8, 'Server und mehr', 7), { status: 'uebernommen', text: 'Server und mehr' }); n++;
  A.deepStrictEqual(sm('Server und mehr', 8, 'mehr', 7), { status: 'schon_enthalten', text: 'Server und mehr' }); n++;
  A.deepStrictEqual(sm('Im Browser ergänzt', 8, 'Vom Handy', 7), { status: 'zusammengefuehrt', text: 'Im Browser ergänzt\n\n' + TZ + '\nVom Handy' }, 'Beispiel der Server-Beschreibung'); n++;
  A.deepStrictEqual(sm('A', null, 'B', null).status, 'zusammengefuehrt'); n++;
  // Holen: spiegelbildlich, lokale unveränderte Notiz wird ersetzt, sonst angehängt
  const hm = (l, s, u) => M.holenMerge(l, s, u, W0);
  A.deepStrictEqual(hm('Hier', '', false), { status: 'leer', text: 'Hier' }); n++;
  A.deepStrictEqual(hm('', 'Dort', false), { status: 'uebernommen', text: 'Dort' }); n++;
  A.deepStrictEqual(hm('Hier', 'Dort neu', true), { status: 'uebernommen', text: 'Dort neu' }, 'hier seit dem Abgleich unverändert'); n++;
  A.deepStrictEqual(hm('Hier', 'Hier und dort', false), { status: 'uebernommen', text: 'Hier und dort' }); n++;
  A.deepStrictEqual(hm('Hier und dort', 'dort', false), { status: 'schon_enthalten', text: 'Hier und dort' }); n++;
  A.deepStrictEqual(hm('Vom Handy 🥾', 'Im Browser', false), { status: 'zusammengefuehrt', text: 'Vom Handy 🥾\n\n' + TH + '\nIm Browser' }); n++;
  // Lage: Entscheidungsmatrix
  const lage = (t, r) => M.notizLage(t, r, W0);
  ok(lage({ note: 'x' }, { text: 'x', geaendert: 1 }).fall === 'gleich' && lage({ note: 'x' }, { text: 'x', geaendert: 1 }).vorschlag === 'nichts', 'gleich');
  ok(lage({ note: 'x\r\n' }, { text: 'x', geaendert: 1 }).fall === 'gleich', 'Zeilenende');
  ok(lage({ note: '' }, { text: '', geaendert: null }).fall === 'gleich', 'beide leer');
  let L = lage({ note: 'Hier' }, { text: '', geaendert: null });
  ok(L.fall === 'nurHier' && L.vorschlag === 'senden' && L.senden.dort === 'Hier' && L.holen.hier === 'Hier', 'nur hier: ' + JSON.stringify(L));
  L = lage({ note: '' }, { text: 'Dort', geaendert: 9 });
  ok(L.fall === 'nurDort' && L.vorschlag === 'holen' && L.holen.hier === 'Dort' && L.senden.status === 'leer' && L.senden.dort === 'Dort' && L.beides.hier === 'Dort', 'nur dort, leer löscht nie');
  L = lage({ note: 'Alt', noteMt: 'Alt', mtNotizBasis: 5 }, { text: 'Alt, im Browser gekürzt', geaendert: 6 });
  ok(L.fall === 'dortNeu' && L.vorschlag === 'holen' && L.holen.hier === 'Alt, im Browser gekürzt', 'nur dort geändert');
  L = lage({ note: 'Alt', noteMt: 'Alt', mtNotizBasis: 5 }, { text: 'Ganz anders', geaendert: 6 });
  ok(L.fall === 'dortNeu' && L.holen.hier === 'Ganz anders' && L.holen.status === 'uebernommen', 'hier unverändert: Server-Text gilt (wie die Server-Regel spiegelbildlich)');
  L = lage({ note: 'Neu hier', noteMt: 'Alt', mtNotizBasis: 5 }, { text: 'Alt', geaendert: 5 });
  ok(L.fall === 'hierNeu' && L.vorschlag === 'senden' && L.senden.dort === 'Neu hier' && L.senden.status === 'uebernommen', 'nur hier geändert: Server übernimmt (basis gleich)');
  L = lage({ note: 'Vom Handy', noteMt: 'Alt', mtNotizBasis: 5 }, { text: 'Im Browser ergänzt', geaendert: 6 });
  ok(L.fall === 'beide' && L.vorschlag === 'beides' && L.senden.dort === 'Im Browser ergänzt\n\n' + TZ + '\nVom Handy' && L.beides.hier === L.senden.dort && L.holen.hier === 'Vom Handy\n\n' + TH + '\nIm Browser ergänzt', 'Konflikt: ' + JSON.stringify(L));
  L = lage({ note: 'Vom Handy' }, { text: 'Vom Handy, ergänzt', geaendert: 6 });
  ok(L.fall === 'beide' && L.vorschlag === 'holen' && L.holen.hier === 'Vom Handy, ergänzt', 'nie abgeglichen, dort enthält hier');
  ok(M.notizText(L) === 'Beide verschieden' && M.notizText(lage({ note: 'a' }, { text: 'a' })) === 'Gleich – nichts zu tun', 'Texte');
  // Grenzen: 20 000 Zeichen (Codepunkte, Emoji = 1 Zeichen wie in Python)
  const lang = 'x'.repeat(19990), emo = '🥾'.repeat(20000);
  ok(M.laenge(emo) === 20000 && emo.length === 40000, 'Emoji zählen einfach');
  ok(lage({ note: emo }, { text: '', geaendert: null }).zuLang.length === 0, '20 000 Emoji passen');
  L = lage({ note: lang + ' und hier' }, { text: lang + ' und dort', geaendert: 3 });
  ok(L.zuLang.includes('senden') && L.zuLang.includes('beides') && L.zuLang.includes('holen'), 'zusammengeführt zu lang: ' + L.zuLang);
  ok(lage({ note: 'y'.repeat(20001) }, { text: '', geaendert: null }).zuLang.includes('senden'), 'überlange Notiz hier');
  // Fotoplan: ref, mtPid, gleiche Aufnahme, gelöscht, Betrachter, Videos und Grenzen
  const T = 1782892800000;
  const lokal = [
    { id: 'a1', name: 'IMG_1.jpg', ts: T, size: 3e6, w: 4000, h: 3000 },                  // dort mit ref a1
    { id: 'a2', name: 'IMG_2.jpg', ts: T + 60000, size: 1e6, w: 2000, h: 1500 },          // neu hier
    { id: 'a3', name: 'IMG_3.jpg', ts: T + 120000, mtPid: 900 },                           // von dort geholt, dort gelöscht
    { id: 'a4', name: 'IMG_4.jpg', ts: T + 180000, mtGeloescht: true },                    // dort gelöscht gemeldet
    { id: 'a5', name: 'DSC5.jpg', ts: T + 240000 },                                       // gleiche Aufnahme wie dort Nr. 815 (ohne ref)
    { id: 'a6', name: 'x', ts: T + 300000, mtPid: 816 },                                  // verknüpft
    { id: 'v1v', name: 'Video.mp4', ts: T + 400000, video: true, size: 50e6 },
    { id: 'v2v', name: 'Video.mp4', ts: T + 500000, video: true, size: 250e6 }];
  const srv = { darf_schreiben: true, fotos: [
    { id: 812, taken_ts: T / 1000, size: 412345, ref: 'a1', name: 'IMG_1.jpg' }, { id: 814, taken_ts: T / 1000 + 1000, size: 500000, ref: null, name: null },
    { id: 815, taken_ts: T / 1000 + 241, size: 400000, ref: null, name: null }, { id: 816, taken_ts: T / 1000 + 300, size: 1, ref: null },
    { id: 817, taken_ts: T / 1000 + 60, size: 1, ref: null, name: 'anderes.jpg' }],
    videos: [{ id: 3, taken_ts: T / 1000 + 900, size: 48e6, video: true, ref: null }, { id: 4, taken_ts: T / 1000 + 950, size: 300e6, video: true, ref: null }] };
  let P = M.fotoPlan(lokal, srv, {});
  ok(P.holen.map(x => x.id).join() === '814,817' && P.vorhanden === 3, 'holen: ' + P.holen.map(x => x.id) + ' vorhanden ' + P.vorhanden);
  ok(P.senden.map(p => p.id).join() === 'a2' && P.geloescht.map(p => p.id).join() === 'a4' && P.dortGeloescht.map(p => p.id).join() === 'a3', 'senden ' + P.senden.map(p => p.id) + ' gelöscht ' + P.geloescht.map(p => p.id));
  ok(P.videosHolen.map(x => x.id).join() === '3' && P.videosSenden.map(x => x.id).join() === 'v1v' && P.videosZuGross.map(x => x.id).join() === '4,v2v', 'Videos und 200 MB');
  ok(M.fotoPlan(lokal, srv, { force: true }).senden.map(p => p.id).join() === 'a2,a4', 'trotzdem senden nur mit force');
  ok(M.fotoText(P) === '2 neue Fotos dort · 1 neu hier · 3 schon vorhanden', M.fotoText(P));
  let X = M.auswahl(P, 'beides', {});
  ok(X.holen.length === 2 && X.senden.length === 1 && X.videosHolen.length === 0 && X.videosSenden.length === 0 && !X.wlan, 'Videos nur mit Haken');
  X = M.auswahl(P, 'beides', { videos: true });
  ok(X.videosHolen.length === 1 && X.videosSenden.length === 1 && X.videoBytes === 98e6 && X.wlan, 'mit Haken');
  ok(M.auswahl(P, 'holen', { videos: true }).senden.length === 0 && M.auswahl(P, 'senden', {}).holen.length === 0, 'Richtung');
  const P2 = M.fotoPlan(lokal, Object.assign({}, srv, { darf_schreiben: false }), {});
  ok(!P2.darfSchreiben && M.auswahl(P2, 'beides', { videos: true }).senden.length === 0 && M.auswahl(P2, 'beides', { videos: true }).videosSenden.length === 0, 'Betrachter sendet nie');
  // Tourgrenze 1 GB: belegt 900 MB dort → ein 150-MB-Video passt nicht mehr
  const P3 = M.fotoPlan([{ id: 'w1v', ts: T, video: true, size: 150e6 }], { fotos: [], videos: [{ id: 9, taken_ts: T / 1000 + 5000, size: 900 * 1048576, ref: 'zz' }] }, { videos: true });
  ok(P3.videosZuGross.filter(v => v.wo === 'hier').length === 1 && P3.videosSenden.length === 0, 'Tourgrenze');
  ok(M.videoFrage([{ size: 180 * 1048576 }, { size: 20 * 1048576 }]) === '2 Videos bis 180 MB, zusammen 200 MB, nur im WLAN', M.videoFrage([{ size: 180 * 1048576 }, { size: 20 * 1048576 }]));
  ok(M.mb(412345) === '0,4 MB' && M.mb(48e6) === '46 MB' && M.mb(1.5 * 1073741824) === '1,5 GB', 'mb');
  // Zählen und Ergebnis
  let z = null; for (const st of ['neu', 'neu', 'vorhanden', 'geloescht', 'x']) z = M.zaehle(z, { status: st });
  ok(z.neu === 2 && z.vorhanden === 1 && z.geloescht === 1 && z.fehler === 1, 'zählen');
  ok(M.ergebnisText({ notiz: 'zusammengefuehrt', holen: 2, gesendet: z }) === 'Notizen zusammengeführt · 2 Fotos geholt · 2 Fotos gesendet · 1 waren dort schon · 1 dort gelöscht – nicht wieder aufgenommen', M.ergebnisText({ notiz: 'zusammengefuehrt', holen: 2, gesendet: z }));
  ok(M.ergebnisText({}) === 'Nichts zu tun – alles ist gleich', 'nichts');
  // Abruf nötig? Stand gleich, alles verknüpft, Notiz unverändert → nein
  ok(!M.brauchtAbruf({ mtStand: 's1', note: 'a', noteMt: 'a' }, { stand: 's1' }, [{ id: 'p', mtPid: 1 }, { id: 'v', video: true }], {}), 'nichts zu tun');
  ok(M.brauchtAbruf({ mtStand: 's1', note: 'a', noteMt: 'a' }, { stand: 's1' }, [{ id: 'v', video: true }], { videos: true }), 'Video unverknüpft mit Haken');
  ok(M.brauchtAbruf({ mtStand: 's1', note: 'b', noteMt: 'a' }, { stand: 's1' }, [], {}) && M.brauchtAbruf({ mtStand: 's0' }, { stand: 's1' }, [], {}) && !M.brauchtAbruf({}, null, [], {}), 'Notiz/Stand');
  ok(M.mtId({ mtId: 12 }) === '12' && M.mtId({ srcId: 'mt:g178' }) === 'g178' && M.mtId({ srcId: 'komoot:1' }) === null, 'mtId');
  // Felder fürs Senden: ref = Foto-Kennung, taken in ms, Zeitzone, force nur auf Wunsch, Video mit bestaetigt
  const f1 = M.sendeFelder({ id: 'abc', name: 'IMG.jpg', ts: Date.UTC(2026, 6, 1, 10), lat: 47.5, lon: 11.25 }, false);
  ok(f1.ref === 'abc' && f1.taken === String(Date.UTC(2026, 6, 1, 10)) && f1.offset === '+02:00' && f1.lat === '47.5' && f1.lng === '11.25' && !('force' in f1), JSON.stringify(f1));
  ok(M.sendeFelder({ id: 'abc', ts: Date.UTC(2026, 0, 1) }, true).force === '1' && M.sendeFelder({ id: 'abc', ts: Date.UTC(2026, 0, 1) }, true).offset === '+01:00', 'force, Winterzeit');
  const fv = M.sendeFelder({ id: 'vvv', video: true, ts: 5, dur: 4200 }, true);
  ok(fv.bestaetigt === '1' && fv.dur_ms === '4200' && !('force' in fv) && fv.name === 'vvv.mp4', JSON.stringify(fv));
  // 2.18.1: Auftrag für die Hülle – Reihenfolge je Tour, alles zum Übernehmen im Schritt, kein Cookie, Stand am Ende jeder Tour
  const tA = { id: 'tA', name: 'Gipfel', note: ' Vom Handy  ', mtNotizBasis: 5 }, tB = { id: 'tB', name: 'Zweite', note: '' };
  const aA = { holen: [{ id: 814, v: '4a', taken_ts: 1000, lat: 47.5, lng: 11.2 }, { id: 817, name: 'Gipfel.jpg', taken_ts: 0, lat: null, lng: null }], senden: [{ id: 'p1', name: 'IMG.jpg', ts: 5000, mtGeloescht: true }, { id: 'p2', ts: 6000 }],
    videosHolen: [{ id: 3, v: '77', size: 4800, taken_ts: 2000 }], videosSenden: [{ id: 'v1v', video: true, ts: 7000, size: 10, dur: 4000 }] };
  const job = M.auftrag([{ t: tA, id: 'g 1', notiz: 'beides', a: aA, force: true, r: { videos: [{ size: 100 }, { size: 23 }] } },
    { t: tB, id: 'g2', notiz: 'senden', a: { holen: [], senden: [] } }, { t: tB, id: 'g3', notiz: 'nichts', a: {}, stand: true }], 'https://mt.test');
  ok(JSON.stringify(job.map(x => x.art + ':' + x.mt)) === JSON.stringify(['notiz:g 1', 'foto-holen:g 1', 'foto-holen:g 1', 'foto-senden:g 1', 'foto-senden:g 1', 'video-holen:g 1', 'video-senden:g 1', 'stand:g 1', 'stand:g3']), JSON.stringify(job.map(x => x.art + ':' + x.mt)));
  ok(job[0].url === 'https://mt.test/api/tours/g%201/notiz' && job[0].body === JSON.stringify({ text: 'Vom Handy', basis: 5 }) && job[0].L === 'Vom Handy' && job[0].beides === true && job[0].tour === 'tA' && job[0].tname === 'Gipfel', JSON.stringify(job[0]));
  ok(job[1].url === 'https://mt.test/api/tours/g%201/tagebuch/photo/814?w=1600&v=4a' && job[1].taken === 1000000 && job[1].lat === 47.5 && job[1].pid === 814 && job[1].name === 'MeineTouren_814.jpg', JSON.stringify(job[1]));
  ok(job[2].url.endsWith('/photo/817?w=1600') && job[2].taken === 0 && job[2].name === 'Gipfel.jpg', JSON.stringify(job[2]));
  ok(job[3].id === 'p1' && job[3].fields.force === '1' && job[3].maxPx === 2200 && job[3].url === 'https://mt.test/api/tours/g%201/photo' && !('force' in job[4].fields), 'Senden: force nur bei gelöschten und Schalter');
  ok(job[5].key === 'g 1_3_77' && job[5].size === 4800 && job[5].url.endsWith('/tagebuch/video/3?video=1') && job[6].used === 123 && job[6].fields.bestaetigt === '1' && job[6].fields.dur_ms === '4000', JSON.stringify([job[5], job[6]]));
  ok(job[7].url === 'https://mt.test/api/tagebuch/uebersicht?ids=g%201' && job.every(x => !('cookie' in x)), 'Stand, kein Cookie');
  ok(M.auftrag([{ t: tB, id: 'g2', notiz: 'senden', a: {} }], 'x').length === 0, 'leere Notiz wird nie gesendet, ohne Schritte kein Stand');
  ok(M.fortsetzbar({ da: true, running: false, ende: null, fertig: 3, n: 9 }) && M.fortsetzbar({ da: true, running: false, ende: 'wlan', fertig: 3, n: 9 }), 'unterbrochen / kein WLAN: fortsetzbar');
  ok(!M.fortsetzbar({ da: true, running: true, fertig: 3, n: 9 }) && !M.fortsetzbar({ da: true, running: false, ende: 'abgebrochen', fertig: 3, n: 9 }) && !M.fortsetzbar({ da: true, running: false, ende: null, fertig: 9, n: 9 })
    && !M.fortsetzbar({ da: true, running: false, ende: 'relogin', fertig: 1, n: 9 }) && !M.fortsetzbar(null) && !M.fortsetzbar([]), 'nicht fortsetzbar');
})();

/* ---------- 2.42.0 Kommentare zu Fotos abgleichen und automatischer Abgleich (calc-abgleich-medien.js) ----------
   Der Vertrag (VERTRAG, BEISPIEL_*) steht wortgleich in tests/test_tagebuch_kommentare_394.py von Meine Touren 3.94.0; ändert sich dort etwas, muss es hier mit. */
(() => {
  const M = require(W + 'calc-abgleich-medien.js');
  const VERTRAG = [
    [['Schön hier', 'Schön hier', null], ['gleich', 'Schön hier', 'Schön hier']],
    [['', '', null], ['gleich', '', '']],
    [['Gipfel 🏔', 'Gipfel 🏔', 'Alt'], ['gleich', 'Gipfel 🏔', 'Gipfel 🏔']],
    [['Aussicht', '', null], ['zum_server', 'Aussicht', 'Aussicht']],
    [['', 'Gipfelkreuz', null], ['zum_tagebuch', 'Gipfelkreuz', 'Gipfelkreuz']],
    [['Neu am Handy', 'Alt', 'Alt'], ['zum_server', 'Neu am Handy', 'Neu am Handy']],
    [['Alt', 'Neu im Browser', 'Alt'], ['zum_tagebuch', 'Neu im Browser', 'Neu im Browser']],
    [['Handy', 'Browser', 'Alt'], ['zusammengefuehrt', 'Browser\n\nHandy', 'Browser\n\nHandy']],
    [['Handy', 'Browser', null], ['zusammengefuehrt', 'Browser\n\nHandy', 'Browser\n\nHandy']],
    [['Aussicht und mehr', 'Aussicht', null], ['zum_server', 'Aussicht und mehr', 'Aussicht und mehr']],
    [['Aussicht', 'Aussicht und mehr', null], ['zum_tagebuch', 'Aussicht und mehr', 'Aussicht und mehr']],
    [['Alt', '', 'Alt'], ['server_geloescht', '', '']],
    [['Neu', '', 'Alt'], ['zum_server', 'Neu', 'Neu']],
    [['Alt', '', null], ['zum_server', 'Alt', 'Alt']],
    [['', 'Alt', 'Alt'], ['tagebuch_geloescht', '', '']],
    [['', 'Neu', 'Alt'], ['zum_tagebuch', 'Neu', 'Neu']],
    [['', 'Alt', null], ['zum_tagebuch', 'Alt', 'Alt']],
    [['a'.repeat(300), 'b'.repeat(300), 'c'], ['zu_lang', 'a'.repeat(300), 'b'.repeat(300)]],
    [['A  \r\nB\t\n\n\n\nC', 'A\nB\n\nC', null], ['gleich', 'A\nB\n\nC', 'A\nB\n\nC']],
  ];
  const BEISPIEL_FOTO = { id: 812, taken_ts: 1782892800, lat: 47.5, lng: 11.25, size: 412345, v: '3f9a', video: false, fp: 'c3c3', sha1: '9b1e', ref: 'a1aaaaaaaaaaaaaaaaaa', name: 'IMG_1.jpg', kommentar: 'Blick zum Gipfel' };
  const BEISPIEL_ANFRAGE = { fotos: [{ id: 812, text: 'Blick zum Gipfel, nachmittags', basis: 'Blick zum Gipfel' }, { id: 814, text: '', basis: 'Rast' }, { id: 999, text: 'x', basis: null }] };
  const BEISPIEL_ANTWORT = { ergebnis: [{ id: 812, status: 'zum_server', text: 'Blick zum Gipfel, nachmittags' }, { id: 814, status: 'tagebuch_geloescht', text: '' }, { id: 999, status: 'unbekannt', text: '' }] };

  for (const [a, e] of VERTRAG) { const r = M.kRegel(...a); A.deepStrictEqual([r.status, r.hier, r.dort], e, JSON.stringify(a)); n++; }
  A.strictEqual(M.kNorm('Zeile\u0000 1  \r\nZeile 2\t'), 'Zeile 1\nZeile 2'); n++;      // wie komm_norm des Servers
  A.strictEqual(M.kNorm(null), ''); n++;
  // Beispiel-Nutzlast: Plan aus dem Beispielfoto → Anfrage; Antwort → Zähler
  const p812 = { id: 'a1aaaaaaaaaaaaaaaaaa', ts: 1782892800000, name: 'IMG_1.jpg', note: 'Blick zum Gipfel, nachmittags', kBasis: 'Blick zum Gipfel' };
  const p814 = { id: 'a2', ts: 1782893400000, name: 'x.jpg', mtPid: 814, note: '', kBasis: 'Rast' };
  let pl = M.kommentarPlan([p812, p814], { kommentare: 1, fotos: [BEISPIEL_FOTO, { id: 814, taken_ts: 1782893400, ref: null, name: null, kommentar: 'Rast' }] });
  A.deepStrictEqual(pl.senden.map(e => ({ id: e.id, text: e.text, basis: e.basis })).sort((a, b) => a.id - b.id), BEISPIEL_ANFRAGE.fotos.slice(0, 2)); n++;
  const z = { gleich: 0, geholt: 0, gesendet: 0, zusammen: 0, geloescht: 0, zuLang: 0 };
  A.deepStrictEqual(BEISPIEL_ANTWORT.ergebnis.map(e => M.kommentarErgebnis(z, e)), [{ text: 'Blick zum Gipfel, nachmittags' }, { text: '' }, null]); n++;
  A.deepStrictEqual(z, { gleich: 0, geholt: 0, gesendet: 1, zusammen: 0, geloescht: 1, zuLang: 0 }); n++;
  // Zuordnung: mtPid, Kennung, gleiche Aufnahme (nur eindeutig), Videos nie
  const rf = [{ id: 1, taken_ts: 100, ref: 'A', name: 'a.jpg' }, { id: 2, taken_ts: 200, ref: null, name: null }, { id: 3, taken_ts: 300, ref: null, name: null }, { id: 4, taken_ts: 300, ref: null, name: null }, { id: 5, taken_ts: 400, video: true }];
  const lo = [{ id: 'p1', ts: 100000 }, { id: 'A', ts: 1 }, { id: 'p2', ts: 200000, mtPid: 2 }, { id: 'p3', ts: 300000 }, { id: 'v', ts: 400000, video: true }, { id: 'p9', ts: 900000 }];
  const fp = M.fotoPaare(lo, rf).map(e => e.p.id + '>' + e.x.id).sort();
  A.deepStrictEqual(fp, ['A>1', 'p2>2'], 'p3 passt auf zwei Fotos dort (nicht eindeutig) – keine Zuordnung; p1 hat Zeit von Foto 1, aber dieses ist schon über die Kennung vergeben'); n++;
  A.deepStrictEqual(M.fotoPaare([{ id: 'q', ts: 300000, name: 'q.jpg' }, { id: 'r', ts: 100000 }], [{ id: 3, taken_ts: 300, name: null }, { id: 1, taken_ts: 100, name: null }]).map(e => e.p.id + '>' + e.x.id).sort(), ['q>3', 'r>1'], 'gleiche Aufnahme, eindeutig'); n++;
  A.deepStrictEqual(M.fotoPaare([{ id: 'q', ts: 300000 }, { id: 'r', ts: 300500 }], [{ id: 3, taken_ts: 300 }]), [], 'zwei Fotos hier auf eines dort: keine Zuordnung'); n++;
  // Plan: Server vor 3.94.0 (kein Merkmal) tut nichts und schließt nie auf „gelöscht“
  pl = M.kommentarPlan([{ id: 'x', mtPid: 1, note: 'Text', kBasis: 'Text' }], { fotos: [{ id: 1, ref: null }] });
  ok(!pl.aktiv && pl.alt && pl.n === 0 && !pl.hier.length && !pl.senden.length, 'alter Server');
  pl = M.kommentarPlan([{ id: 'x', mtPid: 1, note: 'Text', kBasis: 'Text' }], { kommentare: 1, fotos: [{ id: 1, kommentar: '' }] });
  ok(pl.hier.length === 1 && pl.hier[0].status === 'server_geloescht' && pl.hier[0].text === '', 'neuer Server: dort gelöscht (Basis gleich) → hier auch');
  pl = M.kommentarPlan([{ id: 'x', mtPid: 1, note: '', kBasis: null }, { id: 'y', mtPid: 2, note: '', kBasis: null }], { kommentare: 1, fotos: [{ id: 1, kommentar: '' }, { id: 2, kommentar: '' }] });
  ok(pl.n === 0 && pl.merken.length === 0 && pl.zaehl.gleich === 2, 'beide leer, nie abgeglichen: nichts zu merken, nichts zu tun');
  pl = M.kommentarPlan([{ id: 'x', mtPid: 1, note: 'A', kBasis: null }], { kommentare: 1, fotos: [{ id: 1, kommentar: 'A' }] });
  ok(pl.n === 0 && pl.merken.length === 1 && pl.merken[0].text === 'A', 'gleich: Basis merken');
  pl = M.kommentarPlan([{ id: 'x', mtPid: 1, note: 'a'.repeat(300), kBasis: 'c' }], { kommentare: 1, fotos: [{ id: 1, kommentar: 'b'.repeat(300) }] });
  ok(pl.n === 0 && pl.zaehl.zuLang === 1, 'zu lang');
  // Auswahl nach Wahl und Rechten
  pl = { hier: [1, 2], senden: [3], n: 3 };
  A.deepStrictEqual([M.kommentarAuswahl(pl, 'holen', true).n, M.kommentarAuswahl(pl, 'senden', true).n, M.kommentarAuswahl(pl, 'beides', true).n, M.kommentarAuswahl(pl, 'beides', false).n, M.kommentarAuswahl(pl, 'nichts', true).n], [2, 1, 3, 2, 0]); n++;
  A.strictEqual(M.kommentarVorschau(M.kommentarAuswahl(pl, 'beides', true)), '2 Kommentare hier ändern · 1 in Meine Touren ändern'); n++;
  A.strictEqual(M.kommentarVorschau({ hier: [], senden: [3], n: 1 }), '1 Kommentar in Meine Touren ändern'); n++;
  A.strictEqual(M.kommentarVorschau({ hier: [], senden: [], n: 0 }), ''); n++;
  A.strictEqual(M.kommentarText({ geholt: 1, gesendet: 2, zusammen: 1, geloescht: 3, zuLang: 1 }), '1 Kommentar geholt · 2 gesendet · 1 zusammengeführt · 3 gelöscht · 1 zu lang (über 500 Zeichen) – unverändert'); n++;
  A.strictEqual(M.kommentarText({ geholt: 0, gesendet: 1 }), '1 Kommentar gesendet'); n++;
  A.strictEqual(M.kommentarText({ geholt: 0, gesendet: 0 }), ''); n++;
  A.strictEqual(M.ergebnisText({ holen: 2, kommentare: { geholt: 1, gesendet: 1 }, rest: 3 }), '2 Fotos geholt · 1 Kommentar geholt · 1 gesendet · 3 Fotos folgen beim nächsten Mal'); n++;
  // brauchtAbruf: ein hier geänderter Kommentar eines verknüpften Fotos erzwingt das Lesen
  const t0 = { mtStand: 's1', note: '', noteMt: '' };
  ok(!M.brauchtAbruf(t0, { stand: 's1' }, [{ id: 'a', mtPid: 1, note: 'x', kBasis: 'x' }, { id: 'v', video: true, note: 'y' }], {}), 'unverändert');
  ok(M.brauchtAbruf(t0, { stand: 's1' }, [{ id: 'a', mtPid: 1, note: 'neu', kBasis: 'x' }], {}), 'Kommentar hier geändert');
  ok(!M.brauchtAbruf(t0, { stand: 's1' }, [{ id: 'a', mtPid: 1, note: '', kBasis: undefined }], {}), 'ohne Kommentar nichts');
  // automatischer Lauf: fällig nur bei An, Verbindung, keiner Aufzeichnung, WLAN, 6 Stunden Abstand (1 Stunde nach Fehlversuch)
  const N = 1e12, f = o => M.autoFaellig(Object.assign({ an: true, verbunden: true, live: false, wlan: true, st: null, now: N }, o)).grund;
  A.deepStrictEqual([f({}), f({ an: false }), f({ verbunden: false }), f({ live: true }), f({ wlan: false }), f({ st: { t: N - 5 * 3600000 } }), f({ st: { t: N - 7 * 3600000 } }), f({ st: { t: N - 7 * 3600000, versuch: N - 1800000 } }), f({ st: { t: N - 7 * 3600000, versuch: N - 3700000 } }), f({ st: { t: N - 7 * 3600000, versuch: N - 7 * 3600000 - 1000 } }), f({ st: { versuch: N - 600000 } })],
    ['', 'aus', 'keineVerbindung', 'aufzeichnung', 'kein-wlan', 'zu-frueh', '', 'zu-frueh', '', '', 'zu-frueh']); n++;
  // Begrenzung: höchstens 60 MB Fotos je Lauf, mindestens ein Foto, Videos nie
  const fo = i => ({ id: i, size: 900000 }), lok = i => ({ id: 'l' + i, size: 2500000, w: 1000, h: 1000 });
  const a0 = { holen: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(fo), senden: Array.from({ length: 30 }, (_, i) => lok(i)), videosHolen: [{ id: 'v' }], videosSenden: [{ id: 'w' }], bytes: 0, videoBytes: 5, n: 0, wlan: true };
  let b = M.autoBegrenzen(a0, M.AUTO_MAX, 0);
  ok(b.a.bytes <= M.AUTO_MAX && b.a.holen.length === 10 && b.a.senden.length > 0 && b.rest > 0 && b.a.holen.length + b.a.senden.length + b.rest === 40 && !b.a.videosHolen.length && !b.a.videosSenden.length && b.a.videoBytes === 0 && b.a.n === b.a.holen.length + b.a.senden.length, 'Begrenzung: ' + JSON.stringify([b.a.holen.length, b.a.senden.length, b.rest, b.a.bytes]));
  b = M.autoBegrenzen({ holen: [fo(1)], senden: [], bytes: 0, n: 1 }, 100, 5e9); ok(b.a.holen.length === 1 && b.rest === 0, 'mindestens ein Foto, wenn das Kontingent schon verbraucht ist (sonst käme nie etwas an)');
  A.deepStrictEqual(M.protokollMit([{ t: 1, auto: false, text: 'a' }, { t: 0 }, null], { t: 2, auto: true, text: 'b' }, 2).map(e => e.text), ['b', 'a']); n++;
  A.deepStrictEqual(M.protokollMit(null, { t: 2, auto: true, text: 'b' }).map(e => e.text), ['b']); n++;
})();

/* ---------- 2.28.1 Fotos mit Personen (calc-personen.js): Gilt „mit Person“, wann neu geprüft wird, Handwahl, Diagnose, Zusammenspiel mit Komoot-Paket und Bild teilen ---------- */
(() => {
  const PC = require(W + 'calc-personen.js'), K = require(W + 'calc-komoot.js'), T = require(W + 'calc-teilen.js');
  ok(PC.VERSION === 3, 'Stand der Erkennung 3 (gleich FacePlan.VERSION)');
  // Gilt als „mit Person“: Erkennung, Handwahl vor Erkennung
  ok(PC.mitPerson({ faces: 1, fv: 2 }) && PC.mitPerson({ faces: 3 }) && !PC.mitPerson({ faces: 0 }) && !PC.mitPerson({}) && !PC.mitPerson({ faces: -1 }) && !PC.mitPerson(null), 'mitPerson aus der Erkennung');
  ok(PC.mitPerson({ faces: 0, fman: true }) && !PC.mitPerson({ faces: 2, fman: false }) && PC.mitPerson({ faces: 2, fman: true }) && !PC.mitPerson({ fman: false }), 'Handwahl gilt immer');
  // Wann neu geprüft wird
  ok(PC.braucht({}) && PC.braucht({ faces: null }) && PC.braucht({ faces: -1, fv: 3 }), 'nie geprüft oder Fehler: prüfen');
  ok(PC.braucht({ faces: 0 }) && PC.braucht({ faces: 0, fv: 1 }) && PC.braucht({ faces: 0, fv: 2 }) && !PC.braucht({ faces: 0, fv: 3 }), '„0“ nach altem Stand einmal neu, nach neuem nicht');
  ok(PC.braucht({ faces: 2 }) && PC.braucht({ faces: 2, fv: 1 }) && PC.braucht({ faces: 1, fv: 2 }) && !PC.braucht({ faces: 2, fv: 3 }), '2.39.0: auch alte Treffer (Falschtreffer des alten Detektors) einmal neu prüfen');
  ok(!PC.braucht({ faces: 2, fv: 2, fman: false }) && !PC.braucht({ faces: 0, fv: 1, fman: true }), 'Handwahl bleibt, auch bei altem Stand');
  { const p = { faces: 2, fv: 2, fman: true, name: 'x' }; Object.assign(p, PC.ergebnis(0)); ok(p.fman === true && p.faces === 0 && p.fv === 3 && PC.mitPerson(p), 'neues Ergebnis überschreibt nie die Handwahl (fman)'); }
  ok(!PC.braucht({ faces: 0, fman: false }) && !PC.braucht({ fman: true }) && !PC.braucht({ video: true }) && !PC.braucht(null), 'Handwahl und Videos nie prüfen');
  // Ergebnis der Hülle
  ok(JSON.stringify(PC.ergebnis(0)) === '{"faces":0,"fv":3}' && PC.ergebnis(2).faces === 2 && PC.ergebnis(9).faces === 4, 'Ergebnis speichern, höchstens 4');
  ok(PC.ergebnis(-1) === null && PC.ergebnis(NaN) === null && PC.ergebnis('x') === null && PC.ergebnis(undefined) === null, 'Fehler wird nicht gemerkt');
  ok(!PC.braucht(Object.assign({ faces: 0 }, PC.ergebnis(0))), 'nach der Prüfung nicht noch einmal');
  ok(PC.handwahl(true).fman === true && PC.handwahl(0).fman === false, 'Handwahl');
  // Texte
  ok(PC.hinweis({ faces: 1 }) === 'Gesicht erkannt – Rechte der Personen beachten' && PC.hinweis({ fman: true }) === 'Von dir als Person markiert – Rechte der Personen beachten' && PC.hinweis({ faces: 1, fman: false }) === '' && PC.hinweis({}) === '', 'Hinweistexte');
  ok(PC.korrektur({ faces: 1 }) === 'Keine Person' && PC.korrektur({}) === 'Person markieren' && PC.korrekturLabel({}, 'a.jpg') === 'Foto a.jpg: Person markieren', 'Korrekturknopf');
  // Vorschlag „alle ohne Personen“
  const fo = [{ id: 'a', faces: 0, fv: 3 }, { id: 'b', faces: 2, fv: 3 }, { id: 'c' }, { id: 'v', video: true }, { id: 'd', faces: 0, fman: true }, { id: 'e', faces: 3, fman: false }];
  ok(PC.ohnePersonIds(fo).join() === 'a,c,e', 'ohne Personen: ' + PC.ohnePersonIds(fo).join());
  ok(PC.ohnePersonIds(Array.from({ length: 90 }, (_, i) => ({ id: 'p' + i })), 60).length === 60 && PC.ohnePersonIds(null).length === 0, 'höchstens 60');
  const st = PC.stand(fo); ok(st.n === 5 && st.mit === 2 && st.hand === 1 && st.offen === 1, 'Stand: ' + JSON.stringify(st));
  // Komoot-Paket und Bild teilen folgen derselben Regel
  ok(K.vorgabe(fo).gesicht.join() === 'b,d' && K.ohneGesicht(fo).join() === 'a,c,e', 'Komoot: Handwahl zählt');
  ok(T.ohneGesicht({ faces: 2, fman: false }) === true && T.ohneGesicht({ faces: 0, fman: true }) === false && T.ohneGesicht({ faces: 1 }) === false && T.ohneGesicht({}) === true, 'Bild teilen: Handwahl zählt');
  // Diagnose
  const d0 = PC.diagnose({ n: 0, v: 3, w: 2400, h: 1800, geprueft: '1600x1200', durchgaenge: 11, ms: 850, abgebrochen: false, treffer: [] });
  ok(d0[0] === 'Kein Gesicht gefunden.' && /1600x1200/.test(d0[1]) && /0,9 s/.test(d0[1]) && /von vorn oder leicht von der Seite/.test(d0[d0.length - 1]), 'Diagnose ohne Treffer: ' + d0.join(' | '));
  const d1 = PC.diagnose({ n: 2, w: 2400, h: 1800, geprueft: '1600x1200', durchgaenge: 4, ms: 2300, abgebrochen: true, treffer: [{ x: .3, y: .4, r: .02, c: .62, stufe: 'Ausschnitt' }, { x: .7, y: .4, r: .03, c: .5, stufe: 'ganz 960' }] });
  ok(d1[0] === '2 Gesichter gefunden.' && d1.some(z => /Zeitgrenze/.test(z)) && d1.some(z => z === '1. Gesicht: Sicherheit 62 %, Ausschnitt.') && !d1.some(z => /von vorn/.test(z)), 'Diagnose mit Treffern: ' + d1.join(' | '));
  const d2 = PC.diagnose({ n: 1, v: 3, w: 2400, h: 1800, geprueft: '2400x1800', durchgaenge: 5, ms: 900, abgebrochen: false, verworfen: { klein_px: 2, format: 1 }, treffer: [{ x: .3, y: .4, r: .02, b: .06, yaw: -12, stufe: 'ganz' }] });
  ok(d2[0] === '1 Gesicht gefunden.' && d2.some(z => z === '1. Gesicht: Breite 6 % der langen Seite, Kopfdrehung -12 Grad, ganz.') && d2.some(z => z === '3 Treffer als unplausibel verworfen (zu klein: 2, Form passt nicht: 1).'), 'Diagnose 2.39.0: ' + d2.join(' | '));
  ok(PC.diagnose({ n: -1, fehler: 'Gesichtssuche auf diesem Gerät nicht möglich' })[0] === 'Das Foto konnte nicht geprüft werden (Gesichtssuche auf diesem Gerät nicht möglich).', 'Diagnose: Suche nicht möglich');
  ok(PC.diagnose({ n: -1, fehler: 'Foto nicht lesbar' })[0] === 'Das Foto konnte nicht geprüft werden (Foto nicht lesbar).' && PC.diagnose(null).length === 1, 'Diagnose bei Fehler');
})();

/* ---------- 2.18.0 Komoot-Paket und Pins in der GPX (calc-komoot.js): Säubern, Maskieren, Wegpunkte, GPX 1.1, README, Manifest, EXIF ---------- */
(() => {
  const K = require(W + 'calc-komoot.js');
  ok(K.clean('a\u0000b\u0007c\r\nd\re\n\n\n\nf', null) === 'abc\nd\ne\n\nf', 'Steuerzeichen und Zeilenenden: ' + JSON.stringify(K.clean('a\u0000b\u0007c\r\nd\re\n\n\n\nf')));
  ok(K.clean('🥾🥾🥾🥾', 3) === '🥾🥾…' && K.clean('kurz', 10) === 'kurz', 'kürzen ohne Emoji zu halbieren');
  ok(K.clean('x\ud800y', null) === 'xy' && K.clean('\udc00z', null) === 'z', 'kaputte Ersatzzeichen');
  ok(K.xml('<a href="x">&\'</a>') === '&lt;a href=&quot;x&quot;&gt;&amp;&apos;&lt;/a&gt;', 'maskieren');
  const T0 = Date.UTC(2026, 9, 3, 8), pts = Array.from({ length: 11 }, (_, i) => ({ lat: 47 + i * 0.001, lon: 11 + i * 0.001, ele: 800 + i, t: T0 + i * 60000 }));
  const g = K.ortZurZeit(pts, T0 + 90000); ok(Math.abs(g.lat - 47.0015) < 1e-9 && Math.abs(g.ele - 801.5) < 1e-9, 'zwischen zwei Punkten');
  ok(K.ortZurZeit(pts, T0 - 700000) === null && K.ortZurZeit(pts, T0 + 10 * 60000 + 500000) !== null && K.ortZurZeit([], T0) === null, 'Rand');
  const pins = [{ ts: T0 + 120000, lat: 47.3, lon: 11.3, text: 'Gipfel <Kreuz> & Brotzeit\nmit Aussicht 🥾' }, { ts: T0 + 30000, text: '' }, { ts: T0 + 99e6, text: 'weit weg' }, { ts: T0 + 60000, lat: 0, lon: 0, text: 'Null' }];
  const w = K.pinWpts(pins, pts, {});
  ok(w.wpts.length === 2 && w.ohneOrt === 2 && w.wpts[0].name === 'Pin ' + new Date(T0 + 30000).getHours().toString().padStart(2, '0') + ':00' && w.wpts[1].name === 'Gipfel <Kreuz> & Brotzeit mit Aussicht 🥾' && w.wpts[1].desc === 'Gipfel <Kreuz> & Brotzeit\nmit Aussicht 🥾', JSON.stringify(w));
  const lang = K.pinWpts([{ ts: T0, lat: 47, lon: 11, text: 'x'.repeat(300) }], pts, {}).wpts[0], langMt = K.pinWpts([{ ts: T0, lat: 47, lon: 11, text: 'x'.repeat(300) }], pts, { nameMax: 200 }).wpts[0];
  ok(Array.from(lang.name).length === 60 && lang.name.endsWith('…') && lang.desc.length === 300 && Array.from(langMt.name).length === 200, 'Namenslänge Komoot 60, Meine Touren 200');
  const x = K.gpx({ name: 'Tour & <Test>', sport: 'hike', pts, wpts: w.wpts, desc: 'Notiz\u0001 mit "Zeichen"\n' + 'n'.repeat(3000) });
  ok(x.startsWith('<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1"') && x.includes('<metadata><name>Tour &amp; &lt;Test&gt;</name><desc>Notiz mit &quot;Zeichen&quot;'), 'Kopf und metadata');
  ok((x.match(/<wpt /g) || []).length === 2 && x.includes('<name>Gipfel &lt;Kreuz&gt; &amp; Brotzeit mit Aussicht 🥾</name><desc>Gipfel &lt;Kreuz&gt; &amp; Brotzeit\nmit Aussicht 🥾</desc>') && x.includes('<time>2026-10-03T08:02:00Z</time>'), 'Wegpunkte');
  ok(x.indexOf('</metadata>') < x.indexOf('<wpt') && x.indexOf('</wpt>\n<trk>') > 0 && (x.match(/<desc>/g) || []).length === 3 && (x.match(/<trkpt /g) || []).length === 11, 'Reihenfolge nach GPX 1.1, Beschreibung in metadata und trk');
  const d0 = x.match(/<metadata>.*?<desc>([\s\S]*?)<\/desc>/)[1]; ok(Array.from(d0.replace(/&quot;/g, '"')).length === 2000 && d0.endsWith('…'), 'Notiz höchstens 2000 Zeichen: ' + d0.length);
  ok(!/[\x00-\x08]/.test(x), 'keine Steuerzeichen');
  ok(K.dateiname('Gipfel/Tour: Zugspitze?', 'x') === 'Gipfel_Tour_ Zugspitze' && K.dateiname('', 'Tour') === 'Tour' && K.dateiname('Hütte ö', '') === 'Hütte ö', K.dateiname('Gipfel/Tour: Zugspitze?', 'x'));
  ok(K.fotoName(3, new Date(2026, 9, 3, 10, 15, 0).getTime()) === 'fotos/03_2026-10-03_10-15-00.jpg' && K.fotoName(12, 0) === 'fotos/12_ohne-zeit.jpg', 'Fotoname');
  const fotos = [{ id: 'a', faces: 0 }, { id: 'b', faces: 2, fv: 3 }, { id: 'c' }, { id: 'v', video: true }];
  ok(K.vorgabe(fotos).gewaehlt.length === 0 && K.vorgabe(fotos).gesicht.join() === 'b' && K.ohneGesicht(fotos).join() === 'a,c', 'Vorauswahl: keine; Gesicht nie automatisch');
  ok(K.ohneGesicht(Array.from({ length: 80 }, (_, i) => ({ id: 'p' + i }))).length === 60, 'höchstens 60');
  ok(K.ziel(4000, 3000).join() === '2000,1500' && K.ziel(800, 600).join() === '800,600' && K.ziel(1000, 3000, 2000).join() === '667,2000', 'Zielgröße');
  const rd = K.readme({ name: 'Runde', start: T0, gpx: 'Runde.gpx', wpts: 2, notiz: true, fotos: 3, ort: false });
  ok(rd.includes('SICHTBARKEIT SELBST WÄHLEN') && rd.includes('Standard-Sichtbarkeit deines Kontos') && rd.includes('einzeln') && rd.includes('Einwilligung') && rd.includes('nicht zuverlässig zurückholen') && rd.includes('Aufnahmeort in den Fotos: entfernt') && rd.includes('\r\n') && rd.includes('keine Automatik'), 'README');
  const mf = JSON.parse(K.manifest({ id: 't1', name: 'Runde', gpx: 'Runde.gpx', wpts: 2, notiz: true, fotoListe: [{ datei: 'fotos/01.jpg', id: 'a', ort: false }], ort: false }));
  ok(mf.format === 'mein-tourentagebuch-komoot-paket' && mf.version === 1 && mf.ort_entfernt === true && mf.fotos.length === 1 && mf.wegpunkte === 2, 'Manifest');
  ok(K.notizTxt('a\nb') === 'a\r\nb\r\n' && K.notizTxt('  ') === '', 'notiz.txt');
  // EXIF: fremdes EXIF (mit GPS) und XMP raus, Aufnahmezeit rein, Ort nur auf Wunsch
  const seg = (m, body) => { const b = new Uint8Array(4 + body.length); b.set([0xff, m, (body.length + 2) >> 8, (body.length + 2) & 255]); b.set(body, 4); return b; };
  const cat = (...a) => { const r = new Uint8Array(a.reduce((s, x) => s + x.length, 0)); let o = 0; a.forEach(x => { r.set(x, o); o += x.length; }); return r; };
  const fremd = K.exifBlock(T0, 12.5, -3.25);
  const jfif = seg(0xe0, [0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0]), xmp = seg(0xe1, Array.from('http://ns.adobe.com/xap/1.0/\0<x/>').map(c => c.charCodeAt(0))), com = seg(0xfe, [65, 66]);
  const jpg = cat(new Uint8Array([0xff, 0xd8]), jfif, fremd, xmp, com, new Uint8Array([0xff, 0xda, 0, 2, 1, 2, 3, 0xff, 0xd9]));
  const e0 = K.liesExif(jpg); ok(e0.bloecke === 1 && Math.abs(e0.lat - 12.5) < 1e-6 && Math.abs(e0.lon + 3.25) < 1e-6, 'eigener EXIF-Block lesbar: ' + JSON.stringify(e0));
  const ohne = K.ohneExif(jpg); ok(K.liesExif(ohne).bloecke === 0 && ohne.length === jpg.length - fremd.length - xmp.length - com.length, 'alles entfernt');
  const mitZeit = K.fotoExif(jpg, { ts: T0, lat: 47.1, lon: 11.2, ort: false }), e1 = K.liesExif(mitZeit);
  const dz = new Date(T0); ok(e1.zeit === dz.getFullYear() + ':10:03 10:00:00' && e1.offset === '+02:00' && e1.lat === null && e1.lon === null && e1.bloecke === 1, 'Zeit ohne Ort: ' + JSON.stringify(e1));
  ok(mitZeit[2] === 0xff && mitZeit[3] === 0xe0 && mitZeit[2 + jfif.length] === 0xff && mitZeit[3 + jfif.length] === 0xe1, 'EXIF nach dem JFIF-Block');
  const e2 = K.liesExif(K.fotoExif(jpg, { ts: T0, lat: -47.123456, lon: 11.654321, ort: true }));
  ok(Math.abs(e2.lat + 47.123456) < 1e-6 && Math.abs(e2.lon - 11.654321) < 1e-6, 'Ort auf Wunsch: ' + JSON.stringify(e2));
  let fehler = 0; try { K.ohneExif(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2])); } catch (e) { fehler++; } ok(fehler === 1, 'kein JPEG');
})();

/* ---------- 2.19.0 Statistik-Gruppen (calc-statgruppen.js): Bereinigen, Prüfen, Filter, Standard, Zusammenfassen in Rückblick/Bestwerte/Übersicht/Zielen, Sicherung;
   Schneeschuh als eigene Sportart (Abgleich gleichwertig, Umstellen/Rückgängig, Senden). Datumsangaben in Ortszeit (Tagesmitte) – unabhängig von der Zeitzone der CI. ---------- */
(() => {
  const SG = require(W + 'calc-statgruppen.js'), J = require(W + 'calc-jahr.js'), AB = require(W + 'calc-abgleich.js'), SE = require(W + 'calc-senden.js');
  const { Sports } = require(W + 'parse.js');
  const eq = (a, b, m) => { n++; A.deepStrictEqual(a, b, m); };
  const T = (id, sport, start, dist, up, o) => Object.assign({ id, name: id, sport, start, dist, up, dur: dist / 1.2, moving: dist / 1.5, maxAlt: 1000 + (up || 0), status: 'done', timed: true }, o);

  // Sportarten: Schneeschuh, Bergsteigen, Skitour … alle eigenständig
  for (const k of ['snowshoe', 'mountaineering', 'skitour', 'skialpin', 'nordic', 'walk']) ok(Sports.list.some(x => x[0] === k), 'Sportart vorhanden: ' + k);
  ok(Sports.label('snowshoe') === 'Schneeschuhwandern' && Sports.norm('Snowshoeing') === 'snowshoe' && Sports.tags('snowshoe').join() === 'Schneeschuh', 'Schneeschuh: Name, Zuordnung, Schlagwort');

  // Bereinigen
  eq(SG.sauber(null), []); eq(SG.sauber('x'), []); eq(SG.sauber({}), []);
  const roh = [
    { id: 'a', name: '  Berg   touren ', sports: ['hike', 'mountaineering', 'hike', 'quatsch'] },
    { id: 'a', name: '', sports: ['hike', 'walk', 'snowshoe'] },      // doppelte Kennung, hike schon belegt → walk + snowshoe, Name aus den Sportarten
    { id: 'b', name: 'Nur eine', sports: ['run'] },                    // unter 2 Sportarten
    { id: 'C!', name: 'x'.repeat(40), sports: ['mtb', 'ebike'] },     // Kennung ungültig, Name zu lang
    null, 7, { sports: 'hike' },
  ];
  const sb = SG.sauber(roh);
  eq(sb.map(g => g.sports), [['hike', 'mountaineering'], ['walk', 'snowshoe'], ['mtb', 'ebike']], 'Sportarten: bekannt, ohne Doppel, jede nur einmal, mind. 2');
  ok(sb[0].name === 'Berg touren' && sb[1].name === 'Spazieren / Gehen (gesamt)' && sb[2].name === 'x'.repeat(30), 'Namen: Leerraum, kurzer Fallback „<Sportart> (gesamt)“, höchstens 30 Zeichen');
  ok(new Set(sb.map(g => g.id)).size === 3 && sb.every(g => /^[a-z0-9]{1,16}$/.test(g.id)) && sb[0].id === 'a', 'Kennungen eindeutig und gültig');
  ok(SG.nameSauber('😀'.repeat(31)).length === 60 && Array.from(SG.nameSauber('😀'.repeat(31))).length === 30, 'Name nach Zeichen gekürzt');
  const neun = Array.from({ length: 9 }, (_, i) => ({ id: 'g' + i, name: 'G' + i, sports: [Sports.list[i * 1][0], 'x'] }));
  ok(SG.sauber(Array.from({ length: 9 }, (_, i) => ({ name: 'G' + i, sports: [Sports.list[i][0], Sports.list[i + 9 < Sports.list.length ? i + 9 : 0][0]] }))).length <= 8 && SG.sauber(neun).length === 0, 'höchstens 8 Gruppen; ungültige fallen weg');
  ok(SG.sauber(Array.from({ length: 12 }, (_, i) => ({ name: 'G' + i, sports: [Sports.list[i][0], Sports.list[i + 1] ? 'other' : 'other'] }))).length === 1, 'jede Sportart nur einmal (other nur in der ersten)');
  ok(SG.sauber([{ name: 'A', sports: ['hike', 'walk'] }, { name: 'B', sports: ['mtb', 'bike'] }, { name: 'C', sports: ['run', 'other'] }, { name: 'D', sports: ['skialpin', 'skitour'] }, { name: 'E', sports: ['nordic', 'ski'] },
    { name: 'F', sports: ['racebike', 'ebike'] }, { name: 'G', sports: ['mountaineering', 'snowshoe'] }, { name: 'H', sports: ['hike', 'other'] }]).length === 7, 'H fällt weg (beide Sportarten belegt)');
  ok(JSON.stringify(SG.sauber(sb)) === JSON.stringify(sb), 'Bereinigen ist idempotent');

  // Prüfen (Oberfläche)
  const pr = SG.pruefe([{ name: '', sports: ['hike', 'walk'] }, { name: 'X', sports: ['hike'] }, { name: 'Y', sports: ['mtb', 'bike'] }]);
  ok(/Namen/.test(pr[0]) && /Mindestens 2/.test(pr[1]) && pr[2] === '', 'Hinweise je Gruppe');

  // Filter
  const G = [{ id: 'berg', name: 'Bergtouren', sports: ['hike', 'mountaineering'] }];
  ok(SG.passt('', 'run', G) && SG.passt('sgrp:berg', 'mountaineering', G) && SG.passt('sgrp:berg', 'hike', G) && !SG.passt('sgrp:berg', 'walk', G), 'Gruppe im Filter');
  ok(!SG.passt('sgrp:weg', 'hike', G) && !SG.gueltig('sgrp:weg', G) && SG.gueltig('sgrp:berg', G) && SG.gueltig('hike', G) && SG.name('sgrp:weg', G) === 'Gelöschte Statistik-Gruppe', 'gelöschte Gruppe: passt auf nichts, kein Fehler');
  ok(SG.passt('grp:ski', 'nordic', G) && !SG.passt('grp:ski', 'hike', G) && SG.passt('grp:bike', 'ebike', G) && SG.passt('hike', 'hike', G) && !SG.passt('hike', 'snowshoe', G), 'feste Gruppen und einzelne Sportarten wie bisher');
  ok(Sports.passt('grp:ski', 'ski', []) && Sports.passt('sgrp:berg', 'hike', G) && !Sports.passt('sgrp:berg', 'run', G) && !Sports.passt('sgrp:wandern', 'hike') && Sports.passt('snowshoe', 'snowshoe'), 'Sports.passt nutzt dieselbe Regel (Vorgabe: keine Gruppen)');
  eq(SG.auswahl(G), [['sgrp:berg', 'Bergtouren', 'Bergtouren = Wandern + Bergsteigen']]);      // 2.20.1: nur der Name, die Zusammensetzung als Titel (2.19.1: „Name = A + B“, bis 2.19.0 „… (zusammengefasst)“)
  ok(SG.schluessel('hike', G) === 'sgrp:berg' && SG.schluessel('run', G) === 'run' && SG.icon('sgrp:berg', G) === Sports.icon('hike') && SG.farbSport('sgrp:berg', G) === 'hike', 'Schlüssel, Symbol, Farbe');

  // Vorgabe: keine Gruppen (jeder entscheidet selbst); Vorschläge nur auf Wunsch
  eq(SG.aktuell(), []);
  const VS = SG.vorschlaege([]);
  eq(VS.map(v => [v.id, v.sports]), [['berg', ['hike', 'mountaineering', 'snowshoe']], ['rad', ['bike', 'racebike', 'mtb', 'gravel', 'ebike', 'emtb', 'bikepacking']], ['ski', ['skialpin', 'skitour', 'nordic', 'snowboard', 'ski']]], 'drei Vorschläge');
  ok(JSON.stringify(SG.sauber(VS)) === JSON.stringify(VS.map(v => ({ id: v.id, name: v.name, sports: v.sports }))), 'Vorschläge sind gültige Gruppen');
  eq(SG.vorschlaege(G).map(v => v.id), ['rad', 'ski'], 'Vorschlag entfällt, wenn eine seiner Sportarten schon in einer Gruppe steht');
  eq(SG.vorschlaege([{ id: 'rad', name: 'Mein Rad', sports: ['run', 'walk'] }]).map(v => v.id).length, 3, 'Kennung belegt: neue Kennung');
  ok(SG.vorschlaege([{ id: 'rad', name: 'X', sports: ['run', 'walk'] }])[1].id !== 'rad', 'freie Kennung');
  ok(SG.vorschlaege(Array.from({ length: 8 }, (_, i) => ({ id: 'x' + i, name: 'x', sports: [] }))).length === 0, 'keine Vorschläge bei 8 Gruppen');
  const ST = VS;
  // 2.20.2: kurzer Name statt Aufzählung
  eq(VS.map(v => v.name), ['Wandern (gesamt)', 'Rad', 'Ski'], 'Vorschlagsnamen kurz');
  eq([SG.kurzName(['hike', 'mountaineering', 'snowshoe']), SG.kurzName(['walk', 'snowshoe']), SG.kurzName([]), SG.kurzName(['quatsch'])], ['Wandern (gesamt)', 'Spazieren / Gehen (gesamt)', '', ''], 'kurzName: erste Sportart');
  ok(Sports.list.every(s => { const n = SG.kurzName([s[0]]); return n.length <= 30 && n.endsWith(' (gesamt)') && !SG.nameWieAktivitaet(n); }), 'kurzName: höchstens 30 Zeichen, „(gesamt)“, nie wie eine Sportart');
  const aufz = { id: 'x', name: 'Wandern + Bergsteigen + Schneeschuhwandern', sports: ['hike', 'mountaineering', 'snowshoe'] };
  ok(SG.nurAufzaehlung(aufz) && SG.vorschlagName(aufz) === 'Wandern (gesamt)', 'Aufzählung als Name erkannt, Vorschlag kurz');
  ok(SG.nurAufzaehlung({ id: 'y', name: 'Spazieren / Gehen + Schneeschu', sports: ['walk', 'snowshoe'] }), 'gekürzte Aufzählung (alter Ersatzname) erkannt');
  ok(!SG.nurAufzaehlung({ name: 'Wandern (gesamt)', sports: aufz.sports }) && !SG.nurAufzaehlung({ name: 'Bergtouren', sports: aufz.sports }) && !SG.nurAufzaehlung({ name: '', sports: aufz.sports }) && !SG.nurAufzaehlung({ name: 'Wandern + Bergsteigen', sports: aufz.sports }) && SG.vorschlagName({ name: 'Rad', sports: ['bike', 'mtb'] }) === '', 'echte Namen sind keine Aufzählung');
  eq(SG.sauber([aufz])[0].name, SG.nameSauber(aufz.name), 'sauber() benennt eine bestehende Aufzählung nicht stillschweigend um');
  ok(SG.pruefe([{ id: 'x', name: 'Wandern (gesamt)', sports: ['hike', 'walk'] }])[0] === '', '„(gesamt)“ erfüllt die Regel „nicht wie eine Sportart“');

  // Jahresrückblick: ohne Gruppen jede Sportart für sich; mit Vorschlägen bzw. eigenen Gruppen zusammengefasst
  const Y = [T('h', 'hike', day(2026, 1, 10), 10000, 300), T('ss', 'snowshoe', day(2026, 1, 11), 5000, 200, { tags: ['Schneeschuh'] }), T('w', 'walk', day(2026, 1, 12), 2000, 10),
    T('m', 'mountaineering', day(2026, 1, 13), 6000, 900), T('b1', 'mtb', day(2026, 5, 1), 30000, 500), T('b2', 'ebike', day(2026, 5, 2), 20000, 200), T('r', 'run', day(2026, 6, 1), 8000, 50), T('st', 'skitour', day(2026, 2, 1), 9000, 1200)];
  eq(J.nachSportart(Y).map(g => g.key), ['mtb', 'ebike', 'hike', 'skitour', 'run', 'mountaineering', 'snowshoe', 'walk'], 'ohne Gruppen: jede Sportart für sich (Skitour, Bergsteigen, Schneeschuh sichtbar)');
  eq(J.nachSportart(Y, []), J.nachSportart(Y), 'leere Einstellung = Vorgabe');
  eq(J.nachSportart(Y, ST).map(g => [g.key, g.label, g.n]), [['sgrp:rad', 'Rad', 2], ['sgrp:berg', 'Wandern (gesamt)', 3], ['sgrp:ski', 'Ski', 1], ['run', 'Laufen', 1], ['walk', 'Spazieren / Gehen', 1]], 'mit den Vorschlägen');
  const eigene = [{ id: 'berg', name: 'Bergtouren', sports: ['hike', 'mountaineering', 'snowshoe'] }];
  const yr = J.nachSportart(Y, eigene);
  ok(yr.find(g => g.key === 'sgrp:berg').n === 3 && yr.find(g => g.key === 'sgrp:berg').dist === 21000 && yr.some(g => g.key === 'walk' && g.label === 'Spazieren / Gehen') && yr.some(g => g.key === 'mtb') && !yr.some(g => g.key === 'sgrp:rad'), 'eigene Gruppe, der Rest einzeln');
  ok(Math.abs(yr.reduce((a, g) => a + g.anteil, 0) - 1) < 1e-9, 'Anteile ergeben 1');
  const jb = J.berechne(Y, 2026, new Date(2026, 11, 20, 12), { gruppen: eigene });
  ok(jb.sportarten.some(g => g.key === 'sgrp:berg') && !jb.sportarten.some(g => g.key === 'hike'), 'berechne reicht die Gruppen durch');

  // Bestwerte je Sportart
  const bw = Z.jeSportart(Y.concat([T('ss2', 'snowshoe', day(2026, 2, 5), 4000, 100), T('sa', 'skialpin', day(2026, 2, 6), 30000, 3000, { moving: 7200 })]), 1, 2, ST);
  ok(bw.find(g => g.sport === 'sgrp:berg').n === 4 && bw.find(g => g.sport === 'sgrp:berg').gruppe === true && bw.find(g => g.sport === 'sgrp:berg').strecke[0].id === 'h', 'Gruppe in einer Zeile');
  ok(bw.find(g => g.sport === 'sgrp:ski').tempo.length === 0 && bw.find(g => g.sport === 'sgrp:rad').tempo.length > 0, 'Tempo nicht, wenn die Gruppe Ski alpin enthält');
  const bw0 = Z.jeSportart(Y.concat([T('ss2', 'snowshoe', day(2026, 2, 5), 4000, 100)]), 1, 2);
  ok(bw0.length === 1 && bw0[0].sport === 'snowshoe' && !bw0[0].gruppe, 'Vorgabe: Sportarten einzeln (nur mit mind. 2 Touren)');

  // Übersicht (Block „Sportarten“) und Auswertung: aufteilen
  const auf = SG.aufteilen(Y, eigene);
  ok(auf.get('sgrp:berg').length === 3 && auf.get('walk').length === 1 && auf.get('mtb').length === 1 && !auf.has('hike'), 'Übersicht: Mitglieder zusammengefasst');
  ok([...SG.aufteilen(Y, []).keys()].length === 8, 'ohne Gruppen: wie bis 2.18 je Sportart');

  // Ziele
  const now = new Date(2026, 11, 20, 12), zg = (sport) => ({ id: 'z', period: 'year', year: 2026, metric: 'km', target: 100, sport });
  close(Z.stand(zg('sgrp:berg'), Y, now, eigene).ist, 21, 'Ziel mit eigener Gruppe');
  close(Z.stand(zg('sgrp:weg'), Y, now, eigene).ist, 0, 'Ziel mit gelöschter Gruppe zählt nichts, kein Fehler');
  close(Z.stand(zg('sgrp:berg'), Y, now).ist, 0, 'ohne angelegte Gruppe zählt ein Gruppen-Ziel nichts');
  close(Z.stand(zg('grp:bike'), Y, now).ist, 50, 'altes Ziel „Rad (alle Arten)“ zählt weiter');
  close(Z.stand(zg('grp:foot'), Y, now).ist, 21, 'festes Ziel „Wandern und Bergsteigen“ zählt Schneeschuh mit (wie bis 2.18)');
  close(Z.stand(zg('hike'), Y, now).ist, 10, 'Ziel einzelne Sportart');
  ok(Z.sportPasst({ sport: 'ski' }, 'skitour', []) && Z.sportPasst({ sport: '' }, 'run', eigene), 'alte Ziele unverändert');

  // Sicherung: rein/raus, alte Sicherungen, Gerät gewinnt
  const kv = [{ k: 'settings', v: { bestN: 3, statGruppen: [{ id: 'berg', name: 'Bergtouren', sports: ['hike', 'mountaineering', 'nix'] }] } }];
  const raus = JSON.parse(JSON.stringify(kv));      // so steht es in der .mtl
  eq(SG.ausSicherung(raus), [{ id: 'berg', name: 'Bergtouren', sports: ['hike', 'mountaineering'] }], 'aus der Sicherung bereinigt');
  eq(SG.ausSicherung([{ k: 'settings', v: { bestN: 3 } }]), []); eq(SG.ausSicherung(null), []);      // alte Sicherung ohne Schlüssel
  eq(SG.einspielen([], raus[0].v.statGruppen), [{ id: 'berg', name: 'Bergtouren', sports: ['hike', 'mountaineering'] }], 'Gerät ohne Gruppen übernimmt');
  eq(SG.einspielen(eigene, raus[0].v.statGruppen), eigene, 'eigene Gruppen des Geräts bleiben');
  eq(SG.einspielen([], undefined), [], 'nichts in der Sicherung: nichts ändert sich');
  eq(SG.einspielen(undefined, 'kaputt'), [], 'Unsinn in der Sicherung: kein Fehler');

  // Schneeschuh: Abgleich gleichwertig (kein stilles Umstellen)
  ok(AB.sportGleich('hike', 'snowshoe') && AB.sportGleich('snowshoe', 'hike') && AB.sportGleich('run', 'run') && !AB.sportGleich('hike', 'walk') && !AB.sportGleich('ski', 'snowshoe'), 'Wandern ↔ Schneeschuh ist keine Änderung');
  ok(AB.sportGleich('ebike', 'emtb') && AB.sportGleich('hike', 'nordicwalking') && AB.sportGleich('mountaineering', 'climbing') && AB.sportGleich('skialpin', 'snowboard') && !AB.sportGleich('emtb', 'mtb'), 'neue Sportarten ↔ Zuordnung bis 2.18');
  ok(typeof AB.schneeschuhUmstellen === 'undefined' && typeof AB.schneeschuhZurueck === 'undefined', '2.22.0: „Schneeschuh umstellen“ samt Rückgängig ist entfernt');
  ok(SE.sport(T('s', 'snowshoe', 0, 1, 0)) === 'snowshoe' && SE.sport(T('s', 'hike', 0, 1, 0, { tags: ['Schneeschuh'] })) === 'snowshoe' && SE.sport(T('s', 'mountaineering', 0, 1, 0)) === 'mountaineering', 'Senden an Meine Touren: snowshoe');
  eq(['emtb', 'nordicwalking', 'climbing', 'trailrun', 'gravel', 'snowboard', 'bikepacking', 'kayak', 'rafting', 'paraglide', 'horse', 'other'].map(k => SE.sport(T('s', k, 0, 1, 0))),
    ['e_mtb', 'nordicwalking', 'mountaineering', 'jogging', 'touringbicycle', 'skialpin', 'touringbicycle', null, null, null, null, null], 'neue Sportarten beim Senden');
  eq(['dogwalk', 'orienteering', 'commute', 'cyclocross', 'splitboard', 'sup', 'golf', 'gibtsnicht'].map(k => SE.sport(T('s', k, 0, 1, 0))), ['hike', 'jogging', 'touringbicycle', 'racebike', 'skitour', null, null, null], 'Altschlüssel beim Senden über den Rückfall');

  // Favoriten-Sportarten (calc-aktivitaeten.js)
  const AK = require(W + 'calc-aktivitaeten.js');
  eq(AK.STANDARD, ['hike', 'run', 'bike', 'skitour', 'mtb']); eq(AK.favoriten(undefined), AK.STANDARD); eq(AK.favoriten('x'), AK.STANDARD); eq(AK.favoriten([]), []);
  eq(AK.favoriten(['hike', 'hike', 'quatsch', 'ski', 'snowshoe', 3]), ['hike', 'snowshoe'], 'bereinigt: bekannt, ohne Doppel, ohne „Ski (allgemein)“');
  const alle = Sports.list.map(x => x[0]).filter(k => k !== 'ski');
  ok(AK.favoriten(alle).length === 12 && AK.umschalten(AK.favoriten(alle), 'paraglide').length === 12 && !AK.umschalten(AK.favoriten(alle), 'paraglide').includes('paraglide'), 'höchstens 12');
  eq(AK.umschalten(AK.STANDARD, 'snowshoe'), ['hike', 'run', 'bike', 'skitour', 'mtb', 'snowshoe']); eq(AK.umschalten(AK.STANDARD, 'run'), ['hike', 'bike', 'skitour', 'mtb']);
  eq(AK.verschiebe(AK.STANDARD, 1, -1), ['run', 'hike', 'bike', 'skitour', 'mtb']); eq(AK.verschiebe(AK.STANDARD, 0, -1), AK.STANDARD); eq(AK.verschiebe(AK.STANDARD, 4, 1), AK.STANDARD);
  eq(AK.aufnahme(AK.STANDARD, 'bike'), { chips: AK.STANDARD, gewaehlt: 'bike' }, 'zuletzt benutzte vorgewählt');
  eq(AK.aufnahme(AK.STANDARD, 'kayak'), { chips: ['kayak'].concat(AK.STANDARD), gewaehlt: 'kayak' }, 'zuletzt benutzte ohne Stern steht vorn dabei');
  eq(AK.aufnahme(['run', 'mtb'], ''), { chips: ['run', 'mtb'], gewaehlt: 'run' }); eq(AK.aufnahme([], 'gibtsnicht'), { chips: ['hike'], gewaehlt: 'hike' });
  ok(PH.gleicheGruppe('snowshoe', 'hike') && PH.TEMPO.snowshoe === PH.TEMPO.hike && PH.AUFSTIEG.snowshoe === PH.AUFSTIEG.hike, 'Planungshilfe: Schneeschuh wie Wandern');

  // 2.19.0 endgültige Auswahl (29 Sportarten): Altdaten mit entfernten Schlüsseln – Touren bleiben unverändert, gezählt wird über den Rückfall (sonst „Sonstiges“)
  eq(Sports.katalog.length, 29, 'genau 29 Sportarten');
  const AD = [T('d1', 'dogwalk', day(2026, 3, 1), 3000, 10), T('d2', 'walk', day(2026, 3, 2), 2000, 10), T('c1', 'commute', day(2026, 3, 3), 12000, 50), T('c2', 'cyclocross', day(2026, 3, 4), 20000, 300),
    T('g1', 'golf', day(2026, 3, 5), 5000, 20), T('u1', 'sup', day(2026, 3, 6), 4000, 0), T('o1', 'orienteering', day(2026, 3, 7), 8000, 100), T('b1', 'bike', day(2026, 3, 8), 30000, 200)];
  const adKopie = JSON.stringify(AD);
  eq(J.nachSportart(AD, []).map(g => [g.key, g.n]).sort(), [['bike', 2], ['kayak', 1], ['racebike', 1], ['run', 1], ['sonst', 1], ['walk', 2]], 'Jahresrückblick: Rückfall-Sportarten');
  eq([...SG.aufteilen(AD, []).keys()].sort(), ['bike', 'kayak', 'other', 'racebike', 'run', 'walk'], 'Übersicht: Rückfall-Sportarten, Unbekanntes als Sonstiges');
  ok(SG.passt('walk', 'dogwalk', []) && SG.passt('other', 'golf', []) && SG.passt('grp:bike', 'commute', []) && SG.passt('grp:run', 'orienteering', []) && !SG.passt('hike', 'dogwalk', []), 'Filter über den Rückfall');
  const AG = [{ id: 'spaz', name: 'Spazieren', sports: ['walk', 'hike'] }];
  ok(SG.passt('sgrp:spaz', 'dogwalk', AG) && SG.schluessel('dogwalk', AG) === 'sgrp:spaz' && SG.rueckblickZeile('dogwalk', AG)[0] === 'sgrp:spaz', 'Gruppenmitglied über den Rückfall');
  ok(SG.name('dogwalk', []) === 'Spazieren / Gehen' && SG.farbSport('commute', []) === 'bike' && SG.icon('sup', []) === Sports.icon('kayak'), 'Name, Farbe, Symbol über den Rückfall');
  const bwAD = Z.jeSportart(AD, 1, 2, []);
  ok(bwAD.find(g => g.sport === 'walk').n === 2 && bwAD.find(g => g.sport === 'bike').n === 2 && !bwAD.some(g => g.sport === 'dogwalk' || g.sport === 'commute'), 'Bestwerte je Sportart über den Rückfall');
  const nowAD = new Date(2026, 11, 20, 12), zAD = sport => ({ id: 'z', period: 'year', year: 2026, metric: 'count', target: 10, sport });
  close(Z.stand(zAD('dogwalk'), AD, nowAD, []).ist, 2, 'Ziel mit entferntem Schlüssel zählt über den Rückfall (Spazieren / Gehen)');
  close(Z.stand(zAD('walk'), AD, nowAD, []).ist, 2, 'Ziel Spazieren zählt auch Gassigehen-Touren');
  close(Z.stand(zAD('golf'), AD, nowAD, []).ist, 1, 'Ziel mit entferntem Schlüssel ohne Rückfall: Sonstiges');
  close(Z.stand(zAD('grp:bike'), AD, nowAD, []).ist, 3, 'altes Ziel „Rad (alle Arten)“ zählt Radpendeln und Cyclocross mit');
  eq(JSON.stringify(AD), adKopie, 'Touren bleiben unverändert');
  // gespeicherte Einstellungen: entfernte Schlüssel fallen still weg
  eq(AK.favoriten(['hike', 'dogwalk', 'golf', 'sup', 'paraglide', 'bikepacking']), ['hike', 'paraglide', 'bikepacking'], 'Favoriten: entfernte Schlüssel fallen still weg');
  eq(SG.sauber([{ id: 'a', name: 'Rad', sports: ['bike', 'commute', 'cyclocross', 'mtb'] }, { id: 'b', name: 'Wasser', sports: ['sup', 'sailing'] }]), [{ id: 'a', name: 'Rad', sports: ['bike', 'mtb'] }], 'Statistik-Gruppen: entfernte Schlüssel fallen still weg (unter 2 → Gruppe fällt weg)');
  eq(SG.ausSicherung([{ k: 'settings', v: { statGruppen: [{ id: 'w', name: 'Fuß', sports: ['hike', 'dogwalk', 'orienteering', 'walk'] }] } }]), [{ id: 'w', name: 'Fuß', sports: ['hike', 'walk'] }], 'Sicherung: bereinigt');
  eq(AK.aufnahme(AK.STANDARD, 'dogwalk').gewaehlt, 'hike', 'zuletzt benutzte entfernte Sportart: erste der Favoriten');
  // Abgleich: Altschlüssel und sein Rückfall sind gleich (kein stilles Umstellen)
  ok(AB.sportGleich('dogwalk', 'walk') && AB.sportGleich('commute', 'bike') && AB.sportGleich('sup', 'kayak') && !AB.sportGleich('dogwalk', 'hike') && !AB.sportGleich('hike', 'walk'), 'Abgleich: Altschlüssel ↔ Rückfall');
  ok(PH.gleicheGruppe('commute', 'mtb') && PH.gleicheGruppe('orienteering', 'trailrun') && PH.gruppe('bikepacking') === 'bike', 'Planungshilfe vergleicht Altschlüssel über den Rückfall');

  // 2.19.1: Gruppenname nicht wie eine Sportart; Beschriftung „Name = A + B + …“
  ok(SG.nameWieAktivitaet('Wandern') === 'Wandern' && SG.nameWieAktivitaet('  wAN dern ') === 'Wandern' && SG.nameWieAktivitaet('Spazieren/Gehen') === 'Spazieren / Gehen' && SG.nameWieAktivitaet('E-Bike') === 'E-Bike', 'Kollision ohne Groß-/Kleinschreibung und Leerzeichen');
  ok(SG.nameWieAktivitaet('Wandern (alle)') === '' && SG.nameWieAktivitaet('Rad fahren') === '' && SG.nameWieAktivitaet('Ski (alle)') === '' && SG.nameWieAktivitaet('') === '' && SG.nameWieAktivitaet('Rad') === '', 'andere Namen sind frei');
  ok(SG.VORSCHLAEGE.every(v => !SG.nameWieAktivitaet(v.name)), 'Vorschläge kollidieren nicht');
  const KG = [{ id: 'w', name: 'Wandern', sports: ['hike', 'mountaineering', 'snowshoe'] }];
  eq(SG.sauber(KG), KG, 'bestehende Gruppe mit Namen wie eine Sportart bleibt (nichts still geändert)');
  eq(SG.ausSicherung([{ k: 'settings', v: { statGruppen: KG } }]), KG, 'Sicherung: nichts verworfen'); eq(SG.einspielen([], KG), KG);
  ok(SG.passt('sgrp:w', 'snowshoe', KG) && SG.schluessel('hike', KG) === 'sgrp:w', 'sie zählt weiter');
  const ph = SG.pruefe([{ id: 'w', name: 'Wandern', sports: ['hike', 'mountaineering'] }, { id: 'n', name: 'skitour', sports: ['skitour', 'nordic'] }, { id: 'o', name: 'Ski (alle)', sports: ['skialpin', 'snowboard'] }], KG);
  ok(/Name wie eine Sportart \(„Wandern“\) – bitte umbenennen/.test(ph[0]) && /bisherigen Namen/.test(ph[0]) && /„Skitour“/.test(ph[1]) && /nicht gespeichert/.test(ph[1]) && ph[2] === '', 'Hinweise im Editor');
  eq(SG.zumSpeichern([{ id: 'w', name: 'Wandern', sports: ['hike', 'mountaineering'] }], KG), [{ id: 'w', name: 'Wandern', sports: ['hike', 'mountaineering'] }], 'ältere Gruppe: Mitglieder änderbar, Name bleibt');
  eq(SG.zumSpeichern([{ id: 'w', name: 'Wandern (alle)', sports: ['hike', 'mountaineering'] }], KG)[0].name, 'Wandern (alle)', 'umbenannt: gespeichert');
  eq(SG.zumSpeichern([{ id: 'w', name: 'Laufen', sports: ['hike', 'mountaineering'] }], KG)[0].name, 'Wandern', 'auf eine andere Sportart umbenannt: bisheriger Name bleibt');
  eq(SG.zumSpeichern([{ id: 'n', name: 'Skitour', sports: ['skitour', 'nordic'] }, { id: 'r', name: 'Rad fahren', sports: ['bike', 'mtb'] }], []).map(g => g.id), ['r'], 'neue Gruppe mit Namen wie eine Sportart wird nicht gespeichert');
  const VG = [{ id: 'r', name: 'Rad fahren', sports: ['bike', 'mtb', 'gravel', 'ebike'] }, { id: 's', name: 'Ski (alle)', sports: ['skialpin', 'skitour'] }];
  ok(SG.beschriftung('sgrp:r', VG) === 'Rad fahren' && SG.titel('sgrp:r', VG) === 'Rad fahren = Radtour + Mountainbike + Gravelbike + E-Bike', 'Beschriftung nur der Name (2.20.1), volle Liste als Titel');
  ok(SG.beschriftung('sgrp:s', VG) === 'Ski (alle)' && !/ = | \+ /.test(SG.beschriftung('sgrp:r', VG) + SG.beschriftung('sgrp:s', VG)) && SG.titel('sgrp:s', VG) === 'Ski (alle) = Ski alpin + Skitour' && SG.beschriftung('sgrp:weg', VG) === 'Gelöschte Statistik-Gruppe' && SG.titel('sgrp:weg', VG) === '' && SG.beschriftung('hike', VG) === 'Wandern' && SG.titel('hike', VG) === '', 'Beschriftung');
  eq(SG.auswahl(VG).map(x => x[0]), ['sgrp:r', 'sgrp:s'], 'Kennung sgrp:<id> unverändert');
  eq(SG.rueckblickZeile('skitour', VG), ['sgrp:s', 'Ski (alle)'], 'Jahresrückblick: Zeile nur mit dem Namen (2.20.1)');

  // 2.19.1: eine zentrale Auswahl für Sportart-Chips (Karte, Tourenliste)
  const CA = SG.chipAuswahl(['snowshoe', 'hike', 'mtb', 'dogwalk', 'kayak', 'skitour', 'hike', 'ski', 'golf'], VG);
  eq(CA.kategorien.map(k => [k.name, k.items.map(i => i.key)]), [['Zu Fuß', ['hike', 'walk']], ['Rad', ['mtb']], ['Winter', ['skitour', 'snowshoe', 'ski']], ['Wasser', ['kayak']], ['Outdoor und Sonstige', ['other']]],
    'nur Sportarten mit Touren, Katalog-Reihenfolge, nach Kategorien; Altschlüssel über den Rückfall');
  eq(CA.gruppen.map(g => [g.key, g.label]), [['sgrp:r', 'Rad fahren'], ['sgrp:s', 'Ski (alle)']], 'Gruppen mit mindestens einem vorkommenden Mitglied');
  ok(SG.passt('sgrp:r', 'mtb', VG) && !SG.passt('sgrp:r', 'hike', VG) && SG.passt('walk', 'dogwalk', VG), 'Auswahl über passt()');
  eq(SG.chipAuswahl([], VG), { gruppen: [], kategorien: [] }, 'ohne Touren: nichts');
})();

(async () => {
  // --- GPX einer Buchtour lesen ---
  const gpx = (inner, meta) => '<?xml version="1.0"?><gpx version="1.1" xmlns="http://www.topografix.com/GPX/1/1">' + (meta || '') + inner + '</gpx>';
  const trk = (name, pts) => '<trk>' + (name ? '<name>' + name + '</name>' : '') + '<trkseg>' + pts.map(p => '<trkpt lat="' + p.lat + '" lon="' + p.lon + '">' + (p.ele != null ? '<ele>' + p.ele + '</ele>' : '') + '</trkpt>').join('') + '</trkseg></trk>';
  const rampe = Array.from({ length: 60 }, (_, i) => ({ lat: 47.5 + i * 0.0003, lon: 11.2 + i * 0.0002, ele: 1000 + i * 5 }));      // 295 m Anstieg, ≈ 2,2 km
  let g = Fu.lies(gpx(trk('Rosner 12 · Hochalm &amp; Seilbahn', rampe)), 'tour12.gpx');
  A.strictEqual(g.titel, 'Rosner 12 · Hochalm & Seilbahn'); A.strictEqual(g.pts.length, 60); n += 2;
  ok(g.km > 2.0 && g.km < 2.6, 'Länge in km ' + g.km); ok(g.up >= 280 && g.up <= 300, 'Aufstieg ' + g.up);
  A.strictEqual(Fu.lies(gpx(trk('', rampe)), 'pfad/Tour 7 Gipfel.gpx').titel, 'Tour 7 Gipfel'); n++;                         // ohne Namen: Dateiname
  A.strictEqual(Fu.lies(gpx(trk('tour7.gpx', rampe)), 'x.gpx').titel, 'x'); n++;                                              // Name ist selbst ein Dateiname
  A.strictEqual(Fu.lies(gpx(trk('Spur', rampe), '<metadata><name><![CDATA[Buchtitel Nr. 3]]></name></metadata>'), 'a.gpx').titel, 'Buchtitel Nr. 3'); n++;      // Metadaten vor Track, CDATA
  A.strictEqual(Fu.lies(gpx('<wpt lat="47.5" lon="11.2"><name>Parkplatz</name></wpt>' + trk('Die Runde', rampe)), 'a.gpx').titel, 'Die Runde'); n++;      // Wegpunkt ist kein Titel
  const route = '<rte><name>Routenname</name>' + rampe.map(p => '<rtept lat="' + p.lat + '" lon="' + p.lon + '"/>').join('') + '</rte>';
  g = Fu.lies(gpx(route), 'r.gpx'); A.strictEqual(g.titel, 'Routenname'); A.strictEqual(g.up, null); ok(g.pts.length === 60, 'Route ohne Höhen: Punkte, kein Aufstieg'); n += 2;
  for (const bad of ['', 'kein xml', gpx(trk('x', rampe.slice(0, 2))), gpx('<trk><trkseg><trkpt lat="99" lon="11"/><trkpt lat="a" lon="b"/><trkpt lat="1" lon="1"/></trkseg></trk>')]) { A.throws(() => Fu.lies(bad, 'x.gpx'), /keine Streckenpunkte/); n++; }
  ok(Fu.lies(gpx(trk('Nur drei', rampe.slice(0, 3))), 'x.gpx').pts.length === 3, 'drei Punkte genügen');
  // Aufstieg: Rauschen unter 3 m zählt nicht, echte Stufen schon
  A.strictEqual(Fu.aufstieg([100, 101, 100, 101, 100, 101, 100, 101]), 0); A.strictEqual(Fu.aufstieg([100, 100]), null); n += 2;
  const stufe = [].concat(Array(10).fill(100), Array(10).fill(150), Array(10).fill(200));
  ok(Math.abs(Fu.aufstieg(stufe) - 100) <= 8, 'Stufen: ' + Fu.aufstieg(stufe));
  // Länge: 1 Breitengrad = 111,2 km
  ok(Math.abs(Fu.laenge([{ lat: 47, lon: 11 }, { lat: 48, lon: 11 }]) / 1000 - 111.195) < 0.05, 'Länge eines Breitengrads');

  // --- Packen / Ausdünnen / Titel-Reihenfolge ---
  const roh = strecke(9000, 500, { noise: 3 }), pk = Fu.entpacke(JSON.parse(JSON.stringify(Fu.packe(roh))));
  ok(pk.length === 500 && roh.every((p, i) => Math.abs(p.lat - pk[i].lat) < 6e-6 && Math.abs(p.lon - pk[i].lon) < 6e-6 && Math.abs(p.ele - pk[i].ele) <= 0.5), 'packen und entpacken: höchstens 0,5 m Höhe, 0,6 m Lage Abweichung');
  ok(Fu.packe(roh).la.length === 500 && JSON.stringify(Fu.packe(roh)).length < JSON.stringify(roh).length / 3, 'gepackt deutlich kleiner');
  A.deepStrictEqual(Fu.entpacke(null), []); A.deepStrictEqual(Fu.entpacke({ la: [1], lo: [1, 2] }), []); n += 2;
  ok(Fu.packe(roh.map(p => ({ lat: p.lat, lon: p.lon, ele: null }))).e === undefined, 'ohne Höhen kein Höhenfeld'); A.strictEqual(Fu.entpacke(Fu.packe(roh.map(p => ({ lat: p.lat, lon: p.lon })))).length, 500); n++;
  const d3 = Fu.duenne(Array.from({ length: 1001 }, (_, i) => ({ lat: i, lon: 0 })), 400); ok(d3.length <= 401 && d3[0].lat === 0 && d3[d3.length - 1].lat === 1000, 'ausdünnen behält Anfang und Ende');
  ok(Fu.duenne([{ lat: 1, lon: 1 }], 400).length === 1, 'kurze Strecke bleibt');
  A.deepStrictEqual(['Tour 10', 'Tour 2', 'Tour 1'].sort(Fu.natuerlich), ['Tour 1', 'Tour 2', 'Tour 10']); n++;
  const bt = Fu.buchtour(Fu.lies(gpx(trk('Eins', rampe)), 'tour1.gpx'), 4, 'ordner/tour1.gpx');
  A.strictEqual(bt.meta.id, 't4'); A.strictEqual(bt.meta.ord, 4); A.strictEqual(bt.meta.f, 'tour1.gpx'); ok(bt.meta.bb[0] === 47.5 && bt.pts.length === 60 && bt.meta.n === 60, 'Buchtour'); n += 3;

  // --- Abgleich: Treffer, Fast-Treffer, Richtung, Teilstück, Abkürzung ---
  const BUCH = strecke(10000, 330, { noise: 0 });
  let r = folgt(BUCH, strecke(10000, 1500, { noise: 8 }));
  ok(r.folgt && r.buch > .95 && r.tour > .95 && r.wert > .9, 'gleiche Strecke, dichter und mit GPS-Rauschen: folgt (' + JSON.stringify(r) + ')');
  ok(folgt(BUCH, umk(strecke(10000, 1500, { noise: 8 }))).folgt, 'Gegenrichtung zählt');
  ok(folgt(umk(BUCH), strecke(10000, 900, { noise: 5 })).folgt, 'Buch rückwärts, Tour vorwärts zählt');
  // Querversatz: 70 m daneben folgt, 100 m daneben nicht (die Tour liegt dann nicht mehr auf der Buchstrecke: 80 m), 130 m auch nicht
  const GER = strecke(10000, 330, { amp: 0 });      // (fast) gerade, damit der Querversatz dem Abstand entspricht
  ok(folgt(GER, strecke(10000, 900, { amp: 0, dy: 70 })).folgt, '70 m Querversatz folgt');
  r = folgt(GER, strecke(10000, 900, { amp: 0, dy: 100 })); ok(r.buch > .95 && r.tour === 0 && !r.folgt, '100 m Querversatz: Buch ist abgedeckt (120 m), die Tour liegt aber nicht auf dem Buch (80 m): ' + JSON.stringify(r));
  ok(!folgt(GER, strecke(10000, 900, { amp: 0, dy: 130 })).folgt, '130 m Querversatz folgt nicht');
  // Anteil der Buchstrecke: die Tour geht nur den ersten Teil
  const T10 = strecke(10000, 1500, { noise: 5 });
  ok(folgt(BUCH, teil(T10, 0, .8)).folgt, '80 % der Buchstrecke genügen'); ok(!folgt(BUCH, teil(T10, 0, .6)).folgt, '60 % genügen nicht');
  ok(folgt(BUCH, teil(T10, .2, 1)).folgt && folgt(BUCH, teil(T10, .15, .9)).folgt, 'Abkürzung am Anfang oder Ende (80 %, 75 %): folgt');
  ok(!folgt(BUCH, teil(T10, 0, .3)).folgt, 'Teilstück (30 %): folgt nicht');
  // Abkürzung mitten in der Strecke: die Tour lässt 20 % aus (stark geschwungen) und geht stattdessen gerade
  const BUCH3 = strecke(10000, 330, { amp: .3 }), T3 = strecke(10000, 1500, { amp: .3, noise: 5 }), i40 = Math.round(.3 * 329), i60 = Math.round(.5 * 329);
  const gerade = Array.from({ length: 80 }, (_, i) => ({ lat: BUCH3[i40].lat + (BUCH3[i60].lat - BUCH3[i40].lat) * i / 79, lon: BUCH3[i40].lon + (BUCH3[i60].lon - BUCH3[i40].lon) * i / 79 }));
  r = folgt(BUCH3, [].concat(teil(T3, 0, .3), gerade, teil(T3, .5, 1))); ok(r.folgt && r.buch < .9 && r.buch >= .7, 'Abkürzung in der Mitte: folgt, Buch nicht ganz abgedeckt ' + JSON.stringify(r));
  ok(!folgt(BUCH3, [].concat(teil(T3, 0, .2), strecke(10000, 100, { amp: 0, dy: 4000 }).slice(10, 70), teil(T3, .6, 1))).folgt, 'große Auslassung (40 %): folgt nicht');
  // die Tour ist viel länger als die Buchstrecke: 50 % der Tour auf dem Buch genügen, 30 % nicht (Anteil der Tour)
  const Lbuch = strecke(4000, 200, { amp: 0.05 });
  const auf = (anteil) => { const mit = Fu.duenne(strecke(4000, 800, { amp: 0.05, noise: 3 }), 800), k = Math.round(mit.length * (1 - anteil) / anteil); return mit.concat(Array.from({ length: k }, (_, i) => ({ lat: LA0 + 0.3 + i * 5e-4, lon: LO0 + 0.3 }))); };
  ok(folgt(Lbuch, auf(.5)).folgt, 'Tour: 50 % auf dem Buch genügen'); ok(!folgt(Lbuch, auf(.3)).folgt, 'Tour: 30 % auf dem Buch genügen nicht');
  r = folgt(Lbuch, auf(.5)); ok(Math.abs(r.tour - .5) < .06 && r.buch > .95, 'Anteile gemessen: ' + JSON.stringify(r));
  // Entfernte Strecke: nichts
  ok(!folgt(BUCH, strecke(10000, 900, { dy: 5000 })).folgt && !folgt(BUCH, strecke(10000, 900, { dx: 20000 })).folgt, 'ganz woanders: folgt nicht');
  // Grenzen der Regel gegen die Werte des Vorbilds (0,7 · 120 m / 0,4 · 80 m)
  A.deepStrictEqual([Fu.R_BUCH, Fu.ANTEIL_BUCH, Fu.R_TOUR, Fu.ANTEIL_TOUR], [120, .7, 80, .4]); n++;
  // leere und kaputte Eingaben
  A.deepStrictEqual(Fu.vergleiche(null, prep(T10)), { buch: 0, tour: 0, folgt: false, wert: 0 }); A.deepStrictEqual(Fu.vergleiche(buchP(BUCH), null), { buch: 0, tour: 0, folgt: false, wert: 0 });
  ok(!Fu.vergleiche(buchP([]), prep(T10)).folgt && !Fu.vergleiche(buchP(BUCH), prep([])).folgt && !Fu.vergleiche(buchP(BUCH), prep(T10.slice(0, 5))).folgt, 'leere Strecke, weniger als 6 Tourpunkte: folgt nicht');
  ok(!Fu.vergleiche(buchP(BUCH.slice(0, 1)), prep(T10)).folgt, 'ein einzelner Buchpunkt: folgt nicht'); n += 2;
  // Ein Punkt weit weg vom Rest und sehr lange Strecken ohne Zwischenpunkte stören das Raster nicht
  ok(folgt(BUCH, T10.concat([{ lat: 10, lon: 10 }])).folgt, 'ein ferner Ausreißerpunkt am Ende ändert nichts Wesentliches');
  ok(folgt([{ lat: LA0, lon: LO0 }, { lat: LA0, lon: LO0 + 0.09 }, { lat: LA0, lon: LO0 + 0.18 }], Array.from({ length: 30 }, (_, i) => ({ lat: LA0, lon: LO0 + i * 0.0062 }))).folgt, 'lange gerade Strecke (12 km Abstand der Punkte) wird richtig gerastert');
  // Umrandung
  ok(Fu.nahe([47, 11, 47.1, 11.1], [47.11, 11.11, 47.2, 11.2]) && !Fu.nahe([47, 11, 47.1, 11.1], [47.13, 11.0, 47.2, 11.2]) && !Fu.nahe([47, 11, 47.1, 11.1], [47, 11.14, 47.1, 11.2]) && !Fu.nahe(null, [1, 1, 2, 2]), 'Vorfilter: 0,02° Breite, 0,03° Länge'); n++;

  // --- Bücher, Touren, Zwischenspeicher ---
  const mkBuch = (id, name, strecken) => ({ id, name, touren: strecken.map((s, k) => ({ id: 't' + k, ord: k, title: name + ' ' + k, km: Math.round(Fu.laenge(s)) / 1000, up: 100 + k, bb: Fu.umrandung(Fu.duenne(s, Fu.MAX_BUCH)), n: s.length })) });
  const speicher = { };
  const mkLauf = (buecher, touren, pts, extra) => {
    const zaehler = { punkte: 0, buch: 0, ys: 0 };
    return { zaehler, o: Object.assign({ buecher, touren, cache: speicher.c, ladePunkte: async id => { zaehler.punkte++; return pts[id] || []; },
      ladeBuch: async id => { zaehler.buch++; const b = buecher.find(x => x.id === id); return Object.fromEntries(b.touren.map((bt, k) => [bt.id, speicher.b[id][k]])); }, pause: async () => { zaehler.ys++; } }, extra || {}) };
  };
  const BA = [strecke(8000, 250, { dy: 0 }), strecke(6000, 200, { dx: 12000, dy: 3000 }), strecke(5000, 160, { dx: -30000 })];      // drei Buchtouren, die dritte weit weg
  const BB = [strecke(8000, 250, { dy: 40, amp: .12 })];      // ein zweites Buch mit fast derselben Strecke wie BA[0]
  speicher.b = { A: BA, B: BB };
  const buecher = [mkBuch('A', 'Buch A', BA), mkBuch('B', 'Buch B', BB)];
  const mkTour = (id, start, p, extra) => Object.assign({ id, name: id, start, dist: Fu.laenge(p), bbox: Fu.umrandung(p), status: 'done', hidden: false }, extra);
  const pts = {};
  const tA0 = strecke(8000, 900, { noise: 6 }), tA0b = strecke(8000, 700, { noise: 6 }), tA1 = umk(strecke(6000, 700, { dx: 12000, dy: 3000, noise: 6 }));
  pts.t1 = tA0; pts.t2 = tA0b; pts.t3 = tA1; pts.t4 = strecke(3000, 200, { dx: 100000 });      // t4 weit weg von allem
  pts.t5 = tA0; pts.t6 = tA0;                            // t5 versteckt, t6 geplant
  const touren = [mkTour('t1', day(2025, 6, 1), tA0), mkTour('t2', day(2026, 3, 1), tA0b), mkTour('t3', day(2024, 5, 5), tA1), mkTour('t4', day(2026, 1, 1), pts.t4),
    mkTour('t5', day(2026, 8, 1), tA0, { hidden: true }), mkTour('t6', day(2026, 9, 1), tA0, { status: 'planned' }), mkTour('t7', day(2026, 9, 2), tA0, { bbox: null })];      // t7 ohne Umrandung
  ok(!Fu.zaehlt(touren[4]) && !Fu.zaehlt(touren[5]) && !Fu.zaehlt(touren[6]) && Fu.zaehlt(touren[0]), 'versteckt, geplant und ohne Umrandung zählen nicht');
  let L = mkLauf(buecher, touren, pts); let e = await Fu.rechne(L.o); speicher.c = e.cache;
  const sA = e.stand.buecher.A, sB = e.stand.buecher.B;
  A.deepStrictEqual(sA.touren.t0, ['t2', 't1']); n++;                                  // zwei Touren folgen Buchtour 0: die jüngste zuerst
  A.deepStrictEqual(sA.touren.t1, ['t3']); A.deepStrictEqual(sA.touren.t2, []); n += 2;   // Gegenrichtung zählt; weit entfernt: offen
  A.deepStrictEqual([sA.fertig, sA.gesamt, sB.fertig, sB.gesamt], [2, 3, 1, 1]); n++;   // dieselbe Tour zählt in zwei Büchern (Buch B ist 40 m daneben)
  A.deepStrictEqual(sB.touren.t0, ['t2', 't1']); n++;
  A.deepStrictEqual([e.stand.fertig, e.stand.gesamt, e.stand.fehlendePaare], [3, 4, 0]); n++;
  ok(e.berechnet > 0 && e.berechnet <= 12 && L.zaehler.punkte === 3, 'nur nahe Touren werden geladen und verglichen: ' + e.berechnet + ' Vergleiche, ' + L.zaehler.punkte + ' Touren geladen (t4, t5, t6, t7 nicht)');
  ok(!e.abgebrochen && e.cache.v === Fu.VERSION, 'Zwischenspeicher mit Version');
  // zweiter Lauf: nichts mehr zu tun, keine Punkte geladen
  const c1 = JSON.stringify(speicher.c); L = mkLauf(buecher, touren, pts, { cache: JSON.parse(c1) }); e = await Fu.rechne(L.o);
  A.deepStrictEqual([e.berechnet, e.geladen, L.zaehler.punkte, L.zaehler.buch], [0, 0, 0, 0]); A.strictEqual(e.stand.fertig, 3); n += 2;
  A.strictEqual(JSON.stringify(e.cache), c1); n++;
  // Stand allein aus dem Zwischenspeicher, ohne Rechnen
  A.deepStrictEqual(Fu.stand(buecher, touren, JSON.parse(c1)).buecher.A.touren.t0, ['t2', 't1']); A.strictEqual(Fu.stand(buecher, touren, JSON.parse(c1)).fehlendePaare, 0); n += 2;
  ok(Fu.stand(buecher, touren, null).fehlendePaare > 0 && Fu.stand(buecher, touren, { v: 0, t: {} }).fehlendePaare > 0 && Fu.stand([], [], null).gesamt === 0, 'ohne oder mit alter Version: alles offen');
  // neue Tour: nur sie wird geladen; geänderte Strecke (andere Kennung): wird neu verglichen; neues Buch: nur dessen Vergleiche
  pts.t8 = strecke(6000, 600, { dx: 12000, dy: 3000, noise: 4 }); const t8 = mkTour('t8', day(2026, 10, 1), pts.t8), t8s = touren.concat([t8]);
  L = mkLauf(buecher, t8s, pts, { cache: JSON.parse(c1) }); e = await Fu.rechne(L.o);
  A.deepStrictEqual([L.zaehler.punkte, e.geladen], [1, 1]); A.deepStrictEqual(e.stand.buecher.A.touren.t1, ['t8', 't3']); n += 2;
  const cg = JSON.stringify(e.cache), geaendert = t8s.map(t => t.id === 't1' ? Object.assign({}, t, { dist: t.dist + 800 }) : t);
  L = mkLauf(buecher, geaendert, pts, { cache: JSON.parse(cg) }); e = await Fu.rechne(L.o); A.deepStrictEqual([L.zaehler.punkte, e.berechnet > 0], [1, true]); n++;
  const BC = [strecke(8000, 200, { dy: 0, amp: .12 }), strecke(3000, 100, { dx: 50000 })]; speicher.b.C = BC; const buecher3 = buecher.concat([mkBuch('C', 'Buch C', BC)]);
  L = mkLauf(buecher3, t8s, pts, { cache: JSON.parse(cg) }); e = await Fu.rechne(L.o);
  A.deepStrictEqual(e.stand.buecher.C.touren.t0.slice().sort(), ['t1', 't2'].sort()); ok(e.berechnet <= 4 && L.zaehler.buch === 1, 'neues Buch: nur dessen Vergleiche (' + e.berechnet + '), nur sein Buch geladen (' + L.zaehler.buch + ')'); n++;
  // Bücher und Touren verschwinden: aufräumen
  L = mkLauf([buecher[0]], touren.slice(0, 2), pts, { cache: JSON.parse(JSON.stringify(e.cache)) }); e = await Fu.rechne(L.o);
  ok(Object.keys(e.cache.t).every(k => ['t1', 't2'].includes(k)) && Object.values(e.cache.t).every(x => Object.keys(x.b).every(k => k === 'A')), 'Einträge gelöschter Touren und Bücher werden entfernt');
  // Abbrechen und Blöcke
  L = mkLauf(buecher, touren, pts, { cache: null, ms: -1, abbrechen: () => L.zaehler.ys >= 2 }); e = await Fu.rechne(L.o);
  ok(e.abgebrochen && L.zaehler.ys >= 2, 'Abbruch nach zwei Blöcken');
  L = mkLauf(buecher, touren, pts, { cache: e.cache, ms: -1 }); e = await Fu.rechne(L.o); ok(!e.abgebrochen && e.stand.fertig === 3 && e.stand.fehlendePaare === 0, 'nach dem Abbruch genügt ein weiterer Lauf: nichts geht verloren');
  let fort = [], teile = 0; L = mkLauf(buecher, touren, pts, { cache: null, ms: -1, fortschritt: a => fort.push(a), teil: () => teile++ }); await Fu.rechne(L.o);
  ok(fort.length > 1 && fort.every((x, i) => i === 0 || x >= fort[i - 1]) && fort[fort.length - 1] === 1 && L.zaehler.ys > 0, 'Fortschritt steigt bis 1, die Pause wird genutzt');
  // Fehler beim Laden einer Tour: sie gilt als nicht folgend, der Rest läuft weiter
  L = mkLauf(buecher, touren, pts, { cache: null }); L.o.ladePunkte = async id => { if (id === 't1') throw new Error('weg'); return pts[id]; }; e = await Fu.rechne(L.o);
  A.deepStrictEqual(e.stand.buecher.A.touren.t0, ['t2']); n++;
  // leere Eingaben
  e = await Fu.rechne({ buecher: [], touren: [], ladePunkte: async () => [], ladeBuch: async () => ({}) }); A.deepStrictEqual([e.berechnet, e.stand.gesamt, e.stand.fertig], [0, 0, 0]); n++;
  e = await Fu.rechne({ buecher, touren: [], ladePunkte: async () => [], ladeBuch: async () => ({}) }); A.deepStrictEqual([e.berechnet, e.stand.gesamt, e.stand.fertig], [0, 4, 0]); n++;
  e = await Fu.rechne({ buecher: [{ id: 'X', name: 'leer', touren: [] }], touren, ladePunkte: async () => [], ladeBuch: async () => ({}) }); A.deepStrictEqual([e.stand.gesamt, Fu.prozent(0, 0)], [0, 0]); n++;
  e = await Fu.rechne({ buecher, touren, ladePunkte: async () => [], ladeBuch: async () => null }); A.strictEqual(e.stand.fertig, 0); n++;      // fehlende Daten: nichts gewandert, kein Absturz
  A.strictEqual(Fu.sig(touren[0]), Fu.sig(Object.assign({}, touren[0]))); ok(Fu.sig(touren[0]) !== Fu.sig(Object.assign({}, touren[0], { dist: touren[0].dist + 5 })) && Fu.sig(touren[0]) !== Fu.sig(Object.assign({}, touren[0], { start: 1 })), 'Kennung ändert sich mit Strecke und Beginn'); n++;

  // --- Eine Tour gegen alle Bücher (Tourseite, Namensvorschlag) ---
  const lb = async id => Object.fromEntries(buecher.find(x => x.id === id).touren.map((b, k) => [b.id, speicher.b[id][k]]));
  let ft = await Fu.fuerTour(touren[0], pts.t1, buecher, lb); A.deepStrictEqual(ft.map(x => [x.buchId, x.id]).sort(), [['A', 't0'], ['B', 't0']]); ok(ft[0].wert >= ft[1].wert && ft[0].title && ft[0].buch, 'Treffer mit Titel und Buch, der beste zuerst'); n++;
  A.deepStrictEqual(await Fu.fuerTour(touren[3], pts.t4, buecher, lb), []); A.deepStrictEqual(await Fu.fuerTour(null, pts.t1, buecher, lb), []); A.deepStrictEqual(await Fu.fuerTour(touren[0], [], buecher, lb), []); A.deepStrictEqual(await Fu.fuerTour(touren[5], pts.t1, buecher, lb), []); n += 4;
  ok((await Fu.fuerTour(touren[0], pts.t1, buecher, lb, 1)).length === 1, 'höchstens so viele Treffer wie verlangt');
  let geladen = 0; await Fu.fuerTour(touren[3], pts.t4, buecher, async id => { geladen++; return lb(id); }); A.strictEqual(geladen, 0); n++;      // weit weg: kein Buch wird geladen

  // --- Anzeige: Filter, Suche, Reihenfolge ---
  const st = Fu.stand(buecher, touren, speicher.c), ans = (sel) => Fu.ansicht(buecher, st, sel);
  let v = ans(); A.deepStrictEqual(v.map(x => [x.buch.id, x.touren.length, x.fertig, x.gesamt]), [['A', 3, 2, 3], ['B', 1, 1, 1]]); n++;
  v = ans({ filter: 'offen' }); A.deepStrictEqual(v.map(x => [x.buch.id, x.touren.map(t => t.id)]), [['A', ['t2']]]); n++;        // Buch B hat nichts Offenes: entfällt; die Zahlen bleiben die des ganzen Buchs
  A.deepStrictEqual([v[0].fertig, v[0].gesamt], [2, 3]); n++;
  v = ans({ filter: 'gewandert' }); A.deepStrictEqual(v.map(x => [x.buch.id, x.touren.map(t => t.id)]), [['A', ['t0', 't1']], ['B', ['t0']]]); n++;
  v = ans({ suche: 'buch b' }); A.deepStrictEqual(v.map(x => x.buch.id), ['B']); n++;                                                  // Buchname trifft
  v = ans({ suche: 'a 2' }); A.deepStrictEqual(v.map(x => [x.buch.id, x.touren.map(t => t.id)]), [['A', ['t2']]]); n++;                // Titel trifft
  v = ans({ suche: 'BUCH A', filter: 'offen' }); A.deepStrictEqual(v[0].touren.map(t => t.id), ['t2']); n++;
  A.deepStrictEqual(ans({ suche: 'gibtesnicht' }), []); A.deepStrictEqual(Fu.ansicht([], null, {}), []); n += 2;
  const lg = Fu.ansicht(buecher, st, { sort: 'laenge' })[0].touren.map(t => t.id); A.deepStrictEqual(lg, ['t2', 't1', 't0']); n++;           // 5 km, 6 km, 8 km
  A.deepStrictEqual(Fu.ansicht(buecher, st, { sort: 'buch' })[0].touren.map(t => t.id), ['t0', 't1', 't2']); n++;
  A.deepStrictEqual(Fu.ansicht([{ id: 'Z', name: 'Leer', touren: [] }], null, {}).map(x => [x.gesamt, x.fertig]), [[0, 0]]); n++;      // leeres Buch ohne Stand bleibt sichtbar
  A.deepStrictEqual([Fu.prozent(12, 60), Fu.prozent(1, 3), Fu.prozent(2, 3), Fu.prozent(3, 3), Fu.prozent(0, 5)], [20, 33, 67, 100, 0]); n++;

  // --- Leistung: 800 Touren × 300 Buchtouren (6 Bücher à 50); gestreut über vier Regionen und – ungünstigster Fall – alle im selben Gebiet (alle Umrandungen überlappen) ---
  const leistung = async (REG, sp, name, grenze) => {
    const buchGross = [], ptsGross = {}, bp = {};
    for (let b = 0; b < 6; b++) {
      const reg = REG[b % REG.length], ss = [];
      for (let k = 0; k < 50; k++) { const s = strecke(5000 + frnd() * 9000, 300 + Math.floor(frnd() * 100), { amp: .06 + frnd() * .1, ph: frnd() * 6 }); const dla = reg[0] - LA0 + (frnd() - .5) * sp[0], dlo = reg[1] - LO0 + (frnd() - .5) * sp[1]; ss.push(s.map(p => ({ lat: p.lat + dla, lon: p.lon + dlo, ele: p.ele }))); }
      bp['G' + b] = ss; buchGross.push(mkBuch('G' + b, 'Buch ' + b, ss));
    }
    const tg = [];
    for (let i = 0; i < 800; i++) {
      let p;
      if (i % 4 === 0) { const j = i / 4, b = j % 6, k = Math.floor(j / 6) % 50, s = bp['G' + b][k]; p = Fu.duenne(s, 2500).map(q => ({ lat: q.lat + (frnd() - .5) * 2e-4, lon: q.lon + (frnd() - .5) * 3e-4, ele: q.ele })); if (i % 8 === 0) p = umk(p); while (p.length < 1800) p = p.concat(p.slice(-50)); }
      else { const reg = REG[i % REG.length], s = strecke(4000 + frnd() * 12000, 1500 + Math.floor(frnd() * 1500), { amp: .05 + frnd() * .1, ph: frnd() * 6 }); const dla = reg[0] - LA0 + (frnd() - .5) * sp[0], dlo = reg[1] - LO0 + (frnd() - .5) * sp[1]; p = s.map(q => ({ lat: q.lat + dla, lon: q.lon + dlo, ele: q.ele })); }
      ptsGross['g' + i] = p; tg.push(mkTour('g' + i, day(2020, 0, 1) + i * 86400000 * 2, p));
    }
    let yields = 0; const z0 = cpu();
    const gross = await Fu.rechne({ buecher: buchGross, touren: tg, cache: null, ladePunkte: async id => ptsGross[id], ladeBuch: async id => Object.fromEntries(bp[id].map((s, k) => ['t' + k, s])), pause: async () => { yields++; } });
    const ms = cpu() - z0;
    ok(gross.stand.fertig >= 150 && gross.stand.fertig <= 300 && gross.stand.fehlendePaare === 0, name + ': ' + gross.stand.fertig + ' von ' + gross.stand.gesamt + ' gewandert');
    ok(ms < grenze, name + ': 800 Touren × 300 Buchtouren in ' + ms + ' ms (' + gross.berechnet + ' Vergleiche, ' + gross.geladen + ' Touren geladen, ' + yields + ' Pausen)');
    const kb = Math.round(JSON.stringify(gross.cache).length / 1024), z2 = cpu();
    const g2 = await Fu.rechne({ buecher: buchGross, touren: tg, cache: JSON.parse(JSON.stringify(gross.cache)), ladePunkte: async () => { throw new Error('darf nicht laden'); }, ladeBuch: async () => { throw new Error('darf nicht laden'); } });
    ok(g2.berechnet === 0 && cpu() - z2 < 3000 && g2.stand.fertig === gross.stand.fertig, name + ': zweiter Lauf nur aus dem Zwischenspeicher: ' + (cpu() - z2) + ' ms; Zwischenspeicher ' + kb + ' KB');
    if (process.env.FUEHRER_MESSUNG) console.log('MESSUNG ' + name + ': ' + ms + ' ms, ' + gross.berechnet + ' Vergleiche, ' + gross.geladen + ' Touren geladen, ' + yields + ' Pausen, Zwischenspeicher ' + kb + ' KB, zweiter Lauf ' + (cpu() - z2) + ' ms, gewandert ' + gross.stand.fertig + '/' + gross.stand.gesamt);
  };
  await leistung([[28.0, -15.6], [47.5, 11.2], [50.1, 8.4], [43.2, 6.3]], [0.3, 0.4], 'gestreut', 20000);
  await leistung([[47.5, 11.2]], [0.08, 0.1], 'ein Gebiet (ungünstigster Fall)', 30000);
})().then(() => Promise.all([global.__sg, global.__st])).then(() => { console.log('OK (' + n + ' Prüfungen)'); }, e => { console.error(e); process.exit(1); });

/* ---------- Doppelt-Prüfung vor dem Anlegen (2.24.1): Kennung, Abdruck, Zeit, Versatz, Form; Steine gelöschter Touren ---------- */
(() => {
  const I = require(W + 'calc-importdup.js'), MIN = 60000, T0 = day(2026, 8, 14, 9);
  const t = (id, start, dist, durMin, x) => Object.assign({ id, start, end: start + durMin * MIN, dur: durMin * 60, dist, status: 'done', timed: true, created: 1000, name: id, bbox: [47, 11, 47.1, 11.1] }, x);
  const c = (o) => Object.assign({ kennungen: [], abdruck: [], zeit: true, start: T0, dist: 10000, dur: 3600, planned: false, bbox: [47, 11, 47.1, 11.1] }, o);
  const pts = (n, f, t0) => Array.from({ length: n }, (_, i) => ({ lat: 47 + i * 0.0006 * (f || 1), lon: 11.2 + i * 0.0001, ele: 800, t: t0 == null ? null : t0 + i * 30000 }));

  // Abdruck: gleiche Punkte = gleicher Abdruck; andere Zahl, anderer Verlauf oder andere Startzeit = anderer
  const a1 = I.abdruck(pts(60, 1, T0));
  ok(/^spur:[0-9a-f]{14}$/.test(a1), 'Form des Abdrucks');
  ok(a1 === I.abdruck(pts(60, 1, T0)), 'derselbe Verlauf: derselber Abdruck');
  ok(a1 !== I.abdruck(pts(61, 1, T0)) && a1 !== I.abdruck(pts(60, 1.01, T0)) && a1 !== I.abdruck(pts(60, 1, T0 + 1000)) && a1 !== I.abdruck(pts(60, 1, null)), 'andere Punkte, Verlauf oder Zeit: anderer Abdruck');
  ok(I.abdruck([]) === '' && I.abdruck([{ lat: 1, lon: 1 }]) === '', 'zu wenige Punkte');
  ok(I.abdruck(pts(60, 1, T0)) === I.abdruck(pts(60, 1, T0).map(p => Object.assign({}, p, { ele: 5 }))), 'Höhe zählt nicht');

  // Kennungen einer Tour: srcId, alias, Komoot- und Meine-Touren-Nummer
  ok(JSON.stringify(I.kennungen({ srcId: 'komoot:1', alias: ['zepp:2', 'komoot:1'], komootId: '7', mtId: '9' })) === JSON.stringify(['komoot:1', 'zepp:2', 'komoot:7', 'mt:9']), 'kennungen');
  ok(I.kennungen(null).length === 0 && I.kennungen({}).length === 0, 'keine Kennungen');

  // vorhanden: Kennung (auch alias, Komoot-/MT-Nummer), Abdruck
  const bestand = [t('k', T0 + 7 * 86400000, 5000, 60, { srcId: 'komoot:11', alias: ['zepp:22'], mtId: '33', abdruck: ['spur:aaaaaaaaaaaaaa'] })];
  for (const [k, g] of [['komoot:11', 'kennung'], ['zepp:22', 'kennung'], ['mt:33', 'kennung']]) { const v = I.vorhanden(c({ kennungen: [k] }), bestand); ok(v && v.tour.id === 'k' && v.grund === g, 'Kennung ' + k); }
  ok(!I.vorhanden(c({ kennungen: ['komoot:12'] }), bestand), 'andere Kennung');
  { const v = I.vorhanden(c({ abdruck: ['spur:aaaaaaaaaaaaaa'] }), bestand); ok(v && v.grund === 'abdruck', 'gleicher Abdruck'); }
  ok(!I.vorhanden(c({ abdruck: ['spur:bbbbbbbbbbbbbb'] }), bestand), 'anderer Abdruck');
  ok(!I.vorhanden(c({}), []) && !I.vorhanden(c({}), null), 'nichts vorhanden');
  // nur: bewusst = nur Kennung, force = Kennung und Abdruck
  ok(!I.vorhanden(c({ abdruck: ['spur:aaaaaaaaaaaaaa'] }), bestand, { nur: ['kennung'] }) && I.vorhanden(c({ abdruck: ['spur:aaaaaaaaaaaaaa'] }), bestand, { nur: ['kennung', 'abdruck'] }), 'nur');

  // Zeit: Start ± 5 Minuten und Länge ± 10 % (mindestens 300 m); vorher 90 s und 3 %
  const z = [t('z', T0, 10000, 60)];
  const zg = o => { const v = I.vorhanden(c(o), z); return v ? v.grund : null; };
  ok(zg({ start: T0 + 4 * MIN, dist: 10900 }) === 'zeit', '4 min, + 9 %');
  ok(zg({ start: T0 + 5 * MIN, dist: 10000 }) === 'zeit', 'genau 5 min');
  ok(zg({ start: T0 + 5 * MIN + 1000, dist: 10000, dur: 1800 }) === null, 'über 5 min (andere Dauer: kein Versatz)');
  ok(zg({ start: T0, dist: 11200 }) === null, '12 % daneben');
  ok(zg({ start: T0 + 2 * MIN, dist: 10500 }) === 'zeit', 'früher: 90 s und 3 % reichten nicht (2 min, 5 %)');
  ok(zg({ start: T0 - 4 * MIN, dist: 9100 }) === 'zeit', 'auch früher gestartet');
  // gleiche Startzeit und Länge, aber ein anderer Ort (über 5 km): nicht dieselbe Tour
  ok(zg({ start: T0, dist: 10000, lat: 47.0, lon: 11.0 }) === 'zeit' && zg({ start: T0, dist: 10000, lat: 47.03, lon: 11.0 }) === 'zeit', 'gleicher Ort (ohne Ort in der Tour oder 3 km)');
  { const zo = [t('zo', T0, 10000, 60, { lat: 47.0, lon: 11.0 })], g = o => { const v = I.vorhanden(c(o), zo); return v ? v.grund : null; };
    ok(g({ lat: 47.01, lon: 11.01 }) === 'zeit' && g({ lat: 47.1, lon: 11.0 }) === null && g({ lat: 47.0, lon: 11.1 }) === null && g({ lat: 47.1, lon: 11.0, start: T0 + 120 * MIN, dist: 10050, dur: 3600 }) === null, 'Ort: 1,4 km ja, 11 km nein, auch beim Versatz');
    ok(I.geloescht(c({ lat: 47.1, lon: 11.0 }), [I.stein(zo[0])]) === null && I.geloescht(c({ lat: 47.001, lon: 11.0 }), [I.stein(zo[0])]) !== null, 'Stein: Ort zählt auch'); }
  // Versatz: Länge 1 %, Dauer 60 s, Start bis 3 h daneben (Zeitzone einer Quelle)
  ok(zg({ start: T0 + 120 * MIN, dist: 10050, dur: 3600 + 30 }) === 'versatz', '2 h versetzt, gleiche Länge und Dauer');
  ok(zg({ start: T0 + 120 * MIN, dist: 10300, dur: 3600 }) === null && zg({ start: T0 + 120 * MIN, dist: 10000, dur: 3700 }) === null && zg({ start: T0 + 181 * MIN, dist: 10000, dur: 3600 }) === null, 'Versatz: Länge, Dauer, über 3 h');
  // was nicht zählt: Kandidat mit Zeit gegen geplante oder zeitlose Touren; Kandidat ohne Zeit gegen Touren mit Zeit
  for (const x of [{ status: 'planned' }, { timed: false }]) ok(!I.vorhanden(c({}), [t('q', T0, 10000, 60, x)]), 'zeitlose zählt nicht für Zeit: ' + JSON.stringify(x));
  ok(!I.vorhanden(c({ zeit: false, start: null }), z), 'Kandidat ohne Zeit gegen Tour mit Zeit');
  ok(I.vorhanden(c({}), [t('h', T0, 10000, 60, { hidden: true })]).grund === 'zeit', 'ausgeblendete Tour ist trotzdem vorhanden');

  // Form (ohne Zeit): gleiche Umgrenzung (± 100 m) und Länge (± 2 %), nur gleiche Art (geplant ↔ geplant)
  const pl = [t('p', 0, 8000, 0, { status: 'planned', timed: false, start: T0 })];
  const pg = o => { const v = I.vorhanden(c(Object.assign({ zeit: false, start: null, planned: true, dist: 8000 }, o)), pl); return v ? v.grund : null; };
  ok(pg({}) === 'form', 'geplant gegen geplant: gleiche Form');
  ok(pg({ dist: 8150 }) === 'form' && pg({ dist: 8300 }) === null, 'Länge ± 2 %');
  ok(pg({ bbox: [47.0005, 11, 47.1, 11.1] }) === 'form' && pg({ bbox: [47.003, 11, 47.1, 11.1] }) === null, 'Umgrenzung ± 100 m');
  ok(pg({ planned: false }) === null, 'gemacht ohne Zeit gegen geplant: keine Form');
  ok(!I.vorhanden(c({ zeit: false, start: null, planned: true, dist: 8000, bbox: null }), pl), 'ohne Umgrenzung kein Urteil');

  // Rangfolge: die Kennung gewinnt vor dem Abdruck, der vor der Zeit
  { const l = [t('1', T0, 10000, 60), t('2', T0 + 86400000, 10000, 60, { abdruck: ['spur:x'] }), t('3', T0 + 2 * 86400000, 10000, 60, { srcId: 'strava:1' })];
    const v = I.vorhanden(c({ kennungen: ['strava:1'], abdruck: ['spur:x'] }), l); ok(v.tour.id === '3' && v.grund === 'kennung', 'Kennung vor Abdruck vor Zeit');
    ok(I.vorhanden(c({ abdruck: ['spur:x'] }), l).tour.id === '2', 'Abdruck vor Zeit'); }

  // kandidat: aus Aufrufer-Angaben, Kennzahlen und Punkten
  { const p = pts(40, 1, T0), k = I.kandidat({ srcId: 'komoot:5', status: 'done', kennungen: ['mt:6'] }, { start: T0, dist: 9000, dur: 1200 }, [1, 2, 3, 4], p);
    ok(k.kennungen.join() === 'komoot:5,mt:6' && k.abdruck[0] === I.abdruck(p) && k.zeit && k.dist === 9000 && !k.planned, 'kandidat');
    const q = I.kandidat({ status: 'planned' }, { start: T0, dist: 9000 }, [1, 2, 3, 4], p); ok(!q.zeit && q.planned, 'geplant hat keine Zeit');
    ok(q.abdruck[0] === 'plan:' + I.abdruck(p) && q.abdruck[0] !== k.abdruck[0], 'geplant und gemacht: verschiedene Abdrücke derselben Strecke');
    ok(!I.kandidat({}, { start: null, dist: 1 }, null, p).zeit, 'ohne Startzeit keine Zeit'); }

  // Steine: Kennung, Abdruck, Zeit, Form – wie bei vorhanden; neueste zuletzt, höchstens MAX_STEINE; Freigeben
  const gel = t('g', T0, 10000, 60, { srcId: 'komoot:77', alias: ['zepp:88'], name: 'Gelöscht', abdruck: ['spur:g'] });
  const s1 = I.stein(gel, 5000);
  ok(s1.n === 'Gelöscht' && s1.am === 5000 && s1.z === true && s1.s === T0 && s1.k.join() === 'komoot:77,zepp:88' && s1.a[0] === 'spur:g' && !s1.p, 'Stein');
  const steine = I.ergaenze([], s1);
  ok(I.geloescht(c({ kennungen: ['zepp:88'] }), steine) === steine[0], 'Stein: Kennung (alias)');
  ok(I.geloescht(c({ abdruck: ['spur:g'] }), steine) === steine[0], 'Stein: Abdruck');
  ok(I.geloescht(c({ start: T0 + 3 * MIN, dist: 10300 }), steine) === steine[0], 'Stein: Zeit und Länge');
  ok(I.geloescht(c({ start: T0 + 90 * MIN, dist: 10300 }), steine) === null && I.geloescht(c({ kennungen: ['komoot:78'], start: T0 + 86400000 }), steine) === null, 'Stein: anderes trifft nicht');
  { const ge2 = I.stein(t('gp', 0, 8000, 0, { status: 'planned', timed: false, start: T0, srcId: 'komoot:90' }), 1);
    ok(ge2.p && !ge2.z && ge2.s === 0 && ge2.dt === T0, 'Stein einer geplanten Tour');
    const st2 = [ge2];
    ok(I.geloescht(c({ kennungen: ['komoot:90'], zeit: false, start: null, planned: true }), st2) === ge2, 'geplante Tour: Kennung');
    ok(I.geloescht(c({ zeit: false, start: null, planned: true, dist: 8000 }), st2) === ge2, 'geplante Tour: Form');
    ok(I.geloescht(c({ zeit: false, start: null, planned: false, dist: 8000 }), st2) === null, 'geplanter Stein trifft keine gemachte Tour'); }
  { let l = []; for (let i = 0; i < I.MAX_STEINE + 20; i++) l = I.ergaenze(l, I.stein(t('x' + i, T0, 1, 1, { name: 'n' + i }), i));
    ok(l.length === I.MAX_STEINE && l[l.length - 1].n === 'n' + (I.MAX_STEINE + 19) && l[0].am === 20, 'höchstens ' + I.MAX_STEINE + ', die ältesten fallen weg');
    const l2 = I.ergaenze(l, l[l.length - 1]); ok(l2.length === l.length, 'derselbe Stein wird ersetzt, nicht doppelt');
    ok(I.freigeben(steine, [s1]).length === 0 && I.freigeben(steine, []).length === 1 && I.freigeben(steine, [I.stein(gel, 6000)]).length === 1, 'freigeben'); }

  // Texte und Liste der Übersprungenen
  ok(I.textVorhanden(3) === '3 übersprungen, schon vorhanden' && I.textGeloescht(2) === '2 früher gelöscht, nicht wieder importiert', 'Texte');
  { const e = (art, n, s) => I.logEintrag(art, n, s, 1000, 'id', 'mit', 'zeit', 'file', 1);
    const l = I.logMit([e('vorhanden', 'alt', 1), e('vorhanden', 'doppelt', 2)], [e('vorhanden', 'neu1', 3), e('vorhanden', 'neu2', 4), e('vorhanden', 'doppelt', 2)], 100);
    ok(l.map(x => x.n).join() === 'doppelt,neu2,neu1,alt', 'neueste zuerst, gleicher Eintrag ersetzt: ' + l.map(x => x.n));
    ok(I.logMit([], Array.from({ length: 150 }, (_, i) => e('vorhanden', 'n' + i, i)), 100).length === 100, 'höchstens 100');
    ok(I.logEintrag('geloescht', null, null, null).n === '' && I.logEintrag('geloescht', 'x').art === 'geloescht', 'Eintrag ohne Angaben'); }

  // zusammen(): die Abdrücke beider Touren bleiben (ein späterer Import erkennt beide Dateien wieder)
  { const D = require(W + 'calc-doppelt.js'), AB = require(W + 'calc-abgleich.js');
    const m = D.zusammen(t('a', T0, 1, 1, { abdruck: ['spur:1'] }), t('b', T0, 1, 1, { abdruck: ['spur:2', 'spur:1'] }), {});
    ok(m.abdruck.join() === 'spur:1,spur:2', 'Abdrücke werden vereinigt'); void AB; }

  // 2.24.3: geplante Touren in den Doppelt-Gruppen (Form, ohne Zeit) – nur untereinander, nie mit gemachten Touren
  { const D = require(W + 'calc-doppelt.js');
    const pl = (id, dist, bb, extra) => Object.assign({ id, name: 'Plan ' + id, status: 'planned', timed: false, start: T0 + 5000, dist, bbox: bb, created: 1 }, extra || {});
    const bb = [47.0, 11.0, 47.03, 11.02];
    const a = pl('p1', 4000, bb), b = pl('p2', 4040, bb.map(x => x + 0.0004), { created: 2 });
    const gs = D.gruppen([a, b], {});
    ok(gs.length === 1 && gs[0].members.length === 2 && gs[0].grund === 'form' && gs[0].keep.id === 'p1' && gs[0].drops[0].id === 'p2', 'zwei gleiche geplante Touren = eine Gruppe (Form)');
    ok(D.stand(gs).text === '1\u00a0mögliche doppelte Tour', 'zählt als eine mögliche doppelte Tour');
    ok(D.gruppen([a, pl('p3', 4000, bb.map(x => x + 0.01))], {}).length === 0, 'andere Umgrenzung (über 100 m): keine Gruppe');
    ok(D.gruppen([a, pl('p4', 4400, bb)], {}).length === 0, 'andere Länge (über 2 %): keine Gruppe');
    ok(D.gruppen([a, pl('p5', 4000, bb, { hidden: true })], {}).length === 0, 'ausgeblendete geplante Tour zählt nicht');
    ok(D.gruppen([a, pl('p6', 4000, bb, { status: 'done', timed: true, start: T0 })], {}).length === 0, 'geplant und gemacht sind zwei Touren');
    ok(D.gruppen([a, pl('p7', 4000, bb, { start: T0 + 99999 })], {}).length === 1, 'die (zufällige) Anlegezeit spielt keine Rolle');
    const c3 = D.gruppen([a, b, pl('p8', 4000, bb, { created: 3 })], {});
    ok(c3.length === 1 && c3[0].members.length === 3 && c3[0].drops.length === 2, 'dreimal: eine Gruppe mit drei Einträgen');
    ok(D.gruppen([a, b], { ignore: [D.key('p1', 'p2')] }).length === 0, '„Keine Doppelten“ gilt auch für geplante Touren');
    const mit = pl('p9', 4000, bb, { note: 'Notiz', created: 9 });
    ok(D.gruppen([a, mit], {})[0].keep.id === 'p9', 'mehr Angaben = bleibt');
    ok(D.gruppen([a, b, pl('x1', 5000, bb, { status: 'done', timed: true, start: T0 })], {}).length === 1 && D.grund(a, b) === 'form' && D.grund(a, a) === null, 'grund()'); }
  // 2.25.0: Ordner für geplante Touren (calc-ordner.js)
  { const O = require(W + 'calc-ordner.js'), D = require(W + 'calc-doppelt.js');
    ok(O.alle(['Zebra', 'alpen', ' Alpen  ', 'Ärger'], [{ folder: 'Harz' }, { folder: 'ZEBRA' }, {}]).join() === 'alpen,Ärger,Harz,Zebra', 'alphabetisch, Doppelte (Groß/Klein, Leerzeichen) zusammen: ' + O.alle(['Zebra', 'alpen', ' Alpen  ', 'Ärger'], [{ folder: 'Harz' }]));
    ok(O.alle(null, [{ folder: 'Nur an Tour' }]).join() === 'Nur an Tour' && O.alle(undefined, []).length === 0, 'Ordner nur an der Tour (Sicherung ohne Liste) bleibt sichtbar');
    ok(O.pruefeOrdner('  Alpen  Touren ', []).name === 'Alpen Touren', 'Name bereinigt');
    ok(/leer/.test(O.pruefeOrdner('   ', []).fehler), 'leer abgelehnt');
    ok(/zu lang/.test(O.pruefeOrdner('x'.repeat(61), []).fehler) && O.pruefeOrdner('x'.repeat(60), []).name, 'Länge 60');
    ok(/gibt es schon/.test(O.pruefeOrdner('alpen', ['Alpen']).fehler), 'Duplikat ohne Rücksicht auf Schreibweise');
    ok(O.pruefeOrdner('ALPEN', ['Alpen'], 'Alpen').name === 'ALPEN', 'sich selbst in anderer Schreibweise umbenennen ist erlaubt');
    ok(/Ohne Ordner/.test(O.pruefeOrdner('ohne ordner', []).fehler), 'reservierter Name');
    ok(O.pruefeTour(' a  b ').name === 'a b' && O.pruefeTour('').fehler && O.pruefeTour('x'.repeat(121)).fehler && O.pruefeTour('x'.repeat(120)).name, 'Tourname: nicht leer, höchstens 120');
    const ts = [{ id: 1, folder: 'B' }, { id: 2 }, { id: 3, folder: 'a' }, { id: 4, folder: 'b' }];
    const g = O.gruppen(['A', 'B', 'Leer'], ts);
    ok(g.map(x => x.name).join('|') === 'A|B|Leer|' && g[0].touren.map(t => t.id).join() === '3' && g[1].touren.map(t => t.id).join() === '1,4' && g[2].touren.length === 0 && g[3].name === null && g[3].touren[0].id === 2, 'Gruppen: Ordner alphabetisch, leere dabei, „Ohne Ordner“ zuletzt');
    ok(O.umbenannt(['Z', 'A'], 'a', 'Mitte').join() === 'Mitte,Z' && O.entfernt(['Z', 'A'], 'z').join() === 'A', 'umbenennen und entfernen in der Liste');
    ok(O.vereinige(['A'], ['b', 'a']).join() === 'A,b' && O.vereinige(null, undefined).length === 0, 'Listen aus der Sicherung vereinigen');
    const m = D.zusammen({ id: 'k', name: 'x' }, { id: 'd', name: 'x', folder: 'Alpen' }, {});
    ok(m.folder === 'Alpen' && D.zusammen({ id: 'k', folder: 'A' }, { id: 'd', folder: 'B' }, {}).folder === 'A', 'Zusammenführen behält den Ordner (der bleibenden Tour zuerst)');
    ok(D.gruppen([{ id: 'p1', name: 'X', status: 'planned', timed: false, start: 1, dist: 4000, bbox: [47, 11, 47.03, 11.02], created: 1, folder: 'A' }, { id: 'p2', name: 'Y', status: 'planned', timed: false, start: 1, dist: 4000, bbox: [47, 11, 47.03, 11.02], created: 2, folder: 'B' }], {}).length === 1, 'Ordner und Namen ändern die Doppelt-Erkennung nicht'); }
  // 2.63.0: Bücher nach Region ordnen (calc-fuehrer-region.js): Region aus Name/Auswahl/Lage, Mindestzahl, „Weitere“, vorhandene Ordner und Zuordnungen bleiben, Zurücknehmen
  { const R = require(W + 'calc-fuehrer-region.js'), FO = require(W + 'calc-fuehrer-ordner.js');
    const bk = (id, name, o) => Object.assign({ id, name, touren: [] }, o || {}), pos = (la, lo) => ({ touren: [{ la, lo }, { la: la + 0.01, lo: lo + 0.01 }, { la: null, lo: null }] });
    ok(R.regionVon(bk('a', 'ROSNER  Gran-Canaria')).name === 'Kanarische Inseln' && R.regionVon(bk('a', 'Rosner Wanderführer Teneriffa')).quelle === 'name', 'Region aus dem Namen: Insel → Gruppe Kanarische Inseln (Schreibweise, Bindestrich, Großbuchstaben egal)');
    ok(R.regionVon(bk('a', 'Allgäuer Alpen')).name === 'Allgäu' && R.regionVon(bk('a', 'Pyrenäen')).name === 'Pyrenäen' && R.regionVon(bk('a', 'Dolomiten Nord')).name === 'Dolomiten und Südtirol', 'Umlaute und Endungen am Wortanfang');
    ok(R.regionVon(bk('a', 'Picobello Wandern')) === null && R.regionVon(bk('a', 'Meine Lieblingstouren')) === null, 'kurze Wörter nur als ganzes Wort, sonst keine Region');
    ok(R.ausName('Tirol Nord und Salzburg').name === 'Salzburger Land und Salzkammergut', 'bei zwei Treffern gewinnt das längere Wort (deterministisch)');
    { const r = R.regionVon(bk('a', 'Wanderbuch', pos(28.1, -15.6))); ok(r && r.name === 'Kanarische Inseln' && r.quelle === 'lage', 'Region aus der Lage der Buchtouren (Median, Punkte ohne Position zählen nicht)'); }
    { const r = R.regionVon(bk('a', 'Wanderbuch', pos(47.5, 10.3))); ok(r && r.name === 'Allgäu', 'kleinstes passendes Rechteck gewinnt (Allgäu vor Vorarlberg/Alpen)'); }
    ok(R.regionVon(bk('a', 'Wanderbuch', pos(0, 0))) === null && R.regionVon(bk('a', 'Wanderbuch')) === null, 'ohne Treffer keine Region');
    ok(R.regionVon(bk('a', 'Egal', { auswahl: { regionName: 'Teneriffa' } })).name === 'Kanarische Inseln' && R.regionVon(bk('a', 'Egal', { auswahl: { regionName: 'Hessen' } })).name === 'Hessen' && R.regionVon(bk('a', 'Allgäu', { auswahl: { regionName: 'Alle Regionen' } })).name === 'Allgäu', 'Auswahl (Eigener Wanderführer) zuerst; „Alle Regionen“ zählt nicht');
    const buecher = [bk('1', 'Rosner Teneriffa'), bk('2', 'Rosner Gran Canaria'), bk('3', 'Allgäu'), bk('4', 'Wanderbuch', pos(47.5, 10.3)), bk('5', 'Dolomiten'), bk('6', 'Pyrenäen'), bk('7', 'Lieblingstouren'), bk('8', 'Mallorca', { ordner: 'Urlaub' }), bk('9', 'Harz'), bk('10', 'Korsika')];
    const p = R.plane(buecher, ['Kanarische Insel', 'Leerer Ordner']), nm = g => g.ordner + ':' + g.buecher.map(b => b.id).join('+');
    ok(p.gruppen.map(nm).join('|') === 'Alpen:3+4+5|Deutsche Mittelgebirge:9|Kanarische Insel:1+2|Korsika:10|Spanien und Pyrenäen:6', 'Plan 2.73.0: Großräume, auch ein einzelnes Buch bekommt einen Ordner: ' + p.gruppen.map(nm).join('|'));
    ok(p.ordnerNeu.join() === 'Alpen,Deutsche Mittelgebirge,Korsika,Spanien und Pyrenäen' && p.zahl === 8 && p.geordnet === 1 && p.unbekannt.map(b => b.id).join() === '7' && p.einzeln.length === 0, 'Plan: neue Ordner, Zahl, Unbekannte bleiben ohne Ordner');
    ok(p.gruppen.every(g => g.buecher.every(b => b.id !== '8')), 'ein Buch in einem Ordner wird nie angefasst');
    ok(R.plane([bk('1', 'Allgäu')], []).gruppen[0].ordner === 'Alpen' && R.plane([bk('1', 'Mallorca')], []).gruppen[0].ordner === 'Balearen', 'ein einzelnes Buch: Großraum bzw. Inselgruppe');
    ok(R.plane([bk('1', 'Allgäu')], ['allgäu']).gruppen[0].ordner === 'allgäu' && R.plane([bk('1', 'Allgäu')], ['Allgäu']).gruppen[0].neu === false, 'vorhandener Ordner gleichen Namens (auch andere Schreibweise) wird benutzt, nicht doppelt angelegt');
    { const n = ['Aar-Schleifen', 'Hiwweltouren-Wanderfuehrer', 'Premium Rundwanderwege am Rheinsteig', 'Rhein - Traumpfade', 'Riesling-Schleifen-Rheingau-Wanderfuehrer', 'Wispertrails', 'Rosner - Auvergne', 'Rosner - Cevennen-Ardèche', 'Rosner - Peloponnes', 'Rosner - Vogesen', 'Wanderportal Pfalz - Rundwanderungen'];
      const q = R.plane(n.map((x, i) => bk('v' + i, x)), []), z = q.gruppen.map(g => g.ordner + ':' + g.buecher.length).join('|');
      ok(z === 'Deutsche Mittelgebirge:7|Frankreich:3|Griechenland und Zypern:1' && q.unbekannt.length === 0, '2.73.1: Bücher vom Bildschirmfoto werden erkannt: ' + z); }
    ok(['Ostseeküste', 'Rosner Rügen', 'Usedom zu Fuß', 'Fischland-Darß-Zingst', 'Lübecker Bucht'].every(n => R.regionVon(bk('a', n)).name === 'Ostsee') && R.regionVon(bk('a', 'Wanderbuch', pos(54.3, 13.1))).name === 'Ostsee' && R.regionVon(bk('a', 'Wanderbuch', pos(53.4, 10.0))) === null, '2.78.1: Ostsee aus Name und Lage');
    { const Fu = require(W + 'calc-fuehrer.js'), D = require(W + 'calc-fuehrer-datei.js'), buch = (id, name, x) => Object.assign({ id, name, touren: [{ id: 't0', ord: 0, title: 'Runde', km: 3, up: 1 }] }, x), pts = { a: { t0: 'x' }, b: { t0: 'x' }, c: { t0: 'x' } };
      ok(Fu.gesperrt({ name: 'Rother - Allgäu' }) && Fu.gesperrt({ name: 'ROTHER Rügen' }) && Fu.gesperrt({ name: 'Frei', gesperrt: true }) && !Fu.gesperrt({ name: 'Brother Trail' }) && !Fu.gesperrt({ name: 'Rotherbach' }), '2.79.0: Sperre – Rother von selbst, andere von Hand');
      const o = D.exportiere([buch('a', 'Rother Test'), buch('b', 'Hand', { gesperrt: true }), buch('c', 'Frei')], pts, {}, {}, {});
      ok(o.buecher.map(b => b.name).join() === 'Frei', '2.79.0: gesperrte Bücher stehen nicht in der Wanderführer-Datei'); }
    ok(R.plane([], []).gruppen.length === 0 && R.plane(null, null).zahl === 0 && R.plane([{ nix: 1 }, null], []).zahl === 0, 'leere und kaputte Eingaben');
    ok(JSON.stringify(R.plane(buecher, ['Kanarische Insel'])) === JSON.stringify(R.plane(buecher, ['Kanarische Insel'])) && buecher.every(b => b.id !== '8' || b.ordner === 'Urlaub'), 'deterministisch, ändert die Bücher nicht');
    { const sz = R.merke(p), bl = buecher.map(b => { const g = p.gruppen.find(x => x.buecher.some(y => y.id === b.id)); return g ? Object.assign({}, b, { ordner: g.ordner }) : b; });
      const z = R.zurueck(sz, bl); ok(z.entfernen.length === 8 && z.ordnerWeg.join() === 'Alpen,Deutsche Mittelgebirge,Korsika,Spanien und Pyrenäen', 'Zurücknehmen: alle gesetzten Zuordnungen, die neuen (nun leeren) Ordner, den vorhandenen Ordner nicht');
      bl.find(b => b.id === '3').ordner = 'Meine Berge'; bl.find(b => b.id === '5').ordner = 'Meine Berge'; bl.push(bk('x', 'Von Hand', { ordner: 'alpen' }));
      const z2 = R.zurueck(sz, bl); ok(!z2.entfernen.includes('3') && !z2.entfernen.includes('5') && z2.entfernen.length === 6 && z2.ordnerWeg.join() === 'Deutsche Mittelgebirge,Korsika,Spanien und Pyrenäen', 'Zurücknehmen lässt Bücher, die inzwischen anderswo liegen, und Ordner, die noch (andere) Bücher tragen: ' + JSON.stringify(z2));
      ok(R.zurueck(null, bl).entfernen.length === 0 && R.zurueck({ ids: 'x', ordnerNeu: 5 }, bl).ordnerWeg.length === 0, 'kaputter Satz richtet nichts an'); }
    ok(R.REGIONEN.every(r => r[0] && r[1].length && r[2].length === 4 && r[2][0] < r[2][1] && r[2][2] < r[2][3] && r[1].every(w => w === R.norm(w))) && new Set(R.REGIONEN.map(r => FO.schluessel(r[0]))).size === R.REGIONEN.length, 'Tabelle: Namen eindeutig, Wörter normalisiert, Rechtecke gültig');
  }
  // 2.46.0: Ordner für Wanderführer-Bücher (calc-fuehrer-ordner.js) und Austausch mit Meine Touren (Datei: je Buch „ordner“, optional „ordnerListe“)
  { const FO = require(W + 'calc-fuehrer-ordner.js'), FD = require(W + 'calc-fuehrer-datei.js'), FuL = require(W + 'calc-fuehrer.js');
    ok(FO.schluessel('  ALPEN   Touren ') === 'alpen touren' && FO.OHNE === 'Ohne Ordner', 'Ordnername-Schlüssel: ohne Groß-/Kleinschreibung und doppelte Leerzeichen (wie _key in Meine Touren)');
    ok(FO.lesName('  Alpen   Touren ') === 'Alpen Touren' && FO.lesName('ohne  ORDNER') === '' && FO.lesName('   ') === '' && FO.lesName(5) === '' && FO.lesName('x'.repeat(80)).length === 60, 'Name aus Datei: bereinigt, „Ohne Ordner“ und Leeres fallen weg, höchstens 60 Zeichen');
    ok(FO.lesListe(['Zebra', 'zebra ', 'Alpen', '', 'Ohne Ordner', 7, null]).join() === 'Zebra,Alpen' && FO.lesListe('kaputt').length === 0 && FO.lesListe(undefined).length === 0, 'Liste aus Datei: Doppelte (erste Schreibweise), Ungültiges fällt weg');
    ok(FO.alle(['Zebra', 'alpen'], [{ ordner: ' Alpen ' }, { ordner: 'Harz' }, {}, { ordner: 'ZEBRA' }]).join() === 'alpen,Harz,Zebra', 'alle: Liste und Ordner der Bücher, ohne Doppelte, alphabetisch: ' + FO.alle(['Zebra', 'alpen'], [{ ordner: ' Alpen ' }]));
    ok(FO.alle(['Ordner 10', 'Ordner 2', 'ordner 1']).join() === 'ordner 1,Ordner 2,Ordner 10', 'natürliche Sortierung (2 vor 10)');
    ok(FO.alle(null, [{ ordner: 'Nur am Buch' }]).join() === 'Nur am Buch' && FO.alle(undefined, undefined).length === 0, 'Ordner nur am Buch (Datei ohne Liste) bleibt sichtbar');
    const bs = [{ id: 'a', ordner: 'Kanaren' }, { id: 'b' }, { id: 'c', ordner: 'kanaren ' }, { id: 'd', ordner: 'Harz' }, { id: 'e', ordner: 'Verschwunden' }];
    const g = FO.gruppen(['Harz', 'Kanaren', 'Leer'], bs.map(b => ({ buch: b })));
    ok(g.map(x => x.name).join('|') === 'Harz|Kanaren|Leer|' && g[1].eintraege.map(e => e.buch.id).join() === 'a,c' && g[2].eintraege.length === 0 && g[3].name === null && g[3].eintraege.map(e => e.buch.id).join() === 'b,e', 'Gruppen: Ordner, leerer Ordner, „Ohne Ordner“ zuletzt; Reihenfolge bleibt');
    ok(FO.hat({ ordner: ' KANAREN' }, 'Kanaren') && !FO.hat({}, 'Kanaren') && !FO.hat({ ordner: 'Harz' }, 'Kanaren'), 'hat: Buch liegt im Ordner');
    ok(FO.zuSchluessel(null) === '\u0001' && FO.zuSchluessel(' Alpen ') === 'alpen' && FO.zuListe(['a', 3, null, 'b']).join() === 'a,b' && FO.zuListe(null).length === 0, 'Schlüssel für „zugeklappt“');
    ok(FO.zaehler(5, 2, true).text === '2 Treffer' && FO.zaehler(5, 2, false).text === '5 Bücher' && FO.zaehler(1, 1, false).text === '1 Buch' && FO.zaehler(5, 2, false).zahl === 5, 'Zähler am Kopf: Treffer bei Suche, sonst Bücher');
    ok(FO.pruefeOrdner('alpen', ['Alpen']).fehler && FO.pruefeOrdner('ALPEN', ['Alpen'], 'Alpen').name === 'ALPEN' && FO.pruefeOrdner('Ohne  Ordner', []).fehler && FO.pruefeOrdner('x'.repeat(61), []).fehler, 'Namen prüfen wie bei geplanten Touren');
    ok(FO.umbenannt(['Z', 'A'], 'a', 'Mitte').join() === 'Mitte,Z' && FO.entfernt(['Z', 'A'], 'z').join() === 'A' && FO.vereinige(['Berge'], ['berge', 'Zusatz', 4]).join() === 'Berge,Zusatz', 'umbenennen, entfernen, Sicherungslisten vereinigen');
    const bk = new Map(); ok(FO.kanon('KANAREN ', bk) === 'KANAREN' && FO.kanon(' kanaren', bk) === 'KANAREN' && FO.kanon('Ohne Ordner', bk) === '', 'kanon: die erste Schreibweise gilt');
    // Datei: Export schreibt „ordner“ je Buch und „ordnerListe“ (auch leere Ordner); ohne Ordner kein Feld (Datei bleibt wie vor 2.46.0)
    const linie = (la, lo, k) => Array.from({ length: 12 }, (_, i) => ({ lat: la + i * 0.001 * k, lon: lo + i * 0.0012, ele: 500 + i * 10 }));
    const meta = (id, ord, title, km) => ({ id, ord, title, km, up: 100, la: 47, lo: 11, bb: [47, 11, 47.1, 11.1], n: 12, f: title + '.gpx' });
    const lokal = [{ id: 'bA', name: 'Rosner Karwendel', created: 1, next: 2, cover: 0, ordner: ' Alpen ', touren: [meta('t0', 0, 'Soiernhaus', 12.3), meta('t1', 1, 'Pleisenspitze', 15)] }, { id: 'bB', name: 'Ohne', created: 2, next: 1, cover: 0, touren: [meta('t0', 0, 'Eine', 5)] }];
    const pts = { bA: { t0: FuL.packe(linie(47.4, 11.3, 1)), t1: FuL.packe(linie(47.3, 11.4, 2)) }, bB: { t0: FuL.packe(linie(47.6, 11.6, 1)) } };
    const ex = FD.exportiere(lokal, pts, {}, null, { now: 1, ordnerListe: ['Alpen', 'Leer', 'leer', 'Ohne Ordner'] });
    ok(ex.version === 1 && ex.buecher[0].ordner === 'Alpen' && !('ordner' in ex.buecher[1]) && ex.ordnerListe.join() === 'Alpen,Leer', 'Export: Version bleibt 1, ordner je Buch, ordnerListe mit leerem Ordner');
    ok(!('ordnerListe' in FD.exportiere(lokal, pts, {}, null, { now: 1 })) && !('ordnerListe' in FD.exportiere(lokal, pts, {}, null, { now: 1, ordnerListe: [] })), 'Export ohne Ordner: kein Feld ordnerListe');
    const d = FD.lies(JSON.stringify(ex));
    ok(d.ordnerListe.join() === 'Alpen,Leer' && d.buecher[0].ordner === 'Alpen' && d.buecher[1].ordner === null, 'Lesen: Ordner und Liste kommen an');
    // ältere Datei (ohne Ordnerfelder), kaputte Felder und Datei aus Meine Touren (Buchfeld „ordner“, andere Schreibweise)
    const alt = JSON.parse(JSON.stringify(ex)); delete alt.ordnerListe; delete alt.buecher[0].ordner;
    const dalt = FD.lies(alt); ok(dalt.ordnerListe.length === 0 && dalt.buecher[0].ordner === null && dalt.buecher.length === 2, 'Datei ohne Ordnerfelder (ältere Version) wird gelesen');
    const kaputt = JSON.parse(JSON.stringify(ex)); kaputt.ordnerListe = 'x'; kaputt.buecher[0].ordner = { a: 1 }; kaputt.buecher[1].ordner = 'Ohne Ordner';
    const dk = FD.lies(kaputt); ok(dk.ordnerListe.length === 0 && dk.buecher[0].ordner === null && dk.buecher[1].ordner === null, 'kaputte oder reservierte Ordnerfelder fallen weg, nichts bricht');
    let idZ = 0;
    const plan = (datei, lok, opts) => FD.plane(lok, FD.lies(datei), {}, () => 'neu' + (++idZ), Object.assign({ lokalPts: pts, standard: 'skip' }, opts || {}));
    // Import in ein leeres Gerät: Ordner am Buch und leere Ordner aus der Liste kommen mit
    const p1 = plan(ex, []);
    ok(p1.neu.find(x => x.buch.id === 'bA').buch.ordner === 'Alpen' && !('ordner' in p1.neu.find(x => x.buch.id === 'bB').buch) && p1.ordnerNeu.join() === 'Alpen,Leer', 'Import: Ordner am Buch, ordnerNeu nennt auch den leeren Ordner: ' + p1.ordnerNeu);
    ok(/2 neue Ordner/.test(FD.zusammenfassung(p1)) && !/Ordner/.test(FD.zusammenfassung(plan(alt, []))), 'Zusammenfassung nennt neue Ordner nur, wenn es welche gibt');
    // Import in ein Gerät mit Ordner in anderer Schreibweise: die hiesige Schreibweise gilt, nichts doppelt
    const mt = { format: FD.FORMAT, version: 1, buecher: [{ name: 'Neu aus MT', touren: ex.buecher[1].touren, ordner: 'ALPEN  ' }, { name: 'Noch eins', touren: ex.buecher[0].touren, ordner: 'Neuer  Ordner' }, { name: 'Drittes', touren: ex.buecher[1].touren.slice(0, 1).map(t => Object.assign({}, t, { title: 'Anders', km: 9 })), ordner: 'neuer ordner' }] };
    const p2 = plan(mt, [{ id: 'x1', name: 'Hier', created: 1, next: 0, cover: 0, ordner: 'Alpen', touren: [] }], { ordnerListe: ['Alpen', 'Leer'] });
    ok(p2.neu.map(x => x.buch.ordner).join() === 'Alpen,Neuer Ordner,Neuer Ordner' && p2.ordnerNeu.length === 0, 'Datei aus Meine Touren: Schreibweise „Alpen“ bleibt, „Neuer Ordner“ einheitlich: ' + p2.neu.map(x => x.buch.ordner));
    // vorhandenes Buch: Ordner wird nur ergänzt, nie überschrieben
    const mt2 = { format: FD.FORMAT, version: 1, buecher: [{ id: 'bA', name: 'Rosner Karwendel', touren: ex.buecher[0].touren, ordner: 'Anderer' }, { id: 'bB', name: 'Ohne', touren: ex.buecher[1].touren, ordner: 'ALPEN' }] };
    const p3 = plan(mt2, lokal, { dub: { 0: 'merge', 1: 'merge' } });
    ok(p3.ergaenzen.length === 1 && p3.ergaenzen[0].id === 'bB' && p3.ergaenzen[0].ordner === 'Alpen' && !p3.ergaenzen.some(e => e.id === 'bA'), 'vorhandenes Buch mit Ordner bleibt; ohne Ordner bekommt den der Datei (hiesige Schreibweise): ' + JSON.stringify(p3.ergaenzen.map(e => [e.id, e.ordner])));
    // Überspringen: Ordner des übersprungenen Buchs werden nicht angelegt, die Liste der Datei schon
    const p4 = plan(ex, lokal, { ordnerListe: [] });
    ok(p4.buecher.uebersprungen === 2 && p4.ordnerNeu.join() === 'Leer' && p4.neu.length === 0, 'übersprungene Bücher ändern nichts, leere Ordner der Liste kommen: ' + p4.ordnerNeu);
    ok(plan(ex, []).ordnerNeu.length === 2 && plan(ex, lokal, { ordnerListe: ['alpen', 'LEER'] }).ordnerNeu.length === 0, 'bekannte Ordner (andere Schreibweise) werden nicht noch einmal angelegt');
  }
  // 2.27.0: Tournamen an den Wanderführer angleichen (calc-namen.js)
  { const N = require(W + 'calc-namen.js'), D = require(W + 'calc-doppelt.js');
    const bb = [{ id: 'b1', name: 'Buch A', touren: [{ id: 't0', title: 'Tour 1 · Roque' }, { id: 't1', title: 'Tour 2 · Barranco' }, { id: 't2', title: 'x'.repeat(121) }, { id: 't3', title: '  Tour 4 ·   Gipfel ' }] }, { id: 'b2', name: 'Buch B', touren: [{ id: 'u0', title: 'Gleiche Strecke anders' }] }];
    const ts = [{ id: 'a', name: 'Runde', start: 100 }, { id: 'b', name: 'Tour 2 · Barranco', start: 200 }, { id: 'c', name: 'Lang', start: 300 }, { id: 'd', name: 'Doppelt', start: 400 }, { id: 'e', name: 'Alt vier', start: 500 }, { id: 'f', name: 'Zweimal', start: 50 }];
    const st = { fehlendePaare: 0, buecher: { b1: { touren: { t0: ['a', 'f'], t1: ['b'], t2: ['c'], t3: ['e'] } }, b2: { touren: { u0: ['d'] } } } };
    st.buecher.b1.touren.t1.push('d');      // d folgt zwei Buchtouren (t1 in Buch A, u0 in Buch B): mehrdeutig
    const p = N.plane(bb, st, ts);
    ok(p.eintraege.map(e => e.tourId).join() === 'e,a,f', 'Vorschlag: nur eindeutige, geänderte Namen, neueste zuerst: ' + p.eintraege.map(e => e.tourId));
    ok(p.gleich === 1 && p.zuLang === 1 && p.mehrdeutig === 1 && !p.unvollstaendig, 'gezählt: gleich, zu lang, mehrdeutig ' + JSON.stringify([p.gleich, p.zuLang, p.mehrdeutig]));
    ok(p.eintraege[0].neu === 'Tour 4 · Gipfel' && p.eintraege[0].alt === 'Alt vier' && p.eintraege[0].buch === 'Buch A', 'Neuer Name bereinigt (Leerzeichen), alter Name und Buch dabei');
    ok(p.eintraege.filter(e => e.neu === 'Tour 1 · Roque').length === 2, 'zweimal gewanderte Buchtour: beide Touren bekommen den Titel');
    ok(N.plane(bb, Object.assign({}, st, { fehlendePaare: 3 }), ts).unvollstaendig === true && N.plane(bb, Object.assign({}, st, { fehlendePaare: 3 }), ts).eintraege.length === 0, 'noch nicht fertig verglichen: kein Vorschlag');
    ok(N.plane(null, st, ts).eintraege.length === 0 && N.plane(bb, null, ts).eintraege.length === 0 && N.plane(bb, st, []).eintraege.length === 0, 'leere Eingaben');
    ok(N.plane(bb, { fehlendePaare: 0, buecher: { b1: { touren: { t0: ['gibtsnicht'] } } } }, ts).eintraege.length === 0, 'unbekannte Tour (gelöscht): nichts');
    ok(N.pruefe('  a  b ').name === 'a b' && N.pruefe('').fehler && /zu lang/.test(N.pruefe('x'.repeat(121)).fehler) && N.pruefe('x'.repeat(120)).name, 'Länge wie bei jedem Tournamen (120)');
    const t = { id: 'a', name: 'Runde', mtId: '5', srcId: 'mt:5' };
    ok(N.anwende(t, 'Tour 1 · Roque') === true && t.name === 'Tour 1 · Roque' && t.nameAlt === 'Runde' && t.nameBuch === 'Tour 1 · Roque', 'anwenden: alter Name gemerkt');
    ok(t.mtId === '5' && t.srcId === 'mt:5', 'Kennungen bleiben unberührt (Abgleich mit Meine Touren)');
    ok(N.anwende(t, 'Tour 1 · Roque') === false && t.nameAlt === 'Runde', 'gleicher Name: nichts');
    ok(N.anwende(t, 'Tour 1 · Roque (neu)') === true && t.nameAlt === 'Runde', 'zweites Angleichen verliert den ersten alten Namen nicht');
    ok(N.kannZurueck(t) && N.zaehleZurueck([t, { name: 'x' }]) === 1, 'zurück möglich');
    ok(N.zurueck(t) === true && t.name === 'Runde' && !('nameAlt' in t) && !('nameBuch' in t) && !N.kannZurueck(t), 'zurück: alter Name, Merkfelder weg');
    const u = { name: 'Runde' }; N.anwende(u, 'Buchname'); u.name = 'Von Hand'; 
    ok(!N.kannZurueck(u) && N.zurueck(u) === false && u.name === 'Von Hand', 'von Hand geänderter Name wird nicht überschrieben');
    const leer = { name: '' }; N.anwende(leer, 'Titel'); ok(leer.nameAlt === '' && N.zurueck(leer) && leer.name === '', 'leerer alter Name wird gemerkt');
    ok(N.anwende({ name: 'a' }, '   ') === false && N.anwende(null, 'x') === false && N.anwende({ name: 'a' }, 'x'.repeat(121)) === false, 'ungültig: nichts');
    // 2.34.0: Teiltouren (unter 85 % der Buchtour) bekommen „(gekürzt)“
    { const bk = [{ id: 'b1', name: 'B', touren: [{ id: 't0', title: 'Runde A' }, { id: 't1', title: 'Runde B' }, { id: 't2', title: 'Runde C' }] }];
      const tt = [{ id: 'p', name: 'Alt', start: 3 }, { id: 'q', name: 'runde b (GEKÜRZT)', start: 2 }, { id: 'r', name: 'Runde C (gekürzt)', start: 1 }];
      const s2 = { fehlendePaare: 0, buecher: { b1: { touren: { t0: ['p'], t1: ['q'], t2: ['r'] }, teil: { t0: ['p'], t1: ['q'], t2: [] } } } };
      const q = N.plane(bk, s2, tt);
      ok(q.eintraege.length === 2 && q.eintraege[0].neu === 'Runde A (gekürzt)' && q.eintraege[0].teil === true && q.eintraege[0].titel === 'Runde A', 'Teiltour: Titel mit Zusatz');
      ok(q.eintraege[1].tourId === 'r' && q.eintraege[1].neu === 'Runde C' && q.eintraege[1].teil === false, 'volle Tour mit „… (gekürzt)“ bekommt den reinen Titel');
      ok(q.gleich === 1, 'Teiltour mit gleichem Namen (ohne Groß-/Kleinschreibung): kein Eintrag');
      ok(N.vorschlag('x'.repeat(120), true).length <= N.MAX && /\(gekürzt\)$/.test(N.vorschlag('x'.repeat(120), true)) && N.vorschlag(' A  B ', false) === 'A B', 'Zusatz passt in 120 Zeichen');
      ok(Fu.voll(0.85) && !Fu.voll(0.84) && !Fu.voll(0.75) && Fu.voll(1), 'Schwelle 85 % (genau 85 zählt als voll)'); }
    // Namen sind keine Grundlage der Doppelt-Erkennung
    const mk = (id, name, extra) => Object.assign({ id, name, status: 'done', timed: true, start: 1700000000000, dist: 8000, bbox: [47, 11, 47.03, 11.02], created: 1, src: 'file', srcId: 'f:' + id }, extra);
    const a1 = mk('x1', 'Runde'), a2 = mk('x2', 'Anderer Name'); N.anwende(a1, 'Tour 1 · Roque');
    ok(D.gruppen([a1, a2], {}).length === D.gruppen([mk('x1', 'Runde'), mk('x2', 'Anderer Name')], {}).length && D.gruppen([a1, mk('x3', 'Roque', { start: 1750000000000 })], {}).length === 0, 'Umbenennen ändert die Doppelt-Gruppen nicht'); }
})();

/* ---------- 2.28.0: Schon gelaufen (calc-schongelaufen.js) ---------- */
global.__sg = (async () => {
  const SG = require(W + 'calc-schongelaufen.js');
  SG.leereCache();
  // Strecken in Metern um (47, 11): x nach Osten, y nach Norden; 1 Grad Breite = 111195 m
  const LA = 47, LO = 11, kx = Math.cos(LA * Math.PI / 180) * 111195;
  const P = (x, y) => ({ lat: LA + y / 111195, lon: LO + x / kx });
  const linie = (xy, schritt, rauschen, seed) => {      // Polygonzug durch Eckpunkte, alle `schritt` m ein Punkt, mit festem Rauschen (m)
    let r = seed || 7; const rnd = () => { r = (r * 1103515245 + 12345) % 2147483648; return r / 2147483648 - 0.5; };
    const o = [P(xy[0][0], xy[0][1])];
    for (let i = 1; i < xy.length; i++) {
      const [x0, y0] = xy[i - 1], [x1, y1] = xy[i], len = Math.hypot(x1 - x0, y1 - y0), n = Math.max(1, Math.round(len / schritt));
      for (let k = 1; k <= n; k++) o.push(P(x0 + (x1 - x0) * k / n + (rauschen || 0) * 2 * rnd(), y0 + (y1 - y0) * k / n + (rauschen || 0) * 2 * rnd()));
    }
    return o;
  };
  const ECK = [[0, 0], [2000, 0], [2000, 1500], [4000, 1500], [4000, 3000], [1000, 3000]];      // etwa 9,5 km
  const mkTour = (id, pts, tag, extra) => Object.assign({ id, name: 'Tour ' + id, sport: 'hike', status: 'done', timed: true, start: Date.UTC(2025, 4, tag), dist: SG.laenge(pts), bbox: SG.umgrenzung(pts), hidden: false }, extra);
  const laden = t => Promise.resolve(t._pts);
  const mit = (t, pts) => Object.assign(t, { _pts: pts });
  const plan = { id: 'plan', pts: linie(ECK, 25, 0), };
  const gl = id => ({ id });
  // 1. gleiche Strecke (anderer Takt, leichtes GPS-Rauschen) → „ganz“
  const t1 = mit(mkTour('t1', linie(ECK, 8, 6, 3), 12), linie(ECK, 8, 6, 3));
  let r = await SG.finde(plan, [t1], laden);
  ok(r.length === 1 && r[0].grad === 'ganz' && r[0].id === 't1' && r[0].anteil >= 0.95 && r[0].start === t1.start && r[0].name === 'Tour t1', 'gleiche Strecke: ganz');
  // 2. Gegenrichtung
  const rueck = linie(ECK, 12, 5, 5).reverse();
  r = await SG.finde(plan, [mit(mkTour('t2', rueck, 3), rueck)], laden);
  ok(r.length === 1 && r[0].grad === 'ganz', 'Gegenrichtung: ganz');
  // 3. Teilstück: nur die ersten 50 % der Strecke gelaufen → kein Treffer; Strecke ist Teil einer längeren Tour → Treffer „überwiegend“
  const halb = linie([[0, 0], [2000, 0], [2000, 1500]], 10, 3);
  r = await SG.finde(plan, [mit(mkTour('t3', halb, 4), halb)], laden);
  ok(r.length === 0, 'nur ein Teilstück der Strecke gelaufen: kein Treffer');
  const lang = linie([[-1500, 0]].concat(ECK, [[1000, 4500]]), 10, 3);      // länger als die Strecke, enthält sie ganz
  r = await SG.finde(plan, [mit(mkTour('t4', lang, 5), lang)], laden);
  ok(r.length === 1 && r[0].grad === 'ueberwiegend', 'Strecke steckt in längerer Tour: überwiegend (' + JSON.stringify(r.map(x => [x.grad, x.anteil])) + ')');
  // 4. andere Strecke, gleicher Ort / ähnlicher Start, anderer Verlauf
  const andere = linie([[0, 0], [0, 2500], [-2500, 2500]], 10, 3);
  const aehnl = linie([[0, 0], [2000, 0], [2000, -1800], [3500, -1800], [3500, -3500]], 10, 3);      // gleicher Anfang, dann ein anderer Weg
  const fern = linie(ECK.map(([x, y]) => [x + 30000, y]), 10, 3);
  r = await SG.finde(plan, [mit(mkTour('a1', andere, 6), andere), mit(mkTour('a2', aehnl, 7), aehnl), mit(mkTour('a3', fern, 8), fern)], laden);
  ok(r.length === 0, 'andere Strecke, ähnlicher Start mit anderem Verlauf, fernes Gebiet: kein Treffer (' + r.map(x => x.id) + ')');
  // 5. versetzt um 80 m (anderer Weg parallel) ist keine Deckung
  const versetzt = linie(ECK.map(([x, y]) => [x, y + 80]), 10, 0);
  r = await SG.finde(plan, [mit(mkTour('v1', versetzt, 9), versetzt)], laden);
  ok(r.length === 0, 'parallel 80 m daneben: kein Treffer');
  // 6. geplante, ausgeblendete, zeitlose Touren und die Strecke selbst zählen nicht
  const gleich = linie(ECK, 10, 2);
  const nicht = [mit(mkTour('n1', gleich, 10, { status: 'planned' }), gleich), mit(mkTour('n2', gleich, 11, { hidden: true }), gleich), mit(mkTour('n3', gleich, 12, { timed: false }), gleich), mit(mkTour('plan', gleich, 13), gleich)];
  r = await SG.finde(plan, nicht, laden);
  ok(r.length === 0, 'geplante, ausgeblendete, zeitlose Touren und die Strecke selbst zählen nicht');
  // 7. mehrere Treffer, neueste zuerst; Zwischenspeicher liefert dasselbe
  const m1 = mit(mkTour('m1', linie(ECK, 9, 4, 11), 2), linie(ECK, 9, 4, 11)), m2 = mit(mkTour('m2', linie(ECK, 9, 4, 12), 20), linie(ECK, 9, 4, 12)), m3 = mit(mkTour('m3', linie(ECK, 9, 4, 13), 9), linie(ECK, 9, 4, 13));
  let geladen = 0; const zaehle = t => { geladen++; return laden(t); };
  r = await SG.finde(plan, [m1, m2, m3], zaehle);
  ok(r.map(x => x.id).join() === 'm2,m3,m1' && geladen === 3, 'mehrere Treffer, neueste zuerst: ' + r.map(x => x.id));
  r = await SG.finde(plan, [m1, m2, m3], zaehle); ok(geladen === 3, 'abgetastete Touren werden zwischengespeichert');
  r = await SG.finde(Object.assign({}, plan, { id: 'plan-x' }), [m1, m2, m3], zaehle, { sig: SG.signatur([m1, m2, m3]) }); r = await SG.finde(Object.assign({}, plan, { id: 'plan-x' }), [m1, m2, m3], zaehle, { sig: SG.signatur([m1, m2, m3]) });
  ok(geladen === 3 && r.length === 3, 'Ergebnis je Strecke wird zwischengespeichert');
  // 8. Vorfilter: Umgrenzung und Länge sparen das Laden
  geladen = 0; r = await SG.finde(plan, [mit(mkTour('f1', fern, 1), fern), mit(mkTour('f2', linie(ECK.map(([x, y]) => [x * 5, y * 5]), 50, 0), 1), null)], zaehle);
  ok(geladen === 0 && r.length === 0, 'Vorfilter: ferne und viel längere Touren werden nicht geladen');
  // 9. Wortlaut
  const dat = ms => '12.05.2025';
  const hw = SG.hinweis(r.length ? r : [{ id: 'q', name: 'Hüttenrunde', start: 1, grad: 'ganz' }, { id: 'q2', name: 'Alt', start: 0, grad: 'ueberwiegend' }], dat);
  ok(hw.haupt === 'Schon gelaufen: 12.05.2025 – Hüttenrunde (ganz)' && hw.weitere === 1, 'Hinweistext: ' + hw.haupt);
  ok(SG.hinweis([], dat) === null && SG.importSatz([], dat) === '', 'ohne Treffer kein Text');
  ok(SG.importSatz([{ name: 'x', treffer: [{ start: 1 }] }], dat) === 'Diese Strecke bist du schon gelaufen (am 12.05.2025)', 'Importsatz einzeln');
  ok(/^Schon gelaufen: 2 dieser Strecken$/.test(SG.importSatz([{ treffer: [{}] }, { treffer: [{}] }], dat)), 'Importsatz mehrere');
  ok((await SG.finde({ id: 'x', pts: [P(0, 0)] }, [t1], laden)).length === 0, 'Strecke mit einem Punkt: nichts');
  // 10. große Strecke bleibt schnell (Raster)
  const gross = linie([[0, 0], [60000, 0], [60000, 40000]], 10, 3), tg = mit(mkTour('g1', gross, 14), gross), t0 = cpu();
  r = await SG.finde({ id: 'gp', pts: gross }, [tg], laden);
  ok(r.length === 1 && r[0].grad === 'ganz' && cpu() - t0 < 3000, 'große Strecke (100 km) in ' + (cpu() - t0) + ' ms');
  void gl;
})().catch(e => { console.error(e); process.exit(1); });

/* ---------- 2.29.0: Strecken – wie oft gemacht? (calc-strecken.js) ---------- */
global.__st = (async () => {
  const ST = require(W + 'calc-strecken.js'), SG = require(W + 'calc-schongelaufen.js');
  const mulberry = (a, off) => () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 + off; };
  const LA = 47, LO = 11, kx = Math.cos(LA * Math.PI / 180) * 111195;
  const P = (x, y) => ({ lat: LA + y / 111195, lon: LO + x / kx });
  const linie = (xy, schritt, rauschen, seed) => {
    const rnd = mulberry(seed || 7, -0.5);
    const o = [P(xy[0][0], xy[0][1])];
    for (let i = 1; i < xy.length; i++) {
      const [x0, y0] = xy[i - 1], [x1, y1] = xy[i], len = Math.hypot(x1 - x0, y1 - y0), n = Math.max(1, Math.round(len / schritt));
      for (let k = 1; k <= n; k++) o.push(P(x0 + (x1 - x0) * k / n + (rauschen || 0) * 2 * rnd(), y0 + (y1 - y0) * k / n + (rauschen || 0) * 2 * rnd()));
    }
    return o;
  };
  const ECK = [[0, 0], [2000, 0], [2000, 1500], [4000, 1500], [4000, 3000], [1000, 3000]];      // etwa 9,5 km
  const T0 = Date.UTC(2025, 4, 1, 8, 0, 0);
  const mk = (id, pts, tag, extra) => {
    const t = Object.assign({ id, name: 'Tour ' + id, sport: 'hike', status: 'done', timed: true, start: T0 + tag * 86400000, dur: 9000, dist: SG.laenge(pts), bbox: SG.umgrenzung(pts), hidden: false }, extra);
    t.end = t.start + t.dur * 1000; Object.defineProperty(t, '_pts', { value: pts, enumerable: false, writable: true }); return t;
  };
  const laden = t => Promise.resolve(t._pts);
  const grp = r => r.gruppen.map(g => g.slice().sort().join('+')).sort().join(' | ');
  const ids = (...a) => a.slice().sort().join('+');
  ok(ST.SCHWELLE.gegenseitig === 0.9 && ST.SCHWELLE.abstand === 40 && ST.SCHWELLE.endAbstand === 150 && ST.SCHWELLE.minLaenge === 500, 'Schwellen der Strecken');

  // 1. dieselbe Strecke dreimal (anderer Takt, Rauschen, eine Tour in Gegenrichtung); dazu Teilstück, Umweg, ferne Tour, parallel 80 m daneben, Tour mit der Strecke ganz drin
  const a1 = mk('a1', linie(ECK, 8, 6, 3), 1), a2 = mk('a2', linie(ECK, 12, 5, 5).reverse(), 20), a3 = mk('a3', linie(ECK, 15, 7, 9), 40);
  const halb = mk('h1', linie([[0, 0], [2000, 0], [2000, 1500]], 10, 3, 4), 2);
  const siebzig = mk('h2', linie([[0, 0], [2000, 0], [2000, 1500], [4000, 1500], [4000, 2500]], 10, 3, 6), 3);      // 70 % der Strecke
  const umweg = mk('u1', linie([[0, 0], [2000, 0], [2000, 1500], [4000, 1500], [4000, 3300], [1000, 3300]], 10, 3, 8), 4);      // letzte Teilstrecke 300 m daneben
  const fern = mk('f1', linie(ECK.map(([x, y]) => [x + 30000, y]), 10, 3, 2), 5);
  const parallel = mk('p1', linie(ECK.map(([x, y]) => [x, y + 80]), 10, 0, 1), 6);
  const lang = mk('l1', linie([[-1500, 0]].concat(ECK, [[1000, 4500]]), 10, 3, 12), 7);
  let r = await ST.berechne([a1, halb, a2, siebzig, umweg, fern, parallel, lang, a3], laden);
  ok(grp(r) === ids('a1', 'a2', 'a3'), 'gleiche Strecke dreimal (auch in Gegenrichtung), alles andere nicht: ' + grp(r));
  ok(r.sig === ST.signatur([a1, a2, a3, halb, siebzig, umweg, fern, parallel, lang]), 'Signatur gehört zum Bestand');
  // 2. Teilstück und Strecke in längerer Tour sind keine gleiche Strecke (auch einzeln gegen a1 geprüft)
  for (const x of [halb, siebzig, umweg, fern, parallel, lang]) { r = await ST.berechne([a1, x], laden); ok(r.gruppen.length === 0, x.id + ' ist nicht dieselbe Strecke wie a1'); }
  r = await ST.berechne([a1, a2], laden); ok(r.gruppen.length === 1 && r.geladen === 2, 'Gegenrichtung: gleiche Strecke');
  // 3. Symmetrie: A deckt B ⇔ B deckt A; die Reihenfolge der Touren ändert nichts
  const bunt = [a1, a2, a3, halb, siebzig, umweg, fern, parallel, lang, mk('b1', linie(ECK, 9, 4, 21), 8), mk('b2', linie(ECK.slice(0, 5), 9, 4, 22), 9), mk('b3', linie(ECK.map(([x, y]) => [x + 40, y - 30]), 9, 4, 23), 10)];
  const ref = grp(await ST.berechne(bunt, laden)); let sym = true, seed = 5;
  for (let k = 0; k < 8; k++) { const m = bunt.slice(); for (let i = m.length - 1; i > 0; i--) { seed = (seed * 1103515245 + 12345) % 2147483648; const j = seed % (i + 1); [m[i], m[j]] = [m[j], m[i]]; } if (grp(await ST.berechne(m, laden)) !== ref) sym = false; }
  ok(sym, 'Gruppen unabhängig von der Reihenfolge: ' + ref);
  let paarSym = true;
  for (const x of bunt) for (const y of bunt) { const sx = ST.stuetz(x._pts), sy = ST.stuetz(y._pts); if (ST.gleich(sx, () => ST.raster(sx), sy, () => ST.raster(sy)) !== ST.gleich(sy, () => ST.raster(sy), sx, () => ST.raster(sx))) paarSym = false; }
  ok(paarSym, 'A gleich B genau dann, wenn B gleich A (alle Paare)');
  // 4. ausgeblendete, geplante, zeitlose, kurze Touren zählen nicht
  const e = [a1, mk('x1', linie(ECK, 9, 3, 31), 11, { hidden: true }), mk('x2', linie(ECK, 9, 3, 32), 12, { status: 'planned' }), mk('x3', linie(ECK, 9, 3, 33), 13, { timed: false, start: 0 }),
    mk('x4', linie([[0, 0], [300, 0]], 5, 0, 3), 14), mk('x5', linie([[0, 0], [300, 0]], 5, 0, 4), 15)];
  r = await ST.berechne(e, laden); ok(r.gruppen.length === 0, 'ausgeblendete, geplante, zeitlose ohne Datum und kurze Touren (< 500 m) zählen nicht');
  // 5. Läufe: dieselbe Aufzeichnung zweimal (gleicher Start / überlappend) zählt einmal, zwei Aufzeichnungen am selben Tag zählen zweimal
  const d1 = mk('d1', linie(ECK, 8, 5, 41), 50), d2 = mk('d2', linie(ECK, 8, 5, 42), 50), d3 = mk('d3', linie(ECK, 8, 5, 43), 51), d4 = mk('d4', linie(ECK, 8, 5, 44), 50), d5 = mk('d5', linie(ECK, 8, 5, 45), 52);
  const setze = (t, ms) => { t.start = d1.start + ms; t.end = t.start + t.dur * 1000; };
  setze(d2, 2 * 60000); setze(d3, 86400000 + 3600000); setze(d4, 4 * 3600000); setze(d5, 20 * 60000);      // d2: 2 Minuten nach d1; d4: 4 Std. später (d1 dauert 2,5 Std.); d5: mitten in d1
  r = await ST.berechne([d1, d2], laden); let au = ST.auswerten(r.gruppen, [d1, d2]);
  ok(r.gruppen.length === 1 && au.gruppen.length === 0, 'dieselbe Aufzeichnung zweimal: ein Lauf, nichts zum Anzeigen');
  r = await ST.berechne([d1, d2, d3], laden); au = ST.auswerten(r.gruppen, [d1, d2, d3]);
  ok(au.gruppen.length === 1 && au.gruppen[0].n === 2 && au.byTour.get('d2') === au.gruppen[0], 'zwei Dateien derselben Aufzeichnung + ein Tag später: 2-mal');
  r = await ST.berechne([d1, d4], laden); au = ST.auswerten(r.gruppen, [d1, d4]);
  ok(au.gruppen.length === 1 && au.gruppen[0].n === 2, 'zwei getrennte Aufzeichnungen am selben Tag zählen zweimal');
  r = await ST.berechne([d1, d5], laden); au = ST.auswerten(r.gruppen, [d1, d5]); ok(au.gruppen.length === 0, 'überlappende Zeiten sind dieselbe Aufzeichnung');
  // 6. Auswertung: Anzahl, Reihenfolge, Summen, schnellste/langsamste Dauer, Vergleich nur unter gleicher Sportart
  const w = [mk('w1', linie(ECK, 9, 4, 51), 100, { dur: 9000 }), mk('w2', linie(ECK, 9, 4, 52), 140, { dur: 7200, name: 'Hüttenrunde' }), mk('w3', linie(ECK, 9, 4, 53), 180, { dur: 10800 }), mk('w4', linie(ECK, 9, 4, 54), 220, { dur: 4000, sport: 'bike' })];
  r = await ST.berechne(w, laden); au = ST.auswerten(r.gruppen, w); const g = au.gruppen[0];
  ok(au.gruppen.length === 1 && g.n === 4 && g.tour.id === 'w4' && g.erste === w[0].start && g.letzte === w[3].start && Math.abs(g.dist - w.reduce((a, t) => a + t.dist, 0)) < 1 && g.einSport === false && g.schnellste === null, 'Gruppe: Anzahl, neueste, erstes/letztes Datum, Summe, gemischte Sportarten ohne Bestzeit');
  const au3 = ST.auswerten(r.gruppen, w.slice(0, 3)).gruppen[0];
  ok(au3.n === 3 && au3.schnellste.id === 'w2' && au3.langsamste.id === 'w3' && au3.name === 'Tour w3', 'schnellste und langsamste Dauer bei einer Sportart');
  const vgl = ST.vergleich(g, w[0]); ok(vgl.n === 3 && vgl.schnellste.id === 'w2' && vgl.langsamste.id === 'w3' && ST.vergleich(g, w[3]) === null, 'Vergleich nur unter Touren derselben Sportart');
  ok(ST.hinweisText(3) === 'Diese Strecke hast du 3-mal gemacht' && ST.kennzeichen(3) === '3×' && ST.kennzeichenTitel(3) === '3-mal gemacht', 'Wortlaut');
  // 2.32.0: Touren der Strecke, die nicht in der Liste stehen
  {
    const T = (id, d, n) => ({ id, start: d, name: n }), run = (ids, tour) => ({ ids, tour });
    const r = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((id, i) => run([id], T(id, 7000 - i * 100, i === 1 ? 'Anders' : 'Gleich')));
    r.push(run(['h1', 'h2'], T('h1', 100, 'Gleich')));      // ein Lauf aus zwei Touren (dieselbe Aufzeichnung zweimal)
    const g = { runs: r }, fd = x => 'D' + x;
    ok(ST.ausgeblendet(g, new Set(r.flatMap(x => x.ids))).length === 0, 'alle sichtbar: nichts ausgeblendet');
    ok(ST.ausgeblendet(null, new Set()).length === 0 && ST.ausgeblendet({}, new Set()).length === 0, 'ohne Gruppe: leer');
    const h = ST.ausgeblendet(g, new Set(['a', 'h2']));
    ok(h.length === 6 && h[0].id === 'b' && !h.some(t => t.id === 'h1' || t.id === 'a'), 'ein Lauf mit einer sichtbaren Tour gilt als sichtbar; neueste zuerst');
    const t6 = ST.ausgeblendetTitel(h, 'Gleich', fd);
    ok(t6 === 'Weitere Touren dieser Strecke, nicht in der Liste: D6900 (Anders); D6800; D6700; D6600; D6500 und 1 weitere', 'Titel: höchstens fünf, Name nur bei Abweichung, „und n weitere“: ' + t6);
    ok(ST.ausgeblendetTitel([r[1].tour], 'Gleich', fd) === 'Weitere Tour dieser Strecke, nicht in der Liste: D6900 (Anders)' && ST.ausgeblendetTitel([r[0].tour], 'Gleich', fd) === 'Weitere Tour dieser Strecke, nicht in der Liste: D7000' && ST.ausgeblendetTitel([], 'x', fd) === '', 'Titel: Einzahl, ohne Treffer leer');
    ok(ST.zusatz(1) === '(1 weitere nicht in der Liste)' && ST.zusatz(3) === '(3 weitere nicht in der Liste)' && ST.zusatzKurz(2) === '+2 ausgeblendet', 'Zusatz lang und kurz');
  }
  const jahr = [mk('j1', linie(ECK, 9, 4, 61), 1), mk('j2', linie(ECK, 9, 4, 62), 2), mk('j3', linie(ECK, 9, 4, 63), 400)];
  r = await ST.berechne(jahr, laden);
  ok(ST.auswerten(r.gruppen, jahr).gruppen[0].n === 3 && ST.auswerten(r.gruppen, jahr.slice(0, 2)).gruppen[0].n === 2 && ST.auswerten(r.gruppen, jahr.slice(0, 1)).gruppen.length === 0, 'Auswertung nur für die gewählten Touren (Zeitraum)');
  ok(ST.lieblinge({ gruppen: Array.from({ length: 15 }, (_, i) => i) }).length === 10, 'Lieblingsstrecken: höchstens zehn');
  // 7. Zwischenspeicher: Signatur ändert sich bei neuer, fehlender, geänderter, ausgeblendeter Tour; inkrementell nur bei neuen Touren
  const bestand = [w[0], w[1], w[2], fern], s0 = ST.signatur(bestand);
  ok(ST.signatur(bestand.slice().reverse()) === s0, 'Signatur ohne Einfluss der Reihenfolge');
  ok(ST.signatur(bestand.concat([w[3]])) !== s0 && ST.signatur(bestand.slice(1)) !== s0 && ST.signatur([Object.assign({}, w[0], { dist: w[0].dist + 500 })].concat(bestand.slice(1))) !== s0 && ST.signatur([Object.assign({}, w[0], { hidden: true })].concat(bestand.slice(1))) !== s0, 'Signatur ändert sich bei neuer, fehlender, geänderter, ausgeblendeter Tour');
  ok(ST.signatur([Object.assign({}, w[0], { name: 'Anders', note: 'x', fav: true })].concat(bestand.slice(1))) === s0, 'Umbenennen, Notiz, Stern ändern die Signatur nicht');
  const voll = await ST.berechne(bestand, laden); ok(voll.inkrementell === false && voll.gruppen.length === 1, 'erste Rechnung ist vollständig');
  const mehr = bestand.concat([w[3], mk('w5', linie(ECK, 9, 4, 55), 260)]);
  const inkr = await ST.berechne(mehr, laden, { vorher: voll }), neuVoll = await ST.berechne(mehr, laden);
  ok(inkr.inkrementell === true && grp(inkr) === grp(neuVoll) && inkr.geprueft <= neuVoll.geprueft, 'neue Touren: nur Paare mit den neuen Touren (' + inkr.geprueft + ' statt ' + neuVoll.geprueft + '), gleiches Ergebnis');
  const ohne = await ST.berechne(mehr.slice(1), laden, { vorher: inkr }); ok(ohne.inkrementell === false && grp(ohne) === grp(await ST.berechne(mehr.slice(1), laden)), 'fehlende Tour: ganz neu gerechnet');
  const w1b = Object.defineProperty(Object.assign({}, w[0], { dist: w[0].dist + 1 }), '_pts', { value: w[0]._pts });
  const geaendert = await ST.berechne([w1b].concat(mehr.slice(1)), laden, { vorher: inkr }); ok(geaendert.inkrementell === false, 'geänderte Tour: ganz neu gerechnet');
  ok(await ST.berechne(mehr, laden, { abbruch: () => true }) === null, 'Abbruch liefert nichts');
  const ka = mk('k1', linie(ECK, 8, 3, 71), 1), kb = mk('k2', linie(ECK, 8, 3, 72), 2);
  let kk = await ST.berechne([ka, kb], laden); ok(kk.gruppen.length === 1, 'zwei Touren, eine Gruppe');
  kk = await ST.berechne([ka], laden, { vorher: kk }); ok(kk.gruppen.length === 0 && kk.inkrementell === false, 'Gruppe löst sich auf, wenn die Partnertour fehlt');

  // 7b. 2.44.1: Warum zählt eine ähnliche Tour NICHT? (Diagnosezeile der Tourseite)
  {
    const z = mk('z1', linie(ECK, 8, 4, 31), 100), pr = (...a) => a;
    const ohneZeit = mk('z2', linie(ECK, 8, 4, 32), 101, { timed: false, start: 0 }), weg = mk('z3', linie(ECK, 8, 4, 33), 102, { hidden: true });
    const startFern = mk('z4', linie([[0, 600], ...ECK.slice(1)].map(p => p), 8, 4, 34).slice(0), 103);      // Start 600 m weiter weg (Anfahrt)
    const lang = mk('z5', linie(ECK.concat([[1000, 7500]]), 8, 4, 35), 104);      // 3 km länger
    const fremd = mk('z6', linie(ECK.map(([x, y]) => [x + 30000, y]), 8, 4, 36), 105), gleichZeit = mk('z7', linie(ECK, 12, 5, 37), 100, { start: z.start + 60000 });
    const alle = [z, ohneZeit, weg, startFern, lang, fremd, gleichZeit];
    const w = await ST.warum(z, alle, laden), gr = id => (w.liste.find(e => e.tour.id === id) || {}).gruende;
    ok(gr('z2') && gr('z2')[0] === 'ohne Zeiten', 'warum: Tour ohne Zeiten genannt (' + JSON.stringify(gr('z2')) + ')');
    ok(gr('z3') && gr('z3')[0] === 'ausgeblendet', 'warum: ausgeblendete Tour genannt');
    ok(gr('z5') && gr('z5').some(x => /^Strecke \d+ % (länger|kürzer)$/.test(x)), 'warum: Strecke weicht ab (' + JSON.stringify(gr('z5')) + ')');
    ok(!w.liste.some(e => e.tour.id === 'z6'), 'warum: ferne Tour kein Kandidat');
    ok(gr('z7') && /dieselbe Aufzeichnung/.test(gr('z7')[0]), 'warum: gleichzeitige Aufzeichnung zählt einmal');
    ok(w.selbst === '' && /^Diese Strecke wurde nur einmal gefunden\. Ähnliche Touren: /.test(ST.warumText(w, x => 'T' + Math.round((x - T0) / 86400000))) && /zählt nicht: .*; außerdem \d+ weitere\.$/.test(ST.warumText(w, x => String(x))), 'warum: Text');
    const ws = await ST.warum(ohneZeit, alle, laden); ok(ws.selbst === 'ohne Zeiten' && /^Diese Tour zählt nicht mit: ohne Zeiten\./.test(ST.warumText(ws)), 'warum: die Tour selbst ohne Zeiten');
    const wf = await ST.warum(fremd, alle, laden); ok(wf.liste.length === 0 && ST.warumText(wf) === '', 'warum: ohne nahe Kandidaten keine Zeile');
    const sf = await ST.warum(z, [z, startFern], laden); ok(sf.liste.length === 1 && sf.liste[0].gruende.some(x => /^Start \d+ m entfernt$/.test(x)), 'warum: Start entfernt (' + JSON.stringify(sf.liste[0] && sf.liste[0].gruende) + ')');
    const nm = ST.nurInMT({ m1: { n: 2, with: [{ id: 'm0', start_ts: 1525000000 }, { id: 'm2', start_ts: 1600000000 }] } }, mk('q', linie(ECK, 8, 3, 1), 1, { srcId: 'mt:m1' }), [mk('q2', linie(ECK, 8, 3, 1), 2, { mtId: 'm2' })]);
    ok(nm.length === 1 && nm[0].id === 'm0', 'nurInMT: nur der Lauf, der im Tagebuch fehlt');
    ok(/In Meine Touren gibt es dazu noch einen Lauf, die hier fehlen \(/.test(ST.warumText({ liste: [], selbst: '', mt: nm }, x => 'D')) , 'nurInMT: Text');
  }
  // 7c. 2.44.1: ein Ladefehler wird gemerkt (offen), die Tour gilt als noch nicht gerechnet und kommt beim nächsten inkrementellen Lauf wieder dran
  {
    const p1 = mk('o1', linie(ECK, 8, 3, 41), 1), p2 = mk('o2', linie(ECK, 8, 3, 42), 2);
    const kaputt = t => (t.id === 'o2' ? Promise.reject(new Error('DB')) : laden(t));
    const r1 = await ST.berechne([p1, p2], kaputt);
    ok(r1.offen.length === 1 && r1.offen[0] === 'o2' && !('o2' in r1.fps) && r1.gruppen.length === 0, 'Ladefehler: Tour offen gemerkt, nicht als gerechnet verbucht');
    const r2 = await ST.berechne([p1, p2], laden, { vorher: r1 });
    ok(r2.offen.length === 0 && r2.inkrementell && grp(r2) === ids('o1', 'o2'), 'nächster Lauf holt die offene Tour nach');
  }
  // 7d. 2.44.2: Start/Ziel nur für die kürzere Tour gegen die längere (Anfahrt/Abkürzung an den Enden), Touren ohne Zeitstempel mit Datum zählen mit
  {
    const A = mk('s1', linie(ECK, 9, 3, 81), 1);
    const gl = (x, y) => { const sx = ST.stuetz(x._pts), sy = ST.stuetz(y._pts); const a = ST.gleich(sx, () => ST.raster(sx), sy, () => ST.raster(sy)), b = ST.gleich(sy, () => ST.raster(sy), sx, () => ST.raster(sx)); ok(a === b, 'gleich ist vertauschbar'); return a; };
    // Anfahrt: B beginnt 200 und 400 m vor dem Start von A (Zubringer, der nicht auf A liegt) und endet gleich; B ist 2 bis 4 % länger
    for (const off of [200, 400]) {
      const anf = mk('s2', linie([[-off * 0.8, -off * 0.6]].concat(ECK), 9, 3, 82), 2);
      ok(gl(A, anf) === true, 'Anfahrt ' + off + ' m am Start: dieselbe Strecke (kürzere Tour liegt mit Start und Ziel auf der längeren)');
      const rr = await ST.berechne([A, anf], laden); ok(rr.gruppen.length === 1, 'Anfahrt ' + off + ' m: Gruppe');
    }
    // Abkürzung: B lässt die ersten 300 m aus (Start 300 m auf dem Weg weiter) – beide Enden der kürzeren Tour liegen auf der längeren
    const ab = mk('s3', linie([[300, 0]].concat(ECK.slice(1)), 9, 3, 83), 3);
    ok(gl(A, ab) === true, 'Start 300 m weiter hinten (Abkürzung): dieselbe Strecke');
    // Gegenbeispiele bleiben ungleich: Parallelweg 100 und 200 m daneben, Gegenrichtung ist gleich, Teilstück 70 %, Strecke 1,5 km länger, andere Form mit gleichem Start
    for (const d of [100, 200]) { const par = mk('s4', linie(ECK.map(([x, y]) => [x, y + d]), 9, 0, 84), 4); ok(gl(A, par) === false, 'Parallelweg ' + d + ' m daneben: nicht dieselbe Strecke'); }
    ok(gl(A, mk('s5', linie(ECK, 9, 3, 85).reverse(), 5)) === true, 'Gegenrichtung: weiter dieselbe Strecke');
    ok(gl(A, mk('s6', linie([[0, 0], [2000, 0], [2000, 1500], [4000, 1500], [4000, 2500]], 9, 3, 86), 6)) === false, 'Teilstück 70 %: nicht dieselbe Strecke');
    ok(gl(A, mk('s7', linie([[0, 0], [2000, 0], [2000, 1500], [3000, 1500], [3000, 3000], [1000, 3000]], 9, 3, 87), 7)) === false, 'Abkürzung mit anderem Weg (Deckung unter 90 %): nicht dieselbe Strecke');
    // Start und Ziel der KÜRZEREN Tour fern von der längeren (Strecke länger um 300 m Seitenarm an beiden Enden bei B, aber A beginnt nicht auf B): zählt nicht
    const seit = mk('s8', linie([[0, 600]].concat(ECK.slice(1), [[1000, 2400]]), 9, 3, 88), 8);      // beginnt 600 m neben A und endet 600 m daneben: weder Start noch Ziel liegen auf A
    ok(gl(A, seit) === false, 'Start der kürzeren Tour über 150 m neben der längeren: nicht dieselbe Strecke (' + gl(A, seit) + ')');
    // Gründe der Diagnosezeile: Start/Ziel zählen bei der kürzeren Tour
    const anf2 = mk('s9', linie([[-320, -240]].concat(ECK), 9, 3, 89), 9, { dist: A.dist * 1.04 }), w2 = await ST.warum(A, [A, anf2], laden);
    ok(w2.liste.length === 0, 'warum: Anfahrt 400 m zählt jetzt mit, kein Grund (' + JSON.stringify(w2.liste.map(e => e.gruende)) + ')');
    // Touren ohne Zeitstempel mit Datum (z. B. Meine Touren)
    const z1 = mk('t1', linie(ECK, 9, 3, 91), 20, { timed: false, created: T0 + 300 * 86400000 }), z2 = mk('t2', linie(ECK, 9, 3, 92), 30, { timed: false, created: T0 + 301 * 86400000 });
    ok(ST.zaehlt(z1) && !SG.zaehlt(z1), 'zeitlose Tour mit Datum zählt für Strecken, nicht für „schon gelaufen“');
    ok(!ST.zaehlt(mk('t3', linie(ECK, 9, 3, 93), 20, { timed: false, start: 0 })) && !ST.zaehlt(mk('t3', linie(ECK, 9, 3, 93), 20, { timed: false, start: NaN })) && !ST.zaehlt(mk('t3', linie(ECK, 9, 3, 93), 20, { timed: false, start: undefined })), 'ohne Datum zählt nicht');
    const jetztT = mk('t4', linie(ECK, 9, 3, 94), 20, { timed: false }); jetztT.created = jetztT.start + 12;
    ok(!ST.zaehlt(jetztT) && ST.selbstGrund(jetztT) === 'ohne Zeiten', 'ohne Zeitstempel in der Datei: Start = Anlegezeit ist kein Datum, zählt nicht');
    ok(!ST.zaehlt(mk('t5', linie(ECK, 9, 3, 95), 20, { timed: false, hidden: true })) && !ST.zaehlt(mk('t5', linie(ECK, 9, 3, 95), 20, { timed: false, status: 'planned' })), 'zeitlos ausgeblendet / geplant zählt nicht');
    ok(ST.selbstGrund(z1) === '' && ST.selbstGrund(mk('t6', linie(ECK, 9, 3, 96), 20, { timed: false, start: 0 })) === 'ohne Zeiten', 'selbstGrund: „ohne Zeiten“ nur ohne Datum');
    let rz = await ST.berechne([A, z1], laden), az = ST.auswerten(rz.gruppen, [A, z1]);
    ok(rz.gruppen.length === 1 && az.gruppen.length === 1 && az.gruppen[0].n === 2, 'Tour mit Zeiten + zeitlose Tour mit Datum: 2-mal gemacht');
    rz = await ST.berechne([z1, z2], laden); az = ST.auswerten(rz.gruppen, [z1, z2]);
    ok(az.gruppen.length === 1 && az.gruppen[0].n === 2 && az.gruppen[0].schnellste === null || az.gruppen[0].schnellste, 'zwei zeitlose Touren an verschiedenen Tagen: 2-mal');
    // derselbe Kalendertag (zeitlos) zählt als EIN Lauf – auch gegen eine Tour mit Zeiten; zweimal importiert
    const z1b = mk('t1b', linie(ECK, 9, 3, 97), 20, { timed: false, start: z1.start + 2 * 3600000, created: T0 + 302 * 86400000 });
    rz = await ST.berechne([z1, z1b], laden); az = ST.auswerten(rz.gruppen, [z1, z1b]);
    ok(rz.gruppen.length === 1 && az.gruppen.length === 0, 'zwei zeitlose Touren am selben Kalendertag: ein Lauf, nichts zum Anzeigen');
    const am = mk('t7', linie(ECK, 9, 3, 98), 20, { start: new Date(new Date(z1.start).getFullYear(), new Date(z1.start).getMonth(), new Date(z1.start).getDate(), 6).getTime() });
    rz = await ST.berechne([am, z1], laden); az = ST.auswerten(rz.gruppen, [am, z1]);
    ok(az.gruppen.length === 0 && ST.laeufe([am, z1]).length === 1 && ST.laeufe([am, z1])[0].tour.id === 't7', 'zeitlose Tour am Tag einer Tour mit Zeiten: ein Lauf (Tour mit Zeiten steht dafür)');
    // „selbe Aufnahme“ (Zeiten überlappen) nur, wenn beide Zeiten haben: zeitlose Touren mit nahem Start an verschiedenen Tagen zählen getrennt
    const n1 = mk('n1', linie(ECK, 9, 3, 99), 40, { timed: false, created: T0 + 400 * 86400000 }), n2 = mk('n2', linie(ECK, 9, 3, 100), 40, { timed: false, created: T0 + 401 * 86400000, start: n1.start + 86400000 + 60000 });
    ok(ST.laeufe([n1, n2]).length === 2, 'zeitlose Touren an zwei Tagen (auch kurz nach Mitternacht): zwei Läufe');
    const ws = await ST.warum(z1, [z1, A], laden); ok(ws.selbst === '' && ws.liste.length === 0, 'warum: zeitlose Tour mit Datum zählt selbst mit');
    const wz = await ST.warum(A, [A, mk('t8', linie(ECK, 9, 3, 101), 20, { timed: false, start: 0 })], laden);
    ok(wz.liste.length === 1 && wz.liste[0].gruende[0] === 'ohne Zeiten', 'warum: „ohne Zeiten“ nur noch ohne Datum');
    // Signatur reagiert auf zeitlose Touren mit Datum
    ok(ST.signatur([A, z1]) !== ST.signatur([A]) && ST.signatur([A, jetztT]) === ST.signatur([A]), 'Signatur: zeitlose Tour mit Datum zählt mit, ohne Datum nicht');
  }
  // 8. Messung mit 2000 synthetischen Touren: 1200 einzelne, bis zu 800 auf 200 Strecken mit 2 bis 9 Läufen (Startplätze geteilt, Hälfte der Läufe teils in Gegenrichtung)
  {
    const rnd = mulberry(12345, 0);
    const plaetze = Array.from({ length: 25 }, () => [rnd() * 40000, rnd() * 40000]);
    const route = () => { let [x, y] = plaetze[Math.floor(rnd() * plaetze.length)], a = rnd() * 6.28; const v = [[x, y]]; const k = 4 + Math.floor(rnd() * 5); for (let i = 0; i < k; i++) { a += (rnd() - 0.5) * 2.2; const l = 500 + rnd() * 1200; x += Math.cos(a) * l; y += Math.sin(a) * l; v.push([x, y]); } return v; };
    const tours = [], plan = [];
    const lauf = (xy, id, tag, rueck, seed) => { const gen = () => linie(rueck ? xy.slice().reverse() : xy, 6 + (seed % 7), 4, seed); const t = mk(id, gen(), tag); t._pts = null; t._gen = gen; return t; };
    for (let i = 0; i < 1200; i++) tours.push(lauf(route(), 'e' + i, i % 700, false, 1000 + i));
    for (let i = 0; i < 200; i++) { const xy = route(), k = 2 + Math.floor(rnd() * 8), ids_ = []; for (let j = 0; j < k && tours.length < 2000; j++) { const t = lauf(xy, 's' + i + '_' + j, (i * 7 + j * 41) % 900, j % 3 === 1, 5000 + i * 10 + j); tours.push(t); ids_.push(t.id); } if (ids_.length > 1) plan.push(ids_); }
    const lade2 = t => Promise.resolve(t._gen());
    const gesamt = tours.length, t1 = cpu(); r = await ST.berechne(tours, lade2); const dauer = cpu() - t1;
    { const pl = new Set(plan.map(x => x.slice().sort().join('+'))); const extra = r.gruppen.filter(x => !pl.has(x.slice().sort().join('+'))); if (extra.length) console.log('Extra:', JSON.stringify(extra.slice(0, 6)), 'fehlend:', plan.filter(x => !r.gruppen.some(y => y.slice().sort().join('+') === x.slice().sort().join('+'))).length); }
    ok(grp(r) === plan.map(x => x.slice().sort().join('+')).sort().join(' | '), gesamt + ' Touren: genau die ' + plan.length + ' geplanten Strecken gefunden (' + r.gruppen.length + ' Gruppen)');
    /* „Längster Block ohne Pause“ ist Wanduhr-Zeit (so spürt es die Oberfläche): ein Prozess, der mitten im Block vom Betriebssystem verdrängt wird, misst bei hoher Last ein Vielfaches.
       Ein echter Fehler (zu großer Block) zeigt sich in jedem Lauf, eine Verdrängung nur in einzelnen – deshalb gilt der kleinste Wert aus bis zu fünf Läufen (Schwelle unverändert 80 ms). */
    let scheibe = r.laengsteScheibe; for (let v = 0; v < 4 && scheibe >= 80; v++) scheibe = Math.min(scheibe, (await ST.berechne(tours, lade2)).laengsteScheibe);
    ok(dauer < 20000 && scheibe < 80, gesamt + ' Touren: ' + dauer + ' ms CPU, längster Block ohne Pause ' + scheibe + ' ms (erster Lauf ' + r.laengsteScheibe + ' ms)');
    console.log('Strecken-Messung: ' + gesamt + ' Touren in ' + dauer + ' ms (Rechnung ' + r.ms + ' ms), Strecken geladen ' + r.geladen + ', Kandidatenpaare ' + r.paare + ', geprüft ' + r.geprueft + ', längster Block ohne Pause ' + r.laengsteScheibe + ' ms, Gruppen ' + r.gruppen.length);
    const neu = lauf(route(), 'neu1', 5, false, 99999), t2 = cpu(), r2 = await ST.berechne(tours.concat([neu]), lade2, { vorher: r }), d2_ = cpu() - t2;
    ok(r2.inkrementell && grp(r2) === grp(r) && d2_ < dauer / 2 + 50, 'eine neue Tour dazu: ' + d2_ + ' ms statt ' + dauer + ' ms');
    console.log('Strecken-Messung: eine neue Tour dazu ' + d2_ + ' ms (inkrementell, ' + r2.geprueft + ' Paare)');
  }
  // 2.47.0: Beschreibung und Bilder der Buchtouren (calc-fuehrer-text.js) und Austausch mit Meine Touren 3.101.0 (Felder beschreibung/bilder; echte Datei aus Meine Touren als Vorlage)
  { const FT = require(W + 'calc-fuehrer-text.js'), FD = require(W + 'calc-fuehrer-datei.js'), FuL = require(W + 'calc-fuehrer.js'), fs = require('fs');
    // Text bereinigen wie Meine Touren (text_sauber)
    ok(FT.textSauber('a\r\nb\rc \x07\x00d\n\n\n\n  e  \n') === 'a\nb\nc d\n\n  e' && FT.textSauber(null) === '' && FT.textSauber('x'.repeat(30000)).length === FT.TEXT_MAX, 'Text: Zeilenenden, Steuerzeichen, Leerzeilen, Länge');
    // Abschnitte: Überschriften in Großbuchstaben, Einstieg, „Quellen“, Kopfzeile entfällt, Fallback ohne Überschrift
    const T = '01 – Testtour Alpha\nEin schöner Einstieg.\n\nTIPPS UND BESONDERHEITEN\n- Rast an der Quelle\n\nSTART UND ANREISE (laut Broschüre)\nParken: Wanderparkplatz\n\nQUELLEN\n- https://example.org/alpha';
    const ab = FT.abschnitte(T, 'Testtour Alpha');
    ok(ab.length === 4 && ab[0].titel === '' && ab[0].text === 'Ein schöner Einstieg.' && ab[1].titel === 'Tipps und Besonderheiten' && ab[2].titel === 'Start und Anreise (laut Broschüre)' && ab[3].quellen && ab[3].titel === 'Quellen' && !ab[1].quellen, 'Abschnitte: Einstieg, Überschriften lesbar, Quellen: ' + JSON.stringify(ab.map(a => a.titel)));
    ok(FT.abschnitte('Nur Fließtext ohne Überschrift.', 'x').length === 1 && FT.abschnitte('Nur Fließtext ohne Überschrift.', 'x')[0].titel === '' && FT.abschnitte('', 'x').length === 0, 'Fallback: ein Abschnitt, leer: keiner');
    const q = FT.abschnitte('Einstieg\n\nQuelle: https://x.example', 'x'); ok(q.length === 2 && q[1].quellen && q[1].titel === 'Quellen' && q[0].text === 'Einstieg', 'Schlusszeile „Quelle: …“ wird zum Abschnitt „Quellen“');
    ok(FT.ueberschrift('TIPPS') === true && FT.ueberschrift('Tipps') === false && FT.ueberschrift('LÄNGE: 8 KM') === false && FT.ueberschrift('- LISTE') === false && FT.ueberschrift('ABC') === false && FT.ueberschrift('GUT.') === false, 'Überschriften-Erkennung');
    ok(FT.treffer('Rast an der Wasserquelle bei Köln', 'KOLN') && FT.treffer('Straße', 'strasse') && !FT.treffer('abc', 'a') && !FT.treffer('', 'abc'), 'Suche: ohne Groß/Klein und Akzente, mindestens 2 Zeichen');
    // Einträge: Importstand, „von dir geändert“, Wiederherstellen, nur Leeres füllen
    const e1 = FT.fuelleText(undefined, 'Aus dem Import'); ok(e1.t === 'Aus dem Import' && e1.o === 'Aus dem Import' && e1.e === 0, 'Import füllt leeren Eintrag (Stand gemerkt)');
    ok(FT.fuelleText(e1, 'Anderer Text') === null && FT.fuelleText({ t: '', e: 1 }, 'x') === null && FT.fuelleText({ t: '   ' }, 'x').t === 'x' && FT.fuelleText(null, '  ') === null, 'Import überschreibt nie: vorhandener oder bearbeiteter Text bleibt; leerer Text füllt nichts');
    const e2 = FT.setzeText(e1, 'Meine Fassung'); ok(e2.e === 1 && e2.o === 'Aus dem Import' && FT.kannWieder(e2), 'Bearbeitet: Kennzeichen, Importstand bleibt');
    ok(FT.setzeText(e2, 'Aus dem Import').e === 0 && !FT.kannWieder(FT.setzeText(e2, 'Aus dem Import')), 'Text wie im Import: wieder unverändert');
    ok(FT.stelleWieder(e2).t === 'Aus dem Import' && FT.stelleWieder(e2).e === 0 && FT.stelleWieder({ t: 'x', e: 1 }) === null, 'Wiederherstellen nur mit Importstand');
    ok(FT.setzeText(null, 'Eigener Text').e === 1 && FT.setzeText(null, 'Eigener Text').o === undefined && FT.setzeText(null, '  ') === null && FT.setzeText(e1, '').t === '', 'Eigener Text ohne Importstand; leer ohne Stand entfällt, mit Stand bleibt ein leerer, geänderter Eintrag');
    ok(FT.mischeText({ t: { a: { t: 'mein', e: 1 } } }, { t: { a: { t: 'fremd', o: 'fremd', e: 0 }, b: { t: 'neu', o: 'neu', e: 0 } }, b: { t: 'Buch', e: 0 } }).wert.t.a.t === 'mein', 'Sicherung: vorhandener Text bleibt');
    { const m = FT.mischeText({ t: { a: { t: 'mein', e: 1 } } }, { t: { a: { t: 'fremd', e: 0 }, b: { t: 'neu', o: 'neu', e: 0 } }, b: { t: 'Buch', e: 0 } }); ok(m.geaendert && m.wert.t.b.t === 'neu' && m.wert.b.t === 'Buch' && !FT.mischeText(m.wert, m.wert).geaendert, 'Sicherung: leere Stellen werden gefüllt (Buchtext auch), nochmal ändert nichts'); }
    // Bilder: Grenzen, Reihenfolge
    const bild = n => 'data:image/jpeg;base64,' + 'A'.repeat(n);
    ok(FT.istAdresse(bild(100)) && !FT.istAdresse('data:image/gif;base64,AAAA') && !FT.istAdresse('data:image/jpeg;base64,') && !FT.istAdresse('http://x') && !FT.istAdresse(5) && !FT.istAdresse(bild(FT.IMPORT_BILD_ZEICHEN)) && FT.istAdresse('data:image/png;base64,AAAA') && FT.istAdresse('data:image/webp;base64,AAAA'), 'Bild-Adressen: JPEG/PNG/WebP, Größe');
    ok(FT.platzFuer([1, 2, 3, 4, 5, 6], 0, 10) !== null && FT.platzFuer([1], 0, 10) === null && FT.platzFuer([], FT.GESAMT_ZEICHEN - 5, 10) !== null && FT.platzFuer([], 0, 10) === null, 'höchstens 6 Bilder je Buchtour, Gesamtgrenze');
    ok(FT.verschiebe(['a', 'b', 'c'], 1, -1).join() === 'b,a,c' && FT.verschiebe(['a', 'b', 'c'], 0, -1).join() === 'a,b,c' && FT.verschiebe(['a', 'b', 'c'], 2, 1).join() === 'a,b,c' && FT.verschiebe(['a', 'b', 'c'], 1, 1).join() === 'a,c,b' && FT.entferne(['a', 'b', 'c'], 0).join() === 'b,c', 'Bilder verschieben und entfernen (das erste ist das Titelbild)');
    ok(FT.mischeBilder({ a: [bild(10)] }, { a: [bild(20)], b: [bild(30), 'kaputt'] }).wert.a.length === 1 && FT.mischeBilder({ a: [bild(10)] }, { b: [bild(30), 'kaputt'] }).wert.b.length === 1 && !FT.mischeBilder({ a: [bild(10)] }, { a: [bild(20)] }).geaendert, 'Sicherung: Bilder füllen nur Buchtouren ohne Bilder');
    // ZIP: Ordner je Buchtour
    const zn = ['00-Übersicht.txt', '01 - Eins/Beschreibung.txt', '01 - Eins/Eins.gpx', '01 - Eins/Titelbild.jpg', '01 - Eins/zweites.png', '02 - Zwei/Zwei.gpx', '02 - Zwei/Notizen.txt', '03 - Drei/a.gpx', '03 - Drei/b.gpx', '03 - Drei/Beschreibung.txt', 'Titelbild.jpg', '__MACOSX/01 - Eins/._Beschreibung.txt', '.versteckt/x.txt'];
    const zz = FT.zipZuordnung(zn);
    ok(zz.buchtext === '00-Übersicht.txt' && zz.touren['01 - Eins/Eins.gpx'].text === '01 - Eins/Beschreibung.txt' && zz.touren['01 - Eins/Eins.gpx'].bilder.join() === '01 - Eins/Titelbild.jpg,01 - Eins/zweites.png' && zz.touren['02 - Zwei/Zwei.gpx'].text === '02 - Zwei/Notizen.txt' && !zz.touren['03 - Drei/a.gpx'] && !FT.zipZuordnung(['lose.gpx', 'Beschreibung.txt', 'Titelbild.jpg']).touren['lose.gpx'] && zz.imTourordner.has('01 - Eins/Titelbild.jpg') && !zz.imTourordner.has('Titelbild.jpg'), 'ZIP: Material je Tourordner (nur bei genau einer GPX-Datei), Buchtext, lose Dateien gehören dem Buch: ' + JSON.stringify(zz.touren));
    ok(FT.textLesen(new Uint8Array(Buffer.from('Grüße', 'utf8'))) === 'Grüße' && FT.textLesen(new Uint8Array([0xef, 0xbb, 0xbf, 0x41])) === 'A' && FT.textLesen(new Uint8Array([0x47, 0x72, 0xfc, 0xdf, 0x65])) === 'Grüße', 'Textdatei: UTF-8 (mit/ohne Kennzeichen) oder Windows-1252');

    /* ---------- Austauschdatei: echte Datei aus Meine Touren 3.101.0 (hiw: Hiwweltouren Rheinhessen, 14 Buchtouren mit Beschreibung und Bild, Buchtext, Titelbild) ---------- */
    const roh = fs.readFileSync(__dirname + '/data/mt-3.101.0-wanderfuehrer.json', 'utf8'), mt = JSON.parse(roh);
    ok(/3\.101\.0/.test(mt.app) && mt.buecher[0].touren.every(t => t.beschreibung && t.bilder.length === 1 && /^data:image\/jpeg;base64,/.test(t.bilder[0])) && mt.buecher[0].beschreibung, 'Vorlage ist ein echter Export von Meine Touren 3.101.0 mit bilder=1');
    const d = FD.lies(roh), bk = d.buecher[0];
    ok(d.buecher.length === 1 && bk.touren.length === 14 && d.defekt === 0 && d.bilderWeg === 0 && bk.touren.every(t => t.beschr.length > 100 && t.bilder.length === 1) && bk.beschr.length > 100 && bk.cover, 'lies: Beschreibungen, Bilder, Buchtext, Titelbild aus der echten Datei');
    ok(bk.touren[0].beschr === FT.textSauber(mt.buecher[0].touren[0].beschreibung) && bk.touren[0].bilder[0] === mt.buecher[0].touren[0].bilder[0], 'lies: Text und Bild unverändert');
    let id0 = 0; const neueId = () => 'nid' + (++id0);
    const leerPlan = FD.plane([], d, {}, neueId, { standard: 'skip' });
    ok(leerPlan.nNeu === 1 && leerPlan.nTouren === 14 && leerPlan.nBeschr === 15 && leerPlan.nBilder === 14 && leerPlan.texte.length === 14 && leerPlan.bilder.length === 14 && leerPlan.buchtexte.length === 1 && /15 Beschreibungen/.test(FD.zusammenfassung(leerPlan)) && /14 Bilder/.test(FD.zusammenfassung(leerPlan)), 'Plan in leeres Gerät: ' + FD.zusammenfassung(leerPlan));
    ok(leerPlan.texte.every(x => x.id === leerPlan.neu[0].buch.id && leerPlan.neu[0].buch.touren.some(t => t.id === x.tour)), 'Texte und Bilder tragen Buch und Buchtour des neuen Buchs');
    // alte Datei ohne die neuen Felder und mit unbekannten Feldern: läuft unverändert
    const alt = JSON.parse(roh); alt.buecher[0].touren.forEach(t => { delete t.beschreibung; delete t.bilder; t.mt_id = 5; t.unbekannt = { x: 1 }; }); delete alt.buecher[0].beschreibung; alt.zusatz = [1];
    const da = FD.lies(alt), pa = FD.plane([], da, {}, neueId, { standard: 'skip' });
    ok(da.buecher[0].touren.length === 14 && da.buecher[0].touren.every(t => t.beschr === '' && t.bilder.length === 0) && pa.nBeschr === 0 && pa.nBilder === 0 && pa.nTouren === 14 && !/Beschreibung|\bBilder?\b/.test(FD.zusammenfassung(pa)), 'Datei ohne die Felder: unverändert, keine Beschreibung/Bild in der Vorschau: ' + FD.zusammenfassung(pa));
    // Import füllt NUR Leeres
    const lokalBuch = { id: bk.id || 'lok1', name: bk.name, created: 1, next: 14, cover: 0, touren: leerPlan.neu[0].buch.touren.map(t => Object.assign({}, t)) };
    const t0 = lokalBuch.touren[0].id, t1 = lokalBuch.touren[1].id, t2 = lokalBuch.touren[2].id, t3 = lokalBuch.touren[3].id;
    const lokalText = { [lokalBuch.id]: { t: { [t0]: { t: 'MEIN TEXT', o: 'alt', e: 1 }, [t1]: { t: 'Vom Import', o: 'Vom Import', e: 0 }, [t2]: { t: '', e: 1 }, [t3]: { t: '   ', e: 0 } }, b: { t: 'Mein Buchtext', e: 1 } } };
    const lokalBilder = { [lokalBuch.id]: { [t0]: 2, [t1]: 1 } };
    const fp = FD.plane([lokalBuch], d, {}, neueId, { standard: 'merge', lokalText, lokalBilder });
    const fx = new Set(fp.texte.map(x => x.tour)), bx = new Set(fp.bilder.map(x => x.tour));
    ok(!fx.has(t0) && !fx.has(t1) && !fx.has(t2) && fx.has(t3) && fx.size === 11 && fp.buchtexte.length === 0, 'Texte: bearbeiteter, vorhandener und von dir geleerter Text bleiben; leerer Text wird gefüllt (' + fx.size + ' von 14, Buchtext bleibt)');
    ok(!bx.has(t0) && !bx.has(t1) && bx.has(t2) && bx.size === 12 && fp.nBilder === 12 && fp.nBeschr === 11 && fp.nTouren === 0 && fp.schon === 14, 'Bilder: nur Buchtouren ohne Bilder (' + bx.size + ' von 14); nichts Neues an Buchtouren');
    { const vor = FD.plane([lokalBuch], d, {}, neueId, { standard: 'skip', lokalText, lokalBilder });
      ok(vor.buecher.zusammengefuehrt === 1 && vor.nBeschr === 11 && vor.zuordnung[0].doppelt.material === true && vor.zuordnung[0].wahl === 'merge', 'bringt die Datei Beschreibungen/Bilder für Leeres mit, ist „Zusammenführen“ vorgewählt');
      ok(FD.plane([lokalBuch], d, {}, neueId, { standard: 'skip', dub: { 0: 'skip' }, lokalText, lokalBilder }).nBeschr === 0, 'Buch ausdrücklich übersprungen: nichts gefüllt');
      const voll2 = {}; voll2[lokalBuch.id] = { t: Object.fromEntries(lokalBuch.touren.map(t => [t.id, { t: 'da', e: 1 }])), b: { t: 'da', e: 1 } };
      const nichts = FD.plane([lokalBuch], d, {}, neueId, { standard: 'skip', lokalText: voll2, lokalBilder: { [lokalBuch.id]: Object.fromEntries(lokalBuch.touren.map(t => [t.id, 1])) } });
      ok(nichts.zuordnung[0].wahl === 'skip' && nichts.zuordnung[0].doppelt.material === false && nichts.nBeschr === 0, 'alles schon da: Vorgabe bleibt „Überspringen“'); }
    const voll = FD.plane([], d, {}, neueId, { standard: 'skip', bilderPlatz: 100000 }); ok(voll.bilderVoll > 0 && voll.nBilder < 14 && /Bild/.test(FD.zusammenfassung(voll)), 'Speicher fast voll: Bilder bleiben draußen und werden gezählt (' + voll.nBilder + ' kommen, ' + voll.bilderVoll + ' nicht)');
    // kaputte Felder
    const kaputt = JSON.parse(roh); const k0 = kaputt.buecher[0].touren;
    k0[0].beschreibung = 42; k0[1].beschreibung = 'x'.repeat(30000); k0[2].beschreibung = 'A\r\nB\x07C'; k0[3].bilder = 'kein Array'; k0[4].bilder = ['data:text/html;base64,AAAA', 7, null, bild(400000), 'data:image/gif;base64,AAAA', 'data:image/png;base64,iVBORw0KGgo='];
    k0[5].bilder = Array.from({ length: 9 }, () => bild(50)); kaputt.buecher[0].beschreibung = { a: 1 };
    const dk = FD.lies(kaputt), tk = dk.buecher[0].touren;
    ok(tk[0].beschr === '' && tk[1].beschr.length === FT.TEXT_MAX && tk[2].beschr === 'A\nBC' && tk[3].bilder.length === 0 && tk[4].bilder.length === 1 && tk[4].bilder[0].startsWith('data:image/png') && tk[5].bilder.length === FT.BILD_MAX && dk.buecher[0].beschr === '' && dk.bilderWeg === 5 + 3, 'kaputte Felder: Text gekürzt/bereinigt, nur gültige Bilder, höchstens 6 je Buchtour, Rest gezählt (' + dk.bilderWeg + ')');
    // große Datei: Gesamtgrenze der Bilder (60 Mio. Zeichen)
    { const gross = { format: 'tourentagebuch-wanderfuehrer', version: 1, buecher: [{ name: 'Groß', touren: [] }] };
      const pk = FuL.packe(Array.from({ length: 5 }, (_, k) => ({ lat: 47 + k * 0.001, lon: 11, ele: 500 })));
      for (let i = 0; i < 60; i++) gross.buecher[0].touren.push({ id: 't' + i, ord: i, title: 'Tour ' + i, km: 1 + i, up: 1, f: '', pts: pk, bilder: Array.from({ length: 6 }, () => bild(190000)) });
      const dg = FD.lies(JSON.stringify(gross)), nb = dg.buecher[0].touren.reduce((a, t) => a + t.bilder.length, 0), z = dg.buecher[0].touren.reduce((a, t) => a + t.bilder.reduce((s2, u) => s2 + u.length, 0), 0);
      ok(dg.buecher[0].touren.length === 60 && z <= FT.EXPORT_GESAMT && nb === Math.floor(FT.EXPORT_GESAMT / (190000 + 23)) && dg.bilderWeg === 360 - nb, 'große Datei: alle Bilder zusammen höchstens 60 Mio. Zeichen (' + nb + ' von 360 Bildern, ' + Math.round(z / 1e6) + ' Mio.)'); }
    // Export: Beschreibungen immer, Bilder nur mit der Liste; Felder wie in Meine Touren
    const bchr = { id: 'b1', name: 'Buch', created: 1, next: 2, cover: 0, touren: [{ id: 't0', ord: 0, title: 'Eins', km: 5, up: 100, la: 47, lo: 11, bb: [47, 11, 47.1, 11.1], n: 5, f: '' }, { id: 't1', ord: 1, title: 'Zwei', km: 6, up: 50, la: 47, lo: 11, bb: [47, 11, 47.1, 11.1], n: 5, f: '' }] };
    const pts = { b1: { t0: FuL.packe(Array.from({ length: 5 }, (_, k) => ({ lat: 47 + k * 0.001, lon: 11, ele: 500 }))), t1: FuL.packe(Array.from({ length: 5 }, (_, k) => ({ lat: 47.1 + k * 0.001, lon: 11, ele: 500 }))) } };
    const texte = { b1: { t: { t0: { t: 'Text eins', e: 1 }, t1: { t: '   ' } }, b: { t: 'Buchtext' } } }, bilder = { b1: { t0: [bild(100), 'kaputt', bild(200)], t1: [] } };
    const ex1 = FD.exportiere([bchr], pts, {}, {}, { texte }), ex2 = FD.exportiere([bchr], pts, {}, {}, { texte, bilder });
    ok(ex1.buecher[0].touren[0].beschreibung === 'Text eins' && !('beschreibung' in ex1.buecher[0].touren[1]) && ex1.buecher[0].beschreibung === 'Buchtext' && !('bilder' in ex1.buecher[0].touren[0]) && ex1.version === 1, 'Export ohne Bilder: Beschreibungen mit, keine Bilder, Version 1');
    ok(ex2.buecher[0].touren[0].bilder.length === 2 && !('bilder' in ex2.buecher[0].touren[1]), 'Export mit Bildern: nur gültige, leere Listen entfallen');
    ok(!('beschreibung' in FD.exportiere([bchr], pts, {}, {}, {}).buecher[0].touren[0]) && !('beschreibung' in FD.exportiere([bchr], pts, {}, {}, {}).buecher[0]), 'Export ohne Beschreibungen: wie vor 2.47.0');
    // Rundlauf Meine Touren → Tagebuch → Meine-Touren-Format: alles, was ankommt, geht auch wieder hinaus
    { const ls = {}, lb = {};
      leerPlan.texte.forEach(x => { (ls[x.id] = ls[x.id] || { t: {} }).t[x.tour] = FT.fuelleText(null, x.text); }); leerPlan.buchtexte.forEach(x => { (ls[x.id] = ls[x.id] || { t: {} }).b = FT.fuelleText(null, x.text); });
      leerPlan.bilder.forEach(x => { (lb[x.id] = lb[x.id] || {})[x.tour] = x.uris; });
      const buch = leerPlan.neu[0].buch, ptsN = { [buch.id]: leerPlan.neu[0].pts };
      const aus = FD.exportiere([buch], ptsN, {}, {}, { texte: ls, bilder: lb }), rd = FD.lies(aus);
      ok(rd.buecher[0].touren.length === 14 && rd.buecher[0].touren.every((t, i) => t.beschr === d.buecher[0].touren[i].beschr && t.bilder.join() === d.buecher[0].touren[i].bilder.join()) && rd.buecher[0].beschr === d.buecher[0].beschr && rd.bilderWeg === 0, 'Rundlauf: Texte und Bilder kommen unverändert zurück');
      ok(aus.buecher[0].touren.every((t, i) => t.title === mt.buecher[0].touren[i].title && t.km === mt.buecher[0].touren[i].km && Object.keys(t).every(k => ['id', 'ord', 'title', 'km', 'up', 'f', 'pts', 'beschreibung', 'bilder', 'gewandert'].includes(k))), 'Rundlauf: nur bekannte Felder, Titel und Länge wie in der Vorlage');
      // zweiter Import derselben Datei: nichts Neues
      const zw = FD.plane([Object.assign({}, buch)], rd, {}, neueId, { standard: 'merge', lokalText: ls, lokalBilder: Object.fromEntries(Object.entries(lb).map(([b2, m]) => [b2, Object.fromEntries(Object.entries(m).map(([t, u]) => [t, u.length]))])) });
      ok(zw.nBeschr === 0 && zw.nBilder === 0 && zw.nTouren === 0, 'derselbe Import noch einmal: keine Beschreibung und kein Bild kommt dazu'); }
    // Bücher zusammenführen: Texte und Bilder wandern mit
    { const ab2 = FT.abbildAus({ t0: { neu: 't5', mit: undefined }, t1: { neu: null, mit: 't2' }, t2: { neu: null, mit: null } }); ok(ab2.t0 === 't5' && ab2.t1 === 't2' && !('t2' in ab2), 'Abbildung der Buchtouren beim Zusammenführen');
      const rt = FT.uebertrageText({ t: { t2: { t: 'bleibt', e: 1 } } }, { t: { t0: { t: 'wandert', o: 'wandert', e: 0 }, t1: { t: 'fällt weg', e: 0 } }, b: { t: 'Buchtext Quelle' } }, ab2);
      ok(rt.wert.t.t5.t === 'wandert' && rt.wert.t.t2.t === 'bleibt' && rt.wert.b.t === 'Buchtext Quelle' && rt.geaendert, 'Texte wandern mit, Vorhandenes bleibt, Buchtext nur wenn das Ziel keinen hat');
      const rb = FT.uebertrageBilder({ t2: [bild(10)] }, { t0: [bild(20)], t1: [bild(30)] }, ab2); ok(rb.wert.t5.length === 1 && rb.wert.t2.length === 1 && rb.wert.t2[0] === bild(10), 'Bilder wandern mit, vorhandene bleiben'); }
  }
  // 2.48.0: Eigener Wanderführer (calc-fuehrer-eigen.js): Region/Sportart/Bewertung, Vorschlag, Neue Touren, Beschreibung, Bilder, Austausch mit Meine Touren 3.102.0 (echte Datei als Vorlage)
  { const FE = require(W + 'calc-fuehrer-eigen.js'), FD = require(W + 'calc-fuehrer-datei.js'), FuL = require(W + 'calc-fuehrer.js'), fs = require('fs');
    // Region: Werte wie in Meine Touren
    ok(FE.regionWert('Mallorca') === 'g:mallorca' && FE.regionWert('La Réunion') === 'g:reunion' && FE.regionWert('Bayern') === 's|Deutschland|Bayern' && FE.regionWert('Tirol') === 's|Österreich|Tirol' && FE.regionWert('Frankreich') === 'c|Frankreich' && FE.regionWert('') === '', 'Region: Insel g:, Bundesland s|, Land c|');
    ok(Object.keys(FE.INSELN).length === 16 && FE.regionName('g:teneriffa', '') === 'Teneriffa' && FE.regionName('g:pfaelzerwald', 'Pfälzerwald') === 'Pfälzerwald' && FE.regionName('s|Österreich|Tirol', '') === 'Tirol' && FE.regionName('c|Spanien', '') === 'Spanien', 'Region: Anzeigename');
    ok(FE.regionPasst('c|Spanien', 'Mallorca') && FE.regionPasst('c|Deutschland', 'Bayern') && FE.regionPasst('c|Deutschland', 'Deutschland') && !FE.regionPasst('c|Deutschland', 'Tirol') && FE.regionPasst('s|Deutschland|Bayern', 'Bayern') && !FE.regionPasst('s|Deutschland|Bayern', 'Hessen') && FE.regionPasst('g:mallorca', 'Mallorca') && !FE.regionPasst('g:mallorca', 'Menorca') && FE.regionPasst('', 'irgendwo') && !FE.regionPasst('g:pfaelzerwald', 'Rheinland-Pfalz') && !FE.regionPasst('c|Spanien', ''), 'Region: passt (Land umfasst Inseln und Bundesländer, fremdes Gebiet nie)');
    ok(FE.pruefbar('') && FE.pruefbar('g:mallorca') && FE.pruefbar('c|X') && !FE.pruefbar('g:pfaelzerwald'), 'Region: prüfbar nur bekannte Werte');
    // Auswahl lesen/schreiben
    ok(FE.minText(5) === '5 Sterne' && FE.minText(4) === 'ab 4 Sternen' && FE.minText(1) === 'ab 1 Stern' && FE.minOk('x') === 4 && FE.minOk(9) === 5 && FE.minOk(0) === 1, 'Mindestbewertung: Text und Grenzen');
    const al = FE.auswahlLesen({ region: 'g:pfaelzerwald', regionName: 'Pfälzerwald', sports: ['hike', 'a b', 3, 'hike'], minSterne: 4, erstellt: '2026-01-02' });
    ok(al && al.region === 'g:pfaelzerwald' && al.regionName === 'Pfälzerwald' && al.sports.join() === 'hike' && al.min === 4, 'Auswahl lesen: gültige Teile, doppelte und ungültige Sportarten weg');
    ok(FE.auswahlLesen({ region: '<b>', sports: ['hike'], minSterne: 4 }) === null && FE.auswahlLesen('kaputt') === null && FE.auswahlLesen(null) === null && FE.auswahlLesen([1]) === null && FE.auswahlLesen({ region: 'g:x', sports: ['a b', 3], minSterne: 99 }).min === 4 && FE.auswahlLesen({ region: 'g:x', sports: ['a b', 3], minSterne: 99 }).sports.length === 0 && FE.auswahlLesen({ region: 'c|' + 'x'.repeat(100) }) === null, 'Auswahl lesen: Ungültiges ergibt null bzw. Vorgaben (wie Meine Touren)');
    { const a = FE.neueAuswahl({ region: 'g:mallorca', sports: ['hike'], min: 5 }, Date.UTC(2026, 0, 5, 12), ['a', 'b']), ex = FE.auswahlExport(a);
      ok(a.regionName === 'Mallorca' && a.min === 5 && a.gesehen.join() === 'a,b' && ex.region === 'g:mallorca' && ex.minSterne === 5 && /^2026-01-0[56]$/.test(ex.erstellt) && !('gesehen' in ex) && !('ts' in ex), 'Auswahl: neu, Export ohne gesehen/ts mit Tag');
      ok(FE.auswahlExport(null) === null && FE.auswahlExport({ region: '<x>', sports: [], min: 3 }).region === '', 'Auswahl: Export ohne Auswahl null, ungültige Region fällt auf alle'); }
    // Vorschlag
    const ctx = { sterne: t => t.s, regionVon: t => t.reg, anzeige: s => (s === 'hiking' ? 'hike' : s), fotos: { a: 3 } };
    const T0 = 1700000000000, tr = [
      { id: 'a', name: 'Fünf alt', sport: 'hike', start: T0, dist: 9000, up: 300, dur: 7200, s: 5, reg: 'Mallorca', note: 'N' }, { id: 'b', name: 'Fünf neu', sport: 'hike', start: T0 + 5000, dist: 9000, up: 300, dur: 7200, s: 5, reg: 'Mallorca' },
      { id: 'c', name: 'Vier', sport: 'hiking', start: T0 + 9000, dist: 5000, s: 4, reg: 'Mallorca' }, { id: 'd', name: 'Drei', sport: 'hike', start: T0 + 9500, dist: 5000, s: 3, reg: 'Mallorca' },
      { id: 'e', name: 'Rad', sport: 'racebike', start: T0 + 9800, dist: 50000, s: 5, reg: 'Mallorca' }, { id: 'f', name: 'Anderswo', sport: 'hike', start: T0 + 9900, dist: 5000, s: 5, reg: 'Menorca' },
      { id: 'g', name: 'Ohne', sport: 'hike', start: T0 + 9950, dist: 5000, s: 0, reg: 'Mallorca' }, { id: 'h', name: 'Geplant', sport: 'hike', start: T0 + 1, dist: 5000, s: 5, reg: 'Mallorca', status: 'planned' },
      { id: 'i', name: 'Ausgeblendet', sport: 'hike', start: T0 + 2, dist: 5000, s: 5, reg: 'Mallorca', hidden: true }, { id: 'j', name: 'Ohne Strecke', sport: 'hike', start: T0 + 3, dist: 0, s: 5, reg: 'Mallorca' }].map(t => Object.assign({ bbox: [39, 2, 39.1, 2.1] }, t));
    { const k = FE.kandidaten(tr, { region: 'g:mallorca', sports: ['hike'], min: 4 }, ctx);
      ok(k.items.map(x => x.tour).join() === 'b,a,c' && k.ohneStrecke === 1, 'Vorschlag: Bewertung absteigend, dann neueste; 3 Sterne, Rad, andere Insel, ohne Bewertung, geplant, ausgeblendet, ohne Strecke draußen: ' + k.items.map(x => x.tour));
      const x = k.items[1]; ok(x.name === 'Fünf alt' && x.stars === 5 && x.km === 9 && x.up === 300 && x.dauer === 7200 && x.note === true && x.fotos === 3, 'Vorschlag: Eckdaten');
      ok(FE.kandidaten(tr, { region: 'g:mallorca', sports: ['hike'], min: 3 }, ctx).items.map(x => x.tour).join() === 'b,a,c,d' && FE.kandidaten(tr, { region: 'c|Spanien', min: 5 }, ctx).items.map(x => x.tour).join() === 'f,e,b,a' && FE.kandidaten(tr, { region: 'g:pfaelzerwald', min: 1 }, ctx).items.length === 0, 'Vorschlag: Mindestbewertung, Land umfasst Inseln, fremdes Gebiet findet nichts');
      ok(FE.suche(tr, 'FÜNF', ctx).map(x => x.tour).join() === 'b,a' && FE.eintraege(tr, ['d', 'a', 'zzz', 'h'], ctx).map(x => x.tour).join() === 'a,d', 'Weitere Tour: Suche ohne Groß/Klein, gewählte Touren in Listenreihenfolge'); }
    // Beschreibung, Name, Titelfoto
    ok(FE.beschreibung({ km: 12.34, up: 450, dauer: 12000, stars: 4, ts: new Date(2025, 4, 12).getTime() }, 'Meine Notiz.') === 'Strecke: 12,3 km | Aufstieg: 450 m | Dauer: 3:20 h | Bewertung: 4 von 5 Sternen | Datum: 12.05.2025\n\nMeine Notiz.' && FE.beschreibung({ km: 3, up: null, dauer: 0, stars: 0, ts: 0 }, '  ') === 'Strecke: 3,0 km', 'Beschreibung: Eckdaten und Notiz');
    ok(FE.buchname('Wandern', 'Pfälzerwald') === 'Beste Wandern – Pfälzerwald' && FE.buchname('', 'Mallorca') === 'Beste Touren – Mallorca' && FE.buchname('Radfahren', '') === 'Beste Radfahren' && FE.buchname('x'.repeat(100), 'y').length === 80, 'Buchname');
    { const ph = (id, ts, o) => Object.assign({ id: 'p' + id, ts, tour: 't' }, o || {}), fs6 = [ph(1, 1, { faces: 2 }), ph(2, 2), ph(3, 3), ph(4, 4), ph(5, 5), ph(6, 6), ph(7, 7), ph(8, 8, { video: true }), ph(9, 9, { fman: true })];
      const w = FE.fotoAuswahl(fs6, 6); ok(w.length === 6 && w[0].id === 'p2' && new Set(w.map(x => x.id)).size === 6 && !w.some(x => x.video) && !w.some(x => x.id === 'p9'), 'Fotos: Titelfoto ohne Person zuerst, verteilt, keine Videos, Personenfotos zuletzt: ' + w.map(x => x.id));
      ok(FE.fotoAuswahl(fs6, 2).length === 2 && FE.fotoAuswahl([], 6).length === 0 && FE.fotoAuswahl(fs6, 0).length === 0 && FE.fotoAuswahl(fs6, 99).length === 6 && FE.fotoAuswahl([ph(1, 1, { faces: 3 })], 6)[0].id === 'p1', 'Fotos: Anzahl begrenzt, auch nur Personenfotos'); }
    // Neue Touren: nie doppelt, Abgewähltes nicht noch einmal
    { const k = FE.kandidaten(tr, { region: 'g:mallorca', sports: ['hike'], min: 4 }, ctx).items, buch = { touren: [{ title: 'Fünf neu', km: 9, tour: 'b' }, { title: 'Fünf alt', km: 9 }], auswahl: { gesehen: ['c'] } };
      ok(FE.drin(k[0], buch) && FE.drin(k[1], buch) && !FE.drin(k[2], buch), 'drin: über Verknüpfung oder Titel und Länge');
      ok(FE.neue(k, buch).length === 0 && FE.neue(k, { touren: buch.touren, auswahl: { gesehen: [] } }).map(x => x.tour).join() === 'c' && FE.neue(k, { touren: [], auswahl: { gesehen: ['a', 'b'] } }).map(x => x.tour).join() === 'c', 'Neue Touren: nicht im Buch und nie vorgeschlagen');
      ok(FE.gesehenNach(['a'], k).sort().join() === 'a,b,c', 'gesehen: bisherige und alle jetzt passenden'); }

    /* ---------- Austausch mit Meine Touren 3.102.0 (echte Datei) ---------- */
    const roh = fs.readFileSync(__dirname + '/data/mt-3.102.0-wanderfuehrer.json', 'utf8'), mt = JSON.parse(roh), neueId = () => { let i = 0; return () => 'neu' + (i++); };
    ok(mt.buecher.length === 3 && mt.buecher.every(b => b.auswahl && b.auswahl.region && b.auswahl.minSterne >= 4 && b.touren.every(t => t.beschreibung)), 'Vorlage ist ein echter Export von Meine Touren 3.102.0 mit Auswahl');
    const d = FD.lies(roh), nm = n => d.buecher.find(b => b.name === n);
    ok(d.buecher.length === 3 && nm('Beste Wandern – Pfälzerwald').auswahl.region === 'g:pfaelzerwald' && nm('Beste Wandern – Deutschland').auswahl.region === 'c|Deutschland' && nm('Beste Wandern – Tirol').auswahl.region === 's|Österreich|Tirol' && nm('Beste Wandern – Tirol').auswahl.min === 5 && nm('Beste Wandern – Pfälzerwald').auswahl.sports.join() === 'hike', 'Datei lesen: Auswahl aller drei Bücher (Gebiet, Land, Bundesland)');
    const pl = FD.plane([], d, {}, neueId(), { standard: 'skip', jetzt: 1700000000000 });
    ok(pl.nNeu === 3 && pl.nAuswahl === 3 && pl.neu.every(n => n.buch.auswahl && n.buch.auswahl.gesehen.length === 0 && n.buch.auswahl.ts === 1700000000000) && /3 Auswahlen \(Eigener Wanderführer\)/.test(FD.zusammenfassung(pl)), 'Import in leeres Gerät: Auswahl wird gesetzt: ' + FD.zusammenfassung(pl));
    // nur für Bücher ohne Auswahl, nie überschreiben
    { const ex0 = pl.neu.find(n => n.buch.name === 'Beste Wandern – Tirol'), buchOhne = JSON.parse(JSON.stringify(ex0.buch)), buchMit = JSON.parse(JSON.stringify(ex0.buch)), lokP = { [ex0.buch.id]: ex0.pts };
      delete buchOhne.auswahl; buchMit.auswahl = { region: 'c|Italien', regionName: 'Italien', sports: [], min: 2, ts: 1, gesehen: ['x'] };
      const dt = () => FD.lies(JSON.stringify({ format: 'tourentagebuch-wanderfuehrer', version: 1, buecher: [mt.buecher.find(b => b.name === 'Beste Wandern – Tirol')] }));
      const pO = FD.plane([buchOhne], dt(), {}, neueId(), { standard: 'merge', jetzt: 5, lokalPts: lokP }), pM = FD.plane([buchMit], dt(), {}, neueId(), { standard: 'merge', jetzt: 5, lokalPts: lokP });
      ok(pO.nAuswahl === 1 && pO.ergaenzen.length === 1 && pO.ergaenzen[0].auswahl.region === 's|Österreich|Tirol' && pO.ergaenzen[0].auswahl.ts === 5, 'Buch ohne Auswahl im Tagebuch bekommt die aus der Datei: ' + JSON.stringify(pO.ergaenzen.map(e => e.name)));
      ok(pM.nAuswahl === 0 && pM.ergaenzen.every(e => !e.auswahl), 'Buch mit Auswahl: nie überschrieben'); }
    // ungültige Auswahl wird ignoriert, das Buch kommt
    { const pts = { la: [4800000, 100, 100], lo: [1100000, 100, 100] };
      for (const a of [{ region: '<b>', sports: ['hike'], minSterne: 4 }, 'kaputt', 7]) { const dd = FD.lies(JSON.stringify({ format: 'tourentagebuch-wanderfuehrer', version: 1, buecher: [{ name: 'B', auswahl: a, touren: [{ title: 'T', km: 1.0, pts }] }] })), p = FD.plane([], dd, {}, neueId(), { standard: 'skip' });
        ok(p.nNeu === 1 && p.nAuswahl === 0 && !p.neu[0].buch.auswahl, 'Ungültige Auswahl ' + JSON.stringify(a) + ': Buch kommt ohne Auswahl'); } }
    // Rundlauf Meine Touren → Tagebuch → Datei: Auswahl kommt unverändert zurück
    { const buecher = pl.neu.map(n => n.buch), ptsN = Object.fromEntries(pl.neu.map(n => [n.buch.id, n.pts])), aus = FD.exportiere(buecher, ptsN, {}, {}, {});
      ok(aus.buecher.length === 3 && aus.buecher.every(b => { const q = mt.buecher.find(x => x.name === b.name); return q && b.auswahl.region === q.auswahl.region && b.auswahl.regionName === q.auswahl.regionName && b.auswahl.sports.join() === q.auswahl.sports.join() && b.auswahl.minSterne === q.auswahl.minSterne && /^\d{4}-\d\d-\d\d$/.test(b.auswahl.erstellt); }), 'Rundlauf: Auswahl geht unverändert zurück nach Meine Touren');
      const d2 = FD.lies(JSON.stringify(aus)); ok(d2.buecher.every(b => b.auswahl && b.auswahl.region === nm(b.name).auswahl.region), 'Rundlauf: zweite Runde gleich');
      const keine = FD.exportiere([Object.assign({}, buecher[0], { auswahl: undefined })], ptsN, {}, {}, {}); ok(!('auswahl' in keine.buecher[0]), 'Buch ohne Auswahl: kein Feld in der Datei (wie vor 2.48.0)'); }
  }
  /* ---------- 2.49.0: eigene Bewertung und Notiz, Soll-Ist, Einkehr – gleiche Rechnung wie Meine Touren 3.103.0 (Fixtures aus Meine Touren) ---------- */
  {
    const fs = require('fs'), FM = require(W + 'calc-fuehrer-meine.js'), FD = require(W + 'calc-fuehrer-datei.js'), FT = require(W + 'calc-fuehrer-text.js');
    const erw = JSON.parse(fs.readFileSync(__dirname + '/data/mt-3.103.0-erwartet.json', 'utf8')), roh = fs.readFileSync(__dirname + '/data/mt-3.103.0-wanderfuehrer.json', 'utf8'), mt = JSON.parse(roh);
    const ok = (c, m) => { A.ok(c, m); }, neueId = () => { let i = 0; return () => 'neu' + (i++); };
    // Buchwerte und Abweichung: Zeile für Zeile wie Meine Touren
    for (const c of erw.buchwerte) A.deepStrictEqual(FM.buchwerte(c.text), { km: c.werte.km == null ? null : c.werte.km, up: c.werte.up == null ? null : c.werte.up, dauer: c.werte.dauer == null ? null : c.werte.dauer }, 'buchwerte: ' + JSON.stringify(c.text));
    for (const c of erw.abweichung) A.strictEqual(FM.abweichung(c.buch, c.echt), c.abw, 'abweichung ' + JSON.stringify(c));
    { const txt = mt.buecher[0].touren[0].beschreibung, r = FM.sollIst(txt, erw.sollIstTour, false); A.deepStrictEqual(r.map(x => [x.k, x.buch, x.echt, x.abw]), erw.sollIst.map(x => [x.k, x.buch, x.echt, x.abw]), 'Soll-Ist wie Meine Touren'); }
    A.deepStrictEqual(FM.sollIst('Länge: 8 km', erw.sollIstTour, true), [], 'eigenes Buch: kein Vergleich');
    A.deepStrictEqual(FM.sollIst('Länge: 8 km', null, false), [], 'nicht gelaufen: kein Vergleich');
    A.strictEqual(FM.abwText(10), '+10\u00a0%'); A.strictEqual(FM.abwText(-10), '−10\u00a0%'); A.strictEqual(FM.abwText(0), '0\u00a0%');
    // Notiz und Sterne
    A.strictEqual(FM.sterneOk(4), 4); for (const v of [0, 6, -1, 2.5, '3', true, null, undefined, NaN]) A.strictEqual(FM.sterneOk(v), 0, 'ungültige Sterne ' + String(v));
    A.strictEqual(FM.notizPruefe('x'.repeat(1000)).zuLang, false); A.strictEqual(FM.notizPruefe('x'.repeat(1001)).zuLang, true);
    { const bt = { id: 'a' }; FM.setzeEigene(bt, { sterne: 3, notiz: 'a\r\n\r\n\r\nb' }); A.deepStrictEqual([bt.ms, bt.mn], [3, 'a\n\nb']); FM.setzeEigene(bt, { sterne: 0 }); A.deepStrictEqual([bt.ms, bt.mn], [undefined, 'a\n\nb'], 'nur Sterne entfernt'); FM.setzeEigene(bt, { notiz: '  ' }); A.ok(!('mn' in bt) && !('ms' in bt)); }
    // Die Tour gilt, wenn verknüpft
    { const bt = { id: 'b', ms: 2, mn: 'eigen' }, t = { id: 't', name: 'T', stars: 5, note: 'tour' };
      let g = FM.gilt(bt, null); A.deepStrictEqual([g.quelle, g.sterne, g.notiz, g.max], ['buch', 2, 'eigen', 1000]);
      g = FM.gilt(bt, t); A.deepStrictEqual([g.quelle, g.sterne, g.notiz], ['tour', 5, 'tour']); A.ok(g.max > 1000);
      A.ok(FM.notizTrifft(bt, null, 'eigen') && !FM.notizTrifft(bt, t, 'eigen') && FM.notizTrifft(bt, t, 'tour'), 'Suche in der geltenden Notiz');
      const t2 = { id: 'u' }; A.ok(FM.setzeTourSterne(t2, 4) && t2.stars === 4 && t2.starsMan === 1 && !FM.setzeTourSterne(t2, 4) && FM.setzeTourSterne(t2, 0) && !t2.stars && t2.starsMan === 1); }
    // Einkehr: dieselben Abschnitte wie Meine Touren (aus der Datei von Meine Touren)
    { const buecher = mt.buecher.map((b, i) => ({ id: 'x' + i, name: b.name, ordner: b.ordner, touren: b.touren.map((t, j) => ({ id: 't' + j, ord: j, title: t.title })) })), texte = Object.fromEntries(mt.buecher.map((b, i) => ['x' + i, { t: Object.fromEntries(b.touren.map((t, j) => ['t' + j, { t: t.beschreibung || '' }])) }]));
      const l = FM.einkehrListe(buecher, texte, () => null, 40);
      A.deepStrictEqual(l.map(i => ({ title: i.title, book: i.book, ordner: i.ordner, abschnitte: i.abschnitte.map(a => ({ titel: a.titel, text: a.text })) })), erw.einkehr, 'Einkehr wie Meine Touren');
      A.strictEqual(FM.einkehrFilter(l, 'rebstock', '').length, 1); A.strictEqual(FM.einkehrFilter(l, '', 'b:Rosner Testgebirge').length, 2); A.strictEqual(FM.einkehrFilter(l, '', 'b:Anderes').length, 0); A.strictEqual(FM.einkehrFilter(l, '', 'f:Rhein').length, 1); }
    // Austausch: eigene Felder aus Meine Touren 3.103.0
    const d = FD.lies(roh), nm = n => d.buecher.find(b => b.name === n), tt = (b, n) => nm(b).touren.find(t => t.title === n);
    A.deepStrictEqual([tt('Rosner Testgebirge', 'Hirzenach').ms, tt('Rosner Testgebirge', 'Hirzenach').mn], [4, 'Parkplatz früh voll\n\nBus 7 fährt']);
    A.deepStrictEqual([tt('Rosner Testgebirge', 'Saarschleife').ms, tt('Rosner Testgebirge', 'Saarschleife').mn], [5, '']);
    const pl = FD.plane([], d, {}, neueId(), { standard: 'skip', jetzt: 1700000000000 });
    A.strictEqual(pl.nMeine, 4); A.ok(/4 eigene Bewertungen oder Notizen/.test(FD.zusammenfassung(pl)), FD.zusammenfassung(pl));
    // Rundlauf: Datei aus Meine Touren → Tagebuch → Datei, dieselben Felder
    { const buecher = pl.neu.map(n => n.buch), ptsN = Object.fromEntries(pl.neu.map(n => [n.buch.id, n.pts])), aus = FD.exportiere(buecher, ptsN, {}, {}, {});
      for (const b of mt.buecher) for (const t of b.touren) { const q = aus.buecher.find(x => x.name === b.name).touren.find(x => x.title === t.title); A.strictEqual(q.meineSterne, t.meineSterne, 'meineSterne ' + t.title); A.strictEqual(q.meineNotiz, t.meineNotiz, 'meineNotiz ' + t.title); } }
    // nur Leeres: vorhandene Felder bleiben; fehlende kommen
    { const nb = JSON.parse(JSON.stringify(pl.neu.find(n => n.buch.name === 'Rosner Testgebirge').buch)), ptsL = {}; pl.neu.forEach(n => { ptsL[n.buch.id] = n.pts; });
      const h = nb.touren.find(t => t.title === 'Hirzenach'), sc = nb.touren.find(t => t.title === 'Saarschleife'); h.ms = 1; delete h.mn; delete sc.ms; delete sc.mn;
      const dd = FD.lies(JSON.stringify({ format: 'tourentagebuch-wanderfuehrer', version: 1, buecher: [mt.buecher.find(b => b.name === 'Rosner Testgebirge')] })), p2 = FD.plane([nb], dd, {}, neueId(), { standard: 'merge', jetzt: 5, lokalPts: ptsL });
      A.strictEqual(p2.nMeine, 2, 'Hirzenach (Notiz) und Saarschleife'); const m = Object.fromEntries(p2.meine.map(x => [x.tour, x])); A.ok(!('ms' in m[h.id]) || !m[h.id].ms, 'vorhandene Sterne bleiben'); A.ok(m[h.id].mn && m[sc.id].ms === 5); }
    // ungültig = leer; Notiz auf 1000 gekürzt; ältere Datei unverändert
    { const rohB = JSON.stringify({ format: 'tourentagebuch-wanderfuehrer', version: 1, buecher: [{ name: 'B', touren: [{ title: 'x', meineSterne: 9, meineNotiz: 5 }, { title: 'y', meineSterne: '4', meineNotiz: '  ' }, { title: 'z', meineSterne: true }, { title: 'w', meineSterne: 2, meineNotiz: 'q'.repeat(5000) }].map((t, i) => Object.assign({ id: 't' + i, ord: i, km: 5, up: 100, f: '', pts: mt.buecher[0].touren[0].pts }, t)) }] }), dd = FD.lies(rohB), b = dd.buecher[0];
      A.deepStrictEqual(b.touren.slice(0, 3).map(t => [t.ms || 0, t.mn || '']), [[0, ''], [0, ''], [0, '']]); A.ok(b.touren[3].ms === 2 && b.touren[3].mn.length === 1000); }
    { const alt = FD.lies(fs.readFileSync(__dirname + '/data/mt-3.102.0-wanderfuehrer.json', 'utf8')), pa = FD.plane([], alt, {}, neueId(), { standard: 'skip', jetzt: 1 }); A.strictEqual(pa.nMeine || 0, 0); A.ok(!/eigene Bewertung/.test(FD.zusammenfassung(pa))); }
    // mischeFelder
    { const a = [{ id: 'B', touren: [{ id: '1', ms: 3 }, { id: '2' }] }], b = [{ id: 'B', touren: [{ id: '1', ms: 5, mn: 'n' }, { id: '2', ms: 1, mn: 'm' }, { id: '3', ms: 4 }] }, { id: 'C', touren: [{ id: '1', ms: 2 }] }]; const n = FM.mischeFelder(a, b); A.deepStrictEqual(a[0].touren, [{ id: '1', ms: 3, mn: 'n' }, { id: '2', ms: 1, mn: 'm' }]); A.strictEqual(n, 2); }
  }
  /* ---------- 2.50.0: Vorschläge („Drei Touren für Samstag“) – gleiche Rechnung wie Meine Touren 3.104.0 (Werte, die Meine Touren selbst gerechnet hat: tests/data/mt-3.104.0-erwartet.json) ---------- */
  {
    const V = require(W + 'calc-fuehrer-vorschlag.js'), E4 = require(__dirname + '/data/mt-3.104.0-erwartet.json');
    // Konstanten wie in Meine Touren
    A.strictEqual(V.MAX_ANZAHL, E4.konstanten.MAX_ANZAHL); A.strictEqual(V.ENTFERNUNG_HALB, E4.konstanten.ENTFERNUNG_HALB); A.strictEqual(V.OHNE_START, E4.konstanten.OHNE_START); A.strictEqual(V.SAISON_ABWERTUNG, E4.konstanten.SAISON_ABWERTUNG);
    A.deepStrictEqual(Object.fromEntries(Object.entries(V.STERNE_GEWICHT).map(([k, v]) => [k, v])), E4.konstanten.STERNE_GEWICHT);
    for (const [m, z] of E4.jahreszeit) A.strictEqual(V.jahreszeit(m), z, 'Jahreszeit ' + m);
    // Hinweise im Text: Zeile für Zeile wie Meine Touren (100 Fälle)
    for (const c of E4.hinweise) A.deepStrictEqual(V.saisonHinweis(c.text, c.monat), c.erg, 'Hinweis ' + JSON.stringify([c.text, c.monat]));
    ok(E4.hinweise.filter(c => c.erg).length > 30 && E4.hinweise.filter(c => !c.erg).length > 20, 'Fixture enthält Treffer und Nichttreffer');
    // Gewichte (180 Fälle), Luftlinie, gewichtete Ziehung mit Seed (Mersenne Twister wie Python, auch Seeds über 32 Bit)
    for (const c of E4.gewichte) ok(Math.abs(V.gewicht(c.c) - c.g) < 1e-12, 'Gewicht ' + JSON.stringify(c));
    for (const c of E4.luftlinie) ok(Math.abs(V.hav(c.a[0], c.a[1], c.b[0], c.b[1]) - c.km) < 1e-9, 'Luftlinie ' + JSON.stringify(c));
    for (const z of E4.ziehung) {
      const cs = z.ohneOrt ? E4.kandidaten.slice(0, 4).map(c => Object.assign({}, c, { ort: false, d: null })) : E4.kandidaten;
      A.deepStrictEqual(V.waehle(cs, z.n, z.seed, z.ausser).map(c => c.id), z.ids, 'Ziehung ' + JSON.stringify([z.seed, z.ausser.length]));
    }
    ok(new Set(E4.ziehung.map(z => z.ids.join())).size > 8, 'Fixture zieht verschieden');
    // Zufall: gleicher Seed = gleiche Folge, Werte in [0, 1)
    { const a = V.Zufall(7), b = V.Zufall(7), c = V.Zufall(8); const xs = [a.random(), a.random(), a.random()], ys = [b.random(), b.random(), b.random()]; A.deepStrictEqual(xs, ys); ok(c.random() !== xs[0]); ok(xs.every(x => x >= 0 && x < 1));
      A.strictEqual(V.Zufall(0).random(), V.Zufall(0).random()); A.strictEqual(V.Zufall(-5).random(), V.Zufall(5).random(), 'Vorzeichen zählt nicht (wie in Python)'); }
    // Eigenschaften
    A.strictEqual(V.saisonHinweis('Äpfel nur im Sommer', 7).text, 'nur im Sommer'); A.strictEqual(V.saisonHinweis('Bäbei Winter gesperrt', 7), null, 'Wortgrenze wie in Python (Unicode)');
    A.deepStrictEqual(V.saisonHinweis('Im Winter  ist\n oft gesperrt', 7), { text: 'Im Winter ist oft gesperrt', passt: true }, 'Leerraum wird einfach');
    A.strictEqual(V.saisonHinweis('Im Winter ist häufig gesperrt', 1).passt, false, 'Umlaute im eingeschobenen Wort');
    // Auswahl aus Büchern: gewandert, Filter, Entfernung, Hinweis, Bewertung, eigener Wanderführer
    const buecher = [
      { id: 'A', name: 'Buch A', ordner: 'Ordner 1', touren: [
        { id: 'a1', title: 'Alpha', km: 8, up: 250, ms: 5 }, { id: 'a2', title: 'Beta', km: 12, up: 400 }, { id: 'a3', title: 'Gamma', km: 22.04, up: 900, ms: 1 }, { id: 'a4', title: 'Delta' },
        { id: 'a5', title: 'Epsilon', km: 9.96, up: 120.4 }, { id: 'a6', title: 'Gelaufen', km: 7 }] },
      { id: 'E', name: 'Eigenes Buch', auswahl: { sports: ['bike'] }, touren: [{ id: 'e1', title: 'Rad eins', km: 30, tour: 'T9' }, { id: 'e2', title: 'Rad zwei', km: 40, tour: 'weg' }, { id: 'e3', title: 'Rad drei', km: 35 }] }];
    const texte = { A: { t: { a1: { t: 'Schön, aber nur im Sommer begehbar.' }, a2: { t: 'Im Winter gesperrt.' } } } };
    const starts = { A: { a1: [47.5, 11.0], a2: [47.6, 11.0], a3: [47.5, 11.5], a5: [48.0, 11.0], a6: [47.5, 11.0] }, E: { e2: [47.5, 11.0], e3: [47.5, 11.0] } };
    const stand = { buecher: { A: { touren: { a6: ['T1'] } }, E: { touren: {} } } }, tm = { T1: { id: 'T1' }, T9: { id: 'T9' } };
    const eing = (x) => Object.assign({ buecher, texte, bilder: { A: { a4: 2 } }, stand, tm, starts, ort: { la: 47.5, lo: 11.0 }, km: 0, sport: '', monat: 7 }, x);
    const snap = JSON.stringify([buecher, texte, starts, stand]);
    { const k = V.kandidaten(eing()); A.deepStrictEqual(k.cands.map(c => c.tid), ['a1', 'a2', 'a3', 'a4', 'a5', 'e2', 'e3'], 'gewanderte (Tour folgt; Tour des eigenen Wanderführers vorhanden) fallen heraus, e2 (Tour fehlt) bleibt'); A.deepStrictEqual(k.sportarten, { hike: 5, bike: 2 });
      const a1 = k.cands[0]; A.deepStrictEqual([a1.d, a1.km, a1.up, a1.ms, a1.sport, a1.beschr, a1.book, a1.ordner], [0, 8, 250, 5, 'hike', 1, 'Buch A', 'Ordner 1']); A.deepStrictEqual(a1.hinweis, { text: 'nur im Sommer', passt: true });
      A.strictEqual(k.cands[1].hinweis.passt, true, 'Im Winter gesperrt: im Juli passt es'); } 
    A.strictEqual(V.kandidaten(eing({ monat: 1 })).cands[1].hinweis.passt, false, 'Winter gesperrt, Januar: passt nicht'); A.strictEqual(V.kandidaten(eing({ monat: 7 })).cands[1].hinweis.passt, true);
    A.deepStrictEqual(V.kandidaten(eing({ km: 10 })).cands.map(c => c.tid), ['a1', 'a5'], 'Strecke bis 10 km (9,96 zählt, ohne Strecke fällt heraus)');
    A.deepStrictEqual(V.kandidaten(eing({ km: 20 })).cands.map(c => c.tid), ['a1', 'a2', 'a5'], 'bis 20 km');
    A.deepStrictEqual(V.kandidaten(eing({ sport: 'bike' })).cands.map(c => c.tid), ['e2', 'e3'], 'Sportart des eigenen Wanderführers');
    A.deepStrictEqual(V.kandidaten(eing({ sport: 'bike' })).sportarten, { hike: 5, bike: 2 }, 'die Auswahl der Sportarten bleibt vollständig');
    { const k = V.kandidaten(eing({ ort: null })); ok(k.cands.every(c => c.d === null && !c.ort), 'ohne Ausgangsort keine Entfernung'); }
    { const k = V.kandidaten(eing()); A.strictEqual(k.cands.find(c => c.tid === 'a4').d, null, 'ohne Startpunkt keine Entfernung'); A.strictEqual(V.gewicht(k.cands.find(c => c.tid === 'a4')), V.OHNE_START); A.strictEqual(k.cands.find(c => c.tid === 'a4').beschr, 1, 'Bilder zählen als Beschreibung'); A.strictEqual(k.cands.find(c => c.tid === 'a5').beschr, 0); }
    // „Drei Touren“: höchstens drei, deterministisch, nach Entfernung, Anders würfeln, Antwort wie in Meine Touren
    { const r = V.vorschlaege(eing(), 11, []); A.strictEqual(r.touren.length, 3); A.strictEqual(r.passend, 7); A.strictEqual(r.jahreszeit, 'sommer'); A.strictEqual(r.monat, 7); A.deepStrictEqual(r.sportarten, [{ k: 'bike', n: 2 }, { k: 'hike', n: 5 }]);
      A.deepStrictEqual(V.vorschlaege(eing(), 11, []), r, 'gleicher Seed = gleiche Antwort'); ok(!('ort' in r.touren[0]) && 'buchId' in r.touren[0] && 'tid' in r.touren[0]);
      const ds = r.touren.map(t => t.d); A.deepStrictEqual(ds, [...ds].sort((a, b) => (a == null) - (b == null) || a - b), 'nach Entfernung, ohne Entfernung zuletzt');
      const zweit = V.vorschlaege(eing(), 12, r.touren.map(t => t.id)); ok(zweit.touren.length === 3 && !zweit.touren.some(t => r.touren.some(u => u.id === t.id)), 'Anders würfeln: nichts Gezeigtes, solange es andere gibt');
      const dritt = V.vorschlaege(eing(), 13, [...r.touren, ...zweit.touren].map(t => t.id)); A.strictEqual(dritt.touren.length, 3); ok(dritt.touren.some(t => ![...r.touren, ...zweit.touren].some(u => u.id === t.id)), 'bei zu wenigen anderen füllen Gezeigte auf'); }
    { const r = V.vorschlaege(eing({ km: 10 }), 3, []); A.deepStrictEqual(r.touren.map(t => t.tid).sort(), ['a1', 'a5']); A.strictEqual(r.passend, 2); A.strictEqual(V.vorschlaege(eing({ km: 1 }), 3, []).touren.length, 0, 'nichts passt: leer'); }
    { const w = []; for (let s = 1; s <= 200; s++) w.push(V.vorschlaege(eing({ km: 0, sport: 'hike' }), s, []).touren.length === 3); ok(w.every(Boolean)); }
    { const erst = { a1: 0, a3: 0 }; for (let s = 1; s <= 300; s++) { const t = V.waehle(V.kandidaten(eing({ sport: 'hike' })).cands.filter(c => c.tid === 'a1' || c.tid === 'a3'), 1, s, []); erst[t[0].tid]++; } ok(erst.a1 > erst.a3 * 3, 'nahe und gut bewertete Buchtour wird bevorzugt: ' + JSON.stringify(erst)); }
    { // Jahreszeit wertet ab, schließt nie aus
      const cs = V.kandidaten(eing({ monat: 1, sport: 'hike', km: 20 })).cands.filter(c => c.tid === 'a1' || c.tid === 'a2');
      ok(cs.every(c => V.waehle(cs, 2, 5, []).length === 2) && [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].some(s => V.waehle(cs, 1, s, [])[0].tid === 'a1'), 'abgewertet, aber nie ausgeschlossen'); }
    A.strictEqual(JSON.stringify([buecher, texte, starts, stand]), snap, 'ändert die Eingaben nicht');
    // Eingaben
    A.strictEqual(V.zahl('', 0, 10, 'x'), null); A.strictEqual(V.zahl(null, 0, 10, 'x'), null); A.strictEqual(V.zahl('5', 0, 10, 'x'), 5); for (const v of ['abc', '11', '-1', 'NaN', 'Infinity']) A.throws(() => V.zahl(v, 0, 10, 'Strecke'), /Strecke: ungültiger Wert/);
    ok(V.ortOk({ la: 47, lo: 11 }) && !V.ortOk({ la: 0, lo: 0 }) && !V.ortOk({ la: 91, lo: 0 }) && !V.ortOk({ la: 1, lo: 181 }) && !V.ortOk(null) && !V.ortOk({ la: NaN, lo: 1 }) && V.ortOk({ la: 0, lo: 5 }));
    A.deepStrictEqual(V.STRECKEN, [0, 10, 15, 20]);
    // 2.52.0: „Als Nächstes“ = die beste offene Buchtour nach dem Gewicht der Vorschläge (keine Ziehung); ändert nie etwas
    {
      const N = x => V.naechste(eing(x));
      let r = N();      // Ausgangsort 47,5 / 11,0: Alpha (Entfernung 0, 5 Sterne) gewinnt vor allen
      A.strictEqual(r.tour.tid, 'a1', 'Alpha: am nächsten und 5 Sterne'); A.strictEqual(r.passend, 7, 'alle offenen Buchtouren standen zur Wahl'); ok(!('ort' in r.tour) && r.tour.gewicht > 0);
      A.deepStrictEqual([r.tour.buchId, r.tour.title, r.tour.km, r.tour.up, r.tour.d], ['A', 'Alpha', 8, 250, 0], 'Name, Länge, Aufstieg, Entfernung');
      // dieselbe Rangfolge wie die Gewichte der Kandidaten
      { const k = V.kandidaten(eing()).cands, best = k.reduce((a, c) => (V.gewicht(c) > V.gewicht(a) + 1e-12 ? c : a)); A.strictEqual(best.tid, r.tour.tid, 'gleiches Gewicht wie bei den Vorschlägen'); }
      A.deepStrictEqual(N(), r, 'deterministisch (kein Seed)');
      A.strictEqual(N({ ausser: ['A|a1'] }).tour.tid, 'e2', 'ohne die ausgenommene Buchtour: die nächste (Rad zwei: Entfernung 0, Gewicht 1,0 vor Beta mit 0,84)');
      ok(N({ ausser: ['A|a1'] }).passend === 6, 'ausgenommene zählen nicht mit');
      A.strictEqual(N({ monat: 1 }).tour.tid, 'e2', 'Hinweis „nur im Sommer“ wertet ab (2,4 × 0,3 = 0,72 < 1,0): im Januar gewinnt Rad zwei; im Sommer Alpha'); A.strictEqual(N({ monat: 7 }).tour.tid, 'a1');
      A.strictEqual(N({ km: 10 }).tour.tid, 'a1'); A.strictEqual(N({ km: 10, ausser: ['A|a1'] }).tour.tid, 'a5', 'Strecke wie bei den Vorschlägen');
      A.strictEqual(N({ sport: 'bike' }).tour.sport, 'bike', 'Sportart wie bei den Vorschlägen');
      // ohne Ausgangsort zählen Sterne (und die Jahreszeit); bei Gleichstand die frühere Stelle im Buch
      A.strictEqual(N({ ort: null }).tour.tid, 'a1', 'ohne Ort: 5 Sterne vorn'); A.strictEqual(N({ ort: null }).tour.d, null);
      { const b2 = [{ id: 'X', name: 'Buch X', touren: [{ id: 'x1', title: 'Eins' }, { id: 'x2', title: 'Zwei' }] }]; A.strictEqual(V.naechste({ buecher: b2, stand: { buecher: {} }, tm: {}, ort: null, monat: 7 }).tour.tid, 'x1', 'Gleichstand: erste im Buch'); }
      // Alles gewandert / alles ausgenommen / leer: null
      A.strictEqual(V.naechste({ buecher: [{ id: 'X', name: 'X', touren: [{ id: 'x1', title: 'Eins' }] }], stand: { buecher: { X: { touren: { x1: ['T1'] } } } }, tm: { T1: { id: 'T1' } }, monat: 7 }), null, 'alles gewandert');
      A.strictEqual(N({ ausser: V.kandidaten(eing()).cands.map(c => c.id) }), null, 'alles ausgenommen'); A.strictEqual(V.naechste({ buecher: [], monat: 7 }), null); A.strictEqual(V.naechste({ monat: 7 }), null);
      A.strictEqual(JSON.stringify([buecher, texte, starts, stand]), snap, 'ändert die Eingaben nicht');
    }
  }
  /* ---------- 2.50.0: Tour-PDF mit der Beschreibung der Buchtour (Wahl der Buchtour, Seitenumbruch) ---------- */
  {
    const FP = require(W + 'calc-fuehrer-pdf.js'), PD = require(W + 'calc-pdf.js');
    const buecher = [{ id: 'A', name: 'Buch A', touren: [{ id: 'a1', title: 'Alpha' }, { id: 'a2', title: 'Beta' }, { id: 'a3', title: 'Gamma' }] },
      { id: 'E', name: 'Eigenes Buch', auswahl: { sports: ['hike'] }, touren: [{ id: 'e1', title: 'Eigen' }] }, { id: 'T', name: 'Mit Tour', touren: [{ id: 't1', title: 'Verknüpft', tour: 'X' }] }];
    const texte = { A: { t: { a1: { t: 'Text Alpha' }, a2: { t: '   ' } } }, E: { t: { e1: { t: 'Eigener Text' } } }, T: { t: { t1: { t: 'Text verknüpft' } } } };
    // gemachte Tour: die erste Buchtour des Abgleichs mit Beschreibungstext (nicht eigen, nicht leer)
    A.strictEqual(FP.waehleBuchtour({ status: 'done' }, [{ buchId: 'A', id: 'a1' }], buecher, texte).bt.id, 'a1');
    A.strictEqual(FP.waehleBuchtour({ status: 'done' }, [{ buchId: 'A', id: 'a2' }, { buchId: 'A', id: 'a1' }], buecher, texte).bt.id, 'a1', 'leere Beschreibung zählt nicht, die nächste');
    A.strictEqual(FP.waehleBuchtour({ status: 'done' }, [{ buchId: 'A', id: 'a2' }], buecher, texte), null, 'ohne Beschreibung unverändert');
    A.strictEqual(FP.waehleBuchtour({ status: 'done' }, [{ buchId: 'A', id: 'a3' }], buecher, texte), null, 'kein Text gespeichert');
    A.strictEqual(FP.waehleBuchtour({ status: 'done' }, [{ buchId: 'E', id: 'e1' }], buecher, texte), null, 'Buch mit Auswahl (eigener Wanderführer) zählt nicht');
    A.strictEqual(FP.waehleBuchtour({ status: 'done' }, [{ buchId: 'T', id: 't1' }], buecher, texte), null, 'Buchtour mit Tour zählt nicht');
    A.strictEqual(FP.waehleBuchtour({ status: 'done' }, [{ buchId: 'X', id: 'a1' }], buecher, texte), null, 'unbekanntes Buch');
    A.strictEqual(FP.waehleBuchtour({ status: 'done' }, [], buecher, texte), null); A.strictEqual(FP.waehleBuchtour({ status: 'done' }, null, buecher, texte), null);
    // geplante Tour: Herkunft aus srcId, der Streckenabgleich zählt dort nicht
    A.strictEqual(FP.waehleBuchtour({ status: 'planned', srcId: 'fuehrer:A:a1' }, [], buecher, texte).bt.id, 'a1');
    A.strictEqual(FP.waehleBuchtour({ status: 'planned', srcId: 'fuehrer:A:a1' }, [{ buchId: 'A', id: 'a3' }], buecher, texte).bt.id, 'a1');
    A.strictEqual(FP.waehleBuchtour({ status: 'planned', srcId: 'komoot:123' }, [{ buchId: 'A', id: 'a1' }], buecher, texte), null);
    A.strictEqual(FP.waehleBuchtour({ status: 'planned', srcId: 'fuehrer:E:e1' }, [], buecher, texte), null, 'eigener Wanderführer');
    // Bildgröße: höchstens 400, nie hochgerechnet
    A.deepStrictEqual(FP.bildGroesse(900, 600), { w: 400, h: 267 }); A.deepStrictEqual(FP.bildGroesse(600, 900), { w: 267, h: 400 }); A.deepStrictEqual(FP.bildGroesse(300, 200), { w: 300, h: 200 }); A.strictEqual(FP.bildGroesse(0, 5), null);
    A.strictEqual(FP.BILD_SEITE, 400);
    // Blöcke und Inhalt: Aufzählungen, „Quellen“ immer
    A.deepStrictEqual(FP.bloecke('Zeile eins\nZeile zwei\n\n- Punkt a\n• Punkt b\n* Punkt c\nSchluss'), [{ punkt: false, text: 'Zeile eins\nZeile zwei' }, { punkt: true, text: 'Punkt a' }, { punkt: true, text: 'Punkt b' }, { punkt: true, text: 'Punkt c' }, { punkt: false, text: 'Schluss' }]);
    { const el = FP.inhalt({ title: 'Alpha' }, 'Buch A', 'Einleitung.\n\nTIPPS\n- Eins\n\nQUELLEN\nBuch Seite 3'), k = el.filter(e => e.stil === 'kopf').map(e => e.text); A.deepStrictEqual(k, ['Tipps', 'Quellen']); A.strictEqual(el[el.length - 1].text, 'Buch Seite 3'); A.strictEqual(el[0].text, 'Einleitung.'); }
    { const el = FP.inhalt({ title: 'Alpha' }, 'Buch A', 'Nur Text ohne Quellen.'); A.strictEqual(el[el.length - 2].text, 'Quellen'); A.strictEqual(el[el.length - 1].text, 'Wanderführer „Buch A“, Buchtour „Alpha“. Im Text sind keine weiteren Quellen genannt.'); }
    { const el = FP.inhalt({ title: 'Alpha' }, '', 'Text\nQuelle: Heft 4'); A.deepStrictEqual(el.map(e => e.text), ['Text', 'Quellen', 'Quelle: Heft 4'], 'Schlusszeile „Quelle: …“ wird der Abschnitt Quellen'); }
    // Seitenumbruch mit Messfunktion (0,5 em je Zeichen)
    const mess = k => t => t.length * (FP.STIL[k].px * 0.5), g = { M: 90, IW: 1060, TOP: 150, BOT: 1624 };
    const lauf = (txt, bild, extra) => FP.seiten(Object.assign({ titel: 'Alpha', buch: 'Buch A', werte: 'Laut GPX des Buchs: 4,0 km', bild, elemente: FP.inhalt({ title: 'Alpha' }, 'Buch A', txt), mess }, g, extra || {}));
    { const r = lauf('Kurz.\n\nQUELLEN\nBuch', { w: 400, h: 267 }); A.strictEqual(r.seiten.length, 1); A.strictEqual(r.gekuerzt, false); A.deepStrictEqual(r.seiten[0].bild, { x: 90, y: 150 + 50 + 14, w: 400, h: 267 });
      const t = r.seiten[0].ops.map(o => o.s).join('\n'); ok(/Nur für den privaten Gebrauch\./.test(t) && /Quellen/.test(t) && /Buch: Buch A/.test(t) && /Laut GPX des Buchs: 4,0 km/.test(t)); A.strictEqual(r.seiten[0].ops[0].s, FP.TITEL); }
    { const r = lauf('Kurz.', null); A.strictEqual(r.seiten[0].bild, null); }
    const lang = 'EINSTIEG\n' + Array.from({ length: 14 }, (_, i) => 'Absatz ' + i + ' ' + 'Wörter und mehr Text, damit Zeilen umbrechen. '.repeat(12)).join('\n\n') + '\n\nWEGPUNKTE\n' + Array.from({ length: 30 }, (_, i) => '- Punkt ' + i).join('\n') + '\n\nQUELLEN\nBuch, Seite 3';
    { const r = lauf(lang, { w: 400, h: 267 }), alle = r.seiten.flatMap(s => s.ops);
      ok(r.seiten.length >= 3 && r.seiten.length <= FP.SEITEN_MAX && !r.gekuerzt, 'mehrseitig: ' + r.seiten.length);
      r.seiten.forEach((s, i) => { A.strictEqual(s.ops[0].s, i ? FP.TITEL + ' (Fortsetzung)' : FP.TITEL); ok(s.ops.every(o => o.y <= g.BOT && o.y >= g.TOP && o.x >= g.M), 'innerhalb der Ränder, Seite ' + i); ok(s.ops[s.ops.length - 1].stil !== 'kopf', 'keine Überschrift allein am Seitenende, Seite ' + i); ok(i === 0 ? !!s.bild : s.bild === null); });
      A.strictEqual(alle.filter(o => o.s === 'Quellen').length, 1); A.strictEqual(alle[alle.length - 1].s, 'Buch, Seite 3'); A.strictEqual(alle.filter(o => o.s === '•').length, 30, 'jeder Aufzählungspunkt hat einen Punkt');
      // jede Zeile des Texts kommt genau einmal vor (nichts geht beim Umbruch verloren)
      const wortzahl = t => t.split(/\s+/).filter(Boolean).length; A.strictEqual(wortzahl(alle.filter(o => o.stil === 'p').map(o => o.s).join(' ')), wortzahl(Array.from({ length: 14 }, (_, i) => 'Absatz ' + i + ' ' + 'Wörter und mehr Text, damit Zeilen umbrechen. '.repeat(12)).join(' ')) + wortzahl('Buch, Seite 3'), 'kein Wort geht verloren (Text und Quellen)'); }
    { const lawine = 'WEGPUNKTE\n' + Array.from({ length: 1600 }, (_, i) => '- Punkt ' + i).join('\n') + '\n\nQUELLEN\nBuch, Seite 3', r = lauf(lawine, null), alle = r.seiten.flatMap(s => s.ops);
      ok(r.gekuerzt && r.seiten.length >= FP.SEITEN_MAX && r.seiten.length <= FP.SEITEN_MAX + 1, 'Deckel: ' + r.seiten.length); ok(alle.some(o => /gekürzt/.test(o.s))); A.strictEqual(alle[alle.length - 1].s, 'Buch, Seite 3'); A.strictEqual(alle.filter(o => o.s === 'Quellen').length, 1); }
    { const a = lauf(lang, { w: 400, h: 267 }), b = lauf(lang, { w: 400, h: 267 }); A.deepStrictEqual(a, b, 'deterministisch'); }
    // lange Wörter und Umlaute brechen sauber um
    { const r = lauf('Donaudampfschifffahrtsgesellschaftskapitänsmützenabzeichen'.repeat(4) + ' Äußerste Größe', null); ok(r.seiten[0].ops.every(o => mess(o.stil)(o.s) <= (o.x > 90 ? 1060 : 1060) + 1), 'keine Zeile breiter als die Spalte'); }
    A.strictEqual(PD.kuerzen('x', 5, () => 1), 'x');
  }
})().catch(e => { console.error(e); process.exit(1); });
