"""Prüft die Lesbarkeit (WCAG-Kontrast) in Hell und Dunkel: alle Knöpfe, Chips, Links und Felder mit 4,5 : 1,
dazu jeden sichtbaren Text (große Schrift ab 24 px bzw. 18,66 px fett mit 3 : 1). Aufruf: python tests/audit_kontrast.py [--fail]"""
import json, socketserver, sys, threading, os
sys.path.insert(0, os.path.dirname(__file__))
from playwright.sync_api import sync_playwright
import test_web as T

JS = """() => {
  const parse = c => { const m = c.match(/rgba?\\(([^)]+)\\)/); if (!m) return null; const p = m[1].split(/[ ,\\/]+/).filter(Boolean).map(Number); return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 }; };
  const lum = c => { const f = v => { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }; return .2126 * f(c.r) + .7152 * f(c.g) + .0722 * f(c.b); };
  const over = (top, bot) => ({ r: top.r * top.a + bot.r * (1 - top.a), g: top.g * top.a + bot.g * (1 - top.a), b: top.b * top.a + bot.b * (1 - top.a), a: 1 });
  /* Hintergrund: eigene Fläche oder eine vollflächige ::before-Fläche (so ist das Wegweiserschild gebaut) */
  const layer = e => { const c = parse(getComputedStyle(e).backgroundColor); if (c && c.a > 0) return c;
    const p = getComputedStyle(e, '::before'); if (p.content !== 'none' && p.position === 'absolute' && p.top === '0px' && p.bottom === '0px' && p.left === '0px' && p.right === '0px') { const q = parse(p.backgroundColor); if (q && q.a > 0) return q; } return null; };
  const bgOf = el => { const layers = []; for (let e = el; e; e = e.parentElement) { const c = layer(e); if (c) { layers.push(c); if (c.a >= 1) break; } } let base = { r: 255, g: 255, b: 255, a: 1 }; for (let i = layers.length - 1; i >= 0; i--) base = over(layers[i], base); return base; };
  const out = [], seen = new Set();
  const check = (el, kind) => {
    if (seen.has(el)) return; seen.add(el);
    if (el.closest('.leaflet-container, .hero.pic, .lb, .sh, .flight, .sph')) return;      // Schrift auf Karten und Bildern: eigene dunkle Unterlage, hier nicht messbar
    const r = el.getBoundingClientRect(); if (r.width < 4 || r.height < 4) return;
    const cs = getComputedStyle(el); if (cs.visibility === 'hidden' || cs.display === 'none' || +cs.opacity === 0) return;
    for (let e = el.parentElement; e; e = e.parentElement) { const c = getComputedStyle(e); if (c.display === 'none' || c.visibility === 'hidden' || +c.opacity === 0) return; }
    const txt = kind === 'text' ? [...el.childNodes].filter(n => n.nodeType === 3).map(n => n.nodeValue).join(' ').trim() : (el.value && el.tagName === 'INPUT' ? '' : (el.innerText || '')).trim();
    if (!txt && el.tagName !== 'SELECT') return;
    const fg0 = parse(cs.color); if (!fg0) return;
    const bg = bgOf(el), fg = over(fg0, bg);
    const L1 = lum(fg), L2 = lum(bg), ratio = (Math.max(L1, L2) + .05) / (Math.min(L1, L2) + .05);
    const dis = el.disabled || el.getAttribute('aria-disabled') === 'true';
    const px = parseFloat(cs.fontSize), big = px >= 24 || (px >= 18.66 && +cs.fontWeight >= 700);      // große Schrift: 3 : 1 genügt (WCAG)
    if (ratio < (kind === 'text' && big ? 3 : 4.5)) out.push({ ratio: Math.round(ratio * 100) / 100, txt: txt.slice(0, 30), cls: (el.className && el.className.baseVal === undefined ? el.className : '') + '|' + el.tagName + (kind === 'text' ? ' (Text)' : ''), fg: cs.color, bg: `rgb(${Math.round(bg.r)},${Math.round(bg.g)},${Math.round(bg.b)})`, dis });
  };
  document.querySelectorAll('button, a:not(.leaflet-marker-icon), .btn, .chip, [role=button], label.sw, summary, select, input:not([type=checkbox]):not([type=radio])').forEach(el => { if (!el.closest('.leaflet-marker-icon')) check(el, 'ctl'); });
  /* dazu jeder sichtbare Text: Überschriften, Kennzahlen, Etiketten, Fließtext */
  document.querySelectorAll('#view *, #tabs *, .sheet *, #toast').forEach(el => { if ([...el.childNodes].some(n => n.nodeType === 3 && n.nodeValue.trim())) check(el, 'text'); });
  return out;
}"""

def ruhe(pg, timeout=15000):
    """Seite ist zur Ruhe gekommen: kein Neuaufbau mehr (Nav._busy), keine laufende Ein-/Ausblend-Animation (sonst würde ein halb eingeblendeter Text als Kontrastfehler gemessen) und zwei Frames.
    Ersetzt feste Pausen von 400–700 ms: unter Last war das zu kurz (Messung mitten im Aufbau), auf einem freien Rechner viel zu lang."""
    pg.evaluate("() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))")             # das Ereignis zum Seitenwechsel (hashchange) ist angekommen und hat den Neuaufbau begonnen
    pg.wait_for_function("() => (typeof Nav === 'undefined' || !Nav._busy) && document.getAnimations().every(a => a.playState !== 'running' || (a.effect && a.effect.getComputedTiming().iterations === Infinity))", timeout=timeout)
    pg.evaluate("() => document.fonts.ready.then(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))))")

