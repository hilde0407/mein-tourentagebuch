'use strict';
/* Diashow im Vollbild: weiche Überblendung, langsamer Zoom, Titel mit Tour und Datum, Wischen/Tippen, Pause, Tempo. */
const Show = {
  open(list, opts) {
    list = list.filter(p => p && p.id);
    if (!list.length) { toast('Keine Fotos vorhanden'); return; }
    if (window.__show) window.__show.close();
    opts = opts || {};
    if (opts.shuffle) list = list.slice().sort(() => Math.random() - 0.5);
    let castSend = () => {};
    let i = -1, cur = 0, paused = false, timer = null, sec = Math.min(20, Math.max(2, parseInt(Set_.get('showSec'), 10) || 6)), hideT;
    const layers = [h('div', { class: 'sh-s' }), h('div', { class: 'sh-s' })];
    const cap = h('div', { class: 'sh-cap' });
    const pp = h('button', { class: 'ico', id: 'sh-pp', 'aria-label': 'Pause', title: 'Pause', html: Ico.svg('pause') });
    const spd = h('button', { class: 'ico', id: 'sh-spd', 'aria-label': 'Tempo', title: 'Tempo: Sekunden je Foto' }, sec + ' s');
    const prv = h('button', { class: 'ico', id: 'sh-prv', 'aria-label': 'Vorheriges Foto', title: 'Vorheriges Foto', html: Ico.svg('prev') }), nxb = h('button', { class: 'ico', id: 'sh-nxt', 'aria-label': 'Nächstes Foto', title: 'Nächstes Foto', html: Ico.svg('next') });
    const shr = opts.tour ? h('button', { class: 'ico', id: 'sh-shr', 'aria-label': 'Diashow teilen', title: 'Diashow teilen', html: Ico.svg('share') }) : null;
    // 2.36.0: Cast-Knopf nur, wenn die App die Brücke window.MTCast hat und Google Cast bereit ist (im Browser und ohne Google Play: kein Knopf)
    const cast = window.MTCast; let castOk = false; try { castOk = !!(cast && cast.verfuegbar()); } catch (e) { /* ohne Brücke */ }
    const bcast = castOk ? h('button', { class: 'ico', id: 'sh-cast', 'aria-label': 'Auf Fernseher streamen', title: 'Auf Fernseher streamen', 'aria-pressed': 'false', html: Ico.svg('cast') }) : null;
    const ctl = h('div', { class: 'sh-ctl off' + (bcast && shr ? ' c7' : '') }, prv, nxb, pp, spd, shr, bcast, h('button', { class: 'ico', id: 'sh-x', 'aria-label': 'Schließen', title: 'Schließen', html: Ico.svg('close') }), bcast && shr ? h('i', { class: 'sh-br' }) : null);
    const note = h('div', { class: 'sh-note', role: 'status', hidden: true });
    const prog = h('div', { class: 'sh-prog' }, h('i'));   // bleibt auch bei ausgeblendeter Bedienleiste sichtbar
    const el = h('div', { class: 'sh', role: 'dialog', 'aria-label': 'Diashow' }, ...layers, cap, note, prog, ctl);
    const poke = () => { ctl.classList.remove('off'); clearTimeout(hideT); hideT = setTimeout(() => ctl.classList.add('off'), 3000); };
    const loop = () => { clearTimeout(timer); if (!paused) timer = setTimeout(() => { show(i + 1); loop(); }, sec * 1000); };
    function show(n) {
      i = (n + list.length) % list.length;
      prog.firstChild.style.width = ((i + 1) / list.length * 100) + '%';
      const p = list[i], nxt = layers[1 - cur], old = layers[cur];
      const img = new Image();
      img.onload = () => {
        nxt.style.backgroundImage = `url("${img.src}")`;
        nxt.style.animationDuration = (sec + 2) + 's';
        nxt.classList.remove('on'); void nxt.offsetWidth; nxt.classList.add('on'); old.classList.remove('on'); cur = 1 - cur;
      };
      img.src = Photos.url(p.id);
      const when = p.ts ? new Date(p.ts).toLocaleString('de-DE', { dateStyle: 'long', timeStyle: 'short' }) : '';
      cap.innerHTML = '';
      if (p.tourName) cap.append(h('b', null, p.tourName));
      cap.append(h('span', null, when + (list.length > 1 ? '  ·  ' + (i + 1) + ' / ' + list.length : '')));
      const pre = new Image(); pre.src = Photos.url(list[(i + 1) % list.length].id);
      if (castAn) castSend();      // 2.36.0: das angezeigte Foto geht auch an den Fernseher (Blättern, Pause, Tempo, Wischen)
    }
    function close() { clearTimeout(timer); clearTimeout(hideT); clearTimeout(noteT); document.removeEventListener('keydown', key); castEnde(); el.remove(); window.__show = null;
      try { Native.call('fullscreen', { on: false }).catch(() => {}); } catch (e) { /* ohne Hülle egal */ }
      try { if (window.MTApp && MTApp.keepScreenOn) MTApp.keepScreenOn(false); } catch (e) { /* egal */ } }
    const key = e => { if (e.key === 'Escape') close(); else if (e.key === ' ') { pp.click(); } else if (e.key === 'ArrowRight') { show(i + 1); loop(); } else if (e.key === 'ArrowLeft') { show(i - 1); loop(); } };
    // 2.36.0 Diashow auf den Fernseher streamen (Chromecast), nur in der App (window.MTCast, siehe CastBridge.java). Die Fotos liegen auf dem Handy: Die App startet während der Sitzung einen kleinen
    // Server im Heimnetz und gibt nur die Fotos dieser Diashow frei (freigeben); der Fernseher lädt sie unter Zufalls-Adressen. Die Seite gibt den Takt vor: jedes angezeigte Foto geht mit senden(Kennung, Titel) an den Fernseher.
    let castAn = false, castZ = 'aus', castGeraet = '', castSeq = 0, castMsgT = 0, noteT = 0, castFrei = false, castFreiFehler = '';
    const castNote = (txt, ms) => { note.textContent = txt; note.hidden = false; clearTimeout(noteT); noteT = setTimeout(() => { note.hidden = true; }, ms || 7000); };
    const castFoto = p => !!(p && p.id && !p.video && !/v$/.test(p.id));
    const castUi = z => {
      castZ = z;
      if (!bcast) return;
      const t = z === 'verbunden' ? `Streamen beenden${castGeraet ? ' (' + castGeraet + ')' : ''}` : z === 'verbinde' ? 'Verbinde mit dem Fernseher …' : 'Auf Fernseher streamen';
      bcast.title = t; bcast.setAttribute('aria-label', t); bcast.setAttribute('aria-pressed', castAn ? 'true' : 'false'); bcast.classList.toggle('an', z === 'verbunden');
    };
    // Fehlertexte; „Code“ aus der App (nur harmlose Zeichen) macht die Ursache sichtbar. Beim Laden höchstens alle 20 s.
    const castFehler = (art, detail) => {
      const code = String(detail || '').replace(/[^A-Za-z0-9_$.:\/-]/g, '').slice(0, 60);
      if (art === 'kein-wlan') { castNote('Kein Heimnetz-WLAN gefunden. Verbinde das Handy mit demselben WLAN wie den Fernseher und versuche es noch einmal.', 10000); return; }
      if (art === 'server') { castNote('Der Foto-Server für den Fernseher konnte nicht gestartet werden. Versuche es noch einmal.', 8000); return; }
      if (Date.now() - castMsgT < 20000) return; castMsgT = Date.now();
      castNote('Der Fernseher kann die Fotos nicht laden. Handy und Fernseher müssen im selben WLAN sein (nicht im Gast-WLAN).' + (code ? ` (Code: ${code})` : ''), 12000);
    };
    // 2.36.1: Nur ein gleitendes Fenster wird freigegeben (das gezeigte Foto zuerst, dann die nächsten/vorherigen je CAST_FENSTER, in der Reihenfolge der Diashow, auch Zufall/Schleife), nie alle Fotos
    // (Diashows mit Tausenden Fotos; die App erlaubt höchstens 64 je Aufruf). Jeder Aufruf ERSETZT die Freigabe; das gezeigte Foto ist immer dabei.
    const CAST_FENSTER = 10;
    const castFenster = () => {
      const ids = [], n = list.length;
      const nimm = k => { const p = list[((k % n) + n) % n]; if (castFoto(p) && !ids.includes(p.id)) ids.push(p.id); };
      nimm(i);
      for (let d = 1; d <= CAST_FENSTER && d < n; d++) { nimm(i + d); nimm(i - d); }
      return ids;
    };
    const castFreigeben = () => {
      let r = ''; try { r = String(cast.freigeben(JSON.stringify(castFenster()))); } catch (e) { r = 'nicht-verfuegbar'; }
      castFrei = r === 'ok';
      if (!castFrei && r.startsWith('ungueltig')) castFreiFehler = r;
      return castFrei;
    };
    const castTitel = p => {
      const when = p.ts ? new Date(p.ts).toLocaleString('de-DE', { dateStyle: 'long', timeStyle: 'short' }) : '';
      return (p.tourName ? p.tourName + (when ? ' · ' + when : '') : when).slice(0, 120);
    };
    castSend = () => {
      if (i < 0 || !castAn) return;      // noch kein Foto gewählt (Start): show(0) schickt das erste Foto selbst
      const p = list[i], mein = ++castSeq;
      if (!castFoto(p)) return;      // Videos gehen nicht an den Fernseher
      castFreiFehler = '';
      if (!castFreigeben()) { castNote('Die Fotos konnten nicht für den Fernseher freigegeben werden.' + (castFreiFehler ? ` (Code: ${castFreiFehler.replace(/[^A-Za-z0-9_$.:\/-]/g, '').slice(0, 60)})` : ''), 5000); return; }
      let r = ''; try { r = String(cast.senden(p.id, castTitel(p))); } catch (e) { r = 'nicht-verfuegbar'; }
      if (r === 'nicht-freigegeben' && mein === castSeq && castFreigeben()) { try { r = String(cast.senden(p.id, castTitel(p))); } catch (e) { r = 'nicht-verfuegbar'; } }
      if (r.startsWith('adresse:')) castFehler(r.slice(8));
      else if (r === 'nicht-verbunden') { castAn = false; castFrei = false; castUi('aus'); }
      else if (r !== 'ok') castNote('Streamen auf den Fernseher ist auf diesem Gerät nicht möglich.', 6000);
    };
    const castStatus = d => {
      const z = d.zustand || 'aus';
      if (z === 'verbunden') {
        const neu = !castAn; castAn = true; castGeraet = d.geraet || ''; castUi('verbunden');
        if (d.fehler === 'laden') castFehler('laden', d.detail);
        else if (neu) { castFrei = false; castNote(castGeraet ? `Läuft auf dem Fernseher: ${castGeraet}` : 'Läuft auf dem Fernseher', 4000); castSend(); }
      } else if (z === 'verbinde') castUi('verbinde');
      else if (z === 'fehler') {
        castAn = false; castFrei = false; castUi('aus');
        const grund = String(d.detail || '').replace(/[^A-Za-z0-9_$]/g, '').slice(0, 60);
        castNote(d.fehler === 'kein-bildschirm' ? 'Dieses Gerät hat keinen Bildschirm. Wähle einen Fernseher.' : d.fehler === 'verbinden' ? 'Verbindung zum Fernseher nicht möglich' : grund ? `Streamen auf den Fernseher ist auf diesem Gerät nicht möglich. (Grund: ${grund})` : 'Streamen auf den Fernseher ist auf diesem Gerät nicht möglich.');
      } else { const war = castAn; castAn = false; castFrei = false; castSeq++; castGeraet = ''; castUi('aus'); if (war && !closed) castNote('Fernseher getrennt', 4000); }
    };
    const castEvt = e => castStatus((e && e.detail) || {});
    // Diashow verlassen (Schließen, Zurück, Seite neu laden): Sitzung beenden, damit das letzte Foto nicht auf dem Fernseher stehen bleibt und der Foto-Server nicht weiterläuft
    function castEnde() { closed = true; removeEventListener('mtcast', castEvt); removeEventListener('pagehide', castEnde); if (castOk && (castAn || castZ !== 'aus')) { try { cast.stop(); } catch (e) { /* schon beendet */ } } castAn = false; }
    let closed = false;
    if (bcast) {
      addEventListener('mtcast', castEvt); addEventListener('pagehide', castEnde);
      bcast.onclick = e => { e.stopPropagation(); poke(); try { if (castAn) cast.stop(); else cast.start(); } catch (err) { castNote('Streamen auf den Fernseher ist auf diesem Gerät nicht möglich.'); } };
      try { const st = JSON.parse(cast.status()); if (st.zustand === 'verbunden') castStatus(st); } catch (err) { /* ohne Zustand */ }
    }
    prv.onclick = e => { e.stopPropagation(); show(i - 1); loop(); poke(); };
    nxb.onclick = e => { e.stopPropagation(); show(i + 1); loop(); poke(); };
    if (shr) shr.onclick = e => { e.stopPropagation(); if (!paused) pp.click(); Show.share(opts.tour, opts.pts, list); };
    pp.onclick = e => { e.stopPropagation(); paused = !paused; pp.innerHTML = Ico.svg(paused ? 'play' : 'pause'); pp.title = pp.ariaLabel = paused ? 'Abspielen' : 'Pause'; loop(); poke(); };
    spd.onclick = async e => { e.stopPropagation(); const order = [3, 6, 10, 15]; sec = order[(order.indexOf(sec) + 1) % order.length]; spd.textContent = sec + ' s'; await Set_.set('showSec', sec); loop(); poke(); };
    ctl.querySelector('#sh-x').onclick = e => { e.stopPropagation(); close(); };
    let x0 = null, y0 = null, swiped = 0;
    el.addEventListener('touchstart', e => { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, { passive: true });
    el.addEventListener('touchend', e => { if (x0 == null) return; const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0; x0 = null; if (Math.abs(dx) > 50 && Math.abs(dx) > 1.5 * Math.abs(dy)) { swiped = Date.now(); show(dx < 0 ? i + 1 : i - 1); loop(); poke(); } });
    el.addEventListener('click', e => {
      if (Date.now() - swiped < 500 || e.target.closest('.sh-ctl')) return;
      const x = e.clientX / innerWidth;
      if (x > 1 / 3 && x < 2 / 3) { poke(); return; }
      show(x < 1 / 3 ? i - 1 : i + 1); loop(); poke();
    });
    document.addEventListener('keydown', key);
    document.body.append(el); window.__show = { close };
    try { if (window.MTApp && MTApp.keepScreenOn) MTApp.keepScreenOn(true); } catch (e) { /* egal */ }
    try { Native.call('fullscreen', { on: true }).catch(() => {}); } catch (e) { /* ohne Hülle egal */ }
    poke(); show(opts.start || 0); loop();
  },
  /** Eigenständige HTML-Diashow (alles eingebettet, läuft offline) als String. items: [{s: Bild als dataURL, c: Zeit, n: Notiz}]. */
  html(t, pts, items) {
    const SYM = s => s.replace(/ class="ic"| width="\d+" height="\d+"| fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/g, '');      // Größe und Strich legt das eingebettete CSS fest
    const stats = [[F.km(t.dist), 'Strecke'], [F.m(t.up), 'Aufstieg'], [t.dur ? F.dur(t.dur) : '–', 'Dauer']].map(x => `<div><b>${esc(x[0])}</b><small>${x[1]}</small></div>`).join('');
    const svg = pts && pts.length > 1 ? previewSvg(pts, '#f2c230', { w: 640, h: 280, pad: 24, sw: 3, ends: 5, endsA: '#0e2a2b' }) : '';
    // "<" und Zeilentrenner maskieren, damit die Daten das Skript nicht vorzeitig beenden
    const data = JSON.stringify(items).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
    return `<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(t.name)}</title><style>
*{box-sizing:border-box}body{margin:0;background:#0e2a2b;color:#eef3f2;font:16px/1.4 system-ui,sans-serif}
header{padding:20px 16px 8px;max-width:900px;margin:0 auto}h1{margin:0 0 2px;font-size:26px}.d{opacity:.75}
.st{display:flex;gap:24px;margin-top:12px}.st b{display:block;font-size:20px}.st small{opacity:.7}
.map{max-width:900px;margin:0 auto;padding:0 16px;text-align:center}.map svg{max-width:100%;height:auto}
#sh{position:relative;max-width:900px;height:70vh;min-height:320px;margin:12px auto 0;background:#000;overflow:hidden;user-select:none;-webkit-user-select:none}
#sh img{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;opacity:0;transition:opacity 1s}#sh img.on{opacity:1}
#cap{position:absolute;left:0;right:0;bottom:0;padding:28px 14px 12px;background:linear-gradient(transparent,rgba(0,0,0,.75));pointer-events:none;text-shadow:0 1px 4px #000}
#cap small{display:block;opacity:.85}#cnt{position:absolute;top:10px;right:12px;background:rgba(0,0,0,.55);padding:2px 10px;border-radius:12px;font-size:14px}
.ctl{position:absolute;top:10px;left:12px;display:flex;gap:8px}.ctl button{display:grid;place-items:center;box-sizing:border-box;padding:0;background:rgba(0,0,0,.55);color:#fff;border:0;border-radius:50%;width:48px;height:48px;cursor:pointer}.ctl button:active{background:rgba(255,255,255,.28)}.ctl svg{width:24px;height:24px;fill:none;stroke:currentColor;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round}
footer{text-align:center;opacity:.6;font-size:13px;padding:16px}
</style></head><body>
<header><h1>${esc(t.name)}</h1><div class="d">${esc(F.date(t.start))}</div><div class="st">${stats}</div></header>
<div class="map">${svg}</div>
<div id="sh"><img id="a" alt=""><img id="b" alt=""><div id="cap"></div><div id="cnt"></div><div class="ctl"><button id="pv" aria-label="Vorheriges Foto" title="Vorheriges Foto">${SYM(Ico.svg('prev'))}</button><button id="pp" aria-label="Pause" title="Pause">${SYM(Ico.svg('pause'))}</button><button id="nx" aria-label="Nächstes Foto" title="Nächstes Foto">${SYM(Ico.svg('next'))}</button></div></div>
<footer>Erstellt mit Mein Tourentagebuch</footer>
<script>
var D=${data},i=0,c=0,paused=false,tm=null,L=[document.getElementById('a'),document.getElementById('b')],sh=document.getElementById('sh'),pp=document.getElementById('pp');
function show(n){i=(n+D.length)%D.length;var nx=L[1-c],ol=L[c],d=D[i];nx.src=d.s;nx.className='on';ol.className='';c=1-c;
var cap=document.getElementById('cap');cap.textContent='';var a=document.createElement('span');a.textContent=d.c;cap.appendChild(a);
if(d.n){var b=document.createElement('small');b.textContent=d.n;cap.appendChild(b)}
document.getElementById('cnt').textContent=(i+1)+' / '+D.length}
function loop(){clearTimeout(tm);if(!paused&&D.length>1)tm=setTimeout(function(){show(i+1);loop()},5000)}
var PL=${JSON.stringify(SYM(Ico.svg('play'))).replace(/</g, '\\u003c')},PA=${JSON.stringify(SYM(Ico.svg('pause'))).replace(/</g, '\\u003c')};
function toggle(){paused=!paused;pp.innerHTML=paused?PL:PA;pp.title=pp.ariaLabel=paused?'Abspielen':'Pause';loop()}
function go(n){show(n);loop()}
document.getElementById('pv').onclick=function(e){e.stopPropagation();go(i-1)};
document.getElementById('nx').onclick=function(e){e.stopPropagation();go(i+1)};
pp.onclick=function(e){e.stopPropagation();toggle()};
sh.onclick=function(e){var r=sh.getBoundingClientRect(),x=(e.clientX-r.left)/r.width;if(x<.33)go(i-1);else if(x>.67)go(i+1);else toggle()};
document.onkeydown=function(e){if(e.key==='ArrowRight')go(i+1);else if(e.key==='ArrowLeft')go(i-1);else if(e.key===' '){e.preventDefault();toggle()}};
show(0);loop();
</script></body></html>`;
  },
  /** Baut die HTML-Diashow zur Tour und gibt sie über das Teilen-Menü der App weiter. */
  async share(t, pts, photos) {
    if (!Native.available()) { toast('Teilen geht nur in der App'); return; }
    const ps = (photos || []).filter(p => p && p.id && !p.video && !/v$/.test(p.id));
    if (!t || !ps.length) { toast('Keine Fotos vorhanden'); return; }
    try {
      await PhotoSources.progress('Diashow erstellen', async (upd) => {
        let lim = ps.length > 25 ? [1280, 0.72] : [1600, 0.8], tot = 0;
        const items = [], n = ps.length + 1;
        for (let k = 0; k < ps.length; k++) {
          upd(k, n);
          try {
            const img = await new Promise((ok, no) => { const im = new Image(); im.onload = () => ok(im); im.onerror = no; im.src = Photos.url(ps[k].id); });
            const sc = Math.min(1, lim[0] / Math.max(img.naturalWidth, img.naturalHeight)), cv = document.createElement('canvas');
            cv.width = Math.max(1, Math.round(img.naturalWidth * sc)); cv.height = Math.max(1, Math.round(img.naturalHeight * sc));
            cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
            const s = cv.toDataURL('image/jpeg', lim[1]); cv.width = cv.height = 0;
            tot += s.length;
            if (tot > 40e6) lim = [1280, 0.72];   // Datei sonst zu groß für Mail/Messenger: Rest kleiner
            items.push({ s, c: ps[k].ts ? new Date(ps[k].ts).toLocaleString('de-DE', { dateStyle: 'long', timeStyle: 'short' }) : '', n: ps[k].note || '' });
          } catch (e) { /* unlesbares Foto überspringen */ }
        }
        if (!items.length) throw new Error('Keine Fotos lesbar');
        upd(ps.length, n, 'Datei übergeben');
        // Dateiname mit Tourname: Umlaute umschreiben, Rest auf sichere Zeichen beschränken (die Hülle erlaubt nur A–Z, 0–9, . _ -)
        const slug = String(t.name || '').replace(/[äÄ]/g, 'ae').replace(/[öÖ]/g, 'oe').replace(/[üÜ]/g, 'ue').replace(/ß/g, 'ss')
          .normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 60);
        const fname = 'Diashow' + (slug ? '_' + slug : '') + '.html';
        const buf = new TextEncoder().encode(Show.html(t, pts, items)), CH = 512 * 1024;
        for (let o = 0; o < buf.length; o += CH) {
          let bin = ''; const part = buf.subarray(o, o + CH);
          for (let q = 0; q < part.length; q += 8192) bin += String.fromCharCode.apply(null, part.subarray(q, q + 8192));
          await Native.json('appendCache', { name: fname, b64: btoa(bin), reset: o === 0 });
        }
        await Native.call('shareCache', { name: fname, mime: 'text/html', title: 'Diashow teilen' });
      });
    } catch (e) { toastFehler('Teilen', e); }
  },
  /** Fotos zu einer Liste von Touren (mit Tourname), nach Zeit sortiert. */
  async forTours(tours) {
    const out = [];
    for (const t of tours) (await DB.byIndex('photos', 'tour', t.id)).forEach(p => out.push(Object.assign({ tourName: t.name }, p)));
    return out.sort((a, b) => (a.ts || 0) - (b.ts || 0));
  },
};
