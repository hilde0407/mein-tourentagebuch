"""Erzeugt die Bilder des Handbuchs (docs/handbuch/bilder) aus der Oberfläche mit simulierter Hülle und erfundenen Beispieldaten.

Aufruf (aus dem Repository-Ordner):  python3 docs/handbuch/bilder_erzeugen.py [Name …]
Ohne Namen entstehen alle Bilder. Es werden keine echten Daten benutzt; Kartenkacheln und Fotos sind künstlich erzeugt.
"""
import http.server, io, json, math, os, random, socketserver, sys, threading, base64, datetime, re
from playwright.sync_api import sync_playwright
from PIL import Image, ImageDraw, ImageFilter

HIER = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HIER, "..", ".."))
WWW = os.path.join(REPO, "android", "app", "src", "main", "assets", "www")
OUT = os.path.join(HIER, "bilder")
VERSION = re.search(r"versionName\s+'([^']+)'", open(os.path.join(REPO, "android", "app", "build.gradle"), encoding="utf-8").read()).group(1)      # die Bilder zeigen immer die Version der App
sys.path.insert(0, os.path.join(REPO, "tests"))
import test_web as TW           # nur MOCK (simulierte Hülle) wird übernommen

class Q(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **k): super().__init__(*a, directory=WWW, **k)
    def log_message(self, *a): pass

# ---------- künstliche Kacheln und Fotos ----------
def kachel(z, x, y):
    rnd = random.Random(z * 1000003 + x * 9176 + y * 31)
    im = Image.new("RGB", (256, 256), (236, 233, 222)); d = ImageDraw.Draw(im)
    for _ in range(7):
        cx, cy, r = rnd.randint(-20, 276), rnd.randint(-20, 276), rnd.randint(30, 90)
        d.ellipse([cx - r, cy - r * 0.7, cx + r, cy + r * 0.7], fill=rnd.choice([(205, 223, 190), (190, 214, 176), (222, 230, 200), (214, 208, 190)]))
    for _ in range(2):
        pts = [(rnd.randint(0, 256), 0)] + [(rnd.randint(0, 256), k * 64) for k in range(1, 5)]
        d.line(pts, fill=(170, 200, 228), width=rnd.randint(3, 6))
    for _ in range(5):
        a = (rnd.randint(0, 256), rnd.randint(0, 256)); b = (rnd.randint(0, 256), rnd.randint(0, 256))
        d.line([a, b], fill=(250, 246, 232), width=2)
    buf = io.BytesIO(); im.filter(ImageFilter.GaussianBlur(0.6)).save(buf, "PNG"); return buf.getvalue()

def _hoehe(z, x, y, n_px=256):
    """Künstliche Höhen (m) einer Kachel: sanfte Berge, stetig über Kachelgrenzen, weil nach Länge und Breite gerechnet."""
    import numpy as np
    n = 2.0 ** z
    gx = (x + (np.arange(n_px) + 0.5) / n_px) / n; gy = (y + (np.arange(n_px) + 0.5) / n_px) / n
    lon = gx * 360 - 180; lat = np.degrees(np.arctan(np.sinh(np.pi * (1 - 2 * gy))))
    LON, LAT = np.meshgrid(lon, lat)
    return (1250 + 200 * np.sin(LON * 85) * np.cos(LAT * 110) + 110 * np.sin(LON * 200 + LAT * 160) + 35 * np.sin(LON * 520 - LAT * 410)
            + 600 * np.exp(-((LON - 11.05) ** 2 + (LAT - 47.012) ** 2) / 0.0006) + 450 * np.exp(-((LON - 10.985) ** 2 + (LAT - 46.99) ** 2) / 0.0004)), LON, LAT

def dem_kachel(z, x, y):
    """Höhenkachel in der Terrarium-Kodierung (R * 256 + G + B / 256 - 32768)."""
    import numpy as np
    h, _, _ = _hoehe(z, x, y); v = h + 32768
    arr = np.stack([np.floor(v / 256), np.floor(v) % 256, np.floor((v - np.floor(v)) * 256)], axis=-1).astype("uint8")
    buf = io.BytesIO(); Image.fromarray(arr, "RGB").save(buf, "PNG"); return buf.getvalue()

def sat_kachel(z, x, y):
    """Künstliches „Satellitenbild“: Wiese, Wald, Fels und Schnee nach der Höhe, mit Schattierung (nur für die 3D-Ansichten)."""
    import numpy as np
    h, LON, LAT = _hoehe(z, x, y)
    gy, gx = np.gradient(h); licht = np.clip(0.5 + (gx - gy) * (0.00025 * 2 ** (z - 12)), 0.25, 1.0)[..., None]
    wald = (np.sin(LON * 900 + LAT * 700) * np.cos(LON * 650 - LAT * 800)) > 0.1
    rnd = np.random.RandomState(z * 31 + x * 7 + y)
    farbe = np.zeros(h.shape + (3,))
    for lo, hi, c in ((-1e9, 1250, (104, 138, 74)), (1250, 1500, (76, 112, 62)), (1500, 1750, (136, 126, 106)), (1750, 1e9, (232, 234, 238))):
        m = (h >= lo) & (h < hi); farbe[m] = c
    m = (h < 1500) & wald; farbe[m] = (44, 78, 48)
    farbe = farbe * licht * (0.94 + 0.12 * rnd.rand(*h.shape))[..., None]
    buf = io.BytesIO(); Image.fromarray(np.clip(farbe, 0, 255).astype("uint8"), "RGB").save(buf, "PNG"); return buf.getvalue()

def foto_cover(c0, c1, c2, c3, titel, w=300, h=430):
    im = Image.new("RGB", (w, h)); d = ImageDraw.Draw(im)
    for y in range(h):
        t = y / h; d.line([(0, y), (w, y)], fill=tuple(int(a + (b - a) * t) for a, b in zip(c0, c1)))
    d.polygon([(0, h * .72), (w * .25, h * .45), (w * .42, h * .62), (w * .68, h * .36), (w, h * .66), (w, h), (0, h)], fill=c2)
    d.polygon([(0, h * .86), (w * .3, h * .68), (w * .6, h * .82), (w, h * .7), (w, h), (0, h)], fill=c3)
    d.ellipse([w * .66, h * .1, w * .86, h * .1 + w * .2], fill=(250, 235, 170))
    d.rectangle([w * .08, h * .06, w * .92, h * .06 + 4], fill=(255, 255, 255)); d.text((w * .1, h * .09), titel, fill=(255, 255, 255))
    buf = io.BytesIO(); im.save(buf, "JPEG", quality=85); return buf.getvalue()

def foto(farbe, muster=0, w=640, h=480):
    im = Image.new("RGB", (w, h)); d = ImageDraw.Draw(im)
    for yy in range(h):
        t = yy / h
        d.line([(0, yy), (w, yy)], fill=(int(farbe[0] * (1 - t) + 250 * t), int(farbe[1] * (1 - t) + 235 * t), int(farbe[2] * (1 - t) + 215 * t)))
    rnd = random.Random(muster)
    for k, c in enumerate([(70, 90, 100), (50, 70, 75), (34, 52, 50)]):
        pts = [(0, h)]; x = 0
        while x <= w:
            pts.append((x, h * (0.45 + 0.12 * k) - rnd.randint(0, int(h * 0.18)))); x += w // 8
        pts.append((w, h)); d.polygon(pts, fill=c)
    buf = io.BytesIO(); im.save(buf, "JPEG", quality=84); return buf.getvalue()

# ---------- erfundene Touren ----------
def strecke(lat0, lon0, n, laenge_km, kurven, ele0, steigt, seed, t0, dauer_s, rund=False):
    rnd = random.Random(seed); pts = []; hrb = (seed * 7) % 25
    for i in range(n):
        u = i / (n - 1)
        if rund:
            w = 2 * math.pi * u; r = laenge_km / (2 * math.pi) / 111.0
            lat = lat0 + r * math.sin(w) * 0.9 + 0.0006 * math.sin(w * kurven); lon = lon0 + r * (math.cos(w) - 1) * 1.45 + 0.0006 * math.cos(w * kurven + 1)
        else:
            lat = lat0 + u * laenge_km / 111.0 * 0.8 + 0.0035 * math.sin(u * math.pi * kurven + seed)
            lon = lon0 + u * laenge_km / 75.0 * 0.6 + 0.0045 * math.cos(u * math.pi * kurven * 0.8 + seed)
        amp = min(12, steigt * 0.03 + 1)
        ele = ele0 + steigt * (math.sin(u * math.pi) if rund else u) + amp * math.sin(u * 17 + seed) + amp * 0.2 * rnd.random()
        pts.append({"lat": lat, "lon": lon, "ele": round(ele, 1), "t": t0 + int(u * dauer_s * 1000), "hr": int(100 + hrb + 35 * math.sin(u * 3.1) + rnd.randint(-3, 3))})
    return pts


def ski_tag(start_ms, seed=7):
    """Erfundener Skitag in einem erfundenen Skigebiet (Lage frei erfunden, 47,0 N / 11,0 O): drei Pisten vom selben Gipfel ins selbe Tal, eine Bahn zurück, zehn Abfahrten, Mittagspause. 2 s Takt, leichtes GPS-Zittern."""
    rnd = random.Random(seed); KY = 111320.0; KX = KY * math.cos(math.radians(47.0))
    ox, oy, oz = 0.0, 0.0, 2100.0; tx, ty, tz = 1800.0, -2200.0, 1500.0      # Gipfelstation, Talstation (Meter, Höhe)
    def piste(off, wellen, ph):
        pl = []
        for i in range(1201):
            u = i / 1200.0; seit = off * math.sin(math.pi * u) ** 1.4 + wellen * math.sin(u * math.pi * 5 + ph) * math.sin(math.pi * u)
            x = ox + (tx - ox) * u + seit * 0.77; y = oy + (ty - oy) * u + seit * 0.63      # quer zur Hauptrichtung
            z = oz + (tz - oz) * (0.55 * u + 0.45 * (1 - math.cos(math.pi * u)) / 2)       # oben steiler, unten flacher, immer abwärts
            pl.append((x, y, z))
        return pl
    pisten = {"A": piste(0, 45, 0.3), "B": piste(160, 60, 1.7), "C": piste(-190, 50, 3.1)}
    lift = [(tx + 150 + (ox + 150 - tx - 150) * i / 400.0, ty + (oy - ty) * i / 400.0, tz + 18 + (oz + 18 - tz - 18) * i / 400.0) for i in range(401)]
    def laufe(pl, v_fkt, t, out):
        """Entlang der Linie mit Geschwindigkeit v(u) fahren."""
        d = [0.0]
        for a, b in zip(pl, pl[1:]): d.append(d[-1] + math.hypot(b[0] - a[0], b[1] - a[1]))
        pos = 0.0
        while pos < d[-1]:
            i = min(len(pl) - 1, max(0, next(k for k, q in enumerate(d) if q >= pos))); out.append((t, *pl[i])); pos += max(0.5, v_fkt(pos / d[-1])) * 2; t += 2000
        out.append((t, *pl[-1])); return t + 2000
    def stehe(pos, t, sek, out):
        for _ in range(int(sek / 2)): out.append((t, *pos)); t += 2000
        return t
    out = []; t = start_ms; folge = "ABACBCABCA"; faktor = [1.0, 0.8, 1.15, 0.9, 1.05, 0.7, 1.1, 0.95, 1.0, 0.85]
    t = stehe(lift[0], t, 120, out)
    for n, k in enumerate(folge):
        t = laufe(lift, lambda u: 5.2, t, out)                       # Bahn hinauf (rund 9 Minuten)
        if n == 5: t = stehe(lift[-1], t, 45 * 60, out)             # Mittagspause oben
        else: t = stehe(lift[-1], t, 25, out)
        f = faktor[n]; t = laufe(pisten[k], lambda u, f=f: f * (6.5 + 7.0 * math.sin(math.pi * u) ** 0.8), t, out)
        t = stehe(pisten[k][-1], t, rnd.randint(70, 190), out)       # Warten an der Talstation
    pts = []
    for (tt, x, y, z) in out:
        pts.append({"lat": 47.0 + (y + rnd.gauss(0, 1.1)) / KY, "lon": 11.0 + (x + rnd.gauss(0, 1.1)) / KX, "ele": round(z + rnd.gauss(0, 1.5), 1), "t": tt, "hr": None, "newSeg": False, "skip": False})
    return pts

