/* Volto - realistic models (human heads, cats) and the scene that draws them. */
(function () {
'use strict';
const R = window.VoltoReal, { clamp, mix, smooth, rng, norm, g2, noise3, Strands, sphere, normals, mul, persp, ortho, look, rot3 } = R;

/* ====================== human ====================== */
const PEOPLE = {
  neutral: { skin: [.58, .37, .265], hair: [.05, .034, .024], lips: [.50, .23, .20], iris: [.20, .24, .22], beard: .12, brow: 1, cut: 'buzz' },
  man:     { skin: [.56, .345, .235], hair: [.036, .022, .014], lips: [.46, .22, .19], iris: [.16, .22, .27], beard: .75, brow: 1.25, cut: 'short' },
  woman:   { skin: [.64, .41, .305], hair: [.075, .030, .014], lips: [.56, .15, .15], iris: [.13, .26, .15], beard: 0, brow: .72, cut: 'long' }
};
let asset = null;
function headAsset() {
  if (asset || !window.VOLTO_HEAD) return asset;
  const h = window.VOLTO_HEAD.h, raw = atob(window.VOLTO_HEAD.b), u8 = new Uint8Array(raw.length); for (let i = 0; i < raw.length; i++) u8[i] = raw.charCodeAt(i);
  const i16 = ([o, n, s]) => { const a = new Int16Array(u8.buffer, o, n), f = new Float32Array(n); for (let i = 0; i < n; i++) f[i] = a[i] * s; return f; }, u16 = ([o, n]) => new Uint16Array(u8.buffer, o, n);
  const m = {}; for (const k in h.morphs) m[k] = { i: u16(h.morphs[k][0]), d: h.morphs[k][1][1] ? i16(h.morphs[k][1]) : new Float32Array(0) };
  window.VOLTO_HEAD.b = '';
  return asset = { pos: i16(h.arrays.pos), part: new Uint8Array(u8.buffer, h.arrays.part[0], h.arrays.part[1]), tri: u16(h.arrays.tri), weld: u16(h.arrays.weld), m, eye: h.eye, eyes: h.eyes };
}
const addMorph = (p, m, w) => { if (!m || Math.abs(w) < .003) return; const { i, d } = m; for (let k = 0, o = 0; k < i.length; k++, o += 3) { const v = i[k] * 3; p[v] += d[o] * w; p[v + 1] += d[o + 1] * w; p[v + 2] += d[o + 2] * w; } };

// Strand budget of the current quality: how many, and how much wider each one must be to still cover the skin
let lod = { n: 1, w: 1 };
const budget = hair => { lod = { n: hair, w: hair < 1 ? Math.min(2.7, Math.pow(hair, -.62)) : 1 }; };

const f3 = (s, tri, i) => [0, 1, 2].map(k => (s[tri[i] * 3 + k] + s[tri[i + 1] * 3 + k] + s[tri[i + 2] * 3 + k]) / 3);      // centre of a triangle

class Human {
  constructor(name, ids) {
    const A = this.A = headAsset(), look = this.look = PEOPLE[name] || PEOPLE.neutral, n = A.pos.length / 3;
    this.kind = 0; this.rest = A.pos; this.base = A.pos.slice(); addMorph(this.base, A.m['id:' + name], 1);
    if (ids) for (const k in ids) addMorph(this.base, A.m['id:' + k], ids[k]);
    this.eye = (A.eyes[name] || A.eye).slice();
    const extra = { pos: [], nor: [], rest: [], col: [], part: [], tri: [] };
    sphere(-this.eye[0], this.eye[1], this.eye[2], this.eye[3] * .968, 6, extra); sphere(this.eye[0], this.eye[1], this.eye[2], this.eye[3] * .968, 7, extra);
    const e = extra.part.length, N = this.N = n + e; this.n = n;
    this.pos = new Float32Array(N * 3); this.nor = new Float32Array(N * 3); this.restA = new Float32Array(N * 3); this.col = new Uint8Array(N * 4); this.part = new Float32Array(N); this.tri = new Uint16Array(A.tri.length + extra.tri.length);
    this.pos.set(this.base); this.pos.set(extra.pos, n * 3); this.nor.set(extra.nor, n * 3); this.restA.set(this.rest); this.restA.set(extra.rest, n * 3); this.part.set(A.part); this.part.set(extra.part, n);
    this.skinTris = A.tri.length; this.tri.set(A.tri); this.tri.set(extra.tri.map(i => i + n), A.tri.length); this.eyeDir = extra.rest;
    this.cur = this.pos.subarray(0, n * 3); this.nr = this.nor.subarray(0, n * 3); normals(this.cur, A.tri, this.nr, A.weld);
    const cav = this.cavities();
    for (let i = 0; i < n; i++) {
      const x = this.rest[i * 3], y = this.rest[i * 3 + 1], z = this.rest[i * 3 + 2], ax = Math.abs(x); let lip = 0;
      if (A.part[i] < 2 && ax < 2.7 && z > 9.6) { const u = ax / 2.62, up = -3.5 + .98 * (1 - Math.pow(u, 1.8)) - .13 * Math.exp(-ax * ax / .08), lo = -3.5 - .9 * (1 - u * u); lip = smooth(up + .10, up - .10, y) * smooth(lo - .14, lo + .14, y); }
      const sc = A.part[i] < 2 ? this.scalp(x, y, z) : 0;
      const beard = A.part[i] < 2 ? smooth(.8, -1.6, y - .35 * Math.max(0, ax - 4)) * smooth(-10.5, -7.5, y) * (1 - lip) * smooth(-1, 2.5, z) * (1 - .8 * g2(ax, y, 3.6, -1.2, 1.3, 1.1)) : 0;
      this.col.set([lip * 255, look.cut === 'buzz' ? sc * 150 : Math.pow(sc, 1.6) * 235, beard * 255, cav[i] * 255], i * 4);
    }
    this.w = {}; this.buildHair(); this.buildBrows();
  }
  // Soft occlusion from the shape itself: how far the skin sits below a smoothed copy of the face
  cavities() {
    const { tri } = this.A, n = this.n, out = new Float32Array(n).fill(1); let a = this.base.slice(), b = new Float32Array(n * 3), w = new Float32Array(n);
    for (let it = 1; it <= 24; it++) {
      b.fill(0); w.fill(0);
      for (let i = 0; i < tri.length; i += 3) for (let e = 0; e < 3; e++) { const p = tri[i + e], q = tri[i + (e + 1) % 3]; for (let k = 0; k < 3; k++) { b[p * 3 + k] += a[q * 3 + k]; b[q * 3 + k] += a[p * 3 + k]; } w[p]++; w[q]++; }
      for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) a[i * 3 + k] = w[i] ? .4 * a[i * 3 + k] + .6 * b[i * 3 + k] / w[i] : a[i * 3 + k];
      if (it === 6 || it === 24) for (let i = 0; i < n; i++) { const d = [0, 1, 2].reduce((s, k) => s + (a[i * 3 + k] - this.base[i * 3 + k]) * this.nr[i * 3 + k], 0); out[i] = Math.min(out[i], 1 - clamp(d * (it === 6 ? 3.2 : 1.5), 0, .62)); }
    }
    return out;
  }
  // 1 where hair grows: hairline over the forehead, around the ears and down the nape
  scalp(x, y, z) {
    const ax = Math.abs(x), front = 9.3 - .035 * ax * ax + .35 * Math.cos(ax * 1.1), side = z > 3.2 ? front - smooth(6.2, 8.2, ax) * 5.2 : z > -1.5 ? mix(5.0, front - 5.2, smooth(1, 3.2, z)) : mix(-5.5, 5.0, smooth(-4.2, -1.5, z));
    return smooth(side - .45, side + 1.1, y) * (y > -7 ? 1 : 0);
  }
  roots(count, seed, density) {              // area-weighted random points on the skin
    const { tri, part } = this.A, p = this.base, r = rng(seed), cum = [], ids = []; let sum = 0;
    for (let i = 0; i < tri.length; i += 3) {
      const a = tri[i], b = tri[i + 1], c = tri[i + 2]; if (part[a] > 1) continue;
      const q = [0, 1, 2].map(k => (this.rest[a * 3 + k] + this.rest[b * 3 + k] + this.rest[c * 3 + k]) / 3), d = density(...q); if (d < .02) continue;
      const u = [0, 1, 2].map(k => p[b * 3 + k] - p[a * 3 + k]), v = [0, 1, 2].map(k => p[c * 3 + k] - p[a * 3 + k]);
      sum += d * Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]); cum.push(sum); ids.push(i);
    }
    const out = [];                             // density is refined at each point, or the triangles would show as steps along the edges
    for (let k = 0; k < count; k++) {
      const t = r() * sum; let lo = 0, hi = cum.length - 1; while (lo < hi) { const m = lo + hi >> 1; if (cum[m] < t) lo = m + 1; else hi = m; }
      let a = r(), b = r(); if (a + b > 1) { a = 1 - a; b = 1 - b; } const w = [1 - a - b, a, b], f = s => [0, 1, 2].map(c => w[0] * s[tri[ids[lo]] * 3 + c] + w[1] * s[tri[ids[lo] + 1] * 3 + c] + w[2] * s[tri[ids[lo] + 2] * 3 + c]);
      const rest = f(this.rest); if (r() > density(...rest) / density(...f3(this.rest, tri, ids[lo]))) continue;
      out.push({ p: f(p), n: norm(f(this.nr)), rest, v: tri[ids[lo]], r: [r(), r(), r(), r()] });
    }
    return out;
  }
  buildHair() {
    const S = this.hair = new Strands(48), { cut, hair } = this.look, C = [0, 3.2, -.6], E = [8.0, 11.0, 9.4];
    const count = { long: 23000, short: 46000, buzz: 38000 }[cut] * lod.n;
    for (const o of this.roots(count, 7, (x, y, z) => this.scalp(x, y, z))) {
      const [r0, r1, r2, r3] = o.r, clump = noise3(o.rest[0] * .55 + 9, o.rest[1] * .55, o.rest[2] * .55), clump2 = noise3(o.rest[0] * 1.7, o.rest[1] * 1.7, o.rest[2] * 1.7), pts = [o.p.map((v, k) => v - o.n[k] * .08)];
      let p = o.p.slice(), d; const l0 = Math.hypot((p[0] - C[0]) / E[0], (p[1] - C[1]) / E[1], (p[2] - C[2]) / E[2]), part = -2.6, side = o.rest[0] < part + .6 * (clump2 - .5) ? -1 : 1;
      const len = cut === 'long' ? 25 + 5 * clump - 5 * r0 * r0 : cut === 'short' ? mix(.9, 4.2, smooth(4.5, 11, o.rest[1])) * (.75 + .5 * r0) : .45 + .2 * r0, segs = cut === 'long' ? (lod.n < .4 ? 11 : 18) : cut === 'short' ? (lod.n < .4 ? 5 : 7) : 2, st = len / segs;
      for (let k = 0; k < segs; k++) {
        const u = (k + 1) / segs; let n = norm([(p[0] - C[0]) / E[0] ** 2, (p[1] - C[1]) / E[1] ** 2, (p[2] - C[2]) / E[2] ** 2]), f;
        if (cut === 'long') f = [side * (.95 + .5 * smooth(8, 13, p[1])) * smooth(-2, 9, p[1]) + .22 * (clump - .5) + (p[1] < 2 ? .16 * Math.sin(p[1] * .55 + clump * 8 + side) : 0), -1, (o.rest[2] > 3 ? -.55 : -.25) * smooth(0, 9, p[1]) + (p[1] < 2 ? .14 * Math.cos(p[1] * .5 + clump2 * 7) : 0)];
        else if (cut === 'short') { const top = Math.max(smooth(6.5, 11, o.rest[1]), smooth(3, 6, o.rest[2]) * smooth(6.5, 8.2, o.rest[1])); f = [mix(o.rest[0] * .04, .42 + .8 * (clump - .5), top), mix(-.95, .10, top), mix(-.75, -.9 + .7 * (clump2 - .5), top)]; }
        else f = [0, -.3, .1];
        const dn = f[0] * n[0] + f[1] * n[1] + f[2] * n[2], lift = cut === 'long' ? 0 : cut === 'short' ? mix(.08, .55 - .75 * u, smooth(6, 10.5, o.rest[1])) : 1.2, inside = Math.hypot((p[0] - C[0]) / E[0], (p[1] - C[1]) / E[1], (p[2] - C[2]) / E[2]) < 1.25;
        const t = norm(f.map((v, q) => v - (inside ? dn * n[q] : 0))); d = norm(t.map((v, q) => v + n[q] * (inside ? lift : 0) + ([r1, r2, r3][q] - .5) * (cut === 'long' ? (r0 > .965 ? .5 : .10) : .34)));
        p = p.map((v, q) => v + d[q] * st);
        const cover = Math.max(1, mix(l0, 1, smooth(.2, .9, u))) + (cut === 'long' ? (.03 + .06 * r3 + .06 * clump) * Math.min(1, u * 5) : 0), l = Math.hypot((p[0] - C[0]) / E[0], (p[1] - C[1]) / E[1], (p[2] - C[2]) / E[2]);
        if (cut === 'long' && (l < cover || p[1] > 2.5)) p = p.map((v, q) => C[q] + (v - C[q]) * cover / l);
        if (cut === 'long' && p[2] > -1) { const m = smooth(9.5, 3.5, p[1]) * (6.7 + .9 * clump + .6 * r3 - .05 * Math.max(0, -p[1])) * smooth(-1, 3, p[2]); if (Math.abs(p[0]) < m) p[0] = side * m; if (p[1] < 6) p[2] = Math.min(p[2], mix(9, 5.5 + 2 * r3, smooth(6, 0, p[1]))); }
        if (cut === 'long' && p[1] < -3) { const rr = 6.4 + .42 * (-3 - p[1]) * .6 + r3 * 1.2, l2 = Math.hypot(p[0], p[2] + 1); if (l2 < rr) { const e = 1 + (rr / l2 - 1) * smooth(-3, -9, p[1]); p[0] *= e; p[2] = (p[2] + 1) * e - 1; } }
        pts.push(p.slice());
      }
      const tone = .55 + .9 * r0 * .6 + .5 * clump2, c = hair.map((v, q) => v * tone * (1 + .25 * (clump - .5) * (q ? -1 : 1))), nn = norm([(o.p[0] - C[0]) / 64, (o.p[1] - C[1]) / 121, (o.p[2] - C[2]) / 88]);
      S.add(pts, lod.w * (cut === 'long' ? mix(.018, .042, smooth(0, 1.3, o.rest[1] - (9.3 - .035 * o.rest[0] ** 2)) + (o.rest[2] > 3.2 ? 0 : 1)) : cut === 'short' ? .026 : .02), c, cut === 'buzz' ? o.n : nn, 0, c.map(v => v * (cut === 'long' ? 1.45 : 1.2)));
    }
  }
  // Brows and lashes ride on the nearest skin vertex, so they follow every expression.
  buildBrows() {
    const S = this.brows = new Strands(48), hair = this.look.hair, bind = this.bind = [], b = this.look.brow, r = rng(5);
    const line = ax => 5.0 + 1.05 * Math.sin(clamp((ax - 1) / 4.6, 0, 1) * 2.3) - .55 * clamp((ax - 3.8) / 1.8, 0, 1);
    const dens = (x, y, z) => { const ax = Math.abs(x); if (z < 6 || ax < .9 || ax > 5.7) return 0; const w = (.30 - .036 * (ax - 1)) * Math.sqrt(b); return Math.exp(-(((y - line(ax)) / w) ** 2)) * smooth(.9, 1.6, ax) * smooth(5.8, 5.0, ax); };
    for (const o of this.roots(1350 * b | 0, 11, dens)) {
      const s = Math.sign(o.rest[0]), u = clamp((Math.abs(o.rest[0]) - 1) / 4.6, 0, 1), below = o.rest[1] < line(Math.abs(o.rest[0])), dir = norm([s * mix(.6, 1, smooth(0, .3, u)), mix(1, below ? .25 : -.35, smooth(.05, .6, u)), -.35 * u]), L = .55 + .35 * o.r[0], pts = [];
      for (let k = 0; k < 4; k++) { const t = k / 3 * L; pts.push(o.p.map((v, q) => v + dir[q] * t + o.n[q] * (.02 + .06 * Math.sin(k / 3 * 2.6)))); }
      const c = hair.map((v, q) => mix(v, this.look.skin[q] * .35, .35) * (.7 + .5 * o.r[1])); S.add(pts, .010, c, o.n, 0); bind.push(o.v, 8);
    }
    // lashes: seeded on the lid margin, found as the skin vertices that sit on the eyeball's rim
    const lid = this.lidRim(); for (const e of lid) {
      const reps = e.up ? 4 : 1; for (let k = 0; k < reps; k++) {
        const j = (r() - .5) * .22, out = [e.dx * .55 + (r() - .5) * .2, e.up ? .30 : -.30, .85], L = (e.up ? .34 : .16) * (.55 + .7 * r()) * (this.look.cut === 'long' ? 1.1 : .8), pts = [];
        for (let q = 0; q < 5; q++) { const t = q / 4; pts.push([e.p[0] + j + out[0] * L * t, e.p[1] + (e.up ? .75 * t * t * L : -.25 * t * t * L) + out[1] * L * t * .4, e.p[2] + .03 + out[2] * L * t * (1 - .25 * t)]); }
        S.add(pts, .0050, [.016, .010, .008], [0, 0, 1], 0); bind.push(e.v, 10);
      }
    }
    this.browRest = S.s.slice(0, S.n * 14);
  }
  lidRim() {
    const out = [], m = this.A.m, up = m.blinkL, dn = {}, seen = {}; const E = this.eye;
    for (const M of [m.blinkL, m.blinkR]) for (let k = 0; k < M.i.length; k++) dn[M.i[k]] = Math.hypot(M.d[k * 3], M.d[k * 3 + 1], M.d[k * 3 + 2]);
    for (let v = 0; v < this.n; v++) {
      if (this.A.part[v] > 1) continue; const x = this.base[v * 3], y = this.base[v * 3 + 1], z = this.base[v * 3 + 2], s = Math.sign(x), dx = Math.abs(x) - E[0], dy = y - E[1], d = Math.hypot(dx, dy, z - E[2]); if (d > E[3] + .32 || Math.abs(dx) > 1.6 || z < E[2] + .3) continue;
      const u = dy > .05, bin = s + ':' + Math.round(dx * 7) + ':' + u; if (!seen[bin] || Math.abs(dy) < seen[bin].k) seen[bin] = { v, p: [x, y, z], up: u, dx: s * dx / 1.5, k: Math.abs(dy) };
    }
    for (const k in seen) if (Math.abs(seen[k].dx) < 1.0) out.push(seen[k]);
    return out;
  }
  // Expression parameters to face shapes.
  weights(p) {
    const w = this.w, up = v => Math.max(0, v), bl = 1 - clamp(p.open * .95 + (p.open > .3 ? up(p.curve) * .20 : 0), 0, 1), as = p.asym;
    w.browIn = up(p.bi) * 1.05; w.browOutL = up(p.bo) * .8 + up(as) * .95; w.browOutR = up(p.bo) * .8 + up(-as) * .95;
    w.browDownL = up(-p.bi) * 1.4 + up(-as) * .4 + up(-p.bo) * .15; w.browDownR = up(-p.bi) * 1.4 + up(as) * .55 + up(-p.bo) * .15;
    w.blinkL = w.blinkR = clamp(bl * 1.02, 0, 1); w.wide = up(p.open - 1.05) * 2.4; w.squint = clamp(p.squint * .85 + up(p.curve) * .35, 0, 1.15);      // a real smile reaches the eyes
    w.lookUp = up(-p.gy) * .55 * (1 - bl); w.lookDown = up(p.gy) * .55 * (1 - bl);
    const sm = up(p.curve); w.smileL = clamp(sm * .90 + up(p.skew) * .30 * (p.curve > -.5 ? 1 : 0), 0, 1.2); w.smileR = clamp(sm * .90 - up(p.skew) * .1, 0, 1.2);
    w.frown = up(-p.curve) * 1.1; w.shrug = up(-p.curve) * .5; w.stretch = up(-p.curve) * up(p.mopen) * .8 + p.glitch * .25; w.press = up(.95 - p.mw) * .9;
    w.shift = p.skew * -.30; w.jaw = clamp(p.mopen * .42, 0, .7); w.upperUp = sm * p.mopen * .55 + up(p.mopen - .25) * .22; w.lowerDown = p.mopen * .45; w.funnel = up(1 - p.mw) * p.mopen * 1.2; w.pucker = up(.9 - p.mw) * .5; w.sneer = up(p.sneer || 0) + p.glitch * .15;
    w.smileL += .05; w.browOutR += .06; w.blinkR = Math.min(1, w.blinkR + .03);     // nobody is perfectly symmetrical
    return w;
  }
  update(p) {
    const w = this.weights(p), m = this.A.m; this.cur.set(this.base); for (const k in w) addMorph(this.cur, m[k], w[k]);
    normals(this.cur, this.A.tri, this.nr, this.A.weld);
    const yaw = p.gx * .42, pit = p.gy * .30, c = Math.cos(yaw), s = Math.sin(yaw), d = Math.cos(pit), e = Math.sin(pit), E = this.eyeDir, o = this.n * 3;   // eyes: rotate directions back
    for (let i = 0; i < E.length; i += 3) { const x = E[i], y = E[i + 1], z = E[i + 2], x1 = x * c - z * s, z1 = x * s + z * c; this.restA[o + i] = x1; this.restA[o + i + 1] = y * d + z1 * e; this.restA[o + i + 2] = -y * e + z1 * d; }
    const f = this.brows.s, q = this.browRest, K = this.brows.k; let j = 0;
    for (let i = 0; i < this.bind.length; i += 2) { const v = this.bind[i] * 3, d = [0, 1, 2].map(c => (this.cur[v + c] - this.base[v + c]) * K); for (let k = 0; k < this.bind[i + 1]; k++, j += 14) for (let c = 0; c < 3; c++) f[j + c] = q[j + c] + d[c]; }
  }
  uniforms(p) { const l = this.look, pu = .175 + .03 * p.energy; return { uKind: 0, uSkin: l.skin, uHair: l.hair, uLips: l.lips, uIris: l.iris, uBeard: l.beard, uTear: p.tear, uPupil: [pu, pu, 0, 0], uLid: [p.open, p.open, 0, 0], uAper: [1, 1], uEyeL: [-this.eye[0], this.eye[1], this.eye[2], this.eye[3]], uEyeR: this.eye, uGlow: [1, 0, 0, 0], uPivot: [0, -4, -1], uStrand: [.45, this.look.cut === 'long' ? 1 : .35], uSway: this.look.cut === 'long' ? .10 : 0, uNose: [0, 0, 0], uEar: [0, 0, 0, 0], uFace: [0, 0, 0, 0] }; }
  camera(asp, close) { const long = this.look.cut === 'long'; const h = close ? 27.5 : long ? 35 : 33, w = close ? 19 : 27, f = .36, d = Math.max(h / 2, w / 2 / asp) / Math.tan(f / 2); return { eye: [0, close ? 2.6 : 1.0, d + 4], at: [0, close ? 2.6 : long ? .4 : 1.0, 0], f, asp, near: d - 25, far: d + 40, light: 24, lc: [0, 0, 0], ld: 60 }; }
}

