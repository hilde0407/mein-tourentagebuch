'use strict';
/* Gerätecheck (2.57.0, nur im Entwicklermodus): Seite #/geraetecheck (Einstellungen › Über die App › Entwicklermodus). Misst WebGL, Bildrate in einer 3D-Geländeszene, Gerät, Android (Gerät, Version,
   WebView, Textgröße über die Brücke „info“), Fehler, Browser, Verbindung und Speicher; Ergebnis mit Ampel und „Ergebnis kopieren“ (ohne persönliche Daten: keine Namen, Orte, Tournamen oder Adressen).
   Rechnung: js/calc-geraetecheck.js, Fehlerzähler: js/fehlerzaehler.js. Wie Meine Touren 3.112.0 (dort js/83-geraetecheck.js). Ohne Entwicklermodus zeigt die Seite nur den Hinweis, wo man ihn einschaltet.
   Test-Haken: window.GC_MESS = {dauerMs: 5000, szene: async () => Bildabstände in ms} (nur Tests ändern ihn). */
window.GC_MESS = window.GC_MESS || { dauerMs: 5000, szene: null };
const GC = {
  erg: null, text: '',
  AMPEL: { gruen: 'In Ordnung', gelb: 'Eingeschränkt', rot: 'Problem', grau: 'Unbekannt' },
  an: () => Set_.get('entwickler') === true,
  /** Karte „Entwicklermodus“ für Einstellungen › Über die App: Schalter, Erklärung und – nur wenn eingeschaltet – der Weg zum Gerätecheck */
  karte() {
    const box = h('div', { id: 'gc-box' });
    const zeige = () => {
      box.innerHTML = '';
      if (GC.an()) box.append(h('div', { class: 'row wrap' }, h('a', { class: 'btn', id: 'gc-open', href: '#/geraetecheck' }, 'Gerätecheck öffnen')),
        h('p', { class: 'muted small' }, 'Prüft, ob das Handy die 3D-Ansichten schafft: Grafik, Bildrate, Speicher, Fehler. Das Ergebnis lässt sich kopieren und weitergeben, ohne Namen, Orte oder Tournamen.'));
    };
    zeige();
    return [UI.toggle('Entwicklermodus einschalten', GC.an(), async v => { await Set_.set('entwickler', !!v); zeige(); }, { id: 'set-entwickler' }), box];
  },
};

function gcWebglInfo() {
  const c = document.createElement("canvas");
  let gl = null, v = 0;
  try {
    gl = c.getContext("webgl2");
    if (gl) v = 2;
    else {
      gl = c.getContext("webgl") || c.getContext("experimental-webgl");
      if (gl) v = 1;
    }
  } catch (e) {}
  if (!gl) return null;
  const dbg = gl.getExtension("WEBGL_debug_renderer_info");
  const r = {
    version: v,
    derivatives: v === 2 || !!gl.getExtension("OES_standard_derivatives"),
    maxTex: gl.getParameter(gl.MAX_TEXTURE_SIZE),
    renderer: dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : "",
    anbieter: dbg ? gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL) : "",
  };
  const l = gl.getExtension("WEBGL_lose_context");
  if (l) l.loseContext();
  return r;
}

/* Standardszene: 3D-Gelände aus 96×96 Rasterpunkten, drehende Kamera, Schattierung nach Neigung; je Bild wird ein Pixel gelesen, damit die Grafik wirklich fertig ist.
   Gibt die Abstände der Bilder in ms zurück (null, wenn kein WebGL). Abbruch bei verdeckter Seite. */