TAG = 86400000
def tage(jahr, monat, tag, std=9, minute=0):
    return int(datetime.datetime(jahr, monat, tag, std, minute, tzinfo=datetime.timezone.utc).timestamp() * 1000) - 3600000

TOUREN = [  # Name, Sportart, (Start), lat, lon, Punkte, km, Kurven, ele0, Aufstieg, Dauer in Sekunden, Rundtour, Bewertung
    ("Rundweg um den Beispielsee", "hike", tage(2026, 11, 22, 10), 47.50, 10.30, 160, 9.4, 5, 780, 120, 9000, True, 4),
    ("Gipfeltour Musterspitze", "mountaineering", tage(2026, 10, 11, 7, 30), 47.43, 10.35, 240, 14.2, 6, 1080, 1180, 21000, False, 5),
    ("Radtour am Flussweg", "bike", tage(2026, 9, 6, 9), 47.62, 10.15, 300, 52.0, 4, 650, 310, 11700, False, 4),
    ("Hüttenrunde Probealm", "hike", tage(2026, 8, 15, 8, 45), 47.38, 10.28, 220, 16.8, 5, 1100, 840, 18000, True, 5),
    ("Abendlauf im Stadtpark", "run", tage(2026, 11, 26, 18, 10), 47.55, 10.22, 140, 6.1, 7, 720, 40, 2100, True, 3),
    ("Skitour Probejoch", "skitour", tage(2026, 2, 21, 8), 47.34, 10.40, 230, 11.5, 5, 1250, 960, 17400, False, 5),
    ("Mountainbike Beispielwald", "mtb", tage(2026, 7, 4, 10), 47.58, 10.05, 260, 28.3, 6, 700, 720, 9900, True, 4),
    ("Spaziergang zur Kapelle", "walk", tage(2026, 11, 2, 14), 47.52, 10.27, 120, 3.2, 3, 760, 35, 3000, True, 3),
    ("Schneeschuhtour Probewiese", "snowshoe", tage(2026, 1, 17, 9, 30), 47.40, 10.33, 150, 7.4, 4, 1300, 380, 11000, True, 4),
    ("Gipfelrunde Musterkopf", "hike", tage(2025, 10, 4, 8), 47.45, 10.19, 200, 13.0, 5, 900, 690, 16200, True, 4),
    ("Radrunde Beispielland", "racebike", tage(2025, 6, 14, 8, 15), 47.66, 10.20, 320, 78.5, 5, 640, 640, 14400, True, 4),
    ("Wanderung Beispielschlucht", "hike", tage(2025, 5, 3, 9), 47.48, 10.38, 180, 12.1, 5, 820, 450, 13200, False, 4),
]

def seed(pg):
    """Beispieltouren anlegen (über denselben Weg wie die Aufzeichnung: Tours.add)."""
    for (name, sport, t0, la, lo, n, km, kv, e0, up, dauer, rund, bew) in TOUREN:
        pts = strecke(la, lo, n, km, kv, e0, up, len(name), t0, dauer, rund)
        pg.evaluate("""async ([name, sport, pts, bew]) => { const r = await Tours.add({ name, sport, pts, src: 'rec' }); const t = r.tour; t.stars = bew; t.starsMan = 1; t.hr_ = 0; await DB.put('tours', t); }""", [name, sport, pts, bew])
    pg.evaluate("Tours.invalidate()")

FEST = datetime.datetime(2026, 12, 16, 12, 0, tzinfo=datetime.timezone(datetime.timedelta(hours=1)))      # 16. Dezember 2026, 12:00 Uhr (MEZ); nach dem Skitag der Szene „skitag“ (12.12.2026)
FREMD = []         # Adressen, die der Browser angefragt hat und die abgewiesen wurden (sollte leer bleiben, außer Kacheln u. Ä., die oben nachgestellt werden)

def start(pw, port, dark=False, width=390):
    b = pw.chromium.launch(args=["--lang=de"], env=dict(os.environ, LANGUAGE="de", LANG="de_DE.UTF-8"))      # deutsche Datums- und Zeitfelder (16.12.2026, 09:00)
    ctx = b.new_context(viewport={"width": width, "height": 844}, device_scale_factor=2, locale="de-DE", timezone_id="Europe/Berlin", color_scheme="dark" if dark else "light",
                        permissions=["geolocation"], geolocation={"latitude": 47.5, "longitude": 10.3})
    ctx.add_init_script(TW.MOCK)
    ctx.add_init_script("""(() => { const c0 = window.MTApp.call; window.MTApp.version = () => '""" + VERSION + """'; window.MTApp.resumeInterrupted = () => true; window.MTApp.batteryUnrestricted = () => false;
      const fest = { mediaStatus: { anzahl: 15, bytes: 38 * 1048576, neu: 4, neuBytes: 9 * 1048576, last: Date.now() - 6 * 86400000 }, mediaFolder: { tree: 'x', name: 'Sicherung (SD-Karte)', ok: true } };
      window.MTApp.call = (id, m, a) => { if (m in fest) { setTimeout(() => window.__mtcb(+id, true, JSON.stringify(fest[m])), 5); return; } return c0.call(window.MTApp, id, m, a); }; })();""")
    ctx.clock.install(time=FEST)            # feste Startzeit (die Uhr läuft von dort an normal weiter; eine stehende Uhr würde Leaflets Einblenden der Kacheln anhalten): Bilder mit Tagesdatum („heute“, Wochen-Serie, Jahr) sind reproduzierbar
    pg = ctx.new_page()
    FREMD.clear()
    def fremd(r):                            # alles außer dem lokalen Server und den hier nachgestellten Diensten: nichts geht ins Netz
        FREMD.append(r.request.url); r.abort()
    ctx.route(lambda u: not u.startswith("http://127.0.0.1"), fremd)           # über den Kontext, damit auch Web-Worker erfasst sind
    ctx.route(re.compile(r"https?://([^/]*\.)?(overpass[^/]*|maps\.mail\.ru)/.*"), lambda r: r.fulfill(status=200, content_type="application/json", headers={"access-control-allow-origin": "*"}, body=json.dumps({"elements": []})))
    def tile(r):
        m = re.search(r"/(\d+)/(\d+)/(\d+)\.png", r.request.url)
        z, x, y = (int(g) for g in m.groups()) if m else (0, 0, 0)
        r.fulfill(status=200, body=kachel(z, x, y), content_type="image/png", headers={"access-control-allow-origin": "*"})
    for host in ("**/tile.openstreetmap.org/**", "**/*.tile.opentopomap.org/**", "**/tile.opentopomap.org/**", "**/server.arcgisonline.com/**"):
        pg.route(host, tile)
    def brouter(r):
        m = re.search(r"lonlats=([^&]+)", r.request.url); ps = [tuple(float(x) for x in q.split(",")) for q in m.group(1).replace("%7C", "|").split("|")] if m else [(10.3, 47.5), (10.31, 47.51)]
        (lo0, la0), (lo1, la1) = ps[0], ps[-1]; k = hash((round(lo0, 4), round(la0, 4))) % 7
        co = [[lo0 + (lo1 - lo0) * u + 0.0012 * math.sin(u * 11 + k), la0 + (la1 - la0) * u + 0.0009 * math.cos(u * 9 + k), 850 + 120 * math.sin(u * 3 + k) + 140 * u] for u in [i / 40 for i in range(41)]]
        r.fulfill(status=200, content_type="application/json", headers={"access-control-allow-origin": "*"}, body=json.dumps({"features": [{"geometry": {"coordinates": co}}]}))
    pg.route("**/brouter.de/**", brouter)
    def dem(r):
        m = re.search(r"/(\d+)/(\d+)/(\d+)\.png", r.request.url); z, x, y = (int(g) for g in m.groups()) if m else (0, 0, 0)
        r.fulfill(status=200, body=dem_kachel(z, x, y), content_type="image/png", headers={"access-control-allow-origin": "*"})
    pg.route("**/elevation-tiles-prod/**", dem)
    def sat(r):
        m = re.search(r"/(\d+)/(\d+)/(\d+)", r.request.url.split("?")[0].replace("/tile/", "/")); z, y, x = (int(g) for g in m.groups()) if m else (0, 0, 0)      # Esri: …/tile/{z}/{y}/{x}
        r.fulfill(status=200, body=sat_kachel(z, x, y), content_type="image/png", headers={"access-control-allow-origin": "*"})
    pg.route("**/server.arcgisonline.com/**", sat)
    pg.route("**/nominatim.openstreetmap.org/**", lambda r: r.fulfill(status=200, content_type="application/json", headers={"access-control-allow-origin": "*"},
             body=json.dumps({"address": {"state": "Bayern", "country": "Deutschland", "country_code": "de"}} if "/reverse" in r.request.url else [])))
    def bild(r):
        pid = re.search(r"/(?:photo|thumb)/([^/.?]+)", r.request.url).group(1)
        k = sum(map(ord, pid))
        r.fulfill(status=200, body=foto([(90, 140, 190), (200, 140, 90), (110, 170, 120), (150, 130, 190)][k % 4], k), content_type="image/jpeg")
    pg.route("**/photo/**", bild); pg.route("**/thumb/**", bild)
    pg.goto(f"http://127.0.0.1:{port}/index.html"); pg.wait_for_selector("#tabs a")
    return b, ctx, pg

def go(pg, h, sel=None, warte=500):
    pg.evaluate("h => { if (location.hash === h) Nav.render(); else location.hash = h; }", h)
    if sel: pg.wait_for_selector(sel)
    pg.wait_for_timeout(warte)

def foto_seed(pg):
    """Beispielfotos zu einigen Touren (Zeit innerhalb der Tour)."""
    pg.evaluate("""async () => { const ts = await DB.all('tours'); let k = 0;
      for (const t of ts.filter(x => x.status !== 'planned').sort((a, b) => b.start - a.start).slice(0, 5)) for (let i = 0; i < 3; i++) { await Photos.addMeta([{ id: 'bsp' + (k++) + 'abcdef', name: 'IMG_' + k + '.jpg', ts: t.start + (i + 1) * 600000, w: 640, h: 480, src: 'galerie' }]); } }""")

def shot(pg, name, voll=False, el=None):
    pfad = os.path.join(OUT, name + ".png")
    if el: pg.locator(el).screenshot(path=pfad)
    else: pg.screenshot(path=pfad, full_page=False)
    print("Bild", name)



LEISE = "() => { const t = document.querySelector('#toast'); return !t || !t.classList.contains('on'); }"

def leise(pg): pg.wait_for_function(LEISE, timeout=30000)
def sheet_zu(pg): pg.evaluate("(sheet.stack || []).slice().forEach(x => x.close())"); pg.wait_for_timeout(300)
def tour_id(pg, anfang): return pg.evaluate("n => DB.all('tours').then(a => a.find(t => t.name.startsWith(n)).id)", anfang)
def rollen(pg, y): pg.evaluate("y => { document.querySelector('#view').scrollTop = y }", y); pg.wait_for_timeout(350)
def oeffne_buch(pg, bid):
    """Buch aufklappen, falls es zu ist (der Zustand bleibt je Gerät gemerkt)."""
    if pg.locator(f".fu-book[data-id='{bid}'] .fu-body").count() == 0: pg.click(f".fu-book[data-id='{bid}'] .fu-head")
    pg.wait_for_selector(f".fu-book[data-id='{bid}'] .fu-body"); pg.wait_for_timeout(500)
def reiter(pg, name):
    """Wanderführer ab 2.52.0: Reiter „buecher“, „entdecken“ oder „ordner“ wählen (die Wahl bleibt gemerkt)."""
    if pg.get_attribute(f"#fu-tabs-{name}", "aria-selected") != "true": pg.click(f"#fu-tabs-{name}")
    pg.wait_for_timeout(500)