def main():
    srv = socketserver.TCPServer(("127.0.0.1", 0), T.Q); port = srv.server_address[1]
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    bad = {}
    with sync_playwright() as p:
        b = p.chromium.launch()
        for scheme in ("light", "dark"):
            ctx = b.new_context(viewport={"width": 390, "height": 800}, color_scheme=scheme, permissions=["geolocation"], geolocation={"latitude": 47.0, "longitude": 11.0})
            ctx.add_init_script(T.MOCK); pg = ctx.new_page()
            png = bytes.fromhex("89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000002000001e221bc330000000049454e44ae426082")
            pg.route("**/tile.openstreetmap.org/**", lambda r: r.fulfill(status=200, body=png, content_type="image/png", headers={"access-control-allow-origin": "*"}))
            pg.goto(f"http://127.0.0.1:{port}/index.html"); pg.wait_for_selector("#tabs a")
            # 2.15.0: Erststart mit der Frage „Nutzt du auch Meine Touren?“, danach mit Meine Touren weiter (die Szenen unten brauchen die Knöpfe)
            pg.wait_for_selector("#mt-frage"); pg.wait_for_timeout(300)
            for item in pg.evaluate(JS): bad.setdefault(("Erststart, Frage Meine Touren", item["txt"], item["cls"], item["fg"], item["bg"], scheme), item)
            pg.evaluate(T.MT_AN)
            t0 = 1700000000000
            pg.evaluate("""async ([a,b]) => { const e=s=>new TextEncoder().encode(s); await Import.fromData('a.gpx',e(a),'file'); await Import.fromData('b.gpx',e(b),'file'); }""",
                        [T.gpx(t0, name="Hüttenrunde"), T.gpx(t0 + 86400000 * 40, lat=47.2, name="Zweite Tour")])
            routes = ["#/jahr", "#/jahr/2023", "#/jahr/2031", "#/start", "#/", "#/mehr", "#/rec", "#/map", "#/photos", "#/stats", "#/import", "#/settings", "#/sources", "#/plan", "#/reisen"]
            tid = pg.evaluate("DB.all('tours').then(a => a[0].id)")
            routes += [f"#/tour/{tid}", f"#/story/{tid}", f"#/fix/{tid}"]
            for r in routes:
                pg.evaluate(f"location.hash='{r}'"); ruhe(pg); pg.wait_for_function("() => document.querySelector('#view') && document.querySelector('#view').children.length > 0")
                for item in pg.evaluate(JS): bad.setdefault((r, item["txt"], item["cls"], item["fg"], item["bg"], scheme), item)
            # 2.54.0: Ski-Ansicht (Einstiegskarte auf der Tourseite, Seite mit Karte, Liste, Bilanz, 3D-Bühne und Stoppseite); Strecke des künstlichen Skitags wie in test_web.ski_2560
            import subprocess
            muster = json.loads(subprocess.run(["node", "-e", "const F=require('./tests/ski_fixture.js');console.log(JSON.stringify(F.musterTag({start:Date.UTC(2026,0,17,9)}).punkte()))"], cwd=os.path.dirname(os.path.dirname(os.path.abspath(__file__))), capture_output=True, text=True, check=True).stdout)
            ski = pg.evaluate("async pts => (await Tours.add({ name: 'Skitag Testberg', sport: 'skialpin', pts, src: 'file', force: true })).tour.id", muster)
            kurz = pg.evaluate("async pts => (await Tours.add({ name: 'Ski ohne Zeit', sport: 'skialpin', pts: pts.map(q => Object.assign({}, q, { t: null })), src: 'file', force: true })).tour.id", muster)
            pg.evaluate("() => Tours.invalidate()")
            for r, sel in ((f"#/tour/{ski}", "#skiein"), (f"#/tour/{ski}/ski", "#skifigs"), (f"#/tour/{kurz}/ski", "#gskeine")):
                pg.evaluate("h => { location.hash = h }", r); pg.wait_for_selector(sel); ruhe(pg)
                if sel == "#skifigs": pg.wait_for_function("() => document.querySelector('#gsstage') && ['gelaende', 'einfach'].includes(document.querySelector('#gsstage').dataset.ansicht)", timeout=120000); pg.evaluate("() => { const d = document.querySelector('#skili'); if (d) d.open = true; }"); ruhe(pg)
                for item in pg.evaluate(JS): bad.setdefault((r.split("/")[-1] if r.endswith("/ski") else "tour-ski", item["txt"], item["cls"], item["fg"], item["bg"], scheme), item)
                if sel == "#skifigs":      # auch mit gewählter Abfahrt und in den beiden anderen Farbmodi
                    pg.click("#skiab-2"); pg.click("#skimodus .skimb[data-m=tempo]"); ruhe(pg)
                    for item in pg.evaluate(JS): bad.setdefault(("ski-gewaehlt-tempo", item["txt"], item["cls"], item["fg"], item["bg"], scheme), item)
                    pg.click("#skimodus .skimb[data-m=zeit]"); ruhe(pg)
                    for item in pg.evaluate(JS): bad.setdefault(("ski-zeit", item["txt"], item["cls"], item["fg"], item["bg"], scheme), item)
                    pg.click("#skimodus .skimb[data-m=gefaelle]"); ruhe(pg)
                    for item in pg.evaluate(JS): bad.setdefault(("ski-gefaelle", item["txt"], item["cls"], item["fg"], item["bg"], scheme), item)
            # 2.57.0: Pistennamen (OpenStreetMap), Zeitverteilung, Tagesübersicht Wandern/Rad und Gerätecheck mit Ergebnis
            pg.evaluate("async () => { await Set_.set('skiOsm', false); }"); pg.evaluate("h => { location.hash = h }", f"#/tour/{ski}/ski"); pg.wait_for_selector("#skifigs"); ruhe(pg)      # ohne Netzabruf; die Namen kommen von Hand
            pg.evaluate("""async () => { const A = SkiAnsicht.S && SkiAnsicht.S.A; if (!A) return; const g = s => A.fixes.slice(s.a, s.e + 1).map(f => ({ lat: f.lat, lon: f.lon }));
              const w = [{ k: 'piste', id: 1, n: 'Testpiste Rot', d: 'intermediate', g: g(A.abfahrten[1]).map(q => [q.lat, q.lon]) }]; SkiRechnung.osmAnwenden(A, { ways: w }); SkiAnsicht.osmZustand(); SkiAnsicht.namenAktualisieren(); }""")
            ruhe(pg); pg.click("#skiab-2"); ruhe(pg)
            for item in pg.evaluate(JS): bad.setdefault(("ski-osm-namen", item["txt"], item["cls"], item["fg"], item["bg"], scheme), item)
            wa = pg.evaluate("""async () => { const base = Date.UTC(2026, 5, 6, 7), pts = []; let x = 0;
              for (let k = 0; k < 300; k++) { if (!(k >= 120 && k < 150)) x += 30; pts.push({ lat: 47.0 + x * 0.4 / 111320, lon: 11.0 + x * 0.9 / 76000, ele: 800 + (k < 200 ? k * 3 : 600 - (k - 200)), t: base + k * 30000 }); }
              const r = await Tours.add({ name: 'Wanderung Kontrast', sport: 'hike', pts, src: 'file', force: true }); Tours.invalidate(); return r.tour.id; }""")
            for r, sel in ((f"#/tour/{wa}", "#waein"), (f"#/tour/{wa}/uebersicht", "#wafigs")):
                pg.evaluate("h => { location.hash = h }", r); pg.wait_for_selector(sel); ruhe(pg)
                for item in pg.evaluate(JS): bad.setdefault(("wander-" + r.split("/")[-1], item["txt"], item["cls"], item["fg"], item["bg"], scheme), item)
            pg.click("#waet-2"); ruhe(pg)
            for item in pg.evaluate(JS): bad.setdefault(("wander-etappe", item["txt"], item["cls"], item["fg"], item["bg"], scheme), item)
            pg.evaluate("async () => { await Set_.set('entwickler', true); window.GC_MESS = { dauerMs: 100, szene: async () => ({ abstaende: Array.from({ length: 80 }, (_, i) => 16.7 + (i % 5 === 0 ? 40 : 0)) }) }; }")
            for r, sel in (("#/settings/app", "#gc-open"), ("#/geraetecheck", "#gcgo")):
                pg.evaluate("h => { location.hash = h }", r); pg.wait_for_selector(sel); ruhe(pg)
                for item in pg.evaluate(JS): bad.setdefault(("check-" + r.split("/")[-1], item["txt"], item["cls"], item["fg"], item["bg"], scheme), item)
            pg.click("#gcgo"); pg.wait_for_selector("#gcres:not([hidden]) .gczeile", timeout=60000); ruhe(pg)
            for item in pg.evaluate(JS): bad.setdefault(("check-ergebnis", item["txt"], item["cls"], item["fg"], item["bg"], scheme), item)
            pg.evaluate("async () => { await Set_.set('entwickler', false); await Set_.set('skiOsm', true); }")
            pg.evaluate("location.hash='#/'"); ruhe(pg)
            # Blätter (Sheets) der Importseite
            pg.evaluate("location.hash='#/import'"); pg.wait_for_selector(".list")
            for name in ("Meine Touren", "Komoot", "Strava", "Zepp / Amazfit", "Bosch eBike Flow", "Garmin, Suunto", "Link auf eine GPX-Datei"):
                try:
                    pg.get_by_text(name, exact=False).first.click(); pg.wait_for_selector(".sheet"); ruhe(pg)
                    for item in pg.evaluate(JS): bad.setdefault(("import:" + name, item["txt"], item["cls"], item["fg"], item["bg"], scheme), item)
                    pg.evaluate("(sheet.stack || []).slice().forEach(x => x.close())"); pg.wait_for_timeout(200)
                except Exception as e: print("übersprungen:", name, str(e)[:60])
            pg.evaluate("location.hash='#/stats'"); pg.wait_for_selector("#st-tabs")
            for tabname in ("Bestwerte", "Kalender", "Auswertung", "Übersicht"):
                pg.get_by_role("tab", name=tabname, exact=True).click(); ruhe(pg)
                for item in pg.evaluate(JS): bad.setdefault(("Statistik " + tabname, item["txt"], item["cls"], item["fg"], item["bg"], scheme), item)
            # Funktionen aus „Meine Touren“ (2.0.0): Rückblick, Plan und Ergebnis, Planungshilfe, Fitness, Ziele, Startseite mit allen Bausteinen
            def scan(label):
                for item in pg.evaluate(JS): bad.setdefault((label, item["txt"], item["cls"], item["fg"], item["bg"], scheme), item)
            def go(h, sel): pg.evaluate("h => { if (location.hash === h) Nav.render(); else location.hash = h; }", h); pg.wait_for_selector(sel); ruhe(pg)
            def tab(t): pg.evaluate("t => localStorage.setItem('fu_tab', t)", t)      # 2.52.0: Reiter der Wanderführer-Seite
            def zk(key):      # 2.52.0: Aktion einer Buchtour über ihr Menü ⋮ (erste Zeile, die den Eintrag hat)
                n = pg.locator(".fu-trow [data-a=tmenu]").count()
                for i in range(n):
                    pg.locator(".fu-trow [data-a=tmenu]").nth(i).click(); pg.wait_for_selector(".sheet .list.menu .li")
                    if pg.locator(f"#fu-ta-{key}").count(): pg.click(f"#fu-ta-{key}"); return
                    zu()
                raise AssertionError("kein Zeilenmenü mit " + key)
            def km(key): pg.click("#fu-menu"); pg.wait_for_selector(f"#fu-mm-{key}"); pg.click(f"#fu-mm-{key}")      # 2.52.0: Menü ⋯ der Kopfzeile
            neu = pg.evaluate("""async () => {
              const mk = async (name, ago, n, status) => { const base = Math.floor(Date.now() / 86400000) * 86400000 + 8 * 3600000 - ago * 86400000;
                const pts = Array.from({ length: n }, (_, i) => ({ lat: 46 + ago * 0.01 + i * 0.0005, lon: 9, ele: 800 + i * 3, t: status ? null : base + i * 60000 }));
                return (await Tours.add({ name, sport: 'hike', pts, src: 'file', status: status || 'done' })).tour; };
              for (let i = 0; i < 6; i++) await mk('Vergleich ' + i, 75 - i * 11, 40);
              const big = await mk('Große Runde', 5, 120), plan = await mk('Plan Hochtour', 0, 200, 'planned'), plan2 = await mk('Plan Runde', 0, 40, 'planned'), run = await mk('Gelaufen nach Plan', 3, 45);
              run.plan = plan2.id; await Tours.save(run);
              await DB.kvSet('pn:' + plan.id, { note: 'Parkplatz am See', quelle: { art: 'komoot', text: 'Tour 123' }, links: [{ titel: 'Karte', url: 'https://www.komoot.de/tour/1', art: 'karte' }, { titel: 'Lawinenbericht', url: 'https://lawinen.report/', art: 'wetter' }] });
              const y = new Date().getFullYear();
              await Goals.save([{ id: 'a1', period: 'year', year: y, metric: 'km', target: 400, sport: '' }, { id: 'a2', period: 'week', year: 0, metric: 'count', target: 2, sport: 'grp:foot' }, { id: 'a3', period: 'year', year: y - 1, metric: 'up', target: 9000, sport: '' }]);
              await Set_.set('birthYear', 1975); await Set_.set('homeShow', { serie: true, fitness: true }); await DB.del('kv', 'lastBackup'); await DB.kvSet('backupSnooze', 0);
              return { big: big.id, plan: plan.id, run: run.id }; }""")
            go("#/start", "#fitness-home"); pg.wait_for_selector("#backupnote"); pg.wait_for_selector("#serie"); scan("Start, alle Bausteine")
            go("#/tour/" + neu["big"], "#rueckblick"); scan("Tour, Rückblick")
            go("#/tour/" + neu["run"], "#planergebnis"); scan("Tour, Plan und Ergebnis")
            go("#/tour/" + neu["plan"], "#pnotes-sec"); scan("Planung, Hilfe")
            for start, puffer, label in (("13:00", "100", "spät"), ("09:00", "150", "Fehler")):      # Rückkehr nach Sonnenuntergang; ungültiger Puffer (Fehlertext)
                pg.fill("#tl-date", "2026-12-21"); pg.fill("#tl-start", start); pg.fill("#tl-puffer", puffer); pg.dispatch_event("#tl-puffer", "change"); pg.wait_for_timeout(300); scan("Planung, Tageslicht " + label)
            pg.fill("#tl-puffer", "20"); pg.dispatch_event("#tl-puffer", "change")
            pg.evaluate("document.querySelector('#pn-addlink').click()"); pg.wait_for_selector("#lk-url"); pg.click("#lk-save"); pg.wait_for_selector(".sheet .err:not(:empty)"); scan("Planung, Link hinzufügen")
            pg.evaluate("(sheet.stack || []).slice().forEach(x => x.close())"); pg.wait_for_timeout(250)
            go("#/stats/fitness", "#fit-total"); pg.click("#fit-how summary"); pg.wait_for_timeout(200); scan("Fitness")
            pg.click("#fit-chg"); pg.wait_for_selector("#fit-year"); pg.fill("#fit-year", "1850"); pg.click("#fit-save"); pg.wait_for_timeout(250); scan("Fitness, Geburtsjahr")
            pg.evaluate("Set_.set('birthYear', '')"); go("#/stats/fitness", "#fit-year"); scan("Fitness ohne Geburtsjahr"); pg.evaluate("Set_.set('birthYear', 1975)")
            go("#/stats/ziele", "#goals .ygoal"); scan("Ziele"); pg.click("#goaladd"); pg.wait_for_selector("#goalsave"); pg.click("#goalsave"); pg.wait_for_timeout(250); scan("Ziele, Blatt"); pg.evaluate("(sheet.stack || []).slice().forEach(x => x.close())"); pg.wait_for_timeout(250)
            go("#/stats/rekorde", "#bestwerte .li"); pg.click("#bestwerte .seg button:has-text('Beste drei')"); pg.wait_for_timeout(300); scan("Bestwerte, beste drei"); pg.click("#bestwerte .seg button:text-is('Beste')"); pg.wait_for_timeout(200)
            # 2.29.0: Strecke mehrfach gemacht: Kennzeichen „3×“ und Chip in der Tourenliste, Hinweis und Blatt auf der Tourseite, Lieblingsstrecken in der Statistik
            mal = pg.evaluate("""async () => { const ids = []; for (let i = 0; i < 3; i++) { const pts = Array.from({ length: 40 }, (_, k) => ({ lat: 44.7 + k * 0.0005 + i * 0.00004, lon: 8.3 + k * 0.0004, ele: 600, t: Date.now() - (30 - i * 9) * 86400000 + k * 30000 }));
              ids.push((await Tours.add({ name: 'Seerunde ' + i, sport: 'hike', pts, src: 'file' })).tour.id); } return ids; }""")
            pg.evaluate("Set_.set('tourBuendeln', false)")      # 2.31.0: erst die Einzelzeilen mit „3×“, dann das Bündel
            go("#/", "a.tour .mal"); pg.wait_for_selector("#f-mehrfach"); scan("Tourenliste, Kennzeichen und Chip Mehrfach gelaufen (2.29.0)")
            pg.click("#f-mehrfach"); pg.wait_for_timeout(300); scan("Tourenliste, Mehrfach gelaufen gewählt (2.29.0)"); pg.click("#f-mehrfach")
            pg.evaluate("Set_.set('tourBuendeln', true)"); go("#/", ".bundle-head"); scan("Tourenliste, Bündel Wiederholungen zugeklappt (2.31.0)")
            pg.click(".bundle-head"); pg.wait_for_selector(".bundle .btour"); scan("Tourenliste, Bündel aufgeklappt (2.31.0)"); pg.click(".bundle-head")
            go("#/tour/" + mal[1], "#mal"); scan("Tour, Hinweis Strecke mehrfach gemacht (2.29.0)")
            pg.click("#mal"); pg.wait_for_selector("#mal-liste"); pg.wait_for_timeout(300); scan("Blatt, Diese Strecke (2.29.0)"); pg.evaluate("(sheet.stack || []).slice().forEach(x => x.close())"); pg.wait_for_timeout(250)
            go("#/stats/rekorde", "#lieblinge-liste"); scan("Statistik, Lieblingsstrecken (2.29.0)")
            go("#/settings", "#set-uebersicht"); scan("Einstellungen, Übersicht (2.22.0)"); go("#/settings/persoenlich", "#homeset"); scan("Einstellungen, Startseite")
            go("#/settings/sportarten/katalog", "#akt-box"); pg.locator("#akt-katalog").scroll_into_view_if_needed(); scan("Einstellungen, Sportarten-Katalog (2.19.0)")
            go("#/settings/sportarten/statistik-gruppen", "#sg-vorschlag-berg"); pg.click("#sg-vorschlag-berg"); pg.wait_for_selector("#sg-grp-0"); pg.click("#sg-add"); pg.wait_for_timeout(250); scan("Einstellungen, Statistik-Gruppen und Favoriten (2.19.0)")      # gesperrte Sportarten, Hinweis einer unfertigen Gruppe
            pg.evaluate("Set_.set('statGruppen', [])"); go("#/rec", ".bigstart"); pg.click("#rec-mehr"); pg.wait_for_selector("#rec-alle"); scan("Aufnehmen, alle Sportarten (2.19.0)"); pg.evaluate("(sheet.stack || []).slice().forEach(x => x.close())"); pg.wait_for_timeout(250)
            # 2.11.0: Offline-Karten (Liste mit unvollständiger Karte, Schätzung über der Grenze)
            pg.evaluate(T.OFF_MOCK)
            pg.evaluate("""() => { __off.areas = [{ id: 'a1', name: 'Karwendel', src: 'topo', kind: 'rect', zmin: 10, zmax: 15, tiles: 1234, have: 1200, bytes: 29e6, date: Date.now(), complete: false },
              { id: 'a2', name: 'Hüttenrunde', src: 'topo', kind: 'route', zmin: 10, zmax: 16, tiles: 800, have: 800, bytes: 18e6, date: Date.now(), complete: true }]; __off.bytes = 47e6; }""")
            go("#/offline", "#off-liste .offli"); scan("Offline-Karten")
            pg.evaluate("document.querySelector('#off-map').__karte.setZoom(8, { animate: false })"); pg.wait_for_function("() => document.querySelector('#off-est').textContent.includes('Zu groß')"); scan("Offline-Karten, zu groß")
            pg.evaluate("() => { window.MTApp.call = window.__offcall0; try { localStorage.removeItem('offlineAreas'); } catch (e) {} Offline.gebiete = null; }")
            pg.evaluate("(async () => { await Set_.set('homeShow', {}); await DB.kvSet('lastBackup', Date.now()); })()")
            # 2.1.0: Meine Touren (anmelden mit Hinweis, verbunden, zweiter Schritt, Fortschritt mit „Abbrechen“), Zepp mit Schalter, Doppelte Touren (Paare, Rückfrage, leer), Tourseite mit Zahlen aus Meine Touren
            zu = lambda: (pg.evaluate("(sheet.stack || []).slice().forEach(x => x.close())"), pg.wait_for_timeout(250))
            go("#/import", "#imp-mt"); pg.click("#imp-mt"); pg.wait_for_selector("#mt-url"); pg.fill("#mt-url", "http://touren.example.org"); pg.fill("#mt-name", "Tagebuch"); pg.wait_for_timeout(300); scan("Meine Touren, anmelden"); zu()
            pg.evaluate("DB.kvSet('mt', { base: 'http://192.168.178.20:8000', name: 'Volker', role: 'admin', token: 'x' })"); pg.click("#imp-mt"); pg.wait_for_selector("#mt-off"); pg.wait_for_timeout(300); scan("Meine Touren, verbunden"); zu()
            pg.evaluate("() => { askText('Zweiter Schritt', 'Code aus der Authenticator-App', '', 'Anmelden'); }"); pg.wait_for_timeout(400); scan("Zweiter Schritt"); zu()
            pg.evaluate("() => { PhotoSources.progress('Meine Touren', upd => new Promise(r => { upd(3, 12, 'Kramerspitz'); window.__progEnd = r; }), { cancel: () => {} }); }"); pg.wait_for_selector("#prog-stop"); pg.wait_for_timeout(300); scan("Fortschritt"); pg.click("#prog-stop"); pg.wait_for_timeout(150); scan("Fortschritt, abgebrochen"); zu(); pg.evaluate("window.__progEnd()")
            pg.evaluate("DB.kvSet('zepp', { token: 'x', viaToken: true })"); pg.get_by_text("Zepp / Amazfit").click(); pg.wait_for_selector("#zp-ele"); pg.wait_for_timeout(300); scan("Zepp, angemeldet"); zu()
            go("#/doppelt", "text=Keine doppelten Touren gefunden"); scan("Doppelte, leer")
            dup = pg.evaluate(T.DUP_DATEN)
            pg.evaluate("async id => { const t = await DB.get('tours', id); Object.assign(t, { mtId: 'g1', zMt: 1, upMt: 655, downMt: 650, distMt: Math.round(t.dist) + 40, starsMt: 4, upSrc: 'mt', up: 655, down: 650, dist: Math.round(t.dist) + 40 }); await Tours.save(t); }", dup["K"])
            go("#/doppelt", "section.dup .dup-a"); scan("Doppelte, Paare"); pg.locator("section.dup button[data-a=merge]").first.click(); pg.wait_for_timeout(400); scan("Doppelte, Rückfrage"); zu()
            pg.evaluate("DB.kvSet('dupBasis', 1)"); go("#/start", "#dupnote"); scan("Start, Hinweis auf mögliche Doppelte (2.23.0)")
            go("#/tour/" + dup["K"], "#mtinfo"); scan("Tour, Zahlen aus Meine Touren")
            pg.evaluate("async (d) => { for (const k of ['K', 'Z', 'X', 'Y']) await Tours.remove(d[k]); for (const i of [1, 2]) await DB.del('photos', 'dupfoto' + i); await DB.del('kv', 'mt'); await DB.del('kv', 'zepp'); }", dup)
            # 2.5.0: PDF und Senden (Jahresrückblick mit „Als PDF“, Tourmenü, Blätter zum Senden und zum PDF)
            bd = T.blaetter_setup(pg)
            go("#/jahr/%d" % bd["jahr"], "#jahr-pdf"); scan("Jahresrückblick, Als PDF")
            for lab in T.blaetter_zustaende(pg, bd): pg.wait_for_timeout(250); scan(lab)
            T.blaetter_ende(pg, bd)
            # 2.4.0: Wanderführer (leer, Bücher zugeklappt und aufgeklappt, Filter, Blätter, Startseite, Tourseite)
            go("#/fuehrer", "#fu-add2"); scan("Wanderführer, leer")
            pg.click("#fu-add2"); pg.wait_for_selector("#fu-go"); pg.click("#fu-go"); pg.wait_for_selector("#fu-err:not(:empty)"); scan("Wanderführer, Buch anlegen mit Hinweis"); zu()
            fb = T.fu_buch_a()[:4]
            fid = pg.evaluate("""async ([tp, bs, cov]) => { const tid = (await Tours.add({ name: 'Roque-Runde', sport: 'hike', src: 'file', pts: tp.map((p, i) => ({ lat: p[0], lon: p[1], ele: p[2], t: 1747000000000 + i * 20000 })) })).tour.id;
              const r = await Buecher.speichere(null, 'Rother Wanderführer Fantasia Süd', { ok: bs.map(([n, text]) => ({ name: n, text })), bad: [] });
              await Buecher.speichere(null, 'Fantasia Nord', { ok: [], bad: [] }); await Buecher.setzeCover(r.buch.id, cov); Buecher.ui.offen.clear(); Buecher.ui.offen.add(r.buch.id); return { tid, bid: r.buch.id }; }""",
                [[list(p) for p in T.fu_kurve(28.0, -15.6, 400, 6000, amp=0.09, noise=7, seed=2)], [[f"T{k + 1}.gpx", T.fu_gpx(T.FU_TITEL[k], fb[k])] for k in range(4)],
                 pg.evaluate("() => { const c = document.createElement('canvas'); c.width = 200; c.height = 280; const g = c.getContext('2d'); const gr = g.createLinearGradient(0, 0, 0, 280); gr.addColorStop(0, '#1e5a78'); gr.addColorStop(1, '#f0aa5a'); g.fillStyle = gr; g.fillRect(0, 0, 200, 280); return c.toDataURL('image/jpeg', .8); }")])
            pg.evaluate("Buecher.sync()"); go("#/fuehrer", ".fu-t"); pg.wait_for_function("() => !Buecher._run && document.querySelector('#fu-sync').hidden", timeout=30000); scan("Wanderführer, aufgeklappt")
            pg.evaluate("Buecher.ui.offen.clear()"); go("#/fuehrer", ".fu-book"); pg.wait_for_function("() => !document.querySelector('.fu-t')"); scan("Wanderführer, zugeklappt")
            pg.evaluate("id => Buecher.ui.offen.add(id)", fid["bid"]); pg.evaluate("Buecher.ui.filter = 'offen'"); go("#/fuehrer", ".fu-t"); scan("Wanderführer, Filter offen"); pg.evaluate("Buecher.ui.filter = 'gewandert'"); go("#/fuehrer", ".fu-t"); scan("Wanderführer, Filter gewandert")
            pg.evaluate("Buecher.ui.filter = 'alle'; Buecher.ui.suche = 'gibtesnicht'"); go("#/fuehrer", "#fu-leer"); scan("Wanderführer, nichts gefunden"); pg.evaluate("Buecher.ui.suche = ''")
            # 2.46.0: Bücher in Ordnern (ein Ordner mit Buch, ein leerer, zugeklappt, Suche mit Treffern, Blatt „In Ordner verschieben“, Umbenennen, Löschen)
            pg.evaluate("async () => { await Buecher.aendere(l => { l[0].ordner = 'Kanaren'; return l; }); await DB.kvSet('guideFolders', ['Kanaren', 'Leer']); await DB.kvSet('guideFolderZu', []); }")
            tab("ordner"); go("#/fuehrer", ".fu-ordner"); scan("Wanderführer, mit Ordnern")
            pg.evaluate("DB.kvSet('guideFolderZu', ['leer', 'kanaren'])"); go("#/fuehrer", ".fu-ordner"); scan("Wanderführer, Ordner zugeklappt")
            pg.evaluate("Buecher.ui.suche = 'fantasia'"); go("#/fuehrer", ".fu-ordner"); scan("Wanderführer, Suche mit Treffern in Ordnern"); pg.evaluate("Buecher.ui.suche = ''")
            pg.evaluate("DB.kvSet('guideFolderZu', [])"); go("#/fuehrer", ".fu-ordner")
            pg.locator("[data-a=manage]").first.click(); pg.wait_for_selector("#fu-m-ordner"); pg.click("#fu-m-ordner"); pg.wait_for_selector(".sheet[aria-label='In Ordner verschieben']"); scan("Wanderführer, In Ordner verschieben"); zu()
            pg.locator("[data-a=ren-ordner]").first.click(); pg.wait_for_selector(".sheet input"); scan("Wanderführer, Ordner umbenennen"); zu()
            pg.locator("[data-a=del-ordner]").first.click(); pg.wait_for_selector(".sheet .btn.pri.danger"); scan("Wanderführer, Ordner löschen"); zu()
            tab("buecher"); pg.evaluate("async () => { await Buecher.aendere(l => { delete l[0].ordner; return l; }); await DB.kvSet('guideFolders', []); }")
            go("#/fuehrer", ".fu-t"); pg.locator("button.fu-t.open").first.click(); pg.wait_for_selector("#fu-plan"); pg.wait_for_timeout(500); scan("Wanderführer, Karte der Buchtour"); zu()
            pg.locator("[data-a=manage]").first.click(); pg.wait_for_selector("#fu-m-del"); scan("Wanderführer, Buch verwalten"); zu()
            # 2.47.0: Beschreibung und Bilder (Blatt lesen und bearbeiten, Bild vergrößern, Buchtext, Zeile mit Knopf)
            pg.evaluate("""async ([bid, bild]) => { const l = await Buecher.liste(), b = l.find(x => x.id === bid), tid = b.touren[0].id;
              const txt = 'Hiwweltour Alpha. Eine schöne Runde.\\n\\nWEGVERLAUF\\nVom Parkplatz zum Wald und zurück, siehe https://example.org/alpha\\n\\nEINKEHR\\nGasthaus am Weg.\\n\\nQUELLEN\\nhttps://example.org/quelle';
              await DB.kvSet('guidetext:' + bid, { t: { [tid]: { t: txt + ' (geändert)', o: txt, e: 1 }, [b.touren[1].id]: { t: 'Kurzer Text ohne Abschnitte.', o: 'Kurzer Text ohne Abschnitte.', e: 0 } }, b: { t: 'Über das Buch.', o: 'Über das Buch.', e: 0 } });
              await DB.kvSet('guideimg:' + bid, { [tid]: [bild, bild, bild] }); }""", [fid["bid"], pg.evaluate("() => { const c = document.createElement('canvas'); c.width = 300; c.height = 200; const g = c.getContext('2d'); g.fillStyle = '#2f6f4f'; g.fillRect(0, 0, 300, 200); g.fillStyle = '#f0aa5a'; g.fillRect(40, 40, 120, 90); return c.toDataURL('image/jpeg', .8); }")])
            go("#/fuehrer", ".fu-trow [data-a=tmenu]"); pg.locator(".fu-trow [data-a=tmenu]").first.click(); pg.wait_for_selector("#fu-ta-beschr"); scan("Wanderführer, Menü ⋮ einer Buchtour"); zu()
            zk("beschr"); pg.wait_for_selector("#fu-bs"); scan("Wanderführer, Beschreibung lesen")
            pg.locator(".fu-bs2 summary, #fu-bs summary").first.click(); scan("Wanderführer, Beschreibung mit offenem Abschnitt")
            pg.locator(".fu-th").first.click(); pg.wait_for_selector("#fu-gross-x"); scan("Wanderführer, Bild vergrößert"); pg.click("#fu-gross-x"); pg.wait_for_selector("#fu-gross-x", state="detached")
            pg.click("#fu-bs-edit"); pg.wait_for_selector("#fu-bs-text"); scan("Wanderführer, Beschreibung bearbeiten"); zu()
            pg.locator("[data-a=manage]").first.click(); pg.wait_for_selector("#fu-m-beschr"); pg.click("#fu-m-beschr"); pg.wait_for_selector("#fu-bs"); scan("Wanderführer, Beschreibung des Buchs"); zu()
            # 2.48.0: Eigener Wanderführer (Abschnitt, Anlegen, Weitere Tour, Buch mit Auswahl, Neue Touren, Aus Tourfotos wählen, Bilder mit Griff); Netz (Ortssuche) abgefangen
            pg.route("**/nominatim.openstreetmap.org/**", lambda r: r.fulfill(status=200, body="{}", content_type="application/json", headers={"access-control-allow-origin": "*"}))
            pg.evaluate("""async tid => { const t = await DB.get('tours', tid); t.stars = 5; t.starsMan = 1; t.note = 'Schöne Aussicht.'; await DB.put('tours', t);
              for (let i = 0; i < 3; i++) await DB.put('photos', { id: 'aud' + i + 'aaaaaaaa', name: 'a.jpg', ts: t.start + (i + 1) * 60000, w: 900, h: 600, src: 'galerie', tour: tid, pos: 'track', lat: t.lat, lon: t.lon }); Tours.invalidate(); }""", fid["tid"])
            tab("entdecken"); go("#/fuehrer", "#fu-eigen"); scan("Wanderführer, Reiter Entdecken")
            pg.click("#fu-eigen"); pg.wait_for_selector("#fue-rg"); pg.wait_for_selector("#fue-list label"); scan("Eigenen Wanderführer anlegen")
            pg.click("#fue-keine"); scan("Eigenen Wanderführer anlegen, nichts gewählt"); pg.click("#fue-alle")
            pg.click("#fue-plus"); pg.wait_for_selector("#fue-wq"); scan("Weitere Tour hinzufügen"); pg.click("#fue-wabbr"); pg.wait_for_selector("#fue-wq", state="detached")
            pg.select_option("#fue-min", "5"); pg.wait_for_selector("#fue-list label"); pg.fill("#fue-nm", "Beste Touren Audit")
            pg.click("#fue-go"); pg.wait_for_selector("#fue-rg", state="detached"); pg.wait_for_selector(".fu-auswahl"); scan("Wanderführer, Buch mit Auswahl")
            pg.locator(".fu-book:has(.fu-auswahl) [data-a=manage]").first.click(); pg.wait_for_selector("#fu-m-neu"); pg.click("#fu-m-neu"); pg.wait_for_selector("#fue-neu-keine"); scan("Neue Touren hinzufügen, keine neuen"); pg.click("#fue-neu-x"); pg.wait_for_selector("#fue-neu", state="detached")
            pg.locator(".fu-book:has(.fu-auswahl) .fu-trow [data-a=tmenu]").first.click(); pg.wait_for_selector("#fu-ta-beschr"); pg.click("#fu-ta-beschr"); pg.wait_for_selector("#fu-bs"); pg.click("#fu-bs-edit"); pg.wait_for_selector("#fu-bs-text"); scan("Wanderführer, Bilder mit Griff")
            pg.click("#fu-bs-foto"); pg.wait_for_selector("#fue-pg"); pg.wait_for_timeout(300); scan("Fotos der Tour wählen"); pg.locator("#fue-pg .fu-pf:not([data-schon])").first.click(); scan("Fotos der Tour wählen, eines gewählt"); zu()
            pg.evaluate("async tid => { for (let i = 0; i < 3; i++) await DB.del('photos', 'aud' + i + 'aaaaaaaa'); const b = (await Buecher.liste()).find(x => x.name === 'Beste Touren Audit'); if (b) await Buecher.entferne(b.id); }", fid["tid"])
            pg.unroute("**/nominatim.openstreetmap.org/**")
            # 2.49.0: eigene Bewertung und Notiz (Zeile, Fenster, Notiz aufgeklappt), Buch und deine Tour im Vergleich, Einkehr und Rast
            pg.evaluate("""async bid => { const l = await Buecher.liste(), b = l.find(x => x.id === bid), k = JSON.parse(JSON.stringify(await DB.kvGet('guidetext:' + bid, null) || { t: {} }));
              await Buecher.aendere(ls => { const x = ls.find(y => y.id === bid); x.touren[1].ms = 4; x.touren[1].mn = 'Parkplatz früh voll. Bus 7 fährt.'; return ls; });
              k.t[b.touren[0].id] = { t: 'Länge: 5 km | Aufstieg: 100 m\\nGehzeit: 1:00 h\\n\\nEINKEHR UND RAST\\n- Gasthaus am Weg', o: 'Länge: 5 km | Aufstieg: 100 m\\nGehzeit: 1:00 h\\n\\nEINKEHR UND RAST\\n- Gasthaus am Weg', e: 0 };
              await DB.kvSet('guidetext:' + bid, k); }""", fid["bid"])
            tab("buecher"); go("#/fuehrer", ".fu-trow [data-a=tmenu]"); zk("notiz"); scan("Wanderführer, Buchtour mit Sternen und Notiz")
            zk("meine"); pg.wait_for_selector("#fu-mn"); pg.click("#fu-mn-rate .star[data-n='3']"); pg.fill("#fu-mn-text", "Eine Notiz"); scan("Bewertung und Notiz"); zu()
            zk("beschr"); pg.wait_for_selector("#fu-bs"); scan("Beschreibung mit Vergleich"); zu()
            tab("entdecken"); go("#/fuehrer", "#fu-einkehr"); pg.click("#fu-einkehr"); pg.wait_for_selector("#fu-ek .fu-ei"); scan("Einkehr und Rast"); pg.fill("#fu-eq", "gibtesnicht"); pg.wait_for_selector("#fu-enone"); scan("Einkehr und Rast, nichts gefunden"); zu()
            # 2.50.0: Vorschläge (Heimatort, Hinweis aus der Beschreibung, Ort suchen, leer); Netz (Ortssuche) abgefangen
            pg.route("**/nominatim.openstreetmap.org/**", lambda r: r.fulfill(status=200, body=json.dumps([{"display_name": "Bozen, Südtirol, Italien", "lat": "46.4983", "lon": "11.3548"}]), content_type="application/json", headers={"access-control-allow-origin": "*"}))
            pg.evaluate("""async bid => { await Set_.set('homeName', 'Testort'); await Set_.set('homeLat', '28.00000'); await Set_.set('homeLon', '-15.60000'); const l = await Buecher.liste(), b = l.find(x => x.id === bid), k = JSON.parse(JSON.stringify(await DB.kvGet('guidetext:' + bid, null) || { t: {} }));
              k.t[b.touren[1].id] = { t: 'Eine Runde, die nur im Sommer begehbar ist.', o: 'Eine Runde, die nur im Sommer begehbar ist.', e: 0 }; await DB.kvSet('guidetext:' + bid, k); }""", fid["bid"])
            go("#/fuehrer", "#fu-vorschlag"); scan("Wanderführer, Reiter Entdecken, Vorschläge")
            pg.click("#fu-vorschlag"); pg.wait_for_selector("#fu-vs .fu-vi, #fu-vs-none"); scan("Vorschläge")
            pg.click("#fu-vs-aendern"); pg.fill("#fu-vs-q", "Bozen"); pg.click("#fu-vs-suchen"); pg.wait_for_selector("#fu-vs-res .fu-vs-r"); scan("Vorschläge, Ort suchen")
            pg.locator("#fu-vs-res .fu-vs-r").first.click(); pg.select_option("#fu-vs-km", "10"); scan("Vorschläge, Strecke bis 10 km"); pg.select_option("#fu-vs-km", "0"); zu()
            pg.unroute("**/nominatim.openstreetmap.org/**")
            pg.evaluate("Buecher.ui.tab = 'buecher'"); tab("buecher")
            go("#/fuehrer", "#fu-next"); scan("Wanderführer, Als Nächstes"); pg.click("#fu-tabs-ordner"); pg.wait_for_selector("#fu-ordner-neu, .fu-ordner"); scan("Wanderführer, Reiter Ordner"); pg.click("#fu-tabs-buecher"); pg.wait_for_selector(".fu-book")
            pg.click("#fu-tabs-entdecken"); pg.click("#fu-allkarte"); pg.wait_for_selector("#fu-akarte"); pg.wait_for_timeout(500); scan("Alle Buchtouren auf der Karte"); zu(); tab("buecher")
            go("#/start", "#fuehrer-home-row"); scan("Start, Wanderführer-Zeile")
            go("#/tour/" + fid["tid"], "#imbuch"); scan("Tour, Aus dem Buch")
            pg.evaluate("async (f) => { await Tours.remove(f.tid); for (const b of await Buecher.liste()) await Buecher.entferne(b.id); await DB.del('kv', 'guides'); await DB.del('kv', 'guideMatch'); }", fid)
            # 2.7.0: Aufnahme läuft (Route, Aufstieg/Abstieg, Pause halten, Zum Beenden schieben), pausiert, Route nicht mehr vorhanden
            pid = pg.evaluate("async () => (await Tours.add({ name: 'Route K', sport: 'hike', src: 'plan', status: 'planned', force: true, pts: Array.from({ length: 30 }, (_, i) => ({ lat: 47.5 + i * 4e-4, lon: 11.2 + i * 3e-4, ele: 900 + i })) })).tour.id")
            pg.evaluate("id => DB.kvSet('recRoute', { kind: 'tour', id, name: 'Route K', ts: Date.now() })", pid); go("#/rec", "#rec-route[data-route='1']"); scan("Aufnahme, Route gemerkt"); pg.click("#rec-route"); pg.wait_for_selector("#rroutesel"); pg.wait_for_timeout(300); scan("Aufnahme, Blatt Route mit Ansagen"); pg.evaluate("(sheet.stack || []).slice().forEach(x => x.close())"); pg.wait_for_timeout(200)
            pg.click(".bigstart"); pg.wait_for_selector("#rroute:not([hidden])"); pg.evaluate("Object.assign(window.__rec, { up_m: 412, down_m: 287, alt_m: 1650 })"); pg.wait_for_timeout(1300)
            for k in range(3): pg.evaluate("k => { document.querySelector('#view').scrollTop = k * 400 }", k); pg.wait_for_timeout(100); scan("Aufnahme läuft")
            pg.evaluate("window.__rec.state = 'paused'"); pg.wait_for_timeout(1300); scan("Aufnahme pausiert")
            pg.evaluate("async id => { window.__rec.state = 'idle'; window.__rec.unsent = false; window.__routeName = ''; await Tours.remove(id); await DB.kvSet('recRoute', { kind: 'tour', id, name: 'Route K', ts: Date.now() }); }", pid)
            go("#/rec", "#rroutegone"); scan("Aufnahme, Route nicht mehr vorhanden"); pg.evaluate("DB.kvSet('recRoute', null)")
            # 2.12.0: unterbrochene Aufnahme (Start und Aufnahme), Orte aus der Tour ergänzen, Video zuschneiden, Galerie-Kopie in den Einstellungen
            pg.evaluate("() => { const now = Date.now(); MTApp.resumeInterrupted = () => true; MTApp.batteryUnrestricted = () => false; Object.assign(window.__rec, { state: 'recording', interrupted: true, can_resume: true, start: now - 7200000, last_ts: now - 1800000, count: 321, dist_m: 4321 }); }")
            go("#/start", "#recrescue"); scan("Start, Aufnahme unterbrochen")
            go("#/rec", "#recrescue"); scan("Aufnahme unterbrochen")
            go("#/settings/aufzeichnung", "#set-akku"); scan("Einstellungen, Aufzeichnung")
            pg.evaluate("() => { delete MTApp.resumeInterrupted; delete MTApp.batteryUnrestricted; Object.assign(window.__rec, { state: 'idle', interrupted: false, can_resume: false }); }")
            pg.evaluate("async tid => { const t = await DB.get('tours', tid); for (let i = 0; i < 3; i++) await DB.put('photos', { id: 'kfo' + i + 'aaaaaa', name: 'k.jpg', ts: t.start + i * 600000 - (i === 2 ? 7200000 : 0), lat: null, lon: null, pos: 'none', tour: i === 2 ? '' : tid, w: 10, h: 10 }); }", tid)
            go("#/tour/" + tid, "#fotoort-btn"); scan("Tour, Fotos ohne Ort")
            pg.click("#fotoort-btn"); pg.wait_for_selector("#fo-bsp"); pg.wait_for_timeout(300); scan("Orte aus der Tour ergänzen")
            pg.evaluate("(sheet.stack || []).slice().forEach(x => x.close())"); pg.wait_for_timeout(250)
            pg.evaluate(T.VJOB_MOCK)
            pg.evaluate("async () => { await DB.put('photos', { id: 'kvid0aaaaaaaaaaaaaav', name: 'Video.mp4', ts: 1700000300000, video: true, dur: 10000, w: 1920, h: 1080, tour: '' }); Lightbox.open([await DB.get('photos', 'kvid0aaaaaaaaaaaaaav')], 0); }")
            pg.click(".lb button[aria-label=Details]"); pg.wait_for_selector("#lb-dtrim"); pg.click("#lb-dtrim"); pg.wait_for_selector("#vt-info")
            pg.fill("#vt-et", "0:01,5"); pg.dispatch_event("#vt-et", "change"); pg.wait_for_timeout(300); scan("Video zuschneiden (mit Hinweis)")
            pg.evaluate("(sheet.stack || []).slice().forEach(x => x.close())"); pg.evaluate("window.__lightbox && window.__lightbox.close()"); pg.wait_for_timeout(250)
            go("#/settings/aufzeichnung", "#set-vgalcopy"); pg.wait_for_function("() => document.querySelector('#set-vgal-n').textContent.includes('Galerie')"); scan("Einstellungen, Videos in die Galerie")
            pg.evaluate("async () => { window.MTApp.call = window.__vjcall0; for (const id of ['kfo0aaaaaa', 'kfo1aaaaaa', 'kfo2aaaaaa', 'kvid0aaaaaaaaaaaaaav']) await DB.del('photos', id); }")
            # 2.13.0: Statistik → Vergleich (mit Wert eines Monats), Bestwerte je Sportart, Tour als Bild, Wanderführer übertragen
            go("#/stats/vergleich", "#vgl-diff"); pg.locator("#vgl-chart rect.vh").nth(5).click(); pg.click("#vgl-tabelle summary"); pg.wait_for_timeout(200); scan("Statistik Vergleich")
            go("#/stats/rekorde", "#bestwerte"); pg.click("#bestwerte .seg button:has-text('Beste drei')"); pg.wait_for_timeout(300); scan("Statistik Bestwerte je Sportart (drei)"); pg.evaluate("Set_.set('bestN', 1)")
            pg.evaluate("tid => DB.get('tours', tid).then(t => TourBild.dialog(t))", tid); pg.wait_for_selector("#tb-bild[src]"); pg.wait_for_function("() => document.querySelector('#tb-vor').getAttribute('aria-busy') === 'false'", timeout=60000); scan("Als Bild teilen")
            pg.evaluate("(sheet.stack || []).slice().forEach(x => x.close())"); pg.wait_for_timeout(250)
            go("#/fuehrer", "#fu-menu"); pg.click("#fu-menu"); pg.wait_for_selector("#fu-mm-export"); scan("Wanderführer, Menü ⋯"); zu()
            # 2.15.0: „Aus Meine Touren holen“ (Knopf und Blatt), Frage auf der Startseite mit Touren, Einstellung ganz oben (aus)
            pg.evaluate("DB.kvSet('mt', { base: 'https://mt.test', name: 'V', role: 'viewer', token: 'x' })"); go("#/fuehrer", "#fu-menu"); pg.click("#fu-menu"); pg.wait_for_selector("#fu-mm-mt"); scan("Wanderführer, Menü ⋯ mit Meine Touren"); zu(); km("mt"); pg.wait_for_selector("#fu-mt-go"); pg.wait_for_timeout(250); scan("Wanderführer aus Meine Touren, Blatt")
            pg.evaluate("(sheet.stack || []).slice().forEach(x => x.close())"); pg.wait_for_timeout(250); pg.evaluate("DB.del('kv', 'mt')")
            pg.evaluate("Set_.set('mtWahl', 'offen')"); go("#/start", "#mt-frage"); scan("Start, Frage Meine Touren")
            pg.evaluate("async () => { Set_.v.mtAktiv = false; await Set_.set('mtWahl', 'nein'); }"); go("#/settings/zusammenarbeit", "#set-mt"); scan("Einstellungen, Meine Touren aus"); pg.evaluate(T.MT_AN); go("#/fuehrer", "#fu-menu")
            km("export"); pg.wait_for_selector("#fu-ex-go"); pg.wait_for_timeout(250); scan("Wanderführer exportieren")
            pg.evaluate("(sheet.stack || []).slice().forEach(x => x.close())"); pg.wait_for_timeout(250)
            pg.evaluate("() => { window.__pick = [{ name: 'f.json', url: URL.createObjectURL(new Blob([JSON.stringify({ format: 'tourentagebuch-wanderfuehrer', version: 1, buecher: [{ id: 'kx1', name: 'Kontrastbuch', touren: [{ title: 'A', km: 3, pts: { la: [4700000, 10, 10], lo: [1100000, 10, 10] } }] }] })])) }]; }")
            km("import"); pg.wait_for_selector("#fu-im-sum"); pg.wait_for_timeout(250); scan("Wanderführer importieren")
            pg.evaluate("(sheet.stack || []).slice().forEach(x => x.close()); window.__pick = [];"); pg.wait_for_timeout(250)
            # 2.14.0: Doppelte Fotos – Gruppen, Rückfrage, leer; Schalter in „Fotos hinzufügen“
            pg.evaluate("""async tid => { for (const [id, src, lat] of [['kfd111111a', 'smb', 47.1], ['kfd222222b', 'rechner', null], ['kfd333333v', 'kamera', null], ['kfd444444v', 'kamera', null]])
              await DB.put('photos', { id, name: id.endsWith('v') ? 'Video.mp4' : 'IMG_7.JPG', ts: 1700000400000, lat, lon: lat, pos: lat ? 'exif' : 'none', tour: tid, src, w: 40, h: 30, note: src === 'rechner' ? 'Notiz' : '', video: id.endsWith('v'), dur: id.endsWith('v') ? 4000 : 0, fp: id.endsWith('v') ? 'p1:9:vv' : 'p1:9:ff', size: 2000000 }); }""", tid)
            go("#/fotodoppelt", ".fd-g"); pg.wait_for_function("() => !Nav._busy"); scan("Doppelte Fotos, Gruppen")
            pg.click("#fd-go"); pg.wait_for_selector(".sheet[aria-label='Doppelte Fotos löschen?']"); pg.wait_for_timeout(250); scan("Doppelte Fotos, Rückfrage")
            pg.evaluate("(sheet.stack || []).slice().forEach(x => x.close())"); pg.wait_for_timeout(250)
            pg.evaluate("PhotoSources.sheet(null, null)"); pg.wait_for_selector("#ps-skipdup"); pg.wait_for_timeout(250); scan("Fotos hinzufügen, Schalter")
            pg.evaluate("(sheet.stack || []).slice().forEach(x => x.close())"); pg.wait_for_timeout(250)
            pg.evaluate("async () => { for (const id of ['kfd111111a', 'kfd222222b', 'kfd333333v', 'kfd444444v']) await DB.del('photos', id); }")
            go("#/fotodoppelt", ".empty"); pg.wait_for_function("() => !Nav._busy"); scan("Doppelte Fotos, leer")
            # 2.17.0: Video erzeugen (Dialog mit Grenzen und Warnung, Erweitert offen; Ergebnis) – ohne laufenden Flug, mit nachgestellten Fähigkeiten
            pg.evaluate("FlugVideo.dialog({ dauer: 100 }, { webcodecs: true, nativ: { avc: { name: 'x', hw: true, encLang: 3840, encKurz: 2160 }, hevc: null }, glMax: 8192, freiMB: 50000, ramGB: 6 })")
            pg.wait_for_selector("#fv-go"); pg.select_option("#fv-aufl", "2160"); pg.click(".fv-mehr summary"); pg.wait_for_timeout(250); scan("Video erzeugen, 4K mit Warnung")
            pg.select_option("#fv-fps", "60"); pg.select_option("#fv-dauer", "300"); pg.wait_for_timeout(150); scan("Video erzeugen, zu viele Bilder")
            pg.evaluate("(sheet.stack || []).slice().forEach(x => x.close())"); pg.wait_for_timeout(250)
            pg.evaluate("FlugVideo.fertig({ ok: true, name: 'Flug_Test_2026-07-04.mp4', bytes: 140e6, w: 1920, h: 1080, dauerMs: 61000, shown: 'Movies/Tourentagebuch/Flug_Test_2026-07-04.mp4', luecken: 3, ms: 900000, art: 'webcodecs', hw: true }, [])")
            pg.wait_for_selector("#fv-fertig"); pg.wait_for_timeout(250); scan("Video fertig")
            pg.evaluate("(sheet.stack || []).slice().forEach(x => x.close())"); pg.wait_for_timeout(250)
            # 2.18.0: Mit Meine Touren abgleichen (Vorschau mit Konflikt und Videos, Rückfrage, Ergebnis, Betrachter, Sammel), Senden mit Pins, Komoot-Paket
            T0 = 1782892800
            pg.evaluate(T.NETZ_WACHE); pg.evaluate(T.AB_SERVER, {"tours": {"g2180": {"notiz": {"text": "Im Browser ergänzt", "geaendert": 6}, "fotos": [{"id": 814, "taken_ts": T0 + 600, "lat": 47.5, "lng": 11.2, "size": 500000, "v": "a", "video": False, "ref": None, "name": None}],
                "videos": [{"id": 3, "taken_ts": T0 + 900, "size": 48000000, "v": "b", "video": True, "ref": None, "name": "Video.mp4"}]}}, "geloescht": ["kab2aaaaaaaaaaaaaaaa"]})
            ab = pg.evaluate("""async T0 => { await DB.kvSet('mt', { base: 'https://mt.test', name: 'V', role: 'user', token: 'SITZUNG-2180' });
              const pts = Array.from({ length: 40 }, (_, i) => ({ lat: 47.5 + i * 2e-4, lon: 11.2, ele: 900 + i, t: T0 * 1000 + i * 30000 }));
              const t = (await Tours.add({ name: 'Kontrast Abgleich', sport: 'hike', pts, src: 'file', force: true })).tour;
              Object.assign(t, { mtId: 'g2180', note: 'Vom Handy', noteMt: 'Alt', mtNotizBasis: 5, pins: [{ id: 'kp', ts: T0 * 1000 + 60000, lat: 47.5, lon: 11.2, text: 'Quelle' }] }); await Tours.save(t);
              await DB.put('photos', { id: 'kab1aaaaaaaaaaaaaaaa', name: 'a.jpg', ts: T0 * 1000 + 100000, w: 40, h: 30, tour: t.id, faces: 0 });
              await DB.put('photos', { id: 'kab2aaaaaaaaaaaaaaaa', name: 'b.jpg', ts: T0 * 1000 + 200000, w: 40, h: 30, tour: t.id, faces: 2, mtGeloescht: true });
              await DB.put('photos', { id: 'kab3aaaaaaaaaaaaaaav', name: 'Video.mp4', ts: T0 * 1000 + 300000, w: 40, h: 30, tour: t.id, video: true, size: 30e6 });
              return t.id; }""", T0)
            pg.evaluate("id => DB.get('tours', id).then(t => MedienAbgleich.tour(t))", ab); pg.wait_for_selector("#ab-go"); pg.click("#ab-n-hier summary"); pg.click("#ab-videos"); pg.wait_for_timeout(250); scan("Abgleich, Vorschau")
            pg.click("#ab-notiz .seg button:has-text('Holen')"); pg.wait_for_timeout(150); scan("Abgleich, Vorschau Holen")
            pg.click("#ab-go"); pg.wait_for_selector(".sheet[aria-label='Auch Videos übertragen?']"); pg.wait_for_timeout(250); scan("Abgleich, Rückfrage Videos")
            pg.click(".sheet[aria-label='Auch Videos übertragen?'] .btn.pri"); pg.wait_for_selector("#ab-ergebnis-t", timeout=30000); pg.wait_for_timeout(300); scan("Abgleich, Ergebnis")
            pg.evaluate("(sheet.stack || []).slice().forEach(x => x.close())"); pg.wait_for_timeout(250)
            pg.evaluate("async () => { window.__ab.darf = false; const a = await DB.kvGet('mt', null); a.role = 'viewer'; await DB.kvSet('mt', a); }")
            pg.evaluate("async id => { const t = await DB.get('tours', id); t.note = 'Neu nur hier'; await Tours.save(t); MedienAbgleich.tour(t); }", ab); pg.wait_for_selector("#ab-go"); pg.wait_for_timeout(250); scan("Abgleich, Betrachter")
            pg.evaluate("(sheet.stack || []).slice().forEach(x => x.close())"); pg.wait_for_timeout(250)
            pg.evaluate("async () => { window.__ab.darf = true; const a = await DB.kvGet('mt', null); a.role = 'user'; await DB.kvSet('mt', a); }")
            pg.evaluate("MedienAbgleich.alle()"); pg.wait_for_selector("#ab-a-go", timeout=30000); pg.wait_for_timeout(250); scan("Abgleich, alle Touren")
            pg.evaluate("(sheet.stack || []).slice().forEach(x => x.close())"); pg.wait_for_timeout(250)
            pg.evaluate("async id => { const t = await DB.get('tours', id); delete t.mtId; await Tours.save(t); Senden.dialog(t); }", ab); pg.wait_for_selector("#send-pins"); pg.wait_for_timeout(250); scan("Senden, Pins und Notiz")
            pg.evaluate("(sheet.stack || []).slice().forEach(x => x.close())"); pg.wait_for_timeout(250)
            pg.evaluate("id => DB.get('tours', id).then(t => KomootPaket.dialog(t))", ab); pg.wait_for_selector("#kp-go"); pg.click("#kp-alle"); pg.wait_for_timeout(300); scan("Komoot-Paket, Auswahl")
            pg.evaluate("(sheet.stack || []).slice().forEach(x => x.close())"); pg.wait_for_timeout(250)
            pg.evaluate("id => DB.get('tours', id).then(t => KomootPaket.ausgeben({ bytes: new Uint8Array(2048), name: 'Komoot-Paket Kontrast.zip', manifest: { fotos: [], wegpunkte: 1 }, ohneOrt: 1 }, t))", ab); pg.wait_for_selector("#kp-fertig"); pg.wait_for_timeout(250); scan("Komoot-Paket, gespeichert")
            pg.evaluate("(sheet.stack || []).slice().forEach(x => x.close())"); pg.wait_for_timeout(250)
            pg.evaluate(T.AB_SERVER_AUS); pg.evaluate(T.NETZ_WACHE_AUS)
            pg.evaluate("async id => { await Tours.remove(id); for (const p of ['kab1aaaaaaaaaaaaaaaa', 'kab2aaaaaaaaaaaaaaaa', 'kab3aaaaaaaaaaaaaaav', 'h814aaaaaaaa', 'vv3aaaaaaaaav']) await DB.del('photos', p); await DB.del('kv', 'mt'); }", ab)
            # Aktionsmenüs auf Tour- und Listenseiten
            for r in (f"#/tour/{tid}", "#/", "#/photos"):
                pg.evaluate(f"location.hash='{r}'"); pg.wait_for_timeout(600)
                for el in pg.locator("header.top button[aria-label]").all()[:4]:
                    try:
                        el.click(timeout=1500); pg.wait_for_timeout(300)
                        for item in pg.evaluate(JS): bad.setdefault((r + " Menü", item["txt"], item["cls"], item["fg"], item["bg"], scheme), item)
                        pg.evaluate("(sheet.stack || []).slice().forEach(x => x.close())"); pg.keyboard.press("Escape"); pg.wait_for_timeout(150)
                    except Exception: pass
            # Filter und „Neue Tour“ in der Tourenliste, leerer Suchtreffer
            pg.evaluate("location.hash='#/'"); pg.wait_for_selector("#filterbtn")
            for sel in ("#filterbtn", "#touradd"):
                pg.click(sel); pg.wait_for_timeout(350)
                for item in pg.evaluate(JS): bad.setdefault(("Touren " + sel, item["txt"], item["cls"], item["fg"], item["bg"], scheme), item)
                pg.evaluate("(sheet.stack || []).slice().forEach(x => x.close())"); pg.wait_for_timeout(250)
            pg.fill("input[type=search]", "gibtesnicht"); pg.wait_for_timeout(250)
            for item in pg.evaluate(JS): bad.setdefault(("Touren leer", item["txt"], item["cls"], item["fg"], item["bg"], scheme), item)
            pg.fill("input[type=search]", "")
            # Startseite ohne Kartenbild (gezeichneter Aufmacher: weiße Schrift auf Petrol) und mit Jahreszielen
            pg.evaluate("(async () => { await DB.kvSet('heroMap', null); await caches.delete('tiles-v1'); await DB.kvSet('goals', {[new Date().getFullYear()]: {km: 500, up: 9000}}); })()")
            pg.unroute("**/tile.openstreetmap.org/**"); pg.route("**/tile.openstreetmap.org/**", lambda r: r.abort())
            pg.evaluate("location.hash='#/start'"); pg.wait_for_selector("#hero"); pg.wait_for_timeout(700)
            assert pg.locator("#hero.pic").count() == 0, "ohne Kacheln muss der gezeichnete Aufmacher stehen"
            for item in pg.evaluate(JS): bad.setdefault(("Start gezeichnet", item["txt"], item["cls"], item["fg"], item["bg"], scheme), item)
            # Laufende und pausierte Aufzeichnung (rote Scheibe, große Ziffern, Beenden)
            pg.evaluate("() => { Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false }); Offline.gebiete = []; }")      # 2.11.0: Hinweis „Keine Karte offline“
            pg.evaluate("location.hash='#/rec'"); pg.wait_for_selector(".bigstart"); pg.click(".bigstart"); pg.wait_for_selector(".bigtime"); pg.wait_for_selector("#rec-offline:not([hidden])"); pg.wait_for_timeout(500)
            for item in pg.evaluate(JS): bad.setdefault(("Aufzeichnung läuft", item["txt"], item["cls"], item["fg"], item["bg"], scheme), item)
            pg.click("#rpause"); pg.wait_for_timeout(1400)
            for item in pg.evaluate(JS): bad.setdefault(("Aufzeichnung Pause", item["txt"], item["cls"], item["fg"], item["bg"], scheme), item)
            pg.evaluate("() => { delete navigator.onLine; Offline.gebiete = null; }")
            pg.evaluate("location.hash='#/start'"); pg.wait_for_selector("#startrec.live"); pg.wait_for_timeout(300)
            for item in pg.evaluate(JS): bad.setdefault(("Start, Aufzeichnung läuft", item["txt"], item["cls"], item["fg"], item["bg"], scheme), item)
            ctx.close()
        b.close()
    for (r, txt, cls, fg, bg, scheme), it in sorted(bad.items(), key=lambda kv: kv[1]["ratio"]):
        print(f'{it["ratio"]:5} {scheme:5} {r:22} „{txt}“ {cls} {fg} auf {bg}' + (" (deaktiviert)" if it["dis"] else ""))
    print(len(bad), "Stellen unter 4,5:1")
    if "--fail" in sys.argv and bad: sys.exit(1)

if __name__ == "__main__":
    main()
