'use strict';
/* Künstliche Skitage für die Tests der Ski-Ansicht (2.54.0): Nachbau von tests/ski_fixture.py aus Meine Touren 3.108.0 in JavaScript – 1 Hz, Start 09:00 UTC am 16.01.2027. Ein Baukasten (Tag) fährt Abschnitte
   nacheinander ab und merkt sich die Sollwerte (Strecke, Gefälle, Höhenverlust, Geschwindigkeit) jedes Abschnitts. Optional Rauschen (GPS-Zittern in Lage und Höhe): der Zufallsgenerator ist der von Python
   (Mersenne-Twister, random.gauss), mit gleichem Startwert also dieselben Zahlen wie in Meine Touren – damit rechnen beide Apps dieselben Punkte (Kreuzprüfung, tests/data/mt-3.108.0-ski-erwartet.json).
   GPX im Stil der Uhren (Garmin/Amazfit: Erweiterung mit Puls und Geschwindigkeit). Echte Skitage mit echten Uhren sind hier nicht geprüft. */
const RAD = Math.PI / 180, R = 6371000.0, START = Date.UTC(2027, 0, 16, 9, 0, 0);

/* ---------- Zufallszahlen wie Python (random.Random(seed).random() und .gauss()) ---------- */
class PyRandom {
  constructor(seed) {
    this.mt = new Uint32Array(624); this.i = 625; this.gaussNext = null;
    this.initByArray([seed >>> 0]);
  }
  initGenrand(s) {
    const mt = this.mt; mt[0] = s >>> 0;
    for (let i = 1; i < 624; i++) { const p = mt[i - 1] ^ (mt[i - 1] >>> 30); mt[i] = (Math.imul(1812433253, p) + i) >>> 0; }
    this.i = 624;
  }
  initByArray(key) {
    this.initGenrand(19650218);
    const mt = this.mt; let i = 1, j = 0;
    for (let k = Math.max(624, key.length); k; k--) {
      const p = mt[i - 1] ^ (mt[i - 1] >>> 30);
      mt[i] = ((mt[i] ^ Math.imul(p, 1664525)) + key[j] + j) >>> 0; i++; j++;
      if (i >= 624) { mt[0] = mt[623]; i = 1; }
      if (j >= key.length) j = 0;
    }
    for (let k = 623; k; k--) {
      const p = mt[i - 1] ^ (mt[i - 1] >>> 30);
      mt[i] = ((mt[i] ^ Math.imul(p, 1566083941)) - i) >>> 0; i++;
      if (i >= 624) { mt[0] = mt[623]; i = 1; }
    }
    mt[0] = 0x80000000; this.i = 624;
  }
  genrand() {
    const mt = this.mt;
    if (this.i >= 624) {
      let k = 0, y;
      for (; k < 624 - 397; k++) { y = (mt[k] & 0x80000000) | (mt[k + 1] & 0x7fffffff); mt[k] = mt[k + 397] ^ (y >>> 1) ^ (y & 1 ? 0x9908b0df : 0); }
      for (; k < 623; k++) { y = (mt[k] & 0x80000000) | (mt[k + 1] & 0x7fffffff); mt[k] = mt[k + (397 - 624)] ^ (y >>> 1) ^ (y & 1 ? 0x9908b0df : 0); }
      y = (mt[623] & 0x80000000) | (mt[0] & 0x7fffffff); mt[623] = mt[396] ^ (y >>> 1) ^ (y & 1 ? 0x9908b0df : 0);
      this.i = 0;
    }
    let y = mt[this.i++];
    y ^= y >>> 11; y ^= (y << 7) & 0x9d2c5680; y ^= (y << 15) & 0xefc60000; y ^= y >>> 18;
    return y >>> 0;
  }
  random() { const a = this.genrand() >>> 5, b = this.genrand() >>> 6; return (a * 67108864 + b) / 9007199254740992; }
  gauss(mu, sigma) {
    let z = this.gaussNext; this.gaussNext = null;
    if (z === null) {
      const x2pi = this.random() * 2 * Math.PI, g2rad = Math.sqrt(-2.0 * Math.log(1.0 - this.random()));
      z = Math.cos(x2pi) * g2rad; this.gaussNext = Math.sin(x2pi) * g2rad;
    }
    return mu + z * sigma;
  }
}
/* Python 3.12+: sum() über Kommazahlen rechnet mit Ausgleich (Neumaier) */
function pysum(a) {
  let s = 0, c = 0;
  for (const x of a) { const t = s + x; c += Math.abs(s) >= Math.abs(x) ? (s - t) + x : (x - t) + s; s = t; }
  return Number.isFinite(c) ? s + c : s;
}
function floordiv(a, b) {      // wie Python: a // b für Kommazahlen
  let mod = a % b, div = (a - mod) / b;
  if (mod && (b < 0) !== (mod < 0)) { mod += b; div -= 1; }
  let fl;
  if (div) { fl = Math.floor(div); if (div - fl > 0.5) fl += 1; } else fl = 0;
  return fl;
}