def buchtour_menue(pg, bid, tid, eintrag):
    """Menü ⋮ einer Buchtour (ab 2.52.0) öffnen und den Eintrag wählen (fu-ta-beschr, fu-ta-meine, fu-ta-karte …)."""
    pg.locator(f".fu-book[data-id='{bid}'] .fu-trow[data-b='{tid}'] [data-a=tmenu]").click(); pg.wait_for_selector(".sheet"); pg.wait_for_timeout(300)
    pg.click(f"#{eintrag}")
def zeige(pg, sel, block="start"):
    pg.evaluate("([s, b]) => document.querySelector(s).scrollIntoView({ block: b })", [sel, block]); pg.wait_for_timeout(350)

def shot(pg, name, nur=None, meldung=False):
    if nur and name not in nur: return
    if not meldung: leise(pg)
    pg.wait_for_timeout(200)
    pg.screenshot(path=os.path.join(OUT, name + ".png")); print("Bild", name)

def szenen(pg, nur):
    S = lambda name: shot(pg, name, nur)
    # ---- 0. leer ----
    pg.wait_for_timeout(600); S("start-leer")
    pg.click("text=Nein, nur das Tagebuch"); pg.wait_for_timeout(400)
    seed(pg); foto_seed(pg)
    pg.evaluate("""async () => { const ts = await DB.all('tours');
      const tag = { 'Rundweg um den Beispielsee': ['Beispielland'], 'Hüttenrunde Probealm': ['Beispielland', 'Hütten'], 'Gipfelgrat Musterspitze': [], 'Gipfeltour Musterspitze': ['Gipfel'], 'Gipfelrunde Musterkopf': ['Gipfel'] };
      for (const t of ts) { if (tag[t.name] && tag[t.name].length) { t.tags = tag[t.name]; await DB.put('tours', t); }
        if (t.name.startsWith('Rundweg')) { t.note = 'Ruhige Runde am Morgen, Nebel über dem Wasser. Auf dem Rückweg Einkehr im Gasthof.'; await DB.put('tours', t); } }
      Tours.invalidate(); }""")
    # ---- 1. Start, Mehr, Touren ----
    go(pg, "#/start", "#hero", 1500); S("start")
    rollen(pg, 560); S("start-unten")
    go(pg, "#/mehr", "#m-settings", 500); S("mehr")
    go(pg, "#/", "a.tour", 1500); S("touren")
    pg.click("#filterbtn"); pg.wait_for_selector(".sheet"); S("touren-filter"); sheet_zu(pg)
    pg.click("#touradd"); pg.wait_for_selector("#newrec"); S("touren-neu"); sheet_zu(pg)
    # ---- 2. Tourseite ----
    tid = tour_id(pg, "Hüttenrunde")
    go(pg, "#/tour/" + tid, ".tourp .kpis.big", 2500); S("tour")
    rollen(pg, 520); S("tour-mitte")
    rollen(pg, 1100); S("tour-unten")
    rollen(pg, 0)
    # 2.43.0: drei Wege statt des Menüs „⋮“ – „Bearbeiten“ und „Teilen & Export“ als Bilder, „Ansehen“ und das Blatt „Höhe korrigieren“ dazu
    pg.click("#tw-bearbeiten"); pg.wait_for_selector(".sheet .twblatt"); pg.wait_for_timeout(500); S("tour-menue"); sheet_zu(pg)
    pg.click("#tw-teilen"); pg.wait_for_selector(".sheet .twblatt"); pg.wait_for_timeout(500); S("tour-menue2"); sheet_zu(pg)
    pg.click("#tw-ansehen"); pg.wait_for_selector(".sheet .twblatt"); pg.wait_for_timeout(500); S("tour-ansehen"); sheet_zu(pg)
    pg.click("#tw-bearbeiten"); pg.click("#tw-hoehe"); pg.wait_for_selector("#ele-dem"); pg.wait_for_timeout(500); S("tour-hoehe"); sheet_zu(pg)

    SZ = set(os.environ.get("TD_SZENEN", "").split(",")) - {""}      # nur zum Entwickeln: TD_SZENEN=fuehrer,flug …

    def szene(f):
        if SZ and f.__name__ not in SZ: return
        try: f()
        except Exception as e: print("FEHLER in", f.__name__, "->", str(e)[:300])

    # ---- 3. Planung und geplante Touren ----
    def plan():
        pg.evaluate("""async () => { const mk = (name, sport, la, lo, n, off) => { const pts = []; for (let i = 0; i < n; i++) { const u = i / (n - 1); pts.push({ lat: la + u * 0.05 + 0.006 * Math.sin(u * 9 + off), lon: lo + u * 0.06 + 0.008 * Math.cos(u * 7 + off), ele: 900 + 400 * Math.sin(u * 3) + 8 * Math.sin(u * 30) }); } return Tours.add({ name, sport, pts, src: 'plan', status: 'planned', ohneZeit: true, bewusst: true }); };
          await mk('Seenrunde Beispielsee', 'hike', 47.50, 10.30, 90, 0); await mk('Almwanderung Probealm', 'hike', 47.38, 10.28, 110, 1); await mk('Gipfelgrat Musterspitze', 'mountaineering', 47.43, 10.35, 120, 2);
          await mk('Radrunde Flusstal', 'bike', 47.62, 10.15, 140, 3); await mk('Schneeschuhrunde Probewiese', 'snowshoe', 47.40, 10.33, 80, 4); await mk('Seenrunde Beispielsee', 'hike', 47.502, 10.302, 95, 0.2); Tours.invalidate(); }""")
        go(pg, "#/plan", ".pmap", 1500)
        box = pg.locator(".pmap").bounding_box()
        for dx, dy in [(-90, 60), (-20, -40), (60, 10), (110, -60)]:
            pg.mouse.click(box["x"] + box["width"] / 2 + dx, box["y"] + box["height"] / 2 + dy); pg.wait_for_timeout(700)
        pg.wait_for_timeout(800); S("plan")
        pg.evaluate("document.querySelector('.ppanel') && (document.querySelector('#view').scrollTop = 400)"); pg.wait_for_timeout(300); S("plan-unten")
        pg.evaluate("location.hash = '#/geplant'")
        try:
            pg.wait_for_selector(".sheet", timeout=3000); pg.click(".sheet .btn.danger, .sheet .btn.pri", timeout=3000); pg.wait_for_timeout(800)
        except Exception as e: print("keine Rückfrage:", str(e)[:80])
    szene(plan)
    def geplant():
        go(pg, "#/geplant", "#gp-list", 1200); S("geplant")
        pg.evaluate("""async () => { await Ordner.speichereListe(['Allgäu', 'Winter']); const ts = await Tours.list();
          for (const t of ts.filter(x => x.status === 'planned')) { if (/Seenrunde|Almwanderung|Gipfelgrat/.test(t.name)) t.folder = 'Allgäu'; if (/Schneeschuh/.test(t.name)) t.folder = 'Winter'; await Tours.save(t); } Tours.invalidate(); }""")
        go(pg, "#/geplant", "#gp-list", 1200); S("geplant-ordner")
        pg.click("#gp-list [data-a=more] >> nth=0"); pg.wait_for_selector(".sheet"); pg.wait_for_timeout(400); S("geplant-menue"); sheet_zu(pg)
        pg.click("#gp-list input[type=checkbox] >> nth=0"); pg.click("#gp-list input[type=checkbox] >> nth=1"); pg.wait_for_timeout(300); S("geplant-auswahl")
        pg.click("#gp-move-n"); pg.wait_for_selector(".sheet"); pg.wait_for_timeout(400); S("geplant-verschieben"); sheet_zu(pg)
        t = tour_id(pg, "Seenrunde")
        go(pg, "#/tour/" + t, ".banner", 2000); S("tour-geplant")
        rollen(pg, 500); S("tour-geplant-unten")
    szene(geplant)

    # ---- 4. Aufzeichnen ----
    def aufzeichnen():
        go(pg, "#/rec", ".bigstart", 800); S("aufzeichnen")
        rollen(pg, 700); S("aufzeichnen-unten"); rollen(pg, 0)      # 2.43.0: die Seite ist kurz – das Bild zeigt ihr Ende mit „Außerdem“
        pg.click("#rec-karte"); pg.wait_for_selector("#rec-vorladen"); pg.wait_for_timeout(500); S("aufzeichnen-karte"); sheet_zu(pg)
        pg.click("#rec-mehr"); pg.wait_for_selector(".sheet"); pg.wait_for_timeout(400); S("aufzeichnen-sportarten"); sheet_zu(pg)
        t = tour_id(pg, "Seenrunde")
        pg.evaluate("async id => { const t = (await DB.all('tours')).find(x => x.id === id); startWith(t, await Tours.points(id)); }", t)
        pg.wait_for_selector("#rec-route[data-route='1']", timeout=8000); pg.wait_for_timeout(500); S("aufzeichnen-route-zeile")      # 2.43.0: Zeile „Route: Name · km“, der Rest im Blatt
        pg.click("#rec-route"); pg.wait_for_selector("#rroutesel", timeout=8000); pg.wait_for_timeout(800); S("aufzeichnen-route"); sheet_zu(pg)
        # laufende Aufzeichnung
        pg.evaluate("""() => { const o = MTApp.points; MTApp.points = () => JSON.stringify(Array.from({ length: 40 }, (_, i) => [47.5 + i * 0.0004 + 0.0006 * Math.sin(i / 4), 10.3 + i * 0.0006])); }""")
        pg.click(".bigstart"); pg.wait_for_selector(".bigtime"); pg.wait_for_timeout(500)
        pg.evaluate("Object.assign(window.__rec, { dist_m: 4210, up_m: 182, down_m: 35, alt_m: 1123, active_s: 3725, count: 410, lat: 47.516, lon: 10.3234, speed_ms: 1.3, fix_age_s: 2, fix_acc_m: 6 })")
        pg.wait_for_timeout(2200); S("aufzeichnen-laeuft")
        rollen(pg, 600); S("aufzeichnen-laeuft-unten"); rollen(pg, 0)
        pg.evaluate("window.__rec.state = 'paused'"); pg.wait_for_timeout(1800); S("aufzeichnen-pause")
        pg.evaluate("window.__rec.state = 'idle'; window.__routeName = ''; window.__routePts = ''; sessionStorage.clear(); DB.kvSet('recRoute', null)")
        go(pg, "#/start", "#hero", 800)
    szene(aufzeichnen)

    # ---- 5. Import ----
    def importieren():
        go(pg, "#/import", ".list", 800); S("import")
        rollen(pg, 500); S("import-unten"); rollen(pg, 0)
        pg.click("text=Komoot"); pg.wait_for_selector(".sheet"); pg.wait_for_timeout(400); S("import-komoot"); sheet_zu(pg)
        pg.click("text=Garmin, Suunto, Polar, Wahoo, Coros"); pg.wait_for_selector(".sheet"); pg.wait_for_timeout(400); S("import-weitere"); sheet_zu(pg)
        pg.click("text=Zepp / Amazfit"); pg.wait_for_selector(".sheet"); pg.wait_for_timeout(400); S("import-zepp"); sheet_zu(pg)
        # dieselbe Datei noch einmal: übersprungen, schon vorhanden
        r = pg.evaluate("""async () => { const t = (await DB.all('tours')).find(x => x.name.startsWith('Rundweg')); const pts = await Tours.points(t.id);
          const x = Geo.gpx(t.name, t.sport, pts); const r = await ImportLog.lauf(() => Import.fromData('rundweg-beispielsee.gpx', new TextEncoder().encode(x), 'file')); toast(Import.describe(r), 9000); return Import.describe(r); }""")
        print("Import:", r); pg.wait_for_timeout(400); shot(pg, "import-meldung", nur, meldung=True)
        leise(pg)
        go(pg, "#/aufraeumen", "#au-liste", 800)      # 2.44.0: „Beim Import übersprungen“ steht unter Mehr → Aufräumen
        pg.click("#au-skip"); pg.wait_for_selector(".sheet"); pg.wait_for_timeout(500); S("import-uebersprungen"); sheet_zu(pg)
    szene(importieren)

    # ---- 6. Wanderführer ----
    def fuehrer():
        pg.evaluate("""async () => { const T = await Tours.list(); const gp = n => T.find(t => t.name.startsWith(n));
          const feste = [['Rundweg um den Beispielsee', 'Tour 1 · Rund um den Beispielsee'], ['Hüttenrunde Probealm', 'Tour 2 · Zur Probealm'], ['Gipfelrunde Musterkopf', 'Tour 3 · Über den Musterkopf'], ['Wanderung Beispielschlucht', 'Tour 4 · Durch die Beispielschlucht']];
          const ok = [];
          for (const [n, titel] of feste) { const t = gp(n), pts = await Tours.points(t.id); ok.push({ name: titel.slice(0, 6) + '.gpx', text: Geo.gpx(titel, 'hike', pts) }); }
          const fremd = (titel, la, lo, k) => { const pts = []; for (let i = 0; i < 80; i++) { const u = i / 79; pts.push({ lat: la + u * 0.03 + 0.004 * Math.sin(u * 8 + k), lon: lo + u * 0.04 + 0.005 * Math.cos(u * 6 + k), ele: 1000 + 200 * Math.sin(u * 3) }); } return { name: 'Tour ' + (5 + k) + '.gpx', text: Geo.gpx(titel, 'hike', pts) }; };
          ok.push(fremd('Tour 5 · Zum Aussichtsturm', 47.47, 10.2, 0), fremd('Tour 6 · Bergsee-Runde', 47.44, 10.26, 1), fremd('Tour 7 · Grat und Gipfel', 47.41, 10.3, 2));
          await Buecher.speichere(null, 'Wanderführer Beispielland', { ok, bad: [] });
          const ok2 = [0, 1, 2, 3].map(k => fremd('Tour ' + (k + 1) + ' · Allgäuer Wiesenweg ' + (k + 1), 47.55 + k * 0.02, 10.1, k + 3)).map((x, k) => Object.assign(x, { name: 'T' + (k + 1) + '.gpx' }));
          await Buecher.speichere(null, 'Genusswanderungen Voralpen', { ok: ok2, bad: [] }); }""")
        cov = lambda f1, f2, f3, f4, t: base64.b64encode(foto_cover(f1, f2, f3, f4, t)).decode()
        pg.evaluate("""async c => { const b = await Buecher.liste(); await Buecher.setzeCover(b[0].id, 'data:image/jpeg;base64,' + c[0]); await Buecher.setzeCover(b[1].id, 'data:image/jpeg;base64,' + c[1]); }""",
                    [cov((60, 110, 150), (230, 190, 120), (40, 70, 80), (25, 45, 50), "Beispielland"), cov((120, 150, 90), (240, 220, 170), (70, 100, 70), (40, 65, 50), "Voralpen")])
        go(pg, "#/fuehrer", ".fu-book", 600)
        pg.wait_for_function("() => !Buecher._run && document.querySelector('#fu-sync') && document.querySelector('#fu-sync').hidden", timeout=60000); pg.wait_for_timeout(600)
        S("fuehrer")
        pg.click(".fu-head >> nth=0"); pg.wait_for_selector("button.fu-t.open"); pg.wait_for_timeout(500)
        zeige(pg, ".fu-book"); S("fuehrer-buch")
        rollen(pg, 500); S("fuehrer-buch2")
        # Buchtour offen: Karte + Als Planung übernehmen
        pg.click("button.fu-t.open >> nth=0"); pg.wait_for_selector(".sheet"); pg.wait_for_timeout(1500); S("fuehrer-buchtour"); sheet_zu(pg)
        t = tour_id(pg, "Rundweg")
        go(pg, "#/tour/" + t, ".tourp", 2000); rollen(pg, 420); S("tour-buch")
        rollen(pg, 0); pg.click("#tw-bearbeiten"); pg.wait_for_selector(".sheet .twblatt"); pg.wait_for_timeout(500); S("tour-menue-buch"); sheet_zu(pg)
        go(pg, "#/fuehrer", ".fu-book", 800)
        pg.wait_for_function("() => !Buecher._run && document.querySelector('#fu-sync') && document.querySelector('#fu-sync').hidden", timeout=60000)
        zeige(pg, "#fu-namen"); pg.wait_for_timeout(300); S("fuehrer-namen-banner")
        pg.click("#fu-nm-open"); pg.wait_for_selector("#fu-nm"); pg.wait_for_timeout(600); S("fuehrer-namen")
        pg.evaluate("document.querySelector('#fu-nm-alle').click()"); pg.wait_for_timeout(400); S("fuehrer-namen-alle")
        pg.click("#fu-nm-go"); pg.wait_for_timeout(900); S("fuehrer-namen-fertig")
        sheet_zu(pg)
        pg.click(".fu-book [data-a=manage]"); pg.wait_for_selector(".sheet"); pg.wait_for_timeout(600); S("fuehrer-verwalten"); sheet_zu(pg)
        pg.click("#fu-menu"); pg.wait_for_selector(".sheet"); pg.wait_for_timeout(500); S("fuehrer-uebertragen")      # ab 2.52.0: Übertragen steht im Menü ⋮ der Kopfzeile
        sheet_zu(pg)
    def namen_zurueck():
        """Die Szene „fuehrer“ benennt Touren um; danach immer die alten Namen zurückholen, sonst finden die späteren Szenen (Tour „Hüttenrunde“ …) ihre Touren nicht."""
        pg.evaluate("async () => { const ids = (await Tours.list()).filter(t => NamenCalc.kannZurueck(t)).map(t => t.id); if (ids.length) await Buecher.namenZurueck(ids); Tours.invalidate(); }")
        sheet_zu(pg)
    try: szene(fuehrer)
    finally: namen_zurueck()
    def fuehrer_doppelt():
        nid = pg.evaluate("""async () => { const l = await Buecher.liste(), b = l.find(x => x.name === 'Wanderführer Beispielland'), nid = 'dbl' + b.id.slice(3);
          await Buecher.aendere(l => l.concat([Object.assign(JSON.parse(JSON.stringify(b)), { id: nid, name: 'Wanderführer Beispielland (2. Auflage)', cover: null })]));
          await DB.kvSet('guidepts:' + nid, await DB.kvGet('guidepts:' + b.id, {})); return nid; }""")
        go(pg, "#/fuehrer", ".fu-book", 800); pg.wait_for_selector("#fu-dp-banner", timeout=60000); zeige(pg, "#fu-dp-banner", "center"); S("fuehrer-doppelt")
        pg.click("#fu-dp-open"); pg.wait_for_selector("#fu-zs"); pg.wait_for_timeout(700)
        pg.evaluate("document.querySelector('#fu-zs input[type=checkbox]') && !document.querySelector('#fu-zs input[type=checkbox]').checked && document.querySelector('#fu-zs input[type=checkbox]').click()"); pg.wait_for_timeout(400); S("fuehrer-zusammen"); sheet_zu(pg)
        pg.evaluate("id => Buecher.entferne(id)", nid)
    szene(fuehrer_doppelt)


    # ---- 6b. Wanderführer ab 2.47.0: Beschreibung, Bewertung, Einkehr, Vorschläge, Eigener Wanderführer ----
    def fuehrer_neu():
        info = pg.evaluate("""async () => { const b = (await Buecher.liste()).find(x => x.name === 'Wanderführer Beispielland'); return { id: b.id, t: b.touren.map(t => ({ id: t.id, title: t.title })) }; }""")
        bid = info["id"]; T = {t["title"][:6]: t["id"] for t in info["t"]}
        texte = {
            "Tour 1": "Tour 1 · Rund um den Beispielsee\nEine ruhige Runde um den See, fast ohne Steigung und auch mit Kindern gut zu gehen.\n\nWEGVERLAUF\nVom Parkplatz am Nordufer folgst du dem Uferweg gegen den Uhrzeigersinn. Am Ostufer führt ein kurzer Steg über das Moor.\n\nDaten\nLänge: 9,0 km\nAufstieg: 150 m\nGehzeit: 2 Std. 45 Min.\n\nEINKEHR\n- Gasthof Seeblick (erfunden), Ruhetag Montag\n\nQUELLEN\n- Beispielbuch, Tour 1 (erfundene Angabe)",
            "Tour 2": "Tour 2 · Zur Probealm\nAufstieg durch den Wald zur bewirtschafteten Alm, oben weite Sicht auf die Beispielberge.\n\nDaten\nLänge: 17,0 km\nAufstieg: 800 m\nGehzeit: 5 Std.\n\nRAST UND EINKEHR\n- Probealm (erfunden), nur im Sommer geöffnet\n\nQUELLEN\n- Beispielbuch, Tour 2 (erfundene Angabe)",
            "Tour 5": "Tour 5 · Zum Aussichtsturm\nKurze Tour mit Aussichtsturm am Ende. Im Winter kann der Weg gesperrt sein.\n\nDaten\nLänge: 5,5 km\nAufstieg: 210 m\n\nEINKEHR\n- Turmstüberl (erfunden)\n\nQUELLEN\n- Beispielbuch, Tour 5 (erfundene Angabe)",
            "Tour 6": "Tour 6 · Bergsee-Runde\nEine Runde zum Bergsee, nur im Sommer sinnvoll.\n\nDaten\nLänge: 8,0 km\nAufstieg: 420 m\n\nQUELLEN\n- Beispielbuch, Tour 6 (erfundene Angabe)",
        }
        pg.evaluate("([b, o]) => DB.kvSet('guidetext:' + b, { t: o })", [bid, {T[k]: {"t": tx, "o": tx, "e": 0} for k, tx in texte.items()}])
        farben = [(90, 140, 190), (200, 140, 90), (110, 170, 120), (150, 130, 190)]
        for k, anz in (("Tour 1", 3), ("Tour 2", 2)):
            for i in range(anz):
                uri = "data:image/jpeg;base64," + base64.b64encode(foto(farben[(i + (1 if k == "Tour 2" else 0)) % 4], 7 + i, 600, 400)).decode()
                pg.evaluate("([b, t, u]) => Buecher.bildPlus(b, t, u)", [bid, T[k], uri])
        go(pg, "#/fuehrer", ".fu-book", 800); pg.wait_for_function("() => !Buecher._run && document.querySelector('#fu-sync') && document.querySelector('#fu-sync').hidden", timeout=60000)
        reiter(pg, "buecher"); oeffne_buch(pg, bid)
        zeige(pg, f".fu-book[data-id='{bid}']"); S("fuehrer-beschr-liste")
        buchtour_menue(pg, bid, T["Tour 1"], "fu-ta-beschr"); pg.wait_for_selector("#fu-bs"); pg.wait_for_timeout(900); S("fuehrer-beschr")
        pg.evaluate("document.querySelector('.sheet-b').scrollTop = 420"); pg.wait_for_timeout(400); S("fuehrer-beschr2")
        pg.evaluate("document.querySelector('.sheet-b').scrollTop = 0"); pg.wait_for_timeout(300)
        pg.click("#fu-bs-edit"); pg.wait_for_selector("#fu-bs-text"); pg.evaluate("document.querySelector('.sheet-b').scrollTop = 0"); pg.wait_for_timeout(500); S("fuehrer-beschr-bearbeiten"); sheet_zu(pg)
        # Bewertung und Notiz
        buchtour_menue(pg, bid, T["Tour 5"], "fu-ta-meine"); pg.wait_for_selector("#fu-mn"); pg.wait_for_timeout(400)
        pg.click("#fu-mn-rate .star[data-n='4']"); pg.fill("#fu-mn-text", "Parkplatz früh voll, am besten vor neun Uhr kommen."); pg.wait_for_timeout(400); S("fuehrer-bewertung")
        pg.click("#fu-mn-save"); pg.wait_for_selector("#fu-mn", state="detached"); pg.wait_for_timeout(600)
        buchtour_menue(pg, bid, T["Tour 6"], "fu-ta-meine"); pg.wait_for_selector("#fu-mn"); pg.click("#fu-mn-rate .star[data-n='2']"); pg.click("#fu-mn-save"); pg.wait_for_selector("#fu-mn", state="detached")
        # Einkehr
        reiter(pg, "entdecken"); S("fuehrer-entdecken")      # ab 2.52.0: Vorschläge, Einkehr, Eigener Wanderführer und die Karte aller Buchtouren stehen im Reiter Entdecken
        pg.click("#fu-einkehr"); pg.wait_for_selector("#fu-ek-hinweis"); pg.wait_for_timeout(600); S("fuehrer-einkehr"); sheet_zu(pg)
        # Vorschläge (Ausgangsort: erfundener Heimatort)
        pg.evaluate("""async () => { await Set_.set('homeName', 'Beispielstadt'); await Set_.set('homeLat', '47.50000'); await Set_.set('homeLon', '10.30000'); }""")
        pg.evaluate("() => { window.__mr = Math.random; let z = 20261216; Math.random = () => (z = (z * 1664525 + 1013904223) % 4294967296) / 4294967296; }")      # die Ziehung der Vorschläge ist zufällig: feste Folge, damit das Bild gleich bleibt
        pg.click("#fu-vorschlag"); pg.wait_for_selector("#fu-vs-list .fu-vt, #fu-vs-none", timeout=20000); pg.wait_for_timeout(900); S("fuehrer-vorschlaege"); sheet_zu(pg)
        pg.evaluate("() => { Math.random = window.__mr; }")
    szene(fuehrer_neu)

    def fuehrer_eigen():
        go(pg, "#/fuehrer", "#fu-tabs", 800); pg.wait_for_function("() => !Buecher._run && document.querySelector('#fu-sync') && document.querySelector('#fu-sync').hidden", timeout=60000)
        reiter(pg, "entdecken"); pg.wait_for_selector("#fu-eigen"); S("fuehrer-eigen")
        pg.click("#fu-eigen"); pg.wait_for_selector("#fue-rg"); pg.wait_for_function("() => document.querySelectorAll('#fue-list label').length > 0 || document.querySelector('#fue-none')", timeout=30000)
        pg.select_option("#fue-rg", "Bayern"); pg.click("#fue-sp [data-sport=hike]"); pg.wait_for_function("() => document.querySelectorAll('#fue-list label').length > 0", timeout=20000); pg.wait_for_timeout(600)
        S("fuehrer-eigen-anlegen")
        pg.evaluate("document.querySelector('#fue-list').scrollIntoView({ block: 'start' })"); pg.wait_for_timeout(400); S("fuehrer-eigen-anlegen2")
        pg.click("#fue-go"); pg.wait_for_selector("#fue-rg", state="detached", timeout=60000); pg.wait_for_timeout(1500)
        b = pg.evaluate("Buecher.liste().then(l => l.filter(x => x.auswahl).map(x => x.id + '|' + x.name))"); print("Eigenes Buch:", b)
        if b:
            bid = b[0].split("|")[0]
            go(pg, "#/fuehrer", "#fu-tabs", 800); pg.wait_for_function("() => !Buecher._run && document.querySelector('#fu-sync') && document.querySelector('#fu-sync').hidden", timeout=60000)
            reiter(pg, "buecher"); oeffne_buch(pg, bid); zeige(pg, f".fu-book[data-id='{bid}']"); S("fuehrer-eigen-buch")
            pg.locator(f".fu-book[data-id='{bid}'] .fu-trow [data-a=tmenu]").first.click(); pg.wait_for_selector(".sheet"); pg.wait_for_timeout(300); pg.click("#fu-ta-beschr"); pg.wait_for_selector("#fu-bs"); pg.wait_for_timeout(900); S("fuehrer-eigen-beschr"); sheet_zu(pg)
            pg.evaluate("id => Buecher.entferne(id)", bid)
    szene(fuehrer_eigen)

    # ---- 6c. Wanderführer ab 2.63.0: Ordner im Reiter Bücher, Nach Region ordnen ----
    def fuehrer_ordner():
        ids = pg.evaluate("""async () => {
          const fremd = (titel, la, lo, k) => { const pts = []; for (let i = 0; i < 60; i++) { const u = i / 59; pts.push({ lat: la + u * 0.03 + 0.004 * Math.sin(u * 8 + k), lon: lo + u * 0.04 + 0.005 * Math.cos(u * 6 + k), ele: 900 + 200 * Math.sin(u * 3) }); } return { name: 'T' + k + '.gpx', text: Geo.gpx(titel, 'hike', pts) }; };
          const defs = [['Wanderführer Gran Canaria', 3], ['Wanderführer Teneriffa', 3], ['Allgäuer Genusstouren', 3], ['Oberstdorf und Umgebung', 2], ['Wandern im Harz', 2], ['Lieblingstouren', 2], ['Wandern auf Mallorca', 3]];
          const ids = [];
          for (const [n, anz] of defs) { const ok = []; for (let k = 0; k < anz; k++) ok.push(fremd('Tour ' + (k + 1) + ' · ' + n.split(' ').pop() + ' ' + (k + 1), 28 + ids.length * 2, 10 + k * 0.05, k + ids.length)); await Buecher.speichere(null, n, { ok, bad: [] }); ids.push((await Buecher.liste()).find(b => b.name === n).id); }
          await DB.kvSet('guideFolders', ['Urlaub']); await DB.kvSet('guideFolderZu', []);
          await Buecher.aendere(l => { l.find(b => b.name === 'Wandern auf Mallorca').ordner = 'Urlaub'; return l; });
          return ids; }""")
        go(pg, "#/fuehrer", ".fu-book", 800); pg.wait_for_function("() => !Buecher._run && document.querySelector('#fu-sync') && document.querySelector('#fu-sync').hidden", timeout=60000)
        reiter(pg, "buecher"); pg.wait_for_selector(".fu-ordner"); rollen(pg, 0); S("fuehrer-ordner-vorher")
        pg.click("#fu-region"); pg.wait_for_selector("#fu-rg-liste"); pg.wait_for_timeout(600); S("fuehrer-region")
        pg.click("#fu-rg-go"); pg.wait_for_selector("#fu-rg", state="detached"); pg.wait_for_timeout(900); leise(pg); rollen(pg, 0); S("fuehrer-ordner")
        pg.evaluate("async ids => { for (const i of ids) await Buecher.entferne(i); await DB.kvSet('guideFolders', []); await DB.kvSet('guideFolderZu', []); await DB.del('kv', 'guideFolderAuto'); }", ids)
    szene(fuehrer_ordner)

    # ---- 7. Karte und Offline-Karten ----
    def karte():
        go(pg, "#/map", ".leaflet-container", 2500); S("karte")
        pg.click("text=Fotos zeigen"); pg.wait_for_timeout(1200); S("karte-fotos")
        pg.click("text=Fotos zeigen"); pg.wait_for_timeout(300)
        pg.evaluate(TW.OFF_MOCK)
        pg.evaluate("""() => { __off.areas = [{ id: 'a1', name: 'Allgäu Beispielland', src: 'topo', kind: 'rect', zmin: 10, zmax: 15, tiles: 640, have: 640, bytes: 15 * 1048576, date: Date.now() - 5 * 86400000, complete: true,
          bbox: [47.40, 10.20, 47.60, 10.45], cover: OfflineCalc.abdeckung(OfflineCalc.rechteck({ s: 47.40, w: 10.20, n: 47.60, e: 10.45 }, 12, 12)) }]; __off.bytes = 15 * 1048576; }""")
        go(pg, "#/offline", "#off-est", 2500); S("offline")
        rollen(pg, 700); S("offline-unten"); rollen(pg, 0)
        pg.click("#off-art button:has-text('Um eine Tour')"); pg.wait_for_selector("#off-tourbox:not([hidden])")
        pg.select_option("#off-tour", tour_id(pg, "Hüttenrunde")); pg.wait_for_timeout(2500); S("offline-tour")
    szene(karte)


    # ---- 8. Fotos ----
    def fotos():
        pg.evaluate("""async () => { await Photos.addMeta([{ id: 'frei1abcdef', name: 'IMG_9001.jpg', ts: 1790000000000, w: 640, h: 480, src: 'galerie' }, { id: 'frei2abcdef', name: 'IMG_9002.jpg', ts: 1790000100000, w: 640, h: 480, src: 'galerie' }]); }""")
        go(pg, "#/photos", ".pgrid", 1500); S("fotos")
        pg.click(".pgrid .pt >> nth=0"); pg.wait_for_selector(".lb"); pg.wait_for_timeout(900); S("foto-vollbild")
        pg.evaluate("window.mtBack()"); pg.wait_for_timeout(300)
        pg.click("text=Karte >> nth=0") if False else None
        pg.evaluate("document.querySelector('#fo-tabs-map').click()"); pg.wait_for_timeout(1500); S("fotos-karte")
        go(pg, "#/sources", ".list", 800); S("fotoquellen")
        pg.click("text=Fotos hinzufügen"); pg.wait_for_selector(".sheet"); pg.wait_for_timeout(500); S("fotoquellen-hinzu"); sheet_zu(pg)
        pg.evaluate("async () => { const ps = await DB.all('photos'); for (const p of ps.filter(x => x.id.startsWith('frei'))) await DB.del('photos', p.id); Photos.invalidate && Photos.invalidate(); }")
    szene(fotos)

    # ---- 9. Erzählung, Bild, Komoot-Paket ----
    def erzaehlung():
        t = tour_id(pg, "Hüttenrunde")
        # Erzählung mit Fotogruppen und einem Kommentar: die Rundtour hat Beispielfotos (foto_seed); ein Foto bekommt einen erfundenen Kommentar
        t2 = tour_id(pg, "Rundweg")
        pg.evaluate("""async t => { const ps = (await DB.byIndex('photos', 'tour', t)).filter(x => !x.video).sort((a, b) => a.ts - b.ts);
          if (ps[1]) { ps[1].note = 'Nebel über dem Wasser'; await DB.put('photos', ps[1]); } Photos.invalidate && Photos.invalidate(); }""", t2)
        go(pg, "#/story/" + t2, ".stl", 2500); S("erzaehlung")
        go(pg, "#/tour/" + t, ".tourp", 1500)
        pg.evaluate("t => DB.get('tours', t).then(x => TourBild.dialog(x))", t); pg.wait_for_selector(".sheet"); pg.wait_for_timeout(2500); S("tour-bild"); sheet_zu(pg)
        # 2.28.1: ein Foto mit erkanntem Gesicht, eines von Hand als Person markiert (erfundene Beispieldaten)
        pg.evaluate("""async t => { const ps = (await DB.byIndex('photos', 'tour', t)).filter(x => !x.video);
          if (ps[0]) { ps[0].faces = 1; ps[0].fv = 2; await DB.put('photos', ps[0]); } if (ps[1]) { ps[1].fman = true; await DB.put('photos', ps[1]); } }""", t)
        pg.evaluate("t => DB.get('tours', t).then(x => KomootPaket.dialog(x))", t); pg.wait_for_selector(".sheet"); pg.wait_for_timeout(1500); S("komoot-paket"); sheet_zu(pg)
        pg.evaluate("t => DB.get('tours', t).then(x => PdfUI.tour(x))", t); pg.wait_for_timeout(1500); S("tour-pdf"); sheet_zu(pg)
    szene(erzaehlung)

    # ---- 10. Statistik und Jahresrückblick ----
    def statistik():
        pg.evaluate("""async () => { await Goals.save([{ id: 'g1', period: 'year', year: 2026, metric: 'km', target: 250, sport: '' }, { id: 'g2', period: 'year', year: 2026, metric: 'up', target: 8000, sport: '' }, { id: 'g3', period: 'week', year: 0, metric: 'count', target: 1, sport: '' }]);
          await Set_.set('birthYear', 1975); await Set_.set('hrMax', '185'); }""")
        go(pg, "#/stats", ".kpis", 1500); S("statistik")
        rollen(pg, 600); S("statistik-unten"); rollen(pg, 0)
        go(pg, "#/stats/bestwerte", None, 1800); S("statistik-bestwerte")
        rollen(pg, 700); S("statistik-bestwerte2")
        go(pg, "#/stats/vergleich", None, 2200); S("statistik-vergleich")
        go(pg, "#/stats/kalender", None, 1800); S("statistik-kalender")
        go(pg, "#/stats/auswertung", None, 2200); S("statistik-auswertung")
        rollen(pg, 800); S("statistik-auswertung2")
        go(pg, "#/stats/ziele", None, 1800); S("statistik-ziele")
        go(pg, "#/stats/fitness", None, 1800); S("statistik-fitness")
        go(pg, "#/jahr", None, 2200); S("jahr")
        rollen(pg, 700); S("jahr2")
        rollen(pg, 1500); S("jahr3")
    szene(statistik)

    # ---- 11a. Reisen, Mehrtagestouren ----
    def reisen():
        pg.evaluate("""async () => { await Set_.set('homeName', 'Beispielstadt'); await Set_.set('homeLat', '47.50000'); await Set_.set('homeLon', '10.30000');
          const t0 = Date.UTC(2026, 4, 9, 8); let k = 0;
          for (let d = 0; d < 5; d++) { const pts = []; for (let i = 0; i < 120; i++) { const u = i / 119; pts.push({ lat: 28.05 + d * 0.012 + u * 0.03 + 0.004 * Math.sin(u * 8 + d), lon: -15.6 + d * 0.01 + u * 0.04 + 0.005 * Math.cos(u * 6 + d), ele: 300 + 250 * Math.sin(u * 3) + 10 * Math.sin(u * 30), t: t0 + d * 86400000 + u * 18000000 }); }
            await Tours.add({ name: 'Inselquerung Tag ' + (d + 1), sport: 'hike', pts, src: 'file', geloeschtOk: true }); }
          Tours.invalidate(); }""")
        go(pg, "#/reisen", ".list", 1500)
        pg.evaluate("""async () => { const all = (await Tours.list()).filter(t => t.status !== 'planned'); const tr = Reisen.detect(all, Reisen.homes(all), await Reisen.settings());
          const n = await DB.kvGet('tripNames', {}); for (const r of tr) n[r.id] = 'Beispielinsel im Mai'; await DB.kvSet('tripNames', n); }""")
        go(pg, "#/reisen", ".list", 1800); S("reisen")
        rollen(pg, 500); S("reisen-unten"); rollen(pg, 0)
        pg.evaluate("document.querySelector('#rs-tabs-alben').click()"); pg.wait_for_timeout(600); S("alben")
        pg.evaluate("document.querySelector('a.li[href^=\"#/reise/\"]') && 0")
        go(pg, "#/reisen", ".list", 800)
        pg.click("a.li[href^='#/reise/'] >> nth=0"); pg.wait_for_selector(".kpis", timeout=15000); pg.wait_for_timeout(2500); S("reise")
        rollen(pg, 600); S("reise-unten")
    szene(reisen)

    # ---- 11. Einstellungen ----
    def einstellungen():
        pg.evaluate("""async () => { await DB.kvSet('lastBackup', Date.now() - 9 * 86400000); }""")
        go(pg, "#/settings", "#set-uebersicht", 800); S("einstellungen")
        go(pg, "#/settings/sportarten", "#set-sportarten", 800); S("einstellungen-sportarten")
        go(pg, "#/settings/sportarten/favoriten", ".card", 800); S("einstellungen-favoriten")
        go(pg, "#/settings/sportarten/katalog", ".card", 800); S("einstellungen-katalog")
        go(pg, "#/settings/sportarten/statistik-gruppen", ".card", 800); S("einstellungen-gruppen")
        go(pg, "#/settings/karte", "#set-k-karte", 800); S("einstellungen-karte")
        rollen(pg, 700); S("einstellungen-karte2")
        go(pg, "#/settings/aufzeichnung", "#set-k-rec", 800); S("einstellungen-aufzeichnung")
        rollen(pg, 700); S("einstellungen-aufzeichnung2")
        go(pg, "#/settings/persoenlich", "#set-k-home", 800); S("einstellungen-persoenlich")
        rollen(pg, 800); S("einstellungen-persoenlich2")
        go(pg, "#/settings/sicherung", "#set-k-bk", 800); S("einstellungen-sicherung")
        rollen(pg, 800); S("einstellungen-sicherung2")
        go(pg, "#/settings/app", "#set-k-update", 800); S("einstellungen-app")
        go(pg, "#/start", "#hero", 1000)
    szene(einstellungen)

    # ---- 12. Doppelte Touren, unterbrochene Aufzeichnung, Meine Touren ----
    def doppelt():
        pg.evaluate("""async () => { const t = (await DB.all('tours')).find(x => x.name.startsWith('Gipfelrunde Musterkopf')); const trk = await DB.get('tracks', t.id);
          const id = 'dupkomoot0001'; const c = Object.assign({}, t, { id, name: 'Gipfelrunde Musterkopf (Komoot)', src: 'komoot', srcId: 'komoot:123456', created: Date.now(), start: t.start + 90000, abdruck: [], stars: 0 });
          delete c.stars; await DB.put('tours', c); await DB.put('tracks', Object.assign({}, trk, { id })); Tours.invalidate(); }""")
        pg.evaluate("DB.kvSet('backupSnooze', Date.now() + 7 * 86400000)")      # 2.43.0: nur ein Hinweis gleichzeitig – die Sicherung steht im Rang davor
        go(pg, "#/start", "#hero", 1500)
        print("Hinweise auf der Startseite:", pg.evaluate("[...document.querySelectorAll('#hero ~ * .banner, .banner')].map(b => b.id)"))
        pg.wait_for_selector("#dupnote", timeout=15000); zeige(pg, "#dupnote", "center"); S("start-doppelt")
        go(pg, "#/aufraeumen", "#au-liste", 1200); zeige(pg, "#au-dup", "center"); S("import-aufraeumen")      # 2.44.0: eigene Seite Mehr → Aufräumen
        go(pg, "#/doppelt", ".dup", 1500); S("doppelt")
        pg.evaluate("async () => { await Tours.remove('dupkomoot0001', { stein: false }); Tours.invalidate(); }")
    szene(doppelt)
    # ---- 12b. Strecken: mehrfach gemacht, Bündel, schon gelaufen (2.28.0 bis 2.32.0) ----
    def strecken():
        extra = [("Rundweg um den Beispielsee", tage(2026, 9, 13, 10), 1), ("Rundweg um den Beispielsee", tage(2026, 6, 14, 9, 30), 2), ("Rundweg um den Beispielsee", tage(2025, 8, 17, 10), 3),
                 ("Hüttenrunde Probealm", tage(2025, 9, 7, 8, 30), 1)]
        ids = []
        for name, t0, k in extra:
            e = [x for x in TOUREN if x[0] == name][0]
            (nm, sport, _, la, lo, n, km, kv, e0, up, dauer, rund, bew) = e
            pts = strecke(la + 0.00005 * k, lo, n, km, kv, e0, up, len(nm), t0, dauer + 240 * k, rund)
            ids.append(pg.evaluate("""async ([name, sport, pts]) => { const r = await Tours.add({ name, sport, pts, src: 'rec' }); return r.tour.id; }""", [nm, sport, pts]))
        pg.evaluate("Tours.invalidate()")
        go(pg, "#/", "a.tour", 800); pg.wait_for_selector(".bundle", timeout=30000); pg.wait_for_timeout(600)
        pg.click(".bundle-head >> nth=0"); pg.wait_for_selector(".bundle .btour"); pg.wait_for_timeout(400); S("touren-buendel")
        pg.click(".bundle-head >> nth=0")
        pg.evaluate("TourUI.filter.year = '2026'"); go(pg, "#/", ".bundle .malw", 800); S("touren-weitere")
        pg.evaluate("TourUI.filter.year = ''")
        t = tour_id(pg, "Hüttenrunde")
        go(pg, "#/tour/" + t, "#mal", 1200); zeige(pg, "#mal", "center"); S("tour-strecke")
        pg.click("#mal"); pg.wait_for_selector("#mal-blatt"); pg.wait_for_timeout(500); S("tour-strecke-blatt"); sheet_zu(pg)
        go(pg, "#/stats/bestwerte", "#lieblinge-liste", 1500); zeige(pg, "#lieblinge"); rollen(pg, pg.evaluate("document.querySelector('#view').scrollTop") - 70); S("statistik-lieblinge")
        # geplante Tour auf der Strecke des Rundwegs: schon gelaufen
        r = pg.evaluate("""async () => { const t = (await Tours.list()).find(x => x.name.startsWith('Rundweg') && x.status !== 'planned'); const pts = (await Tours.points(t.id)).map(p => ({ lat: p.lat, lon: p.lon, ele: p.ele, t: null }));
          const a = await Tours.add({ name: 'Seerunde (Wanderführer Tour 1)', sport: 'hike', pts, status: 'planned', src: 'plan', bewusst: true }); Tours.invalidate(); return a.tour.id; }""")
        go(pg, "#/tour/" + r, "#schon", 1500); S("tour-geplant-gelaufen")
        go(pg, "#/geplant", ".gp-schon", 1500); zeige(pg, ".gp-schon", "center"); S("geplant-gelaufen")
        pg.evaluate("async ids => { for (const i of ids) await Tours.remove(i, { stein: false }); Tours.invalidate(); }", ids + [r])
    szene(strecken)
    def unterbrochen():
        pg.evaluate("Object.assign(window.__rec, { state: 'recording', interrupted: true, can_resume: true, start: Date.now() - 3 * 3600000, last_ts: Date.now() - 25 * 60000, count: 1234, dist_m: 12300 })")
        go(pg, "#/start", "#hero", 1500); S("start-unterbrochen")
        go(pg, "#/rec", ".rec", 1200); S("aufzeichnen-unterbrochen")
        pg.evaluate("window.__rec.state = 'idle'; window.__rec.interrupted = false; window.__rec.can_resume = false")
    szene(unterbrochen)
    def mt():
        pg.evaluate("""async () => { Set_.v.mtAktiv = true; await Set_.set('mtWahl', 'ja'); await DB.kvSet('mt', { base: 'https://meine-touren.example.net', name: 'beispiel', role: 'viewer', token: 'x' });
          const t = (await DB.all('tours')).find(x => x.name.startsWith('Rundweg')); t.mtId = 4711; t.src = 'mt'; await DB.put('tours', t); Tours.invalidate(); }""")
        go(pg, "#/settings", "#set-uebersicht", 800); S("einstellungen-mt-an")
        go(pg, "#/settings/zusammenarbeit", "#set-mt-box", 800); S("einstellungen-zusammenarbeit")
        go(pg, "#/start", "#startsync", 1500); zeige(pg, "#startplan", "center"); S("start-holen")      # ab 2.62.0: mit verbundener Quelle drei gleich große Knöpfe
        go(pg, "#/import", ".list", 1200); S("import-mt"); 
        pg.click("#imp-mt"); pg.wait_for_selector(".sheet"); pg.wait_for_timeout(500); S("import-mt-sheet"); sheet_zu(pg)
        t = tour_id(pg, "Rundweg")
        go(pg, "#/tour/" + t, ".tourp", 2000)
        pg.click("#tw-teilen"); pg.wait_for_selector(".sheet .twblatt"); pg.wait_for_timeout(500); pg.evaluate("document.querySelector('.sheet').scrollTop = 99999"); pg.wait_for_timeout(300); S("tour-menue-mt"); sheet_zu(pg)
        go(pg, "#/fuehrer", "#fu-tabs", 1200); pg.click("#fu-menu"); pg.wait_for_selector(".sheet"); pg.wait_for_timeout(500); S("fuehrer-mt"); sheet_zu(pg)      # ab 2.52.0 im Menü ⋮: „Aus Meine Touren holen …“
        go(pg, "#/mehr", "#m-settings", 800); S("mehr-mt")
        pg.evaluate("""async () => { Set_.v.mtAktiv = false; await Set_.set('mtWahl', 'nein'); await DB.del('kv', 'mt'); }""")
    szene(mt)

    # ---- 7a. Fotos an Meine Touren senden (Fotos senden): Blatt an der Tour und Auswahlmodus auf der Fotos-Seite ----
    def fotosenden():
        T = 1782892800
        cfg = {"tours": {"g2640": {"notiz": {"text": "Dort", "geaendert": 3}, "videos": [], "fotos": [{"id": 701, "taken_ts": T, "lat": 47.5, "lng": 11.25, "size": 400000, "v": "a", "video": False, "fp": None, "sha1": None, "ref": "s1aaaaaaaaaaaaaaaaaa", "name": "s1.jpg"}]}}, "geloescht": ["s4aaaaaaaaaaaaaaaaaa"]}
        pg.evaluate(TW.NETZ_WACHE); pg.evaluate(TW.AB_SERVER, cfg)
        ids = pg.evaluate("""async (T) => {
          Set_.v.mtAktiv = true; await Set_.set('mtWahl', 'ja'); await Set_.set('mtFotoAuto', false);
          await DB.kvSet('mt', { base: 'https://mt.test', name: 'beispiel', role: 'user', token: 'SITZUNG-2180', since: Date.now() });
          const pts = (t0, n) => Array.from({ length: n }, (_, i) => ({ lat: 47.5 + i * 0.0002, lon: 11.25 + i * 0.0002, ele: 900 + i, t: t0 + i * 30000 }));
          const X = (await Tours.add({ name: 'Gipfelrunde Probekopf', sport: 'hike', pts: pts(T * 1000, 80), src: 'file', force: true })).tour; Object.assign(X, { mtId: 'g2640' }); await Tours.save(X);
          const Y = (await Tours.add({ name: 'Seeumrundung Beispielsee', sport: 'hike', pts: pts((T + 86400 * 2) * 1000, 60), src: 'file', force: true })).tour;
          const ph = (id, n, tour, extra) => DB.put('photos', Object.assign({ id, name: id + '.jpg', ts: T * 1000 + n * 600000, lat: 47.5, lon: 11.25, w: 4000, h: 3000, src: 'galerie', tour, pos: 'exif', note: '', size: 2500000 }, extra || {}));
          await ph('s1aaaaaaaaaaaaaaaaaa', 0, X.id, { name: 's1.jpg' }); await ph('s2aaaaaaaaaaaaaaaaaa', 1, X.id); await ph('s3aaaaaaaaaaaaaaaaaa', 2, X.id); await ph('s6aaaaaaaaaaaaaaaaaa', 3, X.id);
          await ph('s4aaaaaaaaaaaaaaaaaa', 4, X.id, { mtGeloescht: true }); await ph('s5aaaaaaaaaaaaaaaaaa', 5, X.id, { video: true, name: 'v.mp4', dur: 4000 });
          await ph('y1aaaaaaaaaaaaaaaaaa', 200, Y.id); await ph('y2aaaaaaaaaaaaaaaaaa', 201, Y.id); await ph('f1aaaaaaaaaaaaaaaaaa', 300, null);
          Tours.invalidate(); return { X: X.id, Y: Y.id }; }""", T)
        try:
            go(pg, "#/tour/" + ids["X"], ".tourp h1", 1500)
            pg.click("#tw-teilen"); pg.wait_for_selector(".sheet .menu"); pg.wait_for_timeout(500); pg.evaluate("document.querySelector('.sheet').scrollTop = 99999"); pg.wait_for_timeout(300); S("tour-menue-mt"); sheet_zu(pg)
            pg.click("#tw-teilen"); pg.wait_for_selector(".sheet .menu"); pg.click("#mt-fotos-senden")
            try: pg.wait_for_selector("#fs-go")
            except Exception: print("SHEET:", pg.evaluate("[document.querySelector('#toast') && document.querySelector('#toast').innerText, [...document.querySelectorAll('.sheet')].map(e => e.getAttribute('aria-label') + ': ' + e.innerText.slice(0, 300))]")); raise
            pg.wait_for_timeout(1200)
            for i in ("s2", "s3"): pg.click(f".fs-t[data-id='{i}aaaaaaaaaaaaaaaaaa']", force=True)
            pg.wait_for_timeout(400); S("fotos-senden-tour"); sheet_zu(pg)
            go(pg, "#/photos", "#fo-wahl", 1500); pg.click("#fo-wahl"); pg.wait_for_selector("#fo-wbar:not([hidden])")
            for i in ("s2", "y1", "f1"): pg.click(f".fo-wt[data-id='{i}aaaaaaaaaaaaaaaaaa']")
            pg.wait_for_timeout(400); S("fotos-auswaehlen")
            pg.click("#fo-senden"); pg.wait_for_selector("#fs-go"); pg.wait_for_timeout(1200); S("fotos-senden-seite"); sheet_zu(pg)
        finally:
            pg.evaluate(TW.AB_SERVER_AUS); pg.evaluate(TW.NETZ_WACHE_AUS)
            pg.evaluate("""async ids => { for (const k of ['X', 'Y']) await Tours.remove(ids[k], { stein: false });
              for (const p of await DB.all('photos')) if (/^(s\\d|y\\d|f1)aaaaaaaaaaaaaaaaaa$/.test(p.id)) await DB.del('photos', p.id);
              Set_.v.mtAktiv = false; await Set_.set('mtWahl', 'nein'); await DB.del('kv', 'mt'); Photos.invalidate && Photos.invalidate(); Tours.invalidate(); }""", ids)
    szene(fotosenden)

    # ---- 7b. Gleitschirm: Karte „Flug“ auf der Tourseite und die Seite Flug (ab 2.51.0), 3D-Strecke (Name seit 2.51.0) ----
    def flug():
        tid = pg.evaluate("""async () => {
          const START = Date.UTC(2026, 6, 4, 9, 0, 0), r = Math.PI / 180;
          let lat = 47.0, lon = 11.0, alt = 1800, hdg = 90, t = 0; const out = [];
          const stand = k => { for (let i = 0; i < k; i++) { t++; out.push({ lat, lon, ele: alt, t: START + t * 1000 }); } };
          const schritt = (v, sink, turn) => { hdg = (hdg + turn + 360) % 360; lat += v * Math.cos(hdg * r) / 111320; lon += (v * Math.sin(hdg * r) + 3) / (111320 * Math.cos(lat * r)); alt += sink; t++; out.push({ lat, lon, ele: alt, t: START + t * 1000 }); };
          stand(30); for (let i = 0; i < 60; i++) schritt(10, -1, 0); for (let i = 0; i < 120; i++) schritt(9, 2, 9); for (let i = 0; i < 90; i++) schritt(10, -1, 0);
          for (let i = 0; i < 100; i++) schritt(9, 1.5, 9); for (let i = 0; i < 80; i++) schritt(10, -1.1, 0); stand(40);
          const a = await Tours.add({ name: 'Gleitschirmflug am Mittag · 04.07.2026', sport: 'paraglide', pts: out, src: 'file', force: true }); Tours.invalidate(); return a.tour.id; }""")
        pg.evaluate("async () => { await Set_.set('tileMerken', true); await Set_.set('gsTempo', 60); await Set_.set('gsKamera', 'orbit'); await Set_.set('gsStil', 'sat'); }")
        go(pg, "#/tour/" + tid, "#gsein", 1500); pg.evaluate("() => { const v = document.querySelector('#view'); v.scrollTop += document.querySelector('#gsein').getBoundingClientRect().top - 330; }"); pg.wait_for_timeout(400); S("tour-flug")
        pg.click("#gsego"); pg.wait_for_selector("#gsstage"); pg.wait_for_function("() => !Nav._busy", timeout=30000)
        pg.wait_for_function("() => ['gelaende', 'einfach'].includes(document.querySelector('#gsstage').dataset.ansicht)", timeout=180000)
        print("Flug-Ansicht:", pg.get_attribute("#gsstage", "data-ansicht"))
        pg.wait_for_timeout(3500); pg.evaluate("document.querySelector('#view').scrollTop = 0"); pg.wait_for_timeout(800); S("flug")
        pg.evaluate("(() => { const s = document.querySelector('#gsseek'); s.value = Math.round(+s.max * 0.5); s.dispatchEvent(new Event('input', { bubbles: true })); })()"); pg.wait_for_timeout(2500)
        zeige(pg, "#gssec-3d"); rollen(pg, pg.evaluate("document.querySelector('#view').scrollTop") - 70); pg.wait_for_timeout(1500); S("flug-3d")
        zeige(pg, "#gssec-prof"); pg.wait_for_timeout(400); S("flug-profil")
        zeige(pg, "#gssec-daten"); S("flug-daten")
        zeige(pg, "#gssec-therm"); S("flug-thermik")
        if pg.get_attribute("#gsstage", "data-ansicht") == "gelaende":
            zeige(pg, "#gssec-3d"); rollen(pg, pg.evaluate("document.querySelector('#view').scrollTop") - 70)
            pg.select_option("#gscam", "pilot"); pg.wait_for_function("() => document.querySelector('#gsstage').dataset.kamera === 'pilot'", timeout=10000); pg.wait_for_timeout(3500); S("flug-pilot")
            pg.select_option("#gscam", "orbit")
        pg.click("#gswert summary"); zeige(pg, "#gswert"); pg.wait_for_timeout(400); S("flug-wertung")
        # 3D-Strecke (allgemeine Ansicht) einer gewöhnlichen Tour
        t2 = tour_id(pg, "Hüttenrunde")
        go(pg, "#/tour/" + t2, ".tourp .kpis.big", 1500)
        pg.click("#tw-ansehen"); pg.wait_for_selector(".sheet .twblatt"); pg.wait_for_timeout(500); S("tour-ansehen"); sheet_zu(pg)
        go(pg, "#/", "a.tour", 800)
    szene(flug)

    # ---- 7a2. 3D-Strecke über eine gewöhnliche Tour (Qualität, Blick folgt / frei; ab 2.62.0 im Handbuch) ----
    def strecke3d():
        t2 = tour_id(pg, "Hüttenrunde")
        go(pg, "#/flug/" + t2, "#fl", 1500)
        pg.wait_for_function("() => { const m = document.querySelector('.fmsg'); return !m || m.style.display === 'none' || !m.textContent || m.textContent === ''; }", timeout=60000)
        pg.wait_for_timeout(4000)
        try: pg.mouse.click(195, 400); pg.wait_for_timeout(800)      # ein Tipp auf die Karte bringt die Bedienelemente zurück
        except Exception: pass
        S("strecke-3d")
        go(pg, "#/", "a.tour", 800)
    szene(strecke3d)

    # ---- 7c. Ski und Tagesübersicht für Wandern/Rad (ab 2.56.0 / 2.57.0): erfundene Spuren, Höhenfeld, Pistennamen und Overpass nachgestellt ----
    class _Hülle:
        """Gibt TW._ski_start einen Browser, der wie der übrige Handbuch-Browser rechnet (doppelte Auflösung, deutsch)."""
        def __init__(self, seite):
            self.url = seite.url; br = seite.context.browser
            self.context = type("C", (), {"browser": type("B", (), {"new_context": staticmethod(lambda **k: br.new_context(**{**k, "device_scale_factor": 2, "locale": "de-DE", "timezone_id": "Europe/Berlin"}))})()})()

    def bis_buehne(p, tid_, pfad, ok_selektor):
        p.evaluate("h => { location.hash = h; }", f"#/tour/{tid_}/{pfad}"); p.wait_for_function("() => !Nav._busy", timeout=30000); p.wait_for_selector(ok_selektor)
        p.wait_for_function("() => document.querySelector('#gsstage') && ['gelaende', 'einfach'].includes(document.querySelector('#gsstage').dataset.ansicht)", timeout=240000)
        p.wait_for_function("() => { const g = window.GS_STAGE; return !!g && (g.hasSurround === true || !!g.surroundError); }", timeout=240000)
        p.wait_for_function("() => { const g = window.GS_STAGE; return !!g && g.trackPoints > 20; }", timeout=60000)

    def ruhig_(p): p.evaluate("() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))")

    def bild_(p, name, sel=None, versatz=66):
        """Seite so rollen, dass der Abschnitt oben steht, dann das Fenster aufnehmen."""
        if sel: p.evaluate("([s, o]) => { const e = document.querySelector(s), v = document.querySelector('#view'); if (e) v.scrollTop += e.getBoundingClientRect().top - o; }", [sel, versatz])
        else: p.evaluate("() => { document.querySelector('#view').scrollTop = 0; }")
        p.evaluate("() => window.GS_STAGE && GS_STAGE.flugEnde && GS_STAGE.flugEnde()"); ruhig_(p); ruhig_(p); p.wait_for_timeout(500)
        if nur and name not in nur: return
        p.screenshot(path=os.path.join(OUT, name + ".png")); print("Bild", name)

    def ski():
        SH = 400 * 86400000      # _ski_start rückt die Zeiten um 400 Tage zurück: so liegt der Tag am Samstag, 14.02.2026
        punkte = ski_tag(int(datetime.datetime(2026, 2, 14, 8, 10, tzinfo=datetime.timezone.utc).timestamp() * 1000) + SH)
        ctx, p, fehler, zahl, tid_, w = TW._ski_start(_Hülle(pg), punkte=punkte, dem=True)
        try:
            p.evaluate("""async id => { const t = await DB.get('tours', id); t.name = 'Skitag am Beispielhorn'; await DB.put('tours', t); Tours.invalidate(); }""", tid_)
            p.evaluate("async () => { await Set_.set('skiFarbe', 'tempo'); }")
            p.evaluate("h => { location.hash = h; }", "#/tour/" + tid_); p.wait_for_function("() => !Nav._busy", timeout=30000); p.wait_for_selector(".tourp"); p.wait_for_timeout(1500)
            if p.locator("#skiein, .gsein").count(): bild_(p, "ski-karte", "#skiein, .gsein", 150)
            bis_buehne(p, tid_, "ski", "#skifigs")
            n = p.evaluate("() => SkiAnsicht.S.A.abfahrten.length"); print("Abfahrten:", n, "Lifte:", p.evaluate("() => SkiAnsicht.S.A.lifte.length"))
            # Namen aus „OpenStreetMap“ (Overpass nachgestellt): erfundene Namen auf den Linien der Abfahrten
            w["op"]["elemente"] = p.evaluate("""() => { const A = SkiAnsicht.S.A, g = s => A.fixes.slice(s.a, s.e + 1).map(f => ({ lat: f.lat, lon: f.lon }));
              const namen = ['Sonnenhang', 'Talabfahrt Beispieltal', 'Musterrinne']; const stufe = ['easy', 'intermediate', 'advanced'];
              // dieselbe Piste (gleicher Verlauf) bekommt denselben Namen: die Reihenfolge der Pisten steht in ski_tag (ABACBCABCA)
              const gruppe = A.abfahrten.map((a, i) => 'ABACBCABCA'.charCodeAt(i) - 65);
              const seen = {}; const res = [];
              A.abfahrten.forEach((a, i) => { const k = gruppe[i]; if (seen[k] === undefined) { seen[k] = 1; res.push({ type: 'way', id: 100 + k, tags: { 'piste:type': 'downhill', 'piste:name': namen[k], 'piste:difficulty': stufe[k], 'piste:ref': String(k + 1) }, geometry: g(a) }); } });
              A.lifte.filter(l => !l.luecke).slice(0, 1).forEach((l, i) => res.push({ type: 'way', id: 200 + i, tags: { aerialway: 'gondola', name: 'Beispielhorn-Bahn' }, geometry: g(l) }));
              return res; }""")
            w["op"]["modus"] = "ok"
            p.wait_for_selector("#skiosmneu", state="visible", timeout=120000); p.click("#skiosmneu")
            p.wait_for_function("() => /Zugeordnet/.test(document.getElementById('skiosmz').textContent)", timeout=60000)
            print("OSM:", p.inner_text("#skiosmz").replace("\n", " "))
            ruhig_(p)
            bild_(p, "ski-uebersicht")
            bild_(p, "ski-3d", "#skisec-tag", 66)
            bild_(p, "ski-schalter", "#skiosmb", 330)
            bild_(p, "ski-pisten", "#skisec-ab", 66)
            p.click("#skiab-2"); p.wait_for_timeout(2500); ruhig_(p); bild_(p, "ski-wertekarte", "#skikarte", 130)
            bild_(p, "ski-zeit", "#skisec-zeit", 66)
            p.locator("#skiexbtn").scroll_into_view_if_needed()
            p.click("#skiexbtn"); p.wait_for_selector("#skiexc[data-fertig]", state="attached", timeout=60000); p.wait_for_timeout(800)
            if not nur or "ski-export" in nur: p.screenshot(path=os.path.join(OUT, "ski-export.png")); print("Bild ski-export")
            p.keyboard.press("Escape"); p.wait_for_selector(".sheet", state="detached", timeout=10000)
            assert not fehler, fehler
        finally:
            try:
                for q in ctx.pages: q.goto("about:blank")
            except Exception: pass
            ctx.close()
    szene(ski)

    def skitag():
        """2.58.0: Karte „Letzter Skitag“ auf Start – erfundener Skitag (ski_tag), ohne echte Daten; die Tour wird danach wieder entfernt."""
        pts = ski_tag(int(datetime.datetime(2026, 12, 12, 8, 10, tzinfo=datetime.timezone.utc).timestamp() * 1000))
        tid_ = pg.evaluate("""async ([pts]) => { const r = await Tours.add({ name: 'Skitag am Beispielhorn', sport: 'skialpin', pts, src: 'file', force: true }); Tours.invalidate(); return r.tour.id; }""", [pts])
        try:
            go(pg, "#/start", "#hero", 800)
            pg.wait_for_selector("#skitag-karte", timeout=30000); pg.wait_for_timeout(600)
            pg.evaluate("() => { const e = document.querySelector('#skitag'), v = document.querySelector('#view'); v.scrollTop += e.getBoundingClientRect().top - 90; }"); pg.wait_for_timeout(500)
            S("start-skitag")
        finally:
            pg.evaluate("async id => { await Tours.remove(id); Tours.invalidate(); }", tid_)
            go(pg, "#/start", "#hero", 600)
    szene(skitag)

    def wandern():
        # erfundene Wanderung (Punkte wie im Test wander_2570: Pause, Gipfel, Abstieg), Höhenfeld darum gerechnet
        pts = []; x = 0.0; base = int(datetime.datetime(2026, 6, 6, 7, tzinfo=datetime.timezone.utc).timestamp() * 1000)
        for k in range(420):
            if not (150 <= k < 190): x += 30
            q = 420 * math.sin(k / 38.0) * math.sin(math.pi * k / 419.0)      # Windungen quer zur Hauptrichtung (Meter)
            lat = 47.0 + (x * math.cos(1.2) - q * math.sin(1.2)) / 111320; lon = 11.0 + (x * math.sin(1.2) + q * math.cos(1.2)) / (111320 * math.cos(47 * math.pi / 180))
            h = 800 + 600 * math.sin(k / 280 * math.pi / 2) if k < 280 else 1400 - 560 * ((k - 280) / 140)
            pts.append({"lat": lat, "lon": lon, "ele": h + 14 * math.sin(k / 9.0) + (k % 7), "t": base + k * 30000, "hr": None, "newSeg": False, "skip": False})
        ctx, p, fehler, zahl, tid_ski, w = TW._ski_start(_Hülle(pg), punkte=pts, dem=True)
        try:
            tid_ = p.evaluate("""async pts => { const r = await Tours.add({ name: 'Wanderung zum Musterjoch', sport: 'hike', pts, src: 'file', force: true }); Tours.invalidate(); return r.tour.id; }""", pts)
            p.evaluate("async () => { await Set_.set('waLook', 'sommer'); await Set_.set('waFarbe', 'steigung'); }")
            p.evaluate("h => { location.hash = h; }", "#/tour/" + tid_); p.wait_for_function("() => !Nav._busy", timeout=30000); p.wait_for_selector("#waein"); p.wait_for_timeout(1500)
            bild_(p, "wandern-karte", "#waein", 300)
            bis_buehne(p, tid_, "uebersicht", "#wafigs")
            ruhig_(p); bild_(p, "wandern-uebersicht")
            bild_(p, "wandern-3d", "#wasec-tag", 66)
            bild_(p, "wandern-etappen", "#wasec-et", 66)
            bild_(p, "wandern-profil", "#wasec-prof", 66)
            assert not fehler, fehler
        finally:
            try:
                for q in ctx.pages: q.goto("about:blank")
            except Exception: pass
            ctx.close()
    szene(wandern)

    # ---- 7d. Gerätecheck im Entwicklermodus (2.57.0): erfundene Messwerte (Pixel 8), keine echten Angaben ----
    def geraetecheck():
        go(pg, "#/settings/app", "#set-k-dev", 600)
        pg.click("#set-entwickler"); pg.wait_for_selector("#gc-open"); pg.wait_for_timeout(300)
        pg.evaluate("document.querySelector('#set-k-dev').scrollIntoView({ block: 'center' })"); pg.wait_for_timeout(350); S("geraetecheck-einstellung")
        pg.evaluate("""() => { window.__fz = { anzahl: 0, abgelehnt: 0, ressource: 0, letzte: [] };
          Object.defineProperty(navigator, 'hardwareConcurrency', { get: () => 8 }); Object.defineProperty(navigator, 'deviceMemory', { get: () => 8 });      // erfundenes, übliches Handy statt der Messwerte dieses Rechners
          for (const K of [WebGLRenderingContext, WebGL2RenderingContext]) { const g = K.prototype.getParameter; K.prototype.getParameter = function (n) { return n === 37446 ? 'Mali-G715 (Beispiel)' : n === 37445 ? 'ARM' : n === 3379 ? 8192 : g.call(this, n); }; }
          window.GC_MESS = { dauerMs: 100, szene: async () => ({ abstaende: Array.from({ length: 120 }, (_, i) => 8.3 + (i % 17 === 0 ? 1.2 : 0)) }) };
          if (!window.__nj) { window.__nj = Native.json; Native.json = async (m, a) => m === 'info' ? { version: '""" + VERSION + """', device: 'Pixel 8', android: '15 (API 35)', webview: '126.0.6478.122', textZoom: 100, fontScale: 1.0 } : window.__nj.call(Native, m, a); } }""")
        pg.click("#gc-open"); pg.wait_for_selector("#gcgo"); pg.click("#gcgo"); pg.wait_for_selector("#gcres:not([hidden]) .gczeile", timeout=60000); pg.wait_for_timeout(600)
        S("geraetecheck-ergebnis")
        pg.evaluate("() => { Native.json = window.__nj; window.__nj = null; delete window.GC_MESS; }")
        go(pg, "#/settings/app", "#set-k-dev", 400); pg.click("#set-entwickler"); pg.wait_for_timeout(300)
        go(pg, "#/start", "#hero", 800)
    szene(geraetecheck)

