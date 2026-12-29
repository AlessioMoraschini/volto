/* Volto - procedural face engine. No dependencies.
   One parametric head (height field) + several renderers driven by the same expression parameters. */
(function () {
'use strict';

const NEUTRAL = { bi: 0, bo: 0, asym: 0, open: 1, squint: 0, gx: 0, gy: 0, curve: 0.12, skew: 0, mopen: 0,
  mw: 1, yaw: 0, pitch: 0, roll: 0, energy: 0.35, glitch: 0, sneer: 0, dilate: 0, scan: 0, flash: 0, tear: 0, r: 90, g: 255, b: 150 };

// bi/bo: inner/outer brow, asym: one raised brow, gx/gy: gaze, curve: smile, mw: mouth width
const EXPRESSIONS = {
  idle:      {},
  sleep:     { open: 0.04, curve: 0.18, pitch: 0.16, energy: 0.12, bi: 0.05 },
  listening: { bi: 0.45, bo: 0.4, open: 1.15, curve: 0.04, roll: 0.05, energy: 0.5, r: 110, g: 235, b: 255 },
  thinking:  { asym: 0.45, gx: 0.75, gy: -0.8, curve: -0.08, skew: 0.35, mw: 0.78, yaw: 0.3, pitch: -0.1, energy: 0.9, r: 150, g: 200, b: 255 },
  happy:     { bi: 0.3, bo: 0.5, open: 0.68, squint: 0.95, curve: 1.15, mw: 1.22, mopen: 0.3, pitch: -0.07, roll: 0.05, energy: 0.7, r: 190, g: 255, b: 110 },
  doubt:     { asym: 1.1, bi: -0.2, open: 0.85, squint: 0.2, gx: -0.45, curve: -0.35, skew: 0.9, mw: 0.85, roll: -0.15, yaw: -0.16, energy: 0.5, r: 255, g: 215, b: 100 },
  asking:    { bi: 0.85, bo: 0.6, open: 1.35, curve: 0.1, mopen: 0.22, mw: 0.72, pitch: -0.05, energy: 0.6, r: 255, g: 180, b: 80 },
  error:     { bi: 1.2, bo: -0.6, open: 1.12, gy: 0.2, curve: -1.05, mw: 0.98, mopen: 0.16, pitch: 0.09, roll: -0.05, energy: 1, glitch: 0.8, r: 255, g: 85, b: 85 },
  speaking:   { bi: 0.06, bo: 0.05, curve: 0, energy: 0.5, r: 110, g: 255, b: 170 },
  curious:    { bi: 0.45, bo: 0.5, asym: 0.75, open: 1.22, curve: 0.32, skew: 0.3, roll: 0.19, pitch: 0.05, dilate: 0.2, energy: 0.7, r: 90, g: 225, b: 255 },
  determined: { bi: -0.6, bo: 0.15, open: 0.85, squint: 0.35, curve: 0.12, mw: 0.9, pitch: 0.05, energy: 0.8, r: 50, g: 255, b: 170 },
  concerned:  { bi: 0.95, bo: -0.3, open: 1.12, curve: -0.55, mw: 0.88, roll: 0.07, pitch: 0.04, energy: 0.6, r: 255, g: 165, b: 70 },
  sorry:      { bi: 1.2, bo: -0.6, open: 0.74, gy: 0.4, curve: -0.7, mw: 0.92, pitch: 0.19, roll: 0.12, energy: 0.2, r: 120, g: 150, b: 255 },
  eureka:     { bi: 0.75, bo: 0.95, open: 1.3, squint: 0.15, curve: 1.05, mopen: 0.42, mw: 1.14, pitch: -0.13, dilate: 0.35, energy: 1, r: 255, g: 235, b: 110 },
  alert:      { bi: -0.5, bo: 0.45, open: 1.3, curve: -0.14, mw: 0.84, pitch: 0.09, dilate: -0.25, energy: 0.95, r: 255, g: 175, b: 50 },
  alarmed:    { bi: 1.1, bo: 0.55, open: 1.48, curve: -0.6, mopen: 0.42, pitch: -0.07, dilate: 0.3, energy: 1, glitch: 0.3, r: 255, g: 95, b: 60 },
  sad:        { bi: 1.4, bo: -0.8, open: 0.56, gx: -0.12, gy: 0.6, curve: -1.1, mw: 0.94, pitch: 0.24, roll: 0.15, tear: 1, energy: 0.08, r: 95, g: 130, b: 235 },
  amused:     { bi: 0.35, bo: 0.75, asym: 0.25, open: 0.5, squint: 1.1, curve: 1.25, skew: 0.35, mw: 1.26, mopen: 0.55, pitch: -0.1, roll: -0.12, energy: 1, r: 255, g: 205, b: 90 },
  tender:     { bi: 0.55, bo: 0.1, open: 0.7, squint: 0.6, curve: 0.72, mw: 1.06, pitch: 0.05, roll: 0.16, dilate: 0.25, energy: 0.3, r: 255, g: 165, b: 175 },
  surprised:  { bi: 1.05, bo: 1.1, open: 1.45, curve: 0.08, mopen: 0.5, mw: 0.8, pitch: -0.1, dilate: 0.25, energy: 0.95, r: 140, g: 235, b: 255 },
  frustrated: { bi: -1, bo: -0.1, open: 0.8, squint: 0.6, curve: -0.65, mw: 0.88, sneer: 0.45, pitch: 0.1, energy: 1, glitch: 0.55, r: 255, g: 70, b: 60 },
  reading:    { bi: 0.05, open: 0.86, gy: 0.38, curve: 0.02, mw: 0.95, pitch: 0.09, scan: 1, energy: 0.6, r: 80, g: 235, b: 220 },
  writing:    { bi: -0.45, open: 0.74, squint: 0.3, gy: 0.55, curve: 0.08, mw: 0.86, pitch: 0.13, scan: 0.45, energy: 0.8, r: 70, g: 255, b: 150 },
  searching:  { bi: 0.3, bo: 0.25, asym: 0.3, open: 1.1, gy: -0.1, curve: 0.08, scan: 1.6, energy: 0.75, r: 90, g: 200, b: 255 },
  delegating: { asym: 0.3, gx: 0.6, curve: 0.2, yaw: 0.2, r: 150, g: 220, b: 255 },
  waiting:    { bi: 0.1, open: 0.8, gx: 0.35, gy: -0.15, curve: -0.03, skew: 0.4, mw: 0.85, roll: 0.09, energy: 0.35, r: 120, g: 220, b: 180 },
};
// Portrait packs only need the nine basic pictures: the finer moods borrow the closest one.
const BASIC = { speaking: 'idle', curious: 'listening', determined: 'thinking', concerned: 'asking', sorry: 'error', eureka: 'happy', alert: 'asking', alarmed: 'error', sad: 'error', amused: 'happy', tender: 'happy', surprised: 'asking',
  frustrated: 'error', reading: 'thinking', writing: 'thinking', searching: 'listening', delegating: 'listening', waiting: 'idle' };
const bump = u => Math.sin(Math.PI * u), GESTURES = {     // short additive movements, u goes from 0 to 1
  nod: [.75, (q, u, k) => { q.pitch += .15 * k * Math.sin(u * Math.PI * 2) * (1 - u * .4); }], shake: [.95, (q, u, k) => { q.yaw += .17 * k * Math.sin(u * Math.PI * 4) * (1 - u); }],
  tilt: [1.6, (q, u, k) => { q.roll += .11 * k * bump(u); q.asym += .3 * k * bump(u); }], brows: [.7, (q, u, k) => { q.bi += .7 * k * bump(u); q.bo += .7 * k * bump(u); q.open += .15 * k * bump(u); }],
  sigh: [2.2, (q, u, k) => { q.pitch += (u < .35 ? -.09 * bump(u / .35) : .15 * bump((u - .35) / .65)) * k; q.mopen += .2 * k * bump(clamp((u - .3) / .5, 0, 1)); q.open -= .3 * k * bump(u); q.bi += .25 * k * bump(u); }],
  laugh: [1.7, (q, u, k) => { const a = Math.abs(Math.sin(u * Math.PI * 7)) * (1 - u) * k; q.mopen += .34 * a; q.pitch += -.12 * k * bump(u) + .06 * a; q.squint += .35 * k * bump(u); q.open -= .25 * k * bump(u); q.roll += .05 * k * Math.sin(u * 18) * (1 - u); }],
  bounce: [1.1, (q, u, k) => { q.pitch += .09 * k * Math.sin(u * Math.PI * 6) * (1 - u); q.squint += .3 * k * bump(u); q.curve += .2 * k * bump(u); }],
  slowblink: [1.8, (q, u, k) => { q.open *= 1 - .95 * Math.min(1, k) * Math.pow(bump(u), .6); q.roll += .06 * k * bump(u); q.curve += .15 * k * bump(u); }],
  bow: [1.6, (q, u, k) => { q.pitch += .16 * k * bump(u); q.gy += .4 * k * bump(u); }],
  // the idea lands: a held breath with wide eyes, then the smile bursts out
  eureka: [2.2, (q, u, k) => { const a = u < .22 ? 1 : Math.max(0, 1 - (u - .22) * 9), b = u < .22 ? 0 : Math.exp(-(u - .22) * 4); q.curve -= .95 * a * k; q.mopen += (.22 * a + .25 * b) * k; q.mw -= .3 * a * k; q.open += .2 * a * k; q.pitch += (-.05 * a - .10 * b * Math.cos((u - .22) * 22)) * k; q.flash += b * k; }],
  lean: [1.8, (q, u, k) => { q.pitch += .07 * k * bump(u); q.gx += .5 * k * Math.sin(u * 12.6) * (1 - u); q.open += .1 * k * bump(u); }],
  flinch: [.6, (q, u, k) => { const a = Math.exp(-u * 4) * k; q.pitch -= .13 * a; q.open -= .5 * a * (u < .3 ? 1 : 0); q.yaw += .08 * a; }]
};

const SHAPES = {
  neutral: { jaw: 0.27, ridge: 1, lips: 1, nose: 1, cheek: 1, width: 0.8, eye: 1.22 },
  man:     { jaw: 0.1, ridge: 2, lips: 0.75, nose: 1.2, cheek: 0.7, width: 0.84, eye: 1.1 },
  woman:   { jaw: 0.4, ridge: 0.1, lips: 1.6, nose: 0.72, cheek: 1.4, width: 0.76, eye: 1.42 }
};

const W = 190, H = 250, S = 96, GW = 200, GH = 260;   // raster size, model scale, model grid
const EX = 0.32, EY = -0.12, MY = 0.57;               // eye and mouth centres
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const smooth = (a, b, v) => { v = clamp((v - a) / (b - a), 0, 1); return v * v * (3 - 2 * v); };
const gauss = (x, y, cx, cy, sx, sy) => Math.exp(-((x - cx) ** 2) / (2 * sx * sx) - ((y - cy) ** 2) / (2 * sy * sy));

class Head {
  constructor(shape) {
    this.base = new Float32Array(GW * GH); this.z = new Float32Array(GW * GH);
    this.mask = new Float32Array(GW * GH); this.tint = new Float32Array(GW * GH);
    this.px = new Float32Array(GW * GH); this.py = new Float32Array(GW * GH); this.pz = new Float32Array(GW * GH);
    this.lum = new Float32Array(W * H); this.depth = new Float32Array(W * H);
    this.setShape(shape);
  }
  setShape(name) {
    const s = this.shape = SHAPES[name] || SHAPES.neutral;
    for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) {
      const x = this.gx(i), y = this.gy(j), ax = Math.abs(x), k = j * GW + i;
      const v = 1 - (y / (y < 0 ? 1.1 : 1.3)) ** 2;
      const w = v <= 0 ? 0 : s.width * Math.pow(v, 0.42) * (1 - s.jaw * smooth(0.15, 1.15, y)) * (1 - 0.05 * gauss(0, y, 0, -0.25, 1, 0.12));
      const e = w > 0 ? 1 - Math.pow(ax / w, 2.5) : -1;
      this.mask[k] = e > 0 ? 1 : 0;
      if (e <= 0) { this.base[k] = 0; continue; }
      let z = 0.78 * Math.pow(e, 0.55) * Math.pow(v, 0.3);
      z -= 0.17 * gauss(ax, y, EX - 0.02, EY, 0.15, 0.1);
      z += 0.055 * s.ridge * gauss(ax, y, 0.3, -0.33, 0.2, 0.055);
      z += 0.085 * gauss(ax, y, EX, EY + 0.01, 0.105, 0.07);
      z += 0.06 * s.cheek * gauss(ax, y, 0.47, 0.16, 0.15, 0.12);
      z -= 0.05 * gauss(ax, y, 0.46, 0.55, 0.13, 0.17);
      const nt = smooth(-0.32, 0.2, y) * (1 - smooth(0.25, 0.34, y));
      z += (0.07 + 0.2 * nt) * (y > -0.35 && y < 0.36 ? 1 : 0) * smooth(-0.35, -0.2, y) * (1 - smooth(0.27, 0.35, y)) * Math.exp(-(x * x) / (2 * (0.05 * s.nose + 0.03 * nt) ** 2));
      z += 0.07 * gauss(x, y, 0, 0.2, 0.075 * s.nose, 0.06);
      z += 0.075 * gauss(ax, y, 0.115 * s.nose, 0.245, 0.042, 0.04);
      z -= 0.022 * gauss(x, y, 0, 0.42, 0.025, 0.05);
      z += 0.055 * gauss(x, y, 0, MY, 0.27, 0.15);
      z -= 0.045 * gauss(x, y, 0, 0.77, 0.15, 0.035);
      z += 0.09 * gauss(x, y, 0, 0.97, 0.15, 0.09);
      this.base[k] = z;
    }
  }
  gx(i) { return (i / (GW - 1) - 0.5) * 1.8; }
  gy(j) { return (j / (GH - 1) - 0.5) * 2.64; }

  mouthY(x, p) { const u = x / (0.29 * p.mw); return MY + 0.035 * p.curve - 0.085 * p.curve * u * u - 0.045 * p.skew * u; }
  browY(ax, side, p) {
    const u = clamp((ax - 0.12) / 0.42, 0, 1), raise = side > 0 ? Math.max(0, p.asym) : -0.35 * p.asym;
    return -0.335 - 0.045 * Math.sin(u * 2.4) + 0.03 * u - 0.1 * (p.bi * (1 - u) + p.bo * u) - 0.1 * raise * (0.5 + 0.5 * Math.sin(u * 3));
  }

  // Sculpts the expression: moves brows, lids and lips, and paints their tint.
  sculpt(p) {
    const s = this.shape, a = 0.155 * s.eye, { base, z, mask, tint } = this;
    const up = 0.078 * s.eye * p.open, lo = 0.044 * s.eye * (1 - 0.95 * p.squint) * Math.min(1, p.open * 2);
    const irisX = p.gx * 0.062, irisY = p.gy * 0.034, hw = 0.29 * p.mw, gap = 0.18 * p.mopen;
    for (let j = 0; j < GH; j++) {
      const y = this.gy(j);
      for (let i = 0; i < GW; i++) {
        const k = j * GW + i; if (!mask[k]) continue;
        const x = this.gx(i), ax = Math.abs(x), side = x < 0 ? -1 : 1;
        let h = base[k], t = 0;                       // t: <0 dark paint, >0 bright paint, 2+: eye white, iris
        if (y > -0.62 && y < -0.16 && ax > 0.07 && ax < 0.6) {
          const by = this.browY(ax, side, p), u = clamp((ax - 0.12) / 0.42, 0, 1), th = 0.03 * (1 - 0.55 * u) * (0.75 + 0.25 * s.ridge);
          const b = Math.exp(-(((y - by) / th) ** 2)) * smooth(0.08, 0.14, ax) * (1 - smooth(0.5, 0.58, ax));
          h += 0.035 * b; t = -b;
        }
        if (y > -0.3 && y < 0.05 && ax > 0.1 && ax < 0.55) {
          const dx = ax - EX, q = 1 - (dx / a) ** 2;
          if (q > 0) {
            const top = EY - up * Math.pow(q, 0.7), bot = EY + lo * Math.pow(q, 0.8);
            if (y > top && y < bot) {
              const d = Math.hypot(x - side * EX - irisX, (y - EY - irisY)) / (0.064 * s.eye);
              t = d < 0.42 ? 3 : d < 1 ? 4 - 0.4 * d : 2;
              if (y < top + 0.012) t = -1;
            } else if (y >= top - 0.018 && y <= top) t = -0.9;
            else if (y >= bot && y < bot + 0.009) t = Math.min(t, -0.45);
          }
        }
        if (y > 0.38 && y < 0.82 && ax < hw + 0.05) {
          const my = this.mouthY(x, p), u = clamp(ax / hw, 0, 1), body = Math.sqrt(1 - u * u);
          const g = gap * body, ty = my - g * 0.4, by = my + g * 0.6;
          const ul = 0.045 * s.lips * body * (1 - 0.25 * gauss(x, 0, 0, 0, 0.03, 1)), ll = 0.085 * s.lips * body;
          if (y > ty && y < by) t = -1.3;
          else if (y <= ty && y > ty - ul) { h += 0.026 * Math.sin((ty - y) / ul * Math.PI); t = -0.28; }
          else if (y >= by && y < by + ll) { h += 0.026 * Math.sin((y - by) / ll * Math.PI); t = -0.3; }
          if (ax < hw) { const c = Math.exp(-(((y - my) / 0.011) ** 2)); if (c > 0.2 && gap * body < 0.012) t = -c * 1.1; }
        }
        if (p.curve > 0.2) h += 0.05 * p.curve * gauss(ax, y, 0.42, 0.22, 0.12, 0.08) - 0.03 * p.curve * gauss(ax, y, 0.34 + (y - 0.4) * 0.3, 0.42, 0.025, 0.12);
        if (p.bi < -0.2) h += 0.035 * p.bi * gauss(ax, y, 0.045, -0.33, 0.012, 0.07);
        z[k] = h; tint[k] = t;
      }
    }
  }
  rotation(p) {
    const cy = Math.cos(p.yaw), sy = Math.sin(p.yaw), cp = Math.cos(p.pitch), sp = Math.sin(p.pitch), cr = Math.cos(p.roll), sr = Math.sin(p.roll);
    return (x, y, z) => {
      const x1 = x * cy + z * sy, z1 = -x * sy + z * cy, y1 = y * cp + z1 * sp, z2 = -y * sp + z1 * cp;
      return [x1 * cr - y1 * sr, x1 * sr + y1 * cr, z2];
    };
  }
  project(p) {
    const rot = this.rotation(p);
    for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) {
      const k = j * GW + i; if (!this.mask[k]) continue;
      const q = rot(this.gx(i), this.gy(j) - 0.1, this.z[k] - 0.3);
      this.px[k] = W / 2 + q[0] * S; this.py[k] = H / 2 + q[1] * S; this.pz[k] = q[2];
    }
  }
  // Software raster: lit luminance per pixel. paint: how tints translate to light for this renderer.
  render(p, paint) {
    this.sculpt(p); this.project(p);
    const { z, mask, tint, px, py, pz, lum, depth } = this, rot = this.rotation(p);
    lum.fill(0); depth.fill(-9);
    const L = [-0.38, -0.5, 0.78], ex = 2 * 1.8 / (GW - 1), ey = 2 * 2.64 / (GH - 1);
    for (let j = 1; j < GH - 1; j++) for (let i = 1; i < GW - 1; i++) {
      const k = j * GW + i;
      if (!mask[k] || !mask[k + 1] || !mask[k + GW] || !mask[k - 1] || !mask[k - GW]) continue;
      let nx = -(z[k + 1] - z[k - 1]) / ex, ny = -(z[k + GW] - z[k - GW]) / ey, n = 1 / Math.sqrt(nx * nx + ny * ny + 1);
      const r = rot(nx * n, ny * n, n);
      const dif = Math.max(0, r[0] * L[0] + r[1] * L[1] + r[2] * L[2]);
      const back = Math.max(0, r[0] * 0.85 + r[1] * 0.1 - 0.15), spec = Math.pow(Math.max(0, r[0] * -0.27 + r[1] * -0.3 + r[2] * 0.91), 24);
      let l = 0.07 + 0.72 * dif * dif + 0.2 * dif + 0.3 * back + 0.16 * spec;
      l = paint(l, tint[k]);
      const x0 = Math.floor(Math.min(px[k], px[k + 1], px[k + GW])), x1 = Math.ceil(Math.max(px[k], px[k + 1], px[k + GW]));
      const y0 = Math.floor(Math.min(py[k], py[k + 1], py[k + GW])), y1 = Math.ceil(Math.max(py[k], py[k + 1], py[k + GW]));
      for (let yy = Math.max(0, y0); yy < y1 && yy < H; yy++) for (let xx = Math.max(0, x0); xx < x1 && xx < W; xx++) {
        const o = yy * W + xx; if (pz[k] >= depth[o]) { depth[o] = pz[k]; lum[o] = l; }
      }
    }
    return lum;
  }
}