class Tag {
  constructor(o = {}) {
    const {lat = 47.0, lon = 11.0, alt = 1500.0, rauschLage = 0.0, rauschHoehe = 0.0, seed = 1, kurs = 70.0, start = START} = o;
    this.lat = lat; this.lon = lon; this.alt = alt; this.kurs = kurs; this.t = 0; this.start = start; this.pts = []; this.soll = [];
    this.rl = rauschLage; this.rh = rauschHoehe; this.rnd = new PyRandom(seed); this.v = 0.0;
    this._punkt();
  }
  _punkt(ohne) {
    let la = this.lat, lo = this.lon, h = this.alt;
    if (this.rl) { la += this.rnd.gauss(0, this.rl) / (R * RAD); lo += this.rnd.gauss(0, this.rl) / (R * RAD * Math.cos(this.lat * RAD)); }
    if (this.rh) h += this.rnd.gauss(0, this.rh);
    if (!ohne) this.pts.push({s: this.t, lat: la, lon: lo, alt: h, v: this.v});
  }
  _schritt(d, dalt, seit = 1, lateral = 0.0, emit = true) {
    const b = this.kurs * RAD, dx = d * Math.sin(b) + lateral * Math.cos(b), dy = d * Math.cos(b) - lateral * Math.sin(b);
    this.lat += dy / (R * RAD); this.lon += dx / (R * RAD * Math.cos(this.lat * RAD)); this.alt += dalt; this.t += seit;
    this.v = seit ? Math.hypot(d, lateral) / seit : 0.0;
    if (emit) this._punkt();
  }
  stand(sek, soll) {
    const a0 = this.alt;
    for (let i = 0; i < Math.trunc(sek); i++) this._schritt(0, 0);
    this.v = 0.0;
    this.soll.push({art: soll || 'pause', dauer: sek, strecke: 0.0, verlust: 0.0, hoehe0: a0});
  }
  luecke(sek, laenge = 0.0, dalt = 0.0) {
    this._schritt(laenge, dalt, sek, 0.0, false);
    this.v = sek ? laenge / sek : 0;
  }
  bewege(laenge, gef, v, o = {}) {
    const {anlauf = false, auslauf = false, kurven = 0.0} = o;
    let steps = [];
    if (anlauf) steps = steps.concat([0.25, 0.5, 0.75, 1.0].map(f => v * f));
    const restAus = auslauf ? pysum([1.0, 0.75, 0.5, 0.25].map(f => v * f)) : 0.0;
    const rest = laenge - pysum(steps) - restAus, n = Math.max(0, floordiv(rest, v));
    for (let i = 0; i < n; i++) steps.push(v);
    steps.push(Math.max(0.0, rest - n * v));
    if (auslauf) steps = steps.concat([0.75, 0.5, 0.25].map(f => v * f)).concat([v * 0.25]);
    const s = pysum(steps);
    if (s) steps = steps.map(x => (x * laenge) / s);
    let x = 0.0, qAlt = 0.0;
    for (const d of steps) {
      x += d;
      const q = kurven ? kurven * Math.sin((2 * Math.PI * x) / 60.0) : 0.0;
      this._schritt(d, (-d * gef) / 100.0, 1, q - qAlt);
      qAlt = q;
    }
    return laenge;
  }
  abfahrt(laenge, gef, v, o = {}) {
    const {kurven = 0.0} = o, a0 = this.alt, teile = o.teile || [[laenge, gef]], gesamt = pysum(teile.map(p => p[0]));
    teile.forEach(([l, g], k) => this.bewege(l, g, v, {anlauf: k === 0, auslauf: k === teile.length - 1, kurven}));
    this.v = 0.0;
    this.soll.push({art: 'abfahrt', strecke: gesamt, verlust: a0 - this.alt, gefaelle: ((a0 - this.alt) / gesamt) * 100, v, hoehe0: a0, hoehe1: this.alt});
  }
  lift(laenge, gewinn, v, o = {}) {
    const {haltNach = null, halt = 0} = o, a0 = this.alt, g = (-gewinn / laenge) * 100.0;
    if (haltNach) {
      this.bewege(haltNach, g, v, {anlauf: true});
      for (let i = 0; i < Math.trunc(halt); i++) this._schritt(0, 0);
      this.bewege(laenge - haltNach, g, v, {auslauf: true});
    } else this.bewege(laenge, g, v, {anlauf: true, auslauf: true});
    this.v = 0.0;
    this.soll.push({art: 'lift', strecke: laenge, gewinn: this.alt - a0, v, halt});
  }
  /** Messpunkte wie die Aufzeichnung der App (Tours.points): t in ms, ele; mit v (m/s) nur auf Wunsch */
  punkte(o = {}) { return this.pts.map(p => Object.assign({lat: p.lat, lon: p.lon, ele: p.alt, t: this.start + p.s * 1000, hr: null, newSeg: false, skip: false}, o.mitV ? {v: p.v} : {})); }
  gpx(o = {}) { return gpx(this.pts, Object.assign({start: this.start}, o)); }
}

