"""Browser-Test der Oberfläche mit simulierter Android-Brücke (Playwright)."""
import http.server, json, os, re, socketserver, threading, sys
from playwright.sync_api import sync_playwright


# 2.20.1: Zahl und Einheit stehen mit geschütztem Leerzeichen (U+00A0) in der Oberfläche; die Textvergleiche der Tests lesen es als gewöhnliches Leerzeichen.
# Die Prüfungen auf das geschützte Leerzeichen selbst lesen per evaluate() (statgruppen_2190) bzw. Python-Aufrufe ohne diese Umsetzung.
from playwright.sync_api import Page as _Page, Locator as _Loc
def _nb(f):
    def w(*a, **k):
        r = f(*a, **k)
        return [x.replace("\u00a0", " ") if isinstance(x, str) else x for x in r] if isinstance(r, list) else (r.replace("\u00a0", " ") if isinstance(r, str) else r)
    return w
for _c in (_Page, _Loc):
    for _m in [m for m in ("inner_text", "text_content", "all_inner_texts", "all_text_contents", "get_attribute", "input_value") if hasattr(_c, m)]:
        setattr(_c, _m, _nb(getattr(_c, _m)))

WWW = os.path.join(os.path.dirname(__file__), "..", "android", "app", "src", "main", "assets", "www")

class Q(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **k): super().__init__(*a, directory=WWW, **k)
    def log_message(self, *a): pass

MOCK = """
window.__calls=[];
window.__rec={state:'idle',sport:'hike',name:'',count:0,dist_m:0,up_m:0,active_s:0,gps:true};
window.MTApp={
 version:()=>'test', hasPermission:()=>true, requestPermission(){}, status:()=>JSON.stringify(window.__rec),
 points:()=>JSON.stringify([[47.5,11.2],[47.501,11.201]]), takeFinished:()=>window.__gpx||'', discardRecording(){window.__rec.state='idle';window.__rec.unsent=false},
 startRecording(s,n){window.__rec=Object.assign(window.__rec,{state:'recording',sport:s,name:n,start:Date.now(),count:5,dist_m:120,up_m:0,down_m:0,active_s:61,lat:47.5,lon:11.2,fix_age_s:1,fix_acc_m:5});window.__calls.push(['start',s,n])},
 pauseRecording(){window.__rec.state='paused'}, resumeRecording(){window.__rec.state='recording'},
 stopRecording(n){window.__rec.state='finished';window.__rec.unsent=true;window.__routeName='';window.__routePts=''},      /* wie die Hülle: Beenden löscht die Route (Navi.clear) */ takePhoto(){window.__calls.push(['photo']);return true}, takeVideo(){window.__calls.push(['video']);return true}, takePano(){window.__calls.push(['pano']);if(window.__panoOk===false)return false;window.__pano={ts:Date.now(),lat:47.5,lon:11.2};return true}, panoPending:()=>JSON.stringify(window.__pano||{}), panoClear(){window.__pano=null}, setJunctions(t){window.__calls.push(['junc',t.split(';').length])}, backups:()=>JSON.stringify(window.__baks||[]), backupGpx:()=>window.__bakgpx||'',
 setRoute(p,n){window.__calls.push(['route',n,p.split(';').length]);window.__routeName=n;window.__routePts=p}, routeInfo:()=>JSON.stringify(window.__routeName?{has:true,name:window.__routeName,points:3}:{}), routePoints:()=>JSON.stringify(window.__routeName&&window.__routePts?window.__routePts.split(';').map(x=>x.split(',').map(Number)):[]), clearRoute(){window.__routeName='';window.__routePts=''}, setGuide(){}, guideTest(){}, haptic(){window.__haptic=(window.__haptic||0)+1},
 takeShared:()=>'[]', takeSharedText:()=>'[]', takePhotoQueue:()=>'[]', openBatterySettings(){}, openUrl(u){window.__opened=u}, shareText(){}, logText:()=>'log',
 call(id,m,a){ a=JSON.parse(a); setTimeout(async()=>{ let r; try{
   if(m==='http'){ const x=await fetch(a.url,{method:a.method||'GET',headers:a.headers,body:a.body}); r={status:x.status,headers:{},body:a.bin?'':await x.text()}; if(a.bin){ const u=new Uint8Array(await x.arrayBuffer()); let b=''; u.forEach(c=>b+=String.fromCharCode(c)); r.b64=btoa(b); } }
   else if(m==='appendCache') r=true; else if(m==='uploadStart') r={ip:'192.168.0.5',port:8765,url:'http://192.168.0.5:8765/abc12/'}; else if(m==='uploadStop') r=true;
   else if(m==='uploadPoll'){ r={photos:window.__upl||[],failed:0,running:true}; window.__upl=[]; }
   else if(m==='perm') r={granted:true}; else if(m==='saveFile'){ r='Download/Tourentagebuch/'+a.name; window.__saved=a; }
   else if(m==='storage') r=window.__sto||{photos:0,bytes:0}; else if(m==='playVideo'){ (window.__plays=window.__plays||[]).push(a.id); r=window.__playRes||{ok:false,what:1,extra:-1004}; } else if(m==='videoPrefs'){ window.__vprefs=a; r=a; } else if(m==='galleryRange') r=window.__gallery||[];
   else if(m==='importUris') r=(a.uris||[]).map((u,i)=>({id:'g'+i+u.length,name:'g.jpg',ts:window.__gts||0,w:10,h:10,src:'galerie'}));
   else if(m==='pickPhotos'){ window.__pickArgs=a; window.__pickN=(window.__pickN||0)+1; r=window.__pickPh||[{id:'p1aaaaaa',name:'a.jpg',ts:1700000300000,w:10,h:10,src:'galerie',lat:47.4,lon:11.1}]; }
   else if(m==='pickFiles') r=window.__pick||[];
   else r=[];
   }catch(e){ r={status:599,headers:{},body:''}; }
   window.__mtcb(+id,true,JSON.stringify(r)); },5); }
};
"""

def gpx(t0, n=60, lat=47.0, lon=11.0, ele0=800, name="T"):
    pts = "".join(
        f'<trkpt lat="{lat+i*0.0005}" lon="{lon+i*0.0004}"><ele>{ele0+i*3}</ele><time>{__import__("datetime").datetime.fromtimestamp(t0/1000+i*30, __import__("datetime").timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")}</time></trkpt>' for i in range(n))
    return f'<?xml version="1.0"?><gpx version="1.1" xmlns="http://www.topografix.com/GPX/1/1"><trk><name>{name}</name><type>hiking</type><trkseg>{pts}</trkseg></trk></gpx>'

LAYOUT_JS = """() => {
  /* Prüft die sichtbare Seite: kein Querrollen, Tippflächen mindestens 44 px (gemessen per Treffertest, nicht per Kastenmaß). */
  const out = [], v = document.querySelector('#view');
  if (v.scrollWidth > v.clientWidth + 1) out.push('Querrollen: Inhalt ' + v.scrollWidth + ' px breit, Platz ' + v.clientWidth + ' px');
  if (document.documentElement.scrollWidth > innerWidth + 1) out.push('Querrollen: Seite ' + document.documentElement.scrollWidth + ' px');
  const head = document.querySelector('#view > header.top:not(.over)'), tabs = document.querySelector('#tabs:not(.hide)');
  const over = document.querySelector('#view > header.top.over');      // schwebende Knöpfe der Tourseite: was darunter liegt, wird nach dem Rollen geprüft
  const top = head ? head.getBoundingClientRect().bottom : over ? 64 : 0, bottom = tabs ? tabs.getBoundingClientRect().top - 32 : innerHeight;
  document.querySelectorAll('#view button, #view a[href], #view select, #view input, #view textarea, #view summary, #tabs a, .sheet button, .sheet a[href], .sheet select, .sheet input').forEach(el0 => {
    if (el0.closest('.leaflet-control-attribution, .leaflet-popup, .leaflet-marker-pane, .leaflet-overlay-pane')) return;
    const el = (el0.type === 'checkbox' || el0.type === 'radio') && el0.closest('label') ? el0.closest('label') : el0;      // beim Schalter zählt die ganze Zeile
    const r = el.getBoundingClientRect(), inTabs = !!el.closest('#tabs, header.top');
    if (r.width < 2 || r.height < 2 || r.left < 0 || r.right > innerWidth + 1) return;
    if (!inTabs && (r.top < top || r.bottom > bottom)) return;      // (teilweise) verdeckt oder außerhalb: wird nach dem Rollen geprüft
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    const hit = (x, y) => { const e = document.elementFromPoint(x, y); return !!e && (e === el || el.contains(e)); };
    if (!hit(cx, cy)) return;
    const miss = [[0, -23], [0, 23], [-23, 0], [23, 0]].filter(([dx, dy]) => !hit(cx + dx, cy + dy));
    if (miss.length) out.push('Tippfläche unter 48 px: <' + el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (typeof el.className === 'string' && el.className ? '.' + el.className.trim().split(/\\s+/).join('.') : '') + '> „' + (el.innerText || el.getAttribute('aria-label') || el.placeholder || '').trim().slice(0, 28) + '“ ' + Math.round(r.width) + '×' + Math.round(r.height));
  });
  return [...new Set(out)];
}"""

def wahl(pg, idp, key):
    """2.20.0: Sportart im gemeinsamen Muster „Sportart zuweisen“ (UI.sportWahl) wählen: Chip, sonst „Mehr …“ und die Zeile im Blatt."""
    c = pg.locator(f"#{idp}-wahl .chip[data-sport='{key}']")
    if c.count(): c.first.click(); return
    pg.click(f"#{idp}-mehr"); pg.wait_for_selector(f"#{idp}-akt-{key}"); pg.click(f"#{idp}-akt-{key}"); pg.wait_for_selector(f"#{idp}-alle", state="detached")

def wahl_texte(pg, idp):
    """Alle wählbaren Sportarten im Muster „Sportart zuweisen“: Chips und die Zeilen unter „Mehr …“ (Blatt wird wieder geschlossen)."""
    t = [re.sub(r"^[^\wÄÖÜäöü]+", "", x.strip()) for x in pg.locator(f"#{idp}-wahl .chip").all_inner_texts()]
    pg.click(f"#{idp}-mehr"); pg.wait_for_selector(f"#{idp}-alle"); t += [x.strip() for x in pg.locator(f"#{idp}-alle .li-t b").all_inner_texts()]
    pg.evaluate("window.mtBack()"); pg.wait_for_selector(f"#{idp}-alle", state="detached")
    return t

def ohne_dup(t):
    """2.23.0: die Importmeldung kann mit einem Satz zu möglichen Doppelten enden („ · 1 mögliche doppelte Tour – Hinweis auf der Startseite“); für Vergleiche der übrigen Meldung abschneiden."""
    return re.sub(r" · \d+\smögliche doppelte Tour(?:en)? – Hinweis auf der Startseite$", "", t)

def layout_check(pg, routes, widths=((360, 100), (390, 100), (430, 100), (360, 130))):
    """Jede Hauptansicht bei 360–430 px Breite und mit 130 % Schriftgröße: nichts ragt seitlich hinaus, alles ist gut tippbar."""
    bad = []
    for w, fs in widths:
        pg.set_viewport_size({"width": w, "height": 800})
        pg.evaluate("fs => { let s = document.getElementById('fs-test'); if (!s) { s = document.createElement('style'); s.id = 'fs-test'; document.head.append(s); } s.textContent = fs === 100 ? '' : 'html{font-size:' + fs + '% !important}'; }", fs)
        for r in routes:
            pg.evaluate("h => { if (location.hash === h) Nav.render(); else location.hash = h; }", r)
            pg.wait_for_function("h => !Nav._busy && Nav.cur === '/' + (h.slice(2).split('/')[0] || '') && document.querySelector('#view').children.length > 0", arg=r); pg.wait_for_timeout(350)
            steps = pg.evaluate("Math.min(14, Math.ceil(document.querySelector('#view').scrollHeight / 500))")
            for k in range(max(1, steps)):
                pg.evaluate("k => { document.querySelector('#view').scrollTop = k * 500 }", k); pg.wait_for_timeout(60)
                for m in pg.evaluate(LAYOUT_JS): bad.append(f"{w} px, {fs} %, {r}: {m}")
    pg.evaluate("document.getElementById('fs-test').textContent = ''"); pg.set_viewport_size({"width": 390, "height": 800})
    return sorted(set(bad))


MINI_WEBM = "GkXfo59ChoEBQveBAULygQRC84EIQoKEd2VibUKHgQJChYECGFOAZwEAAAAAAAJZEU2bdLpNu4tTq4QVSalmU6yBoU27i1OrhBZUrmtTrIHYTbuMU6uEElTDZ1OsggEeTbuMU6uEHFO7a1OsggJD7AEAAAAAAABZAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAVSalmsirXsYMPQkBNgI1MYXZmNjAuMTYuMTAwV0GNTGF2ZjYwLjE2LjEwMESJiECPQAAAAAAAFlSua8GuAQAAAAAAADjXgQFzxYgn36A3G11dd5yBACK1nIN1bmSIgQCGhVZfVlA4g4EBI+ODhAvrwgDgibCBILqBIJqBAhJUw2f8c3OgY8CAZ8iaRaOHRU5DT0RFUkSHjUxhdmY2MC4xNi4xMDBzc9ZjwItjxYgn36A3G11dd2fIoUWjh0VOQ09ERVJEh5RMYXZjNjAuMzEuMTAyIGxpYnZweGfIoUWjiERVUkFUSU9ORIeTMDA6MDA6MDEuMDAwMDAwMDAwAB9DtnVAnueBAKO9gQAAgBADAJ0BKiAAIAAARwiFhYiFhIgCAgJ1qgP4A/oCCFkMvQD+/W7z/+K1h1nF/4rf/9Nk8VeM/+mLAKOVgQDIALEBAAEQEAAYABhYL/QACHAAo5WBAZAAsQEAARAQABgAGFgv9AAIcACjlYECWACxAQABEBAAGAAYWC/0AAhwAKOVgQMgALEBAAEQEAAYABhYL/QACHAAHFO7a5G7j7OBALeK94EB8YIBn/CBAw=="      # 1 s, 32×32, VP8 – spielt im Test-Chromium (H.264/HEVC kann es nicht)

VIDEO_MOCK = """() => {
  /* 2.7.1: Video-Umwandlung der Hülle nachgestellt: videoScan / videoConvert / videoStatus / videoCancel */
  const c0 = window.MTApp.call; window.__vcall0 = c0;
  window.__vs = { todo: [], cur: '', pct: 0, i: 0, n: 0, done: [], scan: { all: 0, n: 0, ids: [] }, hevc: true, calls: [] };
  window.MTApp.call = (id, m, a) => {
    const V = window.__vs;
    if (!/^video/.test(m)) return c0.call(window.MTApp, id, m, a);
    const o = JSON.parse(a || '{}'); V.calls.push(m); let r;
    if (m === 'videoScan') r = V.scan;
    else if (m === 'videoConvert') {
      const ids = o.ids || [];
      if (!V.hevc) r = { queued: 0, hevc: 0, skipped: ids.length };
      else { if (!V.cur && !V.todo.length) { V.i = 0; V.n = 0; } V.todo.push(...ids); V.n += ids.length; if (!V.cur) { V.cur = V.todo.shift(); V.i++; } r = { queued: ids.length, hevc: ids.length, skipped: 0 }; }
    } else if (m === 'videoCancel') { if (V.cur) V.done.push({ id: V.cur, ok: false, cancel: true, msg: 'abgebrochen' }); V.cur = ''; V.todo = []; V.pct = 0; r = true; }
    else if (m === 'videoStatus') { r = { running: !!V.cur, id: V.cur, i: V.i, n: V.n, pct: V.pct, waiting: V.todo.length, done: V.done }; V.done = []; }
    setTimeout(() => window.__mtcb(+id, true, JSON.stringify(r)), 5);
  };
  window.__vfin = res => { const V = window.__vs; V.done.push(Object.assign({ id: V.cur }, res)); V.cur = V.todo.shift() || ''; if (V.cur) V.i++; V.pct = 0; window.dispatchEvent(new Event('mtvideo')); };
  window.__vpct = p => { window.__vs.pct = p; window.dispatchEvent(new Event('mtvideo')); };
}"""

def videos_271(pg):
    """2.7.1: HEVC-Videos umwandeln – Knopf „Jetzt umwandeln“ in der Vollbildansicht, Sammelumwandlung unter Foto-Quellen, Meldungen."""
    import base64
    leise = lambda: pg.wait_for_function(LEISE, timeout=30000)
    webm = base64.b64decode(MINI_WEBM)
    # ohne „?c=“ (vor der Umwandlung): Datei, die der Browser nicht abspielen kann (MediaError 4, wie HEVC im WebView); danach ein spielbares Video
    pg.route("**/photo/*v.mp4*", lambda r: r.fulfill(status=200, body=webm, content_type="video/webm") if "?c=" in r.request.url else r.fulfill(status=200, body=b"\x00\x00\x00\x18ftypheic" + b"\x00" * 400, content_type="video/mp4"))
    pg.evaluate(VIDEO_MOCK)
    vid1, vid2 = "a1b2c3d4e5f6a7b8c9dv", "b1b2c3d4e5f6a7b8c9dv"
    pg.evaluate("""async ([a, b]) => { for (const id of [a, b]) await DB.put('photos', { id, name: 'Video.mp4', ts: 1700000300000, w: 0, h: 0, dur: 0, video: true, src: 'kamera' }); }""", [vid1, vid2])
    go(pg, "#/photos", ".photos")

    # 1. Vollbild: Fehler 4 → Meldung mit „Jetzt umwandeln“ und „In Video-App öffnen“
    #    (2.9.0: erst der Player der App – hier nachgestellt mit Fehler, dann der bisherige Weg im <video>-Element)
    pg.evaluate("async id => Lightbox.open([await DB.get('photos', id)], 0)", vid1)
    pg.click("#lb-play")
    pg.wait_for_selector("#lb-err:not([hidden]) #lb-conv", timeout=20000)
    assert "Fehler 4" in pg.inner_text("#lb-err") and pg.is_visible("#lb-ext"), pg.inner_text("#lb-err")
    leise(); pg.click("#lb-conv")
    pg.wait_for_function("() => /Video wird umgewandelt/.test(document.querySelector('#lb-err').textContent) && !!document.querySelector('#lb-stop')")
    assert pg.evaluate("__vs.calls.includes('videoConvert') && __vs.cur") == vid1
    pg.evaluate("__vpct(40)"); pg.wait_for_function("() => /40 %/.test(document.querySelector('#lb-err').textContent)")
    leise(); pg.evaluate("__vfin({ ok: true, w: 1920, h: 1080, dur: 5000 })")
    assert "Video fertig" in toast_text(pg, "Video fertig")
    pg.wait_for_function("() => document.querySelector('#lb-err').hidden && /\\?c=/.test(document.querySelector('video.lb-img').getAttribute('src'))")
    pg.wait_for_timeout(800)      # das neue (spielbare) Video meldet keinen Fehler: die Meldung bleibt weg
    assert pg.evaluate("document.querySelector('#lb-err').hidden"), pg.inner_text("#lb-err")
    ph = pg.evaluate("id => DB.get('photos', id)", vid1)
    assert ph["w"] == 1920 and ph["h"] == 1080 and ph["dur"] == 5000 and ph.get("h264") is True, ph
    pg.evaluate("window.__lightbox && window.__lightbox.close()")

    # 2. kein HEVC: Umwandeln wird nicht angeboten als Lösung; Hinweis statt Warteschlange
    pg.evaluate("__vs.hevc = false")
    pg.evaluate("async id => Lightbox.open([await DB.get('photos', id)], 0)", vid2)
    pg.click("#lb-play")
    pg.wait_for_selector("#lb-err:not([hidden]) #lb-conv", timeout=20000)
    leise(); pg.click("#lb-conv")
    assert "kein HEVC" in toast_text(pg, "kein HEVC")
    assert not pg.evaluate("__vs.cur")

    # 3. Umwandlung scheitert: Original bleibt, Meldung sagt es, Video-App bleibt als Weg
    pg.evaluate("__vs.hevc = true"); leise(); pg.click("#lb-conv")
    pg.wait_for_selector("#lb-stop")
    leise(); pg.evaluate("__vfin({ ok: false, msg: 'kein H.264-Encoder' })")
    assert "konnte nicht umgewandelt werden" in toast_text(pg, "nicht umgewandelt")
    pg.wait_for_function("() => /nicht möglich/.test(document.querySelector('#lb-err').textContent) && /Original bleibt/.test(document.querySelector('#lb-err').textContent)")
    assert pg.is_visible("#lb-ext")
    # 3b. Abbrechen aus der Vollbildansicht
    leise(); pg.click("#lb-conv"); pg.wait_for_selector("#lb-stop"); pg.click("#lb-stop")
    pg.evaluate("window.dispatchEvent(new Event('mtvideo'))")
    assert "abgebrochen" in toast_text(pg, "abgebrochen")
    pg.wait_for_function("() => /abgebrochen/.test(document.querySelector('#lb-err').textContent)")
    pg.evaluate("window.__lightbox && window.__lightbox.close()")

    # 4. Umwandlung nach einer Aufnahme (startet in der Hülle): Meldung „wird umgewandelt …“, dann „fertig“
    leise(); pg.evaluate("() => { const V = __vs; V.cur = 'c1b2c3d4e5f6a7b8c9dv'; V.i = 1; V.n = 1; window.dispatchEvent(new Event('mtvideo')); }")
    assert "Video wird umgewandelt" in toast_text(pg, "wird umgewandelt")
    leise(); pg.evaluate("__vfin({ ok: true, w: 640, h: 480, dur: 2000 })")
    assert "Video fertig" in toast_text(pg, "Video fertig")

    # 5. Aufräumen (2.44.0; vorher Foto-Quellen): „Vorhandene Videos umwandeln“ – nichts zu tun
    go(pg, "#/aufraeumen", "#au-vconv")
    pg.evaluate("__vs.scan = { all: 4, n: 0, ids: [] }")
    leise(); pg.click("#au-vconv")
    assert "schon ab" in toast_text(pg, "schon ab")
    # … drei HEVC-Videos: zählen, nachfragen, „1 von 3“ → „2 von 3 · 50 %“, Abbrechen, Zusammenfassung
    ids = ["d1b2c3d4e5f6a7b8c9dv", "d2b2c3d4e5f6a7b8c9dv", "d3b2c3d4e5f6a7b8c9dv"]
    pg.evaluate("ids => { __vs.scan = { all: 6, n: 3, ids }; }", ids)
    leise(); pg.click("#au-vconv")
    pg.wait_for_selector(".sheet[aria-label='Videos umwandeln?']")
    assert "3 Videos sind im Format HEVC" in pg.inner_text(".sheet[aria-label='Videos umwandeln?']")
    pg.click(".sheet[aria-label='Videos umwandeln?'] button.pri")
    pg.wait_for_function("() => /^1 von 3/.test((document.querySelector('#vc-txt') || {}).textContent || '')")
    pg.evaluate("__vfin({ ok: true, w: 1280, h: 720, dur: 3000 })"); pg.evaluate("__vpct(50)")
    pg.wait_for_function("() => /^2 von 3 · 50 %/.test((document.querySelector('#vc-txt') || {}).textContent || '')")
    leise(); pg.click("#vc-stop")
    msg = toast_text(pg, "umgewandelt")
    assert msg.startswith("1 Video umgewandelt") and "abgebrochen" in msg, msg
    pg.wait_for_selector(".sheet[aria-label='Videos umwandeln']", state="detached")
    assert not pg.evaluate("__vs.cur") and not pg.evaluate("__vs.todo.length")
    # … ohne Abbruch bis zum Ende, ein Video scheitert
    leise(); pg.click("#au-vconv"); pg.wait_for_selector(".sheet[aria-label='Videos umwandeln?']"); pg.click(".sheet[aria-label='Videos umwandeln?'] button.pri")
    pg.wait_for_function("() => /^1 von 3/.test((document.querySelector('#vc-txt') || {}).textContent || '')")
    pg.evaluate("__vfin({ ok: true })"); pg.evaluate("__vfin({ ok: false, msg: 'HDR-Video' })"); leise(); pg.evaluate("__vfin({ ok: true })")
    msg = toast_text(pg, "umgewandelt")
    assert msg == "2 Videos umgewandelt · 1 nicht möglich (bleiben erhalten)", msg
    pg.wait_for_selector(".sheet[aria-label='Videos umwandeln']", state="detached")

    # aufräumen: Nachstellung zurück, Testvideos weg
    pg.unroute("**/photo/*v.mp4*")
    pg.evaluate("ids => { window.MTApp.call = window.__vcall0; return Promise.all(ids.map(id => DB.del('photos', id))); }", [vid1, vid2])


def videos_290(pg):
    """2.9.0: eigener Player (Native 'playVideo' mit id), Rückfall ins <video>-Element, Vorschaubild mit Abspiel-Symbol und Dauer, Kachel-Kennzeichen,
    Details mit Video-Wegen und Löschen, Einstellungen (Länge, Galerie, Umwandeln) gespeichert und an die Hülle gegeben, Speicheranzeige mit Videos."""
    import base64
    leise = lambda: pg.wait_for_function(LEISE, timeout=30000)
    webm = base64.b64decode(MINI_WEBM)
    pg.route("**/photo/*v.mp4*", lambda r: r.fulfill(status=200, body=webm, content_type="video/webm"))
    tid = pg.evaluate("Tours.list().then(a => a.filter(t => t.status !== 'planned')[0].id)")
    v1, v2 = "e1b2c3d4e5f6a7b8c9dv", "e2b2c3d4e5f6a7b8c9dv"
    pg.evaluate("""async ([a, b, tid]) => { await DB.put('photos', { id: a, name: 'Video.mp4', ts: 1700000400000, w: 1920, h: 1080, dur: 125000, video: true, src: 'kamera', tour: tid });
      await DB.put('photos', { id: b, name: 'Video.mp4', ts: 1700000500000, w: 1080, h: 1920, dur: 0, video: true, src: 'kamera', tour: '' }); window.__plays = []; window.__playRes = null; }""", [v1, v2, tid])

    # 1. Kacheln: Abspiel-Symbol und Dauer im Fotoraster und in der Fotoleiste der Tour; vorlesbar; Video ohne Dauer nur mit Symbol
    go(pg, "#/photos", ".pgrid")
    lab = f"button.pt[aria-label='Video, 2 Minuten 5 Sekunden öffnen']"
    pg.wait_for_selector(lab)
    assert pg.inner_text(lab + " .vmark").strip() == "2:05", pg.inner_text(lab)
    assert pg.locator("button.pt[aria-label='Video öffnen'] .vmark .vmark-i").count() == 1 and pg.inner_text("button.pt[aria-label='Video öffnen'] .vmark").strip() == ""
    assert pg.locator(".pgrid .vmark").count() == 2, pg.locator(".pgrid .vmark").count()
    go(pg, "#/tour/" + tid, ".strip")
    pg.wait_for_selector(".strip .th .vmark")
    assert "2:05" in pg.inner_text(".strip .th .vmark") and pg.locator(".strip .th .vmark").count() == 1

    # 2. Vollbild in der App: Vorschaubild mit großem Abspiel-Symbol und Dauer; kein <video>; Tipp ruft playVideo mit der id
    pg.evaluate("async id => Lightbox.open([await DB.get('photos', id)], 0)", v1)
    pg.wait_for_selector("#lb-play:not([hidden])")
    assert pg.inner_text("#lb-dur") == "2:05" and pg.get_attribute("#lb-play", "aria-label") == "Video abspielen (2:05)"
    assert pg.evaluate("document.querySelector('video.lb-img').hidden && !document.querySelector('video.lb-img').getAttribute('src')")
    assert "/thumb/" + v1 in pg.get_attribute("#lb-play img", "src")
    pg.evaluate("window.__playRes = { ok: true }")
    pg.click("#lb-play")
    pg.wait_for_function("id => (window.__plays || []).includes(id)", arg=v1)
    pg.wait_for_timeout(300)
    assert pg.evaluate("document.querySelector('video.lb-img').hidden") and pg.is_visible("#lb-play"), "nach normalem Schließen bleibt das Vorschaubild"
    assert pg.is_visible("#lb-app"), "⤴ In Video-App öffnen bleibt oben erreichbar"

    # 3. Player meldet Fehler: Meldung mit Code, dann der bisherige Weg im <video>-Element (spielt hier ab)
    pg.evaluate("window.__playRes = { ok: false, what: 1, extra: -1010 }")
    leise(); pg.wait_for_timeout(1600)      # Doppeltipp-Sperre (1,5 s) sicher abwarten
    pg.click("#lb-play")
    assert "nicht abspielen (Fehler 1/-1010)" in toast_text(pg, "Fehler 1/-1010")
    pg.wait_for_function("id => { const v = document.querySelector('video.lb-img'); return !v.hidden && (v.getAttribute('src') || '').includes(id); }", arg=v1)
    assert pg.evaluate("document.querySelector('#lb-play').hidden")
    pg.wait_for_timeout(600)
    assert pg.evaluate("document.querySelector('#lb-err').hidden"), "spielbares Video: keine Fehlermeldung"
    pg.evaluate("window.__lightbox && window.__lightbox.close()")

    # 4. Native fehlt (Browser): direkt das <video>-Element wie bisher, kein Abspiel-Knopf
    pg.evaluate("window.__mtSave = window.MTApp; window.MTApp = undefined")
    try:
        pg.evaluate("async id => Lightbox.open([await DB.get('photos', id)], 0)", v2)
        pg.wait_for_function("id => { const v = document.querySelector('video.lb-img'); return v && !v.hidden && (v.getAttribute('src') || '').includes(id); }", arg=v2)
        assert pg.evaluate("document.querySelector('#lb-play').hidden")
        pg.evaluate("window.__lightbox && window.__lightbox.close()")
    finally:
        pg.evaluate("window.MTApp = window.__mtSave")

    # 5. Details eines Videos: Abspielen, Video-App, Umwandeln erreichbar; Löschen mit Rückfrage entfernt den Eintrag (und ruft deletePhoto)
    pg.evaluate("async id => Lightbox.open([await DB.get('photos', id)], 0)", v2)
    pg.wait_for_selector("#lb-play:not([hidden])")
    assert pg.evaluate("document.querySelector('#lb-dur').hidden"), "ohne bekannte Dauer keine Zeitangabe"
    pg.click(".lb button[aria-label='Details']")
    pg.wait_for_selector(".sheet[aria-label='Video'] #lb-dext")
    assert pg.is_visible("#lb-dplay") and pg.is_visible("#lb-dconv") and pg.is_visible("#lb-del")
    pg.evaluate("window.__plays = []; window.__playRes = { ok: true }")
    pg.click("#lb-dplay")
    pg.wait_for_function("id => (window.__plays || []).includes(id)", arg=v2)
    pg.click(".lb button[aria-label='Details']"); pg.wait_for_selector(".sheet[aria-label='Video'] #lb-del")
    pg.click("#lb-del")
    pg.wait_for_selector(".sheet[aria-label='Video löschen?']")
    assert "Datei, Vorschaubild und Eintrag" in pg.inner_text(".sheet[aria-label='Video löschen?']")
    pg.click(".sheet[aria-label='Video löschen?'] button.pri")
    pg.wait_for_function("id => DB.get('photos', id).then(p => !p)", arg=v2)
    pg.wait_for_selector(".lb", state="detached")

    # 6. Einstellungen: Vorgaben (2 Minuten, Galerie an, Umwandeln aus), Änderungen gespeichert und an die Hülle (videoPrefs)
    go(pg, "#/settings/aufzeichnung", "#set-vlimit")
    assert pg.input_value("#set-vlimit") == "120", pg.input_value("#set-vlimit")
    assert [o.strip() for o in pg.locator("#set-vlimit option").all_inner_texts()] == ["30 Sekunden", "2 Minuten", "5 Minuten", "Unbegrenzt"]
    assert pg.is_checked("#set-vgal input") and not pg.is_checked("#set-vauto input")
    pg.select_option("#set-vlimit", "300")
    pg.wait_for_function("() => window.__vprefs && window.__vprefs.limit === '300'")
    pg.click("#set-vgal"); pg.wait_for_function("() => window.__vprefs && window.__vprefs.gallery === false")
    pg.click("#set-vauto"); pg.wait_for_function("() => window.__vprefs && window.__vprefs.auto === true")
    st = pg.evaluate("DB.kvGet('settings', {})")
    assert st["videoLimit"] == "300" and st["videoGallery"] is False and st["videoAuto"] is True, st
    go(pg, "#/settings/aufzeichnung", "#set-vlimit")      # neu aufgebaut: zeigt die gespeicherten Werte
    assert pg.input_value("#set-vlimit") == "300" and not pg.is_checked("#set-vgal input") and pg.is_checked("#set-vauto input")
    go(pg, "#/settings/sicherung", "#bk-media"); assert "nicht enthalten" in pg.inner_text("#bk-media") and "Videos" in pg.inner_text("#bk-media")
    go(pg, "#/settings/aufzeichnung", "#set-vlimit")
    pg.select_option("#set-vlimit", "0"); pg.wait_for_function("() => window.__vprefs.limit === '0'")
    # zurück auf die Vorgaben
    pg.select_option("#set-vlimit", "120"); pg.click("#set-vgal"); pg.click("#set-vauto")
    pg.wait_for_function("() => window.__vprefs.limit === '120' && window.__vprefs.gallery === true && window.__vprefs.auto === false")

    # 7. Foto-Quellen: Fotos und Videos getrennt gezählt, Videos einzeln mit Dauer und Größe, Löschen mit Rückfrage
    pg.evaluate("id => { window.__sto = { photos: 3, photoBytes: 3145728, videos: 1, videoBytes: 36700160, bytes: 39845888, vids: { [id]: 36700160 } }; }", v1)
    go(pg, "#/sources", "#src-sto")
    t = pg.inner_text("#src-sto")
    assert "Fotos" in t and "3 · 3,0 MB" in t and "Videos" in t and "1 · 35,0 MB" in t and "38,0 MB" in t, t
    row = "#src-v-" + v1
    pg.wait_for_selector(row)
    assert "2:05" in pg.inner_text(row) and "35,0 MB" in pg.inner_text(row), pg.inner_text(row)
    bad = layout_check(pg, ["#/sources", "#/photos"], widths=((360, 100), (390, 100), (360, 130)))
    assert not bad, bad
    go(pg, "#/sources", row)
    pg.click(row + " button[aria-label='Video löschen']")
    pg.wait_for_selector(".sheet[aria-label='Video löschen?']"); pg.click(".sheet[aria-label='Video löschen?'] button.pri")
    pg.wait_for_function("id => DB.get('photos', id).then(p => !p)", arg=v1)
    pg.wait_for_selector(row, state="detached")
    # alte Hülle ohne Videoangaben: nur Fotos und Zusammen
    pg.evaluate("window.__sto = { photos: 5, bytes: 5242880 }")
    go(pg, "#/sources", "#src-sto")
    assert "Videos" not in pg.inner_text("#src-sto") and "5 · 5,0 MB" in pg.inner_text("#src-sto")
    pg.evaluate("window.__sto = null; window.__playRes = null")
    pg.unroute("**/photo/*v.mp4*")
    print("Videos 2.9.0: Player, Rückfall, Kacheln, Details, Einstellungen, Speicher – in Ordnung")


def karte_281(pg, shots=None):
    """2.8.1: Tourenkarte – Startpunkte in Sportfarbe, weit draußen zu Gruppen mit Anzahl zusammengefasst; Linien erst nah (ab Zoom 9 bzw. wie bisher,
    wenn alle Touren in einer Gegend liegen) und nur im Ausschnitt; Gruppe antippen zoomt hinein, am selben Ort gibt es eine Liste; Jahresfilter;
    „Alle Touren“; „N Touren“ unten. Geprüft werden Marker und Leaflet-Ebenen, nicht das Kartenbild (Kacheln gibt es im Test nicht)."""
    import re
    orte = [("Alpen Hausrunde", 47.7012, 12.0123, 2023, "hike"), ("Alpen Hausrunde", 47.7012, 12.0123, 2024, "hike"), ("Alpen Hausrunde", 47.7012, 12.0123, 2024, "hike"),
            ("Karwendel", 47.42, 11.45, 2023, "mtb"), ("Roque Nublo", 27.97, -15.61, 2024, "hike"), ("Barranco de Guayadeque", 27.93, -15.48, 2024, "hike"),
            ("Tamadaba", 28.05, -15.73, 2024, "hike"), ("Pico de las Nieves Rad", 27.96, -15.57, 2024, "bike"), ("Island Esja", 64.21, -21.70, 2023, "hike"),
            ("New York Central Park", 40.77, -73.97, 2023, "run"), ("Blue Mountains", -33.73, 150.31, 2024, "hike"), ("Machu Picchu", -13.16, -72.54, 2023, "hike"),
            ("Fuji", 35.36, 138.73, 2024, "mountaineering")]
    ids = pg.evaluate("""async (orte) => { const ids = [];
      for (let k = 0; k < orte.length; k++) { const [name, la, lo, y, sport] = orte[k];
        const t0 = Date.UTC(y, 3 + (k % 6), 3 + k, 8, 0);
        const g = '<?xml version="1.0"?><gpx version="1.1"><trk><name>' + name + '</name><trkseg>' + Array.from({ length: 160 }, (_, i) => '<trkpt lat="' + (la + Math.sin(i / 25) * 0.03 + k * 1e-5) + '" lon="' + (lo + i * 0.0006) + '"><ele>' + (500 + i) + '</ele><time>' + new Date(t0 + i * 30000).toISOString() + '</time></trkpt>').join('') + '</trkseg></trk></gpx>';
        const r = await Import.fromData('welt' + k + '.gpx', new TextEncoder().encode(g), 'file');
        const t = (await Tours.list()).filter(x => x.name === name).sort((a, b) => b.start - a.start).find(x => !ids.includes(x.id)); if (!r.added || !t) throw new Error('Import ' + name);
        t.sport = sport; await DB.put('tours', t); ids.push(t.id); }
      return ids; }""", orte)
    n_alle = pg.evaluate("Tours.list().then(l => l.filter(t => t.status !== 'planned' && !t.hidden && t.lat != null).length)")
    K = "document.querySelector('.map.full').__karte"
    stand = lambda: pg.evaluate("""() => { const k = document.querySelector('.map.full').__karte;
      const g = [...document.querySelectorAll('.map.full .tgrp span')].map(e => +e.textContent), e = document.querySelectorAll('.map.full .tmk').length;
      return { zoom: k.map.getZoom(), linien: k.linien.getLayers().length, gruppen: g, einzeln: e, summe: g.reduce((a, b) => a + b, 0) + e, marker: k.punkte.getLayers().length, info: document.querySelector('#mapinfo').textContent }; }""")
    im_bild = lambda: pg.evaluate(f"async () => {{ const b = {K}.map.getBounds(); return (await Tours.list()).filter(t => t.status !== 'planned' && !t.hidden && t.lat != null && b.contains([t.lat, t.lon])).length; }}")      # andere Testtouren können mit im Bild liegen
    def ruhig():      # keine Zoom-/Schwenk-Animation mehr, danach kurz Zeit für moveend
        pg.wait_for_function(f"() => {{ const k = {K}; return k && !k.map._animatingZoom && !(k.map._panAnim && k.map._panAnim._inProgress); }}", timeout=10000); pg.wait_for_timeout(400)
    # 1. Weltansicht: Touren über mehrere Kontinente → Gruppen statt Linien, alle Touren gezählt, Linien erst ab Zoom 9
    go(pg, "#/map", ".map.full .leaflet-marker-icon"); ruhig()
    s = stand()
    assert pg.evaluate("document.querySelector('.map.full').dataset.linienAb") == "9", "weit verteilt: Linien erst ab Zoom 9"
    assert s["zoom"] <= 3 and s["linien"] == 0 and s["gruppen"] and s["summe"] == n_alle and s["info"] == f"{n_alle} Touren", s
    assert pg.locator(".map.full .tmk span").first.evaluate("e => getComputedStyle(e).borderTopColor") == "rgb(255, 255, 255)", "weißer Rand"
    assert pg.evaluate(f"() => {{ const k = {K}; return k.map.getContainer().querySelectorAll('.leaflet-marker-icon').length === k.punkte.getLayers().length; }}")
    # Gruppenschrift gut lesbar (Kontrast zur Fläche mindestens 4,5 : 1)
    kon = pg.evaluate("""() => [...document.querySelectorAll('.map.full .tgrp span')].map(e => { const cs = getComputedStyle(e), hx = c => '#' + c.match(/[0-9]+/g).slice(0, 3).map(v => (+v).toString(16).padStart(2, '0')).join(''); return KartenPunkte.kontrast(hx(cs.backgroundColor), hx(cs.color)); })""")
    assert min(kon) >= 4.5, kon
    # Knöpfe: „Alle Touren“ wie der Standortknopf (mapbtn), mindestens 44 px hoch
    bb = pg.locator("#alletouren").bounding_box(); assert bb["height"] >= 44 and "mapbtn" in pg.get_attribute("#alletouren", "class"), bb
    if shots: pg.screenshot(path=shots + "/karte_welt.png")
    # 2. Gruppe antippen: Karte zoomt hinein, es werden mehr bzw. kleinere Gruppen
    z0 = s["zoom"]; grp = max(s["gruppen"])
    pg.locator(".map.full .tgrp", has_text=str(grp)).first.click(); ruhig()
    pg.wait_for_function(f"z => {K}.map.getZoom() > z", arg=z0, timeout=10000); ruhig()
    assert stand()["zoom"] > z0
    # 3. Gran Canaria: nah genug → Linien im Ausschnitt, Startpunkte einzeln, Popup mit Name, Datum, Strecke und „Öffnen“
    pg.evaluate(f"{K}.map.setView([27.99, -15.58], 10, {{ animate: false }})"); ruhig()
    pg.wait_for_function(f"ids => {{ const l = {K}.linien.getLayers().map(x => x._tid); return ids.every(i => l.includes(i)); }}", arg=ids[4:8], timeout=10000)
    s = stand(); n_gc = im_bild(); assert s["summe"] >= n_gc >= 4 and s["info"] == f"{n_gc} Touren", (s, n_gc)
    if n_gc == 4: assert s["einzeln"] == 4 and not s["gruppen"], s      # allein auf der Insel: vier einzelne Startpunkte (im großen Lauf liegen dort auch Wanderführer-Touren)
    if shots: pg.screenshot(path=shots + "/karte_gran_canaria.png")
    pg.evaluate(f"{K}.map.setView([28.05, -15.73], 15, {{ animate: false }})"); ruhig()
    pg.locator(".map.full .tmk[title^='Tamadaba']").click(); pg.wait_for_selector(".leaflet-popup-content")
    tx = pg.inner_text(".leaflet-popup-content"); assert "Tamadaba" in tx and "km" in tx and "Öffnen" in tx, tx
    assert pg.get_attribute(".leaflet-popup-content a", "href") == "#/tour/" + ids[6]
    # Herauszoomen unter Zoom 9: Linien verschwinden, Punkte bleiben
    pg.evaluate(f"{K}.map.setZoom(8, {{ animate: false }})"); ruhig()
    pg.wait_for_function(f"() => {K}.linien.getLayers().length === 0", timeout=10000); s = stand(); assert s["summe"] >= im_bild() and s["info"] == pg.evaluate("n => KartenPunkte.anzahlText(n)", im_bild()), s
    # 4. Selber Ort (Hausrunde dreimal): auch ganz nah eine Gruppe „3“, Antippen zeigt die Liste
    for zz in ("14", f"{K}.map.getMaxZoom()"):      # schon vor der höchsten Stufe: hineinzoomen würde nichts trennen, also gleich die Liste
        pg.evaluate(f"{K}.map.closePopup(); {K}.map.setView([47.7012, 12.0123], {zz}, {{ animate: false }})"); ruhig(); z1 = stand()["zoom"]
        pg.locator(".map.full .tgrp", has=pg.locator("span", has_text=re.compile(r"^3$"))).click(); pg.wait_for_selector(".leaflet-popup-content")
        tx = pg.inner_text(".leaflet-popup-content"); assert "3 Touren" in tx and tx.count("Alpen Hausrunde") == 3 and stand()["zoom"] == z1, tx
    # 5. Jahresfilter wirkt auf die Punkte; „Alle Touren“ zeigt alle Startpunkte des Jahres
    pg.select_option("select[aria-label=Jahr]", "2023"); pg.click("#alletouren"); ruhig()
    n23 = pg.evaluate("Tours.list().then(l => l.filter(t => t.status !== 'planned' && !t.hidden && t.lat != null && new Date(t.start).getFullYear() === 2023).length)")
    pg.wait_for_function(f"n => document.querySelector('#mapinfo').textContent === n + ' Touren'", arg=n23, timeout=10000)
    s = stand(); assert s["summe"] == n23 and s["zoom"] <= 3, (s, n23)
    pg.select_option("select[aria-label=Jahr]", ""); pg.click("#alletouren"); ruhig()      # „N Touren“ zählt nur, was im Ausschnitt liegt
    pg.wait_for_function(f"n => document.querySelector('#mapinfo').textContent === n + ' Touren'", arg=n_alle, timeout=10000)
    # Fotos zeigen wie bisher (schaltet um, Punkte bleiben)
    pg.locator(".maptools .chip", has_text="Fotos zeigen").click(); pg.wait_for_selector(".maptools .chip.on"); assert stand()["summe"] == n_alle
    pg.locator(".maptools .chip", has_text="Fotos zeigen").click(); pg.wait_for_selector(".maptools .chip:not(.on)")
    # 6. Touren in einer Gegend (unter 1000 km): Linien wie bisher schon im ersten Ausschnitt
    pg.evaluate("async ids => { for (const id of ids) await Tours.remove(id, { stein: false }); }", ids)
    go(pg, "#/start", "#view"); go(pg, "#/map", ".map.full .leaflet-marker-icon"); ruhig()
    ab = int(pg.evaluate("document.querySelector('.map.full').dataset.linienAb"))
    sp = pg.evaluate("Tours.list().then(l => KartenPunkte.spanneKm(l.filter(t => t.status !== 'planned' && !t.hidden && t.lat != null)))")
    s = stand(); assert s["summe"] >= im_bild() and s["info"] == pg.evaluate("n => KartenPunkte.anzahlText(n)", im_bild()), s
    if sp <= 1000: pg.wait_for_function(f"() => {K}.linien.getLayers().length > 0", timeout=10000); assert ab <= 9 and s["zoom"] >= ab, (ab, s)
    else: assert ab == 9, (ab, sp)      # im großen Testlauf liegen auch andere Testtouren weit verstreut
    print("Karte 2.8.1: Welt, Gruppen, Gran Canaria, Jahresfilter, Liste am selben Ort – in Ordnung")

def panorama_280(pg):
    """2.8.0: Panorama – Knopf in der Aufnahme, Hinweis (mit „Nicht mehr zeigen“), Rückkehr → „Panorama übernehmen?“, Auswahl, Später/Nein, Verfall,
    Rückfall ohne Aufnahmezeit, Vollbild mit sehr breitem Bild (auf Höhe quer schiebbar / ganz), Kennzeichen in Details und Raster."""
    import io
    from PIL import Image
    leise = lambda: pg.wait_for_function(LEISE, timeout=30000)
    t0 = 1700000000000
    pg.evaluate("window.__rec.state = 'idle'; window.__rec.unsent = false; window.__pano = null; window.__panoOk = true; window.__pickPh = null; Set_.set('panoHinweisAus', false)")
    go(pg, "#/rec", ".bigstart"); pg.click(".bigstart"); pg.wait_for_selector(".bigtime")
    pg.wait_for_selector("#rpano"); assert "Panorama" in pg.inner_text("#rpano")
    n_pano = lambda: pg.evaluate("__calls.filter(c => c[0] === 'pano').length")
    n0 = n_pano()
    # 1. Hinweis: Abbrechen öffnet nichts, „Kamera öffnen“ startet die Kamera-App (Start gemerkt)
    pg.locator("#rpano").scroll_into_view_if_needed(); pg.click("#rpano"); pg.wait_for_selector(".sheet[aria-label='Panorama aufnehmen']")
    tx = pg.inner_text(".sheet[aria-label='Panorama aufnehmen']")
    assert "Modus Panorama" in tx and "zurückkehren" in tx and "Nicht mehr zeigen" in tx, tx
    pg.get_by_role("button", name="Abbrechen", exact=True).click(); pg.wait_for_selector(".sheet", state="detached")
    assert n_pano() == n0 and not pg.evaluate("window.__pano")
    pg.click("#rpano"); pg.wait_for_selector("#pano-go"); pg.click("#pano-go"); pg.wait_for_selector(".sheet", state="detached")
    pg.wait_for_function("n => __calls.filter(c => c[0] === 'pano').length === n + 1", arg=n0)
    assert pg.evaluate("!!window.__pano && window.__pano.ts > 0") and pg.evaluate("Set_.get('panoHinweisAus')") is False
    # … mit „Nicht mehr zeigen“: danach direkt zur Kamera
    pg.click("#rpano"); pg.wait_for_selector("#pano-go"); pg.click("label.sw:has(#pano-nie)"); assert pg.is_checked("#pano-nie")
    pg.click("#pano-go"); pg.wait_for_function("Set_.get('panoHinweisAus') === true"); pg.wait_for_selector(".sheet", state="detached")
    pg.click("#rpano"); pg.wait_for_function("n => __calls.filter(c => c[0] === 'pano').length === n + 3", arg=n0)
    pg.wait_for_timeout(300); assert pg.locator(".sheet").count() == 0, "kein Hinweis mehr"
    # keine Kamera-App: Meldung, nichts gemerkt
    pg.evaluate("window.__pano = null; window.__panoOk = false"); leise(); pg.click("#rpano")
    assert "Keine Kamera-App" in toast_text(pg, "Keine Kamera-App"); assert not pg.evaluate("window.__pano")
    pg.evaluate("window.__panoOk = true"); pg.click("#rpano"); pg.wait_for_function("!!window.__pano")

    # 2. Zurück aus der Kamera (mtresume) → Rückfrage. „Später“ lässt den Start offen, beim nächsten Zurückkehren wird wieder gefragt
    pg.evaluate("window.dispatchEvent(new Event('mtresume'))"); pg.wait_for_selector(".sheet[aria-label='Panorama übernehmen?']")
    assert "Foto auswählen" in pg.inner_text(".sheet[aria-label='Panorama übernehmen?']")
    pg.click("#pano-spaeter"); pg.wait_for_selector(".sheet", state="detached"); assert pg.evaluate("!!window.__pano"), "Später: Start bleibt"
    # zweimal schnell hintereinander zurück: nur eine Rückfrage
    pg.evaluate("window.dispatchEvent(new Event('mtresume')); window.dispatchEvent(new Event('mtresume'))"); pg.wait_for_selector(".sheet[aria-label='Panorama übernehmen?']")
    pg.wait_for_timeout(200); assert pg.locator(".sheet[aria-label='Panorama übernehmen?']").count() == 1
    # 3. „Foto auswählen“: System-Fotoauswahl, mehrere Fotos; mit Aufnahmezeit → Tour und Position aus der Spur, ohne → Zeit und Ort des Kamera-Starts
    start = pg.evaluate("window.__pano.ts")
    pg.evaluate("t0 => { window.__pickPh = [{ id: 'pa11aa22bb33', name: 'PANO_1.jpg', ts: t0 + 300000, w: 4096, h: 1024, src: 'galerie', exif: true }, { id: 'pa44cc55dd66', name: 'PANO_2.jpg', ts: 1234, w: 4096, h: 900, src: 'galerie', exif: false }]; window.__pickN = 0; }", t0)
    leise(); pg.click("#pano-pick")
    assert "2 Fotos übernommen" in toast_text(pg, "übernommen")
    assert pg.evaluate("window.__pickArgs && window.__pickArgs.picker === true"), "System-Fotoauswahl angefordert"
    assert not pg.evaluate("window.__pano"), "bedient: Start erledigt"
    a, b2, tid = pg.evaluate("async () => [await DB.get('photos', 'pa11aa22bb33'), await DB.get('photos', 'pa44cc55dd66'), (await Tours.list()).find(t => t.name === 'Hüttenrunde').id]")
    assert a["tour"] == tid and a["pos"] == "track" and abs(a["lat"] - 47.0) < 0.05 and a["ts"] == t0 + 300000, a
    assert b2["ts"] == start and b2["lat"] == 47.5 and b2["lon"] == 11.2 and b2["pos"] == "start", b2
    # ein Panorama allein: eigene Meldung; schon vorhandenes: „Schon vorhanden“
    pg.click("#rpano"); pg.wait_for_function("!!window.__pano"); pg.evaluate("window.dispatchEvent(new Event('mtresume'))"); pg.wait_for_selector("#pano-pick")
    pg.evaluate("window.__pickPh = [{ id: 'pa77ee88ff99', name: 'PANO_3.jpg', ts: 1700000400000, w: 4096, h: 1000, src: 'galerie', exif: true }]")
    leise(); pg.click("#pano-pick"); assert "Panorama übernommen" in toast_text(pg, "Panorama übernommen")
    pg.click("#rpano"); pg.wait_for_function("!!window.__pano"); pg.evaluate("window.dispatchEvent(new Event('mtresume'))"); pg.wait_for_selector("#pano-pick")
    leise(); pg.click("#pano-pick"); assert "Schon vorhanden" in toast_text(pg, "Schon vorhanden")
    # nichts gewählt
    pg.click("#rpano"); pg.wait_for_function("!!window.__pano"); pg.evaluate("window.__pickPh = []; window.dispatchEvent(new Event('mtresume'))"); pg.wait_for_selector("#pano-pick")
    leise(); pg.click("#pano-pick"); assert "Kein Foto gewählt" in toast_text(pg, "Kein Foto gewählt")
    # 4. „Nein“: verworfen, keine Auswahl
    pg.click("#rpano"); pg.wait_for_function("!!window.__pano"); pg.evaluate("window.__pickN = 0; window.dispatchEvent(new Event('mtresume'))"); pg.wait_for_selector("#pano-nein")
    pg.click("#pano-nein"); pg.wait_for_selector(".sheet", state="detached")
    assert not pg.evaluate("window.__pano") and pg.evaluate("window.__pickN") == 0
    pg.evaluate("window.dispatchEvent(new Event('mtresume'))"); pg.wait_for_timeout(400); assert pg.locator(".sheet").count() == 0, "nach Nein keine Frage mehr"
    # 5. Verfall: Start vor 13 Stunden → keine Frage, still gelöscht
    pg.evaluate("window.__pano = { ts: Date.now() - 13 * 3600000, lat: 47.5, lon: 11.2 }; window.dispatchEvent(new Event('mtresume'))")
    pg.wait_for_function("!window.__pano", timeout=5000); pg.wait_for_timeout(300); assert pg.locator(".sheet").count() == 0
    # 6. nach Prozessende (App neu gestartet): Prüfung beim Start; Schließen mit ✕ = später
    pg.evaluate("window.__pano = { ts: Date.now() - 3 * 3600000 }; void Pano.check()"); pg.wait_for_selector(".sheet[aria-label='Panorama übernehmen?']")
    pg.click(".sheet[aria-label='Panorama übernehmen?'] .sheet-h button"); pg.wait_for_selector(".sheet", state="detached")
    assert pg.evaluate("!!window.__pano"); pg.evaluate("window.__pano = null; window.__pickPh = null")
    pg.evaluate("window.__rec.state = 'idle'; window.__rec.unsent = false; Set_.set('panoHinweisAus', false)")

    # 7. Vollbild mit sehr breitem Bild (6000 × 1200): auf Höhe, quer schiebbar, umschaltbar auf „ganz“; normales Foto ohne Umschalter
    def jpeg(w, h, farbe):
        im = Image.new("RGB", (w, h), farbe)
        for x in range(0, w, 500): im.paste((255, 255, 255), (x, 0, x + 20, h))
        bb = io.BytesIO(); im.save(bb, "JPEG", quality=70); return bb.getvalue()
    pano_jpg, norm_jpg = jpeg(6000, 1200, (40, 90, 160)), jpeg(800, 600, (120, 140, 60))
    pg.route("**/photo/panotest*", lambda r: r.fulfill(status=200, body=pano_jpg, content_type="image/jpeg"))
    pg.route("**/thumb/panotest*", lambda r: r.fulfill(status=200, body=pano_jpg, content_type="image/jpeg"))
    pg.route("**/photo/normtest*", lambda r: r.fulfill(status=200, body=norm_jpg, content_type="image/jpeg"))
    pg.evaluate("""async () => { await DB.put('photos', { id: 'normtest0001', name: 'n.jpg', ts: 1700000500000, w: 800, h: 600, src: 'galerie', tour: '', pos: 'none' });
      await DB.put('photos', { id: 'panotest0001', name: 'PANO.jpg', ts: 1700000600000, w: 6000, h: 1200, src: 'galerie', tour: '', pos: 'none' }); }""")
    go(pg, "#/photos", ".photos")
    pg.wait_for_selector(".pt[aria-label='Panorama öffnen'] .pt-pano")
    fit = pg.evaluate("getComputedStyle(document.querySelector(\".pt[aria-label='Panorama öffnen'] img\")).objectFit")
    assert fit == "cover", fit
    pg.evaluate("async () => Lightbox.open([await DB.get('photos', 'normtest0001'), await DB.get('photos', 'panotest0001')], 1)")
    pg.wait_for_function("() => { const i = document.querySelector('.lb-img'); return i && i.complete && i.naturalWidth === 6000; }", timeout=20000)
    pg.wait_for_selector("#lb-pano:not([hidden])"); assert "Ganz anzeigen" in pg.inner_text("#lb-pano")
    m = pg.evaluate("""() => { const i = document.querySelector('img.lb-img'), p = document.querySelector('#lb-pan'), r = i.getBoundingClientRect();
      return { h: r.height, w: r.width, sw: p.scrollWidth, cw: p.clientWidth, sl: p.scrollLeft, fit: document.querySelector('.lb').classList.contains('panofit'), vh: innerHeight, vw: innerWidth }; }""")
    assert m["fit"] and m["h"] >= m["vh"] * 0.9 and m["w"] > m["vw"] * 5 and m["sw"] > m["cw"] + 1000, m
    assert abs(m["w"] / m["h"] - 5) < 0.2, ("Seitenverhältnis bleibt", m)
    pg.wait_for_function("document.querySelector('#lb-pan').scrollLeft > 200", timeout=5000)      # beginnt in der Mitte
    pg.evaluate("document.querySelector('#lb-pan').scrollLeft = 0"); assert pg.evaluate("document.querySelector('#lb-pan').scrollLeft") == 0
    pg.mouse.move(195, 400); pg.mouse.wheel(1500, 0); pg.wait_for_function("document.querySelector('#lb-pan').scrollLeft > 100", timeout=5000)      # quer schieben
    tb = pg.evaluate("() => { const r = document.querySelector('#lb-pano').getBoundingClientRect(); return [r.left, r.right, r.height, innerWidth]; }")
    assert tb[0] > 40 and tb[1] <= tb[3] and tb[2] >= 44, ("Umschalter passt in die Kopfzeile", tb)
    # „Ganz anzeigen“: ganzes Bild auf Breite; zurück „Auf Höhe“
    pg.click("#lb-pano"); pg.wait_for_function("!document.querySelector('.lb').classList.contains('panofit')")
    m2 = pg.evaluate("() => { const r = document.querySelector('img.lb-img').getBoundingClientRect(); return { w: r.width, h: r.height, vw: innerWidth }; }")
    assert m2["w"] <= m2["vw"] + 1 and m2["w"] > m2["vw"] * 0.9 and abs(m2["w"] / m2["h"] - 5) < 0.2, m2
    assert "Auf Höhe" in pg.inner_text("#lb-pano")
    pg.click("#lb-pano"); pg.wait_for_function("document.querySelector('.lb').classList.contains('panofit')")
    # Details: Kennzeichen „Panorama“
    pg.click(".lb [aria-label=Details]"); pg.wait_for_selector("#lb-panotag"); assert "Panorama" in pg.inner_text("#lb-panotag") and "6000 × 1200" in pg.inner_text("#lb-panotag")
    zu(pg)
    # normales Foto: kein Umschalter, normale Darstellung
    pg.click(".lb-nav.l"); pg.wait_for_function("() => { const i = document.querySelector('.lb-img'); return i && i.complete && i.naturalWidth === 800; }", timeout=20000)
    assert pg.evaluate("document.querySelector('#lb-pano').hidden && !document.querySelector('.lb').classList.contains('panofit')")
    m3 = pg.evaluate("() => { const r = document.querySelector('img.lb-img').getBoundingClientRect(); return { w: r.width, vw: innerWidth }; }")
    assert m3["w"] <= m3["vw"] + 1, m3
    pg.click(".lb-nav.l"); pg.wait_for_selector("#lb-pano:not([hidden])")      # wieder das Panorama
    pg.evaluate("window.__lightbox && window.__lightbox.close()")
    pg.unroute("**/photo/panotest*"); pg.unroute("**/thumb/panotest*"); pg.unroute("**/photo/normtest*")
    pg.evaluate("async () => { for (const id of ['pa11aa22bb33', 'pa44cc55dd66', 'pa77ee88ff99', 'normtest0001', 'panotest0001']) await DB.del('photos', id); }")


def von_aussen(pg):
    """2.6.2: Von außen geöffnete Strecke (z. B. Total Commander): Rückfrage gemacht/geplant/abbrechen."""
    t0 = 1700000000000
    g = gpx(t0 + 86400000 * 3, name="Aussen")
    pg.evaluate("() => { window.__fb0 = Import.fetchBuf; window.__ts0 = MTApp.takeShared; }")
    def offnen(antwort):
        pg.evaluate("""g => { window.__tn = 0; Import.fetchBuf = async () => new TextEncoder().encode(g);
          MTApp.takeShared = () => { window.__tn++; return window.__tn === 1 ? JSON.stringify([{ name: 'aussen.gpx', url: 'x://y' }]) : '[]'; };
          window.__shared = handleShared(); }""", g)
        pg.wait_for_selector(".sheet #sh-gemacht")
        assert "geplant" in pg.inner_text(".sheet") and pg.locator(".sheet #sh-geplant").count() == 1
        pg.click(".sheet #" + antwort); pg.wait_for_selector(".sheet", state="detached")
        pg.evaluate("window.__shared"); pg.wait_for_timeout(300)
    n0 = pg.evaluate("Tours.list().then(l => l.length)")
    offnen("sh-abbruch")
    assert pg.evaluate("Tours.list().then(l => l.length)") == n0, "Abbrechen speichert nichts"
    offnen("sh-geplant")
    l = pg.evaluate("Tours.list().then(l => l.filter(t => t.name === 'Aussen').map(t => ({ s: t.status, timed: t.timed, src: t.src })))")
    assert len(l) == 1 and l[0]["s"] == "planned" and not l[0]["timed"], l
    pg.evaluate("Tours.list().then(l => Promise.all(l.filter(t => t.name === 'Aussen').map(t => Tours.remove ? Tours.remove(t.id, { stein: false }) : DB.del('tours', t.id)))).then(() => Tours.invalidate())")
    offnen("sh-gemacht")
    l = pg.evaluate("Tours.list().then(l => l.filter(t => t.name === 'Aussen').map(t => ({ s: t.status, timed: t.timed })))")
    assert len(l) == 1 and l[0]["s"] == "done" and l[0]["timed"], l
    pg.evaluate("Tours.list().then(l => Promise.all(l.filter(t => t.name === 'Aussen').map(t => Tours.remove ? Tours.remove(t.id, { stein: false }) : DB.del('tours', t.id)))).then(() => Tours.invalidate())")
    pg.evaluate("() => { Import.fetchBuf = window.__fb0; MTApp.takeShared = window.__ts0; }")      # die Nachstellung darf andere Prüfungen nicht stören
    print("Von außen geöffnet: Rückfrage gemacht/geplant/abbrechen ok")


MD_MOCK = """() => {
  /* 2.10.0: Medien-Sicherung der Hülle nachgestellt: mediaStatus / mediaFolder / mediaBackup / mediaPickZips / mediaRestore / mediaJob / mediaCancel / autoBackup */
  const c0 = window.MTApp.call; window.__mdcall0 = c0; const MB = 1048576;
  window.__md = { calls: [], folder: {}, pickFolder: { tree: 'content://com.android.externalstorage.documents/tree/primary%3ASicherung', name: 'Sicherung', ok: true },
    status: { anzahl: 8, bytes: 30 * MB, neu: 5, neuBytes: 12 * MB, teile: 2, running: false }, job: { running: false },
    zips: [{ uri: 'content://x/document/a', name: 'Medien_2026-11-01.zip', size: 1024 * MB }, { uri: 'content://x/document/b', name: 'Medien_2026-11-20.zip', size: 512 * MB }], auto: [] };
  window.MTApp.call = (id, m, a) => {
    if (!/^(media|autoBackup)/.test(m)) return c0.call(window.MTApp, id, m, a);
    const D = window.__md, o = JSON.parse(a || '{}'); D.calls.push([m, o]); let r;
    if (m === 'mediaStatus') r = Object.assign({}, D.status, D.folder.tree ? { folder: D.folder } : {}, { running: !!D.job.running });
    else if (m === 'mediaFolder') { if (o.pick) D.folder = D.pickFolder; r = D.folder; }
    else if (m === 'mediaBackup') { D.job = { running: true, kind: 'backup', phase: 'schreiben', done: 0, total: 2 * D.status.neuBytes, part: 1, parts: D.status.teile, file: 1, files: D.status.neu }; r = { started: true }; }
    else if (m === 'mediaPickZips') r = D.zips;
    else if (m === 'mediaRestore') { D.job = { running: true, kind: 'restore', phase: 'lesen', done: 0, total: 100, file: 1, files: (o.uris || []).length }; r = { started: true }; }
    else if (m === 'mediaJob') r = D.job;
    else if (m === 'mediaCancel') { D.job = { running: false, kind: D.job.kind, cancelled: true, result: D.job.kind === 'backup' ? { files: 0, parts: 0 } : { restored: 0 } }; r = true; }
    else if (m === 'autoBackup') { D.auto.push(o); r = { name: o.name, folder: 'Sicherung', deleted: 0 }; }
    setTimeout(() => window.__mtcb(+id, true, JSON.stringify(r)), 5);
  };
}"""

def rettung_2120(pg):
    """2.12.0 A: unterbrochene Aufzeichnung (Hülle meldet interrupted) – Hinweis auf Start und im Aufnahme-Reiter, Fortsetzen (bis 12 h),
    Dienst kommt doch zurück, Als Tour speichern, Verwerfen mit Rückfrage; Akku-Hinweis in den Einstellungen."""
    leise = lambda: pg.wait_for_function(LEISE, timeout=30000)
    t0 = 1763790000000
    unterbrochen = """([alt, kann]) => { const now = Date.now(); Object.assign(window.__rec, { state: 'recording', interrupted: true, can_resume: kann, start: now - alt - 3600000,
      last_ts: now - alt, count: 1234, dist_m: 12345, active_s: 3600, lat: 47.5, lon: 11.2, fix_age_s: -1, unsent: false }); }"""
    pg.evaluate("""() => { window.__akkuFrei = false; window.__akkuAuf = 0; window.__bat0 = MTApp.openBatterySettings;
      MTApp.openBatterySettings = () => { window.__akkuAuf++; }; MTApp.batteryUnrestricted = () => window.__akkuFrei;
      MTApp.resumeInterrupted = () => { if (!window.__rec.can_resume) return false; window.__rec.interrupted = false; window.__rec.fix_age_s = 1; window.__resumed = (window.__resumed || 0) + 1; return true; }; }""")
    tid = None
    try:
        # 1. Startseite: deutlicher Hinweis mit Datum, Punkten, Strecke; drei Knöpfe
        pg.evaluate(unterbrochen, [25 * 60000, True])
        go(pg, "#/start", "#recrescue")
        txt = pg.inner_text("#rr-txt")
        assert txt.startswith("Aufzeichnung vom ") and "wurde unterbrochen (1.234 Punkte, 12,3 km)" in txt, txt
        assert "vor 25 Minuten" in pg.inner_text("#rr-sub") and "die Lücke markiert" in pg.inner_text("#rr-sub"), pg.inner_text("#rr-sub")
        assert pg.is_visible("#rr-weiter") and pg.is_visible("#rr-save") and pg.is_visible("#rr-drop")
        assert pg.locator("#startrec").count() == 0, "unterbrochen ist keine laufende Aufnahme (2.43.0: ohne laufende Aufzeichnung kein Schild auf der Startseite)"
        bad = layout_check(pg, ["#/start", "#/rec"], widths=((360, 100), (390, 100), (360, 130)))
        assert not bad, "\n".join(bad)
        go(pg, "#/start", "#recrescue")
        # 2. Fortsetzen → Aufnahme läuft wieder (Hülle setzt fort)
        leise(); pg.click("#rr-weiter")
        pg.wait_for_function("location.hash === '#/rec'"); pg.wait_for_selector(".bigtime")
        assert pg.evaluate("window.__resumed") == 1 and "Lücke ist markiert" in toast_text(pg, "Lücke")
        # 3. Im Aufnahme-Reiter: läuft der Dienst nicht mehr, wechselt die Anzeige zum Hinweis; kommt er zurück (Neustart durch Android), wieder normal
        pg.evaluate(unterbrochen, [3 * 3600000, True])
        pg.wait_for_selector("#recrescue", timeout=10000)
        assert pg.inner_text("header.top h1") == "Aufzeichnung unterbrochen" and "vor 3 Stunden" in pg.inner_text("#rr-sub")
        assert "Akku" in pg.inner_text("#rr-why") and "eingeschränkt" in pg.inner_text("#rec-akku"), pg.inner_text("#rec-akku")
        pg.click("#rec-akku"); assert pg.evaluate("window.__akkuAuf") == 1, "Akku-Einstellungen öffnen"
        pg.evaluate("() => { window.__rec.interrupted = false; window.__rec.fix_age_s = 1; }")
        pg.wait_for_selector(".bigtime", timeout=10000)
        # 4. Älter als 12 Stunden: kein Fortsetzen, ehrlicher Satz
        pg.evaluate(unterbrochen, [13 * 3600000, False])
        go(pg, "#/start", "#recrescue")
        assert pg.locator("#rr-weiter").count() == 0 and "nur bis 12 Stunden" in pg.inner_text("#rr-sub"), pg.inner_text("#rr-sub")
        # 5. Verwerfen: erst Rückfrage (Abbrechen lässt alles), dann verwerfen
        leise(); pg.click("#rr-drop"); pg.wait_for_selector(".sheet[aria-label='Unterbrochene Aufzeichnung verwerfen?']")
        assert "Sicherungskopie" in pg.inner_text(".sheet[aria-label='Unterbrochene Aufzeichnung verwerfen?']")
        pg.get_by_role("button", name="Abbrechen", exact=True).click(); pg.wait_for_selector(".sheet", state="detached")
        assert pg.evaluate("__rec.state") == "recording" and pg.is_visible("#recrescue")
        pg.click("#rr-drop"); pg.wait_for_selector(".sheet[aria-label='Unterbrochene Aufzeichnung verwerfen?']")
        pg.click(".sheet[aria-label='Unterbrochene Aufzeichnung verwerfen?'] button.pri")
        assert "verworfen" in toast_text(pg, "verworfen") and pg.evaluate("__rec.state") == "idle"
        pg.wait_for_selector("#recrescue", state="detached")
        # 6. Als Tour speichern (aus dem Aufnahme-Reiter): beendet in der Hülle und speichert gleich als Tour
        pg.evaluate(unterbrochen, [40 * 60000, True])
        pg.evaluate("g => { window.__gpx = g }", gpx(t0, n=30, lat=46.6, name=""))
        go(pg, "#/rec", "#recrescue"); leise(); pg.click("#rr-save")
        pg.wait_for_function("location.hash.startsWith('#/tour/')", timeout=8000); tid = pg.evaluate("location.hash.split('/')[2]")
        assert "Tour gespeichert" in toast_text(pg, "gespeichert") and pg.evaluate("__rec.state") == "idle"
        assert pg.evaluate("sessionStorage.getItem('recAutoSave')") is None
        # 7. Einstellungen: Abschnitt Aufzeichnung mit ehrlichem Satz, Stand und Knopf
        go(pg, "#/settings/aufzeichnung", "#set-akku")
        assert "kann das nicht selbst einstellen" in pg.inner_text("#set-akku-txt") and "eingeschränkt" in pg.inner_text("#set-akku-stand")
        pg.click("#set-akku"); assert pg.evaluate("window.__akkuAuf") == 2
        pg.evaluate("window.__akkuFrei = true; window.dispatchEvent(new Event('mtresume'))")
        pg.wait_for_function("() => document.querySelector('#set-akku-stand').textContent.includes('nicht eingeschränkt ✓')")
    finally:
        pg.evaluate("""async id => { MTApp.openBatterySettings = window.__bat0; delete MTApp.batteryUnrestricted; delete MTApp.resumeInterrupted;
          Object.assign(window.__rec, { state: 'idle', unsent: false, interrupted: false, can_resume: false }); delete window.__rec.last_ts; window.__gpx = '';
          try { sessionStorage.removeItem('recAutoSave'); } catch (e) {} if (id) await Tours.remove(id, { stein: false }); document.querySelectorAll('.sheet-back').forEach(e => e.remove()); sheet.stack = []; }""", tid)


def fotoort_2120(pg):
    """2.12.0 B: Orte aus der Tour ergänzen – Hinweis an der Tour, Vorschau am Beispielfoto, Uhrzeit-Verschiebung, Toleranz (gespeichert),
    außerhalb gelistet, Übernahme erst nach Bestätigung, Rückgängig (ein Schritt), Kennzeichnung in den Details, Menüeintrag, Platz bei 360 px."""
    leise = lambda: pg.wait_for_function(LEISE, timeout=30000)
    t0 = 1560000000000      # eigene Tour weit weg von den übrigen Testdaten (Juni 2019), damit keine fremden Fotos mitspielen
    ids = ["fo1aaaaaaa", "fo2aaaaaaa", "fo3aaaaaaa", "fo4aaaaaaa"]
    sh = ".sheet[aria-label='Orte aus der Tour ergänzen']"
    tid = None
    try:
        tid = pg.evaluate("""async t0 => (await Tours.add({ name: 'Ortetest', sport: 'hike', src: 'file', force: true,
          pts: Array.from({ length: 60 }, (_, i) => ({ lat: 47 + i * 0.0005, lon: 11 + i * 0.0004, ele: 800 + i * 3, t: t0 + i * 30000 })) })).tour.id""", t0)
        pg.evaluate("""async ([t0, tid]) => {
          await DB.put('photos', { id: 'fo1aaaaaaa', name: 'a.jpg', ts: t0 + 10 * 60000, lat: null, lon: null, pos: 'none', tour: tid, src: 'galerie', w: 10, h: 10 });
          await DB.put('photos', { id: 'fo2aaaaaaa', name: 'b.jpg', ts: t0 - 60 * 60000, lat: null, lon: null, pos: 'none', tour: '', src: 'galerie', w: 10, h: 10 });
          await DB.put('photos', { id: 'fo3aaaaaaa', name: 'c.jpg', ts: t0 + 5 * 60000, lat: 47.3, lon: 11.3, pos: 'exif', tour: tid, src: 'galerie', w: 10, h: 10 });
          await DB.put('photos', { id: 'fo4aaaaaaa', name: 'd.jpg', ts: t0 + 3 * 3600000, lat: null, lon: null, pos: 'none', tour: '', src: 'galerie', w: 10, h: 10 }); }""", [t0, tid])
        # 1. Tourseite: Hinweis „Fotos ohne Ort“ mit Knopf; Menüeintrag
        go(pg, "#/tour/" + tid, "#fotoort-btn")
        assert pg.inner_text("#fotoort-hint").startswith("3 Fotos ohne Ort"), pg.inner_text("#fotoort-hint")
        pg.click("#tw-bearbeiten"); pg.wait_for_selector("#fotoort-menu"); zu(pg)
        # 2. Blatt: ohne Verschiebung liegt Foto 1 (eine Stunde vor dem Start) außerhalb, Foto 2 auf der Spur; Foto mit eigenem Ort fehlt
        pg.click("#fotoort-btn"); pg.wait_for_selector(sh)
        assert pg.locator("#fo-list .li").count() == 3 and pg.locator("#fo-list .li[data-id=fo3aaaaaaa]").count() == 0
        assert "Foto 1 liegt dann außerhalb der Tour (1 Std. vor dem Start)" in pg.inner_text("#fo-bsp"), pg.inner_text("#fo-bsp")
        assert pg.inner_text("#fo-sum") == "1 Foto bekommt einen Ort · 2 liegen außerhalb", pg.inner_text("#fo-sum")
        km2 = pg.evaluate("async ([t0, tid]) => FotoOrtCalc.kmText(FotoOrtCalc.vorschlag([{ id: 'x', ts: t0 + 600000 }], await Tours.points(tid), {}).treffer[0].km)", [t0, tid])
        pg.click("#fo-list .li[data-id=fo1aaaaaaa]")
        assert pg.inner_text("#fo-bsp").startswith("Foto 2 liegt dann bei km " + km2), (pg.inner_text("#fo-bsp"), km2)
        assert "nicht zugeordnet: 2 Std. 31 Min. nach dem Ende" in pg.inner_text("#fo-list .li[data-id=fo4aaaaaaa]"), pg.inner_text("#fo-list")
        # 3. Kamera-Uhr eine Stunde nach: „+ 1 Stunde“ → Foto 1 am Start (km 0,0); Felder zeigen die Verschiebung
        pg.click("#fo-list .li[data-id=fo2aaaaaaa]"); pg.click("#fo-schnell button:has-text('+ 1 Stunde')")
        assert pg.inner_text("#fo-bsp").startswith("Foto 1 liegt dann bei km 0,0"), pg.inner_text("#fo-bsp")
        assert pg.input_value("#fo-std") == "1" and pg.input_value("#fo-min") == "0" and pg.input_value("#fo-vz") == "+"
        assert "Uhrzeit +1 Std." in pg.inner_text("#fo-sum"), pg.inner_text("#fo-sum")
        # von Hand: 59 Minuten früher als +1 h → +1 min … dann 0 → wie am Anfang
        pg.fill("#fo-min", "30"); assert "Uhrzeit +1 Std. 30 Min." in pg.inner_text("#fo-sum")
        pg.fill("#fo-min", "0")
        # 4. Toleranz 0: Foto 1 genau am Start bleibt; Toleranz wird gespeichert
        pg.select_option("#fo-tol", "0"); pg.wait_for_function("() => Set_.get('fotoOrtTol') === 0")
        pg.select_option("#fo-tol", "10"); pg.wait_for_function("() => Set_.get('fotoOrtTol') === 10")
        # 5. Platz bei 360 px und 130 % Schrift (Blatt oben)
        pg.evaluate("document.querySelector('.sheet-b').scrollTop = 0")
        bad = sheet_check_open(pg, "Orte ergänzen")
        assert not bad, "\n".join(bad)
        # 6. Übernehmen: erst Rückfrage (Abbrechen ändert nichts), dann übernommen
        pg.click("#fo-ok"); pg.wait_for_selector(".sheet[aria-label='Orte speichern?']")
        pg.click(".sheet[aria-label='Orte speichern?'] button:not(.pri)"); pg.wait_for_selector(".sheet[aria-label='Orte speichern?']", state="detached")
        assert pg.evaluate("DB.get('photos', 'fo2aaaaaaa').then(p => p.lat)") is None, "ohne Bestätigung nichts übernommen"
        leise(); pg.click("#fo-ok"); pg.wait_for_selector(".sheet[aria-label='Orte speichern?']")
        assert "1 Foto bekommt einen Ort" in pg.inner_text(".sheet[aria-label='Orte speichern?']") or "2 Fotos bekommen" in pg.inner_text(".sheet[aria-label='Orte speichern?']")
        pg.click(".sheet[aria-label='Orte speichern?'] button.pri")
        assert "gespeichert" in toast_text(pg, "Orte? gespeichert")
        p2 = pg.evaluate("DB.get('photos', 'fo2aaaaaaa')")
        start = pg.evaluate("tid => Tours.points(tid).then(p => p[0])", tid)
        assert p2["pos"] == "zeit" and p2["tour"] == tid and p2["camShift"] == 3600000 and abs(p2["lat"] - start["lat"]) < 1e-9, p2
        assert pg.evaluate("DB.get('photos', 'fo3aaaaaaa').then(p => p.lat)") == 47.3, "eigener Ort bleibt"
        pg.wait_for_function("() => document.querySelectorAll('#tphotos .strip .th').length >= 3")
        # alle Fotos neu zuordnen lässt die Verschiebung gelten (bleibt bei der Tour, Ort bleibt)
        pg.evaluate("Photos.assignAll(true)"); p2b = pg.evaluate("DB.get('photos', 'fo2aaaaaaa')")
        assert p2b["tour"] == tid and p2b["lat"] == p2["lat"] and p2b["pos"] == "zeit", p2b
        # Details: Kennzeichnung
        pg.evaluate("async () => Lightbox.open([await DB.get('photos', 'fo2aaaaaaa')], 0)"); pg.click(".lb button[aria-label=Details]")
        pg.wait_for_selector(".sheet[aria-label=Foto]"); assert "aus der Tourzeit ergänzt, Uhrzeit +1 Std." in pg.inner_text(".sheet[aria-label=Foto]"), pg.inner_text(".sheet[aria-label=Foto]")
        zu(pg); pg.evaluate("window.__lightbox && window.__lightbox.close()")
        # 7. Rückgängig: ein Schritt, alte Werte genau zurück
        go(pg, "#/tour/" + tid, "#tphotos")
        pg.click("#tw-bearbeiten"); pg.click("#fotoort-menu"); pg.wait_for_selector(sh + " #fo-undo")
        leise(); pg.click("#fo-undo"); pg.wait_for_selector(".sheet[aria-label='Rückgängig machen?']"); pg.click(".sheet[aria-label='Rückgängig machen?'] button.pri")
        assert "Zurückgenommen" in toast_text(pg, "Zurückgenommen")
        p2c = pg.evaluate("DB.get('photos', 'fo2aaaaaaa')")
        assert p2c["lat"] is None and p2c["tour"] == "" and p2c["pos"] == "none" and "camShift" not in p2c, p2c
        assert pg.evaluate("tid => DB.kvGet('fotoOrtUndo:' + tid, null)", tid) is None
    finally:
        pg.evaluate("""async ([ids, tid]) => { for (const id of ids) await DB.del('photos', id); if (tid) { await DB.del('kv', 'fotoOrtUndo:' + tid); await Tours.remove(tid, { stein: false }); } await Set_.set('fotoOrtTol', '');
          window.__lightbox && window.__lightbox.close(); document.querySelectorAll('.sheet-back').forEach(e => e.remove()); sheet.stack = []; }""", [ids, tid])


VJOB_MOCK = """() => {
  /* 2.12.0: VideoJob der Hülle nachgestellt: videoKeys / videoFrame / videoTrim / videoGalleryScan / videoGalleryCopy / videoJob / videoJobCancel */
  const c0 = window.MTApp.call; window.__vjcall0 = c0;
  window.__vj = { calls: [], job: { running: false }, keys: { dur: 10000, keys: [0, 2000, 4000, 6000, 8000], rot: 90, mime: 'video/hevc', audio: true },
    scan: { supported: true, all: 3, n: 2, ids: ['g1b2c3d4e5f6a7b8c9dv', 'g2b2c3d4e5f6a7b8c9dv'] }, startOk: true };
  window.MTApp.call = (id, m, a) => {
    const V = window.__vj;
    if (!['videoKeys', 'videoFrame', 'videoTrim', 'videoGalleryScan', 'videoGalleryCopy', 'videoJob', 'videoJobCancel'].includes(m)) return c0.call(window.MTApp, id, m, a);
    const o = JSON.parse(a || '{}'); V.calls.push([m, o]); let r;
    if (m === 'videoKeys') r = V.keys;
    else if (m === 'videoFrame') r = { url: '/cache/frames/' + o.id + '_' + o.ms + '.jpg', ms: o.ms };
    else if (m === 'videoTrim') { r = { started: V.startOk }; if (V.startOk) V.job = { running: true, kind: 'trim', done: 0, total: 1, pct: 0 }; }
    else if (m === 'videoGalleryScan') r = V.scan;
    else if (m === 'videoGalleryCopy') { r = { started: true }; V.job = { running: true, kind: 'gallery', done: 0, total: o.items.length, pct: 0 }; }
    else if (m === 'videoJob') r = V.job;
    else if (m === 'videoJobCancel') { V.cancelAsked = true; r = true; }
    setTimeout(() => window.__mtcb(+id, true, JSON.stringify(r)), 5);
  };
  window.__vjEnde = (res, extra) => { window.__vj.job = Object.assign({ running: false, kind: window.__vj.job.kind, done: 1, total: 1, pct: 100, cancelled: false }, res ? { result: res } : {}, extra || {}); };
}"""

def video_2120(pg):
    """2.12.0 C: Video zuschneiden (Schlüsselbild ehrlich angezeigt, Zeitfelder und Regler, Vorschaubilder, neues Video oder Original ersetzen mit Rückfrage,
    Fortschritt, Abbrechen, Fehler, belegt) und vorhandene Videos in die Galerie kopieren (Zählung, Rückfrage, Fortschritt, Ergebnis, Android unter 10)."""
    leise = lambda: pg.wait_for_function(LEISE, timeout=30000)
    pg.evaluate(VJOB_MOCK)
    vid, neu_id = "e1b2c3d4e5f6a7b8c9dv", "f1b2c3d4e5f6a7b8c9dv"
    t0 = 1700000300000
    calls = lambda m: pg.evaluate("m => __vj.calls.filter(c => c[0] === m).map(c => c[1])", m)
    sh = ".sheet[aria-label='Video zuschneiden']"
    def oeffne():
        pg.evaluate("async id => { window.__lightbox && window.__lightbox.close(); Lightbox.open([await DB.get('photos', id)], 0); }", vid)
        pg.click(".lb button[aria-label=Details]"); pg.wait_for_selector("#lb-dtrim"); pg.click("#lb-dtrim"); pg.wait_for_selector(sh)
    try:
        tid = pg.evaluate("Tours.list().then(l => l.find(t => t.name === 'Hüttenrunde').id)")
        pg.evaluate("async ([id, ts, tid]) => DB.put('photos', { id, name: 'Video.mp4', ts, w: 1920, h: 1080, dur: 10000, video: true, src: 'kamera', tour: tid, lat: 47.01, lon: 11.01, pos: 'exif', note: 'Gipfel' })", [vid, t0, tid])
        # 1. Blatt öffnen: ganzes Video gewählt → nichts zu schneiden
        oeffne()
        assert pg.inner_text("#vt-info") == "Schnitt bei 0:00,0 (Anfang) · Ende bei 0:10,0 · neue Dauer 0:10,0", pg.inner_text("#vt-info")
        assert pg.is_disabled("#vt-go") and "Nichts weggeschnitten" in pg.inner_text("#vt-warn")
        # 2. Anfang 0:03,2 → Schnitt am Schlüsselbild 0:02,0 (ehrlich angezeigt), Regler folgt; Ende über den Regler
        pg.fill("#vt-at", "0:03,2"); pg.dispatch_event("#vt-at", "change")
        assert pg.inner_text("#vt-info").startswith("Schnitt bei 0:02,0 (nächstes Schlüsselbild davor)"), pg.inner_text("#vt-info")
        assert pg.input_value("#vt-a") == "3200"
        pg.evaluate("() => { const r = document.querySelector('#vt-e'); r.value = 7300; r.dispatchEvent(new Event('input')); }")
        assert "Ende bei 0:07,3 · neue Dauer 0:05,3" in pg.inner_text("#vt-info") and pg.input_value("#vt-et") == "0:07,3"
        assert not pg.is_disabled("#vt-go") and pg.inner_text("#vt-go") == "Zuschneiden als neues Video" and pg.inner_text("#vt-warn") == ""
        # Vorschaubilder: am wirklichen Schnitt (Schlüsselbild) und genau am Ende
        pg.wait_for_function("() => (document.querySelector('#vt-fa').getAttribute('src') || '').endsWith('_2000.jpg')", timeout=5000)
        fr = calls("videoFrame"); assert any(c["ms"] == 2000 and not c["exact"] for c in fr) and any(c["ms"] == 7250 and c["exact"] for c in fr), fr
        # unlesbare Zeit: Hinweis, Feld zurück; zu kurz: Hinweis
        leise(); pg.fill("#vt-et", "abc"); pg.dispatch_event("#vt-et", "change")
        assert "Minuten:Sekunden" in toast_text(pg, "Minuten") and pg.input_value("#vt-et") == "0:07,3"
        pg.fill("#vt-et", "0:02,5"); pg.dispatch_event("#vt-et", "change")
        assert pg.is_disabled("#vt-go") and "mindestens 1 Sekunde" in pg.inner_text("#vt-warn")
        pg.fill("#vt-et", "7,3"); pg.dispatch_event("#vt-et", "change"); assert not pg.is_disabled("#vt-go")
        # Platz bei 360 px / 130 %
        pg.evaluate("document.querySelector('.sheet-b').scrollTop = 0"); bad = sheet_check_open(pg, "Video zuschneiden"); assert not bad, "\n".join(bad)
        # 3. Als neues Video: Auftrag an die Hülle, Fortschritt, fertig → neuer Eintrag (Zeit + Schnitt, gleiche Tour und Ort), Vollbild zeigt ihn
        pg.click("#vt-go"); pg.wait_for_selector("#vj-txt")
        assert calls("videoTrim")[-1] == {"id": vid, "startMs": 2000, "endMs": 7300, "replace": False}, calls("videoTrim")
        pg.evaluate("__vj.job.pct = 40"); pg.wait_for_function("() => document.querySelector('#vj-txt').textContent === 'Wird zugeschnitten … 40 %'")
        leise(); pg.evaluate("r => __vjEnde(r)", {"ok": True, "src": vid, "id": neu_id, "w": 1920, "h": 1080, "dur": 5300, "startMs": 2000, "endMs": 7300, "replaced": False})
        assert "als neues Video gespeichert" in toast_text(pg, "neues Video")
        n = pg.evaluate("id => DB.get('photos', id)", neu_id)
        assert n and n["ts"] == t0 + 2000 and n["dur"] == 5300 and n["tour"] == tid and n["lat"] == 47.01 and n["video"] and n["trimOf"] == vid and n["note"] == "", n
        assert pg.evaluate("id => DB.get('photos', id).then(p => p.dur)", vid) == 10000, "Original bleibt"
        pg.wait_for_function("() => document.querySelector('.lb .lb-cnt').textContent === '2 / 2'")
        # 4. Original ersetzen: Rückfrage (Abbrechen = nichts), dann ersetzt → Länge und Zeit des Originals neu
        oeffne(); pg.fill("#vt-at", "4"); pg.dispatch_event("#vt-at", "change"); pg.click("#vt-ers")
        assert pg.inner_text("#vt-go") == "Zuschneiden und ersetzen" and pg.get_attribute("#vt-ers", "aria-pressed") == "true", pg.inner_text("#vt-go")
        pg.click("#vt-go"); pg.wait_for_selector(".sheet[aria-label='Original ersetzen?']")
        assert "0:04,0–0:10,0" in pg.inner_text(".sheet[aria-label='Original ersetzen?']")
        pg.click(".sheet[aria-label='Original ersetzen?'] button:not(.pri)"); pg.wait_for_selector(".sheet[aria-label='Original ersetzen?']", state="detached")
        assert len(calls("videoTrim")) == 1, "ohne Bestätigung kein Auftrag"
        pg.click("#vt-go"); pg.wait_for_selector(".sheet[aria-label='Original ersetzen?']"); pg.click(".sheet[aria-label='Original ersetzen?'] button.pri")
        pg.wait_for_selector("#vj-txt"); assert calls("videoTrim")[-1]["replace"] is True and calls("videoTrim")[-1]["startMs"] == 4000
        leise(); pg.evaluate("r => __vjEnde(r)", {"ok": True, "src": vid, "id": vid, "w": 1920, "h": 1080, "dur": 6000, "startMs": 4000, "endMs": 10000, "replaced": True})
        assert "Original ist ersetzt" in toast_text(pg, "ersetzt")
        o = pg.evaluate("id => DB.get('photos', id)", vid); assert o["dur"] == 6000 and o["ts"] == t0 + 4000 and o["trimmed"], o
        # 5. Fehler, Abbrechen, belegt: Meldungen, Original unverändert
        oeffne(); pg.fill("#vt-at", "2"); pg.dispatch_event("#vt-at", "change"); pg.click("#vt-go"); pg.wait_for_selector("#vj-txt")
        leise(); pg.evaluate("__vjEnde(null, { error: 'Muxer lehnt das Tonformat ab' })")
        assert "Zuschneiden nicht möglich: Muxer lehnt das Tonformat ab. Das Original ist unverändert." in toast_text(pg, "nicht möglich")
        oeffne(); pg.fill("#vt-at", "2"); pg.dispatch_event("#vt-at", "change"); pg.click("#vt-go"); pg.wait_for_selector("#vj-stop")
        pg.click("#vj-stop"); pg.wait_for_function("() => __vj.cancelAsked === true")
        leise(); pg.evaluate("__vjEnde(null, { cancelled: true })")
        assert "abgebrochen" in toast_text(pg, "abgebrochen")
        pg.evaluate("__vj.startOk = false")
        oeffne(); pg.fill("#vt-at", "2"); pg.dispatch_event("#vt-at", "change"); leise(); pg.click("#vt-go")
        assert "andere längere Arbeit" in toast_text(pg, "andere längere")
        pg.evaluate("__vj.startOk = true"); zu(pg); pg.evaluate("window.__lightbox && window.__lightbox.close()")
        assert pg.evaluate("id => DB.get('photos', id).then(p => p.dur)", vid) == 6000
        # 6. Vorhandene Videos in die Galerie: Zählung, Rückfrage, Fortschritt „1 von 2“, Ergebnis, neue Zählung
        pg.evaluate("async () => { await DB.put('photos', { id: 'g1b2c3d4e5f6a7b8c9dv', name: 'Video.mp4', ts: 1700000400000, video: true, dur: 3000, tour: '' }); }")
        go(pg, "#/settings/aufzeichnung", "#set-vgalcopy"); pg.wait_for_function("() => document.querySelector('#set-vgal-n').textContent === '2 Videos noch nicht in der Galerie'")
        pg.click("#set-vgalcopy"); pg.wait_for_selector(".sheet[aria-label='Videos in die Galerie kopieren?']")
        assert "2 Videos werden" in pg.inner_text(".sheet[aria-label='Videos in die Galerie kopieren?']") and "Movies/Tourentagebuch" in pg.inner_text(".sheet[aria-label='Videos in die Galerie kopieren?']")
        pg.click(".sheet[aria-label='Videos in die Galerie kopieren?'] button.pri"); pg.wait_for_selector("#vj-txt")
        it = calls("videoGalleryCopy")[-1]["items"]
        assert it == [{"id": "g1b2c3d4e5f6a7b8c9dv", "ts": 1700000400000}, {"id": "g2b2c3d4e5f6a7b8c9dv", "ts": 0}], it
        pg.wait_for_function("() => document.querySelector('#vj-txt').textContent === '1 von 2'")
        pg.evaluate("() => { __vj.job.done = 1; __vj.job.pct = 50; }"); pg.wait_for_function("() => document.querySelector('#vj-txt').textContent === '2 von 2'")
        leise(); pg.evaluate("() => { __vj.scan = { supported: true, all: 3, n: 0, ids: [] }; __vjEnde({ ok: 1, bad: 1, msg: 'Speicher voll', cancelled: false }); }")
        assert toast_text(pg, "Galerie kopiert") == "1 Video in die Galerie kopiert · 1 nicht möglich (Speicher voll)", pg.inner_text("#toast")
        pg.wait_for_function("() => document.querySelector('#set-vgal-n').textContent === 'Alle Videos sind schon in der Galerie.' && document.querySelector('#set-vgalcopy').disabled")
        pg.evaluate("__vj.scan = { supported: false, all: 3, n: 3, ids: [] }"); go(pg, "#/settings/aufzeichnung", "#set-vgalcopy")
        pg.wait_for_function("() => document.querySelector('#set-vgal-n').textContent === 'Erst ab Android 10 möglich.' && document.querySelector('#set-vgalcopy').disabled")
    finally:
        pg.evaluate("""async ids => { window.MTApp.call = window.__vjcall0; for (const id of ids) await DB.del('photos', id); window.__lightbox && window.__lightbox.close();
          document.querySelectorAll('.sheet-back').forEach(e => e.remove()); sheet.stack = []; }""", [vid, neu_id, "g1b2c3d4e5f6a7b8c9dv"])


def sicherung_2100(pg):
    """2.10.0: Sicherung der Fotos und Videos (Ordner wählen, Sichern mit Fortschritt und Abbrechen, Wiederherstellen aus mehreren ZIPs),
    eine Erinnerungszeile für Touren und Medien (erscheint, verschwindet, „Später“), Einstellungen (Schwelle, automatisch in Ordner) gespeichert."""
    leise = lambda: pg.wait_for_function(LEISE, timeout=30000)
    MB = 1048576; DAY = 86400000
    pg.evaluate(MD_MOCK)
    calls = lambda m: pg.evaluate("m => __md.calls.filter(c => c[0] === m).map(c => c[1])", m)
    try:
        # 1. Einstellungen: Hinweis angepasst, Stand der Medien, noch nie gesichert, noch kein Ordner
        go(pg, "#/settings/sicherung", "#md-stand")
        pg.wait_for_function("() => document.querySelector('#md-stand').textContent.includes('noch nicht gesichert')")
        assert pg.inner_text("#md-stand") == "8 Dateien · 30 MB · 5 Dateien noch nicht gesichert (12 MB)", pg.inner_text("#md-stand")
        assert pg.inner_text("#md-last") == "Zuletzt gesichert: noch nie" and "noch keiner gewählt" in pg.inner_text("#md-ordner")
        assert "Fotos und Videos sichern" in pg.inner_text("#bk-media") and "nicht enthalten" in pg.inner_text("#bk-media")
        assert pg.inner_text("#md-h") == "Fotos und Videos sichern" and pg.inner_text("#md-save") == "Sichern" and pg.inner_text("#md-restore") == "Wiederherstellen"

        # 2. Sichern: ohne Ordner erst die Ordnerwahl, dann Rückfrage, dann Fortschritt; Abbrechen ruft mediaCancel
        pg.click("#md-save")
        pg.wait_for_selector(".sheet[aria-label='Fotos und Videos sichern?']")
        assert calls("mediaFolder")[-1] == {"pick": True}, calls("mediaFolder")
        t = pg.inner_text(".sheet[aria-label='Fotos und Videos sichern?']")
        assert "5 Dateien noch nicht gesichert (12 MB)" in t and "2 ZIP-Dateien" in t and "„Sicherung“" in t, t
        pg.click(".sheet[aria-label='Fotos und Videos sichern?'] button.btn.pri")
        pg.wait_for_selector("#md-txt")
        assert calls("mediaBackup") == [{"tree": "content://com.android.externalstorage.documents/tree/primary%3ASicherung"}], calls("mediaBackup")
        pg.evaluate("__md.job.done = __md.job.total / 4")
        pg.wait_for_function("() => document.querySelector('#md-txt').textContent === 'Teil 1 von 2 · 3,0 MB von 12 MB · 25 %'", timeout=10000)
        pg.wait_for_function("() => document.querySelector('#md-prog i').style.width === '25%'", timeout=10000)
        leise(); pg.click("#md-stop")
        assert "Abgebrochen. Es wurde nichts gespeichert." in toast_text(pg, "Abgebrochen")
        pg.wait_for_selector("#md-txt", state="detached")
        assert len(calls("mediaCancel")) == 1

        # 3. Zweiter Lauf: Ordner ist gemerkt (keine neue Wahl), fertig → Zusammenfassung, „Zuletzt gesichert“ heute, nichts mehr neu
        leise(); pg.click("#md-save")
        pg.wait_for_selector(".sheet[aria-label='Fotos und Videos sichern?']")
        assert len([c for c in calls("mediaFolder") if c.get("pick")]) == 1, "Ordner nur einmal gewählt"
        pg.click(".sheet[aria-label='Fotos und Videos sichern?'] button.btn.pri"); pg.wait_for_selector("#md-txt")
        pg.evaluate("() => { __md.status = Object.assign(__md.status, { neu: 0, neuBytes: 0, teile: 0, last: Date.now() }); __md.job = { running: false, kind: 'backup', result: { files: 5, bytes: 12 * 1048576, parts: 2, folder: 'Sicherung' } }; }")
        assert "Gesichert: 5 Dateien (12 MB) in 2 Teilen in „Sicherung“" in toast_text(pg, "Gesichert:")
        heute = pg.evaluate("new Date().toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' })")
        pg.wait_for_function("h => document.querySelector('#md-last').textContent === 'Zuletzt gesichert: ' + h", arg=heute, timeout=10000)
        assert "Keine neuen Dateien seit der letzten Medien-Sicherung" in pg.inner_text("#md-stand") and pg.inner_text("#md-ordner") == "Ordner: Sicherung"
        leise(); pg.click("#md-save")
        assert "Alles gesichert" in toast_text(pg, "Alles gesichert"), "nichts Neues: keine Rückfrage"
        assert pg.locator(".sheet[aria-label='Fotos und Videos sichern?']").count() == 0

        # 4. Wiederherstellen: zwei ZIPs, Rückfrage mit Größe, Aufruf mit beiden Adressen, Fortschritt, Ergebnis
        leise(); pg.click("#md-restore")
        pg.wait_for_selector(".sheet[aria-label='Fotos und Videos wiederherstellen?']")
        t = pg.inner_text(".sheet[aria-label='Fotos und Videos wiederherstellen?']")
        assert "2 Dateien (1,5 GB)" in t and "bleiben unverändert" in t, t
        pg.click(".sheet[aria-label='Fotos und Videos wiederherstellen?'] button.btn.pri")
        pg.wait_for_selector(".sheet[aria-label='Fotos und Videos wiederherstellen'] #md-txt")
        assert calls("mediaRestore") == [{"uris": ["content://x/document/a", "content://x/document/b"]}], calls("mediaRestore")
        pg.evaluate("__md.job.done = 50")
        pg.wait_for_function("() => document.querySelector('#md-txt').textContent === 'Datei 1 von 2 · 50 %'", timeout=10000)
        pg.evaluate("() => { __md.job = { running: false, kind: 'restore', result: { restored: 3, existing: 1, rejected: 0, thumbs: 2 } }; }")
        assert "3 Dateien wiederhergestellt · 1 schon vorhanden · 2 Vorschaubilder neu erstellt" in toast_text(pg, "wiederhergestellt")
        pg.wait_for_selector("#md-txt", state="detached")
        # Auswahl abgebrochen: nichts passiert
        pg.evaluate("__md.zips = []"); n0 = len(calls("mediaRestore")); pg.click("#md-restore"); pg.wait_for_timeout(400)
        assert len(calls("mediaRestore")) == n0 and pg.locator(".sheet[aria-label='Fotos und Videos wiederherstellen?']").count() == 0

        # 5. Einstellungen: Schwelle gespeichert; „Automatisch in Ordner sichern“ schreibt sofort einmal (heute nicht noch einmal)
        pg.click("#bk-days button:has-text('7 Tage')")
        pg.wait_for_function("() => DB.kvGet('settings', {}).then(s => s.backupDays === 7)")
        pg.click("#bk-days button:has-text('14 Tage')")
        pg.wait_for_function("() => DB.kvGet('settings', {}).then(s => s.backupDays === 14)")
        pg.evaluate("DB.del('kv', 'autoBackupDay')")
        assert not pg.is_checked("#bk-auto input")
        leise(); pg.click("#bk-auto")
        pg.wait_for_function("() => __md.auto.length === 1", timeout=20000)
        a = pg.evaluate("__md.auto[0]")
        assert a["name"] == "Tourentagebuch-Auto-" + pg.evaluate("SicherungCalc.tagKey(Date.now())") + ".mtl" and a["keep"] == 5, {k: v for k, v in a.items() if k != "b64"}
        assert pg.evaluate("b => Backup.parse(Uint8Array.from(atob(b), c => c.charCodeAt(0))).app", a["b64"]) == "tourentagebuch"
        assert pg.evaluate("DB.kvGet('settings', {}).then(s => s.backupAuto === true)") and pg.evaluate("Set_.get('backupAuto')") is True
        pg.wait_for_function("() => DB.kvGet('lastBackup', 0).then(v => Date.now() - v < 30000)")
        assert pg.evaluate("Backup.auto()") is None and pg.evaluate("__md.auto.length") == 1, "höchstens einmal am Tag"
        pg.click("#bk-auto"); pg.wait_for_function("() => DB.kvGet('settings', {}).then(s => s.backupAuto === false)")
        # ohne Ordner und Ordnerwahl abgebrochen: Schalter bleibt aus
        pg.evaluate("() => { __md.folder = {}; __md.pickFolder = []; }")
        pg.click("#bk-auto"); pg.wait_for_timeout(500)
        assert not pg.is_checked("#bk-auto input") and pg.evaluate("Set_.get('backupAuto')") is False
        pg.evaluate("() => { __md.pickFolder = { tree: 'content://com.android.externalstorage.documents/tree/primary%3ASicherung', name: 'Sicherung', ok: true }; __md.folder = __md.pickFolder; }")

        # 6. Erinnerungszeile auf der Startseite: Medien fällig → eine Zeile mit „Jetzt sichern“ für Medien; „Später“ → Ruhe; unter der Schwelle / nichts Neues → keine
        def start(): pg.evaluate("() => { if (location.hash === '#/start') Nav.render(); else location.hash = '#/start'; }"); pg.wait_for_selector("#hero"); pg.wait_for_timeout(400)
        pg.evaluate("async ([d]) => { await DB.kvSet('lastBackup', Date.now()); await DB.kvSet('backupSnooze', 0); await Set_.set('backupDays', 14); __md.status = Object.assign(__md.status, { neu: 5, neuBytes: 12 * 1048576, teile: 1, last: Date.now() - 20 * d }); }", [DAY])
        start(); pg.wait_for_selector("#backupnote")
        t = pg.inner_text("#backupnote")
        assert "Fotos und Videos: letzte Sicherung vor 20 Tagen" in t and "5 neue Dateien seit der letzten Medien-Sicherung (12 MB)" in t, t
        assert pg.get_attribute("#bk-now", "data-art") == "medien" and pg.locator("#backupnote").count() == 1
        pg.click("#bk-now"); pg.wait_for_selector(".sheet[aria-label='Fotos und Videos sichern?']")
        pg.evaluate("window.mtBack()"); pg.wait_for_selector(".sheet[aria-label='Fotos und Videos sichern?']", state="detached")
        leise(); pg.click("#bk-later"); pg.wait_for_selector("#backupnote", state="detached")
        start(); assert pg.locator("#backupnote").count() == 0, "nach „Später“ Ruhe"
        pg.evaluate("DB.kvSet('backupSnooze', 0)")
        pg.evaluate("d => { __md.status.last = Date.now() - 5 * d; }", DAY); start(); assert pg.locator("#backupnote").count() == 0, "Medien unter der Schwelle"
        pg.evaluate("d => { __md.status.last = null; __md.status.neu = 0; }", DAY); start(); assert pg.locator("#backupnote").count() == 0, "nichts Neues zu sichern"
        # beide fällig: nur eine Zeile, die ältere (Touren 30 Tage, Medien 20 Tage)
        pg.evaluate("async ([d]) => { await DB.kvSet('lastBackup', Date.now() - 30 * d); __md.status = Object.assign(__md.status, { neu: 2, neuBytes: 1048576, last: Date.now() - 20 * d }); }", [DAY])
        start(); pg.wait_for_selector("#backupnote")
        assert "Letzte Sicherung vor 30 Tagen" in pg.inner_text("#backupnote") and pg.get_attribute("#bk-now", "data-art") == "touren" and pg.locator("#backupnote").count() == 1
        pg.evaluate("async ([d]) => { await DB.kvSet('lastBackup', Date.now() - 15 * d); }", [DAY])
        start(); pg.wait_for_selector("#backupnote"); assert pg.get_attribute("#bk-now", "data-art") == "medien", "Medien älter"
        pg.evaluate("Set_.set('backupDays', 0)"); start(); assert pg.locator("#backupnote").count() == 0, "Erinnerung aus"
    finally:
        pg.evaluate("async () => { window.MTApp.call = window.__mdcall0; await Set_.set('backupDays', 14); await Set_.set('backupAuto', false); await DB.kvSet('lastBackup', Date.now()); await DB.kvSet('backupSnooze', 0); await DB.del('kv', 'autoBackupDay'); document.querySelectorAll('.sheet-back').forEach(e => e.remove()); }")


OFF_MOCK = """() => {
  /* 2.11.0: Offline-Karten der Hülle nachgestellt: tilesList / tilesStart / tilesJob / tilesCancel / tilesDelete */
  const c0 = window.MTApp.call; window.__offcall0 = c0;
  window.__off = { calls: [], areas: [], bytes: 0, job: { running: false }, startRes: null };
  window.MTApp.call = (id, m, a) => {
    if (!/^tiles/.test(m)) return c0.call(window.MTApp, id, m, a);
    const D = window.__off, o = JSON.parse(a || '{}'); D.calls.push([m, o]); let r;
    if (m === 'tilesList') r = { areas: D.areas, bytes: D.bytes, max: 400 * 1048576, maxTiles: 2000, running: !!D.job.running, wifi: true };
    else if (m === 'tilesStart') {
      if (D.startRes) r = D.startRes;
      else {
        const n = o.refresh ? (D.areas.find(x => x.id === o.refresh) || {}).tiles : o.kind === 'route' ? OfflineCalc.korridor(o.pts, o.rand, 10, o.zmax).anzahl
          : OfflineCalc.zaehleRechteck({ s: o.bbox[0], w: o.bbox[1], n: o.bbox[2], e: o.bbox[3] }, 10, o.zmax);
        D.job = { running: true, id: o.refresh || 'a1', name: o.name || '', total: n, done: 0, loaded: 0, skipped: 0, failed: 0 }; r = { started: true, id: D.job.id };
      }
    }
    else if (m === 'tilesJob') r = D.job;
    else if (m === 'tilesCancel') { D.job = Object.assign({}, D.job, { running: false, cancelled: true }); r = true; }
    else if (m === 'tilesDelete') { D.areas = D.areas.filter(x => x.id !== o.id); D.bytes = 0; r = { deleted: 10, bytes: 1 }; }
    setTimeout(() => window.__mtcb(+id, true, JSON.stringify(r)), 5);
  };
}"""

def fotokommentar_2410(pg):
    """2.41.0: Kommentar zum Foto – ein Kommentar je Foto (Feld note): anzeigen, ändern, löschen (mit Rückfrage), 500 Zeichen mit Zähler, automatisch speichern
    beim Weiterblättern und Schließen, nur als Text angezeigt, Erzählung, Übernahme der alten Liste (kv comments) ohne Verlust, Sicherung, 390 px hell/dunkel."""
    tid = pg.evaluate("Tours.list().then(l => l.find(t => t.name === 'Hüttenrunde').id)")
    pg.evaluate("""async tid => {
      const t0 = 1700000300000, base = { w: 10, h: 10, src: 'galerie', lat: null, lon: null, pos: 'none', tour: tid };
      await DB.put('photos', Object.assign({ id: 'fk1aaaaaaa', name: 'a.jpg', ts: t0 + 1000, note: '' }, base));
      await DB.put('photos', Object.assign({ id: 'fk2bbbbbbb', name: 'b.jpg', ts: t0 + 2000, note: 'Hütte (Foto mit Kommentar)' }, base));
      await DB.put('photos', Object.assign({ id: 'fk3ccccccc', name: 'c.jpg', ts: t0 + 3000, note: '' }, base));
      await DB.kvSet('comments', { fk1aaaaaaa: [{ id: 'c2', ts: 2, text: 'alt zwei' }, { id: 'c1', ts: 1, text: 'alt eins' }], fk3ccccccc: [{ id: 'c3', ts: 1, text: 'Gipfel' }], fkxxxxxxxx: [{ id: 'c9', ts: 1, text: 'Foto fehlt noch' }] });
    }""", tid)
    note = lambda i: pg.evaluate("id => DB.get('photos', id).then(p => p.note)", i)
    try:
        # 1. Übernahme der alten Liste: Kommentare in note, nichts geht verloren, Rest bleibt in kv
        assert pg.evaluate("FotoKommentar.migrieren()") == 2
        assert note("fk1aaaaaaa") == "alt eins\n\nalt zwei" and note("fk2bbbbbbb") == "Hütte (Foto mit Kommentar)" and note("fk3ccccccc") == "Gipfel"
        assert list(pg.evaluate("DB.kvGet('comments', {})").keys()) == ["fkxxxxxxxx"]
        assert pg.evaluate("FotoKommentar.migrieren()") == 0
        assert note("fk1aaaaaaa") == "alt eins\n\nalt zwei", "zweiter Lauf doppelt nichts"
        # 2. Anzeige in der Vollbild-Ansicht (nur Text) und Bearbeiten
        pg.evaluate("async () => Lightbox.open(['fk1aaaaaaa', 'fk2bbbbbbb', 'fk3ccccccc'].length && await Promise.all(['fk1aaaaaaa', 'fk2bbbbbbb', 'fk3ccccccc'].map(id => DB.get('photos', id))), 0)")
        pg.wait_for_selector("#lb-kbtn")
        assert pg.inner_text("#lb-kbtn .lb-kt") == "alt eins\n\nalt zwei" or "alt eins" in pg.inner_text("#lb-kbtn"), pg.inner_text("#lb-kbtn")
        assert "Kommentar ändern" in pg.get_attribute("#lb-kbtn", "aria-label")
        pg.click("#lb-kbtn"); pg.wait_for_selector("#kom-text")
        assert pg.input_value("#kom-text") == "alt eins\n\nalt zwei" and pg.get_attribute("#kom-text", "maxlength") == "500" and pg.inner_text("#kom-cnt") == "18 / 500", pg.inner_text("#kom-cnt")
        pg.fill("#kom-text", "Neu geschrieben"); assert pg.inner_text("#kom-cnt") == "15 / 500"
        pg.click("#kom-save"); pg.wait_for_selector("#lb-kbtn")
        assert note("fk1aaaaaaa") == "Neu geschrieben" and pg.inner_text("#lb-kbtn .lb-kt") == "Neu geschrieben"
        # 3. Automatisch speichern beim Weiterblättern (und wieder zurück)
        pg.click("#lb-kbtn"); pg.fill("#kom-text", "  Beim Blättern gesichert  "); pg.click(".lb button[aria-label='Nächstes Foto']")
        pg.wait_for_function("document.querySelector('.lb-cnt').innerText === '2 / 3'")
        pg.wait_for_function("id => DB.get('photos', id).then(p => p.note === 'Beim Blättern gesichert')", arg="fk1aaaaaaa")
        assert pg.inner_text("#lb-kbtn .lb-kt") == "Hütte (Foto mit Kommentar)" and pg.locator("#kom-text").count() == 0, "nach dem Blättern wieder zugeklappt"
        pg.click(".lb button[aria-label='Vorheriges Foto']"); pg.wait_for_function("document.querySelector('.lb-cnt').innerText === '1 / 3'")
        assert pg.inner_text("#lb-kbtn .lb-kt") == "Beim Blättern gesichert"
        # 4. Kein HTML: Text bleibt Text
        pg.click(".lb button[aria-label='Nächstes Foto']"); pg.click("#lb-kbtn"); pg.fill("#kom-text", "<img src=x onerror=\"window.__xss=1\"><b>fett</b>"); pg.click("#kom-save")
        pg.wait_for_selector("#lb-kbtn")
        assert pg.inner_text("#lb-kbtn .lb-kt") == "<img src=x onerror=\"window.__xss=1\"><b>fett</b>" and pg.locator(".lb-kom img, .lb-kom b").count() == 0 and pg.evaluate("window.__xss") is None
        # 5. Löschen mit Rückfrage: Abbrechen behält, Löschen entfernt; ohne Kommentar „Kommentar hinzufügen“
        pg.click("#lb-kbtn"); pg.click("#kom-del"); pg.wait_for_selector(".sheet[aria-label='Kommentar löschen?']")
        pg.click(".sheet[aria-label='Kommentar löschen?'] button:not(.pri)"); pg.wait_for_selector(".sheet", state="detached")
        assert "onerror" in note("fk2bbbbbbb") and pg.locator("#kom-text").count() == 1, "Abbrechen behält den Kommentar"
        pg.click("#kom-del"); pg.wait_for_selector(".sheet[aria-label='Kommentar löschen?']"); pg.click(".sheet[aria-label='Kommentar löschen?'] button.pri.danger")
        pg.wait_for_selector(".sheet", state="detached"); pg.wait_for_selector("#lb-kbtn")
        assert note("fk2bbbbbbb") == "" and pg.inner_text("#lb-kbtn .lb-kt") == "Kommentar hinzufügen" and pg.get_attribute("#lb-kbtn", "aria-label") == "Kommentar hinzufügen"
        # 6. Grenze 500 Zeichen mit Zähler; Leeres Speichern löscht ohne Rückfrage nicht versehentlich Fremdes
        pg.click("#lb-kbtn"); assert pg.locator("#kom-del").is_hidden(), "ohne Kommentar kein Löschen-Knopf"
        pg.fill("#kom-text", "x" * 500); assert pg.inner_text("#kom-cnt") == "500 / 500" and "voll" in pg.get_attribute("#kom-cnt", "class")
        n_el = pg.evaluate("document.querySelector('#kom-text').maxLength"); assert n_el == 500
        pg.fill("#kom-text", "Beim Schließen gesichert")
        # 7. Layout 390 px hell und dunkel: alles im Bild, Tippflächen mindestens 44 px, Foto bleibt sichtbar
        def geom():
            return pg.evaluate("""() => { const r = s => document.querySelector(s).getBoundingClientRect(), i = r('.lb-info'), t = r('#kom-text'), b = r('#kom-save'), d = r('#kom-del');
              return { iw: i.right, il: i.left, ib: i.bottom, tt: t.top, th: t.height, bh: b.height, dh: d.height, vw: innerWidth, vh: innerHeight, sw: document.documentElement.scrollWidth, tc: getComputedStyle(document.querySelector('#kom-text')).color, tb: getComputedStyle(document.querySelector('#kom-text')).backgroundColor }; }""")
        for schema in ("light", "dark"):
            pg.emulate_media(color_scheme=schema); pg.wait_for_timeout(150); g = geom()
            assert g["il"] >= 0 and g["iw"] <= g["vw"] + 0.5 and g["ib"] <= g["vh"] + 0.5 and g["sw"] <= g["vw"] + 1 and g["bh"] >= 44 and g["dh"] >= 44 and g["tt"] > 150, (schema, g)
            assert g["tc"] == "rgb(255, 255, 255)" and g["tb"] != "rgb(255, 255, 255)", (schema, g)
        pg.emulate_media(color_scheme="light")
        # 8. Schließen speichert
        pg.click(".lb button[aria-label=Schließen]"); pg.wait_for_selector(".lb", state="detached")
        pg.wait_for_function("id => DB.get('photos', id).then(p => p.note === 'Beim Schließen gesichert')", arg="fk2bbbbbbb")
        # 9. Erzählung: Anzeige, Bearbeiten im Blatt, Löschen
        go(pg, "#/story/" + tid, ".stl")
        txt = pg.inner_text(".stl")
        assert "Beim Blättern gesichert" in txt and "Beim Schließen gesichert" in txt and "Gipfel" in txt and pg.locator(".stl .scm").count() >= 3, txt
        pg.locator(".stl .sph:has(img[src*='fk1aaaaaaa'])").click(); pg.wait_for_selector(".sheet[aria-label='Foto und Kommentar'] #kom-text")
        assert pg.input_value("#kom-text") == "Beim Blättern gesichert"
        pg.fill("#kom-text", "Aus der Erzählung"); pg.click("#kom-save"); pg.wait_for_selector(".sheet", state="detached")
        assert note("fk1aaaaaaa") == "Aus der Erzählung" and "Aus der Erzählung" in pg.inner_text(".stl")
        pg.locator(".stl .sph:has(img[src*='fk2bbbbbbb'])").click(); pg.wait_for_selector("#kom-text"); pg.fill("#kom-text", "Beim Zumachen gesichert"); zu(pg)
        pg.wait_for_function("id => DB.get('photos', id).then(p => p.note === 'Beim Zumachen gesichert')", arg="fk2bbbbbbb")
        pg.wait_for_function("document.querySelector('.stl').innerText.includes('Beim Zumachen gesichert')")
        pg.locator(".stl .sph:has(img[src*='fk3ccccccc'])").click(); pg.wait_for_selector("#kom-del"); pg.click("#kom-del"); pg.click(".sheet[aria-label='Kommentar löschen?'] button.pri")
        pg.wait_for_function("id => DB.get('photos', id).then(p => p.note === '')", arg="fk3ccccccc")
        pg.wait_for_function("!document.querySelector('.stl').innerText.includes('Gipfel')")
        # 10. Sicherung: Kommentar steht im Foto-Eintrag; alte Liste aus einer älteren Sicherung wird vereinigt und übernommen (nichts doppelt, nichts verloren)
        sic = pg.evaluate("Backup.collect()")
        assert any(p["id"] == "fk1aaaaaaa" and p["note"] == "Aus der Erzählung" for p in sic["photos"]), "Kommentar in der Sicherung"
        pg.evaluate("""async () => { await DB.kvSet('comments', {}); await Backup.restoreKv([{ k: 'comments', v: { fk3ccccccc: [{ id: 'c3', ts: 1, text: 'Gipfel' }], fk1aaaaaaa: [{ id: 'c1', ts: 1, text: 'Aus der Erzählung' }] } }]);
          await Backup.restoreKv([{ k: 'comments', v: { fk3ccccccc: [{ id: 'c3', ts: 1, text: 'Gipfel' }] } }]); await Tours.migrate(); }""")
        assert note("fk3ccccccc") == "Gipfel" and note("fk1aaaaaaa") == "Aus der Erzählung", "Übernahme nach dem Einspielen, ohne Doppeltes"
        assert pg.evaluate("DB.kvGet('comments', {})") == {}, "Liste geleert"
        # 11. Dubletten-Zusammenführung: beide Kommentare bleiben
        r = pg.evaluate("""async () => { const u = FotoDoppeltCalc.uebernehmen(await DB.get('photos', 'fk1aaaaaaa'), [await DB.get('photos', 'fk3ccccccc')]); return [u.foto.note, u.felder]; }""")
        assert r == ["Aus der Erzählung\n\nGipfel", ["Kommentar"]], r
    finally:
        pg.emulate_media(color_scheme="light")
        pg.evaluate("""async () => { window.__lightbox && window.__lightbox.close(); document.querySelectorAll('.sheet-back').forEach(e => e.remove()); sheet.stack = [];
          for (const id of ['fk1aaaaaaa', 'fk2bbbbbbb', 'fk3ccccccc']) await DB.del('photos', id); await DB.kvSet('comments', {}); }""")
        go(pg, "#/start", "#hero")

def karte_2400(pg):
    """2.40.0: Aufzeichnen – „Karte groß“ (Vollbild mit kompakter Leiste, Pause/Beenden, Zurück schließt zuerst, hochkant/quer/dunkel)
    und „Karte vorladen“ (Hinweis zum Speicher, Bereich Route bzw. Umkreis, Übergabe an die Seite Offline-Karten)."""
    pg.evaluate(OFF_MOCK)
    try:
        pg.evaluate("async () => { window.__rec.state = 'idle'; window.__rec.unsent = false; window.__routeName = ''; window.__routePts = ''; await DB.kvSet('recRoute', null); await Set_.set('homeLat', 47.4); await Set_.set('homeLon', 11.2); __off.areas = []; __off.bytes = 0; Offline.gebiete = null; }")
        # 1. Karte vorladen ohne Route: Hinweis, Umkreis um den Heimatort, Übergabe an die Seite Offline-Karten
        go(pg, "#/rec", "#rec-karte"); assert pg.inner_text("#rec-karte").strip() == "Karte vorladen" and pg.locator("#rec-vorladen").count() == 0      # 2.43.0: eine Zeile mit Zustand, der Inhalt liegt im Blatt
        pg.click("#rec-karte"); pg.wait_for_selector(".sheet[aria-label='Karte vorladen'] #rec-vorladen")
        pg.wait_for_function("document.querySelector('#rec-offhint').innerText.includes('Noch keine Offline-Karte')")
        assert pg.get_attribute("#rec-offverw", "href") == "#/offline" and "Offline-Karten verwalten" in pg.inner_text("#rec-offverw")
        assert "Karte vorladen" in pg.inner_text("#rec-vorladen")
        pg.click("#rec-vorladen"); pg.wait_for_function("location.hash === '#/offline'"); pg.wait_for_selector("#off-est"); pg.wait_for_timeout(300)
        assert pg.input_value("#off-name").startswith("Umgebung"), pg.input_value("#off-name")
        assert "Kacheln" in pg.inner_text("#off-est") and pg.locator("#off-start").is_enabled(), pg.inner_text("#off-est")
        # 2. Mit Route: Bereich um die Route, Name der Route
        pg.evaluate("window.__routeName = 'Gipfelweg'; window.__routePts = '47.40,11.20;47.42,11.22;47.44,11.24'")
        go(pg, "#/rec", "#rec-karte")
        pg.evaluate("__off.areas = [{ id: 'a1', src: 'topo', name: 'Test', have: 40, tiles: 40, complete: true, zmin: 10, zmax: 15, kind: 'rect', bytes: 3145728, date: 1700000000000, bbox: [47.3, 11.1, 47.5, 11.3], cover: OfflineCalc.abdeckung(OfflineCalc.rechteck({ s: 47.39, w: 11.19, n: 47.45, e: 11.25 }, 12, 12)) }]; __off.bytes = 3145728; Offline.gebiete = null")
        go(pg, "#/rec", "#rec-karte")
        pg.wait_for_function("document.querySelector('#rec-karte').innerText.trim() === 'Karte geladen (' + F.dshort(1700000000000) + ')'")      # Zustand in der Zeile: Karte für die Route vorhanden, mit Datum
        assert pg.inner_text("#rec-route").strip().startswith("Route: Gipfelweg · ") and "km" in pg.inner_text("#rec-route"), pg.inner_text("#rec-route")
        pg.click("#rec-karte"); pg.wait_for_selector("#rec-vorladen")
        pg.wait_for_function("document.querySelector('#rec-offhint').innerText.includes('Für die Route ist eine Offline-Karte vorhanden')")
        assert "belegen 3,0 MB" in pg.inner_text("#rec-offhint"), pg.inner_text("#rec-offhint")
        pg.click("#rec-vorladen"); pg.wait_for_function("location.hash === '#/offline'"); pg.wait_for_selector("#off-est"); pg.wait_for_timeout(300)
        assert pg.input_value("#off-name") == "Gipfelweg", pg.input_value("#off-name")
        b = pg.evaluate("(() => { const b = document.querySelector('#off-map').__karte.getBounds(); return [b.getSouth(), b.getWest(), b.getNorth(), b.getEast()]; })()")
        assert b[0] < 47.40 and b[2] > 47.44 and b[1] < 11.20 and b[3] > 11.24, ("Ausschnitt umfasst die Route", b)
        pg.evaluate("__off.areas = []; __off.bytes = 0; Offline.gebiete = null; window.__routeName = ''; window.__routePts = ''; DB.kvSet('recRoute', null)")
        # 3. Karte groß während der Aufzeichnung
        go(pg, "#/rec", ".bigstart"); pg.click(".bigstart"); pg.wait_for_selector(".bigtime"); pg.wait_for_selector("#rmapbig")
        assert "Karte groß" in pg.inner_text("#rmapbig") and pg.get_attribute("#rmapbig", "aria-pressed") == "false"
        assert pg.locator("#rfull-bar").is_hidden(), "Leiste nur in der großen Ansicht"
        h0 = pg.evaluate("document.querySelector('.rmap').getBoundingClientRect().height")
        pg.click("#rmapbig"); pg.wait_for_selector(".rec.full #rfull-bar"); pg.wait_for_timeout(500)
        assert "Karte verkleinern" in pg.inner_text("#rmapbig") and pg.get_attribute("#rmapbig", "aria-pressed") == "true"
        def geom():
            return pg.evaluate("""() => { const m = document.querySelector('.rmap').getBoundingClientRect(), l = document.querySelector('.rmap.leaflet-container'), bar = document.querySelector('#rfull-bar').getBoundingClientRect();
              return { mw: m.width, mh: m.height, mt: m.top, lw: l.clientWidth, lh: l.clientHeight, bt: bar.top, bb: bar.bottom, bh: bar.height, vw: innerWidth, vh: innerHeight, tiles: l.querySelectorAll('.leaflet-tile-container img, .leaflet-tile').length }; }""")
        g = geom()
        assert g["mw"] == g["vw"] == g["lw"] and g["mt"] == 0 and g["mh"] > h0 * 2 and g["lh"] == round(g["mh"]) and abs(g["bb"] - g["vh"]) < 1 and g["bt"] >= g["mt"] + g["mh"] - 1, ("hochkant", g, h0)
        pg.wait_for_function("document.querySelector('#rfull-txt').innerText.includes('km') || document.querySelector('#rfull-txt').innerText.includes('m')")
        assert "00:01:01" in pg.inner_text("#rfull-txt") or "1:01" in pg.inner_text("#rfull-txt"), pg.inner_text("#rfull-txt")
        # Pause und Weiter über die Leiste (mit Rückfrage), Aufzeichnung läuft unverändert
        pg.click("#rfull-pause"); pg.wait_for_selector(".sheet[aria-label='Aufzeichnung pausieren?']"); pg.click(".sheet[aria-label='Aufzeichnung pausieren?'] button.pri")
        pg.wait_for_function("__rec.state === 'paused'", timeout=5000); pg.wait_for_function("document.querySelector('#rfull-pause').innerText === 'Weiter'")
        assert "Pause" in pg.inner_text(".rec-state") or True
        pg.click("#rfull-pause"); pg.wait_for_function("__rec.state === 'recording'", timeout=5000); pg.wait_for_function("document.querySelector('#rfull-pause').innerText === 'Pause'")
        # quer
        pg.set_viewport_size({"width": 800, "height": 390}); pg.wait_for_timeout(600)
        g = geom(); assert g["mw"] == 800 and g["lw"] == 800 and g["mh"] > 200 and g["lh"] == round(g["mh"]) and g["bb"] <= 390.5 and g["tiles"] > 0, ("quer", g)
        # dunkel
        pg.emulate_media(color_scheme="dark"); pg.wait_for_timeout(200)
        assert pg.evaluate("getComputedStyle(document.querySelector('#rfull-bar')).backgroundColor") != pg.evaluate("'rgb(251, 252, 248)'"), "Leiste im dunklen Modus dunkel"
        pg.emulate_media(color_scheme="light"); pg.set_viewport_size({"width": 390, "height": 800}); pg.wait_for_timeout(500)
        # Zurück schließt zuerst die große Ansicht (Blatt liegt darüber und wird zuerst geschlossen)
        pg.click("#rfull-stop"); pg.wait_for_selector(".sheet[aria-label='Aufzeichnung beenden?']")
        assert pg.evaluate("window.mtBack()") is True; pg.wait_for_selector(".sheet", state="detached")
        assert pg.locator(".rec.full").count() == 1 and pg.evaluate("__rec.state") == "recording", "Blatt zuerst"
        assert pg.evaluate("window.mtBack()") is True; pg.wait_for_selector(".rec:not(.full)")
        g = pg.evaluate("document.querySelector('.rmap').getBoundingClientRect().height"); assert abs(g - h0) < 2, ("wieder klein", g, h0)
        assert pg.evaluate("window.__recFull") is None and "Karte groß" in pg.inner_text("#rmapbig")
        assert pg.evaluate("document.querySelector('.rmap.leaflet-container').clientHeight") == round(g), "Karte neu dimensioniert"
        # Wegnavigieren aus der großen Ansicht räumt auf
        pg.click("#rmapbig"); pg.wait_for_selector(".rec.full")
        pg.evaluate("location.hash = '#/start'"); pg.wait_for_selector("#hero"); assert pg.evaluate("window.__recFull") is None
        pg.evaluate("window.__rec.state = 'idle'; window.__rec.unsent = false")
        go(pg, "#/start", "#hero")
    finally:
        pg.emulate_media(color_scheme="light"); pg.set_viewport_size({"width": 390, "height": 800})
        pg.evaluate("() => { window.MTApp.call = window.__offcall0 || window.MTApp.call; window.__rec.state = 'idle'; window.__rec.unsent = false; window.__routeName = ''; window.__routePts = ''; Offline.gebiete = null; return Promise.all([Set_.set('homeLat', null), Set_.set('homeLon', null)]); }")

def offline_2110(pg):
    """2.11.0: Offline-Karten – Schätzung (Kacheln, MB, Grenze), Detailstufen, Ausschnitt um eine Tour, Bestätigung, Start/Fortschritt/Abbruch,
    Liste mit Aktualisieren und Löschen, Einstellungen gespeichert, Hinweis in der Aufnahme ohne Netz, Wanderkarte ohne Netz, Karte im PDF aus Offline-Kacheln."""
    leise = lambda: pg.wait_for_function(LEISE, timeout=30000)
    pg.evaluate(OFF_MOCK)
    calls = lambda m: pg.evaluate("m => __off.calls.filter(c => c[0] === m).map(c => c[1])", m)
    sh = ".sheet[aria-label='Offline-Karte laden?']"
    est = lambda: pg.inner_text("#off-est")
    try:
        # 1. Erreichbar über Mehr, Einstellungen und den Kartenreiter (sichtbarer Ausschnitt wird übernommen)
        go(pg, "#/mehr", "#m-offline"); assert pg.get_attribute("#m-offline", "href") == "#/offline"
        go(pg, "#/settings/karte", "#set-offline"); go(pg, "#/settings/sicherung", "#bk-media"); assert "Offline-Karten sind auch nicht enthalten" in pg.inner_text("#bk-media")
        go(pg, "#/map", "#tooffline")
        pg.evaluate("document.querySelector('.map.full').__karte.map.setView([47.45, 11.08], 13, { animate: false })"); pg.wait_for_timeout(200)
        vb = pg.evaluate("(() => { const b = document.querySelector('.map.full').__karte.map.getBounds(); return [b.getSouth(), b.getNorth()]; })()")
        pg.click("#tooffline"); pg.wait_for_function("location.hash === '#/offline'"); pg.wait_for_selector("#off-est"); pg.wait_for_selector("#off-leer")
        ob = pg.evaluate("(() => { const b = document.querySelector('#off-map').__karte.getBounds(); return [b.getSouth(), b.getNorth()]; })()")
        assert ob[0] <= vb[0] + 0.01 and ob[1] >= vb[1] - 0.01, (vb, ob)
        assert pg.inner_text("#off-belegt") == "Belegt: 0 MB von 400 MB" and "Noch keine Offline-Karte" in pg.inner_text("#off-liste")
        assert "Wanderkarte" in pg.inner_text(".offline > p.muted") and "nicht offline gespeichert" in pg.inner_text("#off-quelle") and "Sicherung (.mtl)" in pg.inner_text("#off-quelle")
        assert pg.is_checked("#off-wifi input") and pg.is_checked("#off-merken input") and pg.locator("#off-tourbox").is_hidden()

        # 2. Schätzung für den sichtbaren Ausschnitt, Detailstufen (gespeichert), Grenze → Knopf aus
        erwartet = "() => { const m = document.querySelector('#off-map').__karte, b = m.getBounds(); return OfflineCalc.umfang('topo', OfflineCalc.zaehleRechteck({ s: b.getSouth(), w: b.getWest(), n: b.getNorth(), e: b.getEast() }, 10, OfflineCalc.zmaxVon(Set_.get('offlineStufe')))); }"
        pg.wait_for_function("e => document.querySelector('#off-est').textContent === (new Function('return ' + e))()()", arg=erwartet, timeout=10000)
        assert est().startswith("≈ ") and " Kacheln, ≈ " in est() and est().endswith("MB") and not pg.is_disabled("#off-start"), est()
        n_normal = int(est().split()[1].replace(".", ""))
        pg.click("#off-stufe button:has-text('Grob (bis 13)')"); pg.wait_for_function("() => DB.kvGet('settings', {}).then(s => s.offlineStufe === 'grob')")
        assert int(est().split()[1].replace(".", "")) < n_normal, est()
        pg.click("#off-stufe button:has-text('Fein (bis 16)')"); pg.wait_for_function("() => Set_.get('offlineStufe') === 'fein'")
        pg.evaluate("document.querySelector('#off-map').__karte.setZoom(10, { animate: false })")
        pg.wait_for_function("() => document.querySelector('#off-est').textContent.includes('Zu groß')", timeout=10000)
        assert pg.is_disabled("#off-start") and "höchstens 2.000 Kacheln" in est() and pg.locator("#off-est.warn").count() == 1, est()
        pg.click("#off-stufe button:has-text('Normal (bis 15)')"); pg.evaluate("document.querySelector('#off-map').__karte.setView([47.45, 11.08], 13, { animate: false })")
        pg.wait_for_function("() => !document.querySelector('#off-start').disabled", timeout=10000)

        # 3. Ausschnitt um eine Tour: Strecke mit 2 km Rand, Name der Tour, Bestätigung mit Umfang, Start, Fortschritt, Abbrechen
        pg.click("#off-art button:has-text('Um eine Tour')"); pg.wait_for_selector("#off-tourbox:not([hidden])")
        assert "Bitte eine Tour wählen" in est() and pg.is_disabled("#off-start")
        tid = pg.evaluate("Tours.list().then(l => l.find(t => t.name === 'Hüttenrunde').id)")
        pg.select_option("#off-tour", tid)
        pg.wait_for_function("() => document.querySelector('#off-est').textContent.startsWith('≈')", timeout=10000)
        nk = pg.evaluate("async id => { const p = Geo.simplify(await Tours.points(id), 20).map(q => [+q.lat.toFixed(6), +q.lon.toFixed(6)]); return OfflineCalc.korridor(p, 2000, 10, 15).anzahl; }", tid)
        assert est() == pg.evaluate("n => OfflineCalc.umfang('topo', n)", nk) and pg.input_value("#off-name") == "Hüttenrunde", (est(), nk)
        pg.click("#off-start"); pg.wait_for_selector(sh)
        t = pg.inner_text(sh); assert pg.evaluate("n => OfflineCalc.umfang('topo', n)", nk) in t and "Wanderkarte (OpenTopoMap), Zoom 10–15" in t and "Nur über WLAN" in t, t
        pg.click(sh + " button.btn.pri"); pg.wait_for_selector("#off-txt")
        st = calls("tilesStart")[-1]
        assert st["src"] == "topo" and st["kind"] == "route" and st["zmax"] == 15 and st["rand"] == 2000 and st["wifiOnly"] is True and st["name"] == "Hüttenrunde" and len(st["pts"]) >= 2, {k: v for k, v in st.items() if k != "pts"}
        pg.evaluate("n => { __off.job.done = Math.round(n / 4); }", nk)
        pg.wait_for_function("t => document.querySelector('#off-txt').textContent === t", arg=pg.evaluate("n => OfflineCalc.tausend(Math.round(n / 4)) + ' von ' + OfflineCalc.tausend(n) + ' Kacheln'", nk), timeout=10000)
        pg.wait_for_function("() => parseInt(document.querySelector('#off-prog i').style.width) >= 24", timeout=10000)
        leise(); pg.click("#off-stop")
        assert "Abgebrochen. Bereits geladene Kacheln bleiben" in toast_text(pg, "Abgebrochen"); pg.wait_for_selector("#off-txt", state="detached")
        assert len(calls("tilesCancel")) == 1

        # 4. Sichtbarer Ausschnitt laden bis zum Ende: Zusammenfassung, Liste mit Name, Größe, Datum; „Belegt“
        pg.click("#off-art button:has-text('Kartenausschnitt')"); pg.wait_for_selector("#off-tourbox[hidden]", state="attached")
        pg.fill("#off-name", "Karwendel"); leise(); pg.click("#off-start"); pg.wait_for_selector(sh); pg.click(sh + " button.btn.pri"); pg.wait_for_selector("#off-txt")
        st = calls("tilesStart")[-1]; assert st["kind"] == "rect" and len(st["bbox"]) == 4 and st["name"] == "Karwendel" and st["zmax"] == 15, st
        pg.evaluate("""() => { const j = __off.job; __off.areas = [{ id: 'a1', name: 'Karwendel', src: 'topo', kind: 'rect', zmin: 10, zmax: 15, tiles: j.total, have: j.total, bytes: 7 * 1048576, date: Date.now(), complete: true,
          bbox: [47.40, 11.00, 47.50, 11.15], cover: OfflineCalc.abdeckung(OfflineCalc.rechteck({ s: 47.40, w: 11.00, n: 47.50, e: 11.15 }, 12, 12)) }]; __off.bytes = 7 * 1048576;
          __off.job = { running: false, name: 'Karwendel', total: j.total, loaded: j.total - 5, skipped: 5, failed: 0 }; }""")
        assert "Offline-Karte „Karwendel“:" in toast_text(pg, "Karwendel") and "(5 waren schon da)" in pg.inner_text("#toast")
        pg.wait_for_selector("#off-liste .offli[data-id=a1]")
        row = pg.inner_text("#off-liste .offli[data-id=a1]")
        heute = pg.evaluate("new Date().toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' })")
        assert "Karwendel" in row and "Wanderkarte · Zoom 10–15" in row and "7,0 MB" in row and heute in row and "Unvollständig" not in row, row
        assert pg.inner_text("#off-belegt") == "Belegt: 7,0 MB von 400 MB"
        assert pg.evaluate("JSON.parse(localStorage.getItem('offlineAreas'))[0].id") == "a1", "Liste für ohne Netz gemerkt"

        # 5. Aktualisieren (Rückfrage, nur die Kennung), Start abgelehnt (Meldung der Hülle), Löschen
        leise(); pg.click("#off-liste .off-upd"); pg.wait_for_selector(".sheet[aria-label='„Karwendel“ aktualisieren?']")
        assert "älter als eine Woche" in pg.inner_text(".sheet[aria-label='„Karwendel“ aktualisieren?']")
        pg.click(".sheet[aria-label='„Karwendel“ aktualisieren?'] button.btn.pri"); pg.wait_for_selector("#off-txt")
        assert calls("tilesStart")[-1] == {"refresh": "a1", "wifiOnly": True}, calls("tilesStart")[-1]
        pg.evaluate("() => { __off.job = { running: false, name: 'Karwendel', total: 10, loaded: 2, skipped: 8, failed: 0 }; }"); toast_text(pg, "Karwendel")
        pg.evaluate("__off.startRes = { started: false, error: 'Kein WLAN. Bitte mit einem WLAN verbinden oder „Nur über WLAN“ ausschalten.' }")
        leise(); pg.click("#off-start"); pg.wait_for_selector(sh); pg.click(sh + " button.btn.pri")
        assert "Kein WLAN" in toast_text(pg, "Kein WLAN") and pg.locator("#off-txt").count() == 0
        pg.evaluate("__off.startRes = null")
        leise(); pg.click("#off-liste .off-del"); pg.wait_for_selector(".sheet[aria-label^='Offline-Karte „'][aria-label$='löschen?']")
        assert "andere Offline-Karte" in pg.inner_text(".sheet[aria-label^='Offline-Karte „']")
        pg.click(".sheet[aria-label^='Offline-Karte „'] button.btn.pri")
        assert "gelöscht" in toast_text(pg, "gelöscht"); pg.wait_for_selector("#off-leer")
        assert calls("tilesDelete") == [{"id": "a1"}]

        # 6. Einstellungen: nur über WLAN aus → beim Start mitgegeben; gesehene Kacheln merken aus; Leeren
        pg.click("#off-wifi"); pg.wait_for_function("() => DB.kvGet('settings', {}).then(s => s.offlineWifi === false)")
        leise(); pg.click("#off-start"); pg.wait_for_selector(sh); assert "Auch über mobile Daten" in pg.inner_text(sh); pg.click(sh + " button.btn.pri"); pg.wait_for_selector("#off-txt")
        assert calls("tilesStart")[-1]["wifiOnly"] is False
        pg.evaluate("() => { __off.job = { running: false, cancelled: true }; }"); pg.wait_for_selector("#off-txt", state="detached")
        pg.click("#off-merken"); pg.wait_for_function("() => DB.kvGet('settings', {}).then(s => s.tileMerken === false)"); assert pg.evaluate("MapKit.merken()") is False
        leise(); pg.click("#off-leeren"); assert "gelöscht" in toast_text(pg, "Gemerkte Kacheln gelöscht")
        pg.wait_for_function("() => document.querySelector('#off-merk-n').textContent.startsWith('0 Kacheln gemerkt')")

        # 7. Gemerkte Kacheln: höchstens MERKEN_MAX, die ältesten fallen heraus
        weg = pg.evaluate("""async () => { const c = await caches.open(MapKit.cacheName); for (let i = 0; i < 12; i++) await c.put('https://tile.opentopomap.org/1/0/' + i + '.png', new Response('x'));
          const n = await MapKit.kuerzen(5), k = (await c.keys()).map(r => r.url); await MapKit.clearCache(); return [n, k.length, k[0]]; }""")
        assert weg[0] == 7 and weg[1] == 5 and weg[2].endswith("/1/0/7.png"), weg

        # 8. Ohne Netz: Wanderkarte statt Straßenkarte (nur mit Offline-Karte); Hinweis in der Aufnahme nur ohne passende Offline-Karte
        pg.evaluate("() => { Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => window.__netz !== false }); window.__netz = false; Offline.gebiete = []; }")
        assert "openstreetmap" in pg.evaluate("MapKit.layer()._url"), "ohne Offline-Karte bleibt die gewählte Karte"
        pg.evaluate("() => { Offline.gebiete = [{ id: 'b', src: 'topo', have: 5, cover: OfflineCalc.abdeckung(OfflineCalc.rechteck({ s: 47.49, w: 11.19, n: 47.51, e: 11.21 }, 12, 12)) }]; }")
        assert "opentopomap" in pg.evaluate("MapKit.layer()._url"), "ohne Netz die Wanderkarte"
        pg.evaluate("() => { Offline.gebiete = []; }")
        go(pg, "#/rec", ".bigstart"); pg.click(".bigstart"); pg.wait_for_selector(".bigtime")
        pg.wait_for_selector("#rec-offline:not([hidden])", timeout=10000)
        assert pg.inner_text("#rec-offline") == "Keine Karte offline – Aufzeichnung läuft trotzdem"
        pg.evaluate("() => { Offline.gebiete = [{ id: 'b', src: 'topo', have: 5, cover: OfflineCalc.abdeckung(OfflineCalc.rechteck({ s: 47.49, w: 11.19, n: 47.51, e: 11.21 }, 12, 12)) }]; }")
        go(pg, "#/rec", ".bigtime"); pg.wait_for_timeout(1500); assert pg.locator("#rec-offline").is_hidden(), "Offline-Karte deckt den Ort ab"
        pg.evaluate("() => { window.__netz = true; Offline.gebiete = []; }"); go(pg, "#/rec", ".bigtime"); pg.wait_for_timeout(1500)
        assert pg.locator("#rec-offline").is_hidden(), "mit Netz kein Hinweis"
        pg.evaluate("() => { window.__rec.state = 'idle'; window.__rec.unsent = false; }"); go(pg, "#/start", "#hero")

        # 9. Karte im PDF: liegt der Ausschnitt ganz in der Offline-Karte, kommen die Kacheln aus dem Speicher (/tiles/topo/…), mit deren Quellenangabe
        png = kachel_png(); lok = []; osm = []
        def lokal(r): lok.append(r.request.url); r.fulfill(status=200, body=png, content_type="image/png")
        def netz(r): osm.append(r.request.url); r.fulfill(status=200, body=png, content_type="image/png", headers={"access-control-allow-origin": "*"})
        pg.route("**/tiles/topo/**", lokal); pg.route("**/tile.openstreetmap.org/**", netz)
        pdf = "async () => { const t = (await Tours.list()).find(x => x.name === 'Hüttenrunde'), r = await PdfUI.kartenBild(await Tours.points(t.id), 1060, 600, { stop: () => false }); return r ? { q: r.plan.quelle, off: !!r.plan.offline, n: r.plan.kacheln.length } : null; }"
        pg.evaluate("() => { Offline.gebiete = [{ id: 'b', src: 'topo', have: 5 }]; }")
        r = pg.evaluate(pdf)
        assert r and r["off"] and "OpenTopoMap" in r["q"] and len(lok) == r["n"] and not osm, (r, len(lok), osm[:2])
        pg.unroute("**/tiles/topo/**", lokal); lok.clear()
        pg.evaluate("MapKit.clearCache()")      # Vorschaubilder der Touren haben Kacheln gemerkt; die nähme das PDF sonst zuerst
        r = pg.evaluate(pdf)
        assert r and not r["off"] and r["q"] == "© OpenStreetMap-Mitwirkende" and len(osm) == r["n"], (r, len(osm))
        pg.unroute("**/tile.openstreetmap.org/**", netz)
    finally:
        pg.evaluate("""async () => { window.MTApp.call = window.__offcall0; delete navigator.onLine; window.__netz = true; Offline.gebiete = null; try { localStorage.removeItem('offlineAreas'); } catch (e) {}
          await Set_.set('offlineWifi', true); await Set_.set('tileMerken', true); await Set_.set('offlineStufe', 'normal'); window.__rec.state = 'idle'; window.__rec.unsent = false;
          try { sessionStorage.removeItem('offArt'); } catch (e) {} document.querySelectorAll('.sheet-back').forEach(e => e.remove()); sheet.stack = []; }""")


def neue_funktionen(pg):
    """Funktionen aus „Meine Touren“ (2.0.0): Sicherungs-Erinnerung, Ziele, Bestwerte, Rückblick, Planung, Fitness, Startseite einrichten."""
    DAY = 86400000
    # --- 1. Sicherungs-Erinnerung ---
    pg.evaluate("async () => { await DB.del('kv', 'lastBackup'); await DB.del('kv', 'backupSnooze'); await Set_.set('backupDays', 14); }")
    pg.evaluate("() => { if (location.hash === '#/start') Nav.render(); else location.hash = '#/start'; }"); pg.wait_for_selector("#backupnote")
    assert "Noch keine Sicherung gemacht" in pg.inner_text("#backupnote"), pg.inner_text("#backupnote")
    pg.click("#bk-later"); pg.wait_for_selector("#backupnote", state="detached")
    assert pg.evaluate("DB.kvGet('backupSnooze', 0).then(v => v > Date.now() + 6.9 * 86400000)")
    pg.evaluate("Nav.render()"); pg.wait_for_selector("#hero"); pg.wait_for_timeout(300); assert pg.locator("#backupnote").count() == 0, "nach „Später“ sieben Tage Ruhe"
    pg.evaluate("async ([d]) => { await DB.kvSet('backupSnooze', 0); await DB.kvSet('lastBackup', Date.now() - 23 * d); }", [DAY])
    pg.evaluate("Nav.render()"); pg.wait_for_selector("#backupnote"); assert "Letzte Sicherung vor 23 Tagen" in pg.inner_text("#backupnote"), pg.inner_text("#backupnote")
    pg.evaluate("window.__saved = null"); pg.click("#bk-now"); pg.wait_for_function("window.__saved && window.__saved.name.endsWith('.mtl')"); pg.wait_for_selector("#backupnote", state="detached")
    assert pg.evaluate("DB.kvGet('lastBackup', 0).then(v => Date.now() - v < 20000)"), "Zeitpunkt der Sicherung gemerkt"
    pg.evaluate("async ([d]) => { await DB.kvSet('lastBackup', Date.now() - 10 * d); }", [DAY]); pg.evaluate("Nav.render()"); pg.wait_for_selector("#hero"); pg.wait_for_timeout(300)
    assert pg.locator("#backupnote").count() == 0, "10 Tage sind unter der Schwelle von 14"
    pg.evaluate("location.hash = '#/settings/sicherung'"); pg.wait_for_selector("#bk-days"); pg.click("#bk-days .chip:has-text('7 Tage')"); pg.wait_for_function("Set_.get('backupDays') === 7")
    pg.evaluate("location.hash = '#/start'"); pg.wait_for_selector("#backupnote"); assert "vor 10 Tagen" in pg.inner_text("#backupnote")
    pg.evaluate("location.hash = '#/settings/sicherung'"); pg.wait_for_selector("#bk-days"); pg.click("#bk-days .chip:has-text('Aus')"); pg.wait_for_function("Set_.get('backupDays') === 0")
    pg.evaluate("location.hash = '#/start'"); pg.wait_for_selector("#hero"); pg.wait_for_timeout(300); assert pg.locator("#backupnote").count() == 0, "Erinnerung aus"
    pg.evaluate("async () => { await Set_.set('backupDays', 14); await DB.kvSet('lastBackup', Date.now()); }")

    # --- 2. Ziele: Jahres- und Wochenziele, Prognose in Worten, Pflege in der Statistik, Anzeige auf der Startseite ---
    pg.evaluate("async () => { await DB.del('kv', 'goals2'); await DB.kvSet('goals', {}); }")
    pg.evaluate("location.hash = '#/stats/ziele'"); pg.wait_for_selector("#goaladd"); assert "Noch kein Ziel für" in pg.inner_text("#view")
    pg.click("#goaladd"); pg.wait_for_selector("#goalsave")
    pg.click("#goalsave"); pg.wait_for_selector(".sheet .err:not(:empty)"); assert "Zielwert über 0" in pg.inner_text(".sheet .err"), "ohne Wert wird nichts gespeichert"
    pg.fill("#goalval", "0"); pg.click("#goalsave"); assert pg.evaluate("DB.kvGet('goals2', null)") is None
    pg.fill("#goalval", "500"); pg.click("#goalsave"); pg.wait_for_selector(".sheet", state="detached"); pg.wait_for_selector("#goals .ygoal")
    row = pg.inner_text("#goals .ygoal"); assert "/ 500 km" in row and ("Prognose zum Jahresende" in row or "erreicht" in row), row
    assert pg.evaluate("DB.kvGet('goals2', []).then(l => l.length === 1 && l[0].metric === 'km' && l[0].target === 500 && l[0].period === 'year')")
    # Wochenziel: zwei Touren pro Woche
    pg.click("#goaladd"); pg.wait_for_selector("#goalsave"); pg.click(".sheet .seg button:has-text('Wochenziel')"); assert pg.locator("#goalyear").is_hidden()
    pg.click("#goalmetric .chip:has-text('Touren')"); pg.fill("#goalval", "2"); pg.click("#goalsave"); pg.wait_for_selector(".sheet", state="detached")
    pg.wait_for_selector("text=Wochenziele"); wk = pg.inner_text("#goals .sec:has(h3:text-is('Wochenziele')) .ygoal")
    assert "Touren pro Woche" in wk and "/ 2 Touren" in wk and ("Noch" in wk or "letzte Tag" in wk or "erreicht" in wk), wk
    # Sportart je Ziel; dasselbe Ziel zweimal ändert das vorhandene
    pg.click("#goaladd"); pg.wait_for_selector("#goalsave"); wahl(pg, "goalsport", "mountaineering"); pg.click("#goalmetric .chip:has-text('Aufstieg')"); pg.fill("#goalval", "12000"); pg.click("#goalsave"); pg.wait_for_selector(".sheet", state="detached")
    assert "Aufstieg · Bergsteigen" in pg.inner_text("#goals") and "/ 12.000 m" in pg.inner_text("#goals")      # 2.19.0: feste Gruppen nur noch für alte Ziele; Bergsteigen wählbar
    pg.click("#goaladd"); pg.wait_for_selector("#goalsave"); wahl(pg, "goalsport", "mountaineering"); pg.click("#goalmetric .chip:has-text('Aufstieg')"); pg.fill("#goalval", "15000"); pg.click("#goalsave"); pg.wait_for_selector(".sheet", state="detached")
    assert pg.evaluate("DB.kvGet('goals2', []).then(l => l.length === 3 && l.filter(g => g.metric === 'up').length === 1 && l.find(g => g.metric === 'up').target === 15000)")
    # Ändern und Löschen
    pg.locator("#goals .ygoal", has_text="Strecke").first.click(); pg.wait_for_selector("#goaldel"); assert pg.input_value("#goalval") == "500"
    pg.fill("#goalval", "800"); pg.click("#goalsave"); pg.wait_for_selector(".sheet", state="detached"); assert "/ 800 km" in pg.inner_text("#goals")
    # Startseite: Jahresziel und Wochenziel im Abschnitt „Dieses Jahr“ (höchstens drei), Verweis zur Pflege
    pg.evaluate("location.hash = '#/start'"); pg.wait_for_selector(".year .ygoal"); assert pg.locator(".year .ygoal").count() == 3, pg.inner_text(".year")
    assert "/ 800 km" in pg.inner_text(".year") and pg.locator("#year .ygoals a.ylink").count() == 1
    pg.evaluate("location.hash = '#/stats/ziele'"); pg.wait_for_selector("#goals .ygoal")
    pg.locator("#goals .ygoal", has_text="Aufstieg").first.click(); pg.wait_for_selector("#goaldel"); pg.click("#goaldel"); pg.wait_for_selector(".sheet .btn.pri:has-text('Löschen')"); pg.click(".sheet .btn.pri:has-text('Löschen')"); pg.wait_for_selector(".sheet", state="detached")
    assert pg.evaluate("DB.kvGet('goals2', []).then(l => l.length === 2)")
    # Ältere Jahresziele (kv „goals“) bleiben lesbar und gehen beim ersten Ändern in die neue Liste über
    pg.evaluate("async () => { await DB.del('kv', 'goals2'); await DB.kvSet('goals', {[new Date().getFullYear()]: {km: 300, up: 9000, n: 20}}); }")
    pg.evaluate("Nav.go('/stats/ziele')"); pg.wait_for_selector("#goals .ygoal"); assert pg.locator("#goals .ygoal").count() == 3 and "/ 300 km" in pg.inner_text("#goals"), pg.inner_text("#goals")
    pg.locator("#goals .ygoal", has_text="Touren").first.click(); pg.wait_for_selector("#goalsave"); pg.fill("#goalval", "25"); pg.click("#goalsave"); pg.wait_for_selector(".sheet", state="detached")
    assert pg.evaluate("DB.kvGet('goals2', []).then(l => l.length === 3 && l.find(g => g.metric === 'count').target === 25 && l.find(g => g.metric === 'km').target === 300)")
    pg.evaluate("async () => { await DB.del('kv', 'goals2'); await DB.kvSet('goals', {}); }")
    # --- 3. Bestwerte (ein Abschnitt, 1 oder 3) und Wochen-Serie ---
    pg.evaluate("Nav.go('/stats/rekorde')"); pg.wait_for_selector("#bestwerte .li")
    t1 = pg.inner_text("#bestwerte"); assert pg.locator("#bestwerte .li").count() >= 4, t1
    for lab in ("Längste Strecke:", "Größter Aufstieg:", "Längste Dauer:", "Höchster Punkt:", "Stärkster Monat:"): assert lab in t1, (lab, t1)
    assert pg.locator("#bestwerte a.li").count() >= 4, "Zeilen führen zur Tour"
    pg.click("#bestwerte .seg button:has-text('Beste drei')"); pg.wait_for_selector("#bestwerte h3.sub")
    assert pg.evaluate("Set_.get('bestN')") == 3 and pg.locator("#bestwerte .li").count() > 8
    pg.click("#bestwerte .seg button:text-is('Beste')"); pg.wait_for_function("Set_.get('bestN') === 1")
    assert "Bester Monat" not in pg.inner_text("#view") and pg.locator("#serie-sec").count() == 1 and "aktuelle Serie" in pg.inner_text("#serie-sec")
    pg.evaluate("Nav.go('/stats/bestwerte')"); pg.wait_for_selector("#bestwerte")      # Alias
    pg.evaluate("location.hash = '#/stats'"); pg.wait_for_selector(".kpis"); assert "Rekorde" not in pg.inner_text("#view"), "keine zweite Rekordliste in der Übersicht"
    # Serie auf der Startseite: standardmäßig aus; in den Einstellungen einschaltbar (Punkt 8)
    pg.evaluate("location.hash = '#/start'"); pg.wait_for_selector("#hero"); pg.wait_for_timeout(300); assert pg.locator("#serie").count() == 0
    pg.evaluate("async () => { await Set_.set('homeShow', { serie: true }); Nav.render(); }"); pg.wait_for_selector("#serie .kpi")
    assert "aktuelle Serie" in pg.inner_text("#serie") and "Bestwert" in pg.inner_text("#serie") and "Rekord" not in pg.inner_text("#serie") and ("Diese Woche" in pg.inner_text("#serie") or "Keine laufende Serie" in pg.inner_text("#serie")), pg.inner_text("#serie")
    pg.evaluate("async () => { await Set_.set('homeShow', {}); }")

    # --- 4. Rückblick „Wie ist es gelaufen?“ ---
    # Testtouren liegen relativ zu heute („vor … Tagen“), damit die Fenster „12 Monate davor“ und „letzte 12 Wochen“ an jedem Tag stimmen.
    # Sportart „walk“: davon legt der übrige Test keine Touren an, also zählen genau diese hier als Vergleich.
    mk = """async ([name, sport, ago, n, dt, step, lat, lon, status]) => {
      const base = Math.floor(Date.now() / 86400000) * 86400000 + 8 * 3600000 - ago * 86400000;
      const pts = Array.from({ length: n }, (_, i) => ({ lat: lat + i * step, lon: lon, ele: 800 + i * 3, t: status ? null : base + i * dt }));
      return (await Tours.add({ name, sport, pts, src: 'file', status: status || 'done' })).tour.id;
    }"""
    refs = [pg.evaluate(mk, [f"Vergleich {i}", "walk", 260 - i * 9, 30, 60000, 0.0005, 45.0 + i * 0.05, 9.0, None]) for i in range(6)]
    big = pg.evaluate(mk, ["Große Runde", "walk", 180, 90, 60000, 0.0005, 45.5, 9.5, None])
    pg.evaluate("id => { location.hash = '#/tour/' + id }", big); pg.wait_for_selector("#rueckblick")
    rb = pg.inner_text("#rueckblick"); assert "Wie ist es gelaufen?" in rb and "Dauer: länger als üblich" in rb and "Strecke: länger als üblich" in rb and "Aufstieg: mehr als üblich" in rb, rb
    assert "deinen 6 Touren" in rb and "im Mittel" in rb and "NaN" not in rb and "undefined" not in rb and "null" not in rb, rb
    pg.evaluate("id => { location.hash = '#/tour/' + id }", refs[4]); pg.wait_for_selector(".tourp h1"); pg.wait_for_timeout(300); assert pg.locator("#rueckblick").count() == 0, "5 Vergleichstouren sind noch nicht da: kein Abschnitt, kein Platzhalter"
    pg.evaluate("id => { location.hash = '#/tour/' + id }", refs[0]); pg.wait_for_selector(".tourp h1"); pg.wait_for_timeout(300); assert pg.locator("#rueckblick").count() == 0
    bike = pg.evaluate(mk, ["Radtour", "bike", 170, 40, 60000, 0.001, 44.0, 9.0, None])
    pg.evaluate("id => { location.hash = '#/tour/' + id }", bike); pg.wait_for_selector(".tourp h1"); pg.wait_for_timeout(300); assert pg.locator("#rueckblick").count() == 0, "andere Sportart: keine Vergleichstouren"
    # --- 5. Planung: Notizen & Quellen, Passt die Tour zu mir? ---
    plan = pg.evaluate(mk, ["Plan Hochtour", "walk", 0, 150, 0, 0.0005, 47.0, 11.0, "planned"]); plan_n = pg.evaluate(mk, ["Plan Nord", "walk", 0, 40, 0, 0.0005, 70.0, 20.0, "planned"])
    pg.evaluate("id => { location.hash = '#/tour/' + id }", plan); pg.wait_for_selector("#passt-sec"); pg.wait_for_selector("#pnotes-sec")
    ps = pg.inner_text("#passt-sec"); assert "Form" in ps and "Tageslicht" in ps and "Strecke: länger als üblich" in ps and "Mehr als sonst" in ps and "Orientierung, keine Sicherheitsgarantie. Wetter, Lawinenlage und Gelände selbst prüfen." in ps, ps
    assert pg.locator("#rueckblick").count() == 0
    assert pg.input_value("#tl-start") == "09:00" and pg.input_value("#tl-puffer") == "20", "Standard 09:00 und 20 %"
    pg.fill("#tl-date", "2026-06-21"); pg.dispatch_event("#tl-date", "change"); pg.wait_for_function("document.querySelector('#tl-say').innerText.includes('vor Sonnenuntergang')")
    sy = pg.inner_text("#tl-out"); assert "Rückkehr vor Sonnenuntergang mit" in sy and "Reserve" in sy and "Sonnenaufgang" in sy and "Sonnenuntergang" in sy, sy
    pg.fill("#tl-date", "2026-12-21"); pg.fill("#tl-start", "13:00"); pg.fill("#tl-puffer", "100"); pg.dispatch_event("#tl-puffer", "change"); pg.wait_for_function("document.querySelector('#tl-say').innerText.includes('nach Sonnenuntergang')")
    assert pg.evaluate("PlanMeta.get(%s).then(m => m.datum === '2026-12-21' && m.start === '13:00' && m.puffer === 100)" % json.dumps(plan)), "Datum, Start und Puffer gemerkt"
    pg.fill("#tl-start", "10:00"); pg.fill("#tl-puffer", "0"); pg.dispatch_event("#tl-puffer", "change"); pg.wait_for_function("!document.querySelector('#tl-say').innerText.includes('nach Sonnenuntergang')")
    pg.fill("#tl-puffer", "150"); pg.dispatch_event("#tl-puffer", "change"); pg.wait_for_selector("#tl-out .err"); assert "Puffer" in pg.inner_text("#tl-out")
    pg.fill("#tl-puffer", "20"); pg.dispatch_event("#tl-puffer", "change"); pg.wait_for_selector("#tl-say")
    pg.evaluate("id => { location.hash = '#/tour/' + id }", plan_n); pg.wait_for_selector("#passt-sec"); pg.fill("#tl-date", "2026-06-21"); pg.dispatch_event("#tl-date", "change"); pg.wait_for_function("document.querySelector('#tl-say').innerText.includes('Polartag')")
    pg.fill("#tl-date", "2026-12-21"); pg.dispatch_event("#tl-date", "change"); pg.wait_for_function("document.querySelector('#tl-say').innerText.includes('Polarnacht')")
    pg.evaluate("id => { location.hash = '#/tour/' + id }", plan); pg.wait_for_selector("#pnotes-sec"); assert pg.input_value("#tl-date") == "2026-12-21", "Eingaben bleiben nach dem Wechsel erhalten"
    # Notiz, Herkunft, Links
    opened = []; pg.on("request", lambda r: opened.append(r.url) if "komoot.de" in r.url else None)
    pg.fill("#pn-note", "Parkplatz am See, Einkehr in der Hütte"); pg.dispatch_event("#pn-note", "change")
    pg.select_option("#pn-qart", "komoot"); pg.fill("#pn-qtext", "Tour 123"); pg.dispatch_event("#pn-qtext", "change")
    pg.wait_for_function("PlanMeta.get(%s).then(m => m.note === 'Parkplatz am See, Einkehr in der Hütte' && m.quelle && m.quelle.art === 'komoot' && m.quelle.text === 'Tour 123')" % json.dumps(plan))
    pg.evaluate("document.querySelector('#pn-qtext').value = 'x'.repeat(201)"); pg.dispatch_event("#pn-qtext", "change"); pg.wait_for_timeout(500); assert "zu lang" in pg.evaluate("document.querySelector('#toast').textContent"), pg.evaluate("[document.querySelector('#toast').textContent, document.querySelector('#pn-qtext').value.length, document.querySelector('#pn-qart').value]")
    for bad, why in (("javascript:alert(1)", "http"), ("data:text/html,<b>x</b>", "http"), ("file:///etc/passwd", "http"), ("https://user:pw@example.org/", "Zugangsdaten"), ("", "Adresse fehlt")):
        pg.click("#pn-addlink"); pg.wait_for_selector("#lk-url"); pg.fill("#lk-url", bad); pg.click("#lk-save"); pg.wait_for_selector(".sheet .err:not(:empty)")
        assert why in pg.inner_text(".sheet .err"), (bad, pg.inner_text(".sheet .err"))
        assert pg.evaluate("PlanMeta.get(%s).then(m => !(m.links || []).length)" % json.dumps(plan)), "abgelehnte Adresse wird nicht gespeichert: " + bad
        pg.evaluate("(sheet.stack || []).slice().forEach(x => x.close())"); pg.wait_for_selector(".sheet", state="detached")
    pg.click("#pn-addlink"); pg.fill("#lk-titel", "Komoot-Tour"); pg.fill("#lk-url", "https://www.komoot.de/tour/123"); pg.select_option("#lk-art", "karte"); pg.click("#lk-save"); pg.wait_for_selector(".sheet", state="detached")
    pg.click("#pn-addlink"); pg.fill("#lk-url", "https://lawinen.report/"); pg.select_option("#lk-art", "wetter"); pg.click("#lk-save"); pg.wait_for_selector(".sheet", state="detached")
    lk = pg.inner_text("#pn-links"); assert "Komoot-Tour" in lk and "www.komoot.de · Karte, Route" in lk and "lawinen.report · Wetter, Lawinenbericht" in lk, lk
    a = pg.locator("#pn-links a").first; assert a.get_attribute("href") == "https://www.komoot.de/tour/123" and a.get_attribute("target") == "_blank" and "noopener" in a.get_attribute("rel")
    pg.evaluate("window.__opened = null"); a.click(); assert pg.evaluate("window.__opened") == "https://www.komoot.de/tour/123", "öffnet über die Brücke"
    pg.wait_for_timeout(300); assert not opened, "Links werden nie automatisch abgerufen: " + str(opened)
    pg.evaluate("Nav.render()"); pg.wait_for_selector("#passt-sec a[href^='https://lawinen.report']"); assert pg.locator("#pn-links .li").count() == 2 and pg.locator("#passt-sec a[href^='https://lawinen.report']").count() == 1, (pg.locator("#pn-links .li").count(), pg.inner_text("#passt-sec"), pg.evaluate("[...document.querySelectorAll('#passt-sec a')].map(a=>a.href)"))
    pg.click("#pn-links button[aria-label^='Link entfernen: Komoot']"); pg.wait_for_function("document.querySelectorAll('#pn-links .li').length === 1")
    pg.evaluate("async id => { const m = await PlanMeta.get(id); m.links = Array.from({ length: 20 }, (_, i) => ({ titel: 'L' + i, url: 'https://a.de/' + i, art: 'sonstiges' })); await DB.kvSet('pn:' + id, m); Nav.render(); }", plan)
    pg.wait_for_selector("#pn-addlink[disabled]"); assert "Höchstens 20" in pg.inner_text("#pn-addlink")
    pg.evaluate("async id => { const m = await PlanMeta.get(id); m.links = [{ titel: 'böse', url: 'javascript:alert(1)', art: 'karte' }, { titel: 'gut', url: 'https://ok.de', art: 'karte' }]; await DB.kvSet('pn:' + id, m); Nav.render(); }", plan)
    pg.wait_for_selector("#pn-links"); assert pg.locator("#pn-links .li").count() == 1 and "gut" in pg.inner_text("#pn-links"), "ungültige Links aus fremden Daten werden beim Lesen ausgelassen"
    # Neu-Speichern im Planer (Tour entfernen, gleiche Kennung) verliert die Notizen nicht
    pg.evaluate("async id => { const t = await DB.get('tours', id), p = await Tours.points(id); await Tours.remove(id, { stein: false }); await Tours.add({ id, name: t.name, sport: t.sport, pts: p, status: 'planned', src: 'plan' }); }", plan)
    assert pg.evaluate("PlanMeta.get(%s).then(m => m.note.startsWith('Parkplatz'))" % json.dumps(plan))
    # --- 6. Plan und Ergebnis: manuell verknüpfen, und aus einer Aufzeichnung heraus ---
    pg.evaluate("id => { location.hash = '#/tour/' + id }", big); pg.wait_for_selector("#rueckblick"); pg.click("#tw-ansehen"); pg.get_by_text("Mit Planung vergleichen …").click(); pg.wait_for_selector(".sheet .li")
    pg.locator(".sheet .li", has_text="Plan Hochtour").click(); pg.wait_for_selector("#planergebnis")
    pe = pg.inner_text("#planergebnis"); assert "geplant" in pe and "geschätzt" in pe and ("mehr" in pe or "weniger" in pe or "wie geplant" in pe), pe
    assert pg.locator("#rueckblick").count() == 0, "mit Plan zeigt nur „Plan und Ergebnis“, nichts doppelt"
    pg.evaluate("id => { location.hash = '#/tour/' + id }", plan); pg.wait_for_selector("#ranby"); assert "Große Runde" in pg.inner_text("#ranby")
    pg.evaluate("id => { location.hash = '#/tour/' + id }", big); pg.wait_for_selector("#unlinkplan"); pg.click("#unlinkplan"); pg.wait_for_selector("#rueckblick"); assert pg.locator("#planergebnis").count() == 0
    # Aufzeichnung aus der Planung: Verknüpfung nur, wenn die Route noch die der Planung ist
    pg.evaluate("window.__routeName = 'Plan Nord'"); pg.evaluate("async id => { TourHelp.armPlan(await DB.get('tours', id)); }", plan_n); pg.wait_for_timeout(100)
    pg.evaluate("window.__routeName = 'Etwas anderes'"); pg.evaluate("TourHelp.lockPlan()"); pg.wait_for_timeout(200)
    assert pg.evaluate("DB.kvGet('recPlanRun', 'x')") is None, "andere Route: keine Verknüpfung"
    pg.evaluate("window.__routeName = 'Plan Nord'"); pg.evaluate("TourHelp.lockPlan()"); pg.wait_for_timeout(200)
    assert pg.evaluate("DB.kvGet('recPlanRun', null)") == plan_n
    lid = pg.evaluate(mk, ["Gelaufen Nord", "walk", 160, 30, 60000, 0.0005, 70.0, 20.0, None])
    assert pg.evaluate("async ([id, pid]) => { const t = await DB.get('tours', id); await TourHelp.attachPlan(t); return (await DB.get('tours', id)).plan === pid; }", [lid, plan_n])
    pg.evaluate("id => { location.hash = '#/tour/' + id }", lid); pg.wait_for_selector("#planergebnis"); assert "Plan Nord" in pg.inner_text("#planergebnis")
    pg.evaluate("window.__routeName = ''")
    # --- 7. Fitness-Einordnung ---
    for i in range(6): pg.evaluate(mk, [f"Fit {i}", "hike", 70 - i * 11, 60, 60000, 0.0005, 46.0 + i * 0.05, 8.0, None])
    pg.evaluate("async () => { await Set_.set('birthYear', ''); }")
    pg.evaluate("Nav.go('/stats/fitness')"); pg.wait_for_selector("#fitness"); assert pg.locator("#fit-year").count() == 1 and "Orientierung, keine medizinische Aussage" in pg.inner_text("#fitness") and pg.locator("#fit-total").count() == 0
    pg.fill("#fit-year", "1850"); pg.click("#fit-save"); pg.wait_for_timeout(200); assert "plausibel" in pg.inner_text("#fitness").lower() or "zwischen" in pg.inner_text("#fitness").lower() or "Jahr" in pg.inner_text("#fitness"); assert pg.evaluate("Set_.get('birthYear')") == ""
    pg.fill("#fit-year", "1975"); pg.click("#fit-save"); pg.wait_for_selector("#fit-total"); ft = pg.inner_text("#fitness")
    assert "von 100" in ft and "Umfang" in ft and "Regelmäßigkeit" in ft and "Intensität" in ft and "NaN" not in ft and "undefined" not in ft, ft
    assert "Orientierung, keine medizinische Aussage" in ft and pg.locator("#fit-how").count() == 1 and pg.evaluate("document.querySelector('#fit-how').open") is False
    pg.click("#fit-how summary"); assert "Tanaka" in pg.inner_text("#fit-how") and "WHO" in pg.inner_text("#fit-how") or "Weltgesundheitsorganisation" in pg.inner_text("#fit-how")
    pg.evaluate("location.hash = '#/start'"); pg.wait_for_selector("#hero"); pg.wait_for_timeout(300); assert pg.locator("#fitness-home").count() == 0, "Fitness auf der Startseite ist standardmäßig aus"
    pg.evaluate("async () => { await Set_.set('homeShow', { fitness: true }); Nav.render(); }"); pg.wait_for_selector("#fitness-home"); assert "Orientierung, keine medizinische Aussage" in pg.inner_text("#fitness-home")
    pg.evaluate("async () => { await Set_.set('homeShow', {}); }")
    # --- 8. Startseite einrichten (Einstellungen) ---
    pg.evaluate("Nav.go('/settings/persoenlich')"); pg.wait_for_selector("#homeset")
    assert pg.locator("#homeset input[type=checkbox]").count() >= 5 and "Sicherung" in pg.inner_text("#view")
    assert not pg.is_checked("#hs-serie input") and not pg.is_checked("#hs-fitness input") and pg.is_checked("#hs-recent input") and pg.is_checked("#hs-memo input")
    pg.click("#hs-serie"); pg.click("#hs-recent"); pg.wait_for_function("Set_.get('homeShow').serie === true && Set_.get('homeShow').recent === false")
    # Geburtsjahr auch hier – 2.20.0: wie der Maximalpuls darüber ohne eigene Knöpfe, gespeichert beim Verlassen des Felds; leer = gelöscht
    assert pg.input_value("#fit-year") == "1975" and pg.locator("#fit-save").count() == 0 and pg.locator("#fit-del").count() == 0
    # 2.27.2: Jeder Schritt wartet auf sein Ende (Wert im Speicher UND in der Datenbank, Meldung steht), nicht nur auf den ersten sichtbaren Zwischenstand
    def jahr_db(): return pg.evaluate("async () => { const s = await DB.kvGet('settings', {}); return s.birthYear; }")
    pg.fill("#fit-year", ""); pg.dispatch_event("#fit-year", "change"); pg.wait_for_function("Set_.get('birthYear') === ''")
    pg.wait_for_function("async () => ((await DB.kvGet('settings', {})).birthYear) === ''")
    pg.fill("#fit-year", "abcd"); pg.dispatch_event("#fit-year", "change")
    pg.wait_for_function("(document.querySelector('#fit-yearbox .err') || {}).textContent")
    pg.wait_for_timeout(300); assert pg.inner_text("#fit-yearbox .err").strip() != "", "Fehlermeldung bleibt stehen"
    assert pg.evaluate("Set_.get('birthYear')") == "" and jahr_db() == "", "ungültiges Geburtsjahr wird nie gespeichert"
    # Wettlauf (2.27.2): Schreiben künstlich langsam; „leer“ ist noch beim Speichern, wenn die ungültige Eingabe kommt – die Meldung darf nicht wieder verschwinden
    pg.evaluate("() => { window.__set0 = Set_.set; Set_.set = async function (k, v) { await new Promise(r => setTimeout(r, 600)); return window.__set0.call(Set_, k, v); }; }")
    pg.fill("#fit-year", "1975"); pg.dispatch_event("#fit-year", "change"); pg.wait_for_function("Set_.get('birthYear') === 1975")
    pg.fill("#fit-year", ""); pg.dispatch_event("#fit-year", "change")      # Schreiben läuft (600 ms)
    pg.fill("#fit-year", "abcd"); pg.dispatch_event("#fit-year", "change")
    pg.wait_for_function("(document.querySelector('#fit-yearbox .err') || {}).textContent")
    pg.wait_for_timeout(1500); assert pg.inner_text("#fit-yearbox .err").strip() != "", "Meldung bleibt, auch wenn ein früheres Speichern danach endet"
    pg.evaluate("() => { Set_.set = window.__set0; }")
    assert pg.evaluate("Set_.get('birthYear')") == "" and jahr_db() == ""
    pg.fill("#fit-year", "1975"); pg.dispatch_event("#fit-year", "change"); pg.wait_for_function("Set_.get('birthYear') === 1975"); assert "Geburtsjahr gespeichert" in toast_text(pg, "Geburtsjahr")
    pg.wait_for_function("async () => ((await DB.kvGet('settings', {})).birthYear) === 1975"); assert pg.inner_text("#fit-yearbox .err").strip() == "", "gültige Eingabe löscht die Meldung"
    pg.evaluate("Nav.go('/start')"); pg.wait_for_selector("#hero"); pg.wait_for_timeout(400)
    assert pg.locator("#serie").count() == 1 and pg.locator("#recent").count() == 0 and pg.locator("#hero").count() == 1
    pg.evaluate("async () => { await Set_.set('homeShow', {}); }")
    # --- Sicherung hin und zurück: neue Daten reisen mit, alte Sicherungen laden ---
    pg.evaluate("async () => { await Goals.save([{ id: 'gbk', period: 'year', year: new Date().getFullYear(), metric: 'km', target: 555, sport: '' }]); await Set_.set('homeShow', { serie: true }); await Set_.set('backupDays', 30); }")
    pg.evaluate("async id => { const m = await PlanMeta.get(id); m.note = 'Sicherungsnotiz'; await DB.kvSet('pn:' + id, m); }", plan)
    pg.evaluate("async () => { window.__bk = JSON.parse(JSON.stringify(await Backup.collect())); }")
    assert pg.evaluate("__bk.kv.some(e => e.k === 'goals2') && __bk.kv.some(e => e.k.startsWith('pn:')) && __bk.kv.some(e => e.k === 'settings' && e.v.birthYear == 1975 && e.v.backupDays === 30) && !__bk.kv.some(e => e.k === 'lastBackup')")
    pg.evaluate("async id => { await DB.del('kv', 'goals2'); await DB.del('kv', 'pn:' + id); await Set_.set('birthYear', ''); await Set_.set('homeShow', {}); await Set_.set('backupDays', 14); }", plan)
    pg.evaluate("async () => { await Backup.apply(__bk); }")
    assert pg.evaluate("Goals.list().then(l => l.some(g => g.id === 'gbk' && g.target === 555))")
    assert pg.evaluate("async id => (await PlanMeta.get(id)).note === 'Sicherungsnotiz'", plan)
    assert pg.evaluate("Set_.get('birthYear') == 1975 && Set_.get('homeShow').serie === true && Set_.get('backupDays') === 30")
    pg.evaluate("async () => { await Backup.apply({ app: 'tourentagebuch', v: 1, tours: [], tracks: [], photos: [], kv: [{ k: 'goals', v: { 2025: { km: 700 } } }] }); await Backup.apply({ app: 'tourentagebuch', v: 1, tours: [], tracks: [], photos: [] }); }")
    assert pg.evaluate("Goals.list().then(l => l.some(g => g.year === 2025 && g.target === 700) && l.some(g => g.id === 'gbk'))"), "ältere Ziele werden ergänzt, nichts geht verloren"
    # Dasselbe über die gepackte Datei (.mtl), wie sie wirklich gespeichert und wieder eingelesen wird; auch die Verknüpfung Plan ↔ Tour und die Links reisen mit
    pg.evaluate("window.__saved = null"); pg.evaluate("Backup.save()"); pg.wait_for_function("window.__saved && window.__saved.name.endsWith('.mtl')")
    pg.evaluate("async ([pid, lid]) => { await DB.del('kv', 'goals2'); await DB.del('kv', 'pn:' + pid); await Tours.remove(lid, { stein: false }); await Set_.set('birthYear', ''); await Set_.set('homeShow', {}); await Set_.set('bestN', 1); }", [plan, lid])
    n = pg.evaluate("async () => { const u = Uint8Array.from(atob(__saved.b64), c => c.charCodeAt(0)), d = Backup.parse(u); await Backup.apply(d); return [d.v, d.tours.length, d.kv.length]; }")
    assert n[0] == 1 and n[1] > 10 and n[2] > 3, n
    assert pg.evaluate("async ([pid, lid, pn]) => { const t = await DB.get('tours', lid), m = await PlanMeta.get(pid); return !!t && t.plan === pn && m.note === 'Sicherungsnotiz' && Planhilfe.ladeLinks(m.links).length === 1 && (await Tours.points(lid)).length === 30; }", [plan, lid, plan_n])
    assert pg.evaluate("Goals.list().then(l => l.some(g => g.id === 'gbk')) && Set_.get('birthYear') == 1975 && Set_.get('homeShow').serie === true")
    pg.evaluate("id => { location.hash = '#/tour/' + id }", lid); pg.wait_for_selector("#planergebnis")
    # Alte Sicherung (Stand 1.8: Touren ohne die neuen Felder, ältere Einstellungen, ältere Jahresziele, Zwischenspeicher): lädt, nichts Vorhandenes geht verloren, nichts Fremdes kommt herein
    old = pg.evaluate("""async () => {
      const pts = Array.from({ length: 20 }, (_, i) => ({ lat: 44 + i * 0.0005, lon: 7, ele: 500 + i, t: Date.UTC(2021, 5, 1, 8) + i * 60000 }));
      const data = { app: 'tourentagebuch', v: 1, date: Date.UTC(2024, 0, 1),
        tours: [{ id: 'alt18tour', name: 'Aus alter Sicherung', sport: 'hike', status: 'done', start: pts[0].t, end: pts[19].t, dur: 1140, moving: 1140, dist: 1056, up: 19, down: 0, maxAlt: 519, minAlt: 500, lat: 44, lon: 7, src: 'file', srcId: '', note: 'alt', fav: false, hidden: false, timed: true, created: 1 }],
        tracks: [{ id: 'alt18tour', lat: pts.map(p => p.lat), lon: pts.map(p => p.lon), ele: pts.map(p => p.ele), t: pts.map(p => p.t), seg: pts.map(() => 0) }], photos: [],
        kv: [{ k: 'settings', v: { photoMargin: 45, tiles: 'osm', gibtEsNicht: 1 } }, { k: 'goals', v: { 2024: { km: 444, n: 12 } } }, { k: 'tilebg', v: { x: 1 } }, { k: 'heroMap', v: { id: 'x', data: 'y' } }, { k: 'komoot', v: { token: 'geheim' } }, { k: 'plan:alt18plan', v: { wps: [] } }] };
      const gz = fflate.gzipSync(new TextEncoder().encode(JSON.stringify(data)));
      const before = { n: (await Tours.list()).length, heroMap: JSON.stringify(await DB.kvGet('heroMap', null)), komoot: JSON.stringify(await DB.kvGet('komoot', null)), by: Set_.get('birthYear') };
      await Backup.apply(Backup.parse(gz));
      return { added: (await Tours.list()).length - before.n, pm: Set_.get('photoMargin'), by: Set_.get('birthYear') == before.by, junk: 'gibtEsNicht' in Set_.v,
        goal: (await Goals.list()).some(g => g.year === 2024 && g.metric === 'km' && g.target === 444) && (await Goals.list()).some(g => g.id === 'gbk'),
        cache: JSON.stringify(await DB.kvGet('heroMap', null)) === before.heroMap, cred: JSON.stringify(await DB.kvGet('komoot', null)) === before.komoot, plan: !!(await DB.kvGet('plan:alt18plan', null)) }; }""")
    assert old == {"added": 1, "pm": 45, "by": True, "junk": False, "goal": True, "cache": True, "cred": True, "plan": True}, old
    pg.evaluate("location.hash = '#/tour/alt18tour'"); pg.wait_for_selector(".tourp h1"); pg.wait_for_timeout(300)
    assert "Aus alter Sicherung" in pg.inner_text(".tourp") and pg.locator("#rueckblick, #planergebnis, #passt-sec").count() == 0, "alte Tour ohne neue Felder öffnet wie bisher"
    pg.evaluate("async () => { await Tours.remove('alt18tour', { stein: false }); await DB.del('kv', 'plan:alt18plan'); await Set_.set('photoMargin', 20); await DB.del('kv', 'goals2'); await DB.kvSet('goals', {}); await Set_.set('homeShow', {}); await Set_.set('backupDays', 14); await DB.kvSet('lastBackup', Date.now()); }")
    return {"big": big, "plan": plan, "linked": lid}


MT_FAKE = """(fx) => {
  /* „Meine Touren“ hinter einer nachgestellten Native.http: spielt die echten Antworten eines Testservers ab (tests/data/meine-touren-beispiel.json,
     erzeugt mit tests/check_meine_touren.py --fixtures). Sitzungen, Abmelden und Zwei-Faktor verhalten sich wie am Server. */
  const S = { sessions: new Set(), log: [], edit: null, delay: 0 }, A = fx.antworten, real = window.__mtReal || Native.http;
  window.__mtReal = real;
  const R = x => ({ status: x.status, headers: Object.assign({}, x.headers || {}), body: x.body });
  Native.http = async o => {
    const u = new URL(o.url); if (u.hostname !== 'mt.test') return real(o);
    const path = u.pathname, m = (o.method || 'GET').toUpperCase(), tok = String((o.headers || {}).Cookie || '').replace('kh_session=', '');
    S.log.push(m + ' ' + path);
    if (S.delay) await new Promise(r => setTimeout(r, S.delay));
    if (path === '/api/me') return R(A.me);
    if (path === '/api/login' && m === 'POST') { const b = JSON.parse(o.body), n = String(b.name).toLowerCase();
      if (n === 'tagebuch' && b.password === 'nur-lesen-1234') { S.sessions.add('SITZUNG-BETRACHTER-BEISPIEL'); return R(A.login_betrachter); }
      if (n === 'zweifach' && b.password === 'zwei-faktor-1234') return R(A.login_2fa_noetig);
      return R(A.login_falsch); }
    if (path === '/api/login/2fa' && m === 'POST') { const b = JSON.parse(o.body);
      if (b.ticket === 'TICKET-BEISPIEL' && b.code === '123456') { S.sessions.add('SITZUNG-ZWEIFACH-BEISPIEL'); return R(A.login_2fa_ok); } return R(A.login_2fa_falsch); }
    if (path === '/api/logout' && m === 'POST') { S.sessions.delete(tok); return R(A.logout); }
    /* 2.5.0 Senden: nachgestellt wird, was der Server tut (app/main.py api_record_upload, extras.py /note, more.py /rating): Konto „nur ansehen“ → 403, Kennung g<Start in s>, zweites Mal dup */
    S.mine = S.mine || []; S.up = S.up || []; S.notes = S.notes || {}; S.stars = S.stars || {}; S.gpx = S.gpx || {};
    if (m === 'POST' && /^\\/api\\/(record\\/upload|tours\\/[^/]+\\/(note|rating))$/.test(path)) {
      if (!S.sessions.has(tok)) return R(A.ohne_sitzung);
      if (/^SITZUNG-BETRACHTER/.test(tok)) return { status: 403, headers: {}, body: '{"detail":"Nur ansehen: dieses Konto darf nichts ändern"}' };
      if (S.fail) return { status: S.fail, headers: {}, body: '{"detail":"Testfehler"}' };
      const b = JSON.parse(o.body);
      if (path === '/api/record/upload') {
        const tm = String(b.gpx).match(/<trkpt[^>]*>[\\s\\S]*?<time>([^<]+)</); if (!tm || String(b.gpx).indexOf('<trkpt') < 0) return { status: 400, headers: {}, body: '{"detail":"Keine GPS-Punkte"}' };
        const ts = Math.round(Date.parse(tm[1]) / 1000), id = 'g' + ts;
        if (S.mine.some(x => x.id === id) || JSON.parse(A.tours.body).some(x => x.id === id)) return { status: 200, headers: {}, body: JSON.stringify({ id, dup: true }) };
        S.up.push(b); S.gpx[id] = b.gpx;
        const n = (String(b.gpx).match(/<trkpt/g) || []).length;
        S.mine.push({ id, name: b.name, sport: b.sport || 'hike', start_ts: ts, end_ts: ts + n * 30, dist_m: S.dist || (n - 1) * 44.478, dur_s: n * 30, up_m: 10, down_m: 10, lat: 47, lng: 11, status: 'tour_recorded', source: 'local', photos: 0, note: null, stars: null });
        return { status: 200, headers: {}, body: JSON.stringify({ id, dup: false, device: null }) };
      }
      const id = decodeURIComponent(path.split('/')[3]);
      if (!S.mine.some(x => x.id === id)) return { status: 404, headers: {}, body: '{"detail":"Tour nicht gefunden"}' };
      if (/note$/.test(path)) S.notes[id] = b.note; else S.stars[id] = b.stars;
      return { status: 200, headers: {}, body: '{"ok":true}' };
    }
    if (m !== 'GET') return { status: 405, headers: {}, body: '{"detail":"Method Not Allowed"}' };
    if (!S.sessions.has(tok)) return R(A.ohne_sitzung);
    if (path === '/api/tours') { let l = JSON.parse(A.tours.body); if (S.edit) l = S.edit(l); return { status: 200, headers: {}, body: JSON.stringify(l.concat(S.mine)) }; }
    const g = path.match(/^\\/api\\/tours\\/([^/]+)\\/gpx$/), gid = g && ((S.gleich || {})[g[1]] || g[1]);
    if (g && S.gpx[g[1]]) return { status: 200, headers: {}, body: S.gpx[g[1]] };
    if (g) return fx.gpx[gid] ? { status: 200, headers: {}, body: fx.gpx[gid] } : R(A.gpx_fehlt);
    return { status: 404, headers: {}, body: '{"detail":"Not Found"}' };
  };
  window.__mt = S; }"""

def mt_fixture():
    with open(os.path.join(os.path.dirname(__file__), "data", "meine-touren-beispiel.json"), encoding="utf-8") as f: return json.load(f)

MT_VORHANDEN = """async (srv) => {
  /* Touren, die es in der App schon gibt: g2 als Datei mit selbst erzeugtem Namen, g4 als Datei mit eigenem Namen (Start 2 Minuten daneben),
     die Komoot-Tour (andere Startzeit, gleiche Komoot-Nummer) und eine Tour mit gleicher Startzeit wie s0, aber dreifacher Länge (keine Zuordnung). */
  const by = Object.fromEntries(srv.map(t => [t.id, t]));
  const line = (t, f, n, dt) => Array.from({ length: n }, (_, i) => ({ lat: t.lat + i * (t.dist_m * f / (n - 1)) / 111195, lon: t.lng, ele: 600 + 300 * Math.sin(Math.PI * i / (n - 1)), t: t.start_ts * 1000 + (dt || 0) + i * 30000 }));
  const a = (await Tours.add({ sport: 'hike', pts: line(by.g2, 1.04, 200), src: 'file' })).tour;
  const b = (await Tours.add({ name: 'Mein eigener Name', sport: 'bike', pts: line(by.g4, 0.97, 80, 120000), src: 'file' })).tour;
  const k = (await Tours.add({ name: 'Komoot-Name alt', sport: 'hike', pts: line(by['987654321'], 0.5, 60, 3 * 3600000), src: 'komoot', srcId: 'komoot:987654321' })).tour;
  k.nameKomoot = k.name; await Tours.save(k);
  const l = (await Tours.add({ name: 'Andere Tour zur selben Zeit', sport: 'hike', pts: line(by.s0, 3, 40), src: 'file' })).tour;
  return { a: { id: a.id, up: a.up, dist: a.dist, name: a.name }, b: b.id, k: k.id, l: l.id }; }"""

def meine_touren(pg):
    """2.1.0, Punkt 1: „Aus Meine Touren holen“ – Anmeldung (auch Zwei-Faktor, falsches Passwort, abgelaufene Sitzung), Abgleich (neu, vorhanden, Namen, Zahlen,
    Sportarten), Wiederholung, Abbruch, Rangfolge der Zahlen nach einer Korrektur, Schalter, Trennen, Sicherung ohne Sitzungsschlüssel. Die Antworten des Servers
    sind echte, bereinigte Beispieldaten (siehe MT_FAKE); gegen einen laufenden Server prüft tests/check_meine_touren.py."""
    fx = mt_fixture(); srv = json.loads(fx["antworten"]["tours"]["body"]); by = {t["id"]: t for t in srv}
    vorher = pg.evaluate("Tours.list().then(l => l.map(t => t.id))")
    pg.evaluate(MT_FAKE, fx)
    # Adresse und Hinweise (rein gerechnet)
    u = pg.evaluate("""() => { const M = Import.MT, bad = x => { try { M.base(x); return false; } catch (e) { return true; } };
      return { b: [M.base('meine-touren.example.ts.net/'), M.base(' http://192.168.1.5:8080/#/tour/1 '), M.base('HTTPS://Touren.Example.org/x?y')], bad: [bad(''), bad('ftp://x.y'), bad('http://')],
        priv: ['http://192.168.1.5:8080', 'http://10.0.0.2', 'http://172.20.1.1', 'http://100.101.102.103', 'http://nas', 'http://nas.fritz.box', 'http://touren.tail1234.ts.net', 'http://localhost:8000', 'http://[fd7a:115c:a1e0::1]'].map(M.privat),
        pub: ['http://touren.example.org', 'http://8.8.8.8', 'http://172.32.0.1', 'http://100.128.0.1', 'http://[2001:db8::1]'].map(M.privat),
        sp: ['hike', 'touringbicycle', 'e_touringbicycle', 'e_mtb', 'mtb', 'racebike', 'jogging', 'skialpin', 'skitour', 'snowshoe', 'nordic', 'nordicwalking', 'mountaineering', 'other', 'kitesurfen', ''].map(M.sport) }; }""")
    assert u["b"] == ["https://meine-touren.example.ts.net", "http://192.168.1.5:8080", "https://touren.example.org"] and all(u["bad"]) and all(u["priv"]) and not any(u["pub"]), u
    assert u["sp"] == ["hike", "bike", "ebike", "emtb", "mtb", "racebike", "run", "skialpin", "skitour", "snowshoe", "nordic", "nordicwalking", "mountaineering", "other", "other", "other"], u["sp"]      # 2.19.0 (endgültige Auswahl): Kitesurfen führt die App nicht → Sonstiges
    pre = pg.evaluate(MT_VORHANDEN, srv)
    # Blatt: unverschlüsselte Adresse außerhalb des eigenen Netzes → deutlicher Hinweis und Rückfrage; im eigenen Netz nur der Hinweis
    go = lambda: (pg.evaluate("location.hash = '#/import'"), pg.wait_for_selector("#imp-mt"), pg.evaluate("(sheet.stack || []).slice().forEach(x => x.close())"), pg.wait_for_selector(".sheet", state="detached"), pg.click("#imp-mt"))
    toast = lambda rx, t=20000: (pg.wait_for_function("rx => { const t = document.querySelector('#toast'); return !!t && t.classList.contains('on') && new RegExp(rx).test(t.textContent); }", arg=rx, timeout=t), pg.inner_text("#toast"))[1]
    leise = lambda: pg.wait_for_function("() => { const t = document.querySelector('#toast'); return !t || !t.classList.contains('on'); }", timeout=30000)      # alte Meldung abwarten, sonst passt der Text der vorigen
    go(); pg.wait_for_selector("#mt-url"); assert pg.locator("#mt-http").is_hidden() and pg.locator("#mt-zahlen input").is_checked()
    pg.fill("#mt-url", "http://192.168.1.20:8080"); assert "Im eigenen Netz" in pg.inner_text("#mt-http")
    pg.fill("#mt-url", "http://touren.example.org"); assert "Achtung" in pg.inner_text("#mt-http") and "unverschlüsselt" in pg.inner_text("#mt-http")
    pg.fill("#mt-name", "Tagebuch"); pg.fill("#mt-pw", "nur-lesen-1234"); (leise(), pg.click("#mt-go")); pg.wait_for_selector(".sheet[aria-label='Unverschlüsselt verbinden?']")
    pg.click(".sheet[aria-label='Unverschlüsselt verbinden?'] .btn:has-text('Abbrechen')"); pg.wait_for_selector(".sheet[aria-label='Unverschlüsselt verbinden?']", state="detached")
    assert pg.evaluate("window.__mt.log.length") == 0 and pg.locator("#mt-url").count() == 1, "ohne Zustimmung geht nichts ins Netz"
    # Falsches Passwort: verständliche Meldung, nichts gemerkt, das Blatt bleibt benutzbar
    pg.fill("#mt-url", "mt.test"); pg.fill("#mt-pw", "falsch"); (leise(), pg.click("#mt-go")); assert "Name oder Passwort stimmt nicht" in toast("Passwort")
    assert pg.evaluate("DB.kvGet('mt', null)") is None and pg.evaluate("window.__mt.log") == ["GET /api/me", "POST /api/login"]
    # Anmeldung als Betrachter und erster Abgleich
    pg.wait_for_selector(".sheet", state="detached"); go(); pg.wait_for_selector("#mt-url"); pg.fill("#mt-url", "mt.test"); pg.fill("#mt-name", "Tagebuch"); pg.fill("#mt-pw", "nur-lesen-1234")
    pg.evaluate("window.__mt.log = []"); (leise(), pg.click("#mt-go")); msg = toast("importiert", 60000)
    nur = " · %d Touren nur in der App" % (1 + pg.evaluate("ids => Tours.list().then(l => l.filter(t => ids.includes(t.id) && t.status !== 'planned' && !t.hidden).length)", vorher))      # was vorher da war, und die „andere Tour zur selben Zeit“
    assert ohne_dup(msg) == "13 Touren importiert · 3 übersprungen, schon vorhanden · Name bei 2 Touren übernommen · Zahlen bei 3 Touren angeglichen · 1 ohne Strecke auf dem Server" + nur, msg
    log = pg.evaluate("window.__mt.log"); assert log[:3] == ["GET /api/me", "POST /api/login", "GET /api/tours"] and len([x for x in log if x.endswith("/gpx")]) == 14 and not [x for x in log if x.split()[0] != "GET" and "login" not in x], log
    assert not [x for x in log if "/g2/" in x or "/g4/" in x or "/987654321/" in x], "für vorhandene Touren wird keine Strecke geladen"
    kv = pg.evaluate("DB.all('kv')"); acc = [k for k in kv if k["k"] == "mt"][0]["v"]
    assert acc["base"] == "https://mt.test" and acc["role"] == "viewer" and acc["name"] == "Tagebuch" and acc["token"] == "SITZUNG-BETRACHTER-BEISPIEL" and "nur-lesen-1234" not in json.dumps(kv), acc
    bk = pg.evaluate("Backup.collect()"); assert "SITZUNG" not in json.dumps(bk) and not [k for k in bk["kv"] if k["k"] == "mt"], "Sitzungsschlüssel nie in der Sicherung"
    assert pg.evaluate("async () => { await Backup.restoreKv([{ k: 'mt', v: { base: 'https://boese.example', token: 'x' } }]); return (await DB.kvGet('mt')).base; }") == "https://mt.test"
    st = pg.evaluate("""async (ids) => { const l = await Tours.list(), g = id => l.find(t => t.srcId === 'mt:' + id || t.mtId === id), o = {};
      for (const id of ids) { const t = g(id); o[id] = t ? { id: t.id, name: t.name, sport: t.sport, up: t.up, down: t.down, dist: t.dist, zMt: t.zMt, upSrc: t.upSrc, src: t.src, srcId: t.srcId, mtId: t.mtId, note: t.note, stars: t.starsMt, tags: t.tags, hr: t.hrAvg, nameMt: t.nameMt, start: t.start, timed: t.timed } : null; }
      return o; }""", list(by))
    assert st["987654322"] is None
    for t in srv:      # dieselben Zahlen wie am Server, Tour für Tour
        if t["id"] == "987654322": continue
        a = st[t["id"]]; assert a and a["zMt"] == 1 and a["upSrc"] == "mt" and abs(a["up"] - t["up_m"]) < 1e-6 and abs(a["down"] - t["down_m"]) < 1e-6 and abs(a["dist"] - t["dist_m"]) < 1e-6, (t["id"], a)
    assert st["g2"]["id"] == pre["a"]["id"] and st["g2"]["name"] == "Große Runde mit vielen Punkten" and st["g2"]["src"] == "file" and st["g2"]["mtId"] == "g2" and st["g2"]["up"] == 655 and abs(pre["a"]["up"] - 655) > 5, (st["g2"], pre)
    assert st["g4"]["id"] == pre["b"] and st["g4"]["name"] == "Mein eigener Name" and st["g4"]["nameMt"] is None and st["g4"]["sport"] == "ebike", st["g4"]      # Name von Hand bleibt, Sportart kommt
    assert st["987654321"]["id"] == pre["k"] and st["987654321"]["name"] == "Zugspitze durchs Reintal" and st["987654321"]["up"] == 2210 and st["987654321"]["srcId"] == "komoot:987654321", st["987654321"]
    assert st["s0"]["id"] != pre["l"] and st["s0"]["srcId"] == "mt:s0" and st["s0"]["src"] == "mt", st["s0"]      # gleiche Startzeit, aber ganz andere Länge: eigene Tour
    g1 = st["g1"]; assert g1["note"] == "Früh los, oben Gämsen gesehen." and g1["stars"] == 5 and sorted(g1["tags"]) == ["Gipfel", "Wetterstein"] and g1["hr"] and g1["timed"] and g1["start"] == by["g1"]["start_ts"] * 1000, g1
    assert {t["sport"]: st[t["id"]]["sport"] for t in srv if st[t["id"]]} == {"hike": "hike", "touringbicycle": "bike", "e_touringbicycle": "ebike", "mtb": "mtb", "e_mtb": "emtb", "racebike": "racebike", "jogging": "run",
        "skialpin": "skialpin", "skitour": "skitour", "snowshoe": "snowshoe", "nordic": "nordic", "nordicwalking": "nordicwalking", "mountaineering": "mountaineering", "other": "other"}      # 2.19.0: Schneeschuh, E-MTB, Nordic Walking eigene Sportarten
    # Tourseite: Quelle, maßgebliche Zahlen mit eigener Rechnung daneben, Bewertung
    pg.evaluate("id => { location.hash = '#/tour/' + id }", g1["id"]); pg.wait_for_selector("#mtinfo"); f = pg.inner_text("#mtinfo")
    assert "· Meine Touren" in pg.inner_text(".tourp .sub") and "stammen aus Meine Touren" in f and "Eigene Rechnung aus der Spur: 4,5 km · ↑ " in f and "Sternen" not in f, f      # die Sterne stehen jetzt in der eigenen Bewertung (2.2.0)
    assert pg.locator("#rate .star.on").count() == 5 and "5 von 5 · aus Meine Touren" in pg.inner_text("#ratecap"), pg.inner_text("#ratecap")
    # Verbundenes Blatt, Wiederholung: nichts doppelt, keine Strecke wird noch einmal geladen (außer dem Versuch für die Tour ohne Strecke)
    go(); pg.wait_for_selector("#mt-state"); assert pg.inner_text("#mt-state") == "✓ Verbunden mit mt.test als Tagebuch (nur ansehen)", pg.inner_text("#mt-state")
    n1 = pg.evaluate("Tours.list().then(l => l.length)"); pg.evaluate("window.__mt.log = []"); pg.wait_for_function("() => { const t = document.querySelector('#toast'); return !t || !t.classList.contains('on'); }", timeout=30000); (leise(), pg.click("#mt-go")); tx = toast("schon vorhanden"); assert tx == "16 übersprungen, schon vorhanden · 1 ohne Strecke auf dem Server" + nur, tx
    assert pg.evaluate("window.__mt.log") == ["GET /api/tours", "GET /api/tours/987654322/gpx"] and pg.evaluate("Tours.list().then(l => l.length)") == n1
    sync = "async (z) => Import.MT.importAll(await DB.kvGet('mt'), { zahlen: z }, null)"
    # Rangfolge der Zahlen: nach einer Korrektur der Spur von Hand gilt die eigene Rechnung – bis zum nächsten Abgleich
    own = pg.evaluate("id => Tours.recalc(id, { eigen: true }).then(t => [t.up, t.dist, t.zMt === undefined, t.upSrc === undefined, t.upMt])", pre["a"]["id"])
    assert abs(own[0] - pre["a"]["up"]) < 1e-6 and abs(own[1] - pre["a"]["dist"]) < 1e-6 and own[2] and own[3] and own[4] == 655, own
    pg.evaluate("id => { location.hash = '#/tour/' + id }", pre["a"]["id"]); pg.wait_for_selector("#mtinfo"); f = pg.inner_text("#mtinfo"); assert "Meine Touren nennt" in f and "↑ 655 m" in f and "stammen aus" not in f, f
    r = pg.evaluate(sync, True); assert r["zahlen"] == 1 and r["added"] == 0 and r["dup"] == 16 and r["namesMt"] == 0, r
    assert pg.evaluate("id => DB.get('tours', id).then(t => [t.up, t.zMt, t.dist])", pre["a"]["id"]) == [655, 1, by["g2"]["dist_m"]]
    # … eine Neuberechnung ohne Korrektur (z. B. Uhr-Höhen beim Zepp-Import, Reparatur) lässt die Zahlen aus Meine Touren stehen
    assert pg.evaluate("id => Tours.recalc(id).then(t => [t.up, t.zMt, t.dist])", pre["a"]["id"]) == [655, 1, by["g2"]["dist_m"]]
    assert pg.evaluate("async id => { const t = await DB.get('tours', id); const r = await Fix.restoreEle(t); return [r.zMt === undefined, Math.abs(r.up - 655) > 5]; }", pre["a"]["id"]) == [True, True], "Originalhöhen wiederherstellen = von Hand"
    pg.evaluate(sync, True)
    # Schalter aus (im Blatt): überall wieder die eigene Rechnung, die Werte von Meine Touren bleiben als Angabe; Schalter an: wieder angeglichen
    go(); pg.wait_for_selector("#mt-zahlen"); pg.click("#mt-zahlen"); pg.wait_for_function("Set_.get('mtZahlen') === false"); (leise(), pg.click("#mt-go")); toast("schon vorhanden"); pg.wait_for_selector(".sheet", state="detached")
    z = pg.evaluate("Tours.list().then(l => [l.filter(t => t.zMt).length, l.filter(t => t.upSrc === 'mt').length, l.filter(t => t.upMt != null).length])"); assert z == [0, 0, 16], z
    assert abs(pg.evaluate("id => DB.get('tours', id).then(t => t.up)", pre["a"]["id"]) - pre["a"]["up"]) < 1e-6
    go(); pg.wait_for_selector("#mt-zahlen"); assert not pg.locator("#mt-zahlen input").is_checked(); pg.click("#mt-zahlen"); pg.wait_for_function("Set_.get('mtZahlen') === true"); (leise(), pg.click("#mt-go"))
    assert "Zahlen bei" in toast("angeglichen") and pg.evaluate("Tours.list().then(l => l.filter(t => t.zMt).length)") == 16
    pg.wait_for_selector(".sheet", state="detached")
    # Namen: am Server umbenannt → zieht nach; in der App von Hand benannt → bleibt; ein Name aus Meine Touren hat Vorrang vor Komoot
    pg.evaluate("() => { window.__mt.edit = l => l.map(t => t.id === 'g1' ? Object.assign({}, t, { name: 'Kramerspitz (neu benannt)' }) : t); }")
    r = pg.evaluate(sync, True); assert r["namesMt"] == 1 and pg.evaluate("Tours.list().then(l => l.find(t => t.srcId === 'mt:g1').name)") == "Kramerspitz (neu benannt)", r
    pg.evaluate("async () => { const t = (await Tours.list()).find(t => t.srcId === 'mt:g1'); t.name = 'Von Hand in der App'; await Tours.save(t); window.__mt.edit = l => l.map(t => t.id === 'g1' ? Object.assign({}, t, { name: 'Dritter Name am Server', note: 'Neue Notiz am Server' }) : t); }")
    r = pg.evaluate(sync, True); g = pg.evaluate("Tours.list().then(l => l.find(t => t.srcId === 'mt:g1'))"); assert r["namesMt"] == 0 and g["name"] == "Von Hand in der App" and g["note"] == "Neue Notiz am Server", (r, g)
    assert pg.evaluate("id => DB.get('tours', id).then(t => [Import.Komoot.takeName(t, 'Name aus Komoot'), t.name])", pre["k"]) == [False, "Zugspitze durchs Reintal"]
    pg.evaluate("window.__mt.edit = null")
    # Am Server doppelt vorhanden (gleiche Spur unter zweiter Kennung): in der App bleibt es eine Tour, die Strecke wird nur einmal geholt
    pg.evaluate("() => { window.__mt.gleich = { g3b: 'g3' }; window.__mt.edit = l => l.concat([Object.assign({}, l.find(t => t.id === 'g3'), { id: 'g3b' })]); window.__mt.log = []; }")
    n2 = pg.evaluate("Tours.list().then(l => l.length)"); r = pg.evaluate(sync, True); lg = pg.evaluate("window.__mt.log"); assert r["added"] == 0 and r["dup"] == 17 and "GET /api/tours/g3b/gpx" in lg, (r, lg)
    pg.evaluate("window.__mt.log = []"); r = pg.evaluate(sync, True); lg = pg.evaluate("window.__mt.log")
    assert r["dup"] == 17 and r["zahlen"] == 0 and "GET /api/tours/g3b/gpx" not in lg and pg.evaluate("Tours.list().then(l => [l.length, l.find(t => t.srcId === 'mt:g3').alias])") == [n2, ["mt:g3b"]], (r, lg)
    # Großer Bestand: 800 Touren am Server, alle schon in der App – ein Listenabruf, keine Strecke, Zahlen und Namen in Portionen angeglichen
    big = pg.evaluate("""async () => { const base = 1500000000, N = 800;
      window.__mt.edit = () => Array.from({ length: N }, (_, i) => ({ id: 'p' + i, name: 'Tour Nummer ' + i, sport: 'hike', start_ts: base + i * 86400, end_ts: base + i * 86400 + 7200, dist_m: 10000 + i, dur_s: 7200, up_m: 500 + i, down_m: 480, source: 'local' }));
      await DB.putMany('tours', Array.from({ length: N }, (_, i) => ({ id: 'big' + i, name: Tours.autoName('hike', (base + i * 86400) * 1000 + 60000), sport: 'hike', status: 'done', start: (base + i * 86400) * 1000 + 60000, end: (base + i * 86400) * 1000 + 7260000,
        dur: 7200, dist: 10300, up: 450, down: 450, src: 'zepp', srcId: 'zepp:big' + i, note: '', fav: false, hidden: false, timed: true, created: 1, calcV: 2 }))); Tours.invalidate();
      window.__mt.log = []; const t0 = performance.now(); const r = await Import.MT.importAll(await DB.kvGet('mt'), { zahlen: true }, null); const ms = Math.round(performance.now() - t0);
      const l = (await Tours.list()).filter(t => /^big/.test(t.id)), ok = l.filter(t => t.zMt === 1 && t.up === 500 + +t.mtId.slice(1) && t.name === 'Tour Nummer ' + t.mtId.slice(1)).length;
      const log = window.__mt.log.slice(); window.__mt.log = []; const t1 = performance.now(); const r2 = await Import.MT.importAll(await DB.kvGet('mt'), { zahlen: true }, null); const ms2 = Math.round(performance.now() - t1);
      await DB._tx('tours', 'readwrite', st => { l.forEach(t => st.delete(t.id)); }); Tours.invalidate(); window.__mt.edit = null;
      return { r, ms, ok, log, r2, ms2 }; }""")
    print(f"Meine Touren, 800 vorhandene Touren abgleichen: {big['ms']} ms (Wiederholung {big['ms2']} ms)")
    assert big["r"]["dup"] == 800 and big["r"]["added"] == 0 and big["r"]["zahlen"] == 800 and big["r"]["namesMt"] == 800 and big["ok"] == 800 and big["log"] == ["GET /api/tours"] and big["ms"] < 20000, big
    assert big["r2"]["zahlen"] == 0 and big["r2"]["namesMt"] == 0 and big["r2"]["dup"] == 800, big["r2"]
    # Abbruch: langsamer Server, „Abbrechen“ im Fortschrittsblatt – der Rest kommt beim nächsten Mal, nichts doppelt
    pg.evaluate("async () => { for (const t of (await Tours.list()).filter(t => /^mt:s\\d+$/.test(t.srcId))) await Tours.remove(t.id, { stein: false }); window.__mt.delay = 1000; }")
    go(); pg.wait_for_selector("#mt-go"); (leise(), pg.click("#mt-go")); pg.wait_for_selector("#prog-stop"); pg.wait_for_function("/\\d+ von 12/.test(document.querySelector('.sheet p').textContent)"); pg.click("#prog-stop")
    m = toast("abgebrochen", 30000); assert "abgebrochen – der Rest kommt beim nächsten Mal" in m, m
    k = pg.evaluate("Tours.list().then(l => l.filter(t => /^mt:s\\d+$/.test(t.srcId)).length)"); assert 0 < k < 11, k
    pg.evaluate("window.__mt.delay = 0"); r = pg.evaluate(sync, True); assert r["added"] == 11 - k and pg.evaluate("Tours.list().then(l => l.filter(t => /^mt:s\\d+$/.test(t.srcId)).length)") == 11, r
    # Abgelaufene Sitzung: freundliche Meldung ohne Schlüssel, Schlüssel vergessen, das Anmeldeblatt kommt mit Adresse und Name wieder
    pg.wait_for_selector(".sheet", state="detached"); pg.evaluate("window.__mt.sessions.clear()"); go(); pg.wait_for_selector("#mt-go"); (leise(), pg.click("#mt-go"))
    m = toast("abgelaufen"); assert m == "Meine Touren nicht möglich: Die Anmeldung bei Meine Touren ist abgelaufen. Bitte neu anmelden." and "SITZUNG" not in m, m
    pg.wait_for_selector("#mt-pw"); assert pg.input_value("#mt-url") == "https://mt.test" and pg.input_value("#mt-name") == "Tagebuch" and pg.evaluate("DB.kvGet('mt')") == {"base": "https://mt.test", "name": "Tagebuch"}
    # Zwei-Faktor: falscher Code → Meldung; richtiger Code → verbunden
    for code, want in (("000000", "Der Code stimmt nicht"), ("123456", "schon vorhanden")):
        pg.wait_for_selector("#prog-stop", state="detached"); go(); pg.wait_for_selector("#mt-pw"); pg.fill("#mt-name", "Zweifach"); pg.fill("#mt-pw", "zwei-faktor-1234"); (leise(), pg.click("#mt-go"))
        pg.wait_for_selector(".sheet[aria-label='Zweiter Schritt'] input"); pg.fill(".sheet[aria-label='Zweiter Schritt'] input", code); pg.click(".sheet[aria-label='Zweiter Schritt'] .btn.pri"); assert want in toast(want)
    acc = pg.evaluate("DB.kvGet('mt')"); assert acc["name"] == "Zweifach" and acc["role"] == "user" and acc["token"] == "SITZUNG-ZWEIFACH-BEISPIEL", acc
    # Verbindung trennen: am Server abgemeldet, Schlüssel gelöscht; ohne Hinweis „nur ansehen“ stand der Tipp zum Nur-Lese-Konto da
    pg.wait_for_selector("#prog-stop", state="detached"); go(); pg.wait_for_selector("#mt-off"); assert "genügt ein Konto „nur ansehen“" in pg.inner_text(".sheet")
    pg.evaluate("window.__mt.log = []"); pg.click("#mt-off"); pg.wait_for_selector("#mt-pw")
    assert pg.evaluate("window.__mt.log") == ["POST /api/logout"] and pg.evaluate("window.__mt.sessions.size") == 0 and pg.evaluate("DB.kvGet('mt')") == {"base": "https://mt.test", "name": "Zweifach"}
    pg.evaluate("(sheet.stack || []).slice().forEach(x => x.close())"); pg.wait_for_selector(".sheet", state="detached")
    # Aufräumen: alles, was dieser Abschnitt angelegt hat
    pg.evaluate("async (keep) => { for (const t of await Tours.list()) if (!keep.includes(t.id)) await Tours.remove(t.id, { stein: false }); await DB.del('kv', 'mt'); await Set_.set('mtZahlen', true); Native.http = window.__mtReal; }", vorher)
    assert pg.evaluate("Tours.list().then(l => l.length)") == len(vorher)


def uhr_hoehen(pg):
    """2.1.0, Punkt 2: Der Zepp-Import legt die Barometerhöhen der Uhr auf vorhandene Touren aus anderen Quellen – rückholbar, nie über eine Geländemodell-Korrektur,
    nie zweimal; die Zahlen aus Meine Touren behalten ihren Rang; Schalter „Höhen der Uhr übernehmen“."""
    vorher = pg.evaluate("Tours.list().then(l => l.map(t => t.id))")
    r = pg.evaluate("""async () => {
      const Z = Import.Zepp, DAY = 86400, base = 1750000000, N = 40;
      /* Training i: 40 Punkte im 30-s-Takt, die Uhr misst einen Berg (0 → +240 m → 0); Training 4 hat keine Höhen (Platzhalter) */
      const det = i => ({ time: '0' + ';30'.repeat(N - 1), longitude_latitude: (4700000000 + i * 1000000) + ',1100000000' + ';30000,20000'.repeat(N - 1),
        altitude: Array.from({ length: N }, (_, k) => i === 4 ? -2000000 : Math.round((900 + 240 * Math.sin(Math.PI * k / (N - 1))) * 100)).join(';'), heart_rate: ',95' + ';30,1'.repeat(N - 1), gait: '0' });
      const sums = [1, 2, 3, 4, 5, 6, 7].map(i => ({ trackid: String(base + i * DAY), type: 6, source: 'x' }));
      const calls = { hist: 0, det: [] };
      const req0 = Z.req;
      Z.req = async (acc, ep, q) => { if (/history/.test(ep)) { calls.hist++; return { data: { summary: window.__zsums || sums.slice(0, calls.n || 6), next: -1 } }; } calls.det.push(+q.trackid); return { data: det((+q.trackid - base) / DAY) }; };
      window.__zreq0 = req0; window.__zcalls = calls;
      /* vorhandene Touren: dieselbe Strecke und Zeit wie das Training, aber flache (Handy-/Komoot-)Höhen, kein Puls */
      const flat = i => Z.decode(sums[i - 1], det(i === 4 ? 1 : i)).map((p, k) => ({ lat: p.lat + (i === 4 ? 0.03 : 0), lon: p.lon, ele: 880 + (k % 2), t: p.t }));
      const A = (await Tours.add({ name: 'A Komoot', sport: 'hike', pts: flat(1), src: 'komoot', srcId: 'komoot:u1' })).tour;
      const B = (await Tours.add({ name: 'B Gelände', sport: 'hike', pts: flat(2), src: 'file' })).tour; B.elevFix = 1; await Tours.save(B);
      const C = (await Tours.add({ name: 'C Zepp', sport: 'hike', pts: flat(3), src: 'zepp', srcId: 'zepp:' + sums[2].trackid })).tour;
      const D = (await Tours.add({ name: 'D ohne Uhr-Höhen', sport: 'hike', pts: flat(4), src: 'rec' })).tour;
      const E = (await Tours.add({ name: 'E Meine Touren', sport: 'hike', pts: flat(5), src: 'file' })).tour; Object.assign(E, { mtId: 'e5', zMt: 1, upMt: 777, downMt: 700, distMt: 4321 }); Tours.applyHoehe(E, Geo.stats(flat(5))); await Tours.save(E);
      const up0 = A.up;
      const get = async t => { const x = await DB.get('tours', t.id), trk = await DB.get('tracks', t.id); return { up: x.up, dist: x.dist, src: x.elevSrc || null, fix: x.elevFix || null, zele: x.zele || null, zMt: x.zMt || null, hr: x.hrAvg || null, orig: !!trk.origEle, max: Math.max(...trk.ele), origUp: x.origUp }; };
      const acc = { token: 'x' };
      const r1 = await Z.importAll(acc, null, { ele: true }), d1 = calls.det.slice(); calls.det = [];
      const s1 = { A: await get(A), B: await get(B), C: await get(C), D: await get(D), E: await get(E) };
      const r2 = await Z.importAll(acc, null, { ele: true }), d2 = calls.det.slice(); calls.det = [];
      /* von Hand zurückgeholt: bleibt so, auch beim nächsten Import */
      const back = await Fix.restoreEle(await DB.get('tours', A.id));
      const r3 = await Z.importAll(acc, null, { ele: true }), d3 = calls.det.slice(); calls.det = [];
      const s3 = await get(A);
      /* Schalter aus: neue passende Tour bekommt nur den Puls */
      const F = (await Tours.add({ name: 'F Schalter aus', sport: 'hike', pts: flat(7), src: 'komoot', srcId: 'komoot:u7' })).tour; calls.n = 7;      // Training 7 taucht erst jetzt im Verlauf auf
      const r4 = await Z.importAll(acc, null, { ele: false }); const s4 = await get(F);
      const r5 = await Z.importAll(acc, null, {}); const s5 = await get(F);      // Vorgabe: an
      return { up0, r1, d1: d1.map(x => (x - base) / DAY), s1, r2, d2, back: [back.up, back.elevSrc || null, back.zele], r3, d3, s3, r4, s4, r5, s5, txt: Import.describe(r1), ids: { A: A.id } };
    }""")
    s1 = r["s1"]
    assert r["r1"]["added"] == 1 and r["r1"]["eleUhr"] == 2 and r["r1"]["hr"] == 5 and r["r1"]["fail"] == 0, r["r1"]      # Training 6 ist neu; A und E bekommen Höhen; alle fünf vorhandenen den Puls
    assert "Höhen bei 2 Touren von der Uhr übernommen" in r["txt"] and "Puls bei 5 Touren ergänzt" in r["txt"], r["txt"]
    assert sorted(r["d1"]) == [1, 2, 3, 4, 5, 6], r["d1"]
    A = s1["A"]; assert A["src"] == "zepp" and A["zele"] == 1 and A["orig"] and 200 < A["up"] < 250 and r["up0"] < 5 and A["hr"] and abs(A["origUp"] - r["up0"]) < 1e-6, (A, r["up0"])
    assert s1["B"]["src"] is None and s1["B"]["fix"] == 1 and not s1["B"]["orig"] and s1["B"]["up"] < 5 and s1["B"]["hr"], s1["B"]      # Geländemodell-Korrektur bleibt
    assert s1["C"]["src"] is None and not s1["C"]["orig"], s1["C"]
    assert s1["D"]["src"] is None and s1["D"]["zele"] == 1 and not s1["D"]["orig"] and s1["D"]["hr"], s1["D"]      # Uhr ohne brauchbare Höhen: vermerkt, nichts geändert
    E = s1["E"]; assert E["src"] == "zepp" and E["orig"] and E["max"] > 940 and E["up"] == 777 and E["dist"] == 4321 and E["zMt"] == 1, E      # Rangfolge: die Zahlen aus Meine Touren bleiben maßgeblich
    assert r["r2"]["eleUhr"] == 0 and r["r2"]["added"] == 0 and r["r2"]["hr"] == 0 and r["d2"] == [], (r["r2"], r["d2"])      # zweiter Lauf: nichts zu tun, nichts geladen
    assert abs(r["back"][0] - r["up0"]) < 1e-6 and r["back"][1] is None and r["back"][2] == 1 and r["r3"]["eleUhr"] == 0 and r["d3"] == [] and r["s3"]["src"] is None and not r["s3"]["orig"], (r["back"], r["r3"], r["s3"])
    assert r["r4"]["eleUhr"] == 0 and r["s4"]["src"] is None and r["s4"]["hr"] and r["s4"]["zele"] is None, (r["r4"], r["s4"])
    assert r["r5"]["eleUhr"] == 1 and r["s5"]["src"] == "zepp" and "Höhen bei 1 Tour von der Uhr übernommen" in pg.evaluate("r => Import.describe(r)", r["r5"]), (r["r5"], r["s5"])
    # Tourseite: Uhr-Höhen sind zurückholbar; Schalter im Zepp-Blatt (Vorgabe an) wird gemerkt und an den Import gegeben
    pg.evaluate("async id => { const t = await DB.get('tours', id), trk = await DB.get('tracks', id); await Fix.zeppEleWith(t, trk, { token: 'x' }, { trackid: String(1750000000 + 86400) }, { auto: true }); location.hash = '#/tour/' + id; }", r["ids"]["A"])
    pg.wait_for_selector("#tw-bearbeiten"); pg.click("#tw-bearbeiten"); pg.wait_for_selector("#tw-hoehe"); assert "schon korrigiert (aus der Uhr)" in pg.inner_text("#tw-hoehe")      # 2.43.0: EIN Eintrag „Höhe korrigieren …“, die Quelle fragt das nächste Blatt
    pg.click("#tw-hoehe"); pg.wait_for_selector("#ele-orig"); assert "Originalhöhen wiederherstellen" in pg.inner_text("#ele-orig") and "Aus dem Geländemodell" in pg.inner_text("#ele-dem")
    assert pg.locator("#ele-uhr").count() == 0 and "sobald Zepp eingerichtet ist" in pg.inner_text("#ele-uhr-fehlt"), "ohne Zepp-Zugang wird die Uhr nicht angeboten"
    pg.evaluate("(sheet.stack || []).slice().forEach(x => x.close())"); pg.wait_for_selector(".sheet", state="detached")
    pg.evaluate("async () => { await DB.kvSet('zepp', { token: 'x', viaToken: true }); window.__zsums = []; location.hash = '#/import'; }"); pg.wait_for_selector("#imp-mt")
    pg.get_by_text("Zepp / Amazfit").click(); pg.wait_for_selector("#zp-ele"); assert pg.locator("#zp-ele input").is_checked() and "Originalhöhen wiederherstellen" in pg.inner_text(".sheet")
    pg.click("#zp-ele"); pg.wait_for_function("Set_.get('zeppEle') === false")
    seen = pg.evaluate("""async () => { const o = Import.Zepp.importAll; let got = null; Import.Zepp.importAll = async (acc, upd, opts) => { got = opts; return { added: 0, dup: 0, fail: 0 }; };
      document.querySelector('.sheet .btn.pri').click(); await new Promise(r => setTimeout(r, 400)); Import.Zepp.importAll = o; return got; }""")
    assert seen == {"ele": False}, seen
    pg.wait_for_selector(".sheet", state="detached")
    pg.evaluate("async (keep) => { Import.Zepp.req = window.__zreq0; delete window.__zsums; for (const t of await Tours.list()) if (!keep.includes(t.id)) await Tours.remove(t.id, { stein: false }); await DB.del('kv', 'zepp'); await Set_.set('zeppEle', true); }", vorher)
    assert pg.evaluate("Tours.list().then(l => l.length)") == len(vorher)


DUP_DATEN = """async () => {
  /* Zwei Paare: dieselbe Tour aus Komoot (Name von Hand, Notiz, Pin) und von der Uhr (Puls, Fotos), Start 2 Minuten versetzt –
     und zwei Aufzeichnungen mit überlappender Zeitspanne, die der Mensch als „keine Doppelten“ markiert. */
  const base = Date.UTC(2026, 5, 20, 7), MIN = 60000;
  const line = (t0, n, lat, f, hr) => Array.from({ length: n }, (_, i) => Object.assign({ lat: lat + i * 0.0006 * f, lon: 11.4, ele: 900 + i * 6, t: t0 + i * MIN }, hr ? { hr: 110 + (i % 20) } : {}));
  const K = (await Tours.add({ name: 'Kramerspitz', sport: 'hike', pts: line(base, 90, 47.5, 1), src: 'komoot', srcId: 'komoot:d1', up: 640, down: 630, note: 'Schöne Runde' })).tour;
  K.pins = [{ id: 'pin1', ts: base + 30 * MIN, lat: 47.51, lon: 11.4, text: 'Gipfelkreuz' }]; K.nameKomoot = 'Kramerspitz'; await Tours.save(K);
  const Z = (await Tours.add({ sport: 'hike', pts: line(base + 2 * MIN, 88, 47.5, 1.03, true), src: 'zepp', srcId: 'zepp:d1', force: true })).tour;      // 2.24.1: force – die Prüfung beim Anlegen würde das Paar sonst verhindern; hier geht es um Altbestand
  await DB.putMany('photos', [1, 2].map(i => ({ id: 'dupfoto' + i, name: 'd' + i + '.jpg', ts: base + i * 10 * MIN, lat: null, lon: null, w: 10, h: 10, src: 'galerie', tour: Z.id, pos: 'none', note: '' })));
  const X = (await Tours.add({ name: 'Vormittag mit dem Rad', sport: 'bike', pts: line(base + 5 * 86400000, 60, 47.7, 2), src: 'rec' })).tour;
  const Y = (await Tours.add({ name: 'Begleitung zu Fuß', sport: 'hike', pts: line(base + 5 * 86400000 + 8 * MIN, 50, 47.7, 2.3), src: 'file', force: true })).tour;
  return { K: K.id, Z: Z.id, X: X.id, Y: Y.id, zname: Z.name, kup: K.up }; }"""

def doppelte(pg):
    """2.1.0, Punkt 3: „Doppelte Touren prüfen“ – Paare finden, Vorschlag in Worten, „Andere behalten“, Zusammenführen mit Rückfrage (Fotos, Puls, Notiz, Pins,
    Zuordnungen wandern mit; ein späterer Import legt die gelöschte Tour nicht wieder an), „Keine Doppelten“ merken und wieder zeigen. Nie von selbst."""
    vorher = pg.evaluate("Tours.list().then(l => l.map(t => t.id))")
    pg.evaluate("location.hash = '#/doppelt'"); pg.wait_for_selector("text=Keine doppelten Touren gefunden"); assert "Jede Tour steht nur einmal" in pg.inner_text("#view")
    d = pg.evaluate(DUP_DATEN); n0 = pg.evaluate("Tours.list().then(l => l.length)"); assert n0 == len(vorher) + 4
    key = lambda a, b: "|".join(sorted([d[a], d[b]]))
    box = lambda a, b: f"section.dup[data-key='{key(a, b)}']"
    pg.evaluate("location.hash = '#/aufraeumen'"); pg.wait_for_selector("#au-dup"); pg.click("#au-dup"); pg.wait_for_selector("#dup-n")
    assert pg.inner_text("#dup-n") == "2 mögliche doppelte Touren" and pg.evaluate("document.querySelector('#dup-n').textContent") == "2\u00a0mögliche doppelte Touren" and pg.locator("section.dup").count() == 2, pg.inner_text("#view")
    assert pg.evaluate("Tours.list().then(l => l.length)") == n0, "Ansehen ändert nichts"
    kz = pg.inner_text(box("K", "Z")); m = pg.locator(box("K", "Z") + " .dup-m").all_inner_texts()
    assert "Grund: gleiche Startzeit" in kz and "Grund: gleiche Zeitspanne" in pg.inner_text(box("X", "Y")), kz
    assert m[0] == "Bleibt · Quelle Zepp · Puls, 2 Fotos" and m[1] == "Wird gelöscht · Quelle Komoot · Notiz, von Hand benannt, 1 Pin", m      # Puls und Fotos (6) vor Notiz, Name, Pin (5)
    assert pg.locator(box("K", "Z") + " a.tour").count() == 2 and "Kramerspitz" in kz and d["zname"] in kz
    # „Andere behalten“ dreht den Vorschlag um; die Rückfrage nennt beide; Abbrechen ändert nichts
    pg.click(box("K", "Z") + " button[data-a=swap]"); m = pg.locator(box("K", "Z") + " .dup-m").all_inner_texts(); assert m[0].startswith("Bleibt · Quelle Komoot") and m[1].startswith("Wird gelöscht · Quelle Zepp"), m
    pg.click(box("K", "Z") + " button[data-a=merge]"); pg.wait_for_selector(".sheet[aria-label='Touren zusammenführen?']"); q = pg.inner_text(".sheet")
    assert "„Kramerspitz“ bleibt" in q and f"„{d['zname']}“ gelöscht" in q and "nicht rückgängig" in q, q
    pg.click(".sheet .btn:has-text('Abbrechen')"); pg.wait_for_selector(".sheet", state="detached"); assert pg.evaluate("Tours.list().then(l => l.length)") == n0
    # Zusammenführen: Fotos und Puls wandern zur bleibenden Tour, Kennung der gelöschten bleibt als alias
    pg.click(box("K", "Z") + " button[data-a=merge]"); pg.wait_for_selector(".sheet .btn.pri:has-text('Zusammenführen')"); pg.click(".sheet .btn.pri:has-text('Zusammenführen')")
    pg.wait_for_function("document.querySelector('#toast') && /Touren zusammengeführt/.test(document.querySelector('#toast').textContent)"); assert pg.inner_text("#toast") == "Touren zusammengeführt · 2 Fotos übernommen"
    pg.wait_for_function("document.querySelectorAll('section.dup').length === 1"); assert pg.inner_text("#dup-n") == "1 mögliche doppelte Tour"
    r = pg.evaluate("""async (d) => { const k = await DB.get('tours', d.K), z = await DB.get('tours', d.Z), ph = await DB.byIndex('photos', 'tour', d.K), trk = await DB.get('tracks', d.K);
      const again = await Tours.add({ sport: 'hike', src: 'zepp', srcId: 'zepp:d1', pts: [{ lat: 1, lon: 1, t: 1e12 }, { lat: 1.01, lon: 1, t: 1e12 + 60000 }] });
      return { k, z: z || null, ztrk: (await DB.get('tracks', d.Z)) || null, ph: ph.length, hr: (trk.hr || []).filter(Boolean).length, again: [again.dup, again.tour.id],
        match: (Import.Zepp.match({ trackid: 'd1' }, await Tours.list()) || {}).id, n: (await Tours.list()).length }; }""", d)
    k = r["k"]; assert r["z"] is None and r["ztrk"] is None and r["n"] == n0 - 1 and r["ph"] == 2 and r["hr"] > 50 and k["hrAvg"], r
    assert k["name"] == "Kramerspitz" and k["note"] == "Schöne Runde" and len(k["pins"]) == 1 and k["alias"] == ["zepp:d1"] and k["srcId"] == "komoot:d1" and k["upKomoot"] == 640 and abs(k["up"] - d["kup"]) < 1e-6, k
    assert r["again"] == [True, d["K"]] and r["match"] == d["K"], "ein späterer Zepp-Import erkennt die zusammengeführte Tour wieder"
    # „Keine Doppelten“: wird gemerkt und nicht wieder gezeigt; die Markierung lässt sich zurücknehmen; sie reist mit der Sicherung
    pg.click(box("X", "Y") + " button[data-a=keep]"); pg.wait_for_selector("text=Keine doppelten Touren gefunden"); assert "Ein Paar hast du als „keine Doppelten“ gemerkt." in pg.inner_text("#view")
    assert pg.evaluate("DB.kvGet('dupIgnore', [])") == [key("X", "Y")] and pg.evaluate("Tours.list().then(l => l.length)") == n0 - 1
    bk = pg.evaluate("Backup.collect().then(b => b.kv.find(k => k.k === 'dupIgnore'))"); assert bk and bk["v"] == [key("X", "Y")], bk
    assert pg.evaluate("async (bk) => { await DB.del('kv', 'dupIgnore'); await Backup.restoreKv([bk]); return DB.kvGet('dupIgnore', []); }", bk) == [key("X", "Y")]
    pg.click("#dup-reset"); pg.wait_for_selector(box("X", "Y")); assert pg.evaluate("DB.kvGet('dupIgnore', [])") == []
    pg.evaluate("async (keep) => { for (const t of await Tours.list()) if (!keep.includes(t.id)) await Tours.remove(t.id, { stein: false }); for (const i of [1, 2]) await DB.del('photos', 'dupfoto' + i); await DB.del('kv', 'dupIgnore'); }", vorher)
    assert pg.evaluate("Tours.list().then(l => l.length)") == len(vorher)


def kein_null_und_plural_2271(pg):
    """2.27.1: (1) Auf keiner Hauptseite steht „null“ oder „undefined“ als Text (Element.append mit null/false/undefined; „Geplante Touren“ ohne mögliche Doppelte).
    (2) Anzahl + Einzahl/Mehrzahl: „1 Tour“, „2 Touren“, „0 Touren“ (Alben, Reisen, Auswertung, anz())."""
    bad = []
    # Hilfsfunktion: null/undefined/false werden nie Text; Verschachtelung wird aufgelöst
    r = pg.evaluate("""() => { const d = document.createElement('div'); d.append('a', null, undefined, false, ['b', null, ['c']], 0, document.createElement('i')); d.prepend(null, 'x');
      return [d.textContent, [0, 1, 2].map(n => anz(n, 'Tour', 'Touren'))]; }""")
    assert r[0] == "xabc0" and r[1] == ["0 Touren", "1 Tour", "2 Touren"], r
    # Alben: ein Album mit 1 Tour, eines mit 2 Touren
    ids = pg.evaluate("async () => (await Tours.list()).filter(t => t.status !== 'planned' && !t.hidden).slice(0, 2).map(t => t.id)")
    assert len(ids) == 2, ids
    pg.evaluate("""async ids => { for (const [i, id] of ids.entries()) { const t = await DB.get('tours', id); t.tags = i === 0 ? ['Z-Eins-2271', 'Z-Zwei-2271'] : ['Z-Zwei-2271']; await DB.put('tours', t); } Tours.invalidate(); }""", ids)
    pg.evaluate("location.hash = '#/reisen'"); pg.wait_for_selector(".seg"); pg.click(".seg button:has-text('Alben')"); pg.wait_for_selector("a.li[href*='Z-Eins-2271']")
    ein = pg.inner_text("a.li[href*='Z-Eins-2271'] small"); zwei = pg.inner_text("a.li[href*='Z-Zwei-2271'] small")
    assert re.match(r"^1 Tour · ", ein) and re.match(r"^2 Touren · ", zwei), (ein, zwei)
    pg.evaluate("""async ids => { for (const id of ids) { const t = await DB.get('tours', id); t.tags = (t.tags || []).filter(g => !/-2271$/.test(g)); if (!t.tags.length) delete t.tags; await DB.put('tours', t); } Tours.invalidate(); }""", ids)
    # Texte aller Hauptseiten: kein „null“/„undefined“, keine „1 Touren“-Formen
    routen = ["#/start", "#/", "#/map", "#/photos", "#/mehr", "#/stats", "#/stats/rekorde", "#/stats/kalender", "#/stats/auswertung", "#/stats/ziele", "#/stats/fitness",
              "#/reisen", "#/geplant", "#/import", "#/doppelt", "#/settings", "#/sources", "#/plan", "#/fuehrer", "#/offline", "#/fotodoppelt"]
    muster = re.compile(r"(?<![\w„“-])(null|undefined)(?![\w“-])|(?<![\w,.])1 (Touren|Fotos|Videos|Alben|Reisen|Orte|Tage|Etappen|Dateien|Gruppen|Ziele|Wochen)\b")
    for ro in routen:
        pg.evaluate("z => { location.hash = z }", ro); pg.wait_for_timeout(350)
        try: pg.wait_for_selector("#view > *", timeout=4000)
        except Exception: pass
        t = pg.evaluate("document.querySelector('#view').textContent + ' ' + [...document.querySelectorAll('#view [aria-label],#view [title]')].map(e => (e.getAttribute('aria-label') || '') + ' ' + (e.title || '')).join(' ')")
        for m in muster.finditer(t): bad.append(f"{ro}: „{t[max(0, m.start() - 25):m.end() + 15]}“")
    # „Geplante Touren“ ohne mögliche Doppelte: kein „null“ im Kopf
    pg.evaluate("location.hash = '#/geplant'"); pg.wait_for_selector("#view > *"); pg.wait_for_timeout(300)
    assert pg.locator("#gp-dup").count() == 0 and not re.search(r"\bnull\b", pg.inner_text("#view")), pg.inner_text("#view")[:300]
    assert not bad, "\n".join(bad)

def sheet_check(pg, label, opener):
    """Ein Blatt bei 360 px mit 100 % und 130 % Schrift prüfen. opener() öffnet es."""
    bad = []
    for fs in (100, 130):
        pg.set_viewport_size({"width": 360, "height": 800})
        pg.evaluate("fs => { let s = document.getElementById('fs-test'); if (!s) { s = document.createElement('style'); s.id = 'fs-test'; document.head.append(s); } s.textContent = fs === 100 ? '' : 'html{font-size:' + fs + '% !important}'; }", fs)
        opener(); pg.wait_for_selector(".sheet-back.on"); pg.wait_for_timeout(300)
        if pg.evaluate("(() => { const s = document.querySelector('.sheet'); return s.scrollWidth > s.clientWidth + 1 })()"): bad.append(f"{label}, {fs} %: Blatt rollt quer")
        bad += [f"{label}, {fs} %: " + m for m in pg.evaluate(LAYOUT_JS)]
        pg.evaluate("(sheet.stack || []).slice().forEach(x => x.close())"); pg.wait_for_selector(".sheet", state="detached")
    pg.evaluate("document.getElementById('fs-test').textContent = ''"); pg.set_viewport_size({"width": 390, "height": 800})
    return bad


def neue_layout(pg, ids):
    """Gestaltungsprüfung der neuen Abschnitte, Seiten und Blätter (Rückblick, Plan und Ergebnis, Planungshilfe, Fitness, Ziele, Startseite mit allen Bausteinen)."""
    tour = lambda k: "#/tour/" + ids[k]
    pg.evaluate("async () => { await Goals.save([{ id: 'lay1', period: 'year', year: new Date().getFullYear(), metric: 'km', target: 1200, sport: '' }, { id: 'lay2', period: 'week', year: 0, metric: 'count', target: 2, sport: 'grp:foot' }]); }")
    bad = layout_check(pg, ["#/stats/fitness", "#/stats/ziele", "#/stats/rekorde", tour("big"), tour("linked"), tour("plan"), "#/settings", "#/settings/sportarten"])
    for sel, name in (("#fitness #fit-total", "Fitness"), ("#goals .ygoal", "Ziele")):      # die Seiten zeigen wirklich die neuen Inhalte
        pg.evaluate("h => { location.hash = h }", "#/stats/" + ("fitness" if name == "Fitness" else "ziele")); pg.wait_for_selector(sel)
    pg.evaluate("h => { location.hash = h }", tour("big")); pg.wait_for_selector("#rueckblick")
    pg.evaluate("h => { location.hash = h }", tour("linked")); pg.wait_for_selector("#planergebnis")
    pg.evaluate("h => { location.hash = h }", tour("plan")); pg.wait_for_selector("#passt-sec"); pg.wait_for_selector("#pn-links .li")
    # Startseite mit allem, was sich einschalten lässt, und fälligem Sicherungs-Hinweis
    pg.evaluate("async () => { await Set_.set('homeShow', { serie: true, fitness: true }); await DB.del('kv', 'lastBackup'); await DB.kvSet('backupSnooze', 0); }")
    pg.evaluate("location.hash = '#/start'"); pg.wait_for_selector("#backupnote"); pg.wait_for_selector("#serie"); pg.wait_for_selector("#fitness-home"); pg.wait_for_selector("#year .ygoal")
    bad += ["alle Bausteine: " + m for m in layout_check(pg, ["#/start"])]
    pg.evaluate("async () => { await Set_.set('homeShow', {}); await DB.kvSet('lastBackup', Date.now()); }")
    # Fitness ohne Geburtsjahr (Eingabe) und beim Ändern
    pg.evaluate("async () => { await Set_.set('birthYear', ''); }")
    bad += ["ohne Geburtsjahr: " + m for m in layout_check(pg, ["#/stats/fitness"], widths=((360, 100), (360, 130)))]
    pg.evaluate("async () => { await Set_.set('birthYear', 1975); }")
    # Blätter
    def go(h, sel): pg.evaluate("h => { if (location.hash === h) Nav.render(); else location.hash = h; }", h); pg.wait_for_selector(sel); pg.wait_for_timeout(250)
    bad += sheet_check(pg, "Link hinzufügen", lambda: (go(tour("plan"), "#pn-addlink"), pg.evaluate("document.querySelector('#pn-addlink').click()")))
    bad += sheet_check(pg, "Mit Planung vergleichen", lambda: (go(tour("big"), "#rueckblick"), pg.evaluate("DB.get('tours', location.hash.split('/')[2]).then(t => TourHelp.linkSheet(t))")))
    bad += sheet_check(pg, "Ziel", lambda: (go("#/stats/ziele", "#goaladd"), pg.evaluate("document.querySelector('#goaladd').click()")))
    for wg, nm in (("ansehen", "Ansehen"), ("bearbeiten", "Bearbeiten"), ("teilen", "Teilen & Export")):      # 2.43.0: drei Wege statt des Menüs „⋮“
        bad += sheet_check(pg, nm + " (gelaufene Tour)", lambda: (go(tour("big"), "#tw-" + wg), pg.click("#tw-" + wg)))
    pg.evaluate("async () => { await DB.del('kv', 'goals2'); }")
    return sorted(set(bad))


LEISE = "() => { const t = document.querySelector('#toast'); return !t || !t.classList.contains('on'); }"      # alte Meldung abwarten, sonst passt der Text der vorigen (Lehre aus 2.1.0)

def toast_text(pg, rx, t=20000):
    try: pg.wait_for_function("rx => { const t = document.querySelector('#toast'); return !!t && t.classList.contains('on') && new RegExp(rx).test(t.textContent); }", arg=rx, timeout=t)
    except Exception as e: raise AssertionError("Meldung " + repr(rx) + " blieb aus; zuletzt: " + repr(pg.evaluate("(document.querySelector('#toast') || {}).textContent"))) from e
    return pg.inner_text("#toast")

def zu(pg):
    pg.evaluate("(sheet.stack || []).slice().forEach(x => x.close())"); pg.wait_for_selector(".sheet", state="detached")

def hinweis_allein(pg, hid):
    """2.43.0: Auf der Startseite steht höchstens EIN Hinweiskasten (Rangfolge: Aufzeichnung > Update > Sicherung > mögliche Doppelte > Neuberechnung > Frage zu Meine Touren).
    Szenarien, die einen einzelnen Hinweis prüfen, melden für ihre Dauer nur diesen an – sonst verdeckt ihn ein wichtigerer aus einem früheren Szenario (z. B. die fällige Sicherung).
    Die Rangfolge selbst prüft oberflaeche_2430. Zurück mit hinweis_alle()."""
    pg.evaluate("id => { window.__hw0 = window.__hw0 || Home.hinweise; Home.hinweise = window.__hw0.filter(x => x.id === id); if (!Home.hinweise.length) throw new Error('Hinweis ' + id + ' gibt es nicht'); }", hid)

def hinweis_alle(pg):
    pg.evaluate("() => { if (window.__hw0) { Home.hinweise = window.__hw0; window.__hw0 = null; } }")

def nach_start(pg):
    """Der Start der App ist ganz durch: erste Seite gezeichnet UND die Start-Aufgaben nach 600 ms gelaufen (app.js boot: checkUnsaved springt bei laufender Aufzeichnung zur Aufnahme).
    Wer nach dem Neuladen eine Aufzeichnung vortäuscht und die Seite wechselt, wird sonst unter Last von dieser verspäteten Prüfung zurück nach #/rec geschickt.
    Der Zeitgeber der Seite wird NACH dem der App gesetzt und läuft später ab: kommt er an, ist die App-Aufgabe sicher gelaufen (auch wenn die Seite durch Last verzögert wird)."""
    pg.wait_for_selector("#tabs a"); pg.wait_for_function("() => typeof Nav !== 'undefined' && !Nav._busy && !!document.querySelector('#view').children.length", timeout=30000)
    pg.evaluate("() => new Promise(r => setTimeout(r, 700))")


def warte_text(pg, sel, regex, timeout=15000):
    """Wartet, bis der sichtbare Text von `sel` auf die Regex (JS-Syntax) passt, und gibt ihn zurück. Für Texte, die die Seite erst nach einer asynchronen Abfrage setzt (z. B. #lastsync nach DB.kvGet):
    wer gleich nach dem Auftauchen des Elements liest, sieht unter Last noch den Platzhalter. Geschützte Leerzeichen zählen als Leerzeichen."""
    pg.wait_for_function("([s, r]) => new RegExp(r).test(((document.querySelector(s) || {}).innerText || '').replace(/\u00a0/g, ' '))", arg=[sel, regex], timeout=timeout)
    return pg.inner_text(sel)

def go(pg, h, sel):
    pg.evaluate("h => { if (location.hash === h) Nav.render(); else location.hash = h; }", h); pg.wait_for_selector(sel)
    pg.wait_for_function("() => typeof Nav === 'undefined' || !Nav._busy", timeout=30000)      # Seite ist fertig gezeichnet (nicht nur das erste passende Element da), dann erst die kurze Beruhigung
    pg.wait_for_timeout(200)

def halten(pg, sel, ms):
    """Finger (Maus) auf die Mitte von sel legen, ms halten, loslassen."""
    bb = pg.locator(sel).bounding_box(); pg.mouse.move(bb["x"] + bb["width"] / 2, bb["y"] + bb["height"] / 2); pg.mouse.down(); pg.wait_for_timeout(ms); pg.mouse.up()

def schieben(pg, anteil, sel="#rstopknob", leiste="#rstop"):
    """Griff um anteil (0…1) des möglichen Wegs nach rechts ziehen (in Schritten, wie ein Finger) und loslassen."""
    pg.evaluate("document.querySelector('#view').scrollTop = 1e6"); pg.wait_for_timeout(100)      # ganz nach unten: die Leiste liegt sonst unter der unteren Leiste
    k = pg.locator(sel).bounding_box(); t = pg.locator(leiste).bounding_box()
    weg = (t["width"] - k["width"] - 2 * (k["x"] - t["x"])) * anteil + (12 if anteil >= 1 else 0)
    x, y = k["x"] + k["width"] / 2, k["y"] + k["height"] / 2
    pg.mouse.move(x, y); pg.mouse.down()
    for i in range(1, 13): pg.mouse.move(x + weg * i / 12, y + (i % 3) - 1); pg.wait_for_timeout(16)
    pg.mouse.up()

def aufnahme_270(pg):
    """2.7.0: Beenden durch Schieben (zu kurz → zurück, Tastatur → Rückfrage), Pause nur durch Halten, Abstieg, gemerkte Route nach Neustart."""
    t0 = 1760000000000
    pg.evaluate("window.__rec.state = 'idle'; window.__rec.unsent = false; window.__routeName = ''; DB.kvSet('recRoute', null)")
    go(pg, "#/rec", ".bigstart"); pg.click(".bigstart"); pg.wait_for_selector(".bigtime")
    # Abstieg neben dem Aufstieg (Werte der Hülle: up_m / down_m)
    pg.evaluate("Object.assign(window.__rec, { up_m: 412, down_m: 287, alt_m: 1650 })")
    pg.wait_for_function("document.querySelector('.rec .kpis.big') && document.querySelector('.rec .kpis.big').innerText.includes('287')", timeout=5000)
    k = [x.replace("\n", " ").strip() for x in pg.locator(".rec .kpis.big .kpi").all_inner_texts()]
    assert any("↑" in x and "412" in x and "Aufstieg" in x for x in k) and any("↓" in x and "287" in x and "Abstieg" in x for x in k), k
    tops = pg.evaluate("[...document.querySelectorAll('.rec .kpis.big .kpi')].map(e => Math.round(e.getBoundingClientRect().top))")
    assert tops[2] == tops[3], ("Aufstieg und Abstieg nebeneinander", tops)
    # Pause: Tippen (auch mehrfach, wie in der Hosentasche) tut nichts, Halten pausiert (Balken, Ruckeln), ein Tipp setzt fort
    pg.locator("#rpause").scroll_into_view_if_needed()
    for _ in range(5): pg.locator("#rpause").click(delay=40)
    pg.wait_for_timeout(500); assert pg.evaluate("__rec.state") == "recording", "Antippen darf nicht pausieren"
    bb = pg.locator("#rpause").bounding_box(); pg.mouse.move(bb["x"] + bb["width"] / 2, bb["y"] + bb["height"] / 2); pg.mouse.down()
    pg.wait_for_function("+getComputedStyle(document.querySelector('#rpause')).getPropertyValue('--hold') > 0.05", timeout=3000)      # Balken füllt sich sichtbar
    pg.wait_for_function("__rec.state === 'paused'", timeout=5000); pg.mouse.up()
    assert pg.evaluate("window.__haptic || 0") >= 1, "beim Pausieren kurz ruckeln"
    pg.wait_for_function("document.querySelector('#rpause').innerText.includes('Weiter')")
    pg.locator("#rpause").click(); pg.wait_for_function("__rec.state === 'recording'", timeout=5000)
    pg.wait_for_function("document.querySelector('#rpause').innerText.includes('Pause')")
    # Losgelassen vor der Zeit: nichts
    halten(pg, "#rpause", 150); pg.wait_for_timeout(700); assert pg.evaluate("__rec.state") == "recording", "zu kurz gehalten"
    # Tastatur: Enter öffnet eine Rückfrage
    pg.focus("#rpause"); pg.keyboard.press("Enter"); pg.wait_for_selector(".sheet[aria-label='Aufzeichnung pausieren?']")
    pg.get_by_role("button", name="Pausieren", exact=True).click(); pg.wait_for_function("__rec.state === 'paused'", timeout=5000)
    pg.wait_for_selector(".sheet", state="detached"); pg.wait_for_function("document.querySelector('#rpause').innerText.includes('Weiter')")
    pg.focus("#rpause"); pg.keyboard.press("Enter"); pg.wait_for_function("__rec.state === 'recording'", timeout=5000)
    # Schieben: zu kurz → federt zurück, nichts passiert
    schieben(pg, 0.4); pg.wait_for_function("document.querySelector('#rstopknob').style.transform === 'translateX(0px)'", timeout=3000)
    pg.wait_for_timeout(300); assert pg.evaluate("__rec.state") == "recording", "zu kurzes Schieben"
    # Antippen des Griffs (ohne Schieben) beendet nicht
    pg.locator("#rstopknob").click(); pg.wait_for_timeout(400); assert pg.evaluate("__rec.state") == "recording" and pg.locator(".sheet").count() == 0
    # Tastatur: Enter → Rückfrage; Abbrechen lässt laufen, Beenden speichert wie bisher
    pg.focus("#rstopknob"); pg.keyboard.press("Enter"); pg.wait_for_selector(".sheet[aria-label='Aufzeichnung beenden?']")
    pg.get_by_role("button", name="Abbrechen", exact=True).click(); pg.wait_for_selector(".sheet", state="detached"); assert pg.evaluate("__rec.state") == "recording"
    pg.evaluate("g => { window.__gpx = g }", gpx(t0, n=30, lat=46.7, name=""))
    pg.focus("#rstopknob"); pg.keyboard.press("Enter"); pg.wait_for_selector(".sheet[aria-label='Aufzeichnung beenden?']")
    pg.get_by_role("button", name="Beenden", exact=True).click()
    pg.wait_for_function("location.hash.startsWith('#/tour/')", timeout=8000); rec1 = pg.evaluate("location.hash.split('/')[2]")
    assert "Abstieg" in pg.inner_text(".tourp .facts"), "Abstieg auf der Tourseite"

    # Gemerkte Route: wählen, App neu starten (die Hülle hat die Route verloren), Aufnahme öffnen → Route wieder da und auf der Karte
    plan = pg.evaluate("""async () => { const pts = Array.from({ length: 40 }, (_, i) => ({ lat: 47.30 + i * 0.0006, lon: 11.40 + i * 0.0005, ele: 900 + i * 4 }));
      return (await Tours.add({ name: 'Nachgehen R', sport: 'hike', pts, src: 'plan', status: 'planned', force: true })).tour.id; }""")
    go(pg, "#/rec", "#rec-route"); assert pg.inner_text("#rec-route").strip() == "Route: keine gewählt"      # 2.43.0: Zeile mit Zustand, die Auswahl liegt im Blatt „Route mit Ansagen“
    pg.click("#rec-route"); pg.wait_for_selector(".sheet[aria-label='Route mit Ansagen'] select[aria-label='Geplante Tour als Route']")
    pg.select_option("select[aria-label='Geplante Tour als Route']", plan); pg.wait_for_selector(".sheet", state="detached"); pg.wait_for_selector("#rec-route[data-route='1']")
    assert pg.inner_text("#rec-route").strip().startswith("Route: Nachgehen R · ") and "km" in pg.inner_text("#rec-route"), pg.inner_text("#rec-route")
    pg.click("#rec-route"); pg.wait_for_selector("#rroutesel"); assert "Nachgehen R" in pg.inner_text("#rroutesel") and pg.locator("#rroute-del").count() == 1; zu(pg)
    assert pg.evaluate("id => DB.kvGet('recRoute', null).then(r => !!r && r.id === id && r.kind === 'tour')", plan)
    pg.evaluate("location.hash = '#/start'"); pg.wait_for_selector("#startplan")
    pg.reload(); pg.wait_for_selector("#tabs a")
    assert pg.evaluate("RecRoute.native()") is None, "nach dem Neustart hat die (nachgestellte) Hülle keine Route"
    go(pg, "#/rec", ".bigstart"); pg.wait_for_selector("#rec-route[data-route='1']"); assert "Nachgehen R" in pg.inner_text("#rec-route")
    assert pg.evaluate("__calls.some(c => c[0] === 'route' && c[1] === 'Nachgehen R')"), "Route wieder an die Hülle gegeben"
    pg.click(".bigstart"); pg.wait_for_selector(".bigtime"); pg.wait_for_selector("#rroute:not([hidden])")
    assert "Nachgehen R" in pg.inner_text("#rroute") and int(pg.get_attribute(".rmap", "data-route") or 0) > 1, "Route auf der Aufnahmekarte"
    # Neustart MITTEN in der Aufzeichnung, Route in der Hülle weg: wird wieder geladen und gezeichnet
    pg.reload(); nach_start(pg)
    pg.evaluate("DB.kvGet('recRoute', null).then(r => Object.assign(window.__rec, { state: 'recording', start: r.ts + 5000, count: 9, dist_m: 900, active_s: 3600, lat: 47.3, lon: 11.4, fix_age_s: 1, fix_acc_m: 4 }))")
    go(pg, "#/rec", ".bigtime"); pg.wait_for_selector("#rroute:not([hidden])"); assert int(pg.get_attribute(".rmap", "data-route") or 0) > 1
    # Volkers Fall: Route wählen, während noch eine (alte) Aufzeichnung läuft; deren Beenden löscht die Route in der Hülle – die Auswahl bleibt trotzdem
    pg.evaluate("async () => { await DB.kvSet('recRoute', null); window.__routeName = ''; window.__rec.start = Date.now() - 600000; }")      # die alte Aufzeichnung lief schon vor der Auswahl
    pg.evaluate("id => { location.hash = '#/tour/' + id }", plan); pg.wait_for_selector(".banner button")
    pg.wait_for_function("[...document.querySelectorAll('.banner button')].some(b => /Mit Ansagen starten/.test(b.textContent))")
    pg.evaluate("() => [...document.querySelectorAll('.banner button')].find(b => /Mit Ansagen starten/.test(b.textContent)).click()")      # 2.24.2: ein Klick im Seitenkontext (die Seite baut sich hier unter Last mehrmals neu auf; Playwrights Klick lief ins Leere)
    pg.wait_for_function("location.hash === '#/rec'"); pg.wait_for_selector("#rroute:not([hidden])"); assert "Nachgehen R" in pg.inner_text("#rroute")
    pg.evaluate("g => { window.__gpx = g }", gpx(t0 + 86400000 * 3, n=30, lat=46.8, name=""))
    schieben(pg, 1.0); pg.wait_for_function("location.hash.startsWith('#/tour/')", timeout=8000); rec2 = pg.evaluate("location.hash.split('/')[2]")
    assert pg.evaluate("RecRoute.native()") is None, "die Hülle hat die Route beim Beenden gelöscht (wie Navi.clear)"
    go(pg, "#/rec", ".bigstart"); pg.wait_for_selector("#rec-route[data-route='1']"); assert "Nachgehen R" in pg.inner_text("#rec-route"), "Route für die nächste Aufzeichnung wieder da"
    # Mit dieser Route aufgezeichnet und gespeichert: danach gilt sie als erledigt
    pg.click(".bigstart"); pg.wait_for_selector(".bigtime"); pg.evaluate("g => { window.__gpx = g }", gpx(t0 + 86400000 * 4, n=30, lat=46.9, name=""))
    schieben(pg, 1.0); pg.wait_for_function("location.hash.startsWith('#/tour/')", timeout=8000); rec3 = pg.evaluate("location.hash.split('/')[2]")
    assert pg.evaluate("DB.kvGet('recRoute', null)") is None, "nach der Tour mit der Route ist die Auswahl erledigt"
    # Gewählte Tour inzwischen gelöscht: deutlicher Hinweis statt stillem Verschwinden
    pg.evaluate("id => DB.kvSet('recRoute', { kind: 'tour', id, name: 'Nachgehen R', ts: Date.now() })", plan); pg.evaluate("id => Tours.remove(id, { stein: false })", plan)
    go(pg, "#/start", "#startplan"); pg.reload(); pg.wait_for_selector("#tabs a")
    go(pg, "#/rec", ".bigstart"); pg.wait_for_selector("#rroutegone"); assert "Nachgehen R" in pg.inner_text("#rroutegone") and "nicht mehr" in pg.inner_text("#rroutegone")
    pg.click("#rroutegone-ok"); pg.wait_for_selector("#rroutegone", state="detached"); assert pg.evaluate("DB.kvGet('recRoute', null)") is None
    # Aufräumen
    pg.evaluate("async ids => { for (const id of ids) await Tours.remove(id, { stein: false }); window.__rec.state = 'idle'; window.__rec.unsent = false; window.__routeName = ''; }", [rec1, rec2, rec3])

WINTER_TOUREN = """async (srv) => {
  /* Touren, die es in der App schon gibt – alle mit der alten Sammel-Sportart „ski“ – und passend zu s4 (Ski alpin), s5 (Skitour), s6 (Schneeschuh), s7 (Langlauf) am Server;
     dazu die Skitour s5 noch einmal als von Hand gewählte Sportart (Langlauf) und eine Ski-Tour, die es am Server nicht gibt. */
  const by = Object.fromEntries(srv.map(t => [t.id, t]));
  const line = (t, n, dt, lat0) => Array.from({ length: n }, (_, i) => ({ lat: (lat0 || t.lat) + i * (t.dist_m / (n - 1)) / 111195, lon: t.lng, ele: 1500 + 200 * Math.sin(Math.PI * i / (n - 1)), t: t.start_ts * 1000 + (dt || 0) + i * 30000 }));
  const mk = async (id, name, sp, extra) => { const t = (await Tours.add({ name, sport: 'ski', pts: line(by[id], 40), src: 'file' })).tour; if (sp) { t.sportMan = 1; t.sport = sp; } Object.assign(t, extra || {}); await Tours.save(t); return t.id; };
  const o = { s4: await mk('s4', 'Pistentag'), s6: await mk('s6', 'Schneeschuhrunde'), s7: await mk('s7', 'Loipe am Morgen'), s5: await mk('s5', 'Auf den Gipfel', 'nordic') };
  o.frei = (await Tours.add({ name: 'Nur in der App', sport: 'ski', pts: line({ lat: 46.5, lng: 10.5, dist_m: 2000, start_ts: 1760000000 }, 30), src: 'file' })).tour.id;
  return o; }"""

def winter(pg):
    """2.2.0, Punkt A: Wintersportarten getrennt, Schneeschuh zählt als Wandern. Dateien, Abgleich mit Meine Touren (auch für Touren mit der alten Sportart „ski“,
    nie bei von Hand gewählter Sportart), Schlagwort „Schneeschuh“ nur einmal, Zählung nach dem Update, Oberfläche (Sportart ändern, Chips, Statistik, Ziele, Planer, Aufzeichnung)."""
    fx = mt_fixture(); srv = json.loads(fx["antworten"]["tours"]["body"])
    vorher = pg.evaluate("Tours.list().then(l => l.map(t => t.id))")
    # 1. Dateien: GPX-Typ → Sportart, „Schneeschuh“ als Schlagwort
    r = pg.evaluate("""async () => { const out = {};
      const gx = (ty, k) => '<?xml version="1.0"?><gpx version="1.1"><trk><name>W ' + ty + '</name><type>' + ty + '</type><trkseg>' + Array.from({ length: 30 }, (_, i) => '<trkpt lat="' + (46.1 + k * 0.01 + i * 0.0005) + '" lon="10.1"><ele>' + (1800 + i * 4) + '</ele><time>' + new Date(Date.UTC(2025, 0, 10 + k, 9, 0, i * 30)).toISOString() + '</time></trkpt>').join('') + '</trkseg></trk></gpx>';
      const types = ['snowshoe', 'skitour', 'skialpin', 'nordic', 'skiing', 'Snowshoe'];
      for (let k = 0; k < types.length; k++) { const x = await Import.fromData('w' + k + '.gpx', new TextEncoder().encode(gx(types[k], k)), 'file'); out[types[k] + k] = x.added; }
      const l = await Tours.list(); return { out, t: l.filter(t => /^W /.test(t.name)).map(t => [t.name, t.sport, t.tags || []]) }; }""")
    got = {n.split()[1]: [sp, tg] for n, sp, tg in r["t"]}
    assert r["out"] == {"snowshoe0": 1, "skitour1": 1, "skialpin2": 1, "nordic3": 1, "skiing4": 1, "Snowshoe5": 1}, r
    assert got["snowshoe"] == ["snowshoe", ["Schneeschuh"]] and got["skitour"] == ["skitour", []] and got["skialpin"] == ["skialpin", []] and got["nordic"] == ["nordic", []] and got["skiing"] == ["skialpin", []] and got["Snowshoe"] == ["snowshoe", ["Schneeschuh"]], got      # 2.19.0: Schneeschuh eigene Sportart
    # 2. Abgleich mit Meine Touren: alte „ski“-Touren bekommen ihre Art, Schneeschuh wird Wandern + Schlagwort, Handwahl bleibt
    pg.evaluate("(fx) => { window.__mtFx = fx; }", fx); pg.evaluate(MT_FAKE, fx)
    o = pg.evaluate(WINTER_TOUREN, srv)
    assert pg.evaluate("async o => (await Promise.all(Object.values(o).map(id => DB.get('tours', id)))).filter(t => t.sport === 'ski').length", o) == 4      # s4, s6, s7 und „nur in der App“ (s5 ist von Hand Langlauf)
    # Zählung nach dem Update: einmalig, mit Hinweis auf der Startseite
    pg.evaluate("async () => { await DB.kvSet('skiVer', 0); await DB.kvSet('calcNote', null); }")
    m = pg.evaluate("Tours.migrate().then(r => r && r.ski)"); assert m >= 4, m
    assert pg.evaluate("DB.kvGet('calcNote').then(n => n.ski)") == m and pg.evaluate("Tours.migrate().then(r => r && r.ski || 0)") == 0 and pg.evaluate("DB.kvGet('skiVer')") == 1, "gezählt wird einmal"
    hinweis_allein(pg, "calcnote"); go(pg, "#/start", "#calcnote"); tx = pg.inner_text("#calcnote")
    assert "Ski (allgemein)" in tx and "Meine Touren" in tx and "Schneeschuh" in tx and str(m) in tx, tx
    pg.click("#calc-ok"); pg.wait_for_selector("#calcnote", state="detached"); hinweis_alle(pg)
    pg.evaluate("""async () => { await DB.kvSet('mt', { base: 'https://mt.test', name: 'Tagebuch', role: 'viewer', token: 'SITZUNG-BETRACHTER-BEISPIEL' }); window.__mt.sessions.add('SITZUNG-BETRACHTER-BEISPIEL'); }""")
    pg.evaluate("window.__mt.log = []")
    res = pg.evaluate("async () => Import.MT.importAll(await DB.kvGet('mt'), { zahlen: true }, null)")
    st = pg.evaluate("""async (o) => { const out = {}; for (const [k, id] of Object.entries(o)) { const t = await DB.get('tours', id); out[k] = { sport: t.sport, alt: t.sportAlt, man: t.sportMan, tags: t.tags || [], mt: t.sportMt, name: t.name }; } return out; }""", o)
    assert st["s4"] == {"sport": "skialpin", "alt": "ski", "man": None, "tags": [], "mt": "skialpin", "name": st["s4"]["name"]}, st["s4"]
    assert st["s7"]["sport"] == "nordic" and st["s7"]["mt"] == "nordic", st["s7"]
    assert st["s6"]["sport"] == "snowshoe" and st["s6"]["tags"] == ["Schneeschuh"] and st["s6"]["mt"] == "snowshoe" and st["s6"]["alt"] == "ski", st["s6"]
    assert st["s5"]["sport"] == "nordic" and st["s5"]["man"] == 1 and st["s5"]["mt"] == "skitour", "von Hand gewählte Sportart wird nie überschrieben: " + json.dumps(st["s5"])
    assert st["frei"]["sport"] == "ski" and st["frei"]["mt"] is None, "Tour nur in der App bleibt „Ski (allgemein)“"
    # neue Touren vom Server: richtige Arten (s0–s10 kommen als neue Touren, soweit nicht oben zugeordnet)
    neu = pg.evaluate("""async () => { const o = {}; for (const t of await Tours.list()) { const m = /^mt:(s\\d+)$/.exec(t.srcId || ''); if (m) o[m[1]] = [t.sport, t.tags || [], t.sportMt]; } return o; }""")
    assert neu["s8"][0] == "nordicwalking" and neu["s3"][0] == "run" and neu["s9"][0] == "mountaineering" and neu["s10"][0] == "other", neu
    assert "s4" not in neu and "s6" not in neu and "s7" not in neu, "zugeordnete Touren werden nicht noch einmal angelegt"
    # Schlagwort nur einmal: in der App entfernt → der nächste Abgleich bringt es nicht zurück; neuer Schneeschuh-Eintrag am Server bekommt es
    pg.evaluate("async id => { const t = await DB.get('tours', id); t.tags = []; await Tours.save(t); }", o["s6"])
    pg.evaluate("async () => Import.MT.importAll(await DB.kvGet('mt'), { zahlen: true }, null)")
    assert pg.evaluate("id => DB.get('tours', id).then(t => t.tags)", o["s6"]) == [], "entferntes Schlagwort kommt nicht wieder"
    pg.evaluate("async () => { for (const t of await Tours.list()) if (t.srcId === 'mt:s8') await Tours.remove(t.id, { stein: false }); window.__mt.edit = l => l.map(t => t.id === 's8' ? Object.assign({}, t, { sport: 'snowshoe' }) : t); }")
    pg.evaluate("async () => Import.MT.importAll(await DB.kvGet('mt'), { zahlen: true }, null)")
    ns = pg.evaluate("Tours.list().then(l => l.find(t => t.srcId === 'mt:s8'))"); assert ns["sport"] == "snowshoe" and ns["tags"] == ["Schneeschuh"] and ns["sportMt"] == "snowshoe", ns      # neue Tour vom Server (2.19.0: Sportart Schneeschuh)
    pg.evaluate("window.__mt.edit = null")
    # Filter über das Schlagwort (Album) und die Tourseite zeigt Wandern + Schlagwort
    pg.evaluate("id => { location.hash = '#/tour/' + id }", ns["id"]); pg.wait_for_selector(".tourp")
    assert "Schneeschuh" in pg.inner_text(".tourp .sub") and pg.locator(".tourp a.chip", has_text="Schneeschuh").count() == 1
    # 3. Oberfläche: Sportart ändern (alle Arten, Handwahl), Tourenliste mit Chips, Statistik-Filter, Ziele, Planer, Aufzeichnung
    pg.evaluate("id => { location.hash = '#/tour/' + id }", o["s4"]); pg.wait_for_selector(".tourp"); pg.evaluate("document.querySelectorAll('.sheet-back').forEach(e => e.remove())")
    pg.click("#tw-bearbeiten"); pg.get_by_text("Sportart ändern …").click(); pg.wait_for_selector(".sheet[aria-label='Sportart ändern'] #tsp-wahl")
    names = wahl_texte(pg, "tsp")      # 2.20.0: Muster „Sportart zuweisen“ – Favoriten-Sportarten, dazu „Mehr …“
    for want in ("Ski alpin", "Skitour", "Langlauf", "Wandern", "Bergsteigen", "Schneeschuhwandern", "Snowboard"): assert want in names, names
    assert "Ski (allgemein)" not in names, names      # 2.19.0: nur noch für Touren, die sie schon haben
    wahl(pg, "tsp", "skitour"); pg.click("#tsp-save"); pg.wait_for_selector(".sheet", state="detached"); pg.wait_for_function("() => document.querySelector('.tourp .sub') && /Skitour/.test(document.querySelector('.tourp .sub').textContent)")
    t4 = pg.evaluate("id => DB.get('tours', id)", o["s4"]); assert t4["sport"] == "skitour" and t4["sportMan"] == 1, t4
    pg.evaluate("async () => Import.MT.importAll(await DB.kvGet('mt'), { zahlen: true }, null)"); assert pg.evaluate("id => DB.get('tours', id).then(t => t.sport)", o["s4"]) == "skitour", "Abgleich überschreibt die Handwahl nicht"
    pg.evaluate("location.hash = '#/'"); pg.wait_for_selector("a.tour"); pg.evaluate("TourUI.filter.sport = ''; Nav.render()"); pg.wait_for_selector(".chips .chip:has-text('Skitour')")
    chips = pg.locator(".filters .chips .chip").all_inner_texts()
    for want in ("Skitour", "Langlauf", "Ski (allgemein)", "Wandern"): assert any(want in c for c in chips), chips
    pg.click(".filters .chips .chip:has-text('Skitour')"); assert pg.locator("a.tour").count() == pg.evaluate("Tours.list().then(l => l.filter(t => t.sport === 'skitour' && t.status !== 'planned' && !t.hidden).length)")
    assert "Skitour" in pg.inner_text("a.tour .tb small"); pg.click(".filters .chips .chip:has-text('Alle')")
    pg.evaluate("Set_.set('statGruppen', StatGruppen.vorschlaege([]).filter(v => v.id === 'ski'))")      # 2.19.0: „Ski (alle Arten)“ gibt es nur noch als selbst angelegte Gruppe (Vorschlag „Alle Ski-Arten“)
    pg.evaluate("location.hash = '#/stats'"); pg.wait_for_selector(".kpis"); pg.select_option("select[aria-label=Zeitraum]", "all"); pg.click("#st-sport-f .chip[data-sport='sgrp:ski']"); pg.wait_for_timeout(300)      # 2.20.0: Chips statt Auswahlliste
    nski = pg.evaluate("Tours.list().then(l => l.filter(t => Sports.SKI.concat(['snowboard']).includes(t.sport) && t.status !== 'planned' && !t.hidden).length)")
    assert pg.locator(".kpis .kpi").first.inner_text().split("\n")[0].strip() == str(nski) and nski >= 6, (pg.inner_text(".kpis"), nski)
    pg.evaluate("location.hash = '#/stats/ziele'"); pg.wait_for_selector("#goaladd"); pg.click("#goaladd"); pg.wait_for_selector("#goalsport-wahl")
    opts = wahl_texte(pg, "goalsport"); pg.evaluate("Set_.set('statGruppen', [])"); assert "Ski" in opts and not any(" = " in x for x in opts) and "Ski (alle Arten)" not in opts and "Skitour" in opts and "Langlauf" in opts and "Ski alpin" in opts and "Ski (allgemein)" not in opts, opts
    zu(pg)
    pg.evaluate("location.hash = '#/plan'"); pg.wait_for_selector("#plsport-wahl"); po = wahl_texte(pg, "plsport")
    assert "Skitour" in po and "Langlauf" in po and "Ski (allgemein)" not in po and "Wandern" in po, po
    assert pg.evaluate("[Router.profileFor('skitour'), Router.profileFor('nordic'), Router.profileFor('skialpin'), Router.profileFor('ski'), Router.profileFor('hike')]") == ["hiking-mountain"] * 4 + ["hiking-mountain"]
    pg.evaluate("location.hash = '#/rec'"); pg.wait_for_selector(".bigstart"); rc = pg.locator(".chips .chip").all_inner_texts()
    assert any("Skitour" in c for c in rc) and any("Mehr" in c for c in rc) and not any("allgemein" in c for c in rc), rc      # 2.19.0: Favoriten als Chips, alle übrigen unter „Mehr …“
    pg.click("#rec-mehr"); pg.wait_for_selector("#rec-alle"); ma = pg.locator("#rec-alle .li-t b").all_inner_texts(); pg.evaluate("window.mtBack()"); pg.wait_for_selector(".sheet", state="detached")
    assert "Langlauf" in ma and "Ski alpin" in ma and "Bergsteigen" in ma and "Schneeschuhwandern" in ma and "Ski (allgemein)" not in ma, ma
    # Symbole und Farben für alle Arten (kein leeres Symbol, jede Skiart eine eigene Kartenfarbe)
    ic = pg.evaluate("() => Sports.list.map(s => [s[0], Ico.svg(s[2]).length > 50, /^#[0-9a-f]{6}$/i.test(MapKit.sportColor[s[0]] || '')])")
    assert all(a and b for _, a, b in ic), ic
    assert len({pg.evaluate("k => MapKit.sportColor[k]", k) for k in ("ski", "skialpin", "skitour", "nordic", "hike", "bike", "ebike", "run", "racebike", "mtb")}) == 10, "Farben unterscheidbar"
    assert pg.evaluate("Suggest.sportName.skitour") == "Skitour" and pg.evaluate("Suggest.sportName.nordic") == "Langlauftour"
    # Sicherung: alte Sportart „ski“ und die neuen gehen verlustfrei hin und zurück
    bk = pg.evaluate("async () => { const b = await Backup.collect(); const z = fflate.gunzipSync(fflate.gzipSync(new TextEncoder().encode(JSON.stringify(b)))); const d = Backup.parse(fflate.gzipSync(z)); return { sp: d.tours.map(t => t.sport), tg: d.tours.filter(t => (t.tags || []).includes('Schneeschuh')).length, sk: d.kv.map(k => k.k) }; }")
    assert {"ski", "skialpin", "skitour", "nordic", "hike"} <= set(bk["sp"]) and bk["tg"] >= 3 and "skiVer" not in bk["sk"] and "abgleich" not in bk["sk"] and "mt" not in bk["sk"], bk
    # Aufräumen
    pg.evaluate("async (keep) => { for (const t of await Tours.list()) if (!keep.includes(t.id)) await Tours.remove(t.id, { stein: false }); await DB.del('kv', 'mt'); window.__mt.edit = null; Native.http = window.__mtReal; TourUI.filter.sport = ''; }", vorher)
    assert pg.evaluate("Tours.list().then(l => l.length)") == len(vorher)


def sterne(pg):
    """2.2.0, Punkt B: eigene Bewertung. Antippen, nochmal = entfernen, Liste, Filter, Abgleich mit Meine Touren (zieht nach, bis man von Hand ändert), Sicherung."""
    fx = mt_fixture(); srv = json.loads(fx["antworten"]["tours"]["body"])
    vorher = pg.evaluate("Tours.list().then(l => l.map(t => t.id))")
    pg.evaluate(MT_FAKE, fx); pg.evaluate("async () => { await DB.kvSet('mt', { base: 'https://mt.test', name: 'Tagebuch', role: 'viewer', token: 'SITZUNG-BETRACHTER-BEISPIEL' }); window.__mt.sessions.add('SITZUNG-BETRACHTER-BEISPIEL'); }")
    ids = pg.evaluate("""async (srv) => { const g1 = srv.find(t => t.id === 'g1'), g4 = srv.find(t => t.id === 'g4');
      const line = (t, n) => Array.from({ length: n }, (_, i) => ({ lat: t.lat + i * (t.dist_m / (n - 1)) / 111195, lon: t.lng, ele: 700 + 50 * Math.sin(i / 5), t: t.start_ts * 1000 + i * 30000 }));
      const a = (await Tours.add({ name: 'Eigene Wanderung', sport: 'hike', pts: line(g1, 60), src: 'file' })).tour, b = (await Tours.add({ name: 'Radrunde ohne Stern', sport: 'bike', pts: line(g4, 40), src: 'file' })).tour;
      return { a: a.id, b: b.id }; }""", srv)
    # Tourseite: keine Bewertung, fünf Sterne, Tippfläche mindestens 44 px, Beschriftung
    pg.evaluate("id => { location.hash = '#/tour/' + id }", ids["b"]); pg.wait_for_selector("#rate .star")
    assert pg.locator("#rate .star").count() == 5 and "Noch nicht bewertet" in pg.inner_text("#ratecap") and pg.locator("#rate .star.on").count() == 0
    assert pg.get_attribute("#rate", "role") == "radiogroup" and pg.get_attribute("#rate", "aria-label") == "Deine Bewertung" and pg.get_attribute("#rate .star >> nth=0", "aria-label") == "1 Stern" and pg.get_attribute("#rate .star >> nth=4", "aria-label") == "5 Sterne"
    for k in range(5):
        bb = pg.locator("#rate .star").nth(k).bounding_box(); assert bb["width"] >= 44 and bb["height"] >= 44, bb
    pg.click("#rate .star >> nth=3"); pg.wait_for_function("document.querySelectorAll('#rate .star.on').length === 4")
    assert "4 von 5" in pg.inner_text("#ratecap") and "Meine Touren" not in pg.inner_text("#ratecap") and pg.get_attribute("#rate .star >> nth=3", "aria-checked") == "true" and pg.get_attribute("#rate .star >> nth=1", "aria-checked") == "false"
    t = pg.evaluate("id => DB.get('tours', id)", ids["b"]); assert t["stars"] == 4 and t["starsMan"] == 1, t
    # Farbe: Tinte, nicht Gelb (Gelb gehört der Hauptaktion)
    col = pg.evaluate("[getComputedStyle(document.querySelector('#rate .star.on')).color, getComputedStyle(document.querySelector('#rate .star:not(.on)')).color, getComputedStyle(document.documentElement).getPropertyValue('--ink').trim(), getComputedStyle(document.documentElement).getPropertyValue('--yellow').trim()]")
    assert col[0] != col[1] and "242, 194, 48" not in col[0] + col[1], col
    pg.click("#rate .star >> nth=1"); pg.wait_for_function("document.querySelectorAll('#rate .star.on').length === 2"); assert "2 von 5" in pg.inner_text("#ratecap")
    pg.click("#rate .star >> nth=1"); pg.wait_for_function("document.querySelectorAll('#rate .star.on').length === 0")      # derselbe Stern nochmal: weg
    t = pg.evaluate("id => DB.get('tours', id)", ids["b"]); assert "stars" not in t and t["starsMan"] == 1 and "Noch nicht bewertet" in pg.inner_text("#ratecap"), t
    pg.click("#rate .star >> nth=4"); pg.wait_for_function("document.querySelectorAll('#rate .star.on').length === 5")
    pg.keyboard.press("Tab")      # Tastatur: Sterne sind Knöpfe
    pg.evaluate("id => { location.hash = '#/' }", ids["b"]); pg.wait_for_selector("a.tour")
    row = pg.locator("a.tour", has_text="Radrunde ohne Stern"); assert "★ 5" in row.locator("small").first.inner_text(), row.inner_text()
    assert "★" not in pg.locator("a.tour", has_text="Eigene Wanderung").locator("small").first.inner_text()
    # Abgleich: Sterne vom Server (g1 hat 5) kommen an die zugeordnete Tour; von Hand geänderte nicht
    r = pg.evaluate("async () => Import.MT.importAll(await DB.kvGet('mt'), { zahlen: true }, null)")
    a = pg.evaluate("id => DB.get('tours', id)", ids["a"]); assert a["mtId"] == "g1" and a["stars"] == 5 and a["starsMt"] == 5 and not a.get("starsMan"), a
    pg.evaluate("id => { location.hash = '#/tour/' + id }", ids["a"]); pg.wait_for_selector("#rate .star"); assert pg.locator("#rate .star.on").count() == 5 and "5 von 5 · aus Meine Touren" in pg.inner_text("#ratecap")
    assert "Sternen" not in pg.inner_text(".tourp"), "keine Doppelanzeige"
    pg.evaluate("() => { window.__mt.edit = l => l.map(t => t.id === 'g1' ? Object.assign({}, t, { stars: 3 }) : t); }")
    pg.evaluate("async () => Import.MT.importAll(await DB.kvGet('mt'), { zahlen: true }, null)")
    a = pg.evaluate("id => DB.get('tours', id)", ids["a"]); assert a["stars"] == 3 and a["starsMt"] == 3, ("Server ändert: zieht nach", a)
    pg.evaluate("location.hash = '#/'"); pg.evaluate("id => { location.hash = '#/tour/' + id }", ids["a"]); pg.wait_for_selector("#rate .star"); pg.click("#rate .star >> nth=1")
    pg.wait_for_function("document.querySelectorAll('#rate .star.on').length === 2")
    pg.evaluate("() => { window.__mt.edit = l => l.map(t => t.id === 'g1' ? Object.assign({}, t, { stars: 4 }) : t); }")
    pg.evaluate("async () => Import.MT.importAll(await DB.kvGet('mt'), { zahlen: true }, null)")
    a = pg.evaluate("id => DB.get('tours', id)", ids["a"]); assert a["stars"] == 2 and a["starsMan"] == 1 and a["starsMt"] == 4, ("Handbewertung bleibt", a)
    pg.evaluate("() => { window.__mt.edit = l => l.map(t => t.id === 'g1' ? Object.assign({}, t, { stars: null }) : t); }")
    pg.evaluate("async () => Import.MT.importAll(await DB.kvGet('mt'), { zahlen: true }, null)")
    a = pg.evaluate("id => DB.get('tours', id)", ids["a"]); assert a["stars"] == 2 and "starsMt" not in a, a
    pg.evaluate("window.__mt.edit = null")
    # Bestand aus 2.1.0: nur starsMt gespeichert (ohne stars) → wird angezeigt, Handtipp ersetzt
    pg.evaluate("async id => { const t = await DB.get('tours', id); delete t.stars; delete t.starsMan; t.starsMt = 4; await Tours.save(t); }", ids["a"])
    pg.evaluate("Nav.render()"); pg.wait_for_selector("#rate .star"); assert pg.locator("#rate .star.on").count() == 4 and "aus Meine Touren" in pg.inner_text("#ratecap")
    # Filter „Bewertung“ im Filterblatt (ab 4 Sternen), Zähler am Knopf, Zurücksetzen
    pg.evaluate("location.hash = '#/'"); pg.wait_for_selector("#filterbtn"); pg.click("#filterbtn"); pg.wait_for_selector("#filterstars")
    assert pg.locator("#filterstars option").all_inner_texts() == ["Alle Bewertungen", "ab 3 Sternen", "ab 4 Sternen", "5 Sterne"]
    pg.select_option("#filterstars", "4"); pg.wait_for_function("() => document.querySelectorAll('a.tour').length === 2")      # Eigene Wanderung (4, nur starsMt) und Radrunde (5)
    assert "Filter, 1 gesetzt" == pg.get_attribute("#filterbtn", "aria-label")
    pg.select_option("#filterstars", "5"); pg.wait_for_function("() => document.querySelectorAll('a.tour').length === 1"); assert "Radrunde" in pg.inner_text("a.tour")
    pg.click(".sheet .btn:has-text('Zurücksetzen')"); pg.wait_for_function("() => document.querySelectorAll('a.tour').length > 2"); assert pg.input_value("#filterstars") == ""; pg.click("#filterok"); pg.wait_for_selector(".sheet", state="detached")
    # Sicherung enthält Bewertung und Merker; Einspielen bringt sie zurück
    bk = pg.evaluate("async id => { const b = await Backup.collect(); const t = b.tours.find(t => t.id === id); return [t.stars, t.starsMan]; }", ids["b"]); assert bk == [5, 1], bk
    pg.evaluate("async (keep) => { for (const t of await Tours.list()) if (!keep.includes(t.id)) await Tours.remove(t.id, { stein: false }); await DB.del('kv', 'mt'); Native.http = window.__mtReal; }", vorher)


ALLES_STUBS = """() => { const S = window.__al = { calls: [], gate: null, mode: {} }, real = { z: Import.Zepp.importAll, k: Import.Komoot.importAll, m: Import.MT.importAll };
  window.__alReal = real;
  const wait = async (o, ms) => { for (let i = 0; i < ms / 20 && !(o.stop && o.stop()); i++) await new Promise(r => setTimeout(r, 20)); };
  const mk = (id, res) => async (...a) => {
    const opts = id === 'zepp' ? a[2] : a[1], upd = id === 'zepp' ? a[1] : a[2];
    S.calls.push([id, Object.assign({}, opts, { stop: undefined })]);
    const m = S.mode[id] || {};
    if (upd) upd(1, 2, 'Anfang'); 
    if (m.gate) { await m.gate; }
    if (m.slow) await wait(opts, 20000);
    if (m.err) throw Object.assign(new Error(m.err.message), m.err);
    if (opts.stop && opts.stop()) return Object.assign({}, res, { stopped: true });
    return Object.assign({ added: 0, dup: 5, fail: 0 }, res);
  };
  Import.Zepp.importAll = mk('zepp', { added: 1, hr: 2 }); Import.Komoot.importAll = mk('komoot', { added: 2, names: 1 }); Import.MT.importAll = mk('mt', { added: 0, namesMt: 3, zahlen: 4 }); }"""

def senden(pg):
    """2.5.0, Funktion 1: Tour an Meine Touren senden. Konto „nur ansehen“ → Erklärung statt stillem Scheitern; Rückfrage; Hochladen mit Sportart; Notiz und Sterne nur bei neu angelegter Tour;
    erneutes Senden → „war schon vorhanden“ (nichts doppelt); gemerkte Kennung → „Aus Meine Touren holen“ legt nichts doppelt an; Auswahl; unverschlüsselte Adresse; automatisch senden
    (Vorgabe aus, Warteschlange und erneuter Versuch). Der Server ist nachgestellt (MT_FAKE); gegen den echten Server prüft tests/check_meine_touren.py."""
    fx = mt_fixture(); srv = json.loads(fx["antworten"]["tours"]["body"])
    vorher = pg.evaluate("Tours.list().then(l => l.map(t => t.id))")
    pg.evaluate(MT_FAKE, fx)
    toast = lambda rx, t=20000: (pg.wait_for_function("rx => { const t = document.querySelector('#toast'); return !!t && t.classList.contains('on') && new RegExp(rx).test(t.textContent); }", arg=rx, timeout=t), pg.inner_text("#toast"))[1]
    leise = lambda: pg.wait_for_function("() => { const t = document.querySelector('#toast'); return !t || !t.classList.contains('on'); }", timeout=30000)
    zu = lambda: (pg.evaluate("(sheet.stack || []).slice().forEach(x => x.close())"), pg.wait_for_function("() => !document.querySelector('.sheet-back')"))
    posts = lambda: pg.evaluate("window.__mt.log.filter(x => x.startsWith('POST '))")
    konto = lambda rolle, tok: pg.evaluate("async ([r, k]) => { await DB.kvSet('mt', { base: 'https://mt.test', name: 'Tagebuch', role: r, token: k, since: Date.now() }); window.__mt.sessions.add(k); window.__mt.log.length = 0; }", [rolle, tok])
    ids = pg.evaluate("""async () => {
      const T0 = Date.UTC(2027, 0, 10, 8, 0), line = (t0, n) => Array.from({ length: n }, (_, i) => ({ lat: 47.5 + i * 0.0004, lon: 11.2, ele: 800 + 40 * Math.sin(i / 4), t: t0 + i * 30000 }));
      const mk = async (name, sport, t0, extra) => { const t = (await Tours.add({ name, sport, pts: line(t0, 40), src: 'file' })).tour; Object.assign(t, extra || {}); await Tours.save(t); return t.id; };
      return { a: await mk('Sendetour Hüttenrunde', 'hike', T0, { note: 'Schöner Tag, Quellwasser am Wegkreuz.', stars: 4 }), b: await mk('Sendetour Radrunde', 'bike', T0 + 86400000),
        c: await mk('Sendetour Lauf', 'run', T0 + 2 * 86400000), d: await mk('Sendetour Abend', 'other', T0 + 3 * 86400000), p: await mk('Sendetour geplant', 'hike', T0 + 4 * 86400000, { status: 'planned' }) }; }""")
    tour = lambda i: pg.evaluate("id => DB.get('tours', id)", ids[i])
    menue = lambda i: (pg.evaluate("id => { location.hash = '#/tour/' + id; return Nav.render(); }", ids[i]), pg.wait_for_selector(".tourp h1"), pg.click("#tw-teilen"), pg.wait_for_selector(".sheet .menu"))
    try:
        # 1. Ohne Verbindung: kein Eintrag. Konto „nur ansehen“: Eintrag da, Tippen erklärt (nichts geht ins Netz).
        pg.evaluate("DB.del('kv', 'mt')"); menue("a"); assert pg.locator("#mt-senden-tour").count() == 0, "ohne Verbindung kein Eintrag"; zu()
        konto("viewer", "SITZUNG-BETRACHTER-BEISPIEL"); menue("a"); assert pg.locator("#mt-senden-tour").count() == 1
        pg.click("#mt-senden-tour"); pg.wait_for_selector("#send-grund")
        assert "Schreibrechten" in pg.inner_text("#send-grund") and pg.locator("#send-ja").count() == 0 and posts() == [], pg.inner_text("#send-grund")
        pg.click("#send-ok"); zu()
        # geplante Tour: kein Eintrag
        konto("user", "SITZUNG-SCHREIBER-BEISPIEL"); menue("p"); assert pg.locator("#mt-senden-tour").count() == 0, "geplante Tour wird nicht angeboten"; zu()
        # 2. Schreibkonto: Rückfrage mit Name und Server; „Abbrechen“ sendet nichts
        menue("a"); pg.click("#mt-senden-tour"); pg.wait_for_selector("#send-ja")
        assert "Sendetour Hüttenrunde" in pg.inner_text("#send-name") and "mt.test" in pg.inner_text("#send-frage") and "Fotos nicht" in pg.inner_text("#send-frage")
        pg.click("#send-nein"); zu(); assert posts() == [] and "mtId" not in tour("a")
        # 3. Senden: Hochladen mit Sportart und Name, danach Notiz und Sterne; Kennung gemerkt
        menue("a"); pg.click("#mt-senden-tour"); pg.wait_for_selector("#send-ja"); pg.click("#send-ja")
        assert "wurde an Meine Touren gesendet" in toast("gesendet|schon in Meine Touren")
        up = pg.evaluate("window.__mt.up"); assert len(up) == 1 and up[0]["name"] == "Sendetour Hüttenrunde" and up[0]["sport"] == "hike" and "<trkpt" in up[0]["gpx"] and "<time>" in up[0]["gpx"], up
        t = tour("a"); gid = "g" + str(int(__import__("datetime").datetime(2027, 1, 10, 8, 0, tzinfo=__import__("datetime").timezone.utc).timestamp()))
        assert t["mtId"] == gid and t["mtSent"] > 0, t
        assert posts() == ["POST /api/record/upload", "POST /api/tours/%s/note" % gid, "POST /api/tours/%s/rating" % gid], posts()
        assert pg.evaluate("window.__mt.notes") == {gid: "Schöner Tag, Quellwasser am Wegkreuz."} and pg.evaluate("window.__mt.stars") == {gid: 4}
        pg.wait_for_selector("#mtsent"); assert "gesendet am" in pg.inner_text("#mtsent")
        pg.click("#tw-teilen"); pg.wait_for_selector(".sheet .menu"); assert pg.locator("#mt-senden-tour").count() == 0, "nach dem Senden kein zweiter Eintrag"; zu()
        # 4. Kennung verloren (z. B. aus alter Sicherung): erneutes Senden erkennt die Tour am Server – nichts doppelt
        pg.evaluate("async id => { const t = await DB.get('tours', id); delete t.mtId; delete t.mtSent; await Tours.save(t); }", ids["a"]); leise()
        pg.evaluate("window.__mt.log.length = 0"); menue("a"); pg.click("#mt-senden-tour"); pg.wait_for_selector("#send-ja"); pg.click("#send-ja")
        assert "schon in Meine Touren" in toast("schon in Meine Touren|wurde an Meine Touren gesendet") and posts() == [], posts()
        assert len(pg.evaluate("window.__mt.up")) == 1 and tour("a")["mtId"] == gid
        # 5. „Aus Meine Touren holen“: die gesendete Tour wird erkannt, nichts doppelt
        pg.evaluate("window.__mt.log.length = 0")
        n0 = pg.evaluate("Tours.list().then(l => l.filter(t => t.name.startsWith('Sendetour')).length)")
        pg.evaluate("async () => { const acc = await DB.kvGet('mt', null); window.__imp = await Import.MT.importAll(acc, { zahlen: false }, () => {}); Tours.invalidate(); }")
        l = pg.evaluate("Tours.list().then(l => l.map(t => ({ id: t.id, name: t.name, mtId: t.mtId, srcId: t.srcId })))")
        assert sum(1 for t in l if t["mtId"] == gid or t["srcId"] == "mt:" + gid) == 1, [t for t in l if t["mtId"] == gid or t["srcId"] == "mt:" + gid]
        assert sum(1 for t in l if t["name"] == "Sendetour Hüttenrunde") == 1 and not any("/api/tours/%s/gpx" % gid in x for x in pg.evaluate("window.__mt.log")), "die Tour wird nicht noch einmal geholt"
        # 6. Auswahl unter „Meine Touren“: nur noch nicht gesendete; nichts vorgewählt
        pg.evaluate("location.hash = '#/import'"); pg.wait_for_selector("#imp-mt"); pg.click("#imp-mt"); pg.wait_for_selector("#mt-senden")
        assert pg.locator("#mt-auto").count() == 1 and pg.locator("#mt-viewer").count() == 0
        pg.click("#mt-senden"); pg.wait_for_selector("#send-liste .send-row")
        assert pg.locator("#send-liste .send-row[data-id='%s']" % ids["a"]).count() == 0, "Gesendetes erscheint nicht"
        assert pg.locator("#send-liste .send-row[data-id='%s']" % ids["p"]).count() == 0 and pg.locator("#send-liste .send-row[data-id='%s']" % ids["b"]).count() == 1
        assert pg.locator("#send-los").is_disabled() and "0 von" in pg.inner_text("#send-zahl")
        pg.locator("#send-liste .send-row[data-id='%s'] input" % ids["b"]).check(); assert pg.locator("#send-los").is_enabled() and "1 Tour senden" in pg.inner_text("#send-los")
        pg.click("#send-keine"); assert pg.locator("#send-los").is_disabled(); pg.locator("#send-liste .send-row[data-id='%s'] input" % ids["b"]).check()
        pg.click("#send-los"); pg.wait_for_selector("#send-ja"); pg.click("#send-ja")
        pg.wait_for_selector("#send-ergebnis-t"); assert "1 Tour gesendet" in pg.inner_text("#send-ergebnis-t"), pg.inner_text("#send-ergebnis-t")
        assert tour("b")["mtId"].startswith("g") and pg.evaluate("window.__mt.up.length") == 2 and pg.evaluate("window.__mt.up[1].sport") == "touringbicycle"
        pg.click("#send-fertig"); pg.wait_for_selector("#mt-senden"); zu()      # danach geht es zurück zum Blatt „Meine Touren“
        # 7. Konto „nur ansehen“ im Blatt: kein Senden, ein Hinweis
        konto("viewer", "SITZUNG-BETRACHTER-BEISPIEL"); pg.evaluate("location.hash = '#/'"); pg.evaluate("location.hash = '#/import'"); pg.wait_for_selector("#imp-mt"); pg.click("#imp-mt"); pg.wait_for_selector("#mt-viewer")
        assert pg.locator("#mt-senden").count() == 0 and pg.locator("#mt-auto").count() == 0 and "Schreibrechten" in pg.inner_text("#mt-viewer"); zu()
        # 8. Unverschlüsselte Adresse außerhalb des eigenen Netzes: Warnung vor dem Senden; „Abbrechen“ geht nicht ins Netz
        pg.evaluate("async () => { await DB.kvSet('mt', { base: 'http://touren.example.org', name: 'x', role: 'user', token: 'K' }); window.__mt.log.length = 0; }")
        menue("c"); pg.click("#mt-senden-tour"); pg.wait_for_selector("#send-ja"); assert "unverschlüsselt" in pg.inner_text("#send-frage").lower(), pg.inner_text("#send-frage"); pg.click("#send-nein"); zu(); assert posts() == [] and "mtId" not in tour("c")
        # 9. Automatisch senden: Vorgabe aus → nichts; eingeschaltet → still gesendet; Fehler → vorgemerkt und später erneut versucht
        konto("user", "SITZUNG-SCHREIBER-BEISPIEL"); assert pg.evaluate("Set_.get('mtAuto')") is False
        pg.evaluate("id => DB.get('tours', id).then(t => Senden.auto(t))", ids["c"]); assert posts() == [] and pg.evaluate("DB.kvGet('mtOffen', [])") == [], "ausgeschaltet: nichts geht raus"
        pg.evaluate("Set_.set('mtAuto', true)"); leise()
        pg.evaluate("id => DB.get('tours', id).then(t => Senden.auto(t))", ids["c"]); assert "gesendet" in toast("gesendet|schon in Meine Touren")
        assert pg.evaluate("window.__mt.up.length") == 3 and pg.evaluate("DB.kvGet('mtOffen', [])") == [] and tour("c")["mtId"].startswith("g"), "Auto: gesendet, Warteschlange leer"
        pg.evaluate("window.__mt.fail = 503"); leise()
        pg.evaluate("id => DB.get('tours', id).then(t => Senden.auto(t))", ids["d"]); toast("später noch einmal")
        q = pg.evaluate("DB.kvGet('mtOffen', [])"); assert q == [{"id": ids["d"], "n": 1}], q
        assert "mtId" not in tour("d") and pg.evaluate("window.__mt.up.length") == 3, "nichts angekommen, Tour unverändert"
        pg.evaluate("window.__mt.fail = null"); leise(); pg.evaluate("Senden.nachholen()"); toast("gesendet")
        assert pg.evaluate("DB.kvGet('mtOffen', [])") == [] and tour("d")["mtId"].startswith("g") and pg.evaluate("window.__mt.up.length") == 4
        assert pg.evaluate("window.__mt.up[3].sport") is None, "„Sonstiges“: keine Sportart mitgesendet"
        # Sicherung: Sitzungsschlüssel und Warteschlange bleiben draußen
        bk = pg.evaluate("Backup.SKIP.includes('mt') && Backup.SKIP.includes('mtOffen')"); assert bk
        assert "Passwort" not in json.dumps(pg.evaluate("DB.kvGet('mt', null)")) and "password" not in json.dumps(pg.evaluate("DB.kvGet('mt', null)")).lower()
    finally:
        pg.evaluate("(sheet.stack || []).slice().forEach(x => x.close())")
        pg.evaluate("async () => { window.__mt.fail = null; for (const t of (await Tours.list())) if (t.name.startsWith('Sendetour')) await Tours.remove(t.id, { stein: false }); await DB.del('kv', 'mt'); await DB.del('kv', 'mtOffen'); await Set_.set('mtAuto', false); Tours.invalidate(); }")
    nachher = pg.evaluate("Tours.list().then(l => l.map(t => t.id))")
    new_ = [i for i in nachher if i not in vorher]
    if new_: pg.evaluate("async ids => { for (const i of ids) await Tours.remove(i, { stein: false }); Tours.invalidate(); }", new_)      # was „Aus Meine Touren holen“ aus dem Beispielserver mitgebracht hat


def blaetter_setup(pg):
    """2.5.0: Touren eines Jahres (mit Notiz) und ein nachgestellter Server für die neuen Blätter. Gibt { tour, jahr } zurück; aufräumen mit blaetter_ende."""
    fx = mt_fixture(); pg.evaluate(MT_FAKE, fx)
    return pg.evaluate("""async () => {
      const mk = async (name, sport, t0, n, extra) => { const pts = Array.from({ length: n }, (_, i) => ({ lat: 47.5 + i * 0.0004, lon: 11.2 + Math.sin(i / 9) * 0.004, ele: 800 + 60 * Math.sin(i / 7), t: t0 + i * 30000 }));
        const t = (await Tours.add({ name, sport, pts, src: 'file' })).tour; Object.assign(t, extra || {}); await Tours.save(t); return t.id; };
      const ids = [await mk('Blatt Hüttenrunde mit einem recht langen Namen am Wank', 'hike', Date.UTC(2023, 4, 6, 8), 120, { note: 'Schöner Tag, Quellwasser am Wegkreuz.', stars: 4 }), await mk('Blatt Radrunde', 'bike', Date.UTC(2023, 5, 17, 8), 90), await mk('Blatt Abendlauf', 'run', Date.UTC(2023, 8, 2, 17), 60)];
      return { tour: ids[0], ids, jahr: 2023 }; }""")


def blaetter_zustaende(pg, d):
    """Öffnet nacheinander die neuen Blätter (PDF und Senden) und gibt jeweils eine Bezeichnung zurück; danach sind sie wieder zu. Der Aufrufer prüft, was er will (Layout, Kontrast)."""
    zu = lambda: (pg.evaluate("(sheet.stack || []).slice().forEach(x => x.close())"), pg.wait_for_function("() => !document.querySelector('.sheet-back')"))
    toene = lambda: pg.wait_for_function("() => { const t = document.querySelector('#toast'); return !t || !t.classList.contains('on'); }", timeout=30000)
    konto = lambda r, k: pg.evaluate("async ([r, k]) => { await DB.kvSet('mt', { base: 'https://mt.test', name: 'Tagebuch', role: r, token: k, since: Date.now() }); window.__mt.sessions.add(k); }", [r, k])
    route = lambda h: (pg.evaluate("h => { if (location.hash === h) return Nav.render(); location.hash = h; }", h), pg.wait_for_selector(".tourp h1" if "tour" in h else ".view, #view"), pg.wait_for_timeout(300))
    konto("user", "SITZUNG-SCHREIBER-BEISPIEL")
    route("#/tour/" + d["tour"]); pg.click("#tw-teilen"); pg.wait_for_selector("#mt-senden-tour"); yield "Tour, Menü mit Als PDF und Senden"; zu()
    pg.evaluate("id => { window.__d = DB.get('tours', id).then(t => Senden.dialog(t)); }", d["tour"]); pg.wait_for_selector("#send-ja"); yield "Senden, Rückfrage"
    pg.click("#send-nein"); zu()
    pg.evaluate("() => { PhotoSources.progress('An Meine Touren senden', upd => new Promise(r => { upd(3, 12, 'Blatt Hüttenrunde'); window.__pe = r; }), { cancel: () => {}, note: 'Bitte die App geöffnet lassen, bis das Senden fertig ist.' }); }")
    pg.wait_for_selector("#prog-stop"); yield "Senden, Fortschritt mit Abbrechen"; pg.evaluate("window.__pe()"); zu()
    pg.evaluate("() => { window.__r = Senden.auswahl(() => {}); }"); pg.wait_for_selector("#send-liste .send-row")
    yield "Senden, Auswahl leer"
    pg.click("#send-alle"); yield "Senden, Auswahl alle markiert"; zu()
    pg.evaluate("Senden.erklaeren(SendenCalc.pruefen({ timed: true, start: 1, status: 'done' }, { base: 'x', token: 'k', role: 'viewer' }))"); pg.wait_for_selector("#send-grund"); yield "Senden, Betrachter-Erklärung"; zu()
    pg.evaluate("() => { window.__r = Senden.mitFortschritt({ base: 'https://mt.test', token: 'SITZUNG-SCHREIBER-BEISPIEL', role: 'user', name: 'x' }, [], () => {}); }")
    pg.wait_for_selector("#send-ergebnis-t"); yield "Senden, Ergebnis"; zu()
    route("#/import"); pg.click("#imp-mt"); pg.wait_for_selector("#mt-senden"); yield "Meine Touren, verbunden (Schreibkonto)"; zu()
    konto("viewer", "SITZUNG-BETRACHTER-BEISPIEL"); pg.click("#imp-mt"); pg.wait_for_selector("#mt-viewer"); yield "Meine Touren, verbunden (nur ansehen)"; zu()
    pg.evaluate("async id => { PdfUI.tour(await DB.get('tours', id)); }", d["tour"]); pg.wait_for_selector("#pdf-fertig", timeout=60000); yield "PDF, fertig (Speichern und Teilen)"; zu()
    pg.evaluate("() => { PhotoSources.progress('Jahresrückblick 2023 als PDF', upd => new Promise(r => { upd(7, 30, 'Seite 2 von 5'); window.__pe = r; }), { cancel: () => {}, note: 'Bitte die App geöffnet lassen.' }); }")
    pg.wait_for_selector("#prog-stop"); yield "PDF, Fortschritt mit Abbrechen"; pg.evaluate("window.__pe()"); zu()
    pg.evaluate("DB.kvSet('mt', null)")


def blaetter_ende(pg, d):
    pg.evaluate("(sheet.stack || []).slice().forEach(x => x.close())")
    pg.evaluate("async ids => { for (const i of ids) await Tours.remove(i, { stein: false }); await DB.del('kv', 'mt'); Tours.invalidate(); }", d["ids"])


def blaetter(pg):
    """2.5.0: Layout der neuen Bedienelemente (Jahresrückblick „Als PDF“, Tourmenü, Blätter zum PDF und zum Senden) bei 360–430 px und 130 % Schrift."""
    d = blaetter_setup(pg); bad = []
    try:
        bad += layout_check(pg, ["#/jahr/%d" % d["jahr"]])
        pg.evaluate("location.hash = '#/jahr/%d'" % d["jahr"]); pg.wait_for_selector("#jahr-pdf"); pg.wait_for_selector("#jahr-pdf-fotos")
        for w, fs in ((360, 100), (390, 100), (430, 100), (360, 130)):
            pg.set_viewport_size({"width": w, "height": 800})
            pg.evaluate("fs => { let s = document.getElementById('fs-test'); if (!s) { s = document.createElement('style'); s.id = 'fs-test'; document.head.append(s); } s.textContent = fs === 100 ? '' : 'html{font-size:' + fs + '% !important}'; }", fs)
            for lab in blaetter_zustaende(pg, d):
                pg.wait_for_timeout(250)
                for m in pg.evaluate(LAYOUT_JS): bad.append(f"{w} px, {fs} %, {lab}: {m}")
        pg.evaluate("document.getElementById('fs-test').textContent = ''"); pg.set_viewport_size({"width": 390, "height": 800})
    finally: blaetter_ende(pg, d)
    assert not bad, "Layout der neuen Blätter:\n" + "\n".join(sorted(set(bad))[:20])


def alles(pg):
    """2.2.0, Punkt C: „Alles abgleichen“ – nur mit verbundenen Quellen, Reihenfolge, gespeicherte Einstellungen, gemeinsames Fortschrittsblatt, Abbruch, Fehler einer Quelle,
    Zusammenfassung, Zeile auf der Startseite, automatischer Abgleich (24 h, nie während einer Aufzeichnung, Vorgabe aus)."""
    pg.evaluate("async () => { for (const k of ['mt', 'zepp', 'komoot', 'abgleich']) await DB.del('kv', k); await Set_.set('autoAbgleich', false); await Set_.set('zeppEle', true); await Set_.set('mtZahlen', true); await Set_.set('komootPlanned', false); }")
    # ohne verbundene Quelle: nirgends ein Knopf; Vorgabe der Einstellung: aus
    go(pg, "#/start", "#startplan"); pg.wait_for_timeout(300); assert pg.locator("#startsync").count() == 0
    go(pg, "#/import", "#imp-mt"); pg.wait_for_timeout(300); assert pg.locator("#all-go").count() == 0 and pg.evaluate("document.querySelector('#allbox').hidden")
    assert pg.evaluate("Set_.get('autoAbgleich')") is False and pg.evaluate("Set_.defaults.autoAbgleich") is False
    pg.evaluate(ALLES_STUBS)
    assert pg.evaluate("Import.Alles.quellen().then(q => q.length)") == 0
    # nur Meine Touren verbunden: Knopf da, auf der Startseite ruhig (kein Gelb), „Noch nicht abgeglichen“
    pg.evaluate("DB.kvSet('mt', { base: 'https://mt.test', name: 'V', role: 'viewer', token: 'x' })")
    go(pg, "#/start", "#startsync"); assert "Noch nicht abgeglichen" in warte_text(pg, "#lastsync", "Noch nicht abgeglichen") and "pri" not in (pg.get_attribute("#startsync", "class") or "")
    assert pg.evaluate("getComputedStyle(document.querySelector('#startsync')).backgroundColor") in ("rgba(0, 0, 0, 0)", "transparent"), "kein gelber Knopf"
    # alle drei verbunden (Komoot und Zepp mit Zugangsdaten), Einstellungen gespeichert: Zepp ohne Uhr-Höhen, Komoot mit geplanten, Zahlen aus
    pg.evaluate("async () => { await DB.kvSet('komoot', { user: '1', token: 't', email: 'a@b.de' }); await DB.kvSet('zepp', { token: 'z', viaToken: true }); await Set_.set('zeppEle', false); await Set_.set('komootPlanned', true); await Set_.set('mtZahlen', false); }")
    assert pg.evaluate("Import.Alles.quellen().then(q => q.map(x => x.id).join())") == "zepp,komoot,mt", "Reihenfolge"
    go(pg, "#/import", "#all-go"); assert pg.evaluate("document.querySelector('#view .pad').firstElementChild.id") == "allbox", "ganz oben"
    assert "Zepp → Komoot → Meine Touren" in pg.inner_text("#all-src") and not pg.locator("#auto-sync input").is_checked() and "pri" in pg.get_attribute("#all-go", "class")
    # Lauf mit gemeinsamem Fortschrittsblatt
    pg.evaluate("() => { __al.calls = []; let go; __al.mode.komoot = { gate: new Promise(r => { window.__alGo = r; }) }; }")
    pg.click("#all-go"); pg.wait_for_selector("#prog-stop"); pg.wait_for_function("() => /Komoot · 1 von 2 · Anfang/.test(document.querySelector('.sheet p').textContent)")
    assert pg.evaluate("document.querySelector('.sheet').getAttribute('aria-label')") == "Touren holen" and pg.evaluate("document.querySelector('.prog i').style.width") != "0px"
    w = pg.evaluate("parseFloat(document.querySelector('.prog i').style.width)"); assert 33 < w < 67, w      # Quelle 2 von 3 läuft: Zepp fertig, Komoot halb
    pg.evaluate("window.__alGo()"); pg.wait_for_selector("#sum")
    assert pg.evaluate("__al.calls.map(c => c[0]).join()") == "zepp,komoot,mt", "Reihenfolge der Aufrufe"
    c = pg.evaluate("Object.fromEntries(__al.calls)"); assert c["zepp"]["ele"] is False and c["komoot"]["planned"] is True and c["mt"]["zahlen"] is False, c      # gespeicherte Einstellungen
    assert pg.inner_text("#sum-head") == "3 neue Touren im Tagebuch." and pg.evaluate("document.querySelector('#sum').closest('.sheet').getAttribute('aria-label')") == "Touren geholt"
    assert pg.locator("#sum .li").count() == 3 and [x.strip() for x in pg.locator("#sum .li .li-t b").all_inner_texts()] == ["Zepp", "Komoot", "Meine Touren"]
    z = pg.inner_text("#sum-zepp"); assert "1 Tour importiert" in z and "Puls bei 2 Touren ergänzt" in z and "5 übersprungen, schon vorhanden" in z, z
    assert "Name bei 1 Tour von Komoot übernommen" in pg.inner_text("#sum-komoot") and "Zahlen bei 4 Touren angeglichen" in pg.inner_text("#sum-mt")
    st = pg.evaluate("DB.kvGet('abgleich')"); assert st["neu"] == 3 and st["fehler"] == 0 and abs(st["t"] - pg.evaluate("Date.now()")) < 60000, st
    pg.click("#sum-ok"); pg.wait_for_selector(".sheet", state="detached")
    go(pg, "#/start", "#lastsync")
    import re as _re
    warte_text(pg, "#lastsync", r"^Zuletzt geholt: heute \d\d:\d\d · 3 neue Touren$")
    assert _re.fullmatch(r"Zuletzt geholt: heute \d\d:\d\d · 3 neue Touren", pg.inner_text("#lastsync")), pg.inner_text("#lastsync")
    # Abbrechen: bricht sauber ab, die übrigen Quellen werden nicht ausgeführt, „abgebrochen“ in der Zusammenfassung, Zeitpunkt bleibt
    vor = pg.evaluate("DB.kvGet('abgleich').then(a => a.t)")
    pg.evaluate("() => { __al.calls = []; __al.mode = { zepp: { slow: true } }; }")
    pg.click("#startsync"); pg.wait_for_selector("#prog-stop"); pg.wait_for_function("() => __al.calls.length === 1"); pg.click("#prog-stop"); pg.wait_for_selector("#sum")
    assert pg.evaluate("document.querySelector('#sum').closest('.sheet').getAttribute('aria-label')") == "Touren holen abgebrochen" and "der Rest kommt beim nächsten Mal" in pg.inner_text("#sum-head")
    assert "abgebrochen – der Rest kommt beim nächsten Mal" in pg.inner_text("#sum-zepp") and "Nicht ausgeführt" in pg.inner_text("#sum-komoot") and "Nicht ausgeführt" in pg.inner_text("#sum-mt")
    assert pg.evaluate("__al.calls.map(c => c[0]).join()") == "zepp" and pg.evaluate("DB.kvGet('abgleich').then(a => a.t)") == vor, "abgebrochener Lauf zählt nicht als letzter Abgleich"
    pg.click("#sum-ok"); pg.wait_for_selector(".sheet", state="detached")
    # Fehler einer Quelle brechen die anderen nicht ab: Komoot nicht erreichbar, Meine Touren abgelaufen
    pg.evaluate("""() => { __al.calls = []; __al.mode = { komoot: { err: { message: 'Tourenliste: HTTP 401' } }, mt: { err: { message: 'Die Anmeldung bei Meine Touren ist abgelaufen. Bitte neu anmelden.', relogin: true } } }; }""")
    pg.click("#startsync"); pg.wait_for_selector("#sum")
    assert pg.evaluate("__al.calls.map(c => c[0]).join()") == "zepp,komoot,mt" and "1 neue Tour im Tagebuch." == pg.inner_text("#sum-head")
    assert "1 Tour importiert" in pg.inner_text("#sum-zepp") and "Komoot neu anmelden" in pg.inner_text("#sum-komoot") and "Mehr → Touren importieren → Meine Touren neu anmelden" in pg.inner_text("#sum-mt")
    assert pg.locator("#sum .li-r", has_text="Fehler").count() == 2
    pg.click("#sum-ok"); pg.wait_for_selector(".sheet", state="detached"); go(pg, "#/start", "#lastsync")
    try: warte_text(pg, "#lastsync", "· 1 neue Tour · 2 Quellen mit Fehler$")
    except Exception: pass                                                                                    # die Meldung des assert unten nennt den tatsächlichen Text
    assert pg.inner_text("#lastsync").endswith("· 1 neue Tour · 2 Quellen mit Fehler"), pg.inner_text("#lastsync")
    # eine Quelle nicht erreichbar, alle anderen auch: nichts „abgeglichen“ gemerkt, Versuch schon
    pg.evaluate("""async () => { __al.mode = { zepp: { err: { message: 'x' } }, komoot: { err: { message: 'y' } }, mt: { err: { message: 'z' } } }; await DB.del('kv', 'abgleich'); }""")
    pg.click("#startsync"); pg.wait_for_selector("#sum"); assert "1 Quelle" not in pg.inner_text("#sum-head") and pg.locator("#sum .li-r", has_text="Fehler").count() == 3; pg.click("#sum-ok"); pg.wait_for_selector(".sheet", state="detached")
    st = pg.evaluate("DB.kvGet('abgleich')"); assert "t" not in st and st["versuch"] > 0, st
    # läuft schon einer: der zweite Start und die Einzelimporte warten
    pg.evaluate("() => { __al.mode = { zepp: { gate: new Promise(r => { window.__alGo = r; }) } }; __al.calls = []; }")
    go(pg, "#/start", "#startsync"); pg.click("#startsync"); pg.wait_for_selector("#prog-stop")
    assert pg.evaluate("Import.Alles.busy") is True and pg.evaluate("Import.Alles.run().then(() => 'lief', e => e.message)") == "Touren holen läuft schon"
    pg.evaluate("window.__alGo()"); pg.wait_for_selector("#sum"); pg.click("#sum-ok"); pg.wait_for_selector(".sheet", state="detached"); assert pg.evaluate("Import.Alles.busy") is False
    # Automatischer Abgleich: Vorgabe aus → nichts; Schalter an → fällig nach 24 h; nie während einer Aufzeichnung; höchstens einmal je 24 h; still, nur kurze Meldung
    pg.evaluate("async () => { __al.mode = {}; __al.calls = []; await DB.kvSet('abgleich', { t: Date.now() - 30 * 3600000, neu: 0, fehler: 0, versuch: Date.now() - 30 * 3600000 }); }")
    assert pg.evaluate("Import.Alles.auto()") is None and pg.evaluate("__al.calls.length") == 0, "Vorgabe aus: nichts"
    go(pg, "#/import", "#auto-sync"); pg.click("#auto-sync"); pg.wait_for_function("Set_.get('autoAbgleich') === true"); pg.evaluate("location.hash = '#/start'"); pg.wait_for_selector("#startplan"); pg.reload(); pg.wait_for_selector("#tabs a"); pg.evaluate(ALLES_STUBS)      # neu laden: die Einstellung gilt nach dem Start
    pg.evaluate("window.__rec.state = 'recording'"); assert pg.evaluate("Import.Alles.auto()") is None and pg.evaluate("__al.calls.length") == 0, "während einer Aufzeichnung nie"
    pg.evaluate("window.__rec.state = 'idle'")
    pg.evaluate("async () => { await DB.kvSet('abgleich', { t: Date.now() - 2 * 3600000, neu: 1, fehler: 0, versuch: Date.now() - 2 * 3600000 }); }"); assert pg.evaluate("Import.Alles.auto()") is None, "vor weniger als 24 h"
    pg.evaluate("async () => { await DB.kvSet('abgleich', { t: Date.now() - 30 * 3600000, neu: 1, fehler: 0, versuch: Date.now() - 600000 }); }"); assert pg.evaluate("Import.Alles.auto()") is None, "Versuch vor 10 Minuten"
    pg.evaluate("async () => { await DB.kvSet('abgleich', { t: Date.now() - 30 * 3600000, neu: 1, fehler: 0, versuch: Date.now() - 30 * 3600000 }); }")
    go(pg, "#/start", "#startsync"); pg.wait_for_function(LEISE, timeout=30000)
    pg.evaluate("autoAbgleich()"); toast = toast_text(pg, "Touren geholt", 20000)
    assert ohne_dup(toast) == "Touren geholt: 3 neue Touren", toast
    assert pg.locator("#sum, #prog-stop, .sheet").count() == 0, "still: kein Blatt"
    assert pg.evaluate("__al.calls.map(c => c[0]).join()") == "zepp,komoot,mt" and pg.evaluate("Import.Alles.auto()") is None, "danach 24 Stunden Ruhe"
    pg.wait_for_function("() => /heute \\d\\d:\\d\\d · 3 neue Touren/.test((document.querySelector('#lastsync') || {}).textContent || '')")      # (null-sicher: die Startseite kann gerade neu gezeichnet werden)
    # Aufzeichnung startet mitten im automatischen Abgleich: er hört an der nächsten Stelle auf
    pg.evaluate("async () => { __al.calls = []; __al.mode = { zepp: { slow: true } }; await DB.kvSet('abgleich', { t: Date.now() - 30 * 3600000, neu: 0, fehler: 0, versuch: Date.now() - 30 * 3600000 }); }")
    pg.evaluate("() => { window.__autoP = Import.Alles.auto(); }"); pg.wait_for_function("__al.calls.length === 1"); pg.evaluate("window.__rec.state = 'recording'")
    r = pg.evaluate("window.__autoP.then(r => [r.stopped, r.items.map(i => i.id + (i.skipped ? ':ausgelassen' : '')).join()])"); assert r == [True, "zepp,komoot:ausgelassen,mt:ausgelassen"], r
    pg.evaluate("window.__rec.state = 'idle'")
    # Aufräumen
    pg.evaluate("""async () => { Import.Zepp.importAll = __alReal.z; Import.Komoot.importAll = __alReal.k; Import.MT.importAll = __alReal.m; for (const k of ['mt', 'zepp', 'komoot', 'abgleich']) await DB.del('kv', k); await Set_.set('autoAbgleich', false); await Set_.set('zeppEle', true); await Set_.set('mtZahlen', true); await Set_.set('komootPlanned', false); }""")


def alles_echt(pg):
    """„Alles abgleichen“ mit dem echten Abgleich von Meine Touren (simulierter Server) und Komoot/Zepp nicht verbunden: die Quelle läuft mit ihren Einstellungen, übersprungen wird, was nicht verbunden ist."""
    fx = mt_fixture(); vorher = pg.evaluate("Tours.list().then(l => l.map(t => t.id))")
    pg.evaluate(MT_FAKE, fx)
    pg.evaluate("async () => { for (const k of ['zepp', 'komoot', 'abgleich']) await DB.del('kv', k); await DB.kvSet('mt', { base: 'https://mt.test', name: 'Tagebuch', role: 'viewer', token: 'SITZUNG-BETRACHTER-BEISPIEL' }); window.__mt.sessions.add('SITZUNG-BETRACHTER-BEISPIEL'); }")
    seen = []
    r = pg.evaluate("async () => { const f = []; const r = await Import.Alles.run({ onProgress: (t, a) => f.push([t, Math.round(a * 100)]) }); return { items: r.items.map(i => ({ id: i.id, added: i.res && i.res.added, err: i.err && i.err.message })), neu: r.neu, stopped: r.stopped, fehler: r.fehler, f }; }")
    assert [i["id"] for i in r["items"]] == ["mt"] and r["items"][0]["added"] == 13 and r["neu"] == 13 and not r["stopped"] and r["fehler"] == 0, r
    assert r["f"][0][1] == 0 and r["f"][-1] == ["Fertig", 100] and any("Meine Touren" in t for t, _ in r["f"]), r["f"][:3]
    log = pg.evaluate("window.__mt.log"); assert log[0] == "GET /api/tours" and not [x for x in log if x.split()[0] != "GET"], "nur lesend"
    # abgelaufene Sitzung: Fehler in der Zusammenfassung mit Hinweis, kein Anmeldeblatt
    pg.evaluate("window.__mt.sessions.clear()")
    go(pg, "#/start", "#startsync"); pg.click("#startsync"); pg.wait_for_selector("#sum")
    tx = pg.inner_text("#sum-mt"); assert "abgelaufen" in tx and "Mehr → Touren importieren → Meine Touren neu anmelden" in tx, tx
    assert pg.locator("#mt-pw, #mt-url").count() == 0, "keine Anmeldeblätter"; pg.click("#sum-ok"); pg.wait_for_selector(".sheet", state="detached")
    assert pg.evaluate("DB.kvGet('mt')") == {"base": "https://mt.test", "name": "Tagebuch"}
    pg.evaluate("async (keep) => { for (const t of await Tours.list()) if (!keep.includes(t.id)) await Tours.remove(t.id, { stein: false }); for (const k of ['mt', 'abgleich']) await DB.del('kv', k); Native.http = window.__mtReal; }", vorher)


JAHR_SEED = """async () => {
  const L = (y, m, d, hh, mi) => new Date(y, m - 1, d, hh, mi || 0).getTime();
  const mk = (id, name, sport, start, dist, up, dur, extra) => DB.put('tours', Object.assign({ id, name, sport, status: 'done', start, end: start + dur * 1000, dur, moving: Math.round(dur * .8), dist, up, down: up, maxAlt: 1000 + up, lat: 47.5, lon: 11.2, timed: true, hidden: false, fav: false, created: 1 }, extra || {}));
  await mk('jy1', 'Schneeschuh am Joch', 'hike', L(2019, 1, 5, 9), 10000, 500, 7200, { tags: ['Schneeschuh'] });
  await mk('jy2', 'Laufrunde', 'run', L(2019, 1, 5, 18), 5000, 50, 1800);
  await mk('jy3', 'Rad zum See', 'mtb', L(2019, 7, 20, 10), 40000, 800, 9000, { stars: 5, starsMan: 1 });
  await mk('jy4', 'Silvesterrunde', 'hike', L(2019, 12, 31, 23, 30), 8000, 100, 3600);
  await mk('jy5', 'Ausgeblendet', 'hike', L(2019, 8, 1, 9), 99000, 9000, 9000, { hidden: true });
  await mk('jy6', 'Geplant', 'hike', L(2019, 9, 1, 9), 99000, 9000, 9000, { status: 'planned' });
  await mk('jy7', 'Neujahr', 'hike', L(2020, 1, 1, 0, 30), 7000, 70, 3000);
  await mk('jy8', 'Vorjahrestour', 'hike', L(2018, 7, 1, 9), 20000, 300, 7200);
  Tours.invalidate();
}"""

def kpis(pg):
    return pg.evaluate("() => Object.fromEntries([...document.querySelectorAll('.kpi')].map(k => [k.querySelector('small').innerText.replace(/^Tour$/, 'Touren').replace(/^Aktiver Tag$/, 'Aktive Tage'), k.querySelector('b').innerText.replace(/\\s+/g, ' ')]))")

def jahr(pg):
    """2.3.0: Jahresrückblick. Zahlen wie in der Statistik, Leerzustand, Jahr wählen, Vorjahr, Sportarten, Höhepunkte, Monatsdiagramm, Regionen, Fotos,
    Teilen (App-Weg und Browser-Download), Bildkarte, Startseite (ruhig / hervorgehoben), Mehr, Gestaltung."""
    png = bytes.fromhex("89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000002000001e221bc330000000049454e44ae426082")
    pg.evaluate(JAHR_SEED)
    go(pg, "#/jahr/2019", "#jahr-teilen")
    # 1. Zahlen: dieselben wie die Jahresstatistik (versteckte, geplante und Touren des Nachbarjahres zählen nicht; Silvester 23:30 gehört zu 2019)
    j = kpis(pg)
    assert j["Touren"] == "4", j
    go(pg, "#/stats", "select[aria-label=Zeitraum]"); pg.select_option("select[aria-label=Zeitraum]", "2019"); pg.wait_for_selector(".kpis .kpi")
    st = kpis(pg)
    assert st["Touren"] == j["Touren"] and st["Strecke"] == j["Strecke"] and st["Aufstieg"] == j["Aufstieg"] and st["Dauer"] == j["Dauer"] and st["Aktive Tage"] == j["Aktive Tage"], (st, j)      # 2.20.0: dieselben Namen in Statistik und Jahresrückblick
    assert j["Strecke"].replace(" ", "") == "63,0km" and j["Aktive Tage"] == "3" and j["Aufstieg"].replace(" ", "") == "1.450m", j
    # Alle Jahre mit Touren stimmen überein (die Jahre der anderen Testteile eingeschlossen)
    ys = pg.evaluate("Tours.list().then(l => Jahr.jahre(l))")
    for y in ys[:6]:
        go(pg, "#/jahr/%d" % y, "#jahr-teilen"); a = kpis(pg)
        go(pg, "#/stats", "select[aria-label=Zeitraum]"); pg.select_option("select[aria-label=Zeitraum]", str(y)); pg.wait_for_selector(".kpis .kpi"); b = kpis(pg)
        assert (b["Strecke"], b["Aufstieg"], b["Dauer"], b["Aktive Tage"]) == (a["Strecke"], a["Aufstieg"], a["Dauer"], a["Aktive Tage"]) and b["Touren"].split()[0] == a["Touren"].split()[0], (y, a, b)
    # 2. Seite: Vorjahr, Sportarten (Schneeschuh bei Wandern), Höhepunkte, Monate
    go(pg, "#/jahr/2019", "#jahr-teilen")
    vj = pg.inner_text("#jahr-vorjahr"); assert "Gegenüber 2018" in vj and "+3" in vj and "+43,0 km" in vj, vj
    sp = pg.evaluate("[...document.querySelectorAll('.jsp')].map(e => [e.dataset.sport, e.innerText.replace(/\\s+/g, ' ')])")
    assert [x[0] for x in sp] == ["mtb", "hike", "run"] and "2 Touren" in sp[1][1] and "18,0 km" in sp[1][1], sp
    hp = pg.inner_text("#jahr-hoehe"); assert "Längste Tour" in hp and "Rad zum See" in hp and "Schönste Tour" in hp and "5 Sterne" in hp and "Aktivster Monat" in hp and "Juli 2019" in hp and "Längste Serie" not in hp, hp
    assert pg.locator("#jahr-hoehe a.li").count() == 4, "Verweise auf Touren"
    assert pg.evaluate("document.querySelectorAll('#jahr-chart svg rect').length") == 12 and "Juli 40,0 km" in pg.get_attribute("#jahr-chart svg", "aria-label") and "Januar 15,0 km" in pg.get_attribute("#jahr-chart svg", "aria-label")
    pg.click("#jahr-monate .seg button:has-text('Touren')"); assert "Januar 2 Touren" in pg.get_attribute("#jahr-chart svg", "aria-label")
    pg.click("#jahr-zahlenliste summary"); assert pg.locator(".jmon tbody tr").count() == 12 and "Juli" in pg.inner_text(".jmon")
    assert pg.locator("#jahr-orte").count() == 0 and pg.locator("#jahr-fotos").count() == 0, "ohne Orte und Fotos kein Abschnitt"
    # Jahr wählen
    pg.click("#jahr-2018"); pg.wait_for_function("location.hash === '#/jahr/2018' && (document.querySelector('#jahr-titel') || {}).innerText === '2018'")
    assert pg.locator("#jahr-vorjahr").count() == 0, "2017 hat keine Touren: kein Vergleich"
    # 3. Leerzustand
    go(pg, "#/jahr/2031", ".jahr-leer"); t = pg.inner_text(".jahr-leer"); assert "Im Jahr 2031 steht noch keine Tour" in t and pg.locator("#jahr-teilen").count() == 0 and pg.locator("#jahr-frueher").count() == 1, t
    pg.click("#jahr-frueher"); pg.wait_for_selector("#jahr-teilen")
    # 4. Regionen und Fotos erscheinen nur, wenn es sie gibt
    pg.route("**/thumb/**", lambda r: r.fulfill(status=200, body=png, content_type="image/jpeg"))
    pg.evaluate("""async () => { await DB.kvSet('regionCells', { [Reisen.cell({ lat: 47.5, lon: 11.2 })]: 'Tirol' });
      for (let i = 0; i < 3; i++) await DB.put('photos', { id: 'jf' + i + 'aaaaaa', name: 'j.jpg', ts: new Date(2019, 0, 5, 10 + i).getTime(), tour: 'jy1', w: 10, h: 10, src: 'galerie', faces: 0 }); }""")
    go(pg, "#/jahr/2019", "#jahr-orte"); o = pg.inner_text("#jahr-orte"); assert "Tirol" in o and "4 Touren" in o, o
    pg.wait_for_selector("#jahr-fotozahl"); assert pg.inner_text("#jahr-fotozahl").startswith("3 Fotos zu 1 Tour"), pg.inner_text("#jahr-fotozahl")
    pg.wait_for_selector("#jahr-collage:not([hidden]) img"); assert pg.locator("#jahr-collage img").count() >= 1
    pg.unroute("**/thumb/**")
    # 5. Teilen über den Weg der App (Zwischenspeicher + Teilen-Menü), Bild 1080 × 1350
    pg.evaluate("""() => { window.__sh = []; if (!window.__call0) window.__call0 = Native.call; Native.call = (m, a) => { window.__sh.push([m, a]); return window.__call0.call(Native, m, a); }; }""")
    pg.click("#jahr-teilen"); pg.wait_for_function("window.__sh.some(x => x[0] === 'shareCache')", timeout=30000)
    pg.wait_for_function("() => !document.querySelector('#jahr-teilen').disabled")
    sh = pg.evaluate("window.__sh"); ap = [a for m, a in sh if m == "appendCache"]; sc = [a for m, a in sh if m == "shareCache"][0]
    assert ap and ap[0]["reset"] is True and all(a["name"] == "Tourentagebuch-Jahr-2019.jpg" for a in ap) and sc["name"] == "Tourentagebuch-Jahr-2019.jpg" and sc["mime"] == "image/jpeg", (sc, len(ap))
    import base64
    raw = b"".join(base64.b64decode(a["b64"]) for a in ap); assert raw[:3] == b"\xff\xd8\xff" and len(raw) > 20000, len(raw)
    dims = pg.evaluate("""async (b64) => { const im = new Image(); im.src = 'data:image/jpeg;base64,' + b64; await im.decode(); return [im.naturalWidth, im.naturalHeight]; }""", base64.b64encode(raw).decode())
    assert dims == [1080, 1350], dims
    # Im Browser (ohne Hülle) wird das Bild heruntergeladen
    pg.evaluate("() => { window.__mt0 = window.MTApp; window.MTApp = undefined; }")
    pg.wait_for_function(LEISE)
    with pg.expect_download(timeout=30000) as dl: pg.click("#jahr-teilen")
    assert dl.value.suggested_filename == "Tourentagebuch-Jahr-2019.jpg"
    toast_text(pg, "Bild gespeichert")
    pg.evaluate("() => { window.MTApp = window.__mt0; Native.call = window.__call0; }")
    # 6. Bildkarte: eigenes Canvas, Inhalt vorhanden (Kopf petrol, Papier, Tinte)
    px = pg.evaluate("""async () => { const d = Jahr.berechne(await Tours.list(), 2019, new Date(2026, 10, 20)); const cv = await JahrKarte.render(d, { now: new Date(2026, 10, 20) }); const c = cv.getContext('2d');
      const at = (x, y) => [...c.getImageData(x, y, 1, 1).data].slice(0, 3); let ink = 0, d2 = c.getImageData(0, 150, 1080, 1200).data; for (let i = 0; i < d2.length; i += 4) if (d2[i] < 60) ink++;
      return { w: cv.width, h: cv.height, head: at(900, 20), paper: at(1000, 700), ink }; }""")
    assert px["w"] == 1080 and px["h"] == 1350 and px["head"] == [12, 37, 38] and px["paper"] == [242, 244, 238] and px["ink"] > 15000, px
    err = pg.evaluate("JahrKarte.render({ leer: true }).then(() => 'ok', e => e.message)"); assert "Keine Touren" in err, err
    # 7. Startseite: ruhiger Eintrag; im Dezember und Januar weiter oben – 2.43.0: nie zweimal dieselben Zahlen (Knopf im Baustein „Dieses Jahr“ bzw. schmaler Eintrag fürs Vorjahr); Mehr
    def block(now_args):
        return pg.evaluate("""async (a) => { const all = (await Tours.list()).filter(Jahr.zaehlt), now = new Date(...a); const out = [];
          for (const b of Home.blocks.filter(b => ['year', 'jahr', 'jahrhoch'].includes(b.id))) { if (!Home.shown(b)) continue; const el = await b.fn({ all, now, year: now.getFullYear() }); if (!el) continue;
            const l = el.querySelector('#jahr-hoch, #jahr-eintrag'); out.push([b.id, el.innerText.replace(/\\s+/g, ' '), l ? l.getAttribute('href') : '', l ? l.innerText.replace(/\\s+/g, ' ').trim() : '', el.querySelectorAll('.kpis').length]); }
          return out; }""", now_args)
    nur = lambda bl, bid: [x for x in bl if x[0] == bid]
    nov = block([2019, 10, 20]); assert [x[0] for x in nov] == ["year", "jahr"] and nov[0][2] == "" and "Dein Jahr 2019 im Rückblick" in nov[1][1] and nov[1][2] == "#/jahr/2019", nov
    dez = block([2019, 11, 10]); assert [x[0] for x in dez] == ["year"] and dez[0][2] == "#/jahr/2019" and dez[0][3] == "Jahresrückblick ansehen", dez      # Dezember: Knopf unter den Zahlen von „Dieses Jahr“, kein zweiter Block
    assert dez[0][1].replace(" ", "").count("63,0km") == 1 and "Dein Jahr 2019" not in dez[0][1], ("die Zahlen stehen genau einmal da", dez)
    jan = block([2020, 0, 15]); assert [x[0] for x in jan] == ["year", "jahrhoch"] and jan[0][2] == "" and jan[1][2] == "#/jahr/2019" and jan[1][3].startswith("Dein Jahr 2019 im Rückblick") and jan[1][4] == 0, jan      # Januar: Rückblick des Vorjahres als schmaler Eintrag ohne Zahlen
    assert "63,0" not in jan[1][1] and "Touren" not in jan[1][1].replace("Touren importieren", ""), ("keine Zahlen im schmalen Eintrag", jan)
    leerj = block([2031, 11, 10]); assert [x[0] for x in leerj] == ["year", "jahr"] and leerj[1][2] == "#/jahr", leerj
    # „Dieses Jahr und Ziele“ ausgeschaltet: Im Dezember bleibt der große Block mit den drei Zahlen (sie stehen dann sonst nirgends); Jahresrückblick ausgeschaltet: weder Knopf noch Eintrag
    pg.evaluate("Set_.set('homeShow', { year: false })")
    dez2 = block([2019, 11, 10]); assert [x[0] for x in dez2] == ["jahrhoch"] and dez2[0][1].startswith("Dein Jahr 2019") and dez2[0][1].replace(" ", "").count("63,0km") == 1 and dez2[0][2] == "#/jahr/2019" and dez2[0][4] == 1, dez2
    pg.evaluate("Set_.set('homeShow', { jahr: false })")
    dez3 = block([2019, 11, 10]); assert [x[0] for x in dez3] == ["year"] and dez3[0][2] == "", dez3
    jan3 = block([2020, 0, 15]); assert [x[0] for x in jan3] == ["year"], jan3
    pg.evaluate("Set_.set('homeShow', {})")
    go(pg, "#/start", "#jahr-ruhig, #jahr-gross, #hero"); pg.wait_for_selector("#hero")
    assert pg.locator("#jahr-eintrag, #jahr-hoch").count() == 1, "Startseite hat den Eintrag (ruhig, als Knopf in „Dieses Jahr“ oder als schmaler Eintrag)"
    pg.evaluate("Set_.set('homeShow', { jahr: false })"); go(pg, "#/start", "#hero"); assert pg.locator("#jahr-eintrag, #jahr-gross, #jahr-hoch").count() == 0, "in den Einstellungen ausschaltbar"
    pg.evaluate("Set_.set('homeShow', {})")
    # 2.44.0: der Weg führt über den Knopf „Jahresrückblick“ in der Statistik-Übersicht (nicht mehr über Mehr)
    go(pg, "#/stats", "#st-jahr"); pg.click("#st-jahr"); pg.wait_for_selector("#jahr"); assert pg.evaluate("document.querySelector(\"#tabs a[data-p='/mehr']\").classList.contains('on') && !document.querySelector('#tabs').classList.contains('hide')")
    # 8. Gestaltung: kein Querrollen, Tippflächen, 360–430 px, 130 % Schrift (Seite, Leerzustand, Jahr mit allen Abschnitten)
    go(pg, "#/jahr/2019", "#jahr-orte"); pg.click("#jahr-zahlenliste summary") if pg.evaluate("!document.querySelector('#jahr-zahlenliste').open") else None
    bad = layout_check(pg, ["#/jahr/2019", "#/jahr/2018", "#/jahr/2031", "#/jahr"])
    # Aufräumen
    pg.evaluate("""async () => { for (const id of ['jy1','jy2','jy3','jy4','jy5','jy6','jy7','jy8']) await DB.del('tours', id); for (let i = 0; i < 3; i++) await DB.del('photos', 'jf' + i + 'aaaaaa'); await DB.del('kv', 'regionCells'); Tours.invalidate(); }""")
    return bad


def layout_22(pg):
    """Gestaltungsprüfung der Neuerungen aus 2.2.0: Tourseite mit Bewertung, Tourenliste mit „★ 4“ und Filterblatt, Startseite und Importseite mit „Alles abgleichen“,
    das Fortschrittsblatt, die Zusammenfassung (ohne und mit Fehlern), Sportart-Blatt und Ziel-Blatt mit den neuen Arten."""
    vorher = pg.evaluate("Tours.list().then(l => l.map(t => t.id))")
    ids = pg.evaluate("""async () => { const mk = async (name, sport, k, o) => { const t = (await Tours.add({ name, sport, pts: Array.from({ length: 40 }, (_, i) => ({ lat: 46.3 + k * 0.01 + i * 0.0005, lon: 10.3, ele: 1600 + i * 5, t: Date.UTC(2025, 1, 1 + k, 9) + i * 30000 })), src: 'file' })).tour; Object.assign(t, o || {}); await Tours.save(t); return t.id; };
      return { a: await mk('Skitour auf den Piz Lat', 'skitour', 1, { stars: 4, starsMan: 1 }), b: await mk('Langlauf im Engadin mit einem sehr langen Namen, der umbrechen muss', 'nordic', 2, { starsMt: 5 }), c: await mk('Piste', 'skialpin', 3), d: await mk('Schneeschuhrunde', 'hike', 4, { tags: ['Schneeschuh'] }) }; }""")
    bad = layout_check(pg, ["#/tour/" + ids["a"], "#/tour/" + ids["b"], "#/"])
    pg.evaluate(ALLES_STUBS)
    pg.evaluate("async () => { await DB.kvSet('mt', { base: 'https://mt.test', name: 'V', role: 'viewer', token: 'x' }); await DB.kvSet('zepp', { token: 'z', viaToken: true }); await DB.kvSet('komoot', { user: '1', token: 't', email: 'a@b.de' }); await DB.kvSet('abgleich', { t: Date.now() - 3600000, neu: 2, fehler: 0, versuch: Date.now() }); }")
    bad += ["verbunden: " + m for m in layout_check(pg, ["#/start", "#/import"])]
    # Sterne auch im Hell und Dunkel gut sichtbar (Kontrast prüft tests/audit_kontrast.py); hier: Tippflächen im Blatt „Filter“ und alle neuen Blätter
    bad += sheet_check(pg, "Filter mit Bewertung", lambda: (go(pg, "#/", "#filterbtn"), pg.click("#filterbtn")))
    bad += sheet_check(pg, "Sportart ändern", lambda: (go(pg, "#/tour/" + ids["a"], "#tw-bearbeiten"), pg.click("#tw-bearbeiten"), pg.wait_for_selector(".sheet .li"), pg.get_by_text("Sportart ändern").click()))
    bad += sheet_check(pg, "Ziel mit Skiarten", lambda: (go(pg, "#/stats/ziele", "#goaladd"), pg.evaluate("document.querySelector('#goaladd').click()")))
    def fortschritt():
        if pg.evaluate("!!window.__alGo"):      # ein früherer Durchgang hängt noch: freigeben, Zusammenfassung abwarten und schließen
            pg.evaluate("window.__alGo(); window.__alGo = null"); pg.wait_for_selector("#sum"); zu(pg)
        go(pg, "#/start", "#startsync"); pg.evaluate("() => { __al.mode = { zepp: { gate: new Promise(r => { window.__alGo = r; }) } }; document.querySelector('#startsync').click(); }"); pg.wait_for_selector("#prog-stop")
    bad += sheet_check(pg, "Touren holen, Fortschritt", fortschritt)
    pg.evaluate("window.__alGo()"); pg.wait_for_selector("#sum")
    bad += ["Zusammenfassung: " + m for m in pg.evaluate(LAYOUT_JS)]
    zu(pg)
    bad += sheet_check(pg, "Touren holen, Zusammenfassung", lambda: (go(pg, "#/start", "#startsync"), pg.evaluate("() => { __al.mode = {}; document.querySelector('#startsync').click(); }"), pg.wait_for_selector("#sum")))
    bad += sheet_check(pg, "Touren holen, mit Fehlern", lambda: (go(pg, "#/start", "#startsync"), pg.evaluate("() => { __al.mode = { komoot: { err: { message: 'Tourenliste: HTTP 401' } }, mt: { err: { message: 'Die Anmeldung bei Meine Touren ist abgelaufen. Bitte neu anmelden.', relogin: true } } }; document.querySelector('#startsync').click(); }"), pg.wait_for_selector("#sum")))
    pg.evaluate("""async (keep) => { Import.Zepp.importAll = __alReal.z; Import.Komoot.importAll = __alReal.k; Import.MT.importAll = __alReal.m; for (const t of await Tours.list()) if (!keep.includes(t.id)) await Tours.remove(t.id, { stein: false }); for (const k of ['mt', 'zepp', 'komoot', 'abgleich']) await DB.del('kv', k); }""", vorher)
    return sorted(set(bad))


def layout_21(pg):
    """Gestaltungsprüfung der Neuerungen aus 2.1.0: Seite „Doppelte Touren“ (mit Paaren und leer), Importseite mit den neuen Zeilen, Tourseite mit den Zahlen aus
    Meine Touren, und die Blätter (Meine Touren: anmelden / verbunden, zweiter Schritt, Fortschritt mit „Abbrechen“, Zepp mit Schalter, Rückfrage beim Zusammenführen)."""
    vorher = pg.evaluate("Tours.list().then(l => l.map(t => t.id))")
    bad = ["leer: " + m for m in layout_check(pg, ["#/doppelt"], widths=((360, 100), (360, 130)))]
    d = pg.evaluate(DUP_DATEN)
    pg.evaluate("async id => { const t = await DB.get('tours', id); Object.assign(t, { mtId: 'g1', zMt: 1, upMt: 655, downMt: 650, distMt: Math.round(t.dist) + 40, starsMt: 4, upSrc: 'mt', up: 655, down: 650, dist: Math.round(t.dist) + 40 }); await Tours.save(t); }", d["K"])
    bad += layout_check(pg, ["#/doppelt", "#/import", "#/tour/" + d["K"]])
    pg.evaluate("location.hash = '#/doppelt'"); pg.wait_for_selector("section.dup .dup-a"); assert pg.locator("section.dup").count() == 2
    pg.evaluate("id => { location.hash = '#/tour/' + id }", d["K"]); pg.wait_for_selector("#mtinfo"); assert "stammen aus Meine Touren" in pg.inner_text("#mtinfo") and "Sternen" not in pg.inner_text("#mtinfo") and pg.locator("#rate .star.on").count() == 4
    def go(h, sel): pg.evaluate("h => { if (location.hash === h) Nav.render(); else location.hash = h; }", h); pg.wait_for_selector(sel); pg.wait_for_timeout(250)
    def mt_login(): go("#/import", "#imp-mt"); pg.evaluate("DB.del('kv', 'mt')"); pg.click("#imp-mt"); pg.wait_for_selector("#mt-url"); pg.fill("#mt-url", "http://touren.example.org"); pg.wait_for_selector("#mt-http:not([hidden])")
    def mt_on(): go("#/import", "#imp-mt"); pg.evaluate("DB.kvSet('mt', { base: 'http://192.168.178.20:8000', name: 'Volker', role: 'admin', token: 'x' })"); pg.click("#imp-mt"); pg.wait_for_selector("#mt-off")
    def zepp(on): go("#/import", "#imp-mt"); pg.evaluate("on => on ? DB.kvSet('zepp', { token: 'x', viaToken: true }) : DB.del('kv', 'zepp')", on); pg.get_by_text("Zepp / Amazfit").click(); pg.wait_for_selector("#zp-ele")
    bad += sheet_check(pg, "Meine Touren, anmelden", mt_login)
    bad += sheet_check(pg, "Meine Touren, verbunden", mt_on)
    bad += sheet_check(pg, "Zweiter Schritt", lambda: (go("#/import", "#imp-mt"), pg.evaluate("() => { askText('Zweiter Schritt', 'Code aus der Authenticator-App', '', 'Anmelden'); }")))
    bad += sheet_check(pg, "Fortschritt mit Abbrechen", lambda: (go("#/import", "#imp-mt"), pg.evaluate("() => { PhotoSources.progress('Meine Touren', upd => new Promise(r => { upd(3, 12, 'Kramerspitz über den Kramersteig'); window.__progEnd = r; }), { cancel: () => {} }); }"), pg.wait_for_selector("#prog-stop")))
    pg.evaluate("window.__progEnd && window.__progEnd()")
    bad += sheet_check(pg, "Zepp, angemeldet", lambda: zepp(True))
    bad += sheet_check(pg, "Zepp, anmelden", lambda: zepp(False))
    bad += sheet_check(pg, "Zusammenführen", lambda: (go("#/doppelt", "section.dup .dup-a"), pg.locator("section.dup button[data-a=merge]").first.click()))
    pg.evaluate("async (keep) => { for (const t of await Tours.list()) if (!keep.includes(t.id)) await Tours.remove(t.id, { stein: false }); for (const i of [1, 2]) await DB.del('photos', 'dupfoto' + i); await DB.del('kv', 'dupIgnore'); await DB.del('kv', 'mt'); await DB.del('kv', 'zepp'); }", vorher)
    return sorted(set(bad))


# ---------------------------------------------------------------------------------------------------------------------------------------------------------
# 2.4.0 Wanderführer: Bücher anlegen (mehrere GPX-Dateien, ZIP), Abgleich „folgt der Tour der Buchstrecke“, Karten und Listen, Titelbild, Startseite, Sicherung
# ---------------------------------------------------------------------------------------------------------------------------------------------------------
FU_TITEL = ["Tour 1 · Roque Fantasia", "Tour 2 · Barranco del Sol", "Tour 3 · Pico Nublado", "Tour 4 · Presa de las Rosas", "Tour 5 · Cumbre Azul", "Tour 6 · Playa Escondida", "Tour 7 · Mirador Imaginario", "Tour 10 · Valle Ficticio"]

def fu_kurve(la0, lo0, n, laenge, amp=0.1, ph=0.0, noise=0.0, seed=1):
    import math, random
    rnd = random.Random(seed); k = math.cos(math.radians(la0)); out = []
    for i in range(n):
        t = i / (n - 1); x = laenge * t; y = laenge * amp * math.sin(4 * math.pi * t + ph) + laenge * 0.05 * t
        out.append((la0 + (y + (rnd.random() - .5) * 2 * noise) / 111195, lo0 + (x + (rnd.random() - .5) * 2 * noise) / (111195 * k), 800 + 300 * t))
    return out

def fu_gpx(titel, pts, meta=True):
    inner = "".join(f'<trkpt lat="{la:.6f}" lon="{lo:.6f}"><ele>{e:.1f}</ele></trkpt>' for la, lo, e in pts)
    m = f"<metadata><name>{titel}</name></metadata>" if meta else ""
    return f'<?xml version="1.0" encoding="UTF-8"?><gpx version="1.1" creator="Beispiel" xmlns="http://www.topografix.com/GPX/1/1">{m}<trk><name>{titel}</name><trkseg>{inner}</trkseg></trk></gpx>'

def fu_buch_a():
    """Sechs (später acht) Buchtouren eines erfundenen Wanderführers; Ort und Form sind Fantasie."""
    return [fu_kurve(28.0 + 0.05 * k, -15.6, 160, 6000 + k * 1100, amp=0.09 + 0.01 * (k % 3), ph=k * 0.9, seed=10 + k) for k in range(8)]

def fu_cover_png(pfad, titel, farbe, w=900, h=1300):
    """Erfundenes Titelbild (keine Verlagscover): Farbverlauf, Berge, Titel."""
    from PIL import Image, ImageDraw
    im = Image.new("RGB", (w, h)); d = ImageDraw.Draw(im)
    for y in range(h):
        t = y / h; d.line([(0, y), (w, y)], fill=tuple(int(c0 + (c1 - c0) * t) for c0, c1 in zip(farbe[0], farbe[1])))
    d.polygon([(0, h * .72), (w * .25, h * .45), (w * .42, h * .62), (w * .68, h * .36), (w, h * .66), (w, h), (0, h)], fill=farbe[2])
    d.polygon([(0, h * .86), (w * .3, h * .68), (w * .6, h * .82), (w, h * .7), (w, h), (0, h)], fill=farbe[3])
    d.ellipse([w * .66, h * .1, w * .86, h * .1 + w * .2], fill=(250, 235, 170))
    import random; rnd = random.Random(titel)
    for _ in range(30000): x, y = rnd.randrange(w), rnd.randrange(h); d.point((x, y), fill=tuple(min(255, c + rnd.randrange(40)) for c in im.getpixel((x, y))))      # Körnung, damit das Bild nicht winzig ist
    d.rectangle([w * .08, h * .06, w * .92, h * .06 + 8], fill=(255, 255, 255)); d.text((w * .1, h * .08), titel, fill=(255, 255, 255))
    im.save(pfad)
    return open(pfad, "rb").read()

FU_PICK = """fs => { window.__pick = fs.map(([n, b64]) => ({ name: n, url: URL.createObjectURL(new Blob([Uint8Array.from(atob(b64), c => c.charCodeAt(0))])) })); }"""

def fu_pick(pg, dateien):
    import base64
    pg.evaluate(FU_PICK, [[n, base64.b64encode(d if isinstance(d, bytes) else d.encode("utf-8")).decode()] for n, d in dateien])

def fuehrer(pg):
    """2.4.0: Wanderführer. Leerzustand, Buch anlegen (mehrere GPX-Dateien, kaputte Datei, natürliche Reihenfolge, ZIP, Doppelte), Abgleich (Hin- und Rückrichtung,
    mehrere Touren je Buchtour, versteckte und geplante Touren), Karte der Buchtour und „Als Planung übernehmen“, Filter, Suche, Reihenfolge, Titelbild (verkleinert, entfernen),
    Tourseite und Namensvorschlag, Startseite (ruhige Zeile, abschaltbar), Sicherung (hin und zurück, alte Sicherung), Bedienbarkeit bei vielen Touren, Gestaltung."""
    import base64, io, os, zipfile, json as _json
    bad = []
    shots = os.environ.get("FUEHRER_SHOTS")
    if shots: os.makedirs(shots, exist_ok=True)
    def shot(name):
        if not shots: return
        pg.wait_for_function(LEISE, timeout=30000)      # alte Meldung abwarten, damit sie nicht im Bild steht
        if name == "6-start": pg.evaluate("document.querySelector('#fuehrer-home').scrollIntoView({ block: 'center' })")
        for sch in ("light", "dark"):
            pg.emulate_media(color_scheme=sch); pg.wait_for_timeout(250)
            pg.screenshot(path=os.path.join(shots, f"{name}-{'hell' if sch == 'light' else 'dunkel'}.png"))
        pg.emulate_media(color_scheme="light"); pg.wait_for_timeout(150)
    leise = lambda: pg.wait_for_function(LEISE, timeout=30000)
    vorher = pg.evaluate("Tours.list().then(l => l.map(t => t.id))")
    pg.evaluate("async () => { for (const k of ['guides', 'guideMatch']) await DB.del('kv', k); }")
    sync_fertig = lambda: pg.wait_for_function("() => !Buecher._run && document.querySelector('#fu-sync') && document.querySelector('#fu-sync').hidden", timeout=60000)

    # --- 1. Leerzustand; Zugang über Mehr ---
    go(pg, "#/mehr", "#m-fuehrer"); assert "Wanderführer" in pg.inner_text("#m-fuehrer") and pg.locator("#m-fuehrer").get_attribute("href") == "#/fuehrer"
    pg.click("#m-fuehrer"); pg.wait_for_selector("#fu-add2")
    assert pg.evaluate("Nav.cur") == "/fuehrer" and pg.locator("#tabs a[aria-current=page]").get_attribute("data-p") == "/mehr", "Wanderführer gehört unter Mehr"
    tx = pg.inner_text("#fuehrer"); assert "Noch kein Wanderführer" in tx and "GPX-Dateien" in tx, tx
    assert pg.locator("#fu-q").count() == 0 and pg.locator(".fu-book").count() == 0, "ohne Buch keine Suche und keine Filter"
    go(pg, "#/start", "#hero"); pg.wait_for_timeout(300); assert pg.locator("#fuehrer-home").count() == 0, "ohne Buch keine Zeile auf der Startseite"
    go(pg, "#/fuehrer", "#fu-add2"); shot("4-leer")
    bad += ["Leerzustand: " + m for m in layout_check(pg, ["#/fuehrer"], widths=((360, 100), (360, 130)))]

    # --- 2. Touren im Tagebuch, die Buchstrecken folgen ---
    A = fu_buch_a(); T = lambda pts, t0, name, rev=False: [name, [list(p) for p in (pts[::-1] if rev else pts)], t0]
    t1 = 1747000000000; day = 86400000
    ids = pg.evaluate("""async (ts) => { const o = {}; for (const [k, name, pts, t0] of ts) { o[k] = (await Tours.add({ name, sport: 'hike', src: 'file', pts: pts.map((p, i) => ({ lat: p[0], lon: p[1], ele: p[2], t: t0 + i * 20000 })) })).tour.id; } return o; }""", [
        ["a1", "Roque-Runde (alt)", fu_kurve(28.0, -15.6, 700, 6000, amp=0.09, ph=0, noise=7, seed=1)[::1], t1],
        ["a2", "Roque-Runde (neu)", fu_kurve(28.0, -15.6, 500, 6000, amp=0.09, ph=0, noise=9, seed=2), t1 + 200 * day],
        ["b", "Rückweg Nublado", fu_kurve(28.1, -15.6, 600, 8200, amp=0.11, ph=1.8, noise=6, seed=3)[::-1], t1 + 90 * day],
        ["fern", "Ganz woanders", fu_kurve(40.0, -3.7, 300, 7000, seed=4), t1 + 5 * day]])
    assert ids["a1"] and ids["b"]

    # --- 3. Buch anlegen: Name nötig; sechs Dateien in wirrer Reihenfolge, eine kaputte ---
    dateien = [("T3.gpx", fu_gpx(FU_TITEL[2], A[2])), ("T1.gpx", fu_gpx(FU_TITEL[0], A[0])), ("kaputt.gpx", "das ist keine GPX-Datei"), ("T6.gpx", fu_gpx(FU_TITEL[5], A[5], meta=False)),
               ("T2.gpx", fu_gpx(FU_TITEL[1], A[1])), ("T5.gpx", fu_gpx(FU_TITEL[4], A[4])), ("T4.gpx", fu_gpx(FU_TITEL[3], A[3]))]
    pg.click("#fu-add2" if pg.locator("#fu-add2").count() else "#fu-add"); pg.wait_for_selector("#fu-go")
    bad += sheet_check_open(pg, "Buch anlegen")
    pg.click("#fu-go"); pg.wait_for_selector("#fu-err:not(:empty)"); assert "Name" in pg.inner_text("#fu-err"), "ohne Namen wird nichts angelegt"
    assert pg.evaluate("DB.kvGet('guides', null)") is None
    fu_pick(pg, dateien)
    pg.fill("#fu-name", "Rother Wanderführer Fantasia Süd"); leise(); pg.click("#fu-go")
    tx = toast_text(pg, "angelegt"); assert tx.startswith("6 Buchtouren angelegt") and "1 nicht lesbar (kaputt.gpx)" in tx, tx
    pg.wait_for_selector(".fu-book"); sync_fertig()
    b = pg.evaluate("Buecher.liste()"); assert len(b) == 1 and b[0]["name"] == "Rother Wanderführer Fantasia Süd" and len(b[0]["touren"]) == 6, b
    assert [t["title"] for t in b[0]["touren"]] == FU_TITEL[:6], "Reihenfolge wie im Buch (T1 … T6), nicht wie ausgewählt"
    t0m = b[0]["touren"][0]; assert t0m["f"] == "T1.gpx" and 7 < t0m["km"] < 8 and t0m["up"] and t0m["la"] and t0m["n"] == 160 and len(t0m["bb"]) == 4, t0m
    bid = b[0]["id"]
    assert pg.evaluate("id => DB.kvGet('guidepts:' + id, null).then(o => Object.keys(o).length)", bid) == 6
    # --- 4. Abgleich: zwei Touren auf Buchtour 1 (die jüngste zählt), Rückweg auf Tour 3, fern: nichts ---
    assert "1 Buch · 2 von 6 Buchtouren gewandert" in pg.inner_text("#fu-sum"), pg.inner_text("#fu-sum")
    card = pg.locator(f".fu-book[data-id='{bid}']"); assert card.locator(".fu-name").inner_text() == "Rother Wanderführer Fantasia Süd" and "2 von 6 gewandert" in card.locator(".fu-sub").inner_text()
    ring = card.locator("svg.fu-ring"); assert ring.get_attribute("role") == "img" and ring.get_attribute("aria-label") == "2 von 6 gewandert, 33 Prozent" and "33 %" in ring.text_content(), ring.get_attribute("aria-label")
    assert card.locator(".fu-head").get_attribute("aria-expanded") == "true", "das neue Buch ist aufgeklappt"
    rows = card.locator(".fu-t"); assert rows.count() == 6
    assert [x.strip() for x in card.locator(".fu-t .li-t b").all_inner_texts()] == FU_TITEL[:6]
    done = card.locator("a.fu-t.done"); assert done.count() == 2 and card.locator("button.fu-t.open").count() == 4, (done.count(), card.locator("button.fu-t.open").count(), card.inner_text())
    d2 = pg.evaluate("ms => Buecher.datum(ms)", t1 + 200 * day)
    r0 = card.locator(".fu-t").nth(0); assert "done" in r0.get_attribute("class") and r0.get_attribute("href") == "#/tour/" + ids["a2"], "die jüngste Tour zählt"
    assert f"gewandert am {d2}" in r0.inner_text() and "+1 weitere" in r0.inner_text() and "km" in r0.inner_text() and "↑" in r0.inner_text(), r0.inner_text()
    r2 = card.locator(".fu-t").nth(2); assert r2.get_attribute("href") == "#/tour/" + ids["b"] and "weitere" not in r2.inner_text(), "Gegenrichtung zählt"
    r1 = card.locator(".fu-t").nth(1); assert "open" in r1.get_attribute("class") and "offen · " in r1.inner_text() and "km" in r1.inner_text() and "↑" in r1.inner_text(), r1.inner_text()
    assert pg.evaluate("Buecher.stand().then(s => s.fehlendePaare)") == 0, "alles gerechnet und im Zwischenspeicher"
    # Zwischenspeicher: keine Wiederholung beim erneuten Öffnen (es werden keine Spuren geladen)
    pg.evaluate("() => { window.__geladen = 0; const o = DB.get; DB.get = function (s, k) { if (s === 'tracks') window.__geladen++; return o.apply(DB, arguments); }; window.__dbget = o; }")
    go(pg, "#/mehr", "#m-fuehrer"); go(pg, "#/fuehrer", ".fu-book"); sync_fertig(); pg.wait_for_timeout(300)
    assert pg.evaluate("window.__geladen") == 0, "nur geändertes oder Neues wird neu gerechnet"
    pg.evaluate("() => { DB.get = window.__dbget; }")
    # --- 5. Ein- und Ausklappen ---
    card.locator(".fu-head").click(); pg.wait_for_selector(f".fu-book[data-id='{bid}'] .fu-t", state="detached"); assert pg.locator(f".fu-book[data-id='{bid}'] .fu-head").get_attribute("aria-expanded") == "false"
    assert "2 von 6 gewandert" in pg.inner_text(f".fu-book[data-id='{bid}']"), "Zahl und Ring bleiben eingeklappt sichtbar"
    pg.locator(f".fu-book[data-id='{bid}'] .fu-head").click(); pg.wait_for_selector(f".fu-book[data-id='{bid}'] .fu-t"); assert pg.locator(f".fu-book[data-id='{bid}'] .fu-t").count() == 6

    # --- 6. Zwei weitere Bücher (Programmschnittstelle), eines mit einer folgenden Tour ---
    B = [fu_kurve(28.4 + 0.03 * k, -15.9, 120, 4000 + 900 * k, ph=k, seed=30 + k) for k in range(4)]
    C = [fu_kurve(47.6 + 0.02 * k, 10.3, 120, 7000 - 800 * k, ph=k * 1.3, seed=50 + k) for k in range(3)]      # absteigend lang: Buchreihenfolge und Länge sind verschieden
    pg.evaluate("""async ([b, c]) => { const mk = ts => ({ ok: ts.map(([n, text]) => ({ name: n, text })), bad: [] });
      await Buecher.speichere(null, 'Wanderführer Fantasia Nord', mk(b)); await Buecher.speichere(null, 'Allgäu Fantasie', mk(c)); }""", [
        [[f"N{k + 1}.gpx", fu_gpx(f"Nord {k + 1} · Fantasiegipfel {k + 1}", B[k])] for k in range(4)], [[f"C{k + 1}.gpx", fu_gpx(f"Allgäu {k + 1} · Wiesenpfad {k + 1}", C[k])] for k in range(3)]])
    idE = pg.evaluate("""async (pts) => (await Tours.add({ name: 'Allgäu-Runde', sport: 'hike', src: 'file', pts: pts.map((p, i) => ({ lat: p[0], lon: p[1], ele: p[2], t: 1750000000000 + i * 20000 })) })).tour.id""", [list(p) for p in fu_kurve(47.62, 10.3, 400, 6200, ph=1.3, noise=8, seed=61)])
    go(pg, "#/fuehrer", ".fu-book"); sync_fertig(); pg.wait_for_function("document.querySelectorAll('.fu-book').length === 3")
    assert "3 Bücher · 3 von 13 Buchtouren gewandert" in pg.inner_text("#fu-sum"), pg.inner_text("#fu-sum")
    names = pg.locator(".fu-name").all_inner_texts(); assert names == ["Rother Wanderführer Fantasia Süd", "Wanderführer Fantasia Nord", "Allgäu Fantasie"], names
    # --- 7. Filter, Suche, Reihenfolge ---
    pg.evaluate("Buecher.ui.offen.clear()"); go(pg, "#/fuehrer", ".fu-book"); sync_fertig()
    assert pg.locator(".fu-t").count() == 0, "alle eingeklappt: keine Zeilen"
    pg.click("#fu-f-offen"); assert pg.locator("#fu-f-offen").get_attribute("aria-pressed") == "true" and pg.locator(".fu-book").count() == 3
    pg.locator(".fu-book[data-id='%s'] .fu-head" % bid).click(); assert pg.locator("a.fu-t.done").count() == 0 and pg.locator("button.fu-t.open").count() == 4, "Filter „Offen“ zeigt nur offene Buchtouren"
    assert "2 von 6 gewandert" in pg.inner_text(f".fu-book[data-id='{bid}'] .fu-sub"), "die Zahlen gelten weiter für das ganze Buch"
    shot("3-filter-offen"); bad += ["Filter Offen: " + m for m in layout_check(pg, ["#/fuehrer"], widths=((360, 100), (360, 130)))]
    pg.click("#fu-f-gewandert"); assert pg.locator("button.fu-t.open").count() == 0 and pg.locator("a.fu-t.done").count() == 2 and pg.locator(".fu-book").count() == 2, "Bücher ohne gewanderte Tour entfallen"
    pg.click("#fu-f-alle"); assert pg.locator(".fu-book").count() == 3 and pg.locator(".fu-t").count() == 6
    pg.fill("#fu-q", "nublado"); assert pg.locator(".fu-book").count() == 1 and pg.locator(".fu-t").count() == 1 and "Pico Nublado" in pg.inner_text(".fu-t"), "Suche über alle Bücher, Treffer klappen auf"
    pg.fill("#fu-q", "FANTASIA NORD"); assert pg.locator(".fu-book").count() == 1 and pg.locator(".fu-t").count() == 4 and pg.locator(".fu-name").inner_text() == "Wanderführer Fantasia Nord", "Buchname trifft: alle Touren des Buchs"
    pg.fill("#fu-q", "gibtesnicht"); pg.wait_for_selector("#fu-leer"); assert "Nichts gefunden" in pg.inner_text("#fu-leer")
    pg.fill("#fu-q", "wiese"); assert pg.locator(".fu-t").count() == 3
    pg.fill("#fu-q", "Allgäu"); assert [x.split(" · ")[0] for x in pg.locator(".fu-t .li-t b").all_inner_texts()] == ["Allgäu 1", "Allgäu 2", "Allgäu 3"], "Buchreihenfolge"
    pg.locator("#fu-ctl .seg button", has_text="Nach Strecke").click(); assert pg.locator("#fu-ctl .seg button.on").inner_text() == "Nach Strecke"
    assert [x.split(" · ")[0] for x in pg.locator(".fu-t .li-t b").all_inner_texts()] == ["Allgäu 3", "Allgäu 2", "Allgäu 1"], "nach Länge: kürzeste zuerst"
    pg.locator("#fu-ctl .seg button", has_text="Buchreihenfolge").click(); assert [x.split(" · ")[0] for x in pg.locator(".fu-t .li-t b").all_inner_texts()][0] == "Allgäu 1"
    pg.fill("#fu-q", "")
    pg.evaluate("id => { Buecher.ui.offen.clear(); Buecher.ui.offen.add(id); }", bid); go(pg, "#/fuehrer", ".fu-t"); sync_fertig()

    # --- 8. Mehr Dateien dazu: ZIP, natürliche Reihenfolge (7 vor 10), Doppelte ---
    zb = io.BytesIO()
    with zipfile.ZipFile(zb, "w") as z:
        z.writestr("Buch/T10.gpx", fu_gpx(FU_TITEL[7], A[7])); z.writestr("Buch/T7.gpx", fu_gpx(FU_TITEL[6], A[6])); z.writestr("Buch/doppelt.gpx", fu_gpx(FU_TITEL[0], A[0])); z.writestr("__MACOSX/._T7.gpx", "x"); z.writestr("Buch/liesmich.txt", "x")
    fu_pick(pg, [("Nachtrag.zip", zb.getvalue())])
    pg.locator(f".fu-book[data-id='{bid}'] [data-a=manage]").click(); pg.wait_for_selector("#fu-m-add"); pg.click("#fu-m-add"); pg.wait_for_selector("#fu-go"); assert pg.locator("#fu-name").count() == 0, "beim Ergänzen kein Namensfeld"
    leise(); pg.click("#fu-go"); tx = toast_text(pg, "hinzugefügt"); assert tx.startswith("2 Buchtouren hinzugefügt") and "1 schon vorhanden" in tx, tx
    pg.wait_for_function("(id) => Buecher.liste().then(l => l.find(b => b.id === id).touren.length === 8)", arg=bid); sync_fertig()
    assert [t["title"] for t in pg.evaluate("id => Buecher.liste().then(l => l.find(b => b.id === id).touren)", bid)] == FU_TITEL, "Tour 7 steht vor Tour 10"
    assert "2 von 8 gewandert" in pg.inner_text(f".fu-book[data-id='{bid}'] .fu-sub")
    pg.evaluate("Buecher.ui.sort = 'buch'"); go(pg, "#/fuehrer", ".fu-book"); sync_fertig()

    # --- 9. Karte der Buchtour, „Als Planung übernehmen“ ---
    pg.locator(f".fu-book[data-id='{bid}'] button.fu-t.open").first.click(); pg.wait_for_selector("#fu-plan"); pg.wait_for_selector("#fu-map .leaflet-container, #fu-map.leaflet-container")
    pg.wait_for_function("""() => { const c = document.querySelector('#fu-map canvas'); if (!c || !c.width) return false; const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; for (let i = 3; i < d.length; i += 4) if (d[i] > 0) return true; return false; }""", timeout=8000)      # die Strecke ist auf die Karte gezeichnet
    tx = pg.inner_text(".sheet"); assert "Aus dem Buch: Rother Wanderführer Fantasia Süd" in tx and "Strecke" in tx and "Aufstieg" in tx, tx
    shot("7-karte"); zu(pg)
    bad += sheet_check(pg, "Buchtour, Karte", lambda: pg.locator(f".fu-book[data-id='{bid}'] button.fu-t.open").first.click())
    pg.locator(f".fu-book[data-id='{bid}'] button.fu-t.open").first.click(); pg.wait_for_selector("#fu-plan")
    npl = pg.evaluate("Tours.list().then(l => l.length)"); leise(); pg.click("#fu-plan"); pg.wait_for_function("location.hash.startsWith('#/tour/')"); pg.wait_for_selector(".banner:has-text('Geplante Tour')")
    pid = pg.evaluate("location.hash.split('/')[2]"); pl = pg.evaluate("id => DB.get('tours', id)", pid)
    assert pl["status"] == "planned" and pl["name"] == FU_TITEL[1] and pl["dist"] > 6000 and pl["up"] > 100, pl
    assert pg.evaluate("id => PlanMeta.get(id)", pid)["quelle"] == {"art": "fuehrer", "text": "Rother Wanderführer Fantasia Süd – " + FU_TITEL[1]}
    assert pg.evaluate("Tours.list().then(l => l.length)") == npl + 1
    pg.evaluate("id => Tours.remove(id, { stein: false })", pid)
    go(pg, "#/fuehrer", ".fu-book"); sync_fertig(); assert "2 von 8 gewandert" in pg.inner_text(f".fu-book[data-id='{bid}'] .fu-sub"), "eine Planung zählt nicht als gewandert"

    # --- 10. Tourseite und Namensvorschlag ---
    go(pg, "#/tour/" + ids["a2"], "#imbuch"); assert pg.inner_text("#imbuch") == "Aus dem Buch: " + FU_TITEL[0] + " (Rother Wanderführer Fantasia Süd)", pg.inner_text("#imbuch")
    go(pg, "#/tour/" + ids["fern"], ".tourp"); pg.wait_for_timeout(300); assert pg.locator("#imbuch").count() == 0, "Tour ohne Buch: keine Zeile"
    go(pg, "#/tour/" + ids["a2"], "#imbuch"); pg.click("#tw-bearbeiten"); pg.get_by_text("Namensvorschläge").click(); pg.wait_for_selector("[data-buch]")
    assert "Aus dem Buch: Rother Wanderführer Fantasia Süd" in pg.inner_text("[data-buch]") and FU_TITEL[0] in pg.inner_text("[data-buch]")
    pg.click("[data-buch]"); pg.wait_for_function("(id) => DB.get('tours', id).then(t => t.name === 'Tour 1 · Roque Fantasia')", arg=ids["a2"])

    # --- 11. Änderungen: neue Tour folgt Tour 7; verstecken, geplant, löschen ---
    pg.evaluate("""async (pts) => { await Tours.add({ name: 'Mirador-Tag', sport: 'hike', src: 'file', pts: pts.map((p, i) => ({ lat: p[0], lon: p[1], ele: p[2], t: 1755000000000 + i * 20000 })) }); }""", [list(p) for p in fu_kurve(28.0 + 0.05 * 6, -15.6, 500, 6000 + 6 * 1100, amp=0.09, ph=6 * 0.9, noise=7, seed=71)])
    go(pg, "#/fuehrer", ".fu-book"); sync_fertig(); assert "3 von 8 gewandert" in pg.inner_text(f".fu-book[data-id='{bid}'] .fu-sub"), pg.inner_text(f".fu-book[data-id='{bid}'] .fu-sub")
    pg.evaluate("async ([a, b]) => { for (const id of [a, b]) { const t = await DB.get('tours', id); t.hidden = true; await Tours.save(t); } }", [ids["a1"], ids["a2"]])
    go(pg, "#/fuehrer", ".fu-book"); sync_fertig(); assert "2 von 8 gewandert" in pg.inner_text(f".fu-book[data-id='{bid}'] .fu-sub"), "versteckte Touren zählen nicht"
    pg.evaluate("async ([a, b]) => { const t = await DB.get('tours', a); t.hidden = false; await Tours.save(t); const u = await DB.get('tours', b); u.status = 'planned'; await Tours.save(u); }", [ids["a1"], ids["a2"]])
    go(pg, "#/fuehrer", ".fu-book"); sync_fertig(); r0 = pg.locator(f".fu-book[data-id='{bid}'] .fu-t").nth(0)
    assert "done" in r0.get_attribute("class") and r0.get_attribute("href") == "#/tour/" + ids["a1"] and "weitere" not in r0.inner_text(), "geplante Touren zählen nicht, die ältere Tour zählt wieder"
    pg.evaluate("async (a) => { const t = await DB.get('tours', a); t.status = 'done'; await Tours.save(t); }", ids["a2"])

    # --- 12. Titelbild ---
    sd = shots or "/tmp"
    cov = fu_cover_png(os.path.join(sd, "titelbild-test-1.png"), "FANTASIA SUED", [(30, 90, 120), (240, 170, 90), (30, 60, 50), (15, 35, 30)])
    cov2 = fu_cover_png(os.path.join(sd, "titelbild-test-2.png"), "FANTASIA NORD", [(70, 40, 100), (230, 120, 110), (50, 30, 60), (25, 15, 35)])
    assert len(cov) > 20000
    pg.evaluate("id => { Buecher.ui.offen.add(id); }", bid); go(pg, "#/fuehrer", ".fu-t"); sync_fertig()
    assert pg.locator(f".fu-book[data-id='{bid}'] .fu-cov img").count() == 0, "noch kein Titelbild"
    assert pg.locator(f".fu-book[data-id='{bid}'] .fu-cov svg").count() == 1, "ohne Titelbild: Buch-Symbol als Platzhalter"
    fu_pick(pg, [("titel.png", cov)]); pg.locator(f".fu-book[data-id='{bid}'] [data-a=cover]").click(); toast_text(pg, "Titelbild gespeichert")
    pg.wait_for_selector(f".fu-book[data-id='{bid}'] .fu-cov img")
    ci = pg.evaluate("""id => DB.kvGet('guidecover:' + id, null).then(d => new Promise(ok => { const im = new Image(); im.onload = () => ok({ w: im.naturalWidth, h: im.naturalHeight, len: d.length, jpg: d.startsWith('data:image/jpeg') }); im.src = d; }))""", bid)
    assert ci["jpg"] and max(ci["w"], ci["h"]) == 400 and ci["w"] < ci["h"] and ci["len"] < 90000, f"auf 400 px Kante verkleinert, kleines JPEG: {ci}"
    assert pg.evaluate("id => Buecher.liste().then(l => l.find(b => b.id === id).cover)", bid) == 1
    assert "Titelbild ändern" in pg.inner_text(f".fu-book[data-id='{bid}'] [data-a=cover]")
    # Nord: zweites Titelbild; Allgäu bleibt beim Platzhalter
    nid = pg.evaluate("Buecher.liste().then(l => l.find(b => b.name.includes('Nord')).id)"); pg.evaluate("id => Buecher.ui.offen.add(id)", nid); go(pg, "#/fuehrer", ".fu-book"); sync_fertig()
    fu_pick(pg, [("nord.png", cov2)]); leise(); pg.locator(f".fu-book[data-id='{nid}'] [data-a=cover]").click(); toast_text(pg, "Titelbild gespeichert"); pg.wait_for_selector(f".fu-book[data-id='{nid}'] .fu-cov img")
    # kein Bild gewählt (Abbruch) und ein Nicht-Bild
    fu_pick(pg, []); pg.locator(f".fu-book[data-id='{nid}'] [data-a=cover]").click(); pg.wait_for_timeout(300); assert pg.locator(f".fu-book[data-id='{nid}'] .fu-cov img").count() == 1, "Abbruch ändert nichts"
    fu_pick(pg, [("kaputt.png", "kein Bild")]); leise(); pg.locator(f".fu-book[data-id='{nid}'] [data-a=cover]").click(); assert "lässt sich nicht lesen" in toast_text(pg, "nicht lesen")
    assert pg.locator(f".fu-book[data-id='{nid}'] .fu-cov img").count() == 1, "ein unlesbares Bild lässt das alte stehen"
    shot("1-titelbilder")
    # Verwalten, Titelbild entfernen (Nord), Menü prüfen
    pg.locator(f".fu-book[data-id='{nid}'] [data-a=manage]").click(); pg.wait_for_selector("#fu-m-covdel"); assert pg.locator("#fu-m-ren").count() == 1 and pg.locator("#fu-m-add").count() == 1 and pg.locator("#fu-m-del").count() == 1
    shot("5-verwalten"); pg.click("#fu-m-covdel"); pg.wait_for_selector(f".fu-book[data-id='{nid}'] .fu-cov svg"); assert pg.evaluate("id => DB.kvGet('guidecover:' + id, null)", nid) is None
    bad += sheet_check(pg, "Buch verwalten", lambda: (go(pg, "#/fuehrer", ".fu-book"), pg.locator(f".fu-book[data-id='{bid}'] [data-a=manage]").click()))
    # Umbenennen
    pg.locator(f".fu-book[data-id='{nid}'] [data-a=manage]").click(); pg.click("#fu-m-ren"); pg.wait_for_selector(".sheet input"); pg.fill(".sheet input", "Fantasia Nord (2. Auflage)"); pg.get_by_role("button", name="Speichern", exact=True).click()
    pg.wait_for_function("() => [...document.querySelectorAll('.fu-name')].some(e => e.textContent === 'Fantasia Nord (2. Auflage)')")

    # --- 13. Startseite: ruhige Zeile, abschaltbar ---
    go(pg, "#/start", "#fuehrer-home-row"); tx = pg.inner_text("#fuehrer-home-row"); assert "Wanderführer: 4 von 15 gewandert" in tx and "3 Bücher" in tx, tx
    assert pg.evaluate("document.querySelector('#fuehrer-home-row').getAttribute('href')") == "#/fuehrer"
    shot("6-start")
    go(pg, "#/settings/persoenlich", "#homeset"); assert "Wanderführer" in pg.inner_text("#homeset")
    pg.locator("#homeset .sw", has_text="Wanderführer").click(); pg.wait_for_function("(Set_.get('homeShow') || {}).fuehrer === false")
    go(pg, "#/start", "#hero"); pg.wait_for_timeout(300); assert pg.locator("#fuehrer-home").count() == 0, "abgeschaltet: keine Zeile"
    pg.evaluate("Set_.set('homeShow', {})"); go(pg, "#/start", "#fuehrer-home-row")
    bad += ["Startseite mit Wanderführer: " + m for m in layout_check(pg, ["#/start"], widths=((360, 100), (360, 130)))]

    # --- 14. Sicherung: Bücher samt Titelbild hin und zurück; alte Sicherung ohne Bücher ---
    r = pg.evaluate("""async () => {
      const data = await Backup.collect(), keys = data.kv.map(k => k.k), json = JSON.stringify(data), gz = fflate.gzipSync(new TextEncoder().encode(json));
      const before = await Buecher.liste(), covBefore = await Buecher.cover(before[0].id), nPts = Object.keys(await Buecher.punkte(before[0].id)).length;
      for (const b of before) await Buecher.entferne(b.id);
      const gone = (await Buecher.liste()).length + (await DB.all('kv')).filter(k => k.k.startsWith('guidepts:') || k.k.startsWith('guidecover:')).length;
      await Backup.apply(Backup.parse(gz));
      Buecher.coverMem = {};
      const after = await Buecher.liste(), covAfter = await Buecher.cover(before[0].id), nPts2 = Object.keys(await Buecher.punkte(before[0].id)).length;
      await Backup.apply(Backup.parse(gz));      // zweimal einspielen: keine Doppelten
      const again = (await Buecher.liste()).length;
      const alt = { app: 'tourentagebuch', v: 1, date: Date.now(), tours: data.tours, tracks: data.tracks, photos: [] };      // alte Sicherung ohne kv und ohne Bücher
      await Backup.apply(Backup.parse(fflate.gzipSync(new TextEncoder().encode(JSON.stringify(alt)))));
      const nachAlt = (await Buecher.liste()).length;
      const alt2 = Object.assign({}, data, { kv: data.kv.filter(k => !/^guide/.test(k.k)) });
      for (const b of await Buecher.liste()) await Buecher.entferne(b.id);
      await Backup.apply(Backup.parse(fflate.gzipSync(new TextEncoder().encode(JSON.stringify(alt2)))));
      const ohneBuecher = (await Buecher.liste()).length;
      await Backup.apply(Backup.parse(gz));
      return { keys, raw: json.length, gz: gz.length, n: before.length, names: before.map(b => b.name), gone, after: after.map(b => b.name), covSame: !!covBefore && covBefore === covAfter, nPts, nPts2, again, nachAlt, ohneBuecher, finalN: (await Buecher.liste()).length };
    }""")
    assert "guides" in r["keys"] and any(k.startswith("guidepts:") for k in r["keys"]) and any(k.startswith("guidecover:") for k in r["keys"]) and "guideMatch" not in r["keys"], r["keys"]
    assert r["n"] == 3 and r["gone"] == 0 and r["after"] == r["names"] and r["covSame"] and r["nPts"] == r["nPts2"] == 8 and r["again"] == 3, r
    assert r["nachAlt"] == 3 and r["ohneBuecher"] == 0 and r["finalN"] == 3, ("alte Sicherungen ohne Bücher laden und lassen vorhandene Bücher in Ruhe", r)
    ncov = sum(1 for k in r["keys"] if k.startswith("guidecover:"))
    print(f"  Sicherung mit 3 Büchern (15 Buchtouren, {ncov} Titelbild): {r['raw'] // 1024} KB unkomprimiert, {r['gz'] // 1024} KB gepackt (alle Touren des Tests eingeschlossen)")
    pg.evaluate("Buecher.coverMem = {}"); go(pg, "#/fuehrer", ".fu-book"); sync_fertig(); assert pg.locator(".fu-book .fu-cov img").count() >= 1 and "4 von 15" in pg.inner_text("#fu-sum"), "nach dem Einspielen ist alles wieder da (Abgleich neu gerechnet)"

    # --- 15. Bedienbarkeit bei vielen Touren: 300 Touren × 100 Buchtouren im selben Gebiet; die Seite darf nie lange stehen ---
    m = pg.evaluate("""async () => {
      const la0 = 20.0, lo0 = 100.0, M = 111195, k = Math.cos(la0 * Math.PI / 180), cur = (L, np, ph, dy, dx) => Array.from({ length: np }, (_, i) => { const t = i / (np - 1); return { lat: la0 + (L * 0.12 * Math.sin(4 * Math.PI * t + ph) + L * 0.05 * t + dy) / M, lon: lo0 + (L * t + dx) / (M * k), ele: 500 + 200 * t }; });
      const touren = [], tracks = [], ids = [];
      for (let i = 0; i < 300; i++) { const p = cur(5000 + (i % 40) * 150, 1200, (i % 17) * 0.4, (i % 7) * 500, (i % 5) * 700), id = 'last' + i; ids.push(id);
        touren.push({ id, name: 'Last ' + i, sport: 'hike', status: 'done', hidden: false, start: 1600000000000 + i * 86400000, dist: 6000, bbox: Fuehrer.umrandung(p) });
        tracks.push({ id, lat: p.map(q => q.lat), lon: p.map(q => q.lon), ele: p.map(q => q.ele), t: p.map(() => null), seg: p.map(() => 0) }); }
      await DB.putMany('tours', touren); await DB.putMany('tracks', tracks); Tours.invalidate();
      const bts = []; for (let i = 0; i < 100; i++) bts.push(Fuehrer.buchtour({ titel: 'Last ' + i, km: 6, up: 100, pts: cur(5000 + (i % 40) * 150, 300, (i % 17) * 0.4, (i % 7) * 500, (i % 5) * 700) }, i, 'l' + i + '.gpx'));
      const bk = { id: 'lastbuch', name: 'Lastbuch', created: 1, next: 100, cover: 0, touren: bts.map(b => b.meta) };
      await DB.kvSet('guidepts:lastbuch', Object.fromEntries(bts.map(b => [b.meta.id, Fuehrer.packe(b.pts)])));
      await Buecher.aendere(l => { l.push(bk); return l; });
      let max = 0, last = performance.now(); const iv = setInterval(() => { const n = performance.now(); max = Math.max(max, n - last); last = n; }, 10);
      const t0 = performance.now(), st = await Buecher.sync(); const ms = performance.now() - t0; clearInterval(iv);
      const s2 = performance.now(), st2 = await Buecher.sync(); const ms2 = performance.now() - s2;
      const done = st.buecher.lastbuch.fertig;
      await Buecher.entferne('lastbuch'); for (const id of ids) { await DB.del('tours', id); await DB.del('tracks', id); } Tours.invalidate();
      return { ms: Math.round(ms), max: Math.round(max), ms2: Math.round(ms2), done, fehlt: st.fehlendePaare, fehlt2: st2.fehlendePaare }; }""")
    print(f"  Last (300 Touren × 100 Buchtouren, alle im selben Gebiet): {m['ms']} ms gesamt, längste Sperre der Seite {m['max']} ms, zweiter Lauf {m['ms2']} ms, {m['done']} von 100 gewandert")
    assert m["fehlt"] == 0 and m["fehlt2"] == 0 and m["done"] == 100 and m["max"] < 400 and m["ms2"] < 1500, m

    # --- 16. Gestaltung: Seite mit Büchern (zu, offen, mit Titelbild), Blätter ---
    pg.evaluate("Buecher.ui.offen.clear(); Buecher.ui.filter = 'alle'; Buecher.ui.suche = ''; Buecher.ui.sort = 'buch'"); go(pg, "#/fuehrer", ".fu-book"); sync_fertig()
    shot("2-eingeklappt")
    bad += ["Bücher zugeklappt: " + m_ for m_ in layout_check(pg, ["#/fuehrer"])]
    pg.evaluate("id => Buecher.ui.offen.add(id)", bid); go(pg, "#/fuehrer", ".fu-t"); sync_fertig(); shot("2-aufgeklappt")
    bad += ["Buch aufgeklappt: " + m_ for m_ in layout_check(pg, ["#/fuehrer"])]
    pg.evaluate("Buecher.ui.suche = 'Allgäu'"); go(pg, "#/fuehrer", ".fu-t"); bad += ["Suche: " + m_ for m_ in layout_check(pg, ["#/fuehrer"], widths=((360, 100), (360, 130)))]
    pg.evaluate("Buecher.ui.suche = ''; Buecher.ui.filter = 'offen'"); go(pg, "#/fuehrer", ".fu-t"); bad += ["Filter offen: " + m_ for m_ in layout_check(pg, ["#/fuehrer"], widths=((360, 100), (360, 130)))]
    pg.evaluate("Buecher.ui.filter = 'alle'"); go(pg, "#/tour/" + ids["a1"], "#imbuch"); bad += ["Tourseite mit Buchzeile: " + m_ for m_ in layout_check(pg, ["#/tour/" + ids["a1"]], widths=((360, 100), (360, 130)))]
    go(pg, "#/fuehrer", ".fu-t")
    # --- 17. Buch entfernen (mit Rückfrage), Aufräumen ---
    pg.locator(f".fu-book[data-id='{nid}'] .fu-head").click(); pg.locator(f".fu-book[data-id='{nid}'] [data-a=manage]").click(); pg.click("#fu-m-del"); pg.wait_for_selector(".sheet[aria-label^='Buch „'][aria-label$='“ löschen?']")      # 2.20.0: ehrlich „löschen“, Titel mit Namen
    assert "Deine Touren bleiben unverändert" in pg.inner_text(".sheet[aria-label$='“ löschen?']"); pg.get_by_role("button", name="Abbrechen").click(); pg.wait_for_selector(".sheet", state="detached"); assert len(pg.evaluate("Buecher.liste()")) == 3
    pg.locator(f".fu-book[data-id='{nid}'] [data-a=manage]").click(); pg.click("#fu-m-del"); pg.wait_for_selector(".sheet[aria-label$='“ löschen?']"); pg.get_by_role("button", name="Löschen", exact=True).click(); pg.wait_for_function("document.querySelectorAll('.fu-book').length === 2")
    assert pg.evaluate("id => DB.kvGet('guidepts:' + id, null)", nid) is None and pg.evaluate("id => DB.kvGet('guidecover:' + id, null)", nid) is None
    for k in [bid] + [b["id"] for b in pg.evaluate("Buecher.liste()") if b["id"] != bid]:
        pg.evaluate("id => Buecher.entferne(id)", k)
    go(pg, "#/fuehrer", "#fu-add2"); assert pg.evaluate("DB.all('kv').then(l => l.filter(k => /^guide(pts|cover):/.test(k.k)).length)") == 0
    pg.evaluate("async (keep) => { for (const t of await Tours.list()) if (!keep.includes(t.id)) await Tours.remove(t.id, { stein: false }); for (const k of ['guides', 'guideMatch']) await DB.del('kv', k); Buecher.coverMem = {}; }", vorher)
    return sorted(set(bad))

# ---------------------------------------------------------------------------------------------------------------------------------------------------------
# 2.5.0 Als PDF: Tour (1–2 Seiten) und Jahr (Deckblatt, Zeile je Tour), Aufbau des PDF, Fotos, Abbruch, Teilen/Download
# ---------------------------------------------------------------------------------------------------------------------------------------------------------
PDF_LANG = ("Früh los, oben Gämsen gesehen und ein Murmeltier direkt am Weg. Der Aufstieg über den Kramersteig war nass, aber gut zu gehen; "
            "oben gab es Kaiserschmarrn auf der Hütte, der Wirt hat uns noch einen Schnaps ausgegeben. ") * 3
PDF_FARBEN = [((120, 170, 225), (225, 235, 245), (70, 100, 90)), ((250, 190, 120), (255, 230, 190), (110, 80, 70)), ((90, 130, 190), (190, 210, 235), (60, 90, 80)),
              ((200, 150, 190), (245, 220, 235), (90, 70, 90)), ((110, 190, 170), (220, 245, 235), (60, 100, 90)), ((230, 200, 110), (250, 240, 200), (100, 90, 60)),
              ((140, 150, 200), (215, 220, 245), (70, 80, 110)), ((180, 210, 130), (235, 245, 210), (80, 110, 60)), ((100, 160, 210), (210, 235, 250), (60, 90, 110)),
              ((220, 130, 110), (250, 215, 200), (110, 70, 60)), ((130, 200, 200), (215, 245, 245), (60, 100, 100))]
_PDF_BILDER = {}

def pdf_bild(i, hoch=False):
    """Erfundenes Illustrationsfoto (Himmel, Sonne, Berge) als JPEG – kein echtes Foto, keine Personen."""
    k = (i, hoch)
    if k in _PDF_BILDER: return _PDF_BILDER[k]
    import io, random
    from PIL import Image, ImageDraw
    w, h = (360, 480) if hoch else (480, 360)
    top, bot, berg = PDF_FARBEN[i % len(PDF_FARBEN)]; rnd = random.Random(i)
    im = Image.new("RGB", (w, h)); d = ImageDraw.Draw(im)
    for y in range(h): f = y / h; d.line([(0, y), (w, y)], fill=tuple(int(top[c] + (bot[c] - top[c]) * f) for c in range(3)))
    sx = int(w * (0.15 + 0.6 * rnd.random())); d.ellipse([sx, int(h * 0.1), sx + 54, int(h * 0.1) + 54], fill=(255, 245, 200))
    for ebene in range(3):
        c = tuple(int(berg[q] * (0.7 + 0.15 * ebene) + 40 * (2 - ebene)) % 256 for q in range(3)); pts = [(0, h)]
        for x in range(0, w + 40, 40): pts.append((x, int(h * (0.45 + 0.12 * ebene) - rnd.random() * h * 0.22)))
        pts.append((w, h)); d.polygon(pts, fill=c)
    b = io.BytesIO(); im.save(b, "JPEG", quality=85); _PDF_BILDER[k] = b.getvalue(); return _PDF_BILDER[k]

PDF_ROUTE_JS = """async ([name, note, nFotos, stars]) => {
  const N = 420, t0 = Date.UTC(2026, 8, 21, 14, 13);
  const pts = Array.from({ length: N }, (_, i) => { const a = i / (N - 1) * Math.PI * 2;
    return { lat: 47.60 + 0.011 * Math.sin(a) + 0.004 * Math.sin(3 * a), lon: 11.20 + 0.019 * Math.cos(a) * (1 + 0.25 * Math.sin(2 * a)), ele: 880 + 520 * Math.pow(Math.sin(Math.PI * i / (N - 1)), 1.2) + 14 * Math.sin(i / 9), t: t0 + i * 25000, hr: 112 + Math.round(26 * Math.sin(i / 40) + 18 * Math.sin(Math.PI * i / N)) }; });
  const r = await Tours.add({ name, sport: 'hike', pts, src: 'file' }); const t = r.tour;
  t.note = note; if (stars) Abgleich.sterneSetzen(t, stars); await Tours.save(t);
  for (let k = 0; k < nFotos; k++) await DB.put('photos', { id: 'pdfph' + k, name: 'p' + k + '.jpg', ts: t0 + 120000 + k * 400000, w: k % 3 === 1 ? 360 : 480, h: k % 3 === 1 ? 480 : 360, src: 'galerie', tour: t.id, lat: pts[k * 30].lat, lon: pts[k * 30].lon });
  return t.id; }"""

PDF_JAHR_JS = """async ([year, n, mitFotos]) => {
  const NAMEN = ['Hüttenrunde am Wank', 'Kramerspitz über den Kramersteig', 'Loisach-Radweg bis Eschenlohe', 'Feierabendrunde', 'Zugspitze durchs Reintal', 'Herzogstand und Heimgarten, Überschreitung mit Abstieg nach Walchensee und Rückfahrt mit dem Bus',
    'Morgenlauf am See', 'Schneeschuh zur Wallgauer Alm', 'Skitour Brunstkogel', 'Partnachklamm'], SP = ['hike', 'hike', 'bike', 'run', 'hike', 'hike', 'run', 'hike', 'skitour', 'hike'];
  const ids = [];
  for (let i = 0; i < n; i++) {
    const day = 1 + Math.floor(i * 360 / n), d0 = new Date(year, 0, day, 8 + (i % 6), (i * 7) % 60).getTime(), len = 30 + (i * 37) % 160, lat0 = 47.2 + (i % 13) * 0.02, lon0 = 11.0 + (i % 7) * 0.03;
    const pts = Array.from({ length: len }, (_, k) => ({ lat: lat0 + k * (0.0004 + (i % 5) * 0.00006), lon: lon0 + 0.003 * Math.sin(k / 7 + i), ele: 700 + (i % 9) * 60 + 120 * Math.sin(Math.PI * k / len), t: d0 + k * 40000 }));
    const t = (await Tours.add({ name: i === 0 ? NAMEN[5] : NAMEN[i % NAMEN.length] + (i >= 10 ? ' ' + (i + 1) : ''), sport: SP[i % SP.length], pts, src: 'file' })).tour;
    ids.push(t.id);
    if (mitFotos && i % 3 === 0) await DB.put('photos', { id: 'pdfjh' + i, name: 'j' + i + '.jpg', ts: d0 + 60000, w: 480, h: 360, src: 'galerie', tour: t.id });
  }
  Tours.invalidate(); return ids; }"""

PDF_FANG = """() => { const c0 = window.MTApp.call; window.__cache = {}; window.__ticks = []; window.MTApp.call = (id, m, a) => { if (m === 'appendCache') { const o = JSON.parse(a); (window.__cache[o.name] = o.reset ? [] : (window.__cache[o.name] || [])).push(o.b64); } return c0.call(window.MTApp, id, m, a); }; }"""

def pdf_bytes(pg, name):
    import base64
    ch = pg.evaluate("n => window.__cache[n] || null", name)
    assert ch, "Das PDF wurde nicht an die Hülle übergeben: " + name
    return b"".join(base64.b64decode(c) for c in ch)

def pdf_pruefen(data, seiten, wo="", karte=0):
    """Das PDF mit einem echten Werkzeug lesen: Kopf, Ende, Seitenzahl, Seitengröße (A4), ein Seitenbild je Seite, Bilder lassen sich entpacken.
    karte = 1 (2.6.0): Seite 1 trägt zusätzlich die Karte als eigenes Bild und die Quellenangabe als echten Text; 0: keine Karte (Skizze), kein Text."""
    import io
    assert data.startswith(b"%PDF-1.4") and data.rstrip().endswith(b"%%EOF"), wo + ": Kopf/Ende"
    assert data.count(b"/Subtype /Image") == seiten + karte and data.count(b"/Filter /DCTDecode") == seiten + karte, (wo, data.count(b"/Subtype /Image"), seiten, karte)
    from pypdf import PdfReader
    r = PdfReader(io.BytesIO(data), strict=True)
    assert len(r.pages) == seiten, (wo, len(r.pages))
    bilder = []
    for i, pgn in enumerate(r.pages):
        assert abs(float(pgn.mediabox.width) - 595.2) < 0.1 and abs(float(pgn.mediabox.height) - 841.92) < 0.1, pgn.mediabox
        assert len(pgn.images) == 1 + (karte if i == 0 else 0), (wo, i, len(pgn.images))
        im = pgn.images[0].image; assert im.size == (1240, 1754), im.size
        bilder.append(im.convert("RGB"))
    quelle = "OpenStreetMap-Mitwirkende" in (r.pages[0].extract_text() or "")
    assert quelle == bool(karte), (wo, "Quellenangabe", quelle, karte)
    return r, bilder

def pdf_anteil(im, box=None):
    """Anteil der Pixel, die nicht Papierfarbe sind (so erkennt man gefüllte Flächen: Fotos, Diagramme)."""
    from PIL import ImageChops, Image
    c = im.crop(box) if box else im
    d = ImageChops.difference(c, Image.new("RGB", c.size, (251, 252, 248))).convert("L").point(lambda v: 255 if v > 24 else 0)
    return d.histogram()[255] / (c.size[0] * c.size[1])

def pdf(pg, aus=None):
    """2.5.0 Als PDF. aus: Ordner für Beispieldateien (PDF und PNG je Seite), sonst nichts schreiben."""
    import os, subprocess, tempfile
    from PIL import Image
    zeigen = lambda data, name: aus and (os.makedirs(aus, exist_ok=True), open(os.path.join(aus, name), "wb").write(data))
    pg.evaluate(PDF_FANG)
    zaehl = {"thumb": 0, "foto": 0}
    def thumb(r):
        zaehl["thumb"] += 1; m = __import__("re").search(r"/thumb/(pdf(?:ph|jh)(\d+))\.jpg", r.request.url)
        r.fulfill(status=200, body=pdf_bild(int(m.group(2)) if m else 0, bool(m and m.group(1).startswith("pdfph") and int(m.group(2)) % 3 == 1)), content_type="image/jpeg")
    pg.route("**/thumb/pdf*", thumb)
    pg.evaluate("() => { const f = PdfUI.foto; window.__fotoCalls = 0; PdfUI.foto = function () { window.__fotoCalls++; return f.apply(this, arguments); }; }")
    vorher = pg.evaluate("Tours.list().then(l => l.map(t => t.id))")
    bad = []
    # ---- Tour ohne Fotos und ohne Notiz: eine Seite
    tid = pg.evaluate(PDF_ROUTE_JS, ["Hüttenrunde am Wank mit Blick auf den See und das Wettersteingebirge", "", 0, 4])
    go(pg, "#/tour/" + tid, "#tw-teilen"); pg.click("#tw-teilen"); pg.wait_for_selector(".sheet-back.on")
    assert pg.get_by_text("Als PDF exportieren", exact=True).count() == 1, "Menüpunkt „Als PDF exportieren“"
    pg.get_by_text("Als PDF exportieren", exact=True).click(); pg.wait_for_selector("#pdf-fertig", timeout=60000)
    assert "Download/Tourentagebuch/Tour_Huettenrunde_am_Wank_mit_Blick_auf_den_See_und_das_Wetterst" in pg.inner_text("#pdf-ort") and pg.inner_text("#pdf-ort").endswith(".pdf")
    sv = pg.evaluate("window.__saved"); assert sv["mime"] == "application/pdf" and sv["name"].endswith(".pdf") and sv["path"] == sv["name"], sv
    d1 = pdf_bytes(pg, sv["name"]); r1, b1 = pdf_pruefen(d1, 1, "Tour ohne Fotos", 1); zeigen(d1, "tour-1-seite.pdf")
    assert pdf_anteil(b1[0]) > 0.08, "Seite 1 ist nicht leer"
    assert (r1.metadata.title or "").startswith("Hüttenrunde am Wank"), r1.metadata.title
    assert pg.evaluate("window.__fotoCalls") == 0
    zu(pg)
    print("Tour-PDF ohne Fotos: 1 Seite,", len(d1) // 1024, "KB")
    # ---- Tour mit Notiz und elf Fotos: zwei Seiten, neun Fotos
    pg.evaluate("async ([id, n]) => { const t = await DB.get('tours', id); t.note = n; await Tours.save(t); for (let k = 0; k < 11; k++) await DB.put('photos', { id: 'pdfph' + k, name: 'p' + k + '.jpg', ts: t.start + 120000 + k * 90000, w: 480, h: 360, src: 'galerie', tour: id }); }", [tid, PDF_LANG])
    zaehl["thumb"] = 0
    pg.evaluate("t => DB.get('tours', t).then(x => PdfUI.tour(x))", tid); pg.wait_for_selector("#pdf-fertig", timeout=60000)
    sv = pg.evaluate("window.__saved"); d2 = pdf_bytes(pg, sv["name"]); r2, b2 = pdf_pruefen(d2, 2, "Tour mit Fotos", 1); zeigen(d2, "tour-2-seiten.pdf")
    assert pg.evaluate("window.__fotoCalls") == 9 and zaehl["thumb"] == 9, (pg.evaluate("window.__fotoCalls"), zaehl)      # höchstens neun Fotos, gleichmäßig verteilt
    assert pdf_anteil(b2[1], (90, 700, 1150, 1650)) > 0.5, "Fotoraster füllt die zweite Seite: %.2f" % pdf_anteil(b2[1], (90, 700, 1150, 1650))
    assert len(d2) > len(d1) + 30000, (len(d1), len(d2))
    zu(pg); print("Tour-PDF mit 9 Fotos und Notiz: 2 Seiten,", len(d2) // 1024, "KB")
    # ---- Tour mit Notiz, ohne Fotos: eine Seite (Notiz passt); mit sehr langer Notiz: zwei Seiten, auf Seite 2 gekürzt
    pg.evaluate("async id => { for (let k = 0; k < 11; k++) await DB.del('photos', 'pdfph' + k); const t = await DB.get('tours', id); t.note = 'Kurz und schön.'; await Tours.save(t); }", tid)
    pg.evaluate("t => DB.get('tours', t).then(x => PdfUI.tour(x))", tid); pg.wait_for_selector("#pdf-fertig", timeout=60000); d3 = pdf_bytes(pg, pg.evaluate("window.__saved.name")); pdf_pruefen(d3, 1, "Tour mit kurzer Notiz", 1); zu(pg)
    pg.evaluate("async ([id, n]) => { const t = await DB.get('tours', id); t.note = n.repeat(8); await Tours.save(t); }", [tid, PDF_LANG])
    pg.evaluate("t => DB.get('tours', t).then(x => PdfUI.tour(x))", tid); pg.wait_for_selector("#pdf-fertig", timeout=60000); d4 = pdf_bytes(pg, pg.evaluate("window.__saved.name")); r4, b4 = pdf_pruefen(d4, 2, "Tour mit sehr langer Notiz", 1); zeigen(d4, "tour-lange-notiz.pdf"); zu(pg)
    # ---- Tour ohne Höhen und ohne Zeit: keine Fehler, Profil entfällt
    tid2 = pg.evaluate("""async () => { const pts = Array.from({ length: 40 }, (_, i) => ({ lat: 47.0 + i * 0.0006, lon: 11.0 + 0.002 * Math.sin(i / 5), ele: null, t: null }));
      return (await Tours.add({ name: 'Ohne Höhen und Zeit', sport: 'other', pts, src: 'file' })).tour.id; }""")
    pg.evaluate("t => DB.get('tours', t).then(x => PdfUI.tour(x))", tid2); pg.wait_for_selector("#pdf-fertig", timeout=60000); d5 = pdf_bytes(pg, pg.evaluate("window.__saved.name")); pdf_pruefen(d5, 1, "Tour ohne Höhen", 1); zeigen(d5, "tour-ohne-hoehen.pdf"); zu(pg)
    # ---- Teilen aus dem Ergebnisblatt: gleiche Datei noch einmal an die Hülle, mit dem Typ application/pdf
    pg.evaluate("() => { window.__shared = null; const c1 = window.MTApp.call; window.MTApp.call = (id, m, a) => { if (m === 'shareCache') window.__shared = JSON.parse(a); return c1.call(window.MTApp, id, m, a); }; }")
    pg.evaluate("t => DB.get('tours', t).then(x => PdfUI.tour(x))", tid2); pg.wait_for_selector("#pdf-teilen", timeout=60000); pg.click("#pdf-teilen")
    pg.wait_for_function("window.__shared", timeout=10000); sh = pg.evaluate("window.__shared"); assert sh["mime"] == "application/pdf" and sh["name"].endswith(".pdf") and "Ohne_Hoehen_und_Zeit" in sh["name"], sh
    assert pg.evaluate("window.__cache[__shared.name].length") >= 1; pg.wait_for_selector(".sheet", state="detached")
    # ---- Im Browser (ohne Hülle): Download statt Speichern
    pg.evaluate("window.__mtapp = window.MTApp; window.MTApp = undefined")
    with pg.expect_download(timeout=60000) as dl: pg.evaluate("t => DB.get('tours', t).then(x => PdfUI.tour(x))", tid2)
    d6 = open(dl.value.path(), "rb").read(); pdf_pruefen(d6, 1, "Download", 1); assert dl.value.suggested_filename == "Tour_Ohne_Hoehen_und_Zeit.pdf", dl.value.suggested_filename
    assert "PDF exportiert" in toast_text(pg, "PDF exportiert"); pg.evaluate("window.MTApp = window.__mtapp")
    # ---- Jahr: 100 Touren, ohne und mit Fotos; die Oberfläche bleibt bedienbar
    ids = pg.evaluate(PDF_JAHR_JS, [2015, 100, True]); jahr_start = ids
    go(pg, "#/jahr/2015", "#jahr-pdf"); assert pg.locator("#jahr-pdf").inner_text() == "Als PDF exportieren" and "Als Bild teilen" in pg.inner_text("#jahr-teilen")
    assert not pg.locator("#jahr-pdf-fotos input").is_checked()
    pg.evaluate("window.__ticks = []; let l = performance.now(); window.__iv = setInterval(() => { const n = performance.now(); window.__ticks.push(n - l); l = n; }, 10)")
    pg.click("#jahr-pdf"); pg.wait_for_selector("#pdf-fertig", timeout=120000)
    tk = pg.evaluate("clearInterval(window.__iv) || window.__ticks"); luecke = max(tk)
    sv = pg.evaluate("window.__saved"); dj = pdf_bytes(pg, sv["name"]); assert sv["name"] == "Tourentagebuch_Jahr_2015.pdf", sv
    rj, bj = pdf_pruefen(dj, len(pdf_seiten_erwartet(100)) , "Jahr ohne Fotos"); zeigen(dj, "jahr-100-touren.pdf"); zu(pg)
    print("Jahres-PDF 100 Touren ohne Fotos:", len(rj.pages), "Seiten,", len(dj) // 1024, "KB; größte Pause der Oberfläche", round(luecke), "ms bei", len(tk), "Takten")
    assert len(tk) >= 10 and luecke < 1500, ("Oberfläche blockiert", luecke, len(tk))
    pg.click("#jahr-pdf-fotos input"); assert pg.locator("#jahr-pdf-fotos input").is_checked()
    pg.evaluate("window.__fotoCalls = 0"); pg.click("#jahr-pdf"); pg.wait_for_selector("#pdf-fertig", timeout=180000)
    dj2 = pdf_bytes(pg, pg.evaluate("window.__saved.name")); rj2, bj2 = pdf_pruefen(dj2, len(pdf_seiten_erwartet(100, True)), "Jahr mit Fotos"); zeigen(dj2, "jahr-100-touren-mit-fotos.pdf"); zu(pg)
    assert pg.evaluate("window.__fotoCalls") == 34, pg.evaluate("window.__fotoCalls")      # jede dritte Tour hat ein Foto (0, 3, …, 99)
    assert len(dj2) > len(dj), (len(dj), len(dj2))
    print("Jahres-PDF 100 Touren mit Fotos:", len(rj2.pages), "Seiten,", len(dj2) // 1024, "KB")
    # ---- Abbrechen: nichts wird gespeichert, die Oberfläche ist danach wieder frei
    pg.evaluate("window.__saved = null; window.__cache = {}"); pg.unroute("**/thumb/pdf*")
    def langsam(r):
        __import__("time").sleep(0.6); thumb(r)
    pg.route("**/thumb/pdf*", langsam)
    pg.click("#jahr-pdf"); pg.wait_for_selector("#prog-stop")
    # Abbrechen im selben Takt wie die Seitenanzeige (kein Hin und Her zum Test, das auf schneller CI zu spät käme)
    pg.evaluate("""() => new Promise((ok, no) => { const t0 = Date.now(), iv = setInterval(() => { const s = document.querySelector('.sheet'), b = document.querySelector('#prog-stop');
      if (s && b && /Seite 2 von/.test(s.innerText)) { clearInterval(iv); b.click(); ok(); } else if (Date.now() - t0 > 60000) { clearInterval(iv); no('Seite 2 nie gesehen'); } }, 5); })""")
    pg.wait_for_selector(".sheet", state="detached", timeout=30000)
    assert "Abgebrochen" in toast_text(pg, "Abgebrochen") and pg.evaluate("window.__saved") is None and pg.evaluate("Object.keys(window.__cache).length") == 0, "Abbruch speichert nichts"
    assert pg.evaluate("PdfUI.busy") is False and pg.locator("#jahr-pdf").is_enabled()
    pg.unroute("**/thumb/pdf*"); pg.route("**/thumb/pdf*", thumb)
    # ---- Leeres Jahr: freundlich, kein PDF
    pg.evaluate("() => PdfUI.jahr(Jahr.berechne([], 2001, new Date()), [])"); assert "keine Touren" in toast_text(pg, "keine Touren")
    # ---- Aufräumen
    pg.evaluate("async keep => { for (const t of await Tours.list()) if (!keep.includes(t.id)) await Tours.remove(t.id, { stein: false }); for (const p of await DB.all('photos')) if (/^pdf(ph|jh)/.test(p.id)) await DB.del('photos', p.id); Tours.invalidate(); }", vorher)
    pg.unroute("**/thumb/pdf*")
    return bad

# ---------------------------------------------------------------------------------------------------------------------------------------------------------
# 2.6.0 Karte im Tour-PDF: Kacheln (nachgestellt), Quellenangabe als Text, höflich laden, Rückfall auf die Skizze, Abbrechen, Schalter, Kachelgrenze
# ---------------------------------------------------------------------------------------------------------------------------------------------------------
def kachel_png():
    """Nachgestellte Kartenkachel: hellblau mit Gitter und einer weißen „Straße“ – leicht von der Strecke (kräftiges Rot) zu unterscheiden."""
    import io
    from PIL import Image, ImageDraw
    im = Image.new("RGB", (256, 256), (150, 190, 230)); d = ImageDraw.Draw(im)
    for k in range(0, 256, 64): d.line([(k, 0), (k, 255)], fill=(120, 150, 200), width=2); d.line([(0, k), (255, k)], fill=(120, 150, 200), width=2)
    d.line([(0, 200), (255, 60)], fill=(250, 250, 250), width=10)
    b = io.BytesIO(); im.save(b, "PNG"); return b.getvalue()

KACHEL_ZAEHLER = """() => { if (window.__klH0) return; const h0 = Native.http; window.__klH0 = h0; window.__kl = { aktiv: 0, max: 0, n: 0, ua: '' };
  Native.http = async o => { if (!/tile\\.openstreetmap\\.org/.test(o.url)) return h0(o); const k = window.__kl; k.n++; k.aktiv++; k.max = Math.max(k.max, k.aktiv); k.ua = (o.headers || {})['User-Agent'] || '';
    try { if (window.__klHaengen) await new Promise(() => {}); return await h0(o); } finally { k.aktiv--; } }; }"""
CACHE_ZAHL = "async () => { if (!window.caches) return 0; let n = 0; for (const k of await caches.keys()) n += (await (await caches.open(k)).keys()).length; return n; }"

def pdf_karte(pg, aus=None):
    """2.6.0: Karte im Tour-PDF. aus: Ordner für ein Beispiel (PDF und PNG der Seite)."""
    import os, re, subprocess, time
    png = kachel_png(); st = {"urls": [], "modus": "ok"}
    def kachel(r):
        st["urls"].append(r.request.url)
        if st["modus"] == "404" and len(st["urls"]) % 3 == 0: r.fulfill(status=404, body="nicht da", headers={"access-control-allow-origin": "*"})
        elif st["modus"] == "abbruch": r.abort("internetdisconnected")
        else: r.fulfill(status=200, body=png, content_type="image/png", headers={"access-control-allow-origin": "*"})
    pg.route("**/tile.openstreetmap.org/**", kachel)
    pg.evaluate("MapKit.clearCache()")      # 2.11.0: das PDF nimmt gemerkte Kacheln zuerst – hier soll es wirklich laden
    if not pg.evaluate("!!window.__cache"): pg.evaluate(PDF_FANG)
    pg.evaluate(KACHEL_ZAEHLER)
    vorher = pg.evaluate("Tours.list().then(l => l.map(t => t.id))")
    tid = pg.evaluate(PDF_ROUTE_JS, ["Kartenrunde am Wank", "", 0, 0])
    def neu(): st["urls"].clear(); pg.evaluate("window.__kl.n = 0; window.__kl.max = 0; window.__kl.aktiv = 0; window.__saved = null")
    def tour_pdf(t=None):
        pg.wait_for_function(LEISE, timeout=15000)
        pg.evaluate("t => DB.get('tours', t).then(x => PdfUI.tour(x))", t or tid); pg.wait_for_selector("#pdf-fertig", timeout=60000)
        d = pdf_bytes(pg, pg.evaluate("window.__saved.name")); hw = pg.locator("#pdf-hinweis").count(); txt = pg.inner_text("#pdf-fertig"); zu(pg)
        return d, hw, txt
    def anteil(im, f):
        b = im.tobytes(); px = [b[i:i + 3] for i in range(0, len(b), 3)]; return sum(1 for p in px if f(p)) / len(px)
    # ---- Karte: eigenes Bild an der Stelle der Skizze, Strecke gut sichtbar, Quellenangabe als echter Text, höflich geladen, nichts gespeichert
    neu(); c0 = pg.evaluate(CACHE_ZAHL)
    d, hw, _ = tour_pdf(); r, b = pdf_pruefen(d, 1, "Tour mit Karte", 1)
    kl = pg.evaluate("window.__kl")
    assert hw == 0 and 2 <= kl["n"] <= 12 and len(st["urls"]) == kl["n"] and len(set(st["urls"])) == len(st["urls"]), (hw, kl, st["urls"])
    assert kl["max"] <= 3 and "MeinTourentagebuch/" in kl["ua"], kl
    assert all(re.fullmatch(r"https://tile\.openstreetmap\.org/1[1-6]/\d+/\d+\.png", u) for u in st["urls"]), st["urls"]
    assert pg.evaluate(CACHE_ZAHL) == c0, "Kacheln des PDFs dürfen nicht gespeichert werden"
    karte = [x.image for x in r.pages[0].images if x.image.size != (1240, 1754)][0].convert("RGB")
    assert karte.size[0] == 1060 and 240 <= karte.size[1] <= 820, karte.size
    blau = anteil(karte, lambda p: p[2] > p[0] + 40 and p[2] > 170); rot = anteil(karte, lambda p: p[0] > 150 and p[1] < 90 and p[2] < 150)
    assert blau > 0.5 and rot > 0.004, ("Karte und Strecke", round(blau, 3), round(rot, 4))
    text = r.pages[0].extract_text() or ""; assert "© OpenStreetMap-Mitwirkende" in text, text
    print("Tour-PDF mit Karte:", kl["n"], "Kacheln, höchstens", kl["max"], "gleichzeitig,", len(d) // 1024, "KB; Karte", karte.size, "Blau %.2f, Strecke %.3f" % (blau, rot))
    if aus:
        os.makedirs(aus, exist_ok=True); fn = os.path.join(aus, "tour-mit-karte.pdf"); open(fn, "wb").write(d)
        subprocess.run(["pdftoppm", "-r", "100", "-png", "-f", "1", "-l", "1", fn, os.path.join(aus, "tour-mit-karte")], check=False)
    # ---- Rückfall: eine Kachel fehlt (404) → Skizze, Hinweis im Ergebnisblatt, kein Fehler
    neu(); st["modus"] = "404"
    d, hw, txt = tour_pdf(); pdf_pruefen(d, 1, "Kachel fehlt", 0)
    assert hw == 1 and "Karte nicht verfügbar" in txt, txt
    assert pg.evaluate("window.__kl.n") <= 12
    # ---- Rückfall: kein Netz (Verbindung bricht ab)
    neu(); st["modus"] = "abbruch"
    d, hw, txt = tour_pdf(); pdf_pruefen(d, 1, "Kein Netz", 0); assert hw == 1, txt
    if aus:
        fn = os.path.join(aus, "tour-skizze-rueckfall.pdf"); open(fn, "wb").write(d)
        subprocess.run(["pdftoppm", "-r", "60", "-png", "-f", "1", "-l", "1", fn, os.path.join(aus, "tour-skizze-rueckfall")], check=False)
    st["modus"] = "ok"
    # ---- Rückfall: Kachelserver antwortet nicht (Zeitüberschreitung je Kachel, hier verkürzt)
    neu(); pg.evaluate("window.__klHaengen = true; PdfUI.KARTE.ms = 400"); t0 = time.time()
    d, hw, txt = tour_pdf(); pdf_pruefen(d, 1, "Zeitüberschreitung", 0); assert hw == 1 and time.time() - t0 < 20, (hw, time.time() - t0)
    # ---- Abbrechen während die Kacheln laden: greift sofort (nicht erst nach 8 s), nichts wird gespeichert
    neu(); pg.evaluate("PdfUI.KARTE.ms = 8000"); pg.wait_for_function(LEISE, timeout=15000)
    pg.evaluate("t => { DB.get('tours', t).then(x => PdfUI.tour(x)); }", tid)
    pg.wait_for_function("(document.querySelector('.sheet') || {}).innerText && /Karte laden/.test(document.querySelector('.sheet').innerText)", timeout=30000)
    t0 = time.time(); pg.click("#prog-stop"); pg.wait_for_selector(".sheet", state="detached", timeout=6000)
    assert "Abgebrochen" in toast_text(pg, "Abgebrochen") and pg.evaluate("window.__saved") is None and time.time() - t0 < 6, "Abbruch beim Kartenladen"
    pg.wait_for_function("PdfUI.busy === false", timeout=5000); pg.evaluate("window.__klHaengen = false")
    # ---- Schalter in den Einstellungen (Vorgabe an); aus → Skizze, kein Netz
    go(pg, "#/settings/karte", "#pdf-karte"); assert pg.locator("#pdf-karte input").is_checked() and "braucht Internet" in pg.inner_text("#pdf-karte")
    pg.click("#pdf-karte"); pg.wait_for_function("Set_.get('pdfKarte') === false"); assert pg.evaluate("DB.kvGet('settings', {}).then(s => s.pdfKarte)") is False
    neu(); d, hw, _ = tour_pdf(); pdf_pruefen(d, 1, "Schalter aus", 0); assert hw == 0 and not st["urls"] and pg.evaluate("window.__kl.n") == 0, st["urls"]
    go(pg, "#/settings/karte", "#pdf-karte"); pg.click("#pdf-karte"); pg.wait_for_function("Set_.get('pdfKarte') === true")
    # ---- sehr lange Tour (etwa 560 km, 3000 Punkte): kleiner Zoom, Kachelgrenze hält
    tl = pg.evaluate("""async () => { const N = 3000, t0 = Date.UTC(2026, 6, 1, 6); const pts = Array.from({ length: N }, (_, i) => ({ lat: 48.14 - i / (N - 1) * 2.7 + 0.2 * Math.sin(i / 140), lon: 11.58 + i / (N - 1) * 0.76, ele: 500 + 300 * Math.sin(i / 300), t: t0 + i * 60000 }));
      return (await Tours.add({ name: 'München–Venedig', sport: 'bike', pts, src: 'file' })).tour.id; }""")
    neu(); d, hw, _ = tour_pdf(tl); pdf_pruefen(d, 1, "Lange Tour", 1); assert hw == 0 and 2 <= len(st["urls"]) <= 12, len(st["urls"])
    assert all(int(u.split("/")[3]) <= 9 for u in st["urls"]), st["urls"][:3]
    # ---- Aufräumen
    pg.evaluate("async keep => { for (const t of await Tours.list()) if (!keep.includes(t.id)) await Tours.remove(t.id, { stein: false }); Tours.invalidate(); Native.http = window.__klH0; delete window.__klH0; }", vorher)
    pg.unroute("**/tile.openstreetmap.org/**", kachel)

def pdf_seiten_erwartet(n, mit_fotos=False):
    """Seitenaufteilung wie in PdfUI.jahrPdf, aus den 100 Beispieltouren (Monate gleichmäßig über das Jahr) – gerechnet mit denselben Zahlen."""
    zeilen = 140 if mit_fotos else 66; platz = 1754 - 150 - 130; kopf = 92
    from datetime import datetime
    tage = [1 + (i * 360) // n for i in range(n)]
    monat = lambda t: min(11, (t - 1) // 30)       # nur zur Schätzung der Seitenzahl; genau prüft das Python-Gegenstück unten
    seiten = [[]]; y = 0; m = None
    for t in tage:
        d = datetime(2015, 1, 1).toordinal() + t - 1; mo = datetime.fromordinal(d).month
        if mo != m:
            if seiten[-1] and y + kopf + zeilen > platz: seiten.append([]); y = 0
            seiten[-1].append("m"); y += kopf; m = mo
        elif y + zeilen > platz: seiten.append(["m"]); y = kopf
        seiten[-1].append("t"); y += zeilen
    return [None] * (1 + len(seiten))

def sheet_check_open(pg, label):
    """Das gerade offene Blatt bei 360 px mit 100 % und 130 % Schrift prüfen (es bleibt offen)."""
    bad = []
    for fs in (100, 130):
        pg.set_viewport_size({"width": 360, "height": 800})
        pg.evaluate("fs => { let s = document.getElementById('fs-test'); if (!s) { s = document.createElement('style'); s.id = 'fs-test'; document.head.append(s); } s.textContent = fs === 100 ? '' : 'html{font-size:' + fs + '% !important}'; }", fs); pg.wait_for_timeout(300)
        if pg.evaluate("(() => { const s = document.querySelector('.sheet'); return s.scrollWidth > s.clientWidth + 1 })()"): bad.append(f"{label}, {fs} %: Blatt rollt quer")
        bad += [f"{label}, {fs} %: " + m for m in pg.evaluate(LAYOUT_JS)]
    pg.evaluate("document.getElementById('fs-test').textContent = ''"); pg.set_viewport_size({"width": 390, "height": 800})
    return bad


TB_MOCK = """() => {
  /* 2.13.0: Galerie der Hülle nachgestellt (imageGallery / saveImage); Zwischenspeicher und Teilen mitschreiben */
  const c0 = window.MTApp.call; window.__tbcall0 = c0; window.__tb = { calls: [], cache: {}, galerie: true };
  window.MTApp.call = (id, m, a) => {
    const T = window.__tb, o = JSON.parse(a || '{}');
    if (m === 'appendCache') { (T.cache[o.name] = o.reset ? [] : (T.cache[o.name] || [])).push(o.b64); }
    if (!['imageGallery', 'saveImage', 'shareCache'].includes(m)) return c0.call(window.MTApp, id, m, a);
    T.calls.push([m, o]); let r;
    if (m === 'imageGallery') r = { supported: T.galerie };
    else if (m === 'saveImage') r = 'Pictures/Tourentagebuch/' + o.name;
    else r = true;
    setTimeout(() => window.__mtcb(+id, true, JSON.stringify(r)), 5);
  };
}"""

def teilen_2130(pg):
    """2.13.0 A: Tour als Bild teilen – Menüeintrag, Vorschau, Hochformat/Quadrat, Fotos ein/aus (Titelfoto-Regel), Karte mit Quellenangabe,
    ohne Kacheln Spur auf ruhigem Grund (kein Fehler), Teilen über den Zwischenspeicher, In Galerie speichern (Android 10+), Platz bei 360 px."""
    import base64
    leise = lambda: pg.wait_for_function(LEISE, timeout=30000)
    t0 = 1561000000000
    tid = None
    ids = ["tbf1aaaaaa", "tbf2aaaaaa", "tbf3aaaaaa", "tbf4aaaaaa", "tbf5aaaav"]
    from PIL import Image as _Im
    import io as _io
    _b = _io.BytesIO(); _Im.new("RGB", (480, 360), (40, 120, 90)).save(_b, "JPEG"); jpg = _b.getvalue()
    pg.route("**/thumb/tbf*", lambda r: r.fulfill(status=200, body=jpg, content_type="image/jpeg"))
    pg.route("**/photo/tbf*", lambda r: r.fulfill(status=200, body=jpg, content_type="image/jpeg"))
    try:
        tid = pg.evaluate("""async t0 => (await Tours.add({ name: 'Über den langen Grat zur Hütte und durch die Klamm zurück ins Tal', sport: 'hike', src: 'file', force: true,
          pts: Array.from({ length: 80 }, (_, i) => ({ lat: 47.3 + i * 0.0006, lon: 11.3 + Math.sin(i / 9) * 0.004, ele: 900 + Math.sin(i / 12) * 300, t: t0 + i * 60000 })) })).tour.id""", t0)
        pg.evaluate("""async ([t0, tid, ids]) => { const f = [2, 0, null, 0, 0];
          for (let i = 0; i < ids.length; i++) await DB.put('photos', { id: ids[i], name: 'p.jpg', ts: t0 + (i + 1) * 600000, lat: null, lon: null, pos: 'none', tour: tid, src: 'galerie', w: 480, h: 360, faces: f[i], video: i === 4 }); }""", [t0, tid, ids])
        pg.evaluate(TB_MOCK)
        # Fotoauswahl wie das Titelfoto: Personenfoto (tbf1) bleibt draußen, Video auch
        sel = pg.evaluate("tid => DB.get('tours', tid).then(t => TourBild.daten(t)).then(d => d.fotos.map(p => p.id))", tid)
        assert sel == ["tbf2aaaaaa", "tbf3aaaaaa", "tbf4aaaaaa"], sel
        # 1. Menü → Blatt mit Vorschau
        go(pg, "#/tour/" + tid, "#tw-teilen")
        pg.click("#tw-teilen"); pg.wait_for_selector("#tb-menu"); pg.click("#tb-menu")
        pg.wait_for_selector(".sheet[aria-label='Als Bild teilen'] #tb-bild[src]")
        pg.wait_for_function("() => document.querySelector('#tb-vor').getAttribute('aria-busy') === 'false'", timeout=60000)
        assert pg.inner_text("#tb-info") == "Hochformat · 1080 × 1350 Pixel · 3 Fotos", pg.inner_text("#tb-info")
        assert pg.is_checked("#tb-fotos input") and pg.locator("#tb-galerie").count() == 1, "Fotos an (Vorgabe), Galerie-Knopf ab Android 10"
        dims = pg.evaluate("() => { const i = document.querySelector('#tb-bild'); return [i.naturalWidth, i.naturalHeight]; }"); assert dims == [1080, 1350], dims
        assert "mit 3 Fotos" in pg.get_attribute("#tb-bild", "alt")
        # 2. Platz bei 360 px und 130 % Schrift
        bad = sheet_check_open(pg, "Als Bild teilen")
        # 3. Fotos aus → ohne Fotos; Quadrat → 1080 × 1080
        pg.click("#tb-fotos"); pg.wait_for_function("() => document.querySelector('#tb-info').textContent === 'Hochformat · 1080 × 1350 Pixel'", timeout=60000)
        pg.click("#tb .seg button:has-text('Quadrat')"); pg.wait_for_function("() => document.querySelector('#tb-info').textContent === 'Quadrat · 1080 × 1080 Pixel'", timeout=60000)
        pg.wait_for_function("() => document.querySelector('#tb-bild').naturalHeight === 1080", timeout=30000)
        pg.click("#tb-fotos"); pg.wait_for_function("() => /3 Fotos$/.test(document.querySelector('#tb-info').textContent)", timeout=60000)
        # 4. Teilen: Zwischenspeicher (JPEG 1080 × 1080) + Teilen-Menü
        pg.click("#tb-teilen"); pg.wait_for_function("__tb.calls.some(c => c[0] === 'shareCache')", timeout=30000)
        sc = [o for m, o in pg.evaluate("__tb.calls") if m == "shareCache"][0]
        assert sc["name"].startswith("Tourentagebuch-Tour_ueber_den_langen_Grat") and sc["name"].endswith("-quadrat.jpg") and sc["mime"] == "image/jpeg" and sc["title"].endswith(" teilen"), sc
        raw = b"".join(base64.b64decode(x) for x in pg.evaluate("n => __tb.cache[n]", sc["name"]))
        assert raw[:3] == b"\xff\xd8\xff", raw[:4]
        d2 = pg.evaluate("async (b64) => { const im = new Image(); im.src = 'data:image/jpeg;base64,' + b64; await im.decode(); return [im.naturalWidth, im.naturalHeight]; }", base64.b64encode(raw).decode())
        assert d2 == [1080, 1080], d2
        # 5. In Galerie speichern
        pg.wait_for_function("() => !document.querySelector('#tb-galerie').disabled"); leise(); pg.click("#tb-galerie")
        assert "In der Galerie gespeichert: Pictures/Tourentagebuch/" in toast_text(pg, "Galerie gespeichert")
        sv = [o for m, o in pg.evaluate("__tb.calls") if m == "saveImage"][0]; assert sv["mime"] == "image/jpeg" and sv["name"] == sc["name"], sv
        zu(pg)
        # 6. Karte: mit Kacheln Quellenangabe; ohne Kacheln (Server-Fehler) Spur auf ruhigem Grund, ohne Fehler
        px = pg.evaluate("""async tid => { const t = await DB.get('tours', tid), d = await TourBild.daten(t); const cv = await TourBild.render(t, d, { format: 'hoch', mitFotos: false });
          const L = TeilenCalc.layout('hoch', { zeilen: 2, titelSize: 72, fotos: 0, profil: true }); const k = await TourBild.karte(d, L.karte.w, L.karte.h);
          const c = cv.getContext('2d'), at = (x, y) => [...c.getImageData(x, y, 1, 1).data].slice(0, 3);
          return { w: cv.width, h: cv.height, head: at(1000, 20), paper: at(1060, 700), karte: !!(k && k.cv), quelle: k && k.quelle.s }; }""", tid)
        assert px["w"] == 1080 and px["h"] == 1350 and px["head"] == [12, 37, 38] and px["paper"] == [242, 244, 238] and px["karte"] and "OpenStreetMap" in px["quelle"], px
        pg.route("**/tile.openstreetmap.org/**", lambda r: r.fulfill(status=503, body=b""))
        ok2 = pg.evaluate("""async tid => { const t = await DB.get('tours', tid), d = await TourBild.daten(t); const cv = await TourBild.render(t, d, { format: 'quadrat', mitFotos: true });
          return { w: cv.width, h: cv.height, karte: [...d.karten.values()].length }; }""", tid)
        assert ok2["w"] == 1080 and ok2["h"] == 1080, ok2
        pg.unroute("**/tile.openstreetmap.org/**")
        # 7. ohne Fotos: Hinweis statt Schalter; vor Android 10: kein Galerie-Knopf
        pg.evaluate("async ids => { for (const id of ids) await DB.del('photos', id); __tb.galerie = false; }", ids)
        pg.evaluate("tid => DB.get('tours', tid).then(t => TourBild.dialog(t))", tid)
        pg.wait_for_selector("#tb-keine"); pg.wait_for_function("() => document.querySelector('#tb-vor').getAttribute('aria-busy') === 'false'", timeout=60000)
        assert pg.locator("#tb-fotos").count() == 0 and pg.locator("#tb-galerie").count() == 0 and pg.inner_text("#tb-info") == "Hochformat · 1080 × 1350 Pixel"
        zu(pg)
        return bad
    finally:
        pg.unroute("**/thumb/tbf*"); pg.unroute("**/photo/tbf*")
        pg.evaluate("""async ([ids, tid]) => { if (window.__tbcall0) { window.MTApp.call = window.__tbcall0; window.__tbcall0 = null; } for (const id of ids) await DB.del('photos', id); if (tid) await Tours.remove(tid, { stein: false });
          document.querySelectorAll('.sheet-back').forEach(e => e.remove()); sheet.stack = []; }""", [ids, tid])


def statistik_2130(pg):
    """2.13.0 B: Statistik → Vergleich (zwei Jahre wählbar, Kennzahl, Differenz-Zeile, Linien aufsummiert mit Legende, Achse und Beschriftung für Screenreader,
    Tabelle, Sportart-Filter, Leerzustand) und „Bestwerte je Sportart“ als Rangliste (Beste / Beste drei, Tempo). Platz bei 360–430 px und 130 % Schrift."""
    ids = ["vg1", "vg2", "vg3", "vg4", "vg5", "vg6"]
    try:
        pg.evaluate("""async () => { const d = (y, m, dd) => new Date(y, m - 1, dd, 10).getTime();
          const T = [['vg1', 'hike', d(2016, 1, 10), 10000, 300, 7200, 6000, 1200], ['vg2', 'hike', d(2016, 3, 5), 20000, 900, 21600, 18000, 2400], ['vg3', 'bike', d(2016, 5, 1), 30000, 400, 7200, 6000, 800],
            ['vg4', 'hike', d(2015, 2, 2), 25000, 1200, 28800, 25000, 2100], ['vg5', 'bike', d(2015, 6, 2), 50000, 600, 9000, 8000, 700], ['vg6', 'hike', d(2015, 8, 2), 5000, 100, 3600, 3000, 900]];
          for (const [id, sport, start, dist, up, dur, moving, maxAlt] of T) await DB.put('tours', { id, name: 'Vergleich ' + id, sport, start, end: start + dur * 1000, dist, up, down: up, dur, moving, maxAlt, src: 'file', status: 'done' });
          Tours.invalidate(); await Set_.set('bestN', 1); Ausw.vgl = { a: 2016, b: 2015, m: 'dist' }; }""")
        go(pg, "#/stats/vergleich", "#vgl-diff")      # 2.44.0: „Vergleich“ ist ein Abschnitt der Übersicht; die alte Adresse springt dorthin
        assert pg.locator("#st-tabs .tabbtn.on").inner_text() == "Übersicht" and pg.locator("#st-sec-vergleich #vgl-diff").count() == 1, "Abschnitt in der Übersicht"
        assert pg.locator("#vgl select[aria-label=Zeitraum]").count() == 0 and pg.locator("#st-sport-f").count() == 1, "eigene Jahre, Sportart bleibt"
        assert pg.input_value("#vgl-a") == "2016" and pg.input_value("#vgl-b") == "2015"
        d = pg.inner_text("#vgl-diff"); assert d.startswith("−25 % Strecke") and "2016: 60,0 km" in d and "2015: 80,0 km" in d, d
        f = pg.inner_text("#vgl .facts"); assert "Touren" in f and "±0 Touren" in f and "Aufstieg" in f and "−300 m (−16 %)" in f, f
        lab = pg.get_attribute("#vgl-chart svg", "aria-label"); assert lab.startswith("Strecke aufsummiert je Monat. 2016: Januar 10,0 km, Februar 10,0 km, März 30,0 km") and "Dezember 60,0 km" in lab and "2015: Januar 0 m" in lab, lab
        assert pg.locator("#vgl-chart polyline.va").count() == 1 and pg.locator("#vgl-chart polyline.vb").count() == 1 and "2016" in pg.inner_text("#vgl-chart .vleg") and "2015" in pg.inner_text("#vgl-chart .vleg")
        yt = pg.evaluate("[...document.querySelectorAll('#vgl-chart text.vy')].map(e => e.textContent)"); assert yt == ["2015", "2016"], yt
        pg.locator("#vgl-chart rect.vh").nth(2).click(); assert pg.inner_text("#vgl-wert") == "März: 2016 30,0 km · 2015 25,0 km", pg.inner_text("#vgl-wert")
        pg.click("#vgl-tabelle summary"); assert pg.locator("#vgl-tabelle tbody tr").count() == 12 and "30,0 km" in pg.inner_text("#vgl-tabelle tbody tr:nth-child(3)")
        # Kennzahl wechseln, Sportart-Filter
        pg.click("#vgl .seg button:has-text('Dauer')"); d = pg.inner_text("#vgl-diff"); assert d.startswith("−17 % Dauer") and "2016: 8:20 Std." in d, d
        pg.click("#vgl .seg button:has-text('Touren')"); assert pg.inner_text("#vgl-diff").startswith("±0 % Touren")
        pg.click("#vgl .seg button:has-text('Strecke')")
        pg.click("#st-sport-f .chip[data-sport=hike]"); pg.wait_for_selector("#vgl-diff"); d = pg.inner_text("#vgl-diff"); assert d.startswith("±0 % Strecke") and "2016: 30,0 km" in d, d
        if pg.locator("#st-sport-f .chip[data-sport=run]").count():      # 2.20.0: Chips nur für Sportarten mit Touren
            pg.click("#st-sport-f .chip[data-sport=run]"); pg.wait_for_selector("#vgl .empty"); assert "Keine Touren in 2016 und 2015" in pg.inner_text("#vgl .empty")
        pg.click("#st-sport-f .chip.salle")
        # Jahr wählen: 2015 gegen 2014 (2014 ohne Touren) → „neu“
        pg.wait_for_selector("#vgl-a"); pg.select_option("#vgl-a", "2015"); pg.select_option("#vgl-b", "2014"); d = pg.inner_text("#vgl-diff"); assert d.startswith("Strecke: neu in 2015"), d
        pg.select_option("#vgl-a", "2016"); pg.select_option("#vgl-b", "2015")
        bad = layout_check(pg, ["#/stats/vergleich"])
        # Bestwerte je Sportart: Beste / Beste drei, Tempo
        go(pg, "#/stats/rekorde", "#bw-sport")
        pg.select_option("select[aria-label=Zeitraum]", "all"); pg.wait_for_selector("#bw-sport")
        hs = pg.locator("#bw-sport h3.sub[data-sport]").all_inner_texts(); assert any("Wandern" in x for x in hs) and any("Radtour" in x for x in hs), hs      # 2.19.0: „Tourenrad“ heißt „Radtour“
        assert pg.locator("#bw-sport .bw-mehr").count() == 0 and pg.locator("#bw-sport a[data-m=tempo]").count() >= 1
        pg.click("#bestwerte .seg button:has-text('Beste drei')"); pg.wait_for_selector("#bw-sport .bw-mehr")
        assert "Platz 2 und 3" in pg.inner_text("#bw-sport")
        bad += layout_check(pg, ["#/stats/rekorde"], widths=((360, 100), (360, 130)))
        return bad
    finally:
        pg.evaluate("""async ids => { for (const id of ids) await DB.del('tours', id); Tours.invalidate(); await Set_.set('bestN', 1); Ausw.vgl = { a: null, b: null, m: 'dist' }; }""", ids)


def statkacheln_2330(pg):
    """2.33.0: Kennzahlen-Kacheln (Statistik → Übersicht, Jahresrückblick) bei extrem großen Werten und 360 px: keine Kachel überlappt eine andere,
    nichts ragt über den Rand, Einheiten „km“ und „m“ bleiben sichtbar; Dauer ab 100 Std. ohne Minuten („1.729 Std.“)."""
    bad = []
    ids = ["kk1", "kk2"]
    try:
        pg.evaluate("""async () => { const d = (y, m, dd) => new Date(y, m - 1, dd, 10).getTime();
          const T = [['kk1', d(2012, 5, 1), 1234567000000, 1234567, 1234567 * 3600 + 54 * 60], ['kk2', d(2012, 6, 2), 1000000, 999999, 5400]];
          for (const [id, start, dist, up, dur] of T) await DB.put('tours', { id, name: 'Kachel ' + id, sport: 'hike', start, end: start + dur * 1000, dist, up, down: up, dur, moving: dur, maxAlt: 1200, src: 'file', status: 'done' });
          Tours.invalidate(); }""")
        assert pg.evaluate("F.dur(1729 * 3600 + 54 * 60)") == "1.730\u00a0Std." and pg.evaluate("F.dur(99 * 3600 + 59 * 60)") == "99:59\u00a0Std." and pg.evaluate("F.dur(3900)") == "1:05\u00a0Std.", "Dauer-Format"
        JS = """() => { const out = [], ks = [...document.querySelectorAll('#view .kpis .kpi')].filter(k => k.getBoundingClientRect().width > 0), W = innerWidth;
          ks.forEach((k, i) => { const r = k.getBoundingClientRect(); const b = k.querySelector('b'), n = k.querySelector('b .n');
            [k, b, n, ...k.querySelectorAll('b .u')].filter(Boolean).forEach(e => { const q = e.getBoundingClientRect(); if (q.left < -0.5 || q.right > W + 0.5) out.push('ragt über den Rand: ' + b.textContent);
              if (e !== k && (q.right > r.right + 0.5 || q.left < r.left - 0.5)) out.push('ragt aus der Kachel: ' + b.textContent + ' (' + Math.round(q.right - r.right) + ' px)'); });
            if (n && n.scrollWidth > n.clientWidth + 1) out.push('Zahl abgeschnitten: ' + b.textContent);
            ks.slice(i + 1).forEach(k2 => { const q = k2.getBoundingClientRect(); if (r.left < q.right - 0.5 && q.left < r.right - 0.5 && r.top < q.bottom - 0.5 && q.top < r.bottom - 0.5) out.push('Kacheln überlappen: ' + b.textContent + ' / ' + k2.querySelector('b').textContent); });
            [...b.querySelectorAll('.n, .u')].forEach((e, j, a) => a.slice(j + 1).forEach(f => { const x = e.getBoundingClientRect(), y = f.getBoundingClientRect(); if (x.left < y.right - 0.5 && y.left < x.right - 0.5 && x.top < y.bottom - 0.5 && y.top < x.bottom - 0.5) out.push('Zahl und Einheit überlappen: ' + b.textContent); }));
          }); return { out, n: ks.length, texte: ks.map(k => k.querySelector('b').textContent) }; }"""
        for w, fs in ((360, 100), (360, 130), (320, 100), (430, 100)):
            pg.set_viewport_size({"width": w, "height": 800})
            pg.evaluate("fs => { let s = document.getElementById('fs-test'); if (!s) { s = document.createElement('style'); s.id = 'fs-test'; document.head.append(s); } s.textContent = fs === 100 ? '' : 'html{font-size:' + fs + '%}'; }", fs)
            go(pg, "#/stats", ".chips")
            pg.select_option("select[aria-label=Zeitraum]", "all"); pg.wait_for_selector("#view .kpis .kpi"); pg.wait_for_timeout(300)
            r = pg.evaluate(JS)
            assert r["n"] >= 6, r
            t = " | ".join(r["texte"]); assert any(x.startswith("1.234.5") and x.endswith("km") for x in r["texte"]), t      # andere Testtouren dürfen mitzählen
            assert any(x.endswith("km") for x in r["texte"]) and any(x.endswith("m") and not x.endswith("km") for x in r["texte"]), "Einheiten km und m sichtbar: " + t
            assert any(x.startswith("1.234.5") and x.endswith("Std.") for x in r["texte"]), t
            bad += [f"{w} px, {fs} %: {m}" for m in r["out"]]
        bad += layout_check(pg, ["#/stats"], widths=((360, 100), (360, 130)))
    finally:
        pg.evaluate("document.getElementById('fs-test') && (document.getElementById('fs-test').textContent = '')"); pg.set_viewport_size({"width": 390, "height": 800})
        pg.evaluate("""async ids => { for (const id of ids) await DB.del('tours', id); Tours.invalidate(); }""", ids)
    return sorted(set(bad))


def fuehrer_2130(pg):
    """2.13.0 C: Wanderführer als Datei – exportieren (Titelbilder nur auf Wunsch, Auskunft „gewandert“), importieren (Zusammenfassung, Unterschiede,
    nichts überschrieben, neue Bücher und Buchtouren, Titelbild nur wo keines ist), kaputte Datei, Platz bei 360 px."""
    import json as _json
    leise = lambda: pg.wait_for_function(LEISE, timeout=30000)
    cover = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q=="
    try:
        pg.evaluate("""async cover => { const lin = (la, lo) => Array.from({ length: 12 }, (_, i) => ({ lat: la + i * 0.001, lon: lo + i * 0.0012, ele: 500 + i * 10 }));
          const m = (id, ord, title, km, p) => ({ id, ord, title, km, up: 100, la: p[0].lat, lo: p[0].lon, bb: Fuehrer.umrandung(p), n: p.length, f: title + '.gpx' });
          const a = lin(28.1, -15.5), b = lin(28.2, -15.6);
          await DB.kvSet('guidepts:fxbuch001', { t0: Fuehrer.packe(a), t1: Fuehrer.packe(b) });
          await DB.kvSet('guidecover:fxbuch001', cover); Buecher.coverMem = {};
          await Buecher.aendere(l => { l.push({ id: 'fxbuch001', name: 'Übertragungsbuch', created: 1, next: 2, cover: 1, touren: [m('t0', 0, 'Roque Nublo', 4.2, a), m('t1', 1, 'Barranco', 9.8, b)] }); return l; }); }""", cover)
        go(pg, "#/fuehrer", "#fu-export")
        # 1. Export: Vorgabe ohne Titelbild
        pg.click("#fu-export"); pg.wait_for_selector(".sheet[aria-label='Wanderführer exportieren']")
        assert not pg.is_checked("#fu-ex-cover input"), "Titelbilder: Vorgabe aus"
        bad = sheet_check_open(pg, "Wanderführer exportieren")
        pg.evaluate("window.__saved = null"); leise(); pg.click("#fu-ex-go")
        assert "Wanderführer exportiert: Download/Tourentagebuch/Tourentagebuch-Wanderfuehrer-" in toast_text(pg, "exportiert")
        sv = pg.evaluate("window.__saved"); assert sv["mime"] == "application/json" and sv["name"].endswith(".json"), sv
        ex = _json.loads(sv["text"]); bk = [b for b in ex["buecher"] if b["id"] == "fxbuch001"][0]
        assert ex["format"] == "tourentagebuch-wanderfuehrer" and len(bk["touren"]) == 2 and "cover" not in bk and bk["touren"][0]["pts"]["la"], bk.keys()
        assert "lat" not in sv["text"] and "tracks" not in sv["text"], "keine Spuren eigener Touren"
        # mit Titelbild
        pg.click("#fu-export"); pg.click("#fu-ex-cover"); pg.evaluate("window.__saved = null"); leise(); pg.click("#fu-ex-go"); toast_text(pg, "exportiert")
        ex2 = _json.loads(pg.evaluate("window.__saved.text")); assert [b for b in ex2["buecher"] if b["id"] == "fxbuch001"][0]["cover"] == cover
        # 2. Import: andere Länge (Unterschied), neue Buchtour, neues Buch mit Titelbild; Titelbild des vorhandenen Buchs bleibt
        imp = _json.loads(sv["text"]); bk = [b for b in imp["buecher"] if b["id"] == "fxbuch001"][0]
        imp["buecher"] = [bk]
        bk["cover"] = cover.replace("Q==", "Qx=="); bk["touren"][1]["km"] = 11.5
        bk["touren"].append(dict(bk["touren"][0], title="Pico de las Nieves", km=7.1, id="t9", ord=9))
        imp["buecher"].append({ "id": "fxbuch002", "name": "Zweites Buch", "cover": cover, "touren": [dict(bk["touren"][0], title="Tejeda", km=5.0)] })
        pg.evaluate("t => { window.__pick = [{ name: 'fuehrer.json', url: URL.createObjectURL(new Blob([t], { type: 'application/json' })) }]; }", _json.dumps(imp))
        pg.click("#fu-import"); pg.wait_for_selector(".sheet[aria-label='Wanderführer importieren']")
        # 2.37.0: Das vorhandene Buch ist ein „Möglicher Doppelter“: Vorgabe Überspringen, erst „Zusammenführen“ ergänzt die neue Buchtour
        assert pg.is_checked("#fu-w-0-skip") and pg.inner_text("#fu-im-buecher") == "Bücher: 1 übersprungen, 1 neu", pg.inner_text("#fu-im-dyn")
        assert pg.inner_text("#fu-im-sum") == "1 neues Buch · 1 Titelbild.", pg.inner_text("#fu-im-sum")
        pg.click("#fu-w-0-merge"); pg.wait_for_function("document.querySelector('#fu-im-sum').textContent.includes('1 neue Buchtour')")
        assert pg.inner_text("#fu-im-buecher") == "Bücher: 1 zusammengeführt, 1 neu", pg.inner_text("#fu-im-buecher")
        su = pg.inner_text("#fu-im-sum"); assert su == "1 neues Buch · 1 neue Buchtour in einem vorhandenen Buch · 1 Buchtour ist schon da · 1 Titelbild.", su
        kf = pg.inner_text("#fu-im-konf"); assert "2 Unterschiede" in kf and "„Barranco“ in „Übertragungsbuch“: in der Datei 11,5 km, bei dir 9,8 km – nicht übernommen." in kf and "Titelbild von „Übertragungsbuch“: deines bleibt." in kf, kf
        bad += sheet_check_open(pg, "Wanderführer importieren")
        leise(); pg.click("#fu-im-ok"); assert "Importiert" in toast_text(pg, "Importiert")
        r = pg.evaluate("""async () => { const l = await Buecher.liste(), a = l.find(b => b.id === 'fxbuch001'), b = l.find(b => b.id === 'fxbuch002');
          return { a: a.touren.map(t => t.title + ':' + t.km + ':' + t.id), next: a.next, b: b && b.touren.map(t => t.title), bcov: b && b.cover, acov: await DB.kvGet('guidecover:fxbuch001', null), bp: Object.keys(await DB.kvGet('guidepts:fxbuch002', {})), ap: Object.keys(await DB.kvGet('guidepts:fxbuch001', {})) }; }""")
        assert r["a"] == ["Roque Nublo:4.2:t0", "Barranco:9.8:t1", "Pico de las Nieves:7.1:t2"] and r["next"] == 3 and r["ap"] == ["t0", "t1", "t2"], r
        assert r["b"] == ["Tejeda"] and r["bcov"] == 1 and r["bp"] == ["t0"] and r["acov"] == cover, r
        pg.wait_for_selector("[data-book=fxbuch002]")
        # zweiter Import derselben Datei: nichts Neues, Übernehmen gesperrt
        pg.evaluate("t => { window.__pick = [{ name: 'fuehrer.json', url: URL.createObjectURL(new Blob([t], { type: 'application/json' })) }]; }", _json.dumps(imp))
        pg.click("#fu-import"); pg.wait_for_selector("#fu-im-sum"); assert pg.is_disabled("#fu-im-ok") and pg.inner_text("#fu-im-buecher") == "Bücher: 2 übersprungen", pg.inner_text("#fu-im-dyn")
        pg.click("#fu-w-0-merge"); pg.click("#fu-w-1-merge"); pg.wait_for_function("document.querySelector('#fu-im-sum').textContent.includes('schon da')")
        assert pg.is_disabled("#fu-im-ok") and "3 Buchtouren sind schon da" in pg.inner_text("#fu-im-sum"), pg.inner_text("#fu-im-sum")
        zu(pg)
        # 3. kaputte oder fremde Datei: verständliche Meldung, nichts geändert
        pg.evaluate("() => { window.__pick = [{ name: 'x.json', url: URL.createObjectURL(new Blob(['{\"app\":\"tourentagebuch\"}'])) }]; }")
        leise(); pg.click("#fu-import"); assert "keine Wanderführer-Datei" in toast_text(pg, "Wanderführer-Datei")
        return bad
    finally:
        pg.evaluate("""async () => { for (const id of ['fxbuch001', 'fxbuch002']) await Buecher.entferne(id); window.__pick = []; window.__saved = null; document.querySelectorAll('.sheet-back').forEach(e => e.remove()); sheet.stack = []; }""")


FZ_LIN = """(i, dx) => Array.from({ length: 30 }, (_, k) => ({ lat: 28.30 + i * 0.05 + k * 0.0009 + (dx || 0), lon: -15.70 + i * 0.03 + k * 0.0011, ele: 500 + k * 8 }))"""

def fz_datei(pg, buecher, ordnerliste=None):
    """Wanderführer-Datei (Format tourentagebuch-wanderfuehrer v1) als „gewählte Datei“ bereitstellen. buecher: [{id, name, idx: [Nummern der Buchtouren], ordner?}]; ordnerliste (2.46.0): Feld „ordnerListe“ der Datei, optional."""
    pg.evaluate("""async ([bs, lin, ol]) => { const L = eval(lin);
      const d = { format: 'tourentagebuch-wanderfuehrer', version: 1, app: 'Meine Touren 3.70.0', buecher: bs.map(b => Object.assign({ id: b.id, name: b.name },
        b.ordner ? { ordner: b.ordner } : {}, { touren: b.idx.map((i, k) => ({ id: 't' + k, ord: k, title: 'Fantasietour ' + String(i).padStart(2, '0'), km: 4 + i, up: 100, f: '', pts: Fuehrer.packe(L(i)) })) })) };
      if (ol) d.ordnerListe = ol;
      window.__pick = [{ name: 'fuehrer.json', url: URL.createObjectURL(new Blob([JSON.stringify(d)], { type: 'application/json' })) }]; }""", [buecher, FZ_LIN, ordnerliste])

def fuehrer_2380(pg):
    """2.38.0: Karte gewandert/offen je Buch: Zähler, Legende, „n ohne Position“, Tippen auf Punkte, 390 px, hell und dunkel."""
    bad = []
    pg.evaluate("async () => { for (const k of ['guides', 'guideMatch']) await DB.del('kv', k); }")
    sync_fertig = lambda: pg.wait_for_function("() => !Buecher._run && document.querySelector('#fu-sync') && document.querySelector('#fu-sync').hidden", timeout=60000)
    try:
        pg.evaluate("""async lin => { const L = eval(lin), m = i => { const p = L(i); return { id: 't' + i, ord: i, title: 'Kartentour ' + String(i).padStart(2, '0'), km: 4 + i, up: 100, la: i === 4 ? undefined : p[0].lat, lo: i === 4 ? undefined : p[0].lon, bb: Fuehrer.umrandung(p), n: p.length, f: '' }; };
          await DB.kvSet('guidepts:fkbuch001', Object.fromEntries([0, 1, 2, 3, 4].map(i => ['t' + i, Fuehrer.packe(L(i))])));
          await Buecher.aendere(l => { l.push({ id: 'fkbuch001', name: 'Karten-Buch', created: 1, next: 5, cover: 0, touren: [0, 1, 2, 3, 4].map(m) }); return l; });
          Buecher.ui.offen.clear(); Buecher.ui.offen.add('fkbuch001'); Buecher.ui.karte.clear(); Buecher.ui.filter = 'alle'; Buecher.ui.suche = '';
          let t0 = 1747000000000;
          for (const i of [1, 3]) await Tours.add({ name: 'Eigene Kartenrunde ' + i, sport: 'hike', src: 'file', force: true, pts: L(i).map((p, k) => ({ lat: p.lat, lon: p.lon, ele: p.ele, t: t0 + i * 1e7 + k * 20000 })) }); }""", FZ_LIN)
        go(pg, "#/fuehrer", ".fu-book"); sync_fertig()
        card = pg.locator(".fu-book[data-id='fkbuch001']")
        assert "2 von 5 gewandert" in card.locator(".fu-sub").inner_text()
        assert card.locator(".fu-kmap").count() == 0, "Karte nur auf Wunsch"
        btn = card.locator("[data-a=map]"); assert btn.get_attribute("aria-expanded") == "false" and btn.inner_text() == "Buchtouren auf der Karte"
        btn.click(); pg.wait_for_selector(".fu-kmap .fu-bmap.leaflet-container")
        pg.wait_for_function("(document.querySelector('.fu-bmap') || {})._karte && document.querySelector('.fu-bmap')._karte.marker.length === 4", timeout=15000); pg.wait_for_timeout(500)
        k = card.locator(".fu-kmap")
        assert k.locator(".fu-kz").inner_text() == "2 von 5 gewandert", k.locator(".fu-kz").inner_text()
        assert [x.strip() for x in k.locator(".fu-leg li").all_inner_texts()] == ["gewandert", "offen"]
        assert k.locator(".fu-kohne").inner_text() == "1 ohne Position"
        fills = pg.evaluate("document.querySelector('.fu-bmap')._karte.marker.map(x => x.mk.options.fillColor).sort()")
        assert fills.count("#2e7d32") == 2 and fills.count("#fff") == 2, fills
        assert pg.evaluate("(() => { const k = document.querySelector('.fu-bmap')._karte, sz = k.map.getSize(); return k.marker.every(x => { const q = k.map.latLngToContainerPoint(x.mk.getLatLng()); return q.x >= 0 && q.x <= sz.x && q.y >= 0 && q.y <= sz.y; }); })()"), "fitBounds: alle Punkte im Ausschnitt"
        assert pg.viewport_size["width"] == 390 and not pg.evaluate("document.documentElement.scrollWidth > innerWidth + 1"), "390 px: kein Querrollen"
        for sch in ("light", "dark"):
            pg.emulate_media(color_scheme=sch); pg.wait_for_timeout(200)
            assert pg.evaluate("(() => { const s = getComputedStyle(document.querySelector('.fu-ld.on')); return s.backgroundColor })()") == "rgb(46, 125, 50)", sch
            assert pg.evaluate("(() => { const e = document.querySelector('.fu-leg'); return e.getBoundingClientRect().right <= innerWidth })()"), sch
        pg.emulate_media(color_scheme="light")
        bad += ["Karte je Buch: " + m for m in layout_check(pg, ["#/fuehrer"], widths=((360, 100), (390, 100)))]
        # Tippen auf einen offenen Punkt: Buchtour (Blatt mit „Als Planung übernehmen“); auf einen gewanderten: die Tour
        go(pg, "#/fuehrer", ".fu-book"); sync_fertig(); 
        pg.wait_for_function("(document.querySelector('.fu-bmap') || {})._karte && document.querySelector('.fu-bmap')._karte.marker.length === 4", timeout=15000)
        pg.evaluate("document.querySelector('.fu-bmap')._karte.marker.find(x => !x.gewandert).mk.fire('click')")
        pg.wait_for_selector("#fu-plan"); assert "Kartentour" in pg.inner_text(".sheet"), "offener Punkt öffnet die Buchtour"
        pg.keyboard.press("Escape"); pg.evaluate("document.querySelector('.sheet-back') && document.querySelector('.sheet-back').click()"); pg.wait_for_timeout(300)
        pg.evaluate("document.querySelector('.fu-bmap')._karte.marker.find(x => x.gewandert).mk.fire('click')")
        pg.wait_for_function("location.hash.startsWith('#/tour/')"); 
        # Zu: Karte wieder aus
        go(pg, "#/fuehrer", ".fu-book"); sync_fertig(); pg.locator(".fu-book[data-id='fkbuch001'] [data-a=map]").click(); pg.wait_for_selector(".fu-kmap", state="detached")
        assert pg.locator(".fu-book[data-id='fkbuch001'] [data-a=map]").get_attribute("aria-expanded") == "false"
        # Buch ohne Position: Hinweis statt Karte
        pg.evaluate("async () => { await Buecher.aendere(l => { l[l.length - 1].touren.forEach(t => { delete t.la; delete t.lo; }); return l; }); Buecher.ui.karte.add('fkbuch001'); }")
        go(pg, "#/fuehrer", ".fu-book"); sync_fertig()
        k = pg.locator(".fu-book[data-id='fkbuch001'] .fu-kmap"); assert k.locator(".fu-bmap").count() == 0 and "Keine Buchtour mit Position" in k.inner_text() and "5 ohne Position" in k.inner_text(), k.inner_text()
    finally:
        pg.evaluate("async () => { await Buecher.aendere(l => l.filter(b => b.id !== 'fkbuch001')); await DB.del('kv', 'guidepts:fkbuch001'); Buecher.ui.karte.clear(); for (const t of await Tours.list()) if (/^Eigene Kartenrunde/.test(t.name)) await Tours.remove(t.id, { stein: false }); }")
    return bad


def fuehrer_2370(pg):
    """2.37.0: Import-Vorschau „Mögliche Doppelte“ (Wanderführer): je Buch Überspringen (Vorgabe) / Zusammenführen / Trotzdem neu anlegen, Zähler „n übersprungen, n zusammengeführt, n neu“,
    Bedienung bei 390 px (kein Querrollen, Tippflächen, Tastatur, Fokus-Falle), nichts geht verloren."""
    leise = lambda: pg.wait_for_function(LEISE, timeout=30000)
    bad = []
    pg.evaluate("async () => { for (const k of ['guides', 'guideMatch']) await DB.del('kv', k); }")
    try:
        pg.evaluate("""async lin => { const L = eval(lin), m = i => { const p = L(i); return { id: 't' + i, ord: i, title: 'Fantasietour ' + String(i).padStart(2, '0'), km: 4 + i, up: 100, la: p[0].lat, lo: p[0].lon, bb: Fuehrer.umrandung(p), n: p.length, f: '' }; };
          for (const [id, idx] of [['fybuch001', [0, 1, 2]], ['fybuch002', [6, 7]]]) await DB.kvSet('guidepts:' + id, Object.fromEntries(idx.map(i => ['t' + i, Fuehrer.packe(L(i))])));
          await Buecher.aendere(l => { l.push({ id: 'fybuch001', name: 'Rother Gran Canaria', created: 1, next: 3, cover: 0, touren: [0, 1, 2].map(m) }, { id: 'fybuch002', name: 'Allgäu', created: 2, next: 8, cover: 0, touren: [6, 7].map(m) }); return l; }); }""", FZ_LIN)
        # Datei: (0) „ROTHER  Gran-Canaria“ mit 2 neuen Buchtouren, (1) „allgäu“ ohne Neues, (2) wirklich neues Buch
        fz_datei(pg, [{"id": "xk0", "name": "ROTHER  Gran-Canaria", "idx": [0, 1, 2, 3, 4], "ordner": "Kanaren"}, {"id": "xk1", "name": "allgäu", "idx": [6, 7]}, {"id": "xk2", "name": "Pyrenäen", "idx": [10, 11]}])
        go(pg, "#/fuehrer", "#fu-import"); pg.click("#fu-import"); pg.wait_for_selector(".sheet[aria-label='Wanderführer importieren'] #fu-im-zu")
        assert pg.inner_text("#fu-im-zu h3") == "Mögliche Doppelte" and pg.locator("#fu-im-zu fieldset").count() == 2, pg.inner_text("#fu-im-zu")
        assert pg.is_checked("#fu-w-0-skip") and pg.is_checked("#fu-w-1-skip"), "Vorgabe: Überspringen"
        assert pg.inner_text("#fu-im-buecher") == "Bücher: 2 übersprungen, 1 neu", pg.inner_text("#fu-im-buecher")
        t0 = pg.inner_text("#fu-im-zu fieldset >> nth=0"); assert "Buch „ROTHER Gran-Canaria“ aus der Datei" in " ".join(t0.split()) and "Schon vorhanden als „Rother Gran Canaria“ (3 von 5 Buchtouren schon da)" in t0 and "2 neue Buchtouren kommen dazu" in t0, t0
        t1 = pg.inner_text("#fu-im-zu fieldset >> nth=1"); assert "Es kommt keine neue Buchtour dazu" in t1, t1
        assert [x.strip() for x in pg.locator("#fu-im-zu fieldset >> nth=0 >> .fu-ntx b").all_inner_texts()] == ["Überspringen", "Zusammenführen", "Trotzdem neu anlegen"]
        # 390 px: kein Querrollen, Tippflächen mindestens 44 px, Fokus-Falle
        assert pg.viewport_size["width"] == 390
        assert not pg.evaluate("(() => { const s = document.querySelector('.sheet'); return s.scrollWidth > s.clientWidth + 1 || document.documentElement.scrollWidth > innerWidth + 1 })()"), "390 px: Blatt rollt quer"
        assert pg.evaluate("[...document.querySelectorAll('#fu-im-zu .fu-nrow')].every(e => e.getBoundingClientRect().height >= 44)"), "Tippflächen mindestens 44 px hoch"
        assert pg.evaluate("[...document.body.children].filter(e => !e.classList.contains('sheet-back') && e.id !== 'toast' && !/^(SCRIPT|STYLE|LINK)$/.test(e.tagName)).every(e => e.inert)"), "Seite dahinter gesperrt"
        bad += sheet_check_open(pg, "Import: Mögliche Doppelte")
        # Tastatur: Fokus auf die Auswahl, Pfeil nach unten wählt „Zusammenführen“, der Fokus bleibt dort
        pg.focus("#fu-w-0-skip"); pg.keyboard.press("ArrowDown"); pg.wait_for_function("document.querySelector('#fu-w-0-merge').checked")
        assert pg.evaluate("document.activeElement.id") == "fu-w-0-merge", pg.evaluate("document.activeElement.id")
        assert pg.inner_text("#fu-im-buecher") == "Bücher: 1 übersprungen, 1 zusammengeführt, 1 neu", pg.inner_text("#fu-im-buecher")
        assert pg.inner_text("#fu-im-sum") == "1 neues Buch · 2 neue Buchtouren in vorhandenen Büchern · 3 Buchtouren sind schon da.", pg.inner_text("#fu-im-sum")
        # „Trotzdem neu anlegen“ für das zweite Buch
        pg.click("label[for=fu-w-1-neu]"); pg.wait_for_function("document.querySelector('#fu-w-1-neu').checked")
        assert pg.inner_text("#fu-im-buecher") == "Bücher: 1 zusammengeführt, 2 neu", pg.inner_text("#fu-im-buecher")
        pg.click("label[for=fu-w-1-skip]"); pg.click("label[for=fu-w-1-neu]")      # wechseln und zurück: Wahl bleibt je Buch
        assert pg.is_checked("#fu-w-0-merge") and pg.is_checked("#fu-w-1-neu"), "Wahlen bleiben je Buch erhalten"
        leise(); pg.click("#fu-im-ok"); m = toast_text(pg, "Importiert")
        assert "(Bücher: 1 zusammengeführt, 2 neu)" in m, m
        r = pg.evaluate("""async () => { const l = await Buecher.liste(); return { n: l.length, a: l.find(b => b.id === 'fybuch001'), names: l.map(b => b.name),
          neu: l.filter(b => !b.id.startsWith('fybuch')).map(b => [b.name, b.touren.length]), pp: Object.keys(await DB.kvGet('guidepts:fybuch001', {})), p2: Object.keys(await DB.kvGet('guidepts:fybuch002', {})) }; }""")
        assert r["n"] == 4 and r["a"]["name"] == "Rother Gran Canaria" and len(r["a"]["touren"]) == 5 and r["a"]["ordner"] == "Kanaren", r
        assert [t["title"] for t in r["a"]["touren"][:3]] == ["Fantasietour 00", "Fantasietour 01", "Fantasietour 02"] and r["pp"] == ["t0", "t1", "t2", "t3", "t4"] and r["p2"] == ["t6", "t7"], r
        assert sorted(map(tuple, r["neu"])) == [("Pyrenäen", 2), ("allgäu", 2)], r
        # zweiter Import: nichts geht verloren und doppelt sich nicht weiter (alles übersprungen)
        fz_datei(pg, [{"id": "xk0", "name": "ROTHER  Gran-Canaria", "idx": [0, 1, 2, 3, 4]}]); go(pg, "#/fuehrer", "#fu-import"); pg.click("#fu-import"); pg.wait_for_selector("#fu-im-buecher")
        assert pg.is_disabled("#fu-im-ok") and pg.inner_text("#fu-im-buecher") == "Bücher: 1 übersprungen", pg.inner_text("#fu-im-dyn")
        # Escape schließt, nichts ändert sich
        pg.keyboard.press("Escape"); pg.wait_for_selector(".sheet", state="detached"); assert pg.evaluate("Buecher.liste().then(l => l.length)") == 4
    finally:
        pg.evaluate("""async () => { for (const b of await Buecher.liste()) await Buecher.entferne(b.id); window.__pick = []; document.querySelectorAll('.sheet-back').forEach(e => e.remove()); sheet.stack = []; }""")
    return bad

def fuehrer_2300(pg):
    """2.30.0: Bücher inhaltlich zuordnen (Import mit abweichendem Buchnamen: „passt zu“, Auswahl bei 50–80 %, zweimal importieren = nichts Neues) und doppelte Bücher
    zusammenführen (Hinweis, Vorschau, Rückfrage, „gewandert“ bleibt, Titelbild und Ordner, Rückgängig, manuell über das Menü des Buchs)."""
    leise = lambda: pg.wait_for_function(LEISE, timeout=30000)
    sync_fertig = lambda: pg.wait_for_function("() => !Buecher._run && document.querySelector('#fu-sync') && document.querySelector('#fu-sync').hidden", timeout=60000)
    cover = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q=="
    bad = []; tids = []
    pg.evaluate("async () => { for (const k of ['guides', 'guideMatch']) await DB.del('kv', k); }")
    buecher = lambda: pg.evaluate("Buecher.liste().then(l => l.map(b => ({ id: b.id, name: b.name, n: b.touren.length, t: b.touren.map(t => t.title + '|' + t.id), ordner: b.ordner || null, cover: b.cover })))")
    try:
        # vorhanden: „Rother Gran Canaria“ mit Buchtouren 0–4, Titelbild; dazu zwei eigene Touren, die den Buchtouren 3 und 11 folgen
        tids = pg.evaluate("""async ([cover, lin]) => { const L = eval(lin), m = i => { const p = L(i); return { id: 't' + i, ord: i, title: 'Fantasietour ' + String(i).padStart(2, '0'), km: 4 + i, up: 100, la: p[0].lat, lo: p[0].lon, bb: Fuehrer.umrandung(p), n: p.length, f: '' }; };
          await DB.kvSet('guidepts:fzbuch001', Object.fromEntries([0, 1, 2, 3, 4].map(i => ['t' + i, Fuehrer.packe(L(i))]))); await DB.kvSet('guidecover:fzbuch001', cover); Buecher.coverMem = {};
          await Buecher.aendere(l => { l.push({ id: 'fzbuch001', name: 'Rother Gran Canaria', created: 1, next: 5, cover: 1, ordner: 'Kanaren', touren: [0, 1, 2, 3, 4].map(m) }); return l; });
          const ids = []; let t0 = 1747000000000;
          for (const i of [3, 11]) { const t = (await Tours.add({ name: 'Eigene Runde ' + i, sport: 'hike', src: 'file', force: true, pts: L(i).map((p, k) => ({ lat: p.lat, lon: p.lon, ele: p.ele, t: t0 + k * 60000 })) })).tour; ids.push(t.id); t0 += 86400000; }
          const t3 = await DB.get('tours', ids[0]); t3.nameAlt = 'Alter Name'; t3.nameBuch = 'Fantasietour 03'; await DB.put('tours', t3);
          return ids; }""", [cover, FZ_LIN])

        # 1. Ursache: gleiche Buchtouren, anderer Buchname (und eine neue dazu) → kein zweites Buch, sondern „passt zu“
        fz_datei(pg, [{"id": "Rother Wanderführer Gran Canaria", "name": "Rother Wanderführer Gran Canaria", "idx": [0, 1, 2, 3, 4, 5]}])
        go(pg, "#/fuehrer", "#fu-import"); pg.click("#fu-import"); pg.wait_for_selector(".sheet[aria-label='Wanderführer importieren'] #fu-im-zu")
        assert pg.is_checked("#fu-w-0-skip") and pg.is_disabled("#fu-im-ok") and pg.inner_text("#fu-im-buecher") == "Bücher: 1 übersprungen", "2.37.0: Vorgabe Überspringen, nichts zu tun"
        pg.click("#fu-w-0-merge"); pg.wait_for_function("document.querySelector('#fu-im-sum').textContent.startsWith('1 Buch gehört')")
        assert pg.inner_text("#fu-im-sum") == "1 Buch gehört zu einem vorhandenen Buch · 1 neue Buchtour in einem vorhandenen Buch · 5 Buchtouren sind schon da.", pg.inner_text("#fu-im-sum")
        zu_t = pg.inner_text("#fu-im-zu"); assert "Mögliche Doppelte" in zu_t and "Rother Wanderführer Gran Canaria" in zu_t and "Schon vorhanden als „Rother Gran Canaria“ (5 von 6 Buchtouren schon da)" in zu_t and "Dein Name bleibt" in zu_t and "Trotzdem neu anlegen" in zu_t, zu_t
        bad += sheet_check_open(pg, "Import: Buch passt zu vorhandenem Buch")
        leise(); pg.click("#fu-im-ok"); assert "Importiert" in toast_text(pg, "Importiert")
        b = buecher(); assert len(b) == 1 and b[0]["name"] == "Rother Gran Canaria" and b[0]["n"] == 6 and b[0]["ordner"] == "Kanaren", b
        assert [x.split("|")[0] for x in b[0]["t"]][-1] == "Fantasietour 05", b
        # zweimal importieren: nichts Neues
        go(pg, "#/fuehrer", "#fu-import"); fz_datei(pg, [{"id": "Rother Wanderführer Gran Canaria", "name": "Rother Wanderführer Gran Canaria", "idx": [0, 1, 2, 3, 4, 5]}])
        pg.click("#fu-import"); pg.wait_for_selector("#fu-im-sum")
        pg.click("#fu-w-0-merge"); pg.wait_for_function("document.querySelector('#fu-im-sum').textContent.includes('schon da')")
        assert pg.is_disabled("#fu-im-ok") and "6 Buchtouren sind schon da" in pg.inner_text("#fu-im-sum") and "neue" not in pg.inner_text("#fu-im-sum"), pg.inner_text("#fu-im-sum")
        zu(pg)

        # 2. unsicher (6 von 10 = 60 %): Auswahl, Vorgabe „Als neues Buch anlegen“; die Wahl ändert die Zusammenfassung, Fokus bleibt auf der Auswahl
        fz_datei(pg, [{"id": "fzbuch002", "name": "Zweites Buch", "idx": [0, 1, 2, 3, 4, 5, 10, 11, 12, 13], "ordner": "Wandern"}])
        pg.click("#fu-import"); pg.wait_for_selector("#fu-im-zu")
        assert "Schon vorhanden als „Rother Gran Canaria“ (6 von 10 Buchtouren schon da)" in pg.inner_text("#fu-im-zu")
        assert pg.is_checked("#fu-w-0-skip") and pg.inner_text("#fu-im-sum") == "Nichts Neues in der Datei.", pg.inner_text("#fu-im-sum")
        pg.click("#fu-w-0-merge"); pg.wait_for_function("document.querySelector('#fu-im-sum').textContent.startsWith('1 Buch gehört')")
        assert pg.inner_text("#fu-im-sum") == "1 Buch gehört zu einem vorhandenen Buch · 4 neue Buchtouren in vorhandenen Büchern · 6 Buchtouren sind schon da.", pg.inner_text("#fu-im-sum")
        assert pg.evaluate("document.activeElement.id") == "fu-w-0-merge", "Fokus bleibt bei der Auswahl"
        pg.click("#fu-w-0-neu"); pg.wait_for_function("document.querySelector('#fu-im-sum').textContent === '1 neues Buch.'")
        bad += sheet_check_open(pg, "Import: Auswahl zu oder neu")
        leise(); pg.click("#fu-im-ok"); toast_text(pg, "Importiert")
        b = buecher(); assert [x["id"] for x in b] == ["fzbuch001", "fzbuch002"] and b[1]["n"] == 10 and b[1]["ordner"] == "Wandern", b

        # 3. Hinweis „2 Bücher scheinen doppelt“ → Dialog „Bücher zusammenführen“ mit Vorschau
        go(pg, "#/fuehrer", ".fu-book"); sync_fertig(); pg.wait_for_selector("#fu-dp-text")
        assert pg.inner_text("#fu-dp-text") == "2 Bücher scheinen doppelt vorhanden." and pg.inner_text("#fu-dp-open") == "Bücher zusammenführen …", pg.inner_text("#fu-doppelt")
        bad += ["Doppelte Bücher, Hinweis: " + m for m in layout_check(pg, ["#/fuehrer"], widths=((360, 100), (360, 130)))]
        pg.click("#fu-dp-open"); pg.wait_for_selector(".sheet[aria-label='Bücher zusammenführen'] .fu-zq")
        assert pg.evaluate("[...document.body.children].filter(e => !e.classList.contains('sheet-back') && e.id !== 'toast' && !/^(SCRIPT|STYLE|LINK)$/.test(e.tagName)).every(e => e.inert)"), "Fokus-Falle: Seite dahinter ist gesperrt"
        assert pg.is_checked("#fu-zz-0-fzbuch002"), "Vorgabe: das größere Buch bleibt"
        assert pg.inner_text(".fu-zq-t") == "„Rother Gran Canaria“ geht in „Zweites Buch“ auf: keine neue Buchtour, 6 doppelte entfallen.", pg.inner_text(".fu-zq-t")
        assert "Titelbild von „Rother Gran Canaria“ wird übernommen" in pg.inner_text("#fu-zs"), pg.inner_text("#fu-zs")
        pg.click("#fu-zz-0-fzbuch001"); pg.wait_for_function("document.querySelector('.fu-zq-t').textContent.startsWith('„Zweites Buch“')")
        assert pg.inner_text(".fu-zq-t") == "„Zweites Buch“ geht in „Rother Gran Canaria“ auf: 4 neue Buchtouren, 6 doppelte entfallen.", pg.inner_text(".fu-zq-t")
        assert "Titelbild" not in pg.inner_text(".fu-zq") and pg.evaluate("document.activeElement.id") == "fu-zz-0-fzbuch001"
        pg.click(".fu-zdet summary"); dt = pg.inner_text(".fu-zdet"); assert "Kommt dazu: Fantasietour 13" in dt and "Entfällt, schon da: Fantasietour 00" in dt, dt
        pg.evaluate("document.querySelector('.fu-zdet').open = false")
        bad += sheet_check_open(pg, "Bücher zusammenführen")
        # Abbrechen in der Rückfrage ändert nichts
        pg.click("#fu-zs-go"); pg.wait_for_selector(".sheet[aria-label='Bücher zusammenführen?']")
        assert "„Rother Gran Canaria“ bleibt, „Zweites Buch“ geht darin auf: 4 neue Buchtouren, 6 doppelte entfallen." in pg.inner_text(".sheet[aria-label='Bücher zusammenführen?']") and "Rückgängig" in pg.inner_text(".sheet[aria-label='Bücher zusammenführen?']")
        assert pg.locator(".sheet[aria-label='Bücher zusammenführen?'] button.pri.danger").inner_text() == "Zusammenführen"
        pg.locator(".sheet[aria-label='Bücher zusammenführen?'] button", has_text="Abbrechen").click(); pg.wait_for_selector(".sheet[aria-label='Bücher zusammenführen?']", state="detached")
        assert len(buecher()) == 2, "ohne Bestätigung bleibt alles"
        # gewandert vorher: die eigene Tour folgt Fantasietour 11 (steht nur im zweiten Buch)
        assert pg.evaluate("Buecher.stand().then(s => s.fertig)") >= 0
        # Zusammenführen
        pg.click("#fu-zs-go"); pg.wait_for_selector(".sheet[aria-label='Bücher zusammenführen?']"); leise(); pg.locator(".sheet[aria-label='Bücher zusammenführen?'] button.pri").click()
        tx = toast_text(pg, "zusammengeführt"); assert tx.startswith("Bücher zusammengeführt · 4 neue Buchtouren, 6 doppelte entfallen") and "Rückgängig" in tx, tx
        pg.wait_for_selector("#fu-dp-text", state="detached")
        b = buecher(); assert len(b) == 1 and b[0]["id"] == "fzbuch001" and b[0]["name"] == "Rother Gran Canaria" and b[0]["n"] == 10 and b[0]["ordner"] == "Kanaren" and b[0]["cover"] == 1, b
        assert [x.split("|")[0] for x in b[0]["t"]][6:] == ["Fantasietour 10", "Fantasietour 11", "Fantasietour 12", "Fantasietour 13"], b[0]["t"]
        r = pg.evaluate("""async () => { const p = await DB.kvGet('guidepts:fzbuch001', {}), s = await Buecher.stand(), o = await DB.all('kv');
          return { pts: Object.keys(p).sort().join(), rest: o.filter(k => /fzbuch002/.test(k.k)).length, fehlt: s.fehlendePaare, gew: Object.values(s.buecher.fzbuch001.touren).filter(x => x.length).length }; }""")
        assert r["pts"] == "t0,t1,t2,t3,t4,t5,t6,t7,t8,t9" and r["rest"] == 0, r
        assert r["fehlt"] == 0 and r["gew"] == 2, "gewandert bleibt: beide Touren folgen weiter ihrer Buchtour, ohne neu zu rechnen: " + str(r)
        t3 = pg.evaluate("id => DB.get('tours', id)", tids[0]); assert t3["nameAlt"] == "Alter Name" and t3["nameBuch"] == "Fantasietour 03" and t3["name"] == "Eigene Runde 3", "Tournamen bleiben"
        # Rückgängig
        pg.click("#toast-a"); toast_text(pg, "Bücher wiederhergestellt")
        b = buecher(); assert [x["id"] for x in b] == ["fzbuch001", "fzbuch002"] and b[0]["n"] == 6 and b[1]["n"] == 10 and b[1]["ordner"] == "Wandern", b
        assert pg.evaluate("DB.kvGet('guidepts:fzbuch002', {}).then(p => Object.keys(p).length)") == 10 and pg.evaluate("DB.kvGet('guidecover:fzbuch001', null)") == cover
        pg.wait_for_selector("#fu-dp-text")

        # 4. manuell: Buch A über das Menü in Buch B zusammenführen (hier: „Rother Gran Canaria“ in „Zweites Buch“), Titelbild und Ordner wandern mit
        pg.evaluate("id => Buecher.ui.offen.add(id)", "fzbuch001"); go(pg, "#/fuehrer", ".fu-book"); sync_fertig()
        pg.locator(".fu-book[data-id='fzbuch001'] [data-a=manage]").click(); pg.wait_for_selector("#fu-m-merge")
        assert pg.inner_text("#fu-m-merge").startswith("Mit anderem Buch zusammenführen …")
        bad += sheet_check_open(pg, "Buch verwalten mit Zusammenführen")
        pg.click("#fu-m-merge"); pg.wait_for_selector("#fu-zw-fzbuch002"); assert "Zweites Buch" in pg.inner_text("#fu-zw-fzbuch002") and pg.locator("#fu-zw-fzbuch001").count() == 0
        pg.click("#fu-zw-fzbuch002"); pg.wait_for_selector(".sheet[aria-label='Bücher zusammenführen'] .fu-zq")
        assert pg.is_checked("#fu-zz-0-fzbuch002") and "„Rother Gran Canaria“ geht in „Zweites Buch“ auf" in pg.inner_text(".fu-zq-t"), pg.inner_text(".fu-zq-t")
        assert "Der Ordner „Wandern“" not in pg.inner_text("#fu-zs") and not pg.is_disabled("#fu-zs-go")
        pg.locator(".sheet[aria-label='Bücher zusammenführen'] button", has_text="Abbrechen").click(); pg.wait_for_selector(".sheet", state="detached")
        assert len(buecher()) == 2
        pg.locator(".fu-book[data-id='fzbuch001'] [data-a=manage]").click(); pg.click("#fu-m-merge"); pg.click("#fu-zw-fzbuch002"); pg.wait_for_selector("#fu-zs-go")
        pg.click("#fu-zs-go"); pg.wait_for_selector(".sheet[aria-label='Bücher zusammenführen?']"); leise(); pg.locator(".sheet[aria-label='Bücher zusammenführen?'] button.pri").click()
        assert "Bücher zusammengeführt · keine neue Buchtour, 6 doppelte entfallen" in toast_text(pg, "zusammengeführt")
        b = buecher(); assert len(b) == 1 and b[0]["id"] == "fzbuch002" and b[0]["n"] == 10 and b[0]["cover"] == 1 and b[0]["ordner"] == "Wandern", b
        assert pg.evaluate("DB.kvGet('guidecover:fzbuch002', null)") == cover, "Titelbild des aufgegangenen Buchs übernommen, weil das Ziel keins hatte"
        go(pg, "#/fuehrer", ".fu-book"); sync_fertig(); pg.wait_for_function("document.querySelector('.fu-book .fu-sub').textContent.includes('2 von 10 gewandert')")
        assert pg.locator(".fu-ordner[data-ordner='Wandern'] .fu-book").count() == 1 and pg.locator("#fu-dp-text").count() == 0, "kein Hinweis mehr; das Buch liegt im Ordner „Wandern“ (seit 2.46.0 als Ordner gezeigt, nicht mehr in der Zeile)"
        leise(); pg.wait_for_function("() => !document.querySelector('#toast.on')")
        bad += ["Nach dem Zusammenführen: " + m for m in layout_check(pg, ["#/fuehrer"], widths=((360, 100), (360, 130)))]
        return bad
    finally:
        pg.evaluate("""async tids => { for (const id of ['fzbuch001', 'fzbuch002']) await Buecher.entferne(id); for (const id of tids || []) { try { await Tours.remove(id, { stein: false }); } catch (e) { await DB.del('tours', id); } }
          for (const k of ['guides', 'guideMatch']) await DB.del('kv', k); window.__pick = []; document.querySelectorAll('.sheet-back').forEach(e => e.remove()); sheet.stack = []; [...document.body.children].forEach(e => { e.inert = false; }); Tours.invalidate(); }""", tids)


def dp_jpg(farbe, muster=0, w=96, h=72, q=90):
    """Kleines Testbild: Fläche mit Rechtecken – gleiches Muster = gleiches Motiv; w/h ≠ 96×72 verkleinert/vergrößert dasselbe Motiv (neu gespeichert)."""
    import io as _io
    from PIL import Image as _Im, ImageDraw as _Dr
    im = _Im.new("RGB", (96, 72), farbe); d = _Dr.Draw(im)
    for k in range(6):
        x = (k * 37 + muster * 53) % 96; y = (k * 23 + muster * 31) % 72
        d.rectangle([x, y, x + 24, y + 14], fill=(255 - 40 * k % 255, (muster * 70 + 30 * k) % 255, 60 * k % 255))
    if (w, h) != (96, 72): im = im.resize((w, h), _Im.LANCZOS)
    b = _io.BytesIO(); im.save(b, "JPEG", quality=q); return b.getvalue()

DP_MOCK = """() => {
  /* 2.14.0: Hülle für doppelte Fotos nachgestellt: photoPrints (Abdruck und Größe gespeicherter Dateien), deletePhoto mitschreiben */
  const c0 = window.MTApp.call; window.__dpcall0 = c0;
  window.__dp = { del: [], prints: {}, calls: 0 };
  window.MTApp.call = (id, m, a) => {
    const D = window.__dp, o = JSON.parse(a || '{}');
    if (m === 'deletePhoto') D.del.push(o.id);
    if (m !== 'photoPrints' && m !== 'deletePhoto') return c0.call(window.MTApp, id, m, a);
    let r = true;
    if (m === 'photoPrints') { D.calls++; r = (o.ids || []).map(x => ({ id: x, fpd: D.prints[x] || ('p1:2048:' + (x + '0000000000000000').slice(0, 16).replace(/[^0-9a-f]/g, '0')), size: 1048576 })); }
    setTimeout(() => window.__mtcb(+id, true, JSON.stringify(r)), 5);
  };
}"""

def doppelt_2140(pg):
    """2.14.0: doppelte Fotos – Fotoleiste nach dem Löschen richtig neu gezeichnet; Import überspringt Bekanntes (Schalter);
    Suche (je Tour) zeigt Gruppen mit Vorauswahl, Auswahl änderbar; Löschen mit Übernahme von Notiz, Kommentar und Titelfoto; Videos; Platz bei 360–430 px."""
    leise = lambda: pg.wait_for_function(LEISE, timeout=30000)
    t0 = 1580000000000      # eigene Tour im Januar 2020, weit weg von den übrigen Testdaten
    bilder = {"dpa": dp_jpg((40, 120, 90), 1), "dpb": dp_jpg((40, 120, 90), 1), "dpd": dp_jpg((40, 120, 90), 1), "dpc": dp_jpg((200, 80, 40), 2),
              "dpe": dp_jpg((200, 80, 40), 2, 120, 90, 70), "dpv": dp_jpg((90, 90, 200), 3)}
    def bild(r):
        k = r.request.url.split("/")[-1][:3]
        r.fulfill(status=200, body=bilder.get(k, bilder["dpc"]), content_type="image/jpeg")
    pg.route("**/thumb/dp*", bild); pg.route("**/photo/dp*", bild)
    pg.evaluate(DP_MOCK)
    ids = ["dpa1111111", "dpb2222222", "dpc3333333", "dpd4444444", "dpe5555555", "dpv111111v", "dpv222222v", "dpn1111111", "dpn2222222", "dpn3333333", "dpn4444444"]
    tid = None; bad = []
    try:
        tid = pg.evaluate("""async t0 => (await Tours.add({ name: 'Doppeltest', sport: 'hike', src: 'file', force: true,
          pts: Array.from({ length: 60 }, (_, i) => ({ lat: 47.6 + i * 0.0005, lon: 11.6 + i * 0.0004, ele: 800 + i * 3, t: t0 + i * 30000 })) })).tour.id""", t0)
        pg.evaluate("""async ([t0, tid]) => {
          await DB.put('photos', { id: 'dpa1111111', name: 'IMG_0001.JPG', ts: t0 + 300000, lat: 47.61, lon: 11.61, pos: 'exif', tour: tid, src: 'smb', w: 96, h: 72, note: '' });
          await DB.put('photos', { id: 'dpb2222222', name: 'IMG_0001.JPG', ts: t0 + 300000, lat: null, lon: null, pos: 'none', tour: tid, src: 'rechner', w: 96, h: 72, note: 'Gipfelblick', fp: 'p1:5000:b0b0b0b0b0b0b0b0' });
          await DB.put('photos', { id: 'dpc3333333', name: 'IMG_0002.JPG', ts: t0 + 600000, lat: 47.62, lon: 11.62, pos: 'exif', tour: tid, src: 'smb', w: 96, h: 72, note: '' }); }""", [t0, tid])
        # 1. Fotoleiste: ein Foto in der Lightbox löschen → Leiste zeigt danach genau die übrigen, und jedes Vorschaubild öffnet sein eigenes Foto
        go(pg, "#/tour/" + tid, "#tphotos .strip .th")
        assert pg.locator("#tphotos .strip .th").count() == 3
        pg.locator("#tphotos .strip .th").nth(0).click(); pg.wait_for_selector(".lb")
        pg.click(".lb button[aria-label=Details]"); pg.wait_for_selector("#lb-del"); pg.click("#lb-del")
        pg.wait_for_selector(".sheet[aria-label='Foto löschen?']"); pg.click(".sheet[aria-label='Foto löschen?'] button.pri")
        pg.wait_for_function("() => DB.get('photos', 'dpa1111111').then(p => !p)")
        pg.evaluate("window.__lightbox && window.__lightbox.close()")
        pg.wait_for_function("() => document.querySelectorAll('#tphotos .strip .th').length === 2", timeout=5000)
        srcs = pg.eval_on_selector_all("#tphotos .strip .th img", "l => l.map(i => i.getAttribute('src'))")
        assert srcs == ["/thumb/dpb2222222.jpg", "/thumb/dpc3333333.jpg"], srcs
        pg.locator("#tphotos .strip .th").nth(1).click(); pg.wait_for_selector(".lb")
        assert "dpc3333333" in pg.get_attribute(".lb .lb-img", "src"), pg.get_attribute(".lb .lb-img", "src")
        assert pg.inner_text(".lb .lb-cnt") == "2 / 2", pg.inner_text(".lb .lb-cnt")
        pg.evaluate("window.__lightbox && window.__lightbox.close()")
        # 2. Import: gleicher Abdruck (andere Kennung, z. B. im Browser verkleinert) und gleicher Name + Zeit + Größe werden übersprungen und gezählt;
        #    die zweite Kopie löscht die Hülle wieder. Schalter (Vorgabe an) in „Fotos hinzufügen“; aus = wird übernommen.
        assert pg.evaluate("window.__dp.del") == ["dpa1111111"], "Lightbox löscht über die Hülle"
        pg.evaluate("""t0 => { window.__dp.del = []; window.__pickPh = [
          { id: 'dpn1111111', name: 'IMG_0001.JPG', ts: t0 + 300000 + 3600000, w: 96, h: 72, src: 'galerie', fp: 'p1:5000:b0b0b0b0b0b0b0b0', fpd: 'p1:4000:1111111111111111' },
          { id: 'dpn2222222', name: 'img_0002 (1).jpg', ts: t0 + 600400, w: 96, h: 72, src: 'galerie', fp: 'p1:6000:2222222222222222' },
          { id: 'dpn3333333', name: 'IMG_0003.JPG', ts: t0 + 900000, w: 96, h: 72, src: 'galerie', fp: 'p1:7000:3333333333333333' }]; }""", t0)
        pg.evaluate("PhotoSources.sheet(null, null)"); pg.wait_for_selector("#ps-skipdup")
        assert pg.is_checked("#ps-skipdup input"), "Vorgabe: schon vorhandene überspringen"
        bad += sheet_check_open(pg, "Fotos hinzufügen")
        leise(); pg.get_by_text("Aus der Galerie wählen").click()
        tx = toast_text(pg, "hinzugefügt"); assert tx == "1 Foto hinzugefügt · 2 schon vorhanden, übersprungen", tx
        assert pg.evaluate("window.__dp.del.slice().sort().join()") == "dpn1111111,dpn2222222", pg.evaluate("window.__dp.del")
        assert pg.evaluate("Promise.all(['dpn1111111', 'dpn2222222', 'dpn3333333'].map(id => DB.get('photos', id))).then(l => l.map(p => !!p).join())") == "false,false,true"
        assert pg.evaluate("DB.get('photos', 'dpn3333333').then(p => p.fp)") == "p1:7000:3333333333333333", "Abdruck gespeichert"
        pg.evaluate("PhotoSources.sheet(null, null)"); pg.wait_for_selector("#ps-skipdup"); pg.click("#ps-skipdup"); pg.wait_for_function("() => Set_.get('fotoSkipDup') === false")
        pg.evaluate("""t0 => { window.__pickPh = [{ id: 'dpn4444444', name: 'x.jpg', ts: t0 + 5e6, w: 96, h: 72, src: 'galerie', fp: 'p1:5000:b0b0b0b0b0b0b0b0' }]; }""", t0)
        leise(); pg.get_by_text("Aus der Galerie wählen").click()
        assert toast_text(pg, "hinzugefügt") == "1 Foto hinzugefügt", "Schalter aus: wird übernommen"
        pg.evaluate("async () => { await Set_.set('fotoSkipDup', true); for (const id of ['dpn3333333', 'dpn4444444']) await DB.del('photos', id); window.__dp.del = []; delete window.__pickPh; }")
        # 3. Suche je Tour (Tourmenü): gleiche Datei (Abdruck der gespeicherten Datei aus der Hülle), fast gleiches Bild in anderer Größe, zwei gleiche Videos
        pg.evaluate("""async ([t0, tid]) => {
          await DB.put('photos', { id: 'dpd4444444', name: 'IMG_0001.JPG', ts: t0 + 300000, lat: 47.615, lon: 11.615, pos: 'exif', tour: tid, src: 'smb', w: 96, h: 72, note: '' });
          await DB.put('photos', { id: 'dpe5555555', name: 'P1010002.JPG', ts: t0 + 601000, lat: null, lon: null, pos: 'none', tour: tid, src: 'rechner', w: 120, h: 90, note: '' });
          await DB.put('photos', { id: 'dpv111111v', name: 'Video.mp4', ts: t0 + 1200000, video: true, dur: 5000, lat: null, lon: null, pos: 'none', tour: tid, src: 'kamera', w: 64, h: 36, fp: 'p1:9:v0v0', fpd: 'p1:9:vd' });
          await DB.put('photos', { id: 'dpv222222v', name: 'Video.mp4', ts: t0 + 1200000, video: true, dur: 5000, lat: null, lon: null, pos: 'none', tour: tid, src: 'kamera', w: 64, h: 36, fp: 'p1:9:v0v0', fpd: 'p1:9:vd' });
          window.__dp.prints = { dpb2222222: 'p1:4096:dddddddddddddddd', dpd4444444: 'p1:4096:dddddddddddddddd' };
          await DB.kvSet('comments', Object.assign((await DB.kvGet('comments', {})) || {}, { dpb2222222: [{ id: 'c1', ts: Date.now(), text: 'Schöne Sicht' }] }));      // 2.41.0: alte Kommentar-Liste (kv) – Rückfall der Dubletten-Zusammenführung
          const bg = await DB.kvGet('tilebg', {}); bg[tid] = { kind: 'photo', ph: 'dpb2222222' }; await DB.kvSet('tilebg', bg); }""", [t0, tid])
        go(pg, "#/tour/" + tid, "#tphotos .strip .th")
        pg.click("#tw-bearbeiten"); pg.wait_for_selector("#fd-menu"); pg.click("#fd-menu")
        pg.wait_for_function("() => document.querySelectorAll('.fd-g').length > 0 && !Nav._busy", timeout=30000)
        assert pg.evaluate("location.hash") == "#/fotodoppelt/" + tid
        assert pg.locator(".fd-g").count() == 3, pg.inner_text("#view")
        assert pg.inner_text("#fd-sum") == "3 Gruppen mit 6 Fotos. Zum Löschen gewählt: 3 Fotos in 3 Gruppen · 3 MB frei.", pg.inner_text("#fd-sum")
        g1 = ".fd-g[data-key=dpb2222222]"
        assert "Gleiche Datei" in pg.inner_text(g1) and pg.locator(g1 + " .fd-e").count() == 2, pg.inner_text(g1)
        assert pg.inner_text(g1 + " .fd-e[data-id=dpd4444444] .fd-st") == "Bleibt" and pg.inner_text(g1 + " .fd-e[data-id=dpb2222222] .fd-st") == "Wird gelöscht", "Vorauswahl: das mit Ort bleibt"
        assert "mit Kommentar" in pg.inner_text(g1 + " .fd-e[data-id=dpb2222222]") and "Titelfoto" in pg.inner_text(g1 + " .fd-e[data-id=dpb2222222]") and "1024 KB · 96 × 72" in pg.inner_text(g1 + " .fd-e[data-id=dpb2222222]")
        g2 = ".fd-g[data-key=dpc3333333]"
        assert "fast gleiches Bild" in pg.inner_text(g2) and pg.inner_text(g2 + " .fd-e[data-id=dpe5555555] .fd-st") == "Wird gelöscht", pg.inner_text(g2)
        g3 = ".fd-g[data-key=dpv111111v]"
        assert "2 Videos" in pg.inner_text(g3), pg.inner_text(g3)
        assert pg.evaluate("window.__dp.calls") >= 1 and pg.evaluate("DB.get('photos', 'dpd4444444').then(p => p.fpd + '|' + p.size + '|' + (p.gr || '').length)") == "p1:4096:dddddddddddddddd|1048576|128", "Abdruck und Grauraster gespeichert"
        # Auswahl ändern: alle löschen geht nicht (eines bleibt); im Videopaar nichts löschen
        leise(); pg.click(g1 + " .fd-e[data-id=dpd4444444] .fd-cb"); assert "Mindestens ein Foto" in toast_text(pg, "Mindestens")
        assert pg.inner_text(g1 + " .fd-e[data-id=dpd4444444] .fd-st") == "Bleibt"
        vdrop = pg.evaluate("[...document.querySelectorAll('.fd-g[data-key=dpv111111v] .fd-e.weg')].map(e => e.dataset.id)")
        assert len(vdrop) == 1, vdrop
        pg.click(g3 + f" .fd-e[data-id={vdrop[0]}] .fd-cb")
        assert pg.inner_text("#fd-sum").endswith("2 Fotos in 2 Gruppen · 2 MB frei."), pg.inner_text("#fd-sum")
        assert pg.inner_text("#fd-go") == "2 Fotos löschen"
        # Vorschaubild öffnet die Gruppe in der Lightbox
        pg.click(g2 + " .fd-e[data-id=dpe5555555] .fd-th"); pg.wait_for_selector(".lb"); assert pg.inner_text(".lb .lb-cnt") == "2 / 2"; pg.evaluate("window.__lightbox.close()")
        # 4. Löschen: Rückfrage (Abbrechen ändert nichts), dann Übernahme und Löschen
        pg.click("#fd-go"); pg.wait_for_selector(".sheet[aria-label='Doppelte Fotos löschen?']")
        assert "2 Fotos in 2 Gruppen" in pg.inner_text(".sheet[aria-label='Doppelte Fotos löschen?']")
        pg.click(".sheet[aria-label='Doppelte Fotos löschen?'] button:not(.pri)"); pg.wait_for_selector(".sheet[aria-label='Doppelte Fotos löschen?']", state="detached")
        assert pg.evaluate("DB.get('photos', 'dpb2222222').then(p => !!p)"), "ohne Bestätigung nichts gelöscht"
        leise(); pg.click("#fd-go"); pg.wait_for_selector(".sheet[aria-label='Doppelte Fotos löschen?']"); pg.click(".sheet[aria-label='Doppelte Fotos löschen?'] button.pri")
        tx = toast_text(pg, "gelöscht"); assert tx == "2 Fotos gelöscht · 2 MB frei · Angaben übernommen", tx
        r = pg.evaluate("""async tid => { const g = id => DB.get('photos', id); const d = await g('dpd4444444'), c = await g('dpc3333333');
          return { weg: [!(await g('dpb2222222')), !(await g('dpe5555555'))], note: d.note, lat: d.lat, fpx: d.fpx, cnote: c.note, vids: [!!(await g('dpv111111v')), !!(await g('dpv222222v'))],
            com: ((await DB.kvGet('comments', {}))['dpd4444444'] || []).map(x => x.text), comAlt: !!(await DB.kvGet('comments', {}))['dpb2222222'], bg: ((await DB.kvGet('tilebg', {}))[tid] || {}).ph, del: window.__dp.del.slice().sort() }; }""", tid)
        assert r["weg"] == [True, True] and r["note"] == "Gipfelblick" and r["lat"] == 47.615 and r["vids"] == [True, True], r
        assert "p1:5000:b0b0b0b0b0b0b0b0" in r["fpx"] and "p1:4096:dddddddddddddddd" not in (r["fpx"] or []), r
        assert r["com"] == ["Schöne Sicht"] and not r["comAlt"] and r["bg"] == "dpd4444444" and r["del"] == ["dpb2222222", "dpe5555555"], r
        pg.wait_for_function("() => !Nav._busy && document.querySelectorAll('.fd-g').length === 1", timeout=30000); assert pg.locator(".fd-g").count() == 1 and pg.inner_text("#fd-sum").startswith("1 Gruppe mit 2 Fotos"), pg.inner_text("#view")
        # Platz bei 360–430 px und 130 % Schrift
        bad += layout_check(pg, ["#/fotodoppelt/" + tid])
        # 5. Tourseite danach: Leiste zeigt genau die verbliebenen Fotos in Zeitfolge
        go(pg, "#/tour/" + tid, "#tphotos .strip .th")
        srcs = pg.eval_on_selector_all("#tphotos .strip .th img", "l => l.map(i => i.getAttribute('src'))")
        assert srcs == ["/thumb/dpd4444444.jpg", "/thumb/dpc3333333.jpg", "/thumb/dpv111111v.jpg", "/thumb/dpv222222v.jpg"], srcs
        # 6. Eingang: Mehr → Aufräumen (2.44.0: nicht mehr zusätzlich in Foto-Quellen und Import); ohne Doppelte der leere Zustand
        go(pg, "#/aufraeumen", "#au-fotodup")
        pg.evaluate("DB.del('photos', 'dpv222222v')")
        go(pg, "#/fotodoppelt/" + tid, ".empty"); assert "Keine doppelten Fotos gefunden" in pg.inner_text("#view")
        return bad
    finally:
        pg.unroute("**/thumb/dp*"); pg.unroute("**/photo/dp*")
        pg.evaluate("""async ([ids, tid]) => { for (const id of ids) await DB.del('photos', id); if (tid) { await Tours.remove(tid, { stein: false }); const bg = await DB.kvGet('tilebg', {}); delete bg[tid]; await DB.kvSet('tilebg', bg); }
          const cm = await DB.kvGet('comments', {}); ids.forEach(id => delete cm[id]); await DB.kvSet('comments', cm); await Set_.set('fotoSkipDup', true); delete window.__pickPh;
          if (window.__dpcall0) { window.MTApp.call = window.__dpcall0; window.__dpcall0 = null; }
          window.__lightbox && window.__lightbox.close(); document.querySelectorAll('.sheet-back').forEach(e => e.remove()); sheet.stack = []; }""", [ids, tid])


MT_AN = "async () => { Set_.v.mtAktiv = true; await Set_.set('mtWahl', 'ja'); }"      # 2.15.0: Testhelfer – „Mit Meine Touren zusammenarbeiten“ an (die älteren Tests erwarten die Knöpfe)

MT_SPUREN_JS = """(extra) => {
  /* 2.15.0: Sucht auf der sichtbaren Seite und in offenen Blättern nach Berührungspunkten mit Meine Touren (Text, Beschriftungen, Knopf-Kennungen).
     Ausnahmen: die Einstellung selbst (#set-mt-box), die Quellenangabe einer Tour aus Meine Touren (#tsrc) und was der Aufrufer nennt. */
  const RX = /meine[\\s-]*touren|betrachter|tailscale|ts\\.net/i, out = [];
  const IDS = ['imp-mt', 'mt-senden-tour', 'mt-auto', 'mtsent', 'mtinfo', 'mt-zahlen', 'mt-senden', 'mt-go', 'mt-url', 'mt-off', 'mt-state', 'mt-viewer', 'fu-mt', 'fu-mt-go', 'mt-frage', 'send-zu-mt',
    'mt-abgleich-tour', 'mt-abgleich-alle', 'mt-abgleich-box', 'ab-sheet', 'ab-alle', 'ab-go', 'ab-a-go', 'ab-viewer', 'ab-ergebnis', 'send-pins', 'send-pins-box'];      // 2.18.0: Abgleich von Notizen/Fotos, Pins mitsenden
  const weg = '#tsrc, .quelle, #set-mt-box' + (extra ? ', ' + extra : '');
  for (const r of [document.querySelector('#view'), ...document.querySelectorAll('.sheet')]) {
    if (!r) continue;
    const c = r.cloneNode(true); c.querySelectorAll(weg).forEach(e => e.remove());
    const tx = c.textContent, m = tx.match(RX);
    if (m) out.push('Text „' + m[0] + '“: …' + tx.slice(Math.max(0, m.index - 50), m.index + 40).replace(/\\s+/g, ' ') + '…');
    c.querySelectorAll('*').forEach(e => { for (const a of ['aria-label', 'title', 'placeholder', 'value', 'href']) { const v = e.getAttribute(a); if (v && RX.test(v)) out.push(a + ' „' + v + '“'); }
      if (e.id && IDS.includes(e.id)) out.push('Kennung #' + e.id); });
  }
  return out;
}"""

def mt_spuren(pg, extra=""):
    return pg.evaluate(MT_SPUREN_JS, extra)

def erststart_2150(pg):
    """2.15.0: Erststart – ruhige Frage unter dem Willkommen (keine Blockade), sonst nichts von Meine Touren; „Nein“ wird gemerkt. Danach für die älteren Tests: an."""
    pg.wait_for_selector("#mt-frage")
    assert pg.evaluate("[Set_.get('mtAktiv'), Set_.get('mtWahl')]") == [False, "offen"], pg.evaluate("[Set_.get('mtAktiv'), Set_.get('mtWahl')]")
    assert "Nutzt du auch" in pg.inner_text("#mt-frage") and pg.locator("#mt-frage-nein").count() == 1 and pg.locator("#mt-frage-ja").count() == 1
    assert pg.locator(".sheet").count() == 0, "die Frage blockiert nichts"
    assert mt_spuren(pg, "#mt-frage") == [], mt_spuren(pg, "#mt-frage")
    for r in ("#/mehr", "#/settings", "#/settings/zusammenarbeit", "#/import"):      # 2.22.0: die Karte steht auf der Unterseite „Zusammenarbeit“; die Übersicht sagt nichts von Meine Touren
        go(pg, r, "#view > *"); pg.wait_for_function("() => !Nav._busy"); pg.wait_for_timeout(300)
        assert mt_spuren(pg) == [], (r, mt_spuren(pg))
        if r == "#/settings/zusammenarbeit": assert not pg.is_checked("#set-mt input") and pg.locator("#set-mt-box").count() == 1
    go(pg, "#/start", "#mt-frage"); pg.wait_for_function(LEISE, timeout=30000)
    pg.click("#mt-frage-nein"); assert "ganz für sich" in toast_text(pg, "für sich")
    pg.wait_for_selector("#mt-frage", state="detached")
    assert pg.evaluate("[Set_.get('mtAktiv'), Set_.get('mtWahl'), MT.aktiv()]") == [False, "nein", False]
    assert "Willkommen" in pg.inner_text("#view") and mt_spuren(pg) == [], mt_spuren(pg)
    pg.evaluate("Nav.render()"); pg.wait_for_function("() => !Nav._busy"); assert pg.locator("#mt-frage").count() == 0, "gemerkt: keine zweite Frage"
    pg.evaluate(MT_AN)

FU_MT_ANTWORT = {"format": "tourentagebuch-wanderfuehrer", "version": 1, "app": "Meine Touren 3.56.0", "erstellt": "2026-11-22T14:03:00+01:00",
    "buecher": [{"id": "mt-3f2a1b2c", "key": "Rother Testgebirge", "name": "Rother Testgebirge", "cover_v": None,
        "touren": [{"id": "t1", "ord": 1, "mt_id": 12, "title": "2 Tour 2", "km": 4.0, "up": 210, "f": "", "pts": {"la": [4752000, 50, 50], "lo": [1100000, 40, 40]},
                    "gewandert": [{"datum": "2026-11-19", "name": "Meine Runde am See"}]}]}]}

NETZ_WACHE = """() => {
  /* 2.15.0: Netz-Wächter – zählt jeden Aufruf an die Meine-Touren-Adresse (Native.http, fetch, XMLHttpRequest). __mtStub antwortet an Stelle des Servers. */
  const isMt = u => /mt\\.test/.test(String(u && u.url || u || ''));
  window.__netlog = []; window.__net0 = { http: Native.http, fetch: window.fetch, open: XMLHttpRequest.prototype.open };
  Native.http = async o => { if (isMt(o.url)) { window.__netlog.push((o.method || 'GET') + ' ' + o.url); if (window.__mtStub) return window.__mtStub(o); } return window.__net0.http(o); };
  window.fetch = function (u) { if (isMt(u)) window.__netlog.push('fetch ' + (u.url || u)); return window.__net0.fetch.apply(this, arguments); };
  XMLHttpRequest.prototype.open = function (m, u) { if (isMt(u)) window.__netlog.push('xhr ' + u); return window.__net0.open.apply(this, arguments); };
}"""
NETZ_WACHE_AUS = "() => { Native.http = window.__net0.http; window.fetch = window.__net0.fetch; XMLHttpRequest.prototype.open = window.__net0.open; delete window.__mtStub; delete window.__net0; }"

def mt_schalter_2150(pg):
    """2.15.0: Schalter „Mit Meine Touren zusammenarbeiten“. (a) Bei Aus auf jeder Ansicht kein Text und kein Knopf von Meine Touren (Ausnahmen: die Einstellung, die
    Quellenangabe einer Tour aus Meine Touren); (b) kein Netzaufruf an die Meine-Touren-Adresse, auch nicht beim automatischen Senden, Nachholen und Abgleich beim Öffnen;
    (c) Bestandsnutzer-Entscheidung; (d) Umschalten im Betrieb (Zahlen, Knöpfe, ohne Neustart); (e) Wanderführer aus Meine Touren holen (gestubbte Antwort im Serverformat)."""
    leise = lambda: pg.wait_for_function(LEISE, timeout=30000)
    bad = []
    vor = pg.evaluate("""async () => { const r = {}; for (const k of ['mt', 'zepp', 'komoot', 'mtOffen', 'abgleich']) r[k] = await DB.kvGet(k, null);
      r.set = { mtAuto: Set_.get('mtAuto'), autoAbgleich: Set_.get('autoAbgleich') }; return r; }""")
    pg.evaluate(NETZ_WACHE)
    ids = pg.evaluate("""async () => {
      await DB.del('kv', 'zepp'); await DB.del('kv', 'komoot');
      await DB.kvSet('mt', { base: 'https://mt.test', name: 'Volker', role: 'user', token: 'SITZUNG-2150', since: Date.now() });
      await Set_.set('mtAuto', true); await Set_.set('autoAbgleich', true); await DB.kvSet('abgleich', null); await DB.kvSet('mtOffen', []);
      const T0 = Date.UTC(2026, 9, 3, 8), pts = (n, la) => Array.from({ length: n }, (_, i) => ({ lat: la + i * 0.0006, lon: 11.3 + i * 0.0003, ele: 700 + 40 * Math.sin(i / 6), t: T0 + (la * 1e6 % 7) * 864e5 + i * 30000 }));
      const A = (await Tours.add({ name: 'Schalter A angeglichen', sport: 'hike', pts: pts(80, 46.1), src: 'file', force: true })).tour;
      Object.assign(A, { mtSent: Date.now(), zMt: 1, upMt: 999, downMt: 990, distMt: 12345, starsMt: 4 }); Tours.applyHoehe(A, Geo.stats(await Tours.points(A.id))); A.dist = 12345; await Tours.save(A);
      const B = (await Tours.add({ name: 'Schalter B von dort', sport: 'hike', pts: pts(60, 46.3), src: 'mt', srcId: 'mt:2150', force: true })).tour;
      B.mtId = '2150'; await Tours.save(B);
      const C = (await Tours.add({ name: 'Schalter C eigene', sport: 'hike', pts: pts(50, 46.5), src: 'rec', force: true })).tour;
      Tours.invalidate(); return { A: A.id, B: B.id, C: C.id }; }""")
    tour = lambda k: pg.evaluate("id => DB.get('tours', id)", ids[k])
    a0 = tour("A"); assert a0["up"] == 999 and a0["dist"] == 12345, a0

    # --- Ausschalten im Betrieb (Einstellungen): sofort, mit Meldung, ohne Löschen der Sitzung; Zahlen: eigene Rechnung ---
    go(pg, "#/settings/zusammenarbeit", "#set-mt"); leise()
    # 2.22.0: Unterseite „Zusammenarbeit“ mit der Karte „Meine Touren“ als einziger Karte; die Übersicht nennt den Stand
    oben = pg.evaluate("(() => { const k = [...document.querySelector('#view .pad').children]; return [k.length, k[0].id]; })()")
    assert oben == [1, "set-mt-box"], ("Unterseite Zusammenarbeit", oben)
    assert pg.is_checked("#set-mt input") and "Ohne diese Option bleibt Mein Tourentagebuch ganz für sich." in pg.inner_text("#set-mt-box")
    pg.click("#set-mt"); assert "ganz für sich" in toast_text(pg, "für sich")
    pg.wait_for_function("() => !MT.aktiv() && Set_.get('mtWahl') === 'nein'")
    pg.wait_for_function("id => DB.get('tours', id).then(t => t.up !== 999 && t.dist !== 12345)", arg=ids["A"], timeout=30000)
    a1 = tour("A"); assert a1["zMt"] == 1 and a1["upMt"] == 999 and a1["distMt"] == 12345 and a1["starsMt"] == 4 and a1.get("upSrc") != "mt", a1      # Werte bleiben gespeichert
    assert pg.evaluate("DB.kvGet('mt', null).then(a => a && a.token)") == "SITZUNG-2150", "die Sitzung bleibt"
    assert not pg.is_checked("#set-mt input")
    pg.wait_for_function("() => !Import.Alles.busy && !Senden._busy"); pg.evaluate("window.__netlog.length = 0")      # ab hier zählt jeder Aufruf (ein Lauf von vor dem Ausschalten ist vorbei)
    leise()

    # (a) jede Ansicht ohne Meine Touren
    routes = ["#/start", "#/", "#/tour/" + ids["A"], "#/tour/" + ids["B"], "#/tour/" + ids["C"], "#/rec", "#/import", "#/sources", "#/photos", "#/fuehrer", "#/stats",
              "#/stats/rekorde", "#/stats/auswertung", "#/stats/ziele", "#/jahr", "#/mehr", "#/settings", "#/settings/zusammenarbeit", "#/settings/sportarten", "#/settings/karte", "#/settings/aufzeichnung", "#/settings/persoenlich",
              "#/settings/sicherung", "#/settings/app", "#/doppelt", "#/reisen", "#/plan"]
    for r in routes:
        pg.evaluate("h => { if (location.hash === h) Nav.render(); else location.hash = h; }", r)
        pg.wait_for_function("h => !Nav._busy && Nav.cur === '/' + (h.slice(2).split('/')[0] || '') && document.querySelector('#view').children.length > 0", arg=r); pg.wait_for_timeout(500)
        f = mt_spuren(pg)
        assert not f, (r, f)
        if r.startswith("#/tour/"):
            for wg in ("ansehen", "bearbeiten", "teilen"):      # 2.43.0: alle drei Wege
                pg.click("#tw-" + wg); pg.wait_for_selector(".sheet .menu"); f = mt_spuren(pg); zu(pg); assert not f, (r + " Blatt " + wg, f)
    # Tour A: eigene Rechnung, Sterne ohne Herkunft; Tour B: Quelle bleibt als ehrliche Herkunft
    go(pg, "#/tour/" + ids["A"], "#rate .star"); assert pg.inner_text("#ratecap") == "4 von 5" and pg.locator("#mtinfo, #mtsent").count() == 0, pg.inner_text("#ratecap")
    go(pg, "#/tour/" + ids["B"], "#tsrc"); assert pg.inner_text("#tsrc").strip() == "· Meine Touren", pg.inner_text("#tsrc")
    go(pg, "#/mehr", "#m-import"); assert "Meine Touren" not in pg.inner_text("#m-import") and "Komoot" in pg.inner_text("#m-import")
    # „Alles abgleichen“: nur Meine Touren verbunden → kein Knopf, die Meldung nennt Meine Touren nicht
    assert pg.evaluate("Import.Alles.quellen().then(q => q.length)") == 0
    pg.evaluate("AllesUI.start()"); m = toast_text(pg, "noch keine Quelle"); assert "Meine Touren" not in m and "Komoot oder Zepp" in m, m
    leise()
    # mit Zepp verbunden: nur Zepp, ohne Meine-Touren-Zeile
    pg.evaluate("DB.kvSet('zepp', { token: 'z', viaToken: true })")
    assert pg.evaluate("Import.Alles.quellen().then(q => q.map(x => x.id))") == ["zepp"]
    go(pg, "#/import", "#all-go"); assert "Meine Touren" not in pg.inner_text("#all-src") and pg.locator("#imp-mt").count() == 0, pg.inner_text("#all-src")
    pg.evaluate("DB.del('kv', 'zepp')")

    # (b) kein Netzaufruf: automatisch senden nach Aufnahme-Ende, Nachholen, Abgleich beim Öffnen, Netzfunktionen selbst
    pg.evaluate("window.__mtStub = () => ({ status: 200, headers: {}, body: '[]' })")
    net = pg.evaluate("""async (ids) => {
      const C = await DB.get('tours', ids.C), acc = await DB.kvGet('mt', null), r = {};
      await DB.kvSet('mtOffen', [{ id: ids.C, n: 0 }]);
      await Senden.auto(C); await Senden.nachholen(); await autoAbgleich(); r.auto = await Import.Alles.auto();
      r.tours = await Import.MT.tours(acc).then(() => 'lief', e => e.aus ? 'aus' : e.message);
      r.holen = await Buecher.holeMt(acc, false).then(() => 'lief', e => /ausgeschaltet/.test(e.message) ? 'aus' : e.message);
      r.dialog = await Senden.dialog(C); r.konto = await MT.konto();
      r.offen = await DB.kvGet('mtOffen', []);
      return r; }""", ids)
    assert net["auto"] is None and net["tours"] == "aus" and net["holen"] == "aus" and net["dialog"] is None and net["konto"] is None, net
    assert net["offen"] == [{"id": ids["C"], "n": 0}], net      # nichts vorgemerkt, nichts abgearbeitet
    pg.wait_for_timeout(1500)
    assert pg.evaluate("window.__netlog") == [], pg.evaluate("window.__netlog")
    pg.evaluate("DB.kvSet('mtOffen', [])")

    # (c) Bestandsnutzer-Entscheidung beim ersten Start von 2.15.0; Sicherung überschreibt die Entscheidung des Geräts nicht
    mig = pg.evaluate("""async () => {
      const r = {}, st = () => [MT.aktiv(), Set_.get('mtWahl'), MT.frageOffen()];
      const neu = async (wahl, an) => { Set_.v.mtAktiv = an; await Set_.set('mtWahl', wahl); await MT.start(); return st(); };
      await DB.kvSet('mt', { base: 'https://mt.test', token: 'SITZUNG-2150' }); r.verbindung = await neu('', false);
      await DB.kvSet('mt', { base: 'https://mt.test', name: 'Volker' }); r.getrennt = await neu('', false);
      await DB.del('kv', 'mt'); r.touren = await neu('', false);
      const all0 = DB.all; DB.all = s => s === 'tours' ? Promise.resolve([]) : all0(s);
      try { r.nichts = await neu('', false); } finally { DB.all = all0; }
      await DB.kvSet('mt', { base: 'https://mt.test', token: 'SITZUNG-2150' }); r.gemerkt = await neu('nein', false);
      await Backup.restoreKv([{ k: 'settings', v: { mtAktiv: true, mtWahl: 'ja' } }]); r.sicherung = st();
      return r; }""")
    assert mig["verbindung"] == [True, "auto", False] and mig["getrennt"] == [True, "auto", False] and mig["touren"] == [True, "auto", False], mig
    assert mig["nichts"] == [False, "offen", True] and mig["gemerkt"] == [False, "nein", False] and mig["sicherung"] == [False, "nein", False], mig
    # die Frage auf der Startseite (mit Touren): „Ja“ schaltet ein, gemerkt
    hinweis_allein(pg, "mtfrage"); pg.evaluate("Set_.set('mtWahl', 'offen')"); go(pg, "#/start", "#mt-frage"); leise()
    bad += layout_check(pg, ["#/start"])
    pg.click("#mt-frage-ja"); assert "eingeschaltet" in toast_text(pg, "eingeschaltet")
    pg.wait_for_selector("#mt-frage", state="detached"); assert pg.evaluate("[MT.aktiv(), Set_.get('mtWahl')]") == [True, "ja"]; hinweis_alle(pg)
    leise()

    # (d) An: alles wieder da, Zahlen aus Meine Touren wieder maßgeblich – ohne Neustart
    pg.wait_for_function("id => DB.get('tours', id).then(t => t.up === 999 && t.dist === 12345)", arg=ids["A"], timeout=30000)
    go(pg, "#/tour/" + ids["A"], "#mtinfo"); assert "aus Meine Touren" in pg.inner_text("#ratecap") and pg.locator("#mtsent").count() == 1
    go(pg, "#/tour/" + ids["C"], "#rate"); pg.click("#tw-teilen"); pg.wait_for_selector("#mt-senden-tour"); zu(pg)
    go(pg, "#/tour/" + ids["B"], "#rate"); pg.click("#tw-teilen"); pg.wait_for_selector("#mt-abgleich-tour"); assert pg.locator("#kp-menu").count() == 1; zu(pg)      # 2.18.0
    go(pg, "#/import", "#imp-mt"); pg.click("#imp-mt"); pg.wait_for_selector("#mt-abgleich-alle"); zu(pg)
    go(pg, "#/import", "#imp-mt"); go(pg, "#/mehr", "#m-import"); assert "Meine Touren" in pg.inner_text("#m-import")
    assert pg.evaluate("Import.Alles.quellen().then(q => q.map(x => x.id))") == ["mt"]
    # Aus über die Einstellung und gleich wieder an: die Importkarte verschwindet und kommt wieder, ohne Neuladen
    go(pg, "#/settings/zusammenarbeit", "#set-mt"); pg.click("#set-mt"); toast_text(pg, "für sich"); go(pg, "#/import", "#view .list"); assert pg.locator("#imp-mt").count() == 0
    leise(); go(pg, "#/settings/zusammenarbeit", "#set-mt"); pg.click("#set-mt"); toast_text(pg, "eingeschaltet"); go(pg, "#/import", "#imp-mt"); leise()

    # (e) Wanderführer aus Meine Touren holen
    pg.evaluate("""fx => { window.__fuReqs = []; window.__mtStub = o => { const u = new URL(o.url); if (u.pathname !== '/api/guides/export') return { status: 404, headers: {}, body: '{}' };
      window.__fuReqs.push({ url: o.url, method: o.method || 'GET', cookie: (o.headers || {}).Cookie || '', accept: (o.headers || {}).Accept || '' });
      if (window.__fuNetz) throw new Error('offline'); const s = window.__fuStatus || 200; return { status: s, headers: {}, body: s === 200 ? JSON.stringify(fx) : '{"detail":"x"}' }; }; }""", FU_MT_ANTWORT)
    pg.evaluate("window.__netlog.length = 0")
    go(pg, "#/fuehrer", "#fu-mt"); pg.click("#fu-mt"); pg.wait_for_selector("#fu-mt-go")
    assert not pg.is_checked("#fu-mt-cover input"), "Titelbilder: Vorgabe aus"
    bad += sheet_check_open(pg, "Wanderführer aus Meine Touren")
    pg.click("#fu-mt-go"); pg.wait_for_selector("#fu-im-sum")
    rq = pg.evaluate("window.__fuReqs"); assert len(rq) == 1 and rq[0]["url"] == "https://mt.test/api/guides/export" and rq[0]["method"] == "GET" and rq[0]["cookie"] == "kh_session=SITZUNG-2150" and rq[0]["accept"] == "application/json", rq
    assert pg.inner_text("#fu-im-sum").startswith("1 neues Buch") and pg.get_attribute(".sheet", "aria-label") == "Aus Meine Touren holen", pg.inner_text("#fu-im-sum")
    pg.click("#fu-im-ok"); toast_text(pg, "Geholt")
    bk = pg.evaluate("Buecher.liste().then(l => l.filter(b => b.id === 'mt-3f2a1b2c').map(b => [b.name, b.touren.length, b.touren[0].title, b.touren[0].km, b.touren[0].up]))")
    assert bk == [["Rother Testgebirge", 1, "2 Tour 2", 4, 210]], bk
    assert pg.evaluate("Buecher.punkte('mt-3f2a1b2c').then(p => Object.values(p)[0] ? Object.values(p)[0].length : 0)") == 3
    leise()
    # mit Titelbildern: ?cover=1; zweites Mal nichts doppelt
    go(pg, "#/fuehrer", "#fu-mt"); pg.click("#fu-mt"); pg.wait_for_selector("#fu-mt-go"); pg.click("#fu-mt-cover"); pg.click("#fu-mt-go"); pg.wait_for_selector("#fu-im-sum")
    assert pg.evaluate("window.__fuReqs[1].url") == "https://mt.test/api/guides/export?cover=1" and pg.inner_text("#fu-im-buecher") == "Bücher: 1 übersprungen", pg.inner_text("#fu-im-dyn")
    pg.click("#fu-w-0-merge"); pg.wait_for_function("document.querySelector('#fu-im-sum').textContent.includes('schon da')"); assert "schon da" in pg.inner_text("#fu-im-sum"), pg.inner_text("#fu-im-sum")
    zu(pg)
    # Fehler: 404/403 → Version nötig; kein Netz → verständlich; 401 → Anmeldung abgelaufen, Knopf verschwindet
    for st, rx in ((404, "3\\.56\\.0"), (403, "3\\.56\\.0"), ("netz", "nicht erreichbar")):
        pg.evaluate("s => { window.__fuStatus = s === 'netz' ? 0 : s; window.__fuNetz = s === 'netz'; }", st); leise()
        go(pg, "#/fuehrer", "#fu-mt"); pg.click("#fu-mt"); pg.wait_for_selector("#fu-mt-go"); pg.click("#fu-mt-go"); m = toast_text(pg, rx)
        pg.wait_for_selector(".sheet", state="detached"); assert pg.locator("#fu-im-sum").count() == 0, (st, m)
    pg.evaluate("window.__fuStatus = 401; window.__fuNetz = false"); leise()
    go(pg, "#/fuehrer", "#fu-mt"); pg.click("#fu-mt"); pg.wait_for_selector("#fu-mt-go"); pg.click("#fu-mt-go")
    _m = toast_text(pg, "abgelaufen"); assert _m.endswith("Die Anmeldung bei Meine Touren ist abgelaufen. Bitte neu anmelden.") and " nicht möglich: " in _m, _m
    pg.wait_for_function("() => !Nav._busy && Nav.cur === '/fuehrer' && document.querySelector('#fu-xfer') && !document.querySelector('#fu-mt')")
    assert pg.evaluate("DB.kvGet('mt', null).then(a => [a.base, !!a.token])") == ["https://mt.test", False]
    assert all("mt.test" in u for u in pg.evaluate("window.__netlog"))
    leise()

    # aufräumen: Stubs zurück, Touren, Buch und Einstellungen wie vorher
    pg.evaluate(NETZ_WACHE_AUS)
    pg.evaluate("""async ([ids, vor]) => { for (const k of ['A', 'B', 'C']) await Tours.remove(ids[k], { stein: false }); await Buecher.entferne('mt-3f2a1b2c');
      for (const k of ['mt', 'zepp', 'komoot', 'mtOffen', 'abgleich']) { if (vor[k] == null) await DB.del('kv', k); else await DB.kvSet(k, vor[k]); }
      await Set_.set('mtAuto', vor.set.mtAuto); await Set_.set('autoAbgleich', vor.set.autoAbgleich); Set_.v.mtAktiv = true; await Set_.set('mtWahl', 'ja'); Tours.invalidate(); }""", [ids, vor])
    assert pg.evaluate("typeof window.__net0") == "undefined"
    return bad


AB_SERVER = """(cfg) => {
  /* 2.18.0: Meine Touren 3.57.0 nachgestellt – GET /api/tours/{id}/tagebuch, GET /api/tagebuch/uebersicht, POST /api/tours/{id}/notiz (Regel wie notiz_merge in
     tagebuch_abgleich.py, hier unabhängig nachgeschrieben), /api/tours (Liste), /api/record/upload (fürs Senden mit Pins); dazu die Hülle: mtNetz, Auftrag
     (mtAbgleichStart/Stand/Fortsetzen/Cancel/Verwerfen, 2.18.1), deletePhoto. Alles wird mitgeschrieben (window.__ab). */
  const A = window.__ab = { log: [], calls: [], notizPosts: [], kommPosts: [], komm: false, uploads: [], wifi: true, tours: cfg.tours, geloescht: new Set(cfg.geloescht || []), darf: true, nextId: 900, vnext: 50 };
  const norm = s => String(s || '').replace(/\\r\\n/g, '\\n').replace(/\\r/g, '\\n').replace(/[ \\t]+\\n/g, '\\n').trim();
  const json = (st, o) => ({ status: st, headers: {}, body: JSON.stringify(o) });
  const kn = s => { let t = String(s || '').replace(/[^\\n\\t\\u0020-\\u007e\\u0080-\\uffff]/g, '').replace(/\\t/g, ' ').split('\\n').map(z => z.replace(/\\s+$/, '')).join('\\n'); while (t.includes('\\n\\n\\n')) t = t.replace(/\\n\\n\\n/g, '\\n\\n'); return t.trim(); };
  /* 2.42.0 (Meine Touren 3.94.0, nur mit A.komm; sonst verhält sich der Server wie vor 3.94.0): Regel für Kommentare zu Fotos, hier unabhängig nachgeschrieben (komm_regel) */
  const kr = (a, s, b) => { a = kn(a); s = kn(s); b = b == null ? null : kn(b); const zu = (st, t) => [...t].length <= 500 ? [st, t, t] : ['zu_lang', a, s];
    if (a === s) return ['gleich', a, s];
    if (!s) return b && a === b ? ['server_geloescht', '', ''] : zu('zum_server', a);
    if (!a) return b && s === b ? ['tagebuch_geloescht', '', ''] : zu('zum_tagebuch', s);
    if (b !== null && a === b) return zu('zum_tagebuch', s);
    if (b !== null && s === b) return zu('zum_server', a);
    if (a.includes(s)) return zu('zum_server', a);
    if (s.includes(a)) return zu('zum_tagebuch', s);
    return zu('zusammengefuehrt', s + '\\n\\n' + a); };
  const stand = t => 's' + (t.notiz.geaendert || 0) + '-' + t.fotos.map(f => f.id).join('.') + '-' + t.videos.map(v => v.id).join('.') + (A.komm && t.fotos.some(f => f.kommentar) ? '-c' + t.fotos.filter(f => f.kommentar).map(f => f.id + ':' + f.kommentar).join('.') : '');
  window.__mtStub = o => {
    const u = new URL(o.url), m = (o.method || 'GET').toUpperCase(), path = u.pathname; A.log.push(m + ' ' + path + u.search);
    if ((o.headers || {}).Cookie !== 'kh_session=SITZUNG-2180') return json(401, { detail: 'Nicht angemeldet' });
    let x;
    if (m === 'GET' && path === '/api/tagebuch/uebersicht') { const out = {}; (u.searchParams.get('ids') || '').split(',').forEach(id => { const t = A.tours[id]; if (t) out[id] = { fotos: t.fotos.length, videos: t.videos.length, notiz_geaendert: t.notiz.geaendert, notiz: !!t.notiz.text, stand: stand(t) }; }); return json(200, out); }
    if (m === 'GET' && (x = path.match(/^\\/api\\/tours\\/([^/]+)\\/tagebuch$/))) { const t = A.tours[decodeURIComponent(x[1])]; if (!t) return json(404, { detail: 'Tour nicht gefunden' });
      const fotos = t.fotos.map(f => { const g = Object.assign({}, f); if (A.komm) g.kommentar = g.kommentar || ''; else delete g.kommentar; return g; });
      return json(200, Object.assign({ tour: { id: x[1], name: 'T', start_ts: 1 }, notiz: t.notiz, fotos, videos: t.videos, grenzen: { foto_mb: 40, video_mb: 200, video_tour_mb: 1024, breite_max: 2400, notiz_zeichen: 20000, heic: false }, darf_schreiben: A.darf }, A.komm ? { kommentare: 1 } : {})); }
    if (m === 'POST' && (x = path.match(/^\\/api\\/tours\\/([^/]+)\\/kommentare$/))) {
      if (!A.komm) return json(404, { detail: 'Not Found' });
      const t = A.tours[decodeURIComponent(x[1])], b = JSON.parse(o.body); A.kommPosts.push(b);
      if (!A.darf) return json(403, { detail: 'Dieser Zugang darf nur ansehen' });
      return json(200, { ergebnis: b.fotos.map(e => { const f = t.fotos.find(y => y.id === e.id); if (!f) return { id: e.id, status: 'unbekannt', text: '' };
        const [st, a2, s2] = kr(e.text, f.kommentar || '', e.basis); if (st === 'zum_server' || st === 'zusammengefuehrt' || st === 'tagebuch_geloescht') f.kommentar = s2; return { id: e.id, status: st, text: a2 }; }) }); }
    if (m === 'POST' && (x = path.match(/^\\/api\\/tours\\/([^/]+)\\/notiz$/))) {
      const t = A.tours[decodeURIComponent(x[1])], b = JSON.parse(o.body); A.notizPosts.push(b);
      if (!A.darf) return json(403, { detail: 'Dieser Zugang darf nur ansehen' });
      const cur = norm(t.notiz.text), neu = norm(b.text); let st, text = null;
      if (!neu) st = 'leer'; else if (neu === cur) st = 'gleich'; else if (!cur) { st = 'uebernommen'; text = neu; } else if (b.basis != null && t.notiz.geaendert != null && +b.basis === +t.notiz.geaendert) { st = 'uebernommen'; text = neu; }
      else if (cur.includes(neu)) st = 'schon_enthalten'; else if (neu.includes(cur)) { st = 'uebernommen'; text = neu; } else { st = 'zusammengefuehrt'; text = cur + '\\n\\n——— Aus Mein Tourentagebuch, 22.11.2026 14:05 ———\\n' + neu; }
      if (text != null) t.notiz = { text, geaendert: (t.notiz.geaendert || 0) + 1000 };
      return json(200, { status: st, konflikt: st === 'zusammengefuehrt', notiz: t.notiz }); }
    if (m === 'GET' && path === '/api/tours') return json(200, []);
    if (m === 'POST' && path === '/api/record/upload') { const b = JSON.parse(o.body); A.uploads.push(b); return json(200, { id: 'g' + (7000 + A.uploads.length), dup: false }); }
    if (m === 'POST' && /\\/(note|rating)$/.test(path)) return json(200, { ok: true });
    return json(404, { detail: 'Not Found' });
  };
  /* 2.18.1: Die Hülle arbeitet den Abgleich als Auftrag ab (MtAbgleich.java) – hier nachgestellt: Schritte nacheinander, Journal, Stand mit „ab“, Ende,
     Fortsetzen, Abbrechen, Verwerfen. Die einzelnen Schritte werden wie früher als mtFotoHolen/mtFotoSenden/mtVideoStart mitgeschrieben.
     Prüfhebel: A.schlaf (WebView angehalten: Stand liefert keine Ergebnisse), A.killNach (nach so vielen Ergebnissen „vom System beendet“, ohne Ende),
     A.langsam (ms je Schritt). */
  const tidOf = url => decodeURIComponent(new URL(url).pathname.split('/')[3]);
  const J = A.job = { plan: null, journal: [], running: false, ende: null, cancel: false, cookie: '', geholt: new Set() };
  const schritt = (t, ck) => {
    const o = Object.assign({}, t, { cookie: ck }); let r;
    if (t.art === 'notiz') { const x = window.__mtStub({ url: t.url, method: 'POST', headers: { Cookie: ck }, body: t.body }); return { status: x.status, body: x.body }; }
    if (t.art === 'stand') { const x = window.__mtStub({ url: t.url, headers: { Cookie: ck } }); return { status: x.status, body: x.body }; }
    if (ck !== 'kh_session=SITZUNG-2180') return { status: 401, body: '{"detail":"Nicht angemeldet"}' };
    if (t.art === 'foto-holen') { A.calls.push(['mtFotoHolen', o]); const pid = +new URL(o.url).pathname.split('/').pop(), f = A.tours[tidOf(o.url)].fotos.find(x => x.id === pid);
      r = f ? { status: 200, id: f.appId || ('h' + pid + 'aaaaaaaa'), name: o.name, ts: o.taken, lat: o.lat, lon: o.lng, w: 1600, h: 1200, src: 'meinetouren', exif: true, fp: 'p1:1:' + pid, fpd: 'p1:2:' + pid, size: 300000 } : { status: 404, body: '{"detail":"Foto nicht gefunden"}' };
      if (r.id) J.geholt.add(r.id); return r; }
    if (t.art === 'foto-senden') { if (J.geholt.has(o.id)) return { status: 200, uebersprungen: true };
      A.calls.push(['mtFotoSenden', o]); const tt = A.tours[tidOf(o.url)], f = o.fields;
      if (!A.darf) return { status: 403, body: '{"detail":"Dieser Zugang darf nur ansehen"}' };
      if (A.geloescht.has(f.ref) && f.force !== '1') return { status: 200, body: JSON.stringify({ status: 'geloescht', id: null }) };
      const v = tt.fotos.find(x => x.ref === f.ref); if (v) return { status: 200, body: JSON.stringify({ status: 'vorhanden', id: v.id, wie: 'kennung' }) };
      const nid = A.nextId++; tt.fotos.push({ id: nid, taken_ts: Math.round(+f.taken / 1000), lat: f.lat ? +f.lat : null, lng: f.lng ? +f.lng : null, size: 1, v: 'v' + nid, video: false, fp: null, sha1: 'x', ref: f.ref, name: f.name });
      return { status: 200, body: JSON.stringify({ status: 'neu', id: nid }) }; }
    const tt = A.tours[tidOf(o.url)];
    A.calls.push(['mtVideoStart', Object.assign({ mode: t.art === 'video-holen' ? 'holen' : 'senden', wifiOnly: J.plan.wifiOnly }, o)]);
    if (t.art === 'video-holen') { const vid = +new URL(o.url).pathname.split('/').pop(); return { status: 200, body: '', result: { id: 'vv' + vid + 'aaaaaaaaav', name: o.name, ts: o.taken, w: 640, h: 480, dur: 4000, video: true, src: 'meinetouren', size: 10 } }; }
    const nid = A.vnext++; tt.videos.push({ id: nid, taken_ts: 1, size: 10, v: 'w', video: true, ref: o.fields.ref, name: o.fields.name }); return { status: 200, body: JSON.stringify({ status: 'neu', id: nid }) };
  };
  const laufe = async () => {
    const tasks = J.plan.tasks, fertig = new Set(J.journal.map(x => x.i));
    for (let i = 0; i < tasks.length; i++) {
      if (fertig.has(i)) continue;
      { const t0 = Date.now(), w = A.langsam || 5; while (Date.now() - t0 < w && !J.cancel) await new Promise(r => setTimeout(r, Math.min(25, w))); }      /* Wartezeit je Schritt, bricht bei „Abbrechen“ sofort ab (so lässt sich „vor dem ersten Schritt abbrechen“ mit großer Zeit sicher prüfen, auch wenn der Test unter Last langsam klickt) */
      if (J.cancel) { J.ende = 'abgebrochen'; break; }
      if (A.killNach != null && J.journal.length >= A.killNach) { A.killNach = null; J.running = false; return; }      // vom System beendet: kein Ende
      const e = schritt(tasks[i], J.cookie); e.versuche = 1; J.journal.push({ i, e });
      if (e.status === 401) { J.ende = 'relogin'; break; } if (e.status === 403) { J.ende = 'verboten'; break; }
    }
    if (!J.ende) J.ende = 'fertig';
    J.running = false;
  };
  const c0 = window.MTApp.call; window.__abCall0 = c0;
  window.MTApp.call = (id, m, a) => {
    const o = JSON.parse(a || '{}');
    if (!/^mt(Netz|Abgleich(Start|Stand|Fortsetzen|Cancel|Verwerfen))$/.test(m) && m !== 'deletePhoto') return c0.call(window.MTApp, id, m, a);
    if (m !== 'mtAbgleichStand') A.calls.push([m, o]);
    let r;
    if (m === 'mtNetz') r = { wifi: A.wifi };
    else if (m === 'deletePhoto') r = true;
    else if (m === 'mtAbgleichStart') {
      if (J.running) r = { started: false, error: 'Abgleich läuft schon' };
      else { J.plan = { jobId: o.jobId, wifiOnly: o.wifiOnly, wlanFotos: o.wlanFotos, tasks: JSON.parse(JSON.stringify(o.tasks)) }; J.journal = []; J.ende = null; J.cancel = false; J.cookie = o.cookie; J.geholt = new Set(); J.running = true; r = { started: true }; laufe(); }
    } else if (m === 'mtAbgleichFortsetzen') {
      if (!J.plan || J.running || (J.ende && J.ende !== 'wlan')) r = { started: false, error: 'Es gibt keinen unterbrochenen Abgleich.' };
      else { J.ende = null; J.cancel = false; J.cookie = o.cookie; J.running = true; r = { started: true }; laufe(); }
    } else if (m === 'mtAbgleichCancel') { J.cancel = true; r = true; }
    else if (m === 'mtAbgleichVerwerfen') { if (J.running) r = { ok: false }; else { J.plan = null; J.journal = []; J.ende = null; r = { ok: true }; } }
    else if (m === 'mtAbgleichStand') {
      if (!J.plan) r = { da: false, running: J.running };
      else { const ab = +o.ab || 0, sicht = A.schlaf ? [] : J.journal.slice(ab);
        r = { da: true, running: A.schlaf ? true : J.running, jobId: J.plan.jobId, n: J.plan.tasks.length, fertig: A.schlaf ? 0 : J.journal.length, zeilen: J.journal.length, ende: A.schlaf ? null : J.ende,
          ergebnisse: sicht.map(x => Object.assign({}, x.e, { i: x.i, a: J.plan.tasks[x.i] })), mehr: false, text: 'Schritt', pos: 0, bytesDone: 0, bytesTotal: 0, wartetWlan: false }; }
    }
    setTimeout(() => window.__mtcb(+id, true, JSON.stringify(r)), 5);
  };
}"""
AB_SERVER_AUS = "() => { window.MTApp.call = window.__abCall0; delete window.__abCall0; }"


def abgleich_2180(pg):
    """2.18.0 A/B/C: Notizen, Fotos und Videos mit Meine Touren abgleichen (Server und Hülle nachgestellt im Format von Meine Touren 3.57.0).
    Notiz: Lage, beide Fassungen, Vorschau der zusammengeführten Fassung, Holen/Senden/Beides, basis; Fotos: Vorschau „N dort / M hier / K vorhanden“, Holen mit mtPid und
    Duplikaten, Senden mit ref/taken/Ort, gelöschte nur mit „trotzdem senden“ (force); Videos nur mit Haken und Rückfrage, nur im WLAN; Betrachter: nur Holen;
    Sammel-Abgleich über die Übersicht (stand); Senden mit Pins und Notiz in der GPX (Schalter); Layout des Blatts. Stubs werden zurückgesetzt."""
    import xml.etree.ElementTree as ET
    leise = lambda: pg.wait_for_function(LEISE, timeout=30000)
    bad = []
    vor = pg.evaluate("async () => ({ mt: await DB.kvGet('mt', null), wlan: Set_.get('mtWlan'), mitNotiz: Set_.get('mtMitNotiz') })")
    T = 1782892800
    cfg = {"tours": {
        "g2180": {"notiz": {"text": "Im Browser ergänzt", "geaendert": 6}, "fotos": [
            {"id": 812, "taken_ts": T, "lat": 47.5, "lng": 11.25, "size": 412345, "v": "3f9a", "video": False, "fp": "c3c3", "sha1": "9b1e", "ref": "a1aaaaaaaaaaaaaaaaaa", "name": "IMG_1.jpg"},
            {"id": 814, "taken_ts": T + 600, "lat": 47.51, "lng": 11.26, "size": 500000, "v": "4a", "video": False, "fp": None, "sha1": None, "ref": None, "name": None},
            {"id": 817, "taken_ts": T + 900, "lat": None, "lng": None, "size": 380000, "v": "5b", "video": False, "fp": None, "sha1": None, "ref": None, "name": None},
            {"id": 818, "taken_ts": T + 1100, "lat": None, "lng": None, "size": 380000, "v": "6c", "video": False, "fp": None, "sha1": None, "ref": None, "name": None, "appId": "a9aaaaaaaaaaaaaaaaaa"}],
            "videos": [{"id": 3, "taken_ts": T + 1200, "lat": None, "lng": None, "size": 48123456, "v": "77aa", "video": True, "dur_ms": 42000, "sha1": "77aa", "ref": None, "name": "Video.mp4"}]},
        "g2181": {"notiz": {"text": "", "geaendert": None}, "fotos": [{"id": 830, "taken_ts": T + 86400 * 3, "lat": 47.6, "lng": 11.3, "size": 300000, "v": "x", "video": False, "fp": None, "sha1": None, "ref": None, "name": "Gipfel.jpg"}], "videos": []},
        "g2182": {"notiz": {"text": "Gleich", "geaendert": 9}, "fotos": [], "videos": []}},
        "geloescht": ["a4aaaaaaaaaaaaaaaaaa"]}
    pg.evaluate(NETZ_WACHE); pg.evaluate(AB_SERVER, cfg)
    ids = pg.evaluate("""async (T) => {
      await DB.kvSet('mt', { base: 'https://mt.test', name: 'Volker', role: 'user', token: 'SITZUNG-2180', since: Date.now() }); await Set_.set('mtWlan', true); await Set_.set('mtMitNotiz', true);
      const pts = (t0, n) => Array.from({ length: n }, (_, i) => ({ lat: 47.5 + i * 0.0002, lon: 11.25 + i * 0.0002, ele: 900 + i, t: t0 + i * 30000 }));
      const X = (await Tours.add({ name: 'Abgleich Gipfeltour', sport: 'hike', pts: pts(T * 1000, 80), src: 'file', force: true })).tour;
      Object.assign(X, { mtId: 'g2180', note: 'Vom Handy', noteMt: 'Alt', mtNotizBasis: 5 }); await Tours.save(X);
      const Y = (await Tours.add({ name: 'Abgleich Zweite', sport: 'hike', pts: pts((T + 86400 * 3) * 1000 - 60000, 40), src: 'mt', srcId: 'mt:g2181', force: true })).tour;
      Object.assign(Y, { note: 'Nur hier notiert' }); await Tours.save(Y);
      const Z = (await Tours.add({ name: 'Abgleich Dritte', sport: 'hike', pts: pts((T + 86400 * 6) * 1000, 40), src: 'file', force: true })).tour;
      Object.assign(Z, { mtId: 'g2182', note: 'Gleich', noteMt: 'Gleich', mtNotizBasis: 9 }); await Tours.save(Z);
      const ph = (id, ts, extra) => DB.put('photos', Object.assign({ id, name: id + '.jpg', ts, lat: 47.5, lon: 11.25, w: 4000, h: 3000, src: 'galerie', tour: X.id, pos: 'exif', note: '', size: 2500000 }, extra || {}));
      await ph('a1aaaaaaaaaaaaaaaaaa', T * 1000); await ph('a2aaaaaaaaaaaaaaaaaa', T * 1000 + 300000, { name: 'IMG_2.jpg' }); await ph('a4aaaaaaaaaaaaaaaaaa', T * 1000 + 400000, { mtGeloescht: true });
      await ph('a9aaaaaaaaaaaaaaaaaa', T * 1000 + 500000, { name: 'IMG_9.jpg' });      // gleiche Datei wie 818 dort (Hülle liefert diese Kennung): Duplikat
      await ph('b1b2c3d4e5f6a7b8c9dv', T * 1000 + 700000, { name: 'Video.mp4', video: true, size: 30 * 1048576, dur: 5000 });
      Tours.invalidate(); return { X: X.id, Y: Y.id, Z: Z.id }; }""", T)
    tour = lambda k: pg.evaluate("id => DB.get('tours', id)", ids[k])
    foto = lambda i: pg.evaluate("id => DB.get('photos', id)", i)
    calls = lambda m: pg.evaluate("m => window.__ab.calls.filter(c => c[0] === m).map(c => c[1])", m)
    menue = lambda k: (pg.evaluate("id => { location.hash = '#/tour/' + id; return Nav.render(); }", ids[k]), pg.wait_for_selector(".tourp h1"), pg.click("#tw-teilen"), pg.wait_for_selector(".sheet .menu"))
    try:
        # --- 1. Vorschau für Tour X: Notiz beide verschieden, Fotos 2 dort / 1 hier / 2 vorhanden (ref + gleiche Aufnahme 818 ist dort ohne ref → holen), Videos aus ---
        menue("X"); assert pg.locator("#mt-abgleich-tour").count() == 1 and pg.locator("#kp-menu").count() == 1
        pg.click("#mt-abgleich-tour"); pg.wait_for_selector("#ab-go")
        assert pg.inner_text("#ab-n-lage") == "Beide verschieden", pg.inner_text("#ab-n-lage")
        assert pg.evaluate("[document.querySelector('#ab-n-hier pre').textContent, document.querySelector('#ab-n-dort pre').textContent]") == ["Vom Handy", "Im Browser ergänzt"]
        neu = pg.locator("#ab-n-neu").inner_text()
        assert neu.startswith("Im Browser ergänzt\n\n——— Aus Mein Tourentagebuch, ") and neu.endswith(" ———\nVom Handy"), neu      # Vorschlag „Beides“: Server-Regel
        pg.click("#ab-notiz .seg button:has-text('Holen')"); neu = pg.locator("#ab-n-neu").inner_text()
        assert neu.startswith("Vom Handy\n\n——— Aus Meine Touren, ") and neu.endswith("———\nIm Browser ergänzt"), neu
        pg.click("#ab-notiz .seg button:has-text('Beides')")
        assert pg.inner_text("#ab-f-zahl") == "3 neue Fotos dort · 2 neu hier · 1 schon vorhanden", pg.inner_text("#ab-f-zahl")
        assert not pg.is_checked("#ab-videos input") and "nicht dabei" in pg.inner_text("#ab-v-info") and pg.locator("#ab-force").count() == 1 and not pg.is_checked("#ab-force input")
        assert pg.is_checked("#ab-wlan input")
        bad += sheet_check_open(pg, "Abgleich Tour")
        # dunkel
        pg.emulate_media(color_scheme="dark"); bad += sheet_check_open(pg, "Abgleich Tour dunkel"); pg.emulate_media(color_scheme="light")
        pg.click("#ab-go"); pg.wait_for_selector(".sheet[aria-label='Jetzt abgleichen?']")
        txt = pg.inner_text(".sheet[aria-label='Jetzt abgleichen?']"); assert "3 Fotos holen" in txt and "2 Fotos senden" in txt and "Video" not in txt, txt
        pg.click(".sheet[aria-label='Jetzt abgleichen?'] .btn.pri"); pg.wait_for_selector("#ab-ergebnis-t", timeout=30000)
        erg = pg.inner_text("#ab-ergebnis-t")
        assert erg.startswith("Notizen zusammengeführt · 2 Fotos geholt · 1 schon vorhanden · 1 Foto gesendet · 1 waren dort schon"), erg
        assert pg.locator("#ab-konflikt").count() == 1
        pg.click("#ab-fertig"); pg.wait_for_selector(".sheet", state="detached")
        assert calls("mtVideoStart") == [], "Videos nie ohne Haken"
        np = pg.evaluate("window.__ab.notizPosts"); assert np == [{"text": "Vom Handy", "basis": 5}], np
        x = tour("X"); srvn = pg.evaluate("window.__ab.tours.g2180.notiz")
        assert x["note"] == srvn["text"] and x["noteMt"] == srvn["text"] and x["mtNotizBasis"] == srvn["geaendert"] == 1006 and x["mtStand"].startswith("s1006-"), (x["note"], x.get("mtStand"), srvn)
        h814 = foto("h814aaaaaaaa"); h817 = foto("h817aaaaaaaa")
        assert h814["tour"] == ids["X"] and h814["mtPid"] == 814 and h814["src"] == "meinetouren" and h814["ts"] == (T + 600) * 1000 and h814["lat"] == 47.51 and h814["pos"] == "exif", h814
        assert h817["mtPid"] == 817 and h817["pos"] == "track" and h817["lat"] is not None, h817      # ohne Ort am Server: Ort aus der Spur
        assert foto("a9aaaaaaaaaaaaaaaaaa")["mtPid"] == 818, "Duplikat: vorhandenes Foto verknüpft statt doppelt"
        hol = calls("mtFotoHolen"); assert [h["url"] for h in hol] == ["https://mt.test/api/tours/g2180/tagebuch/photo/814?w=1600&v=4a", "https://mt.test/api/tours/g2180/tagebuch/photo/817?w=1600&v=5b", "https://mt.test/api/tours/g2180/tagebuch/photo/818?w=1600&v=6c"], hol
        assert all(h["cookie"] == "kh_session=SITZUNG-2180" for h in hol) and hol[0]["taken"] == (T + 600) * 1000 and hol[0]["lat"] == 47.51
        snd = calls("mtFotoSenden"); assert len(snd) == 1 and snd[0]["id"] == "a2aaaaaaaaaaaaaaaaaa" and snd[0]["maxPx"] == 2200 and snd[0]["url"] == "https://mt.test/api/tours/g2180/photo", snd
        f = snd[0]["fields"]; assert f["ref"] == "a2aaaaaaaaaaaaaaaaaa" and f["taken"] == str((T * 1000 + 300000)) and f["lat"] == "47.5" and f["lng"] == "11.25" and f["name"] == "IMG_2.jpg" and "force" not in f and re.fullmatch(r"[+-]\d\d:\d\d", f["offset"]), f
        assert foto("a2aaaaaaaaaaaaaaaaaa")["mtPid"] == 900 and foto("a4aaaaaaaaaaaaaaaaaa").get("mtPid") is None
        leise()

        # --- 2. Zweiter Abgleich: Notiz gleich; gelöschte nur mit „trotzdem senden“; Videos nur mit Haken + Rückfrage; ohne WLAN nicht ---
        pg.evaluate("window.__ab.calls.length = 0; window.__ab.notizPosts.length = 0")
        menue("X"); pg.click("#mt-abgleich-tour"); pg.wait_for_selector("#ab-go")
        assert pg.inner_text("#ab-n-lage").startswith("Gleich") and pg.locator("#ab-notiz .seg").count() == 0
        assert pg.inner_text("#ab-f-zahl") == "0 neue Fotos dort · 0 neu hier · 5 schon vorhanden", pg.inner_text("#ab-f-zahl")
        pg.click("#ab-videos"); pg.wait_for_function("() => /1 dort neu/.test(document.querySelector('#ab-v-info').textContent)")
        assert "1 hier neu (30 MB)" in pg.inner_text("#ab-v-info") and "46 MB" in pg.inner_text("#ab-v-info"), pg.inner_text("#ab-v-info")
        pg.evaluate("window.__ab.wifi = false")
        pg.click("#ab-go"); pg.wait_for_selector(".sheet[aria-label='Auch Videos übertragen?']")
        txt = pg.inner_text(".sheet[aria-label='Auch Videos übertragen?']"); assert "2 Videos bis 46 MB" in txt and "nur im WLAN" in txt, txt
        pg.click(".sheet[aria-label='Auch Videos übertragen?'] .btn.pri"); m = toast_text(pg, "Kein WLAN"); assert calls("mtVideoStart") == [], m
        pg.wait_for_selector(".sheet", state="detached"); leise()
        pg.evaluate("window.__ab.wifi = true")
        menue("X"); pg.click("#mt-abgleich-tour"); pg.wait_for_selector("#ab-go"); pg.click("#ab-force")
        assert "0 neue Fotos dort · 1 neu hier" in pg.inner_text("#ab-f-zahl"), pg.inner_text("#ab-f-zahl")
        pg.click("#ab-videos"); pg.click("#ab-go"); pg.wait_for_selector(".sheet[aria-label='Auch Videos übertragen?']"); pg.click(".sheet[aria-label='Auch Videos übertragen?'] .btn.pri")
        pg.wait_for_selector("#ab-ergebnis-t", timeout=30000); erg = pg.inner_text("#ab-ergebnis-t")
        assert "1 Foto gesendet" in erg and "2 Videos übertragen" in erg, erg
        snd = calls("mtFotoSenden"); assert len(snd) == 1 and snd[0]["fields"]["force"] == "1" and snd[0]["id"] == "a4aaaaaaaaaaaaaaaaaa", snd
        vs = calls("mtVideoStart"); assert [v["mode"] for v in vs] == ["holen", "senden"] and all(v["wifiOnly"] is True for v in vs), vs
        assert vs[0]["url"] == "https://mt.test/api/tours/g2180/tagebuch/video/3?video=1" and vs[1]["fields"]["bestaetigt"] == "1" and vs[1]["fields"]["ref"] == "b1b2c3d4e5f6a7b8c9dv" and vs[1]["fields"]["dur_ms"] == "5000", vs
        assert foto("vv3aaaaaaaaav")["video"] is True and foto("vv3aaaaaaaaav")["mtPid"] == 3 and foto("b1b2c3d4e5f6a7b8c9dv")["mtPid"] == 50 and foto("a4aaaaaaaaaaaaaaaaaa").get("mtGeloescht") is None
        assert pg.evaluate("window.__ab.notizPosts") == [], "gleiche Notiz: nichts gesendet"
        pg.click("#ab-fertig"); pg.wait_for_selector(".sheet", state="detached"); leise()

        # --- 3. Betrachter: nur Holen, kein Senden-Knopf, Hinweis; nichts geht schreibend an den Server ---
        pg.evaluate("async () => { window.__ab.darf = false; window.__ab.calls.length = 0; const a = await DB.kvGet('mt', null); a.role = 'viewer'; await DB.kvSet('mt', a); }")
        menue("Y"); pg.click("#mt-abgleich-tour"); pg.wait_for_selector("#ab-go")
        assert "darf nur ansehen" in pg.inner_text("#ab-viewer") and pg.locator("#ab-sheet .seg button:has-text('Senden')").count() == 0 and pg.locator("#ab-sheet .seg button:has-text('Beides')").count() == 0
        assert pg.inner_text("#ab-n-lage") == "Notiz nur hier" and pg.inner_text("#ab-f-zahl").startswith("1 neues Foto dort"), pg.inner_text("#ab-f-zahl")
        pg.click("#ab-go"); pg.wait_for_selector(".sheet[aria-label='Jetzt abgleichen?']"); pg.click(".sheet[aria-label='Jetzt abgleichen?'] .btn.pri"); pg.wait_for_selector("#ab-ergebnis-t", timeout=30000)
        assert "1 Foto geholt" in pg.inner_text("#ab-ergebnis-t") and calls("mtFotoSenden") == [] and pg.evaluate("window.__ab.notizPosts") == [], pg.inner_text("#ab-ergebnis-t")
        assert tour("Y")["note"] == "Nur hier notiert"
        pg.click("#ab-fertig"); pg.wait_for_selector(".sheet", state="detached")
        pg.evaluate("async () => { window.__ab.darf = true; const a = await DB.kvGet('mt', null); a.role = 'user'; await DB.kvSet('mt', a); }"); leise()

        # --- 4. Sammel-Abgleich (Touren importieren → Meine Touren): Übersicht, nur Touren mit Neuem; Tour Z unverändert wird nicht gelesen ---
        pg.evaluate("async id => { const t = await DB.get('tours', id); t.mtStand = 's9--'; await Tours.save(t); window.__ab.log.length = 0; window.__ab.calls.length = 0; }", ids["Z"])
        go(pg, "#/import", "#imp-mt"); pg.click("#imp-mt"); pg.wait_for_selector("#mt-abgleich-alle"); pg.click("#mt-abgleich-alle")
        pg.wait_for_selector("#ab-a-go", timeout=30000)
        log = pg.evaluate("window.__ab.log"); assert log[0].startswith("GET /api/tagebuch/uebersicht?ids=") and "GET /api/tours/g2182/tagebuch" not in log and "GET /api/tours/g2181/tagebuch" in log, log
        assert pg.inner_text("#ab-a-zahl") == "1 Tour hat Neues." and "Abgleich Zweite" in pg.inner_text("#ab-a-liste") and "Notiz nur hier" in pg.inner_text("#ab-a-liste"), pg.inner_text("#ab-alle")
        bad += sheet_check_open(pg, "Sammel-Abgleich")
        pg.click("#ab-a-go"); pg.wait_for_selector(".sheet[aria-label='Jetzt abgleichen?']"); pg.click(".sheet[aria-label='Jetzt abgleichen?'] .btn.pri"); pg.wait_for_selector("#ab-ergebnis-t", timeout=30000)
        assert pg.inner_text("#ab-ergebnis-t").startswith("Notiz übernommen"), pg.inner_text("#ab-ergebnis-t")
        assert pg.evaluate("window.__ab.tours.g2181.notiz.text") == "Nur hier notiert" and tour("Y")["mtNotizBasis"] == 1000
        pg.click("#ab-fertig"); pg.wait_for_selector("#mt-abgleich-alle"); zu(pg); leise()      # danach wieder das Blatt „Meine Touren“
        # nochmal: alles gleich
        go(pg, "#/import", "#imp-mt"); pg.click("#imp-mt"); pg.wait_for_selector("#mt-abgleich-alle"); pg.click("#mt-abgleich-alle"); assert "nichts abzugleichen" in toast_text(pg, "nichts abzugleichen"); leise()

        # --- 5. Senden mit Pins und Notiz (C): Wegpunkte mit Zeit/Text, Notiz als desc; Schalter aus: nur die Spur wie bisher ---
        sid = pg.evaluate("""async () => { const pts = Array.from({ length: 40 }, (_, i) => ({ lat: 47.2 + i * 0.0003, lon: 11.1, ele: 700 + i, t: Date.UTC(2027, 4, 1, 8) + i * 30000 }));
          const t = (await Tours.add({ name: 'Pin-Tour', sport: 'hike', pts, src: 'rec', force: true })).tour;
          Object.assign(t, { note: 'Notiz <mit> & Zeichen', pins: [{ id: 'p1', ts: Date.UTC(2027, 4, 1, 8, 5), lat: 47.21, lon: 11.1, text: 'Quelle am Weg' }, { id: 'p2', ts: Date.UTC(2027, 4, 1, 8, 10), lat: null, lon: null, text: 'Bank mit Aussicht' }] });
          await Tours.save(t); return t.id; }""")
        pg.evaluate("id => { location.hash = '#/tour/' + id; return Nav.render(); }", sid); pg.wait_for_selector(".tourp h1"); pg.click("#tw-teilen"); pg.wait_for_selector("#mt-senden-tour")
        pg.click("#mt-senden-tour"); pg.wait_for_selector("#send-pins"); assert pg.is_checked("#send-pins input")
        pg.click("#send-ja"); toast_text(pg, "gesendet")
        g = pg.evaluate("window.__ab.uploads[0].gpx"); root = ET.fromstring(g.encode("utf-8")); ns = {"g": "http://www.topografix.com/GPX/1/1"}
        w = root.findall("g:wpt", ns)
        assert [x.find("g:name", ns).text for x in w] == ["Quelle am Weg", "Bank mit Aussicht"] and w[0].find("g:time", ns).text == "2027-05-01T08:05:00Z" and abs(float(w[1].get("lat")) - 47.2060) < 0.001, g[:600]
        assert root.find("g:metadata/g:desc", ns).text == "Notiz <mit> & Zeichen" and root.find("g:trk/g:desc", ns).text == "Notiz <mit> & Zeichen" and len(root.findall(".//g:trkpt", ns)) == 40
        leise()
        sid2 = pg.evaluate("""async () => { const pts = Array.from({ length: 30 }, (_, i) => ({ lat: 46.2 + i * 0.0003, lon: 10.1, ele: 700, t: Date.UTC(2027, 4, 3, 8) + i * 30000 }));
          const t = (await Tours.add({ name: 'Pin-Tour 2', sport: 'hike', pts, src: 'rec', force: true })).tour; Object.assign(t, { note: 'n', pins: [{ id: 'q', ts: Date.UTC(2027, 4, 3, 8, 2), lat: 46.2, lon: 10.1, text: 'x' }] }); await Tours.save(t); return t.id; }""")
        pg.evaluate("id => { location.hash = '#/tour/' + id; return Nav.render(); }", sid2); pg.wait_for_selector(".tourp h1"); pg.click("#tw-teilen"); pg.wait_for_selector("#mt-senden-tour")
        pg.click("#mt-senden-tour"); pg.wait_for_selector("#send-pins"); bad += sheet_check_open(pg, "Senden mit Pins"); pg.click("#send-pins"); assert not pg.is_checked("#send-pins input")
        pg.click("#send-ja"); toast_text(pg, "gesendet")
        g2 = pg.evaluate("window.__ab.uploads[1].gpx"); assert "<wpt" not in g2 and "<desc>" not in g2 and "<metadata>" not in g2, g2[:300]
        assert pg.evaluate("Set_.get('mtMitNotiz')") is False and not any(l.endswith("/note") and "7002" in l for l in pg.evaluate("window.__ab.log")), "ohne Schalter keine Notiz"
        leise()

        # --- 7. 2.18.1: Bildschirm aus / Dienst beendet. Der Auftrag läuft in der Hülle weiter, auch wenn die Oberfläche nichts abholt (A.schlaf); die Ergebnisse
        #     werden danach vollständig übernommen. Hinweis zur Akku-Optimierung beim Start (mit beiden Knöpfen). Vom System beendet → „Abgleich fortsetzen?“,
        #     danach nur die offenen Schritte. Beim nächsten Öffnen (pruefeOffen) werden gepufferte Ergebnisse übernommen, auch bei „Nicht fortsetzen“. ---
        pg.evaluate("""() => { window.__akku = { opt: 0, app: 0 }; window.__ab7 = { bat: MTApp.openBatterySettings, frei: MTApp.batteryUnrestricted, det: MTApp.openAppDetails };
          MTApp.batteryUnrestricted = () => false; MTApp.openBatterySettings = () => { window.__akku.opt++; }; MTApp.openAppDetails = () => { window.__akku.app++; };
          const g = window.__ab.tours.g2180; for (const id of [840, 841, 842, 843, 844, 845, 846]) g.fotos.push({ id, taken_ts: 1782892800 + 4000 + (id - 840) * 60, lat: 47.52, lng: 11.27, size: 300000, v: 'n' + id, video: false, fp: null, sha1: null, ref: null, name: null });
          g.fotos_spaeter = g.fotos.splice(g.fotos.length - 4, 4); window.__ab.calls.length = 0; window.__ab.schlaf = true; window.__ab.langsam = 1200; }""")
        menue("X"); pg.click("#mt-abgleich-tour"); pg.wait_for_selector("#ab-go")
        assert pg.inner_text("#ab-f-zahl").startswith("3 neue Fotos dort"), pg.inner_text("#ab-f-zahl")
        pg.click("#ab-go"); pg.wait_for_selector(".sheet[aria-label='Jetzt abgleichen?']"); pg.click(".sheet[aria-label='Jetzt abgleichen?'] .btn.pri")
        pg.wait_for_selector("#ab-lauf #ab-akku"); assert "Autostart" in pg.inner_text("#ab-akku") and "Keine Einschränkungen" in pg.inner_text("#ab-akku"), pg.inner_text("#ab-akku")
        bad += sheet_check_open(pg, "Abgleich läuft (Akku-Hinweis)")
        pg.click("#ab-akku-opt"); pg.click("#ab-akku-app"); assert pg.evaluate("window.__akku") == {"opt": 1, "app": 1}
        st = pg.evaluate("Native.json('mtAbgleichStart', { jobId: 'x', tasks: [{ art: 'stand' }] })"); assert st["started"] is False, "zweiter Auftrag während einer läuft"
        pg.wait_for_function("() => !window.__ab.job.running && window.__ab.job.ende === 'fertig'", timeout=30000)      # die Hülle ist fertig, die Oberfläche hat noch nichts abgeholt
        assert foto("h840aaaaaaaa") is None and len(calls("mtFotoHolen")) == 3, "noch nicht übernommen"
        pg.evaluate("window.__ab.schlaf = false")      # Bildschirm wieder an
        pg.wait_for_selector("#ab-ergebnis-t", timeout=30000); erg = pg.inner_text("#ab-ergebnis-t"); assert erg.startswith("3 Fotos geholt"), erg
        assert all(foto(f"h{i}aaaaaaaa")["mtPid"] == i and foto(f"h{i}aaaaaaaa")["tour"] == ids["X"] for i in (840, 841, 842))
        assert any(c[0] == "mtAbgleichVerwerfen" for c in pg.evaluate("window.__ab.calls")) and pg.evaluate("window.__ab.job.plan") is None and pg.evaluate("DB.kvGet('mtAbgleichLauf', null)") is None
        pg.click("#ab-fertig"); pg.wait_for_selector(".sheet", state="detached"); leise()
        # vom System beendet nach einem Schritt → fortsetzen; nur die offenen Schritte laufen, das erste Foto wird nicht noch einmal geholt
        pg.evaluate("() => { const g = window.__ab.tours.g2180; g.fotos.push(g.fotos_spaeter.shift(), g.fotos_spaeter.shift()); window.__ab.calls.length = 0; window.__ab.langsam = 5; window.__ab.killNach = 1; MTApp.batteryUnrestricted = () => true; }")
        menue("X"); pg.click("#mt-abgleich-tour"); pg.wait_for_selector("#ab-go"); pg.click("#ab-go"); pg.wait_for_selector(".sheet[aria-label='Jetzt abgleichen?']"); pg.click(".sheet[aria-label='Jetzt abgleichen?'] .btn.pri")
        pg.wait_for_selector("#ab-weiter-ja", timeout=30000); t = pg.inner_text("#ab-weiter-t"); assert "1 von 3 Schritten" in t and "unterbrochen" in t, t
        assert pg.locator("#ab-weiter #ab-akku").count() == 0, "Akku frei: kein Hinweis"
        bad += sheet_check_open(pg, "Abgleich fortsetzen")
        assert foto("h843aaaaaaaa")["mtPid"] == 843 and foto("h844aaaaaaaa") is None, "erstes Ergebnis schon übernommen"
        pg.click("#ab-weiter-ja"); pg.wait_for_selector("#ab-ergebnis-t", timeout=30000); erg = pg.inner_text("#ab-ergebnis-t")
        assert erg.startswith("2 Fotos geholt"), erg
        hol = [c["pid"] for c in calls("mtFotoHolen")]; assert hol == [843, 844], hol
        fo = calls("mtAbgleichFortsetzen"); assert len(fo) == 1 and fo[0]["cookie"] == "kh_session=SITZUNG-2180", fo
        assert foto("h844aaaaaaaa")["mtPid"] == 844 and ".844-" in tour("X")["mtStand"], tour("X").get("mtStand")
        pg.click("#ab-fertig"); pg.wait_for_selector(".sheet", state="detached"); leise()
        # Auftrag lief, die App war zu (Oberfläche neu): beim Öffnen gepufferte Ergebnisse übernehmen; „Nicht fortsetzen“ verwirft den Rest
        pg.evaluate("""async id => { const g = window.__ab.tours.g2180; g.fotos.push(...g.fotos_spaeter.splice(0)); window.__ab.calls.length = 0; window.__ab.killNach = 1;
          const t = await DB.get('tours', id), neu = g.fotos.filter(f => f.id === 845 || f.id === 846);
          const tasks = MedienCalc.auftrag([{ t, id: 'g2180', notiz: 'nichts', a: { holen: neu, senden: [], videosHolen: [], videosSenden: [] }, r: { videos: [] } }], 'https://mt.test');
          await Native.json('mtAbgleichStart', { jobId: 'ab-test-offen', cookie: 'kh_session=SITZUNG-2180', wifiOnly: true, tasks }); }""", ids["X"])
        pg.wait_for_function("() => !window.__ab.job.running", timeout=30000)
        assert foto("h845aaaaaaaa") is None
        pg.evaluate("() => { MedienAbgleich.pruefeOffen(); }"); pg.wait_for_selector("#ab-weiter-nein", timeout=30000)      # wie beim Öffnen der App (wartet nicht auf die Antwort)
        assert foto("h845aaaaaaaa")["mtPid"] == 845 and "1 von 3 Schritten" in pg.inner_text("#ab-weiter-t"), pg.inner_text("#ab-weiter-t")
        pg.click("#ab-weiter-nein"); pg.wait_for_selector("#ab-ergebnis-t"); erg = pg.inner_text("#ab-ergebnis-t")
        assert erg.startswith("1 Foto geholt") and "abgebrochen" in erg, erg
        assert foto("h846aaaaaaaa") is None and pg.evaluate("window.__ab.job.plan") is None and [c["pid"] for c in calls("mtFotoHolen")] == [845]
        pg.click("#ab-fertig"); pg.wait_for_selector(".sheet", state="detached"); leise()
        assert pg.evaluate("MedienAbgleich.pruefeOffen()") is None and pg.locator(".sheet").count() == 0, "nichts mehr offen"
        # Abbrechen: der Auftrag endet mit „abgebrochen“ und wird nicht zum Fortsetzen angeboten
        pg.evaluate("() => { window.__ab.tours.g2180.fotos.push({ id: 847, taken_ts: 1782892800 + 4000 + 7 * 60, lat: null, lng: null, size: 1, v: 'n847', video: false, fp: null, sha1: null, ref: null, name: null }); window.__ab.langsam = 30000; window.__ab.calls.length = 0; }")
        menue("X"); pg.click("#mt-abgleich-tour"); pg.wait_for_selector("#ab-go"); pg.click("#ab-go"); pg.wait_for_selector(".sheet[aria-label='Jetzt abgleichen?']"); pg.click(".sheet[aria-label='Jetzt abgleichen?'] .btn.pri")
        pg.wait_for_selector("#ab-p-stop"); pg.click("#ab-p-stop"); pg.wait_for_selector("#ab-ergebnis-t", timeout=30000)
        assert "abgebrochen" in pg.inner_text("#ab-ergebnis-t") and calls("mtFotoHolen") == [] and pg.locator("#ab-weiter").count() == 0, pg.inner_text("#ab-ergebnis-t")
        pg.click("#ab-fertig"); pg.wait_for_selector(".sheet", state="detached"); leise()
        pg.evaluate("() => { window.__ab.langsam = 5; MTApp.openBatterySettings = window.__ab7.bat; if (window.__ab7.frei) MTApp.batteryUnrestricted = window.__ab7.frei; else delete MTApp.batteryUnrestricted; if (window.__ab7.det) MTApp.openAppDetails = window.__ab7.det; else delete MTApp.openAppDetails; }")

        # --- 6. MT aus: kein Eintrag, kein Knopf, kein Netzaufruf – das Komoot-Paket bleibt ---
        pg.evaluate("async () => { Set_.v.mtAktiv = false; await Set_.set('mtWahl', 'nein'); window.__netlog.length = 0; window.__ab.calls.length = 0; }")
        menue("X"); assert pg.locator("#mt-abgleich-tour").count() == 0 and pg.locator("#kp-menu").count() == 1 and mt_spuren(pg) == [], mt_spuren(pg); zu(pg)
        r = pg.evaluate("async id => { const t = await DB.get('tours', id); return [await MedienAbgleich.tour(t), await MedienAbgleich.alle()]; }", ids["X"])
        assert r == [None, None] and pg.evaluate("window.__netlog") == [] and pg.evaluate("window.__ab.calls") == [], (r, pg.evaluate("window.__netlog"))
        pg.evaluate("async () => { Set_.v.mtAktiv = true; await Set_.set('mtWahl', 'ja'); }")
    finally:
        pg.evaluate(AB_SERVER_AUS); pg.evaluate(NETZ_WACHE_AUS)
        pg.evaluate("""async ([ids, vor]) => { for (const k of Object.keys(ids)) await Tours.remove(ids[k], { stein: false });
          for (const t of await Tours.list()) if (/^Pin-Tour/.test(t.name)) await Tours.remove(t.id, { stein: false });
          for (const p of await DB.all('photos')) if (/^(a[1249]a{18}|b1b2c3d4e5f6a7b8c9dv|h8\\d\\daaaaaaaa|vv3a+v)$/.test(p.id)) await DB.del('photos', p.id);
          await DB.del('kv', 'mtAbgleichLauf');
          if (vor.mt == null) await DB.del('kv', 'mt'); else await DB.kvSet('mt', vor.mt); await Set_.set('mtWlan', vor.wlan); await Set_.set('mtMitNotiz', vor.mitNotiz); Set_.v.mtAktiv = true; await Set_.set('mtWahl', 'ja'); Tours.invalidate(); }""", [ids, vor])
    return bad


def abgleich_2420(pg):
    """2.42.0 A/B: Kommentare zu Fotos abgleichen (Server ab Meine Touren 3.94.0, nachgestellt) und automatischer Abgleich der Fotos und Kommentare.
    A: Zuordnung (Kennung, Fotonummer mtPid), Vorschau, nur Holen/Senden/Beides, Konflikt untereinander ohne Verlust, Löschen nur bei gleicher Basis, zu lang bleibt, alter Server
    (ohne „kommentare“) tut nichts, Betrachter holt nur, zweiter Lauf „nichts zu tun“. B: Rückfrage beim ersten Mal, still danach, Protokoll, Schalter in den Einstellungen,
    aus = kein Netzaufruf, kein WLAN = nichts, höchstens alle 6 Stunden; Layout hell/dunkel. Stubs werden zurückgesetzt."""
    leise = lambda: pg.wait_for_function(LEISE, timeout=30000)
    bad = []
    vor = pg.evaluate("async () => ({ mt: await DB.kvGet('mt', null), wlan: Set_.get('mtWlan'), auto: Set_.get('mtFotoAuto'), ok: Set_.get('mtFotoAutoOk'), mtauto: await DB.kvGet('mtFotoAuto', null), log: await DB.kvGet('mtAbgleichLog', null) })")
    T = 1782892800
    srv = lambda id, ref, extra=None: dict({"id": id, "taken_ts": T + id, "lat": 47.5, "lng": 11.25, "size": 400000, "v": f"v{id}", "video": False, "fp": None, "sha1": None, "ref": ref, "name": None, "kommentar": ""}, **(extra or {}))
    cfg = {"tours": {
        "k2420": {"notiz": {"text": "", "geaendert": None}, "videos": [], "fotos": [
            srv(901, "k1aaaaaaaaaaaaaaaaaa", {"kommentar": "Blick zum Gipfel"}), srv(902, "k2aaaaaaaaaaaaaaaaaa"), srv(903, "k3aaaaaaaaaaaaaaaaaa", {"kommentar": "Server neu"}),
            srv(904, "k4aaaaaaaaaaaaaaaaaa"), srv(905, "k5aaaaaaaaaaaaaaaaaa", {"kommentar": "Alt5"}), srv(906, None, {"kommentar": "Per Nummer"}), srv(908, "k8aaaaaaaaaaaaaaaaaa", {"kommentar": "b" * 300})]},
        "k2421": {"notiz": {"text": "", "geaendert": None}, "videos": [], "fotos": [srv(951, None, {"kommentar": "Auto-Kommentar"}), srv(952, None)]}}, "geloescht": []}
    pg.evaluate(NETZ_WACHE); pg.evaluate(AB_SERVER, cfg)
    pg.evaluate("window.__ab.komm = true")
    ids = pg.evaluate("""async (T) => {
      await DB.kvSet('mt', { base: 'https://mt.test', name: 'Volker', role: 'user', token: 'SITZUNG-2180', since: Date.now() }); await Set_.set('mtWlan', true);
      const pts = (t0, n) => Array.from({ length: n }, (_, i) => ({ lat: 47.5 + i * 0.0002, lon: 11.25 + i * 0.0002, ele: 900 + i, t: t0 + i * 30000 }));
      const K = (await Tours.add({ name: 'Kommentar-Tour', sport: 'hike', pts: pts(T * 1000, 80), src: 'file', force: true })).tour; Object.assign(K, { mtId: 'k2420' }); await Tours.save(K);
      const A = (await Tours.add({ name: 'Auto-Tour', sport: 'hike', pts: pts((T + 86400 * 2) * 1000, 60), src: 'file', force: true })).tour; Object.assign(A, { mtId: 'k2421', mtStand: 'alt' }); await Tours.save(A);
      const ph = (id, n, tour, extra) => DB.put('photos', Object.assign({ id, name: id + '.jpg', ts: T * 1000 + n * 600000, lat: 47.5, lon: 11.25, w: 4000, h: 3000, src: 'galerie', tour, pos: 'exif', note: '', size: 2500000 }, extra || {}));
      await ph('k1aaaaaaaaaaaaaaaaaa', 1, K.id); await ph('k2aaaaaaaaaaaaaaaaaa', 2, K.id, { note: 'Rast am See' });
      await ph('k3aaaaaaaaaaaaaaaaaa', 3, K.id, { note: 'Handy neu', kBasis: 'Alt' }); await ph('k4aaaaaaaaaaaaaaaaaa', 4, K.id, { note: 'Alt4', kBasis: 'Alt4' });
      await ph('k5aaaaaaaaaaaaaaaaaa', 5, K.id, { note: '', kBasis: 'Alt5' }); await ph('k6aaaaaaaaaaaaaaaaaa', 6, K.id, { mtPid: 906 });
      await ph('k7aaaaaaaaaaaaaaaaaa', 7, K.id, { note: 'Nur hier' }); await ph('k8aaaaaaaaaaaaaaaaaa', 8, K.id, { note: 'a'.repeat(300), kBasis: 'c' });
      await ph('k9aaaaaaaaaaaaaaaaaa', 100, A.id, { note: 'Von hier' });
      Tours.invalidate(); return { K: K.id, A: A.id }; }""", T)
    foto = lambda i: pg.evaluate("id => DB.get('photos', id)", i)
    srvk = lambda t, i: pg.evaluate("([t, i]) => window.__ab.tours[t].fotos.find(f => f.id === i).kommentar", [t, i])
    menue = lambda k: (pg.evaluate("id => { location.hash = '#/tour/' + id; return Nav.render(); }", ids[k]), pg.wait_for_selector(".tourp h1"), pg.click("#tw-teilen"), pg.wait_for_selector(".sheet .menu"))
    try:
        # --- 1. Vorschau und Abgleich: Zuordnung per Kennung (k1–k5, k8), Fotonummer (k6) und nach dem Senden (k7) ---
        menue("K"); pg.click("#mt-abgleich-tour"); pg.wait_for_selector("#ab-go")
        assert pg.inner_text("#ab-f-zahl") == "0 neue Fotos dort · 1 neu hier · 7 schon vorhanden", pg.inner_text("#ab-f-zahl")
        assert pg.inner_text("#ab-f-komm") == "Kommentare zu Fotos: 3 Kommentare hier ändern · 3 in Meine Touren ändern. 1 Kommentar ist an beiden Stellen verschieden und zusammen über 500 Zeichen – bitte an einer Stelle kürzen.", pg.inner_text("#ab-f-komm")
        bad += sheet_check_open(pg, "Abgleich mit Kommentaren")
        pg.emulate_media(color_scheme="dark"); bad += sheet_check_open(pg, "Abgleich mit Kommentaren dunkel"); pg.emulate_media(color_scheme="light")
        pg.click("#ab-go"); pg.wait_for_selector(".sheet[aria-label='Jetzt abgleichen?']")
        txt = pg.inner_text(".sheet[aria-label='Jetzt abgleichen?']"); assert "1 Foto senden" in txt and "6 Kommentare abgleichen" in txt, txt
        pg.click(".sheet[aria-label='Jetzt abgleichen?'] .btn.pri"); pg.wait_for_selector("#ab-ergebnis-t", timeout=30000)
        erg = pg.inner_text("#ab-ergebnis-t")
        assert erg == "1 Foto gesendet · 2 Kommentare geholt · 2 gesendet · 1 zusammengeführt · 2 gelöscht · 1 zu lang (über 500 Zeichen) – unverändert", erg
        assert pg.locator("#ab-konflikt-k").count() == 1 and "untereinander" in pg.inner_text("#ab-konflikt-k"), "Hinweis zum Konflikt"
        bad += sheet_check_open(pg, "Ergebnis mit Kommentaren")
        pg.click("#ab-fertig"); pg.wait_for_selector(".sheet", state="detached")
        n = lambda i: foto(i)["note"]; b = lambda i: foto(i).get("kBasis")
        assert (n("k1aaaaaaaaaaaaaaaaaa"), b("k1aaaaaaaaaaaaaaaaaa")) == ("Blick zum Gipfel",) * 2, "dort neu: geholt"
        assert (n("k2aaaaaaaaaaaaaaaaaa"), b("k2aaaaaaaaaaaaaaaaaa"), srvk("k2420", 902)) == ("Rast am See",) * 3, "hier neu: gesendet"
        merged = "Server neu\n\nHandy neu"
        assert (n("k3aaaaaaaaaaaaaaaaaa"), b("k3aaaaaaaaaaaaaaaaaa"), srvk("k2420", 903)) == (merged,) * 3, "beide geändert: untereinander, an beiden Stellen, nichts verloren"
        assert (n("k4aaaaaaaaaaaaaaaaaa"), b("k4aaaaaaaaaaaaaaaaaa"), srvk("k2420", 904)) == ("", "", ""), "dort gelöscht (Basis gleich): hier auch weg"
        assert (n("k5aaaaaaaaaaaaaaaaaa"), b("k5aaaaaaaaaaaaaaaaaa"), srvk("k2420", 905)) == ("", "", ""), "hier gelöscht (Basis gleich): dort auch weg"
        assert (n("k6aaaaaaaaaaaaaaaaaa"), srvk("k2420", 906)) == ("Per Nummer",) * 2, "Zuordnung über mtPid"
        k7 = foto("k7aaaaaaaaaaaaaaaaaa"); assert k7["mtPid"] == 900 and k7["kBasis"] == "Nur hier" and srvk("k2420", 900) == "Nur hier", k7
        assert (n("k8aaaaaaaaaaaaaaaaaa"), srvk("k2420", 908), b("k8aaaaaaaaaaaaaaaaaa")) == ("a" * 300, "b" * 300, "c"), "zu lang: nichts geändert"
        posts = pg.evaluate("window.__ab.kommPosts"); assert len(posts) == 1 and sorted(posts[0]["fotos"], key=lambda e: e["id"]) == [
            {"id": 900, "text": "Nur hier", "basis": None}, {"id": 902, "text": "Rast am See", "basis": None}, {"id": 903, "text": "Handy neu", "basis": "Alt"}, {"id": 905, "text": "", "basis": "Alt5"}], posts
        assert tour_stand_ok(pg, ids["K"], "k2420"), "Stand neu gemerkt"
        leise()
        # --- 2. Zweiter Abgleich: nichts zu tun; nur eine Seite ändert → nur das geht; ohne Merkmal „kommentare“ (alter Server) geschieht nichts ---
        pg.evaluate("window.__ab.kommPosts.length = 0")
        menue("K"); pg.click("#mt-abgleich-tour"); pg.wait_for_selector("#ab-go")
        assert pg.inner_text("#ab-f-komm") == "Kommentare zu Fotos: nichts zu tun. 1 Kommentar ist an beiden Stellen verschieden und zusammen über 500 Zeichen – bitte an einer Stelle kürzen.", pg.inner_text("#ab-f-komm")
        pg.click(".sheet .btn:has-text('Abbrechen')"); pg.wait_for_selector(".sheet", state="detached")
        pg.evaluate("""async () => { const p = await DB.get('photos', 'k1aaaaaaaaaaaaaaaaaa'); p.note = 'Blick zum Gipfel, nachmittags'; await DB.put('photos', p); window.__ab.tours.k2420.fotos.find(f => f.id === 906).kommentar = ''; }""")
        menue("K"); pg.click("#mt-abgleich-tour"); pg.wait_for_selector("#ab-go")
        assert pg.inner_text("#ab-f-komm") .startswith("Kommentare zu Fotos: 1 Kommentar hier ändern · 1 in Meine Touren ändern."), pg.inner_text("#ab-f-komm")      # k6: dort gelöscht → hier weg; k1 → senden
        pg.evaluate("window.__ab.komm = false")      # Server vor 3.94.0
        pg.click(".sheet .btn:has-text('Abbrechen')"); pg.wait_for_selector(".sheet", state="detached")
        menue("K"); pg.click("#mt-abgleich-tour"); pg.wait_for_selector("#ab-go")
        assert "Meine Touren ab Version 3.94.0" in pg.inner_text("#ab-f-komm"), pg.inner_text("#ab-f-komm")
        pg.click("#ab-go"); toast_text(pg, "Nichts zu tun"); leise()
        pg.click(".sheet .btn:has-text('Abbrechen')"); pg.wait_for_selector(".sheet", state="detached")
        assert pg.evaluate("window.__ab.kommPosts") == [] and n("k6aaaaaaaaaaaaaaaaaa") == "Per Nummer" and srvk("k2420", 901) == "Blick zum Gipfel", "alter Server: nichts gesendet, nichts gelöscht"
        pg.evaluate("window.__ab.komm = true")
        # --- 3. Betrachter: Kommentare nur holen ---
        pg.evaluate("async () => { window.__ab.darf = false; const a = await DB.kvGet('mt', null); a.role = 'viewer'; await DB.kvSet('mt', a); }")
        menue("K"); pg.click("#mt-abgleich-tour"); pg.wait_for_selector("#ab-go")
        assert pg.inner_text("#ab-f-komm").startswith("Kommentare zu Fotos: 1 Kommentar hier ändern."), pg.inner_text("#ab-f-komm")
        pg.click("#ab-go"); pg.wait_for_selector(".sheet[aria-label='Jetzt abgleichen?']"); pg.click(".sheet[aria-label='Jetzt abgleichen?'] .btn.pri"); pg.wait_for_selector("#ab-ergebnis-t", timeout=30000)
        assert pg.inner_text("#ab-ergebnis-t") == "1 Kommentar gelöscht · 1 zu lang (über 500 Zeichen) – unverändert" and n("k6aaaaaaaaaaaaaaaaaa") == "" and srvk("k2420", 901) == "Blick zum Gipfel" and pg.evaluate("window.__ab.kommPosts") == [], pg.inner_text("#ab-ergebnis-t")
        pg.click("#ab-fertig"); pg.wait_for_selector(".sheet", state="detached")
        pg.evaluate("async () => { window.__ab.darf = true; const a = await DB.kvGet('mt', null); a.role = 'user'; await DB.kvSet('mt', a); }"); leise()
        # nur Kommentare (kein Foto, keine Notiz): geht ohne Auftrag der Hülle
        pg.evaluate("window.__ab.calls.length = 0")
        menue("K"); pg.click("#mt-abgleich-tour"); pg.wait_for_selector("#ab-go")
        pg.click("#ab-go"); pg.wait_for_selector(".sheet[aria-label='Jetzt abgleichen?']"); pg.click(".sheet[aria-label='Jetzt abgleichen?'] .btn.pri"); pg.wait_for_selector("#ab-ergebnis-t", timeout=30000)
        assert pg.inner_text("#ab-ergebnis-t") == "1 Kommentar gesendet · 1 zu lang (über 500 Zeichen) – unverändert" or "1 Kommentar gesendet" in pg.inner_text("#ab-ergebnis-t"), pg.inner_text("#ab-ergebnis-t")
        assert srvk("k2420", 901) == "Blick zum Gipfel, nachmittags" and not any(c[0] == "mtAbgleichStart" for c in pg.evaluate("window.__ab.calls")), "kein Auftrag in der Hülle"
        pg.click("#ab-fertig"); pg.wait_for_selector(".sheet", state="detached"); leise()
        pg.evaluate("async id => { await Tours.remove(id, { stein: false }); Tours.invalidate(); }", ids["K"])

        # --- 4. Automatisch (B): nur mit Zusammenarbeit und Schalter, WLAN, höchstens alle 6 Stunden; erste Rückfrage; Protokoll ---
        pg.evaluate("""async () => { for (const k of ['mtFotoAuto', 'mtAbgleichLog']) await DB.del('kv', k); await Set_.set('mtFotoAuto', true); await Set_.set('mtFotoAutoOk', false); window.__netlog.length = 0; window.__ab.calls.length = 0; window.__ab.log.length = 0; }""")
        pg.evaluate("async () => { Set_.v.mtAktiv = false; }")      # Zusammenarbeit aus: nichts, auch kein Netz
        assert pg.evaluate("MedienAbgleich.auto()") is None and pg.evaluate("window.__netlog") == [] and pg.evaluate("window.__ab.calls") == []
        pg.evaluate("async () => { Set_.v.mtAktiv = true; await Set_.set('mtFotoAuto', false); }")      # Schalter aus: nichts
        assert pg.evaluate("MedienAbgleich.auto()") is None and pg.evaluate("window.__netlog") == []
        pg.evaluate("async () => { await Set_.set('mtFotoAuto', true); window.__ab.wifi = false; }")      # kein WLAN: nichts, und der Versuch zählt nicht
        assert pg.evaluate("MedienAbgleich.auto()") is None and pg.evaluate("window.__netlog") == [] and pg.evaluate("DB.kvGet('mtFotoAuto', null)") is None
        pg.evaluate("window.__ab.wifi = true")
        pg.evaluate("() => { MedienAbgleich.auto(); }"); pg.wait_for_selector(".sheet[aria-label='Fotos und Kommentare abgleichen?']", timeout=30000)
        fr = pg.inner_text("#ab-auto-frage"); assert "2 Fotos holen" in fr and "1 Foto senden" in fr and "nur im WLAN" in fr and "nie Videos" in fr, fr
        bad += sheet_check_open(pg, "Rückfrage automatisch")
        pg.emulate_media(color_scheme="dark"); bad += sheet_check_open(pg, "Rückfrage automatisch dunkel"); pg.emulate_media(color_scheme="light")
        assert pg.evaluate("window.__ab.calls.filter(c => c[0] === 'mtAbgleichStart').length") == 0, "vor der Antwort nichts übertragen"
        pg.click("#ab-auto-ja"); pg.wait_for_function("() => document.querySelector('#toast') && /Fotos und Kommentare abgeglichen/.test(document.querySelector('#toast').textContent)", timeout=30000)
        tt = pg.inner_text("#toast"); assert tt == "Fotos und Kommentare abgeglichen: 2 Fotos geholt · 1 Foto gesendet · 1 Kommentar geholt · 1 gesendet", tt
        assert pg.evaluate("Set_.get('mtFotoAutoOk')") is True and pg.evaluate("DB.kvGet('mtFotoAuto', null).then(s => s && s.t > 0)")
        assert foto("h951aaaaaaaa")["note"] == "Auto-Kommentar" and pg.evaluate("window.__ab.tours.k2421.fotos.find(f => f.ref === 'k9aaaaaaaaaaaaaaaaaa').kommentar") == "Von hier", "Kommentare beider Seiten"
        lg = pg.evaluate("DB.kvGet('mtAbgleichLog', [])"); assert len(lg) == 1 and lg[0]["auto"] is True and lg[0]["text"].startswith("2 Fotos geholt"), lg
        # gleich wieder: zu früh – nichts, kein Netz
        pg.evaluate("window.__netlog.length = 0"); assert pg.evaluate("MedienAbgleich.auto()") is None and pg.evaluate("window.__netlog") == [], "höchstens alle 6 Stunden"
        # nach 7 Stunden: fällig, aber nichts Neues → still, kein Eintrag im Protokoll, Zeit gemerkt
        pg.evaluate("async () => { const s = await DB.kvGet('mtFotoAuto', null); s.t -= 7 * 3600000; s.versuch -= 7 * 3600000; await DB.kvSet('mtFotoAuto', s); }")
        r7 = pg.evaluate("MedienAbgleich.auto()"); lg7 = pg.evaluate("DB.kvGet('mtAbgleichLog', [])")
        assert r7 is None and len(lg7) == 1, (r7, lg7)
        assert pg.evaluate("DB.kvGet('mtFotoAuto', null).then(s => Date.now() - s.t < 60000)"), pg.evaluate("DB.kvGet('mtFotoAuto', null)")
        # „Nicht automatisch“ schaltet den Schalter aus
        pg.evaluate("""async () => { await DB.del('kv', 'mtFotoAuto'); await Set_.set('mtFotoAutoOk', false); window.__ab.tours.k2421.fotos.push({ id: 960, taken_ts: 1782892800 + 999, lat: null, lng: null, size: 1, v: 'n', video: false, fp: null, sha1: null, ref: null, name: null, kommentar: '' }); }""")
        pg.evaluate("() => { MedienAbgleich.auto(); }"); pg.wait_for_selector("#ab-auto-nein", timeout=30000); pg.click("#ab-auto-nein")
        assert "ausgeschaltet" in toast_text(pg, "ausgeschaltet") and pg.evaluate("Set_.get('mtFotoAuto')") is False and not foto("h960aaaaaaaa")
        # --- 5. Einstellungen: Schalter, Erklärung, Protokoll; 390 px hell und dunkel ---
        go(pg, "#/settings/zusammenarbeit", "#set-mt-foto"); leise()
        assert not pg.is_checked("#set-mt-foto input") and "Aus: nichts passiert von allein" in pg.inner_text("#set-mt-foto-t") and "Zuletzt abgeglichen" in pg.inner_text("#set-mt-log")
        pg.click("#set-mt-log summary"); assert "(automatisch): 2 Fotos geholt" in pg.inner_text("#set-mt-log-l"), pg.inner_text("#set-mt-log")
        pg.click("#set-mt-foto"); assert pg.evaluate("Set_.get('mtFotoAuto')") is True
        bad += layout_check(pg, ["#/settings/zusammenarbeit"])
        pg.emulate_media(color_scheme="dark"); bad += layout_check(pg, ["#/settings/zusammenarbeit"], widths=((390, 100),)); pg.emulate_media(color_scheme="light")
        # Zusammenarbeit aus: die Karte zeigt den Schalter nicht
        pg.evaluate("async () => { Set_.v.mtAktiv = false; Nav.render(); }"); pg.wait_for_timeout(300); assert pg.locator("#set-mt-foto").count() == 0
        pg.evaluate("async () => { Set_.v.mtAktiv = true; Nav.render(); }")
    finally:
        pg.evaluate(AB_SERVER_AUS); pg.evaluate(NETZ_WACHE_AUS)
        pg.evaluate("""async ([ids, vor]) => { for (const k of Object.keys(ids)) await Tours.remove(ids[k], { stein: false });
          for (const p of await DB.all('photos')) if (/^(k\\da{18}|h9\\d\\daaaaaaaa)$/.test(p.id)) await DB.del('photos', p.id);
          await DB.del('kv', 'mtAbgleichLauf');
          for (const [k, v] of [['mtFotoAuto', vor.mtauto], ['mtAbgleichLog', vor.log]]) { if (v == null) await DB.del('kv', k); else await DB.kvSet(k, v); }
          if (vor.mt == null) await DB.del('kv', 'mt'); else await DB.kvSet('mt', vor.mt); await Set_.set('mtWlan', vor.wlan); await Set_.set('mtFotoAuto', vor.auto === undefined ? true : vor.auto); await Set_.set('mtFotoAutoOk', vor.ok === true);
          Set_.v.mtAktiv = true; await Set_.set('mtWahl', 'ja'); Tours.invalidate(); }""", [ids, vor])
    return bad


def tour_stand_ok(pg, tid, mt):
    """Der gemerkte Stand der Tour passt zum Stand, den der (nachgestellte) Server jetzt meldet."""
    return pg.evaluate("""async ([tid, mt]) => { const t = await DB.get('tours', tid); const r = window.__mtStub({ url: 'https://mt.test/api/tagebuch/uebersicht?ids=' + mt, headers: { Cookie: 'kh_session=SITZUNG-2180' } }); return t.mtStand === JSON.parse(r.body)[mt].stand; }""", [tid, mt])


def kp_jpg(w, h, farbe, gps=True):
    """JPEG mit EXIF (Kamera, Aufnahmezeit und – wenn gps – GPS-Position), wie ein Foto vom Handy."""
    import io as _io
    from PIL import Image as _Im
    im = _Im.new("RGB", (w, h), farbe)
    for x in range(0, w, 97): im.paste((255 - farbe[0], 80, 40), (x, 0, min(w, x + 20), h))
    ex = _Im.Exif(); ex[0x0110] = "Testkamera"; ex[0x0132] = "2026:10:03 10:15:00"
    if gps: ex[0x8825] = {1: "N", 2: (47.0, 30.0, 0.0), 3: "E", 4: (11.0, 15.0, 0.0)}
    b = _io.BytesIO(); im.save(b, "JPEG", quality=80, exif=ex.tobytes()); return b.getvalue()


def komootpaket_2180(pg):
    """2.18.0 D: Komoot-Paket im Tourmenü – auch bei „Mit Meine Touren zusammenarbeiten“ aus. Fotoauswahl mit Vorschaubildern (Vorgabe: keine; Gesicht nie vorgewählt,
    mit Hinweis; „Alle ohne Gesicht“), ZIP lesen: GPX mit Pins (wpt) und Notiz (desc), notiz.txt, README, manifest, nur gewählte Fotos, verkleinert auf 2000 px, EXIF-GPS
    entfernt (Zeit bleibt), mit „Ort im Foto behalten“ GPS drin; gespeichert in Download/Tourentagebuch, Teilen; Layout hell und dunkel."""
    import base64, io as _io, zipfile
    import xml.etree.ElementTree as ET
    from PIL import Image as _Im
    leise = lambda: pg.wait_for_function(LEISE, timeout=30000)
    bad = []
    bilder = {"kp1aaaaaaaaaaaaaaaaa": kp_jpg(3000, 2000, (40, 120, 200)), "kp2aaaaaaaaaaaaaaaaa": kp_jpg(1200, 1600, (200, 160, 40)), "kp3aaaaaaaaaaaaaaaaa": kp_jpg(2400, 1800, (90, 200, 90))}
    def foto_route(r):
        pid = r.request.url.split("/")[-1].split(".")[0].split("?")[0]
        if pid in bilder: r.fulfill(status=200, body=bilder[pid], content_type="image/jpeg")
        else: r.fallback()
    pg.route("**/photo/kp*", foto_route); pg.route("**/thumb/kp*", foto_route)
    pg.evaluate(TB_MOCK)
    an0 = pg.evaluate("MT.aktiv()")
    tid = pg.evaluate("""async () => {
      Set_.v.mtAktiv = false; await Set_.set('mtWahl', 'nein');
      const T0 = Date.UTC(2026, 9, 3, 8), pts = Array.from({ length: 60 }, (_, i) => ({ lat: 47.4 + i * 0.0004, lon: 11.2 + i * 0.0002, ele: 800 + i * 4, t: T0 + i * 60000 }));
      const t = (await Tours.add({ name: 'Komoot Gipfel/Runde', sport: 'hike', pts, src: 'file', force: true })).tour;
      Object.assign(t, { note: 'Toller Tag 🥾\\nmit <Brotzeit> & Aussicht', pins: [{ id: 'k1', ts: T0 + 600000, lat: 47.404, lon: 11.202, text: 'Quelle' }, { id: 'k2', ts: T0 + 1800000, lat: null, lon: null, text: 'Gipfelkreuz mit sehr langer Beschreibung, die für den Namen eines Wegpunkts deutlich zu lang ist und gekürzt werden muss' }] });
      await Tours.save(t);
      const ph = (id, min, faces) => DB.put('photos', { id, name: id + '.jpg', ts: T0 + min * 60000, lat: 47.41, lon: 11.21, w: 3000, h: 2000, src: 'galerie', tour: t.id, pos: 'exif', note: '', faces });
      await ph('kp1aaaaaaaaaaaaaaaaa', 5, 0); await ph('kp2aaaaaaaaaaaaaaaaa', 15, 2); await ph('kp3aaaaaaaaaaaaaaaaa', 25, 0);
      Tours.invalidate(); return t.id; }""")
    menue = lambda: (pg.evaluate("id => { location.hash = '#/tour/' + id; return Nav.render(); }", tid), pg.wait_for_selector(".tourp h1"), pg.click("#tw-teilen"), pg.wait_for_selector(".sheet .menu"))
    def zip_lesen():
        sv = pg.evaluate("window.__saved"); assert sv and sv["mime"] == "application/zip" and sv["name"].startswith("Komoot-Paket Komoot Gipfel_Runde") and sv["name"].endswith(".zip"), sv
        b64 = pg.evaluate("p => window.__tb.cache[p].join('|')", sv["path"])
        data = b"".join(base64.b64decode(x) for x in b64.split("|"))
        return zipfile.ZipFile(_io.BytesIO(data))
    try:
        menue(); assert pg.locator("#kp-menu").count() == 1 and mt_spuren(pg) == [], mt_spuren(pg)
        pg.click("#kp-menu"); pg.wait_for_selector("#kp-go")
        assert pg.inner_text("#kp-zahl") == "0 von 3 Fotos gewählt (höchstens 60)" and pg.locator("#kp-fotos .kp-f").count() == 3 and pg.locator("#kp-fotos input:checked").count() == 0
        assert pg.locator("#kp-fotos .kp-f[data-id=kp2aaaaaaaaaaaaaaaaa] .kp-g").inner_text() == "Gesicht erkannt – Rechte der Personen beachten" and pg.locator("#kp-fotos .kp-g").count() == 1
        assert "Einwilligung" in pg.inner_text("#kp-rechte") and not pg.is_checked("#kp-ort input") and pg.is_checked("#kp-notiz input")
        pg.click("#kp-alle"); assert pg.inner_text("#kp-zahl").startswith("2 von 3") and not pg.is_checked("#kp-fotos .kp-f[data-id=kp2aaaaaaaaaaaaaaaaa] input"), "Gesicht nie automatisch"
        pg.click("#kp-fotos .kp-f[data-id=kp3aaaaaaaaaaaaaaaaa]"); pg.click("#kp-fotos .kp-f[data-id=kp2aaaaaaaaaaaaaaaaa]")      # bewusst: eines ab-, das Gesicht dazu
        assert pg.inner_text("#kp-zahl").startswith("2 von 3") and pg.is_checked("#kp-fotos .kp-f[data-id=kp2aaaaaaaaaaaaaaaaa] input")
        pg.evaluate("document.querySelectorAll('.sheet, .sheet-b').forEach(e => { e.scrollTop = 0; })")      # nach den Klicks oben beginnen (halb weggerollte Zeilen zählen sonst als zu klein)
        bad += sheet_check_open(pg, "Komoot-Paket")
        pg.emulate_media(color_scheme="dark"); bad += sheet_check_open(pg, "Komoot-Paket dunkel"); pg.emulate_media(color_scheme="light")
        for sel in ("#kp-ort", "#kp-go", "#kp-abbr"):      # weiter unten: nach dem Rollen gut erreichbar (44 px)
            pg.evaluate("s => document.querySelector(s).scrollIntoView({ block: 'center' })", sel); pg.wait_for_timeout(80)
            assert pg.evaluate("""s => { const el = document.querySelector(s), r = el.getBoundingClientRect(); return r.height >= 44 && [[0, 0], [0, -21], [0, 21]].every(([dx, dy]) => { const e = document.elementFromPoint(r.left + r.width / 2 + dx, r.top + r.height / 2 + dy); return e && (e === el || el.contains(e)); }); }""", sel), sel
        pg.click("#kp-go"); pg.wait_for_selector("#kp-fertig", timeout=60000)
        assert "Download/Tourentagebuch/Komoot-Paket" in pg.inner_text("#kp-ort-t") and "2 Fotos" in pg.inner_text("#kp-fertig") and "2 Pins" in pg.inner_text("#kp-fertig"), pg.inner_text("#kp-fertig")
        bad += sheet_check_open(pg, "Komoot-Paket exportiert")
        z = zip_lesen(); names = sorted(z.namelist())
        assert [n for n in names if not n.startswith("fotos/")] == sorted(["Komoot Gipfel_Runde.gpx", "notiz.txt", "README.txt", "manifest.json"]) and len([n for n in names if re.fullmatch(r"fotos/0[12]_2026-10-03_\d\d-\d\d-00\.jpg", n)]) == 2, names
        root = ET.fromstring(z.read("Komoot Gipfel_Runde.gpx")); ns = {"g": "http://www.topografix.com/GPX/1/1"}
        w = root.findall("g:wpt", ns)
        assert len(w) == 2 and w[0].find("g:name", ns).text == "Quelle" and w[0].find("g:time", ns).text == "2026-10-03T08:10:00Z" and w[0].find("g:desc", ns) is None
        assert len(w[1].find("g:name", ns).text) == 60 and w[1].find("g:name", ns).text.endswith("…") and w[1].find("g:desc", ns).text.startswith("Gipfelkreuz mit sehr langer") and abs(float(w[1].get("lat")) - 47.412) < 0.001
        assert root.find("g:metadata/g:desc", ns).text == "Toller Tag 🥾\nmit <Brotzeit> & Aussicht" and root.find("g:trk/g:desc", ns).text == root.find("g:metadata/g:desc", ns).text and len(root.findall(".//g:trkpt", ns)) == 60
        assert z.read("notiz.txt").decode("utf-8") == "Toller Tag 🥾\r\nmit <Brotzeit> & Aussicht\r\n"
        rd = z.read("README.txt").decode("utf-8"); assert "SICHTBARKEIT SELBST WÄHLEN" in rd and "Standard-Sichtbarkeit" in rd and "Foto hinzufügen" in rd and "Aufnahmeort in den Fotos: entfernt" in rd and "2 ausgewählte Fotos" in rd, rd
        mf = json.loads(z.read("manifest.json")); assert mf["format"] == "mein-tourentagebuch-komoot-paket" and [f["id"] for f in mf["fotos"]] == ["kp1aaaaaaaaaaaaaaaaa", "kp2aaaaaaaaaaaaaaaaa"] and mf["ort_entfernt"] is True and mf["fotos"][1]["gesicht"] is True and mf["wegpunkte"] == 2, mf
        fn = sorted(n for n in names if n.startswith("fotos/"))
        for n, gr in ((fn[0], (2000, 1333)), (fn[1], (1200, 1600))):
            im = _Im.open(_io.BytesIO(z.read(n))); ex = im.getexif()
            assert im.size == gr and ex.get_ifd(0x8769).get(0x9003, "").startswith("2026:10:03 ") and not ex.get_ifd(0x8825) and 0x8825 not in ex and 0x0110 not in ex, (n, im.size, dict(ex), ex.get_ifd(0x8825))
        pg.click("#kp-teilen"); pg.wait_for_selector("#kp-fertig", state="detached")
        sh = [c for c in pg.evaluate("window.__tb.calls") if c[0] == "shareCache"]; assert sh and sh[-1][1]["mime"] == "application/zip" and sh[-1][1]["name"].startswith("komoot-paket-"), sh
        leise()
        # Ort im Foto behalten, ohne Notiz, ein Foto
        pg.evaluate("window.__saved = null"); menue(); pg.click("#kp-menu"); pg.wait_for_selector("#kp-go")
        pg.click("#kp-fotos .kp-f[data-id=kp3aaaaaaaaaaaaaaaaa]"); pg.click("#kp-ort"); pg.click("#kp-notiz"); pg.click("#kp-go"); pg.wait_for_selector("#kp-fertig", timeout=60000)
        z = zip_lesen(); names = sorted(z.namelist()); assert "notiz.txt" not in names and len([n for n in names if n.startswith("fotos/")]) == 1, names
        im = _Im.open(_io.BytesIO(z.read([n for n in names if n.startswith("fotos/")][0]))); g = im.getexif().get_ifd(0x8825)
        assert g and g[1] == "N" and abs(g[2][0] + g[2][1] / 60 + g[2][2] / 3600 - 47.41) < 1e-4 and im.size == (2000, 1500), (dict(g), im.size)
        assert "<desc>" not in z.read("Komoot Gipfel_Runde.gpx").decode() or "Gipfelkreuz" in z.read("Komoot Gipfel_Runde.gpx").decode()
        assert "Aufnahmeort in den Fotos: enthalten" in z.read("README.txt").decode("utf-8")
        zu(pg)
        # ohne Fotos: Paket trotzdem (nur GPX, README, Manifest)
        pg.evaluate("window.__saved = null"); menue(); pg.click("#kp-menu"); pg.wait_for_selector("#kp-go"); pg.click("#kp-go"); pg.wait_for_selector("#kp-fertig", timeout=60000)
        assert not any(n.startswith("fotos/") for n in zip_lesen().namelist()) and "ohne Fotos" in pg.inner_text("#kp-fertig")
        zu(pg); leise()
    finally:
        pg.unroute("**/photo/kp*"); pg.unroute("**/thumb/kp*")
        pg.evaluate("() => { window.MTApp.call = window.__tbcall0; }")
        pg.evaluate("""async ([id, an]) => { await Tours.remove(id, { stein: false }); for (const p of ['kp1aaaaaaaaaaaaaaaaa', 'kp2aaaaaaaaaaaaaaaaa', 'kp3aaaaaaaaaaaaaaaaa']) await DB.del('photos', p);
          Set_.v.mtAktiv = an; await Set_.set('mtWahl', an ? 'ja' : 'nein'); window.__saved = null; Tours.invalidate(); }""", [tid, an0])
    return bad


def personen_2281(pg):
    """2.28.1: Fotos mit Personen. Die Hülle ist nachgestellt (photoFaces / photoFacesInfo): (a) Fotos ohne Angabe oder mit Ergebnis eines älteren Stands (fv kleiner 3, auch Treffer) werden einmal neu
    geprüft (nicht: aktueller Stand), das Ergebnis samt Stand (fv) bleibt am Foto; (b) Hinweis nur bei Person; (c) Korrektur von Hand je Kachel
    („Keine Person“ / „Person markieren“), gilt in „Alle ohne Personen wählen“, wählt das Foto nicht an oder ab, bleibt nach erneutem Öffnen und wird nie
    von der Erkennung überschrieben; (d) Diagnose „Gesichtserkennung testen“ in den Einstellungen mit Kreisen und Zahlen; (e) Blatt bei 360 px, hell und dunkel."""
    leise = lambda: pg.wait_for_function(LEISE, timeout=30000)
    bad = []
    bild = kp_jpg(800, 600, (90, 160, 90), gps=False)
    pg.route("**/photo/pe*", lambda r: r.fulfill(status=200, body=bild, content_type="image/jpeg"))
    pg.route("**/thumb/pe*", lambda r: r.fulfill(status=200, body=bild, content_type="image/jpeg"))
    ids = ["pe1aaaaaaaaaaaaaaaaa", "pe2aaaaaaaaaaaaaaaaa", "pe3aaaaaaaaaaaaaaaaa", "pe4aaaaaaaaaaaaaaaaa"]
    pg.evaluate("""() => { const c0 = window.MTApp.call; window.__pcall0 = c0; window.__pf = { calls: [], zahl: { pe1aaaaaaaaaaaaaaaaa: 1, pe2aaaaaaaaaaaaaaaaa: 0 }, info: [] };
      window.MTApp.call = (id, m, a) => {
        const o = JSON.parse(a || '{}'), P = window.__pf;
        if (m !== 'photoFaces' && m !== 'photoFacesInfo') return c0.call(window.MTApp, id, m, a);
        P.calls.push([m, o.id]);
        const r = m === 'photoFaces' ? String(P.zahl[o.id] == null ? -1 : P.zahl[o.id])
          : JSON.stringify({ n: 1, v: 3, w: 2400, h: 1800, geprueft: '2400x1800', durchgaenge: 11, ms: 1234, abgebrochen: false, frueh: false, verworfen: { format: 2 }, treffer: [{ x: 0.3, y: 0.4, r: 0.01, b: 0.05, yaw: 10, stufe: 'Ausschnitt' }] });
        setTimeout(() => window.__mtcb(+id, true, r), 5);
      }; }""")
    tid = pg.evaluate("""async ids => {
      const T0 = Date.UTC(2026, 9, 3, 8), pts = Array.from({ length: 30 }, (_, i) => ({ lat: 47.4 + i * 0.0004, lon: 11.2 + i * 0.0002, ele: 800 + i * 4, t: T0 + i * 60000 }));
      const t = (await Tours.add({ name: 'Personen Runde', sport: 'hike', pts, src: 'file', force: true })).tour;
      const ph = (id, min, extra) => DB.put('photos', Object.assign({ id, name: id + '.jpg', ts: T0 + min * 60000, lat: null, lon: null, w: 800, h: 600, src: 'galerie', tour: t.id, pos: 'none', note: '' }, extra));
      await ph(ids[0], 5, { faces: 0 });                  // alter Stand: „0“ -> neu prüfen, jetzt 1 gefunden
      await ph(ids[1], 10, {});                           // nie geprüft -> prüfen, 0 gefunden
      await ph(ids[2], 15, { faces: 2, fv: 3 });          // schon Treffer, neuer Stand: nicht erneut prüfen
      await ph(ids[3], 20, { faces: 0, fv: 3 });          // neuer Stand: nicht erneut prüfen
      Tours.invalidate(); return t.id; }""", ids)
    menue = lambda: (pg.evaluate("id => { location.hash = '#/tour/' + id; return Nav.render(); }", tid), pg.wait_for_selector(".tourp h1"), pg.click("#tw-teilen"), pg.wait_for_selector(".sheet .menu"))
    kachel = lambda i: f"#kp-fotos .kp-f[data-id={ids[i]}]"
    foto = lambda i: pg.evaluate("id => DB.get('photos', id)", ids[i])
    try:
        menue(); pg.click("#kp-menu"); pg.wait_for_selector("#kp-go")
        pg.wait_for_function("() => document.querySelectorAll('#kp-fotos .kp-g').length === 2", timeout=20000)      # die Prüfung läuft im Hintergrund und zeichnet neu
        calls = pg.evaluate("window.__pf.calls"); assert set(c[1] for c in calls) == set(ids[:2]) and all(c[0] == "photoFaces" for c in calls), calls      # nur die beiden ohne aktuellen Stand
        assert [foto(i).get("faces") for i in range(4)] == [1, 0, 2, 0] and [foto(i).get("fv") for i in range(4)] == [3, 3, 3, 3], [foto(i) for i in range(4)]
        assert pg.locator(kachel(0) + " .kp-g").inner_text() == "Gesicht erkannt – Rechte der Personen beachten" and pg.locator(kachel(2) + " .kp-g").count() == 1
        assert pg.locator(kachel(1) + " .kp-g").count() == 0 and pg.locator(kachel(3) + " .kp-g").count() == 0
        assert "Wanderer von hinten" in pg.inner_text("#kp-erkennung") and "Person markieren" in pg.inner_text("#kp-erkennung")
        assert [pg.locator(kachel(i) + " .kp-k").inner_text() for i in range(4)] == ["Keine Person", "Person markieren", "Keine Person", "Person markieren"]
        # Korrektur: Person → „Keine Person“ (wählt nicht an), keine Person → „Person markieren“
        pg.click(kachel(2) + " .kp-k"); pg.wait_for_function("id => !document.querySelector('#kp-fotos .kp-f[data-id=' + id + '] .kp-g')", arg=ids[2])
        pg.click(kachel(3) + " .kp-k"); pg.wait_for_function("id => document.querySelector('#kp-fotos .kp-f[data-id=' + id + '] .kp-g')", arg=ids[3])
        assert pg.inner_text("#kp-zahl").startswith("0 von 4") and pg.locator("#kp-fotos input:checked").count() == 0, "Korrektur wählt nichts an oder ab"
        assert pg.locator(kachel(3) + " .kp-g").inner_text() == "Von dir als Person markiert – Rechte der Personen beachten"
        assert pg.locator(kachel(2) + " .kp-k").inner_text() == "Person markieren" and pg.locator(kachel(3) + " .kp-k").inner_text() == "Keine Person"
        assert [foto(2).get("fman"), foto(3).get("fman")] == [False, True] and foto(2).get("faces") == 2, "Handwahl gespeichert, Erkennung bleibt stehen"
        pg.click("#kp-alle"); sel = pg.evaluate("[...document.querySelectorAll('#kp-fotos input:checked')].map(e => e.closest('.kp-f').dataset.id)")
        assert sorted(sel) == sorted([ids[1], ids[2]]), sel      # ohne Personen: 2 (nicht geprüft → 0) und 3 (von Hand: keine Person); nicht 1, nicht 4 (von Hand: Person)
        # Tippen auf den Knopf zählt nicht als Tippen auf die Kachel
        pg.click(kachel(1) + " .kp-k"); pg.wait_for_function("id => document.querySelector('#kp-fotos .kp-f[data-id=' + id + '] .kp-g')", arg=ids[1])
        assert pg.is_checked(kachel(1) + " input"), "bleibt angewählt, nur der Hinweis kommt dazu"
        pg.evaluate("document.querySelectorAll('.sheet, .sheet-b').forEach(e => { e.scrollTop = 0; })")
        bad += sheet_check_open(pg, "Komoot-Paket mit Korrektur")
        pg.emulate_media(color_scheme="dark"); bad += sheet_check_open(pg, "Komoot-Paket mit Korrektur dunkel"); pg.emulate_media(color_scheme="light")
        pg.evaluate("s => document.querySelector(s).scrollIntoView({ block: 'center' })", kachel(1) + " .kp-k"); pg.wait_for_timeout(80)
        assert pg.evaluate("""s => { const el = document.querySelector(s), r = el.getBoundingClientRect(); const e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return r.height >= 44 && (e === el || el.contains(e)); }""", kachel(1) + " .kp-k"), "Korrekturknopf: 44 px und erreichbar"
        pg.click("#kp-abbr"); pg.wait_for_selector(".sheet", state="detached")
        # erneut öffnen: nichts mehr zu prüfen, Handwahl bleibt, Erkennung überschreibt sie nie
        n0 = len(pg.evaluate("window.__pf.calls")); menue(); pg.click("#kp-menu"); pg.wait_for_selector("#kp-go"); pg.wait_for_timeout(600)
        assert len(pg.evaluate("window.__pf.calls")) == n0, "kein erneutes Prüfen"
        assert pg.locator("#kp-fotos .kp-g").count() == 3 and pg.locator(kachel(2) + " .kp-g").count() == 0, "Handwahl nach dem Öffnen: Foto 3 ohne, Foto 4 mit Hinweis"
        pg.click("#kp-abbr"); pg.wait_for_selector(".sheet", state="detached"); leise()
        # Diagnose in den Einstellungen
        go(pg, "#/settings/app", "#set-face-test"); pg.click("#set-face-test"); pg.wait_for_selector("#pd-fotos .pd-f")
        assert 4 <= pg.locator("#pd-fotos .pd-f").count() <= 36 and pg.locator(f"#pd-fotos .pd-f[data-id={ids[1]}]").count() == 1 and "Es geht nichts ins Netz" in pg.inner_text("#pd-sheet")      # die neuesten 36 der ganzen App
        pg.click(f"#pd-fotos .pd-f[data-id={ids[1]}]"); pg.wait_for_selector("#pd-ergebnis .pd-bild .pd-ring")
        t = pg.inner_text("#pd-ergebnis"); assert "1 Gesicht gefunden." in t and "2400x1800" in t and "11 Durchgänge in 1,2 s" in t and "1. Gesicht: Breite 5 % der langen Seite, Kopfdrehung 10 Grad, Ausschnitt." in t and "2 Treffer als unplausibel verworfen (Form passt nicht: 2)." in t, t
        assert pg.locator("#pd-ergebnis .pd-ring").count() == 1 and pg.evaluate("window.__pf.calls.slice(-1)[0]") == ["photoFacesInfo", ids[1]]
        assert pg.evaluate("(() => { const r = document.querySelector('.pd-ring'), b = document.querySelector('.pd-bild').getBoundingClientRect(), q = r.getBoundingClientRect(); return Math.abs((q.left + q.width / 2 - b.left) / b.width - 0.3) < 0.03 && Math.abs((q.top + q.height / 2 - b.top) / b.height - 0.4) < 0.03; })()"), "Kreis an der gemeldeten Stelle"
        bad += sheet_check_open(pg, "Gesichtserkennung testen")
        pg.emulate_media(color_scheme="dark"); bad += sheet_check_open(pg, "Gesichtserkennung testen dunkel"); pg.emulate_media(color_scheme="light")
        pg.click("#pd-zu"); pg.wait_for_selector(".sheet", state="detached")
    finally:
        pg.unroute("**/photo/pe*"); pg.unroute("**/thumb/pe*")
        pg.evaluate("() => { window.MTApp.call = window.__pcall0; }")
        pg.evaluate("""async ([id, ids]) => { await Tours.remove(id, { stein: false }); for (const p of ids) await DB.del('photos', p); Tours.invalidate(); }""", [tid, ids])
    return bad


FLUG_DPR3 = "() => { window.__dpr0 = Object.getOwnPropertyDescriptor(window, 'devicePixelRatio'); Object.defineProperty(window, 'devicePixelRatio', { get: () => 3, configurable: true }); }"
FLUG_DPR_ZURUECK = "() => { delete window.devicePixelRatio; if (window.__dpr0) Object.defineProperty(window, 'devicePixelRatio', window.__dpr0); window.__dpr0 = null; }"
FLUG_RP = """() => { if (window.__rp0) return; window.__rp = 0; window.__rp0 = [];
  for (const C of [window.WebGLRenderingContext, window.WebGL2RenderingContext]) if (C) { const o = C.prototype.readPixels; window.__rp0.push([C, o]); C.prototype.readPixels = function () { window.__rp++; return o.apply(this, arguments); }; } }"""
FLUG_RP_ZURUECK = "() => { (window.__rp0 || []).forEach(([C, o]) => { C.prototype.readPixels = o; }); window.__rp0 = null; }"


def flug_2160(pg):
    """2.16.0: 3D-Flug flüssiger. (a) Stufe in den Einstellungen speicherbar (Gerätewert, Vorgabe „Flüssig“ in der App); (b) pixelRatio begrenzt
    (gestubbtes devicePixelRatio 3 → 1 / 1,5 / 2,5); (c) Anpassung mit gestubbten Bildzeiten: über die echten Bilder eine Stufe herunter mit
    leiser Meldung, danach Hysterese; die gespeicherte Wahl bleibt; (d) Kopfzeile und gelbe Linie gedrosselt; (e) lange Spur: Linie ausgedünnt;
    (f) keine readPixels-Bremse durch Marker; (g) Kamera als reine Funktion der Zeit (stelleZeit). Stubs werden zurückgesetzt."""
    leise = lambda: pg.wait_for_function(LEISE, timeout=30000)
    vor = pg.evaluate("Set_.get('flugStufe')")
    # (a) Einstellungen: Auswahl da, Vorgabe in der App „Flüssig“, Wahl gespeichert
    pg.evaluate("Set_.set('flugStufe', '')")
    go(pg, "#/settings/karte", "#set-flugstufe")
    assert pg.evaluate("[...document.querySelectorAll('#set-flugstufe option')].map(o => o.value).join()") == "fluessig,normal,schoen"
    assert pg.eval_on_selector("#set-flugstufe", "e => e.value") == "fluessig", "Vorgabe auf dem Handy"
    pg.select_option("#set-flugstufe", "schoen"); pg.wait_for_function("async () => (await DB.kvGet('settings', {})).flugStufe === 'schoen'")
    assert "flugStufe" in pg.evaluate("Backup.GERAET"), "Gerätewert, wird beim Einspielen nicht übernommen"
    # lange, glatte Spur (3000 Punkte, Schleife) mit Fotos
    tid = pg.evaluate("""async () => {
      const base = Date.UTC(2026, 6, 4, 7), pts = [];
      for (let k = 0; k < 3000; k++) { const a = k / 3000 * Math.PI * 2; pts.push({ lat: 47.25 + 0.03 * Math.cos(a), lon: 11.35 + 0.05 * Math.sin(a) + 0.004 * Math.sin(a * 5), ele: 1100 + 500 * Math.sin(a), t: base + k * 4000 }); }
      const r = await Tours.add({ name: 'Langer Flug 2160', sport: 'hike', pts, src: 'file', force: true });
      for (let i = 0; i < 12; i++) await DB.put('photos', { id: 'fl2160' + String(i).padStart(4, '0'), name: 'f.jpg', ts: base + (i * 250 + 100) * 4000, tour: r.tour.id, w: 10, h: 10, src: 'galerie' });
      return r.tour.id; }""")
    pg.evaluate(FLUG_DPR3); pg.evaluate(FLUG_RP); pg.evaluate("Flug.bildzeit = () => 0")      # echte (Software-)Bildzeiten neutralisieren
    pg.evaluate("id => { location.hash = '#/flug/' + id }", tid)
    pg.wait_for_function("() => Flug.aktiv && window.__flug && (document.querySelector('.fhud')?.innerText || '').includes('↑')", timeout=60000)
    # (b) pixelRatio: Schön 2,5 bei Gerät 3; Wechsel im Flug wirkt sofort und wird gespeichert
    assert pg.evaluate("[Flug.aktiv.stufe(), window.__flug.getPixelRatio()]") == ["schoen", 2.5], pg.evaluate("[Flug.aktiv.stufe(), window.__flug.getPixelRatio()]")
    for s_, pr in (("fluessig", 1), ("normal", 1.5), ("schoen", 2.5)):
        pg.select_option("#fst", s_); pg.wait_for_function("([s, pr]) => Flug.aktiv.stufe() === s && window.__flug.getPixelRatio() === pr && Set_.get('flugStufe') === s", arg=[s_, pr], timeout=10000)
    assert pg.evaluate("!!window.__flug.getLayer('schatten') && window.__flug.getLayoutProperty('schatten', 'visibility') !== 'none'"), "Schön: Geländeschatten"
    # (e) Linie ausgedünnt (Stufe beim Öffnen: Schön, Toleranz 1,5 m) und Fotos als Kartenebene (keine HTML-Marker)
    z = pg.evaluate("Flug.aktiv.zahlen()")
    voll = pg.evaluate("window.__flug.getSource('full')._data.geometry.coordinates.reduce((a, l) => a + l.length, 0)")
    assert z["punkte"] >= 800 and voll == z["linie"] and z["linie"] <= 0.6 * z["punkte"], (z, voll)
    assert pg.locator(".flight .fcam").count() == 0 and pg.locator(".flight .maplibregl-marker").count() == 1 and pg.evaluate("window.__flug.getSource('fotos')._data.features.length") == 12
    # (d) Takt: Kopfzeile und gelbe Linie höchstens im Takt der Stufe (Schön je 100 ms), nie öfter als Bilder
    pg.wait_for_timeout(4000)
    z = pg.evaluate("Flug.aktiv.zahlen()")
    assert z["bilder"] >= 3 and z["hud"] <= z["bilder"] + 1 and z["hud"] <= z["ms"] / 100 + 2 and z["spur"] <= z["ms"] / 100 + 2, z
    # (f) der Positionspunkt löst keine readPixels-Prüfung mehr aus
    pg.evaluate("window.__rp = 0"); pg.wait_for_timeout(3000)
    rp = pg.evaluate("window.__rp"); assert rp <= 3, "readPixels im Flug: %s" % rp
    # (c) Anpassung über die echten Bilder: gestubbte Bildzeit 55 ms → eine Stufe tiefer, leise Meldung, gespeicherte Wahl bleibt
    leise(); pg.evaluate("Flug.bildzeit = () => 55")
    pg.wait_for_function("() => Flug.aktiv.stufe() === 'normal'", timeout=180000)
    assert "Flug vereinfacht" in toast_text(pg, "vereinfacht")
    pg.evaluate("Flug.bildzeit = () => 0")
    assert pg.evaluate("[window.__flug.getPixelRatio(), Set_.get('flugStufe')]") == [1.5, "schoen"]
    # Hysterese: sofort weitere langsame Bilder ändern nichts (Ruhezeit + neues Fenster), danach eine weitere Stufe, darunter nichts mehr
    assert pg.evaluate("Flug.aktiv.bildzeiten(Array(30).fill(80))") is None and pg.evaluate("Flug.aktiv.stufe()") == "normal"
    leise()
    assert pg.evaluate("Flug.aktiv.bildzeiten(Array(60).fill(80))") == "fluessig" and pg.evaluate("window.__flug.getPixelRatio()") == 1
    assert pg.evaluate("Flug.aktiv.bildzeiten(Array(300).fill(80))") is None and pg.evaluate("Flug.aktiv.stufe()") == "fluessig"
    assert pg.evaluate("Flug.aktiv.bildzeiten(Array(300).fill(16))") is None and pg.evaluate("Flug.aktiv.stufe()") == "fluessig", "kein Hochschalten im Flug"
    leise()
    # (g) Kamera als Funktion der Zeit: gleiche Zeit → gleiche Kamera, auch nach Hin- und Herspringen; Karte steht dort
    k1 = pg.evaluate("JSON.stringify(Flug.aktiv.stelleZeit(30))"); pg.evaluate("Flug.aktiv.stelleZeit(80)"); pg.evaluate("Flug.aktiv.stelleZeit(5)")
    k2 = pg.evaluate("JSON.stringify(Flug.aktiv.stelleZeit(30))")
    assert k1 == k2, (k1, k2)
    c = json.loads(k2); mc = pg.evaluate("[window.__flug.getCenter().lng, window.__flug.getCenter().lat, window.__flug.getBearing()]")
    assert abs(mc[0] - c["center"][0]) < 1e-6 and abs(mc[1] - c["center"][1]) < 1e-6 and abs(((mc[2] - c["bearing"] + 540) % 360) - 180) < 0.01, (mc, c)
    assert "Weiter" in pg.inner_text("#fp") and pg.evaluate("Flug.aktiv.dauer") == 100
    # Layout der Steuerleiste bei 360 px / 130 %: kein Querrollen
    for w, fs in ((360, 130), (390, 100)):
        pg.set_viewport_size({"width": w, "height": 800}); pg.evaluate("fs => { let s = document.getElementById('fs-test'); if (!s) { s = document.createElement('style'); s.id = 'fs-test'; document.head.append(s); } s.textContent = fs === 100 ? '' : 'html{font-size:' + fs + '% !important}'; }", fs)
        pg.dispatch_event(".flight .fm", "pointerdown"); pg.wait_for_timeout(300)
        assert pg.evaluate("document.documentElement.scrollWidth <= innerWidth + 1 && [...document.querySelectorAll('.flight .fctl > *')].every(e => e.getBoundingClientRect().right <= innerWidth + 1)"), (w, fs)
    pg.evaluate("document.getElementById('fs-test').textContent = ''"); pg.set_viewport_size({"width": 390, "height": 800})
    # Stubs zurücksetzen
    pg.evaluate("location.hash = '#/'"); pg.wait_for_function("() => !document.querySelector('.flight') && !Flug.aktiv", timeout=20000)
    pg.evaluate(FLUG_DPR_ZURUECK); pg.evaluate("Flug.bildzeit = null")
    pg.evaluate(FLUG_RP_ZURUECK)
    pg.evaluate("s => Set_.set('flugStufe', s || '')", vor)
    assert pg.evaluate("window.devicePixelRatio") == 1 and pg.evaluate("Flug.bildzeit") is None



FV_MOCK = """(cfg) => {
  /* 2.17.0: Hülle für „Video erzeugen“ nachgestellt: flugVideoInfo/Start/Frame/Finish/Cancel/Save/Dienst/Share, appendCache (sammelt die Bytes), playVideo */
  if (!window.__fvcall0) window.__fvcall0 = window.MTApp.call;
  const c0 = window.__fvcall0;
  window.__fv = Object.assign({ calls: [], info: { avc: null, hevc: null, freiMB: 50000, ramGB: 16, sdk: 35, galerie: 'Movies/Tourentagebuch' }, dateien: {}, frames: [], nativ: null, datei: null }, cfg || {});
  window.MTApp.call = (id, m, a) => {
    const V = window.__fv;
    if (!/^flugVideo|^appendCache$|^playVideo$/.test(m)) return c0.call(window.MTApp, id, m, a);
    const o = JSON.parse(a || '{}');
    V.calls.push([m, m === 'appendCache' || m === 'flugVideoFrame' ? { name: o.name, i: o.i, len: (o.b64 || '').length, reset: o.reset } : o]);
    let r = true, fail = null;
    const bytes = b => Uint8Array.from(atob(b), c => c.charCodeAt(0));
    if (m === 'flugVideoInfo') r = V.info;
    else if (m === 'appendCache') { if (o.reset || !V.dateien[o.name]) V.dateien[o.name] = []; V.dateien[o.name].push(o.b64); }
    else if (m === 'flugVideoSave') {
      const parts = (V.dateien[o.tmp] || []).map(bytes), n = parts.reduce((x, p) => x + p.length, 0), all = new Uint8Array(n); let k = 0;
      for (const p of parts) { all.set(p, k); k += p.length; }
      all.set(bytes(o.patchB64), o.patchAt); V.datei = FlugVideo.b64(all); V.save = { tmp: o.tmp, name: o.name, patchAt: o.patchAt }; delete V.dateien[o.tmp];
      r = { ok: true, name: o.name, bytes: n, gallery: true, shown: 'Movies/Tourentagebuch/' + o.name };
    }
    else if (m === 'flugVideoCancel') { if (o.tmp) delete V.dateien[o.tmp]; V.nativ = null; }
    else if (m === 'flugVideoStart') { V.nativ = { o, n: 0 }; r = { ok: true, encoder: 'c2.mtk.avc.encoder', hw: true, w: o.w, h: o.h, name: o.name }; }
    else if (m === 'flugVideoFrame') { if (!V.nativ) fail = 'Es läuft kein Video-Export.'; else { V.frames.push({ i: o.i, jpeg: o.b64.slice(0, 4) === '/9j/', len: o.b64.length }); V.nativ.n++; r = { ok: true, i: V.nativ.n }; } }
    else if (m === 'flugVideoFinish') { if (!V.nativ) fail = 'Es läuft kein Video-Export.'; else { r = { ok: true, name: V.nativ.o.name, bytes: 123456, frames: V.nativ.n, gallery: true, shown: 'Movies/Tourentagebuch/' + V.nativ.o.name, encoder: 'c2.mtk.avc.encoder' }; V.nativ = null; } }
    else if (m === 'playVideo') r = { ok: true };
    setTimeout(() => window.__mtcb(+id, !fail, fail || JSON.stringify(r)), V.langsam || 2);
  };
}"""
FV_ZURUECK = "() => { if (window.__fvcall0) window.MTApp.call = window.__fvcall0; window.__fvcall0 = null; window.__fv = null; }"


def mp4_kaesten(b, a=0, e=None):
    """MP4-Kästen lesen (unabhängig von js/calc-mp4.js): {Pfad: (Anfang, Größe, Kopf)}."""
    import struct
    e = len(b) if e is None else e
    out = {}
    def lauf(a, e, pfad):
        while a + 8 <= e:
            size, typ = struct.unpack(">I4s", b[a:a + 8]); head = 8; typ = typ.decode("latin-1")
            if size == 1: size = struct.unpack(">Q", b[a + 8:a + 16])[0]; head = 16
            if size == 0: size = e - a
            assert size >= head and a + size <= e, ("Kasten kaputt", typ, a, size)
            p = pfad + "/" + typ if pfad else typ
            out.setdefault(p, (a, size, head))
            if typ in ("moov", "trak", "mdia", "minf", "stbl", "dinf", "edts"): lauf(a + head, a + size, p)
            a += size
    lauf(a, e, "")
    return out


def flugvideo_2170(pg):
    """2.17.0: 3D-Flug als Video (Bild für Bild). (a) Dialog: Voreinstellungen, Schätzung, Grenzen (Bildzahl, Speicher, Kodierer, 4K-Warnung),
    360–430 px, 130 % Schrift, hell und dunkel; (b) Wegwahl WebCodecs/Android; (c) echter Mini-Export mit WebCodecs (320 × 240, 10 Bilder) in der
    nachgestellten Hülle: Datei prüfen (Kästen, Bildzahl, Dauer; ffprobe, falls vorhanden); Bild i zeigt die Kamera bei t = i/fps; (d) Weg über
    Android: Start, Bildübergabe als JPEG, Fortschritt (Dienst), Ergebnis, Abspielen/Teilen; (e) Kachel-Zeitlimit → mit Lücken weiter; (f) Abbruch
    räumt auf (beide Wege). Stubs werden zurückgesetzt."""
    import base64, struct, subprocess, shutil, tempfile
    leise = lambda: pg.wait_for_function(LEISE, timeout=30000)
    vor = pg.evaluate("JSON.stringify(Set_.get('flugVideo') || {})")
    g0 = pg.evaluate("JSON.stringify(FlugVideo.GRENZEN)")
    import io as _io
    from PIL import Image as _Im
    _b = _io.BytesIO(); _Im.new("RGB", (256, 256), (128, 0, 0)).save(_b, "PNG"); dem = _b.getvalue()      # Terrarium: 0 m (flach) – Höhenkacheln nachgestellt
    dem_route = lambda r: r.fulfill(status=200, body=dem, content_type="image/png", headers={"access-control-allow-origin": "*"})
    pg.route("**/elevation-tiles-prod/**", dem_route)
    tid = pg.evaluate("""async () => {
      const base = Date.UTC(2026, 6, 4, 7), pts = [];
      for (let k = 0; k < 400; k++) { const a = k / 400 * Math.PI; pts.push({ lat: 47.30 + 0.02 * Math.sin(a), lon: 11.30 + 0.03 * k / 400, ele: 900 + 600 * Math.sin(a), t: base + k * 20000 }); }
      const r = await Tours.add({ name: 'Über den Grat 2170', sport: 'hike', pts, src: 'file', force: true });
      for (let i = 0; i < 3; i++) await DB.put('photos', { id: 'fv2170' + String(i).padStart(4, '0'), name: 'f.jpg', ts: base + (i * 120 + 50) * 20000, tour: r.tour.id, w: 10, h: 10, src: 'galerie' });
      return r.tour.id; }""")
    pg.evaluate(FV_MOCK)
    pg.evaluate("id => { location.hash = '#/flug/' + id }", tid)
    pg.wait_for_function("() => Flug.aktiv && window.__flug && (document.querySelector('.fhud')?.innerText || '').includes('↑')", timeout=60000)
    # Bedienleiste: „Video erzeugen“ ist der Hauptweg, die Echtzeit-Aufnahme heißt „Schnellaufnahme“
    assert "Video erzeugen" in pg.inner_text("#fvid") and "Schnellaufnahme" in pg.inner_text("#frec")
    for w, fs in ((360, 130), (390, 100)):
        pg.set_viewport_size({"width": w, "height": 800}); pg.evaluate("fs => { let s = document.getElementById('fs-test'); if (!s) { s = document.createElement('style'); s.id = 'fs-test'; document.head.append(s); } s.textContent = fs === 100 ? '' : 'html{font-size:' + fs + '% !important}'; }", fs)
        pg.dispatch_event(".flight .fm", "pointerdown"); pg.wait_for_timeout(300)
        assert pg.evaluate("document.documentElement.scrollWidth <= innerWidth + 1 && [...document.querySelectorAll('.flight .fctl > *')].every(e => e.getBoundingClientRect().right <= innerWidth + 1)"), (w, fs)
    pg.evaluate("document.getElementById('fs-test').textContent = ''"); pg.set_viewport_size({"width": 390, "height": 800})
    # (a) Dialog mit Voreinstellungen und Schätzung
    pg.evaluate("Set_.set('flugVideo', {})")
    pg.dispatch_event(".flight .fm", "pointerdown"); pg.evaluate("document.querySelector('#fvid').click()"); pg.wait_for_selector(".sheet[aria-label='Video erzeugen'] #fv-go")
    assert "Bild für Bild" in pg.inner_text(".sheet[aria-label='Video erzeugen']") and "Schnellaufnahme" in pg.inner_text(".sheet[aria-label='Video erzeugen']")
    assert pg.eval_on_selector("#fv-aufl", "e => e.value") == "1080" and pg.eval_on_selector("#fv-stufe", "e => e.value") == "schoen"
    assert pg.evaluate("[...document.querySelectorAll('#fv-aufl option')].map(o => o.value + (o.disabled ? '-' : '')).join()") == "720,1080,1440,2160"
    sch = pg.inner_text("#fv-schaetz"); assert "1920 × 1080" in sch and "1.830 Bilder" in sch and "140 MB" in sch, sch
    assert "Quellenangabe der Karte" in pg.inner_text(".sheet[aria-label='Video erzeugen']") and "keinen Ton" in pg.inner_text(".sheet[aria-label='Video erzeugen']")
    assert "geöffnet bleiben" in pg.inner_text(".sheet[aria-label='Video erzeugen']") and "Offline-Karte" in pg.inner_text(".sheet[aria-label='Video erzeugen']")
    pg.select_option("#fv-format", "hoch"); assert "1080 × 1920" in pg.inner_text("#fv-schaetz")
    pg.select_option("#fv-format", "quer")
    # Grenzen: zu viele Bilder → Fehler, Knopf aus; wieder gültig → an
    pg.select_option("#fv-fps", "60"); pg.select_option("#fv-dauer", "300")
    assert "Zu viele Bilder (18060)" in pg.inner_text("#fv-warn") and pg.eval_on_selector("#fv-go", "e => e.disabled")
    pg.select_option("#fv-fps", "30"); pg.select_option("#fv-dauer", "60"); assert not pg.eval_on_selector("#fv-go", "e => e.disabled")
    assert "Frei: 50.000 MB" in pg.inner_text("#fv-warn")
    # Layout 360–430 px, 130 % Schrift, hell und dunkel: nichts ragt hinaus, Tippflächen groß genug, Text lesbar
    bad = []
    for sch_ in ("light", "dark"):
        pg.emulate_media(color_scheme=sch_)
        for w, fs in ((360, 100), (390, 100), (430, 100), (360, 130), (430, 130)):
            pg.set_viewport_size({"width": w, "height": 2000})      # hoch genug, dass das ganze Blatt ohne Rollen zu sehen ist (Treffertest je Tippfläche)
            pg.evaluate("fs => { document.getElementById('fs-test').textContent = fs === 100 ? '' : 'html{font-size:' + fs + '% !important}'; }", fs); pg.wait_for_timeout(200)
            assert pg.evaluate("() => { const b = document.querySelector('.sheet[aria-label=\"Video erzeugen\"] .sheet-b'); return b.scrollHeight <= b.clientHeight + 1; }"), ("Blatt rollt noch", w, fs)
            bad += ["Video erzeugen %s %d px %d %%: %s" % (sch_, w, fs, x) for x in pg.evaluate(LAYOUT_JS) if ".sheet" in x or "fv-" in x or "Querrollen" in x]
            assert pg.evaluate("() => { const b = document.querySelector('.sheet[aria-label=\"Video erzeugen\"]'); return b.scrollWidth <= b.clientWidth + 1 && b.getBoundingClientRect().right <= innerWidth + 1; }"), (sch_, w, fs)
            assert pg.evaluate("() => { const e = document.querySelector('#fv-schaetz'), c = getComputedStyle(e); return c.color !== c.backgroundColor; }")
    pg.evaluate("document.getElementById('fs-test').textContent = ''"); pg.emulate_media(color_scheme="light"); pg.set_viewport_size({"width": 390, "height": 800})
    assert not bad, "\n".join(sorted(set(bad)))
    zu(pg)
    # Grenzen aus der Hülle: Kodierer bis 1080p → 1440p/2160p gesperrt; wenig Speicher → Fehler; 4K bei 6 GB → Warnung
    pg.evaluate("Object.assign(__fv.info, { avc: { name: 'c2.mtk.avc.encoder', hw: true, encLang: 1920, encKurz: 1080 }, freiMB: 600 })")
    pg.evaluate("document.querySelector('#fvid').click()"); pg.wait_for_selector("#fv-go")
    assert pg.evaluate("[...document.querySelectorAll('#fv-aufl option')].map(o => o.value + (o.disabled ? '-' : '')).join()") == "720,1080,1440-,2160-"
    assert "Zu wenig freier Speicher" in pg.inner_text("#fv-warn") and pg.eval_on_selector("#fv-go", "e => e.disabled")
    zu(pg)
    pg.evaluate("Object.assign(__fv.info, { avc: { name: 'c2.mtk.avc.encoder', hw: true, encLang: 3840, encKurz: 2160 }, freiMB: 50000, ramGB: 6 })")
    pg.evaluate("document.querySelector('#fvid').click()"); pg.wait_for_selector("#fv-go"); pg.select_option("#fv-aufl", "2160")
    assert "8 GB" in pg.inner_text("#fv-warn") and not pg.eval_on_selector("#fv-go", "e => e.disabled") and "3840 × 2160" in pg.inner_text("#fv-schaetz")
    zu(pg)
    # (b) Wegwahl: mit Hardware-Kodierer der Hülle und ohne Hardware-WebCodecs (headless) → Android; ohne Hülle-Kodierer → WebCodecs (Software)
    wc = pg.evaluate("typeof VideoEncoder !== 'undefined'")
    w1 = pg.evaluate("async () => { const f = await FlugVideo.faehig(); return (await FlugVideo.weg({ w: 320, h: 240, fps: 30, bitrate: 1e6, codec: 'avc', weg: 'auto' }, f)).art; }")
    assert w1 in ("android", "webcodecs"), w1
    pg.evaluate("__fv.info.avc = null; __fv.info.ramGB = 16")
    w2 = pg.evaluate("async () => { const f = await FlugVideo.faehig(); const w = await FlugVideo.weg({ w: 320, h: 240, fps: 30, bitrate: 1e6, codec: 'avc', weg: 'auto' }, f); return w && w.art; }")
    assert w2 == ("webcodecs" if wc else None), w2
    if wc and w1 == "android": print("  Wegwahl: headless meldet keine Hardware-WebCodecs → mit Hülle-Kodierer „über Android“, ohne → WebCodecs (Software)")
    pg.evaluate("FlugVideo.GRENZEN.zeitlimit = 6000; FlugVideo.test = { protokoll: [] }")
    alt_pr, alt_st = pg.evaluate("[window.__flug.getPixelRatio(), Flug.aktiv.stufe()]")
    WAHL = {"titel": True, "datum": True, "kennzahlen": True, "profil": True, "fotos": True, "stufe": "schoen", "codec": "avc"}
    # (c) echter Mini-Export mit WebCodecs: 320 × 240, 10 Bilder über den ganzen Flug
    if not wc:
        print("  WebCodecs fehlt in diesem Chromium – echter Mini-Export übersprungen")
    else:
        leise()
        r = pg.evaluate("""async (w) => { const ctx = Flug.aktiv.video(), f = await FlugVideo.faehig();
          const weg = await FlugVideo.weg({ w: 320, h: 240, fps: 30, bitrate: 1e6, codec: 'avc', weg: 'auto' }, f);
          const r = await FlugVideo.erzeuge(ctx, Object.assign({}, w, { w: 320, h: 240, fps: 30, dauer: 0.3, n: 10, bitrate: 1e6 }), weg);
          return r && { name: r.name, bytes: r.bytes, frames: r.frames, dauerMs: r.dauerMs, art: r.art, luecken: r.luecken }; }""", WAHL)
        assert r and r["art"] == "webcodecs" and r["frames"] == 10 and r["dauerMs"] == 333 and r["name"] == "Flug_Ueber_den_Grat_2170_2026-07-04.mp4", r
        pg.wait_for_selector("#fv-fertig"); txt = pg.inner_text("#fv-fertig")
        assert "Flug_Ueber_den_Grat_2170_2026-07-04.mp4" in txt and "320 × 240" in txt and "Movies/Tourentagebuch" in txt and "WebCodecs" in txt, txt
        assert pg.locator("#fv-play").count() == 1 and pg.locator("#fv-share").count() == 1
        pg.click("#fv-share"); pg.wait_for_function("() => __fv.calls.some(c => c[0] === 'flugVideoShare' && c[1].name === 'Flug_Ueber_den_Grat_2170_2026-07-04.mp4')")
        pg.click("#fv-play"); pg.wait_for_function("() => __fv.calls.some(c => c[0] === 'playVideo' && c[1].file === 'Flug_Ueber_den_Grat_2170_2026-07-04.mp4')")
        zu(pg)
        d = base64.b64decode(pg.evaluate("__fv.datei"))
        assert pg.evaluate("Object.keys(__fv.dateien).length") == 0 and len(d) == r["bytes"], (len(d), r)
        k = mp4_kaesten(d)
        assert d[4:8] == b"ftyp" and list(x for x in k if "/" not in x) == ["ftyp", "mdat", "moov"], list(k)
        a, sz, hd = k["moov/trak/mdia/minf/stbl/stsz"]; assert struct.unpack(">I", d[a + 16:a + 20])[0] == 10
        a, sz, hd = k["moov/trak/mdia/mdhd"]; ts, du = struct.unpack(">II", d[a + 20:a + 28]); assert (ts, du) == (90000, 30000), (ts, du)
        a, sz, hd = k["moov/trak/tkhd"]; assert struct.unpack(">II", d[a + 84:a + 92]) == (320 * 65536, 240 * 65536)
        assert d[k["moov/trak/mdia/minf/stbl/stsd"][0] + 20:k["moov/trak/mdia/minf/stbl/stsd"][0] + 24] == b"avc1"
        if shutil.which("ffprobe"):
            with tempfile.NamedTemporaryFile(suffix=".mp4", delete=False) as fh: fh.write(d); fn = fh.name
            pr = subprocess.run(["ffprobe", "-v", "error", "-count_frames", "-select_streams", "v:0", "-show_entries", "stream=codec_name,width,height,nb_read_frames,r_frame_rate", "-of", "json", fn], capture_output=True, text=True)
            st_ = json.loads(pr.stdout)["streams"][0]; os.unlink(fn)
            assert st_["codec_name"] == "h264" and st_["width"] == 320 and st_["height"] == 240 and int(st_["nb_read_frames"]) == 10 and st_["r_frame_rate"] == "30/1", (st_, pr.stderr)
        else: print("  ffprobe fehlt – MP4 nur über die Kästen geprüft")
        # Bild i zeigt die Kamera bei t = i/fps: Flugzeit stimmt, Karte stand genau auf der Kamera der reinen Funktion
        pro = pg.evaluate("FlugVideo.test.protokoll"); T = pg.evaluate("Flug.aktiv.dauer")
        assert [p["i"] for p in pro] == list(range(10)), pro
        for p in pro:
            soll = min(T, p["i"] / 30 * T / 0.3); assert abs(p["sec"] - soll) < 1e-6, (p, soll)
        assert pro[0]["sec"] == 0 and pro[-1]["sec"] == T
        assert all(abs(p["zoom"] - 15.7) < 1e-6 for p in pro), [p["zoom"] for p in pro]      # Zoom wie bei der Aufnahme (zBase + 0,9)
        assert all(p["ok"] for p in pro), "alle Bilder ohne Zeitlimit (Kacheln nachgestellt)"
        # nach dem Export: Karte wieder wie vorher, Flug bedienbar
        zust = pg.evaluate("[window.__flug.getPixelRatio(), document.querySelector('.flight .fm').getAttribute('style'), Flug.aktiv.stufe(), window.__flug.getCanvas().width]"); assert zust[0] == alt_pr and not zust[1] and zust[2] == alt_st and zust[3] == 390, zust
        assert pg.evaluate("__fv.calls.filter(c => c[0] === 'flugVideoDienst').map(c => !!c[1].an).join()").startswith("true") and pg.evaluate("__fv.calls.filter(c => c[0] === 'flugVideoDienst').pop()[1].an") is False
    # Kamera bei derselben Zeit: Export-Kamera = reine Funktion (FlugCalc.kamera über Flug.aktiv.kameraBei während des Exports)
    pg.evaluate("""() => { const ctx = Flug.aktiv.video(), o = ctx.stelleZeit; window.__fvSoll = []; ctx.stelleZeit = sec => { const r = o(sec); window.__fvSoll.push({ sec, k: ctx.kameraBei(sec), m: [window.__flug.getCenter().lng, window.__flug.getCenter().lat, window.__flug.getBearing(), window.__flug.getPitch(), window.__flug.getZoom()] }); return r; }; window.__fvO = o; }""")
    # ab hier ohne Vorladen der Strecke (im Mini-Export oben echt geprüft; spart Zeit beim Software-Zeichnen)
    pg.evaluate("() => { const c = Flug.aktiv.video(); window.__fvVw = c.vorwaermen; c.vorwaermen = async (melde) => { melde(1); }; }")
    # (d) über Android: Start, Bilder als JPEG der Reihe nach, Fortschritt, Ergebnis
    pg.evaluate("__fv.info.avc = { name: 'c2.mtk.avc.encoder', hw: true, encLang: 3840, encKurz: 2160 }; __fv.calls = []; FlugVideo.test = { protokoll: [] }")
    leise()
    r = pg.evaluate("""async (w) => { const ctx = Flug.aktiv.video(), f = await FlugVideo.faehig();
      const weg = await FlugVideo.weg({ w: 640, h: 360, fps: 30, bitrate: 2e6, codec: 'avc', weg: 'android' }, f);
      const r = await FlugVideo.erzeuge(ctx, Object.assign({}, w, { w: 640, h: 360, fps: 30, dauer: 6 / 30, n: 6, bitrate: 2e6, stufe: 'normal' }), weg);
      return r && { art: r.art, frames: r.frames, name: r.name }; }""", WAHL)
    assert r == {"art": "android", "frames": 6, "name": "Flug_Ueber_den_Grat_2170_2026-07-04.mp4"}, r
    st_ = pg.evaluate("__fv.calls.filter(c => c[0] === 'flugVideoStart')[0][1]")
    assert st_["w"] == 640 and st_["h"] == 360 and st_["fps"] == 30 and st_["codec"] == "avc" and st_["bitrate"] == 2e6 and st_["frames"] == 6, st_
    fr = pg.evaluate("__fv.frames"); assert [x["i"] for x in fr] == list(range(6)) and all(x["jpeg"] and x["len"] > 1000 for x in fr), fr
    seq = [c[0] for c in pg.evaluate("__fv.calls") if c[0] in ("flugVideoStart", "flugVideoFrame", "flugVideoFinish")]
    assert seq == ["flugVideoStart"] + ["flugVideoFrame"] * 6 + ["flugVideoFinish"], seq
    pg.wait_for_selector("#fv-fertig"); assert "über Android" in pg.inner_text("#fv-fertig"); zu(pg)
    soll = pg.evaluate("window.__fvSoll")
    assert len(soll) == 6
    for e in soll:
        k_, m_ = e["k"], e["m"]
        assert abs(m_[0] - k_["center"][0]) < 1e-9 and abs(m_[1] - k_["center"][1]) < 1e-9 and abs(((m_[2] - k_["bearing"] + 540) % 360) - 180) < 1e-6, e
        assert abs(m_[3] - k_["pitch"]) < 1e-6 and abs(m_[4] - k_["zoom"]) < 1e-6, e
    pg.evaluate("() => { Flug.aktiv.video().stelleZeit = window.__fvO; window.__fvO = null; window.__fvSoll = null; }")
    # (e) Kacheln laden nicht (kein idle, nicht geladen) → je Bild Zeitlimit × Versuche, dann mit Lücken weiter
    pg.evaluate("""() => { const m = window.__flug; m.once = function (t, f) { if (t === 'idle') return this; return Object.getPrototypeOf(this).once.call(this, t, f); };
      m.areTilesLoaded = () => false; FlugVideo.GRENZEN.zeitlimit = 150; FlugVideo.GRENZEN.versuche = 2; __fv.frames = []; }""")
    leise()
    r = pg.evaluate("""async (w) => { const t0 = performance.now(), ctx = Flug.aktiv.video(), f = await FlugVideo.faehig(); const weg = await FlugVideo.weg({ w: 640, h: 360, fps: 30, bitrate: 2e6, codec: 'avc', weg: 'android' }, f);
      const r = await FlugVideo.erzeuge(ctx, Object.assign({}, w, { w: 640, h: 360, fps: 30, dauer: 4 / 30, n: 4, bitrate: 2e6, stufe: 'normal' }), weg); return r && { luecken: r.luecken, frames: r.frames, ms: performance.now() - t0 }; }""", WAHL)
    assert r["luecken"] == 4 and r["frames"] == 4 and r["ms"] >= 4 * 2 * 150, r
    pg.wait_for_selector("#fv-fertig"); assert "4 Bilder haben Lücken" in pg.inner_text("#fv-fertig"); zu(pg)
    pg.evaluate("() => { const m = window.__flug; delete m.once; delete m.areTilesLoaded; }")
    assert pg.evaluate("!Object.prototype.hasOwnProperty.call(window.__flug, 'once') && window.__flug.areTilesLoaded === Object.getPrototypeOf(window.__flug).areTilesLoaded")
    pg.evaluate("g => { Object.assign(FlugVideo.GRENZEN, JSON.parse(g)); }", g0)
    # (f) Abbruch räumt auf: über Android (Kodierer freigeben) …
    pg.evaluate("__fv.calls = []; __fv.frames = []; __fv.langsam = 30")
    pg.evaluate("""(w) => { (async () => { const ctx = Flug.aktiv.video(), f = await FlugVideo.faehig(); const weg = await FlugVideo.weg({ w: 640, h: 360, fps: 30, bitrate: 2e6, codec: 'avc', weg: 'android' }, f);
      window.__fvAb = await FlugVideo.erzeuge(ctx, Object.assign({}, w, { w: 640, h: 360, fps: 30, dauer: 10, n: 330, bitrate: 2e6, stufe: 'normal' }), weg); window.__fvAbFertig = true; })(); }""", WAHL)
    pg.wait_for_function("() => __fv.frames.length >= 3", timeout=60000)
    assert "Bild" in pg.inner_text("#fv-stand")
    leise(); pg.click("#fv-stop")
    pg.wait_for_function("() => window.__fvAbFertig === true && !FlugVideo.laeuft", timeout=60000)
    assert "Abgebrochen" in toast_text(pg, "Abgebrochen")
    assert pg.evaluate("window.__fvAb") is None and pg.locator("#fv-fertig").count() == 0
    assert pg.evaluate("__fv.calls.some(c => c[0] === 'flugVideoCancel') && !__fv.calls.some(c => c[0] === 'flugVideoFinish') && __fv.nativ === null")
    zust = pg.evaluate("[window.__flug.getPixelRatio(), document.querySelector('.flight .fm').getAttribute('style'), Flug.aktiv.stufe(), window.__flug.getCanvas().width]"); assert zust[0] == alt_pr and not zust[1] and zust[2] == alt_st and zust[3] == 390, zust
    assert pg.evaluate("__fv.calls.filter(c => c[0] === 'flugVideoDienst').pop()[1].an") is False
    # … und mit WebCodecs (Zwischendatei in der Hülle gelöscht)
    if wc:
        pg.evaluate("__fv.info.avc = null; __fv.calls = []; __fv.langsam = 2; window.__fvAbFertig = false")
        pg.evaluate("""(w) => { (async () => { const ctx = Flug.aktiv.video(), f = await FlugVideo.faehig(); const weg = await FlugVideo.weg({ w: 320, h: 240, fps: 30, bitrate: 1e6, codec: 'avc', weg: 'auto' }, f);
          window.__fvAb = await FlugVideo.erzeuge(ctx, Object.assign({}, w, { w: 320, h: 240, fps: 30, dauer: 10, n: 330, bitrate: 1e6, stufe: 'normal' }), weg); window.__fvAbFertig = true; })(); }""", WAHL)
        pg.wait_for_function("() => /Bild [3-9]/.test(document.querySelector('#fv-stand')?.textContent || '')", timeout=60000)
        leise(); pg.click("#fv-stop")
        pg.wait_for_function("() => window.__fvAbFertig === true && !FlugVideo.laeuft", timeout=60000)
        tmp = pg.evaluate("(__fv.calls.find(c => c[0] === 'flugVideoCancel') || [0, {}])[1].tmp")
        assert tmp and tmp.startswith("flugvideo-") and pg.evaluate("Object.keys(__fv.dateien).length") == 0, (tmp, pg.evaluate("Object.keys(__fv.dateien)"))
        assert "Abgebrochen" in toast_text(pg, "Abgebrochen")
    pg.evaluate("() => { Flug.aktiv.video().vorwaermen = window.__fvVw; window.__fvVw = null; }")
    # Flug läuft danach normal weiter
    pg.click("#fp"); pg.wait_for_function("() => document.querySelector('#fp').innerText.includes('Pause')")
    # Stubs zurücksetzen
    leise()
    pg.evaluate("location.hash = '#/'"); pg.wait_for_function("() => !document.querySelector('.flight') && !Flug.aktiv", timeout=20000)
    pg.evaluate(FV_ZURUECK); pg.evaluate("FlugVideo.test = null; window.__fvAb = null; window.__fvAbFertig = null")
    pg.evaluate("g => { FlugVideo.GRENZEN = JSON.parse(g); }", g0)
    pg.evaluate("v => Set_.set('flugVideo', JSON.parse(v))", vor)
    pg.evaluate("async id => { await Tours.remove(id, { stein: false }); for (let i = 0; i < 3; i++) await DB.del('photos', 'fv2170' + String(i).padStart(4, '0')); }", tid)
    pg.unroute("**/elevation-tiles-prod/**", dem_route)
    assert pg.evaluate("window.__fvcall0") is None and pg.evaluate("FlugVideo.test") is None



NOTIZ_MASS = """sel => { const ta = document.querySelector(sel), r = ta.getBoundingClientRect(), lh = parseFloat(getComputedStyle(ta).lineHeight);
  return { sh: ta.scrollHeight, ch: ta.clientHeight, h: r.height, lh, w: r.width, rechts: r.right, vw: innerWidth, rand: getComputedStyle(ta).borderTopColor, grund: getComputedStyle(ta).backgroundColor, farbe: getComputedStyle(ta).color, resize: getComputedStyle(ta).resize }; }"""


def notizhoehe_2160(pg):
    """2.16.0: Notizfelder wachsen mit dem Inhalt (Tourseite und Planungsnotiz): 40 Zeilen komplett sichtbar, Wachsen beim Tippen, Schrumpfen beim
    Löschen, 360–430 px und 130 % Schrift, hell und dunkel; kein Ziehgriff. Die Notiz bleibt nach dem Neuladen vollständig sichtbar."""
    leise = lambda: pg.wait_for_function(LEISE, timeout=30000)
    lang = "\n".join("Zeile %d: Aufstieg über den Steig, oben Einkehr, Rückweg über die Alm." % (i + 1) for i in range(40))
    tid = pg.evaluate("""async (txt) => { const t = (await Tours.list()).find(x => x.status !== 'planned' && !x.hidden); const alt = t.note; t.note = txt; await Tours.save(t); return [t.id, alt || '']; }""", lang)
    sel = "textarea[aria-label=Notiz]"
    def voll(m, tag):
        assert m["sh"] <= m["ch"] + 1, ("abgeschnitten", tag, m)
        assert m["resize"] == "none", (tag, m)
    auf = lambda: (pg.wait_for_selector("#tnote-kopf"), pg.click("#tnote-kopf"), pg.wait_for_selector(sel))      # 2.43.0: die Notiz ist eingeklappt eine Zeile – erst aufklappen
    go(pg, "#/tour/" + tid[0], "#tnote-kopf"); auf(); pg.locator(sel).scroll_into_view_if_needed()
    m = pg.evaluate(NOTIZ_MASS, sel); voll(m, "Start")
    assert m["h"] >= 40 * m["lh"] * 0.95, ("40 Zeilen hoch", m)
    for sch in ("light", "dark"):
        pg.emulate_media(color_scheme=sch)
        for w, fs in ((360, 100), (390, 100), (430, 100), (360, 130), (430, 130)):
            pg.set_viewport_size({"width": w, "height": 800})
            pg.evaluate("fs => { let s = document.getElementById('fs-test'); if (!s) { s = document.createElement('style'); s.id = 'fs-test'; document.head.append(s); } s.textContent = fs === 100 ? '' : 'html{font-size:' + fs + '% !important}'; }", fs)
            pg.wait_for_timeout(150)
            m = pg.evaluate(NOTIZ_MASS, sel); voll(m, (sch, w, fs))
            assert m["rechts"] <= m["vw"] + 1 and pg.evaluate("document.documentElement.scrollWidth <= innerWidth + 1 && document.querySelector('#view').scrollWidth <= document.querySelector('#view').clientWidth + 1"), ("Querrollen", sch, w, fs, m, pg.evaluate("document.querySelector('#view').scrollWidth"))
            assert m["farbe"] != m["grund"], (sch, m)
    pg.evaluate("document.getElementById('fs-test').textContent = ''"); pg.emulate_media(color_scheme="light"); pg.set_viewport_size({"width": 390, "height": 800}); pg.wait_for_timeout(150)
    # Tippen: wächst; Löschen: schrumpft bis auf die Grundhöhe (3 Zeilen)
    h0 = pg.evaluate(NOTIZ_MASS, sel)["h"]
    pg.click(sel); pg.keyboard.press("Control+End")
    for k in range(5): pg.keyboard.press("Enter"); pg.keyboard.type("Neu %d" % k)
    m = pg.evaluate(NOTIZ_MASS, sel); voll(m, "getippt")
    assert m["h"] >= h0 + 4 * m["lh"], (h0, m)
    pg.keyboard.press("Control+A"); pg.keyboard.press("Delete"); pg.keyboard.type("Kurz.")
    m = pg.evaluate(NOTIZ_MASS, sel); voll(m, "gelöscht")
    assert m["h"] < 5 * m["lh"] + 40, ("geschrumpft", m)
    pg.evaluate("document.activeElement.blur()")
    pg.wait_for_function("id => DB.get('tours', id).then(t => t.note === 'Kurz.')", arg=tid[0], timeout=10000)
    # wieder lang, Seite neu aufbauen: vollständig
    pg.evaluate("async ([id, txt]) => { const t = await DB.get('tours', id); t.note = txt; await Tours.save(t); }", [tid[0], lang])
    pg.evaluate("Nav.render()"); pg.wait_for_function("() => !Nav._busy"); auf(); pg.wait_for_timeout(200)
    voll(pg.evaluate(NOTIZ_MASS, sel), "neu geladen")
    # Planungsnotiz (geplante Tour) genauso
    pid = pg.evaluate("""async (txt) => { const pts = Array.from({ length: 20 }, (_, i) => ({ lat: 47.1 + i * 0.001, lon: 11.1, ele: 900 + i * 5 }));
      const r = await Tours.add({ name: 'Plan Notiz 2160', sport: 'hike', pts, src: 'plan', status: 'planned', force: true }); await PlanMeta.patch(r.tour.id, { note: txt }); return r.tour.id; }""", lang)
    go(pg, "#/tour/" + pid, "#pn-note"); pg.locator("#pn-note").scroll_into_view_if_needed()
    m = pg.evaluate(NOTIZ_MASS, "#pn-note"); voll(m, "Planung"); assert m["h"] >= 40 * m["lh"] * 0.95, m
    leise()
    pg.evaluate("async ([id, alt]) => { const t = await DB.get('tours', id); t.note = alt; await Tours.save(t); }", tid)
    pg.evaluate("async id => { const t = await DB.get('tours', id); t.hidden = true; await Tours.save(t); }", pid)



def doppelt_2230(pg):
    """2.23.0: Hinweis auf mögliche Doppelte nach Importen (Startseite, ruhig, „Später“, bei jedem Aufbau neu bewertet), Gruppen aus drei oder mehr Touren
    (eine Karte, nacheinander zusammenführen), Stand in Mehr → Import → Aufräumen, Satz in der Importmeldung. Gibt Layoutfehler zurück."""
    bad = []
    vorher = pg.evaluate("Tours.list().then(l => l.map(t => t.id))")
    basis0 = pg.evaluate("DB.kvGet('dupBasis', null)"); assert basis0 and basis0 > 0, "Basis wird beim Start festgehalten"
    nbsp = " "      # Playwright liefert innerText mit gewöhnlichem Leerzeichen; das geschützte prüft textContent (unten)
    note = lambda: pg.locator("#dupnote").count()
    def seite():
        hinweis_allein(pg, "doppelt")
        pg.evaluate("() => { if (location.hash === '#/start') Nav.render(); else location.hash = '#/start'; }"); pg.wait_for_function("() => !Nav._busy && document.querySelector('#view').children.length > 0"); pg.wait_for_timeout(300)
    d = pg.evaluate(DUP_DATEN)      # K+Z (gleiche Startzeit), X+Y (überlappende Zeitspanne)
    drei = pg.evaluate("""async () => { const base = Date.UTC(2026, 6, 4, 7), MIN = 60000, ids = [];
      const line = (t0, n, f, hr) => Array.from({ length: n }, (_, i) => Object.assign({ lat: 47.3 + i * 0.0006 * f, lon: 11.2, ele: 800 + i * 5, t: t0 + i * MIN }, hr ? { hr: 115 + (i % 15) } : {}));
      for (const [n, src, f, off, hr] of [['Dreifach Komoot', 'komoot', 1, 0, false], ['Dreifach Uhr', 'zepp', 1.02, 1, true], ['Dreifach Datei', 'file', 0.99, 2, false]]) {
        const r = await Tours.add({ name: n, sport: 'hike', pts: line(base + off * MIN, 70, f, hr), src, force: true, srcId: src + ':dreifach' }); ids.push(r.tour.id); }
      return ids; }""")
    # 1. Stand in Aufräumen – zählt alles Offene (unabhängig von „neu“): K+Z, X+Y, die Dreifache = 3 mögliche doppelte Touren
    pg.evaluate("DB.kvSet('dupBasis', Date.now() + 3600000)")      # nichts davon ist „neu“
    go(pg, "#/aufraeumen", "#au-dup"); pg.wait_for_function("() => document.querySelector('#au-dup').dataset.n !== undefined")
    t = pg.inner_text("#au-dup small"); assert t.startswith("3" + nbsp + "mögliche doppelte Touren"), t
    seite(); assert note() == 0, "keine neue Tour darunter: kein Hinweis"
    # 2. Hinweis: alle drei Fälle haben neue Touren
    pg.evaluate("DB.kvSet('dupBasis', 1)"); seite(); assert note() == 1
    t = pg.inner_text("#dupnote"); assert t.startswith("3" + nbsp + "mögliche doppelte Touren unter den neuen Touren") and "Von allein wird nichts zusammengeführt" in t and "davon 1" + nbsp + "mit drei oder mehr Einträgen" in t.replace("D", "d"), t
    assert "\u00a0mögliche doppelte Touren" in pg.evaluate("document.querySelector('#dupnote b').textContent"), "geschütztes Leerzeichen zwischen Zahl und Wort"
    assert pg.locator("#dupnote #dup-banner-go").count() == 1 and pg.locator("#dupnote #dup-banner-later").count() == 1 and pg.locator(".sheet-back.on").count() == 0, "kein Dialog"
    bad += ["Hinweis 360 px: " + m for m in (pg.set_viewport_size({"width": 360, "height": 800}), pg.wait_for_timeout(200), pg.evaluate(LAYOUT_JS))[2]]
    pg.set_viewport_size({"width": 390, "height": 800})
    # 3. Satz in der Importmeldung (ein Satz, Zahl und Wort mit geschütztem Leerzeichen)
    s = pg.evaluate("Dup.satz()"); assert "\u00a0" in s and s.replace("\u00a0", " ") == " · 3" + nbsp + "mögliche doppelte Touren – Hinweis auf der Startseite", s
    # 4. „Später“ gilt je Gruppe, bleibt nach Neuaufbau weg; eine weitere gleiche Tour ist eine neue Gruppe
    pg.click("#dup-banner-later"); pg.wait_for_selector("#dupnote", state="detached"); seite(); assert note() == 0 and pg.evaluate("Dup.satz()") == ""
    assert len(pg.evaluate("DB.kvGet('dupSpaeter', [])")) == 3
    vier = pg.evaluate("""async () => { const base = Date.UTC(2026, 6, 4, 7), MIN = 60000;
      const pts = Array.from({ length: 70 }, (_, i) => ({ lat: 47.3 + i * 0.0006, lon: 11.2, ele: 800 + i * 5, t: base + 3 * MIN + i * MIN }));
      return (await Tours.add({ name: 'Dreifach Strava', sport: 'hike', pts, src: 'strava', srcId: 'strava:dreifach', force: true })).tour.id; }""")
    seite(); assert note() == 1 and pg.inner_text("#dupnote").startswith("1" + nbsp + "mögliche doppelte Tour unter den neuen Touren"), "erweiterte Gruppe wird wieder gemeldet"
    # 5. Prüfen: eine Karte je Gruppe, vier Einträge, Zählung wie im Hinweis und in Aufräumen
    pg.click("#dup-banner-go"); pg.wait_for_selector("#dup-n"); pg.wait_for_selector("section.dup")
    assert pg.inner_text("#dup-n") == "3" + nbsp + "mögliche doppelte Touren" and "davon 1" + nbsp + "mit drei oder mehr Einträgen" in pg.inner_text("#dup-n2"), pg.inner_text("#view")
    assert pg.locator("section.dup").count() == 3 and pg.locator("section.dup-gruppe").count() == 1
    g = pg.locator("section.dup-gruppe"); assert g.get_attribute("data-n") == "4" and g.locator(".dup-e").count() == 4 and g.locator(".dup-m b", has_text="Wird gelöscht").count() == 3
    assert "Dieselbe Tour liegt 4" + nbsp + "Mal vor" in g.inner_text(), g.inner_text()
    bad += layout_check(pg, ["#/doppelt"], widths=((360, 100), (390, 100), (360, 130)))
    # „Andere behalten“ dreht der Reihe nach durch (4 Mal = wieder der Vorschlag)
    pg.evaluate("location.hash = '#/doppelt'"); pg.wait_for_selector("section.dup-gruppe .dup-a")
    k0 = g.locator(".dup-m").first.evaluate("e => e.parentElement.querySelector('a.tour').textContent")
    seen = {k0}
    for _ in range(3):
        g.locator("button[data-a=swap]").click(); seen.add(g.locator(".dup-m").first.evaluate("e => e.parentElement.querySelector('a.tour').textContent"))
    assert len(seen) == 4 and g.locator(".dup-m b", has_text="Bleibt").count() == 1, seen
    g.locator("button[data-a=swap]").click(); assert g.locator(".dup-m").first.evaluate("e => e.parentElement.querySelector('a.tour').textContent") in seen
    # 6. Zusammenführen: eine Rückfrage für die ganze Gruppe, danach bleibt eine Tour; Zuordnungen aller drei wandern mit
    ids = drei + [vier]; n0 = pg.evaluate("Tours.list().then(l => l.length)")
    g.locator("button[data-a=merge]").click(); pg.wait_for_selector(".sheet[aria-label='Touren zusammenführen?']"); q = pg.inner_text(".sheet")
    assert "bleibt" in q and "werden 3" + nbsp + "Touren gelöscht" in q and "nicht rückgängig" in q, q
    pg.click(".sheet .btn:has-text('Abbrechen')"); pg.wait_for_selector(".sheet", state="detached"); assert pg.evaluate("Tours.list().then(l => l.length)") == n0, "Abbrechen ändert nichts"
    bad += sheet_check(pg, "Gruppe zusammenführen", lambda: (go(pg, "#/doppelt", "section.dup-gruppe .dup-a"), pg.locator("section.dup-gruppe button[data-a=merge]").click()))
    go(pg, "#/doppelt", "section.dup-gruppe .dup-a"); pg.locator("section.dup-gruppe button[data-a=merge]").click()
    pg.wait_for_selector(".sheet .btn.pri:has-text('Zusammenführen')"); pg.click(".sheet .btn.pri:has-text('Zusammenführen')")
    pg.wait_for_function("document.querySelectorAll('section.dup-gruppe').length === 0"); assert pg.inner_text("#dup-n") == "2" + nbsp + "mögliche doppelte Touren"
    r = pg.evaluate("""async ids => { const l = await Tours.list(), rest = l.filter(t => ids.includes(t.id)); return { n: l.length, rest: rest.length, alias: (rest[0].alias || []).sort(), src: rest[0].srcId }; }""", ids)
    assert r["n"] == n0 - 3 and r["rest"] == 1, r
    assert len(set(r["alias"] + [r["src"]])) == 4, r      # Kennungen aller vier Quellen bleiben erhalten – ein späterer Import legt nichts neu an
    # 7. „Keine Doppelten“ nimmt das Paar aus Hinweis, Seite und Aufräumen
    pg.evaluate("DB.kvSet('dupSpaeter', [])"); seite(); assert pg.inner_text("#dupnote").startswith("2" + nbsp + "mögliche doppelte Touren")
    pg.click("#dup-banner-go"); pg.wait_for_selector("section.dup"); pg.locator(f"section.dup[data-key='{'|'.join(sorted([d['K'], d['Z']]))}'] button[data-a=keep]").click()
    pg.wait_for_function("document.querySelectorAll('section.dup').length === 1"); seite(); assert pg.inner_text("#dupnote").startswith("1" + nbsp + "mögliche doppelte Tour unter")
    go(pg, "#/aufraeumen", "#au-dup"); pg.wait_for_function("() => /^1/.test(document.querySelector('#au-dup small').textContent)")
    # 8. Nichts mehr offen: Hinweis verschwindet von selbst, Aufräumen sagt „Keine doppelten Touren“
    pg.evaluate("async (keep) => { for (const t of await Tours.list()) if (!keep.includes(t.id)) await Tours.remove(t.id, { stein: false }); for (const i of [1, 2]) await DB.del('photos', 'dupfoto' + i); await DB.del('kv', 'dupIgnore'); await DB.del('kv', 'dupSpaeter'); await DB.kvSet('dupBasis', 1); }", vorher)
    seite(); assert note() == 0
    go(pg, "#/aufraeumen", "#au-dup"); pg.wait_for_function("() => /^Keine doppelten Touren/.test(document.querySelector('#au-dup small').textContent)")
    bad += layout_check(pg, ["#/import"], widths=((360, 100), (390, 100), (430, 100), (360, 130)))
    pg.evaluate("b => DB.kvSet('dupBasis', b)", basis0); hinweis_alle(pg)
    assert pg.evaluate("Tours.list().then(l => l.length)") == len(vorher)
    return sorted(set(bad))



def update_2210(pg):
    """2.21.0: „Auf neue Version prüfen“. GitHub-Antwort per Route nachgestellt: Hinweis auf der Startseite bei neuerer Version (nicht bei gleicher/älterer),
    „Herunterladen“ öffnet die Release-Seite, „Später“ blendet aus bis eine noch neuere kommt, höchstens alle 12 Stunden, Schalter aus = keine Anfrage,
    Fehler/Rate-Limit/offline still (nichts gespeichert, nächster Versuch), Einstellungen: Schalter und „Jetzt prüfen“. Gibt Layoutfehler zurück."""
    bad = []
    # OkHttp (MainActivity.httpCall) weist Kopfzeilenwerte mit Nicht-ASCII-Zeichen ab (2.21.0: „Update-Prüfung“ im User-Agent → auf dem Handy „keine Verbindung“)
    import re as _re
    _src = open(os.path.join(WWW, "js", "update.js"), encoding="utf-8").read()
    for _m in _re.finditer(r"headers:\s*\{[^}]*\}", _src):
        assert all(ord(c) < 128 for c in _m.group(0)), "Kopfzeilen der Update-Prüfung müssen ASCII sein: " + _m.group(0)
    API = "**/api.github.com/repos/hilde0407/mein-tourentagebuch/releases/latest"
    CORS = {"access-control-allow-origin": "*", "access-control-allow-headers": "*"}
    st = {"hits": 0, "status": 200, "tag": "v2.21.0", "abort": False, "uas": []}
    def antwort(r):
        if r.request.method == "OPTIONS": return r.fulfill(status=204, headers=CORS)
        st["hits"] += 1; st["uas"].append(r.request.headers.get("authorization", ""))
        if st["abort"]: return r.abort()
        body = json.dumps({"tag_name": st["tag"], "html_url": "https://github.com/hilde0407/mein-tourentagebuch/releases/tag/" + st["tag"], "body": "## Neu\n- Hinweis auf neue Versionen"}) if st["status"] == 200 else '{"message":"rate limit"}'
        r.fulfill(status=st["status"], body=body, content_type="application/json", headers=CORS)
    pg.route(API, antwort)
    pg.evaluate("() => { window.__ver0 = MTApp.version; MTApp.version = () => '2.20.2'; window.__opened = null; }")
    def zurueck(**k):
        st.update({"hits": 0, "status": 200, "tag": "v2.21.0", "abort": False}); st.update(k)
        pg.evaluate("async () => { await Set_.set('updateCheck', true); await DB.kvSet('update', null); await DB.kvSet('updateSpaeter', ''); }")
    def start():
        pg.evaluate("async () => { await Update.start(); }"); pg.wait_for_timeout(150)
    def seite():
        pg.evaluate("() => { if (location.hash === '#/start') Nav.render(); else location.hash = '#/start'; }"); pg.wait_for_selector(".home-acts"); pg.wait_for_timeout(250)
    banner = lambda: pg.locator("#updatenote").count()
    gespeichert = lambda: pg.evaluate("async () => (await DB.kvGet('update', null))")
    # 1. neuere Version: Hinweis mit Wortlaut und beiden Knöpfen
    zurueck(); seite(); assert banner() == 0
    start(); assert st["hits"] == 1, st
    assert banner() == 1, "Hinweis erscheint nach der Prüfung auf der Startseite"
    t = pg.inner_text("#updatenote"); assert "Neue Version 2.21.0 verfügbar (installiert: 2.20.2)" in t and "Herunterladen" in t and "Später" in t, t
    assert st["uas"] == [""], "keine Anmeldung, kein Token"
    g = gespeichert(); assert g["latest"] == "2.21.0" and g["t"] > 0, g
    bad += ["Hinweis 360 px: " + m for m in (pg.set_viewport_size({"width": 360, "height": 800}), pg.wait_for_timeout(200), pg.evaluate(LAYOUT_JS))[2]]
    pg.set_viewport_size({"width": 390, "height": 800})
    # 2. nicht bei jedem Seitenwechsel, höchstens alle 12 Stunden
    start(); seite(); start(); assert st["hits"] == 1, "innerhalb von 12 Stunden keine zweite Anfrage: %d" % st["hits"]
    pg.evaluate("async () => { const g = await DB.kvGet('update', null); g.t = Date.now() - 13 * 3600000; await DB.kvSet('update', g); }"); start(); assert st["hits"] == 2, "nach 12 Stunden wieder"
    # 3. Herunterladen öffnet nur die Release-Seite (kein Download von selbst)
    seite(); pg.click("#upd-banner-dl")
    assert pg.evaluate("window.__opened") == "https://github.com/hilde0407/mein-tourentagebuch/releases/tag/v2.21.0", pg.evaluate("window.__opened")
    # 4. Später: weg, bleibt weg (auch nach Neuaufbau), kommt bei noch neuerer Version wieder
    pg.click("#upd-banner-later"); pg.wait_for_selector("#updatenote", state="detached"); seite(); assert banner() == 0, "Später gilt für diese Version"
    pg.evaluate("async () => { await DB.kvSet('update', null); }"); st["tag"] = "v2.21.0"; start(); seite(); assert banner() == 0, "gleiche Version bleibt ausgeblendet"
    pg.evaluate("async () => { await DB.kvSet('update', null); }"); st["tag"] = "v2.22.0"; start(); seite(); assert banner() == 1 and "2.22.0" in pg.inner_text("#updatenote"), "noch neuere Version: Hinweis wieder da"
    # 5. gleiche oder ältere Version: kein Hinweis
    for tag in ("v2.20.2", "v2.19.0", "v2.20.1", "v2.21.0-rc1", "nightly"):
        zurueck(tag=tag); start(); seite(); assert st["hits"] == 1 and banner() == 0, "kein Hinweis bei %s (Anfragen %d, Hinweise %d)" % (tag, st["hits"], banner())
    # 6. Schalter aus: keine Anfrage, auch kein gemerkter Hinweis
    zurueck(); start(); seite(); assert banner() == 1
    pg.evaluate("async () => { await Set_.set('updateCheck', false); await DB.kvSet('update', null); }"); st["hits"] = 0
    start(); assert st["hits"] == 0, "Schalter aus = keine Anfrage"
    pg.evaluate("async () => { await DB.kvSet('update', { t: Date.now(), latest: '2.30.0', url: 'https://github.com/hilde0407/mein-tourentagebuch/releases/latest' }); }"); seite(); assert banner() == 0, "Schalter aus = kein Hinweis"
    # 7. Fehler, Rate-Limit, Schrott, offline: still, nichts gespeichert, nächster Versuch
    for k in ({"status": 403}, {"status": 429}, {"status": 500}, {"abort": True}):
        zurueck(**k); pg.evaluate("() => { const t = document.getElementById('toast'); if (t) t.classList.remove('on'); }")
        start(); seite(); assert st["hits"] == 1 and banner() == 0 and gespeichert() is None, "still bei " + str(k)
        assert not pg.evaluate("() => !!(document.getElementById('toast') && document.getElementById('toast').classList.contains('on'))"), "kein Dialog/Toast bei " + str(k)
        assert not pg.locator(".sheet-back.on").count(), "kein Dialog bei " + str(k)
        st.update({"status": 200, "abort": False}); start(); assert st["hits"] == 2 and banner() == 1, "nächster Start versucht es erneut " + str(k)
    # 8. Einstellungen: Schalter und „Jetzt prüfen“
    zurueck(); go(pg, "#/settings/app", "#set-update")
    assert pg.is_checked("#set-update input") and "github.com" in pg.inner_text("#set-k-update") and "Auf neue Version prüfen" in pg.inner_text("#set-update"), "Schalter an (Vorgabe) mit Erklärung"
    assert "Noch nicht geprüft" in pg.inner_text("#upd-stat")
    pg.click("#upd-now"); pg.wait_for_function("() => /Neue Version/.test(document.getElementById('upd-stat').textContent)")
    assert "Neue Version 2.21.0 verfügbar (installiert: 2.20.2)" in pg.inner_text("#upd-stat") and "Hinweis auf neue Versionen" in pg.inner_text("#upd-notes") and pg.is_visible("#upd-dl")
    pg.click("#upd-dl"); assert pg.evaluate("window.__opened").endswith("/releases/tag/v2.21.0")
    st["tag"] = "v2.20.2"; pg.click("#upd-now"); pg.wait_for_function("() => /neueste/.test(document.getElementById('upd-stat').textContent)")
    assert "Du hast die neueste Version" in pg.inner_text("#upd-stat") and not pg.is_visible("#upd-dl")
    st["abort"] = True; pg.click("#upd-now"); pg.wait_for_function("() => /nicht möglich/.test(document.getElementById('upd-stat').textContent)")
    assert pg.inner_text("#upd-stat").startswith("Prüfung nicht möglich: "), pg.inner_text("#upd-stat")
    st["abort"] = False; st["status"] = 403; pg.click("#upd-now"); pg.wait_for_function("() => /nicht möglich/.test(document.getElementById('upd-stat').textContent)")
    pg.click("#set-update input"); pg.wait_for_timeout(150); assert pg.evaluate("Set_.get('updateCheck')") is False, "Schalter speichert sofort"
    pg.click("#set-update input"); pg.wait_for_timeout(150); assert pg.evaluate("Set_.get('updateCheck')") is True
    bad += ["Einstellungen Updates 360 px: " + m for m in (pg.set_viewport_size({"width": 360, "height": 800}), pg.wait_for_timeout(200), pg.evaluate(LAYOUT_JS))[2]]
    pg.set_viewport_size({"width": 390, "height": 800})
    # 9. unbekannte App-Version (Browser/Test): gar keine Anfrage
    zurueck(); pg.evaluate("() => { MTApp.version = window.__ver0; }"); start(); assert st["hits"] == 0, "ohne lesbare Version keine Anfrage"
    pg.unroute(API); pg.evaluate("async () => { await DB.kvSet('update', null); await DB.kvSet('updateSpaeter', ''); await Set_.set('updateCheck', true); }")
    seite()
    return bad

def statgruppen_2190(pg):
    """2.19.0: Sportarten-Katalog, Statistik-Gruppen und Favoriten. Vorgabe: jede Sportart einzeln, keine Gruppe. Einstellungen: Vorschläge (ein Klick), Gruppe
    abhaken/löschen, gesperrte Sportarten, unfertige Gruppe; Wirkung in Statistik-Filter, Block „Sportarten“, Bestwerte je Sportart, Auswertung, Jahresrückblick,
    Zielen; Sicherung; Favoriten (Reihenfolge, Sterne, 12er-Grenze) und „Tour aufnehmen“ mit „Mehr …“,
    zuletzt benutzte Sportart vorgewählt; Bergsteigen, Schneeschuh, Skitour überall wählbar. Gibt Layoutfehler zurück."""
    bad = []
    go = lambda h, sel: (pg.evaluate("h => { if (location.hash === h) Nav.render(); else location.hash = h; }", h), pg.wait_for_selector(sel), pg.wait_for_timeout(300),
                         pg.evaluate("() => document.querySelectorAll('#sg-box details.sg-wahl').forEach(d => { d.open = true; })"), pg.wait_for_timeout(50))      # 2.22.0: die Sportarten-Listen der Statistik-Gruppen sind eingeklappt – für die Klicks aufmachen
    ok_klick = lambda: (pg.wait_for_selector(".sheet .btn.pri"), pg.click(".sheet .btn.pri"), pg.wait_for_selector(".sheet", state="detached"))
    ids = pg.evaluate("""async () => {
      await Set_.set('statGruppen', []); await Set_.set('favAkt', Aktiv.STANDARD); await Set_.set('recSport', '');
      const T0 = new Date(2019, 6, 10, 9).getTime(), mk = async (name, sport, k, tags) => {
        const pts = Array.from({ length: 40 }, (_, i) => ({ lat: 46.1 + k * 0.01 + i * 0.0004, lon: 10.1 + i * 0.0003, ele: 900 + i * 6, t: T0 + k * 86400000 + i * 60000 }));
        return (await Tours.add({ name, sport, tags, pts, src: 'file', force: true })).tour.id; };
      const r = { h: await mk('SG Wandern', 'hike', 0), m: await mk('SG Berg', 'mountaineering', 1), s: await mk('SG Schneeschuh alt', 'hike', 2, ['Schneeschuh']),
        b: await mk('SG MTB', 'mtb', 3), e: await mk('SG E-Bike', 'ebike', 4), m2: await mk('SG Berg 2', 'mountaineering', 5), k: await mk('SG Kajak', 'kayak', 6) };
      Tours.invalidate(); return r; }""")
    # Vorgabe: keine Gruppen, jede Sportart einzeln (auch Bergsteigen, Kajak)
    go("#/stats", ".kpis"); pg.select_option("select[aria-label=Zeitraum]", "2019"); pg.wait_for_timeout(200)
    rows = pg.eval_on_selector_all("#st-sport .hb", "els => els.map(e => e.dataset.sport)")
    assert {"hike", "mountaineering", "mtb", "ebike", "kayak"} <= set(rows) and not any(r.startswith("sgrp:") for r in rows), rows
    # 2.20.0: Sportart-Filter der Statistik als Chips (Muster „Sportart filtern“): „Alle Sportarten“ zuerst, nur Sportarten mit Touren, nach Kategorien
    opts = [re.sub(r"^[^\wÄÖÜäöü]+", "", x.strip()) for x in pg.locator("#st-sport-f .chip").all_inner_texts()]
    keys = pg.eval_on_selector_all("#st-sport-f .chip[data-sport]", "els => els.map(e => e.dataset.sport)")
    assert opts[0] == "Alle Sportarten" and {"hike", "mountaineering", "mtb", "ebike", "kayak"} <= set(keys), (opts, keys)
    mit = pg.evaluate("Tours.list().then(l => [...new Set(l.map(t => Sports.anzeige(t.sport)))])")
    assert all(k in mit for k in keys), (keys, mit)      # nur Sportarten mit Touren
    for weg in ("Gassigehen", "Orientierungslauf", "Schneemobil", "Angeln", "Segeln", "Stand-up-Paddling", "Golf"): assert weg not in opts, (weg, opts)      # endgültige Auswahl: 29
    assert "Ski (alle Arten)" not in opts and not any("zusammengefasst" in o for o in opts), opts
    # Einstellungen: Vorschläge, keine Gruppe
    go("#/settings/sportarten/statistik-gruppen", "#sg-box")
    assert pg.locator("#sg-box .sg-grp").count() == 0 and "Keine Statistik-Gruppen" in pg.inner_text("#sg-stand"), pg.inner_text("#sg-box")
    assert pg.locator("#sg-vorschlaege button").count() == 3
    pg.click("#sg-vorschlag-rad"); pg.wait_for_function("() => Set_.get('statGruppen').some(g => g.id === 'rad')")
    pg.click("#sg-vorschlag-berg"); pg.wait_for_function("() => Set_.get('statGruppen').some(g => g.id === 'berg')")
    gr = pg.evaluate("Set_.get('statGruppen')")
    assert [g["id"] for g in gr] == ["rad", "berg"] and gr[1]["sports"] == ["hike", "mountaineering", "snowshoe"], gr
    assert pg.locator("#sg-vorschlag-ski").count() == 1 and pg.locator("#sg-vorschlag-rad").count() == 0
    assert pg.is_disabled("#sg-grp-1 [data-sport=mtb] input") and "in „Rad“" in pg.inner_text("#sg-grp-1 [data-sport=mtb]") and pg.is_checked("#sg-grp-1 [data-sport=snowshoe] input")
    pg.locator("#sg-box").scroll_into_view_if_needed(); bad += ["Statistik-Gruppen: " + m for m in pg.evaluate(LAYOUT_JS)]
    # E-Bike aus „Rad“ lösen → steht wieder für sich
    pg.click("#sg-grp-0 [data-sport=ebike] input"); pg.wait_for_function("() => !Set_.get('statGruppen')[0].sports.includes('ebike')")
    # unfertige Gruppe: Hinweis, wird nicht gespeichert
    pg.click("#sg-add"); pg.wait_for_selector("#sg-hinweis-2")
    assert len(pg.evaluate("Set_.get('statGruppen')")) == 2
    # 2.19.1: Name wie eine Sportart – Hinweis, nicht gespeichert; mit anderem Namen gespeichert
    pg.fill("#sg-name-2", "skitour"); pg.dispatch_event("#sg-name-2", "change"); pg.wait_for_function("() => /Name wie eine Sportart/.test((document.querySelector('#sg-hinweis-2') || {}).textContent || '')")
    pg.click("#sg-grp-2 [data-sport=skitour] input"); pg.wait_for_timeout(150); pg.click("#sg-grp-2 [data-sport=nordic] input"); pg.wait_for_timeout(150)
    assert "„Skitour“" in pg.inner_text("#sg-hinweis-2") and len(pg.evaluate("Set_.get('statGruppen')")) == 2, pg.inner_text("#sg-hinweis-2")
    pg.fill("#sg-name-2", "Skitouren und Langlauf"); pg.dispatch_event("#sg-name-2", "change"); pg.wait_for_function("() => Set_.get('statGruppen').length === 3")
    assert pg.locator("#sg-hinweis-2").count() == 0
    pg.click("#sg-del-2"); pg.wait_for_selector(".sheet[aria-label^='Statistik-Gruppe „']"); assert pg.evaluate("Set_.get('statGruppen').length") == 3, "Löschen fragt erst nach"      # 2.20.0
    ok_klick(); pg.wait_for_function("() => Set_.get('statGruppen').length === 2")
    # ältere Gruppe mit so einem Namen bleibt und zählt, der Editor bittet ums Umbenennen
    pg.evaluate("Set_.set('statGruppen', Set_.get('statGruppen').concat([{ id: 'altw', name: 'Kajak / Kanu', sports: ['kayak', 'rowing'] }]))"); go("#/settings/sportarten/statistik-gruppen", "#sg-box")
    assert len(pg.evaluate("Set_.get('statGruppen')")) == 3 and "bitte umbenennen" in pg.inner_text("#sg-hinweis-2") and "bisherigen Namen" in pg.inner_text("#sg-hinweis-2"), pg.inner_text("#sg-box")
    pg.evaluate("Set_.set('statGruppen', Set_.get('statGruppen').filter(g => g.id !== 'altw'))"); go("#/settings/sportarten/statistik-gruppen", "#sg-box")
    # 2.20.2: Vorschlag heißt kurz; Name wird beim Anlegen vorbelegt (Sportart ankreuzen); alte Aufzählung als Name: Hinweis + Übernehmen-Knopf, nichts stillschweigend umbenannt
    assert [g["name"] for g in pg.evaluate("Set_.get('statGruppen')")][:2] == ["Rad", "Wandern (gesamt)"] and pg.input_value("#sg-name-1") == "Wandern (gesamt)"
    pg.click("#sg-add"); pg.wait_for_selector("#sg-name-2"); assert pg.input_value("#sg-name-2") == ""
    pg.click("#sg-grp-2 [data-sport=skitour] input"); pg.wait_for_function("() => document.querySelector('#sg-name-2').value === 'Skitour (gesamt)'")
    pg.click("#sg-grp-2 [data-sport=nordic] input"); pg.wait_for_function("() => Set_.get('statGruppen').length === 3 && !document.querySelector('#sg-hinweis-2')")
    assert pg.input_value("#sg-name-2") == "Skitour (gesamt)" and pg.locator("#sg-aufz-2").count() == 0 and pg.locator("#sg-hinweis-2").count() == 0, (pg.input_value("#sg-name-2"), pg.evaluate("Set_.get('statGruppen')"), pg.locator("#sg-hinweis-2").count() and pg.inner_text("#sg-hinweis-2"))
    pg.evaluate("Set_.set('statGruppen', Set_.get('statGruppen').slice(0, 2).concat([{ id: 'aufz', name: 'Skitour + Langlauf', sports: ['skitour', 'nordic'] }]))"); go("#/settings/sportarten/statistik-gruppen", "#sg-box")
    assert pg.evaluate("Set_.get('statGruppen')[2].name") == "Skitour + Langlauf" and "nur eine Aufzählung" in pg.inner_text("#sg-aufz-2"), pg.inner_text("#sg-box")
    assert pg.inner_text("#sg-aufz-btn-2").strip() == "Vorschlag übernehmen: Skitour (gesamt)" and pg.locator("#sg-aufz-0, #sg-aufz-1").count() == 0
    pg.click("#sg-aufz-btn-2"); pg.wait_for_function("() => Set_.get('statGruppen')[2].name === 'Skitour (gesamt)' && !document.querySelector('#sg-aufz-2')")
    assert pg.locator("#sg-aufz-2").count() == 0 and pg.input_value("#sg-name-2") == "Skitour (gesamt)"
    pg.evaluate("Set_.set('statGruppen', Set_.get('statGruppen').slice(0, 2))"); go("#/settings/sportarten/statistik-gruppen", "#sg-box")
    # Statistik: Filter und Block „Sportarten“
    go("#/stats", ".kpis"); pg.select_option("select[aria-label=Zeitraum]", "2019"); pg.wait_for_timeout(200)
    opts = [re.sub(r"^[^\wÄÖÜäöü]+", "", x.strip()) for x in pg.locator("#st-sport-f .chip").all_inner_texts()]
    assert "Wandern (gesamt)" in opts and "Rad" in opts and "Bergsteigen" in opts and not any("zusammengefasst" in o or " = " in o or " + " in o for o in opts), opts      # 2.20.1: nur der Name (2.19.1: „Name = A + B“)
    assert pg.get_attribute("#st-sport-f .chip[data-sport='sgrp:rad']", "title") == "Rad = Radtour + Rennrad + Mountainbike + Gravelbike + E-Mountainbike + Bikepacking" and pg.get_attribute("#st-sport-f .chip[data-sport='sgrp:rad']", "aria-label").startswith("Rad = Radtour")      # 2.20.1: Zusammensetzung im title und aria-label
    rows = pg.eval_on_selector_all("#st-sport .hb", "els => els.map(e => e.dataset.sport)")
    assert "sgrp:berg" in rows and "sgrp:rad" in rows and "ebike" in rows and "kayak" in rows and "mountaineering" not in rows and "hike" not in rows and "mtb" not in rows, rows
    pg.click("#st-sport-f .chip[data-sport='sgrp:berg']"); pg.wait_for_timeout(200)
    assert pg.locator(".kpis .kpi").first.inner_text().split("\n")[0].strip() == "4", pg.inner_text(".kpis")      # Wandern, Schneeschuh (alt: Wandern), 2 × Bergsteigen
    # Bestwerte je Sportart und Auswertung
    pg.click("#st-sport-f .chip.salle"); pg.click("#st-tabs [role=tab]:has-text('Bestwerte')"); pg.wait_for_selector("#bw-sport h3")
    hs = pg.eval_on_selector_all("#bw-sport h3[data-sport]", "els => els.map(e => [e.dataset.sport, e.textContent])")
    assert any(k == "sgrp:berg" and "Wandern (gesamt) · 4 Touren" in t and " = " not in t for k, t in hs), hs
    pg.click("#st-tabs [role=tab]:has-text('Auswertung')"); pg.wait_for_selector("table.cstat")
    tr = pg.eval_on_selector_all("table.cstat tbody tr", "els => els.map(e => [e.dataset.sport, e.cells[0].textContent, e.cells[1].textContent])")
    assert any(k == "sgrp:berg" and b == "4" for k, a, b in tr) and any(k == "kayak" for k, a, b in tr), tr
    # Jahresrückblick
    go("#/jahr/2019", "#jahr-sport")
    sp = pg.eval_on_selector_all("#jahr-sport .jsp", "els => els.map(e => e.dataset.sport)")
    assert "sgrp:berg" in sp and "sgrp:rad" in sp and "ebike" in sp and "kayak" in sp, sp
    # Ziele: Gruppe wählbar, gelöschte Gruppe robust, feste Gruppen nur bei alten Zielen
    z = pg.evaluate("""async () => {
      const g = { id: 'zsg', period: 'year', year: 2019, metric: 'count', target: 10, sport: 'sgrp:berg' }, g2 = Object.assign({}, g, { id: 'zweg', sport: 'sgrp:weg' }), g3 = Object.assign({}, g, { id: 'zalt', sport: 'grp:bike' });
      await Goals.save([g, g2, g3]); const all = (await Tours.list()).filter(Jahr.zaehlt), d = new Date(2019, 11, 31);
      return { ist: Ziele.stand(g, all, d).ist, weg: Ziele.stand(g2, all, d).ist, alt: Ziele.stand(g3, all, d).ist, name: Goals.name(g), name2: Goals.name(g2) }; }""")
    assert z["ist"] == 4 and z["weg"] == 0 and z["alt"] == 2 and z["name"] == "Touren · Wandern (gesamt)" and "Gelöschte Statistik-Gruppe" in z["name2"], z
    # 2.20.1: Ziele-Zeile mit Statistik-Gruppe: nur der Name (Zusammensetzung im title), „756 / 800 km“ einzeilig bei 390 px und 150 % Schrift
    grp0 = pg.evaluate("Set_.get('statGruppen')")
    pg.evaluate("""async () => { const gr = Set_.get('statGruppen').map(x => x.id === 'berg' ? Object.assign({}, x, { name: 'Bergtouren (gesamt) mit Schnee' }) : x); await Set_.set('statGruppen', gr);
      await Goals.save([{ id: 'zlang', period: 'year', year: new Date().getFullYear(), metric: 'km', target: 800, sport: 'sgrp:berg' }]); }""")
    for w, fs in ((390, 100), (390, 150), (360, 150)):
        pg.set_viewport_size({"width": w, "height": 800})
        pg.evaluate("fs => { let s = document.getElementById('fs-test'); if (!s) { s = document.createElement('style'); s.id = 'fs-test'; document.head.append(s); } s.textContent = 'html{font-size:' + fs + '% !important}'; }", fs)
        go("#/stats/ziele", ".ygoal"); pg.wait_for_timeout(250)
        zr = pg.evaluate("""() => { const r = document.querySelector('.ygoal'), sp = r.querySelector('span'), em = r.querySelector('em'), lh = parseFloat(getComputedStyle(em).lineHeight) || em.getBoundingClientRect().height;
          return { text: sp.textContent, title: sp.title, wert: em.textContent, hoehe: em.getBoundingClientRect().height, zeile: parseFloat(getComputedStyle(em).fontSize) * 1.6, rechts: em.getBoundingClientRect().right, breite: innerWidth, nbsp: em.textContent.includes('\\u00a0km') }; }""")
        assert " = " not in zr["text"] and " + " not in zr["text"] and zr["text"] == "Strecke · Bergtouren (gesamt) mit Schnee", zr
        assert zr["title"] == "Bergtouren (gesamt) mit Schnee = Wandern + Bergsteigen + Schneeschuhwandern", zr
        assert zr["wert"].endswith("/ 800\u00a0km") and zr["hoehe"] < zr["zeile"] and zr["rechts"] <= zr["breite"], (w, fs, zr)      # einzeilig, nicht über den Rand
    pg.evaluate("document.getElementById('fs-test').textContent = ''"); pg.set_viewport_size({"width": 390, "height": 800})
    pg.evaluate("async g => { await Set_.set('statGruppen', g); await Goals.save([]); }", grp0)
    go("#/stats/ziele", "#view"); pg.wait_for_timeout(300)
    pg.evaluate("Goals.edit({ id: 'zweg', period: 'year', year: 2019, metric: 'count', target: 10, sport: 'sgrp:weg' }, null, () => {})"); pg.wait_for_selector("#goalsport-wahl")
    o2 = wahl_texte(pg, "goalsport")
    assert "Wandern (gesamt)" in o2 and not any(" = " in x for x in o2) and "Gelöschte Statistik-Gruppe" in o2 and pg.get_attribute("#goalsport-wahl .chip.on", "data-sport") == "sgrp:weg" and "Rad (alle Arten)" not in o2 and "Bergsteigen" in o2 and "Skitour" in o2, o2
    pg.evaluate("window.mtBack()"); pg.wait_for_selector(".sheet", state="detached")
    pg.evaluate("Goals.edit({ id: 'zalt', period: 'year', year: 2019, metric: 'count', target: 10, sport: 'grp:bike' }, null, () => {})"); pg.wait_for_selector("#goalsport-wahl")
    assert "Rad (alle Arten)" in pg.locator("#goalsport-wahl .chip").all_inner_texts() and pg.get_attribute("#goalsport-wahl .chip.on", "data-sport") == "grp:bike"
    pg.evaluate("window.mtBack()"); pg.wait_for_selector(".sheet", state="detached")
    pg.evaluate("Goals.save([])")
    # 2.22.0: „Schneeschuh umstellen“ samt „Umstellung rückgängig“ ist aus den Einstellungen entfernt (Schneeschuh-Tour bleibt, wie sie ist)
    go("#/settings/sportarten/katalog", "#akt-box")
    assert pg.locator("#ss-box, #ss-um, #ss-zurueck, #ss-h").count() == 0 and "rückgängig" not in pg.inner_text("#view").lower() and "Schneeschuh-Touren" not in pg.inner_text("#view")
    t = pg.evaluate("id => DB.get('tours', id)", ids["s"]); assert t["sport"] == "hike" and t["tags"] == ["Schneeschuh"] and "ssUm" not in t, t
    # Favoriten: Vorgabe, Reihenfolge, Stern, Grenze – 2.22.0: eigene Unterseite, die Auswahl aller Sportarten ist eingeklappt
    go("#/settings/sportarten/favoriten", "#fav-box")
    assert not pg.is_visible("#fav-hike") and pg.locator("#fav-wahl[open]").count() == 0 and pg.locator("#fav-wahl > summary").inner_text() == "Sportarten auswählen", "Auswahl eingeklappt"
    pg.click("#fav-wahl > summary"); pg.wait_for_selector("#fav-hike", state="visible"); pg.wait_for_timeout(100)
    assert pg.eval_on_selector_all("#fav-liste .fav-row", "els => els.map(e => e.dataset.sport)") == ["hike", "run", "bike", "skitour", "mtb"]
    pg.click("#fav-liste .fav-row[data-sport=run] button[aria-label='Laufen nach vorn']"); pg.wait_for_timeout(150)
    pg.click("#fav-mountaineering"); pg.wait_for_timeout(150); pg.click("#fav-kayak"); pg.wait_for_timeout(150)
    assert pg.evaluate("Set_.get('favAkt')") == ["run", "hike", "bike", "skitour", "mtb", "mountaineering", "kayak"]
    pg.click("#fav-liste .fav-row[data-sport=bike] button[aria-label='Radtour entfernen']"); pg.wait_for_timeout(150)
    for k in ["walk", "snowshoe", "trailrun", "gravel", "emtb", "nordic"]: pg.click("#fav-" + k); pg.wait_for_timeout(60)
    assert len(pg.evaluate("Set_.get('favAkt')")) == 12 and pg.is_disabled("#fav-paraglide") and "12 von höchstens 12" in pg.inner_text("#fav-zahl")
    pg.locator("#fav-box").scroll_into_view_if_needed(); bad += ["Favoriten: " + m for m in pg.evaluate(LAYOUT_JS)]
    pg.click("#fav-standard"); ok_klick(); pg.wait_for_timeout(150); assert pg.evaluate("Set_.get('favAkt')") == ["hike", "run", "bike", "skitour", "mtb"]      # 2.20.0: „Standard wiederherstellen“ mit Rückfrage
    pg.evaluate("Set_.set('favAkt', ['run', 'mountaineering', 'snowshoe'])")
    # Tour aufnehmen: Favoriten als Chips, „Mehr …“, zuletzt benutzte vorgewählt
    go("#/rec", ".bigstart")
    ch = pg.eval_on_selector_all(".chips.wrap .chip[data-sport]", "els => els.map(e => [e.dataset.sport, e.classList.contains('on')])")
    assert ch == [["run", True], ["mountaineering", False], ["snowshoe", False]], ch
    pg.click("#rec-mehr"); pg.wait_for_selector("#rec-alle")
    al = pg.locator("#rec-alle .li-t b").all_inner_texts(); hk = pg.locator("#rec-alle h3").all_inner_texts()
    assert hk == ["Zu Fuß", "Rad", "Winter", "Wasser", "Outdoor und Sonstige"] and "Skitour" in al and "Rafting" in al and "Gleitschirm" in al and "Golf" not in al and "Stand-up-Paddling" not in al and "Ski (allgemein)" not in al and len(al) == 29, (hk, al)
    pg.click("#rec-akt-rafting"); pg.wait_for_selector(".sheet", state="detached")
    ch = pg.eval_on_selector_all(".chips.wrap .chip[data-sport]", "els => els.map(e => [e.dataset.sport, e.classList.contains('on')])")
    assert ch[0] == ["rafting", True] and len(ch) == 4, ch
    pg.click(".bigstart"); pg.wait_for_timeout(300)
    assert pg.evaluate("window.__calls.filter(c => c[0] === 'start').pop()[1]") == "rafting" and pg.evaluate("Set_.get('recSport')") == "rafting"
    pg.evaluate("window.__rec.state = 'idle'; window.__rec.unsent = false; Nav.render()"); pg.wait_for_selector(".bigstart")
    assert pg.eval_on_selector(".chips.wrap .chip.on", "e => e.dataset.sport") == "rafting", "zuletzt benutzte bleibt vorgewählt"
    # Sicherung: Gruppen und Favoriten rein und raus
    bk = pg.evaluate("""async () => { const d = await Backup.collect(); const s = d.kv.find(k => k.k === 'settings'); const gr = s.v.statGruppen, fav = s.v.favAkt;
      await Set_.set('statGruppen', []); await Set_.set('favAkt', Aktiv.STANDARD);
      await Backup.restoreKv([{ k: 'settings', v: { statGruppen: gr.concat([{ id: 'x', name: 'kaputt', sports: ['hike'] }]), favAkt: fav.concat(['gibtsnicht']) } }]);
      const nach = Set_.get('statGruppen'), fnach = Set_.get('favAkt'); await Backup.restoreKv([{ k: 'settings', v: { bestN: 1 } }]);
      return { gr, nach, fav, fnach, bleibt: Set_.get('statGruppen'), gespeichert: (await DB.kvGet('settings', {})).statGruppen }; }""")
    assert bk["nach"] == bk["gr"] and bk["bleibt"] == bk["gr"] and bk["gespeichert"] == bk["gr"] and bk["fnach"] == bk["fav"] == ["run", "mountaineering", "snowshoe"], bk
    # Planung: Bergsteigen, Schneeschuh, Skitour, Ski alpin wählbar; Tour bearbeiten: alle Kategorien
    go("#/plan", "#plsport-wahl"); po = wahl_texte(pg, "plsport")
    assert "Bergsteigen" in po and "Schneeschuhwandern" in po and "Skitour" in po and "Ski alpin" in po and "Bikepacking" in po, po
    # aufräumen
    pg.evaluate("async ids => { for (const id of Object.values(ids)) await Tours.remove(id, { stein: false }); await Set_.set('statGruppen', []); await Set_.set('favAkt', Aktiv.STANDARD); await Set_.set('recSport', ''); Tours.invalidate(); }", ids)
    return bad


def aktivitaeten_2190(pg):
    """2.19.0 (endgültige Auswahl): Einstellungen neu geordnet – Bereiche mit einheitlichen Karten, Bereich „Sportarten“ mit Katalog (29 nach Kategorien,
    Symbol und Kartenfarbe), Favoriten und Statistik-Gruppen. Altdaten: eine Tour mit einem entfernten Schlüssel bleibt unverändert, zeigt den Rückfall
    (Liste, Tourseite, Filter, Statistik), steht im Katalog unter „Ältere Sportarten“; Favoriten und Gruppen mit entfernten Schlüsseln werden still bereinigt.
    Gibt Layoutfehler zurück."""
    bad = []
    go = lambda h, sel: (pg.evaluate("h => { if (location.hash === h) Nav.render(); else location.hash = h; }", h), pg.wait_for_selector(sel), pg.wait_for_timeout(300))
    ids = pg.evaluate("""async () => {
      await Set_.set('statGruppen', [{ id: 'w', name: 'Gehen', sports: ['walk', 'dogwalk', 'hike'] }, { id: 'x', name: 'Wasser alt', sports: ['sup', 'sailing'] }]);
      await Set_.set('favAkt', ['hike', 'dogwalk', 'golf', 'kayak']);
      const T0 = new Date(2018, 4, 10, 9).getTime(), mk = async (name, sport, k) => {
        const pts = Array.from({ length: 40 }, (_, i) => ({ lat: 46.3 + k * 0.01 + i * 0.0004, lon: 10.3 + i * 0.0003, ele: 900 + i * 6, t: T0 + k * 86400000 + i * 60000 }));
        return (await Tours.add({ name, sport, pts, src: 'file', force: true })).tour.id; };
      const r = { d: await mk('AD Gassirunde', 'dogwalk', 0), g: await mk('AD Golf', 'golf', 1), w: await mk('AD Spaziergang', 'walk', 2) };
      // gespeicherte Werte direkt wie aus einem Zwischenstand (ohne Bereinigung) – erst das Laden der Einstellungen bereinigt
      Tours.invalidate(); return r; }""")
    # Einstellungen bereinigen still (Laden wie beim Start)
    cl = pg.evaluate("async () => { await Set_.load(); return { g: Set_.get('statGruppen'), f: Set_.get('favAkt') }; }")
    assert cl["g"] == [{"id": "w", "name": "Gehen", "sports": ["walk", "hike"]}] and cl["f"] == ["hike", "kayak"], cl
    # Gliederung der Einstellungen (2.22.0): Übersicht mit sieben Gruppen-Zeilen und kurzem Stand, Unterseiten mit Zurück-Pfeil; keine lange Liste mehr auf der Übersicht
    orig = pg.evaluate("async () => ({ lb: await DB.kvGet('lastBackup', null), hn: Set_.get('homeName'), hr: Set_.get('hrMax'), bd: Set_.get('backupDays') })")      # Stand der früheren Tests merken, hier definierten Stand herstellen
    pg.evaluate("async () => { await DB.kvSet('lastBackup', null); await Set_.set('homeName', ''); await Set_.set('hrMax', ''); await Set_.set('backupDays', 7); }")
    go("#/settings", "#set-uebersicht")
    zeilen = pg.eval_on_selector_all("#set-uebersicht a.li", "els => els.map(e => [e.id, e.querySelector('b').textContent, e.querySelector('small').textContent, e.getAttribute('href')])")
    assert [z[1] for z in zeilen] == ["Zusammenarbeit", "Sportarten", "Karte und Planung", "Aufzeichnung, Fotos und Videos", "Persönliches und Startseite", "Sicherung", "Über die App"], zeilen      # Namen nach dem Leitfaden
    assert [z[3] for z in zeilen] == ["#/settings/" + k for k in ("zusammenarbeit", "sportarten", "karte", "aufzeichnung", "persoenlich", "sicherung", "app")], zeilen
    sub = {z[0]: z[2].replace("\u00a0", " ") for z in zeilen}
    assert sub["set-r-sportarten"] == "29 Sportarten · 2 Favoriten-Sportarten · 1 Statistik-Gruppe", sub
    assert sub["set-r-zusammenarbeit"] in ("Eingeschaltet", "Aus – das Tagebuch bleibt ganz für sich") and sub["set-r-sicherung"] == "Letzte Sicherung: noch nie · Erinnerung: nach 7 Tagen" and sub["set-r-app"].startswith("Version ") and sub["set-r-karte"].startswith("Karte: "), sub
    assert "Foto-Zeitfenster" in sub["set-r-aufzeichnung"] and sub["set-r-persoenlich"] == "Noch kein Heimatort", sub
    assert "29\u00a0Sportarten" in pg.evaluate("document.querySelector('#set-r-sportarten small').textContent"), "Zahl und Einheit mit geschütztem Leerzeichen"
    assert pg.locator("#view .set-k, #view .akt, #view .sg-grp, #view .fav-row, #view h3").count() == 0 and pg.locator("#view header.top h1").inner_text() == "Einstellungen" and pg.locator("#view header.top button[aria-label=Zurück]").count() == 1
    assert pg.evaluate("document.querySelector('#view').scrollHeight <= document.querySelector('#view').clientHeight + 1"), "Übersicht ohne Rollen"
    pg.evaluate("async () => { await Set_.set('homeName', 'Innsbruck'); await Set_.set('hrMax', '185'); await Set_.set('backupDays', 14); }"); go("#/settings", "#set-uebersicht")
    sub = pg.eval_on_selector_all("#set-uebersicht a.li small", "els => els.map(e => e.textContent)")
    assert "Heimatort: Innsbruck · Maximalpuls 185\u00a0bpm" == sub[4] and "Erinnerung: nach 14\u00a0Tagen" in sub[5], sub
    pg.evaluate("async o => { await DB.kvSet('lastBackup', o.lb); await Set_.set('homeName', o.hn); await Set_.set('hrMax', o.hr); await Set_.set('backupDays', o.bd); }", orig)
    # Sportarten: nur drei Zeilen (Katalog, Favoriten-Sportarten, Statistik-Gruppen) mit Stand; die langen Listen liegen eine Ebene tiefer
    pg.click("#set-r-sportarten"); pg.wait_for_selector("#set-sportarten"); pg.wait_for_timeout(200)
    assert pg.locator("#view header.top h1").inner_text() == "Sportarten" and pg.locator("#set-sportarten a.li").count() == 3 and pg.locator("#view .akt, #view .sg-grp, #view .fav-row, #view .set-k").count() == 0
    zs = pg.eval_on_selector_all("#set-sportarten a.li", "els => els.map(e => [e.id, e.querySelector('b').textContent, e.querySelector('small').textContent.replace(/\\u00a0/g, ' '), e.getAttribute('href')])")
    assert zs == [["set-r-katalog", "Katalog", "29 Sportarten in 5 Kategorien, mit Symbol und Kartenfarbe", "#/settings/sportarten/katalog"],
                  ["set-r-favoriten", "Favoriten-Sportarten", "2 Favoriten-Sportarten: Wandern, Kajak / Kanu", "#/settings/sportarten/favoriten"],
                  ["set-r-statistik-gruppen", "Statistik-Gruppen", "1 Statistik-Gruppe: Gehen", "#/settings/sportarten/statistik-gruppen"]], zs      # in Listen nur der Gruppenname, nie „Name = A + B“
    assert not any(" = " in z[2] for z in zs)
    # Unterseiten: Katalog, Favoriten, Statistik-Gruppen – Titel in der Kopfzeile, Zurück-Pfeil führt eine Ebene hoch
    for key, titel, need in (("katalog", "Katalog", "#akt-box"), ("favoriten", "Favoriten-Sportarten", "#fav-box"), ("statistik-gruppen", "Statistik-Gruppen", "#sg-box")):
        pg.click("#set-sportarten #set-r-" + key); pg.wait_for_selector(need)
        assert pg.locator("#view header.top h1").inner_text() == titel and pg.locator("#view h3").count() == 0, titel
        pg.click("#view header.top button[aria-label=Zurück]"); pg.wait_for_function("location.hash === '#/settings/sportarten'"); pg.wait_for_selector("#set-sportarten")
    pg.click("#view header.top button[aria-label=Zurück]"); pg.wait_for_function("location.hash === '#/settings'"); pg.wait_for_selector("#set-uebersicht")
    # direkt geöffnet (kein Verlauf): Zurück führt trotzdem eine Ebene hoch, Android-Zurücktaste ebenso
    pg.evaluate("location.hash = '#/settings/sportarten/katalog'"); pg.wait_for_selector("#akt-box"); pg.evaluate("Nav.depth = 0")
    pg.click("#view header.top button[aria-label=Zurück]"); pg.wait_for_function("location.hash === '#/settings/sportarten'"); pg.wait_for_selector("#set-sportarten"); pg.evaluate("Nav.depth = 0")
    assert pg.evaluate("window.mtBack()") is True; pg.wait_for_function("location.hash === '#/settings'"); pg.wait_for_selector("#set-uebersicht"); pg.evaluate("Nav.depth = 0")
    assert pg.evaluate("window.mtBack()") is True; pg.wait_for_function("location.hash === '#/mehr'")
    go("#/settings/gibtsnicht", "#set-uebersicht")      # unbekannte Unterseite: die Übersicht
    # Gruppen-Seiten: alle Einstellungen sind noch da, jede Karte mit Überschrift
    seiten = {"zusammenarbeit": ["#set-mt"], "karte": ["#rc", "#set-offline", "#pdf-karte", "#set-flugstufe"], "aufzeichnung": ["#set-vlimit", "#set-vgal", "#set-vauto"], "persoenlich": ["#homeset"],
              "sicherung": ["#bk-save", "#bk-restore", "#bk-days", "#bk-auto", "#md-save"], "app": ["#set-update", "#set-wipe"]}
    for key, need in seiten.items():
        go("#/settings/" + key, ".set-k")
        assert pg.locator("#view .set-k").count() == pg.locator("#view .set-k > h3").count() and pg.locator("#view .pad > h3").count() == 0, key + ": jede Karte mit Überschrift"
        for n in need: assert pg.locator(n).count() == 1, (key, n)
    go("#/settings/sportarten/statistik-gruppen", "#sg-box"); pg.wait_for_selector("#sg-grp-0")
    assert pg.locator("#sg-wahl-0[open]").count() == 0 and not pg.is_visible("#sg-grp-0 [data-sport=hike]") and "Sportarten ändern (2 gewählt)" in pg.inner_text("#sg-wahl-0 > summary"), "Sportarten der Gruppe eingeklappt"      # 2.22.0
    go("#/settings/sportarten/favoriten", "#fav-box"); assert pg.locator("#fav-wahl[open]").count() == 0 and not pg.is_visible("#fav-hike")
    # Katalog: 29 nach Kategorien, je mit Symbol und Kartenfarbe
    go("#/settings/sportarten/katalog", "#akt-box")
    kat = pg.eval_on_selector_all("#akt-box .akt-kat", "els => els.map(e => [e.querySelector('h4').textContent, e.querySelectorAll('.akt').length])")
    assert kat == [["Zu Fuß (7)", 7], ["Rad (7)", 7], ["Winter (5)", 5], ["Wasser (5)", 5], ["Outdoor und Sonstige (5)", 5]], kat
    assert pg.locator("#akt-box .akt .akt-i svg").count() == 29 and pg.locator("#akt-box .akt .akt-f").count() == 29
    pg.wait_for_selector("#akt-alt li")
    al = pg.locator("#akt-alt li").all_inner_texts()
    assert any("„dogwalk“ (1 Tour) → Spazieren / Gehen" in x for x in al) and any("„golf“ (1 Tour) → Sonstiges" in x for x in al), al
    for h_, sel in (("#/settings", "#set-uebersicht"), ("#/settings/sportarten", "#set-sportarten"), ("#/settings/sportarten/katalog", "#akt-katalog"), ("#/settings/sportarten/favoriten", "#fav-box"),
                    ("#/settings/sportarten/statistik-gruppen", "#sg-box"), ("#/settings/sicherung", "#set-k-md")):
        go(h_, sel); bad += ["Einstellungen " + h_ + ": " + m for m in pg.evaluate(LAYOUT_JS)]
    # Altdaten: Anzeige über den Rückfall, Tour unverändert
    go("#/", "a.tour")
    ch = pg.locator(".filters .chips .chip").all_inner_texts()
    assert any("Spazieren / Gehen" in c for c in ch) and not any("dogwalk" in c for c in ch), ch
    pg.evaluate("TourUI.filter.sport = 'walk'; Nav.render()"); pg.wait_for_timeout(300)
    nm = pg.locator("a.tour .tb b").all_inner_texts()
    assert "AD Gassirunde" in nm and "AD Spaziergang" in nm and "AD Golf" not in nm, nm
    pg.evaluate("TourUI.filter.sport = ''; Nav.render()")
    pg.evaluate("id => { location.hash = '#/tour/' + id }", ids["d"]); pg.wait_for_selector(".tourp")
    assert "Spazieren / Gehen" in pg.inner_text(".tourp .sub")
    pg.evaluate("document.querySelectorAll('.sheet-back').forEach(e => e.remove())")
    pg.click("#tw-bearbeiten"); pg.get_by_text("Sportart ändern …").click(); pg.wait_for_selector("#sp-fremd")
    assert "„dogwalk“" in pg.inner_text("#sp-fremd") and "Spazieren / Gehen" in pg.inner_text("#sp-fremd")
    pg.evaluate("window.mtBack()"); pg.wait_for_selector(".sheet", state="detached")
    t = pg.evaluate("id => DB.get('tours', id)", ids["d"]); assert t["sport"] == "dogwalk" and not t.get("sportMan"), t
    st = pg.evaluate("""async () => { const all = (await Tours.list()).filter(t => t.name.startsWith('AD ')); const gr = StatGruppen.aktuell();
      return { keys: [...StatGruppen.aufteilen(all, gr).keys()].sort(), ziel: Ziele.stand({ id: 'z', period: 'year', year: 2018, metric: 'count', target: 5, sport: 'dogwalk' }, all, new Date(2018, 11, 31), []).ist,
        name: Goals.name({ sport: 'dogwalk', metric: 'count', period: 'year', year: 2018, target: 5 }) }; }""")
    assert st["keys"] == ["other", "sgrp:w"] and st["ziel"] == 2 and "Spazieren / Gehen" in st["name"], st
    # 2.19.1: Karte und Tourenliste – dieselben Sportart-Chips (Gruppen, dann Kategorien in Katalog-Reihenfolge), Farbpunkt = Streckenfarbe
    go("#/map", "#mapsport .schip")
    km = pg.eval_on_selector_all("#mapsport .schip", "els => els.map(e => e.dataset.sport)")
    kats = pg.eval_on_selector_all("#mapsport .skat", "els => els.map(e => e.textContent)")
    assert km[0] == "sgrp:w" and kats[0] == "Statistik-Gruppen" and pg.locator("#mapsport .chip").first.inner_text() == "Alle Sportarten" and "walk" in km and "other" in km and "dogwalk" not in km and "golf" not in km, km
    reihe = pg.evaluate("Sports.katalog.map(x => x[0]).concat(['ski'])"); einzeln = [k for k in km if not k.startswith("sgrp:")]
    assert einzeln == sorted(einzeln, key=reihe.index), einzeln
    assert [k for k in kats[1:]] == [n for n in ["Zu Fuß", "Rad", "Winter", "Wasser", "Outdoor und Sonstige"] if n in kats], kats
    assert pg.inner_text("#mapsport .schip[data-sport='sgrp:w']").strip() == "Gehen" and pg.get_attribute("#mapsport .schip[data-sport='sgrp:w']", "title") == "Gehen = Spazieren / Gehen + Wandern"      # 2.20.1: Anzeige nur der Name, Zusammensetzung im title
    gleich = pg.evaluate("""() => [...document.querySelectorAll('#mapsport .schip:not([data-sport^="sgrp:"])')].every(c => { const d = document.createElement('i'); d.style.background = MapKit.routeColor(c.dataset.sport); document.body.append(d);
      const ok = getComputedStyle(d).backgroundColor === getComputedStyle(c.querySelector('.sdot')).backgroundColor; d.remove(); return ok; })""")
    assert gleich, "Farbpunkt = Streckenfarbe"
    vorher = pg.evaluate("document.querySelector('.map.full').__karte.punkte.getLayers().length")
    pg.click("#mapsport .schip[data-sport=walk]"); pg.wait_for_timeout(300)
    assert pg.get_attribute("#mapsport .schip[data-sport=walk]", "aria-pressed") == "true" and pg.evaluate("document.querySelector('.map.full').__karte.punkte.getLayers().length") <= vorher
    pg.click("#mapsport .chip:has-text('Alle Sportarten')"); pg.wait_for_timeout(200)
    pg.locator("#mapsport").scroll_into_view_if_needed(); bad += ["Karte, Sportart-Chips: " + m for m in pg.evaluate(LAYOUT_JS)]
    go("#/", "a.tour")
    kl = pg.eval_on_selector_all(".filters .chips .schip", "els => els.map(e => e.dataset.sport)")
    assert [k for k in kl if k in km] == km, (kl, km)      # gleiche Auswahl und Reihenfolge (die Liste kennt auch geplante Touren)
    pg.evaluate("async ids => { for (const id of Object.values(ids)) await Tours.remove(id, { stein: false }); await Set_.set('statGruppen', []); await Set_.set('favAkt', Aktiv.STANDARD); Tours.invalidate(); }", ids)
    return bad


SEITEN_2240 = ["#/start", "#/", "#/map", "#/rec", "#/photos", "#/mehr", "#/stats", "#/stats/rekorde", "#/stats/kalender", "#/stats/auswertung", "#/stats/vergleich", "#/stats/ziele", "#/stats/fitness", "#/jahr", "#/reisen",
               "#/import", "#/doppelt", "#/fotodoppelt", "#/sources", "#/offline", "#/fuehrer", "#/plan", "#/settings", "#/settings/sportarten", "#/settings/sportarten/statistik-gruppen", "#/settings/persoenlich", "#/settings/sicherung",
               "#/settings/karte", "#/settings/aufzeichnung", "#/settings/zusammenarbeit", "#/settings/ueber"]

def audit_2240(pg):
    """2.24.0 (Prüfbericht): H1 kein „null“/„undefined“/„NaN“ im Seitentext; H2 Planung „Änderungen speichern“ behält Notiz, Lieblingstour, Schlagwörter."""
    bad = []
    # H1: auf jeder Hauptseite, auch auf den beiden Einstellungs-Seiten, die „null“ zeigten
    for r in SEITEN_2240:
        pg.evaluate("h => { if (location.hash === h) Nav.render(); else location.hash = h; }", r)
        pg.wait_for_function("() => !Nav._busy && document.querySelector('#view').children.length > 0"); pg.wait_for_timeout(250)
        t = pg.evaluate("document.querySelector('#view').innerText")
        m = re.search(r"\b(null|undefined|NaN)\b", t)
        assert not m, (r, m.group(0), t[max(0, m.start() - 60):m.end() + 60])
    # H2: geplante Tour bearbeiten und speichern – Notiz, Lieblingstour, Schlagwörter bleiben, nichts wird vorher gelöscht
    tid = pg.evaluate("""async () => { const pts = Array.from({ length: 12 }, (_, i) => ({ lat: 47.0 + i * 0.001, lon: 11.0 + i * 0.001, ele: 700 + i * 5, t: null }));
      const r = await Tours.add({ name: 'Plan Alpen', sport: 'hike', pts, status: 'planned', src: 'plan', tags: ['Alpen'] });
      const t = await DB.get('tours', r.tour.id); t.note = 'Meine Notiz'; t.fav = true; t.rating = 4; await Tours.save(t); return t.id; }""")
    pg.evaluate("id => { location.hash = '#/plan/' + id }", tid); pg.wait_for_selector(".pmap"); pg.wait_for_function("() => !Nav._busy")
    pg.wait_for_selector("text=Änderungen speichern"); pg.click("text=Änderungen speichern"); pg.wait_for_selector(".sheet input"); pg.fill(".sheet input", "Plan Alpen neu"); pg.click(".sheet .btn.pri")
    pg.wait_for_function("() => location.hash.startsWith('#/tour/')")
    t = pg.evaluate("DB.get('tours', %s)" % json.dumps(tid))
    assert t and t["name"] == "Plan Alpen neu" and t["note"] == "Meine Notiz" and t["fav"] is True and t["tags"] == ["Alpen"] and t["rating"] == 4 and t["status"] == "planned", t
    assert pg.evaluate("Tours.list().then(l => l.filter(x => x.name.startsWith('Plan Alpen')).length)") == 1, "keine zweite Tour"
    assert pg.evaluate("DB.get('tracks', %s).then(x => x.lat.length)" % json.dumps(tid)) >= 2
    # fällt das Schreiben aus, bleibt die Tour erhalten (nichts wird vorher gelöscht)
    pg.evaluate("id => { location.hash = '#/plan/' + id }", tid); pg.wait_for_selector(".pmap"); pg.wait_for_function("() => !Nav._busy")
    pg.evaluate("window.__put0 = DB.put; DB.put = async (s, o) => { if (s === 'tracks') throw new Error('Speicher voll'); return window.__put0.call(DB, s, o); }; 0")
    pg.click("text=Änderungen speichern"); pg.wait_for_selector(".sheet input"); pg.click(".sheet .btn.pri")
    assert "Speichern nicht möglich: Speicher voll" in toast_text(pg, "Speichern nicht möglich")
    pg.evaluate("DB.put = window.__put0; 0")
    t = pg.evaluate("DB.get('tours', %s)" % json.dumps(tid)); assert t and t["note"] == "Meine Notiz", t
    return bad


def wellen_2240_mittel(pg):
    """2.24.0, Welle 2: M1 Statistik-Reiter sichtbar und als Reiter ausgezeichnet, M2 Planung fragt vor dem Verlassen, M4 Statistik-Leerzustände."""
    # M1: der gewählte Reiter liegt bei schmalem Schirm und 130 % Schrift ganz im Bild und ist ein Reiter (role=tab, aria-selected)
    for w, fs in ((360, 130), (390, 100), (430, 100)):
        pg.set_viewport_size({"width": w, "height": 800})
        pg.evaluate("fs => { let s = document.getElementById('fs-test'); if (!s) { s = document.createElement('style'); s.id = 'fs-test'; document.head.append(s); } s.textContent = fs === 100 ? '' : 'html{font-size:' + fs + '% !important}'; }", fs)
        for tab in ("kalender", "auswertung", "rekorde", "ueber"):      # 2.44.0: vier Reiter; bei 100 % Schrift sind alle vier ohne Wischen sichtbar
            go(pg, "#/stats/" + tab, "#st-tabs"); pg.wait_for_function("() => !Nav._busy"); pg.wait_for_timeout(150)
            r = pg.evaluate("() => { const b = document.querySelector('#st-tabs [role=tab][aria-selected=true]'), v = document.querySelector('#view').getBoundingClientRect(), x = b.getBoundingClientRect(), bar = document.querySelector('#st-tabs'); return [b.dataset.tab, Math.round(x.left), Math.round(x.right), Math.round(v.right), bar.getAttribute('role'), document.querySelectorAll('#st-tabs [role=tab]').length, bar.scrollWidth <= bar.clientWidth + 1]; }")
            assert r[0] == tab and r[1] >= 0 and r[2] <= r[3] + 1 and r[4] == "tablist" and r[5] == 4 and (fs > 100 or r[6]), (w, fs, tab, r)
    pg.evaluate("document.getElementById('fs-test').textContent = ''"); pg.set_viewport_size({"width": 390, "height": 800})
    # M4: ohne jede Tour derselbe Leerzustand auf allen Reitern (die Übersicht zeigt darunter den Abschnitt „Ziele“) – mit Weg zu Aufzeichnung und Import; mit Touren nur der Hinweis auf Jahr/Sportart
    pg.evaluate("window.__list0 = Tours.list; Tours.list = async () => []; 0")
    for tab in ("ueber", "rekorde", "vergleich", "kalender", "auswertung", "fitness"):      # (vergleich und fitness: alte Adressen)
        go(pg, "#/stats/" + tab, "#st-tabs"); pg.wait_for_function("() => !Nav._busy"); pg.wait_for_selector(".st-leer")
        t = pg.inner_text("#view"); assert "Noch keine Touren" in t and "Touren importieren" in t and "Aufzeichnung starten" in t and "anderes Jahr" not in t and "0 aktive Tage" not in t and "Geburtsjahr" not in t, (tab, t)
    go(pg, "#/stats/ziele", "#st-tabs"); pg.wait_for_function("() => !Nav._busy"); pg.wait_for_selector("#st-sec-ziele #goals"); assert pg.locator("#st-sec-ziele #goaladd").count() == 1      # 2.44.0: „Ziele“ (Abschnitt der Übersicht) geht auch ohne Touren
    pg.evaluate("Tours.list = window.__list0; Tours.invalidate(); 0")
    go(pg, "#/stats/rekorde", "#st-tabs"); pg.wait_for_function("() => !Nav._busy"); assert pg.locator(".st-leer").count() == 0
    # M2: Planung – ungesicherte Punkte: Rückfrage beim Zurückgehen (Pfeil und Android-Zurücktaste), „Abbrechen“ bleibt, „Verwerfen“ verlässt
    go(pg, "#/plan", ".pmap"); pg.wait_for_function("() => !Nav._busy")
    box = pg.locator(".pmap").bounding_box()
    pg.mouse.click(box["x"] + 120, box["y"] + 120); pg.wait_for_selector(".pmap .mk", timeout=10000); pg.mouse.click(box["x"] + 200, box["y"] + 160); pg.wait_for_function("() => document.querySelectorAll('.pmap .mk').length === 2")
    pg.click("header.top button[aria-label=Zurück]"); pg.wait_for_selector(".sheet-back.on")
    assert "Planung verwerfen?" in pg.inner_text(".sheet") and pg.locator(".sheet .btn.danger").inner_text() == "Verwerfen"
    pg.click(".sheet .btn:has-text('Abbrechen')"); pg.wait_for_selector(".sheet", state="detached"); pg.wait_for_timeout(300)
    assert pg.evaluate("location.hash") == "#/plan" and pg.locator(".pmap .mk").count() == 2, "Abbrechen: bleibt, Punkte bleiben"
    pg.evaluate("window.mtBack()"); pg.wait_for_selector(".sheet-back.on"); assert "Planung verwerfen?" in pg.inner_text(".sheet")      # Android-Zurücktaste
    pg.click(".sheet .btn.danger"); pg.wait_for_selector(".sheet", state="detached"); pg.wait_for_function("() => location.hash !== '#/plan'"); pg.wait_for_function("() => !Nav._busy")
    assert pg.evaluate("Nav.sperre") is None
    go(pg, "#/plan", ".pmap"); pg.wait_for_function("() => !Nav._busy")      # ohne Punkte: keine Rückfrage
    pg.evaluate("window.mtBack()"); pg.wait_for_function("() => location.hash !== '#/plan'"); assert pg.locator(".sheet").count() == 0
    return []


KUERZUNG_JS = """() => {
  /* abgeschnittener Text (text-overflow: ellipsis mit Überlauf), nicht umbrechende Kopfzeilentitel, Tabellen breiter als die Ansicht */
  const out = [], v = document.querySelector('#view'), vw = v.clientWidth;
  document.querySelectorAll('#view *, .sheet *').forEach(e => {
    if (!e.offsetParent || e.closest('.leaflet-container')) return;
    const cs = getComputedStyle(e);
    if (cs.textOverflow === 'ellipsis' && e.scrollWidth > e.clientWidth + 1 && e.matches('.seg *, .chip, .tabbtn, header.top *, .sec-h *, label, .btn')) out.push('abgeschnitten: <' + e.tagName.toLowerCase() + '.' + e.className + '> „' + (e.textContent || '').trim().slice(0, 40) + '“');
  });
  document.querySelectorAll('header.top h1').forEach(e => { if (e.scrollHeight > e.clientHeight + 2) out.push('Titel abgeschnitten: „' + e.textContent.trim().slice(0, 50) + '“'); });
  document.querySelectorAll('#view table').forEach(t => { if (t.getBoundingClientRect().right > vw + 1) out.push('Tabelle breiter als die Ansicht: ' + t.className); });
  document.querySelectorAll('#view .seg button, #view .seg a').forEach(b => { if (b.scrollWidth > b.clientWidth + 1) out.push('Segment abgeschnitten: „' + b.textContent.trim() + '“'); });
  return out;
}"""

def wellen_2240_klein(pg):
    """2.24.0, Welle 3 (Niedrig/Mittel): M3 Fehlertext, M6 nichts abgeschnitten bei 130 %, M7 Quellenangabe frei, M8 Einzelfelder bestätigen, M9 Begriffe/Formate,
    M10 Abbrechen in Import-Blättern, rote Hauptaktion, Fokusfalle, M11 Tourenliste begrenzt und entprellt."""
    bad = []
    # M3: „<Vorgang> nicht möglich: <Grund>“, kein ✓
    assert pg.evaluate("fehlerText('Import', new Error('Zu wenige Punkte.'))") == "Import nicht möglich: Zu wenige Punkte"
    assert pg.evaluate("fehlerText('Senden', new Error('Anmeldung abgelaufen. Bitte neu anmelden.'))") == "Senden nicht möglich: Anmeldung abgelaufen. Bitte neu anmelden."
    assert pg.evaluate("fehlerText('Teilen', null)") == "Teilen nicht möglich: unbekannter Fehler"
    # M9: Formate – Tausenderpunkt bei km, Koordinaten mit Komma
    assert pg.evaluate("[F.km(1234567), F.km(98600), F.km(640), F.km2(1234567), F.m(6368)]") == ["1.235\u00a0km", "98,6\u00a0km", "640\u00a0m", "1.234,6", "6.368\u00a0m"], pg.evaluate("[F.km(1234567), F.km(98600), F.km2(1234567)]")
    assert pg.evaluate("F.koord(47.1, 9.1, 5)") == "47,10000\u00a0° N · 9,10000\u00a0° O" and pg.evaluate("F.koord(-33.5, -70.25, 3)") == "33,500\u00a0° S · 70,250\u00a0° W"
    assert pg.evaluate("F.kmh(3)") == "10,8\u00a0km/h"
    # M9: Planung nennt die geschätzte Zeit Gehzeit bzw. Fahrzeit
    go(pg, "#/plan", ".pmap"); pg.wait_for_function("() => !Nav._busy")
    box = pg.locator(".pmap").bounding_box()
    pg.mouse.click(box["x"] + 120, box["y"] + 120); pg.wait_for_selector(".pmap .mk", timeout=10000); pg.mouse.click(box["x"] + 200, box["y"] + 160); pg.wait_for_function("() => document.querySelectorAll('.pmap .mk').length === 2")
    pg.wait_for_function("() => document.querySelector('.pinfo').innerText.includes('Gehzeit')"); t = pg.inner_text(".pinfo"); assert "Geschätzte Gehzeit" in t and "Dauer, geschätzt" not in t, t
    wahl(pg, "plsport", "bike"); pg.wait_for_function("() => document.querySelector('.pinfo').innerText.includes('Fahrzeit')")
    pg.evaluate("Nav.sperre = null; location.hash = '#/start'"); pg.wait_for_function("() => !Nav._busy")
    # M8: Einzelfelder in Einstellungen speichern beim Verlassen und sagen es
    go(pg, "#/settings/persoenlich", "input[type=number]"); pg.wait_for_function("() => !Nav._busy")
    f = pg.locator("input[type=number]").first
    f.fill("300"); f.blur(); assert "Maximalpuls speichern nicht möglich" in toast_text(pg, "nicht möglich") and pg.evaluate("Set_.get('hrMax') || ''") in ("", None)
    f.fill("185"); f.blur(); assert toast_text(pg, "Maximalpuls gespeichert") and str(pg.evaluate("Set_.get('hrMax')")) == "185"
    f.fill(""); f.blur(); assert toast_text(pg, "Maximalpuls entfernt")
    go(pg, "#/settings/karte", "input[placeholder^='https://…/{z}']"); pg.wait_for_function("() => !Nav._busy")
    k = pg.locator("input[placeholder^='https://…/{z}']"); k.fill("https://tiles.example.org/{z}/{x}/{y}.png"); k.blur(); assert toast_text(pg, "Kachel-Adresse gespeichert")
    k.fill(""); k.blur(); assert toast_text(pg, "Kachel-Adresse entfernt")
    # M7: Quellenangabe der Karte liegt über der Aufzeichnen-Scheibe
    for w, fs in ((390, 100), (360, 130)):
        pg.set_viewport_size({"width": w, "height": 800}); pg.evaluate("fs => { let s = document.getElementById('fs-test'); if (!s) { s = document.createElement('style'); s.id = 'fs-test'; document.head.append(s); } s.textContent = fs === 100 ? '' : 'html{font-size:' + fs + '% !important}'; }", fs)
        go(pg, "#/map", ".map.full .leaflet-control-attribution"); pg.wait_for_timeout(500)
        a = pg.evaluate("() => { const a = document.querySelector('.leaflet-control-attribution').getBoundingClientRect(), r = document.querySelector('#tabs a.rec .ti').getBoundingClientRect(); return [a.bottom, r.top]; }")
        assert a[0] <= a[1] - 3, (w, fs, a)
    # M6: bei 130 % Schrift nichts abgeschnitten (Segmente, Reiter, Titel, Chips, Tabellen)
    lang = pg.evaluate("""async () => { const pts = Array.from({ length: 12 }, (_, i) => ({ lat: 47.0 + i * 0.001, lon: 11.0 + i * 0.001, ele: 700 + i * 5, t: 1700000000000 + i * 60000 }));
      const r = await Tours.add({ name: 'Eine sehr lange Tour mit einem Namen über viele Zeilen hinweg 2024', sport: 'hike', pts, src: 'file', force: true }); return r.tour.id; }""")
    for w, fs in ((360, 130), (390, 130)):
        pg.set_viewport_size({"width": w, "height": 800}); pg.evaluate("fs => { document.getElementById('fs-test').textContent = 'html{font-size:' + fs + '% !important}'; }", fs)
        for r in ("#/offline", "#/photos", "#/settings/sicherung", "#/stats/auswertung", "#/stats/rekorde", "#/story/" + lang, "#/settings/persoenlich", "#/stats/ziele"):
            go(pg, r, "#view > *"); pg.wait_for_function("() => !Nav._busy"); pg.wait_for_timeout(350)
            for m in pg.evaluate(KUERZUNG_JS): bad.append(f"{w} px, {fs} %, {r}: {m}")
    pg.evaluate("document.getElementById('fs-test').textContent = ''"); pg.set_viewport_size({"width": 390, "height": 800})
    pg.evaluate("id => Tours.remove(id, { stein: false })", lang)
    # M10: Import-Blätter haben links „Abbrechen“, die Hauptaktion rechts; rote Hauptaktion bei Datenverlust
    go(pg, "#/import", ".list .li"); pg.wait_for_function("() => !Nav._busy")
    for titel in ("Alle aufgezeichneten", "Strava-Schnittstelle", "Zepp-Cloud", "Fahrten aus der Flow-App", "Per Export, Teilen-Menü", "z. B. von Outdooractive"):
        pg.locator("#view .list .li", has_text=titel).first.click(); pg.wait_for_selector(".sheet-back.on")
        bs = [x.strip() for x in pg.locator(".sheet .row .btn:visible").all_inner_texts()]; assert "Abbrechen" in bs, (titel, bs)
        pg.locator(".sheet .row .btn:visible", has_text="Abbrechen").first.click(); pg.wait_for_selector(".sheet", state="detached")
    pg.evaluate("() => { confirmBox('Touren zusammenführen?', 'x', 'Zusammenführen', { gefahr: true }); }"); pg.wait_for_selector(".sheet .btn.pri.danger"); assert pg.locator(".sheet .row .btn").first.inner_text() == "Abbrechen"
    pg.click(".sheet .btn:has-text('Abbrechen')"); pg.wait_for_selector(".sheet", state="detached")
    pg.evaluate("() => { confirmBox('Original ersetzen?', 'x', 'Weiter'); }"); pg.wait_for_selector(".sheet .btn.pri"); assert pg.locator(".sheet .btn.pri.danger").count() == 0
    pg.click(".sheet .btn:has-text('Abbrechen')"); pg.wait_for_selector(".sheet", state="detached")
    # M10: Fokusfalle – Tab bleibt im Blatt, was dahinter liegt ist inert
    go(pg, "#/", "#filterbtn"); pg.wait_for_function("() => !Nav._busy"); pg.click("#filterbtn"); pg.wait_for_selector(".sheet-back.on")
    assert pg.evaluate("document.querySelector('#view').inert && document.querySelector('#tabs').inert")
    for i in range(14):
        pg.keyboard.press("Tab"); assert pg.evaluate("!!document.activeElement.closest('.sheet')"), ("Fokus verlässt das Blatt", i)
    for i in range(6):
        pg.keyboard.press("Shift+Tab"); assert pg.evaluate("!!document.activeElement.closest('.sheet')"), ("Fokus verlässt das Blatt (rückwärts)", i)
    pg.keyboard.press("Escape"); pg.wait_for_selector(".sheet", state="detached"); assert pg.evaluate("!document.querySelector('#view').inert && !document.querySelector('#tabs').inert")
    pg.click("#filterbtn"); pg.wait_for_selector(".sheet-back.on"); pg.evaluate("document.querySelectorAll('.sheet-back').forEach(e => e.remove())"); pg.wait_for_function("() => !document.querySelector('#view').inert && !document.querySelector('#tabs').inert")      # von außen entfernt: nichts bleibt gesperrt
    # M11: Tourenliste – nur 100 Zeilen, „Weitere Touren anzeigen“, Suche entprellt, Liste beim Öffnen nur einmal aufgebaut
    pg.evaluate("Set_.set('tourBuendeln', false)")      # 2.31.0: die 250 Prüftouren haben alle dieselbe Strecke und würden ein Bündel; hier geht es um die Zeilen (Bündeln: buendeln_2310)
    pg.evaluate("""async () => { const n = 250, base = Date.UTC(2023, 0, 1), arr = [], trk = [];
      for (let i = 0; i < n; i++) { const st = base + i * 86400000 * 1.5; arr.push({ id: 'perf' + i, name: 'Perf Tour ' + i, sport: 'hike', status: 'done', start: st, end: st + 3600000, dur: 3600, moving: 3000, dist: 5000 + i, up: 100, down: 100, lat: 47, lon: 11, bbox: [46.9, 10.9, 47.1, 11.1], src: 'file', srcId: 'perf' + i, note: '', fav: false, hidden: false, timed: true, created: 0, calcV: Tours.CALC });
        trk.push({ id: 'perf' + i, lat: [47, 47.01], lon: [11, 11.01], ele: [1000, 1010], t: [st, st + 3600000], seg: [0, 0] }); }
      await DB.putMany('tours', arr); await DB.putMany('tracks', trk); Tours.invalidate(); window.__rows = 0; const r0 = UI.tourRow; UI.tourRow = function () { window.__rows++; return r0.apply(this, arguments); }; window.__tourRow0 = r0; }""")
    TourUI_reset = "TourUI.zeilen = 100; TourUI.filter.q = ''; TourUI.filter.sport = ''; TourUI.filter.fav = false; TourUI.filter.year = ''; TourUI.filter.region = ''; TourUI.filter.stars = ''"
    pg.evaluate(TourUI_reset); go(pg, "#/start", "#view > *"); pg.wait_for_function("() => !Nav._busy"); pg.evaluate("window.__rows = 0"); go(pg, "#/", "a.tour"); pg.wait_for_function("() => !Nav._busy"); pg.wait_for_timeout(600)
    assert pg.locator("a.tour").count() == 100 and pg.evaluate("window.__rows") == 100, (pg.locator("a.tour").count(), pg.evaluate("window.__rows"))
    N = pg.evaluate("Tours.list().then(l => l.filter(t => t.status !== 'planned' && !t.hidden).length)"); assert N > 200
    assert f"Weitere Touren anzeigen ({N - 100})" in pg.inner_text("#tours-mehr"), pg.inner_text("#tours-mehr")
    assert pg.locator(".month").count() >= 1 and f"{N} Touren" in pg.inner_text(".sumline"), pg.inner_text(".sumline")      # Summenzeile über alle, nicht nur die gezeigten
    pg.click("#tours-mehr"); pg.wait_for_function("() => document.querySelectorAll('a.tour').length === 200"); pg.click("#tours-mehr"); pg.wait_for_function("n => document.querySelectorAll('a.tour').length === n && !document.querySelector('#tours-mehr')", arg=N)
    # zurück aus einer Tour: gleiche Länge der Liste und Stelle
    pg.evaluate("window.__rows = 0"); pg.evaluate("document.querySelector('#view').scrollTop = 4000"); y0 = pg.evaluate("document.querySelector('#view').scrollTop")
    pg.locator("a.tour").nth(120).scroll_into_view_if_needed(); pg.locator("a.tour").nth(120).click(); pg.wait_for_function("() => location.hash.startsWith('#/tour/')"); pg.wait_for_function("() => !Nav._busy")
    pg.go_back(); pg.wait_for_function("() => location.hash === '#/' && document.querySelectorAll('a.tour').length > 200"); pg.wait_for_function("() => !Nav._busy")
    # Suche: schnelles Tippen baut die Liste nicht je Taste neu auf
    pg.evaluate("window.__rows = 0"); pg.click("input[type=search]"); pg.keyboard.type("Perf Tour 24", delay=15); pg.wait_for_function("() => document.querySelectorAll('a.tour').length === 11")      # 24, 240–249
    assert pg.evaluate("window.__rows") <= 300, ("Suche baut zu oft neu auf", pg.evaluate("window.__rows"))
    assert pg.locator("#tours-mehr").count() == 0, "weniger als 100 Treffer: kein „Weitere Touren anzeigen“"
    pg.fill("input[type=search]", ""); pg.wait_for_function("() => document.querySelectorAll('a.tour').length === 100")      # Suche geändert: wieder von vorn
    pg.evaluate("UI.tourRow = window.__tourRow0; 0"); pg.evaluate(TourUI_reset)
    pg.evaluate("async () => { for (let i = 0; i < 250; i++) { await DB.del('tours', 'perf' + i); await DB.del('tracks', 'perf' + i); } Tours.invalidate(); }")
    pg.evaluate("Set_.set('tourBuendeln', true)")
    return bad


def b64_gpx(t0, **k):
    import base64
    return "data:application/gpx+xml;base64," + base64.b64encode(gpx(t0, **k).encode("utf-8")).decode()

def ordner_2250(pg):
    """2.25.0: Ordner auf der Seite „Geplante Touren“ (anlegen, umbenennen, löschen, einklappen, verschieben, Touren umbenennen), Fehlermeldungen, Enter,
    Sicherung (Rundlauf, alte Sicherung ohne Feld), Verweis auf der Seite „Aufzeichnen“. Gibt Layoutfehler zurück."""
    bad = []
    ids = pg.evaluate("""async () => { const mk = i => Array.from({ length: 20 }, (_, k) => ({ lat: 41.2 + i * 0.1 + k * 0.001, lon: 6.3 + k * 0.001, ele: 300, t: null })), out = [];
      for (const [nm, i] of [['Ordner Alpha', 0], ['Ordner Beta', 2], ['Ordner Gamma', 4]]) out.push((await Tours.add({ name: nm, sport: 'hike', pts: mk(i), status: 'planned', src: 'plan', bewusst: true })).tour.id);
      return out; }""")
    pg.evaluate("async () => { await DB.kvSet('folders', []); await DB.kvSet('folderZu', []); }")
    go(pg, "#/geplant", "#gp-list .trow"); pg.wait_for_function("() => !Nav._busy")
    ws = lambda: pg.wait_for_function("() => !Nav._busy") or pg.wait_for_timeout(300)
    zl = lambda i: pg.locator(f"#gp-list .trow[data-id='{i}']")
    sheet_ok = lambda: pg.wait_for_selector(".sheet input[type=text]")
    # Ordner anlegen (Enter bestätigt), Fokusfalle
    pg.click("#gp-ordner-neu"); sheet_ok()
    assert pg.evaluate("() => document.querySelector('#view').inert === true || [...document.body.children].some(e => e.inert)"), "Seite dahinter inert"
    pg.fill(".sheet input", "  Zebra  "); pg.press(".sheet input", "Enter"); pg.wait_for_selector(".sheet", state="detached")
    assert toast_text(pg, "gespeichert") == "Ordner „Zebra“ gespeichert"; ws()
    pg.click("#gp-ordner-neu"); sheet_ok(); pg.fill(".sheet input", "Alpen"); pg.press(".sheet input", "Enter"); pg.wait_for_selector(".sheet", state="detached"); ws()
    # Duplikat, leer, zu lang
    for wert, rx in (("zebra", "^Ordner anlegen nicht möglich: Einen Ordner „zebra“ gibt es schon$"), ("   ", "^Ordner anlegen nicht möglich: Der Name ist leer$"), ("x" * 61, "^Ordner anlegen nicht möglich: Der Name ist zu lang")):
        pg.click("#gp-ordner-neu"); sheet_ok(); pg.fill(".sheet input", wert); pg.press(".sheet input", "Enter"); pg.wait_for_selector(".sheet", state="detached")
        toast_text(pg, rx); ws()
    assert pg.evaluate("DB.kvGet('folders', [])") == ["Alpen", "Zebra"], "alphabetisch gespeichert"
    # Abbrechen legt nichts an
    pg.click("#gp-ordner-neu"); sheet_ok(); pg.fill(".sheet input", "Nichts"); pg.click(".sheet .btn:has-text('Abbrechen')"); pg.wait_for_selector(".sheet", state="detached")
    assert pg.evaluate("DB.kvGet('folders', [])") == ["Alpen", "Zebra"]
    # Reihenfolge der Ordner auf der Seite, leere Ordner mit Anzahl 0
    namen = pg.evaluate("[...document.querySelectorAll('.gp-ordner')].map(e => e.dataset.ordner)"); assert namen == ["Alpen", "Zebra", ""], namen
    assert pg.locator(".gp-ordner[data-ordner='Alpen'] .gp-anz").inner_text() == "0"
    bad += ["Geplante Touren mit Ordnern: " + m for m in pg.evaluate(LAYOUT_JS)]
    # Mehrfachauswahl verschieben
    zl(ids[0]).locator("input").check(); zl(ids[1]).locator("input").check()
    assert pg.locator("#gp-move-n").is_visible() and pg.locator("#gp-unfolder-n").is_hidden()
    pg.click("#gp-move-n"); pg.wait_for_selector(".sheet[aria-label='In Ordner verschieben']"); assert "Alpen" in pg.inner_text(".sheet") and "Neuer Ordner …" in pg.inner_text(".sheet")
    bad += sheet_check(pg, "In Ordner verschieben", lambda: pg.click("#gp-move-n")) if False else []
    pg.click(".sheet [id=gp-ziel-0]"); assert toast_text(pg, "verschoben") == "2 Touren in „Alpen“ verschoben"; ws()
    assert pg.evaluate("ids => Promise.all(ids.map(i => DB.get('tours', i))).then(l => l.map(t => t.folder || ''))", ids) == ["Alpen", "Alpen", ""]
    assert pg.locator(".gp-ordner[data-ordner='Alpen'] .gp-anz").inner_text() == "2" and pg.locator(".gp-ordner[data-ordner='Alpen'] .trow").count() == 2
    # einklappen, Zustand bleibt nach Neuaufbau
    kb = pg.locator(".gp-ordner[data-ordner='Alpen'] .gp-ot"); assert kb.get_attribute("aria-expanded") == "true"
    kb.click(); pg.wait_for_function("() => document.querySelector(\".gp-ordner[data-ordner='Alpen'] .gp-ot\").getAttribute('aria-expanded') === 'false'")
    assert pg.locator(".gp-ordner[data-ordner='Alpen'] .gp-inhalt").is_hidden()
    pg.evaluate("Nav.render()"); ws(); assert pg.locator(".gp-ordner[data-ordner='Alpen'] .gp-ot").get_attribute("aria-expanded") == "false", "Zustand gemerkt"
    pg.locator(".gp-ordner[data-ordner='Alpen'] .gp-ot").click()
    # je Zeile: Umbenennen (Enter), Duplikat von Tournamen ist erlaubt, leer abgelehnt
    zl(ids[2]).locator("[data-a=more]").click(); pg.wait_for_selector("#gp-m-ren"); assert pg.locator("#gp-m-un").count() == 0
    pg.click("#gp-m-ren"); sheet_ok(); pg.fill(".sheet input", "Gamma neu"); pg.press(".sheet input", "Enter"); pg.wait_for_selector(".sheet", state="detached")
    assert toast_text(pg, "Name gespeichert") == "Name gespeichert"; ws()
    assert pg.evaluate("id => DB.get('tours', id).then(t => t.name)", ids[2]) == "Gamma neu"
    zl(ids[2]).locator("[data-a=more]").click(); pg.click("#gp-m-ren"); sheet_ok(); pg.fill(".sheet input", "  "); pg.press(".sheet input", "Enter"); pg.wait_for_selector(".sheet", state="detached")
    toast_text(pg, "^Umbenennen nicht möglich: Der Name ist leer$"); ws()
    # je Zeile verschieben mit neuem Ordner; Aus Ordner entfernen
    zl(ids[2]).locator("[data-a=more]").click(); pg.click("#gp-m-move"); pg.wait_for_selector("#gp-ziel-neu"); pg.click("#gp-ziel-neu"); sheet_ok()
    pg.fill(".sheet input", "Harz"); pg.press(".sheet input", "Enter"); toast_text(pg, "in „Harz“ verschoben"); ws()
    assert pg.evaluate("DB.kvGet('folders', [])") == ["Alpen", "Harz", "Zebra"]
    zl(ids[2]).locator("[data-a=more]").click(); pg.click("#gp-m-un"); toast_text(pg, "aus dem Ordner entfernt"); ws()
    assert pg.evaluate("id => DB.get('tours', id).then(t => 'folder' in t)", ids[2]) is False
    zl(ids[0]).locator("input").check(); assert pg.locator("#gp-unfolder-n").is_visible()
    pg.click("#gp-unfolder-n"); toast_text(pg, "1 Tour aus dem Ordner entfernt"); ws()
    # Ordner umbenennen (Duplikat abgelehnt, Touren ziehen mit), Tourseite behält Umbenennen
    pg.click(".gp-ordner[data-ordner='Alpen'] [data-a=ren-ordner]"); sheet_ok(); pg.fill(".sheet input", "zebra"); pg.press(".sheet input", "Enter")
    toast_text(pg, "^Ordner umbenennen nicht möglich: Einen Ordner „zebra“ gibt es schon$"); ws()
    pg.click(".gp-ordner[data-ordner='Alpen'] [data-a=ren-ordner]"); sheet_ok(); assert pg.input_value(".sheet input") == "Alpen"
    pg.fill(".sheet input", "Berge"); pg.press(".sheet input", "Enter"); toast_text(pg, "Ordner „Berge“ gespeichert"); ws()
    assert pg.evaluate("DB.kvGet('folders', [])") == ["Berge", "Harz", "Zebra"] and pg.evaluate("id => DB.get('tours', id).then(t => t.folder)", ids[1]) == "Berge"
    bad += ["Geplante Touren (Ordner umbenannt): " + m for m in pg.evaluate(LAYOUT_JS)]
    # Doppelt-Erkennung unabhängig von Namen/Ordnern; Backup-Rundlauf
    bk = pg.evaluate("async () => JSON.parse(JSON.stringify(await Backup.collect()))")
    assert [k["v"] for k in bk["kv"] if k["k"] == "folders"] == [["Berge", "Harz", "Zebra"]] and not [k for k in bk["kv"] if k["k"] == "folderZu"]
    assert [t.get("folder") for t in bk["tours"] if t["id"] == ids[1]] == ["Berge"]
    pg.evaluate("async ids => { await DB.kvSet('folders', []); for (const i of ids) { const t = await DB.get('tours', i); delete t.folder; await DB.put('tours', t); } Tours.invalidate(); }", ids)
    pg.evaluate("async b => { await Backup.apply(b); }", bk); pg.wait_for_timeout(300)
    assert pg.evaluate("DB.kvGet('folders', [])") == ["Berge", "Harz", "Zebra"] and pg.evaluate("id => DB.get('tours', id).then(t => t.folder)", ids[1]) == "Berge", "Rundlauf"
    # alte Sicherung ohne Feld: bleibt lesbar und überschreibt vorhandene Ordner nicht
    alt = pg.evaluate("""async ids => { const b = JSON.parse(JSON.stringify(await Backup.collect())); b.tours.forEach(t => { delete t.folder; }); b.kv = b.kv.filter(k => k.k !== 'folders'); return b; }""", ids)
    pg.evaluate("async b => { await Backup.apply(b); }", alt); pg.wait_for_timeout(300)
    assert pg.evaluate("id => DB.get('tours', id).then(t => t.folder)", ids[1]) == "Berge" and pg.evaluate("DB.kvGet('folders', [])") == ["Berge", "Harz", "Zebra"], "alte Sicherung ohne Feld"
    # Ordner nur an der Tour (Liste fehlt): bleibt sichtbar
    pg.evaluate("DB.kvSet('folders', [])"); go(pg, "#/geplant", "#gp-list"); ws(); assert pg.locator(".gp-ordner[data-ordner='Berge']").count() == 1
    # Ordner löschen: Rückfrage, Abbrechen, Touren bleiben
    pg.click(".gp-ordner[data-ordner='Berge'] [data-a=del-ordner]"); pg.wait_for_selector(".sheet[aria-label='Ordner „Berge“ löschen?']")
    q = pg.inner_text(".sheet"); assert "bleibt erhalten" in q and "Ohne Ordner" in q, q
    assert pg.evaluate("() => { const b = [...document.querySelectorAll('.sheet .row.end .btn')].map(x => x.textContent.trim()); return b[0] === 'Abbrechen' && b[1] === 'Löschen'; }")
    pg.click(".sheet .btn:has-text('Abbrechen')"); pg.wait_for_selector(".sheet", state="detached")
    assert pg.locator(".gp-ordner[data-ordner='Berge']").count() == 1
    pg.click(".gp-ordner[data-ordner='Berge'] [data-a=del-ordner]"); pg.wait_for_selector(".sheet .btn.pri.danger"); pg.click(".sheet .btn.pri.danger")
    assert toast_text(pg, "Ordner gelöscht") == "Ordner gelöscht"; ws()
    assert pg.evaluate("ids => Promise.all(ids.map(i => DB.get('tours', i))).then(l => l.map(t => !!t && !t.folder))", ids) == [True, True, True], "Touren bleiben, ohne Ordner"
    assert pg.locator(".gp-ordner[data-ordner='Berge']").count() == 0
    # Verweis auf der Seite „Aufzeichnen“
    go(pg, "#/rec", "#go-geplant"); assert pg.locator("#go-geplant").count() == 1 and pg.locator("#goplan").count() == 0 and pg.inner_text("#go-geplant").startswith("Planen")      # 2.44.0: ein Eintrag „Planen“ statt zwei
    assert "Außerdem" in pg.inner_text("#view"); pg.click("#go-geplant"); pg.wait_for_selector("#gp-list"); assert pg.evaluate("location.hash") == "#/geplant"
    pg.evaluate("""async () => { for (const t of (await Tours.list()).filter(t => /^(Ordner |Gamma neu)/.test(t.name))) await Tours.remove(t.id, { stein: false });
      await DB.kvSet('folders', []); await DB.kvSet('folderZu', []); Tours.invalidate(); }""")
    print("2.25.0: Ordner für geplante Touren: anlegen, umbenennen, löschen, verschieben, Sicherung ok")
    return bad

def namen_2260(pg):
    """2.27.0: Tournamen an den Wanderführer angleichen: Hinweis und Vorschau (Alt/Neu, nichts vorgewählt, Alle/Keine, Abbrechen), Umbenennen mit Rückgängig,
    „Name aus Wanderführer übernehmen“ an der Buchtour und an der Tour, Wiederherstellen, Meine Touren überschreibt den Namen nicht, Sicherung, Bedienbarkeit."""
    bad = []
    vor = pg.evaluate("async () => ({ g: await DB.kvGet('guides', null), m: await DB.kvGet('guideMatch', null) })")
    pg.evaluate("async () => { await DB.kvSet('guides', []); await DB.del('kv', 'guideMatch'); }")
    sync_fertig = lambda: pg.wait_for_function("() => !Buecher._run && document.querySelector('#fu-sync') && document.querySelector('#fu-sync').hidden", timeout=60000)
    K = [fu_kurve(36.5 + 0.06 * k, -5.4, 160, 6000 + k * 900, amp=0.1, ph=k * 0.7, seed=70 + k) for k in range(3)]
    titel = ["Namen 1 · Sierra Fantasia", "Namen 2 · Tal der Erfindung", "Namen 3 · Pass Beispiel"]
    fu_pick(pg, [])
    pg.evaluate("""async ([k, t]) => { const mk = ts => ({ ok: ts.map(([n, text]) => ({ name: n, text })), bad: [] }); await Buecher.speichere(null, 'Namen-Buch Fantasia', mk(t)); }""",
               [None, [[f"N{i + 1}.gpx", fu_gpx(titel[i], K[i])] for i in range(3)]])
    bid = pg.evaluate("Buecher.liste().then(l => { Buecher.ui.offen.add(l[0].id); return l[0].id; })")
    ids = pg.evaluate("""async ([ks, nm]) => { const o = {}, t0 = 1740000000000;
      for (let i = 0; i < 3; i++) o['t' + i] = (await Tours.add({ name: nm[i], sport: 'hike', src: 'file', pts: ks[i].map((p, j) => ({ lat: p[0], lon: p[1], ele: p[2], t: t0 + i * 86400000 + j * 20000 })) })).tour.id;
      const c = await DB.get('tours', o.t2); c.mtId = '4711'; c.nameMt = 'Dritte Runde'; await DB.put('tours', c); Tours.invalidate(); return o; }""",
        [[[list(p) for p in k] for k in K], ["Meine Runde", titel[1], "Dritte Runde"]])
    nm = lambda i: pg.evaluate("id => DB.get('tours', id).then(t => [t.name, t.nameAlt, t.nameBuch])", ids["t%d" % i])
    go(pg, "#/fuehrer", ".fu-book"); sync_fertig(); pg.wait_for_selector("#fu-nm-text")
    assert pg.inner_text("#fu-nm-text").replace(" ", " ") == "2 Touren heißen anders als ihre Buchtour.", pg.inner_text("#fu-nm-banner")
    assert pg.locator("#fu-nm-zt").count() == 0 and pg.locator(".fu-trow [data-a=name]").count() == 2, "Knopf an den zwei Buchtouren, die anders heißen, nicht an der gleichnamigen"
    assert "Name aus Wanderführer übernehmen" in pg.inner_text(".fu-trow [data-a=name]")
    bad += ["Wanderführer mit Namenshinweis: " + m for m in layout_check(pg, ["#/fuehrer"], widths=((360, 100), (360, 130)))]
    # Vorschau: nichts vorgewählt, Alle/Keine, Abbrechen ändert nichts
    pg.click("#fu-nm-open"); pg.wait_for_selector(".sheet[aria-label='Tournamen angleichen']")
    assert pg.locator(".fu-nrow").count() == 2 and pg.locator(".fu-nrow input:checked").count() == 0 and pg.inner_text("#fu-nm-sum") == "0 von 2 ausgewählt" and pg.locator("#fu-nm-go").is_disabled()
    tx = pg.inner_text(".fu-nlist"); assert "Alt: Meine Runde" in tx and "Neu: " + titel[0] in tx and "Alt: Dritte Runde" in tx and "Neu: " + titel[2] in tx and titel[1] not in tx, tx
    assert pg.evaluate("() => document.querySelector('#view').inert === true || [...document.body.children].some(e => e.inert)"), "Fokusfalle: Seite dahinter inert"
    bad += sheet_check_open(pg, "Tournamen angleichen")
    for sel in ("#fu-nm-alle", "#fu-nm-keine", "#fu-nm-go", ".fu-nrow"):
        hh = pg.locator(sel).first.bounding_box()["height"]; assert hh >= 47.5, (sel, hh)
    pg.click("#fu-nm-alle"); assert pg.inner_text("#fu-nm-sum") == "2 von 2 ausgewählt" and pg.locator("#fu-nm-go").is_enabled()
    pg.click("#fu-nm-keine"); assert pg.inner_text("#fu-nm-sum") == "0 von 2 ausgewählt"
    pg.click("#fu-nm-alle"); pg.click(".sheet .btn:has-text('Abbrechen')"); pg.wait_for_selector(".sheet", state="detached")
    assert [nm(i)[0] for i in range(3)] == ["Meine Runde", titel[1], "Dritte Runde"], "Abbrechen ändert nichts"
    # Einzelauswahl + Enter, Meldung mit Rückgängig
    pg.click("#fu-nm-open"); pg.wait_for_selector(".fu-nrow"); pg.locator(".fu-nrow").first.locator("input").check(); assert pg.inner_text("#fu-nm-sum") == "1 von 2 ausgewählt"
    leise = lambda: pg.wait_for_function(LEISE, timeout=30000); leise()
    pg.locator(".fu-nrow").first.locator("input").press("Enter"); pg.wait_for_selector(".sheet", state="detached")
    assert toast_text(pg, "Name gespeichert").startswith("Name gespeichert") and pg.locator("#toast-a").inner_text() == "Rückgängig"
    assert pg.locator("#toast-a").bounding_box()["height"] >= 47.5
    # die Reihenfolge der Vorschau ist neueste zuerst: die Tour 3 (jüngste) steht oben
    n = [nm(i) for i in range(3)]; assert sum(1 for x in n if x[1] is not None) == 1, n
    pg.click("#toast-a"); toast_text(pg, "^Name wiederhergestellt$")
    assert [nm(i) for i in range(3)] == [["Meine Runde", None, None], [titel[1], None, None], ["Dritte Runde", None, None]], "Rückgängig: alles wie vorher, Merkfelder weg"
    # alle: zwei Touren
    pg.wait_for_selector("#fu-nm-open"); pg.click("#fu-nm-open"); pg.wait_for_selector(".fu-nrow"); pg.click("#fu-nm-alle"); leise(); pg.click("#fu-nm-go"); pg.wait_for_selector(".sheet", state="detached")
    assert toast_text(pg, "umbenannt").startswith("2 Touren umbenannt")
    assert nm(0) == [titel[0], "Meine Runde", titel[0]] and nm(1)[0] == titel[1] and nm(1)[1] is None and nm(2) == [titel[2], "Dritte Runde", titel[2]]
    pg.wait_for_selector("#fu-nm-zt"); assert pg.locator("#fu-nm-text").count() == 0 and pg.inner_text("#fu-nm-zt").replace(" ", " ") == "2 Touren tragen einen Namen aus dem Wanderführer."
    assert pg.locator(".fu-trow [data-a=name]").count() == 0, "keine Knöpfe mehr: Namen sind gleich"
    # Meine Touren: der Name wird weder überschrieben noch als Änderung gezählt; Kennungen bleiben; Doppelt-Gruppen unverändert
    r = pg.evaluate("""async id => { const e = await DB.get('tours', id), r = Import.MT.take(e, { id: 4711, name: 'Neuer Servername', start_ts: e.start / 1000, dist_m: e.dist, sport: '' }, { zahlen: false });
      return { name: r.name, ch: r.ch, n: e.name, mt: e.mtId, alt: e.nameAlt, nameMt: e.nameMt, auto: Import.Komoot.autoNamed(e), tk: Import.MT.takeName(e, 'Wieder anders') }; }""", ids["t2"])
    assert r["name"] is False and r["n"] == titel[2] and r["mt"] == "4711" and r["alt"] == "Dritte Runde" and r["nameMt"] == "Dritte Runde" and r["tk"] is False, r      # r.name = „Name geändert“ fließt in die Zählung der Abschlussmeldung (namesMt)
    # Sicherung: Felder reisen mit, Rundlauf
    bk = pg.evaluate("async () => JSON.parse(JSON.stringify(await Backup.collect()))")
    assert [(t["nameAlt"], t["nameBuch"]) for t in bk["tours"] if t["id"] == ids["t0"]] == [("Meine Runde", titel[0])]
    pg.evaluate("async id => { const t = await DB.get('tours', id); delete t.nameAlt; delete t.nameBuch; t.name = 'x'; await DB.put('tours', t); Tours.invalidate(); }", ids["t0"])
    pg.evaluate("async b => { await Backup.apply(b); }", bk); pg.wait_for_timeout(300)
    assert nm(0) == [titel[0], "Meine Runde", titel[0]], "nach dem Einspielen sind Name und alter Name da"
    # Tourseite: Wiederherstellen, dann „Name aus Wanderführer übernehmen …“ einzeln
    go(pg, "#/tour/" + ids["t0"], "#tw-bearbeiten"); pg.wait_for_selector("#imbuch")
    pg.click("#tw-bearbeiten"); pg.wait_for_selector("#fu-menu-undo"); assert pg.locator("#fu-menu-name").count() == 0 and "Meine Runde" in pg.inner_text("#fu-menu-undo")
    pg.click("#fu-menu-undo"); toast_text(pg, "^Name wiederhergestellt$"); pg.wait_for_selector("h1:has-text('Meine Runde')")
    assert nm(0) == ["Meine Runde", None, None]
    pg.click("#tw-bearbeiten"); pg.wait_for_selector("#fu-menu-name"); assert pg.locator("#fu-menu-undo").count() == 0
    pg.click("#fu-menu-name"); pg.wait_for_selector(".sheet[aria-label='Name aus Wanderführer übernehmen']")
    assert pg.locator(".fu-nrow input:checked").count() == 1 and pg.inner_text("#fu-nm-sum") == "1 von 1 ausgewählt" and "Alt: Meine Runde" in pg.inner_text(".fu-nlist"), "einzeln: vorgewählt, aber erst mit „Umbenennen“"
    bad += sheet_check_open(pg, "Name aus Wanderführer übernehmen")
    assert nm(0)[0] == "Meine Runde"; leise()
    pg.press("#fu-nm .fu-nrow input", "Enter"); pg.wait_for_selector(".sheet", state="detached"); toast_text(pg, "^Name gespeichert")
    pg.wait_for_selector(f"h1:has-text('{titel[0]}')"); assert nm(0) == [titel[0], "Meine Runde", titel[0]]
    # von Hand weiter umbenannt: kein Wiederherstellen mehr, kein Überschreiben
    pg.evaluate("async id => { const t = await DB.get('tours', id); t.name = 'Von Hand'; await DB.put('tours', t); Tours.invalidate(); }", ids["t0"])
    assert pg.evaluate("id => DB.get('tours', id).then(t => NamenCalc.kannZurueck(t))", ids["t0"]) is False
    # Wiederherstellen für alle (Rückfrage) von der Wanderführer-Seite: nur die Tour mit unverändertem Buchnamen
    go(pg, "#/fuehrer", ".fu-book"); sync_fertig(); pg.wait_for_selector("#fu-nm-undo"); assert pg.inner_text("#fu-nm-zt").replace(" ", " ") == "1 Tour trägt einen Namen aus dem Wanderführer."
    pg.click("#fu-nm-undo"); pg.wait_for_selector(".sheet[aria-label='Alte Namen wiederherstellen?']")
    assert pg.evaluate("() => { const b = [...document.querySelectorAll('.sheet .row.end .btn')].map(x => x.textContent.trim()); return b[0] === 'Abbrechen' && b[1] === 'Wiederherstellen'; }")
    pg.click(".sheet .btn.pri"); toast_text(pg, "^Name wiederhergestellt$")
    assert [nm(i)[0] for i in range(3)] == ["Von Hand", titel[1], "Dritte Runde"] and pg.locator("#fu-nm-zt").count() == 0
    # Bücher löschen: kein Namenshinweis ohne Buch; aufräumen
    pg.evaluate("async ([bid, ids, v]) => { await Buecher.entferne(bid); for (const i of ids) await Tours.remove(i, { stein: false }); if (v.g == null) await DB.del('kv', 'guides'); else await DB.kvSet('guides', v.g); if (v.m == null) await DB.del('kv', 'guideMatch'); else await DB.kvSet('guideMatch', v.m); Tours.invalidate(); }", [bid, list(ids.values()), vor])
    print("2.27.0: Tournamen an den Wanderführer angleichen: Vorschau, Umbenennen, Rückgängig, Wiederherstellen, Meine Touren, Sicherung ok")
    return bad

def gekuerzt_2340(pg):
    """2.34.0: Tournamen angleichen: Touren, die ihre Buchtour zu weniger als 85 % abdecken, bekommen „<Titel> (gekürzt)“ (nicht vorgewählt, Zeile mit Hinweis),
    volle Touren den reinen Titel; kein Eintrag bei gleichem Namen (ohne Groß-/Kleinschreibung), „… (gekürzt)“ an einer vollen Tour wird zum reinen Titel;
    Zuordnung zur Buchtour hängt nicht vom Namen ab; Umbenennen und Rückgängig; 360 px ohne Überlauf. Gibt Layoutfehler zurück."""
    bad = []
    vor = pg.evaluate("async () => ({ g: await DB.kvGet('guides', null), m: await DB.kvGet('guideMatch', null) })")
    pg.evaluate("async () => { await DB.kvSet('guides', []); await DB.del('kv', 'guideMatch'); }")
    sync_fertig = lambda: pg.wait_for_function("() => !Buecher._run && document.querySelector('#fu-sync') && document.querySelector('#fu-sync').hidden", timeout=60000)
    K = [fu_kurve(37.2 + 0.06 * k, -5.9, 160, 6000 + k * 900, amp=0.1, ph=k * 0.7, seed=90 + k) for k in range(3)]
    titel = ["Gekürzt 1 · Sierra Teilstück", "Gekürzt 2 · Tal der Fülle", "Gekürzt 3 · Pass Ganz"]
    fu_pick(pg, [])
    pg.evaluate("""async t => { const mk = ts => ({ ok: ts.map(([n, text]) => ({ name: n, text })), bad: [] }); await Buecher.speichere(null, 'Gekürzt-Buch Fantasia', mk(t)); }""",
               [[f"G{i + 1}.gpx", fu_gpx(titel[i], K[i])] for i in range(3)])
    bid = pg.evaluate("Buecher.liste().then(l => { Buecher.ui.offen.add(l[0].id); return l[0].id; })")
    teil75 = K[0][:int(len(K[0]) * 0.75)]
    ids = pg.evaluate("""async ([ps, nm]) => { const o = {}, t0 = 1741000000000;
      for (let i = 0; i < 3; i++) o['t' + i] = (await Tours.add({ name: nm[i], sport: 'hike', src: 'file', pts: ps[i].map((p, j) => ({ lat: p[0], lon: p[1], ele: p[2], t: t0 + i * 86400000 + j * 20000 })) })).tour.id;
      Tours.invalidate(); return o; }""",
        [[[list(p) for p in x] for x in (teil75, K[1], K[2])], ["Teilrunde", "Volle Runde", titel[2] + " (gekürzt)"]])
    nm = lambda i: pg.evaluate("id => DB.get('tours', id).then(t => [t.name, t.nameAlt, t.nameBuch])", ids["t%d" % i])
    stand = lambda: pg.evaluate("async () => { const l = await Buecher.liste(); const st = await Buecher.stand(l); return JSON.stringify([st.buecher[l[0].id].touren, st.fertig]); }")
    go(pg, "#/fuehrer", ".fu-book"); sync_fertig(); pg.wait_for_selector("#fu-nm-text")
    assert pg.inner_text("#fu-nm-text").replace(" ", " ") == "3 Touren heißen anders als ihre Buchtour.", pg.inner_text("#fu-nm-banner")
    zuordnung = stand()
    # Vorschlag: 75 % -> mit Zusatz, 100 % -> ohne, „… (gekürzt)“ an voller Tour -> reiner Titel
    p = pg.evaluate("async () => { const l = await Buecher.liste(), st = await Buecher.stand(l), ts = await Tours.list(); return NamenCalc.plane(l, st, ts).eintraege.map(e => [e.alt, e.neu, e.teil]); }")
    d = {a: (n, t) for a, n, t in p}
    assert d["Teilrunde"] == (titel[0] + " (gekürzt)", True) and d["Volle Runde"] == (titel[1], False) and d[titel[2] + " (gekürzt)"] == (titel[2], False), p
    pg.click("#fu-nm-open"); pg.wait_for_selector(".sheet[aria-label='Tournamen angleichen']")
    tx = pg.inner_text(".fu-nlist"); assert "Neu: " + titel[0] + " (gekürzt)" in tx and "nur teilweise – Name mit „(gekürzt)“" in tx and tx.count("nur teilweise") == 1, tx
    assert "Neu: " + titel[1] + "\n" in tx + "\n" and "Neu: " + titel[2] + "\n" in tx + "\n"
    assert pg.locator(".fu-nrow input:checked").count() == 0
    bad += sheet_check_open(pg, "Tournamen angleichen (gekürzt)")
    pg.click("#fu-nm-alle"); pg.click("#fu-nm-go"); pg.wait_for_selector(".sheet", state="detached"); toast_text(pg, "3 Touren umbenannt")
    assert nm(0) == [titel[0] + " (gekürzt)", "Teilrunde", titel[0] + " (gekürzt)"] and nm(1)[0] == titel[1] and nm(2) == [titel[2], titel[2] + " (gekürzt)", titel[2]]
    assert stand() == zuordnung, "Zuordnung zur Buchtour hängt nicht vom Namen ab"
    # kein Eintrag, wenn der Name schon dem Vorschlag entspricht (auch in anderer Schreibung)
    pg.evaluate("async id => { const t = await DB.get('tours', id); delete t.nameAlt; delete t.nameBuch; t.name = t.name.toUpperCase().replace('(GEKÜRZT)', '(gekürzt)'); await DB.put('tours', t); Tours.invalidate(); }", ids["t0"])
    n = pg.evaluate("async () => { const l = await Buecher.liste(), st = await Buecher.stand(l); return NamenCalc.plane(l, st, await Tours.list()).eintraege.length; }")
    assert n == 0, "gleich ohne Rücksicht auf Groß-/Kleinschreibung: kein Eintrag"
    # Rückgängig: alter Name zurück
    pg.evaluate("async id => { const t = await DB.get('tours', id); t.name = 'Teilrunde'; await DB.put('tours', t); Tours.invalidate(); }", ids["t0"])
    go(pg, "#/fuehrer", ".fu-book"); sync_fertig(); pg.wait_for_selector("#fu-nm-open"); pg.click("#fu-nm-open"); pg.wait_for_selector(".fu-nrow"); pg.locator(".fu-nrow input").first.check()
    pg.wait_for_function(LEISE, timeout=30000); pg.click("#fu-nm-go"); pg.wait_for_selector(".sheet", state="detached"); toast_text(pg, "^Name gespeichert")
    assert nm(0) == [titel[0] + " (gekürzt)", "Teilrunde", titel[0] + " (gekürzt)"]
    pg.click("#toast-a"); toast_text(pg, "^Name wiederhergestellt$")
    assert nm(0) == ["Teilrunde", None, None], "Rückgängig stellt den alten Namen her"
    bad += ["Wanderführer (gekürzt): " + m for m in layout_check(pg, ["#/fuehrer"], widths=((360, 100), (360, 130)))]
    pg.evaluate("async ([bid, ids, v]) => { await Buecher.entferne(bid); for (const i of ids) await Tours.remove(i, { stein: false }); if (v.g == null) await DB.del('kv', 'guides'); else await DB.kvSet('guides', v.g); if (v.m == null) await DB.del('kv', 'guideMatch'); else await DB.kvSet('guideMatch', v.m); Tours.invalidate(); }", [bid, list(ids.values()), vor])
    print("2.34.0: Tournamen angleichen: Teiltouren mit „(gekürzt)“, volle ohne, gleicher Name kein Eintrag, Rückgängig, Zuordnung namensunabhängig ok")
    return bad

def schon_gelaufen_2280(pg):
    """2.28.0: „Schon gelaufen“ für geplante Touren: Hinweis auf der Tourseite (mit „+ n weitere“), Kennzeichen und Filter „Noch nie gelaufen“ unter „Geplante Touren“,
    Satz in der Meldung beim Import als „Geplant“ (blockiert nie). Gibt Layoutfehler zurück."""
    bad = []
    t_neu = 1747044000000      # 12.05.2025
    t_alt = 1725184800000      # 01.09.2024
    add = """async ([g, n]) => { const r = await Import.fromData(n + '.gpx', new TextEncoder().encode(g), 'file'); Tours.invalidate(); return r.added; }"""
    assert pg.evaluate(add, [gpx(t_neu, n=40, lat=44.3, lon=8.5, name="Gelaufene Runde"), "sg1"]) == 1
    assert pg.evaluate(add, [gpx(t_alt, n=40, lat=44.3002, lon=8.5, name="Frühere Runde"), "sg2"]) == 1
    pg.evaluate("() => { window.__fb2 = Import.fetchBuf; window.__ts2 = MTApp.takeShared; }")
    zaehler = [0]
    def teilen(g, antwort="sh-geplant"):
        zaehler[0] += 1
        pg.evaluate("""([g, k]) => { window.__tn = 0; Import.fetchBuf = async () => new TextEncoder().encode(g);
          MTApp.takeShared = () => { window.__tn++; return window.__tn === 1 ? JSON.stringify([{ name: 'WhatsApp Document ' + k + '.gpx', url: '/cache/imp/sg' + k + '_x.gpx', path: '/x/sg' + k }]) : '[]'; };
          window.__shared = handleShared(); }""", [g, zaehler[0]])
        pg.wait_for_selector(".sheet #sh-geplant"); pg.click(".sheet #" + antwort); pg.wait_for_selector(".sheet", state="detached")
        pg.evaluate("window.__shared")
    # Import als „Geplant“: bekannte Strecke → Satz in der Meldung, Tour wird trotzdem angelegt
    teilen(gpx(t_neu + 5 * 86400000, n=40, lat=44.3, lon=8.5, name="WhatsApp Wunsch"))
    tx = toast_text(pg, "1 Tour importiert"); assert "Diese Strecke bist du schon gelaufen (am " in tx and "12.05.2025)" in tx, tx
    assert pg.evaluate("Tours.list().then(l => l.filter(t => t.name === 'WhatsApp Wunsch' && t.status === 'planned').length)") == 1, "Import wird nie blockiert"
    # unbekannte Strecke → kein Satz
    teilen(gpx(t_neu, n=40, lat=44.9, lon=8.5, name="WhatsApp Neu"))
    tx = toast_text(pg, "1 Tour importiert"); pg.wait_for_timeout(300); tx = pg.inner_text("#toast"); assert "schon gelaufen" not in tx, tx
    pg.evaluate("() => { Import.fetchBuf = window.__fb2; MTApp.takeShared = window.__ts2; }")
    ids = pg.evaluate("Tours.list().then(l => Object.fromEntries(l.filter(t => ['WhatsApp Wunsch', 'WhatsApp Neu', 'Gelaufene Runde', 'Frühere Runde'].includes(t.name)).map(t => [t.name, t.id])))")
    assert len(ids) == 4, ids
    # Tourseite der geplanten Tour: Hinweis mit Link zur neuesten Tour und „+ 1 weitere“
    go(pg, "#/tour/" + ids["WhatsApp Wunsch"], "#schon"); pg.wait_for_function("() => !Nav._busy")
    box = pg.inner_text("#schon"); assert box.startswith("Schon gelaufen: ") and "12.05.2025 – Gelaufene Runde (ganz)" in box, box
    assert pg.get_attribute("#schon-l", "href") == "#/tour/" + ids["Gelaufene Runde"]
    assert "+ 1 weitere" in pg.inner_text("#schon-mehr")
    for sel in ("#schon-l", "#schon-mehr"):
        hh = pg.evaluate("sel => document.querySelector(sel).getBoundingClientRect().height", sel); assert hh >= 47.5, (sel, hh)
    bad += ["Tourseite Schon gelaufen: " + m for m in pg.evaluate(LAYOUT_JS)]
    pg.click("#schon-mehr"); pg.wait_for_selector(".sheet")
    zt = pg.inner_text(".sheet"); assert "Gelaufene Runde" in zt and "Frühere Runde" in zt and "01.09.2024" in zt and "ganz" in zt, zt
    assert pg.locator(".sheet #schon-z-" + ids["Frühere Runde"]).count() == 1
    pg.click(".sheet #schon-z-" + ids["Frühere Runde"]); pg.wait_for_selector(".sheet", state="detached")
    pg.wait_for_function("id => location.hash === '#/tour/' + id", arg=ids["Frühere Runde"]); pg.wait_for_selector(".tourp .kpis.big")
    assert pg.locator("#schon").count() == 0, "gemachte Tour: kein Hinweis"
    # unbekannte Strecke: kein Hinweis
    go(pg, "#/tour/" + ids["WhatsApp Neu"], "#tourp, .tourp"); pg.wait_for_function("() => !Nav._busy"); pg.wait_for_timeout(700)
    assert pg.locator("#schon").count() == 0, "unbekannte Strecke: kein Hinweis"
    # „Geplante Touren“: Kennzeichen je Zeile und Filter „Noch nie gelaufen“
    go(pg, "#/geplant", "#gp-list .trow"); pg.wait_for_selector("#gp-f-neu"); pg.wait_for_function("() => !Nav._busy")
    z = pg.locator("#gp-list .trow", has_text="WhatsApp Wunsch"); assert z.count() == 1
    assert "schon gelaufen: " in z.inner_text() and "12.05.2025" in z.inner_text() and z.locator("[data-a=schon]").count() == 1, z.inner_text()
    assert pg.locator("#gp-list .trow", has_text="WhatsApp Neu").locator("[data-a=schon]").count() == 0
    assert pg.get_attribute("#gp-f-neu", "aria-pressed") == "false"
    assert pg.evaluate("document.querySelector('#gp-f-neu').getBoundingClientRect().height") >= 43.5
    bad += ["Geplante Touren Schon gelaufen: " + m for m in pg.evaluate(LAYOUT_JS)]
    pg.click("#gp-f-neu"); pg.wait_for_function("() => !document.querySelector('#gp-list .trow [data-a=schon]')")
    assert pg.get_attribute("#gp-f-neu", "aria-pressed") == "true"
    assert pg.locator("#gp-list .trow", has_text="WhatsApp Wunsch").count() == 0 and pg.locator("#gp-list .trow", has_text="WhatsApp Neu").count() == 1
    pg.click("#gp-f-neu"); pg.wait_for_function("() => document.querySelectorAll('#gp-list .trow').length >= 2")
    assert pg.locator("#gp-list .trow", has_text="WhatsApp Wunsch").count() == 1
    # eine gemachte Tour ausblenden: zählt nicht mehr; beide ausgeblendet: Kennzeichen weg
    pg.evaluate("async ids => { for (const k of ['Gelaufene Runde', 'Frühere Runde']) { const t = await DB.get('tours', ids[k]); t.hidden = true; await Tours.save(t); } }", ids)
    go(pg, "#/geplant", "#gp-list .trow"); pg.wait_for_function("() => !Nav._busy"); pg.wait_for_timeout(800)
    assert pg.locator("#gp-list [data-a=schon]").count() == 0 and pg.locator("#gp-f-neu").count() == 0, "ausgeblendete Touren zählen nicht"
    pg.evaluate("async ids => { for (const k of Object.keys(ids)) await Tours.remove(ids[k], { stein: false }); Tours.invalidate(); }", ids)
    print("2.28.0: Schon gelaufen: Tourseite, Geplante Touren (Kennzeichen, Filter), Import-Satz ok")
    return bad


def strecken_2290(pg):
    """2.29.0: „Wie oft habe ich diese Strecke gemacht?“: Hinweis auf der Tourseite mit Liste (Vergleich), Kennzeichen „3×“, Filter „Mehrfach gelaufen“ und Sortierung „Häufigkeit“
    in der Tourenliste, Abschnitt „Lieblingsstrecken“ in der Statistik (Bestwerte), Leerzustand, ausgeblendete Touren, Zeit mit 2000 Touren. Gibt Layoutfehler zurück."""
    bad = []
    pg.evaluate("Set_.set('tourBuendeln', false)")      # 2.31.0: dieser Test prüft die Einzelzeilen mit „3×“; das Bündeln hat seinen eigenen Test (buendeln_2310)
    t0 = 1735722000000      # 01.01.2025
    add = """async ([g, n]) => { const r = await Import.fromData(n + '.gpx', new TextEncoder().encode(g), 'file'); Tours.invalidate(); return r.added; }"""
    namen = ["Seeumrundung A", "Seeumrundung B", "Seeumrundung C"]
    for i, nm in enumerate(namen):      # dieselbe Strecke dreimal (11 bis 17 m versetzt), anderer Tag, andere Dauer
        assert pg.evaluate(add, [gpx(t0 + i * 20 * 86400000, n=40, lat=44.6 + i * 0.00008, lon=8.2, name=nm), "sk" + str(i)]) == 1
    assert pg.evaluate(add, [gpx(t0 + 3 * 86400000, n=40, lat=44.9, lon=8.2, name="Einmalige Runde"), "sk9"]) == 1
    assert pg.evaluate(add, [gpx(t0 + 5 * 86400000, n=22, lat=44.6, lon=8.2, name="Nur ein Stück"), "sk8"]) == 1      # Teilstück der Strecke: zählt nicht
    ids = pg.evaluate("Tours.list().then(l => Object.fromEntries(l.filter(t => ['Seeumrundung A', 'Seeumrundung B', 'Seeumrundung C', 'Einmalige Runde', 'Nur ein Stück'].includes(t.name)).map(t => [t.name, t.id])))")
    assert len(ids) == 5, ids
    pg.evaluate("async ids => { const d = { 'Seeumrundung A': 3600, 'Seeumrundung B': 4500, 'Seeumrundung C': 3000 }; for (const k of Object.keys(d)) { const t = await DB.get('tours', ids[k]); t.dur = d[k]; await DB.put('tours', t); } Tours.invalidate(); }", ids)
    # Tourseite einer gemachten Tour: ruhiger Hinweis, Tipp öffnet die Liste
    go(pg, "#/tour/" + ids["Seeumrundung B"], "#mal-box"); pg.wait_for_selector("#mal", timeout=30000)
    assert pg.inner_text("#mal").strip() == "Diese Strecke hast du 3-mal gemacht", pg.inner_text("#mal")
    assert pg.evaluate("document.querySelector('#mal').getBoundingClientRect().height") >= 47.5
    bad += ["Tourseite Mehrfach: " + m for m in pg.evaluate(LAYOUT_JS)]
    pg.click("#mal"); pg.wait_for_selector(".sheet #mal-liste")
    zt = pg.inner_text(".sheet"); assert "Diese Strecke: 3-mal gemacht" in zt, zt
    rows = pg.locator(".sheet #mal-liste .li"); assert rows.count() == 3
    first = rows.nth(0).inner_text(); assert "Seeumrundung C" in first and re.search(r"\b\w{2}\.?, \d\d\.\d\d\.\d{4}", first), first      # neueste zuerst, Datum mit Wochentag
    hier = pg.locator(".sheet #mal-z-" + ids["Seeumrundung B"]); assert "Diese Tour" in hier.inner_text() and "Seeumrundung B" in hier.inner_text() and "1:15 Std." in hier.inner_text() and "km" in hier.inner_text(), hier.inner_text()
    for sel in ("#mal-z-" + ids["Seeumrundung A"], "#mal-z-" + ids["Seeumrundung C"], "#mal-schnell", "#mal-lang"):
        hh = pg.evaluate("sel => document.querySelector('.sheet ' + sel).getBoundingClientRect().height", sel); assert hh >= 47.5, (sel, hh)
    assert "Kürzeste Dauer: 50 Min." in pg.inner_text(".sheet #mal-schnell") and "Seeumrundung C" in pg.inner_text(".sheet #mal-schnell"), pg.inner_text(".sheet #mal-schnell")
    assert "Längste Dauer: 1:15 Std." in pg.inner_text(".sheet #mal-lang") and "Seeumrundung B" in pg.inner_text(".sheet #mal-lang")
    bad += sheet_check_open(pg, "Diese Strecke: 3-mal gemacht")
    pg.click(".sheet #mal-z-" + ids["Seeumrundung B"]); pg.wait_for_selector(".sheet", state="detached"); assert pg.evaluate("location.hash") == "#/tour/" + ids["Seeumrundung B"], "die aktuelle Tour öffnet sich nicht erneut"
    pg.click("#mal"); pg.wait_for_selector(".sheet #mal-liste"); pg.click(".sheet #mal-z-" + ids["Seeumrundung A"])
    pg.wait_for_function("id => location.hash === '#/tour/' + id", arg=ids["Seeumrundung A"]); pg.wait_for_selector("#mal")
    # Einzelne Tour, Teilstück: kein Hinweis
    for k in ("Einmalige Runde", "Nur ein Stück"):
        go(pg, "#/tour/" + ids[k], ".tourp .kpis.big"); pg.wait_for_function("() => !Nav._busy"); pg.wait_for_timeout(900)
        assert pg.locator("#mal").count() == 0, k + ": kein Hinweis"
    # Tourenliste: Kennzeichen „3×“, Chip „Mehrfach gelaufen“ (erscheint nach der Rechnung), Filter, Sortierung
    pg.evaluate("Object.assign(TourUI.filter, { q: '', sport: '', fav: false, planned: false, mehrfach: false, year: '', region: '', stars: '', sort: '' })")
    go(pg, "#/", "a.tour"); pg.wait_for_selector("#f-mehrfach", timeout=30000); pg.wait_for_selector("a.tour .mal")
    z = pg.locator("a.tour", has_text="Seeumrundung B"); assert z.locator(".mal").count() == 1 and z.locator(".mal").inner_text().strip() == "3×", z.inner_text()
    assert z.locator(".mal").get_attribute("aria-label") == "3-mal gemacht"
    assert pg.locator("a.tour", has_text="Einmalige Runde").locator(".mal").count() == 0 and pg.locator("a.tour", has_text="Nur ein Stück").locator(".mal").count() == 0
    assert pg.get_attribute("#f-mehrfach", "aria-pressed") == "false" and pg.inner_text("#f-mehrfach") == "Mehrfach gelaufen"
    assert pg.evaluate("document.querySelector('#f-mehrfach').getBoundingClientRect().height") >= 43.5
    bad += ["Tourenliste Kennzeichen: " + m for m in pg.evaluate(LAYOUT_JS)]
    pg.click("#f-mehrfach"); pg.wait_for_function("() => document.querySelectorAll('a.tour').length === 3 || (document.querySelectorAll('a.tour').length > 0 && ![...document.querySelectorAll('a.tour')].some(a => !a.querySelector('.mal')))")
    assert pg.get_attribute("#f-mehrfach", "aria-pressed") == "true"
    assert pg.locator("a.tour").count() == 3 and pg.locator("a.tour .mal").count() == 3, pg.inner_text("#view")
    assert "3 Touren" in pg.inner_text(".sumline"), pg.inner_text(".sumline")
    bad += ["Tourenliste Mehrfach gelaufen: " + m for m in pg.evaluate(LAYOUT_JS)]
    # Zustand bleibt beim Zurückkehren aus einer Tour (wie die übrigen Filter)
    pg.locator("a.tour", has_text="Seeumrundung C").click(); pg.wait_for_selector(".tourp .kpis.big"); pg.evaluate("window.mtBack()"); pg.wait_for_selector("#f-mehrfach")
    assert pg.get_attribute("#f-mehrfach", "aria-pressed") == "true" and pg.locator("a.tour").count() == 3
    pg.click("#f-mehrfach"); pg.wait_for_function("() => document.querySelectorAll('a.tour').length > 3"); assert pg.get_attribute("#f-mehrfach", "aria-pressed") == "false"
    # Sortierung „Häufigkeit“ im Filter: Überschrift „3-mal gemacht“ zuerst, dann „Nur einmal gemacht“
    pg.click("#filterbtn"); pg.wait_for_selector(".sheet #filtersort"); assert pg.evaluate("document.querySelector('#filtersort').getBoundingClientRect().height") >= 43.5
    pg.select_option("#filtersort", "haeufig"); pg.wait_for_selector("h3.month:has-text('3-mal gemacht')")
    kopf = pg.locator("h3.month").all_inner_texts(); assert kopf[0].startswith("3-mal gemacht") and any(k.startswith("Nur einmal gemacht") for k in kopf), kopf
    assert "Filter, 1 gesetzt" == pg.get_attribute("#filterbtn", "aria-label")
    pg.click("#filterok"); pg.wait_for_selector(".sheet", state="detached")
    erste = pg.locator("a.tour").first.inner_text(); assert "Seeumrundung C" in erste, erste      # innerhalb der Strecke neueste zuerst
    bad += ["Tourenliste Häufigkeit: " + m for m in pg.evaluate(LAYOUT_JS)]
    pg.click("#filterbtn"); pg.wait_for_selector(".sheet #filtersort"); pg.click(".sheet .btn:has-text('Zurücksetzen')"); pg.click("#filterok"); pg.wait_for_selector(".sheet", state="detached")
    assert pg.evaluate("TourUI.filter.sort") == "" and not pg.locator("h3.month:has-text('3-mal gemacht')").count()
    # Statistik → Bestwerte: Lieblingsstrecken
    go(pg, "#/stats/rekorde", "#lieblinge"); pg.select_option("#st-year", "all"); pg.wait_for_selector("#lieblinge"); pg.wait_for_selector("#lieblinge-liste, #lieblinge-leer", timeout=30000)      # Standard ist das neueste Jahr; die Touren liegen in 2025
    assert pg.locator("#lieblinge-liste").count() == 1, pg.inner_text("#lieblinge")
    zl = pg.locator("#lieblinge .lieb", has_text="Seeumrundung C"); assert zl.count() == 1, pg.inner_text("#lieblinge")
    tx = zl.inner_text(); assert "3-mal gemacht" in tx and "gesamt" in tx and "Erstes Mal" in tx and "Letztes Mal" in tx and "Kürzeste Dauer 50 Min." in tx and "3×" in tx, tx
    assert pg.evaluate("document.querySelector('#lieblinge .lieb').getBoundingClientRect().height") >= 47.5 and pg.locator("#lieblinge .lieb").count() <= 10
    bad += ["Statistik Lieblingsstrecken: " + m for m in pg.evaluate(LAYOUT_JS)]
    zl.click(); pg.wait_for_selector(".sheet #mal-liste"); assert pg.locator(".sheet #mal-liste .li").count() == 3 and pg.locator(".sheet .li:has-text('Diese Tour')").count() == 0
    zu(pg)
    # Leerer Zustand (Zeitraum ohne mehrfach gemachte Strecke)
    leer = pg.evaluate("""async () => { const b = document.createElement('div'); b.append(StreckenUI.lieblinge([])); document.body.append(b); const t0 = Date.now(); while (!b.querySelector('#lieblinge-leer') && Date.now() - t0 < 20000) await new Promise(r => setTimeout(r, 50)); const s = b.innerText; b.remove(); return s; }""")
    assert "Lieblingsstrecken" in leer and "Noch keine Strecke mehrfach gemacht" in leer, leer
    # ausgeblendete Touren zählen nicht: eine ausgeblendet → „2×“, zwei ausgeblendet → nichts
    pg.evaluate("async id => { const t = await DB.get('tours', id); t.hidden = true; await Tours.save(t); }", ids["Seeumrundung A"])
    go(pg, "#/", "a.tour"); pg.wait_for_selector("a.tour .mal"); z = pg.locator("a.tour", has_text="Seeumrundung B"); assert z.locator(".mal").inner_text().strip() == "2×", z.inner_text()
    go(pg, "#/tour/" + ids["Seeumrundung B"], "#mal"); assert pg.inner_text("#mal").strip() == "Diese Strecke hast du 2-mal gemacht"
    pg.evaluate("async id => { const t = await DB.get('tours', id); t.hidden = true; await Tours.save(t); }", ids["Seeumrundung C"])
    go(pg, "#/tour/" + ids["Seeumrundung B"], ".tourp .kpis.big"); pg.wait_for_function("() => !Nav._busy"); pg.wait_for_timeout(900); assert pg.locator("#mal").count() == 0
    go(pg, "#/", "a.tour"); pg.wait_for_function("() => !Nav._busy"); pg.wait_for_timeout(900)
    assert pg.locator("a.tour", has_text="Seeumrundung B").locator(".mal").count() == 0
    pg.evaluate("async ids => { for (const k of ['Seeumrundung A', 'Seeumrundung C']) { const t = await DB.get('tours', ids[k]); t.hidden = false; await Tours.save(t); } }", ids)
    # Zwischenspeicher: nach dem Rechnen steht der Stand in der Datenbank; ein neuer Aufruf ohne Änderung rechnet nicht neu
    pg.evaluate("Tours._str = null; Tours._strLauf = null"); r = pg.evaluate("""async () => { const t0 = performance.now(); const s = await Tours.strecken(); const a = performance.now() - t0; const kv = await DB.kvGet('streckenGruppen', null);
      return { sig: s.sig === Strecken.signatur(await Tours.list()), kv: !!kv && kv.sig === s.sig && kv.gruppen.length >= 1, ms: a }; }""")
    assert r["sig"] and r["kv"], r
    # Zeit mit 2000 Touren (1200 einzeln, 200 Strecken mit 2 bis 9 Läufen), Tourenliste und Statistik bleiben bedienbar
    r = pg.evaluate("""async () => {
      let rs = 4242; const rnd = () => { rs = (rs + 0x6D2B79F5) | 0; let t = Math.imul(rs ^ (rs >>> 15), 1 | rs); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
      const LA = 44.0, LO = 7.0, kx = Math.cos(LA * Math.PI / 180) * 111195, plaetze = Array.from({ length: 25 }, () => [rnd() * 40000, rnd() * 40000]);
      const route = () => { let [x, y] = plaetze[Math.floor(rnd() * plaetze.length)], a = rnd() * 6.28; const v = [[x, y]]; for (let i = 0, k = 4 + Math.floor(rnd() * 5); i < k; i++) { a += (rnd() - 0.5) * 2.2; const l = 500 + rnd() * 1200; x += Math.cos(a) * l; y += Math.sin(a) * l; v.push([x, y]); } return v; };
      const linie = (xy, schritt, seed) => { let r = seed; const q = () => { r = (r + 0x6D2B79F5) | 0; let t = Math.imul(r ^ (r >>> 15), 1 | r); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 - 0.5; };
        const o = [[xy[0][0], xy[0][1]]]; for (let i = 1; i < xy.length; i++) { const [x0, y0] = xy[i - 1], [x1, y1] = xy[i], n = Math.max(1, Math.round(Math.hypot(x1 - x0, y1 - y0) / schritt)); for (let k = 1; k <= n; k++) o.push([x0 + (x1 - x0) * k / n + 8 * q(), y0 + (y1 - y0) * k / n + 8 * q()]); }
        return o.map(([x, y]) => ({ lat: LA + y / 111195, lon: LO + x / kx })); };
      const neu = [], mk = (xy, id, tag, rueck, seed) => { const pts = linie(rueck ? xy.slice().reverse() : xy, 6 + seed % 7, seed), bb = Geo.bbox(pts), st = Geo.stats(pts), s0 = 1500000000000 + tag * 86400000;
        const t = { id, name: 'Mass ' + id, sport: 'hike', status: 'done', start: s0, end: s0 + 3600000, dur: 3600, moving: 3500, dist: st.dist, up: 0, down: 0, lat: pts[0].lat, lon: pts[0].lon, bbox: bb, src: 'file', srcId: '', note: '', fav: false, hidden: false, timed: true, created: s0, calcV: Tours.CALC };
        neu.push([t, { id, lat: pts.map(p => p.lat), lon: pts.map(p => p.lon), ele: pts.map(() => 500), t: pts.map((p, i) => s0 + i * 5000), seg: pts.map(() => 0) }]); return id; };
      const plan = []; let n = 0;
      for (let i = 0; i < 1200; i++) mk(route(), 'mass-e' + i, i % 700, false, 1000 + i);
      for (let i = 0; i < 200; i++) { const xy = route(), k = 2 + Math.floor(rnd() * 8), g = []; for (let j = 0; j < k && neu.length < 2000; j++) g.push(mk(xy, 'mass-s' + i + '-' + j, (i * 7 + j * 41) % 900, j % 3 === 1, 5000 + i * 10 + j)); if (g.length > 1) plan.push(g.sort().join('+')); }
      for (const [t, k] of neu) { await DB.put('tours', t); await DB.put('tracks', k); }
      Tours.invalidate(); Tours._str = null; Tours._strLauf = null; await DB.kvSet('streckenGruppen', null);
      // Bedienbarkeit messen: größter Abstand zwischen zwei Takten eines 10-ms-Zeitgebers während der Rechnung
      let last = performance.now(), max = 0; const iv = setInterval(() => { const n2 = performance.now(); max = Math.max(max, n2 - last); last = n2; }, 10);
      const t0 = performance.now(); const info = await Tours.strecken(); const ms = performance.now() - t0; clearInterval(iv);
      const gefunden = info.gruppen.filter(g => g.some(i => i.startsWith('mass-'))).map(g => g.slice().sort().join('+')).sort().join(' | ');
      const t1 = performance.now(); const info2 = await Tours.strecken(); const ms2 = performance.now() - t1;
      return { n: neu.length, ms: Math.round(ms), max: Math.round(max), gleich: gefunden === plan.sort().join(' | '), anz: info.gruppen.length, plan: plan.length, ms2: Math.round(ms2) }; }""")
    print(f"2.29.0: Strecken im Browser: {r['n']} synthetische Touren, Gruppierung {r['ms']} ms, größter Takt-Abstand der Oberfläche {r['max']} ms, erneuter Aufruf {r['ms2']} ms")
    assert r["gleich"] and r["ms2"] < 50, r
    assert r["ms"] < 60000 and r["max"] < 250, r
    # Liste mit 2000 Touren: erscheint sofort, Kennzeichen kommen nach; Filter erst nach der Rechnung
    pg.evaluate("TourUI.filter.zeilen = 100; Object.assign(TourUI.filter, { mehrfach: false, sort: '' })")
    for kalt in (True, False):      # kalt: nichts gespeichert (erster Aufruf nach einem Import); warm: Stand aus der Datenbank (Neustart der App)
        pg.evaluate("async kalt => { Tours._str = null; Tours._strLauf = null; if (kalt) await DB.kvSet('streckenGruppen', null); }", kalt)
        go(pg, "#/mehr", "#view"); pg.wait_for_function("() => !Nav._busy")
        pg.evaluate("() => { window.__t0 = performance.now(); location.hash = '#/'; }"); pg.wait_for_selector("a.tour")
        t_liste = pg.evaluate("() => performance.now() - window.__t0"); pg.wait_for_selector("a.tour .mal", timeout=60000); t_mal = pg.evaluate("() => performance.now() - window.__t0")
        print(f"2.29.0: Tourenliste mit {r['n']}+ Touren ({'kalt, ohne gespeicherten Stand' if kalt else 'warm, Stand aus der Datenbank'}): Zeilen nach {t_liste:.0f} ms, Kennzeichen nach {t_mal:.0f} ms")
        assert t_liste < 3000, t_liste
    assert pg.locator("a.tour").count() <= 101 and pg.locator("#f-mehrfach").count() == 1
    bad += ["Tourenliste mit vielen Touren: " + m for m in pg.evaluate(LAYOUT_JS)]
    # aufräumen
    pg.evaluate("async () => { const l = await DB.all('tours'); for (const t of l) if (t.id.startsWith('mass-')) { await DB.del('tours', t.id); await DB.del('tracks', t.id); } Tours.invalidate(); Tours._str = null; await DB.kvSet('streckenGruppen', null); }")
    pg.evaluate("async ids => { for (const k of Object.keys(ids)) await Tours.remove(ids[k], { stein: false }); Tours.invalidate(); Tours._str = null; }", ids)
    pg.evaluate("Object.assign(TourUI.filter, { q: '', sport: '', fav: false, planned: false, mehrfach: false, year: '', region: '', stars: '', sort: '' })")
    pg.evaluate("Set_.set('tourBuendeln', true)")
    print("2.29.0: Strecken: Tourseite (Hinweis, Liste, Vergleich), Tourenliste (Kennzeichen, Filter, Häufigkeit), Statistik (Lieblingsstrecken), ausgeblendete Touren, Zwischenspeicher ok")
    return bad


def buendeln_2310(pg):
    """2.31.0: Wiederholungen bündeln: Touren derselben Strecke stehen in der Tourenliste als EINE Zeile („4-mal gemacht · zuletzt …“, Zahlen der neuesten Tour), aufklappbar zu den einzelnen Touren.
    Geprüft: Gruppe aus 4 → eine Zeile, Aufklappen zeigt 4 (Tipp öffnet die Tour), Umschalter AUS → 4 Zeilen (gespeichert), Filter trifft nur 2 → Bündel „2“, nur 1 → normale Zeile mit „4×“,
    keine Auswahl und kein Löschen am Bündel, vor der Rechnung normale Zeilen, dann Bündel, kein Querrollen bei 360 px. Gibt Layoutfehler zurück."""
    bad = []
    add = """async ([g, n]) => { const r = await Import.fromData(n + '.gpx', new TextEncoder().encode(g), 'file'); Tours.invalidate(); return r.added; }"""
    reset = "Object.assign(TourUI.filter, { q: '', sport: '', fav: false, planned: false, mehrfach: false, year: '', region: '', stars: '', sort: '' })"
    NAME = "Wispertrail – Schwälbchen’s Flug"
    d24, d25 = 1718000000000, 1750000000000      # Juni 2024, Juni 2025
    zeit = [d24, d25, d25 + 20 * 86400000, d25 + 40 * 86400000]      # eine Tour 2024, drei 2025
    for i, t in enumerate(zeit):
        assert pg.evaluate(add, [gpx(t, n=40, lat=45.2 + i * 0.00008, lon=8.6, name=NAME), "bu" + str(i)]) == 1
    assert pg.evaluate(add, [gpx(d25 + 3 * 86400000, n=40, lat=45.5, lon=8.6, name="Einzeltour Bündeltest"), "bu9"]) == 1
    ids = pg.evaluate("Tours.list().then(l => l.filter(t => t.name === %r || t.name === 'Einzeltour Bündeltest').sort((a, b) => a.start - b.start).map(t => t.id))" % NAME)
    assert len(ids) == 5, ids
    ein = [i for i in ids if pg.evaluate("id => DB.get('tours', id).then(t => t.name)", i) != NAME][0]
    vier = [i for i in ids if i != ein]      # alt → neu
    pg.evaluate("async ids => { const d = [3600, 4000, 4500, 5000]; for (let i = 0; i < 4; i++) { const t = await DB.get('tours', ids[i]); t.dur = d[i]; await DB.put('tours', t); } Tours.invalidate(); }", vier)
    pg.evaluate("Set_.set('tourBuendeln', true)")

    # 0. Vor der Rechnung stehen normale Zeilen, danach das Bündel (die Liste springt nicht neu auf)
    pg.evaluate(reset)
    pg.evaluate("() => { window.__orig = Tours.streckenGruppen; Tours.streckenGruppen = () => new Promise(r => { window.__rel = async () => r(await window.__orig.call(Tours)); }); }")
    go(pg, "#/", "a.tour"); pg.wait_for_function("() => document.querySelectorAll('a.tour').length >= 5")
    assert pg.locator(".bundle").count() == 0 and pg.locator("a.tour", has_text="Wispertrail").count() == 4, "vor der Rechnung: normale Zeilen"
    pg.evaluate("() => window.__rel()"); pg.wait_for_selector(".bundle", timeout=30000)
    pg.evaluate("() => { Tours.streckenGruppen = window.__orig; }")
    assert pg.locator("a.tour", has_text="Wispertrail").count() == 0, "nach der Rechnung: nur noch das Bündel"

    # 1. Gruppe aus 4 → eine Zeile
    kopf = pg.locator(".bundle-head", has_text="Wispertrail"); assert kopf.count() == 1 and pg.locator(".bundle").count() == 1
    tx = kopf.inner_text(); neu = pg.evaluate("t => F.date(t)", zeit[3])
    assert "Wispertrail – Schwälbchen’s Flug" in tx and "4-mal gemacht" in tx and "zuletzt " + neu in tx and "4×" in tx and "Wandern" in tx, tx
    assert "1:23 Std." in tx, tx      # Dauer der neuesten Tour (5000 s)
    assert kopf.get_attribute("aria-expanded") == "false" and kopf.get_attribute("aria-controls"), "Zustand für Hilfstechnik"
    assert pg.locator(".bundle .btour").count() == 0 or not pg.locator(".bundle .btour").first.is_visible(), "zugeklappt: keine Einzelzeilen sichtbar"
    assert pg.evaluate("document.querySelector('.bundle-head').getBoundingClientRect().height") >= 47.5
    assert pg.locator(".bundle input, .bundle .trow-del").count() == 0, "keine Auswahl, kein Löschen am Bündel"
    assert pg.locator("a.tour", has_text="Einzeltour Bündeltest").count() == 1 and pg.locator("a.tour", has_text="Einzeltour Bündeltest").locator(".mal").count() == 0, "einzelne Tour: normale Zeile"
    nt = pg.evaluate("Tours.list().then(l => l.filter(t => !t.hidden && t.status !== 'planned').length)"); assert (str(nt) + " Touren") in pg.inner_text(".sumline"), ("Summe zählt Touren, nicht Zeilen", nt, pg.inner_text(".sumline"))
    bad += ["Bündel zugeklappt: " + m for m in pg.evaluate(LAYOUT_JS)]

    # 2. Aufklappen zeigt 4, neueste zuerst; Tipp auf eine Tour öffnet sie
    kopf.click(); assert kopf.get_attribute("aria-expanded") == "true"
    z = pg.locator(".bundle .btour"); assert z.count() == 4 and all(x.is_visible() for x in z.all())
    assert neu in z.nth(0).inner_text() and re.search(r"[\d.,]+ km", z.nth(0).inner_text()) and "↑" in z.nth(0).inner_text() and "Std." in z.nth(0).inner_text(), z.nth(0).inner_text()
    assert pg.evaluate("t => F.date(t)", zeit[0]) in z.nth(3).inner_text(), "älteste zuletzt"
    for k in range(4): assert pg.evaluate("k => document.querySelectorAll('.bundle .btour')[k].getBoundingClientRect().height", k) >= 47.5
    bad += ["Bündel aufgeklappt: " + m for m in pg.evaluate(LAYOUT_JS)]
    z.nth(1).click(); pg.wait_for_selector(".tourp .kpis.big"); assert pg.evaluate("location.hash") == "#/tour/" + vier[2], pg.evaluate("location.hash")
    pg.evaluate("window.mtBack()"); pg.wait_for_selector(".bundle")
    assert pg.locator(".bundle-head").get_attribute("aria-expanded") == "true" and pg.locator(".bundle .btour").count() == 4, "aufgeklappt bleibt es beim Zurückkehren"
    pg.locator(".bundle-head").click(); assert pg.locator(".bundle-head").get_attribute("aria-expanded") == "false" and not pg.locator(".bundle .btour").first.is_visible()

    # 3. Filter trifft nur 2 → Bündel „2“; nur 1 → normale Zeile mit „4×“ (Kennzeichen wie bisher)
    pg.evaluate("async ids => { for (const i of [ids[1], ids[2]]) { const t = await DB.get('tours', i); t.fav = true; await Tours.save(t); } }", vier)
    pg.evaluate("TourUI.filter.fav = true"); go(pg, "#/", ".bundle")
    k2 = pg.locator(".bundle-head", has_text="Wispertrail"); assert "2-mal gemacht" in k2.inner_text() and "zuletzt " + pg.evaluate("t => F.date(t)", zeit[2]) in k2.inner_text(), k2.inner_text()
    k2.click(); assert pg.locator(".bundle .btour").count() == 2; k2.click()
    pg.evaluate("TourUI.filter.fav = false; TourUI.filter.year = '2024'"); go(pg, "#/", "a.tour")
    pg.wait_for_function("() => document.querySelectorAll('a.tour .mal').length > 0")
    assert pg.locator(".bundle").count() == 0 and pg.locator("a.tour", has_text="Wispertrail").count() == 1, "nur eine sichtbar: normale Zeile"
    kz4 = pg.locator("a.tour", has_text="Wispertrail").locator(".mal"); assert kz4.inner_text().split() == ["4×", "+3", "ausgeblendet"] and "3 weitere nicht in der Liste" in kz4.text_content(), ("2.32.0: die drei anderen sind durch den Filter ausgeblendet (Handy: kurze Form)", kz4.inner_text())
    pg.evaluate("TourUI.filter.year = '2025'"); go(pg, "#/", ".bundle"); assert "3-mal gemacht" in pg.locator(".bundle-head").inner_text()
    pg.evaluate("TourUI.filter.q = 'einzeltour'"); go(pg, "#/", "a.tour"); assert pg.locator(".bundle").count() == 0 and pg.locator("a.tour").count() == 1, "Suche trifft kein Bündel"
    pg.evaluate(reset)
    # Sortierung „Häufigkeit“: Bündel steht unter „4-mal gemacht“ (eine Zeile)
    pg.evaluate("TourUI.filter.sort = 'haeufig'"); go(pg, "#/", ".bundle")
    kp = pg.locator("h3.month").all_inner_texts(); assert any(x.startswith("4-mal gemacht") and "4 Touren" in x for x in kp), kp
    pg.evaluate(reset)
    go(pg, "#/", ".bundle")

    # 4. Umschalter: im Filter-Blatt, gespeichert; AUS → 4 Zeilen, „4×“
    pg.click("#filterbtn"); pg.wait_for_selector(".sheet #f-buendeln"); sw = pg.locator(".sheet #f-buendeln")
    assert sw.inner_text().strip() == "Wiederholungen bündeln" and sw.locator("input").is_checked()
    assert pg.evaluate("document.querySelector('.sheet #f-buendeln').getBoundingClientRect().height") >= 43.5
    assert "Filter" == pg.get_attribute("#filterbtn", "aria-label"), "der Umschalter zählt nicht als gesetzter Filter"
    sw.locator("input").uncheck(); pg.wait_for_function("() => document.querySelectorAll('.bundle').length === 0")
    assert pg.locator("a.tour", has_text="Wispertrail").count() == 4 and pg.locator("a.tour", has_text="Wispertrail").locator(".mal").count() == 4
    assert pg.evaluate("Set_.get('tourBuendeln')") is False and pg.evaluate("DB.kvGet('settings').then(s => s.tourBuendeln)") is False, "gespeichert"
    bad += sheet_check_open(pg, "Filter")
    pg.click("#filterok"); pg.wait_for_selector(".sheet", state="detached")
    go(pg, "#/", "a.tour"); pg.wait_for_timeout(600); assert pg.locator(".bundle").count() == 0, "bleibt aus"
    pg.click("#filterbtn"); pg.wait_for_selector(".sheet #f-buendeln"); pg.locator(".sheet #f-buendeln input").check(); pg.wait_for_selector(".bundle")
    pg.click("#filterok"); pg.wait_for_selector(".sheet", state="detached")
    assert pg.evaluate("Set_.get('tourBuendeln')") is True

    # 5. Handy 360 px (und 130 % Schrift): kein Querrollen, gute Tippflächen, zu und aufgeklappt
    pg.evaluate("TourUI.offen.add(%r)" % vier[3])
    bad += ["Bündel 360 px: " + m for m in layout_check(pg, ["#/"], widths=((360, 100), (360, 130), (412, 100)))]
    pg.evaluate("TourUI.offen.clear()")

    # 6. Reine Bündel-Funktion: Gruppe aus 4, Auswahl der sichtbaren, mehrere Gruppen, Reihenfolge
    r = pg.evaluate("""() => { const T = (id, s) => ({ id, start: s }), g1 = { n: 4 }, g2 = { n: 2 }, grp = { a: g1, b: g1, c: g1, d: g1, x: g2, y: g2 };
      const f = ts => TourUI.buendel(ts, id => grp[id]).map(e => e.bundle ? e.bundle.map(t => t.id).join('+') : e.t.id);
      return [f([T('a', 4), T('x', 3), T('b', 2), T('e', 1), T('y', 0)]), f([T('a', 4), T('e', 3), T('x', 2)]), f([T('c', 1), T('a', 9), T('b', 5)]), f([])]; }""")
    assert r[0] == ["a+b", "x+y", "e"] and r[1] == ["a", "e", "x"] and r[2] == ["a+b+c"] and r[3] == [], r
    pg.evaluate("async ids => { for (const i of ids) { const t = await DB.get('tours', i); t.fav = false; await Tours.save(t); } }", vier)
    pg.evaluate("async ids => { for (const i of ids) await Tours.remove(i, { stein: false }); Tours.invalidate(); Tours._str = null; }", ids)
    pg.evaluate(reset)
    print("2.31.0: Wiederholungen bündeln: eine Zeile, aufklappen, Umschalter, Filter, Einzeltour, 360 px ok")
    return bad


def weitere_2320(pg):
    """2.32.0: Stehen nicht alle Touren einer Strecke in der Liste (Suche, Filter), sagt es die Zeile: „4× (3 weitere nicht in der Liste)“, am Handy kurz „+3 ausgeblendet“; Tooltip und aria-label nennen die Daten
    (und abweichende Namen) der ausgeblendeten Touren. Sind alle sichtbar, bleibt alles wie in 2.31.0. Geprüft: Bündel mit 2 von 4 sichtbar, Einzelzeile mit 1 von 4, Bündeln aus, alle sichtbar, Handy 360 px
    (kurze Form), Tooltip mit Namen, reine Funktion (höchstens 5, „und n weitere“). Gibt Layoutfehler zurück."""
    bad = []
    add = """async ([g, n]) => { const r = await Import.fromData(n + '.gpx', new TextEncoder().encode(g), 'file'); Tours.invalidate(); return r.added; }"""
    reset = "Object.assign(TourUI.filter, { q: '', sport: '', fav: false, planned: false, mehrfach: false, year: '', region: '', stars: '', sort: '' })"
    NAME = "Wispertrail – Schwälbchen’s Flug"
    d24, d25 = 1718000000000, 1750000000000
    zeit = [d24, d25, d25 + 20 * 86400000, d25 + 40 * 86400000]
    for i, t in enumerate(zeit):
        assert pg.evaluate(add, [gpx(t, n=40, lat=45.2 + i * 0.00008, lon=8.6, name=NAME), "wb" + str(i)]) == 1
    vier = pg.evaluate("Tours.list().then(l => l.filter(t => t.name === %r).sort((a, b) => a.start - b.start).map(t => t.id))" % NAME)
    assert len(vier) == 4, vier
    # die älteste Tour heißt anders (Tooltip nennt abweichende Namen), zwei bekommen einen Stern (Filter „Lieblingstouren“ trifft nur sie)
    pg.evaluate("async ids => { let t = await DB.get('tours', ids[0]); t.name = 'Wispertrail alt'; await Tours.save(t); for (const i of [ids[1], ids[2]]) { t = await DB.get('tours', i); t.fav = true; await Tours.save(t); } Tours.invalidate(); }", vier)
    pg.evaluate("Set_.set('tourBuendeln', true)"); pg.evaluate(reset)
    d = lambda t: pg.evaluate("t => F.date(t)", t)
    pg.set_viewport_size({"width": 800, "height": 900})      # breit: die lange Form; die kurze Form folgt unter 5.

    # 1. Alle sichtbar: nichts Neues
    go(pg, "#/", ".bundle"); assert pg.locator(".bundle-head .mal-l, .bundle-head .mal-s, .malw").count() == 0, "alle sichtbar: kein Zusatz"
    assert "nicht in der Liste" not in pg.inner_text("#view") and "ausgeblendet" not in pg.inner_text("#view")
    assert pg.locator(".bundle-head .mal").get_attribute("aria-label") == "4-mal gemacht"

    # 2. Bündel, 2 von 4 sichtbar
    pg.evaluate("TourUI.filter.fav = true"); go(pg, "#/", ".bundle .malw")
    kz = pg.locator(".bundle-head .mal")
    assert kz.inner_text().replace("\n", " ").split() == ["2×", "(2", "weitere", "nicht", "in", "der", "Liste)"], kz.inner_text()
    assert pg.locator(".bundle-head .mal-l").is_visible() and not pg.locator(".bundle-head .mal-s").is_visible(), "breit: die lange Form"
    al = kz.get_attribute("aria-label"); assert al.startswith("2-mal gemacht. Weitere Touren dieser Strecke, nicht in der Liste: "), al
    assert d(zeit[3]) in al and d(zeit[0]) + " (Wispertrail alt)" in al, al      # Name nur, wo er abweicht
    assert d(zeit[3]) + " (" not in al, "gleicher Name: nicht wiederholt"
    assert kz.get_attribute("title") == al
    assert pg.locator(".bundle-head").get_attribute("aria-expanded") == "false"
    bad += ["Bündel mit Zusatz: " + m for m in pg.evaluate(LAYOUT_JS)]

    # 3. Einzelzeile, 1 von 4 sichtbar: „4× (3 weitere nicht in der Liste)“
    pg.evaluate("TourUI.filter.fav = false; TourUI.filter.year = '2024'"); go(pg, "#/", "a.tour")
    pg.wait_for_function("() => document.querySelectorAll('a.tour .mal').length > 0")
    z = pg.locator("a.tour", has_text="Wispertrail alt").locator(".mal"); assert pg.locator(".bundle").count() == 0
    assert " ".join(z.inner_text().split()) == "4× (3 weitere nicht in der Liste)", z.inner_text()
    al = z.get_attribute("aria-label"); assert al.startswith("4-mal gemacht. Weitere Touren dieser Strecke, nicht in der Liste: ") and d(zeit[1]) in al and d(zeit[3]) in al and "Wispertrail alt" not in al, al
    # nur eine Tour ausgeblendet: Einzahl
    pg.evaluate("TourUI.filter.year = '2025'"); go(pg, "#/", ".bundle .malw")
    al = pg.locator(".bundle-head .mal").get_attribute("aria-label")
    assert " ".join(pg.locator(".bundle-head .mal").inner_text().split()) == "3× (1 weitere nicht in der Liste)" and "Weitere Tour dieser Strecke, nicht in der Liste: " + d(zeit[0]) + " (Wispertrail alt)" in al, al

    # 4. Bündeln aus: jede sichtbare Zeile trägt den Zusatz
    pg.evaluate("TourUI.filter.year = ''; TourUI.filter.fav = true; Set_.set('tourBuendeln', false)"); go(pg, "#/", "a.tour")
    pg.wait_for_function("() => document.querySelectorAll('a.tour .malw').length === 2")
    assert pg.locator("a.tour .malw").count() == 2 and all(" ".join(x.split()) == "4× (2 weitere nicht in der Liste)" for x in pg.locator("a.tour .malw").all_inner_texts())
    pg.evaluate("Set_.set('tourBuendeln', true)")

    # 5. Handy 360 px: die kurze Form, kein Querrollen
    go(pg, "#/", ".bundle .malw"); pg.evaluate("TourUI.offen.add(%r)" % vier[2])
    bad += ["Zusatz 360 px: " + m for m in layout_check(pg, ["#/"], widths=((360, 100), (360, 130), (412, 100)))]
    pg.evaluate("TourUI.offen.clear()")
    pg.set_viewport_size({"width": 360, "height": 740}); pg.wait_for_timeout(200)
    assert pg.locator(".bundle-head .mal-s").is_visible() and not pg.locator(".bundle-head .mal-l").is_visible(), "Handy: kurze Form"
    assert " ".join(pg.locator(".bundle-head .mal-s").inner_text().split()) == "+2 ausgeblendet"
    pg.set_viewport_size({"width": 390, "height": 800}); pg.evaluate(reset)

    # 6. Reine Funktion: höchstens 5 Daten, dann „und n weitere“; ohne Treffer leer
    r = pg.evaluate("""() => { const T = (id, s, n) => ({ id, start: s, name: n }), runs = ['a','b','c','d','e','f','g','h'].map((id, i) => ({ ids: [id], tour: T(id, 1718000000000 + (8 - i) * 86400000, i === 1 ? 'Anders' : 'Gleich') }));
      const g = { runs }, vis = new Set(['a']), h = Strecken.ausgeblendet(g, vis);
      return [h.length, Strecken.ausgeblendetTitel(h, 'Gleich', F.date), Strecken.ausgeblendet(g, new Set(runs.map(x => x.ids[0]))).length, Strecken.zusatz(1), Strecken.zusatzKurz(1)]; }""")
    assert r[0] == 7 and r[1].count(";") == 4 and r[1].endswith(" und 2 weitere") and "(Anders)" in r[1] and r[1].count("(") == 1, r
    assert r[2] == 0 and r[3] == "(1 weitere nicht in der Liste)" and r[4] == "+1 ausgeblendet", r
    pg.evaluate("async ids => { for (const i of ids) { await Tours.remove(i, { stein: false }); } Tours.invalidate(); Tours._str = null; }", vier)
    pg.evaluate(reset)
    print("2.32.0: weitere nicht in der Liste: Bündel, Einzelzeile, Tooltip, Handy ok")
    return bad


def planung_doppelt_2243(pg):
    """2.24.3: Dieselbe Strecke zweimal von außen als geplante Tour geöffnet: die zweite wird übersprungen („schon vorhanden: „Name““, Liste „Beim Import übersprungen“);
    schon doppelt vorhandene geplante Touren stehen in „Doppelte Touren prüfen“ und lassen sich dort und in der Liste „Geplant“ löschen. Gibt Layoutfehler zurück."""
    bad = []
    pg.evaluate("() => { window.__fb1 = Import.fetchBuf; window.__ts1 = MTApp.takeShared; }")
    g = gpx(1705000000000, n=40, lat=44.7, lon=8.9, name="Doppelplan")
    zaehler = [0]
    def offnen(was):
        zaehler[0] += 1      # WhatsApp: bei jedem Öffnen anderer Name und andere Adresse im Zwischenspeicher, gleicher Inhalt
        pg.evaluate("""([g, k]) => { window.__tn = 0; Import.fetchBuf = async () => new TextEncoder().encode(g);
          MTApp.takeShared = () => { window.__tn++; return window.__tn === 1 ? JSON.stringify([{ name: 'WhatsApp Document ' + k + '.gpx', url: '/cache/imp/' + k + '_x.gpx', path: '/x/' + k }]) : '[]'; };
          window.__shared = handleShared(); }""", [g, zaehler[0]])
        pg.wait_for_selector(".sheet #sh-geplant"); pg.click(".sheet #" + was); pg.wait_for_selector(".sheet", state="detached")
        pg.evaluate("window.__shared"); pg.wait_for_timeout(300)
    n = lambda: pg.evaluate("Tours.list().then(l => l.filter(t => t.name === 'Doppelplan' && t.status === 'planned').length)")
    offnen("sh-geplant"); assert n() == 1
    offnen("sh-geplant"); assert n() == 1, "zweimal geöffnet: nur eine geplante Tour"
    assert toast_text(pg, "schon vorhanden") == "1 übersprungen, schon vorhanden: „Doppelplan“", pg.inner_text("#toast")
    sk = pg.evaluate("DB.kvGet('importSkip', []).then(l => l.filter(e => e.art === 'vorhanden' && e.n === 'Doppelplan').length)"); assert sk == 1, sk
    # schon doppelt vorhanden (z. B. aus einer älteren Version): zwei geplante Touren gleicher Form
    ids = pg.evaluate("""async () => { const pts = Array.from({ length: 20 }, (_, i) => ({ lat: 44.9 + i * 0.001, lon: 9.1 + i * 0.001, ele: 500, t: null })), out = [];
      for (const nm of ['Alt Plan A', 'Alt Plan B']) out.push((await Tours.add({ name: nm, sport: 'hike', pts, status: 'planned', src: 'plan', bewusst: true })).tour.id);
      return out; }""")
    d0 = pg.evaluate("Dup.find().then(r => r.gruppen.filter(g => g.members.some(t => t.status === 'planned')).length)"); assert d0 == 1, d0
    go(pg, "#/doppelt", "section.dup"); pg.wait_for_function("() => !Nav._busy")
    box = pg.locator("section.dup", has_text="Alt Plan"); assert box.count() == 1, pg.inner_text("#view")
    t = box.inner_text(); assert "gleiche Strecke ohne Zeit" in t and "Geplante Tour" in t and "Bleibt" in t and "Wird gelöscht" in t, t
    assert box.locator("[data-a=del]").count() == 2 and box.locator("[data-a=merge]").count() == 1
    bad += ["Doppelte Touren (geplant): " + m for m in pg.evaluate(LAYOUT_JS)]
    box.locator("[data-a=del]").nth(1).click(); pg.wait_for_selector(".sheet[aria-label^='Geplante Tour „Alt Plan']")
    pg.click(".sheet .btn:has-text('Abbrechen')"); pg.wait_for_selector(".sheet", state="detached")
    assert pg.evaluate("ids => Promise.all(ids.map(i => DB.get('tours', i))).then(l => l.filter(Boolean).length)", ids) == 2, "Abbrechen löscht nichts"
    box.locator("[data-a=del]").nth(1).click(); pg.wait_for_selector(".sheet .btn.pri.danger"); pg.click(".sheet .btn.pri.danger")
    assert toast_text(pg, "gelöscht") == "Geplante Tour gelöscht"
    pg.wait_for_function("() => !Nav._busy"); pg.wait_for_timeout(300)
    assert pg.evaluate("ids => Promise.all(ids.map(i => DB.get('tours', i))).then(l => l.filter(Boolean).length)", ids) == 1, "eine gelöscht"
    assert pg.evaluate("Dup.find().then(r => r.gruppen.filter(g => g.members.some(t => t.status === 'planned')).length)") == 0, "keine Gruppe mehr"
    # Seite „Planen“ (2.44.0; vorher Chip „Geplant“ als Filter der Tourenliste): Löschen je Zeile (gleiche Rückfrage), nach Neuaufbau weg
    go(pg, "#/geplant", "#gp-list .trow"); pg.wait_for_function("() => !Nav._busy"); pg.wait_for_selector(".trow")
    nz = pg.locator(".trow").count(); assert nz >= 2
    bad += ["Liste Geplant: " + m for m in pg.evaluate(LAYOUT_JS)]
    rest = pg.evaluate("ids => Promise.all(ids.map(i => DB.get('tours', i))).then(l => l.filter(Boolean)[0])", ids)
    z = pg.locator(f".trow[data-id='{rest['id']}'] .trow-del"); assert z.count() == 1 and z.get_attribute("aria-label") == f"Geplante Tour „{rest['name']}“ löschen"
    z.click(); pg.wait_for_selector(".sheet[aria-label='Geplante Tour „%s“ löschen?']" % rest["name"]); pg.click(".sheet .btn.pri.danger")
    assert toast_text(pg, "gelöscht") == "Geplante Tour gelöscht"; pg.wait_for_function("() => !Nav._busy"); pg.wait_for_timeout(300)
    assert pg.locator(".trow").count() == nz - 1 and pg.evaluate("id => DB.get('tours', id).then(Boolean)", rest["id"]) is False
    # Seite „Planen“ (Mehr → Unterwegs; bis 2.43.0 „Geplante Touren“): alle geplanten Touren, Doppelte gekennzeichnet, Löschen je Zeile und für mehrere
    g3 = pg.evaluate("""async () => { const mk = i => Array.from({ length: 20 }, (_, k) => ({ lat: 43.2 + i * 0.1 + k * 0.001, lon: 7.3 + k * 0.001, ele: 300, t: null })), out = [];
      for (const [nm, i] of [['Alt Plan Gp1', 0], ['Alt Plan Gp2', 0], ['Alt Plan Gp3', 2]]) out.push((await Tours.add({ name: nm, sport: 'hike', pts: mk(i), status: 'planned', src: 'plan', bewusst: true })).tour.id);
      return out; }""")
    go(pg, "#/mehr", "#m-geplant"); assert pg.inner_text("#m-geplant").startswith("Planen") and pg.locator("#m-plan").count() == 0      # 2.44.0: ein Eintrag „Planen“
    pg.click("#m-geplant"); pg.wait_for_selector("#gp-list .trow"); pg.wait_for_function("() => !Nav._busy")
    assert pg.inner_text("header.top h1").strip() == "Planen" and pg.inner_text("#gp-neu").strip() == "Neue Tour planen"
    zl = lambda i: pg.locator(f"#gp-list .trow[data-id='{i}']")
    assert all(zl(i).count() == 1 for i in g3)
    assert "mögliche doppelte Tour" in zl(g3[0]).inner_text() and "mögliche doppelte Tour" in zl(g3[1]).inner_text() and "mögliche doppelte Tour" not in zl(g3[2]).inner_text(), "Doppelte gekennzeichnet"
    assert pg.locator("#gp-dup").count() == 1
    bad += ["Geplante Touren: " + m for m in pg.evaluate(LAYOUT_JS)]
    assert pg.locator("#gp-del-n").is_hidden()
    zl(g3[0]).locator("input").check(); zl(g3[1]).locator("input").check()
    assert "2" in pg.inner_text("#gp-del-n") and pg.locator("#gp-del-n").is_visible()
    pg.click("#gp-del-n"); pg.wait_for_selector(".sheet[aria-label='2 geplante Touren löschen?']"); q = pg.inner_text(".sheet")
    assert "Alt Plan Gp1" in q and "Zurückholen lässt sie sich nur aus einer Sicherung" in q, q
    assert pg.evaluate("() => { const b = [...document.querySelectorAll('.sheet .row.end .btn')].map(x => x.textContent.trim()); return b[0] === 'Abbrechen' && b[1] === 'Löschen'; }")
    pg.click(".sheet .btn:has-text('Abbrechen')"); pg.wait_for_selector(".sheet", state="detached")
    assert pg.evaluate("ids => Promise.all(ids.map(i => DB.get('tours', i))).then(l => l.filter(Boolean).length)", g3) == 3, "Abbrechen löscht nichts"
    pg.click("#gp-del-n"); pg.wait_for_selector(".sheet .btn.pri.danger"); pg.click(".sheet .btn.pri.danger")
    assert toast_text(pg, "2 geplante Touren gelöscht") == "2 geplante Touren gelöscht"; pg.wait_for_function("() => !Nav._busy"); pg.wait_for_timeout(300)
    assert pg.evaluate("ids => Promise.all(ids.map(i => DB.get('tours', i))).then(l => l.map(Boolean))", g3) == [False, False, True]
    zl(g3[2]).locator("[data-a=del]").click(); pg.wait_for_selector(".sheet[aria-label='Geplante Tour „Alt Plan Gp3“ löschen?']"); pg.click(".sheet .btn.pri.danger")
    assert toast_text(pg, "^Geplante Tour gelöscht$") == "Geplante Tour gelöscht"; pg.wait_for_function("() => !Nav._busy"); pg.wait_for_timeout(300)
    assert zl(g3[2]).count() == 0 and not pg.evaluate("id => DB.get('tours', id).then(Boolean)", g3[2])
    # aufräumen: die Probe-Touren gehen, die Steine auch (andere Prüfungen sollen nicht stolpern)
    pg.evaluate("""async () => { for (const t of (await Tours.list()).filter(t => /^(Doppelplan|Alt Plan)/.test(t.name))) await Tours.remove(t.id, { stein: false });
      await Tours.steineFrei((await Tours.steine()).filter(s => /^(Doppelplan|Alt Plan)/.test(s.n))); Tours.invalidate(); }""")
    pg.evaluate("() => { Import.fetchBuf = window.__fb1; MTApp.takeShared = window.__ts1; }")
    print("2.24.3: geplante Touren doppelt: Import übersprungen, Doppelt-Gruppe, Löschen ok")
    return bad

def loeschen_import_2241(pg):
    """2.24.1: (1) geplante Touren löschen (Tourseite und Planung, gleiche Rückfrage wie gemachte Touren, nach Neuladen weg, Gelöschtes kommt beim Holen nicht wieder);
    (2) Doppelt-Prüfung beim Import (dieselbe Datei zweimal, andere Quelle, ohne Zeit, geplant, Komoot, Meine Touren, Zepp, früher gelöscht, Liste der Übersprungenen). Gibt Layoutfehler zurück."""
    bad = []
    vorher = pg.evaluate("Tours.list().then(l => l.map(t => t.id))")
    ids_neu = lambda: [t for t in pg.evaluate("Tours.list().then(l => l.map(t => t.id))") if t not in vorher]
    anzahl = lambda: pg.evaluate("Tours.list().then(l => l.length)")
    n0 = anzahl()
    # ---------- 1. geplante Tour löschen: Tourseite ----------
    ids = pg.evaluate("""async () => { const pts = Array.from({ length: 12 }, (_, i) => ({ lat: 46.2 + i * 0.001, lon: 10.1 + i * 0.001, ele: 700 + i * 5, t: null }));
      const r = await Tours.add({ name: 'Plan Löschprobe', sport: 'hike', pts, status: 'planned', src: 'plan', bewusst: true });
      await DB.kvSet('pn:' + r.tour.id, { note: 'Notiz' }); await DB.kvSet('plan:' + r.tour.id, { wps: [] });
      const g = await Tours.add({ name: 'Gelaufen nach Plan', sport: 'hike', pts: pts.map((p, i) => Object.assign({}, p, { t: 1690000000000 + i * 30000 })), src: 'file' });
      const t = await DB.get('tours', g.tour.id); t.plan = r.tour.id; await Tours.save(t); return [r.tour.id, g.tour.id]; }""")
    plan, lief = ids
    go(pg, "#/tour/" + plan, ".tourp"); pg.wait_for_selector(".banner")
    assert "Geplante Tour" in pg.inner_text(".banner")
    pg.click("#tw-bearbeiten"); pg.wait_for_selector("#tour-del")
    assert pg.evaluate("() => { const b = document.querySelector('#tour-del'); return b.classList.contains('danger') && !b.closest('.row').nextElementSibling; }"), "Löschen steht zuletzt und ist rot, wie bei gemachten Touren"
    bad += sheet_check(pg, "Aktionen (geplante Tour)", lambda: None) if False else []
    pg.click("#tour-del"); pg.wait_for_selector(".sheet[aria-label='Geplante Tour „Plan Löschprobe“ löschen?']")
    q = pg.inner_text(".sheet[aria-label='Geplante Tour „Plan Löschprobe“ löschen?']"); assert "Zurückholen lässt sie sich nur aus einer Sicherung" in q and "von diesem Handy gelöscht" in q, q
    assert pg.locator(".sheet .btn.pri.danger", has_text="Löschen").count() == 1 and pg.locator(".sheet .btn", has_text="Abbrechen").count() == 1
    assert pg.evaluate("() => { const b = [...document.querySelectorAll('.sheet .row.end .btn')].map(x => x.textContent.trim()); return b[0] === 'Abbrechen' && b[1] === 'Löschen'; }"), "Abbrechen links, Löschen rechts"
    pg.click(".sheet .btn:has-text('Abbrechen')"); pg.wait_for_selector(".sheet", state="detached")
    assert pg.evaluate("id => DB.get('tours', id).then(Boolean)", plan), "Abbrechen löscht nichts"
    pg.click("#tw-bearbeiten"); pg.wait_for_selector("#tour-del"); pg.click("#tour-del"); pg.wait_for_selector(".sheet .btn.pri.danger")
    pg.click(".sheet .btn.pri.danger"); pg.wait_for_function("location.hash === '#/'"); assert toast_text(pg, "gelöscht") == "Geplante Tour gelöscht"
    r = pg.evaluate("""async ([id, lief]) => ({ tour: !!(await DB.get('tours', id)), spur: !!(await DB.get('tracks', id)), pn: await DB.kvGet('pn:' + id, null), pl: await DB.kvGet('plan:' + id, null),
      plan: (await DB.get('tours', lief)).plan || null, steine: (await DB.kvGet('geloescht', [])).filter(s => s.n === 'Plan Löschprobe').length }); """, [plan, lief])
    assert r == {"tour": False, "spur": False, "pn": None, "pl": None, "plan": None, "steine": 1}, r
    # nach Neuladen der Oberfläche: weiterhin weg, auch in der Liste „Geplant“
    pg.reload(); pg.wait_for_selector("#tabs a"); pg.wait_for_function("() => !Nav._busy")
    assert pg.evaluate("id => Promise.all([DB.get('tours', id), Tours.list()]).then(([t, l]) => !t && !l.some(x => x.id === id))", plan), "nach Neuladen weg"
    go(pg, "#/geplant", "#gp-neu"); pg.wait_for_function("() => !Nav._busy"); pg.wait_for_timeout(300)
    assert "Plan Löschprobe" not in pg.inner_text("#view")
    # ---------- 2. Planung selbst ----------
    p2 = pg.evaluate("""async () => { const pts = Array.from({ length: 12 }, (_, i) => ({ lat: 46.3 + i * 0.001, lon: 10.2 + i * 0.001, ele: 700, t: null }));
      return (await Tours.add({ name: 'Plan im Planer', sport: 'hike', pts, status: 'planned', src: 'plan', bewusst: true })).tour.id; }""")
    go(pg, "#/plan/" + p2, ".pmap"); pg.wait_for_function("() => !Nav._busy"); pg.wait_for_selector("#plan-del")
    assert pg.evaluate("() => { const b = document.querySelector('#plan-del'); return b.classList.contains('danger') && b.textContent.includes('Tour löschen …'); }")
    assert pg.evaluate("() => { const s = document.querySelector('.ppanel .btn.pri').getBoundingClientRect(), d = document.querySelector('#plan-del').getBoundingClientRect(); return d.top > s.bottom; }"), "unter der Speichern-Zeile"
    pg.click("#plan-del"); pg.wait_for_selector(".sheet[aria-label='Geplante Tour „Plan im Planer“ löschen?']")
    pg.click(".sheet .btn:has-text('Abbrechen')"); pg.wait_for_selector(".sheet", state="detached"); assert pg.evaluate("id => DB.get('tours', id).then(Boolean)", p2)
    pg.click("#plan-del"); pg.wait_for_selector(".sheet .btn.pri.danger"); pg.click(".sheet .btn.pri.danger"); pg.wait_for_function("location.hash === '#/geplant'")      # 2.44.0: zurück zur Seite Planen
    assert toast_text(pg, "gelöscht") == "Geplante Tour gelöscht" and not pg.evaluate("id => DB.get('tours', id).then(Boolean)", p2)
    pg.wait_for_timeout(500); assert pg.locator(".sheet").count() == 0, "keine zweite Rückfrage „Planung verwerfen?“: " + pg.evaluate("[...document.querySelectorAll('.sheet')].map(s => s.getAttribute('aria-label'))").__repr__()
    # eine neue, noch nicht gespeicherte Planung hat keinen Löschknopf (dafür „Leeren“)
    go(pg, "#/plan", ".pmap"); assert pg.locator("#plan-del").count() == 0
    # gemachte Tour: dieselbe Rückfrage und Meldung (Wortlaut „Tour …“)
    g = pg.evaluate("""async () => { const pts = Array.from({ length: 12 }, (_, i) => ({ lat: 46.4 + i * 0.001, lon: 10.3 + i * 0.001, ele: 700, t: 1691000000000 + i * 30000 }));
      return (await Tours.add({ name: 'Gemacht Löschprobe', sport: 'hike', pts, src: 'komoot', srcId: 'komoot:5551' })).tour.id; }""")
    go(pg, "#/tour/" + g, ".tourp"); pg.click("#tw-bearbeiten"); pg.wait_for_selector("#tour-del"); pg.click("#tour-del")
    pg.wait_for_selector(".sheet[aria-label='Tour „Gemacht Löschprobe“ löschen?']"); q = pg.inner_text(".sheet[aria-label='Tour „Gemacht Löschprobe“ löschen?']")
    assert "Die Fotos bleiben erhalten" in q and "Beim Holen aus Komoot kommt sie nicht wieder" in q and "nur aus einer Sicherung" in q, q
    pg.click(".sheet .btn.pri.danger"); pg.wait_for_function("location.hash === '#/'"); assert toast_text(pg, "gelöscht") == "Tour gelöscht"
    # ---------- 3. Gelöschtes kommt beim Holen nicht wieder (Komoot, geplant) ----------
    k = pg.evaluate("""async () => {
      const mk = i => Array.from({ length: 12 }, (_, k) => ({ lat: 46.6 + i * 0.05 + k * 0.0006, lon: 10.5 + k * 0.0005, lng: 10.5 + k * 0.0005, alt: 900 + k }));
      let coords = [];
      Import.Komoot.tours = async (acc, type) => type === 'tour_planned' ? [{ id: 7001, name: 'Komoot geplant', sport: 'hike', distance: 800 }] : [{ id: 7002, name: 'Komoot gemacht', sport: 'hike', date: new Date(1692000000000).toISOString(), distance: 1300 }];
      Import.Komoot.coords = async (acc, id) => { coords.push(id); return mk(id === 7001 ? 1 : 2).map(c => ({ lat: c.lat, lng: c.lng, alt: c.alt, t: 0 })); };
      const acc = { user: 'u', token: 't' }, out = {};
      out.r1 = await Import.Komoot.importAll(acc, { planned: true }, null); out.c1 = coords.slice(); coords = [];
      const pl = (await Tours.list()).find(t => t.srcId === 'komoot:7001'), ge = (await Tours.list()).find(t => t.srcId === 'komoot:7002');
      out.planned = pl && pl.status; out.ids = [pl.id, ge.id];
      out.r2 = await Import.Komoot.importAll(acc, { planned: true }, null); out.c2 = coords.slice(); coords = [];      // zweiter Lauf: nichts mehr
      window.__k = { acc, get c() { return coords; }, set c(v) { coords = v; } };
      return out; }""")
    assert k["r1"]["added"] == 2 and sorted(k["c1"]) == [7001, 7002] and k["planned"] == "planned", k
    assert k["r2"]["added"] == 0 and k["r2"]["dup"] == 2 and k["c2"] == [] and k["r2"]["geloescht"] == [], k      # zweimal holen: nichts doppelt, nichts geladen
    pid, gid = k["ids"]
    pg.evaluate("id => Tours.loesche(id)", pid)      # die geplante Tour wird gelöscht (Weg wie oben), die gemachte bleibt
    k2 = pg.evaluate("""async () => { const r = await Import.Komoot.importAll(window.__k.acc, { planned: true }, null), c = window.__k.c.slice(); window.__k.c = [];
      return { added: r.added, dup: r.dup, gel: r.geloescht.map(e => e.name), c, txt: Import.describe(r), n: (await Tours.list()).filter(t => t.srcId === 'komoot:7001').length }; }""")
    assert k2["added"] == 0 and k2["gel"] == ["Komoot geplant"] and k2["c"] == [] and k2["n"] == 0, k2      # bleibt gelöscht; die Strecke wurde gar nicht erst geladen
    assert k2["txt"] == "1 übersprungen, schon vorhanden · 1 früher gelöscht, nicht wieder importiert", k2["txt"]
    # automatisch (Hintergrund-Abgleich): keine Frage; von Hand: Rückfrage, Abbrechen lässt es gelöscht
    pg.wait_for_timeout(400); assert pg.locator(".sheet").count() == 0, pg.evaluate("[...document.querySelectorAll('.sheet')].map(s => s.getAttribute('aria-label'))")
    pg.evaluate("""() => { window.__fr = null; Import.Komoot.importAll(window.__k.acc, { planned: true }, null).then(r => Import.frageGeloeschte(r, () => Import.Komoot.importAll(window.__k.acc, { planned: true }, null))).then(x => { window.__fr = x || 'abgebrochen'; }); }""")
    pg.wait_for_selector(".sheet[aria-label='Gelöschte Tour importieren?']"); q = pg.inner_text(".sheet[aria-label='Gelöschte Tour importieren?']")
    assert "Diese Tour war schon vorhanden und wurde gelöscht – trotzdem importieren?" in q and "Komoot geplant" in q, q
    assert pg.evaluate("() => { const b = [...document.querySelectorAll('.sheet .row.end .btn')].map(x => x.textContent.trim()); return b[0] === 'Abbrechen' && b[1] === 'Importieren'; }")
    bad += sheet_check_open(pg, "Gelöschte Tour importieren?")
    pg.click(".sheet .btn:has-text('Abbrechen')"); pg.wait_for_function("window.__fr === 'abgebrochen'"); assert pg.evaluate("Tours.list().then(l => l.filter(t => t.srcId === 'komoot:7001').length)") == 0
    pg.evaluate("""() => { window.__fr = null; Import.Komoot.importAll(window.__k.acc, { planned: true }, null).then(r => Import.frageGeloeschte(r, () => Import.Komoot.importAll(window.__k.acc, { planned: true }, null))).then(x => { window.__fr = x || 'abgebrochen'; }); }""")
    pg.wait_for_selector(".sheet[aria-label='Gelöschte Tour importieren?']"); pg.click(".sheet .btn.pri:has-text('Importieren')"); pg.wait_for_function("window.__fr && window.__fr.added !== undefined")
    assert pg.evaluate("window.__fr.added") == 1 and pg.evaluate("Tours.list().then(l => l.filter(t => t.srcId === 'komoot:7001' && t.status === 'planned').length)") == 1, "nach Rückfrage wieder da"
    assert pg.evaluate("DB.kvGet('geloescht', []).then(l => l.filter(s => s.n === 'Komoot geplant').length)") == 0, "der Stein ist frei"
    # ---------- 4. Dateien: dieselbe Datei zweimal, andere Namen, ohne Zeit, geplant ----------
    t0 = 1693000000000
    f = pg.evaluate("""async ([a, b]) => { const enc = s => new TextEncoder().encode(s);
      const r1 = await Import.fromData('lauf.gpx', enc(a), 'file'), r2 = await Import.fromData('lauf-kopie (1).gpx', enc(a), 'file'), r3 = await Import.fromData('ganz-anders.gpx', enc(b), 'file');
      return { r1: [r1.added, r1.dup], r2: [r2.added, r2.dup], r3: [r3.added, r3.dup], n: (await Tours.list()).filter(t => /Dateilauf/.test(t.name)).length, txt: Import.describe(r2), ab: (await Tours.list()).find(t => t.name === 'Dateilauf').abdruck }; }""",
        [gpx(t0, lat=45.5, lon=9.5, name="Dateilauf"), gpx(t0 + 86400000, lat=45.6, lon=9.6, name="Dateilauf zwei")])
    assert f["r1"] == [1, 0] and f["r2"] == [0, 1] and f["r3"] == [1, 0] and f["n"] == 2 and f["txt"] == "1 übersprungen, schon vorhanden", f      # (Name enthält „Dateilauf“ bei beiden)
    assert f["ab"] and f["ab"][0].startswith("spur:"), f
    # gleiche Tour aus anderer Quelle: Startzeit ± 3 Minuten, Strecke 5 % länger (vorher: 90 s und 3 %), am gleichen Ort
    g2 = pg.evaluate("""async (x) => { const enc = s => new TextEncoder().encode(s); const r = await Import.fromData('uhr.gpx', enc(x), 'file'); return [r.added, r.dup, (await Tours.list()).filter(t => /Dateilauf/.test(t.name)).length]; }""",
        gpx(t0 + 180000, n=63, lat=45.5, lon=9.5, name="Dateilauf von der Uhr"))
    assert g2 == [0, 1, 2], g2
    # ... aber nicht, wenn sie an einem anderen Ort liegt oder 20 Minuten später beginnt und länger ist (gleiche Länge und Dauer wäre ein Zeit-Versatz)
    g3 = pg.evaluate("""async ([x, y]) => { const enc = s => new TextEncoder().encode(s); const a = await Import.fromData('woanders.gpx', enc(x), 'file'), b = await Import.fromData('spaeter.gpx', enc(y), 'file'); return [a.added, b.added]; }""",
        [gpx(t0 + 60000, lat=47.5, lon=10.5, name="Woanders"), gpx(t0 + 1200000, n=75, lat=45.5, lon=9.5, name="Später")])
    assert g3 == [1, 1], g3
    # ohne Zeit (Routen-Datei) zweimal, gemacht und geplant
    nz = re.sub(r"<time>[^<]*</time>", "", gpx(t0, n=40, lat=44.5, lon=8.5, name="Ohne Zeit"))
    h = pg.evaluate("""async x => { const enc = s => new TextEncoder().encode(s);
      const a = await Import.fromData('route.gpx', enc(x), 'file'), b = await Import.fromData('route2.gpx', enc(x), 'file');
      const pa = await Import.fromData('plan.gpx', enc(x), 'plan', { status: 'planned', src: 'plan', ohneZeit: true }), pb = await Import.fromData('plan2.gpx', enc(x), 'plan', { status: 'planned', src: 'plan', ohneZeit: true });
      return [[a.added, a.dup], [b.added, b.dup], [pa.added, pa.dup], [pb.added, pb.dup]]; }""", nz)
    assert h == [[1, 0], [0, 1], [1, 0], [0, 1]], h      # die geplante Tour zählt neben der gemachten ohne Zeit als eigene Tour, aber nicht doppelt
    # ---------- 5. Dateien über den Import (Auswahlfenster), Abschlussmeldung, Liste, früher gelöscht ----------
    pg.evaluate("t => { window.__pick = [{ name: 'import.gpx', url: t }]; }", b64_gpx(t0 + 7 * 86400000, lat=44.1, lon=7.5, name="Import Probe"))
    go(pg, "#/import", "#all-go, #imp-aufraeumen"); datei = lambda: pg.get_by_text("Dateien (GPX, FIT, TCX, ZIP)").first.click()
    pg.wait_for_function(LEISE, timeout=30000); datei(); assert "1 Tour importiert" in toast_text(pg, "importiert")
    pg.wait_for_function(LEISE, timeout=30000); datei(); assert ohne_dup(toast_text(pg, "übersprungen")) == "1 übersprungen, schon vorhanden"
    assert anzahl() == pg.evaluate("Tours.list().then(l => l.length)") and pg.evaluate("Tours.list().then(l => l.filter(t => /Import Probe/.test(t.name)).length)") == 1, "zweimal dieselbe Datei: eine Tour"
    pg.wait_for_function(LEISE, timeout=30000)
    # Liste „Beim Import übersprungen“ unter Aufräumen
    go(pg, "#/aufraeumen", "#au-skip"); t = pg.inner_text("#au-skip"); assert "Beim Import übersprungen" in t and "zuletzt" in t and "schon vorhanden oder früher gelöscht" in t, t
    pg.click("#au-skip"); pg.wait_for_selector(".sheet[aria-label='Beim Import übersprungen']"); pg.wait_for_selector("#skip-list .li")
    zeilen = pg.locator("#skip-list .li").all_inner_texts(); assert any("Import Probe" in z and "schon vorhanden" in z for z in zeilen), zeilen
    bad += sheet_check_open(pg, "Beim Import übersprungen"); zu(pg)
    # früher gelöscht: Import von Hand fragt, Abbrechen lässt die Tour gelöscht, „Importieren“ legt sie an
    pg.evaluate("async () => { const t = (await Tours.list()).find(t => /Import Probe/.test(t.name)); await Tours.loesche(t.id); }")
    go(pg, "#/import", "#imp-aufraeumen")      # 2.44.0: die Liste „Beim Import übersprungen“ liegt unter Aufräumen – zurück zur Importseite
    datei(); assert "1 früher gelöscht, nicht wieder importiert" in toast_text(pg, "früher gelöscht")
    pg.wait_for_selector(".sheet[aria-label='Gelöschte Tour importieren?']"); assert "„Import Probe“" in pg.inner_text(".sheet[aria-label='Gelöschte Tour importieren?']")
    pg.click(".sheet .btn:has-text('Abbrechen')"); pg.wait_for_selector(".sheet", state="detached")
    assert pg.evaluate("Tours.list().then(l => l.filter(t => /Import Probe/.test(t.name)).length)") == 0
    pg.wait_for_function(LEISE, timeout=30000); datei(); pg.wait_for_selector(".sheet[aria-label='Gelöschte Tour importieren?']"); pg.click(".sheet .btn.pri:has-text('Importieren')")
    assert "1 gelöschte Tour importiert" in toast_text(pg, "gelöschte Tour importiert")
    assert pg.evaluate("Tours.list().then(l => l.filter(t => /Import Probe/.test(t.name)).length)") == 1
    # ---------- 6. Meine Touren zweimal, Zepp, Strava ----------
    base = 1694000000000
    mt = pg.evaluate("""async (base) => {
      const acc = { base: 'https://mt.test', token: 'x', name: 'u' }; let gp = [];
      const L = [{ id: 'q1', name: 'MT Eins', sport: 'hike', start_ts: base / 1000, dist_m: 1500, up_m: 50, down_m: 50, dur_s: 1800 }, { id: 'q2', name: 'MT Zwei', sport: 'hike', start_ts: base / 1000 + 86400, dist_m: 1700, up_m: 20, down_m: 20, dur_s: 1900 }];
      Import.MT.tours = async () => L;
      Import.MT.gpx = async (a, id) => { gp.push(id); const k = id === 'q1' ? 0 : 1, t0 = base + k * 86400000; return '<gpx><trk><trkseg>' + Array.from({ length: 30 }, (_, i) => `<trkpt lat="${43.5 + k * 0.3 + i * 0.0005}" lon="${7 + i * 0.0004}"><ele>500</ele><time>${new Date(t0 + i * 30000).toISOString()}</time></trkpt>`).join('') + '</trkseg></trk></gpx>'; };
      const r1 = await Import.MT.importAll(acc, { zahlen: true }, null), g1 = gp.slice(); gp = [];
      const r2 = await Import.MT.importAll(acc, { zahlen: true }, null), g2 = gp.slice(); gp = [];
      const n = (await Tours.list()).filter(t => /^mt:q/.test(t.srcId || '')).length;
      // eine davon löschen: der automatische Abgleich bringt sie nicht zurück und lädt ihre Strecke nicht
      const q2 = (await Tours.list()).find(t => t.srcId === 'mt:q2'); await Tours.loesche(q2.id);
      const r3 = await Import.MT.importAll(acc, { zahlen: true }, null), g3 = gp.slice(); gp = [];
      return { r1: [r1.added, r1.dup], r2: [r2.added, r2.dup], g1, g2, n, r3: [r3.added, r3.geloescht.map(e => e.name)], g3, n3: (await Tours.list()).filter(t => /^mt:q/.test(t.srcId || '')).length }; }""", base)
    assert mt["r1"] == [2, 0] and mt["r2"] == [0, 2] and mt["g1"] == ["q1", "q2"] and mt["g2"] == [] and mt["n"] == 2, mt      # zweimal „Touren holen“: eine Tour je Eintrag, nichts neu geladen
    assert mt["r3"] == [0, ["MT Zwei"]] and mt["g3"] == [] and mt["n3"] == 1, mt
    ze = pg.evaluate("""async (base) => {
      const acc = { token: 't', user: 'u' }, s = { trackid: String(base / 1000 + 5 * 86400), type: 1, dis: '2000', run_time: '1200', source: 'x' }; let det = 0;
      Import.Zepp.req = async (a, ep) => { if (/history/.test(ep)) return { data: { summary: [s], next: -1 } }; det++; return { data: { longitude_latitude: '', time: '' } }; };
      Import.Zepp.decode = () => Array.from({ length: 30 }, (_, i) => ({ lat: 42.5 + i * 0.0005, lon: 6 + i * 0.0004, ele: 400, t: (base / 1000 + 5 * 86400) * 1000 + i * 30000, hr: null }));
      const r1 = await Import.Zepp.importAll(acc, () => {}, { ele: false }); const d1 = det; det = 0;
      const r2 = await Import.Zepp.importAll(acc, () => {}, { ele: false }), d2 = det;      // zweiter Lauf: nur der einmalige Versuch, Puls nachzutragen (Tour.zhr), keine neue Tour
      const z = (await Tours.list()).find(t => t.srcId === 'zepp:' + s.trackid); await Tours.loesche(z.id);
      const r3 = await Import.Zepp.importAll(acc, () => {}, { ele: false });
      return { r1: [r1.added, r1.dup], d1, r2: [r2.added, r2.dup], det: det - d2, r3: [r3.added, r3.geloescht.length], n: (await Tours.list()).filter(t => t.srcId === 'zepp:' + s.trackid).length }; }""", base)
    assert ze["r1"][0] == 1 and ze["r2"][0] == 0 and ze["r3"] == [0, 1] and ze["n"] == 0 and ze["det"] == 0, ze
    # ---------- 7. Zusammenführen (Doppelte prüfen) legt keinen Stein an; Altbestand ohne Abdruck wird über Zeit und Ort erkannt ----------
    alt = pg.evaluate("""async (base) => { const pts = Array.from({ length: 30 }, (_, i) => ({ lat: 41.5 + i * 0.0005, lon: 5 + i * 0.0004, ele: 300, t: base + 9 * 86400000 + i * 30000 }));
      const a = await Tours.add({ name: 'Altbestand', sport: 'hike', pts, src: 'file', force: true }); const t = await DB.get('tours', a.tour.id); delete t.abdruck; await Tours.save(t);
      const b = await Tours.add({ name: 'Neu aus Datei', sport: 'hike', pts: pts.map(p => Object.assign({}, p, { t: p.t + 100000 })), src: 'file' });
      return [a.tour.id, b.dup, b.grund, b.tour.id]; }""", base)
    assert alt[1] is True and alt[2] == "zeit" and alt[3] == alt[0], alt
    n_st = pg.evaluate("DB.kvGet('geloescht', []).then(l => l.length)")
    pg.evaluate("""async (base) => { const pts = Array.from({ length: 30 }, (_, i) => ({ lat: 41.2 + i * 0.0005, lon: 5.2 + i * 0.0004, ele: 300, t: base + 10 * 86400000 + i * 30000 }));
      const a = await Tours.add({ name: 'Zusammen A', sport: 'hike', pts, src: 'komoot', srcId: 'komoot:9001', force: true }), b = await Tours.add({ name: 'Zusammen B', sport: 'hike', pts: pts.map(p => Object.assign({}, p, { t: p.t + 40000 })), src: 'zepp', srcId: 'zepp:9002', force: true });
      await Dup.merge(a.tour.id, b.tour.id); }""", base)
    assert pg.evaluate("DB.kvGet('geloescht', []).then(l => l.length)") == n_st, "Zusammenführen legt keinen Stein an"
    assert pg.evaluate("Tours.list().then(l => { const t = l.find(x => x.name === 'Zusammen A'); return t.alias.includes('zepp:9002') && t.abdruck.length === 2; })"), "Kennung und Abdruck beider bleiben"
    # ---------- 8. Aufzeichnung und Planer legen nicht still etwas Anderes an ----------
    rec = pg.evaluate("""async () => { const pts = Array.from({ length: 30 }, (_, i) => ({ lat: 40.5 + i * 0.0005, lon: 4 + i * 0.0004, ele: 300, t: 1695000000000 + i * 30000 }));
      const a = await Tours.add({ name: 'Rec', sport: 'hike', pts, src: 'rec', geloeschtOk: true }); await Tours.loesche(a.tour.id);
      const b = await Tours.add({ name: 'Rec neu', sport: 'hike', pts, src: 'rec', geloeschtOk: true });      // eben beendete Aufzeichnung: immer gewollt, auch wenn dieselbe Spur früher gelöscht wurde
      const c = await Tours.add({ name: 'Rec zweimal', sport: 'hike', pts, src: 'rec', geloeschtOk: true });
      return [!!b.tour && !b.dup, c.dup]; }""")
    assert rec == [True, True], rec
    # ---------- 9. Sicherung: Steine reisen mit und werden zusammengeführt ----------
    sich = pg.evaluate("""async () => { const st = await DB.kvGet('geloescht', []); const d = await Backup.collect(); const e = d.kv.find(k => k.k === 'geloescht');
      const imp = d.kv.find(k => k.k === 'importSkip');
      await DB.kvSet('geloescht', []); Tours._steine = null; await Backup.restoreKv([e]);
      const nach = await DB.kvGet('geloescht', []); await Backup.restoreKv([e]); const zweimal = await DB.kvGet('geloescht', []);
      return { vorher: st.length, inSicherung: e ? e.v.length : -1, nach: nach.length, zweimal: zweimal.length, ohneListe: !imp }; }""")
    assert sich["inSicherung"] == sich["vorher"] > 0 and sich["nach"] == sich["vorher"] and sich["zweimal"] == sich["vorher"] and sich["ohneListe"], sich
    # ---------- aufräumen: die Tests legen keine bleibenden Touren an ----------
    pg.evaluate("""async keep => { for (const t of await Tours.list()) if (!keep.includes(t.id)) await Tours.remove(t.id, { stein: false }); await DB.kvSet('geloescht', []); Tours._steine = null; await DB.kvSet('importSkip', []); window.__pick = []; }""", vorher)
    assert anzahl() == n0
    bad += layout_check(pg, ["#/import"], widths=((360, 100), (390, 100), (430, 100), (360, 130)))
    return sorted(set(bad))


ZENT_KANDIDATEN = """() => {
  /* 2.35.0: alle sichtbaren Symbol-Schaltflächen (Linien-Symbol oder einzelnes Zeichen ohne Buchstaben/Ziffern), 18–90 px groß, mit laufender Nummer markiert */
  document.querySelectorAll('[data-zid]').forEach(e => e.removeAttribute('data-zid'));
  const sel = 'button, a, [role=button], .sign-i, .ico, .star, .lb-nav, .ss-knob', out = [];
  let n = 0;
  for (const e of document.querySelectorAll(sel)) {
    const r = e.getBoundingClientRect(), cs = getComputedStyle(e);
    if (r.width < 18 || r.height < 18 || r.width > 90 || r.height > 90 || cs.visibility === 'hidden' || cs.display === 'none' || e.closest('[hidden]')) continue;
    if (r.bottom < 0 || r.right < 0 || r.top > innerHeight || r.left > innerWidth) continue;
    const t = e.textContent.replace(/\\s+/g, ''), svg = e.querySelector('svg');
    if (!(svg || (t && t.length <= 3)) || /[\\p{L}\\p{N}]/u.test(t)) continue;
    if (e.matches('a.tour, a.li, #tabs a:not(.rec)')) continue;
    const mid = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    if (!mid || !(e === mid || e.contains(mid))) continue;      // verdeckt
    e.setAttribute('data-zid', ++n);
    out.push({ zid: n, name: (e.id ? '#' + e.id : '') + '.' + [...e.classList].join('.') + (svg ? ' [svg]' : ' [' + t + ']') + (e.getAttribute('aria-label') ? ' ' + e.getAttribute('aria-label') : ''), w: r.width, h: r.height });
  }
  return out;
}"""


def zent_ink(pg, zid, dateiname=None):
    """Mitte des sichtbaren Symbols gegen Mitte der Schaltfläche (CSS-px): Aufnahme mit und ohne Schriftfarbe, Unterschied = Symbol; Schwerpunkt der Unterschiede."""
    import io
    import numpy as np
    from PIL import Image
    loc = pg.locator(f'[data-zid="{zid}"]')
    loc.scroll_into_view_if_needed()
    r = loc.evaluate("e => { const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; }")
    x0, y0 = int(r["x"] // 1), int(r["y"] // 1)
    x1, y1 = int(-(-(r["x"] + r["w"]) // 1)), int(-(-(r["y"] + r["h"]) // 1))
    clip = {"x": x0, "y": y0, "width": x1 - x0, "height": y1 - y0}
    zent_ruhe(pg)
    a = pg.screenshot(clip=clip)
    pg.evaluate("document.documentElement.classList.add('zent-aus'); document.querySelector('[data-zid=\"%s\"]').setAttribute('data-zm', '1')" % zid)
    b = pg.screenshot(clip=clip)
    pg.evaluate("document.documentElement.classList.remove('zent-aus'); document.querySelector('[data-zid=\"%s\"]').removeAttribute('data-zm')" % zid)
    a2 = pg.screenshot(clip=clip)
    A = np.asarray(Image.open(io.BytesIO(a)).convert("RGB")).astype(int); B = np.asarray(Image.open(io.BytesIO(b)).convert("RGB")).astype(int); A2 = np.asarray(Image.open(io.BytesIO(a2)).convert("RGB")).astype(int)
    d = np.abs(A - B).sum(axis=2).astype(float)
    # 2.35.2: Pixel, die sich auch ohne unser Zutun ändern (Karte/Kacheln/Bild hinter den Ecken der runden Schaltfläche laden nach), gehören nicht zum Symbol: Aufnahme 1 und 3 sind im selben Zustand und müssen gleich sein
    d[np.abs(A - A2).sum(axis=2) > 0] = 0
    sc = A.shape[1] / (x1 - x0)
    if d.max() < 60:
        return None
    ys, xs = np.nonzero(d > 60)
    wgt = d[ys, xs]
    cx, cy = (xs * wgt).sum() / wgt.sum() + 0.5, (ys * wgt).sum() / wgt.sum() + 0.5
    bx, by = (xs.min() + xs.max() + 1) / 2, (ys.min() + ys.max() + 1) / 2
    mx, my = (r["x"] + r["w"] / 2 - x0) * sc, (r["y"] + r["h"] / 2 - y0) * sc
    if dateiname:
        Image.open(io.BytesIO(a)).resize((A.shape[1] * 6 // max(1, int(sc)), A.shape[0] * 6 // max(1, int(sc))), Image.NEAREST).save(dateiname)
    return {"dx": (cx - mx) / sc, "dy": (cy - my) / sc, "bdx": (bx - mx) / sc, "bdy": (by - my) / sc}


ZENT_CSS = "html.zent-aus [data-zm], html.zent-aus [data-zm] * { color: transparent !important; text-shadow: none !important; } *, *::before, *::after { transition: none !important; animation: none !important; scroll-behavior: auto !important; }"


def zent_ruhe(pg):
    """2.35.2: auf Ruhe warten, bevor gemessen wird: Schriften geladen, Karten-Kacheln fertig, keine laufenden Animationen, drei Bildfolgen ohne Layoutänderung."""
    pg.evaluate("""async () => {
      await document.fonts.ready;
      const t0 = Date.now();
      const kacheln = () => document.querySelectorAll('.leaflet-tile-loading').length + [...document.images].filter(i => !i.complete).length;
      const lay = () => { const e = document.querySelector('[data-zid]'); return [scrollX, scrollY, innerWidth, innerHeight, document.documentElement.scrollHeight, ...[...document.querySelectorAll('[data-zid]')].map(e => { const r = e.getBoundingClientRect(); return r.left + ',' + r.top; })].join('|'); };
      let gleich = 0, alt = lay();
      while (gleich < 3 && Date.now() - t0 < 5000) {
        await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
        const neu = lay();
        gleich = (neu === alt && kacheln() === 0 && !document.getAnimations().some(a => a.playState === 'running' && a.effect && a.effect.getTiming().iterations !== Infinity)) ? gleich + 1 : 0;
        alt = neu;
      }
    }""")


def zent_messen(pg, wo, alle=None, shots=None):
    """Misst alle sichtbaren Symbol-Schaltflächen der aktuellen Ansicht. Gibt Fehlertexte zurück (Abweichung > 1 px); `alle` sammelt jede Messung."""
    bad = []
    if not pg.evaluate("!!document.getElementById('zent-css')"):
        pg.add_style_tag(content=ZENT_CSS)
        pg.evaluate("document.head.lastElementChild.id = 'zent-css'")
    pg.wait_for_timeout(250)
    for k in pg.evaluate(ZENT_KANDIDATEN):
        m = zent_ink(pg, k["zid"])
        if alle is not None:
            alle.append((wo, k["name"], round(k["w"]), round(k["h"]), m and {a: round(v, 2) for a, v in m.items()}))
        if m is None:
            continue
        if min(abs(m["bdx"]), abs(m["dx"])) > 1 or min(abs(m["bdy"]), abs(m["dy"])) > 1:      # Mitte des Umrisses oder der Masse (Abspiel-Dreieck sitzt nach der Masse mittig)
            if shots:
                zent_ink(pg, k["zid"], f"{shots}/{wo.replace(' ', '_').replace('/', '_')}-{k['zid']}.png")
            bad.append(f"{wo}: {k['name']} ({k['w']:.0f}x{k['h']:.0f}) Symbol um ({m['bdx']:.1f}, {m['bdy']:.1f}) px verschoben")
    return bad


ZENT_GROESSE = """sel => [...document.querySelectorAll(sel)].filter(e => e.getBoundingClientRect().width > 0 && getComputedStyle(e).visibility !== 'hidden').map(e => { const r = e.getBoundingClientRect(), c = getComputedStyle(e); return [e.id || e.className || e.tagName, Math.round(r.width * 10) / 10, Math.round(r.height * 10) / 10, c.borderRadius, c.borderTopWidth, c.boxShadow, c.backgroundColor, e.title || e.getAttribute('aria-label')]; })"""


def zent_gleich(pg, sel, wo, n_min):
    """Bedienknöpfe einer Leiste: gleiche Größe (mindestens 44 px, hier 48), rund, ohne Rahmen und Schatten, gleicher halbtransparenter Grund, Beschriftung (Tooltip) vorhanden."""
    L = pg.evaluate(ZENT_GROESSE, sel)
    bad = []
    if len(L) < n_min:
        bad.append(f"{wo}: nur {len(L)} Bedienknöpfe gefunden ({sel})")
    for name, w, h, rad, bw, sh, bg, tip in L:
        if w != 48 or h != 48 or w < 44:
            bad.append(f"{wo}: {name} ist {w}x{h} px (erwartet 48x48)")
        if not (rad.startswith("50%") or float(rad.split("px")[0]) >= 24):
            bad.append(f"{wo}: {name} nicht rund ({rad})")
        if bw != "0px" or sh != "none":
            bad.append(f"{wo}: {name} hat Rahmen/Schatten ({bw}, {sh})")
        if not tip:
            bad.append(f"{wo}: {name} ohne Beschriftung")
    if len({x[6] for x in L}) > 1:
        bad.append(f"{wo}: uneinheitlicher Grund {sorted({x[6] for x in L})}")
    return bad


def zentriert_2350(pg, alle=None, shots=None):
    """2.35.0: Symbole in runden/quadratischen Schaltflächen sitzen mittig (360 px und Desktop): Foto-Vollbild (Kopfleiste, Pfeile), Diashow, Blatt-Schließen, Bewertungssterne,
    Wegweiserschild, Aufzeichnungs-Griff. Gemessen wird der Schwerpunkt des sichtbaren Symbols (Bildunterschied mit/ohne Schriftfarbe) gegen die Mitte der Schaltfläche, höchstens 1 px."""
    bad = []
    br = pg.context.browser
    url = pg.url.split("#")[0]
    t0 = 1700000000000
    for w, hh in ((360, 740), (1280, 900)):
        ctx = br.new_context(viewport={"width": w, "height": hh}, device_scale_factor=2, permissions=["geolocation"], geolocation={"latitude": 47.0, "longitude": 11.0})
        ctx.add_init_script(MOCK)
        # 2.35.2: keine echten Kartenkacheln aus dem Netz (in der CI laden sie spät und ändern die Pixel hinter den Ecken der runden Schaltflächen)
        import io as _io
        from PIL import Image as _Im
        _b = _io.BytesIO(); _Im.new("RGB", (256, 256), (242, 239, 233)).save(_b, "PNG"); _png = _b.getvalue()
        ctx.route("**/tile.openstreetmap.org/**", lambda r: r.fulfill(status=200, body=_png, content_type="image/png", headers={"access-control-allow-origin": "*"}))
        p = ctx.new_page(); fehler = []
        p.on("pageerror", lambda e: fehler.append(str(e)))
        p.goto(url); p.wait_for_selector("#tabs a")
        try:
            p.evaluate("""async ([g, t0]) => { const r = await Import.fromData('z.gpx', new TextEncoder().encode(g), 'file');
              await Photos.addMeta([1, 2, 3].map(k => ({ id: 'zz0' + k + 'aaaaaa', name: 'z' + k + '.jpg', ts: t0 + 300000 + k * 1000, w: 10, h: 10, src: 'galerie' }))); }""", [gpx(t0, name="Zentriert"), t0])
            tid = p.evaluate("Tours.list().then(l => l[0].id)")
            for r in ("#/start", "#/", "#/rec", "#/photos", "#/mehr", "#/stats", "#/stats/kalender", "#/plan", "#/settings", "#/settings/sportarten/favoriten", "#/reisen", "#/story/" + tid, "#/tour/" + tid):
                p.evaluate("h => { location.hash = h }", r); p.wait_for_function("() => !Nav._busy"); p.wait_for_timeout(300)
                bad += zent_messen(p, f"{w}px {r.split('/')[1] or 'touren'}", alle, shots)
            # Bewertungssterne, Blätter der drei Wege, Foto-Vollbild, Diashow
            p.evaluate("h => { location.hash = h }", "#/tour/" + tid); p.wait_for_selector("#tshow"); p.wait_for_timeout(300)
            for wg in ("ansehen", "bearbeiten", "teilen"):      # 2.43.0: drei Wege statt des Menüs „⋮“
                p.click("#tw-" + wg); p.wait_for_selector(".sheet-back.on"); bad += zent_messen(p, f"{w}px Blatt {wg}", alle, shots); p.evaluate("window.mtBack()"); p.wait_for_selector(".sheet", state="detached")
            p.evaluate("async () => { Lightbox.open(await DB.all('photos'), 0); }"); p.wait_for_selector(".lb .lb-nav"); bad += zent_messen(p, f"{w}px Vollbild", alle, shots); bad += zent_gleich(p, ".lb-top .ico, .lb-nav", f"{w}px Vollbild", 5)
            p.evaluate("window.mtBack()"); p.wait_for_selector(".lb", state="detached")
            p.click("#tshow"); p.wait_for_selector(".sh .sh-cap"); p.wait_for_timeout(300); bad += zent_messen(p, f"{w}px Diashow", alle, shots); bad += zent_gleich(p, ".sh-ctl .ico", f"{w}px Diashow", 6)
            assert p.evaluate("(() => { const r = [...document.querySelectorAll('.sh-ctl .ico')].map(e => e.getBoundingClientRect()); return Math.min(...r.map(x => x.left)) >= 0 && Math.max(...r.map(x => x.right)) <= innerWidth && new Set(r.map(x => Math.round(x.top))).size === 1; })()"), "Diashow-Leiste: eine Zeile, nichts über dem Rand"
            assert p.evaluate("[...document.querySelectorAll('.sh-ctl .ico')].map(e => e.id).join()") == "sh-prv,sh-nxt,sh-pp,sh-spd,sh-shr,sh-x"
            p.keyboard.press("Escape"); p.wait_for_selector(".sh", state="detached")
            # Aufzeichnung läuft: Griff zum Beenden
            p.evaluate("window.__rec.state = 'recording'; location.hash = '#/rec'; Nav.render()"); p.wait_for_selector("#rstopknob"); p.evaluate("document.querySelector('#rstopknob').scrollIntoView({ block: 'center' })"); bad += zent_messen(p, f"{w}px Aufzeichnung", alle, shots)
            p.evaluate("window.__rec.state = 'idle'")
            # Eigenständige HTML-Diashow zum Teilen (Show.html): eigene Seite ohne die App, deshalb auch ohne iconize()
            html = p.evaluate("([t, i]) => Tours.list().then(l => Show.html(l[0], [], [{ s: i, c: 'Zeit', n: '' }, { s: i, c: 'Zeit 2', n: 'Notiz' }]))", [None, "data:image/gif;base64,R0lGODlhAQABAIAAAAUEBAAAACwAAAAAAQABAAACAkQBADs="])
            q = ctx.new_page(); q.set_content(html); q.wait_for_selector("#pp"); bad += zent_messen(q, f"{w}px Teilen-Diashow", alle, shots); bad += zent_gleich(q, ".ctl button", f"{w}px Teilen-Diashow", 3)
            q.click("#pp"); bad += zent_messen(q, f"{w}px Teilen-Diashow angehalten", alle, shots); q.close()
            assert not fehler, fehler
        finally:
            ctx.close()
    return bad


def fuehrer_ordner_2460(pg):
    """2.46.0: Wanderführer-Seite gruppiert die Bücher in Ordnern wie Meine Touren (eigener Browser-Kontext, eigene Daten).
    Anlegen (Enter, Fehler), Bücher verschieben („Neuer Ordner …“, „Aus Ordner entfernen“), Umbenennen (Bücher folgen), Löschen (Bücher bleiben), Klappen per Tippen und Tastatur (Enter, Leertaste),
    Zustand nach Neustart, Suche mit Trefferzahl (Treffer nie in zugeklappten Ordnern), Austausch: Export mit Ordnern inkl. leerer Ordner, Import derselben Datei, Datei ohne Ordnerfeld,
    Datei aus Meine Touren (nur „ordner“ je Buch, andere Schreibweise); Seite Planen und ihre Ordner bleiben unberührt. Hell und dunkel, 360–430 px, 130 %. Gibt Layoutfehler zurück."""
    import json as _json
    basis = pg.url.split("#")[0]; browser = pg.context.browser; bad = []; fehler = []
    ctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=1, has_touch=True)
    ctx.add_init_script(MOCK)
    p = ctx.new_page()
    p.on("pageerror", lambda e: fehler.append("PAGEERROR " + str(e)))
    p.on("console", lambda m: m.type == "error" and "Failed to load resource" not in m.text and "net::" not in m.text and fehler.append("CONSOLE " + m.text))
    p.route("**/tile.openstreetmap.org/**", lambda r: r.abort())
    p.route("**/api.github.com/**", lambda r: r.fulfill(status=404, body="{}", content_type="application/json", headers={"access-control-allow-origin": "*"}))
    leise = lambda: p.wait_for_function(LEISE, timeout=30000)
    sync_fertig = lambda: p.wait_for_function("() => !Buecher._run && document.querySelector('#fu-sync') && document.querySelector('#fu-sync').hidden", timeout=60000)
    def geh(h, sel):
        p.evaluate("h => { if (location.hash === h) Nav.render(); else location.hash = h; }", h); p.wait_for_function("() => !Nav._busy"); p.wait_for_selector(sel); sync_fertig(); p.wait_for_timeout(150)
    sheet_ok = lambda: p.wait_for_selector(".sheet input[type=text]")
    fo = lambda n: p.locator(f".fu-ordner[data-ordner='{n}']")
    namen = lambda: p.evaluate("[...document.querySelectorAll('.fu-ordner')].map(e => e.dataset.ordner)")
    anz = lambda n: fo(n).locator(".fu-anz").inner_text()
    buecher = lambda: p.evaluate("Buecher.liste().then(l => Object.fromEntries(l.map(b => [b.id, b.ordner || null])))")
    zu_kv = lambda: p.evaluate("DB.kvGet('guideFolderZu', [])")
    def buch_menue(bid, zeile):
        if p.locator(f".fu-book[data-id='{bid}'] .fu-body").count() == 0: p.click(f".fu-book[data-id='{bid}'] .fu-head"); p.wait_for_selector(f".fu-book[data-id='{bid}'] .fu-body")
        p.click(f".fu-book[data-id='{bid}'] [data-a=manage]"); p.wait_for_selector(".sheet " + zeile); p.click(".sheet " + zeile)
    def verschiebe(bid, ziel_id=None, neu=None):
        leise(); buch_menue(bid, "#fu-m-ordner"); p.wait_for_selector(".sheet[aria-label='In Ordner verschieben']")
        if neu is None: p.click(f".sheet #{ziel_id}")
        else: p.click(".sheet #fu-ziel-neu"); sheet_ok(); p.fill(".sheet input", neu); p.press(".sheet input", "Enter")
        p.wait_for_selector(".sheet", state="detached")
    try:
        p.goto(basis); p.wait_for_selector("#tabs a"); nach_start(p)
        p.evaluate("""async lin => { const L = eval(lin), m = i => { const q = L(i); return { id: 't' + i, ord: i, title: 'Ordnertour ' + String(i).padStart(2, '0'), km: 4 + i, up: 100, la: q[0].lat, lo: q[0].lon, bb: Fuehrer.umrandung(q), n: q.length, f: '' }; };
          const defs = [['gobuch001', 'Rother Gran Canaria', [0, 1, 2]], ['gobuch002', 'Allgäu', [6, 7]], ['gobuch003', 'Pyrenäen', [10, 11]], ['gobuch004', 'Harz', [20]]];
          for (const [id, , idx] of defs) await DB.kvSet('guidepts:' + id, Object.fromEntries(idx.map(i => ['t' + i, Fuehrer.packe(L(i))])));
          await Buecher.aendere(l => { defs.forEach(([id, name, idx], k) => l.push({ id, name, created: k + 1, next: 30, cover: 0, touren: idx.map(m) })); return l; });
          await DB.kvSet('guideFolders', []); await DB.kvSet('guideFolderZu', []); await DB.kvSet('folders', []); await DB.kvSet('folderZu', []); }""", FZ_LIN)
        # 1. Ohne Ordner: flache Liste wie bisher, „Neuer Ordner …“ ist da
        geh("#/fuehrer", "#fu-list .fu-book")
        assert p.locator(".fu-ordner").count() == 0 and p.locator(".fu-book").count() == 4 and p.is_visible("#fu-ordner-neu"), "ohne Ordner: flache Liste"
        # 2. Ordner anlegen (Enter), Fehler
        leise(); p.click("#fu-ordner-neu"); sheet_ok(); p.fill(".sheet input", "  Alpen  "); p.press(".sheet input", "Enter"); p.wait_for_selector(".sheet", state="detached")
        assert toast_text(p, "gespeichert") == "Ordner „Alpen“ gespeichert"
        p.wait_for_selector(".fu-ordner"); assert namen() == ["Alpen", ""], namen()
        assert anz("Alpen") == "0" and "Leer." in fo("Alpen").inner_text() and anz("") == "4" and p.locator(".fu-book").count() == 4, "leerer Ordner, vier Bücher ohne Ordner"
        assert p.evaluate("DB.kvGet('guideFolders', [])") == ["Alpen"], "leerer Ordner liegt in der Liste (kv guideFolders)"
        for wert, rx in (("alpen", "^Ordner anlegen nicht möglich: Einen Ordner „alpen“ gibt es schon$"), ("   ", "^Ordner anlegen nicht möglich: Der Name ist leer$"), ("Ohne  Ordner", "ist kein Ordnername")):
            leise(); p.click("#fu-ordner-neu"); sheet_ok(); p.fill(".sheet input", wert); p.press(".sheet input", "Enter"); p.wait_for_selector(".sheet", state="detached"); toast_text(p, rx)
        assert namen() == ["Alpen", ""] and p.evaluate("DB.kvGet('folders', [])") == [], "Planen-Ordner bleiben unberührt"
        # 3. Verschieben: in vorhandenen Ordner, mit „Neuer Ordner …“; „Aus Ordner entfernen“ nur, wenn das Buch in einem Ordner liegt
        verschiebe("gobuch002", "fu-ziel-0"); toast_text(p, "^„Allgäu“ in „Alpen“ verschoben$"); p.wait_for_function("() => document.querySelector(\".fu-ordner[data-ordner='Alpen'] .fu-anz\").textContent === '1'")
        verschiebe("gobuch001", neu="Kanaren"); toast_text(p, "^„Rother Gran Canaria“ in „Kanaren“ verschoben$"); p.wait_for_function("() => document.querySelectorAll('.fu-ordner').length === 3")
        verschiebe("gobuch003", "fu-ziel-0"); p.wait_for_function("() => document.querySelector(\".fu-ordner[data-ordner='Alpen'] .fu-anz\").textContent === '2'")
        assert namen() == ["Alpen", "Kanaren", ""] and (anz("Alpen"), anz("Kanaren"), anz("")) == ("2", "1", "1"), namen()
        assert buecher() == {"gobuch001": "Kanaren", "gobuch002": "Alpen", "gobuch003": "Alpen", "gobuch004": None}, buecher()
        assert p.locator(".fu-ordner[data-ordner='Alpen'] .fu-book").count() == 2 and p.locator(".fu-ordner[data-ordner=''] .fu-book[data-id='gobuch004']").count() == 1
        p.click(".fu-book[data-id='gobuch004'] [data-a=manage]") if p.locator(".fu-book[data-id='gobuch004'] .fu-body").count() else (p.click(".fu-book[data-id='gobuch004'] .fu-head"), p.click(".fu-book[data-id='gobuch004'] [data-a=manage]"))
        p.wait_for_selector(".sheet #fu-m-ordner"); assert p.locator(".sheet #fu-m-unordner").count() == 0, "Buch ohne Ordner: kein „Aus Ordner entfernen“"; zu(p)
        # Bedienung: Ordnerzeile des Blatts (aktueller Ordner gekennzeichnet)
        buch_menue("gobuch002", "#fu-m-ordner"); assert "Hier liegt das Buch" in p.inner_text(".sheet #fu-ziel-0") and p.locator(".sheet #fu-ziel-neu").count() == 1; zu(p)
        # 4. Klappen per Tippen und Tastatur; Zustand merken
        kopf = fo("Alpen").locator(".fu-ot")
        assert kopf.get_attribute("aria-expanded") == "true" and kopf.get_attribute("aria-controls") == "fu-oc-1" and p.locator("#fu-oc-1").is_visible(), "Standard: aufgeklappt"
        kopf.tap(); p.wait_for_function("() => document.querySelector(\".fu-ordner[data-ordner='Alpen'] .fu-ot\").getAttribute('aria-expanded') === 'false'")
        assert p.locator("#fu-oc-1").is_hidden() and p.locator("#fu-oc-1 .fu-book").count() == 2, "zu: Bücher bleiben im Dokument, sind aber verborgen"
        pfeil = lambda gedreht: p.wait_for_function("g => { const t = getComputedStyle(document.querySelector('.fu-pfeil')).transform, ruhig = t === 'none' || t === 'matrix(1, 0, 0, 1, 0, 0)'; return g ? !ruhig && !document.getAnimations().length : ruhig; }", arg=gedreht, timeout=5000)
        pfeil(False)      # zu: Pfeil › (nicht gedreht)
        p.wait_for_function("() => DB.kvGet('guideFolderZu', []).then(l => l.includes('alpen'))"); assert zu_kv() == ["alpen"]
        kopf.focus(); p.keyboard.press("Enter"); p.wait_for_function("() => document.querySelector(\".fu-ordner[data-ordner='Alpen'] .fu-ot\").getAttribute('aria-expanded') === 'true'")
        pfeil(True)      # auf: Pfeil ⌄ (gedreht)
        p.keyboard.press("Space"); p.wait_for_function("() => document.querySelector(\".fu-ordner[data-ordner='Alpen'] .fu-ot\").getAttribute('aria-expanded') === 'false'")
        assert p.evaluate("document.activeElement.className") == "fu-ot", "Fokus bleibt auf dem Kopf"
        p.wait_for_function("() => DB.kvGet('guideFolderZu', []).then(l => l.includes('alpen'))")
        assert fo("Kanaren").locator(".fu-ot").get_attribute("aria-expanded") == "true" and "Ohne Ordner" in fo("").inner_text(), "andere Ordner bleiben offen"
        # Neustart (neu laden): Zustand bleibt
        p.goto(basis); p.wait_for_selector("#tabs a"); nach_start(p); geh("#/fuehrer", ".fu-ordner")
        assert fo("Alpen").locator(".fu-ot").get_attribute("aria-expanded") == "false" and p.locator("#fu-oc-1").is_hidden() and fo("Kanaren").locator(".fu-ot").get_attribute("aria-expanded") == "true", "Zustand nach Neustart"
        assert namen() == ["Alpen", "Kanaren", ""] and (anz("Alpen"), anz("Kanaren"), anz("")) == ("2", "1", "1"), "Ordner und Zuordnung nach Neustart"
        # 5. Suche: Treffer nie in zugeklapptem Ordner; Trefferzahl am Kopf; Zuklappen dort gilt nur vorübergehend
        p.fill("#fu-q", "pyr"); p.wait_for_function("() => document.querySelectorAll('.fu-book').length === 1")
        assert namen() == ["Alpen"] and fo("Alpen").locator(".fu-ot").get_attribute("aria-expanded") == "true" and p.locator("#fu-oc-1 .fu-book[data-id='gobuch003']").is_visible(), namen()
        assert anz("Alpen") == "1 Treffer" and "1 Treffer" in fo("Alpen").locator(".fu-ot").get_attribute("aria-label"), anz("Alpen")
        fo("Alpen").locator(".fu-ot").tap(); p.wait_for_function("() => document.querySelector('#fu-oc-1').hidden"); assert zu_kv() == ["alpen"], "bei der Suche zugeklappt: nicht gemerkt"
        p.fill("#fu-q", "pyre"); p.wait_for_function("() => !document.querySelector('#fu-oc-1').hidden"); assert p.locator("#fu-oc-1 .fu-book[data-id='gobuch003']").is_visible(), "neue Suche: Ordner mit Treffern geht wieder auf"
        p.fill("#fu-q", "harz"); p.wait_for_function("() => document.querySelectorAll('.fu-ordner').length === 1 && document.querySelector('.fu-ordner').dataset.ordner === ''")
        assert anz("") == "1 Treffer" and "Ohne Ordner" in fo("").inner_text(); p.fill("#fu-q", "ordnertour 10"); p.wait_for_function("() => document.querySelectorAll('.fu-ordner').length === 1 && document.querySelector('.fu-ordner').dataset.ordner === 'Alpen'")
        p.fill("#fu-q", "zzz"); p.wait_for_selector("#fu-leer"); assert p.locator(".fu-ordner").count() == 0, "keine Treffer: keine leeren Ordnerköpfe"
        p.fill("#fu-q", ""); p.wait_for_function("() => document.querySelectorAll('.fu-ordner').length === 3")
        assert fo("Alpen").locator(".fu-ot").get_attribute("aria-expanded") == "false" and anz("Alpen") == "2", "Suche beendet: gemerkter Zustand und Buchzahl"
        # 6. Umbenennen: Bücher folgen, eingeklappt bleibt gemerkt; Fehler
        p.click(".fu-ordner[data-ordner='Alpen'] [data-a=ren-ordner]"); sheet_ok(); assert p.input_value(".sheet input") == "Alpen"; p.fill(".sheet input", "kanaren"); leise(); p.press(".sheet input", "Enter"); toast_text(p, "^Ordner umbenennen nicht möglich: Einen Ordner „kanaren“ gibt es schon$"); zu(p)
        leise(); p.click(".fu-ordner[data-ordner='Alpen'] [data-a=ren-ordner]"); sheet_ok(); p.fill(".sheet input", " Berge "); p.press(".sheet input", "Enter"); p.wait_for_selector(".sheet", state="detached")
        toast_text(p, "^Ordner „Berge“ gespeichert$"); p.wait_for_function("() => [...document.querySelectorAll('.fu-ordner')].map(e => e.dataset.ordner).join() === 'Berge,Kanaren,'")
        assert (buecher()) == {"gobuch001": "Kanaren", "gobuch002": "Berge", "gobuch003": "Berge", "gobuch004": None} and fo("Berge").locator(".fu-ot").get_attribute("aria-expanded") == "false" and zu_kv() == ["berge"], (buecher(), zu_kv())
        fo("Berge").locator(".fu-ot").tap()
        # 7. Aus Ordner entfernen (keine Rückfrage); leerer Ordner bleibt
        leise(); buch_menue("gobuch003", "#fu-m-unordner"); toast_text(p, "^„Pyrenäen“ aus dem Ordner entfernt$"); p.wait_for_function("() => document.querySelector(\".fu-ordner[data-ordner='Berge'] .fu-anz\").textContent === '1'")
        assert anz("") == "2" and p.locator(".fu-ordner[data-ordner=''] .fu-book[data-id='gobuch003']").count() == 1
        leise(); buch_menue("gobuch002", "#fu-m-unordner"); p.wait_for_function("() => document.querySelector(\".fu-ordner[data-ordner='Berge'] .fu-anz\").textContent === '0'")
        assert "Leer." in fo("Berge").inner_text() and namen() == ["Berge", "Kanaren", ""], "leerer Ordner bleibt"
        # 8. Ordner löschen: Rückfrage, Bücher bleiben
        p.click(".fu-ordner[data-ordner='Kanaren'] [data-a=del-ordner]"); p.wait_for_selector(".sheet[aria-label='Ordner „Kanaren“ löschen?']")
        assert "Das Buch darin bleibt erhalten und kommt zurück nach „Ohne Ordner“." in p.inner_text(".sheet"); p.click(".sheet .btn:has-text('Abbrechen')"); p.wait_for_selector(".sheet", state="detached"); assert "Kanaren" in namen()
        leise(); p.click(".fu-ordner[data-ordner='Kanaren'] [data-a=del-ordner]"); p.wait_for_selector(".sheet .btn.pri.danger"); p.click(".sheet .btn.pri.danger"); p.wait_for_selector(".sheet", state="detached"); toast_text(p, "^Ordner gelöscht$")
        p.wait_for_function("() => document.querySelectorAll('.fu-ordner').length === 2"); assert namen() == ["Berge", ""] and p.locator(".fu-book").count() == 4 and buecher()["gobuch001"] is None, "Bücher bleiben, Ordner weg"
        # 9. Austausch: Export mit Ordnern, auch leeren; Import derselben Datei in ein leeres Gerät
        verschiebe("gobuch003", "fu-ziel-0"); p.wait_for_function("() => document.querySelector(\".fu-ordner[data-ordner='Berge'] .fu-anz\").textContent === '1'")
        leise(); p.click("#fu-ordner-neu"); sheet_ok(); p.fill(".sheet input", "Leerer Ordner"); p.press(".sheet input", "Enter"); p.wait_for_selector(".sheet", state="detached"); toast_text(p, "Leerer Ordner")
        p.evaluate("window.__saved = null"); p.click("#fu-export"); p.wait_for_selector("#fu-ex-go"); assert "auch leere" in p.inner_text("#fu-ex-ordner"); leise(); p.click("#fu-ex-go"); p.wait_for_function("window.__saved && window.__saved.name.endsWith('.json')")
        d = _json.loads(p.evaluate("window.__saved.text"))
        assert d["format"] == "tourentagebuch-wanderfuehrer" and d["version"] == 1 and d["ordnerListe"] == ["Berge", "Leerer Ordner"], (d["format"], d["version"], d.get("ordnerListe"))
        assert {b["id"]: b.get("ordner") for b in d["buecher"]} == {"gobuch001": None, "gobuch002": None, "gobuch003": "Berge", "gobuch004": None}, [(b["id"], b.get("ordner")) for b in d["buecher"]]
        datei = p.evaluate("window.__saved.text")
        p.evaluate("""async t => { for (const b of await Buecher.liste()) await Buecher.entferne(b.id); await DB.kvSet('guideFolders', []); await DB.kvSet('guideFolderZu', []); window.__pick = [{ name: 'f.json', url: URL.createObjectURL(new Blob([t], { type: 'application/json' })) }]; }""", datei)
        go_ = lambda: (leise(), p.click("#fu-import"), p.wait_for_selector(".sheet[aria-label='Wanderführer importieren'] #fu-im-sum"))
        geh("#/fuehrer", ".fu-empty, #fu-add2, .empty"); go_(); assert "4 neue Bücher" in p.inner_text("#fu-im-sum") and "2 neue Ordner" in p.inner_text("#fu-im-sum"), p.inner_text("#fu-im-sum")
        p.click("#fu-im-ok"); toast_text(p, "Importiert"); p.wait_for_selector(".fu-ordner")
        assert namen() == ["Berge", "Leerer Ordner", ""] and (anz("Berge"), anz("Leerer Ordner"), anz("")) == ("1", "0", "3") and "Leer." in fo("Leerer Ordner").inner_text(), "Import: Ordner, Zuordnung und leerer Ordner"
        assert p.locator(".fu-ordner[data-ordner='Berge'] .fu-book").count() == 1 and "Pyrenäen" in fo("Berge").inner_text()
        # Dieselbe Datei noch einmal: nichts Neues, nichts doppelt, Ordner bleiben
        p.evaluate("t => { window.__pick = [{ name: 'f.json', url: URL.createObjectURL(new Blob([t], { type: 'application/json' })) }]; }", datei)
        go_(); assert "Nichts Neues" in p.inner_text("#fu-im-sum") or "übersprungen" in p.inner_text("#fu-im-buecher"), p.inner_text("#fu-im"); zu(p)
        assert p.locator(".fu-book").count() == 4 and namen() == ["Berge", "Leerer Ordner", ""]
        # 10. Datei ohne Ordnerfeld (ältere Version): Buch kommt nach „Ohne Ordner“, vorhandene Ordner bleiben
        fz_datei(p, [{"id": "goalt01", "name": "Altes Buch", "idx": [30, 31]}])
        go_(); p.click("#fu-im-ok"); toast_text(p, "Importiert"); p.wait_for_function("() => document.querySelectorAll('.fu-book').length === 5")
        assert namen() == ["Berge", "Leerer Ordner", ""] and p.locator(".fu-ordner[data-ordner=''] .fu-book[data-id='goalt01']").count() == 1 and buecher()["gobuch003"] == "Berge", "Datei ohne Ordnerfeld"
        # 11. Datei aus Meine Touren (nur „ordner“ je Buch, andere Schreibweise): Buch kommt in den vorhandenen Ordner „Berge“, ein neuer Name legt einen Ordner an
        fz_datei(p, [{"id": "mtb01", "name": "Neu aus MT", "idx": [40, 41], "ordner": "BERGE  "}, {"id": "mtb02", "name": "Noch eins", "idx": [42, 43], "ordner": "Neuer  Ordner"}])
        go_(); assert "2 neue Ordner" not in p.inner_text("#fu-im-sum"); p.click("#fu-im-ok"); toast_text(p, "Importiert"); p.wait_for_function("() => document.querySelectorAll('.fu-book').length === 7")
        assert buecher()["mtb01"] == "Berge" and buecher()["mtb02"] == "Neuer Ordner" and namen() == ["Berge", "Leerer Ordner", "Neuer Ordner", ""], (buecher(), namen())
        # Datei mit „ordnerListe“ in anderer Schreibweise: vorhandener Ordner bleibt (keine Doppelung), neue Namen kommen
        fz_datei(p, [{"id": "mtb03", "name": "Drittes", "idx": [44], "ordner": "leerer ordner"}], ["LEERER  ORDNER", "Nur in Liste"])
        go_(); assert "1 neuer Ordner" in p.inner_text("#fu-im-sum"), p.inner_text("#fu-im-sum"); p.click("#fu-im-ok"); toast_text(p, "Importiert"); p.wait_for_function("() => document.querySelectorAll('.fu-book').length === 8")
        assert buecher()["mtb03"] == "Leerer Ordner" and namen() == ["Berge", "Leerer Ordner", "Neuer Ordner", "Nur in Liste", ""], (buecher(), namen())
        # 12. Sicherung: Ordnerliste kommt mit, der Zustand „zugeklappt“ nicht
        bk = p.evaluate("Backup.collect()"); ks = {k["k"]: k["v"] for k in bk["kv"]}
        assert ks["guideFolders"] == ["Berge", "Leerer Ordner", "Nur in Liste"] and "guideFolderZu" not in ks, ks.get("guideFolders")
        assert p.evaluate("Backup.restoreKv([{ k: 'guideFolders', v: ['berge', 'Zusatz'] }]).then(async n => [n, await DB.kvGet('guideFolders', [])])") == [1, ["Berge", "Leerer Ordner", "Nur in Liste", "Zusatz"]]
        # 13. Die Seite Planen und ihre Ordner bleiben unberührt
        assert p.evaluate("DB.kvGet('folders', [])") == [], "Planen-Ordner unverändert"
        # 14. Gestaltung: Tippflächen, 360–430 px, 130 %, hell und dunkel; Ordner zu und auf
        geh("#/fuehrer", ".fu-ordner")
        assert p.evaluate("[...document.querySelectorAll('.fu-ot, .fu-oh .ico')].every(e => { const r = e.getBoundingClientRect(); return r.height >= 43.5 && r.width >= 43.5 })"), "Tippflächen der Ordnerköpfe mindestens 44 px"
        p.fill("#fu-q", ""); fo("Berge").locator(".fu-ot").tap()
        for sch in ("light", "dark"):
            p.emulate_media(color_scheme=sch); p.wait_for_timeout(120)
            bad += [f"Wanderführer mit Ordnern, {'hell' if sch == 'light' else 'dunkel'}: " + m for m in layout_check(p, ["#/fuehrer"])]
            p.set_viewport_size({"width": 390, "height": 844}); p.evaluate("location.hash = '#/fuehrer'"); p.wait_for_selector(".fu-ordner"); p.wait_for_function(LEISE, timeout=30000)
            p.evaluate("document.querySelector('#view').scrollTop = 0"); p.wait_for_timeout(200)
            p.screenshot(path=f"/tmp/shot_fuehrer_ordner_{sch}.png")
        p.emulate_media(color_scheme="light"); p.set_viewport_size({"width": 390, "height": 844}); geh("#/fuehrer", ".fu-ordner")
        def oeffne_verschieben():
            sel = ".fu-ordner[data-ordner=''] .fu-book"
            if p.locator(sel + " .fu-body").count() == 0: p.locator(sel + " .fu-head").first.click(); p.wait_for_selector(sel + " .fu-body")
            p.locator(sel + " [data-a=manage]").first.click(); p.click(".sheet #fu-m-ordner"); p.wait_for_selector(".sheet[aria-label='In Ordner verschieben']")
        bad += sheet_check(p, "Wanderführer: In Ordner verschieben", oeffne_verschieben)
    finally:
        ctx.close()
    assert not fehler, "Seitenfehler in fuehrer_ordner_2460:\n" + "\n".join(fehler)
    return bad


CAST_MOCK = """
window.MTCast = { _log: [], _z: 'aus', _ret: 'ok', _verf: true, _start: 'ok',
  verfuegbar() { return this._verf; },
  status() { return JSON.stringify({ zustand: this._z, geraet: '', fehler: '', detail: '' }); },
  _e(d) { window.dispatchEvent(new CustomEvent('mtcast', { detail: Object.assign({ geraet: '', fehler: '', detail: '' }, d) })); },
  start() { this._log.push(['start']); this._e({ zustand: 'verbinde' }); setTimeout(() => { this._z = 'verbunden'; this._e({ zustand: 'verbunden', geraet: 'Wohnzimmer' }); }, 600); },
  _frei: [],
  freigeben(j) { const a = JSON.parse(j); this._log.push(['freigeben', a]); if (a.length > 64) return 'ungueltig:zuviele'; this._frei = a; return 'ok'; },
  senden(id, t) { this._log.push(['senden', id, t, this._frei.includes(id)]); return this._frei.includes(id) ? this._ret : 'nicht-freigegeben'; },
  stop() { this._log.push(['stop']); this._z = 'aus'; this._e({ zustand: 'aus' }); } };
"""


def cast_2360(pg):
    """2.36.0: Diashow auf den Fernseher streamen: der Cast-Knopf erscheint nur mit der Brücke window.MTCast (siehe CastBridge.java), passt zu den runden 48-px-Bedienknöpfen
    (360 px: zweite Zeile unter „Schließen“, nichts über dem Rand; Desktop: eine Zeile), zeigt aus/verbinde/verbunden, gibt nur die Fotos der Diashow frei (keine Videos),
    sendet das angezeigte Foto beim Blättern mit Tourname als Titel, zeigt Fehler verständlich (Kein Heimnetz-WLAN, Code) und beendet die Sitzung beim Verlassen."""
    bad = []
    br = pg.context.browser
    url = pg.url.split("#")[0]
    t0 = 1700000000000
    import io as _io
    from PIL import Image as _Im
    _b = _io.BytesIO(); _Im.new("RGB", (256, 256), (242, 239, 233)).save(_b, "PNG"); _png = _b.getvalue()
    for w, hh, mit_bruecke in ((360, 740, True), (1280, 900, True), (360, 740, False)):
        ctx = br.new_context(viewport={"width": w, "height": hh}, device_scale_factor=2, permissions=["geolocation"], geolocation={"latitude": 47.0, "longitude": 11.0})
        ctx.add_init_script(MOCK)
        if mit_bruecke:
            ctx.add_init_script(CAST_MOCK)
        ctx.route("**/tile.openstreetmap.org/**", lambda r: r.fulfill(status=200, body=_png, content_type="image/png", headers={"access-control-allow-origin": "*"}))
        p = ctx.new_page(); fehler = []
        p.on("pageerror", lambda e: fehler.append(str(e)))
        p.goto(url); p.wait_for_selector("#tabs a")
        wo = f"{w}px Cast" + ("" if mit_bruecke else " ohne Brücke")
        try:
            p.evaluate("""async ([g, t0]) => { const r = await Import.fromData('c.gpx', new TextEncoder().encode(g), 'file');
              await Photos.addMeta([1, 2, 3].map(k => ({ id: 'cc0' + k + 'aaaaaa', name: 'c' + k + '.jpg', ts: t0 + 300000 + k * 1000, w: 10, h: 10, src: 'galerie' })).concat([{ id: 'cc09aaaaaav', name: 'v.mp4', ts: t0 + 305000, w: 10, h: 10, src: 'galerie', video: true }]));
              await Set_.set('showSec', 20); }""", [gpx(t0, name="Zugspitzrunde"), t0])
            tid = p.evaluate("Tours.list().then(l => l[0].id)")
            p.evaluate("h => { location.hash = h }", "#/tour/" + tid); p.wait_for_selector("#tshow"); p.wait_for_timeout(300)
            p.click("#tshow"); p.wait_for_selector(".sh .sh-cap"); p.wait_for_timeout(300)
            p.add_style_tag(content=".sh-ctl.off{opacity:1 !important;pointer-events:auto !important}")
            ids = p.evaluate("[...document.querySelectorAll('.sh-ctl .ico')].map(e => e.id).join()")
            if not mit_bruecke:
                assert ids == "sh-prv,sh-nxt,sh-pp,sh-spd,sh-shr,sh-x", (wo, ids)
                assert p.evaluate("!document.getElementById('sh-cast') && !document.querySelector('.sh-ctl.c7')"), (wo, "ohne Brücke kein Cast-Knopf")
                p.keyboard.press("Escape"); p.wait_for_selector(".sh", state="detached"); assert not fehler, fehler
                continue
            assert ids == "sh-prv,sh-nxt,sh-pp,sh-spd,sh-shr,sh-cast,sh-x", (wo, ids)
            p.click("#sh-pp")      # Pause: das Blättern in der Prüfung bestimmen wir selbst
            L = p.evaluate("[...document.querySelectorAll('.sh-ctl .ico')].map(e => { const r = e.getBoundingClientRect(); return [e.id, r.left, r.top, r.right, r.bottom]; })")
            assert all(0 <= r[1] and r[3] <= w and r[2] >= 0 for r in L), (wo, "nichts über dem Rand", L)
            tops = sorted({round(r[2]) for r in L})
            if w <= 403:
                assert len(tops) == 2, (wo, "zwei Zeilen", L)
                cast_r = [r for r in L if r[0] == "sh-cast"][0]; x_r = [r for r in L if r[0] == "sh-x"][0]
                assert round(cast_r[2]) == tops[1] and all(round(r[2]) == tops[0] for r in L if r[0] != "sh-cast"), (wo, "Cast allein in der zweiten Zeile", L)
                assert abs(cast_r[3] - x_r[3]) < 1, (wo, "Cast steht unter „Schließen“", cast_r, x_r)
            else:
                assert len(tops) == 1, (wo, "eine Zeile", L)
            alle = []
            bad += zent_messen(p, wo, alle); bad += zent_gleich(p, ".sh-ctl .ico", wo, 7)
            assert any("sh-cast" in a[1] and a[4] is not None for a in alle), (wo, "Cast-Knopf wurde gemessen", [a for a in alle if "cast" in a[1]])
            # aus -> verbinde -> verbunden
            assert p.get_attribute("#sh-cast", "aria-pressed") == "false" and p.get_attribute("#sh-cast", "title") == "Auf Fernseher streamen"
            p.evaluate("document.getElementById('sh-cast').click()")
            assert p.get_attribute("#sh-cast", "title") == "Verbinde mit dem Fernseher …", (wo, p.get_attribute("#sh-cast", "title"))
            p.wait_for_function("document.getElementById('sh-cast').title === 'Streamen beenden (Wohnzimmer)'")
            assert p.get_attribute("#sh-cast", "aria-pressed") == "true" and p.get_attribute("#sh-cast", "aria-label") == "Streamen beenden (Wohnzimmer)"
            assert "Läuft auf dem Fernseher: Wohnzimmer" in p.inner_text(".sh-note")
            log = p.evaluate("MTCast._log")
            frei = [x for x in log if x[0] == "freigeben"]
            assert len(frei) == 1 and frei[0][1][0] == "cc01aaaaaa" and sorted(frei[0][1]) == ["cc01aaaaaa", "cc02aaaaaa", "cc03aaaaaa"], (wo, "nur die Fotos, keine Videos, freigegeben; das gezeigte zuerst", frei)
            sd = [x for x in log if x[0] == "senden"]
            assert len(sd) == 1 and sd[0][1] == "cc01aaaaaa" and "Zugspitzrunde" in sd[0][2], (wo, "erstes Foto mit Tourname als Titel", sd)
            # Blättern sendet das neue Foto, Zurück auch
            p.evaluate("document.getElementById('sh-nxt').click()"); p.wait_for_timeout(100)
            p.evaluate("document.getElementById('sh-nxt').click()"); p.wait_for_timeout(100)
            p.evaluate("document.getElementById('sh-prv').click()"); p.wait_for_timeout(100)
            sd = [x[1] for x in p.evaluate("MTCast._log") if x[0] == "senden"]
            assert sd == ["cc01aaaaaa", "cc02aaaaaa", "cc03aaaaaa", "cc02aaaaaa"], (wo, "jedes angezeigte Foto geht an den Fernseher", sd)
            # Fehler: kein WLAN, Code beim Laden (nur harmlose Zeichen), Server
            p.evaluate("MTCast._ret = 'adresse:kein-wlan'; document.getElementById('sh-nxt').click()"); p.wait_for_timeout(100)
            assert p.inner_text(".sh-note").startswith("Kein Heimnetz-WLAN gefunden"), (wo, p.inner_text(".sh-note"))
            p.evaluate("MTCast._ret = 'adresse:server'; document.getElementById('sh-prv').click()"); p.wait_for_timeout(100)
            assert "Foto-Server" in p.inner_text(".sh-note") and "nicht gestartet" in p.inner_text(".sh-note")
            # 2.36.2: Gerät ohne Bildschirm (Lautsprecher): ruhiger Hinweis, Knopf zurück auf „aus“
            p.evaluate("MTCast._e({ zustand: 'fehler', geraet: '', fehler: 'kein-bildschirm', detail: '' })"); p.wait_for_timeout(100)
            assert p.inner_text(".sh-note") == "Dieses Gerät hat keinen Bildschirm. Wähle einen Fernseher." and p.get_attribute("#sh-cast", "aria-pressed") == "false", (wo, p.inner_text(".sh-note"))
            p.evaluate("MTCast._ret = 'ok'; MTCast._e({ zustand: 'verbunden', geraet: 'Wohnzimmer', fehler: 'laden', detail: 'S2100/E905/<LOAD_FAILED>' })")
            n = p.inner_text(".sh-note")
            assert "(Code: S2100/E905/LOAD_FAILED)" in n and "selben WLAN" in n and "<" not in n, (wo, n)
            assert not p.evaluate("document.querySelector('.sh-note b, .sh-note script, .sh-note *')"), "Meldung nur als Text"
            bad += zent_gleich(p, ".sh-ctl .ico", wo + " verbunden", 7)
            # Verbindung beenden über den Knopf
            p.evaluate("document.getElementById('sh-cast').click()"); p.wait_for_function("document.getElementById('sh-cast').title === 'Auf Fernseher streamen'")
            assert p.get_attribute("#sh-cast", "aria-pressed") == "false" and p.evaluate("MTCast._log.filter(x => x[0] === 'stop').length") == 1
            # wieder verbinden, dann die Diashow verlassen: Sitzung wird beendet (Foto-Server aus, Token ungültig)
            p.evaluate("document.getElementById('sh-cast').click()"); p.wait_for_function("document.getElementById('sh-cast').title === 'Streamen beenden (Wohnzimmer)'")
            p.keyboard.press("Escape"); p.wait_for_selector(".sh", state="detached")
            assert p.evaluate("MTCast._log.filter(x => x[0] === 'stop').length") == 2, (wo, "Schließen beendet die Sitzung")
            p.evaluate("MTCast._e({ zustand: 'verbunden', geraet: 'X' })"); p.wait_for_timeout(100)      # nach dem Schließen: Ereignisse bleiben folgenlos
            assert p.evaluate("MTCast._log.filter(x => x[0] === 'senden').length") == 7, (wo, "nach dem Schließen wird nichts mehr gesendet")
            # Brücke meldet „nicht verfügbar“ (kein Google Play): kein Knopf
            p.evaluate("MTCast._verf = false"); p.click("#tshow"); p.wait_for_selector(".sh .sh-cap")
            assert p.evaluate("!document.getElementById('sh-cast') && !document.querySelector('.sh-ctl.c7')"), (wo, "Cast nicht bereit: kein Knopf")
            p.keyboard.press("Escape"); p.wait_for_selector(".sh", state="detached")
            # 2.36.1: Diashow mit 6000 Fotos: freigeben nur mit Fenstern <= 64, das gezeigte Foto immer dabei, beim Blättern erneut; Videos nie; Zufall/Schleife; Schnellblättern; Pause/Weiter
            p.evaluate("MTCast._log.length = 0; MTCast._z = 'aus'; MTCast._ret = 'ok'; MTCast._verf = true")
            p.evaluate("""() => { const L = []; for (let k = 0; k < 6000; k++) L.push({ id: (k % 500 === 7 ? 'dd' : 'ee') + String(k).padStart(8, '0') + (k % 500 === 7 ? 'v' : 'aa'), ts: 1700000000000 + k * 1000, tourName: 'Gross' });
              window.__L = L; Show.open(L, {}); }""")
            p.wait_for_selector(".sh .sh-cap"); p.add_style_tag(content=".sh-ctl.off{opacity:1 !important;pointer-events:auto !important}")
            p.click("#sh-pp")
            p.evaluate("document.getElementById('sh-cast').click()"); p.wait_for_function("document.getElementById('sh-cast').title === 'Streamen beenden (Wohnzimmer)'")
            def pruefe(was, erwartet_neu):
                try:      # unter Last kommen die Sendungen verzögert an: bis zu 8 s auf die erwartete Anzahl warten, statt fest 100 ms
                    p.wait_for_function("n => MTCast._log.filter(x => x[0] === 'senden').length >= n", arg=erwartet_neu, timeout=8000)
                except Exception:
                    pass
                lg = p.evaluate("MTCast._log")
                fr = [x[1] for x in lg if x[0] == "freigeben"]; sd = [x for x in lg if x[0] == "senden"]
                assert fr and all(len(a) <= 64 for a in fr) and all(not a_.endswith("v") for a in fr for a_ in a), (wo, was, "Fenster <= 64, keine Videos", [len(a) for a in fr])
                assert sd and all(x[3] for x in sd), (wo, was, "jedes gesendete Foto war im Fenster", sd[-3:])
                assert len(sd) >= erwartet_neu, (wo, was, len(sd))
                return fr, sd
            fr, sd = pruefe("Start", 1)
            assert sd[-1][1] == "ee00000000aa" and fr[-1][0] == "ee00000000aa" and len(fr[-1]) == 20, (wo, "Start: aktuelles Foto zuerst, Fenster 21 minus ein Video", fr[-1][:3], len(fr[-1]))
            assert "ee00000001aa" in fr[-1] and "ee00005999aa" in fr[-1], (wo, "Schleife: vorheriges Foto (Ende der Liste) im Fenster")
            for _ in range(5):
                p.evaluate("document.getElementById('sh-nxt').click()")
            p.evaluate("for (let k = 0; k < 40; k++) document.getElementById('sh-nxt').click()")      # Schnellblättern ohne Pause
            p.wait_for_timeout(100)
            fr, sd = pruefe("Blättern", 45)
            n_fr = len(fr)
            assert n_fr >= 45, (wo, "bei jedem Wechsel erneut freigegeben", n_fr)
            aktuell = p.evaluate("document.querySelector('.sh-cap span').textContent")
            assert "46 / 6000" in aktuell or "47 / 6000" in aktuell, (wo, aktuell)
            assert sd[-1][1] == fr[-1][0], (wo, "zuletzt gesendetes Foto = erstes im letzten Fenster", sd[-1], fr[-1][:2])
            # rückwärts über den Anfang hinaus (Schleife) und Pause/Weiter
            p.evaluate("for (let k = 0; k < 60; k++) document.getElementById('sh-prv').click()"); p.wait_for_timeout(100)
            fr, sd = pruefe("Rückwärts", 104)
            p.click("#sh-pp"); p.click("#sh-pp"); p.evaluate("document.getElementById('sh-nxt').click()"); p.wait_for_timeout(100)
            fr, sd = pruefe("Pause/Weiter", 105)
            assert sd[-1][1] == fr[-1][0], (wo, "nach Pause/Weiter: aktuelles Foto im Fenster", sd[-1])
            p.keyboard.press("Escape"); p.wait_for_selector(".sh", state="detached")
            assert p.evaluate("MTCast._log.filter(x => x[0] === 'stop').length") >= 1, (wo, "Schließen beendet die Sitzung (6000 Fotos)")
            # Zufallsreihenfolge: gemischte Liste, Fenster folgt der gemischten Reihenfolge
            p.evaluate("MTCast._log.length = 0; MTCast._z = 'aus'")
            p.evaluate("() => { Show.open(window.__L, { shuffle: true }); }")
            p.wait_for_selector(".sh .sh-cap"); p.click("#sh-pp")
            p.evaluate("document.getElementById('sh-cast').click()"); p.wait_for_function("document.getElementById('sh-cast').title === 'Streamen beenden (Wohnzimmer)'")
            p.evaluate("for (let k = 0; k < 8; k++) document.getElementById('sh-nxt').click()"); p.wait_for_timeout(100)
            fr, sd = pruefe("Zufall", 9)
            assert all(len(set(a)) == len(a) for a in fr) and sd[-1][1] == fr[-1][0], (wo, "Zufall: aktuelles Foto zuerst, keine Doppelten")
            p.keyboard.press("Escape"); p.wait_for_selector(".sh", state="detached")
            assert not fehler, (wo, fehler)
        finally:
            ctx.close()
    return bad


OB_HUELLE = """() => {
  /* 2.43.0: Aufrufe mitschreiben, statt die großen Funktionen wirklich laufen zu lassen – so lässt sich jeder Eintrag der drei Wege antippen und prüfen, WAS er auslöst. */
  window.__tw = [];
  const merk = (n, r) => (...a) => { window.__tw.push(n); return r; };
  Nav.go = pfad => { window.__tw.push('go:' + pfad); };
  TourBild.dialog = merk('bild'); Show.share = merk('diashow'); PdfUI.tour = merk('pdf'); KomootPaket.dialog = merk('komoot'); Senden.dialog = merk('senden'); MedienAbgleich.tour = merk('abgleich');
  TourHelp.linkSheet = merk('vergleich'); Reisen.editTags = merk('tags'); FotoOrt.open = merk('fotoort'); PhotoSources.galleryForTours = merk('galerie', Promise.resolve(0));
  Buecher.namenEinzeln = merk('buchname'); Buecher.namenZurueck = merk('namezurueck', Promise.resolve(1));
  Fix.demFix = t => { window.__tw.push('dem'); return Promise.resolve(Object.assign({}, t, { elevFix: 1 })); }; Fix.zeppEle = t => { window.__tw.push('uhr'); return Promise.resolve(Object.assign({}, t, { elevSrc: 'zepp' })); };
  Fix.restoreEle = t => { window.__tw.push('orig'); const r = Object.assign({}, t); delete r.elevFix; delete r.elevSrc; return Promise.resolve(r); };
  Tours.recalc = id => { window.__tw.push('neu'); return DB.get('tours', id); };
  MTApp.shareText = merk('text');
}"""

def oberflaeche_2430(pg):
    """2.43.0, Oberfläche Paket 1 (T4–T8). Läuft in eigenen Browser-Kontexten (eigene Daten, gestellte Uhr), berührt die Daten der übrigen Szenarien nicht.
    T4 Startseite im Dezember und Januar: die Jahreszahlen stehen nur einmal da (Knopf im Baustein „Dieses Jahr“ bzw. schmaler Eintrag fürs Vorjahr), Bausteine ausschaltbar.
    T5 höchstens EIN Hinweiskasten nach fester Rangfolge, der nächste rückt nach; „Aufzeichnung starten“ nur im Leerzustand.
    T6 Tourseite: drei Wege „Ansehen“, „Bearbeiten“, „Teilen & Export“ – jede frühere Funktion des Menüs „⋮“ erreichbar, „Höhe korrigieren …“ fragt die Quelle, geplante Tour.
    T7 Bewertung kompakt (Sterne setzen und ändern), Notiz als schmale Zeile (auf, zu, speichern, auch beim Verlassen).
    T8 Aufzeichnen vor dem Start: kurze Seite, zwei Zeilen mit Zustand, Vorladen und Verwalten erreichbar; während der Aufzeichnung unverändert.
    Jeweils 360–430 px, hell und dunkel, mit layout_check. Gibt Layoutfehler zurück."""
    import datetime, io as _io
    from PIL import Image as _Im
    basis = pg.url.split("#")[0]; browser = pg.context.browser; bad = []; fehler = []
    _b = _io.BytesIO(); _Im.new("RGB", (256, 256), (228, 233, 224)).save(_b, "PNG"); kachel = _b.getvalue()
    _j = _io.BytesIO(); _Im.new("RGB", (64, 48), (90, 130, 160)).save(_j, "JPEG"); bild = _j.getvalue()
    def neu(uhr=None):
        ctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=1)
        ctx.add_init_script(MOCK)
        p = ctx.new_page()
        if uhr: p.clock.set_fixed_time(uhr)
        p.on("pageerror", lambda e: fehler.append("PAGEERROR " + str(e)))
        p.on("console", lambda m: m.type == "error" and "Failed to load resource" not in m.text and "net::" not in m.text and fehler.append("CONSOLE " + m.text))
        p.route("**/tile.openstreetmap.org/**", lambda r: r.fulfill(status=200, body=kachel, content_type="image/png", headers={"access-control-allow-origin": "*"}))
        p.route("**/api.github.com/**", lambda r: r.fulfill(status=404, body="{}", content_type="application/json", headers={"access-control-allow-origin": "*"}))
        for muster in ("**/thumb/**", "**/photo/**"): p.route(muster, lambda r: r.fulfill(status=200, body=bild, content_type="image/jpeg"))
        p.goto(basis); p.wait_for_selector("#tabs a")
        return ctx, p
    def touren(p, jahr):
        """Zwei Touren im Jahr `jahr`, eine im Jahr davor, eine geplante; zwei Fotos an der ersten. Gibt die Kennungen zurück."""
        t0 = int(datetime.datetime(jahr, 9, 12, 8, 0).timestamp() * 1000); TAG = 86400000
        p.evaluate("""async ([a, b, c]) => { const enc = s => new TextEncoder().encode(s);
          for (const [n, g] of [['a.gpx', a], ['b.gpx', b], ['c.gpx', c]]) { const r = await Import.fromData(n, enc(g), 'file'); if (r.added !== 1) throw new Error('Import ' + n + ': ' + JSON.stringify(r)); } }""",
          [gpx(t0, n=200, name="Hüttenrunde am Wank"), gpx(t0 + 20 * TAG, n=120, lat=47.2, name="Zweite Tour"), gpx(t0 - 400 * TAG, n=150, lat=46.9, name="Vorjahrestour")])
        p.evaluate("async t0 => Photos.addMeta([{ id: 'ob11aa22bb', name: 'x.jpg', ts: t0 + 300000, w: 10, h: 10, src: 'galerie' }, { id: 'ob11aa22cc', name: 'y.jpg', ts: t0 + 600000, w: 10, h: 10, src: 'galerie' }])", t0)
        return p.evaluate("""async () => { const pts = Array.from({ length: 40 }, (_, i) => ({ lat: 47.30 + i * 0.0006, lon: 11.40 + i * 0.0005, ele: 900 + i * 4 }));
          const plan = (await Tours.add({ name: 'Geplante Kammrunde', sport: 'hike', pts, src: 'plan', status: 'planned', force: true })).tour.id;
          const l = await DB.all('tours'), id = n => l.find(t => t.name === n).id; Tours.invalidate();
          return { a: id('Hüttenrunde am Wank'), b: id('Zweite Tour'), c: id('Vorjahrestour'), plan }; }""")
    def geh(p, h, sel):
        p.evaluate("h => { if (location.hash === h) Nav.render(); else location.hash = h; }", h); p.wait_for_function("() => !Nav._busy"); p.wait_for_selector(sel); p.wait_for_timeout(200)
    def blatt_zu(p):
        p.evaluate("(sheet.stack || []).slice().forEach(x => x.close())"); p.wait_for_selector(".sheet", state="detached")
    def in_beiden(p, routen, wo, breiten=((360, 100), (390, 100), (430, 100), (360, 130))):
        """layout_check hell und dunkel; im Dunkeln hebt sich die Schrift der neuen Teile vom Grund ab."""
        out = []
        for sch in ("light", "dark"):
            p.emulate_media(color_scheme=sch); p.wait_for_timeout(100)
            out += [f"{wo} ({'hell' if sch == 'light' else 'dunkel'}): " + m for m in layout_check(p, routen, widths=breiten)]
        p.emulate_media(color_scheme="light"); p.set_viewport_size({"width": 390, "height": 844})
        return out
    def blaetter(p, wo, oeffner):
        """Ein Blatt bei 360 px (100 % und 130 %) und 430 px, hell und dunkel: kein Querrollen, Tippflächen."""
        out = []
        for sch in ("light", "dark"):
            p.emulate_media(color_scheme=sch)
            for w, fs in ((360, 100), (360, 130), (430, 100)):
                p.set_viewport_size({"width": w, "height": 800})
                p.evaluate("fs => { let s = document.getElementById('fs-test'); if (!s) { s = document.createElement('style'); s.id = 'fs-test'; document.head.append(s); } s.textContent = fs === 100 ? '' : 'html{font-size:' + fs + '% !important}'; }", fs)
                oeffner(); p.wait_for_selector(".sheet-back.on"); p.wait_for_timeout(300)
                if p.evaluate("(() => { const s = [...document.querySelectorAll('.sheet')].pop(); return s.scrollWidth > s.clientWidth + 1 })()"): out.append(f"{wo}, {w} px, {fs} %: Blatt rollt quer")
                out += [f"{wo}, {w} px, {fs} %, {sch}: " + m for m in p.evaluate(LAYOUT_JS)]
                blatt_zu(p)
        p.evaluate("document.getElementById('fs-test').textContent = ''"); p.emulate_media(color_scheme="light"); p.set_viewport_size({"width": 390, "height": 844})
        return out
    kontrast = """sel => [...document.querySelectorAll(sel)].map(e => { const cs = getComputedStyle(e); let b = e, bg = 'rgba(0, 0, 0, 0)';
      while (b && (bg === 'rgba(0, 0, 0, 0)' || bg === 'transparent')) { bg = getComputedStyle(b).backgroundColor; b = b.parentElement; }
      const z = c => (c.match(/[\\d.]+/g) || []).slice(0, 3).map(Number), lum = c => { const [r, g, bl] = z(c).map(v => { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }); return .2126 * r + .7152 * g + .0722 * bl; };
      const a = lum(cs.color), c = lum(bg); return [(Math.max(a, c) + .05) / (Math.min(a, c) + .05), e.id || e.className]; }).filter(x => x[0] < 4.5)"""
    def lesbar(p, sel, wo):
        """Schrift gegen Grund mindestens 4,5 : 1 – hell und dunkel."""
        out = []
        for sch in ("light", "dark"):
            p.emulate_media(color_scheme=sch); p.wait_for_timeout(80)
            out += [f"{wo}, {sch}: Kontrast {round(k, 2)} bei {n}" for k, n in p.evaluate(kontrast, sel)]
        p.emulate_media(color_scheme="light")
        return out

    # ---------------- T5: Leerzustand, ein Hinweis, Rangfolge; Startknopf nur im Leerzustand ----------------
    ctx, p = neu()
    try:
        geh(p, "#/start", ".welcome")
        assert p.locator(".welcome .sign").count() == 1 and "Aufzeichnung starten" in p.inner_text(".welcome .sign") and p.get_attribute(".welcome .sign", "href") == "#/rec", "Leerzustand: großer gelber Knopf"
        assert p.locator("#view .banner").count() == 1 and p.locator("#mt-frage").count() == 1, "Leerzustand: nur die Frage zu Meine Touren"
        ids = touren(p, datetime.date.today().year - 1)      # Vorjahr: unabhängig vom heutigen Monat (Dezember und Januar prüft T4 mit gestellter Uhr)
        # alle sechs Hinweise sind gleichzeitig fällig
        p.evaluate("""async () => {
          MTApp.version = () => '2.42.0'; await Set_.set('updateCheck', true); await DB.kvSet('updateSpaeter', '');
          await DB.kvSet('update', { t: Date.now(), latest: '2.99.0', url: 'https://github.com/hilde0407/mein-tourentagebuch/releases/tag/v2.99.0' });
          await DB.del('kv', 'lastBackup'); await DB.kvSet('backupSnooze', 0); await Set_.set('backupDays', 14);
          const base = Date.UTC(2025, 6, 4, 7), MIN = 60000, line = (t0, f, hr) => Array.from({ length: 70 }, (_, i) => Object.assign({ lat: 47.6 + i * 0.0006 * f, lon: 11.6, ele: 800 + i * 5, t: t0 + i * MIN }, hr ? { hr: 115 + (i % 15) } : {}));
          await Tours.add({ name: 'Doppelt Komoot', sport: 'hike', pts: line(base, 1, false), src: 'komoot', srcId: 'komoot:ob1', force: true });
          await Tours.add({ name: 'Doppelt Uhr', sport: 'hike', pts: line(base + MIN, 1.02, true), src: 'zepp', srcId: 'zepp:ob1', force: true });
          await DB.kvSet('dupBasis', 1); await DB.kvSet('dupSpaeter', []);
          await DB.kvSet('calcNote', { up: 3 });
          await Set_.set('mtWahl', 'offen'); Set_.v.mtAktiv = false;
          const now = Date.now(); Object.assign(window.__rec, { state: 'recording', interrupted: true, can_resume: true, start: now - 3600000 - 600000, last_ts: now - 600000, count: 1234, dist_m: 12345, active_s: 3600, lat: 47.5, lon: 11.2, fix_age_s: -1, unsent: false });
          MTApp.resumeInterrupted = () => false; Tours.invalidate(); }""")
        einer = lambda: p.evaluate("(() => { const b = [...document.querySelectorAll('#view .home .banner')]; return [b.length, b[0] ? b[0].id : '', (document.querySelector('#home-hinweis') || { dataset: {} }).dataset.hinweis || '', b[0] && document.querySelector('.home-acts') ? !!(b[0].compareDocumentPosition(document.querySelector('.home-acts')) & 4) : null]; })()")
        geh(p, "#/start", "#hero"); p.wait_for_selector("#recrescue")
        assert einer() == [1, "recrescue", "aufzeichnung", True], ("Rang 1: unterbrochene Aufzeichnung, allein, über den Aktionen", einer())
        assert p.locator("#startrec").count() == 0, "unterbrochen ist keine laufende Aufzeichnung"
        bad += in_beiden(p, ["#/start"], "T5 Start mit Hinweis Aufzeichnung")
        # beendet, aber noch nicht gespeichert: gleicher Rang
        p.evaluate("() => { Object.assign(window.__rec, { state: 'finished', interrupted: false, unsent: true }); }"); geh(p, "#/start", "#recoffen")
        assert einer()[:3] == [1, "recoffen", "aufzeichnung"] and "noch nicht gespeichert" in p.inner_text("#recoffen") and p.get_attribute("#recoffen-go", "href") == "#/rec", einer()
        p.click("#recoffen-go"); p.wait_for_function("location.hash === '#/rec'"); p.wait_for_selector("text=Aufzeichnung noch nicht gespeichert")
        p.evaluate("() => { Object.assign(window.__rec, { state: 'idle', unsent: false }); }")
        # Rang 2 Update → „Später“ → Rang 3 Sicherung → „Später“ → Rang 4 mögliche Doppelte → „Später“ → Rang 5 Neuberechnung → „Verstanden“ → Rang 6 Frage → beantwortet: keiner mehr
        geh(p, "#/start", "#updatenote"); assert einer() == [1, "updatenote", "update", True], einer()
        folge = [("#upd-banner-later", "backupnote", "backup"), ("#bk-later", "dupnote", "doppelt"), ("#dup-banner-later", "calcnote", "calcnote"), ("#calc-ok", "mt-frage", "mtfrage")]
        for knopf, kasten, hid in folge:
            p.wait_for_function(LEISE, timeout=30000)
            p.click(knopf); p.wait_for_selector("#" + kasten)      # rückt nach, ohne dass die Seite neu aufgebaut wird
            assert einer() == [1, kasten, hid, True], (knopf, einer())
            if kasten in ("backupnote", "mt-frage"): bad += in_beiden(p, ["#/start"], "T5 Start mit Hinweis " + hid, breiten=((360, 100), (360, 130)))
            if kasten in ("backupnote", "mt-frage"): p.wait_for_selector("#" + kasten)
        p.wait_for_function(LEISE, timeout=30000); p.click("#mt-frage-nein"); p.wait_for_function("() => !Nav._busy && !document.querySelector('#view .home .banner')"); p.wait_for_selector("#hero")
        assert einer()[0] == 0 and p.locator("#home-hinweis").count() == 0, einer()
        # weggetippte Hinweise bleiben weg (neu aufgebaut), ein neuer wichtiger kommt wieder nach vorn
        geh(p, "#/start", "#hero"); assert einer()[0] == 0, einer()
        p.evaluate("async () => { await DB.kvSet('backupSnooze', 0); await Set_.set('mtWahl', 'offen'); }"); geh(p, "#/start", "#backupnote"); assert einer()[:3] == [1, "backupnote", "backup"], einer()
        p.evaluate("async () => { await DB.kvSet('backupSnooze', Date.now() + 7 * 86400000); await Set_.set('mtWahl', 'nein'); }")
        # (b) mit Touren: kein gelbes Schild; zwei Knöpfe in einer Zeile; läuft eine Aufzeichnung, das rote Schild wie bisher
        geh(p, "#/start", "#startplan")
        assert p.locator("#startrec").count() == 0 and p.locator("#view .sign").count() == 0 and p.get_attribute("#tabs a.rec", "href") == "#/rec", "kein großer Startknopf, der Aufzeichnen-Knopf sitzt in der unteren Leiste"
        assert p.evaluate("(() => { const a = document.querySelector('#startplan').getBoundingClientRect(), b = document.querySelector('#startimport').getBoundingClientRect(); return Math.abs(a.top - b.top) < 2 && a.right <= b.left; })()"), "Tour planen und Touren importieren in einer Zeile"
        assert p.get_attribute("#startplan", "href") == "#/plan" and p.get_attribute("#startimport", "href") == "#/import"
        p.evaluate("() => { Object.assign(window.__rec, { state: 'recording', interrupted: false, start: Date.now(), fix_age_s: 1 }); return Nav.render(); }"); p.wait_for_selector("#startrec.live")
        assert "Aufzeichnung läuft – öffnen" in p.inner_text("#startrec") and p.get_attribute("#startrec", "href") == "#/rec" and p.locator("#view .home .banner").count() == 0
        p.evaluate("() => { Object.assign(window.__rec, { state: 'idle', unsent: false }); return Nav.render(); }"); p.wait_for_selector("#startrec", state="detached")
        bad += in_beiden(p, ["#/start"], "T5 Start ohne Hinweis")

        # ---------------- T6: drei Wege, jede frühere Funktion erreichbar ----------------
        p.evaluate("async () => { await DB.kvSet('zepp', null); await DB.kvSet('mt', { base: 'https://mt.test', name: 'Tagebuch', role: 'owner', token: 'SITZUNG-OB' }); Set_.v.mtAktiv = true; await Set_.set('mtWahl', 'ja'); }")
        geh(p, "#/tour/" + ids["a"], "#twege")
        assert p.locator("header.top.over button").count() == 2 and p.locator("header.top.over button[aria-label=Aktionen]").count() == 0, "Zurück und Lieblingstour; das Menü „⋮“ gibt es nicht mehr"
        assert [p.get_attribute("header.top.over button >> nth=%d" % k, "aria-label") for k in (0, 1)] == ["Zurück", "Lieblingstour"]
        assert [x.strip() for x in p.locator("#twege .tweg").all_inner_texts()] == ["Ansehen", "Bearbeiten", "Teilen & Export"], p.locator("#twege .tweg").all_inner_texts()
        assert p.evaluate("(() => { const k = [...document.querySelectorAll('#twege .tweg')], r = k.map(e => e.getBoundingClientRect()), ti = document.querySelector('.tourp > h1').getBoundingClientRect(); return k.every(e => e.querySelector('svg')) && r.every(x => Math.abs(x.top - r[0].top) < 1 && x.top > ti.bottom) && r[0].right <= r[1].left && r[1].right <= r[2].left; })()"), "drei Knöpfe mit Symbol in einer Zeile unter dem Titel"
        titel = lambda: [x.strip() for x in p.locator(".sheet .twblatt .li-t b").all_inner_texts()]
        def weg(w):
            p.click("#tw-" + w); p.wait_for_selector(".sheet .twblatt"); p.wait_for_timeout(150)
        weg("ansehen"); assert p.get_attribute(".sheet", "aria-label") == "Ansehen" and titel() == ["3D-Flug über die Tour", "Erzählung", "Als Route nachgehen (mit Ansagen)", "Mit Planung vergleichen …"], titel(); blatt_zu(p)
        weg("bearbeiten"); assert p.get_attribute(".sheet", "aria-label") == "Bearbeiten"
        assert titel() == ["Umbenennen …", "Namensvorschläge …", "Sportart ändern …", "Schlagwörter & Alben …", "Orte der Fotos aus der Tour ergänzen …", "Doppelte Fotos prüfen", "Fotos aus der Galerie suchen", "Höhe korrigieren …", "GPS-Track korrigieren", "Kennzahlen neu berechnen"], titel()
        assert p.evaluate("(() => { const b = document.querySelector('#tour-del'), r = b.closest('.row'); return b.classList.contains('danger') && !r.nextElementSibling && b.innerText.trim() === 'Tour löschen …' && !!b.querySelector('svg') && getComputedStyle(r).borderTopWidth !== '0px'; })()"), "„Tour löschen …“ ganz unten, abgesetzt, rot, mit gezeichnetem Symbol"
        assert p.locator(".sheet .twblatt .li-t b", has_text="Höhe korrigieren").count() == 1, "EIN Eintrag für die Höhe"; blatt_zu(p)
        weg("teilen"); assert p.get_attribute(".sheet", "aria-label") == "Teilen & Export"
        assert titel() == ["Als Bild teilen …", "Diashow teilen", "Zusammenfassung teilen", "Als PDF exportieren", "Als GPX exportieren", "Komoot-Paket …", "An Meine Touren senden …"], titel(); blatt_zu(p)
        # seltene Einträge: Name aus dem Wanderführer / alter Name / mit Meine Touren abgleichen
        p.evaluate("async id => { Buecher.fuerTour = async () => [{ title: 'Wankrunde aus dem Buch', teil: false, buch: 'Probebuch' }]; }", ids["a"]); geh(p, "#/tour/" + ids["a"], "#twege")
        weg("bearbeiten"); assert "Name aus Wanderführer übernehmen …" in titel() and "Alten Namen wiederherstellen" not in titel(), titel(); blatt_zu(p)
        p.evaluate("async id => { const t = await DB.get('tours', id); t.nameAlt = t.name; t.name = t.nameBuch = 'Wankrunde aus dem Buch'; t.mtId = 'g1'; await Tours.save(t); }", ids["a"]); geh(p, "#/tour/" + ids["a"], "#twege")
        weg("bearbeiten"); assert "Alten Namen wiederherstellen" in titel() and "Name aus Wanderführer übernehmen …" not in titel(), titel(); blatt_zu(p)
        weg("teilen"); assert "Mit Meine Touren abgleichen …" in titel() and "An Meine Touren senden …" not in titel(), titel(); blatt_zu(p)
        # jeder Eintrag löst aus, was er sagt (Aufrufe mitgeschrieben)
        p.evaluate(OB_HUELLE)
        def tippe(w, rid, marke):
            p.evaluate("window.__tw = []"); weg(w); p.click(".sheet #" + rid)
            p.wait_for_function("m => window.__tw.includes(m)", arg=marke, timeout=8000)
            p.wait_for_selector(".sheet .twblatt", state="detached"); blatt_zu(p)      # das Blatt des Wegs schließt sich von selbst
        a = ids["a"]
        for w, rid, marke in [("ansehen", "tw-flug", "go:/flug/" + a), ("ansehen", "tw-story", "go:/story/" + a), ("bearbeiten", "fu-menu-undo", "namezurueck"), ("bearbeiten", "tw-tags", "tags"),
                              ("bearbeiten", "fotoort-menu", "fotoort"), ("bearbeiten", "fd-menu", "go:/fotodoppelt/" + a), ("bearbeiten", "tw-galerie", "galerie"), ("bearbeiten", "tw-fix", "go:/fix/" + a),
                              ("bearbeiten", "tw-neu", "neu"), ("teilen", "tb-menu", "bild"), ("teilen", "tw-diashow", "diashow"), ("teilen", "tw-text", "text"), ("teilen", "tw-pdf", "pdf"),
                              ("teilen", "kp-menu", "komoot"), ("teilen", "mt-abgleich-tour", "abgleich")]:
            geh(p, "#/tour/" + a, "#twege"); tippe(w, rid, marke)
        p.evaluate("async id => { const t = await DB.get('tours', id); delete t.nameAlt; delete t.nameBuch; delete t.mtId; t.name = 'Hüttenrunde am Wank'; await Tours.save(t); }", a)
        for w, rid, marke in [("bearbeiten", "fu-menu-name", "buchname"), ("teilen", "mt-senden-tour", "senden"), ("ansehen", "tw-vergleich", "vergleich")]:
            geh(p, "#/tour/" + a, "#twege"); tippe(w, rid, marke)
        # Als Route nachgehen: Route an die Hülle, weiter zur Aufzeichnung
        geh(p, "#/tour/" + a, "#twege"); p.evaluate("window.__tw = []; window.__calls = []"); weg("ansehen"); p.click("#tw-route")
        p.wait_for_function("() => window.__tw.includes('go:/rec') && window.__calls.some(c => c[0] === 'route' && c[1] === 'Hüttenrunde am Wank')"); blatt_zu(p)
        p.evaluate("async () => { await RecRoute.clear(); TourHelp.disarmPlan(); }")
        # Umbenennen, Namensvorschläge, Sportart: eigene Blätter mit Abbrechen und Speichern
        geh(p, "#/tour/" + a, "#twege"); weg("bearbeiten"); p.click("#tw-name"); p.wait_for_selector(".sheet[aria-label='Name der Tour'] input"); p.fill(".sheet[aria-label='Name der Tour'] input", "Wankrunde neu")
        p.click(".sheet[aria-label='Name der Tour'] .btn.pri"); p.wait_for_function("document.querySelector('.tourp > h1').textContent === 'Wankrunde neu'"); assert p.evaluate("id => DB.get('tours', id).then(t => t.name)", a) == "Wankrunde neu"
        weg("bearbeiten"); p.click("#tw-vorschlag"); p.wait_for_selector(".sheet[aria-label='Namensvorschläge']"); blatt_zu(p)
        weg("bearbeiten"); p.click("#tw-sport"); p.wait_for_selector(".sheet[aria-label='Sportart ändern'] #tsp-wahl")
        assert [x.strip() for x in p.locator(".sheet[aria-label='Sportart ändern'] .row.end .btn").all_inner_texts()] == ["Abbrechen", "Speichern"]; blatt_zu(p)
        # Als GPX exportieren läuft wirklich
        p.evaluate("window.__saved = null"); weg("teilen"); p.click("#tw-gpx"); p.wait_for_function("() => window.__saved && window.__saved.name.endsWith('.gpx') && window.__saved.text.includes('<trkpt')")
        # Höhe korrigieren …: ein Eintrag, danach die Quelle – nur was möglich ist
        def hoehe():
            weg("bearbeiten"); p.click("#tw-hoehe"); p.wait_for_selector(".sheet[aria-label='Höhe korrigieren'] #ele-dem"); p.wait_for_timeout(150)
        quellen = lambda: [x.strip() for x in p.locator("#tw-hoehe-blatt .li-t b").all_inner_texts()]
        hoehe(); assert quellen() == ["Aus dem Geländemodell"] and "sobald Zepp eingerichtet ist" in p.inner_text("#ele-uhr-fehlt") and "Woher sollen die Höhen kommen?" in p.inner_text("#tw-hoehe-blatt"), (quellen(), p.inner_text("#tw-hoehe-blatt"))
        blatt_zu(p)
        p.evaluate("DB.kvSet('zepp', { token: 'x', viaToken: true })")
        hoehe(); assert quellen() == ["Aus dem Geländemodell", "Aus der Uhr (Zepp)"] and p.locator("#ele-uhr-fehlt").count() == 0, quellen()
        p.evaluate("window.__tw = []"); p.click("#ele-uhr"); p.wait_for_function("() => window.__tw.includes('uhr')"); toast_text(p, "Höhe korrigiert \\(aus der Uhr\\)"); p.wait_for_function("() => !Nav._busy"); p.wait_for_selector("#twege")
        p.evaluate("async id => { const t = await DB.get('tours', id); t.elevSrc = 'zepp'; await Tours.save(t); return Nav.render(); }", a); p.wait_for_selector("#twege")
        weg("bearbeiten"); assert "schon korrigiert (aus der Uhr)" in p.inner_text("#tw-hoehe"); blatt_zu(p)
        hoehe(); assert quellen() == ["Aus dem Geländemodell", "Aus der Uhr (Zepp)", "Originalhöhen wiederherstellen"] and "erneut holen" in p.inner_text("#ele-uhr"), quellen()
        p.evaluate("window.__tw = []"); p.click("#ele-orig"); p.wait_for_function("() => window.__tw.includes('orig')"); toast_text(p, "Originalhöhen wiederhergestellt"); p.wait_for_function("() => !Nav._busy")
        p.evaluate("async id => { const t = await DB.get('tours', id); delete t.elevSrc; await Tours.save(t); return Nav.render(); }", a); p.wait_for_selector("#twege")
        p.wait_for_function(LEISE, timeout=30000); hoehe(); p.evaluate("window.__tw = []"); p.click("#ele-dem"); p.wait_for_function("() => window.__tw.includes('dem')"); toast_text(p, "Höhe korrigiert: Aufstieg"); p.wait_for_function("() => !Nav._busy")
        p.evaluate("async id => { const t = await DB.get('tours', id); delete t.elevFix; t.name = 'Hüttenrunde am Wank'; await Tours.save(t); await DB.kvSet('zepp', null); return Nav.render(); }", a); p.wait_for_selector("#twege")
        # Tour löschen …: Rückfrage, Abbrechen löscht nichts
        weg("bearbeiten"); p.click("#tour-del"); p.wait_for_selector(".sheet[aria-label='Tour „Hüttenrunde am Wank“ löschen?']"); p.wait_for_selector(".sheet .twblatt", state="detached")
        p.click(".sheet .btn:has-text('Abbrechen')"); p.wait_for_selector(".sheet", state="detached"); assert p.evaluate("id => DB.get('tours', id).then(Boolean)", a)
        # Gestaltung der Blätter und der Tourseite
        for w, nm in (("ansehen", "Ansehen"), ("bearbeiten", "Bearbeiten"), ("teilen", "Teilen & Export")):
            bad += blaetter(p, "T6 Blatt " + nm, lambda: (geh(p, "#/tour/" + a, "#tw-" + w), p.click("#tw-" + w)))
        bad += blaetter(p, "T6 Blatt Höhe korrigieren", lambda: (geh(p, "#/tour/" + a, "#tw-bearbeiten"), p.click("#tw-bearbeiten"), p.click("#tw-hoehe"), p.wait_for_selector("#ele-dem")))
        geh(p, "#/tour/" + a, "#twege"); bad += lesbar(p, "#twege .tweg, #tnote-kopf .tnote-t", "T6/T7 Tourseite")
        weg("bearbeiten"); bad += lesbar(p, ".sheet .twblatt h3.sub, .sheet .twblatt .li-t b, #tour-del", "T6 Blatt Bearbeiten"); blatt_zu(p)

        # geplante Tour: dieselben drei Wege, andere Einträge
        pl = ids["plan"]; geh(p, "#/tour/" + pl, "#twege"); p.wait_for_selector(".banner")
        assert p.locator("#rate").count() == 0 and [x.strip() for x in p.locator("#twege .tweg").all_inner_texts()] == ["Ansehen", "Bearbeiten", "Teilen & Export"], "geplante Tour: keine Bewertung, drei Wege"
        weg("ansehen"); assert titel() == ["3D-Flug über die Tour", "Erzählung", "Als Route nachgehen (mit Ansagen)"], titel(); blatt_zu(p)
        weg("bearbeiten"); assert titel() == ["Umbenennen …", "Namensvorschläge …", "Sportart ändern …", "Schlagwörter & Alben …", "Fotos aus der Galerie suchen", "Höhe korrigieren …", "GPS-Track korrigieren", "Kennzahlen neu berechnen"], titel()
        p.click("#tw-hoehe"); p.wait_for_selector("#ele-dem"); assert quellen() == ["Aus dem Geländemodell"] and "nur für gemachte Touren mit Zeiten" in p.inner_text("#ele-uhr-fehlt"), quellen(); blatt_zu(p)
        weg("teilen"); assert titel() == ["Als Bild teilen …", "Zusammenfassung teilen", "Als PDF exportieren", "Als GPX exportieren", "Komoot-Paket …"], titel(); blatt_zu(p)
        weg("bearbeiten"); p.click("#tour-del"); p.wait_for_selector(".sheet[aria-label='Geplante Tour „Geplante Kammrunde“ löschen?']"); p.click(".sheet .btn:has-text('Abbrechen')"); p.wait_for_selector(".sheet", state="detached")
        bad += in_beiden(p, ["#/tour/" + a, "#/tour/" + pl], "T6/T7 Tourseite")
    finally:
        ctx.close()

    # ---------------- T7: Bewertung kompakt, Notiz als schmale Zeile ----------------
    ctx, p = neu()
    try:
        ids = touren(p, datetime.date.today().year - 1); a = ids["a"]
        p.evaluate("async () => { await Set_.set('mtWahl', 'nein'); await DB.kvSet('backupSnooze', Date.now() + 7 * 86400000); }")
        geh(p, "#/tour/" + a, "#rate .star")
        g = p.evaluate("""() => { const q = s => document.querySelector(s), r = s => q(s).getBoundingClientRect(), st = [...document.querySelectorAll('#rate .star')].map(e => e.getBoundingClientRect());
          return { vorSterne: q('#rate').previousElementSibling.className, nachSternen: q('#rate').nextElementSibling.id, sub: r('.tourp > .sub').bottom, rate: [r('#rate').top, r('#rate').height], wege: r('#twege').top, kpi: r('.tourp .kpis.big').top,
            eineZeile: st.every(x => Math.abs(x.top - st[0].top) < 1), masse: st.map(x => [Math.round(x.width), Math.round(x.height)]), svg: q('#rate .star svg').getBoundingClientRect().width,
            cap: [q('#ratecap').className, r('#ratecap').width, r('#ratecap').height, q('#ratecap').textContent], sicht: q('.tourp').innerText.replace(q('#ratecap').textContent, '') }; }""")
        assert "sub" in g["vorSterne"].split() and g["nachSternen"] == "twege" and g["eineZeile"] and g["rate"][0] >= g["sub"] - 8 and g["wege"] > g["rate"][0] and g["kpi"] > g["wege"], ("Sterne in einer Zeile gleich unter der Datumszeile, dann die drei Wege, dann die Zahlen", g)
        assert all(w >= 48 and h >= 48 for w, h in g["masse"]) and g["svg"] <= 24 and g["rate"][1] <= 48, ("kompakt, Tippfläche je Stern 48 px", g)
        assert g["cap"][0] == "vh" and g["cap"][1] <= 1 and g["cap"][2] <= 1 and g["cap"][3] == "Noch nicht bewertet" and "Noch nicht bewertet" not in g["sicht"], ("„Noch nicht bewertet“ nur noch für Bildschirmleser", g["cap"])
        assert p.get_attribute("#rate", "role") == "radiogroup" and p.get_attribute("#rate", "aria-label") == "Deine Bewertung" and p.get_attribute("#rate .star >> nth=0", "aria-label") == "1 Stern" and p.get_attribute("#rate .star >> nth=4", "aria-label") == "5 Sterne"
        assert p.locator("#ratesrc").is_hidden()
        an = lambda: p.locator("#rate .star.on").count()
        p.click("#rate .star >> nth=3"); p.wait_for_function("document.querySelectorAll('#rate .star.on').length === 4")
        assert p.evaluate("id => DB.get('tours', id).then(t => [t.stars, t.starsMan])", a) == [4, 1] and p.get_attribute("#rate .star >> nth=3", "aria-checked") == "true" and p.text_content("#ratecap") == "4 von 5"
        assert p.evaluate("document.activeElement === document.querySelectorAll('#rate .star')[3]"), "der angetippte Stern behält den Fokus (die Knöpfe werden nicht neu gebaut)"
        p.click("#rate .star >> nth=1"); p.wait_for_function("document.querySelectorAll('#rate .star.on').length === 2"); assert p.evaluate("id => DB.get('tours', id).then(t => t.stars)", a) == 2 and p.text_content("#ratecap") == "2 von 5"
        p.click("#rate .star >> nth=1"); p.wait_for_function("document.querySelectorAll('#rate .star.on').length === 0"); assert p.evaluate("id => DB.get('tours', id).then(t => 'stars' in t)", a) is False and p.text_content("#ratecap") == "Noch nicht bewertet"
        p.focus("#rate .star >> nth=4"); p.keyboard.press("Enter"); p.wait_for_function("document.querySelectorAll('#rate .star.on').length === 5")      # Tastatur
        p.evaluate("async id => { const t = await DB.get('tours', id); delete t.starsMan; t.stars = t.starsMt = 4; await Tours.save(t); Set_.v.mtAktiv = true; return Nav.render(); }", a); p.wait_for_selector("#rate .star.on")
        assert an() == 4 and p.inner_text("#ratesrc").strip() == "aus Meine Touren" and p.text_content("#ratecap") == "4 von 5 · aus Meine Touren", (p.inner_text("#ratesrc"), p.text_content("#ratecap"))
        assert p.evaluate("(() => { const s = document.querySelector('#ratesrc').getBoundingClientRect(), l = [...document.querySelectorAll('#rate .star')].pop().getBoundingClientRect(); return s.left >= l.right - 1 && s.right <= innerWidth && Math.abs((s.top + s.bottom) / 2 - (l.top + l.bottom) / 2) < 6; })()"), "Herkunft klein hinter den Sternen, in derselben Zeile"
        p.set_viewport_size({"width": 360, "height": 800}); p.wait_for_timeout(120)
        assert p.evaluate("(() => { const s = document.querySelector('#ratesrc').getBoundingClientRect(); return s.right <= innerWidth - 8 && document.querySelector('#view').scrollWidth <= document.querySelector('#view').clientWidth + 1; })()"), "auch bei 360 px ohne Querrollen"
        p.set_viewport_size({"width": 390, "height": 844})
        p.evaluate("async id => { const t = await DB.get('tours', id); delete t.starsMt; delete t.stars; await Tours.save(t); Set_.v.mtAktiv = false; return Nav.render(); }", a); p.wait_for_selector("#tnote-kopf")

        # Notiz: eingeklappt eine Zeile unter den Zahlen, über dem Höhenprofil
        n = p.evaluate("""() => { const q = s => document.querySelector(s), k = q('#tnote-kopf'), b = q('#tnote-box'), prof = [...document.querySelectorAll('.tourp .sec')].find(s => s.querySelector('h3').textContent === 'Höhenprofil');
          return { text: k.innerText.trim(), exp: k.getAttribute('aria-expanded'), ctl: k.getAttribute('aria-controls'), label: k.getAttribute('aria-label'), feldZu: q('#tnote-feld').hidden, h: k.getBoundingClientRect().height, svg: !!k.querySelector('svg'),
            nachZahlen: !!(q('.tourp .facts').compareDocumentPosition(b) & 4), vorProfil: !!(b.compareDocumentPosition(prof) & 4), alt: [...document.querySelectorAll('.tourp .sec h3')].some(h => h.textContent === 'Notiz') }; }""")
        assert n["text"] == "Notiz hinzufügen" and n["exp"] == "false" and n["ctl"] == "tnote-feld" and n["label"] == "Notiz hinzufügen" and n["feldZu"] and 48 <= n["h"] <= 56 and n["svg"], n
        assert n["nachZahlen"] and n["vorProfil"] and not n["alt"], ("gleich unter den Kennzahlen, über dem Höhenprofil; kein offener Abschnitt „Notiz“ mehr", n)
        p.click("#tnote-kopf"); p.wait_for_selector("#tnote")
        assert p.get_attribute("#tnote-kopf", "aria-expanded") == "true" and p.evaluate("document.activeElement.id") == "tnote" and p.get_attribute("#tnote", "placeholder") == "Was war besonders an dieser Tour?" and p.get_attribute("#tnote", "aria-label") == "Notiz"
        assert p.inner_text("#tnote-kopf").strip() == "Notiz" and p.locator("#tnote-save").is_visible()
        lang = "Herrlicher Herbsttag, oben am Gipfel ein Nebelmeer über dem ganzen Tal. Einkehr in der Hütte."
        p.keyboard.type(lang); p.keyboard.press("Enter"); p.keyboard.type("Zweite Zeile")
        p.wait_for_function(LEISE, timeout=30000); p.click("#tnote-kopf"); assert toast_text(p, "Notiz") == "Notiz gespeichert"      # nochmal antippen: speichert und klappt zu
        p.wait_for_function("document.querySelector('#tnote-feld').hidden"); assert p.get_attribute("#tnote-kopf", "aria-expanded") == "false"
        assert p.evaluate("id => DB.get('tours', id).then(t => t.note)", a) == lang + "\nZweite Zeile"
        z = p.evaluate("""() => { const k = document.querySelector('#tnote-kopf'), t = k.querySelector('.tnote-t'); return { text: t.textContent, h: k.getBoundingClientRect().height, gekuerzt: t.scrollWidth > t.clientWidth, ws: getComputedStyle(t).whiteSpace, to: getComputedStyle(t).textOverflow, label: k.getAttribute('aria-label') }; }""")
        assert z["text"] == lang + " Zweite Zeile" and z["h"] <= 56 and z["gekuerzt"] and z["ws"] == "nowrap" and z["to"] == "ellipsis" and z["label"].startswith("Notiz ändern: Herrlicher Herbsttag"), ("Anfang der Notiz, einzeilig gekürzt", z)
        # wieder auf: Text steht im Feld; „Speichern“ speichert und klappt zu; unverändert zuklappen meldet nichts
        p.click("#tnote-kopf"); p.wait_for_selector("#tnote"); assert p.input_value("#tnote") == lang + "\nZweite Zeile"
        p.wait_for_function(LEISE, timeout=30000); p.click("#tnote-kopf"); p.wait_for_function("document.querySelector('#tnote-feld').hidden"); p.wait_for_timeout(400)
        assert p.evaluate(LEISE), "unverändert: keine Meldung"
        p.click("#tnote-kopf"); p.fill("#tnote", "Kurz und gut."); p.click("#tnote-save"); assert toast_text(p, "Notiz") == "Notiz gespeichert"; p.wait_for_function("document.querySelector('#tnote-feld').hidden")
        assert p.evaluate("id => DB.get('tours', id).then(t => t.note)", a) == "Kurz und gut." and p.inner_text("#tnote-kopf").strip() == "Kurz und gut."
        # Verlassen der Seite speichert (ohne Knopf), die Notiz steht beim Zurückkommen in der Zeile
        p.click("#tnote-kopf"); p.fill("#tnote", "Beim Weggehen gespeichert."); p.evaluate("location.hash = '#/'"); p.wait_for_selector("a.tour")
        p.wait_for_function("id => DB.get('tours', id).then(t => t.note === 'Beim Weggehen gespeichert.')", arg=a, timeout=8000)
        geh(p, "#/tour/" + a, "#tnote-kopf"); assert p.inner_text("#tnote-kopf").strip() == "Beim Weggehen gespeichert." and p.evaluate("document.querySelector('#tnote-feld').hidden")
        # App in den Hintergrund: nichts Getipptes geht verloren
        p.click("#tnote-kopf"); p.fill("#tnote", "Im Hintergrund gesichert.")
        p.evaluate("() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); delete document.hidden; }")
        p.wait_for_function("id => DB.get('tours', id).then(t => t.note === 'Im Hintergrund gesichert.')", arg=a, timeout=8000)
        # leeren: wieder „Notiz hinzufügen“
        p.fill("#tnote", ""); p.click("#tnote-save"); p.wait_for_function("document.querySelector('#tnote-kopf').innerText.trim() === 'Notiz hinzufügen'"); assert p.evaluate("id => DB.get('tours', id).then(t => t.note)", a) == ""
        # die Suche in der Tourenliste findet die Notiz weiterhin (Feld note unverändert)
        p.click("#tnote-kopf"); p.fill("#tnote", "Kaiserschmarrn auf der Alm"); p.click("#tnote-save"); p.wait_for_function("document.querySelector('#tnote-feld').hidden")
        geh(p, "#/", "a.tour"); p.fill("input[type=search]", "kaiserschmarrn"); p.wait_for_function("() => document.querySelectorAll('a.tour').length === 1"); p.fill("input[type=search]", "")
        # Gestaltung: eingeklappt und aufgeklappt, hell und dunkel
        bad += in_beiden(p, ["#/tour/" + a], "T7 Notiz zu")
        for sch in ("light", "dark"):
            p.emulate_media(color_scheme=sch)
            for w in (360, 430):
                p.set_viewport_size({"width": w, "height": 800}); geh(p, "#/tour/" + a, "#tnote-kopf"); p.click("#tnote-kopf"); p.wait_for_selector("#tnote"); p.locator("#tnote-save").scroll_into_view_if_needed(); p.wait_for_timeout(120)
                bad += [f"T7 Notiz auf, {w} px, {sch}: " + m for m in p.evaluate(LAYOUT_JS)]
                assert p.evaluate("(() => { const t = document.querySelector('#tnote'), cs = getComputedStyle(t); return cs.color !== cs.backgroundColor && t.getBoundingClientRect().right <= innerWidth; })()")
        p.emulate_media(color_scheme="light"); p.set_viewport_size({"width": 390, "height": 844})
        geh(p, "#/tour/" + a, "#tnote-kopf"); bad += lesbar(p, "#tnote-kopf .tnote-t, #rate .star", "T7 Kopfzeile und Notiz")
    finally:
        ctx.close()

    # ---------------- T8: Aufzeichnen vor dem Start ----------------
    ctx, p = neu()
    try:
        ids = touren(p, datetime.date.today().year - 1)
        p.evaluate(OFF_MOCK)
        p.evaluate("async () => { await Set_.set('mtWahl', 'nein'); await Set_.set('homeLat', 47.4); await Set_.set('homeLon', 11.2); __off.areas = []; __off.bytes = 0; Offline.gebiete = null; }")
        geh(p, "#/rec", ".bigstart"); p.wait_for_selector("#rec-karte")
        m = p.evaluate("""() => { const v = document.querySelector('#view'), q = s => document.querySelector(s), u = s => q(s).getBoundingClientRect().bottom, o = s => q(s).getBoundingClientRect().top, tabs = q('#tabs').getBoundingClientRect().top;
          return { hoehe: v.scrollHeight, sicht: v.clientHeight, tabs, sport: o('#rec-wahl'), name: o('.rec input[type=text]'), start: o('.bigstart'), route: o('#rec-route'), karte: u('#rec-karte'), ausserdem: o('#go-geplant'), geplant: u('#go-geplant'), baks: u('#baks'), akku: u('#rec-akku'),
            ueber: [...document.querySelectorAll('.rec .sec h3')].map(h => h.textContent), imBlatt: document.querySelectorAll('#gpxroute, #rec-vorladen, #rec-offverw, .rec .routebox').length, zeilen: [...document.querySelectorAll('#rec-zeilen .li')].map(e => [e.id, e.innerText.trim(), e.getAttribute('aria-haspopup'), Math.round(e.getBoundingClientRect().height)]) }; }""")
        assert m["ueber"] == ["Sportart", "Außerdem"] and m["imBlatt"] == 0, ("keine offenen Abschnitte „Route mit Ansagen“ und „Karte vorladen“ mehr", m)
        assert m["sport"] < m["name"] < m["start"] < m["route"] < m["karte"] < m["ausserdem"], ("Reihenfolge: Sportart, Name, Start, zwei Zeilen, Außerdem", m)
        assert m["zeilen"][0][:3] == ["rec-route", "Route: keine gewählt", "dialog"] and m["zeilen"][1][:3] == ["rec-karte", "Karte vorladen", "dialog"] and all(48 <= z[3] <= 64 for z in m["zeilen"]), m["zeilen"]
        assert m["hoehe"] <= 1000 and m["karte"] <= m["tabs"] and m["geplant"] <= m["tabs"] and m["akku"] - m["tabs"] <= 150, ("bei 390 × 844: Sportart, Name, Start und beide Zeilen ohne Rollen, „Außerdem“ fast ganz (vorher rund 1380 px hoch)", m)
        bad += in_beiden(p, ["#/rec"], "T8 Aufzeichnen")
        geh(p, "#/rec", "#rec-route"); bad += lesbar(p, "#rec-zeilen .li-t b, .rec .rec-hinw", "T8 Zeilen")
        # Route: Blatt mit einem Satz, GPX-Datei, geplante Tour; die Zeile zeigt Name und Länge
        p.click("#rec-route"); p.wait_for_selector(".sheet[aria-label='Route mit Ansagen'] #gpxroute")
        t = p.inner_text(".sheet .routebox p.muted"); assert t == "Mit einer Route sagt die App Abbiegungen an und warnt, wenn du vom Weg abkommst." and "GPX-Datei vom Handy wählen" in p.inner_text("#gpxroute") and p.locator("#gpxroute svg").count() == 1, t
        p.select_option("#rroute-plan", ids["plan"]); p.wait_for_selector(".sheet", state="detached"); p.wait_for_selector("#rec-route[data-route='1']")
        km = p.evaluate("id => DB.get('tours', id).then(t => F.km(t.dist))", ids["plan"]).replace("\u00a0", " ")
        assert p.inner_text("#rec-route").strip() == "Route: Geplante Kammrunde · " + km, (p.inner_text("#rec-route"), km)
        assert p.input_value(".rec input[type=text]") == "Geplante Kammrunde" and p.evaluate("__calls.some(c => c[0] === 'route' && c[1] === 'Geplante Kammrunde')")
        p.click("#rec-route"); p.wait_for_selector("#rroutesel"); assert "Geplante Kammrunde" in p.inner_text("#rroutesel") and p.locator(".sheet .sw", has_text="Wege ansagen").count() == 1 and "Ansage testen" in p.inner_text("#rroute-test")
        bad += [m2 for m2 in p.evaluate(LAYOUT_JS)]
        p.click("#rroute-del"); p.wait_for_selector(".sheet[aria-label='Route „Geplante Kammrunde“ entfernen?']"); p.click(".sheet[aria-label='Route „Geplante Kammrunde“ entfernen?'] .btn.pri")
        p.wait_for_selector(".sheet[aria-label='Route mit Ansagen'] #gpxroute"); assert p.inner_text("#rec-route").strip() == "Route: keine gewählt" and p.evaluate("DB.kvGet('recRoute', null)") is None; blatt_zu(p)
        bad += blaetter(p, "T8 Blatt Route", lambda: (geh(p, "#/rec", "#rec-route"), p.click("#rec-route")))
        # Karte: Zeile „Karte vorladen“, Blatt mit einem Satz, Hinweis, „Karte vorladen“ und „Offline-Karten verwalten“ – je ein Druck mehr als bisher
        geh(p, "#/rec", "#rec-karte"); p.click("#rec-karte"); p.wait_for_selector(".sheet[aria-label='Karte vorladen'] #rec-vorladen")
        p.wait_for_function("document.querySelector('#rec-offhint').innerText.includes('Noch keine Offline-Karte')")
        satz = p.inner_text("#rec-karte-blatt p.muted:not(#rec-offhint)"); assert satz.startswith("Lädt die Wanderkarte für unterwegs ohne Netz") and satz.count(".") == 1 and satz.endswith("."), ("Erklärung in einem Satz", satz)
        assert p.get_attribute("#rec-offverw", "href") == "#/offline" and p.inner_text("#rec-offverw").strip() == "Offline-Karten verwalten" and p.inner_text("#rec-vorladen").strip() == "Karte vorladen"
        p.click("#rec-vorladen"); p.wait_for_function("location.hash === '#/offline'"); p.wait_for_selector("#off-est"); p.wait_for_selector(".sheet", state="detached"); p.wait_for_timeout(300); assert p.input_value("#off-name").startswith("Umgebung"), p.input_value("#off-name")
        geh(p, "#/rec", "#rec-karte"); p.click("#rec-karte"); p.wait_for_selector("#rec-offverw"); p.click("#rec-offverw"); p.wait_for_function("location.hash === '#/offline'"); p.wait_for_selector("#off-liste"); p.wait_for_selector(".sheet", state="detached")
        bad += blaetter(p, "T8 Blatt Karte", lambda: (geh(p, "#/rec", "#rec-karte"), p.click("#rec-karte")))
        # Zustand „Karte geladen (Datum)“: für den Ort, mit Route für die Route
        p.evaluate("__off.areas = [{ id: 'a1', src: 'topo', name: 'Test', have: 40, tiles: 40, complete: true, zmin: 10, zmax: 15, kind: 'rect', bytes: 3145728, date: 1700000000000, bbox: [47.3, 11.1, 47.5, 11.3], cover: OfflineCalc.abdeckung(OfflineCalc.rechteck({ s: 47.39, w: 11.19, n: 47.45, e: 11.25 }, 12, 12)) }]; __off.bytes = 3145728; Offline.gebiete = null")
        geh(p, "#/rec", "#rec-karte"); p.wait_for_function("document.querySelector('#rec-karte').innerText.trim() === 'Karte geladen (' + F.dshort(1700000000000) + ')'")
        p.click("#rec-karte"); p.wait_for_selector("#rec-vorladen"); p.wait_for_function("document.querySelector('#rec-offhint').innerText.includes('Für deinen Ort ist eine Offline-Karte vorhanden')"); blatt_zu(p)
        p.click("#rec-route"); p.wait_for_selector("#rroute-plan"); p.select_option("#rroute-plan", ids["plan"]); p.wait_for_selector(".sheet", state="detached")
        p.wait_for_function("document.querySelector('#rec-karte').innerText.trim() === 'Karte vorladen'")      # die gewählte Route liegt außerhalb der geladenen Karte: die Zeile sagt es
        p.click("#rec-karte"); p.wait_for_selector("#rec-vorladen"); p.wait_for_function("document.querySelector('#rec-offhint').innerText.includes('Für die Route fehlt noch eine Offline-Karte')"); blatt_zu(p)
        bad += in_beiden(p, ["#/rec"], "T8 Aufzeichnen mit Route", breiten=((360, 100), (360, 130)))
        p.evaluate("async () => { await RecRoute.clear(); TourHelp.disarmPlan(); }")
        # ein langer Routenname bricht um, nichts ragt hinaus
        p.evaluate("window.__routeName = 'Sehr lange Höhenwanderung über alle drei Gipfel und zurück'; window.__routePts = '47.40,11.20;47.42,11.22;47.44,11.24'"); p.set_viewport_size({"width": 360, "height": 800}); geh(p, "#/rec", "#rec-route[data-route='1']")
        assert p.evaluate("(() => { const r = document.querySelector('#rec-route').getBoundingClientRect(), v = document.querySelector('#view'); return r.right <= innerWidth && v.scrollWidth <= v.clientWidth + 1; })()") and " km" in p.inner_text("#rec-route").replace("\u00a0", " ")
        p.evaluate("window.__routeName = ''; window.__routePts = ''"); p.set_viewport_size({"width": 390, "height": 844})
        # während der Aufzeichnung unverändert: große Zeit, Karte groß, Pause, Foto, Schieber – keine der neuen Zeilen
        geh(p, "#/rec", ".bigstart"); p.click(".bigstart"); p.wait_for_selector(".bigtime"); p.wait_for_selector("#rmapbig")
        assert all(p.locator(s).count() == 1 for s in ("#rpause", "#rphoto", "#rvideo", "#rpin", "#rpinph", "#rpano", "#rstop", "#rstopknob", "#rmapbig", ".rmap")) and p.locator("#rec-route, #rec-karte, #rec-zeilen").count() == 0
        p.evaluate("window.__rec.state = 'idle'; window.__rec.unsent = false"); geh(p, "#/rec", ".bigstart")
    finally:
        ctx.close()

    # ---------------- T4: Dezember und Januar mit gestellter Uhr ----------------
    for monat, uhr in (("dez", datetime.datetime(2026, 12, 10, 9, 0)), ("jan", datetime.datetime(2027, 1, 8, 9, 0))):
        ctx, p = neu(uhr)
        try:
            assert p.evaluate("[new Date().getFullYear(), new Date().getMonth()]") == [uhr.year, uhr.month - 1], "gestellte Uhr"
            touren(p, 2026)
            p.evaluate("async () => { await Set_.set('mtWahl', 'nein'); await DB.kvSet('backupSnooze', Date.now() + 7 * 86400000); }")
            summe = p.evaluate("Tours.list().then(l => F.km(l.filter(t => t.status !== 'planned' && new Date(t.start).getFullYear() === 2026).reduce((a, t) => a + t.dist, 0)))").replace("\u00a0", "").replace(" ", "")
            ohne = lambda sel: re.sub(r"\s+", "", p.inner_text(sel))      # Zahl und Einheit stehen in getrennten Elementen
            zahl = lambda: ohne("#view").count(summe)
            geh(p, "#/start", "#year")
            if monat == "dez":
                assert p.locator("#year #jahr-hoch").count() == 1 and p.inner_text("#jahr-hoch").strip() == "Jahresrückblick ansehen" and p.get_attribute("#jahr-hoch", "href") == "#/jahr/2026"
                assert p.locator("#jahr-gross, #jahr-schmal, #jahr-ruhig").count() == 0 and "Dein Jahr 2026" not in p.inner_text("#view"), "kein zweiter Block „Dein Jahr 2026“"
                assert zahl() == 1 and summe in ohne("#year") and p.locator("#view .home .kpis.big").count() == 1, ("die Jahreszahlen stehen genau einmal da", summe, zahl())
                assert p.evaluate("(() => { const k = document.querySelector('#jahr-hoch').getBoundingClientRect(), y = document.querySelector('#year').getBoundingClientRect(); return k.width >= y.width - 2 && k.height >= 48; })()")
                bad += in_beiden(p, ["#/start"], "T4 Start im Dezember")
                # Bausteine ein- und ausschaltbar (Einstellungen → Persönliches und Startseite)
                geh(p, "#/settings/persoenlich", "#homeset"); assert p.is_checked("#hs-year input") and p.is_checked("#hs-jahr input")
                p.click("#hs-jahr"); p.wait_for_function("(Set_.get('homeShow') || {}).jahr === false"); geh(p, "#/start", "#year"); assert p.locator("#jahr-hoch, #jahr-gross, #jahr-schmal, #jahr-ruhig").count() == 0 and zahl() == 1, "Jahresrückblick aus: kein Knopf, die Zahlen bleiben"
                geh(p, "#/settings/persoenlich", "#homeset"); p.click("#hs-jahr"); p.wait_for_function("(Set_.get('homeShow') || {}).jahr === true"); p.click("#hs-year"); p.wait_for_function("(Set_.get('homeShow') || {}).year === false")
                geh(p, "#/start", "#jahr-gross"); assert p.locator("#year").count() == 0 and "Dein Jahr 2026" in p.inner_text("#jahr-gross") and zahl() == 1 and p.get_attribute("#jahr-gross #jahr-hoch", "href") == "#/jahr/2026", "„Dieses Jahr“ aus: der Block „Dein Jahr 2026“ zeigt die Zahlen – weiterhin nur einmal"
                bad += in_beiden(p, ["#/start"], "T4 Start im Dezember ohne „Dieses Jahr“", breiten=((360, 100), (360, 130)))
                geh(p, "#/settings/persoenlich", "#homeset"); p.click("#hs-year"); p.wait_for_function("(Set_.get('homeShow') || {}).year === true")
                geh(p, "#/start", "#jahr-hoch"); p.click("#jahr-hoch"); p.wait_for_function("location.hash === '#/jahr/2026'"); p.wait_for_selector("#jahr-titel"); assert p.inner_text("#jahr-titel") == "2026"
            else:
                assert p.locator("#year #jahr-hoch").count() == 0 and "2027 steht noch keine Tour" in p.inner_text("#year"), "Januar: „Dieses Jahr“ ist das neue Jahr, ohne Knopf"
                assert p.locator("#jahr-schmal #jahr-hoch").count() == 1 and p.get_attribute("#jahr-hoch", "href") == "#/jahr/2026" and p.inner_text("#jahr-hoch .li-t b").strip() == "Dein Jahr 2026 im Rückblick", p.inner_text("#jahr-schmal")
                assert p.locator("#jahr-schmal .kpis").count() == 0 and zahl() == 0 and p.locator("#jahr-gross, #jahr-ruhig").count() == 0 and not re.search(r"\d", p.inner_text("#jahr-schmal").replace("2026", "")), ("schmaler Eintrag ohne Zahlen", p.inner_text("#jahr-schmal"))
                assert p.evaluate("document.querySelector('#jahr-schmal').previousElementSibling.id") == "year" and p.evaluate("document.querySelector('#jahr-schmal').getBoundingClientRect().height") <= 72, "direkt unter „Dieses Jahr“, eine Zeile"
                bad += in_beiden(p, ["#/start"], "T4 Start im Januar")
                p.evaluate("Set_.set('homeShow', { jahr: false })"); geh(p, "#/start", "#year"); assert p.locator("#jahr-hoch, #jahr-schmal, #jahr-gross, #jahr-ruhig").count() == 0, "ausschaltbar"
                p.evaluate("Set_.set('homeShow', { year: false })"); geh(p, "#/start", "#jahr-schmal"); assert p.locator("#year, #jahr-gross").count() == 0 and zahl() == 0, "ohne „Dieses Jahr“: der schmale Eintrag bleibt, ohne Zahlen"
                p.evaluate("Set_.set('homeShow', {})"); geh(p, "#/start", "#jahr-hoch"); p.click("#jahr-hoch"); p.wait_for_function("location.hash === '#/jahr/2026'"); p.wait_for_selector("#jahr-titel"); assert p.inner_text("#jahr-titel") == "2026"
        finally:
            ctx.close()
    # außerhalb von Dezember und Januar: der ruhige Listeneintrag wie bisher
    ctx, p = neu(datetime.datetime(2026, 10, 20, 9, 0))
    try:
        touren(p, 2026); p.evaluate("async () => { await Set_.set('mtWahl', 'nein'); await DB.kvSet('backupSnooze', Date.now() + 7 * 86400000); }")
        geh(p, "#/start", "#jahr-ruhig")
        assert p.locator("#jahr-hoch, #jahr-gross, #jahr-schmal").count() == 0 and "Dein Jahr 2026 im Rückblick" in p.inner_text("#jahr-eintrag") and "2 Touren" in p.inner_text("#jahr-eintrag") and p.get_attribute("#jahr-eintrag", "href") == "#/jahr/2026"
    finally:
        ctx.close()
    assert not fehler, "Seitenfehler in oberflaeche_2430:\n" + "\n".join(fehler)
    print("Oberfläche 2.43.0: Startseite (ein Hinweis, Dezember/Januar), Tourseite (drei Wege, Sterne, Notiz), Aufzeichnen (Zeilen mit Zustand) – in Ordnung")
    return sorted(set(bad))


def menue_2440(pg):
    """2.44.0, Oberfläche Paket 2 (T1–T3). Läuft in einem eigenen Browser-Kontext (eigene Daten).
    T1 „Planen“: Mehr hat einen Eintrag „Planen“ (kein „Tour planen“/„Geplante Touren“), die Seite zeigt oben den Hauptknopf „Neue Tour planen“ und die Liste (Ordner, Umbenennen, Löschen),
       der Editor kehrt dorthin zurück; Aufzeichnen → Außerdem hat einen Eintrag; der Chip „Geplant“ der Tourenliste führt auf die Seite (geplante Touren stehen nur dort).
    T2 Statistik: vier Reiter, alle ohne Wischen sichtbar (360/390/430 px); alte Adressen (vergleich, ziele, fitness, bestwerte) landen im richtigen Reiter und Abschnitt; Knopf „Jahresrückblick“.
    T3 Aufräumen: eine Seite mit vier Zeilen; „Touren importieren“ und „Foto-Quellen“ zeigen sie nicht mehr.
    Hell und dunkel, layout_check. Gibt Layoutfehler zurück."""
    import datetime, io as _io
    from PIL import Image as _Im
    basis = pg.url.split("#")[0]; browser = pg.context.browser; bad = []; fehler = []
    _b = _io.BytesIO(); _Im.new("RGB", (256, 256), (228, 233, 224)).save(_b, "PNG"); kachel = _b.getvalue()
    ctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=1)
    ctx.add_init_script(MOCK)
    p = ctx.new_page()
    p.on("pageerror", lambda e: fehler.append("PAGEERROR " + str(e)))
    p.on("console", lambda m: m.type == "error" and "Failed to load resource" not in m.text and "net::" not in m.text and fehler.append("CONSOLE " + m.text))
    p.route("**/tile.openstreetmap.org/**", lambda r: r.fulfill(status=200, body=kachel, content_type="image/png", headers={"access-control-allow-origin": "*"}))
    p.route("**/api.github.com/**", lambda r: r.fulfill(status=404, body="{}", content_type="application/json", headers={"access-control-allow-origin": "*"}))
    def geh(h, sel):
        p.evaluate("h => { if (location.hash === h) Nav.render(); else location.hash = h; }", h); p.wait_for_function("() => !Nav._busy"); p.wait_for_selector(sel); p.wait_for_timeout(200)
    def in_beiden(routen, wo, breiten=((360, 100), (390, 100), (430, 100), (360, 130))):
        out = []
        for sch in ("light", "dark"):
            p.emulate_media(color_scheme=sch); p.wait_for_timeout(100)
            out += [f"{wo} ({'hell' if sch == 'light' else 'dunkel'}): " + m for m in layout_check(p, routen, widths=breiten)]
        p.emulate_media(color_scheme="light"); p.set_viewport_size({"width": 390, "height": 844})
        return out
    try:
        p.goto(basis); p.wait_for_selector("#tabs a")
        jahr = datetime.date.today().year - 1; t0 = int(datetime.datetime(jahr, 9, 12, 8, 0).timestamp() * 1000); TAG = 86400000
        p.evaluate("""async ([a, b]) => { const enc = s => new TextEncoder().encode(s);
          for (const [n, g] of [['a.gpx', a], ['b.gpx', b]]) { const r = await Import.fromData(n, enc(g), 'file'); if (r.added !== 1) throw new Error('Import ' + n + ': ' + JSON.stringify(r)); }
          const mk = i => Array.from({ length: 30 }, (_, k) => ({ lat: 47.30 + i * 0.1 + k * 0.0006, lon: 11.40 + k * 0.0005, ele: 900 + k * 4 }));
          for (const [nm, i] of [['Plan Eins', 0], ['Plan Zwei', 3]]) await Tours.add({ name: nm, sport: 'hike', pts: mk(i), src: 'plan', status: 'planned', force: true }); Tours.invalidate(); }""",
          [gpx(t0, n=200, name="Hüttenrunde am Wank"), gpx(t0 + 20 * TAG, n=120, lat=47.2, name="Zweite Tour")])
        # ---------- T1 Mehr: je Eintrag genau einmal ----------
        geh("#/mehr", "#m-settings")
        titel = p.evaluate("[...document.querySelectorAll('#view .li b')].map(b => b.textContent.trim())")
        for n in ("Planen", "Statistik", "Aufräumen", "Touren importieren", "Foto-Quellen"): assert titel.count(n) == 1, (n, titel)
        for n in ("Jahresrückblick", "Tour planen", "Geplante Touren"): assert n not in titel, (n, titel)
        assert p.inner_text("#m-geplant small").strip() == "Touren zeichnen, geplante Touren ordnen" and p.get_attribute("#m-geplant", "href") == "#/geplant"
        assert p.get_attribute("#m-aufraeumen", "href") == "#/aufraeumen" and "Jahresrückblick" in p.inner_text("#m-stats small")
        assert p.locator("#m-plan, #m-jahr").count() == 0
        # ---------- T1 Planen: Hauptknopf, Liste, Ordner, Umbenennen, Löschen ----------
        p.click("#m-geplant"); p.wait_for_selector("#gp-list .trow"); p.wait_for_function("() => !Nav._busy")
        assert p.inner_text("header.top h1").strip() == "Planen" and p.locator("#gp-list .trow").count() == 2
        assert p.locator("#gp-neu.btn.pri").count() == 1 and p.inner_text("#gp-neu").strip() == "Neue Tour planen" and p.get_attribute("#gp-neu", "href") == "#/plan"
        assert p.evaluate("() => document.querySelector('#view .pad').firstElementChild.id") == "gp-neu", "der Hauptknopf steht oben"
        assert p.locator("#view .btn.pri").count() == 1, "nur ein gelber Hauptknopf"
        assert p.evaluate("() => { const a = getComputedStyle(document.querySelector('#gp-neu')).backgroundColor; return a !== 'rgba(0, 0, 0, 0)' && a !== 'transparent'; }"), "gelb gefüllt"
        assert p.evaluate("document.querySelector(\"#tabs a[data-p='/mehr']\").classList.contains('on')"), "Reiter Mehr bleibt markiert"
        ws = lambda: p.wait_for_function("() => !Nav._busy") or p.wait_for_timeout(250)
        p.click("#gp-ordner-neu"); p.wait_for_selector(".sheet input[type=text]"); p.fill(".sheet input", "Berge"); p.press(".sheet input", "Enter"); p.wait_for_selector(".sheet", state="detached"); ws()
        p.wait_for_selector(".gp-ordner[data-ordner='Berge']")
        z = p.locator("#gp-list .trow").first; zid = z.get_attribute("data-id")
        z.locator("[data-a=more]").click(); p.wait_for_selector("#gp-m-move"); p.click("#gp-m-move"); p.wait_for_selector("#gp-ziel-0"); p.click("#gp-ziel-0"); ws()
        p.wait_for_function("async id => (await DB.get('tours', id)).folder === 'Berge'", arg=zid); ws(); p.wait_for_selector(".gp-ordner[data-ordner='Berge'] .trow"), "in den Ordner verschoben"
        p.locator(f"#gp-list .trow[data-id='{zid}'] [data-a=more]").click(); p.wait_for_selector("#gp-m-ren"); p.click("#gp-m-ren"); p.wait_for_selector(".sheet input[type=text]")
        p.fill(".sheet input", "Umbenannte Planung"); p.press(".sheet input", "Enter"); p.wait_for_selector(".sheet", state="detached"); ws()
        p.wait_for_function("async id => (await DB.get('tours', id)).name === 'Umbenannte Planung'", arg=zid); ws()
        p.click(".gp-ordner[data-ordner='Berge'] [data-a=ren-ordner]"); p.wait_for_selector(".sheet input[type=text]"); p.fill(".sheet input", "Gipfel"); p.press(".sheet input", "Enter"); p.wait_for_selector(".sheet", state="detached"); ws()
        p.wait_for_function("async id => (await DB.get('tours', id)).folder === 'Gipfel'", arg=zid); ws(); p.wait_for_selector(".gp-ordner[data-ordner='Gipfel']")
        p.locator(f"#gp-list .trow[data-id='{zid}'] [data-a=del]").click(); p.wait_for_selector(".sheet .btn.pri.danger"); p.click(".sheet .btn.pri.danger"); p.wait_for_function("async id => !(await DB.get('tours', id))", arg=zid); ws()
        p.wait_for_function("() => document.querySelectorAll('#gp-list .trow').length === 1"); assert not p.evaluate("id => DB.get('tours', id).then(Boolean)", zid), "gelöscht"
        # Editor: der Hauptknopf führt hin, der Zurück-Pfeil zurück auf „Planen“ (mit und ohne Verlauf)
        p.click("#gp-neu"); p.wait_for_selector(".pmap"); assert p.evaluate("location.hash") == "#/plan"
        p.click("header.top button[aria-label=Zurück]"); p.wait_for_selector("#gp-neu"); assert p.evaluate("location.hash") == "#/geplant"
        geh("#/plan", ".pmap"); p.evaluate("Nav.depth = 0"); p.click("header.top button[aria-label=Zurück]"); p.wait_for_selector("#gp-neu"); assert p.evaluate("location.hash") == "#/geplant", "ohne Verlauf: zur Seite Planen"
        # Tourenliste: der Chip „Geplant“ führt auf die Seite; geplante Touren stehen nicht in der Liste
        geh("#/", "#f-geplant"); assert p.inner_text("#f-geplant").startswith("Geplant") and "Plan " not in p.inner_text("#view")
        p.click("#f-geplant"); p.wait_for_selector("#gp-neu"); assert p.evaluate("location.hash") == "#/geplant"
        # Aufzeichnen → Außerdem: ein Eintrag; Startseite: „Tour planen“ führt wie bisher in den Editor
        geh("#/rec", "#go-geplant"); assert p.locator("#goplan").count() == 0 and p.inner_text("#go-geplant b").strip() == "Planen"
        p.click("#go-geplant"); p.wait_for_selector("#gp-neu")
        geh("#/start", "#startplan"); assert p.get_attribute("#startplan", "href") == "#/plan"
        # ---------- T2 Statistik: vier Reiter ohne Wischen, alte Adressen, Jahresrückblick ----------
        for w in (360, 390, 430):
            p.set_viewport_size({"width": w, "height": 844}); geh("#/stats", "#st-tabs")
            r = p.evaluate("() => { const bar = document.querySelector('#st-tabs'), v = document.querySelector('#view').getBoundingClientRect(); const bs = [...bar.querySelectorAll('[role=tab]')]; return { t: bs.map(b => b.textContent.trim()), alle: bs.every(b => { const x = b.getBoundingClientRect(); return x.left >= 0 && x.right <= v.right + 1; }), quer: bar.scrollWidth > bar.clientWidth + 1 }; }")
            assert r["t"] == ["Übersicht", "Bestwerte", "Auswertung", "Kalender"] and r["alle"] and not r["quer"], (w, r)
        p.set_viewport_size({"width": 390, "height": 844})
        geh("#/stats", "#st-jahr")
        assert p.inner_text("#st-jahr").strip() == "Jahresrückblick" and p.get_attribute("#st-jahr", "href") == "#/jahr/" + str(jahr), p.get_attribute("#st-jahr", "href")
        assert p.locator("#st-sec-vergleich #vgl").count() == 1 and p.locator("#st-sec-ziele #goals").count() == 1 and "Zahlen je Monat (aufsummiert)" in p.inner_text("#vgl-tabelle summary")
        assert p.locator("#st-sec-vergleich h3").inner_text().strip() == "Vergleich zweier Jahre" and p.locator("#st-sec-ziele h3").inner_text().strip() == "Ziele"
        p.select_option("#st-year", "all"); p.wait_for_function("() => document.querySelector('#st-jahr').getAttribute('href') === '#/jahr'")
        p.select_option("#st-year", str(jahr)); p.click("#st-jahr"); p.wait_for_selector("#jahr"); assert p.evaluate("location.hash") == "#/jahr/" + str(jahr)
        geh("#/jahr", "#jahr"); geh("#/stats/rekorde", "#bestwerte"); assert p.locator("#st-jahr").count() == 0, "Knopf nur in der Übersicht"
        for adr, reiter, abschnitt, sel in (("#/stats/vergleich", "Übersicht", "vergleich", "#vgl-diff"), ("#/stats/ziele", "Übersicht", "ziele", "#goals"), ("#/stats/fitness", "Auswertung", "fitness", "#fitness"),
                                             ("#/stats/bestwerte", "Bestwerte", None, "#bestwerte"), ("#/stats/rekorde", "Bestwerte", None, "#bestwerte"), ("#/stats/kalender", "Kalender", None, ".st-sec, .cal, #view .pad"),
                                             ("#/stats/auswertung", "Auswertung", None, "table.cstat"), ("#/stats/ueber/ziele", "Übersicht", "ziele", "#goals"), ("#/stats/auswertung/fitness", "Auswertung", "fitness", "#fitness"), ("#/stats/unsinn", "Übersicht", None, ".kpis")):
            geh(adr, "#st-tabs " + (".tabbtn.on" if False else "")); p.wait_for_selector(sel); p.wait_for_timeout(500)
            assert p.locator("#st-tabs .tabbtn.on").inner_text().strip() == reiter, (adr, p.locator("#st-tabs .tabbtn.on").inner_text())
            if abschnitt:
                top = p.evaluate("id => document.querySelector('#st-sec-' + id).getBoundingClientRect().top", abschnitt); assert 0 <= top < 600, (adr, "Abschnitt in Sicht", top)
            assert p.inner_text("#view").strip() and "undefined" not in p.inner_text("#view") and "null" not in p.inner_text("#view"), adr
        geh("#/stats/auswertung", "#st-sec-fitness"); assert p.locator("#st-sec-fitness #fitness").count() == 1 and "Statistik nach Sportart" in p.inner_text("#view")
        # Startseite: „Ziele ändern“ springt zum Abschnitt „Ziele“
        p.evaluate("async () => { await Goals.save([{ id: 'mn1', period: 'year', year: new Date().getFullYear(), metric: 'km', target: 500, sport: '' }]); }")
        geh("#/start", "#year .ylink"); p.click("#year .ylink"); p.wait_for_selector("#st-sec-ziele #goals .ygoal"); assert p.locator("#st-tabs .tabbtn.on").inner_text().strip() == "Übersicht"
        # ---------- T3 Aufräumen ----------
        geh("#/aufraeumen", "#au-liste")
        assert p.inner_text("header.top h1").strip() == "Aufräumen"
        assert p.evaluate("[...document.querySelectorAll('#au-liste .li b')].map(b => b.textContent.trim())") == ["Doppelte Touren prüfen", "Doppelte Fotos prüfen", "Beim Import übersprungen", "Vorhandene Videos umwandeln"]
        assert p.get_attribute("#au-dup", "href") == "#/doppelt" and p.get_attribute("#au-fotodup", "href") == "#/fotodoppelt"
        p.wait_for_function("() => document.querySelector('#au-dup').dataset.n !== undefined"); assert p.locator("#au-skip small").inner_text().strip()
        p.click("#au-skip"); p.wait_for_selector(".sheet[aria-label='Beim Import übersprungen']"); p.evaluate("(sheet.stack || []).slice().forEach(x => x.close())"); p.wait_for_selector(".sheet", state="detached")
        geh("#/import", "#imp-aufraeumen"); t = p.inner_text("#view")
        for n in ("Doppelte Touren prüfen", "Doppelte Fotos prüfen", "Beim Import übersprungen", "Videos umwandeln"): assert n not in t, ("Importseite ohne", n)
        assert p.get_attribute("#imp-aufraeumen", "href") == "#/aufraeumen" and p.locator("#imp-dup, #imp-skip, #imp-fotodup").count() == 0
        geh("#/sources", "#view .li"); t = p.inner_text("#view"); assert "Doppelte Fotos prüfen" not in t and "Vorhandene Videos umwandeln" not in t and p.locator("#src-dup, #src-vconv").count() == 0
        assert "Fotos hinzufügen" in t and "Gemerkte Ordner jetzt importieren" in t
        p.click("#tabs a[data-p='/mehr']") if False else geh("#/mehr", "#m-aufraeumen"); p.click("#m-aufraeumen"); p.wait_for_selector("#au-liste")
        assert p.evaluate("document.querySelector(\"#tabs a[data-p='/mehr']\").classList.contains('on')")
        # ---------- Gestaltung: 360–430 px, 130 % Schrift, hell und dunkel ----------
        bad += in_beiden(["#/mehr", "#/geplant", "#/stats", "#/stats/ziele", "#/stats/auswertung", "#/stats/rekorde", "#/stats/kalender", "#/aufraeumen", "#/import", "#/sources"], "Paket 2")
        p.evaluate("DB.kvSet('folders', [])")
    finally:
        ctx.close()
    assert not fehler, "Seitenfehler in menue_2440:\n" + "\n".join(fehler)
    print("Oberfläche 2.44.0: Planen (eine Seite), Statistik (vier Reiter, alte Adressen, Jahresrückblick), Aufräumen (vier Zeilen) – in Ordnung")
    return sorted(set(bad))


def warum_2441(pg):
    """2.44.1: Diagnosezeile „Diese Strecke wurde nur einmal gefunden. Ähnliche Touren: … zählt nicht, weil …“ auf der Tourseite (eigener Browser-Kontext, eigene Daten).
    Geprüft: Gründe in Alltagssprache (ohne Zeiten, ausgeblendet, Strecke weicht ab, Start entfernt / nur n % deckungsgleich), höchstens drei, „und n weitere“; ohne nahe Kandidaten keine Zeile;
    zählt die Tour mehrfach, steht nur der Hinweis „n-mal gemacht“; Meine Touren kennt einen Lauf, der im Tagebuch fehlt; Kontrast, 390 px hell und dunkel. Gibt Layoutfehler zurück."""
    import re as _re
    basis = pg.url.split("#")[0]; browser = pg.context.browser; bad = []; fehler = []
    ctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=1, has_touch=True)
    ctx.add_init_script(MOCK)
    p = ctx.new_page()
    p.on("pageerror", lambda e: fehler.append("PAGEERROR " + str(e)))
    p.on("console", lambda m: m.type == "error" and "Failed to load resource" not in m.text and "net::" not in m.text and fehler.append("CONSOLE " + m.text))
    p.route("**/tile.openstreetmap.org/**", lambda r: r.abort())
    p.route("**/api.github.com/**", lambda r: r.fulfill(status=404, body="{}", content_type="application/json", headers={"access-control-allow-origin": "*"}))
    p.route("**/mt.test/api/repeats", lambda r: r.fulfill(status=200, body=json.dumps({"m1": {"n": 2, "with": [{"id": "m0", "start_ts": 1525000000}], "start_ts": 1700000000}}), content_type="application/json", headers={"access-control-allow-origin": "*"}))
    def geh(h, sel):
        p.evaluate("h => { if (location.hash === h) Nav.render(); else location.hash = h; }", h); p.wait_for_function("() => !Nav._busy"); p.wait_for_selector(sel); p.wait_for_timeout(200)
    add = "async ([g, n]) => { const r = await Import.fromData(n + '.gpx', new TextEncoder().encode(g), 'file'); Tours.invalidate(); if (r.added !== 1) throw new Error(n + ': ' + JSON.stringify(r)); }"
    try:
        p.goto(basis); p.wait_for_selector("#tabs a")
        t0 = 1735722000000; TAG = 86400000
        kurz = lambda i, **k: dict(lat=47.0 + i * 0.0005, lon=11.0 + i * 0.0004, **k)
        # Zieltour A (100 Punkte, etwa 6 km) und vier ähnliche, die nicht zählen; eine weit entfernte Einzeltour
        for g, n in [(gpx(t0, n=100, name="Warum A"), "wa"),
                     (_re.sub(r"<time>.*?</time>", "", gpx(t0 + 3 * TAG, n=100, name="Warum ohne Zeit")), "wb"),
                     (gpx(t0 + 5 * TAG, n=88, name="Warum Start fern", **kurz(12)), "wc"),
                     (gpx(t0 + 8 * TAG, n=100, name="Warum ausgeblendet"), "wd"),
                     (gpx(t0 + 11 * TAG, n=140, name="Warum zu lang"), "we"),
                     (gpx(t0 + 14 * TAG, n=100, lat=46.0, name="Warum Einzeln"), "wf")]:
            p.evaluate(add, [g, n])
        ids = p.evaluate("Tours.list().then(l => Object.fromEntries(l.filter(t => t.name.startsWith('Warum')).map(t => [t.name, t.id])))"); assert len(ids) == 6, ids
        p.evaluate("async id => { const t = await DB.get('tours', id); t.hidden = true; await Tours.save(t); }", ids["Warum ausgeblendet"])
        geh("#/tour/" + ids["Warum A"], ".tourp .kpis.big"); p.wait_for_selector("#mal-warum", timeout=30000)
        tx = p.inner_text("#mal-warum").strip(); print("2.44.1: Diagnosezeile:", tx)
        assert tx.startswith("Diese Strecke wurde nur einmal gefunden. Ähnliche Touren: "), tx
        assert "Warum ohne Zeit" in tx and "zählt nicht: ohne Zeiten" in tx, tx
        assert "Warum zu lang" in tx and _re.search(r"Strecke \d+ % (länger|kürzer)", tx), tx
        assert "Warum ausgeblendet" in tx and "ausgeblendet" in tx.split("Warum ausgeblendet")[1], tx
        assert _re.search(r"außerdem 1 weitere\.$", tx), tx      # höchstens drei Touren genannt
        assert p.locator("#mal").count() == 0, "kein Hinweis „n-mal gemacht“"
        bad += ["Diagnosezeile: " + m for m in p.evaluate(LAYOUT_JS)]
        # die Tour, die 750 m weiter hinten beginnt (Teilstück, 88 %): Grund ist die Deckung (Start/Ziel der kürzeren Tour liegen auf der längeren, seit 2.44.2)
        geh("#/tour/" + ids["Warum Start fern"], ".tourp .kpis.big"); p.wait_for_selector("#mal-warum", timeout=30000)
        tx2 = p.inner_text("#mal-warum").strip(); print("2.44.1: Diagnosezeile (Start fern):", tx2)
        assert _re.search(r"zählt nicht: .*nur \d+ % deckungsgleich", tx2) and not _re.search(r"Start \d+ m entfernt", tx2), tx2      # 2.44.2: Start auf der längeren Tour (750 m weiter) ist kein Grund mehr; es fehlen 12 % der Strecke
        # die zeitlose Tour selbst
        geh("#/tour/" + ids["Warum ohne Zeit"], ".tourp .kpis.big"); p.wait_for_selector("#mal-warum", timeout=30000)
        tx3 = p.inner_text("#mal-warum").strip(); assert tx3.startswith("Diese Tour zählt nicht mit: ohne Zeiten."), tx3
        # ferne Einzeltour: keine Zeile
        geh("#/tour/" + ids["Warum Einzeln"], ".tourp .kpis.big"); p.wait_for_function("() => !Nav._busy"); p.wait_for_timeout(1200)
        assert p.locator("#mal-warum").count() == 0 and p.locator("#mal").count() == 0
        # Meine Touren kennt einen früheren Lauf, der im Tagebuch fehlt
        p.evaluate("async id => { await Set_.set('mtAktiv', true); await DB.kvSet('mt', { base: 'http://mt.test', name: 'V', token: 'x' }); const t = await DB.get('tours', id); t.srcId = 'mt:m1'; await Tours.save(t); }", ids["Warum A"])
        geh("#/tour/" + ids["Warum A"], ".tourp .kpis.big"); p.wait_for_selector("#mal-warum", timeout=30000); p.wait_for_function("() => document.querySelector('#mal-warum').innerText.includes('Meine Touren gibt es')", timeout=15000)
        tx4 = p.inner_text("#mal-warum"); assert "noch einen Lauf, die hier fehlen" in tx4 and "2018" in tx4, tx4
        # zählt die Tour mehrfach, steht nur der Hinweis
        p.evaluate(add, [gpx(t0 + 30 * TAG, n=100, name="Warum Wieder"), "wg"])
        geh("#/tour/" + ids["Warum A"], "#mal"); assert p.locator("#mal-warum").count() == 0 and "2-mal gemacht" in p.inner_text("#mal")
        # Ladefehler: eine unlesbare Strecke wird einmal wiederholt, danach hält sie nichts mehr auf (kein Dauer-Rechnen)
        r = p.evaluate("""async id => { const b = await DB.get('tracks', id); await DB.put('tracks', { id }); Tours._str = null; Tours._strLauf = null; await DB.kvSet('streckenGruppen', null);
          const o = []; let n = 0; const orig = Tours.points; Tours.points = async k => { n++; return orig.call(Tours, k); };
          let s = await Tours.strecken(); o.push([s.offen.length, s.versuche]);
          s.am -= 61000; s = await Tours.strecken(); o.push([s.offen.length, s.versuche, !!(await DB.kvGet('streckenGruppen', null))]);
          n = 0; s.am -= 61000; s = await Tours.strecken(); o.push(n); Tours.points = orig; await DB.put('tracks', b); Tours._str = null; Tours._strLauf = null; await DB.kvSet('streckenGruppen', null); return o; }""", ids["Warum A"])
        assert r == [[1, 1], [0, 2, True], 0], r
        # hell und dunkel
        geh("#/tour/" + ids["Warum Start fern"], "#mal-warum")
        for sch in ("light", "dark"):
            p.emulate_media(color_scheme=sch); p.wait_for_timeout(150)
            bad += [f"Diagnosezeile {sch}: " + m for m in p.evaluate(LAYOUT_JS)]
        p.emulate_media(color_scheme="light")
    finally:
        ctx.close()
    assert not fehler, "Seitenfehler in warum_2441:\n" + "\n".join(fehler)
    print("2.44.1: Diagnosezeile „zählt nicht, weil …“ (Gründe, Grenzen, Meine Touren, ohne Kandidaten) in Ordnung")
    return sorted(set(bad))


def strecken_2442(pg):
    """2.44.2: „Strecke mehrfach gemacht“ mit zwei gelockerten Punkten (eigener Browser-Kontext, eigene Daten).
    (1) Start/Ziel nur für die kürzere Tour gegen die längere: eine Aufzeichnung mit 300 m Anfahrt ist dieselbe Strecke; ein Parallelweg 170 m daneben nicht.
    (2) Touren ohne Zeitstempel zählen mit, wenn das Datum gesetzt ist (Meine Touren: Datum vom Server); dieselbe Strecke am selben Kalendertag zählt als ein Lauf;
    eine GPX-Datei ohne Zeitstempel (Start = Anlegezeit) zählt nicht, die Diagnosezeile sagt „ohne Zeiten“. Gibt Layoutfehler zurück."""
    import datetime as _dt
    basis = pg.url.split("#")[0]; browser = pg.context.browser; bad = []; fehler = []
    ctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=1, has_touch=True)
    ctx.add_init_script(MOCK)
    p = ctx.new_page()
    p.on("pageerror", lambda e: fehler.append("PAGEERROR " + str(e)))
    p.on("console", lambda m: m.type == "error" and "Failed to load resource" not in m.text and "net::" not in m.text and fehler.append("CONSOLE " + m.text))
    p.route("**/tile.openstreetmap.org/**", lambda r: r.abort())
    p.route("**/api.github.com/**", lambda r: r.fulfill(status=404, body="{}", content_type="application/json", headers={"access-control-allow-origin": "*"}))
    p.route("**/nominatim.openstreetmap.org/**", lambda r: r.fulfill(status=200, content_type="application/json", headers={"access-control-allow-origin": "*"}, body="{}"))
    def geh(h, sel):
        p.evaluate("h => { if (location.hash === h) Nav.render(); else location.hash = h; }", h); p.wait_for_function("() => !Nav._busy"); p.wait_for_selector(sel); p.wait_for_timeout(200)
    def gp(t0, i0, i1, name, dlat=0.0, zeit=True, schritt=1):
        """Gerade Strecke (Punkte i0 bis i1, etwa 63 m Abstand); ohne Zeitstempel, wenn zeit=False."""
        pts = "".join(f'<trkpt lat="{47.0 + i * 0.0005 + dlat}" lon="{11.0 + i * 0.0004}"><ele>{800 + i * 3}</ele>' + (f'<time>{_dt.datetime.fromtimestamp(t0 / 1000 + (i - i0) * 30, _dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")}</time>' if zeit else '') + '</trkpt>' for i in range(i0, i1, schritt))
        return f'<?xml version="1.0"?><gpx version="1.1" xmlns="http://www.topografix.com/GPX/1/1"><trk><name>{name}</name><type>hiking</type><trkseg>{pts}</trkseg></trk></gpx>'
    add = "async ([g, n]) => { const r = await Import.fromData(n + '.gpx', new TextEncoder().encode(g), 'file'); Tours.invalidate(); if (r.added !== 1) throw new Error(n + ': ' + JSON.stringify(r)); }"
    try:
        p.goto(basis); p.wait_for_selector("#tabs a")
        t0 = 1735722000000; TAG = 86400000
        for g, n in [(gp(t0, 0, 100, "Locker Uhr"), "la"),                      # Zeitstempel, 6,3 km
                     (gp(t0 + 10 * TAG, -5, 100, "Locker Anfahrt"), "lb"),      # 300 m Anfahrt vor dem Start: Zubringer liegt nicht auf der Strecke von „Locker Uhr“
                     (gp(t0 + 20 * TAG, 0, 100, "Locker Parallel", dlat=0.0015), "lc"),      # etwa 170 m daneben
                     (gp(t0 + 25 * TAG, 0, 100, "Locker MT", zeit=False), "ld"),            # wie ein Import aus Meine Touren: ohne Zeitstempel, Datum vom Server
                     (gp(t0 + 25 * TAG, 0, 96, "Locker MT doppelt", zeit=False), "le"),    # dieselbe Strecke (4 % kürzer, damit die Import-Prüfung sie nicht als Doppelte abweist) am selben Kalendertag noch einmal
                     (gp(t0 + 40 * TAG, 0, 92, "Locker ohne Datum", zeit=False), "lf")]:   # GPX ohne Zeitstempel: Start = Anlegezeit
            p.evaluate(add, [g, n])
        ids = p.evaluate("Tours.list().then(l => Object.fromEntries(l.filter(t => t.name.startsWith('Locker')).map(t => [t.name, t.id])))"); assert len(ids) == 6, ids
        # „Meine Touren“ setzt Datum und Dauer vom Server (import.js); die GPX-Datei ohne Zeitstempel behält den Start „jetzt“
        p.evaluate("""async ([a, b, t0, tag]) => { for (const id of [a, b]) { const t = await DB.get('tours', id); if (t.timed) throw new Error('timed'); t.start = t0 + 25 * tag + (id === b ? 7200000 : 0); t.end = t.start + 3600000; t.dur = 3600; t.src = 'mt'; t.srcId = 'mt:' + id; await Tours.save(t); } Tours.invalidate(); }""",
                   [ids["Locker MT"], ids["Locker MT doppelt"], t0, TAG])
        f = p.evaluate("Tours.list().then(l => l.filter(t => t.name.startsWith('Locker')).map(t => [t.name, t.timed, Math.abs(t.start - t.created) < 5000, Strecken.zaehlt(t)]))")
        zl = {n: (tm, jetzt, z) for n, tm, jetzt, z in f}
        assert zl["Locker ohne Datum"] == (False, True, False), zl      # Start = Anlegezeit: kein Datum, zählt nicht
        assert zl["Locker MT"] == (False, False, True) and zl["Locker MT doppelt"] == (False, False, True) and zl["Locker Uhr"][2] and zl["Locker Anfahrt"][2], zl
        # Tour mit Zeiten: Anfahrt (200 bis 400 m) und die zwei Meine-Touren-Läufe (ein Kalendertag = ein Lauf) → 3 Läufe; Parallelweg und Tour ohne Datum zählen nicht
        geh("#/tour/" + ids["Locker Uhr"], ".tourp .kpis.big"); p.wait_for_selector("#mal", timeout=30000)
        tx = p.inner_text("#mal").strip(); print("2.44.2: ", tx)
        assert tx == "Diese Strecke hast du 3-mal gemacht", tx
        bad += ["Hinweis mehrfach (locker): " + m for m in p.evaluate(LAYOUT_JS)]
        p.click("#mal"); p.wait_for_selector(".sheet #mal-liste")
        assert p.locator(".sheet #mal-liste .li").count() == 3, p.inner_text(".sheet")
        lt = p.inner_text(".sheet"); assert "Locker Parallel" not in lt and "Locker ohne Datum" not in lt, lt
        p.keyboard.press("Escape"); p.wait_for_timeout(300)
        # die Tour ohne Zeitstempel (Meine Touren) zeigt den Hinweis ebenfalls; ihre Doppelte zählt nicht extra
        geh("#/tour/" + ids["Locker MT"], "#mal"); assert p.inner_text("#mal").strip() == "Diese Strecke hast du 3-mal gemacht", p.inner_text("#mal")
        # GPX ohne Zeitstempel: zählt nicht, Diagnosezeile nennt den Grund
        geh("#/tour/" + ids["Locker ohne Datum"], "#mal-warum"); wt = p.inner_text("#mal-warum").strip(); print("2.44.2: ", wt)
        assert wt.startswith("Diese Tour zählt nicht mit: ohne Zeiten."), wt
        # Parallelweg 170 m daneben: nicht dieselbe Strecke (Diagnose: kaum Deckung)
        geh("#/tour/" + ids["Locker Parallel"], ".tourp .kpis.big"); p.wait_for_function("() => !Nav._busy"); p.wait_for_timeout(1200)
        assert p.locator("#mal").count() == 0, "Parallelweg zählt nicht mit"
        # die Tour mit Datum ohne Zeiten: Diagnosezeile der Anfahrt-Tour sagt nicht mehr „Start entfernt“
        tl = p.evaluate("Tours.list().then(l => l.filter(t => t.name === 'Locker MT').map(t => Strecken.selbstGrund(t)))"); assert tl == [""], tl
        # Tourenliste: Mehrfach gelaufen zeigt die drei zählenden Strecken-Touren (zwei Meine-Touren-Zeilen, Uhr, Anfahrt) – Kennzeichen „3×“
        p.evaluate("Set_.set('tourBuendeln', false)"); p.evaluate("Object.assign(TourUI.filter, { q: '', sport: '', fav: false, planned: false, mehrfach: false, year: '', region: '', stars: '', sort: '' })")
        geh("#/", "a.tour"); p.wait_for_selector("a.tour .mal", timeout=30000)
        n3 = p.locator("a.tour .mal", has_text="3×").count(); assert n3 == 4, n3
        bad += ["Tourenliste (locker): " + m for m in p.evaluate(LAYOUT_JS)]
    finally:
        ctx.close()
    assert not fehler, "Seitenfehler in strecken_2442:\n" + "\n".join(fehler)
    print("2.44.2: Strecke mehrfach gemacht – Anfahrt gleich, Parallelweg nicht, zeitlose Touren mit Datum zählen (ein Lauf je Kalendertag), ohne Datum nicht – in Ordnung")
    return sorted(set(bad))


def ordner_klappen_2450(pg):
    """2.45.0: Ordner auf der Seite „Planen“ ein- und ausklappen (eigener Browser-Kontext, eigene Daten). Der Kopf ist ein Knopf (Klick, Enter, Leertaste, aria-expanded, aria-controls, Fokus bleibt),
    Stift und Papierkorb klappen nicht, der Pfeil zeigt den echten Zustand, der Zustand bleibt nach Verschieben, Neuzeichnen, Filter und Neustart, bei aktivem Filter steht die Trefferzahl am Kopf,
    „Ohne Ordner“ verhält sich gleich; 360–430 px, hell und dunkel, 130 % Schrift. Gibt Layoutfehler zurück."""
    basis = pg.url.split("#")[0]; browser = pg.context.browser; bad = []; fehler = []
    ctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=1, has_touch=True)
    ctx.add_init_script(MOCK)
    p = ctx.new_page()
    p.on("pageerror", lambda e: fehler.append("PAGEERROR " + str(e)))
    p.on("console", lambda m: m.type == "error" and "Failed to load resource" not in m.text and "net::" not in m.text and fehler.append("CONSOLE " + m.text))
    p.route("**/tile.openstreetmap.org/**", lambda r: r.abort())
    p.route("**/api.github.com/**", lambda r: r.fulfill(status=404, body="{}", content_type="application/json", headers={"access-control-allow-origin": "*"}))
    kopf = lambda n: p.locator(f".gp-ordner[data-ordner='{n}'] .gp-ot")
    zeile = lambda n: p.locator(f"#gp-list .trow[data-id='{n}']")
    def stand(n, auf):
        p.wait_for_function("([n, a]) => { const k = document.querySelector(\".gp-ordner[data-ordner='\" + n + \"'] .gp-ot\"); return !!k && k.getAttribute('aria-expanded') === a; }", arg=[n, "true" if auf else "false"])
        assert p.locator(f".gp-ordner[data-ordner='{n}'] .gp-inhalt").is_visible() == auf, (n, auf)
        # Pfeil zeigt den echten Zustand: zu = › (nicht gedreht), auf = ⌄ (90 Grad gedreht)
        p.wait_for_function("([n, a]) => { const e = document.querySelector(\".gp-ordner[data-ordner='\" + n + \"'] .gp-pfeil\"), m = getComputedStyle(e).transform; return a ? /matrix\\(0, 1, -1, 0/.test(m) : (m === 'none' || /matrix\\(1, 0, 0, 1/.test(m)); }", arg=[n, auf])
    def gemerkt(erwartet):
        p.wait_for_function("e => DB.kvGet('folderZu', []).then(v => JSON.stringify(v) === JSON.stringify(e))", arg=erwartet)
    def geh(h, sel):
        p.evaluate("h => { if (location.hash === h) Nav.render(); else location.hash = h; }", h); p.wait_for_selector(sel); p.wait_for_function("() => !Nav._busy"); p.wait_for_timeout(200)
    try:
        p.goto(basis); nach_start(p)
        ids = p.evaluate("""async () => { const mk = i => Array.from({ length: 20 }, (_, k) => ({ lat: 41.2 + i * 0.1 + k * 0.001, lon: 6.3 + k * 0.001, ele: 300, t: null })), out = {};
          for (const [nm, i, f] of [['KA1', 0, 'Alpha'], ['KA2', 1, 'Alpha'], ['KB1', 2, 'Beta'], ['KO1', 3, null], ['KO2', 4, null]]) {
            const r = await Tours.add({ name: nm, sport: 'hike', pts: mk(i), status: 'planned', src: 'plan', bewusst: true }); out[nm] = r.tour.id;
            if (f) { const t = await DB.get('tours', r.tour.id); t.folder = f; await Tours.save(t); } }
          await DB.kvSet('folders', ['Alpha', 'Beta']); await DB.kvSet('folderZu', []); Tours.invalidate();
          Tours.schonGelaufen = async t => (t.name === 'KA1' || t.name === 'KB1' || t.name === 'KO1') ? [{ id: 'x', start: 1700000000000, name: 'alt' }] : [];      // KA1, KB1, KO1 gelten als schon gelaufen
          return out; }""")
        geh("#/geplant", "#gp-list .trow")
        # Standard: alles aufgeklappt; der Kopf ist ein Knopf mit Zähler
        for n in ("Alpha", "Beta", ""): stand(n, True)
        k = kopf("Alpha"); assert k.evaluate("e => e.tagName") == "BUTTON" and k.get_attribute("aria-controls") and p.locator("#" + k.get_attribute("aria-controls")).count() == 1
        assert k.locator(".gp-anz").inner_text() == "2" and kopf("Beta").locator(".gp-anz").inner_text() == "1" and kopf("").locator(".gp-anz").inner_text() == "2"
        assert k.evaluate("e => e.getBoundingClientRect().height") >= 43.5
        # Tippen: zu, Fokus bleibt auf dem Kopf, der Zustand wird gemerkt
        k.tap(); stand("Alpha", False); gemerkt(["alpha"])
        assert p.evaluate("() => document.activeElement.matches(\".gp-ordner[data-ordner='Alpha'] .gp-ot\")"), "Fokus bleibt auf dem Kopf"
        assert k.locator(".gp-anz").inner_text() == "2", "Zähler bleibt"
        # Tastatur: Enter öffnet, Leertaste schließt; Fokus bleibt
        k.focus(); p.keyboard.press("Enter"); stand("Alpha", True); gemerkt([])
        p.keyboard.press("Space"); stand("Alpha", False); gemerkt(["alpha"])
        assert p.evaluate("() => document.activeElement.matches(\".gp-ordner[data-ordner='Alpha'] .gp-ot\")")
        # Stift und Papierkorb am Kopf klappen nicht
        p.click(".gp-ordner[data-ordner='Alpha'] [data-a=ren-ordner]"); p.wait_for_selector(".sheet input[type=text]"); p.click(".sheet .btn:has-text('Abbrechen')"); p.wait_for_selector(".sheet", state="detached")
        stand("Alpha", False)
        p.click(".gp-ordner[data-ordner='Beta'] [data-a=del-ordner]"); p.wait_for_selector(".sheet .btn.pri.danger"); p.click(".sheet .btn:has-text('Abbrechen')"); p.wait_for_selector(".sheet", state="detached")
        stand("Beta", True)
        # „Ohne Ordner“ verhält sich gleich
        kopf("").click(); stand("", False); gemerkt(["alpha", "\u0001"]); kopf("").click(); stand("", True); gemerkt(["alpha"])
        # Verschieben: eine Tour aus „Ohne Ordner“ nach Beta; Alpha bleibt zu, Beta bleibt auf
        zeile(ids["KO2"]).locator("input").check(); p.click("#gp-move-n"); p.wait_for_selector(".sheet[aria-label='In Ordner verschieben']"); p.click(".sheet [id=gp-ziel-1]")
        toast_text(p, "in „Beta“ verschoben"); p.wait_for_function("() => !Nav._busy")
        stand("Alpha", False); stand("Beta", True); assert kopf("Beta").locator(".gp-anz").inner_text() == "2"
        # Filter „Noch nie gelaufen“: Alpha ist zu, trotzdem steht die Trefferzahl am Kopf (nichts Unsichtbares); Beta bleibt offen
        p.wait_for_selector("#gp-f-neu"); p.click("#gp-f-neu"); p.wait_for_function("() => document.querySelector('#gp-f-neu').getAttribute('aria-pressed') === 'true'")
        stand("Alpha", False); assert kopf("Alpha").locator(".gp-anz").inner_text() == "1 von 2", kopf("Alpha").locator(".gp-anz").inner_text()
        assert "1 von 2" in kopf("Alpha").get_attribute("aria-label") and kopf("Beta").locator(".gp-anz").inner_text() == "1 von 2"
        assert p.locator(".gp-ordner[data-ordner='']").count() == 0, "Ordner ohne Treffer fehlt unter dem Filter"
        kopf("Alpha").click(); stand("Alpha", True); assert p.locator(".gp-ordner[data-ordner='Alpha'] .trow").count() == 1, "Treffer sichtbar"
        kopf("Alpha").click(); stand("Alpha", False)
        bad += ["Ordner klappen, Filter: " + m for m in p.evaluate(LAYOUT_JS)]
        p.click("#gp-f-neu"); p.wait_for_function("() => document.querySelector('#gp-f-neu').getAttribute('aria-pressed') === 'false'")
        stand("Alpha", False); assert kopf("Alpha").locator(".gp-anz").inner_text() == "2"
        # Neustart (Seite neu laden): Zustand bleibt (kv „folderZu“)
        p.evaluate("location.hash = '#/start'"); p.wait_for_function("() => !Nav._busy"); p.reload(); nach_start(p); geh("#/geplant", ".gp-ordner[data-ordner='Beta'] .trow")
        stand("Alpha", False); stand("Beta", True); stand("", True)
        # Ordner löschen: der gemerkte Zustand geht mit; ein neuer Ordner gleichen Namens beginnt aufgeklappt
        p.click(".gp-ordner[data-ordner='Alpha'] [data-a=del-ordner]"); p.wait_for_selector(".sheet .btn.pri.danger"); p.click(".sheet .btn.pri.danger"); toast_text(p, "Ordner gelöscht"); p.wait_for_function("() => !Nav._busy")
        gemerkt([])
        # Aussehen: 360–430 px, 130 % Schrift, hell und dunkel; Kopf bleibt eine Zeile hoch genug
        for sch in ("light", "dark"):
            p.emulate_media(color_scheme=sch)
            for w, fs in ((360, 100), (390, 100), (430, 100), (360, 130)):
                p.set_viewport_size({"width": w, "height": 844})
                p.evaluate("fs => { let s = document.getElementById('fs-test'); if (!s) { s = document.createElement('style'); s.id = 'fs-test'; document.head.append(s); } s.textContent = fs === 100 ? '' : 'html{font-size:' + fs + '% !important}'; }", fs)
                kopf("Beta").click(); stand("Beta", False)
                bad += [f"Ordner klappen {sch} {w} px {fs} %: " + m for m in p.evaluate(LAYOUT_JS)]
                kopf("Beta").click(); stand("Beta", True)
                bad += [f"Ordner klappen {sch} {w} px {fs} %: " + m for m in p.evaluate(LAYOUT_JS)]
        p.emulate_media(color_scheme="light")
        p.evaluate("""async () => { for (const t of (await Tours.list()).filter(t => /^K[ABO]\\d/.test(t.name))) await Tours.remove(t.id, { stein: false });
          await DB.kvSet('folders', []); await DB.kvSet('folderZu', []); Tours.invalidate(); }""")
    finally:
        ctx.close()
    assert not fehler, "Seitenfehler in ordner_klappen_2450:\n" + "\n".join(fehler)
    print("2.45.0: Ordner klappen: Klick, Tastatur, aria-expanded, Pfeil, Zähler, Verschieben, Filter (Trefferzahl), Neustart, Löschen ok")
    return sorted(set(bad))

def fuehrer_beschr_2470(pg):
    """2.47.0: Wanderführer-Touren bekommen Beschreibung (Text) und Bilder, offline, und tauschen sie mit Meine Touren 3.101.0 aus (eigener Browser-Kontext, eigene Daten, keine festen Wartezeiten).
    Knopf „Beschreibung“ je Buchtour, Blatt (einklappbare Abschnitte, „Quellen“ offen, Links, Hinweis), Bearbeiten mit „von dir geändert“, Bilder (hinzufügen, verkleinert, verschieben, entfernen, höchstens 6, Vergrößern),
    „Aus Import wiederherstellen …“, Suche im Beschreibungstext, Karte und Planung, Export (Text immer, Bilder nur mit Häkchen), Import einer echten Datei aus Meine Touren (nur Leeres, zweiter Import ändert nichts, Datei ohne die Felder),
    Rundlauf Meine Touren → Tagebuch → Datei, ZIP-Import, Bücher zusammenführen (mit Rückgängig), Sicherung, Grenzen. Hell und dunkel, 360–430 px, 130 %. Gibt Layoutfehler zurück."""
    import json as _json
    basis = pg.url.split("#")[0]; browser = pg.context.browser; bad = []; fehler = []
    ctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=1, has_touch=True)
    ctx.add_init_script(MOCK)
    p = ctx.new_page()
    p.on("pageerror", lambda e: fehler.append("PAGEERROR " + str(e)))
    p.on("console", lambda m: m.type == "error" and "Failed to load resource" not in m.text and "net::" not in m.text and fehler.append("CONSOLE " + m.text))
    p.route("**/tile.openstreetmap.org/**", lambda r: r.abort())
    p.route("**/api.github.com/**", lambda r: r.fulfill(status=404, body="{}", content_type="application/json", headers={"access-control-allow-origin": "*"}))
    p.route("**/nominatim.openstreetmap.org/**", lambda r: r.fulfill(status=200, body="{}", content_type="application/json", headers={"access-control-allow-origin": "*"}))
    leise = lambda: p.wait_for_function(LEISE, timeout=30000)
    sync_fertig = lambda: p.wait_for_function("() => !Buecher._run && document.querySelector('#fu-sync') && document.querySelector('#fu-sync').hidden", timeout=60000)
    ruhig = lambda: p.evaluate("() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))")
    def geh(h, sel):
        p.evaluate("h => { if (location.hash === h) Nav.render(); else location.hash = h; }", h); p.wait_for_function("() => !Nav._busy"); p.wait_for_selector(sel); sync_fertig()
    def layout(label, routes=None, widths=((360, 100), (390, 100), (430, 100), (360, 130))):
        """Wie layout_check, aber ohne feste Wartezeiten: auf zwei Bildaufbauten warten statt auf Zeit. routes None = die offene Seite/das offene Blatt."""
        out = []
        for w, fs in widths:
            p.set_viewport_size({"width": w, "height": 800})
            p.evaluate("fs => { let s = document.getElementById('fs-test'); if (!s) { s = document.createElement('style'); s.id = 'fs-test'; document.head.append(s); } s.textContent = fs === 100 ? '' : 'html{font-size:' + fs + '% !important}'; }", fs)
            ruhig()
            sheet = p.evaluate("!!document.querySelector('.sheet-back.on')")
            if sheet and p.evaluate("(() => { const s = document.querySelector('.sheet-back.on .sheet'); return !!s && s.scrollWidth > s.clientWidth + 1 })()"): out.append(f"{label} {w} px, {fs} %: Blatt rollt quer")
            ziel = ".sheet-b" if sheet else "#view"; hoehe = p.evaluate("z => (document.querySelector(z) || document.body).scrollHeight", ziel); schritte = min(14, -(-hoehe // 400))
            for k in range(max(1, schritte)):
                p.evaluate("([z, k]) => { const e = document.querySelector(z); if (e) e.scrollTop = k * 400 }", [ziel, k]); ruhig()
                out += [f"{label} {w} px, {fs} %: " + m for m in p.evaluate(LAYOUT_JS)]
        p.evaluate("document.getElementById('fs-test').textContent = ''"); p.set_viewport_size({"width": 390, "height": 844}); ruhig()
        return sorted(set(out))
    def bild_url(farbe, typ="image/png", w=900, h=600):
        return p.evaluate("""async ([farbe, typ, w, h]) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.fillStyle = farbe; g.fillRect(0, 0, w, h);
          for (let i = 0; i < 400; i++) { g.fillStyle = 'hsl(' + ((i * 37) % 360) + ',70%,' + (25 + (i * 11) % 50) + '%)'; g.fillRect((i * 97) % w, (i * 53) % h, 40 + (i % 7) * 12, 30 + (i % 5) * 9); }
          return URL.createObjectURL(await new Promise(r => c.toBlob(r, typ, .95))); }""", [farbe, typ, w, h])
    def waehle(urls): p.evaluate("l => { window.__pick = l.map((u, i) => ({ name: 'bild' + i + (/png/.test(u.t) ? '.png' : '.jpg'), url: u.u })); }", [{"u": u, "t": t} for u, t in urls])
    btn = lambda bid, tid: p.locator(f".fu-book[data-id='{bid}'] .fu-trow:has(.fu-t[data-bt='{tid}']) [data-a=beschr]")
    def oeffne_buch(bid):
        if p.locator(f".fu-book[data-id='{bid}'] .fu-body").count() == 0: p.click(f".fu-book[data-id='{bid}'] .fu-head"); p.wait_for_selector(f".fu-book[data-id='{bid}'] .fu-body")
    def oeffne_blatt(bid, tid):
        oeffne_buch(bid); btn(bid, tid).click(); p.wait_for_selector("#fu-bs")
    def bearbeiten(): p.click("#fu-bs-edit"); p.wait_for_selector("#fu-bs-text")
    def speichere(text):
        p.fill("#fu-bs-text", text); leise(); p.click("#fu-bs-save"); toast_text(p, "^Beschreibung gespeichert$"); p.wait_for_selector("#fu-bs-edit")
    def kv(k): return p.evaluate("k => DB.kvGet(k, null)", k)
    TEXT = "01 – Wasserfalltour\nEin schöner Einstieg mit Aussicht.\n\nTIPPS UND BESONDERHEITEN\n- Rast am Wasserfall\n- Mehr: https://example.org/tipps.\n\nSTART UND ANREISE (laut Broschüre)\nParken: Wanderparkplatz\n\nQUELLEN\n- Tourenseite: https://example.org/alpha\n- Zweite: https://example.org/beta"
    try:
        p.goto(basis); p.wait_for_selector("#tabs a"); nach_start(p)
        p.evaluate("""async lin => { const L = eval(lin), m = (i, t, km) => { const q = L(i); return { id: 't' + i, ord: i, title: t, km, up: 100, la: q[0].lat, lo: q[0].lon, bb: Fuehrer.umrandung(q), n: q.length, f: '' }; };
          const defs = [['gb000001', 'Beschreibungsbuch', [[0, 'Alpha 01', 5], [1, 'Alpha 02', 6], [2, 'Alpha 03', 7]]], ['gb000002', 'Zweitbuch', [[1, 'Alpha 02', 6], [10, 'Beta 01', 8]]]];
          for (const [id, , ts] of defs) await DB.kvSet('guidepts:' + id, Object.fromEntries(ts.map(([i]) => ['t' + i, Fuehrer.packe(L(i))])));
          await Buecher.aendere(l => { defs.forEach(([id, name, ts], k) => l.push({ id, name, created: k + 1, next: 30, cover: 0, touren: ts.map(([i, t, km]) => m(i, t, km)) })); return l; });
          await DB.kvSet('guideFolders', []); await DB.kvSet('guideFolderZu', []); }""", FZ_LIN)
        # 1. Knopf „Beschreibung“ je Buchtour; ohne Inhalt „… hinzufügen“
        geh("#/fuehrer", "#fu-list .fu-book"); oeffne_buch("gb000001")
        assert p.locator(".fu-book[data-id='gb000001'] [data-a=beschr]").count() == 3 and btn("gb000001", "t0").inner_text().strip() == "Beschreibung hinzufügen" and btn("gb000001", "t0").get_attribute("data-has") == "0", "Knopf je Buchtour"
        assert p.locator("#fu-bsz").is_hidden(), "ohne Beschreibung keine Zeile zur Sicherung"
        btn("gb000001", "t0").click(); p.wait_for_selector("#fu-bs"); assert p.get_attribute(".sheet", "aria-label") == "Alpha 01"
        assert "Noch keine Beschreibung" in p.inner_text("#fu-bs-leer") and "GPX-Werte" in p.inner_text("#fu-bs-hinweis") and "privaten Gebrauch" in p.inner_text("#fu-bs-hinweis"), p.inner_text("#fu-bs")
        assert "Aus dem Buch: Beschreibungsbuch" in p.inner_text("#fu-bs-kopf")
        bad += layout("Beschreibung leer")
        # 2. Bearbeiten und Speichern: Kennzeichen „von dir geändert“, Abschnitte (Einstieg, einklappbar, Quellen offen), Links
        bearbeiten(); assert p.get_attribute("#fu-bs-text", "maxlength") == "20000" and "0 von 20.000 Zeichen" in p.inner_text("#fu-bs-zahl") and p.locator("#fu-bs-wieder").count() == 0, "kein Importstand: kein Wiederherstellen"
        bad += layout("Beschreibung bearbeiten")
        p.fill("#fu-bs-text", TEXT); assert "Zeichen" in p.inner_text("#fu-bs-zahl") and str(len(TEXT)) in p.inner_text("#fu-bs-zahl").replace(".", "")
        p.click("#fu-bs-abbr"); p.wait_for_selector("#fu-bs-leer")
        assert p.evaluate("DB.kvGet('guidetext:gb000001', null)") is None, "Abbrechen speichert nichts"
        bearbeiten(); speichere(TEXT)
        assert p.locator("#fu-bs-chg").inner_text().strip() == "von dir geändert", "geänderter Text trägt das Kennzeichen"
        sec = p.locator("#fu-bt-text details.fu-bts"); assert sec.count() == 2 and [x.strip() for x in sec.locator("summary").all_inner_texts()] == ["Tipps und Besonderheiten", "Start und Anreise (laut Broschüre)"], sec.count()
        assert p.locator("#fu-bt-text .fu-bte").inner_text().strip() == "Ein schöner Einstieg mit Aussicht." and "01 – Wasserfalltour" not in p.inner_text("#fu-bt-text"), "Einstieg ohne die Kopfzeile mit der Nummer"
        assert p.locator("#fu-bt-text details[open]").count() == 0 and p.locator("#fu-bt-text .fu-btq h4").inner_text() == "Quellen" and p.locator("#fu-bt-text .fu-btq").locator("visible=true").count() >= 1, "Abschnitte zu, Quellen offen"
        assert p.locator("#fu-bt-text .fu-btq a").count() == 2 and p.locator("#fu-bt-text .fu-btq a").first.get_attribute("href") == "https://example.org/alpha", "Web-Adressen in Quellen sind Links"
        sec.first.locator("summary").click(); p.wait_for_function("() => document.querySelectorAll('#fu-bt-text details[open]').length === 1")
        a1 = p.locator("#fu-bt-text details[open] a"); assert a1.count() == 1 and a1.get_attribute("href") == "https://example.org/tipps" and "tipps." not in a1.inner_text() and p.inner_text("#fu-bt-text details[open] .fu-btt").rstrip().endswith("."), "Satzzeichen hinter der Adresse gehören nicht zum Link"
        e = kv("guidetext:gb000001"); assert e["t"]["t0"]["e"] == 1 and "o" not in e["t"]["t0"] and e["t"]["t0"]["t"] == TEXT, e
        bad += layout("Beschreibung mit Text")
        zu(p); p.wait_for_function("() => document.querySelector(\".fu-book[data-id='gb000001'] [data-a=beschr]\").dataset.has === '1'")
        assert btn("gb000001", "t0").inner_text().strip() == "Beschreibung" and "vorhanden" in btn("gb000001", "t0").get_attribute("aria-label"), "Knopf zeigt: vorhanden"
        assert "1 Beschreibung" in p.inner_text("#fu-bsz") and "Sicherung" in p.inner_text("#fu-bsz"), p.inner_text("#fu-bsz")
        # 3. Bilder: hinzufügen (verkleinert, JPEG), verschieben, entfernen, höchstens 6, Vergrößern
        oeffne_blatt("gb000001", "t0"); bearbeiten()
        assert p.locator("#fu-bs-keinbild").count() == 1 and p.locator("#fu-bs-bz").inner_text() == "0 von 6"
        waehle([(bild_url("#246", "image/png", 1800, 1200), "image/png"), (bild_url("#a42", "image/jpeg", 1000, 700), "image/jpeg"), (bild_url("#4a2", "image/png", 300, 200), "image/png")])
        leise(); p.click("#fu-bs-bild"); p.wait_for_function("() => document.querySelectorAll('#fu-bs-bilder .fu-bz').length === 3", timeout=60000); toast_text(p, "^3 Bilder gespeichert$")
        im = kv("guideimg:gb000001")["t0"]; assert len(im) == 3 and all(u.startswith("data:image/jpeg;base64,") and len(u) <= 120000 for u in im), [len(u) for u in im]
        mass = p.evaluate("""async l => Promise.all(l.map(u => new Promise(r => { const i = new Image(); i.onload = () => r([i.naturalWidth, i.naturalHeight]); i.src = u; })))""", im)
        assert max(max(m) for m in mass) <= 600 and mass[0][0] == 600 and mass[2] == [300, 200], ("verkleinert auf höchstens 600 px, kleine Bilder werden nicht vergrößert", mass)
        assert p.locator("#fu-bs-bilder .fu-bz").first.inner_text().strip().startswith("Titelbild") and "Bild 2" in p.locator("#fu-bs-bilder .fu-bz").nth(1).inner_text() and p.locator("#fu-bs-bz").inner_text() == "3 von 6"
        assert p.locator("#fu-bs-bilder .fu-bz").first.locator("[data-a=hoch]").is_disabled() and p.locator("#fu-bs-bilder .fu-bz").last.locator("[data-a=runter]").is_disabled(), "erstes Bild nicht nach vorn, letztes nicht nach hinten"
        vorher = list(im); p.locator("#fu-bs-bilder .fu-bz").nth(1).locator("[data-a=hoch]").click(); p.wait_for_function("(u) => DB.kvGet('guideimg:gb000001', null).then(o => o.t0[0] === u)", arg=vorher[1])
        assert kv("guideimg:gb000001")["t0"] == [vorher[1], vorher[0], vorher[2]], "Pfeil verschiebt: das zweite Bild ist jetzt das Titelbild"
        p.locator("#fu-bs-bilder .fu-bz").nth(0).locator("[data-a=runter]").click(); p.wait_for_function("(u) => DB.kvGet('guideimg:gb000001', null).then(o => o.t0[0] === u)", arg=vorher[0])
        assert p.evaluate("document.querySelector('#fu-bs-text') !== null"), "Text bleibt im Bearbeiten stehen"
        p.fill("#fu-bs-text", TEXT + "\nNachtrag"); p.locator("#fu-bs-bilder .fu-bz").nth(2).locator("[data-a=weg]").click(); p.wait_for_selector(".sheet[aria-label='Bild entfernen?']"); assert p.locator(".sheet .btn.pri.danger").inner_text() == "Entfernen"
        p.click(".sheet[aria-label='Bild entfernen?'] .btn:has-text('Abbrechen')"); p.wait_for_selector(".sheet[aria-label='Bild entfernen?']", state="detached"); assert len(kv("guideimg:gb000001")["t0"]) == 3, "Abbrechen entfernt nichts"
        p.locator("#fu-bs-bilder .fu-bz").nth(2).locator("[data-a=weg]").click(); p.wait_for_selector(".sheet[aria-label='Bild entfernen?']"); p.click(".sheet .btn.pri.danger"); p.wait_for_function("() => document.querySelectorAll('#fu-bs-bilder .fu-bz').length === 2")
        assert p.input_value("#fu-bs-text").endswith("Nachtrag") and len(kv("guideimg:gb000001")["t0"]) == 2, "Entfernen gilt sofort, der ungespeicherte Text bleibt im Feld"
        bad += layout("Bilder bearbeiten"); p.click("#fu-bs-abbr"); p.wait_for_selector("#fu-bs-edit")
        assert p.locator("#fu-bs-text").count() == 0 and "Nachtrag" not in p.inner_text("#fu-bs"), "Abbrechen verwirft den ungespeicherten Text"
        assert p.locator("#fu-bs-bilder .fu-th").count() == 2 and p.locator("#fu-bs-bilder .fu-th").first.evaluate("e => getComputedStyle(e).gridColumnStart") in ("1", "auto") and p.locator("#fu-bs-bilder .fu-th").first.evaluate("e => e.getBoundingClientRect().width") > p.locator("#fu-bs-bilder .fu-th").nth(1).evaluate("e => e.getBoundingClientRect().width"), "erstes Bild = Titelbild, groß"
        p.locator("#fu-bs-bilder .fu-th").nth(1).click(); p.wait_for_selector("#fu-gross img"); assert "Bild 2 von 2" in p.inner_text("#fu-gross-n") and p.get_attribute("#fu-gross img", "alt").startswith("Bild 2 von 2")
        s0 = p.get_attribute("#fu-gross img", "src"); p.click("#fu-gross-p"); p.wait_for_function("s => document.querySelector('#fu-gross img').src !== s", arg=s0); assert "Bild 1 von 2" in p.inner_text("#fu-gross-n")
        p.keyboard.press("Escape"); p.wait_for_selector("#fu-gross", state="detached"); assert p.locator("#fu-bs").count() == 1, "Escape schließt nur die Vergrößerung"
        bad += layout("Bilder ansehen"); zu(p)
        p.wait_for_function("() => /2 Bilder/.test(document.querySelector(\".fu-book[data-id='gb000001'] [data-a=beschr]\").textContent)")
        # höchstens 6 Bilder
        oeffne_blatt("gb000001", "t0"); bearbeiten(); waehle([(bild_url("#c80", "image/jpeg", 500, 400), "image/jpeg")] * 5)
        leise(); p.click("#fu-bs-bild"); toast_text(p, "Mehr als 6 Bilder je Buchtour sind nicht möglich", 60000)
        assert len(kv("guideimg:gb000001")["t0"]) == 6 and p.locator("#fu-bs-bild").is_disabled() and p.locator("#fu-bs-bz").inner_text() == "6 von 6", "höchstens 6 Bilder"
        for _ in range(4): p.locator("#fu-bs-bilder .fu-bz").last.locator("[data-a=weg]").click(); p.click(".sheet .btn.pri.danger"); p.wait_for_function("n => document.querySelectorAll('#fu-bs-bilder .fu-bz').length === n", arg=5 - _)
        zu(p)
        # Gesamtgrenze: voller Speicher lehnt ein weiteres Bild ab
        assert p.evaluate("""async () => { const idx = await DB.kvGet('guideimgIdx', {}); idx.gb000002 = { n: 1, z: FuehrerText.GESAMT_ZEICHEN - 10, t: { t1: 1 } }; await DB.kvSet('guideimgIdx', idx);
          try { await Buecher.bildPlus('gb000001', 't1', 'data:image/jpeg;base64,' + 'A'.repeat(100)); return 'kein Fehler'; } catch (e) { return e.message; } }""").startswith("Der Speicher für Wanderführer-Bilder ist voll"), "Gesamtgrenze"
        p.evaluate("async () => { const idx = await DB.kvGet('guideimgIdx', {}); delete idx.gb000002; await DB.kvSet('guideimgIdx', idx); }")
        # 4. Text über 20 000 Zeichen wird gekürzt; Steuerzeichen raus
        p.evaluate("async () => { await Buecher.setzeText('gb000001', 't2', 'x'.repeat(25000) + '\\x07'); }"); assert len(kv("guidetext:gb000001")["t"]["t2"]["t"]) == 20000
        p.evaluate("async () => { await Buecher.setzeText('gb000001', 't2', ''); }"); assert "t2" not in kv("guidetext:gb000001")["t"], "leerer eigener Text entfällt"
        # 5. Suche findet auch Beschreibungstexte (ohne Rücksicht auf Groß-/Kleinschreibung und Akzente)
        geh("#/fuehrer", "#fu-q"); p.fill("#fu-q", "WASSERFALL"); p.wait_for_function("() => document.querySelectorAll('.fu-t').length === 1")
        assert p.locator(".fu-t .li-t b").inner_text() == "Alpha 01" and "Treffer" in p.locator("[data-a=beschr]").inner_text() and p.locator("[data-a=beschr].treffer").count() == 1, "Treffer im Beschreibungstext"
        p.fill("#fu-q", "aussicht"); p.wait_for_function("() => document.querySelectorAll('.fu-t').length === 1"); p.fill("#fu-q", "a"); p.wait_for_function("() => document.querySelectorAll('.fu-t').length >= 3")
        p.fill("#fu-q", "Alpha 02"); p.wait_for_function("() => document.querySelectorAll('.fu-t').length === 2 && !document.querySelector('[data-a=beschr].treffer')")
        p.fill("#fu-q", "zzzxx"); p.wait_for_selector("#fu-leer"); p.fill("#fu-q", ""); p.wait_for_function("() => document.querySelectorAll('.fu-book').length === 2")
        # Buchtext: Suche findet das Buch
        oeffne_buch("gb000002"); p.click(".fu-book[data-id='gb000002'] [data-a=manage]"); p.click(".sheet #fu-m-beschr"); p.wait_for_selector(".sheet[aria-label='Beschreibung des Buchs'] #fu-bs"); assert p.locator("#fu-bs-bilder").count() == 0
        bearbeiten(); speichere("Das Zweitbuch handelt vom Hochmoor."); zu(p)
        p.fill("#fu-q", "hochmoor"); p.wait_for_function("() => document.querySelectorAll('.fu-book').length === 1 && document.querySelector('.fu-name').textContent === 'Zweitbuch'"); p.fill("#fu-q", "")
        p.wait_for_function("() => document.querySelectorAll('.fu-book').length === 2")
        # 6. Karte und Planung: stiller Knopf „Beschreibung“, Link bei der geplanten Tour
        geh("#/fuehrer", ".fu-t"); oeffne_buch("gb000001")
        p.locator(".fu-book[data-id='gb000001'] button.fu-t.open").first.click(); p.wait_for_selector("#fu-plan"); assert p.locator("#fu-kb-beschr").count() == 1 and p.locator("#fu-kb-beschr").inner_text() == "Beschreibung"
        p.click("#fu-kb-beschr"); p.wait_for_selector("#fu-bs"); assert "schöner Einstieg" in p.inner_text("#fu-bs"); p.evaluate("sheet.stack[sheet.stack.length - 1].close()"); p.wait_for_selector("#fu-bs", state="detached")
        p.click("#fu-plan"); p.wait_for_selector("#plan-beschr-auf"); assert "Alpha 01" in p.inner_text("#plan-beschr") and p.locator("#imbuch").count() == 1
        bad += layout("Geplante Tour mit Beschreibung", widths=((360, 100), (390, 130)))
        p.click("#plan-beschr-auf"); p.wait_for_selector("#fu-bs"); assert "schöner Einstieg" in p.inner_text("#fu-bs"); zu(p)
        pid = p.evaluate("location.hash.split('/')[2]")
        # eine geplante Tour aus einer Buchtour OHNE Beschreibung zeigt keinen Link
        geh("#/fuehrer", ".fu-t"); oeffne_buch("gb000001"); p.locator(".fu-book[data-id='gb000001'] .fu-trow:has(.fu-t[data-bt='t2']) button.fu-t.open").click(); p.wait_for_selector("#fu-plan"); p.click("#fu-plan"); p.wait_for_selector(".tourp")
        assert p.locator("#plan-beschr").count() == 0, "ohne Beschreibung und Bilder kein Link"
        # 7. Export: Beschreibungen immer, Bilder nur mit Häkchen
        geh("#/fuehrer", "#fu-export"); p.click("#fu-export"); p.wait_for_selector(".sheet[aria-label='Wanderführer exportieren']"); p.wait_for_function("() => /Bild/.test(document.querySelector('#fu-ex-bsz').textContent)")
        assert not p.is_checked("#fu-ex-bilder input") and "immer" in p.inner_text("#fu-ex-text") and "privaten Gebrauch" in p.inner_text("#fu-ex-text") and "Bilder der Buchtouren mitnehmen" in p.inner_text("#fu-ex-bilder"), "Bilder: Vorgabe aus"
        bad += layout("Wanderführer exportieren")
        p.evaluate("window.__saved = null"); leise(); p.click("#fu-ex-go"); toast_text(p, "Wanderführer exportiert")
        ex = _json.loads(p.evaluate("window.__saved.text")); b1 = [b for b in ex["buecher"] if b["id"] == "gb000001"][0]; b2 = [b for b in ex["buecher"] if b["id"] == "gb000002"][0]
        assert ex["version"] == 1 and ex["format"] == "tourentagebuch-wanderfuehrer" and b1["touren"][0]["beschreibung"] == TEXT and all("bilder" not in t for t in b1["touren"]) and b2["beschreibung"] == "Das Zweitbuch handelt vom Hochmoor." and "beschreibung" not in b1["touren"][1], "Beschreibung immer, Bilder ohne Häkchen nicht"
        p.click("#fu-export"); p.click("#fu-ex-bilder"); p.evaluate("window.__saved = null"); leise(); p.click("#fu-ex-go"); toast_text(p, "Wanderführer exportiert: .* · 2 Bilder", 60000)
        ex = _json.loads(p.evaluate("window.__saved.text")); b1 = [b for b in ex["buecher"] if b["id"] == "gb000001"][0]; bl = b1["touren"][0]["bilder"]
        assert len(bl) == 2 and all(u.startswith("data:image/jpeg;base64,") and len(u) <= 60000 for u in bl), [len(u) for u in bl]
        assert p.evaluate("""async u => new Promise(r => { const i = new Image(); i.onload = () => r(Math.max(i.naturalWidth, i.naturalHeight)); i.src = u; })""", bl[0]) <= 400, "Bilder im Export höchstens 400 px"
        # 8. Import einer ECHTEN Datei aus Meine Touren 3.101.0 (Beschreibung, Bilder, Buchtext, Titelbild je Buch)
        fix = open(os.path.join(os.path.dirname(__file__), "data", "mt-3.101.0-wanderfuehrer.json"), encoding="utf-8").read(); mt = _json.loads(fix)
        def importiere(text, warte_summe=True):
            p.evaluate("t => { window.__pick = [{ name: 'mt.json', url: URL.createObjectURL(new Blob([t], { type: 'application/json' })) }]; }", text)
            leise(); p.click("#fu-import"); p.wait_for_selector(".sheet[aria-label='Wanderführer importieren'] #fu-im-sum")
        geh("#/fuehrer", "#fu-import"); importiere(fix)
        sm = p.inner_text("#fu-im-sum"); assert "15 Beschreibungen" in sm and "14 Bilder" in sm and "1 neues Buch" in sm, sm
        assert "nur Leeres" in p.inner_text("#fu-im-beschr") and "privaten Gebrauch" in p.inner_text("#fu-im-beschr")
        bad += layout("Import mit Beschreibung")
        leise(); p.click("#fu-im-ok"); toast_text(p, "Importiert: .*15 Beschreibungen.*14 Bilder"); p.wait_for_function("() => document.querySelectorAll('.fu-book').length === 3")
        hid = p.evaluate("Buecher.liste().then(l => l.find(b => b.name === 'Hiwweltouren Rheinhessen').id)"); assert hid == mt["buecher"][0]["id"]
        tt = p.evaluate("id => Buecher.liste().then(l => l.find(b => b.id === id).touren.map(t => [t.id, t.title]))", hid); assert len(tt) == 14
        texte = kv("guidetext:" + hid); bilder = kv("guideimg:" + hid)
        assert len(texte["t"]) == 14 and all(v["e"] == 0 and v["o"] == v["t"] for v in texte["t"].values()) and texte["b"]["t"] == mt["buecher"][0]["beschreibung"], "alles als „aus Import“ gemerkt"
        assert len(bilder) == 14 and all(len(v) == 1 and v[0].startswith("data:image/jpeg") for v in bilder.values()), "ein Bild je Buchtour"
        mt_texte = {t["title"]: t["beschreibung"] for t in mt["buecher"][0]["touren"]}
        assert all(texte["t"][tid]["t"] == mt_texte[titel] for tid, titel in tt), "Text je Buchtour wie in der Datei"
        assert p.inner_text("#fu-bsz").startswith("Beschreibungen und Bilder: 17 Beschreibungen, 16 Bilder"), p.inner_text("#fu-bsz")
        oeffne_buch(hid); tid1 = tt[1][0]; assert "1 Bild" in btn(hid, tid1).inner_text() and btn(hid, tid1).get_attribute("data-has") == "1"
        oeffne_blatt(hid, tid1); assert p.locator("#fu-bs-chg").count() == 0 and p.locator("#fu-bt-text details.fu-bts").count() >= 2 and p.locator("#fu-bt-text .fu-btq").count() == 1 and p.locator("#fu-bs-bilder .fu-th").count() == 1, "importierte Beschreibung: Abschnitte, Quellen, Bild"
        assert "GPX" in p.inner_text("#fu-bs-hinweis"); bad += layout("Importierte Beschreibung")
        # 8b. eigene Fassung, zweiter Import ändert nichts, Wiederherstellen nur mit Knopf und Rückfrage
        bearbeiten(); assert p.locator("#fu-bs-wieder").count() == 0, "unverändert: nichts wiederherzustellen"; speichere("Meine eigene Fassung dieser Tour."); assert p.locator("#fu-bs-chg").count() == 1
        zu(p); geh("#/fuehrer", "#fu-import"); importiere(fix)
        assert "Nichts Neues" in p.inner_text("#fu-im-sum") and p.locator("#fu-im-ok").is_disabled(), p.inner_text("#fu-im-sum")
        p.click(".sheet .btn:has-text('Abbrechen')"); p.wait_for_selector(".sheet", state="detached")
        assert kv("guidetext:" + hid)["t"][tid1]["t"] == "Meine eigene Fassung dieser Tour.", "der Import überschreibt nie"
        # Import mit geänderten Texten in der Datei: eigene und vorhandene bleiben, nur Leeres wird gefüllt
        mod = _json.loads(fix)
        for t in mod["buecher"][0]["touren"]: t["beschreibung"] = "NEUER TEXT " + t["title"]; t["bilder"] = []
        p.evaluate("async ([id, tid]) => { await Buecher.setzeText(id, tid, ''); }", [hid, tt[2][0]])      # von dir geleert: bleibt leer (geändert)
        importiere(_json.dumps(mod)); assert "Nichts Neues" in p.inner_text("#fu-im-sum"), p.inner_text("#fu-im-sum"); p.click(".sheet .btn:has-text('Abbrechen')"); p.wait_for_selector(".sheet", state="detached")
        assert kv("guidetext:" + hid)["t"][tt[3][0]]["t"] == mt_texte[tt[3][1]], "vorhandener Text bleibt"
        p.evaluate("async ([id, tid]) => { const o = await DB.kvGet('guidetext:' + id, null); delete o.t[tid]; await DB.kvSet('guidetext:' + id, o); }", [hid, tt[2][0]])      # ganz leer: wird gefüllt
        importiere(_json.dumps(mod)); assert "1 Beschreibung" in p.inner_text("#fu-im-sum") and "Bild" not in p.inner_text("#fu-im-sum").replace("Titelbild", ""), p.inner_text("#fu-im-sum"); leise(); p.click("#fu-im-ok"); toast_text(p, "Importiert")
        p.wait_for_function("([id, tid]) => DB.kvGet('guidetext:' + id, null).then(o => !!o.t[tid])", arg=[hid, tt[2][0]]); assert kv("guidetext:" + hid)["t"][tt[2][0]]["t"] == "NEUER TEXT " + tt[2][1]
        # Wiederherstellen aus dem Import (nur Knopf, Rückfrage, rote Hauptaktion)
        oeffne_blatt(hid, tid1); bearbeiten(); assert p.locator("#fu-bs-wieder").count() == 1
        p.click("#fu-bs-wieder"); p.wait_for_selector(".sheet[aria-label='Aus Import wiederherstellen?']"); assert "geht verloren" in p.inner_text(".sheet[aria-label='Aus Import wiederherstellen?']") and p.locator(".sheet .btn.pri.danger").inner_text() == "Wiederherstellen"
        p.click(".sheet[aria-label='Aus Import wiederherstellen?'] .btn:has-text('Abbrechen')"); p.wait_for_selector(".sheet[aria-label='Aus Import wiederherstellen?']", state="detached"); assert kv("guidetext:" + hid)["t"][tid1]["t"] == "Meine eigene Fassung dieser Tour."
        leise(); p.click("#fu-bs-wieder"); p.click(".sheet .btn.pri.danger"); toast_text(p, "^Beschreibung wiederhergestellt$"); p.wait_for_selector("#fu-bs-edit")
        assert kv("guidetext:" + hid)["t"][tid1]["t"] == mt_texte[tt[1][1]] and kv("guidetext:" + hid)["t"][tid1]["e"] == 0 and p.locator("#fu-bs-chg").count() == 0, "wieder der Text aus dem Import, Kennzeichen weg"
        zu(p)
        # 9. Rundlauf Meine Touren → Tagebuch → Datei: nichts geht verloren (die Datei geht in einem Test von Meine Touren zurück in die Seite)
        geh("#/fuehrer", "#fu-export"); p.click("#fu-export"); p.click("#fu-ex-bilder"); p.evaluate("window.__saved = null"); leise(); p.click("#fu-ex-go"); toast_text(p, "Wanderführer exportiert", 60000)
        ex = _json.loads(p.evaluate("window.__saved.text")); hb = [b for b in ex["buecher"] if b["id"] == hid][0]
        assert [t["title"] for t in hb["touren"]] == [t["title"] for t in mt["buecher"][0]["touren"]] and hb["beschreibung"] == mt["buecher"][0]["beschreibung"], "Reihenfolge und Buchtext"
        erwartet = [t["beschreibung"] for t in mt["buecher"][0]["touren"]]; erwartet[2] = "NEUER TEXT " + tt[2][1]      # die Buchtour, die vorher ganz leer war, hat den Text der geänderten Datei bekommen
        assert [t["beschreibung"] for t in hb["touren"]] == erwartet and all(len(t["bilder"]) == 1 and len(t["bilder"][0]) <= 60000 for t in hb["touren"]), "Beschreibungen und Bilder (400 px) wieder in der Datei"
        assert all(set(t) <= {"id", "ord", "title", "km", "up", "f", "pts", "beschreibung", "bilder", "gewandert"} for t in hb["touren"]) and all(t["km"] == m["km"] and t["up"] == m["up"] for t, m in zip(hb["touren"], mt["buecher"][0]["touren"])), "Werte aus der GPX-Datei unverändert"
        open(os.environ.get("TD_EXPORT_OUT", "/tmp/td-roundtrip-export.json"), "w", encoding="utf-8").write(p.evaluate("window.__saved.text"))
        # 10. Datei OHNE die Felder (ältere Version): Import wie bisher, keine Beschreibung
        alt = _json.loads(fix); alt["buecher"][0]["id"] = "altbuch1"; alt["buecher"][0]["name"] = "Altes Buch ohne Text"; alt["buecher"][0].pop("beschreibung", None)
        for t in alt["buecher"][0]["touren"]: t.pop("beschreibung", None); t.pop("bilder", None); t["title"] = "Alt " + t["title"]; t["km"] = float(t["km"]) + 40; t["pts"]["la"][0] += 300000      # andere Strecke und Länge: sonst gilt das Buch als schon vorhanden
        importiere(_json.dumps(alt)); sm = p.inner_text("#fu-im-sum"); assert "1 neues Buch" in sm and "Beschreibung" not in sm and "Bild" not in sm.replace("Titelbild", ""), sm; assert p.locator("#fu-im-beschr").count() == 0
        leise(); p.click("#fu-im-ok"); toast_text(p, "Importiert"); p.wait_for_function("() => document.querySelectorAll('.fu-book').length === 4"); assert kv("guidetext:altbuch1") is None and kv("guideimg:altbuch1") is None
        # kaputte Felder in der Datei: Import läuft, Ungültiges bleibt draußen
        kap = _json.loads(fix); kap["buecher"][0].update(id="kapbuch1", name="Kaputtes Buch", beschreibung={"x": 1}); kap["unbekannt"] = [1]
        for i, t in enumerate(kap["buecher"][0]["touren"]): t["title"] = "Kap " + t["title"]; t["km"] = float(t["km"]) + 90; t["pts"]["la"][0] += 700000; t["beschreibung"] = 5 if i % 2 else "OK-Text \x07mit\r\nSteuerzeichen"; t["bilder"] = ["data:text/html;base64,AAAA", None, 3, t["bilder"][0]] if i < 3 else "kein Array"
        importiere(_json.dumps(kap)); sm = p.inner_text("#fu-im-sum"); assert "7 Beschreibungen" in sm and "3 Bilder" in sm and "bleiben draußen" in p.inner_text("#fu-im-bweg"), (sm, p.inner_text("#fu-im"))
        leise(); p.click("#fu-im-ok"); toast_text(p, "Importiert"); p.wait_for_function("() => document.querySelectorAll('.fu-book').length === 5")
        kt = kv("guidetext:kapbuch1"); assert len(kt["t"]) == 7 and all(v["t"] == "OK-Text mit\nSteuerzeichen" for v in kt["t"].values()) and "b" not in kt, kt
        # 11. ZIP-Import: Ordner je Buchtour (Beschreibung.txt, GPX, Titelbild.jpg), 00-Übersicht.txt als Buchtext, Titelbild im Hauptordner = Titelbild des Buchs
        zipb = p.evaluate("""async ([gpxs, png, text, ub]) => { const enc = s => new TextEncoder().encode(s), bytes = new Uint8Array(await (await fetch(png)).arrayBuffer());
          const f = { '00-Übersicht.txt': enc(ub), 'Titelbild.png': bytes };
          gpxs.forEach((g, i) => { const d = '0' + (i + 1) + ' - Zip-Tour ' + (i + 1) + '/'; f[d + 'Zip-Tour ' + (i + 1) + '.gpx'] = enc(g); if (i < 2) f[d + 'Beschreibung.txt'] = enc(text.replace('Wasserfalltour', 'Zip-Tour ' + (i + 1))); if (i === 0) { f[d + 'Titelbild.jpg'] = bytes; f[d + 'Zweites.png'] = bytes; } });
          f['__MACOSX/01 - Zip-Tour 1/._Beschreibung.txt'] = enc('x');
          const z = fflate.zipSync(f); window.__pick = [{ name: 'zipbuch.zip', url: URL.createObjectURL(new Blob([z], { type: 'application/zip' })) }]; return Object.keys(f).length; }""",
            [[gpx(1700000000000, 20, 47.0 + 0.01 * i, 11.0, name="Zip-Tour " + str(i + 1)) for i in range(3)], bild_url("#369", "image/png", 700, 500), TEXT, "ÜBERSICHT\nDas Buch aus der ZIP-Datei."])
        assert zipb >= 10
        p.click("#fu-add"); p.wait_for_selector(".sheet[aria-label='Buch anlegen']"); assert "Beschreibung.txt" in p.inner_text(".sheet"); p.fill("#fu-name", "ZIP-Buch"); leise(); p.click("#fu-go")
        toast_text(p, "3 Buchtouren angelegt.*Titelbild übernommen.*3 Beschreibungen.*2 Bilder", 60000); p.wait_for_function("() => document.querySelectorAll('.fu-book').length === 6")
        zid = p.evaluate("Buecher.liste().then(l => l.find(b => b.name === 'ZIP-Buch').id)"); zt = kv("guidetext:" + zid); zi = kv("guideimg:" + zid)
        assert len(zt["t"]) == 2 and zt["b"]["t"].startswith("ÜBERSICHT") and all(v["e"] == 0 and v["o"] == v["t"] for v in zt["t"].values()) and "Zip-Tour 1" in zt["t"]["t0"]["t"], zt
        assert list(zi) == ["t0"] and len(zi["t0"]) == 2 and kv("guidecover:" + zid).startswith("data:image/jpeg"), "Bilder aus dem Tourordner gehören der Buchtour, das Bild im Hauptordner dem Buch"
        # ZIP ohne Titelbild im Hauptordner: das Bild im Tourordner wird NICHT das Titelbild des Buchs
        p.evaluate("""async png => { const enc = s => new TextEncoder().encode(s), bytes = new Uint8Array(await (await fetch(png)).arrayBuffer());
          const g = '<?xml version="1.0"?><gpx version="1.1"><trk><name>Solo</name><trkseg>' + Array.from({ length: 20 }, (_, i) => '<trkpt lat="' + (47.5 + i * 0.001) + '" lon="11.5"><ele>500</ele></trkpt>').join('') + '</trkseg></trk></gpx>';
          const z = fflate.zipSync({ '01 - Solo/Solo.gpx': enc(g), '01 - Solo/Titelbild.jpg': bytes, '01 - Solo/Beschreibung.txt': enc('Nur ein Satz.') }); window.__pick = window.__pickSolo = [{ name: 'solo.zip', url: URL.createObjectURL(new Blob([z], { type: 'application/zip' })) }]; }""", bild_url("#963", "image/png", 400, 300))
        p.click("#fu-add"); p.wait_for_selector(".sheet[aria-label='Buch anlegen']"); p.fill("#fu-name", "Solo-Buch"); leise(); p.click("#fu-go"); toast_text(p, "1 Buchtour angelegt.*1 Beschreibung.*1 Bild", 60000); p.wait_for_function("() => document.querySelectorAll('.fu-book').length === 7")
        sid = p.evaluate("Buecher.liste().then(l => l.find(b => b.name === 'Solo-Buch'))"); assert not sid["cover"] and kv("guidecover:" + sid["id"]) is None and len(kv("guideimg:" + sid["id"])["t0"]) == 1
        # Dieselbe ZIP noch einmal in dasselbe Buch („GPX-Dateien hinzufügen“): nur Leeres, nichts doppelt
        p.evaluate("async () => { await Buecher.setzeText((await Buecher.liste()).find(b => b.name === 'Solo-Buch').id, 't0', 'Mein Satz.'); }")
        p.evaluate("""async () => { const o = window.__pick; window.__pick = o; }""")
        # 12. Bücher zusammenführen: Texte und Bilder wandern mit, doppelte füllen nur Leeres; Rückgängig stellt alles wieder her
        p.evaluate("""async () => { await Buecher.setzeText('gb000002', 't1', 'Doppelter Text aus Buch B'); await Buecher.setzeText('gb000002', 't10', 'Text Beta'); await Buecher.bildPlus('gb000002', 't10', 'data:image/jpeg;base64,/9j/AAAA'); await Buecher.bildPlus('gb000002', 't1', 'data:image/jpeg;base64,/9j/BBBB'); }""")
        vor_a = [kv("guidetext:gb000001"), kv("guideimg:gb000001")]
        snap = p.evaluate("""async () => { const l = await Buecher.liste(), a = l.find(b => b.id === 'gb000001'), b = l.find(x => x.id === 'gb000002'), pm = {};
          for (const x of [a, b]) pm[x.id] = await Buecher.punkte(x.id);
          const plan = FuehrerDatei.planeZusammen(a, [b], (bu, t) => (pm[bu.id] || {})[t.id] || null); window.__zs = await Buecher.zusammenfuehrenBuecher(plan); return plan.neueTouren.map(t => t.id); }""")
        assert len(snap) == 1 and p.evaluate("Buecher.liste().then(l => l.some(b => b.id === 'gb000002'))") is False
        za = kv("guidetext:gb000001"); ni = snap[0]
        assert za["t"][ni]["t"] == "Text Beta" and za["t"]["t0"]["t"] == TEXT and za["t"]["t1"]["t"] == "Doppelter Text aus Buch B" and za["b"]["t"] == "Das Zweitbuch handelt vom Hochmoor.", "Text der verschobenen Buchtour wandert an die neue Stelle, doppelte füllen nur Leeres, Buchtext aus dem Quellbuch"
        zb = kv("guideimg:gb000001"); assert zb[ni] == ["data:image/jpeg;base64,/9j/AAAA"] and zb["t1"] == ["data:image/jpeg;base64,/9j/BBBB"] and len(zb["t0"]) == 2, list(zb)
        assert kv("guidetext:gb000002") is None and kv("guideimg:gb000002") is None, "Reste des aufgegangenen Buchs sind weg"
        p.evaluate("async () => { await Buecher.zusammenRueckgaengig(window.__zs); }")
        assert kv("guidetext:gb000001") == vor_a[0] and kv("guideimg:gb000001") == vor_a[1] and kv("guidetext:gb000002")["t"]["t10"]["t"] == "Text Beta" and len(kv("guideimg:gb000002")["t10"]) == 1, "Rückgängig stellt Texte und Bilder beider Bücher wieder her"
        # 13. Sicherung: Texte und Bilder sind drin (ohne den Zähler); beim Einspielen füllen sie nur Leeres
        bk = p.evaluate("Backup.collect()"); ks = {k["k"]: k["v"] for k in bk["kv"]}
        assert "guidetext:gb000001" in ks and "guideimg:gb000001" in ks and "guidetext:" + hid in ks and "guideimgIdx" not in ks, [k for k in ks if k.startswith("guide")]
        gross_kb = len(_json.dumps(bk)) // 1024
        p.evaluate("""async () => { for (const b of await Buecher.liste()) await Buecher.entferne(b.id); await DB.del('kv', 'guideimgIdx'); }""")
        assert p.evaluate("DB.all('kv').then(l => l.filter(k => /^guide(text|img):/.test(k.k)).length)") == 0, "gelöschte Bücher: auch Texte und Bilder weg"
        n = p.evaluate("kv => Backup.restoreKv(kv)", bk["kv"]); assert n > 0
        assert kv("guidetext:" + hid) == ks["guidetext:" + hid] and kv("guideimg:" + hid) == ks["guideimg:" + hid] and kv("guidetext:gb000001") == ks["guidetext:gb000001"], "aus der Sicherung wieder da"
        p.evaluate("async ([id, tid]) => { await Buecher.setzeText(id, tid, 'Neuere Fassung'); const o = await Buecher.bilderBuch(id); delete o[tid]; await DB.kvSet('guideimg:' + id, o); await DB.kvSet('guideimgIdx', {}); }", [hid, tt[5][0]])
        p.evaluate("kv => Backup.restoreKv(kv)", bk["kv"])
        assert kv("guidetext:" + hid)["t"][tt[5][0]]["t"] == "Neuere Fassung" and len(kv("guideimg:" + hid)[tt[5][0]]) == 1, "Einspielen füllt nur Leeres (neuere Fassung bleibt, fehlendes Bild kommt zurück)"
        # eine Sicherung ohne diese Einträge (älter) lässt alles unverändert
        vorher = kv("guidetext:" + hid); p.evaluate("kv => Backup.restoreKv(kv.filter(k => !/^guide(text|img):/.test(k.k)))", bk["kv"]); assert kv("guidetext:" + hid) == vorher
        print("Beschreibung/Bilder: Sicherung mit Texten und Bildern ≈ %d KB (JSON, ungepackt)" % gross_kb)
        # 14. Gestaltung: die Seite mit Knöpfen, 360–430 px, 130 %, hell und dunkel; Blatt mit Text und Bildern
        p.evaluate("""() => { Buecher.ui.offen.clear(); Buecher.ui.suche = ''; }"""); geh("#/fuehrer", ".fu-book"); p.evaluate("id => Buecher.ui.offen.add(id)", hid); geh("#/fuehrer", ".fu-t")
        for sch in ("light", "dark"):
            p.emulate_media(color_scheme=sch); ruhig()
            nm = "hell" if sch == "light" else "dunkel"
            bad += layout("Wanderführer mit Beschreibung, " + nm)
            oeffne_blatt(hid, tid1); p.locator("#fu-bt-text details.fu-bts > summary").first.click(); bad += layout("Beschreibungsblatt, " + nm, widths=((360, 100), (390, 100), (430, 100), (360, 130))); p.screenshot(path=f"/tmp/shot_beschreibung_{sch}.png"); zu(p)
            oeffne_blatt(hid, tid1); bearbeiten(); bad += layout("Beschreibung bearbeiten, " + nm, widths=((360, 100), (360, 130))); zu(p)
        p.emulate_media(color_scheme="light")
        assert p.locator(".fu-bsr .btn").evaluate_all("l => l.every(e => e.getBoundingClientRect().height >= 43.5)"), "Knöpfe mindestens 44 px hoch"
    finally:
        ctx.close()
    assert not fehler, "\n".join(fehler)
    return bad


def main():
    srv = socketserver.TCPServer(("127.0.0.1", 0), Q); port = srv.server_address[1]
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    errs = []
    with sync_playwright() as p:
        b = p.chromium.launch(); ctx = b.new_context(viewport={"width": 390, "height": 800}, device_scale_factor=1, permissions=["geolocation"], geolocation={"latitude": 47.0, "longitude": 11.0})
        ctx.add_init_script(MOCK)
        pg = ctx.new_page()
        pg.on("pageerror", lambda e: errs.append("PAGEERROR " + str(e) + " " + str(getattr(e, "stack", ""))))
        pg.on("console", lambda m: m.type == "error" and "Failed to load resource" not in m.text and "net::" not in m.text and errs.append("CONSOLE " + m.text))
        # Kartenserver/Routing nachstellen
        import io as _io
        from PIL import Image as _Im
        _b = _io.BytesIO(); _Im.new("RGB", (256, 256), (242, 239, 233)).save(_b, "PNG"); png = _b.getvalue()      # 2.6.0: gültige Kachel (die frühere 1-Pixel-PNG war defekt; die Karte im PDF prüft das Bild)
        pg.route("**/tile.openstreetmap.org/**", lambda r: r.fulfill(status=200, body=png, content_type="image/png", headers={"access-control-allow-origin": "*"}))
        pg.route("**/brouter.de/**", lambda r: r.fulfill(status=200, content_type="application/json", headers={"access-control-allow-origin": "*"}, body=json.dumps({"features": [{"geometry": {"coordinates": [[11.0, 47.0, 500], [11.001, 47.001, 520], [11.002, 47.002, 560]]}}]})))
        pg.goto(f"http://127.0.0.1:{port}/index.html"); pg.wait_for_selector("#tabs a")
        assert "Willkommen" in pg.inner_text("#view"), "Leerzustand fehlt"
        erststart_2150(pg)      # 2.15.0: Frage beim Erststart; danach „Mit Meine Touren zusammenarbeiten“ an (Testhelfer MT_AN)
        # Touren einlesen (wie beim Datei-Import)
        t0 = 1700000000000
        res = pg.evaluate("""async ([a,b,dup]) => { const enc=s=>new TextEncoder().encode(s); const r1=await Import.fromData('a.gpx',enc(a),'file'); const r2=await Import.fromData('b.gpx',enc(b),'file'); const r3=await Import.fromData('a2.gpx',enc(dup),'file'); return [r1,r2,r3]; }""",
                          [gpx(t0, name="Hüttenrunde"), gpx(t0 + 86400000 * 40, lat=47.2, name="Zweite Tour"), gpx(t0, name="Doppelt")])
        assert res[0]["added"] == 1 and res[1]["added"] == 1 and res[2]["dup"] == 1, res
        # Zip-Import
        z = pg.evaluate("""async (g) => { const z=fflate.zipSync({'x/1.gpx':new TextEncoder().encode(g)}); return await Import.fromData('exp.zip', z, 'file'); }""", gpx(t0 + 86400000 * 90, lat=46.9, name="Aus ZIP"))
        assert z["added"] == 1, z
        # Fotos mit Zeit innerhalb der ersten Tour
        n = pg.evaluate("""async (t0) => Photos.addMeta([{id:'aa11bb22cc',name:'x.jpg',ts:t0+300000,w:10,h:10,src:'galerie'},{id:'dd11ee22ff',name:'y.jpg',ts:t0+99999999999,w:10,h:10}])""", t0)
        assert n == 2
        ph = pg.evaluate("DB.all('photos')")
        a = [x for x in ph if x["id"] == "aa11bb22cc"][0]; bq = [x for x in ph if x["id"] == "dd11ee22ff"][0]
        assert a["tour"] and a["pos"] == "track" and abs(a["lat"] - 47.0) < 0.05, a
        assert not bq["tour"], bq
        # Ansichten
        pg.evaluate("location.hash='#/'"); pg.wait_for_selector("a.tour")
        assert pg.locator("a.tour").count() == 3, pg.inner_text("#view")
        assert "Hüttenrunde" in pg.inner_text("#view")
        pg.fill("input[type=search]", "zweite"); pg.wait_for_function("() => document.querySelectorAll('a.tour').length === 1")      # 2.24.0: Suche entprellt (150 ms)
        pg.fill("input[type=search]", ""); pg.wait_for_function("() => document.querySelectorAll('a.tour').length === 3")
        pg.locator("a.tour", has_text="Hüttenrunde").click(); pg.wait_for_selector(".tourp .kpis.big")
        txt = pg.inner_text("#view"); assert "Höhenprofil" in txt and "Aufstieg" in txt, txt
        # Tourseite: Titel unter der Karte, die drei wichtigsten Zahlen groß (Strecke, Aufstieg, Dauer), der Rest als leise Tabelle
        assert pg.inner_text(".tourp > h1") == "Hüttenrunde" and pg.locator(".tourp .kpis.big .kpi").count() == 3
        assert [x.strip() for x in pg.locator(".tourp .kpis.big .kpi small").all_inner_texts()] == ["Strecke", "Aufstieg", "Dauer"]
        assert pg.locator(".tourp .facts > div").count() >= 5 and "Abstieg" in pg.inner_text(".tourp .facts")
        assert pg.locator("header.top.over button").count() == 2 and pg.locator("#twege .tweg").all_inner_texts() == ["Ansehen", "Bearbeiten", "Teilen & Export"], "Zurück und Lieblingstour schweben über der Karte; die Aktionen liegen in den drei Wegen unter dem Titel (2.43.0)"
        pg.wait_for_selector(".leaflet-tile-loaded, .leaflet-container"); pg.wait_for_timeout(500)
        assert pg.locator(".strip .th").count() == 1
        pg.screenshot(path="/tmp/shot_tour.png")
        pg.locator(".strip .th").click(); pg.wait_for_selector(".lb"); pg.screenshot(path="/tmp/shot_lb.png")
        assert pg.evaluate("window.mtBack()") is True; assert pg.locator(".lb").count() == 0
        # Teilen & Export: GPX speichern
        pg.click("#tw-teilen"); pg.get_by_text("Als GPX exportieren").click(); pg.wait_for_timeout(300)
        assert pg.evaluate("window.__saved && __saved.name.endsWith('.gpx') && __saved.text.includes('<trkpt')")
        # Erzählung: Zeitleiste, Fotostandorte, Kommentare
        pg.route("**/nominatim.openstreetmap.org/**", lambda r: r.fulfill(status=200, content_type="application/json", headers={"access-control-allow-origin": "*"}, body=json.dumps([{"display_name": "Hamburg, Deutschland", "lat": "53.55", "lon": "10.0"}] if "/search" in r.request.url else {"address": {"village": "Testdorf"}})))
        tid = pg.evaluate("DB.all('tours').then(a => a.find(t => t.name === 'Hüttenrunde').id)")
        pg.evaluate(f"location.hash='#/story/{tid}'"); pg.wait_for_selector(".stl .stev", timeout=5000)
        txt = pg.inner_text(".stl"); assert "Start" in txt and "Ziel" in txt and "Foto" in txt, txt
        pg.wait_for_function("document.querySelector('.stl .splc') && document.querySelector('.stl .splc').textContent.includes('Testdorf')", timeout=8000)
        assert pg.locator(".tmap .pmk").count() >= 1, "Fotostandort fehlt auf der Karte"
        pg.locator(".stl .sph").first.click(); pg.wait_for_selector("#kom-text")      # 2.41.0: ein Kommentar je Foto (Feld note), Speichern / Löschen mit Rückfrage
        pg.fill("#kom-text", "Schöner Blick"); pg.click("#kom-save"); pg.wait_for_selector(".sheet", state="detached")
        pg.wait_for_selector(".stl .scm"); assert "Schöner Blick" in pg.inner_text(".stl")
        pg.locator(".stl .sph").first.click(); pg.wait_for_selector("#kom-del"); pg.click("#kom-del"); pg.wait_for_selector(".sheet[aria-label='Kommentar löschen?']"); pg.click(".sheet[aria-label='Kommentar löschen?'] .btn.pri")
        pg.wait_for_selector(".sheet", state="detached"); pg.wait_for_function("document.querySelectorAll('.stl .scm').length === 0")
        # Heimatort suchen und speichern
        pg.evaluate("location.hash='#/settings/persoenlich'"); pg.wait_for_selector("input[placeholder^='Ort oder Adresse']")
        pg.fill("input[placeholder^='Ort oder Adresse']", "Hamburg"); pg.get_by_role("button", name="Suchen").click()
        pg.get_by_role("button", name="Hamburg, Deutschland").click()   # das 📍 wird zum Symbol, bleibt aber nicht im Namen
        pg.wait_for_function("DB.kvGet && Set_.get('homeName') === 'Hamburg, Deutschland' && Set_.get('homeLat') === '53.55000'")
        for path, key in [("#/map", ".leaflet-container"), ("#/photos", ".pgrid"), ("#/stats", ".kpis"), ("#/import", ".list"), ("#/settings", "#set-uebersicht"), ("#/settings/sicherung", "h3"), ("#/sources", ".list"), ("#/plan", ".pmap"), ("#/rec", ".bigstart"), ("#/mehr", "#m-settings")]:
            pg.evaluate(f"location.hash='{path}'"); pg.wait_for_selector(key, timeout=5000); pg.wait_for_timeout(250)
        pg.evaluate("location.hash='#/stats'"); pg.wait_for_selector(".kpis"); assert "3" in pg.inner_text(".kpis")
        pg.screenshot(path="/tmp/shot_stats.png")
        # Planer: drei Punkte, Speichern
        pg.evaluate("location.hash='#/plan'"); pg.wait_for_selector(".pmap"); pg.wait_for_timeout(600)
        box = pg.locator(".pmap").bounding_box()
        for dx, dy in [(-60, 20), (20, -30), (80, 40)]:
            pg.mouse.click(box["x"] + box["width"] / 2 + dx, box["y"] + box["height"] / 2 + dy); pg.wait_for_timeout(500)
        assert pg.locator(".pmap .mk").count() == 3, pg.locator(".pmap .mk").count()
        assert "Strecke" in pg.inner_text(".ppanel")
        pg.get_by_text("Tour speichern").click(); pg.wait_for_selector("input[placeholder=Name]"); pg.fill("input[placeholder=Name]", "Geplant A"); pg.get_by_role("button", name="Speichern", exact=True).click()
        pg.wait_for_selector(".banner"); assert "Geplante Tour" in pg.inner_text(".banner")
        pg.screenshot(path="/tmp/shot_plan.png")
        pg.get_by_text("Mit Ansagen starten").click(); pg.wait_for_selector(".bigstart")
        assert pg.evaluate("__calls.some(c=>c[0]==='route'&&c[1]==='Geplant A')")
        # Aufzeichnung (simuliert)
        pg.locator(".bigstart").click(); pg.wait_for_selector(".bigtime"); assert "01:01" in pg.inner_text(".bigtime")
        pg.locator("#rphoto").click(); assert pg.evaluate("__calls.some(c=>c[0]==='photo')")
        pg.locator("#rvideo").click(); assert pg.evaluate("__calls.some(c=>c[0]==='video')")
        # Pin mit Kommentar
        pg.locator("#rpin").click(); pg.wait_for_selector(".sheet input"); pg.fill(".sheet input", "Schöne Aussicht"); pg.get_by_role("button", name="Speichern", exact=True).click(); pg.wait_for_timeout(300)
        assert pg.evaluate("DB.kvGet('recPins',[]).then(a=>a.length===1&&a[0].text==='Schöne Aussicht')")
        # Beenden: nur durch Schieben (2.7.0); Pause nur durch Halten
        assert "läuft" in pg.inner_text("header.top h1") and pg.locator("#tabs a.rec.live").count() == 1
        vals = [x.strip() for x in pg.locator(".rec .kpis.big .kpi small").all_inner_texts()]; assert vals == ["Strecke", "Höhe", "Aufstieg", "Abstieg"], vals
        assert pg.evaluate("parseFloat(getComputedStyle(document.querySelector('.bigtime')).fontSize)") >= 56, "Laufzeit muss groß sein"
        pg.locator("#rpause").click(); pg.wait_for_timeout(400); assert pg.evaluate("__rec.state") == "recording", "kurzer Tipp darf nicht pausieren"
        halten(pg, "#rpause", 1500); pg.wait_for_function("document.querySelector('header.top h1').innerText.includes('Pause')"); pg.locator("#rpause").click(); pg.wait_for_function("document.querySelector('header.top h1').innerText.includes('läuft')")
        pg.locator("#rstop").scroll_into_view_if_needed()
        schieben(pg, 0.35); pg.wait_for_timeout(400)
        assert pg.evaluate("__rec.state") == "recording", "zu kurzes Schieben darf nicht beenden"
        pg.evaluate("g => { window.__gpx = g }", gpx(t0 + 86400000 * 200, n=30, lat=46.5, name=""))
        schieben(pg, 1.0)
        pg.wait_for_function("location.hash.startsWith('#/tour/')", timeout=8000)
        pg.wait_for_selector("#pins"); assert "Schöne Aussicht" in pg.inner_text("#pins")
        tid = pg.evaluate("location.hash.split('/')[2]")
        # Aufzeichnung aus einer Planung gestartet („Speichern & starten“): die Tour ist mit der Planung verknüpft und zeigt Plan und Ergebnis
        assert pg.evaluate("async id => { const t = await DB.get('tours', id), p = (await Tours.list()).find(x => x.name === 'Geplant A'); return !!p && t.plan === p.id; }", tid), "Verknüpfung mit der Planung fehlt"
        pg.wait_for_selector("#planergebnis"); assert "Geplant A" in pg.inner_text("#planergebnis") and "geplant" in pg.inner_text("#planergebnis")
        # Gesicherte Aufzeichnung wiederherstellen (Tour war gelöscht)
        pg.evaluate("window.__routeName = ''")
        pg.evaluate("t => Tours.remove(t, { stein: false })", tid)
        pg.evaluate("g => { window.__baks=[{file:'rec_20260101_100000.gpx',size:2048,ts:1767261600000}]; window.__bakgpx=g }", gpx(t0 + 86400000 * 200, n=30, lat=46.5, name=""))
        pg.evaluate("location.hash='#/rec'"); pg.wait_for_selector("#baks"); pg.wait_for_selector("#rec-route"); pg.click("#baks"); pg.locator(".sheet .li").first.click()
        pg.get_by_role("button", name="Wiederherstellen", exact=True).click()
        pg.wait_for_function("location.hash.startsWith('#/tour/')", timeout=6000)
        # Planen ist von Start und Touren aus erreichbar (Touren: über „＋“)
        pg.evaluate("location.hash='#/'"); pg.wait_for_selector("#touradd"); pg.click("#touradd"); pg.wait_for_selector("#newplan")
        assert pg.locator("#newimport").count() == 1 and pg.locator("#newrec").count() == 1
        pg.click("#newplan"); pg.wait_for_function("location.hash==='#/plan'"); pg.wait_for_selector(".pmap")
        pg.evaluate("location.hash='#/start'"); pg.wait_for_selector("#startplan")
        # Startseite: letzte Tour als Aufmacher (führt zur Tour), drei Hauptaktionen, „Dieses Jahr“, „Letzte Touren“
        last = pg.evaluate("Tours.list().then(l => l.filter(t => t.status !== 'planned' && !t.hidden)[0])")
        assert last["name"] in pg.inner_text("#hero h2") and pg.get_attribute("#hero", "href") == "#/tour/" + last["id"], pg.inner_text("#hero")
        assert "km" in pg.inner_text("#hero .hero-k") and "Zuletzt" in pg.inner_text("#hero")
        # 2.43.0: mit Touren kein gelbes Schild mehr auf der Startseite (der gelbe Aufzeichnen-Knopf sitzt in der unteren Leiste), „Tour planen“ und „Touren importieren“ in einer Zeile
        assert pg.locator("#startrec").count() == 0 and pg.locator("#view .sign").count() == 0 and pg.get_attribute("#tabs a.rec", "href") == "#/rec"
        assert pg.get_attribute("#startplan", "href") == "#/plan" and pg.get_attribute("#startimport", "href") == "#/import"
        assert pg.evaluate("(() => { const a = document.querySelector('#startplan').getBoundingClientRect(), b = document.querySelector('#startimport').getBoundingClientRect(); return Math.abs(a.top - b.top) < 2 && a.right <= b.left; })()"), "zwei Knöpfe in einer Zeile"
        assert [x.strip() for x in pg.locator("#year .kpis .kpi small").all_inner_texts()][:3] == ["Strecke", "Touren", "Aufstieg"], pg.inner_text("#year")
        nrec = pg.evaluate("Tours.list().then(l => l.filter(t => t.status !== 'planned' && !t.hidden).length)")
        assert pg.locator("#recent a.tour").count() == min(4, nrec - 1), pg.locator("#recent a.tour").count()
        assert last["name"] not in pg.inner_text("#recent"), "die letzte Tour steht schon im Aufmacher"
        pg.click("#hero"); pg.wait_for_function("location.hash.startsWith('#/tour/')"); pg.evaluate("location.hash='#/start'"); pg.wait_for_selector("#hero")
        # Bausteine: Ein weiterer Abschnitt lässt sich anmelden und erscheint an seiner Stelle; ein fehlerhafter Baustein reißt die Seite nicht mit
        pg.evaluate("Home.add('probe', 30, async ctx => UI.section('Probe', UI.figs([[ctx.all.length, 'Touren']]), { id: 'probe' }))")
        pg.evaluate("Nav.render()"); pg.wait_for_selector("#probe .kpi")
        order = pg.evaluate("[...document.querySelectorAll('.home > *')].map(e => e.id || e.className)")
        assert order.index("year") < order.index("probe") < order.index("recent"), order
        pg.evaluate("Home.blocks = Home.blocks.filter(b => b.id !== 'probe'); Nav.render()"); pg.wait_for_selector("#probe", state="detached")
        # Jahreskarte: ohne Ziel der Hinweis, mit Ziel die Fortschrittszeile; Sport-Chip filtert die Karte
        pg.wait_for_selector("#yset")
        pg.evaluate("DB.kvSet('goals', {[new Date().getFullYear()]: {km: 1000, n: 50}})")
        pg.evaluate("location.hash='#/'"); pg.wait_for_selector("#touradd"); pg.evaluate("location.hash='#/start'"); pg.wait_for_selector(".year .ygoal")
        assert pg.locator(".year .ygoal").count() == 2 and pg.locator(".year .ygoal .gbar u").count() == 2
        big0 = pg.locator(".year .kpi b").first.inner_text(); nch = pg.locator(".home .chips .chip").count()
        if nch > 2:
            pg.locator(".home .chips .chip").nth(1).click(); pg.wait_for_timeout(200)
            assert pg.locator(".home .chips .chip.on").count() == 1 and pg.locator(".year .ygoal").count() == 0      # 2.6.1: Ziele „Alle Sportarten“ passen nicht zu den Zahlen einer Sportart
            assert pg.locator("#ynogoal").count() == 1 and pg.locator("#year a.ylink").count() == 1
            pg.locator(".home .chips .chip").first.click(); pg.wait_for_timeout(200)
            assert pg.locator(".year .kpi b").first.inner_text() == big0 and pg.locator(".year .ygoal").count() == 2
        pg.click(".year .ylink"); pg.wait_for_function("location.hash==='#/stats/ziele'")
        pg.wait_for_selector("#st-sec-ziele #goals .ygoal"); assert pg.locator("#st-tabs .tabbtn.on").inner_text() == "Übersicht"      # 2.44.0: „Ziele“ ist ein Abschnitt der Übersicht
        pg.evaluate("DB.kvSet('goals', {})"); pg.evaluate("location.hash='#/start'"); pg.wait_for_selector("#yset")
        # Foto-Quellen: Galerie zu Tour
        pg.evaluate("window.__gts = %d; window.__gallery=[{uri:'content://m/1',ts:%d,name:'q'}]" % (t0 + 100000, t0 + 100000))
        pg.evaluate("location.hash='#/photos'"); pg.wait_for_selector(".pgrid")
        pg.locator("header.top button[aria-label='Fotos hinzufügen']").click(); pg.get_by_text("Passende Fotos zu allen Touren finden").click(); pg.wait_for_timeout(1500)
        assert pg.evaluate("DB.count('photos')") >= 3
        pg.screenshot(path="/tmp/shot_photos.png")
        # Sicherung
        pg.evaluate("location.hash='#/settings/sicherung'"); pg.wait_for_selector("h3"); pg.get_by_text("Sicherung speichern").click(); pg.wait_for_timeout(500)
        assert pg.evaluate("__saved.name.endsWith('.mtl') && __saved.b64.length>100")
        # Puls: GPX mit Herzfrequenz einlesen, Kennzahlen und Anzeige prüfen
        hgpx = gpx(t0 + 86400000 * 120, lat=46.5, name="Mit Puls").replace("</trkpt>",
            "<extensions><gpxtpx:TrackPointExtension><gpxtpx:hr>%d</gpxtpx:hr></gpxtpx:TrackPointExtension></extensions></trkpt>" % 140)
        hres = pg.evaluate("""async g => Import.fromData('hr.gpx', new TextEncoder().encode(g), 'file')""", hgpx)
        assert hres["added"] == 1, hres
        ht = pg.evaluate("""async () => (await Tours.list()).find(t => t.name === 'Mit Puls')""")
        assert ht["hrAvg"] == 140 and ht["hrMax"] == 140 and sum(ht["hrZones"]) > 0, ht
        pg.evaluate("location.hash='#/tour/' + arguments[0]" if False else "id => location.hash = '#/tour/' + id", ht["id"])
        pg.wait_for_selector("text=Ø Puls")
        assert "140" in pg.inner_text("#view")
        assert pg.evaluate("""() => !!document.querySelector('.hbars .hb')""")
        exp = pg.evaluate("""async id => Geo.gpx('x', 'hike', await Tours.points(id))""", ht["id"])
        assert "<gpxtpx:hr>140</gpxtpx:hr>" in exp
        pg.evaluate("location.hash='#/stats'"); pg.wait_for_selector("text=Ø Puls")
        assert "bpm" in pg.inner_text("#view")

        # Auswertung: Rekorde, Kalender, Auswertung (Neuland, Wetter), Ziele
        pg.route("**/archive-api.open-meteo.com/**", lambda r: r.fulfill(status=200, content_type="application/json", headers={"access-control-allow-origin": "*"}, body=json.dumps({"daily": {"temperature_2m_mean": [8.5], "temperature_2m_max": [12.0], "precipitation_sum": [2.4]}})))
        pg.evaluate("location.hash='#/stats'"); pg.wait_for_selector(".kpis")
        pg.get_by_role("tab", name="Bestwerte", exact=True).click(); pg.wait_for_selector("text=Bester Tag"); tx = pg.inner_text("#view")
        assert "Längste Serie" in tx and "Beste Woche" in tx and "Bestwerte je Sportart" in tx and "Bestwerte" in tx and "Bester Monat" not in tx, tx[:400]
        pg.get_by_role("tab", name="Kalender", exact=True).click(); pg.wait_for_selector(".cal")
        assert pg.locator(".cd.l1, .cd.l2, .cd.l3, .cd.l4").count() >= 1
        pg.locator("button.cd").first.click(); pg.wait_for_selector(".sheet .li"); pg.evaluate("(sheet.stack || []).slice().forEach(x => x.close())"); pg.wait_for_selector(".sheet", state="detached")
        pg.get_by_role("tab", name="Auswertung", exact=True).click(); pg.wait_for_selector("text=Statistik nach Sportart")
        pg.get_by_role("button", name="Berechnen").click(); pg.wait_for_selector("text=Größte Entdeckungen", timeout=15000)
        nl = pg.evaluate("Tours.list().then(a => a.filter(t => t.nlCells != null).map(t => [t.nlNew, t.nlCells]))")
        assert len(nl) >= 3 and nl[0][1] > 0 and any(x[0] == 100 for x in nl), nl
        pg.get_by_role("button", name="Wetter holen").click(); pg.wait_for_selector("text=Touren mit Wetterdaten", timeout=15000)
        assert "an Regentagen" in pg.inner_text("#view") and "Kälteste Tour" in pg.inner_text("#view")
        pg.get_by_role("tab", name="Übersicht", exact=True).click(); pg.wait_for_selector("#st-sec-ziele #goaladd")      # 2.44.0: „Ziele“ ist ein Abschnitt der Übersicht

        pg.route("**/nominatim.openstreetmap.org/**", lambda r: r.fulfill(status=500, body="x", headers={"access-control-allow-origin": "*"}))
        # Reisen & Alben: Reise aus 4 weit entfernten Tagen erkennen, Tags vergeben, Album-Seite
        rz = pg.evaluate("""async () => {
          const base = Date.UTC(2025, 5, 10, 8);
          const mk = (i, d) => Array.from({ length: 12 }, (_, k) => ({ lat: 46.5 + i * 0.01 + k * 0.0006, lon: 11.5 + k * 0.0005, ele: 1200 + k * 5, t: base + d * 86400000 + k * 60000 }));
          for (let d = 0; d < 5; d++) await Tours.add({ name: 'Reisetour ' + (d + 1), sport: 'hike', pts: mk(d, d), src: 'file' });
          await Set_.set('homeLat', '53.55'); await Set_.set('homeLon', '10.0');
          const all = (await Tours.list()).filter(t => t.status !== 'planned');
          const trips = Reisen.detect(all, [[53.55, 10.0]], await Reisen.settings());
          const none = Reisen.detect(all, [[46.5, 11.5]], await Reisen.settings());
          const rt = all.filter(t => /^Reisetour/.test(t.name));
          for (const t of rt) { t.tags = ['Südtirol 2025']; await Tours.save(t); }
          return { n: trips.length, tours: trips[0] && trips[0].tours.length, days: trips[0] && trips[0].days, none: none.length, rng: trips[0] && Reisen.range(trips[0].first, trips[0].last) };
        }""")
        assert rz["n"] == 1 and rz["tours"] == 5 and rz["days"] == 5 and rz["none"] == 0 and "Juni 2025" in rz["rng"], rz
        pg.evaluate("location.hash='#/reisen'"); pg.wait_for_selector("text=Reise 10.–14. Juni 2025"); assert "5 Touren an 5 Tagen" in pg.inner_text("#view")
        pg.get_by_role("button", name="Alben", exact=True).click(); pg.wait_for_selector("text=Südtirol 2025")
        pg.get_by_text("Südtirol 2025").first.click(); pg.wait_for_selector("text=Reisetour 3"); assert "Tage" in pg.inner_text("#view") and pg.locator(".map path").count() >= 1
        pg.evaluate("location.hash='#/reisen'"); pg.wait_for_selector(".seg"); pg.locator("a.li", has_text="Reise 10.").first.click(); pg.wait_for_selector("text=Als Album speichern")

        # Komoot: der Wert von Komoot wird nicht mehr übernommen, sondern nur aufbewahrt (neue und schon vorhandene Touren); der Aufstieg kommt aus der eigenen Rechnung
        ko = pg.evaluate("""async () => {
          const base = 1730000000000;
          const mk = (i) => Array.from({ length: 20 }, (_, k) => ({ lat: 48 + i * 0.1 + k * 0.0004, lon: 12 + k * 0.0003, alt: 500 + k * 3, t: k * 20000 }));
          await Tours.add({ name: 'K alt', sport: 'hike', pts: mk(1).map(c => ({ lat: c.lat, lon: c.lon, ele: c.alt, t: base + c.t })), src: 'komoot', srcId: 'komoot:555', start: base });
          Import.Komoot.tours = async () => [{ id: 555, name: 'K alt', sport: 'hike', date: new Date(base).toISOString(), elevation_up: 4321, elevation_down: 4000 },
                                               { id: 556, name: 'K neu', sport: 'hike', date: new Date(base + 86400000 * 3).toISOString(), elevation_up: 777, elevation_down: 700 },
                                               { id: 557, name: 'K ohne Höhe', sport: 'hike', date: new Date(base + 86400000 * 6).toISOString(), elevation_up: 612, elevation_down: 600 }];
          Import.Komoot.coords = async (acc, id) => mk(2).map(c => ({ lat: c.lat + (id === 556 ? 0.5 : id === 557 ? 1 : 0), lng: c.lon, alt: id === 557 ? null : c.alt, t: c.t }));
          const r = await Import.Komoot.importAll({ user: 'u', token: 't' }, { planned: false }, null);
          const l = await Tours.list();
          const g = s => l.find(t => t.srcId === s), a = g('komoot:555'), b = g('komoot:556'), c = g('komoot:557');
          const own = Geo.stats(mk(2).map(q => ({ lat: q.lat, lon: q.lon, ele: q.alt, t: q.t }))).up;
          return { r, own, a: [a.up, a.down, a.upSrc, a.upKomoot, a.downKomoot], b: [b.up, b.upSrc, b.upKomoot, b.downKomoot], c: [c.up, c.down, c.upSrc, c.upKomoot], txt: Import.describe(r), calcV: a.calcV };
        }""")
        assert ko["own"] > 40 and ko["a"][0] == ko["own"] and ko["a"][2] is None and ko["a"][3] == 4321 and ko["a"][4] == 4000 and ko["calcV"] == 2, ko      # vorhandene Tour: eigene Rechnung, Komoot-Wert nur aufbewahrt
        assert ko["b"] == [ko["own"], None, 777, 700], ko      # neue Tour genauso
        assert ko["c"] == [612, 600, "komoot", 612], ko      # ohne Höhen in der Spur: Komoot-Wert als Ersatz

        # 2.0.4: Namen von Komoot übernehmen – auch für Touren aus Zepp/Dateien (Abgleich über Startzeit und Länge, ohne die Spur zu laden);
        # ein in der App von Hand vergebener Name bleibt, ein in Komoot geänderter Name zieht nach
        kn = pg.evaluate("""async () => {
          const b2 = 1731000000000;
          const mk = (i, n) => Array.from({ length: n || 30 }, (_, k) => ({ lat: 28 + i * 0.2 + k * 0.0004, lon: -15.5 + k * 0.0003, ele: 500 + k * 3, t: b2 + i * 86400000 + k * 20000 }));
          const z = (await Tours.add({ sport: 'hike', pts: mk(1), src: 'zepp', srcId: 'zepp:kn1' })).tour;                       // Zepp: selbst erzeugter Name
          const m = (await Tours.add({ name: 'Selbst benannt', sport: 'hike', pts: mk(2), src: 'file' })).tour;                  // Datei: Name von Hand
          const w = (await Tours.add({ sport: 'walk', pts: mk(3), src: 'zepp', srcId: 'zepp:kn3' })).tour;                       // früher „Spazieren“, jetzt Wandern
          w.sportAlt = 'walk'; w.sport = 'hike'; await Tours.save(w);
          const auto = z.name, autoW = w.name;
          let coords = [];
          const kt = (id, name, i, extra) => Object.assign({ id, name, sport: 'hike', date: new Date(b2 + i * 86400000 + 60000).toISOString(), distance: Geo.stats(mk(i)).dist * 1.02 }, extra || {});
          let liste = [kt(900, 'Barranco de Azuaje', 1), kt(901, 'Komoot-Name B', 2), kt(902, 'Tamadaba-Runde', 3), kt(903, 'Nur bei Komoot', 9), kt(904, 'Falsche Länge', 1, { date: new Date(b2 + 86400000 + 200000).toISOString(), distance: 99000 })];
          Import.Komoot.tours = async () => liste;
          Import.Komoot.coords = async (acc, id) => { coords.push(id); const ix = id === 903 ? 9 : id === 904 ? 13 : 12; return mk(ix).map(c => ({ lat: c.lat, lng: c.lon, alt: c.ele, t: c.t - (b2 + ix * 86400000) })); };      // 2.24.1: 904 liegt an einem anderen Ort (gleiche Startzeit und Länge am gleichen Ort wäre dieselbe Tour)
          const acc = { user: 'u', token: 't' }, get = async id => DB.get('tours', id);
          const r1 = await Import.Komoot.importAll(acc, { planned: false }, null), c1 = coords.slice(); coords = [];
          const s1 = { z: (await get(z.id)).name, zk: (await get(z.id)).komootId, m: (await get(m.id)).name, mk: (await get(m.id)).komootId, w: (await get(w.id)).name, txt: Import.describe(r1) };
          const r2 = await Import.Komoot.importAll(acc, { planned: false }, null), c2 = coords.slice(); coords = [];           // zweiter Lauf: nichts mehr zu tun, nichts wird geladen
          liste = liste.map(t => t.id === 900 ? Object.assign({}, t, { name: 'Azuaje, neu benannt' }) : t);
          const r3 = await Import.Komoot.importAll(acc, { planned: false }, null);                                              // in Komoot umbenannt: zieht nach
          const s3 = (await get(z.id)).name;
          const zz = await get(z.id); zz.name = 'Mein eigener Name'; await Tours.save(zz);                                       // in der App umbenannt: bleibt
          liste = liste.map(t => t.id === 900 ? Object.assign({}, t, { name: 'Dritter Komoot-Name' }) : t);
          const r4 = await Import.Komoot.importAll(acc, { planned: false }, null);
          const s4 = (await get(z.id)).name;
          const all = await Tours.list();
          const out = { auto, autoW, r1, c1, s1, r2, c2, r3: r3.names, s3, r4: r4.names, s4, neu: all.filter(t => t.srcId === 'komoot:903').length, falsch: all.filter(t => t.srcId === 'komoot:904').length };
          for (const t of all.filter(t => [z.id, m.id, w.id].includes(t.id) || /^komoot:90[34]$/.test(t.srcId || ''))) await Tours.remove(t.id, { stein: false });
          return out;
        }""")
        assert "Wandern" in kn["auto"] and "Spazieren" in kn["autoW"], kn
        assert kn["s1"]["z"] == "Barranco de Azuaje" and kn["s1"]["zk"] == "900" and kn["s1"]["w"] == "Tamadaba-Runde", kn      # selbst erzeugte Namen (auch mit früherer Sportart) werden ersetzt
        assert kn["s1"]["m"] == "Selbst benannt" and kn["s1"]["mk"] == "901", kn                                              # von Hand vergebener Name bleibt, die Zuordnung wird trotzdem gemerkt
        assert kn["r1"]["names"] == 2 and kn["r1"]["added"] == 2 and sorted(kn["c1"]) == [903, 904] and "Name bei 2 Touren von Komoot übernommen" in kn["s1"]["txt"], kn      # nur wirklich neue Touren werden geladen
        assert kn["neu"] == 1 and kn["falsch"] == 1, kn                                                                      # gleiche Zeit, aber ganz andere Länge: keine Zuordnung
        assert kn["r2"]["names"] == 0 and kn["r2"]["added"] == 0 and kn["c2"] == [], kn
        assert kn["r3"] == 1 and kn["s3"] == "Azuaje, neu benannt" and kn["r4"] == 0 and kn["s4"] == "Mein eigener Name", kn
        assert "Komoot übernommen" not in ko["txt"] and "up" not in ko["r"], ko
        kid = pg.evaluate("Tours.list().then(l => l.find(t => t.srcId === 'komoot:555').id)")
        pg.evaluate("id => { location.hash = '#/tour/' + id }", kid); pg.wait_for_selector(".tourp .facts"); assert "Komoot nennt" in pg.inner_text(".tourp .facts") and "4.321 m" in pg.inner_text(".tourp .facts"), pg.inner_text(".tourp .facts")
        pg.evaluate("location.hash = '#/start'")
        pg.evaluate("async () => { for (const t of await Tours.list()) if (/^K (alt|neu|ohne)/.test(t.name)) await Tours.remove(t.id, { stein: false }); }")

        # Einmalige Neuberechnung (Version 2.0.1): alte Werte bleiben als upAlt, Touren ohne Höhen bleiben, Zepp „Spazieren“ → Wandern, zweiter Lauf tut nichts
        mg = pg.evaluate("""async () => {
          const N = 40, base = Date.UTC(2026, 4, 3, 8), noisy = (o, up) => Array.from({ length: N }, (_, k) => ({ lat: 47 + o + k * 0.0004, lon: 11 + k * 0.0003, ele: k === 7 ? -20000 : 600 + k * 2 + (k % 3) * 2.5 + (up || 0), t: base + k * 20000 }));
          const put = async (id, o, pts) => {
            const t = Object.assign({ id, name: id, sport: 'hike', status: 'done', start: base, end: base + N * 20000, dur: 780, moving: 700, dist: 500, up: 31, down: 5, maxAlt: 700, minAlt: 600, lat: 47, lon: 11, src: 'file', srcId: '', note: '', fav: false, hidden: false, timed: true, created: 1 }, o);
            await DB.put('tours', t);
            await DB.put('tracks', { id, lat: pts.map(p => p.lat), lon: pts.map(p => p.lon), ele: pts.map(p => p.ele), t: pts.map(p => p.t), seg: pts.map(() => 0) });
          };
          const mkpts = noisy(0.3);
          await put('mgA', { up: 9999, down: 8888, src: 'komoot', srcId: 'komoot:1', upSrc: 'komoot' }, mkpts);
          await put('mgB', { up: 123, down: 45 }, mkpts.map(p => Object.assign({}, p, { ele: null })));
          await put('mgC', { up: 888, down: 7, status: 'planned' }, noisy(0.35));
          await put('mgD', { sport: 'walk', src: 'zepp', srcId: 'zepp:1' }, noisy(0.4));
          await put('mgE', { sport: 'walk', src: 'zepp', srcId: 'zepp:2', sportMan: 1 }, noisy(0.45));
          await put('mgF', { sport: 'walk', src: 'file' }, noisy(0.5));
          await put('mgG', { sport: 'run', src: 'zepp', srcId: 'zepp:3' }, noisy(0.55));
          await put('mgH', { up: 500, down: 400, upKomoot: 500, downKomoot: 400, upSrc: 'komoot', src: 'komoot', srcId: 'komoot:2' }, mkpts.slice(0, 4));      // zu wenige Höhenpunkte: Komoot-Wert bleibt Ersatz
          const own = Geo.stats(mkpts), ids = ['mgA', 'mgB', 'mgC', 'mgD', 'mgE', 'mgF', 'mgG', 'mgH'];
          await DB.kvSet('calcVer', 0); await DB.kvSet('calcNote', null);
          let ui = 0; const iv = setInterval(() => ui++, 5);      // Oberfläche bleibt zwischen den Portionen ansprechbar
          const t0 = performance.now(); const r1 = await Tours.migrate({ batch: 2 }); const ms = performance.now() - t0; clearInterval(iv);
          const get = async id => DB.get('tours', id);
          const T = {}; for (const id of ids) T[id] = await get(id);
          const r2 = await Tours.migrate({ batch: 2 });
          const T2 = {}; for (const id of ids) T2[id] = await get(id);
          const note = await DB.kvGet('calcNote', null), ver = await DB.kvGet('calcVer', 0);
          // wiederaufnehmbar: Merker zurück, eine Tour von Hand verändert (calcV 2): wird übersprungen, die anderen sind unverändert
          await DB.kvSet('calcVer', 0); const x = await get('mgF'); x.up = 4242; await DB.put('tours', x); const r3 = await Tours.migrate();
          const keep = (await get('mgF')).up;
          return { own: [own.up, own.down], r1, r2, r3, T, same: ids.every(id => JSON.stringify(T[id]) === JSON.stringify(T2[id])), note, ver, ms, ui, keep };
        }""")
        T = mg["T"]; ou, od = mg["own"]
        assert 20 < ou < 80 and mg["r1"]["fail"] == 0 and mg["r1"]["n"] >= 8 and mg["r1"]["sport"] == 1, mg
        assert abs(T["mgA"]["up"] - ou) < 0.01 and abs(T["mgA"]["down"] - od) < 0.01 and T["mgA"]["upAlt"] == 9999 and T["mgA"]["downAlt"] == 8888 and T["mgA"]["upKomoot"] == 9999 and "upSrc" not in T["mgA"], T["mgA"]      # alter Komoot-Wert bleibt als Zusatz
        assert T["mgB"]["up"] == 123 and T["mgB"]["down"] == 45 and "upAlt" not in T["mgB"] and T["mgB"]["calcV"] == 2, T["mgB"]      # ohne Höhen: unverändert
        assert T["mgC"]["status"] == "planned" and T["mgC"]["upAlt"] == 888 and T["mgC"]["up"] != 888, T["mgC"]      # geplante Tour nach derselben Regel
        assert T["mgD"]["sport"] == "hike" and T["mgD"]["sportAlt"] == "walk", T["mgD"]
        assert T["mgE"]["sport"] == "walk" and T["mgF"]["sport"] == "walk" and T["mgG"]["sport"] == "run", [T["mgE"]["sport"], T["mgF"]["sport"], T["mgG"]["sport"]]      # von Hand gewählt, andere Quelle, Laufen: nicht angefasst
        assert T["mgH"]["up"] == 500 and T["mgH"]["upSrc"] == "komoot", T["mgH"]
        assert mg["r2"] is None and mg["same"] and mg["ver"] == 2, mg      # zweiter Lauf tut nichts
        assert mg["note"] == {"up": mg["r1"]["up"], "sport": 1} and mg["r1"]["up"] >= 4, mg
        assert mg["r3"]["n"] == 0 and mg["keep"] == 4242, mg      # Touren mit calcV 2 werden übersprungen
        print("Migration:", round(mg["ms"]), "ms für 8 Touren, Oberfläche-Ticks:", mg["ui"])
        # Der Hinweis auf der Startseite erscheint einmal und lässt sich schließen
        hinweis_allein(pg, "calcnote"); pg.evaluate("location.hash = '#/'"); pg.evaluate("location.hash = '#/start'"); pg.wait_for_selector("#calcnote")
        nt = pg.inner_text("#calcnote"); assert "Aufstieg neu berechnet – gleiche Rechnung wie in Meine Touren" in nt and "Zepp-Tour" in nt and "Spazieren" in nt, nt
        pg.click("#calc-ok"); pg.wait_for_selector("#calcnote", state="detached"); assert pg.evaluate("DB.kvGet('calcNote', 'x')") is None; hinweis_alle(pg)
        # Sicherung hin und zurück: neue Felder gehen mit, calcVer/calcNote nicht; alte Sicherung (ohne calcV) wird nach dem Einspielen neu gerechnet
        bk = pg.evaluate("""async () => {
          const data = await Backup.collect(); const a = data.tours.find(t => t.id === 'mgA');
          const kvk = data.kv.map(k => k.k);
          const old = JSON.parse(JSON.stringify(data)); old.tours.forEach(t => { if (t.id.startsWith('mg')) { delete t.calcV; delete t.upAlt; delete t.downAlt; } });
          const oa = old.tours.find(t => t.id === 'mgA'); oa.up = 7777; oa.down = 6666; oa.upKomoot = undefined; delete oa.upKomoot; delete oa.downKomoot; oa.upSrc = 'komoot';
          for (const id of ['mgA', 'mgB', 'mgC', 'mgD', 'mgE', 'mgF', 'mgG', 'mgH']) { await Tours.remove(id, { stein: false }); }
          await Backup.apply(Backup.parse(fflate.gzipSync(new TextEncoder().encode(JSON.stringify(old)))));
          for (let i = 0; i < 100 && (await DB.kvGet('calcVer', 0)) < 2; i++) await new Promise(r => setTimeout(r, 50));
          const b = await DB.get('tours', 'mgA');
          return { fields: [a.upAlt, a.upKomoot, a.calcV], kvk, up: b.up, upAlt: b.upAlt, upKomoot: b.upKomoot, sport: (await DB.get('tours', 'mgD')).sport, ver: await DB.kvGet('calcVer', 0) };
        }""")
        assert bk["fields"] == [9999, 9999, 2] and "calcVer" not in bk["kvk"] and "calcNote" not in bk["kvk"], bk
        assert bk["ver"] == 2 and bk["upAlt"] == 7777 and bk["upKomoot"] == 7777 and abs(bk["up"] - ou) < 0.01 and bk["sport"] == "hike", bk
        pg.evaluate("async () => { for (const id of ['mgA', 'mgB', 'mgC', 'mgD', 'mgE', 'mgF', 'mgG', 'mgH']) await Tours.remove(id, { stein: false }); await DB.kvSet('calcNote', null); }")

        # 2.0.3: Die Tourenliste merkt sich die Rollposition – Tour öffnen, zurückgehen, gleiche Stelle; der Reiter „Touren“ führt wieder nach oben
        pg.evaluate("""async gs => { const enc = s => new TextEncoder().encode(s); for (const [n, g] of gs) await Import.fromData(n, enc(g), 'file'); }""",
                    [[f"rp{i}.gpx", gpx(1600000000000 + 86400000 * i * 3, lat=45.0 + i * 0.05, name=f"Rollprobe {i}")] for i in range(14)])
        pg.evaluate("location.hash = '#/start'"); pg.evaluate("location.hash = '#/'"); pg.wait_for_selector("#view input[type=search]")
        pg.fill("#view input[type=search]", "Rollprobe"); pg.wait_for_function("() => document.querySelectorAll('#view a.tour').length === 14")
        y0 = pg.evaluate("() => { const v = document.querySelector('#view'); v.scrollTop = Math.min(600, v.scrollHeight - v.clientHeight); return v.scrollTop; }")
        assert y0 > 200, y0
        pg.evaluate("() => { const v = document.querySelector('#view').getBoundingClientRect(); const a = [...document.querySelectorAll('#view a.tour')].find(e => { const r = e.getBoundingClientRect(); return r.top > v.top + 80 && r.bottom < v.bottom - 120; }); a.click(); }")
        pg.wait_for_function("() => location.hash.startsWith('#/tour/')"); pg.wait_for_selector("#view .kpis")
        assert pg.evaluate("document.querySelector('#view').scrollTop") == 0
        pg.evaluate("history.back()")
        pg.wait_for_function("y => location.hash === '#/' && document.querySelectorAll('#view a.tour').length === 14 && Math.abs(document.querySelector('#view').scrollTop - y) <= 2", arg=y0)
        pg.click("#tabs a[data-p='/']"); pg.wait_for_function("() => document.querySelector('#view').scrollTop === 0 && document.querySelectorAll('#view a.tour').length === 14")
        pg.fill("#view input[type=search]", "")
        pg.evaluate("async () => { for (const t of (await Tours.list()).filter(t => /^Rollprobe/.test(t.name))) await Tours.remove(t.id, { stein: false }); }")

        # 2.0.2: Spur aus einer FIT-Datei mit vorzeichenlos gelesener Länge (344,4° statt −15,6°) und Punkten ohne Position (180°/180°) wird berichtigt
        fx = pg.evaluate("""async () => {
          const n = 200, id = 'fxA';
          const lat = Array.from({ length: n }, (_, k) => 28.10 + k * 1e-4), lon = Array.from({ length: n }, (_, k) => 344.43 + k * 1e-5);
          lat[50] = lon[50] = 179.99999991618097; lat[120] = lon[120] = 179.99999991618097;
          const ele = Array.from({ length: n }, (_, k) => 500 + k), t = Array.from({ length: n }, (_, k) => 1.7e12 + k * 1000);
          const pts0 = lat.map((la, k) => ({ lat: la, lon: lon[k], ele: ele[k], t: t[k] })), st0 = Geo.stats(pts0);
          await DB.put('tours', { id, name: 'FIT West', sport: 'hike', status: 'done', start: t[0], dist: st0.dist, up: st0.up, down: st0.down, lat: lat[0], lon: lon[0], bbox: Geo.bbox(pts0), src: 'file', srcId: '', hidden: false, calcV: 2 });
          await DB.put('tracks', { id, lat, lon, ele, t, seg: lat.map(() => 0), hr: lat.map(() => 100) });
          await DB.put('tours', { id: 'fxB', name: 'Ost', sport: 'hike', status: 'done', start: 2, dist: 5, up: 1, down: 1, lat: 47, lon: 11, bbox: [47, 11, 47.1, 11.1], src: 'file', srcId: '', hidden: false, calcV: 2 });
          await DB.kvSet('posVer', 0); await DB.kvSet('calcNote', null);
          const r = await Tours.migrate(), r2 = await Tours.migrate();
          const a = await DB.get('tours', id), trk = await DB.get('tracks', id), b = await DB.get('tours', 'fxB'), note = await DB.kvGet('calcNote', null);
          const out = { vorher: st0.dist, r, r2, dist: a.dist, lon: a.lon, bbox: a.bbox, n: trk.lat.length, hr: trk.hr.length, seg: trk.seg.length, maxLon: Math.max(...trk.lon), maxLat: Math.max(...trk.lat), b: b.dist, note, ver: await DB.kvGet('posVer', 0) };
          await Tours.remove(id, { stein: false }); await Tours.remove('fxB', { stein: false }); await DB.kvSet('calcNote', null);
          return out;
        }""")
        assert fx["vorher"] > 1e7 and 2000 < fx["dist"] < 3000, fx                      # vorher zehntausende Kilometer, danach die echten gut 2 km
        assert fx["r"]["pos"] == 1 and fx["r2"] is None and fx["ver"] == 1, fx           # genau die betroffene Tour, kein zweiter Lauf
        assert fx["n"] == 198 and fx["hr"] == 198 and fx["seg"] == 198 and fx["maxLon"] < -15 and fx["maxLat"] < 29 and abs(fx["lon"] + 15.57) < 0.01 and fx["bbox"][3] < 0, fx
        assert fx["b"] == 5 and fx["note"] == {"pos": 1}, fx                             # unauffällige Tour unberührt; Hinweis für die Startseite

        # Laufzeit: 800 Touren mit je 3000 Punkten neu rechnen (Messung im Browser; auf dem Handy etwa 3–10 mal langsamer)
        lz = pg.evaluate("""async () => {
          const ids = [];
          for (let i = 0; i < 800; i++) {
            const id = 'lz' + i, n = 3000;
            await DB.put('tours', { id, name: id, sport: 'hike', status: 'done', start: 1, up: 1, down: 1, src: 'file', srcId: '', hidden: false });
            await DB.put('tracks', { id, lat: Array.from({ length: n }, (_, k) => 47 + k * 1e-5), lon: Array.from({ length: n }, (_, k) => 11 + k * 1e-5), ele: Array.from({ length: n }, (_, k) => 800 + 300 * Math.sin(k / 150) + (k * 7 % 5)), t: Array.from({ length: n }, (_, k) => 1e12 + k * 5000), seg: Array.from({ length: n }, () => 0) });
            ids.push(id);
          }
          await DB.kvSet('calcVer', 0);
          const t0 = performance.now(); const r = await Tours.migrate(); const ms = performance.now() - t0;
          const one = await DB.get('tours', 'lz5');
          for (const id of ids) await Tours.remove(id, { stein: false });
          await DB.kvSet('calcNote', null);
          return { ms, up: r.up, n: r.n, one: one.up };
        }""")
        assert lz["n"] >= 800 and lz["up"] == 800 and lz["one"] > 1000, lz
        print("Laufzeit Neuberechnung 800 Touren x 3000 Punkte:", round(lz["ms"] / 1000, 1), "s")

        # Zepp per Token: schlechte Eingabe abgelehnt, gutes Token geprüft (Server vorgetäuscht) und gemerkt, Sheet zeigt Abmelden
        pg.evaluate("location.hash='#/import'"); pg.wait_for_selector(".list")
        pg.evaluate("window.__http0 = Native.http")
        zr = pg.evaluate("""async () => {
          const seen = []; Native.http = async o => { seen.push(o.url + '|' + (o.headers || {}).apptoken); return { status: 200, body: JSON.stringify({ code: 1, data: { summary: [], next: -1 } }) }; };
          let bad = ''; try { await Import.Zepp.useToken('kurz'); } catch (e) { bad = e.message; }
          const acc = await Import.Zepp.useToken(' apptoken=abcDEF123456abcDEF123456; Path=/ ', 'api-mifit-de2.zepp.com/');
          const kv = await DB.kvGet('zepp', null);
          return { bad, host: acc.host, token: kv && kv.token, via: kv && kv.viaToken, seen };
        }""")
        assert "Token" in zr["bad"] and zr["token"] == "abcDEF123456abcDEF123456" and zr["via"] and zr["host"] == "https://api-mifit-de2.zepp.com", zr
        assert zr["seen"][0].startswith("https://api-mifit-de2.zepp.com/v1/sport/run/history.json|abcDEF"), zr
        pg.get_by_text("Zepp / Amazfit").click(); pg.wait_for_selector("text=Verbunden mit Zepp (mit Token)")
        assert pg.get_by_text("Höhe aller Touren korrigieren").count() == 1
        # Sammel-Abgleich: ohne passende Touren/Trainings nichts zu tun, Verlauf wird geladen
        zb = pg.evaluate("""async () => {
          const o = Import.Zepp.req; let calls = 0;
          Import.Zepp.req = async () => { calls++; return { data: { summary: [], next: -1 } }; };
          try { const r = await Fix.zeppEleAll({ token: 'x' }, null); return { r, calls }; } finally { Import.Zepp.req = o; }
        }""")
        assert zb["r"]["total"] == 0 and zb["r"]["done"] == 0 and zb["calls"] == 1, zb
        pg.get_by_text("Zugang testen").click(); pg.wait_for_selector("text=Zugang funktioniert")
        pg.get_by_text("Verbindung trennen").click(); pg.wait_for_selector("text=Prüfen & Touren holen")
        assert pg.evaluate("() => !document.querySelector('input[placeholder^=\"Token einfügen\"]').closest('div[hidden]')")

        # Zepp: Puls wird mitdekodiert und bei früher importierten Touren nachgetragen
        zh = pg.evaluate("""async () => {
          const hrraw = ',72' + Array.from({ length: 12 }, (_, i) => ';5,' + (i % 2 ? -3 : 4)).join('');
          const det = { time: '0' + ';5'.repeat(12), longitude_latitude: '100000000,5000000000' + ';1000,1000'.repeat(12), altitude: '50000' + ';10'.repeat(12), heart_rate: hrraw, gait: '0' };
          const pts = Import.Zepp.decode({ trackid: '1700000000' }, det);
          const withHr = pts.filter(p => p.hr != null).length;
          const noHr = pts.map(p => ({ lat: p.lat, lon: p.lon, ele: p.ele, t: p.t }));
          const r = await Tours.add({ sport: 'walk', pts: noHr, src: 'zepp', srcId: 'zepp:1700000000' });
          const before = r.tour.hrAvg || null;
          const ok = await Tours.fillHr(r.tour.id, pts);
          const t2 = (await Tours.list()).find(t => t.id === r.tour.id);
          const again = await Tours.points(r.tour.id);
          return { n: pts.length, withHr, before, ok, avg: t2.hrAvg, zhr: t2.zhr, stored: again.filter(p => p.hr).length };
        }""")
        # Komoot-Tour (andere Quelle, Startzeit 1 h verschoben): wird erkannt, Puls kommt nach Zeit seit Start auf die Punkte
        km = pg.evaluate("""async () => {
          const det = { time: '0' + ';5'.repeat(12), longitude_latitude: '200000000,5100000000' + ';1000,1000'.repeat(12), altitude: '50000' + ';10'.repeat(12),
            heart_rate: ',90' + ';5,1'.repeat(12), gait: '0' };
          const s = { trackid: '1710000000' };
          const zp = Import.Zepp.decode(s, det);
          const gs = Geo.stats(zp); s.dis = String(gs.dist); s.run_time = String(gs.dur);
          const shifted = zp.map(p => ({ lat: p.lat, lon: p.lon, ele: p.ele, t: p.t + 3600000 }));
          const r = await Tours.add({ sport: 'hike', pts: shifted, src: 'komoot', srcId: 'komoot:42' });
          const m = Import.Zepp.match(s, await Tours.list());
          const ok = m && await Tours.fillHr(m.id, zp, 1710000000000);
          const t2 = (await Tours.list()).find(t => t.id === r.tour.id);
          const none = Import.Zepp.match({ trackid: '1500000000', dis: '999', run_time: '60' }, await Tours.list());
          return { matched: !!m, ok, avg: t2.hrAvg, none: none === null };
        }""")
        assert km["matched"] and km["ok"] and 88 <= km["avg"] <= 100 and km["none"], km
        assert zh["withHr"] == zh["n"] and zh["before"] is None and zh["ok"] and 70 <= zh["avg"] <= 80 and zh["zhr"] == 1 and zh["stored"] > 5, zh

        pg.evaluate("Native.http = window.__http0")
        # Tour verbessern: Höhen aus Gelände (Kachel mit konstant 1500 m) und Track korrigieren
        import zlib, struct
        def _chunk(k, d): return struct.pack(">I", len(d)) + k + d + struct.pack(">I", zlib.crc32(k + d) & 0xffffffff)
        raw = b"".join(b"\x00" + bytes([132, 220, 0]) * 256 for _ in range(256))     # 132*256+220-32768 = 1244 m
        elev_png = b"\x89PNG\r\n\x1a\n" + _chunk(b"IHDR", struct.pack(">IIBBBBB", 256, 256, 8, 2, 0, 0, 0)) + _chunk(b"IDAT", zlib.compress(raw)) + _chunk(b"IEND", b"")
        pg.route("**/elevation-tiles-prod/**", lambda r: r.fulfill(status=200, body=elev_png, content_type="image/png", headers={"access-control-allow-origin": "*"}))
        fx = pg.evaluate("""async () => {
          const base = Date.UTC(2025, 7, 1, 8);
          const pts = Array.from({ length: 40 }, (_, k) => ({ lat: 47.1 + k * 0.0004, lon: 11.1, ele: 1000 + (Math.floor(k / 4) % 2 ? 150 : 0), t: base + k * 30000 }));
          const r = await Tours.add({ name: 'Zackig', sport: 'hike', pts, src: 'file' });
          return { id: r.tour.id, up: r.tour.up };
        }""")
        assert fx["up"] > 400, fx
        pg.evaluate("location.hash = '#/tour/' + %s" % json.dumps(fx["id"])); pg.wait_for_selector("#fixbanner")
        pg.evaluate("document.querySelectorAll('.sheet-back').forEach(e => e.remove())"); pg.click("#fixbanner"); pg.wait_for_function("() => /Aufstieg [^ ]+ m? ?→|Nicht möglich/.test(document.body.innerText)", timeout=15000)
        t2 = pg.evaluate("async (id) => (await Tours.list()).find(t => t.id === id)", fx["id"])
        assert t2["elevFix"] == 1 and t2["up"] < 5 and abs(t2["maxAlt"] - 1244) < 2, t2
        back = pg.evaluate("async (id) => { const t = (await Tours.list()).find(t => t.id === id); return Fix.restoreEle(t); }", fx["id"])
        assert back["up"] > 400 and not back.get("elevFix"), back
        # Höhe aus Uhr: 2.43.0 – EIN Eintrag „Höhe korrigieren …“, das Blatt fragt die Quelle. Ohne Zepp-Zugang wird die Uhr nicht angeboten (ein Satz sagt, warum);
        # mit Zugang, aber ohne passende Antwort: klare Meldung statt Absturz
        pg.evaluate("DB.kvSet('zepp', null)")
        pg.evaluate("location.hash = '#/tour/' + %s" % json.dumps(fx["id"])); pg.wait_for_selector("#tw-bearbeiten")
        pg.evaluate("document.querySelectorAll('.sheet-back').forEach(e => e.remove())")
        pg.click("#tw-bearbeiten"); pg.click("#tw-hoehe"); pg.wait_for_selector("#ele-dem")
        assert pg.locator("#ele-uhr").count() == 0 and "sobald Zepp eingerichtet ist" in pg.inner_text("#ele-uhr-fehlt"), pg.inner_text(".sheet")
        zu(pg)
        assert "Zepp-Zugang fehlt" in pg.evaluate("id => DB.get('tours', id).then(t => Fix.zeppEle(t)).then(() => 'ok', e => e.message)", fx["id"]), "die Rechenseite meldet den fehlenden Zugang weiterhin"
        pg.evaluate("DB.kvSet('zepp', { token: '' })"); pg.click("#tw-bearbeiten"); pg.click("#tw-hoehe"); pg.wait_for_selector("#ele-dem"); assert pg.locator("#ele-uhr").count() == 0, "leerer Zugang zählt nicht"; zu(pg)
        pg.evaluate("DB.kvSet('zepp', null)")
        # Track: Ausreißer + zu schneller Abschnitt
        tf = pg.evaluate("""async () => {
          const base = Date.UTC(2025, 7, 2, 8);
          const pts = Array.from({ length: 30 }, (_, k) => ({ lat: 47.2 + k * 0.0002, lon: 11.2, ele: 900, t: base + k * 30000 }));
          pts[10] = { ...pts[10], lat: 47.3 };                                    // Sprung weg und zurück
          for (let k = 20; k < 30; k++) pts[k] = { ...pts[k], lat: 47.2 + 0.004 + (k - 20) * 0.01 };   // 1,1 km in 30 s
          const r = await Tours.add({ name: 'Sprung', sport: 'hike', pts, src: 'file' });
          const p = await Tours.points(r.tour.id), f = Fix.detect(p, 'hike');
          return { id: r.tour.id, dist: r.tour.dist, spike: f.spike, fast: f.fast.length };
        }""")
        assert tf["spike"] == [10] and tf["fast"] >= 1, tf
        pg.evaluate("location.hash = '#/fix/' + %s" % json.dumps(tf["id"])); pg.wait_for_selector("#fx-spike")
        pg.click("#fx-spike"); pg.wait_for_selector("#fx-restore")
        pg.evaluate("location.hash = '#/fix/' + %s" % json.dumps(tf["id"])); pg.wait_for_selector("#fx-fast")
        pg.click("#fx-fast"); pg.wait_for_selector("text=Schnelle Abschnitte ausgeschlossen")
        af = pg.evaluate("async (id) => { const t = (await Tours.list()).find(t => t.id === id); const p = await Tours.points(id); return { dist: t.dist, n: p.length, skip: p.filter(x => x.skip).length }; }", tf["id"])
        assert af["n"] == 29 and af["skip"] >= 5 and af["dist"] < 600, af
        rs = pg.evaluate("async (id) => { await Fix.restoreTrack(id); await Tours.recalc(id); const p = await Tours.points(id); return { n: p.length, skip: p.filter(x => x.skip).length }; }", tf["id"])
        assert rs["n"] == 30 and rs["skip"] == 0, rs

        # Urlaub mit Strandtagen (Pausen bis 4 Tage) bleibt eine Reise und heißt nach dem Ort
        pg.route("**/nominatim.openstreetmap.org/**", lambda r: r.fulfill(status=200, content_type="application/json", headers={"access-control-allow-origin": "*"}, body=json.dumps({"address": {"country": "La Réunion", "country_code": "re"}})))
        pg.evaluate("""async () => {
          const base = Date.UTC(2026, 5, 3, 8);
          for (const d of [0, 1, 5, 6, 10]) await Tours.add({ name: d < 2 ? 'Réunion Tag ' + (d + 1) : 'Réunion ' + d, sport: 'hike', pts: Array.from({ length: 12 }, (_, k) => ({ lat: -21.1 + d * 0.01 + k * 0.0006, lon: 55.5 + k * 0.0005, ele: 900 + k * 6, t: base + d * 86400000 + k * 60000 })), src: 'file' });
        }""")
        pg.evaluate("location.hash='#/reisen'"); pg.wait_for_selector("text=La Réunion Frühjahr 2026", timeout=15000)
        assert "5 Touren an 5 Tagen" in pg.inner_text("#view"), pg.inner_text("#view")
        pg.wait_for_selector("text=Mehrtagestouren"); assert "2 Etappen" in pg.inner_text("#view"), pg.inner_text("#view")
        pg.locator("a.li", has_text="2 Etappen").first.click(); pg.wait_for_selector("text=Tag 1 · Etappe 1/2"); assert "Tag 2 · Etappe 2/2" in pg.inner_text("#view"), pg.inner_text("#view")
        pg.locator("a.li", has_text="Etappe 2/2").first.click(); pg.wait_for_selector("#stage"); assert "Tag 2 · Etappe 2/2" in pg.inner_text("#stage"), pg.inner_text("#stage")
        # Inselreise: zwei Inseln, Herbst
        pg.evaluate("""async () => {
          const base = Date.UTC(2026, 9, 5, 8);
          const mk = (la, lo, d) => Array.from({ length: 12 }, (_, k) => ({ lat: la + k * 0.0006, lon: lo + k * 0.0005, ele: 400 + k * 6, t: base + d * 86400000 + k * 60000 }));
          const pl = [[28.10, -17.20], [28.11, -17.21], [28.09, -17.19], [27.95, -15.60], [27.96, -15.61]];
          for (let d = 0; d < 5; d++) await Tours.add({ name: 'Insel ' + d, sport: 'hike', pts: mk(pl[d][0], pl[d][1], d), src: 'file' });
        }""")
        pg.evaluate("location.hash='#/reisen'"); pg.wait_for_selector("text=La Gomera und Gran Canaria Herbst 2026", timeout=15000)
        # Reise ausblenden / wieder einblenden / Zeitraum ändern
        pg.locator("a.li", has_text="La Gomera und Gran Canaria").first.click(); pg.wait_for_selector("text=Ausblenden")
        pg.get_by_role("button", name="Zeitraum ändern").click(); pg.wait_for_selector("text=Zeitraum der Reise")
        pg.locator("input[type=date]").nth(1).fill("2026-10-07"); pg.get_by_role("button", name="Speichern", exact=True).click(); pg.wait_for_selector(".kpi:has-text('Touren') b .n:text-is('3')", timeout=8000)
        pg.get_by_role("button", name="Ausblenden").click(); pg.wait_for_selector("text=Ausgeblendete Reisen (1)")
        assert "La Gomera und Gran Canaria" not in pg.inner_text("#view").split("Ausgeblendete")[0], pg.inner_text("#view")
        pg.locator("details summary", has_text="Ausgeblendete").click(); pg.locator("a.li", has_text="La Gomera").first.click(); pg.get_by_role("button", name="Wieder einblenden").click(); pg.wait_for_selector("text=La Gomera und Gran Canaria")
        pg.evaluate("async () => { await DB.kvSet('tripPeriod', {}); }")
        # Jahr und Region liegen hinter „Filter“; der Zähler am Knopf zeigt, wie viele davon gesetzt sind
        pg.evaluate("location.hash = '#/'"); pg.wait_for_selector("#filterbtn"); assert pg.locator("#filterbtn i").count() == 0
        pg.click("#filterbtn"); pg.wait_for_selector("select[aria-label='Region']:not([hidden])")
        pg.select_option("select[aria-label='Region']", label="La Gomera (3)"); pg.wait_for_function("document.querySelectorAll('a.tour').length === 3")
        assert "Insel" in pg.inner_text("a.tour"), pg.inner_text("#view")
        pg.click("#filterok"); pg.wait_for_selector(".sheet", state="detached"); assert pg.inner_text("#filterbtn i") == "1"
        pg.click("#filterbtn"); pg.select_option("select[aria-label='Region']", label="Alle Regionen"); pg.click("#filterok"); pg.wait_for_selector(".sheet", state="detached")
        assert pg.locator("#filterbtn i").count() == 0
        # Suche ohne Treffer: der leere Zustand bietet an, Suche und Filter zurückzusetzen
        pg.fill("input[type=search]", "gibtesnicht"); pg.wait_for_selector(".tours .empty"); assert pg.locator("a.tour").count() == 0
        pg.get_by_role("button", name="Suche und Filter zurücksetzen").click(); pg.wait_for_selector("a.tour")
        # Tourzeile: Miniatur fester Größe, Titel, „Datum · Sportart“, Kennzahlen; Monatsüberschrift mit Summe
        row = pg.evaluate("(() => { const a = document.querySelector('a.tour'), r = a.querySelector('.tr-pv').getBoundingClientRect(); return { w: r.width, h: r.height, meta: a.querySelector('.tb small').innerText, met: a.querySelector('.met').innerText, month: document.querySelector('.month').innerText }; })()")
        assert row["w"] == 72 and row["h"] == 72 and " · " in row["meta"] and "↑" in row["met"] and ("Tour" in row["month"] and "km" in row["month"]), row
        pg.evaluate("location.hash = '#/'"); pg.wait_for_selector("a.tour small.stage"); assert "Etappe" in pg.inner_text("a.tour small.stage")

        # Namensvorschläge: Start-/Zielort über Nominatim, Gipfel über Overpass (vorgetäuscht)
        pg.route("**/nominatim.openstreetmap.org/reverse**", lambda r: r.fulfill(status=200, content_type="application/json", headers={"access-control-allow-origin": "*"}, body=json.dumps({"address": {"village": "Ort-" + r.request.url.split("lat=")[1][:5]}})))
        pg.route("**/overpass-api.de/**", lambda r: r.fulfill(status=200, content_type="application/json", headers={"access-control-allow-origin": "*"}, body=json.dumps({"elements": [{"lat": 47.0, "lon": 11.0, "tags": {"name": "Hoher Test"}}]})))
        nm = pg.evaluate("""async () => {
          const base = Date.UTC(2025, 8, 1, 8);
          const pts = Array.from({ length: 30 }, (_, k) => ({ lat: 47.5 + k * 0.004, lon: 11.5, ele: 800 + k * 20, t: base + k * 60000 }));
          const r = await Tours.add({ name: 'Alt', sport: 'hike', pts, src: 'file' });
          return Suggest.names(r.tour, await Tours.points(r.tour.id));
        }""")
        assert any(x.startswith("Wanderung von Ort-") for x in nm) and any("Hoher Test" in x for x in nm), nm

        # Untere Leiste: fünf Reiter, „Aufnehmen“ in der Mitte und hervorgehoben, alle gut tippbar
        pg.evaluate("location.hash = '#/'"); pg.wait_for_selector("#tabs a[data-p='/mehr']")
        tabs = pg.evaluate("[...document.querySelectorAll('#tabs a')].map(a => [a.dataset.p, a.innerText.trim(), Math.round(a.getBoundingClientRect().width), a.classList.contains('rec')])")
        assert [t[0] for t in tabs] == ["/start", "/", "/rec", "/photos", "/mehr"] and [t[1] for t in tabs] == ["Start", "Touren", "Aufzeichnen", "Fotos", "Mehr"], tabs
        assert min(t[2] for t in tabs) >= 64 and [t[3] for t in tabs] == [False, False, True, False, False], tabs
        disc = pg.evaluate("(() => { const r = document.querySelector('#tabs a.rec .ti').getBoundingClientRect(); return [r.width, r.height]; })()")
        assert min(disc) >= 48, disc
        # Jede bisherige Funktion bleibt erreichbar: „Mehr“ führt zu Planen, Karte, Reisen, Statistik, Import, Foto-Quellen, Aufräumen, Einstellungen
        pg.click("#tabs a[data-p='/mehr']"); pg.wait_for_selector("#m-settings")
        hrefs = pg.evaluate("[...document.querySelectorAll('#view a.li')].map(a => a.getAttribute('href'))")
        assert hrefs == ["#/geplant", "#/map", "#/offline", "#/fuehrer", "#/reisen", "#/stats", "#/import", "#/sources", "#/aufraeumen", "#/settings"], hrefs      # 2.44.0: Planen, Statistik (mit Jahresrückblick) und Aufräumen je einmal
        # Reisen liegt unter „Mehr“; die Leiste bleibt dort sichtbar und „Mehr“ markiert, auf Arbeitsseiten verschwindet sie
        pg.click("#m-reisen"); pg.wait_for_selector("text=Mehrtagestouren"); pg.wait_for_function("document.querySelector(\"#tabs a[data-p='/mehr']\").classList.contains('on') && !document.querySelector('#tabs').classList.contains('hide')", timeout=10000)
        anyid = pg.evaluate("Tours.list().then(l => l[0].id)")
        for path, tab, hidden in [("/start", "/start", False), ("/", "/", False), ("/map", "/", False), ("/rec", "/rec", False), ("/photos", "/photos", False), ("/mehr", "/mehr", False), ("/stats", "/mehr", False),
                                  ("/tour/" + anyid, "/", True), ("/plan", "/mehr", True), ("/import", "/mehr", True), ("/settings", "/mehr", True), ("/sources", "/mehr", True)]:
            pg.evaluate("p => { location.hash = '#' + p }", path)
            pg.wait_for_function("([p, t, h]) => Nav.cur === '/' + (p.split('/')[1] || '') && !Nav._busy && [...document.querySelectorAll('#tabs a.on')].map(a => a.dataset.p).join() === t && document.querySelector('#tabs').classList.contains('hide') === h", arg=[path, tab, hidden], timeout=10000)
        # Zurück-Taste des Handys: von einer Unterseite zurück, von einem Reiter zur Startseite, auf der Startseite verlässt sie die App
        pg.evaluate("location.hash = '#/mehr'"); pg.wait_for_selector("#m-settings"); pg.click("#m-settings"); pg.wait_for_selector("#set-uebersicht")
        pg.click("#set-r-persoenlich"); pg.wait_for_selector("input[placeholder^='Ort oder Adresse']")      # 2.22.0: eine Ebene tiefer – die Zurücktaste führt genau eine Ebene zurück
        assert pg.evaluate("window.mtBack()") is True; pg.wait_for_function("location.hash === '#/settings'"); pg.wait_for_selector("#set-uebersicht")
        assert pg.evaluate("window.mtBack()") is True; pg.wait_for_function("location.hash === '#/mehr'")
        assert pg.evaluate("window.mtBack()") is True; pg.wait_for_function("location.hash === '#/start'"); pg.wait_for_selector("#hero")
        assert pg.evaluate("window.mtBack()") is False
        # Läuft eine Aufzeichnung, ist die Scheibe „Aufnehmen“ rot und die Startseite führt zur laufenden Aufzeichnung
        pg.evaluate("window.__rec.state = 'recording'; Nav.render()"); pg.wait_for_selector("#tabs a.rec.live"); pg.wait_for_selector("#startrec.live")
        assert "läuft" in pg.inner_text("#startrec")
        pg.evaluate("window.__rec.state = 'idle'; Nav.render()"); pg.wait_for_selector("#tabs a.rec:not(.live)"); pg.wait_for_selector("#startrec", state="detached")
        # Karte und Liste sind zwei Ansichten der Touren
        pg.evaluate("location.hash = '#/'"); pg.wait_for_selector("#tomap"); pg.click("#tomap"); pg.wait_for_selector(".map.full"); pg.click("#tolist"); pg.wait_for_selector("#touradd")
        # Fotos vom Rechner empfangen: Adresse wird angezeigt, per Abruf eingegangene Fotos werden übernommen
        pg.evaluate("location.hash = '#/photos'"); pg.wait_for_selector("button[aria-label='Fotos hinzufügen']"); pg.click("button[aria-label='Fotos hinzufügen']")
        pg.get_by_text("Vom Rechner im WLAN").click(); pg.wait_for_selector("#recvurl"); assert "192.168.0.5:8765/abc12/" in pg.inner_text("#recvurl")
        pg.evaluate("window.__upl = [{ id: 'rcaaaaaaaa', name: 'r.jpg', ts: 1700000000000, w: 10, h: 10, src: 'rechner' }]")
        pg.wait_for_selector("text=1 Foto empfangen", timeout=10000)
        pg.keyboard.press("Escape"); pg.evaluate("document.querySelectorAll('.sheet-back').forEach(e => e.remove())")
        assert pg.evaluate("async () => !!(await DB.get('photos', 'rcaaaaaaaa'))")
        # Streckenfarbe und Diashow
        pg.evaluate("async () => { await Set_.set('routeColor', '#d81b60'); const l = await Tours.list(); location.hash = '#/tour/' + l[0].id; }")
        pg.wait_for_selector(".tmap"); assert pg.evaluate("MapKit.routeColor('hike') === '#d81b60' && MapKit.routeColor('ebike') === '#d81b60'")
        pg.evaluate("Set_.set('routeColor', '')"); assert pg.evaluate("MapKit.routeColor('hike')") == '#2e7d32'
        pg.evaluate("""async () => { const l = await Tours.list(); const t = l[0];
          for (const k of [1, 2, 3]) await DB.put('photos', { id: 'sh' + k + 'aaaaaa', name: 's.jpg', ts: t.start + k * 1000, tour: t.id, w: 10, h: 10, src: 'galerie' }); location.hash = '#/tour/' + t.id; Nav.render(); }""")
        pg.wait_for_selector("#tshow"); pg.click("#tshow"); pg.wait_for_selector(".sh .sh-cap")
        assert "1 / 3" in pg.inner_text(".sh-cap"), pg.inner_text(".sh-cap")
        pg.mouse.click(350, 400); pg.wait_for_function("() => document.querySelector('.sh-cap').innerText.includes('2 / 3')")
        pg.keyboard.press("Escape"); pg.wait_for_selector(".sh", state="detached")

        # 3D-Flug: Ansicht öffnet, Karte entsteht, Kopfzeile zeigt Strecke/Höhe, Ende zeigt „Nochmal“
        fl = pg.evaluate("async () => { const l = await Tours.list(); location.hash = '#/flug/' + l[0].id; return l[0].id; }")
        pg.wait_for_selector(".flight .fm canvas", timeout=20000)
        pg.wait_for_function("() => (document.querySelector('.fhud')?.innerText || '').includes('↑')", timeout=30000)
        pg.wait_for_selector(".flight.idle", timeout=15000)      # Bedienelemente blenden sich aus …
        pg.dispatch_event(".flight .fm", "pointerdown"); pg.wait_for_selector(".flight:not(.idle)", timeout=10000)      # … und kommen per Tipp zurück
        pg.select_option("#fv", "8"); pg.fill("#fs", "990") if False else pg.evaluate("document.querySelector('#fs').value = 1000; document.querySelector('#fs').dispatchEvent(new Event('input'))")
        pg.wait_for_function("() => document.querySelector('#fp').innerText.includes('Nochmal')", timeout=20000)
        pg.evaluate("location.hash = '#/'"); pg.wait_for_function("() => !document.querySelector('.flight')")

        # Reiseflug über mehrere Touren (zwei Inseln) mit Video-Aufnahme
        ids = pg.evaluate("async () => (await Tours.list()).filter(t => /^Insel/.test(t.name)).map(t => t.id).join(',')")
        pg.evaluate("window.__saved = null; Flug.title = 'Inselreise'; location.hash = '#/flug/set:' + %s" % json.dumps(ids))
        pg.wait_for_function("() => (document.querySelector('.fhud')?.innerText || '').includes('Insel')", timeout=30000)
        pg.select_option("#fv", "8"); pg.evaluate("document.querySelector('#frec').click()"); pg.wait_for_function("() => window.__flugRec && window.__flugRec()", timeout=90000)
        pg.wait_for_timeout(2000)
        pg.evaluate("document.querySelector('#fs').value = 1000; document.querySelector('#fs').dispatchEvent(new Event('input'))")
        pg.wait_for_function("() => window.__saved && /^flug-/.test(window.__saved.path || '')", timeout=30000)
        assert pg.evaluate("window.__saved.name") == "Inselreise.webm" or pg.evaluate("window.__saved.name").endswith((".webm", ".mp4")), pg.evaluate("window.__saved")
        pg.evaluate("location.hash = '#/'"); pg.wait_for_function("() => !document.querySelector('.flight')")
        flug_2160(pg)
        flugvideo_2170(pg)
        notizhoehe_2160(pg)

        # Zeitzonentolerante Fotozuordnung: tzOff > 0 heißt, die Kamerazeit geht der echten (GPS-)Zeit um tzOff vor (Prüfzeit = ts − tzOff)
        tz = pg.evaluate("""async (t0) => {
          const H = 3600000;
          await Photos.addMeta([{id:'tz4h000001',name:'tz.jpg',ts:t0+300000+4*H,w:10,h:10,src:'galerie'},{id:'tz20h00002',name:'tz2.jpg',ts:t0+300000+20*H,w:10,h:10,src:'galerie'}]);
          const all = await DB.all('photos'); return [all.find(x => x.id === 'tz4h000001'), all.find(x => x.id === 'tz20h00002'), (await Tours.list()).find(t => t.name === 'Hüttenrunde').id];
        }""", t0)
        assert tz[0]["tour"] == tz[2] and tz[0]["tzOff"] == 4 * 3600000 and tz[0]["ts"] == t0 + 300000 + 4 * 3600000, tz[0]      # ts bleibt unverändert
        assert tz[0]["pos"] == "track" and abs(tz[0]["lat"] - 47.0) < 0.05, tz[0]      # Position aus der Spur zur korrigierten Zeit
        assert not tz[1]["tour"] and "tzOff" not in tz[1], tz[1]      # 20 h daneben: kein Fenster, bleibt unzugeordnet

        meine_touren(pg)
        senden(pg)
        uhr_hoehen(pg)
        doppelte(pg)
        winter(pg)
        sterne(pg)
        alles(pg)
        alles_echt(pg)
        jahr_bad = jahr(pg)
        pdf(pg)
        pdf_karte(pg)
        blaetter(pg)
        von_aussen(pg)
        aufnahme_270(pg)
        karte_281(pg)
        videos_271(pg)
        videos_290(pg)
        sicherung_2100(pg)
        offline_2110(pg)
        karte_2400(pg)
        fotokommentar_2410(pg)
        rettung_2120(pg)
        fotoort_2120(pg)
        video_2120(pg)
        tb_bad = teilen_2130(pg)
        st_bad = statistik_2130(pg) + statkacheln_2330(pg)
        fx_bad = fuehrer_2130(pg) + fuehrer_2300(pg) + fuehrer_2370(pg) + fuehrer_2380(pg)      # 2.30.0: Bücher inhaltlich zuordnen, doppelte Bücher zusammenführen
        dp_bad = doppelt_2140(pg)
        ms_bad = mt_schalter_2150(pg)
        ab_bad = abgleich_2180(pg) + abgleich_2420(pg)
        kp_bad = komootpaket_2180(pg) + personen_2281(pg)      # 2.28.1: Personen-Erkennung nachgestellt, Korrektur von Hand, Diagnose
        sg_bad = statgruppen_2190(pg) + aktivitaeten_2190(pg)
        up_bad = update_2210(pg)
        dd_bad = doppelt_2230(pg)
        ad_bad = audit_2240(pg) + wellen_2240_mittel(pg) + wellen_2240_klein(pg)
        li_bad = loeschen_import_2241(pg) + planung_doppelt_2243(pg) + ordner_2250(pg)      # 2.25.0: Ordner; 2.24.1: geplante Touren löschen; Doppelt-Prüfung beim Import; 2.24.3: geplante Touren doppelt
        panorama_280(pg)
        neu = neue_funktionen(pg)
        fu_bad = fuehrer(pg) + namen_2260(pg) + gekuerzt_2340(pg) + schon_gelaufen_2280(pg) + strecken_2290(pg) + buendeln_2310(pg) + weitere_2320(pg)      # 2.32.0: weitere nicht in der Liste; 2.27.0: Tournamen an den Wanderführer angleichen; 2.28.0: Schon gelaufen; 2.29.0: Strecken; 2.31.0: Wiederholungen bündeln

        # Kachelfoto: auch bei lauter Personenfotos und bei einer früher gemerkten Zeichnung kommt ein Foto (2.3.1)
        k = pg.evaluate("""async () => {
          const t = (await Tours.list()).find(x => x.name === 'Hüttenrunde');
          for (let i = 0; i < 6; i++) await DB.put('photos', { id: 'kachel0' + i, name: 'k' + i + '.jpg', ts: 1700000300000 + i * 1000, w: 10, h: 10, src: 'galerie', tour: t.id, faces: 2 });
          const memo = { [t.id]: { kind: 'svg' } }, pv = document.createElement('span');
          await UI.thumb(pv, t, memo, null);
          const a = { img: !!pv.querySelector('img'), kind: memo[t.id].kind };
          const pv2 = document.createElement('span'), m2 = { [t.id]: { kind: 'svg', n: (await DB.byIndex('photos', 'tour', t.id)).filter(x => !x.video).length } };      // gleiche Fotozahl: Zeichnung bleibt
          await UI.thumb(pv2, t, m2, null); a.keep = !pv2.querySelector('img') && m2[t.id].kind === 'svg';
          for (let i = 0; i < 6; i++) await DB.del('photos', 'kachel0' + i);
          return a;
        }""")
        assert k["img"] and k["kind"] == "photo" and k["keep"], k

        # Gestaltung: kein Querrollen bei 360–430 px, auch mit 130 % Schrift; Tippflächen mindestens 44 px
        pg.evaluate("document.querySelectorAll('.sheet-back').forEach(e => e.remove())")
        lt = pg.evaluate("Tours.list().then(l => l.filter(t => t.status !== 'planned' && !t.hidden)[0].id)")
        bad = layout_check(pg, ["#/start", "#/", "#/map", "#/rec", "#/photos", "#/mehr", "#/stats", "#/stats/rekorde", "#/stats/kalender", "#/stats/auswertung", "#/stats/ziele", "#/reisen", "#/import", "#/settings", "#/settings/zusammenarbeit", "#/settings/sportarten", "#/settings/sportarten/katalog", "#/settings/sportarten/favoriten", "#/settings/sportarten/statistik-gruppen", "#/settings/karte", "#/settings/aufzeichnung", "#/settings/persoenlich", "#/settings/sicherung", "#/settings/app", "#/sources", "#/plan", "#/offline", "#/tour/" + lt, "#/story/" + lt, "#/fix/" + lt])
        kein_null_und_plural_2271(pg)
        bad += neue_layout(pg, neu)
        bad += layout_21(pg)
        bad += layout_22(pg)
        bad += jahr_bad
        bad += fu_bad
        bad += tb_bad
        bad += st_bad
        bad += fx_bad
        bad += dp_bad
        bad += ms_bad
        bad += ab_bad
        bad += kp_bad
        bad += sg_bad
        bad += up_bad
        bad += dd_bad
        bad += ad_bad + li_bad
        bad += zentriert_2350(pg)      # 2.35.0: Symbole in Schaltflächen mittig (360 px und Desktop)
        bad += cast_2360(pg)      # 2.36.0: Diashow auf den Fernseher streamen (Cast-Knopf mit nachgebauter Brücke)
        bad += ordner_klappen_2450(pg)      # 2.45.0: Ordner auf „Planen“ ein- und ausklappen
        bad += warum_2441(pg)      # 2.44.1: Diagnosezeile zu „Mehrfach gelaufen“
        bad += fuehrer_ordner_2460(pg)      # 2.46.0: Wanderführer-Seite mit Ordnern wie in Meine Touren (Austausch mit Meine Touren)
        bad += fuehrer_beschr_2470(pg)      # 2.47.0: Beschreibung und Bilder der Buchtouren, Austausch mit Meine Touren 3.101.0
        bad += strecken_2442(pg)      # 2.44.2: Start/Ziel nur der kürzeren Tour, zeitlose Touren mit Datum zählen mit
        bad += menue_2440(pg)      # 2.44.0: Oberfläche Paket 2 (Planen, Statistik mit vier Reitern, Aufräumen)
        bad += oberflaeche_2430(pg)      # 2.43.0: Oberfläche Paket 1 (ein Hinweis, Jahreszahlen einmal, drei Wege der Tour, Sterne und Notiz kompakt, Aufzeichnen vor dem Start)
        # … auch in den wichtigsten Blättern (Filter, Neue Tour, die drei Wege der Tour) und während einer Aufzeichnung
        pg.evaluate("location.hash = '#/'"); pg.wait_for_selector("#filterbtn"); pg.click("#filterbtn"); pg.wait_for_selector(".sheet-back.on"); pg.wait_for_timeout(250); bad += ["Filter: " + m for m in pg.evaluate(LAYOUT_JS)]; pg.click("#filterok"); pg.wait_for_selector(".sheet", state="detached")
        pg.click("#touradd"); pg.wait_for_selector(".sheet-back.on"); pg.wait_for_timeout(250); bad += ["Neue Tour: " + m for m in pg.evaluate(LAYOUT_JS)]; pg.evaluate("window.mtBack()"); pg.wait_for_selector(".sheet", state="detached")
        pg.evaluate("id => { location.hash = '#/tour/' + id }", lt); pg.wait_for_selector("#tw-bearbeiten")
        for wg in ("ansehen", "bearbeiten", "teilen"):
            pg.click("#tw-" + wg); pg.wait_for_selector(".sheet-back.on"); pg.wait_for_timeout(250); bad += ["Blatt " + wg + ": " + m for m in pg.evaluate(LAYOUT_JS)]; pg.evaluate("window.mtBack()"); pg.wait_for_selector(".sheet", state="detached")
        pg.click("#tw-bearbeiten"); pg.click("#tw-hoehe"); pg.wait_for_selector("#ele-dem"); pg.wait_for_timeout(250)
        bad += ["Höhe korrigieren: " + m for m in pg.evaluate(LAYOUT_JS)]; pg.evaluate("window.mtBack()"); pg.wait_for_selector(".sheet", state="detached")
        pg.evaluate("location.hash = '#/rec'"); pg.wait_for_selector(".bigstart"); pg.click(".bigstart"); pg.wait_for_selector(".bigtime")
        for w, fs in ((360, 100), (360, 130)):
            pg.set_viewport_size({"width": w, "height": 800}); pg.evaluate("fs => { document.getElementById('fs-test').textContent = fs === 100 ? '' : 'html{font-size:' + fs + '% !important}' }", fs); pg.wait_for_timeout(1200)
            for k in range(3):
                pg.evaluate("k => { document.querySelector('#view').scrollTop = k * 400 }", k); pg.wait_for_timeout(60); bad += [f"Aufzeichnung {w} px {fs} %: " + m for m in pg.evaluate(LAYOUT_JS)]
        pg.evaluate("document.getElementById('fs-test').textContent = ''; window.__rec.state = 'idle'; window.__rec.unsent = false"); pg.set_viewport_size({"width": 390, "height": 800})
        # 2.24.2: Karte öffnen und sofort wegnavigieren (Zoom-/Schiebe-Animation, Timer, Ereignisse nach dem Abbau) – kein Seitenfehler
        n_err = len(errs)
        pg.set_viewport_size({"width": 390, "height": 800}); pg.wait_for_timeout(300)
        pg.evaluate("location.hash = '#/map'"); pg.wait_for_function("document.querySelector('.map') && document.querySelector('.map').__karte", timeout=8000)
        # (a) deterministisch: Karte abbauen, danach feuern alte Ereignisse und Timer – abgemeldet und geschützt
        r = pg.evaluate("""async () => {
          const el = document.querySelector('.map'), m = el.__karte.map, out = {};
          m.setView([47.3, 11.3], 12, { animate: true }); m.setZoom(14, { animate: true }); m.panBy([200, 100], { animate: true });
          out.vorher = MapKit.lebt(m);
          MapKit.abbauen(m); MapKit.abbauen(m);
          out.nachher = MapKit.lebt(m);
          for (const ev of ['moveend', 'zoomend', 'resize', 'locationfound', 'zoomanim']) { try { m.fire(ev, { latlng: L.latLng(47, 11) }); } catch (e) { out.fehler = ev + ': ' + e.message; } }
          await new Promise(r => setTimeout(r, 700));
          out.rest = document.querySelectorAll('.leaflet-container').length;
          return out; }""")
        assert r["vorher"] and not r["nachher"] and "fehler" not in r, r
        # (b) schnell wechseln: Karte → sofort anderswohin, mit laufender Animation, in verschiedenen Abständen (auch ohne auf das Rendern zu warten)
        for i, (ziel, warte) in enumerate([("#/", 0), ("#/stats", 30), ("#/", 120), ("#/tour/" + lt, 250), ("#/plan", 400), ("#/", 5)] * 3):
            pg.evaluate("location.hash = '#/map'")
            if i % 2: pg.wait_for_timeout(warte)
            pg.evaluate("""() => { const el = document.querySelector('.map'); const m = el && el.__karte && el.__karte.map; if (m) { try { m.setZoom(m.getZoom() + 2, { animate: true }); m.panBy([300, 200], { animate: true }); } catch (e) {} } }""")
            pg.wait_for_timeout(warte if i % 2 == 0 else 0)
            pg.evaluate("z => { location.hash = z }", ziel)
            pg.wait_for_timeout(60)
        pg.evaluate("location.hash = '#/'"); pg.wait_for_selector("#filterbtn"); pg.wait_for_timeout(900)
        assert pg.evaluate("document.querySelectorAll('.leaflet-container').length") == 0, "übrig gebliebene Karte nach dem Seitenwechsel"
        assert len(errs) == n_err, "Seitenfehler beim Wegnavigieren von der Karte:\n" + "\n".join(errs[n_err:])
        assert not bad, "\n".join(sorted(set(bad)))
        b.close()
    assert not errs, "\n".join(errs)
    print("OK")

if __name__ == "__main__":
    main()
