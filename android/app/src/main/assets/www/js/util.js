'use strict';
/* Hilfsfunktionen: DOM, Formate, Dialoge, Brücke zur Android-Hülle */
const $ = (s, r) => (r || document).querySelector(s);
const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
function h(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  for (const k in (attrs || {})) {
    const v = attrs[k];
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'html') e.innerHTML = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(e.style, v);
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat()) if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(String(c)));
  return e;
}
/* 2.27.1: Das eingebaute append/prepend/replaceChildren schreibt null, undefined und false als Text („null“). Wie h() lassen sie diese Werte jetzt weg und lösen verschachtelte Listen auf. */
(function () {
  const rein = k => k.flat(Infinity).filter(c => c != null && c !== false);
  for (const T of [Element, DocumentFragment]) for (const m of ['append', 'prepend', 'replaceChildren']) {
    const orig = T.prototype[m];
    if (orig) T.prototype[m] = function (...k) { return orig.apply(this, rein(k)); };
  }
})();
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const sleep = ms => new Promise(r => setTimeout(r, ms));
/** 2.20.0: Zahl mit ausgeschriebener Ein- oder Mehrzahl – „1 Foto“, „3 Fotos“ (statt „Foto(s)“). */
const anz = (n, eins, viele) => n + ' ' + (n === 1 ? eins : viele);

/* Zentrale Formate (2.20.0; 2.20.1: Zahl und Einheit mit geschütztem Leerzeichen U+00A0, nie getrennt; Leitfaden Regel 10): km und m mit Komma, Dauer „1:05 Std.“ bzw. „45 Min.“, Datum TT.MM.JJJJ. Eigene Formate in Ansichten nicht neu erfinden. */
const F = {
  km: m => { if (m == null) return '–'; if (m < 1000) return Math.round(m) + '\u00a0m'; const d = m < 100000 ? 1 : 0; return (m / 1000).toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d }) + '\u00a0km'; },      // 2.24.0: Tausenderpunkt ab 1.000 km, wie F.m
  km2: m => m == null ? '–' : (m / 1000).toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 }),
  /** 2.24.0: Koordinaten mit Komma und Himmelsrichtung: „47,12300° N · 9,10000° O“ (n Nachkommastellen) – nur zur Anzeige. */
  koord: (lat, lon, n) => { const f = v => Math.abs(v).toLocaleString('de-DE', { minimumFractionDigits: n == null ? 5 : n, maximumFractionDigits: n == null ? 5 : n }); return f(lat) + '\u00a0° ' + (lat < 0 ? 'S' : 'N') + ' · ' + f(lon) + '\u00a0° ' + (lon < 0 ? 'W' : 'O'); },
  m: m => m == null || isNaN(m) ? '–' : Math.round(m).toLocaleString('de-DE') + '\u00a0m',
  dur: s => { if (s == null || isNaN(s)) return '–'; s = Math.round(s); const hh = Math.floor(s / 3600), mm = Math.floor(s % 3600 / 60); if (hh >= 100) return Math.round(s / 3600).toLocaleString('de-DE') + '\u00a0Std.'; return hh ? hh + ':' + String(mm).padStart(2, '0') + '\u00a0Std.' : mm + '\u00a0Min.'; },      // 2.33.0: ab 100 Std. ohne Minuten und mit Tausenderpunkt („1.729 Std.“ statt „1729:54 Std.“): bleibt in der Kachel lesbar
  clock: s => { s = Math.round(s || 0); const hh = Math.floor(s / 3600), mm = Math.floor(s % 3600 / 60), ss = s % 60; return (hh ? hh + ':' : '') + String(mm).padStart(2, '0') + ':' + String(ss).padStart(2, '0'); },
  date: ms => ms ? new Date(ms).toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' }) : '–',
  dshort: ms => ms ? new Date(ms).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '–',      // 2.20.0: TT.MM.JJJJ (bis 2.19 zweistellige Jahreszahl)
  time: ms => ms ? new Date(ms).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }) : '–',
  kmh: ms => (ms * 3.6).toFixed(1).replace('.', ',') + '\u00a0km/h',      // 2.24.0: Tempo aus m/s
  speed: (m, s) => s > 0 ? (m / s * 3.6).toFixed(1).replace('.', ',') + '\u00a0km/h' : '–',
  size: b => b > 1048576 ? (b / 1048576).toFixed(1).replace('.', ',') + '\u00a0MB' : Math.round(b / 1024) + '\u00a0KB',
};