const paintLight = (l, t) =>           // light-emitting styles: features glow
  t >= 3.5 ? 1.25 : t >= 3 ? 0.05 : t >= 2 ? 0.5 : t < -1.2 ? 0.02 : t < 0 ? l * (1 + t * 0.3) + 1.05 * Math.max(0, -t - 0.12) : l;
const paintStone = (l, t) =>           // carved styles: features are shadow
  t >= 3.5 ? l * 0.55 : t >= 3 ? 0.06 : t >= 2 ? l * 0.6 + 0.4 : t < 0 ? l * Math.max(0.08, 1 + t * 0.8) : l;

/* ---------- renderers ---------- */
const GLYPHS = 'ｱｲｳｴｵｶｷｸｹｺｻｼｽｾｿﾀﾁﾂﾃﾄﾅﾆﾇﾈﾊﾋﾌﾍﾎﾏﾐﾑﾒﾓﾔﾕﾗﾘﾜ0123456789:=*+<>'.split('');
const SHADES = 14;
const rgb = (p, k, a) => `rgba(${Math.round(clamp(p.r * k, 0, 255))},${Math.round(clamp(p.g * k, 0, 255))},${Math.round(clamp(p.b * k, 0, 255))},${a === undefined ? 1 : a})`;

// How much of a feeling reaches the face: [work faces, feelings, gestures, feeling left under the activity]
const EMOTION = { sober: [.6, .45, .3, .25], natural: [.9, .85, .8, .7], expressive: [1, 1.2, 1.15, 1.05], theatrical: [1.1, 1.6, 1.6, 1.4] };
const WORK = ['idle', 'sleep', 'listening', 'thinking', 'speaking', 'asking', 'determined', 'reading', 'writing', 'searching', 'delegating', 'waiting'];
const UNDER = { bi: 1, bo: 1, curve: 1, squint: .8, sneer: 1, asym: .45, skew: .6, roll: .7, pitch: .45, open: .5, mopen: .35, tear: 1, dilate: 1, energy: .5 };
const LIMIT = { bi: [-1.4, 1.6], bo: [-1.2, 1.4], curve: [-1.4, 1.4], squint: [0, 1.25], mopen: [0, .95], open: [.02, 1.5], mw: [.66, 1.36], pitch: [-.3, .32], roll: [-.32, .32], yaw: [-.4, .4], glitch: [0, 1], tear: [0, 1], sneer: [0, 1], asym: [-1.4, 1.4], skew: [-1.2, 1.2] };
const AGAIN = { sad: 'sigh', sorry: 'sigh', happy: 'bounce', doubt: 'tilt', error: 'shake', tender: 'slowblink', concerned: 'brows' };       // a feeling that lasts keeps moving
// A face does not change all at once: eyes first, then brows, mouth and head. [delay in seconds, stiffness, damping]
const PACE = {};
for (const [keys, pace] of [['gx gy', [0, 150, 19]], ['open squint dilate', [.03, 140, 18]], ['bi bo asym sneer tear', [.08, 105, 16]], ['curve skew mopen mw', [.16, 75, 14]], ['yaw pitch roll', [.2, 48, 11]]]) for (const k of keys.split(' ')) PACE[k] = pace;
// Shocks are quick, sorrow and tenderness come slowly
const TEMPO = { surprised: 1.6, alarmed: 1.6, alert: 1.4, eureka: 1.4, error: 1.3, amused: 1.15, sad: .6, sorry: .65, tender: .7, sleep: .5, concerned: .8 };
// Seconds between blinks: [least, most]
const BLINKS = { surprised: [4, 7], alarmed: [4, 7], alert: [4, 8], reading: [3, 7], sad: [3.5, 7], concerned: [1.2, 3.2], error: [1.2, 3], frustrated: [2.5, 6] };
// Strands are what costs: hair scales their number (fewer ones are wider), px the resolution, fps the frames per second
const QUALITY = {
  minimum: { hair: .18, px: .55, dpr: 1, fps: 20, shadow: 512, aa: false, lite: true, cell: 1.5 },
  medium: { hair: .5, px: .8, dpr: 1.5, fps: 30, shadow: 1024, aa: true, cell: 1.15 },
  high: { hair: 1, px: 1, dpr: 2, fps: 30, shadow: 1024, aa: true, cell: 1 },
  ultra: { hair: 1.15, px: 1.4, dpr: 2, fps: 60, shadow: 2048, aa: true, cell: 1, ultra: true }
}, STEPS = Object.keys(QUALITY);