/* ====================== cats ====================== */
const COATS = {
  // Short-haired ginger and white: the white climbs one side of the muzzle only, the other side stays ginger.
  feo: { seed: 3, iris: [.47, .39, .19], nose: [.44, .15, .10], pupil: .74, long: .125, eye: .160, eyeH: .108, eyeY: .09, eyeX: .335, tilt: .17, ears: { w: .34, h: .47, splay: .58, round: .62, y: -.02 }, cheek: .04, wide: 1.0, fur: 1, ruff: .10, earIn: [.44, .25, .19], earTuft: [.85, .74, .64],
    coat(x, y, z, part) {
      const o = [.34, .102, .024], hi = [.46, .182, .060], dk = [.135, .036, .009], wh = [.80, .74, .67], n = noise3(x * 5, y * 5, z * 5), n2 = noise3(x * 14 + 3, y * 14, z * 14);
      if (part === 1) { const edge = .62 + .10 * n - .25 * (y + 1.2), s = smooth(edge - .08, edge + .10, x + .10 * n2) + smooth(edge + .28, edge + .5, -x); return blend(wh, blend(o, dk, .5 * n), clamp(s, 0, 1)); }
      let st = 0; const ax = Math.abs(x), wob = .035 * (n - .5);
      if (y > .24 && z > -.3) st = smooth(.40, .8, Math.sin((ax + wob * 1.9 + .07 * y) * 64 - .4) * .5 + .5) * smooth(.20, .34, y) * (1 - smooth(.30, .44, ax)) * smooth(.18, .5, noise3(x * 9, y * 4, 3));
      if (ax > .42 && y < .35) st = Math.max(st, smooth(.5, .92, Math.sin((y + .28 * ax + wob) * 27) * .5 + .5) * smooth(.42, .60, ax) * .85);
      if (y > .45) st = Math.max(st, smooth(.45, .9, Math.sin((ax + wob) * 30) * .5 + .5) * .7);
      let c = blend(blend(o, hi, .75 * n), dk, st * (.68 + .4 * n2));
      const eyeRing = Math.exp(-(((Math.hypot((ax - .335) / .205, (y - .09) / .165) - 1) / .15) ** 2)); c = blend(c, [.60, .33, .16], .6 * eyeRing);
      c = blend(c, [.24, .085, .03], .75 * g2(x, y, .01, -.09, .075, .07));                                  // darker bridge just above the nose
      // white: a patch beside the nose on one side only, the lips, the chin, and the jaw on that same side
      const wn = .035 * (n2 - .5), patch = x < .0 ? -.165 - 4.2 * Math.pow(Math.max(0, -.15 - x), 1.6) - 1.7 * Math.max(0, x + .085) : -.32 - .35 * x;
      let w = smooth(.022, -.022, y - patch - wn); w = Math.max(w, smooth(-.40, -.45, y - wn)); if (x < -.34) w = Math.max(w, smooth(.05, -.05, y + .37 + .25 * (x + .34) - wn));
      return blend(c, wh, w); } },
  // Long-haired cream: pale muzzle, faint face marks, thin dark lines on the forehead, tall round-tipped pale ears.
  nano: { seed: 9, iris: [.36, .36, .20], nose: [.60, .33, .29], pupil: .68, long: .105, eye: .140, eyeH: .098, eyeY: .09, eyeX: .325, tilt: .19, ears: { w: .25, h: .62, splay: .22, round: .80, y: .0 }, cheek: .04, neck: .16, wide: .98, fur: 2.0, ruff: .46, earIn: [.60, .47, .38], earTuft: [.92, .86, .77],
    coat(x, y, z, part) {
      const o = [.31, .145, .060], hi = [.45, .265, .132], dk = [.115, .046, .018], wh = [.82, .755, .67], n = noise3(x * 4 + 5, y * 4, z * 4), n2 = noise3(x * 12, y * 12, z * 12), ax = Math.abs(x), wob = .03 * (n - .5);
      if (part === 1) return blend(blend(hi, o, n), wh, .35 * n2 + .25 * smooth(.5, 0, ax));
      let c = blend(o, hi, .35 + .5 * n), st = 0;
      if (y > .22 && z > -.3) st = smooth(.55, .9, Math.sin((ax + wob * 1.7 + .07 * y) * 52 - .9) * .5 + .5) * smooth(.16, .30, y) * (1 - smooth(.25, .36, ax)) * smooth(.22, .55, noise3(x * 11, y * 5, 7)) * .85;
      if (ax > .45 && y < .3) st = Math.max(st, smooth(.6, .95, Math.sin((y + .25 * ax + wob) * 22) * .5 + .5) * smooth(.45, .62, ax) * .42);
      c = blend(c, dk, st * (.80 + .25 * n2)); c = blend(c, [.40, .22, .11], .45 * g2(ax, y, .13, .0, .05, .13));
      const ring = Math.exp(-(((Math.hypot((ax - .325) / .172, (y - .09) / .137) - 1) / .12) ** 2)); c = blend(c, hi, .75 * ring); c = blend(c, wh, .16 * ring * smooth(.12, .0, y)); c = blend(c, hi, .5 * g2(ax, y, .55, -.2, .18, .08));
      c = blend(c, wh, .6 * g2(x, y, -.01, -.115, .03, .03));
      return blend(c, wh, .95 * clamp(smooth(-.24, -.36, y + .10 * ax) * smooth(.52, .30, ax) + .4 * g2(ax, y, .25, -.22, .14, .08), 0, 1)); } },
  cat: { seed: 5, iris: [.42, .52, .12], nose: [.42, .20, .17], pupil: .42, long: .115, eye: .156, eyeH: .108, eyeY: .09, eyeX: .335, tilt: .14, ears: { w: .31, h: .56, splay: .22, round: .55, y: 0 }, cheek: .06, wide: 1.0, fur: 1.1, ruff: .15, earIn: [.55, .36, .32], earTuft: [.72, .67, .60],
    coat(x, y, z, part) {
      const o = [.27, .235, .195], hi = [.47, .42, .35], dk = [.045, .037, .03], wh = [.74, .70, .63], n = noise3(x * 5, y * 5, z * 5), n2 = noise3(x * 14, y * 14, z * 14), ax = Math.abs(x), wob = .03 * (n - .5);
      if (part === 1) return blend(blend(o, dk, smooth(.5, .9, Math.sin((y + wob * 2 + .2 * ax) * 17) * .5 + .5)), wh, .55 * smooth(.55, .1, ax));
      let c = blend(o, hi, n), st = 0;
      if (y > .22 && z > -.4) st = smooth(.42, .8, Math.sin((ax + wob) * 40 - .5) * .5 + .5) * smooth(.22, .36, y) * (1 - smooth(.40, .6, ax));
      if (ax > .42 && y < .4) st = Math.max(st, smooth(.5, .85, Math.sin((y + .3 * ax + wob) * 25) * .5 + .5) * smooth(.42, .58, ax));
      c = blend(c, dk, st * .9); const ring = Math.exp(-(((Math.hypot((ax - .335) / .20, (y - .09) / .165) - 1) / .13) ** 2)); c = blend(c, wh, .6 * ring); c = blend(c, [.30, .17, .10], .5 * g2(x, y, 0, -.02, .07, .12));
      return blend(c, wh, .9 * clamp(smooth(-.24, -.34, y) * smooth(.45, .25, ax), 0, 1)); } }
};
function blend(a, b, t) { t = clamp(t, 0, 1); return [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)]; }