function gcSzene(cv, dauerMs) {
  return new Promise(res => {
    const gl = cv.getContext("webgl", {antialias: false, preserveDrawingBuffer: false});
    if (!gl) return res({abstaende: null, verdeckt: false});
    const N = 96, pos = new Float32Array(N * N * 3), idx = [];
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const x = i / (N - 1) * 2 - 1, z = j / (N - 1) * 2 - 1;
        const h = 0.22 * Math.sin(x * 5) * Math.cos(z * 4) + 0.12 * Math.sin(x * 11 + z * 7) + 0.06 * Math.cos(z * 17);
        pos.set([x, h, z], (j * N + i) * 3);
      }
    for (let j = 0; j < N - 1; j++)
      for (let i = 0; i < N - 1; i++) {
        const a = j * N + i;
        idx.push(a, a + N, a + 1, a + 1, a + N, a + N + 1);
      }
    const vs = "attribute vec3 p;uniform mat4 m;varying vec3 q;void main(){q=p;gl_Position=m*vec4(p,1.);}";
    const fs = "precision mediump float;varying vec3 q;void main(){float s=.5+.5*sin(q.x*40.)*sin(q.z*40.);vec3 c=mix(vec3(.25,.5,.25),vec3(.8,.78,.72),smoothstep(.0,.3,q.y));gl_FragColor=vec4(c*(.6+.4*s)*(.7+q.y),1.);}";
    const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); return o; };
    const pr = gl.createProgram();
    gl.attachShader(pr, sh(gl.VERTEX_SHADER, vs));
    gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(pr);
    gl.useProgram(pr);
    const vb = gl.createBuffer(), ib = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vb);
    gl.bufferData(gl.ARRAY_BUFFER, pos, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idx), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(pr, "p");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 3, gl.FLOAT, false, 0, 0);
    const um = gl.getUniformLocation(pr, "m");
    gl.enable(gl.DEPTH_TEST);
    gl.viewport(0, 0, cv.width, cv.height);
    const ab = [], t0 = performance.now();
    let last = 0, verdeckt = false;
    const bild = t => {
      if (document.hidden) verdeckt = true;
      if (last) ab.push(t - last);
      last = t;
      const w = (t - t0) / 1000 * 0.6, c = Math.cos(w), s = Math.sin(w), a = cv.width / cv.height;
      const f = 1 / Math.tan(0.5), zn = 0.1, zf = 10, ca = Math.cos(0.9), sa = Math.sin(0.9);
      /* Modell → Sicht: Drehung y (w), dann Neigung x (0.9), dann Abstand 2.6 */
      const R = (x, y, z) => {
        const x1 = c * x + s * z, z1 = -s * x + c * z;
        const y2 = ca * y - sa * z1, z2 = sa * y + ca * z1 - 2.6;
        return [x1 * f / a, y2 * f, (z2 * (zf + zn) + 2 * zf * zn) / (zn - zf), -z2];
      };
      const ex = R(1, 0, 0), ey = R(0, 1, 0), ez = R(0, 0, 1), eo = R(0, 0, 0);
      const mm = new Float32Array([
        ex[0] - eo[0], ex[1] - eo[1], ex[2] - eo[2], ex[3] - eo[3],
        ey[0] - eo[0], ey[1] - eo[1], ey[2] - eo[2], ey[3] - eo[3],
        ez[0] - eo[0], ez[1] - eo[1], ez[2] - eo[2], ez[3] - eo[3],
        eo[0], eo[1], eo[2], eo[3],
      ]);
      gl.uniformMatrix4fv(um, false, mm);
      gl.clearColor(0.7, 0.8, 0.9, 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.drawElements(gl.TRIANGLES, idx.length, gl.UNSIGNED_SHORT, 0);
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
      if (t - t0 < dauerMs) requestAnimationFrame(bild);
      else res({abstaende: ab, verdeckt});
    };
    requestAnimationFrame(bild);
  });
}

async function gcSammeln(cv, fort) {
  const G = Geraetecheck, ua = navigator.userAgent || '', Z = window.__fz || { anzahl: 0, abgelehnt: 0, ressource: 0, letzte: [] };
  const m = { webgl: gcWebglInfo(), ungueltig: false, fps: null };
  fort('Messe die Bildrate …');
  if (typeof GC_MESS.szene === 'function') {
    const r = await GC_MESS.szene();
    m.fps = G.bildStat(r.abstaende || r);
    m.ungueltig = !!(r && r.verdeckt);
  } else if (m.webgl) {
    const r = await gcSzene(cv, GC_MESS.dauerMs || 5000);
    m.ungueltig = r.verdeckt;
    m.fps = r.abstaende ? G.bildStat(r.abstaende) : null;
  }
  fort('Prüfe Gerät und Speicher …');
  m.geraet = { speicherGB: navigator.deviceMemory || null, kerne: navigator.hardwareConcurrency || null, breite: screen.width, hoehe: screen.height, dpr: window.devicePixelRatio || 1 };
  let appZ = null, info = null, version = '';
  if (window.MTApp) {
    try { appZ = String(MTApp.logText() || '').split('\n').filter(l => /fehler|error|exception|abgest/i.test(l)).length; } catch (e) { appZ = null; }
    try { info = await Native.json('info'); version = String(info.version || ''); } catch (e) { info = null; }
  }
  m.fehler = { anzahl: Z.anzahl, abgelehnt: Z.abgelehnt, ressource: Z.ressource, appZeilen: appZ };
  m.android = info ? { device: info.device, android: info.android, webview: info.webview, textZoom: info.textZoom, fontScale: info.fontScale } : null;
  m.browser = { ua, webview: info && info.webview };
  m.online = navigator.onLine !== false;
  try { m.speicher = navigator.storage && navigator.storage.estimate ? await navigator.storage.estimate().then(e => ({ quota: e.quota, belegt: e.usage })) : null; } catch (e) { m.speicher = null; }
  let handy = G.handyAusUa(ua);
  if (info && info.device) handy = String(info.device).slice(0, 50) + (info.android ? ' (Android ' + String(info.android).split(' ')[0] + ')' : '');
  return { m, ctx: { version, handy, zeit: new Date(), fehlerTexte: (Z.letzte || []).map(x => x.text) } };
}

