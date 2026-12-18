/* 2.68.1 Akku: Takt (js/calc-takt.js) hält wiederkehrende Abfragen der Oberfläche an, solange die App verdeckt ist, und holt sie beim Zurückkehren sofort nach.
   Dazu eine statische Prüfung, dass die bekannten Abfrageschleifen den Takt benutzen und die Hülle (Java) keine Dauerläufer hinterlässt. Aufruf: node tests/test_takt.js */
const A = require('assert'), fs = require('fs'), path = require('path');
const R = path.join(__dirname, '..', 'android/app/src/main');
const Takt = require(R + '/assets/www/js/calc-takt.js');
let n = 0;
const ok = (c, m) => { n++; A.ok(c, m); };
const eq = (a, b, m) => { n++; A.deepStrictEqual(a, b, m); };

/* Attrappe: Uhr in ms, Zähler für laufende Intervalle, Sichtbarkeit mit Ereignis */
function umgebung() {
  const e = { t: 0, next: 1, iv: new Map(), ls: [], doc: null };
  e.doc = { visibilityState: 'visible', addEventListener: (k, f) => { if (k === 'visibilitychange') e.ls.push(f); }, removeEventListener: (k, f) => { e.ls = e.ls.filter(x => x !== f); } };
  e.setI = (f, ms) => { const id = e.next++; e.iv.set(id, { f, ms, next: e.t + ms }); return id; };
  e.clearI = id => { e.iv.delete(id); };
  e.vor = ms => { const ziel = e.t + ms; for (;;) { let best = null; for (const [id, v] of e.iv) if (v.next <= ziel && (!best || v.next < best[1].next)) best = [id, v]; if (!best) break; e.t = best[1].next; best[1].next += best[1].ms; best[1].f(); } e.t = ziel; };
  e.sicht = s => { e.doc.visibilityState = s; e.ls.slice().forEach(f => f()); };
  return e;
}

// sichtbar: läuft im Takt
let e = umgebung(), T = Takt.neu(e), z = 0;
let h = T.alle(() => z++, 1000);
e.vor(3500); eq(z, 3, 'sichtbar: drei Läufe in 3,5 s'); eq(e.iv.size, 1);

// verdeckt: Intervall weg, keine Läufe, kein Zeitgeber übrig
e.sicht('hidden'); eq(e.iv.size, 0, 'verdeckt: kein Intervall mehr'); e.vor(60000); eq(z, 3, 'verdeckt: keine Läufe in 60 s');
// zurück: sofort einmal, dann wieder im Takt
e.sicht('visible'); eq(z, 4, 'sichtbar: sofort ein Lauf'); eq(e.iv.size, 1); e.vor(2000); eq(z, 6);
e.sicht('visible'); eq(z, 6, 'doppeltes „sichtbar“ ruft nicht noch einmal');
// beenden
T.weg(h); eq(e.iv.size, 0, 'weg: Intervall aus'); eq(e.ls.length, 0, 'weg: Ereignis abgemeldet'); e.sicht('hidden'); e.sicht('visible'); eq(z, 6, 'nach weg kein Lauf mehr'); T.weg(h); T.weg(null); T.weg(undefined);

// verdeckt gestartet: erst beim Sichtbarwerden
e = umgebung(); T = Takt.neu(e); z = 0; e.doc.visibilityState = 'hidden';
h = T.alle(() => z++, 500); eq(e.iv.size, 0, 'verdeckt gestartet: kein Intervall'); e.vor(5000); eq(z, 0); e.sicht('visible'); eq(z, 1); e.vor(1000); eq(z, 3);

// langsamer Takt im Hintergrund (Fotoempfang)
e = umgebung(); T = Takt.neu(e); z = 0;
h = T.alle(() => z++, 1500, { verdeckt: 8000 });
e.vor(3000); eq(z, 2); e.sicht('hidden'); eq(e.iv.size, 1, 'langsam: ein Intervall'); eq([...e.iv.values()][0].ms, 8000, 'Hintergrundtakt 8 s');
e.vor(24000); eq(z, 2 + 3, 'im Hintergrund nur 3 Läufe in 24 s (statt 16)'); e.sicht('visible'); eq(z, 6, 'zurück: sofort ein Lauf'); eq([...e.iv.values()][0].ms, 1500); T.weg(h); eq(e.iv.size, 0);