/** Meldung. aktion = { text, fn } (2.27.0): ein Knopf in der Meldung, z. B. „Rückgängig“; die Meldung bleibt dann länger (Vorgabe 8 s) und ist antippbar. */
function toast(msg, ms, aktion) {
  let t = $('#toast');
  if (!t) { t = h('div', { id: 'toast', role: 'status' }); document.body.append(t); }
  t.textContent = msg; t.classList.add('on'); t.classList.toggle('mit', !!aktion);
  if (aktion) t.append(h('button', { class: 'toast-a', id: 'toast-a', onclick: () => { clearTimeout(toast._t); t.classList.remove('on', 'mit'); aktion.fn(); } }, aktion.text));
  clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('on', 'mit'), ms || (aktion ? 8000 : 3200));
}

/** 2.24.0: Fehlermeldung nach Leitfaden Regel 5: „<Vorgang> nicht möglich: <Grund>“ – nie die rohe Systemmeldung allein. e = Error oder Text. */
function fehlerText(vorgang, e) {
  let g = String((e && e.message) || e || '').trim().replace(/^(Error|TypeError|RangeError):\s*/, '').replace(/\s+$/, '');
  if (/^[^.]*\.$/.test(g)) g = g.slice(0, -1);      // ein einzelner Satz: ohne Schlusspunkt
  if (!g) g = 'unbekannter Fehler';
  return vorgang + ' nicht möglich: ' + g;
}
function toastFehler(vorgang, e, ms) { toast(fehlerText(vorgang, e), ms || 5000); }

