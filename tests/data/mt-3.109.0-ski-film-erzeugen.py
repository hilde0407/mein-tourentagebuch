# Erzeugt mt-3.109.0-ski-film-erwartet.json: Highlights und Filmplan (SkiRechnung.highlights, filmPlan, filmAt, filmSprung) von Meine Touren 3.109.0 an denselben künstlichen Skitagen wie mt-3.108.0-ski-erzeugen.py.
# tests/test_ski.js rechnet dieselben Tage mit js/calc-ski.js des Tagebuchs (2.55.0); Plan und Auswahl müssen gleich sein (Kreuzprüfung, Rechnung 1:1 übernommen).
# Aufruf: MEINE_TOUREN=/pfad/zu/meine-touren python3 mt-3.109.0-ski-film-erzeugen.py   (Ausgabe neben diesem Skript; Node nötig; die Tage stehen in mt-3.108.0-ski-erzeugen.py)
import importlib.util, json, os, subprocess, tempfile
from pathlib import Path
MT = Path(os.environ.get('MEINE_TOUREN', '/home/claude/mt-winter'))
spec = importlib.util.spec_from_file_location('erz108', Path(__file__).with_name('mt-3.108.0-ski-erzeugen.py'))
os.environ['MEINE_TOUREN'] = str(MT)
erz = importlib.util.module_from_spec(spec); spec.loader.exec_module(erz)

JS = r"""
const S = require(process.argv[2]); const fs = require('fs');
const IN = JSON.parse(fs.readFileSync(process.argv[3], 'utf8')); const out = {};
const R = x => JSON.parse(JSON.stringify(x, (k, v) => (typeof v === 'number' ? Math.round(v * 1e6) / 1e6 : v)));
for (const [name, gpx] of Object.entries(IN)) {
  const p = S.parseGpx(gpx), pr = S.pruefe(p);
  if (!pr.ok) continue;
  const a = S.analyze(p.fixes);
  if (!a.abfahrten.length) continue;
  const plan = S.filmPlan(a), at = [], vor = [], zur = [];
  for (const f of [-3, 0, 0.7, 3.99, 4, 9.5, plan.dauerS / 2, plan.dauerS - 0.01, plan.dauerS, plan.dauerS + 5]) at.push(S.filmAt(plan, f));
  let f = 0, g = 0; while (g++ < 30) { const n = S.filmSprung(plan, f, 1); vor.push(n); if (n >= plan.dauerS) break; f = n; }
  f = plan.dauerS; g = 0; while (g++ < 30) { const n = S.filmSprung(plan, f, -1); zur.push(n); if (n <= 0) break; f = n; }
  out[name] = R({plan, highlights: S.highlights(a), at, vor, zur});
}
fs.writeFileSync(process.argv[4], JSON.stringify(out));
"""
if __name__ == '__main__':
    ziel = Path(__file__).with_name('mt-3.109.0-ski-film-erwartet.json')
    t = erz.tage()
    with tempfile.TemporaryDirectory() as d:
        (Path(d) / 'in.json').write_text(json.dumps({k: v.gpx(stil='schlicht') for k, v in t.items()}), encoding='utf-8')
        (Path(d) / 'run.js').write_text(JS, encoding='utf-8')
        subprocess.run(['node', str(Path(d) / 'run.js'), str(MT / 'app/static/js/75-ski-rechnung.js'), str(Path(d) / 'in.json'), str(Path(d) / 'out.json')], check=True)
        erg = json.loads((Path(d) / 'out.json').read_text(encoding='utf-8'))
    ziel.write_text(json.dumps({'quelle': 'Meine Touren 3.109.0, app/static/js/75-ski-rechnung.js, GPX im Stil schlicht', 'tage': erg}, separators=(',', ':')), encoding='utf-8')
    print(ziel, ziel.stat().st_size, 'Bytes,', len(erg), 'Tage')