function mit(a, kw) { return Object.assign({}, a, kw); }
/** Ein Skitag mit drei Abfahrten: Gondel, Pause, Abfahrt 1 (22 %), kurze Pause, Sessellift mit Halt, Abfahrt 2 (30 % mit kurzem Gegenanstieg), Mittagspause 10 min, Seilbahn, Abfahrt 3 (45 %), Schluss. */
function musterTag(kw = {}) {
  const d = new Tag(kw);
  d.stand(60); d.lift(1600, 400, 5.2); d.stand(90); d.abfahrt(1800, 22, 11.0); d.stand(45);
  d.lift(1000, 250, 2.6, {haltNach: 500, halt: 100}); d.abfahrt(0, 0, 9.0, {teile: [[700, 30], [100, -8], [700, 30]]}); d.stand(600);
  d.lift(2500, 600, 9.5); d.abfahrt(800, 45, 7.0); d.stand(60);
  return d;
}
/** Acht Stunden mit viel Rauschen und Schwüngen: je Zyklus Gondel, Abfahrt (22 %), Sessellift mit Halt, Abfahrt (30 %), 5 min Pause. */
function langerTag(zyklen = 12, kw = {}) {
  const d = new Tag(mit({rauschLage: 3.0, rauschHoehe: 4.0, seed: 3}, kw));
  for (let i = 0; i < zyklen; i++) {
    d.stand(60); d.lift(1600, 400, 5.2); d.stand(90); d.abfahrt(1800, 22, 11.0, {kurven: 6}); d.stand(45);
    d.lift(1000, 250, 2.6, {haltNach: 500, halt: 100}); d.abfahrt(1500, 30, 9.0, {kurven: 8}); d.stand(300);
  }
  return d;
}

/** Zahl mit d Nachkommastellen wie Python (f"{x:.{d}f}": bei genau halber Stelle gerade runden; toFixed rundet dort auf) */
function fix(x, d) {
  const e = Math.abs(x).toFixed(d + 40), tail = e.slice(e.indexOf('.') + 1 + d);
  if (/^50*$/.test(tail)) {
    const lo = e.slice(0, e.indexOf('.') + 1 + d).replace(/\.$/, ''), last = +lo[lo.length - 1];
    if (last % 2 === 0) return (x < 0 ? '-' : '') + lo;
  }
  return x.toFixed(d);
}