def ueberblick():
    """Titelbild des Handbuchs: vier fertige Aufnahmen nebeneinander."""
    from PIL import Image
    namen = ["start", "touren", "tour", "aufzeichnen"]
    ims = [Image.open(os.path.join(OUT, n + ".png")).convert("RGB") for n in namen]
    w, h = 390, int(390 * ims[0].height / ims[0].width); gap = 24
    bild = Image.new("RGB", (len(ims) * w + (len(ims) + 1) * gap, h + 2 * gap), (232, 238, 234))
    for k, im in enumerate(ims): bild.paste(im.resize((w, h), Image.LANCZOS), (gap + k * (w + gap), gap))
    bild.save(os.path.join(OUT, "ueberblick.png")); print("Bild ueberblick")


if __name__ == "__main__":
    srv = socketserver.TCPServer(("127.0.0.1", 0), Q); port = srv.server_address[1]
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    nur = set(sys.argv[1:]) or None
    os.makedirs(OUT, exist_ok=True)
    with sync_playwright() as pw:
        b, ctx, pg = start(pw, port)
        errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
        szenen(pg, nur)
        print("Fehler:", errs)
        print("Abgewiesene Fremdadressen:", sorted(set(re.sub(r"^(https?://[^/]+).*", r"\1", u) for u in FREMD)))
        b.close()
    ueberblick()
