/* Volto - procedural face engine. No dependencies.
   One parametric head (height field) + several renderers driven by the same expression parameters. */
(function () {
'use strict';

const NEUTRAL = { bi: 0, bo: 0, asym: 0, open: 1, squint: 0, gx: 0, gy: 0, curve: 0.12, skew: 0, mopen: 0,
  mw: 1, yaw: 0, pitch: 0, roll: 0, energy: 0.35, glitch: 0, r: 90, g: 255, b: 150 };

// bi/bo: inner/outer brow, asym: one raised brow, gx/gy: gaze, curve: smile, mw: mouth width
const EXPRESSIONS = {
  idle:      {},
  sleep:     { open: 0.04, curve: 0.18, pitch: 0.16, energy: 0.12, bi: 0.05 },
  listening: { bi: 0.45, bo: 0.4, open: 1.15, curve: 0.28, roll: 0.1, energy: 0.5, r: 110, g: 235, b: 255 },
  thinking:  { asym: 0.45, gx: 0.75, gy: -0.8, curve: -0.08, skew: 0.35, mw: 0.78, yaw: 0.3, pitch: -0.1, energy: 0.9, r: 150, g: 200, b: 255 },
  focused:   { bi: -0.75, bo: 0.05, open: 0.62, squint: 0.5, gy: 0.3, curve: -0.04, mw: 0.88, pitch: 0.08, energy: 0.75, r: 60, g: 255, b: 200 },
  happy:     { bi: 0.3, bo: 0.4, open: 0.8, squint: 0.85, curve: 1, mw: 1.18, mopen: 0.22, pitch: -0.05, energy: 0.6, r: 190, g: 255, b: 110 },
  doubt:     { asym: 1.1, bi: -0.2, open: 0.85, squint: 0.2, gx: -0.45, curve: -0.35, skew: 0.9, mw: 0.85, roll: -0.15, yaw: -0.16, energy: 0.5, r: 255, g: 215, b: 100 },
  asking:    { bi: 0.85, bo: 0.6, open: 1.35, curve: 0.1, mopen: 0.22, mw: 0.72, pitch: -0.05, energy: 0.6, r: 255, g: 180, b: 80 },
  error:     { bi: 1.1, bo: -0.7, open: 1.1, gy: 0.25, curve: -1, mw: 0.95, mopen: 0.12, pitch: 0.08, energy: 1, glitch: 0.8, r: 255, g: 85, b: 85 }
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

class Face {
  constructor(canvas) {
    this.cv = canvas; this.c = canvas.getContext('2d'); this.head = new Head('neutral');
    this.p = { ...NEUTRAL }; this.expr = 'idle'; this.style = 'matrix'; this.talk = 0; this.t = 0; this.blink = 0; this.nextBlink = 2;
    this.sac = [0, 0]; this.nextSac = 1; this.columns = []; this.images = {}; this.fade = 1;
    this.small = document.createElement('canvas'); this.small.width = W; this.small.height = H; this.sc = this.small.getContext('2d');
    this.img = this.sc.createImageData(W, H); this.atlas = null;
  }
  set(expr) { if (EXPRESSIONS[expr] && expr !== this.expr) { this.prevExpr = this.expr; this.expr = expr; this.fade = 0; } }
  setStyle(style, shape) { if (Face.STYLES.includes(style)) this.style = style; this.head.setShape(shape); }
  speak(seconds) { this.talk = Math.min(8, Math.max(this.talk, seconds)); }

  step(dt) {
    const t = this.t += dt, p = this.p, target = { ...NEUTRAL, ...EXPRESSIONS[this.expr] }, ease = 1 - Math.exp(-dt * 6);
    for (const k in p) p[k] += (target[k] - p[k]) * ease;
    this.fade = Math.min(1, this.fade + dt * 2.5); this.talk = Math.max(0, this.talk - dt);
    if (t > this.nextBlink) { this.blink = 1; this.nextBlink = t + 1.8 + Math.random() * 4; }
    this.blink = Math.max(0, this.blink - dt * 6);
    if (t > this.nextSac) { this.sac = [(Math.random() - 0.5) * 0.35, (Math.random() - 0.5) * 0.25]; this.nextSac = t + 0.6 + Math.random() * 2.2; }
    const q = { ...p }, e = p.energy;                 // live pose = expression + breathing, blinking, talking
    q.yaw += 0.09 * Math.sin(t * 0.5) + 0.03 * e * Math.sin(t * 1.7); q.pitch += 0.035 * Math.sin(t * 0.73); q.roll += 0.02 * Math.sin(t * 0.41);
    q.open *= 1 - Math.sin(this.blink * Math.PI) * 0.96; q.gx += this.sac[0]; q.gy += this.sac[1];
    if (this.talk > 0) { const v = 0.5 + 0.5 * Math.sin(t * 13) * Math.sin(t * 5.3 + 1); q.mopen += 0.55 * v; q.mw *= 1 - 0.12 * v; }
    this.q = q;
  }
  draw(dt) {
    const dpr = Math.min(2, window.devicePixelRatio || 1), w = this.cv.clientWidth, h = this.cv.clientHeight;
    if (!w || !h) return;
    if (this.cv.width !== Math.round(w * dpr) || this.cv.height !== Math.round(h * dpr)) { this.cv.width = Math.round(w * dpr); this.cv.height = Math.round(h * dpr); this.columns = []; }
    this.step(dt); this.c.setTransform(dpr, 0, 0, dpr, 0, 0); this.c.globalAlpha = 1; this.c.globalCompositeOperation = 'source-over';
    this[this.style](this.c, w, h, this.q, dt);
  }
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
    const lum = this.head.render(p, paintLight), b = this.box(w, h), ch = Math.max(6, Math.round(Math.min(w, h * 0.8) / 66)), cw = Math.max(4, Math.round(ch * 0.66));
    this.buildAtlas(cw, ch, p);
    c.fillStyle = '#000'; c.fillRect(0, 0, w, h);
    this.toImage(lum, (l, d, o) => { d[o] = p.r * 0.5; d[o + 1] = p.g * 0.5; d[o + 2] = p.b * 0.5; d[o + 3] = Math.min(255, l * 175); });
    c.imageSmoothingEnabled = true; c.drawImage(this.small, b.x, b.y, W * b.k, H * b.k);
    const cols = Math.ceil(w / cw), rows = Math.ceil(h / ch);
    while (this.columns.length < cols) this.columns.push({ y: Math.random() * rows * 1.6 - rows * 0.4, v: 6 + Math.random() * 16, len: 8 + Math.random() * 26, seed: Math.random() * 1e4 | 0 });
    const tick = Math.floor(this.t * 7), d = 2;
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
        c.drawImage(this.atlas, gi * cw * d, si * ch * d, cw * d, ch * d, i * cw, j * ch, cw, ch);
      }
    }
  }
  hologram(c, w, h, p) {
    const lum = this.head.render(p, paintLight), b = this.box(w, h), cx = w / 2, t = this.t;
    c.fillStyle = '#02060d'; c.fillRect(0, 0, w, h);
    const g = c.createLinearGradient(0, h, 0, 0); g.addColorStop(0, 'rgba(70,170,255,.35)'); g.addColorStop(0.8, 'rgba(70,170,255,0)');
    c.fillStyle = g; c.beginPath(); c.moveTo(cx - w * 0.07, h); c.lineTo(cx + w * 0.07, h); c.lineTo(cx + w * 0.42, 0); c.lineTo(cx - w * 0.42, 0); c.fill();
    const R = 70 + p.r * 0.35, G = 150 + p.g * 0.35;
    this.toImage(lum, (l, d, o) => { d[o] = R * Math.min(1.3, l + 0.2); d[o + 1] = G * Math.min(1.1, l + 0.3); d[o + 2] = 255; d[o + 3] = Math.min(255, l * 245); });
    c.globalCompositeOperation = 'lighter'; c.globalAlpha = 0.88 + 0.12 * Math.sin(t * 31) * Math.sin(t * 7);
    const slices = 40, sh = H / slices;
    for (let i = 0; i < slices; i++) {
      const off = Math.sin(i * 0.5 + t * 2) * 0.6 + (Math.random() < 0.006 + p.glitch * 0.18 ? (Math.random() - 0.5) * 34 : 0);
      c.drawImage(this.small, 0, i * sh, W, sh, b.x + off, b.y + i * sh * b.k, W * b.k, sh * b.k + 0.6);
    }
    c.globalAlpha = 0.14; c.drawImage(this.small, b.x - 9, b.y, W * b.k, H * b.k); c.drawImage(this.small, b.x + 9, b.y, W * b.k, H * b.k);
    c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1; c.fillStyle = 'rgba(2,6,13,.5)';
    for (let y = (t * 14) % 4; y < h; y += 4) c.fillRect(0, y, w, 1.6);
    const sy = (t * 90) % (h * 1.5); c.fillStyle = 'rgba(150,220,255,.10)'; c.fillRect(0, sy, w, 26);
  }
  marble(c, w, h, p) {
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
    const hd = this.head, b = this.box(w, h); hd.sculpt(p); hd.project(p);
    const X = k => b.x + hd.px[k] * b.k, Y = k => b.y + hd.py[k] * b.k + (p.glitch > 0.1 && Math.random() < p.glitch * 0.01 ? (Math.random() - 0.5) * 24 : 0);
    c.fillStyle = '#0a0014'; c.fillRect(0, 0, w, h);
    c.strokeStyle = 'rgba(255,40,190,.28)'; c.lineWidth = 1; c.beginPath();
    const hz = h * 0.72; for (let i = -14; i <= 14; i++) { c.moveTo(w / 2 + i * 16, hz); c.lineTo(w / 2 + i * w * 0.16, h); }
    for (let i = 0; i < 9; i++) { const y = hz + (h - hz) * Math.pow((i + (this.t * p.energy) % 1) / 9, 2.2); c.moveTo(0, y); c.lineTo(w, y); } c.stroke();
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
  cat(c, w, h, p) {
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
    const pick = e => this.images[e] || this.images.idle, put = (im, a) => {
      if (!im || a <= 0) return; const z = 1.03 + 0.012 * Math.sin(this.t * 0.8), k = Math.min(w / im.width, h / im.height) * z;
      c.globalAlpha = a; c.drawImage(im, w / 2 - im.width * k / 2 + this.q.yaw * 14, h / 2 - im.height * k / 2, im.width * k, im.height * k); c.globalAlpha = 1;
    };
    if (!pick(this.expr)) { c.fillStyle = '#aaa'; c.font = '15px system-ui'; c.textAlign = 'center'; c.fillText('Empty portrait pack: at least idle.png is needed (see README)', w / 2, h / 2); return; }
    if (this.fade < 1) put(pick(this.prevExpr), 1); put(pick(this.expr), this.fade);
  }
}
Face.STYLES = ['matrix', 'hologram', 'wireframe', 'marble', 'eye', 'wave', 'cat', 'portrait'];
Face.EXPRESSIONS = Object.keys(EXPRESSIONS);
Face.SHAPES = Object.keys(SHAPES);
window.Face = Face;
})();