/** GPX-Text. stil: "garmin" (gpxtpx: Puls und Geschwindigkeit), "zepp" (ns3: Puls) oder "schlicht" (nur Lage, Höhe, Zeit). */
function gpx(pts, o = {}) {
  const {start = START, name = 'Skitag (synthetisch)', stil = 'garmin', zeit = true, hoehe = true, mitErw = true, typ = 'alpine_skiing'} = o;
  const ns = {garmin: 'gpxtpx', zepp: 'ns3', schlicht: ''}[stil];
  let kopf = '<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="Tagebuch Test" xmlns="http://www.topografix.com/GPX/1/1"';
  if (ns) kopf += ` xmlns:${ns}="http://www.garmin.com/xmlschemas/TrackPointExtension/v1"`;
  const z = [kopf + '>', `<trk><name>${name}</name><type>${typ}</type><trkseg>`];
  pts.forEach((p, i) => {
    const ele = hoehe ? `<ele>${fix(p.alt, 1)}</ele>` : '';
    const tm = zeit ? `<time>${new Date(start + p.s * 1000).toISOString().replace(/\.\d+Z$/, 'Z')}</time>` : '';
    let erw = '';
    if (ns && mitErw) {
      const hr = 95 + ((i * 7) % 60), sp = stil === 'garmin' ? `<${ns}:speed>${fix(p.v, 2)}</${ns}:speed>` : '';
      erw = `<extensions><${ns}:TrackPointExtension><${ns}:hr>${hr}</${ns}:hr>${sp}</${ns}:TrackPointExtension></extensions>`;
    }
    z.push(`<trkpt lat="${fix(p.lat, 6)}" lon="${fix(p.lon, 6)}">${ele}${tm}${erw}</trkpt>`);
  });
  z.push('</trkseg></trk></gpx>');
  return z.join('\n') + '\n';
}

/** Alle benannten Tage (dieselben Namen wie tests/data/mt-3.108.0-ski-erzeugen.py) */
function tage() {
  const t = {};
  t['muster'] = musterTag();
  t['muster-rausch'] = musterTag({rauschLage: 1.5, rauschHoehe: 1.0});
  t['muster-stark'] = musterTag({rauschLage: 3.0, rauschHoehe: 3.0, seed: 5});
  { const d = musterTag(); d.pts = d.pts.filter((_, i) => i % 5 === 0); t['muster-takt5'] = d; }
  { const d = new Tag(); d.stand(40); d.abfahrt(1500, 25, 10.0); d.stand(40); t['nur-abfahrt'] = d; }
  for (const g of [8, 18, 33, 55]) { const d = new Tag(); d.stand(30); d.abfahrt(1200, g, 9.0); d.stand(30); t['gefaelle-' + g] = d; }
  { const d = new Tag(); d.stand(30); d.abfahrt(1000, 20, 9.0); d.stand(30); d.luecke(600); d.stand(30); d.abfahrt(1000, 20, 9.0); d.stand(30); t['luecke-pause'] = d; }
  { const d = new Tag(); d.stand(30); d.bewege(400, -30, 3.0, {anlauf: true}); d.luecke(180, 540, 162); d.bewege(60, -30, 3.0, {auslauf: true}); d.stand(30); d.abfahrt(900, 20, 9.0); d.stand(30); t['luecke-lift'] = d; }
  for (const halt of [40, 150]) { const d = new Tag(); d.stand(30); d.bewege(500, 25, 9.0, {anlauf: true}); d.stand(halt); d.bewege(100, 0, 1.5); d.bewege(500, 25, 9.0, {auslauf: true}); d.stand(30); t['halt-' + halt] = d; }
  { const d = new Tag(); d.stand(30); d.abfahrt(0, 0, 9.0, {teile: [[600, 28], [90, -10], [600, 28]]}); d.stand(30); t['gegenanstieg'] = d; }
  { const d = new Tag(); d.stand(30); d.bewege(60, 12, 3.0, {anlauf: true, auslauf: true}); d.stand(30); t['zu-kurz'] = d; }
  { const d = new Tag(); d.stand(30); d.bewege(2000, 12, 9.0, {anlauf: true, auslauf: true}); d.stand(30); t['lang-flach'] = d; }
  { const d = new Tag(); d.stand(30); d.bewege(6000, 4, 14.0, {anlauf: true, auslauf: true}); d.stand(30); d.abfahrt(900, 22, 10.0); d.stand(30); t['bus'] = d; }
  for (const [v, gewinn] of [[2.4, 200], [5.0, 300], [9.0, 500]]) { const d = new Tag(); d.stand(30); d.lift(1500, gewinn, v); d.stand(30); d.abfahrt(1200, 22, 10.0); t['lift-' + v.toFixed(1)] = d; }
  { const d = new Tag(); d.stand(30); d.lift(1500, 300, 3.0); d.stand(30); t['nur-lift'] = d; }
  { const d = musterTag(); d.pts = d.pts.map(p => Object.assign({}, p)); d.pts[900].lat += 0.01; t['sprung'] = d; }
  t['lang'] = langerTag();
  return t;
}

