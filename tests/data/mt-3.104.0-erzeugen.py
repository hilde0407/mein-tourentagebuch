# Erzeugt mt-3.104.0-erwartet.json aus dem Python-Vorbild der Schwester-App (Meine Touren 3.104.0, app/wf_vorschlag.py): Hinweise auf die Jahreszeit, Gewichte,
# Luftlinie und gewichtete Ziehung mit Seed. Aufruf: python3 mt-3.104.0-erzeugen.py [Pfad zu meine-touren]  (Standard: /home/claude/meine-touren)
import json, os, sys
sys.path.insert(0, sys.argv[1] if len(sys.argv) > 1 else '/home/claude/meine-touren')
from app import wf_vorschlag as w

texte = [
    "Der Steig ist nur im Sommer begehbar.", "Tipp: nur im Frühjahr schön", "Im Winter gesperrt (Lawinen).", "Im Winter ist der Übergang oft gesperrt.", "Geöffnet nur von Mai bis Oktober",
    "nur von November bis März", "Nur während des Winterhalbjahrs begehbar.", "Bei Schnee nicht begehbar. Im Herbst ab Oktober geschlossen.", "Im Herbst nicht zu empfehlen.", "Im Winter lawinengefährdet",
    "Eine schöne Runde im Sommer wie im Winter.", "Sommer? nur im Winter!", "NUR IM HERBST", "Nur in der Fruehling Zeit", "nur zur Sommer", "nur von März und Mai", "", "Ab Winter gesperrt",
    "Im Sommer ist die Alm bewirtschaftet; im Winter geschlossen.", "Äußerst schön nur im Frühling",
]
out = {"hinweise": [], "gewichte": [], "luftlinie": [], "ziehung": [], "jahreszeit": []}
for t in texte:
    for m in (1, 4, 7, 10, 12):
        out["hinweise"].append({"text": t, "monat": m, "erg": w.saison_hinweis(t, m)})
out["jahreszeit"] = [[m, w.jahreszeit(m)] for m in range(1, 13)]
for d in (None, 0.0, 5.0, 25.0, 60.0):
    for ms in (0, 1, 2, 3, 4, 5):
        for h in (None, {"text": "x", "passt": True}, {"text": "x", "passt": False}):
            for ort in (True, False):
                c = {"d": d, "ort": ort, "ms": ms, "hinweis": h}
                out["gewichte"].append({"c": c, "g": w.gewicht(c)})
for a, b in (((47.5, 11.0), (47.6, 11.2)), ((47.5, 11.0), (47.5, 11.0)), ((0, 0), (0, 90)), ((-33.9, 18.4), (48.1, 11.6)), ((47.0, 179.9), (47.0, -179.9))):
    out["luftlinie"].append({"a": a, "b": b, "km": w.hav(a[0], a[1], b[0], b[1])})
cands = [{"id": i, "title": "Tour %d" % i, "d": (None if i % 7 == 0 else round(i * 3.7 % 90, 1)), "ort": True, "ms": [0, 1, 2, 3, 4, 5][i % 6],
          "hinweis": ({"text": "nur im Sommer", "passt": i % 3 == 0} if i % 4 == 0 else None)} for i in range(1, 31)]
out["kandidaten"] = cands
for seed in (0, 1, 7, 42, 123456789, 999999999, 4294967295, 4294967296, 10 ** 12):
    for ausser in ([], [1, 2, 3, 4, 5, 6, 7, 8], list(range(1, 29))):
        for n in (3,):
            r = w.waehle(cands, n, seed, ausser)
            out["ziehung"].append({"seed": seed, "ausser": ausser, "n": n, "ids": [c["id"] for c in r]})
for seed in (1, 5):
    cs = [dict(c, ort=False, d=None) for c in cands[:4]]
    out["ziehung"].append({"seed": seed, "ausser": [], "n": 3, "ids": [c["id"] for c in w.waehle(cs, 3, seed, [])], "ohneOrt": True})
out["konstanten"] = {"MAX_ANZAHL": w.MAX_ANZAHL, "ENTFERNUNG_HALB": w.ENTFERNUNG_HALB, "OHNE_START": w.OHNE_START, "STERNE_GEWICHT": {str(k): v for k, v in w.STERNE_GEWICHT.items()}, "SAISON_ABWERTUNG": w.SAISON_ABWERTUNG}
open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'mt-3.104.0-erwartet.json'), 'w', encoding='utf-8').write(json.dumps(out, ensure_ascii=False, indent=1))
print('ok', len(out['hinweise']), len(out['gewichte']), len(out['ziehung']))