// Features are laid out on a compact face; this stretches it from the eyes down, giving the long feline bridge.
const stretch = (k, y) => y - k.long * smooth(0, -.24, y) - .14 * Math.max(0, -.24 - y);

class Cat {
  constructor(name) {
    const k = this.k = COATS[name] || COATS.cat; this.kind = 1; const o = { pos: [], nor: [], rest: [], col: [], part: [], tri: [] }, rand = this.rand = rng(k.seed);
    this.eyeZ = this.surface(k.eyeX, k.eyeY, true) - k.eye * .98; const P = (a, b) => this.skull([Math.sin(a) * Math.cos(b), Math.sin(a) * Math.sin(b), Math.cos(a)]), A = 150, B = 220;
    const push = (p, c, part) => { o.pos.push(...p); o.rest.push(...p); o.col.push(...c.map(v => clamp(v * 255, 0, 255)), 255); o.part.push(part); };
    const grid = (nu, nv, f, part, col, flip) => { const s = o.pos.length / 3; for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) { const p = f(i / nu, j / nv); push(p, col(p, i / nu, j / nv), part); if (i && j) { const q = s + i * (nv + 1) + j; if (flip) o.tri.push(q, q - nv - 1, q - 1, q - 1, q - nv - 1, q - nv - 2); else o.tri.push(q, q - 1, q - nv - 1, q - 1, q - nv - 2, q - nv - 1); } } };
    const skin = c => c.map(v => v * .7);
    grid(A, B, (u, v) => P(Math.pow(u, .85) * 2.75, v * Math.PI * 2), 0, p => skin(k.coat(p[0], p[1], p[2], 0)), true);
    grid(40, 64, (u, v) => this.body(u, v), 1, p => skin(k.coat(p[0], p[1], p[2], 1)));
    for (const s of [-1, 1]) { grid(20, 22, (u, v) => this.ear(s, v * 2 - 1, u, 0), s < 0 ? 2 : 3, (p, u, v) => blend(k.earIn, k.earIn.map(c => c * .25), smooth(.85, .05, u) * (1 - .7 * Math.abs(v * 2 - 1)))); grid(20, 22, (u, v) => this.ear(s, 1 - v * 2, u, .035), s < 0 ? 2 : 3, p => skin(k.coat(p[0], .5, -.4, 0))); }
    for (let i = 0; i < o.part.length; i++) if (o.part[i] < 2) o.pos[i * 3 + 1] = stretch(k, o.pos[i * 3 + 1]);
    this.pos = new Float32Array(o.pos); this.nor = new Float32Array(o.pos.length); normals(this.pos, o.tri, this.nor, null);
    for (let i = 0; i <= A; i++) for (let q = 0; q < 3; q++) { const a = i * (B + 1) * 3 + q, b = a + B * 3, m = (this.nor[a] + this.nor[b]) / 2; this.nor[a] = this.nor[b] = m; }
    this.skinCount = o.part.length; this.skin = o;
    const ez = this.eyeZ, e = { pos: [], nor: [], rest: [], col: [], part: [], tri: [] };
    sphere(-k.eyeX, k.eyeY, ez, k.eye * 1.10, 6, e); sphere(k.eyeX, k.eyeY, ez, k.eye * 1.10, 7, e);
    const n = this.skinCount, join = (a, b) => { const r = new Float32Array(a.length + b.length); r.set(a); r.set(b, a.length); return r; };
    this.pos = join(this.pos, e.pos); this.nor = join(this.nor, e.nor); this.restA = join(o.rest, e.rest); this.part = join(o.part, e.part); this.col = new Uint8Array(o.col.concat(e.col)); this.tri = new Uint32Array(o.tri.concat(e.tri.map(i => i + n))); this.eyeDir = e.rest; this.n = n; this.skinTris = o.tri.length;
    this.fur();
  }
  skull(d, bare) {
    const k = this.k; let x = d[0] * .80 * k.wide, y = d[1] * (d[1] > 0 ? .72 : .64) + .02, z = d[2] * (d[2] > 0 ? .60 : .82); const f = smooth(.0, .45, d[2]), ax = Math.abs(x);
    x += Math.sign(x) * ((k.cheek + .07) * g2(ax, y, .70, -.16, .30, .24) - .05 * g2(ax, y, .7, .45, .3, .2));
    z += f * (.33 * g2(x, y, 0, -.29, .215, .18) + .12 * g2(ax, y, .12, -.31, .085, .075) + .20 * g2(x, y, 0, -.52, .14, .09));
    z += f * (.17 * g2(x, y, 0, -.06, .085, .17) - .045 * g2(ax, y, .19, -.10, .06, .09) + .06 * g2(x, y, 0, -.185, .07, .032) + .05 * g2(ax, y, .34, .36, .22, .10) - .05 * g2(x, y, 0, .40, .06, .16) + .06 * g2(ax, y, .52, -.14, .17, .15));
    z -= f * .045 * g2(x, y, 0, -.245, .012, .03);
    if (!bare && d[2] > 0) { const q = Math.hypot(ax - k.eyeX, y - k.eyeY), e = k.eye * 1.17; if (q < e) z = mix(z, this.eyeZ + Math.sqrt(e * e - q * q), smooth(e * .99, k.eye * .86, q)); }
    return [x, y, z];
  }
  surface(x, y, bare) { let a = x / .85, b = y / .75, p; for (let i = 0; i < 12; i++) { p = this.skull([a, b, Math.sqrt(Math.max(.01, 1 - a * a - b * b))], bare); a = clamp(a + (x - p[0]) * .8, -.95, .95); b = clamp(b + (y - p[1]) * .8, -.95, .95); } return p[2]; }
  body(u, v) { const a = v * Math.PI * 2, r = mix(.76 + (this.k.neck || 0), 1.24, smooth(0, .8, u)) + .05 * Math.sin(a * 3 + 1) * u; return [Math.cos(a) * r * (1 + .06 * u), -.42 - u * 1.9, Math.sin(a) * r * .74 - .52 + .20 * Math.sin(u * 2.4) * Math.max(0, Math.sin(a))]; }
  ear(s, u, v, back) {                       // u across, v base to tip; a cupped shell leaning on the skull
    const e = this.k.ears, w = e.w * Math.pow(1 - Math.pow(v, mix(1.15, 2.4, e.round)), mix(.95, .62, e.round)) + .002, a = s * e.splay, x0 = u * w + s * .05 * v, y0 = v * e.h - .10 * (1 - v) * (s * u > 0 ? 1.4 : .1), z0 = -.20 * (1 - u * u) * (1 - .8 * v) - back * (1 - v * .6) * (1 - u * u * .9) - .10 * v;
    const yaw = s * .42, x1 = x0 * Math.cos(yaw) + z0 * Math.sin(yaw), z1 = -x0 * Math.sin(yaw) + z0 * Math.cos(yaw);
    return [s * .52 * this.k.wide + x1 * Math.cos(a) + y0 * Math.sin(a), .49 + e.y - x1 * Math.sin(a) + y0 * Math.cos(a), -.06 + z1];
  }
  roots(count, first, last, dens) {
    const { tri } = this.skin, p = this.skin.rest, r = this.rand, cum = [], ids = []; let sum = 0;
    for (let i = 0; i < tri.length; i += 3) { const a = tri[i]; const pt = this.skin.part[a]; if (pt < first || pt > last) continue; const b = tri[i + 1], c = tri[i + 2], q = [0, 1, 2].map(m => (p[a * 3 + m] + p[b * 3 + m] + p[c * 3 + m]) / 3), d = dens(q, a); if (d < .01) continue;
      const u = [0, 1, 2].map(m => p[b * 3 + m] - p[a * 3 + m]), v = [0, 1, 2].map(m => p[c * 3 + m] - p[a * 3 + m]); sum += d * Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]); cum.push(sum); ids.push(i); }
    const out = []; for (let k = 0; k < count; k++) { const t = r() * sum; let lo = 0, hi = cum.length - 1; while (lo < hi) { const m = lo + hi >> 1; if (cum[m] < t) lo = m + 1; else hi = m; } let a = r(), b = r(); if (a + b > 1) { a = 1 - a; b = 1 - b; } const i = ids[lo], w = [1 - a - b, a, b], f = s => [0, 1, 2].map(c => w[0] * s[tri[i] * 3 + c] + w[1] * s[tri[i + 1] * 3 + c] + w[2] * s[tri[i + 2] * 3 + c]); out.push({ p: f(p), n: norm(f(this.nor)), v: tri[i], part: this.skin.part[tri[i]] }); }
    return out;
  }
  fur() {
    const S = this.hair = new Strands(4), k = this.k, r = this.rand;
    const grow = (o, dir, len, lift, segs, width, col, tip, curl, part) => { const pts = [o.p.map((v, q) => v - o.n[q] * .006)], dn = dir[0] * o.n[0] + dir[1] * o.n[1] + dir[2] * o.n[2], t = norm(dir.map((v, q) => v - dn * o.n[q])); let p = o.p.slice(); const j = [r() - .5, r() - .5, r() - .5];
      for (let i = 1; i <= segs; i++) { const u = i / segs, d = norm(t.map((v, q) => v + o.n[q] * lift * (1 - .75 * u) + j[q] * .42 + (q === 1 ? -curl * u : 0))); p = p.map((v, q) => v + d[q] * len / segs); pts.push(p); } const root = pts[0].slice(); if (part < 2) for (const q of pts) q[1] = stretch(k, q[1]); S.add(pts, width * lod.w, col, o.n, part, tip, root); };
    // head
    for (const o of this.roots(80000 * lod.n, 0, 0, q => q[2] < -.45 ? .15 : q[2] > .2 ? 1.5 : 1)) {
      const [x, y, z] = o.p, ax = Math.abs(x), s = Math.sign(x); if (z > .3) { const ny = (y + .188) * 1.75; if (Math.pow(Math.pow(ax / Math.max(.02, .094 + ny * .60), 3.2) + Math.pow(Math.abs(ny) / .072, 3.2), .3125) < 1) continue; if (ax < .012 && y < -.22 && y > -.42) continue; }
      const mz = g2(x, y, 0, -.33, .24, .19) * (z > .2 ? 1 : 0), cheek = smooth(.42, .78, ax) * smooth(.35, -.05, y), chin = smooth(-.42, -.55, y);
      if (z > .2 && ax < .24 && Math.abs(y - (-.40 - .05 * Math.sin(Math.min(ax / .13, 1.6) * 1.9) + .10 * smooth(.12, .3, ax))) < .011) continue;
      const upw = smooth(-.16, .06, y) * smooth(.62, .30, ax), brg = smooth(-.18, -.10, y) * smooth(.17, .06, ax), pad = [x * 3.2, -.35 - (y < -.42 ? .5 : 0), -.4], brow = [x * 1.1, 1, -.35], side = [s * (.55 + ax * .4), mix(.35, -.75, smooth(.35, -.25, y)), -.55];
      const wu = Math.max(upw, brg), wm = clamp((mz - .3) * 4, 0, 1) * (1 - wu), dir = [0, 1, 2].map(q => pad[q] * wm + brow[q] * wu + side[q] * (1 - wm) * (1 - wu));
      const len = mix(.054, .030, clamp(mz * 1.5, 0, 1)) * mix(1, k.fur, .55 + .45 * clamp(cheek + chin, 0, 1)) + k.ruff * (cheek * .42 * smooth(.25, -.25, y) + chin * .20) * (.6 + .6 * r()), c = k.coat(x, y, z, 0), b = (.62 + .5 * r()) * (.72 + .62 * noise3(x * 26, y * 20, z * 26));
      grow(o, dir, len * (.75 + .5 * r()), .55, len > .12 ? 5 : 3, .0040, c.map(v => v * b), c.map(v => Math.min(1, v * b * 1.22 + .012)), .25, 0);
    }
    // ears: short outside, long pale wisps inside
    for (const o of this.roots(11000 * lod.n, 2, 3, (q, a) => { const back = this.nor[a * 3 + 2] < -.05; return back ? 1 : .0; })) { const c = k.coat(o.p[0], .5, -.4, 0), b = .7 + .45 * r(), s = o.part < 2.5 ? -1 : 1; grow(o, [s * .35, 1, -.1], .05 * (.7 + .6 * r()), .5, 3, .005, c.map(v => v * b), c.map(v => v * b * 1.25), 0, o.part); }
    for (const s of [-1, 1]) for (let i = 0; i < 2200 * Math.sqrt(lod.n); i++) { const edge = r() < .42, fuzz = !edge && r() < .72, u = edge ? (r() < .5 ? -1 : 1) * (.86 + .14 * r()) : fuzz ? r() * 1.8 - .9 : -s * (.35 + .55 * r()), v = edge ? r() * .99 : fuzz ? .1 + .85 * r() : .02 + .3 * r(), p = this.ear(s, u, v, 0), n = norm([-u * .5, .05, 1]), L = edge ? .04 : fuzz ? .06 + .03 * k.fur * r() : (.09 + .11 * r()) * (.7 + .3 * k.fur), c = edge ? k.coat(p[0], .5, -.4, 0) : blend(k.earIn, k.earTuft, fuzz ? .35 : .7).map(q => q * .75), b = .75 + .35 * r(); grow({ p, n }, edge ? [u * .7, .8, .15] : [s * .55 + (r() - .5) * .3, .85, .25], L, edge ? .3 : .55, 4, .003, c.map(q => q * b * .9), c.map(q => Math.min(1, q * b * 1.1)), edge ? 0 : .15, s < 0 ? 2 : 3); }
    // chest and shoulders
    for (const o of this.roots(26000 * lod.n, 1, 1, q => q[2] > -.6 ? 1 : .1)) { const [x, y, z] = o.p, cl = noise3(x * 6, y * 5, z * 6), c = k.coat(x, y, z, 1), b = (.60 + .45 * r()) * (.68 + .6 * cl), L = (.15 + .10 * k.fur) * (.7 + .6 * r()); grow(o, [x * .35 + (cl - .5) * 2.1, -1, .1], L, .5, 5, .0052, c.map(v => v * b), c.map(v => Math.min(1, v * b * 1.18)), .5, 1); }
    // whiskers
    for (const s of [-1, 1]) for (let i = 0; i < 14; i++) { const row = i % 4, x = s * (.12 + .028 * (i >> 2) + .01 * r()), y = -.265 - row * .035, z = this.surface(x, y), a = mix(.22, -.42, row / 3) + (r() - .5) * .12, L = .62 + .38 * r(), pts = []; for (let q = 0; q <= 9; q++) { const t = q / 9; pts.push([x + s * L * t * Math.cos(a) * (1 - .06 * t), y + L * (t * Math.sin(a) - .20 * t * t), z + .16 * t * L * (1 - 1.6 * t)]); } const root = pts[0].slice(), dy = stretch(k, y) - y; for (const q of pts) q[1] += dy; S.add(pts, .0026, [.80, .78, .74], [s * .3, .2, .9], 0, null, root); }
    for (const s of [-1, 1]) for (let i = 0; i < 4; i++) { const x = s * (.27 + i * .035), y = .335, z = this.surface(x, y), pts = []; for (let q = 0; q <= 6; q++) { const t = q / 6 * (.34 + .1 * r()); pts.push([x + s * t * (.45 + i * .16), y + t * .85 - t * t * .5, z + t * .3]); } S.add(pts, .002, [.75, .72, .68], [0, .3, .9], 0); }
  }
  update(p) {
    const yaw = p.gx * .30, pit = p.gy * .24, c = Math.cos(yaw), s = Math.sin(yaw), d = Math.cos(pit), e = Math.sin(pit), E = this.eyeDir, o = this.n * 3;
    for (let i = 0; i < E.length; i += 3) { const x = E[i], y = E[i + 1], z = E[i + 2], x1 = x * c - z * s, z1 = x * s + z * c; this.restA[o + i] = x1; this.restA[o + i + 1] = y * d + z1 * e; this.restA[o + i + 2] = -y * e + z1 * d; }
  }
  uniforms(p, t) {
    const k = this.k, up = v => Math.max(0, v), sorrow = clamp(up(p.bi) * up(.15 - p.bo) * 1.1, 0, 1), alert = clamp(up(Math.min(p.bi, p.bo + .2)) * .7 + up(p.open - 1) * 1.6, 0, 1) * (1 - sorrow), flat = clamp(up(-p.bo) * .75 + sorrow * .45 + p.glitch * .45 + up(-p.bi) * .4 + up(-p.curve - .5) * .2, 0, 1.25), tw = Math.sin(t * .9) > .86 ? Math.sin(t * 24) * .10 * p.energy : 0;
    const dil = clamp(k.pupil + .55 * (p.open - 1) + .25 * alert - .30 * p.squint + (p.dilate || 0), .16, .98), squ = 1 - .30 * p.squint;
    return { uKind: 1, uIris: k.iris, uNose: k.nose, uSkin: [0, 0, 0], uHair: [0, 0, 0], uLips: [0, 0, 0], uBeard: 0, uTear: p.tear, uPupil: [mix(.09, .80, dil), mix(.80, .88, dil), 0, 0],
      uLid: [p.open * squ * .94 * (1 - .28 * up(p.asym)), p.open * squ * .94 * (1 + .06 * up(p.asym)), k.tilt * (1 - .9 * clamp(p.curve, 0, 1)) + (p.curve > 0 ? .35 : 1) * clamp(p.bi * -.30 + p.bo * .16, -.48, .42), clamp(p.squint * .8 + up(p.curve) * .25, 0, 1.1)], uAper: [k.eye, k.eyeH], uEyeL: [-k.eyeX, k.eyeY, this.eyeZ, k.eye], uEyeR: [k.eyeX, k.eyeY, this.eyeZ, k.eye],
      uFace: [clamp(p.mopen * .95, 0, 1.2), clamp(p.curve, -1.4, 1.4), clamp(p.bi, -1.4, 1.5), clamp(p.bo, -1.2, 1.4)], uEar: [flat - alert * .22 + tw + .30 * up(p.asym), flat - alert * .22 - .12 * up(p.asym), flat * .8 + .35 * up(-p.gx) * 0 - alert * .15, .25 * flat - .10 * alert], uGlow: [0, 0, 0, 0], uPivot: [0, -.35, -.35], uStrand: [.40, 1], uSway: .012 };
  }
  camera(asp) { const h = 2.62, w = 2.5, f = .36, d = Math.max(h / 2, w / 2 / asp) / Math.tan(f / 2); return { eye: [0, .10, d + .4], at: [0, -.06, 0], f, asp, near: d - 2, far: d + 4, light: 2.1, lc: [0, -.2, 0], ld: 6 }; }
}