/** Blatt: Dialog, der von unten hochfährt. Gibt {el, close} zurück. Schließt mit ✕, Tipp daneben, Zurück-Taste oder Escape. */
function sheet(title, content, opts) {
  const back = h('div', { class: 'sheet-back', onclick: e => { if (e.target === back) close(); } });
  const box = h('div', { class: 'sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': title, tabindex: '-1' },
    h('div', { class: 'sheet-h' }, h('b', null, title), h('button', { class: 'ico', 'aria-label': 'Schließen', onclick: () => close(), html: Ico.svg('close') })),
    h('div', { class: 'sheet-b' }, content));
  const before = document.activeElement;
  back.append(box); document.body.append(back);
  requestAnimationFrame(() => back.classList.add('on'));
  /* 2.24.0: Fokusfalle – was hinter dem Blatt liegt, ist solange „inert“ (kein Fokus, keine Antippen, für TalkBack verborgen); dazu hält die Tab-Taste den Fokus im Blatt */
  const hinten = Array.from(document.body.children).filter(e => e !== back && e.id !== 'toast' && !e.inert && !/^(SCRIPT|STYLE|LINK)$/.test(e.tagName));
  hinten.forEach(e => { e.inert = true; });
  const freigeben = () => { hinten.forEach(e => { e.inert = false; }); wache.disconnect(); };
  const wache = new MutationObserver(() => { if (!back.isConnected) freigeben(); });      // wird das Blatt von außen aus der Seite genommen, bleibt nichts gesperrt
  wache.observe(document.body, { childList: true });
  const fokussierbar = () => Array.from(box.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]):not([type=hidden]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])')).filter(x => x.offsetParent !== null || x === document.activeElement);
  const onKey = e => {
    if (sheet.stack[sheet.stack.length - 1] !== api) return;
    if (e.key === 'Escape') { e.stopPropagation(); close(); return; }
    if (e.key !== 'Tab') return;
    const f = fokussierbar(), ak = document.activeElement;
    if (!f.length) { e.preventDefault(); return; }
    if (!box.contains(ak) || ak === box) { e.preventDefault(); (e.shiftKey ? f[f.length - 1] : f[0]).focus(); }
    else if (e.shiftKey && ak === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
    else if (!e.shiftKey && ak === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
  };
  document.addEventListener('keydown', onKey);
  let closed = false;
  function close() {
    if (closed) return; closed = true;
    document.removeEventListener('keydown', onKey);
    freigeben();
    back.classList.remove('on'); setTimeout(() => back.remove(), 180); sheet.stack = sheet.stack.filter(x => x !== api);
    try { if (before && before.isConnected && before.focus) before.focus({ preventScroll: true }); } catch (e) { /* egal */ }
    if (opts && opts.onclose) opts.onclose();
  }
  const api = { el: box, close };
  (sheet.stack = sheet.stack || []).push(api);
  try { box.focus({ preventScroll: true }); } catch (e) { /* egal */ }
  return api;
}
/** Rückfrage; Hauptaktion rot bei Löschen/Verwerfen/Leeren oder mit opts.gefahr (Daten gehen verloren, z. B. „Zusammenführen“, „Ersetzen“). */
function confirmBox(title, text, okLabel, opts) {
  return new Promise(res => {
    let done = false;
    const s = sheet(title, h('div', null, h('p', null, text),
      h('div', { class: 'row end' }, h('button', { class: 'btn', onclick: () => { done = true; s.close(); res(false); } }, 'Abbrechen'),
        h('button', { class: 'btn pri' + ((opts && opts.gefahr) || /^(Löschen|Verwerfen|Leeren)$/.test(okLabel || '') ? ' danger' : ''), onclick: () => { done = true; s.close(); res(true); } }, okLabel || 'Weiter'))), { onclose: () => { if (!done) res(false); } });      // 2.20.0: kein „OK“; Löschen rot (Leitfaden Regel 1)
  });
}
/** Von außen geöffnete Strecke: gemacht oder geplant? Gibt 'done', 'planned' oder null (Abbrechen) zurück. */
function frageGemachtGeplant(n) {
  return new Promise(res => {
    let done = false;
    const pick = v => () => { done = true; s.close(); res(v); };
    const s = sheet(n > 1 ? n + ' Strecken öffnen' : 'Strecke öffnen', h('div', null,
      h('p', null, n > 1 ? 'Wurden diese Strecken schon gegangen oder sind sie nur geplant?' : 'Wurde diese Strecke schon gegangen oder ist sie nur geplant?'),
      h('p', { class: 'muted small' }, 'Gemacht kommt als Tour ins Tagebuch. Geplant erscheint unter den Planungen, ohne Zeiten.'),
      h('div', { class: 'row end wrap' }, h('button', { class: 'btn', id: 'sh-abbruch', onclick: pick(null) }, 'Abbrechen'),
        h('button', { class: 'btn', id: 'sh-geplant', onclick: pick('planned') }, 'Geplant'),
        h('button', { class: 'btn pri', id: 'sh-gemacht', onclick: pick('done') }, 'Gemacht'))), { onclose: () => { if (!done) res(null); } });
  });
}
function askText(title, label, value, okLabel) {
  return new Promise(res => {
    let done = false;
    const inp = h('input', { type: 'text', value: value || '', placeholder: label, onkeydown: e => { if (e.key === 'Enter') { e.preventDefault(); done = true; s.close(); res(inp.value); } } });      // 2.25.0: Enter bestätigt
    const s = sheet(title, h('div', null, h('label', { class: 'fld' }, label, inp),
      h('div', { class: 'row end' }, h('button', { class: 'btn', onclick: () => { done = true; s.close(); res(null); } }, 'Abbrechen'),
        h('button', { class: 'btn pri', onclick: () => { done = true; s.close(); res(inp.value); } }, okLabel || 'Speichern'))), { onclose: () => { if (!done) res(null); } });
    setTimeout(() => inp.focus(), 250);
  });
}

/** Leerer Zustand ohne Touren – auf Start- und Tourenseite derselbe: sagt, wie es losgeht. */
function welcomeHero() {
  return UI.empty({ icon: 'peak', cls: 'welcome', title: 'Willkommen im Tourentagebuch',
    text: 'Hier stehen bald deine Touren: Strecke, Höhenprofil, Fotos. Zeichne die erste auf oder hol die bisherigen herein. Alles bleibt auf deinem Handy.',
    actions: [UI.sign('Aufzeichnung starten', { href: '#/rec' }),
      h('a', { class: 'btn', href: '#/import', html: Ico.svg('download') + '<span>Touren importieren</span>' }),
      h('a', { class: 'btn', href: '#/plan', html: Ico.svg('route') + '<span>Tour planen</span>' })] });
}

/* ---- Brücke zur Android-Hülle (Promise-Wrapper um MTApp.call) ---- */
const Native = {
  _id: 0, _cbs: {},
  available: () => !!window.MTApp,
  call(method, args) {
    return new Promise((ok, fail) => {
      if (!window.MTApp) return fail(new Error('Nur in der Android-App verfügbar'));
      const id = ++Native._id;
      Native._cbs[id] = [ok, fail];
      try { window.MTApp.call(String(id), method, JSON.stringify(args || {})); } catch (e) { delete Native._cbs[id]; fail(e); }
    });
  },
  async json(method, args) { const r = await Native.call(method, args); return typeof r === 'string' ? JSON.parse(r) : r; },
  /** HTTP über die Hülle (kein CORS). Ohne Hülle (Browser-Test) über fetch. */
  async http(o) {
    if (window.MTApp) return Native.json('http', o);
    const r = await fetch(o.url, { method: o.method || 'GET', headers: o.headers, body: o.body });
    const hd = {}; r.headers.forEach((v, k) => hd[k] = v);
    return { status: r.status, headers: hd, body: await r.text() };
  },
};
window.__mtcb = (id, ok, json) => {
  const c = Native._cbs[id]; if (!c) return; delete Native._cbs[id];
  if (ok) { try { c[0](json); } catch (e) { c[1](e); } } else c[1](new Error(json));
};
const App = window.MTApp ? window.MTApp : null;
function appSync(fn, ...a) { try { return App && App[fn] ? App[fn](...a) : null; } catch (e) { return null; } }
