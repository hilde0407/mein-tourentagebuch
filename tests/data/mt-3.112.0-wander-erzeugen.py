"""Erzeugt tests/data/mt-3.112.0-wander-erwartet.json: künstliche Touren (Baukasten tests/wander_fixture.py aus Meine Touren 3.112.0, hier als Pfad MT_WANDER) durch die Rechnung von Meine Touren
(app/static/js/80-wander-rechnung.js) – die Eingabe (Messpunkte, gerundet) und die Ergebnisse (Etappen, Pausen, Kennzahlen). tests/test_wander.js prüft, dass die Rechnung des Tagebuchs (js/calc-wander.js)
dasselbe liefert. Aufruf: MT_WANDER=/pfad/zu/meine-touren python3 tests/data/mt-3.112.0-wander-erzeugen.py. Keine Daten von Nutzern, nur künstliche Touren."""
import json
import os
import subprocess
import sys
from pathlib import Path

MT = Path(os.environ.get("MT_WANDER", "/home/claude/mt-wander"))
sys.path.insert(0, str(MT))
from tests import wander_fixture as F  # noqa: E402

AUS = Path(__file__).resolve().parent / "mt-3.112.0-wander-erwartet.json"
JS = MT / "app/static/js/80-wander-rechnung.js"


def rad_grob():
    """Die Radtour aus dem Baukasten (Pass, Café, Mittag), nur mit 9 s statt 3 s Takt, damit die Datei klein bleibt."""
    r = F.Tour(alt=520.0, dt=9, kurve=0.15)
    r.gehe(16000, 40, 6.6, 85, "tal")
    r.gehe(14000, 760, 3.05, 70, "pass")
    r.halt(20 * 60, "cafe")
    r.gehe(18000, -790, 10.5, 250, "abfahrt")
    r.halt(45 * 60, "mittag")
    r.gehe(14000, 30, 6.1, 265, "rueck")
    return r


touren = {"wanderung": F.wanderung(dt=10), "rad": rad_grob(), "mehrtag": F.mehrtagestour(dt=30), "rund": F.rundweg_ohne_pause(dt=10), "hinzurueck": F.hin_und_zurueck(dt=10)}
eingabe = {}
for k, t in touren.items():
    mit_v = k == "rad"
    eingabe[k] = {"start": int(t.start.timestamp() * 1000), "mitV": mit_v, "pts": [[p["s"], round(p["lat"], 6), round(p["lon"], 6), round(p["alt"], 1), round(p["v"], 2)] for p in t.pts]}
KOPF = f"globalThis.window=undefined;const W=require({str(JS)!r});"
CODE = """const E=JSON.parse(require('fs').readFileSync(0,'utf8'));const o={};
for(const k in E){const e=E[k];const fixes=e.pts.map(q=>{const f={t:e.start+q[0]*1000,lat:q[1],lon:q[2],alt:q[3]};if(e.mitV)f.v=q[4];return f});
 const pr=W.pruefe({fixes,punkte:fixes.length,ohneZeit:0,ohneHoehe:0});if(!pr.ok){o[k]={pr};continue}
 const a=W.analyze(fixes);
 o[k]={pr,art:a.art,s:a.summary,tage:a.tage.length,et:a.etappen.map(e=>({nr:e.nr,tag:e.tag,an:e.anfang,en:e.ende,a:e.a,e:e.e,dauerS:e.dauerS,streckeM:e.streckeM,aufM:e.aufM,abM:e.abM,vAvgKmh:e.vAvgKmh,pauseDanachS:e.pauseDanachS||0})),
 pausen:a.pausen.map(x=>Math.round(x.dauerS)),gipfel:a.gipfel.length,n:a.n,startIdx:a.startIdx,endeIdx:a.endeIdx,
 spur:W.MODI.map(m=>{const s=W.spur(a,m);return {m,len:s&&s.length}}),stufen:W.tempoStufen?undefined:undefined}}
console.log(JSON.stringify(o))"""
r = subprocess.run(["node", "-e", KOPF + CODE], input=json.dumps(eingabe), capture_output=True, text=True, timeout=300)
assert r.returncode == 0, r.stderr
erg = json.loads(r.stdout)
AUS.write_text(json.dumps({"quelle": "Meine Touren 3.112.0 (80-wander-rechnung.js), künstliche Touren", "eingabe": eingabe, "erwartet": erg}, separators=(",", ":")), encoding="utf-8")
print(AUS, AUS.stat().st_size, "Bytes", {k: (len(v.get("et", [])), len(v.get("pausen", []))) for k, v in erg.items()})