/* ====================== scene ====================== */
class Scene {
  constructor(Q) {
    this.Q = Q; budget(Q.hair); const cv = this.cv = document.createElement('canvas'); cv.width = cv.height = 64;
    const gl = this.gl = cv.getContext('webgl2', { alpha: true, antialias: Q.aa, premultipliedAlpha: true, preserveDrawingBuffer: true, failIfMajorPerformanceCaveat: true, powerPreference: Q.ultra ? 'high-performance' : Q.aa ? 'default' : 'low-power' });
    if (!gl) throw new Error('WebGL2 not available'); const info = gl.getExtension('WEBGL_debug_renderer_info');
    if (/swiftshader|llvmpipe|softpipe|basic render/i.test(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER))) throw new Error('no graphics card, 3D would crawl');
    this.models = {}; this.lost = false; cv.addEventListener('webglcontextlost', e => { e.preventDefault(); this.lost = true; });
    const s = R.shaders, tier = Q.ultra ? 'ULTRA' : Q.lite ? 'LITE' : '', fine = t => tier ? t.replace('es\n', `es\n#define ${tier}\n`) : t; this.turn = 0; this.skin = [0, 1].map(k => this.program(s.MESH_VS, fine(s.MESH_FS(k)))); this.eyes = this.program(s.MESH_VS, fine(s.MESH_FS(2))); this.strand = this.program(s.HAIR_VS, fine(s.HAIR_FS)); this.back = this.program(s.BACK_VS, s.BACK_FS);
    this.emptyVao = gl.createVertexArray(); this.shadowTex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, this.shadowTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, Q.shadow, Q.shadow, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    this.fbo = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.shadowTex, 0); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
  program(vs, fs) {
    const gl = this.gl, p = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(h)); gl.attachShader(p, h); }
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {}; for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const a = gl.getActiveUniform(p, i); u[a.name] = [gl.getUniformLocation(p, a.name), a.type]; } return { p, u };
  }
  set(prog, vals) { const gl = this.gl; for (const k in vals) { const e = prog.u[k]; if (!e) continue; const v = vals[k], l = e[0]; switch (e[1]) { case gl.FLOAT: gl.uniform1f(l, v); break; case gl.FLOAT_VEC2: gl.uniform2fv(l, v); break; case gl.FLOAT_VEC3: gl.uniform3fv(l, v); break; case gl.FLOAT_VEC4: gl.uniform4fv(l, v); break; case gl.FLOAT_MAT3: gl.uniformMatrix3fv(l, false, v); break; case gl.FLOAT_MAT4: gl.uniformMatrix4fv(l, false, v); break; default: gl.uniform1i(l, v); } } }
  buffer(target, data, usage) { const gl = this.gl, b = gl.createBuffer(); if (this.made) this.made.push(b); gl.bindBuffer(target, b); gl.bufferData(target, data, usage || gl.STATIC_DRAW); return b; }
  strandVao(S, dyn) {
    const gl = this.gl, vao = gl.createVertexArray(), v = { vao, n: S.ni, bytes: S.n * 28, scale: 32767 / S.k }; gl.bindVertexArray(vao); v.f = this.buffer(gl.ARRAY_BUFFER, S.b.subarray(0, v.bytes), dyn ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW);
    for (const [l, t, o] of [[0, gl.SHORT, 0], [1, gl.SHORT, 8], [2, gl.BYTE, 16], [4, gl.BYTE, 20], [3, gl.UNSIGNED_BYTE, 24]]) { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 4, t, true, 28, o); }
    this.buffer(gl.ELEMENT_ARRAY_BUFFER, S.idx.subarray(0, S.ni)); S.idx = null; if (!dyn) S.b = S.s = S.i8 = S.buf = null; gl.bindVertexArray(null); return v;
  }
  model(name, ids) {
    const key = name + (ids ? JSON.stringify(ids) : ''); if (this.models[key]) return this.models[key]; for (const k in this.models) this.free(k);      // one head in memory at a time
    budget(this.Q.hair); this.made = []; const gl = this.gl, m = COATS[name] ? new Cat(name) : new Human(name, ids), vao = m.vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    const at = (l, d, n, t, nm, us) => { const b = this.buffer(gl.ARRAY_BUFFER, d, us); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, t, nm, 0, 0); return b; }, D = gl.DYNAMIC_DRAW;
    m.bPos = at(0, m.pos, 3, gl.FLOAT, false, D); m.bNor = at(1, m.nor, 3, gl.FLOAT, false, D); m.bRest = at(2, m.restA, 3, gl.FLOAT, false, D); at(3, m.col, 4, gl.UNSIGNED_BYTE, true); at(4, m.part, 1, gl.FLOAT, false);
    this.buffer(gl.ELEMENT_ARRAY_BUFFER, m.tri); m.triType = m.tri.BYTES_PER_ELEMENT === 2 ? gl.UNSIGNED_SHORT : gl.UNSIGNED_INT; gl.bindVertexArray(null);
    m.hairVao = this.strandVao(m.hair); if (m.brows) m.browVao = this.strandVao(m.brows, true);
    m.made = this.made; this.made = null; return this.models[key] = m;
  }
  free(key) { const gl = this.gl, m = this.models[key]; delete this.models[key]; for (const b of m.made) gl.deleteBuffer(b); for (const v of [m.vao, m.hairVao && m.hairVao.vao, m.browVao && m.browVao.vao]) if (v) gl.deleteVertexArray(v); }
  dispose() { for (const k in this.models) this.free(k); const x = this.gl.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); this.cv.width = this.cv.height = 1; }
  finish() { this.gl.readPixels(0, 0, 1, 1, this.gl.RGBA, this.gl.UNSIGNED_BYTE, this.one = this.one || new Uint8Array(4)); }       // waits for the GPU, so the time is real
  /** A grid of glyphs in one draw: `cells` holds glyph+1 and shade for each place. */
  glyphs(atlas, key, cells, cols, rows, across, down, w, h) {
    const gl = this.gl; if (this.lost) throw new Error('WebGL context lost'); w = Math.round(w); h = Math.round(h);
    const tex = (f) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, f], [gl.TEXTURE_MAG_FILTER, f], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); return t; };
    if (!this.sheet) { this.glyph = this.program(R.shaders.BACK_VS, R.shaders.GLYPH_FS); this.sheet = tex(gl.LINEAR); this.grid = tex(gl.NEAREST); }
    if (this.cv.width !== w || this.cv.height !== h) { this.cv.width = w; this.cv.height = h; }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, w, h); gl.disable(gl.DEPTH_TEST); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.useProgram(this.glyph.p); gl.bindVertexArray(this.emptyVao); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.sheet); if (this.sheetKey !== key) { this.sheetKey = key; gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlas); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); }
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, this.grid); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG8UI, cols, rows, 0, gl.RG_INTEGER, gl.UNSIGNED_BYTE, cells);
    const u = this.glyph.u; gl.uniform1i(u.uAtlas[0], 1); gl.uniform1i(u.uCells[0], 2); gl.uniform2f(u.uGrid[0], cols, rows); gl.uniform2f(u.uSheet[0], across, down); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.bindVertexArray(null); gl.activeTexture(gl.TEXTURE0); return this.cv;
  }
  // mode: 0 real, 1 light (luminance for glyphs and holograms), 2 marble
  render(name, p, w, h, o) {
    const gl = this.gl, m = this.model(name, o.ids), mode = o.mode || 0; if (this.lost) throw new Error('WebGL context lost');
    if (this.cv.width !== w || this.cv.height !== h) { this.cv.width = w; this.cv.height = h; }
    m.update(p); const up = (b, d) => { gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferSubData(gl.ARRAY_BUFFER, 0, d); };
    if (m.kind) up(m.bRest, m.restA); else { up(m.bPos, m.pos); up(m.bNor, m.nor); up(m.bRest, m.restA); up(m.browVao.f, m.brows.b.subarray(0, m.browVao.bytes)); }
    const c = m.camera(w / h, o.close), VP = mul(persp(c.f, w / h, c.near, c.far), look(c.eye, c.at)), K = norm([-.46, .52, .72]), L = mul(ortho(c.light, .1, c.ld * 2), look(K.map((v, i) => v * c.ld + c.lc[i]), c.lc));
    const all = Object.assign(m.uniforms(p, o.t), { uVP: VP, uLight: L, uRot: rot3(p.yaw, p.pitch, p.roll), uAccent: [p.r / 255, p.g / 255, p.b / 255], uCam: c.eye, uTime: o.t, uTone: clamp(p.energy * .5 + p.tear * .8 + Math.abs(p.curve) * .45, 0, 1), uMode: mode, uShadowMap: 0, uHolo: o.holo || [0, 0, 0, 0], uView: [w, 2 * Math.tan(c.f / 2) / h] });
    const body = sh => {
      gl.bindVertexArray(m.vao); Object.assign(all, { uShadow: sh });
      for (const [q, from, count] of [[this.skin[m.kind], 0, m.skinTris], [this.eyes, m.skinTris, m.tri.length - m.skinTris]]) { gl.useProgram(q.p); this.set(q, all); gl.drawElements(gl.TRIANGLES, count, m.triType, from * m.tri.BYTES_PER_ELEMENT); }
    };
    gl.enable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo); gl.viewport(0, 0, this.Q.shadow, this.Q.shadow); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 3); if (!this.Q.lite || this.turn++ % 3 === 0) { gl.clear(gl.DEPTH_BUFFER_BIT); body(1); }
    if (this.Q.ultra && mode < .5) { gl.useProgram(this.strand.p); this.set(this.strand, all); this.set(this.strand, { uScale: m.hairVao.scale, uThin: 0 }); gl.bindVertexArray(m.hairVao.vao); gl.drawElements(gl.TRIANGLES, m.hairVao.n, gl.UNSIGNED_INT, 0); }       // hair casts its own shadow
    all.uShadow = 0; gl.disable(gl.POLYGON_OFFSET_FILL);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.bindTexture(gl.TEXTURE_2D, this.shadowTex); gl.viewport(0, 0, w, h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    if (!o.bare) { gl.useProgram(this.back.p); this.set(this.back, all); gl.bindVertexArray(this.emptyVao); gl.depthMask(false); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.depthMask(true); }
    body(0); gl.useProgram(this.strand.p); this.set(this.strand, all);
    if (mode < .5) { this.set(this.strand, { uScale: m.hairVao.scale, uThin: m.kind ? .40 : .30 }); gl.bindVertexArray(m.hairVao.vao); gl.drawElements(gl.TRIANGLES, m.hairVao.n, gl.UNSIGNED_INT, 0); }
    if (m.browVao) { this.set(this.strand, { uScale: m.browVao.scale, uThin: .17 }); gl.bindVertexArray(m.browVao.vao); gl.drawElements(gl.TRIANGLES, m.browVao.n, gl.UNSIGNED_INT, 0); }
    gl.bindVertexArray(null); return this.cv;
  }
  luminance(name, p, w, h, o) { this.render(name, p, w, h, Object.assign({ mode: 1, bare: true }, o)); const gl = this.gl, b = this.px && this.px.length === w * h * 4 ? this.px : this.px = new Uint8Array(w * h * 4), l = this.lum && this.lum.length === w * h ? this.lum : this.lum = new Float32Array(w * h); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, b); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const k = ((h - 1 - y) * w + x) * 4; l[y * w + x] = b[k + 3] ? Math.min(1.2, b[k] / 255 * 1.35) + .004 : 0; } return l; }
}
let scene = null, failed = false, wanted = { hair: 1, shadow: 1024, aa: true };
window.VoltoScene = () => { if (!scene && !failed) try { scene = new Scene(wanted); } catch (e) {
  if (wanted.ultra) { console.warn('Volto: ultra is not available here, using high. ' + e.message); wanted = { ...wanted, ultra: false, shadow: 1024, hair: 1 }; return window.VoltoScene(); }
  failed = true; console.warn('Volto: realistic styles unavailable. ' + e.message); } return scene; };
// Another quality needs another context: the old one is given back first.
window.VoltoScene.off = () => { if (scene) scene.dispose(); scene = null; failed = true; };
window.VoltoScene.use = Q => { if (Q === wanted) return; wanted = Q; if (scene) scene.dispose(); scene = null; failed = false; };
// A lost GPU context is rebuilt twice, then the page settles for the 2D styles.
let resets = 0; window.VoltoScene.reset = e => { console.warn('Volto: WebGL restarted. ' + e.message); scene = null; if (++resets > 2) failed = true; };
})();
