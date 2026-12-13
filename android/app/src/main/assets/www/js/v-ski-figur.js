'use strict';
/* Skifahrer als gezeichnetes 3D-Symbol (2.54.0, Figur für den Kino-Modus der Ski-Ansicht; dieselbe Figur wie Meine Touren 3.108.0, dort js/76-ski-figur.js).
   Gleiche Schnittstelle wie die Gleitschirm-Figur (js/glider.js): draw(ctx, proj, look, bank, k) mit hooks.figur = SkiFigur.hook, hooks.look = SkiFigur.DEF. Kleine geometrische Figur: rote Jacke, Helm mit Skibrille,
   Skier, Stöcke; neigt sich in Kurven (bank in rad, rechts positiv). Koordinaten der Figur: [rechts, vorn, oben] in Metern, Ursprung zwischen den Skiern auf dem Schnee.
   2.54.1: draw/parts nehmen als sechstes Argument ex = {hocke (0 bis 1: Hocke bei hohem Tempo), lift (true oder 0 bis 1: sitzt am Lift, 3 m unter dem Seil)}; ohne ex bleibt die Figur wie in 2.54.0. Die Ansicht stellt die Figur
   auf den Schnee und neigt sie nach der Hangnormale (Koordinaten [rechts, vorn, oben] liegen dann im Hang).
   Größe: groesse = 1,8 m; die Ansicht skaliert so, dass die Figur auch aus der Ferne etwa 60 Bildpunkte hoch bleibt (ziel). Reine Geometrie ohne Browser-Abhängigkeit: unter Node prüfbar. */