// Hundert Abfragen in 10 Minuten verdeckt: Zähler der Native-Aufrufe
e = umgebung(); T = Takt.neu(e); let nativ = 0; h = T.alle(() => nativ++, 1000); e.sicht('hidden'); e.vor(600000); eq(nativ, 0, '10 Minuten verdeckt: kein einziger Aufruf'); T.weg(h);

// Ohne document (Node): läuft wie setInterval und ist beendbar
{ const alt = Takt.neu({ doc: null, setI: setInterval, clearI: clearInterval }); const k = alt.alle(() => {}, 100000); alt.weg(k); }

// ---- statisch: Abfrageschleifen benutzen den Takt
const lies = p => fs.readFileSync(path.join(R, p), 'utf8');
const js = f => lies('assets/www/js/' + f);
for (const [f, anz] of [['backup.js', 1], ['v-offline.js', 1], ['v-record.js', 2], ['v-photos.js', 3]]) {
  const s = js(f);
  eq((s.match(/Takt\.alle\(/g) || []).length, anz, f + ': Takt.alle ' + anz + 'x');
}
ok(!/timer = setInterval\(/.test(js('v-record.js')) && !/timer = setInterval\(\s*(poll|tick|\(\) => Videos)/.test(js('backup.js') + js('v-offline.js')), 'Aufzeichnen und Fortschritt: kein rohes setInterval mehr');
ok(js('v-photos.js').split('\n').filter(l => /timer = setInterval\(/.test(l)).length === 1, 'v-photos.js: nur noch die Diashow (Knopfdruck) mit setInterval');
ok(/1500, \{ verdeckt: 8000 \}/.test(js('v-photos.js')), 'Fotoempfang: im Hintergrund 8 s');
ok(/<script src="js\/util\.js"><\/script>\s*<script src="js\/calc-takt\.js"><\/script>/.test(lies('assets/www/index.html')), 'index.html lädt calc-takt.js nach util.js');
for (const f of ['backup.js', 'v-offline.js', 'v-record.js', 'v-photos.js']) ok(!/clearInterval\(timer\)/.test(js(f).replace(/function toggle\(\)[^\n]*|function close\(\)[^\n]*/g, '')), f + ': Takt.weg statt clearInterval(timer)');

// ---- statisch: Hülle ohne Dauerläufer
const J = f => lies('java/de/tourentagebuch/app/' + f);
ok(/return START_NOT_STICKY;/.test(J('UploadService.java')) && !/START_STICKY/.test(J('UploadService.java')), 'UploadService: kein Neustart nach Prozessende (sonst Wake-Lock ohne Server)');
ok(/isFinishing\(\)[\s\S]{0,200}UploadServer\.stop\(\);\s*UploadService\.stop\(this\)/.test(J('MainActivity.java')), 'MainActivity.onDestroy beendet den Fotoempfang');
ok(/now - lastNotify > 30000/.test(J('RecorderService.java')), 'RecorderService: Benachrichtigung höchstens alle 30 s');
const rs = J('RecorderService.java');
ok(/private void unlisten\(\)[\s\S]*?wl\.release\(\)[\s\S]*?wl = null;/.test(rs) && /ACT_PAUSE\.equals\(a\) \|\| ACT_STOP\.equals\(a\)\) \{\s*unlisten\(\);/.test(rs) && /public void onDestroy\(\) \{\s*unlisten\(\);/.test(rs), 'RecorderService: Pause, Ende und Zerstören geben Ortung und Wake-Lock frei');
for (const f of ['ImportService.java', 'UploadService.java', 'VideoService.java', 'MtAbgleichService.java']) {
  const s = J(f); ok(/onDestroy\(\)[\s\S]*?(release\(\)|loesen\(\))/.test(s), f + ': gibt Wake-Lock in onDestroy frei');
}
for (const f of ['MediaBackup.java', 'TileDownload.java', 'VideoJob.java']) ok(/finally[\s\S]{0,200}wl\.release\(\)|if \(wl != null && wl\.isHeld\(\)\) try \{ wl\.release\(\)/.test(J(f)), f + ': Wake-Lock im Aufräumteil freigegeben');
ok(!/ContentObserver|AlarmManager|JobScheduler|WorkManager|registerReceiver|registerNetworkCallback/.test(fs.readdirSync(R + '/java/de/tourentagebuch/app').map(J).join('\n')), 'Hülle: keine Beobachter, Alarme, Jobs oder Empfänger im Leerlauf');
console.log('test_takt.js: ' + n + ' Prüfungen ok');
