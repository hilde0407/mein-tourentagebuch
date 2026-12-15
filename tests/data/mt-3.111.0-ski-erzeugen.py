# Erzeugt mt-3.111.0-ski-erwartet.json: die künstlichen Skitage von Meine Touren 3.111.0 (tests/ski_fixture.py) werden mit DEREN Rechnung (app/static/js/75-ski-rechnung.js) ausgewertet.
# tests/test_ski.js baut dieselben Tage in JavaScript (tests/ski_fixture.js, gleiche Zufallszahlen wie Python) und rechnet sie mit js/calc-ski.js des Tagebuchs; die Ergebnisse müssen gleich sein (Kreuzprüfung).
# Aufruf: MEINE_TOUREN=/pfad/zu/meine-touren python3 mt-3.111.0-ski-erzeugen.py   (Ausgabe: mt-3.111.0-ski-erwartet.json neben diesem Skript; Node nötig)
import json, os, subprocess, sys, tempfile
from pathlib import Path
MT = Path(os.environ.get('MEINE_TOUREN', '/home/claude/mt-winter'))
sys.path.insert(0, str(MT))
from tests import ski_fixture as F


def tage():
    t = {}
    t['muster'] = F.muster_tag()
    t['muster-rausch'] = F.muster_tag(rausch_lage=1.5, rausch_hoehe=1.0)
    t['muster-stark'] = F.muster_tag(rausch_lage=3.0, rausch_hoehe=3.0, seed=5)
    d = F.muster_tag(); d.pts = d.pts[::5]; t['muster-takt5'] = d
    d = F.Tag(); d.stand(40); d.abfahrt(1500, 25, 10.0); d.stand(40); t['nur-abfahrt'] = d
    for g in (8, 18, 33, 55):
        d = F.Tag(); d.stand(30); d.abfahrt(1200, g, 9.0); d.stand(30); t['gefaelle-%d' % g] = d
    d = F.Tag(); d.stand(30); d.abfahrt(1000, 20, 9.0); d.stand(30); d.luecke(600); d.stand(30); d.abfahrt(1000, 20, 9.0); d.stand(30); t['luecke-pause'] = d
    d = F.Tag(); d.stand(30); d.bewege(400, -30, 3.0, anlauf=True); d.luecke(180, laenge=540, dalt=162); d.bewege(60, -30, 3.0, auslauf=True); d.stand(30); d.abfahrt(900, 20, 9.0); d.stand(30); t['luecke-lift'] = d
    for halt in (40, 150):
        d = F.Tag(); d.stand(30); d.bewege(500, 25, 9.0, anlauf=True); d.stand(halt); d.bewege(100, 0, 1.5); d.bewege(500, 25, 9.0, auslauf=True); d.stand(30); t['halt-%d' % halt] = d
    d = F.Tag(); d.stand(30); d.abfahrt(0, 0, 9.0, teile=[(600, 28), (90, -10), (600, 28)]); d.stand(30); t['gegenanstieg'] = d
    d = F.Tag(); d.stand(30); d.bewege(60, 12, 3.0, anlauf=True, auslauf=True); d.stand(30); t['zu-kurz'] = d
    d = F.Tag(); d.stand(30); d.bewege(2000, 12, 9.0, anlauf=True, auslauf=True); d.stand(30); t['lang-flach'] = d
    d = F.Tag(); d.stand(30); d.bewege(6000, 4, 14.0, anlauf=True, auslauf=True); d.stand(30); d.abfahrt(900, 22, 10.0); d.stand(30); t['bus'] = d
    for v, gewinn in ((2.4, 200), (5.0, 300), (9.0, 500)):
        d = F.Tag(); d.stand(30); d.lift(1500, gewinn, v); d.stand(30); d.abfahrt(1200, 22, 10.0); t['lift-%s' % v] = d
    d = F.Tag(); d.stand(30); d.lift(1500, 300, 3.0); d.stand(30); t['nur-lift'] = d
    d = F.muster_tag(); pts = [dict(p) for p in d.pts]; pts[900]['lat'] += 0.01; d.pts = pts; t['sprung'] = d
    t['lang'] = F.langer_tag()
    return t