/** Grob aufgezeichneter Skitag wie ein echter Ausflug im großen Skigebiet (2.54.2): alle 14 s ein Punkt, lange Lifte (2 km und mehr, je rund 50 Punkte), um 1500 Punkte; Lifte, Gondeln und Abfahrten in verschiedenen Richtungen,
   GPS-Zittern in Lage und Höhe. Höhe 2000 m, Start 47,0 N / 11,0 O wie die anderen Tage. */
function grobTag(zyklen = 16, kw = {}) {
  const d = new Tag(mit({rauschLage: 2.5, rauschHoehe: 2.0, seed: 11, alt: 2000.0}, kw));
  const kurse = [70, 110, 35, 150];
  for (let i = 0; i < zyklen; i++) {
    const k = kurse[i % kurse.length];
    d.kurs = k; d.stand(40);
    if (i % 4 === 1) d.lift(2400, 500, 4.8); else d.lift(2000, 520, 3.5, i % 3 === 0 ? {haltNach: 900, halt: 60} : {});
    d.stand(60);
    d.kurs = k + 180 + (i % 2 ? 14 : -14);
    d.abfahrt(2300, 22.5, 9.5, {kurven: 7});
    d.stand(120);
  }
  d.pts = d.pts.filter((_, i) => i % 14 === 0);
  return d;
}
/** 2.56.0 (wie Meine Touren 3.108.1 grober_tag): Skitag wie von einer Uhr mit grober Abtastung (alle 14 s, rund 1500 Punkte), lange Lifte (3 km, 690 m) und lange Abfahrten mit Schwüngen; die Lifte laufen auf drei Linien (gleiche Lifte, gleiche Nummer) */
function groberTag(zyklen = 18, schritt = 14, kw = {}) {
  const d = new Tag(mit({rauschLage: 2.0, rauschHoehe: 2.0, seed: 5, alt: 1400.0, kurs: 40.0}, kw));
  for (let k = 0; k < zyklen; k++) {
    d.kurs = 40.0 + (k % 3) * 6; d.stand(40);
    d.lift(3000, 690, 4.0, {haltNach: 1500, halt: 40}); d.stand(30);
    d.kurs = 220.0 + (k % 3) * 6; d.abfahrt(3000, 23, 10.0, {kurven: 8});
  }
  d.stand(30);
  d.pts = d.pts.filter((_, i) => i % schritt === 0);
  return d;
}
/** Ein flacher Weg ohne Skitag (Prüfung „kein Skitag“) */
function flach() { const d = new Tag(); d.bewege(3000, 0.2, 1.4); return d; }

module.exports = {Tag, PyRandom, musterTag, langerTag, grobTag, groberTag, gpx, tage, flach, START};