function gcZeigen(erg, ctx) {
  GC.erg = erg;
  GC.text = Geraetecheck.bericht(erg, ctx);
  const zeilen = erg.zeilen.map(z => `<div class="gczeile" data-s="${esc(z.s)}"><span class="gcl" data-s="${esc(z.s)}">${esc(GC.AMPEL[z.s])}</span><div><b>${esc(z.titel)}</b><div>${esc(z.wert)}</div>${z.hinweis ? `<div class="muted small">${esc(z.hinweis)}</div>` : ''}</div></div>`).join('');
  const res = document.getElementById('gcres');
  res.innerHTML = `<div class="gcgesamt" data-s="${esc(erg.gesamt)}" role="status"><span class="gcl" data-s="${esc(erg.gesamt)}">${esc(GC.AMPEL[erg.gesamt])}</span> Gesamtergebnis</div>${zeilen}
    <div class="row wrap"><button type="button" class="btn" id="gccopy">Ergebnis kopieren</button><span class="ok" id="gcok" role="status" aria-live="polite"></span></div>
    <textarea id="gctext" class="gctext" readonly rows="10" aria-label="Ergebnis als Text"></textarea>`;
  const ta = document.getElementById('gctext');
  ta.value = GC.text;
  document.getElementById('gccopy').onclick = async () => {
    let ok = false;
    try { await navigator.clipboard.writeText(GC.text); ok = true; }
    catch (e) { ta.focus(); ta.select(); try { ok = document.execCommand('copy'); } catch (e2) { /* egal */ } }
    document.getElementById('gcok').textContent = ok ? 'Kopiert' : 'Text markiert, bitte kopieren';
  };
}

Views['/geraetecheck'] = async root => {
  const body = h('div', { class: 'pad gcbody', id: 'gcbody' });
  root.append(topbar('Gerätecheck', { back: true }), body);
  if (!GC.an()) {
    body.append(UI.empty({ title: 'Nur im Entwicklermodus', text: 'Den Gerätecheck schaltest du unter Mehr → Einstellungen → Über die App → Entwicklermodus ein.', actions: [h('a', { class: 'btn', id: 'gc-zu', href: '#/settings/app' }, 'Zu den Einstellungen')] }));
    return;
  }
  const cv = h('canvas', { id: 'gccv', class: 'gccv', width: 320, height: 200, 'aria-hidden': 'true', hidden: true });
  const st = h('span', { class: 'muted', id: 'gcst', role: 'status', 'aria-live': 'polite' }), go = h('button', { type: 'button', class: 'btn pri', id: 'gcgo' }, 'Prüfen');
  const res = h('div', { class: 'gcres', id: 'gcres', hidden: true });
  body.append(UI.section('Messung', h('div', null,
    h('p', { class: 'muted' }, 'Misst in etwa 5 Sekunden, ob dieses Gerät die 3D-Ansichten schafft. Bitte die Seite währenddessen im Vordergrund lassen. Im Ergebnis stehen keine Namen, Orte oder Adressen.'),
    h('div', { class: 'row wrap' }, go, st), cv), { id: 'gc-sec' }), res);
  let weg = false;
  go.onclick = async () => {
    go.disabled = true; res.hidden = true; cv.hidden = false;
    try {
      const { m, ctx } = await gcSammeln(cv, t => { if (!weg) st.textContent = t; });
      if (weg) return;
      gcZeigen(Geraetecheck.bewerte(m), ctx);
      res.hidden = false; st.textContent = 'Fertig';
    } catch (e) { console.error('Gerätecheck', e); if (!weg) st.textContent = 'Gerätecheck nicht möglich: Die Messung ist abgebrochen'; }
    if (!weg) { cv.hidden = true; go.disabled = false; }
  };
  return () => { weg = true; };
};