JS = r"""
const S = require(process.argv[2]); const fs = require('fs');
const IN = JSON.parse(fs.readFileSync(process.argv[3], 'utf8')); const out = {};
const r = (x, n) => (x == null ? x : Math.round(x * 10 ** n) / 10 ** n);
for (const [name, gpx] of Object.entries(IN)) {
  const p = S.parseGpx(gpx), pr = S.pruefe(p), o = {pruefung: pr, punkte: p.punkte, fixes: p.fixes.length};
  if (pr.ok) {
    const a = S.analyze(p.fixes), s = a.summary;
    o.abs = a.abschnitte.map(x => [x.kind, x.a, x.e]);
    o.ab = a.abfahrten.map(x => ({a: x.a, e: x.e, strecke: r(x.streckeM, 3), verlust: r(x.verlustM, 3), gm: r(x.gefMittelPct, 4), gx: r(x.gefMaxPct, 4), typ: r(x.gefTypischPct, 4), stufe: x.stufe, vmax: r(x.vMaxKmh, 4), vavg: r(x.vAvgKmh, 4), dauer: r(x.dauerS, 3), luecke: x.luecke}));
    o.li = a.lifte.map(x => ({a: x.a, e: x.e, gewinn: r(x.gewinnM, 3), strecke: r(x.streckeM, 3), dauer: r(x.dauerS, 3), art: x.liftArt, vavg: r(x.vAvgKmh, 4), luecke: x.luecke}));
    const ks = ['punkte', 'dauerS', 'aktivS', 'abfahrtS', 'liftS', 'pauseS', 'zwischenS', 'fahrtS', 'abfahrtAnzahl', 'liftAnzahl', 'abstiegM', 'liftAufstiegM', 'pistenM', 'gesamtM', 'hoechstM', 'tiefstM', 'vMaxKmh', 'gefMaxPct', 'startIdx', 'endeIdx', 'mitGeschwindigkeit', 'luecken'];
    o.sum = {}; for (const k of ks) o.sum[k] = typeof s[k] === 'number' ? r(s[k], 3) : s[k];
    o.sum.laengste = s.laengste && s.laengste.nr; o.sum.schnellste = s.schnellste && s.schnellste.nr; o.sum.steilste = s.steilste && s.steilste.nr; o.sum.groessteHoehe = s.groessteHoehe && s.groessteHoehe.nr;
    o.fahrten = a.fahrten.length;
    const sp = S.spur(a, 'gefaelle'), tp = S.spur(a, 'tempo'), ap = S.spur(a, 'zeit'), z = c => Array.from(c.cls);
    const h = c => { let x = 0; for (const v of z(c)) x = (x * 31 + v) >>> 0; return x; };
    o.spur = {gefaelle: h(sp), tempo: h(tp), zeit: h(ap)};
    o.liftNr = a.lifte.map(x => x.liftNr); o.liftGruppen = a.liftGruppen.map(g => [g.nr, g.fahrten]);
    // 3.111.0: Rollen der Zeit, Zeitleiste, Aufstiege zu Fuß
    o.zeit = {}; for (const k of Object.keys(s.zeit)) o.zeit[k] = r(s.zeit[k], 3);
    o.zeitleiste = a.zeitleiste.map(x => [x.rolle, x.t0, x.t1]); o.aufstieg = [s.aufstiegAnzahl, r(s.aufstiegM, 3)]; o.warten = s.wartenAnzahl;
    // 3.111.0: Zuordnung zu künstlichen OSM-Wegen (je Abfahrt eine Piste, je Lift eine Bahn, 6 m bzw. 5 m seitlich; Bauart gleich in tests/test_ski.js)
    const RAD = Math.PI / 180, ver = (la, lo, m) => [la + (m * Math.cos(340 * RAD)) / 111320, lo + (m * Math.sin(340 * RAD)) / (111320 * Math.cos(la * RAD))];
    const weg = (s2, m) => { const g = []; for (let k = s2.a; k <= s2.e; k += 3) { const f = a.fixes[k]; g.push(ver(f.lat, f.lon, m)); } return g; };
    const ways = a.abfahrten.map((s2, i) => ({k: 'piste', id: 100 + i, n: 'Piste ' + (i + 1), d: ['easy', 'intermediate', 'advanced'][i % 3], g: weg(s2, 6)}))
      .concat(a.lifte.map((s2, i) => ({k: 'lift', id: 200 + i, n: 'Lift ' + (i + 1), a: ['gondola', 'chair_lift', 'drag_lift'][i % 3], g: weg(s2, 5)})));
    const a2 = S.analyze(p.fixes), on = S.osmAnwenden(a2, {ways});
    o.osm = {n: on, ab: a2.abfahrten.map(x => x.osm && [x.osm.name, x.osm.stufe, r(x.osm.abdeckung, 3)]), li: a2.lifte.map(x => x.osm && [x.osm.name, x.osm.art])};
  }
  out[name] = o;
}
fs.writeFileSync(process.argv[4], JSON.stringify(out));
"""
if __name__ == '__main__':
    ziel = Path(__file__).with_name('mt-3.111.0-ski-erwartet.json')
    t = tage()
    with tempfile.TemporaryDirectory() as d:
        (Path(d) / 'in.json').write_text(json.dumps({k: v.gpx(stil='schlicht') for k, v in t.items()}), encoding='utf-8')
        (Path(d) / 'run.js').write_text(JS, encoding='utf-8')
        subprocess.run(['node', str(Path(d) / 'run.js'), str(MT / 'app/static/js/75-ski-rechnung.js'), str(Path(d) / 'in.json'), str(Path(d) / 'out.json')], check=True)
        erg = json.loads((Path(d) / 'out.json').read_text(encoding='utf-8'))
    ziel.write_text(json.dumps({'quelle': 'Meine Touren 3.111.0, app/static/js/75-ski-rechnung.js, GPX im Stil schlicht (ohne Geschwindigkeit der Uhr)', 'tage': erg}, separators=(',', ':')), encoding='utf-8')
    print(ziel, ziel.stat().st_size, 'Bytes,', len(erg), 'Tage')