(function (root) {
  'use strict'
  const DEF = { jacke: '#d62828', hose: '#1d2a44', helm: '#f3f4f6', ski: '#23262d' }
  const isHex = (c) => /^#[0-9a-f]{6}$/i.test(String(c || ''))
  /** Angaben prüfen und ergänzen: { jacke, hose, helm, ski } */
  function look(o) {
    o = o || {}
    const r = {}
    for (const k of Object.keys(DEF)) r[k] = isHex(o[k]) ? o[k] : DEF[k]
    return r
  }
  /** Farbe abdunkeln (k < 1) */
  function shade(hex, k) {
    const n = parseInt(hex.slice(1), 16), f = (v) => Math.max(0, Math.min(255, Math.round(v * k)))
    return 'rgb(' + f(n >> 16) + ',' + f((n >> 8) & 255) + ',' + f(n & 255) + ')'
  }
  /** Schräglage: Drehung um die Fahrtrichtung durch den Ursprung (rechts positiv: der Körper neigt sich nach rechts) */
  const roll = (p, b) => { const cs = Math.cos(b), sn = Math.sin(b); return [p[0] * cs + p[2] * sn, p[1], -p[0] * sn + p[2] * cs] }

  /**
   * Teile der Figur: { look, prims: [{ t: 'poly' | 'line' | 'dot', pts | a, b | p, w (m) | r (m), col, edge }], schatten: Umriss auf dem Boden, kopf, hoehe (m, ohne Skalierung) }.
   * o: Aussehen, bank: Schräglage in rad (die Figur neigt sich höchstens 0,7 rad), k: Größenfaktor.
   */
  function parts(o, bank, k, ex) {
    const L = look(o), sc = k || 1, b = Math.max(-0.7, Math.min(0.7, bank || 0)) * 0.9
    const hk = Math.max(0, Math.min(1, (ex && ex.hocke) || 0)), lw = ex && ex.lift ? (typeof ex.lift === 'number' ? Math.max(0, Math.min(1, ex.lift)) : 1) : 0, lift = lw > 0.5, lp = (a, c) => a + (c - a) * hk
    // im Lift hängt die Figur auf einem Sessel 3 m unter dem Seil (Ursprung am Seil); beim Ein- und Aussteigen gleitet sie stetig dorthin (ex.lift 0 bis 1)
    const T = (p) => { const q = roll(p, b); return [q[0] * sc, q[1] * sc, (q[2] - 3.0 * lw) * sc] }
    const P = []
    const sx = (x) => [x, 1]
    // Skier: schmale Streifen, vorn leicht aufgebogen (im Lift hängen sie nach vorn)
    const sy = lift ? 0.3 : 0
    for (const x of [-0.16, 0.16]) {
      const h = 0.045
      P.push({ t: 'poly', col: L.ski, edge: 'rgba(255,255,255,.55)', pts: [T([x - h, -0.78 + sy, 0.02]), T([x + h, -0.78 + sy, 0.02]), T([x + h, 0.5 + sy, 0.03]), T([x + h * 0.7, 1.0 + sy, 0.13]), T([x - h * 0.7, 1.0 + sy, 0.13]), T([x - h, 0.5 + sy, 0.03])] })
    }
    // Beine (Hose), Knie nach vorn gebeugt; Stiefel; in der Hocke tiefer, im Lift sitzend
    const hz = lift ? 0.6 : lp(0.92, 0.74), hy = lift ? -0.1 : lp(-0.1, -0.3)
    const hip = [[-0.13, hy, hz], [0.13, hy, hz]], knee = lift ? [[-0.17, 0.42, 0.6], [0.17, 0.42, 0.6]] : [[-0.17, lp(0.3, 0.5), lp(0.55, 0.46)], [0.17, lp(0.3, 0.5), lp(0.55, 0.46)]], ank = lift ? [[-0.16, 0.45, 0.2], [0.16, 0.45, 0.2]] : [[-0.16, 0.0, 0.2], [0.16, 0.0, 0.2]]
    for (let i = 0; i < 2; i++) {
      P.push({ t: 'line', a: T(ank[i]), b: T(knee[i]), w: 0.14 * sc, col: L.hose })
      P.push({ t: 'line', a: T(knee[i]), b: T(hip[i]), w: 0.17 * sc, col: L.hose })
      P.push({ t: 'line', a: T([ank[i][0], ank[i][1], 0.04]), b: T(ank[i]), w: 0.15 * sc, col: '#15171c' })
    }
    // Rumpf: Jacke (Rechteck von den Schultern zur Hüfte), nach vorn geneigt (in der Hocke stärker)
    const sz = lift ? 1.28 : lp(1.38, 1.14), sy2 = lift ? 0.12 : lp(0.22, 0.5)
    const sh = [[-0.23, sy2, sz], [0.23, sy2, sz]], hp = [[0.16, hy, hz], [-0.16, hy, hz]]
    P.push({ t: 'poly', col: L.jacke, edge: shade(L.jacke, 0.55), pts: [T(sh[0]), T(sh[1]), T(hp[0]), T(hp[1])] })
    // Arme (Jacke) mit Handschuhen, Stöcke nach hinten unten (im Lift ruhen die Hände, die Stöcke liegen quer)
    for (const s of [-1, 1]) {
      const shl = [0.24 * s, sy2, sz - 0.04], el = lift ? [0.36 * s, 0.1, sz - 0.3] : [0.4 * s, lp(0.4, 0.6), lp(1.1, 0.92)], ha = lift ? [0.3 * s, 0.4, sz - 0.4] : [0.34 * s, lp(0.68, 0.95), lp(0.98, 0.78)], tip = lift ? [0.3 * s, 0.4, sz - 1.2] : [0.46 * s, lp(-0.2, -0.5), 0.02]
      P.push({ t: 'line', a: T(ha), b: T(tip), w: 0.02 * sc, col: '#6b7078' })
      P.push({ t: 'dot', p: T([tip[0], tip[1], lift ? tip[2] : 0.05]), r: 0.05 * sc, col: '#3a3d44' })
      P.push({ t: 'line', a: T(shl), b: T(el), w: 0.11 * sc, col: L.jacke })
      P.push({ t: 'line', a: T(el), b: T(ha), w: 0.1 * sc, col: L.jacke })
      P.push({ t: 'dot', p: T(ha), r: 0.065 * sc, col: '#15171c' })
    }
    // Kopf: Helm (hell, mit Rand) und Skibrille vorn
    const kz = lift ? 1.5 : lp(1.57, 1.32), ky = lift ? 0.17 : lp(0.27, 0.62)
    const kopf = T([0, ky, kz])
    P.push({ t: 'dot', p: kopf, r: 0.125 * sc, col: L.helm, edge: 'rgba(20,24,30,.8)' })
    P.push({ t: 'dot', p: T([0, ky + 0.11, kz + 0.005]), r: 0.058 * sc, col: '#e8590c', edge: '#15171c' })
    // Gondel (ex.kabine): rote Kabine mit Fenstern um die sitzende Figur, Aufhängung zum Seil
    if (lift && ex && ex.kabine) {
      const X = 0.85, Y = 1.05, Z0 = -0.05, Z1 = 2.0, rot = 'rgba(214,40,40,.5)', ed = 'rgba(255,255,255,.7)'
      const c = (x, y, z) => T([x, y, z])
      P.push({ t: 'poly', col: '#2a2d33', edge: ed, pts: [c(-X, -Y, Z0), c(X, -Y, Z0), c(X, Y, Z0), c(-X, Y, Z0)] })
      for (const [a1, a2] of [[[-X, -Y], [X, -Y]], [[X, -Y], [X, Y]], [[X, Y], [-X, Y]], [[-X, Y], [-X, -Y]]]) P.push({ t: 'poly', col: rot, edge: ed, pts: [c(a1[0], a1[1], Z0), c(a2[0], a2[1], Z0), c(a2[0], a2[1], Z1), c(a1[0], a1[1], Z1)] })
      P.push({ t: 'poly', col: '#b01e1e', edge: ed, pts: [c(-X, -Y, Z1), c(X, -Y, Z1), c(X, Y, Z1), c(-X, Y, Z1)] })
      P.push({ t: 'line', a: c(0, 0, Z1), b: c(0, 0, 3.0), w: 0.07 * sc, col: '#555a63' })
      P.push({ t: 'line', a: c(0, -2.8, 3.0), b: c(0, 2.8, 3.0), w: 0.06 * sc, col: '#2a2d33' })
    } else if (lift) {
      P.push({ t: 'poly', col: '#3a3d44', edge: 'rgba(255,255,255,.5)', pts: [T([-0.32, -0.45, 0.56]), T([0.32, -0.45, 0.56]), T([0.32, 0.2, 0.56]), T([-0.32, 0.2, 0.56])] })
      P.push({ t: 'poly', col: '#3a3d44', edge: 'rgba(255,255,255,.5)', pts: [T([-0.32, -0.45, 0.56]), T([0.32, -0.45, 0.56]), T([0.32, -0.45, 1.1]), T([-0.32, -0.45, 1.1])] })
      P.push({ t: 'line', a: T([0, -0.45, 1.1]), b: T([0, -0.45, 3.0]), w: 0.05 * sc, col: '#555a63' })
      P.push({ t: 'line', a: T([0, -2.8, 3.0]), b: T([0, 2.8, 3.0]), w: 0.06 * sc, col: '#2a2d33' })
    }
    // Schatten auf dem Schnee (im Lift keiner: der Boden liegt tiefer)
    const schatten = []
    if (!lift) for (let i = 0; i < 14; i++) { const a = (i / 14) * 2 * Math.PI; schatten.push([Math.cos(a) * 0.45 * sc, Math.sin(a) * 0.95 * sc + 0.1 * sc, -3.0 * lw * sc]) }
    return { look: L, prims: P, schatten, kopf, hoehe: 1.7, ski: 1.0 }
  }

  /**
   * Zeichnen. proj([rechts, vorn, oben]) → [x, y, Tiefe] oder null (hinter der Kamera). Teile werden von hinten nach vorn gezeichnet (Tiefe).
   */
  function draw(ctx, proj, o, bank, k, ex) {
    const sc = k || 1, P = parts(o, bank, sc, ex), O = proj([0, 0, 0]), U = proj([1, 0, 0])
    if (!O || !U) return false
    const pxm = Math.max(0.3, Math.hypot(U[0] - O[0], U[1] - O[1])) // Bildpunkte je Meter an der Figur
    // Schatten
    const sp = P.schatten.map(proj)
    if (sp.length && sp.every(Boolean)) {
      ctx.fillStyle = 'rgba(10,20,30,.28)'; ctx.beginPath(); sp.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.closePath(); ctx.fill()
    }
    const items = []
    for (const q of P.prims) {
      if (q.t === 'poly') { const pp = q.pts.map(proj); if (pp.every(Boolean)) items.push({ q, pp, z: pp.reduce((s, p) => s + p[2], 0) / pp.length }) }
      else if (q.t === 'line') { const a = proj(q.a), b = proj(q.b); if (a && b) items.push({ q, a, b, z: (a[2] + b[2]) / 2 }) }
      else { const p = proj(q.p); if (p) items.push({ q, p, z: p[2] }) }
    }
    items.sort((x, y) => y.z - x.z)
    ctx.lineCap = 'round'; ctx.lineJoin = 'round'
    for (const it of items) {
      const q = it.q
      if (q.t === 'poly') {
        ctx.fillStyle = q.col; ctx.strokeStyle = q.edge || 'rgba(0,0,0,.4)'; ctx.lineWidth = Math.max(0.8, 0.03 * sc * pxm)
        ctx.beginPath(); it.pp.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.closePath(); ctx.fill(); ctx.stroke()
      } else if (q.t === 'line') {
        const w = Math.max(1, q.w * pxm)
        ctx.strokeStyle = 'rgba(0,0,0,.45)'; ctx.lineWidth = w + Math.max(1, 0.025 * sc * pxm); ctx.beginPath(); ctx.moveTo(it.a[0], it.a[1]); ctx.lineTo(it.b[0], it.b[1]); ctx.stroke()
        ctx.strokeStyle = q.col; ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(it.a[0], it.a[1]); ctx.lineTo(it.b[0], it.b[1]); ctx.stroke()
      } else {
        const r = Math.max(1, q.r * pxm)
        ctx.fillStyle = q.col; ctx.strokeStyle = q.edge || 'rgba(0,0,0,.4)'; ctx.lineWidth = Math.max(0.8, r * 0.22)
        ctx.beginPath(); ctx.arc(it.p[0], it.p[1], r, 0, 7); ctx.fill(); ctx.stroke()
      }
    }
    return true
  }

  /** Hook für die 3D-Ansicht (hooks.figur): Größe 1,8 m, etwa 60 Bildpunkte hoch, Maßstab von 1 bis 14 */
  const hook = { draw, look: DEF, groesse: 1.8, ziel: 60, kmin: 1, kmax: 14 }

  root.SkiFigur = { DEF, look, parts, draw, shade, hook }
  if (typeof module !== 'undefined') module.exports = root.SkiFigur
})(typeof window !== 'undefined' ? window : globalThis)