// [opening, width]: lips meet on m b p, bite on f v, round on o u, spread on e i
const VISEME = { a: [.72, .06], e: [.48, .2], i: [.26, .3], o: [.55, -.3], u: [.28, -.42], y: [.24, .2], m: [-.12, 0], b: [-.12, 0], p: [-.12, 0], f: [.05, .05], v: [.06, .05], w: [.16, -.38], q: [.18, -.34], r: [.24, -.05], l: [.3, .04], n: [.2, .06], d: [.2, .05], t: [.18, .06], s: [.11, .14], z: [.12, .12], c: [.2, -.04], g: [.24, 0], j: [.18, -.16], k: [.24, .02], x: [.16, .1] };

const REST = [0, 0];

class Face {
  constructor(canvas) {
    this.cv = canvas; this.c = canvas.getContext('2d'); this.head = new Head('neutral');
    this.p = { ...NEUTRAL }; this.v = {}; for (const k in NEUTRAL) this.v[k] = 0; this.k = 1; this.moves = []; this.shape = 'neutral'; this.expr = 'idle'; this.style = 'matrix'; this.talk = 0; this.t = 0; this.age = 9; this.goal = {}; this.look = [0, 0]; this.lookTo = [0, 0]; this.lookEnd = this.nextLook = 0; this.blink = 0; this.nextBlink = 2;
    this.sac = [0, 0]; this.nextSac = 1; this.columns = []; this.images = {}; this.fade = 1; this.scale = 1; this.emotion = 'expressive'; this.under = null; this.nextAgain = 6; this.setQuality('auto');
    this.small = document.createElement('canvas'); this.small.width = W; this.small.height = H; this.sc = this.small.getContext('2d');
    this.img = this.sc.createImageData(W, H); this.atlas = null;
  }
  /* ---------- quality ---------- */
  setQuality(name) { if (name === this.wanted) return; this.wanted = name; this.ceiling = 2; this.use(name === 'auto' ? 'medium' : name); }
  use(level) { this.level = level; this.Q = QUALITY[level]; this.scale = 1; this.slow = this.fast = this.awful = 0; this.frames = 0; if (window.VoltoScene) window.VoltoScene.use(this.Q); }
  /** Seconds until the next frame is due: a still face needs fewer. */
  wait() { const still = this.expr === 'idle' && !this.moves.length && !this.talk && this.fade >= 1 && !this.under; return (still || this.expr === 'sleep' ? 1 / Math.min(15, this.Q.fps) : 1 / this.Q.fps) - .004; }
  /** Told the real cost of a frame now and then. Auto moves between levels; a chosen level only gives up some resolution. */
  cost(ms) {
    const room = 1000 / this.Q.fps; if (ms > room * .75) { this.slow++; this.fast = 0; } else { this.slow = Math.max(0, this.slow - 1); if (ms < room * .3) this.fast++; else this.fast = 0; }
    this.awful = ms > 220 ? this.awful + 1 : 0; if (this.awful > 2) return window.VoltoScene.off();        // hopeless in 3D: draw in 2D
    const at = STEPS.indexOf(this.level);
    if (this.slow > 3) { if (this.wanted === 'auto' && at > 0) { this.ceiling = at - 1; this.use(STEPS[at - 1]); } else if (this.scale > .55) { this.scale -= .15; this.slow = 0; } }
    else if (this.fast > 5 && this.wanted === 'auto' && at < this.ceiling && !this.talk && !this.moves.length) this.use(STEPS[at + 1]);
  }
  set(expr, k, under) { this.under = under || null; this.k = k === undefined ? 1 : k; if (EXPRESSIONS[expr] && expr !== this.expr) { this.prevExpr = this.expr; this.expr = expr; this.fade = 0; this.age = 0; if (!WORK.includes(expr) && this.blink < .1 && !(TEMPO[expr] > 1.3)) this.blink = 1; } }
  setStyle(style, shape) { if (Face.STYLES.includes(style)) this.style = style; this.shape = SHAPES[shape] ? shape : 'neutral'; this.head.setShape(shape); }
  gesture(name, k) { if (GESTURES[name] && this.moves.length < 3) this.moves.push({ g: GESTURES[name], t: 0, k: (k || 1) * EMOTION[this.emotion][2] }); }
  hush() { this.talk = 0; this.lips = null; }
  /** Loudness of the real voice, 0 to 1. From the first one on, the mouth follows the sound and the text only gives its shapes. */
  sound(v) { const m = this.meter || (this.meter = { v: 0, env: 0, slow: 0, push: 0, top: .25, quiet: 9, on: false, spoke: false, at: 0 }); if (!m.at) this.hush(); m.v = v; m.at = this.t + .001; }
  /** The words being said aloud. */
  script(text) { if (!this.meter) return; const m = this.meter, old = m.quiet < .6 && this.lips; m.spoke = m.on; this.speak(text.length / 15, text); this.talk = 0; if (old && this.lips) { const by = old.keys[old.keys.length - 1][0] + 4; this.lips = { ...old, keys: old.keys.concat(this.lips.keys.map(k => [k[0] + by, k[1]])) }; } }
  listen(dt) {
    const m = this.meter, v = this.t - m.at > .6 ? 0 : m.v; m.top = Math.max(.12, v, m.top * Math.exp(-dt / 6)); const e = Math.pow(clamp(v / m.top, 0, 1), .8);
    m.env += (e - m.env) * Math.min(1, dt * (e > m.env ? 45 : 28));
    if (v > Math.max(.015, m.top * .07)) { m.quiet = 0; m.on = m.spoke = true; } else m.quiet += dt;
    if (m.on && m.quiet > .45) m.on = false;
    const l = this.lips; if (l && m.quiet > .2 && !m.rest) { m.rest = true; const stop = l.keys.findIndex((k, i) => i >= l.i - 14 && k[1] === REST); if (stop >= 0 && stop < l.i + 26) { l.i = stop; l.at = l.keys[stop][0]; } }   // a pause in the voice is the punctuation of the text
    if (m.quiet === 0) m.rest = false; if (m.quiet > 2.5 && m.spoke) this.lips = null;
    this.talk = m.quiet < .25 ? .25 : 0;
  }
  /** Speaks a sentence: the letters become mouth shapes, spread over the given time with pauses at the punctuation. */
  speak(seconds, text) {
    this.talk = Math.min(60, Math.max(text ? 0 : this.talk, seconds)); this.lips = null; if (!text) return;
    const keys = []; let at = 0;
    for (const c of text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ch(?=[ei])/g, 'k').replace(/gl(?=i)/g, 'l').replace(/gn/g, 'n').replace(/h/g, '').replace(/([a-z])\1/g, '$1')) {
      const shape = VISEME[c], len = /[aeiouy]/.test(c) ? 1.35 : /[.!?;:\n]/.test(c) ? 4.5 : c === ',' ? 2.6 : c === ' ' ? .35 : /\d/.test(c) ? 4 : .75;
      if (c !== ' ') keys.push([at + len / 2, shape || (/\d/.test(c) ? [.4, 0] : REST)]); at += len;
    }
    if (keys.length) this.lips = { keys, rate: at / seconds, at: 0, i: 0 };
  }
  /** Mouth opening and width at this moment of the sentence. */
  viseme(dt) {
    const l = this.lips; l.at += dt * l.rate; while (l.i < l.keys.length - 1 && l.keys[l.i + 1][0] < l.at) l.i++;
    const a = l.keys[l.i], b = l.keys[Math.min(l.i + 1, l.keys.length - 1)], u = smooth(0, 1, (l.at - a[0]) / Math.max(.01, b[0] - a[0])); return [0, 1].map(n => a[1][n] + (b[1][n] - a[1][n]) * u);
  }

  step(dt) {
    const t = this.t += dt, p = this.p, v = this.v, e0 = EXPRESSIONS[this.expr], [work, feel, , left] = EMOTION[this.emotion], gain = this.k * (WORK.includes(this.expr) ? work : feel), u = this.under, e1 = u && EXPRESSIONS[u.expr], uk = u ? u.k * left : 0, tempo = TEMPO[this.expr] || 1; this.age += dt;
    for (const k in p) {                              // springs: a slight overshoot makes changes feel alive
      const n = NEUTRAL[k], color = k.length === 1 && k !== 'k'; let goal = e0[k] === undefined ? n : color ? e0[k] : n + (e0[k] - n) * gain;
      if (e1 && e1[k] !== undefined) goal += color ? (e1[k] - goal) * Math.min(.7, uk) : (e1[k] - n) * uk * (UNDER[k] || 0);
      const m = LIMIT[k]; if (m) goal = clamp(goal, m[0], m[1]);
      const [wait, k1, d1] = PACE[k] || [0, 110, 15]; if (!color) { if (this.age * tempo < wait && k in this.goal) goal = this.goal[k]; else this.goal[k] = goal; }
      const K = color ? 14 : k1 * tempo * tempo, D = color ? 8 : d1 * tempo; v[k] += ((goal - p[k]) * K - v[k] * D) * dt; p[k] += v[k] * dt;
    }
    this.fade = Math.min(1, this.fade + dt * 2.5); this.talk = Math.max(0, this.talk - dt); if (this.meter) this.listen(dt);
    if (t > this.nextBlink) { const [a, b] = BLINKS[this.expr] || [1.8, 5.8]; this.blink = 1; this.nextBlink = t + (Math.random() < .12 ? .28 : a + Math.random() * (b - a)); }
    this.blink = Math.max(0, this.blink - dt * 6);
    if (t > this.nextSac) { this.sac = [(Math.random() - 0.5) * 0.16, (Math.random() - 0.5) * 0.10]     /* small: alive, not a reaction */; this.nextSac = t + 0.6 + Math.random() * 2.2; }
    const q = { ...p }, e = p.energy;                 // live pose = expression + breathing, blinking, talking
    q.yaw += 0.09 * Math.sin(t * 0.5) + 0.03 * e * Math.sin(t * 1.7); q.pitch += 0.035 * Math.sin(t * 0.73); q.roll += 0.02 * Math.sin(t * 0.41);
    q.open *= 1 - Math.sin(this.blink * Math.PI) * 0.96; q.gx += this.sac[0]; q.gy += this.sac[1];
    if (p.scan > .05) { const u = (t * .55) % 1; q.gx += p.scan * (u < .82 ? -.55 + 1.1 * Math.floor(u / .82 * 5) / 4 : .55 - 1.1 * (u - .82) / .18); q.yaw += p.scan * .05 * Math.sin(t * .55 * 6.28); }
    // Thinking eyes wander from one side to the other; a speaker looks away for a moment in a pause
    const pause = this.meter && this.meter.rest && this.meter.on; if (t > this.nextLook && (this.expr === 'thinking' || pause)) { this.lookEnd = t + (pause ? .5 : 1.1); this.nextLook = t + 2.6 + Math.random() * 2.6; this.lookTo = this.expr === 'thinking' ? [-1.35, .12] : [Math.random() < .5 ? -.45 : .45, .2]; }
    for (const i of [0, 1]) this.look[i] += ((t < this.lookEnd ? this.lookTo[i] : 0) - this.look[i]) * Math.min(1, dt * 16); q.gx += this.look[0]; q.gy += this.look[1]; q.yaw += this.look[0] * .1;
    if (this.meter) {                                 // the stress of the real voice lifts the brows and moves the head
      const m = this.meter, g = EMOTION[this.emotion][2]; m.slow += (m.env - m.slow) * Math.min(1, dt * 1.6); const s = clamp((m.env - m.slow - .12) * 2.2, 0, 1); m.push += (s - m.push) * Math.min(1, dt * (s > m.push ? 14 : 5));
      q.bi += .28 * m.push * g; q.bo += .34 * m.push * g; q.open += .07 * m.push * g; q.pitch += .05 * m.push * g;
    }
    if (this.meter) {
      const m = this.meter, l = this.lips, end = !l || l.i >= l.keys.length - 1, [a, w] = !end ? this.viseme(m.quiet < .12 ? dt : 0) : [.42 + .2 * Math.sin(t * 13), .16 * Math.sin(t * 9.1)], k = Math.min(1, m.env * 3);
      q.mopen = q.mopen * (1 - .75 * k) + m.env * (.2 + Math.max(0, a) * .95); q.mw += w * k; q.pitch += .03 * Math.sin(t * 3.1) * k; q.yaw += .035 * Math.sin(t * 1.9 + 1) * k;
    } else if (this.talk > 0 && this.lips) {
      const [a, w] = this.viseme(dt), k = Math.min(1, this.talk * 5); q.mopen = clamp(q.mopen * (1 - .75 * k) + a * k, 0, 1); q.mw += w * k; q.pitch += .03 * Math.sin(t * 3.1) * k; q.yaw += .035 * Math.sin(t * 1.9 + 1) * k;
    } else if (this.talk > 0) {                              // syllables: each one gets its own opening and lip width
      const c = t * 6.5, i = Math.floor(c), h = n => { const x = Math.sin(n * 91.7) * 4373.1; return x - Math.floor(x); }, u = c - i, a = Math.sin(Math.PI * u), amp = h(i) < .14 ? 0 : .22 + .5 * h(i + 7), fade = Math.min(1, this.talk * 4);
      q.mopen += amp * a * fade; q.mw += (h(i + 3) - .55) * .34 * a * fade; q.pitch += .035 * Math.sin(t * 3.1) * fade; q.yaw += .04 * Math.sin(t * 1.9 + 1) * fade;
    }
    if (t > this.nextAgain) { const x = AGAIN[this.expr] ? this.expr : uk > .3 && u.expr; if (AGAIN[x]) this.gesture(AGAIN[x], .55); this.nextAgain = t + 6 + 2 * Math.sin(t); }
    if (p.tear > .3) { q.curve += .05 * p.tear * Math.sin(t * 21) * Math.max(0, Math.sin(t * .9)); q.bi += .04 * Math.sin(t * 17) * Math.max(0, Math.sin(t * .9)); }     // a trembling lip
    for (const m of this.moves) { m.t += dt / m.g[0]; if (m.t < 1) m.g[1](q, m.t, m.k); } this.moves = this.moves.filter(m => m.t < 1);
    q.open = clamp(q.open, 0, 1.5); q.mopen = clamp(q.mopen, 0, 1.1); q.pitch = clamp(q.pitch, -.4, .4); q.yaw = clamp(q.yaw, -.55, .55);
    this.q = q;
  }
  draw(dt) {
    const dpr = Math.min(this.Q.dpr, window.devicePixelRatio || 1), w = this.cv.clientWidth, h = this.cv.clientHeight;
    if (!w || !h) return;
    if (this.cv.width !== Math.round(w * dpr) || this.cv.height !== Math.round(h * dpr)) { this.cv.width = Math.round(w * dpr); this.cv.height = Math.round(h * dpr); this.columns = []; }
    for (let left = dt; left > 0; left -= .034) this.step(Math.min(left, .034)); this.c.setTransform(dpr, 0, 0, dpr, 0, 0); this.c.globalAlpha = 1; this.c.globalCompositeOperation = 'source-over';
    this[this.style](this.c, w, h, this.q, dt);
    if (this.q.flash > .02) { const c = this.c, g = c.createRadialGradient(w / 2, h * .42, 0, w / 2, h * .42, Math.max(w, h) * .75); g.addColorStop(0, rgb(this.q, 1, .34 * Math.min(1, this.q.flash))); g.addColorStop(1, rgb(this.q, 1, 0)); c.globalCompositeOperation = 'lighter'; c.fillStyle = g; c.fillRect(0, 0, w, h); c.globalCompositeOperation = 'source-over'; }
  }
  // WebGL picture of the current pose, or null when it is not available (the 2D version is drawn instead)
  gl(name, p, w, h, o) {
    const s = window.VoltoScene && window.VoltoScene(); if (!s) return null;
    const px = this.cv.width / w * this.scale * this.Q.px, probe = ++this.frames > 4 && (this.frames < 11 || this.frames % 45 < 3), t0 = performance.now();      // skip the first frames: building the model is not a frame
    try { const im = s.render(name, p, Math.max(2, Math.round(w * px)), Math.max(2, Math.round(h * px)), Object.assign({ t: this.t, level: this.level }, o)); this.c.imageSmoothingQuality = 'high'; if (probe) { s.finish(); this.cost(performance.now() - t0); } return im; }
    catch (e) { window.VoltoScene.reset(e); return null; }
  }
  light(p, close) {
    const s = window.VoltoScene && window.VoltoScene(); if (s) try { return s.luminance(this.shape, p, W, H, { t: this.t, close }); } catch (e) { window.VoltoScene.reset(e); }
    return this.head.render(p, paintLight);
  }
  picture(c, w, h, p, name, mode) { const im = this.gl(name, p, w, h, { mode }); if (im) c.drawImage(im, 0, 0, w, h); return !!im; }
  real(c, w, h, p) { if (!this.picture(c, w, h, p, this.shape, 0)) this.marble2d(c, w, h, p); }
  feo(c, w, h, p) { if (!this.picture(c, w, h, p, 'feo', 0)) this.cat2d(c, w, h, p); }
  nano(c, w, h, p) { if (!this.picture(c, w, h, p, 'nano', 0)) this.cat2d(c, w, h, p); }
  cat(c, w, h, p) { if (!this.picture(c, w, h, p, 'cat', 0)) this.cat2d(c, w, h, p); }
  marble(c, w, h, p) { if (!this.picture(c, w, h, p, this.shape, 2)) this.marble2d(c, w, h, p); }
  box(w, h) { const k = Math.min(w / (W * 0.92), h / (H * 1.0)); return { k, x: w / 2 - W * k / 2, y: h / 2 - H * k / 2 }; }
  toImage(lum, map) {
    const d = this.img.data; for (let i = 0, o = 0; i < lum.length; i++, o += 4) map(lum[i], d, o, i);
    this.sc.putImageData(this.img, 0, 0);
  }

  buildAtlas(cw, ch, p) {
    const key = [cw, ch, Math.round(p.r / 12), Math.round(p.g / 12), Math.round(p.b / 12)].join();
    if (this.atlasKey === key) return; this.atlasKey = key;
    const a = this.atlas = this.atlas || document.createElement('canvas'), d = 2; a.width = cw * d * GLYPHS.length; a.height = ch * d * SHADES;
    const c = a.getContext('2d'); c.scale(d, d); c.font = `bold ${ch}px "MS Gothic","Yu Gothic","Hiragino Sans","Noto Sans Mono CJK JP",monospace`; c.textAlign = 'center'; c.textBaseline = 'middle';
    for (let s = 0; s < SHADES; s++) {
      const f = (s + 1) / SHADES, white = Math.max(0, f - 0.72) / 0.28;
      c.fillStyle = `rgb(${p.r * f + (255 - p.r * f) * white * 0.8 | 0},${p.g * f + (255 - p.g * f) * white * 0.8 | 0},${p.b * f + (255 - p.b * f) * white * 0.8 | 0})`;
      GLYPHS.forEach((g, i) => c.fillText(g, (i + 0.5) * cw, (s + 0.5) * ch));
    }
  }
  matrix(c, w, h, p, dt) {
    const lum = this.light(p, true), b = this.box(w, h), ch = Math.max(6, Math.round(Math.min(w, h * 0.8) / 66 * this.Q.cell)), cw = Math.max(4, Math.round(ch * 0.66));
    this.buildAtlas(cw, ch, p);
    c.fillStyle = '#000'; c.fillRect(0, 0, w, h);
    this.toImage(lum, (l, d, o) => { d[o] = p.r * 0.5; d[o + 1] = p.g * 0.5; d[o + 2] = p.b * 0.5; d[o + 3] = Math.min(255, l * 175); });
    c.imageSmoothingEnabled = true; c.drawImage(this.small, b.x, b.y, W * b.k, H * b.k);
    const cols = Math.ceil(w / cw), rows = Math.ceil(h / ch);
    while (this.columns.length < cols) this.columns.push({ y: Math.random() * rows * 1.6 - rows * 0.4, v: 6 + Math.random() * 16, len: 8 + Math.random() * 26, seed: Math.random() * 1e4 | 0 });
    const tick = Math.floor(this.t * 7), d = 2, cells = this.cells && this.cells.length === cols * rows * 2 ? this.cells.fill(0) : this.cells = new Uint8Array(cols * rows * 2);
    for (let i = 0; i < cols; i++) {
      const col = this.columns[i]; col.y += col.v * dt * (0.4 + p.energy * 1.5);
      if (col.y - col.len > rows) { col.y = -Math.random() * 20; col.v = 6 + Math.random() * 16; col.len = 8 + Math.random() * 26; }
      const shift = p.glitch > 0.1 && Math.random() < p.glitch * 0.05 ? (Math.random() - 0.5) * 30 : 0;
      for (let j = 0; j < rows; j++) {
        const dist = col.y - j, rain = dist >= 0 && dist < col.len ? 1 - dist / col.len : 0;
        const fx = Math.round(((i + 0.5) * cw - b.x + shift) / b.k), fy = Math.round(((j + 0.5) * ch - b.y) / b.k);
        const l = fx >= 0 && fx < W && fy >= 0 && fy < H ? lum[fy * W + fx] : 0;
        let v = l > 0 ? l * (0.8 + 0.35 * rain) : rain * rain * 0.34;
        if (dist >= 0 && dist < 1) v += l > 0 ? 0.2 : 0.4;
        if (v < 0.05) continue;
        const cell = col.seed + j * 31 + ((col.seed + j * 7) % 5 === 0 ? tick : 0), gi = cell % GLYPHS.length, si = clamp(Math.floor(v * SHADES), 0, SHADES - 1);
        cells[(j * cols + i) * 2] = gi + 1; cells[(j * cols + i) * 2 + 1] = si;
      }
    }
    // One picture from the GPU instead of thousands of small ones; without WebGL the old way still works
    const sc = window.VoltoScene && window.VoltoScene(); let im = null; if (sc) try { im = sc.glyphs(this.atlas, this.atlasKey, cells, cols, rows, GLYPHS.length, SHADES, cw * cols * this.cv.width / w, ch * rows * this.cv.width / w); } catch (e) { window.VoltoScene.reset(e); }
    if (im) c.drawImage(im, 0, 0, cw * cols, ch * rows);
    else for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { const g = cells[(j * cols + i) * 2]; if (g) c.drawImage(this.atlas, (g - 1) * cw * d, cells[(j * cols + i) * 2 + 1] * ch * d, cw * d, ch * d, i * cw, j * ch, cw, ch); }
  }
  hologram(c, w, h, p) {
    const R = 70 + p.r * 0.35, G = 150 + p.g * 0.35, im = this.gl(this.shape, p, w, h, { mode: 1, bare: true, holo: [R / 255, G / 255, 1, 1] }), b = im ? { x: 0, y: 0 } : this.box(w, h), cx = w / 2, t = this.t;
    c.fillStyle = '#02060d'; c.fillRect(0, 0, w, h);
    const g = c.createLinearGradient(0, h, 0, 0); g.addColorStop(0, 'rgba(70,170,255,.35)'); g.addColorStop(0.8, 'rgba(70,170,255,0)');
    c.fillStyle = g; c.beginPath(); c.moveTo(cx - w * 0.07, h); c.lineTo(cx + w * 0.07, h); c.lineTo(cx + w * 0.42, 0); c.lineTo(cx - w * 0.42, 0); c.fill();
    if (!im) this.toImage(this.head.render(p, paintLight), (l, d, o) => { d[o] = R * Math.min(1.3, l + 0.2); d[o + 1] = G * Math.min(1.1, l + 0.3); d[o + 2] = 255; d[o + 3] = Math.min(255, l * 245); });
    const src = im || this.small, sw = src.width, dw = im ? w : W * b.k, dh = im ? h : H * b.k;
    c.globalCompositeOperation = 'lighter'; c.globalAlpha = 0.88 + 0.12 * Math.sin(t * 31) * Math.sin(t * 7);
    const slices = 48, sh = src.height / slices;
    for (let i = 0; i < slices; i++) {
      const off = Math.sin(i * 0.5 + t * 2) * 0.6 + (Math.random() < 0.006 + p.glitch * 0.18 ? (Math.random() - 0.5) * 34 : 0);
      c.drawImage(src, 0, i * sh, sw, sh, b.x + off, b.y + i * dh / slices, dw, dh / slices + 0.6);
    }
    c.globalAlpha = 0.14; c.drawImage(src, b.x - 9, b.y, dw, dh); c.drawImage(src, b.x + 9, b.y, dw, dh);
    c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1; c.fillStyle = 'rgba(2,6,13,.5)';
    for (let y = (t * 14) % 4; y < h; y += 4) c.fillRect(0, y, w, 1.6);
    const sy = (t * 90) % (h * 1.5); c.fillStyle = 'rgba(150,220,255,.10)'; c.fillRect(0, sy, w, 26);
  }
  marble2d(c, w, h, p) {
    const lum = this.head.render(p, paintStone), b = this.box(w, h);
    const g = c.createRadialGradient(w * 0.42, h * 0.4, 20, w / 2, h / 2, Math.max(w, h) * 0.75); g.addColorStop(0, '#3a3630'); g.addColorStop(1, '#0c0b0a');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
    this.toImage(lum, (l, d, o, i) => {
      if (!l) { d[o + 3] = 0; return; }
      const x = i % W, y = i / W | 0, vein = Math.pow(Math.abs(Math.sin(x * 0.045 + y * 0.03 + 2.2 * Math.sin(y * 0.035 + x * 0.02))), 0.12);
      const v = Math.pow(Math.min(1.1, l * (0.86 + 0.14 * vein)), 0.8); d[o] = 252 * v; d[o + 1] = 243 * v; d[o + 2] = 228 * v + 6; d[o + 3] = 255;
    });
    c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high'; c.filter = `blur(${(b.k * 0.55).toFixed(1)}px)`; c.drawImage(this.small, b.x, b.y, W * b.k, H * b.k); c.filter = 'none';
  }
  wireframe(c, w, h, p) {
    const hd = this.head, b = this.box(w, h); if (!(window.VoltoScene && window.VoltoScene())) { hd.sculpt(p); hd.project(p); }
    const X = k => b.x + hd.px[k] * b.k, Y = k => b.y + hd.py[k] * b.k + (p.glitch > 0.1 && Math.random() < p.glitch * 0.01 ? (Math.random() - 0.5) * 24 : 0);
    c.fillStyle = '#0a0014'; c.fillRect(0, 0, w, h);
    c.strokeStyle = 'rgba(255,40,190,.28)'; c.lineWidth = 1; c.beginPath();
    const hz = h * 0.72; for (let i = -14; i <= 14; i++) { c.moveTo(w / 2 + i * 16, hz); c.lineTo(w / 2 + i * w * 0.16, h); }
    for (let i = 0; i < 9; i++) { const y = hz + (h - hz) * Math.pow((i + (this.t * p.energy) % 1) / 9, 2.2); c.moveTo(0, y); c.lineTo(w, y); } c.stroke();
    const im = this.gl(this.shape, p, w, h, { mode: 3, bare: true }); if (im) { c.shadowColor = rgb(p, 1, .8); c.shadowBlur = 0; c.drawImage(im, 0, 0, w, h); c.globalCompositeOperation = 'lighter'; c.filter = 'blur(6px)'; c.globalAlpha = .55; c.drawImage(im, 0, 0, w, h); c.filter = 'none'; c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'; return; }
    const run = (start, n, step) => { let pen = false; for (let i = 0, k = start; i < n; i++, k += step) { if (!hd.mask[k]) { pen = false; continue; } if (pen) c.lineTo(X(k), Y(k)); else c.moveTo(X(k), Y(k)); pen = true; } };
    c.shadowBlur = 0; c.strokeStyle = rgb(p, 1, 0.42); c.beginPath();
    for (let j = 4; j < GH; j += 8) run(j * GW, GW, 1);
    for (let i = 4; i < GW; i += 8) run(i, GH, GW); c.stroke();
    const at = (x, y) => clamp(Math.round((y / 2.64 + 0.5) * (GH - 1)), 0, GH - 1) * GW + clamp(Math.round((x / 1.8 + 0.5) * (GW - 1)), 0, GW - 1);
    const curve = (x0, x1, f) => { for (let i = 0; i <= 24; i++) { const x = x0 + (x1 - x0) * i / 24, k = at(x, f(x)); i ? c.lineTo(X(k), Y(k)) : c.moveTo(X(k), Y(k)); } };
    c.strokeStyle = rgb(p, 1.3); c.lineWidth = 3; c.lineJoin = 'round'; c.shadowColor = rgb(p, 1); c.shadowBlur = 14; c.beginPath();
    const a = 0.155 * hd.shape.eye;
    for (const s of [-1, 1]) {
      curve(s * 0.12, s * 0.54, x => hd.browY(Math.abs(x), s, p));
      const q = x => Math.max(0, 1 - ((Math.abs(x) - EX) / a) ** 2);
      curve(s * (EX - a), s * (EX + a), x => EY - 0.078 * p.open * Math.pow(q(x), 0.7));
      curve(s * (EX - a), s * (EX + a), x => EY + 0.044 * (1 - 0.95 * p.squint) * Math.min(1, p.open * 2) * Math.pow(q(x), 0.8));
    }
    const mw = 0.29 * p.mw, body = x => Math.sqrt(Math.max(0, 1 - (x / mw) ** 2));
    curve(-mw, mw, x => hd.mouthY(x, p) - 0.05 * p.mopen * body(x)); curve(-mw, mw, x => hd.mouthY(x, p) + 0.075 * p.mopen * body(x)); c.stroke();
    c.fillStyle = '#fff'; if (p.open > 0.25) for (const s of [-1, 1]) { const k = at(s * EX + p.gx * 0.062, EY + p.gy * 0.034); c.beginPath(); c.arc(X(k), Y(k), 0.035 * S * b.k, 0, 7); c.fill(); }
    c.shadowBlur = 0;
  }
  eye(c, w, h, p) {
    const R = Math.min(w, h) * 0.36, cx = w / 2 + (Math.random() - 0.5) * p.glitch * 7, cy = h / 2, t = this.t, talk = this.talk > 0 ? 0.12 * Math.sin(t * 15) * Math.sin(t * 4) : 0;
    c.fillStyle = '#050505'; c.fillRect(0, 0, w, h);
    let g = c.createRadialGradient(cx, cy, R * 0.9, cx, cy, R * 1.18); g.addColorStop(0, '#0b0b0c'); g.addColorStop(0.35, '#8d9096'); g.addColorStop(0.6, '#33353a'); g.addColorStop(1, '#0a0a0b');
    c.fillStyle = g; c.beginPath(); c.arc(cx, cy, R * 1.16, 0, 7); c.fill();
    c.save(); c.beginPath(); c.arc(cx, cy, R, 0, 7); c.clip(); c.fillStyle = '#030303'; c.fillRect(0, 0, w, h);
    const ix = cx + p.gx * R * 0.3, iy = cy + p.gy * R * 0.3, pulse = 0.5 + 0.06 * Math.sin(t * (1 + p.energy * 5)) + talk, ir = R * pulse * (0.7 + 0.4 * p.open);
    g = c.createRadialGradient(ix, iy, 0, ix, iy, ir * 1.7); g.addColorStop(0, '#fffbe0'); g.addColorStop(0.09, rgb(p, 1.4)); g.addColorStop(0.4, rgb(p, 0.75)); g.addColorStop(0.7, rgb(p, 0.22)); g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
    c.strokeStyle = rgb(p, 1, 0.22); c.lineWidth = 1; for (let i = 1; i < 6; i++) { c.beginPath(); c.arc(ix, iy, R * 0.19 * i * (1 + 0.02 * Math.sin(t * 2 + i)), 0, 7); c.stroke(); }
    // shutter lids: straight for focus, tilted for worry, raised from below for a smile
    c.fillStyle = '#0d0e10'; c.strokeStyle = '#3a3d42'; c.lineWidth = 2;
    const lid = clamp(1.05 - p.open * 0.72, 0, 1), tilt = (p.bi - p.bo) * 0.22 + p.asym * 0.25;
    c.beginPath(); c.moveTo(cx - R * 1.2, cy - R * 1.3); c.lineTo(cx + R * 1.2, cy - R * 1.3); c.lineTo(cx + R * 1.2, cy - R * (1 - lid + tilt)); c.quadraticCurveTo(cx, cy - R * (1.12 - lid), cx - R * 1.2, cy - R * (1 - lid - tilt)); c.fill(); c.stroke();
    const low = clamp(p.squint * 0.45 + Math.max(0, 0.5 - p.open) * 1.1, 0, 0.95);
    if (low > 0.03) { c.beginPath(); c.moveTo(cx - R * 1.2, cy + R * 1.3); c.lineTo(cx + R * 1.2, cy + R * 1.3); c.lineTo(cx + R * 1.2, cy + R); c.quadraticCurveTo(cx, cy + R * (1 - low * 1.9), cx - R * 1.2, cy + R); c.fill(); c.stroke(); }
    c.restore();
    c.strokeStyle = 'rgba(255,255,255,.2)'; c.lineWidth = R * 0.035; c.beginPath(); c.arc(cx, cy, R * 0.86, 3.75, 4.5); c.stroke();
  }
  wave(c, w, h, p) {
    const t = this.t, talk = this.talk > 0 ? 1 : 0, m = h / 2;
    c.fillStyle = '#07070c'; c.fillRect(0, 0, w, h); c.globalCompositeOperation = 'lighter';
    for (let n = 0; n < 16; n++) {
      const f = n / 15; c.strokeStyle = rgb(p, 0.35 + f * 0.8, 0.12 + 0.6 * f * f); c.lineWidth = 1 + f * 1.8; c.beginPath();
      for (let x = 0; x <= w; x += 3) {
        const u = x / w * 2 - 1, env = Math.pow(Math.max(0, 1 - u * u), 2.2);
        let y = Math.sin(u * (3 + p.energy * 7) + t * (0.6 + p.energy * 3) + n * 0.13) * (0.2 + 0.4 * p.energy) + 0.35 * Math.sin(u * (9 + p.energy * 14) - t * 2.4 + n * 0.2) * p.energy;
        y += talk * 0.55 * Math.sin(u * 26 + t * 17) * Math.sin(t * 6 + n * 0.1);
        y += p.glitch * (Math.sign(Math.sin(u * 40 + t * 9)) * 0.35 + (Math.random() - 0.5) * 0.3);
        c.lineTo(x, m + y * env * h * 0.27 * (0.35 + 0.65 * f) + p.curve * (0.4 - u * u) * h * 0.13);
      }
      c.stroke();
    }
    c.globalCompositeOperation = 'source-over';
  }
  cat2d(c, w, h, p) {
    const k = Math.min(w, h) / 420, t = this.t; c.fillStyle = '#14121a'; c.fillRect(0, 0, w, h);
    c.save(); c.translate(w / 2 + p.yaw * 50 * k, h / 2 + 34 * k + p.pitch * 40 * k); c.rotate(p.roll); c.scale(k, k); c.lineJoin = c.lineCap = 'round';
    const fur = '#4a4654', dark = '#332f3b', acc = rgb(p, 1), flat = clamp(-p.bo * 0.7 + p.glitch * 0.4, 0, 1), px = p.yaw * 40;
    for (const s of [-1, 1]) {                      // ears flatten when upset, twitch when alert
      const tw = p.energy * 3 * Math.sin(t * 9 + s) * (Math.sin(t * 0.9 + s) > 0.8 ? 1 : 0), ex = s * (112 + flat * 55 + tw), ey = -196 + flat * 95 - p.bi * 12 - (s > 0 ? p.asym * 14 : -p.asym * 22);
      c.fillStyle = fur; c.beginPath(); c.moveTo(s * 34, -112); c.lineTo(ex, ey); c.lineTo(s * 146, -30); c.fill();
      c.fillStyle = '#8b6a78'; c.beginPath(); c.moveTo(s * 62, -106); c.lineTo(ex * 0.96, ey + 30); c.lineTo(s * 128, -52); c.fill();
    }
    c.fillStyle = fur; c.beginPath(); c.ellipse(0, 0, 156, 128, 0, 0, 7); c.fill();
    c.strokeStyle = dark; c.lineWidth = 11; for (const s of [-1, 0, 1]) { c.beginPath(); c.moveTo(s * 27 + px * 0.3, -116 + Math.abs(s) * 7); c.lineTo(s * 21 + px * 0.5, -78); c.stroke(); }
    for (const s of [-1, 1]) {
      const x = s * 64 + px, y = -18, o = clamp(p.open * (s > 0 ? 1 + p.asym * 0.12 : 1 - p.asym * 0.35), 0.03, 1.35), happy = p.squint > 0.7 && p.curve > 0.6;
      c.save(); c.translate(x, y);
      if (happy || o < 0.15) { c.strokeStyle = happy ? acc : '#15131a'; c.lineWidth = 8; c.beginPath(); c.arc(0, happy ? 14 : -14, 30, happy ? 3.6 : 0.5, happy ? 5.8 : 2.65); c.stroke(); }
      else {
        c.beginPath(); c.ellipse(0, 0, 37, 34 * o, 0, 0, 7); c.fillStyle = acc; c.fill(); c.clip();
        c.fillStyle = '#0b0a0e'; c.beginPath(); c.ellipse(p.gx * 13, p.gy * 12, clamp(5 + 19 * (p.open - 0.55), 5, 23), 29 * Math.min(1, o + 0.1), 0, 0, 7); c.fill();
        c.fillStyle = 'rgba(255,255,255,.9)'; c.beginPath(); c.arc(p.gx * 13 - 9, p.gy * 12 - 11, 5, 0, 7); c.fill();
        const lid = -p.bi * 18; c.fillStyle = dark; c.beginPath(); c.moveTo(-45, -50); c.lineTo(45, -50); c.lineTo(45, -34 + (s < 0 ? lid : -p.bo * 14)); c.lineTo(-45, -34 + (s < 0 ? -p.bo * 14 : lid)); c.fill();
      }
      c.restore();
    }
    const mx = px * 1.3; c.fillStyle = '#6a6474'; c.beginPath(); c.ellipse(mx - 21, 52, 29, 23, 0, 0, 7); c.ellipse(mx + 21, 52, 29, 23, 0, 0, 7); c.fill();
    if (p.mopen > 0.08) { c.fillStyle = '#7a2f42'; c.beginPath(); c.ellipse(mx, 66, 15 * p.mw, 26 * p.mopen + 3, 0, 0, 7); c.fill(); }
    c.fillStyle = '#e79aa8'; c.beginPath(); c.moveTo(mx - 13, 29); c.lineTo(mx + 13, 29); c.lineTo(mx, 43); c.fill();
    c.strokeStyle = '#1c1922'; c.lineWidth = 5; c.beginPath(); c.moveTo(mx, 43); c.lineTo(mx, 56);
    for (const s of [-1, 1]) { c.moveTo(mx, 56); c.quadraticCurveTo(mx + s * 14, 58 + 15 * p.curve + 5, mx + s * 34 * p.mw, 57 - 15 * p.curve + s * p.skew * 6); } c.stroke();
    c.strokeStyle = 'rgba(235,232,245,.7)'; c.lineWidth = 2; for (const s of [-1, 1]) for (const n of [-1, 0, 1]) { c.beginPath(); c.moveTo(mx + s * 44, 50 + n * 9); c.lineTo(mx + s * 152, 46 + n * 24 - p.curve * 12 + 2 * Math.sin(t * 2 + n)); c.stroke(); }
    c.restore();
  }
  // Picture pack: cross-fades one image per expression, falling back to idle.
  portrait(c, w, h, p) {
    c.fillStyle = '#0b0b0d'; c.fillRect(0, 0, w, h);
    const pick = e => this.images[e] || this.images[BASIC[e]] || this.images.idle, put = (im, a) => {
      if (!im || a <= 0) return; const z = 1.03 + 0.012 * Math.sin(this.t * 0.8), k = Math.min(w / im.width, h / im.height) * z;
      c.globalAlpha = a; c.drawImage(im, w / 2 - im.width * k / 2 + this.q.yaw * 14, h / 2 - im.height * k / 2, im.width * k, im.height * k); c.globalAlpha = 1;
    };
    if (!pick(this.expr)) { c.fillStyle = '#aaa'; c.font = '15px system-ui'; c.textAlign = 'center'; c.fillText('Empty portrait pack: at least idle.png is needed (see README)', w / 2, h / 2); return; }
    if (this.fade < 1) put(pick(this.prevExpr), 1); put(pick(this.expr), this.fade);
  }
}
Face.STYLES = ['real', 'feo', 'nano', 'cat', 'matrix', 'hologram', 'wireframe', 'marble', 'eye', 'wave', 'portrait'];
Face.HUMAN = ['real', 'matrix', 'hologram', 'wireframe', 'marble'];
Face.QUALITIES = ['auto', ...STEPS]; Face.EMOTIONS = Object.keys(EMOTION); Face.PORTRAITS = Object.keys(EXPRESSIONS).filter(e => !BASIC[e]);
Face.EXPRESSIONS = Object.keys(EXPRESSIONS);
Face.SHAPES = Object.keys(SHAPES);
window.Face = Face;
})();
