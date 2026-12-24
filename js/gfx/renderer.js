// プレイ画面とメニュー背景の描画。
import { clamp, hexRgb, lerp, TAU } from '../core/util.js';
import { sampleAt } from '../game/compile.js';
import { MOVE_VARS } from '../spec/model.js';
import { Atlas, Batch, padOf, Post, rgba, SH } from './gl.js';
import { Background, driftShapes } from './background.js';

export const NUM_FONT = '"Dela Gothic One","Hiragino Sans","Yu Gothic UI","Noto Sans JP",sans-serif';
export const UI_FONT = '"LINE Seed JP","Hiragino Sans","Yu Gothic UI","Noto Sans JP",sans-serif';
const RAD = Math.PI / 180, WHITE = [1, 1, 1];
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a || 1e-9), 0, 1); return t * t * (3 - 2 * t); };
const P = [0, 0, 1], S2 = [0, 0];

function hueRot(c, deg) {
  const a = deg * RAD, cs = Math.cos(a), sn = Math.sin(a), k = 0.57735, d = (c[0] + c[1] + c[2]) * k * k * (1 - cs);
  return [clamp(c[0] * cs + k * (c[2] - c[1]) * sn + d, 0, 1), clamp(c[1] * cs + k * (c[0] - c[2]) * sn + d, 0, 1), clamp(c[2] * cs + k * (c[1] - c[0]) * sn + d, 0, 1)];
}

export class Renderer {
  constructor(canvas, o = {}) {
    this.cv = canvas; this.lost = false; this.o = o;
    const gl = (this.gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance', desynchronized: !!o.lowLatency, preserveDrawingBuffer: !!o.keep }));
    if (!gl) throw new Error('WebGL2 が使えません');
    this.css = [300, 150]; this.dpr = 1; this.quality = 1; this.time = 0;
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.lost = true; });
    canvas.addEventListener('webglcontextrestored', () => { this.lost = false; this.init(); this.resize(...this.css, this.dpr); if (this.spec) this.setSpec(this.spec, true); });
    this.init(); this.parts = []; this.fxs = []; this.beamV = []; this.jt = null; this.jts = []; this.comboT = -9;
  }
  init() { const gl = this.gl; gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); this.b = new Batch(gl); this.atlas = new Atlas(gl, 2048); this.bg = new Background(gl); this.post = null; }
  resize(w, h, dpr) {
    this.css = [w, h]; this.dpr = dpr;
    const a = Math.max(1, Math.round(w * dpr)), b = Math.max(1, Math.round(h * dpr));
    if (this.cv.width !== a || this.cv.height !== b) { this.cv.width = a; this.cv.height = b; }
  }

  // ---- 仕様に合わせた色の準備 ----
  setSpec(spec, force) {
    if (this.spec === spec && !force) return;
    this.spec = spec; const lk = spec.look, paper = lk.theme === 'paper';
    const ink = (h) => { const c = hexRgb(h); return paper ? [1 - c[0], 1 - c[1], 1 - c[2]] : c; };
    this.ink = ink; this.paper = paper; this.C = [ink(lk.c1), ink(lk.c2), ink(lk.c3)];
    this.styles = new Map();
    for (const n of spec.notes) {
      const l = n.look, c = ink(l.color), c2 = l.color2 ? ink(l.color2) : c.map((v) => v * 0.62);
      this.styles.set(n.id, { l, c, c2, body: l.body.color ? ink(l.body.color) : c, img: null, src: l.img });
      if (l.img) { const im = new Image(); im.onload = () => { const s = this.styles.get(n.id); if (s && s.src === l.img) s.img = this.atlas.image(n.id + l.img.length + l.img.slice(-24), im); }; im.src = l.img; }
    }
    this.laneC = spec.stage.colors.map((c) => (c ? ink(c) : null)); this.tiers = spec.judge.tiers.map((t) => ({ ...t, c: ink(t.color === '#ffffff' ? '#ffffff' : t.color) }));
    if (paper) this.tiers.forEach((t) => { if (t.color === '#ffffff') t.c = WHITE; });
    this.laneBg = hexRgb(lk.lane); this.railC = lk.rail === '#ffffff' ? WHITE : ink(lk.rail); this.lineC = lk.line === '#ffffff' ? WHITE : ink(lk.line);
    if (paper) this.laneBg = [0, 0, 0];
    this.bg.setImage(lk.bg === 'image' ? lk.bgImg : null);
  }
  /** 使う文字を先に作っておき、プレイ中の引っかかりを防ぐ。 */
  prewarm(texts = []) {
    if (this.atlas.full) this.atlas.reset();
    const k = this.dpr, big = Math.round(96 * Math.min(2, k));
    for (const c of '0123456789.%+-,') { this.atlas.text(c, big, NUM_FONT); this.atlas.text(c, Math.round(34 * k), NUM_FONT); }
    for (const t of this.tiers) this.atlas.text(t.name, Math.round(46 * k), NUM_FONT);
    for (const t of ['FAST', 'SLOW', 'COMBO', 'AUTO', 'READY', 'FULL COMBO', 'ALL ' + this.tiers[0].name]) this.atlas.text(t, Math.round(24 * k), NUM_FONT);
    for (const t of texts) this.atlas.text(t.s, Math.round(40 * k * Math.min(2, t.size)), NUM_FONT);
  }
  reset() { this.fxs.length = 0; this.parts.length = 0; this.beamV = []; this.jt = null; this.jts = []; this.comboT = -9; this.low = 0; }

  // ---- 図形の部品 ----
  quadL(line, X, Y, W, hw, hh, pad, rot = 0) {
    const st = this.st, b = this.b, a = hw + pad, c = hh + pad; let rx = 1, ry = 0; if (rot) { rx = Math.cos(rot); ry = Math.sin(rot); }
    b.hx = hw; b.hy = hh;
    for (let i = 0; i < 4; i++) { const u = i === 0 || i === 3 ? -a : a, v = i < 2 ? -c : c; st.loc(line, X + u * rx - v * ry, Y + u * ry + v * rx, W, P); b.v(P[0], P[1], P[2], u, v); }
  }
  quadP(line, x0, x1, v, hh, pad) {
    const st = this.st, b = this.b, hw = (x1 - x0) / 2, vf = v + st.dv(hh + pad, v), vn = v - st.dv(hh + pad, v), yf = -(1 + st.k) * st.H * vf, yn = -(1 + st.k) * st.H * vn, wf = st.wv(vf), wn = st.wv(vn), a = hw + pad, c = hh + pad;
    b.hx = hw; b.hy = hh;
    // 横の余白は手前・奥で同じ幅に見えるよう、中心基準で広げる
    st.loc(line, x0 - pad, yf, wf, P); b.v(P[0], P[1], P[2], -a, -c); st.loc(line, x1 + pad, yf, wf, P); b.v(P[0], P[1], P[2], a, -c);
    st.loc(line, x1 + pad, yn, wn, P); b.v(P[0], P[1], P[2], a, c); st.loc(line, x0 - pad, yn, wn, P); b.v(P[0], P[1], P[2], -a, c);
  }
  quadS(x, y, hw, hh, pad = 0, rot = 0, shear = 0) {
    const b = this.b, a = hw + pad, c = hh + pad; let rx = 1, ry = 0; if (rot) { rx = Math.cos(rot); ry = Math.sin(rot); }
    b.hx = hw; b.hy = hh;
    for (let i = 0; i < 4; i++) { const u = i === 0 || i === 3 ? -a : a, v = i < 2 ? -c : c, uu = u - v * shear; b.v(x + uu * rx - v * ry, y + uu * ry + v * rx, 1, u, v); }
  }
  arc(line, u0, u1, r, hh, pad) { // 円形の帯
    const st = this.st, b = this.b, a0 = (st.st.ringStart + (st.st.ringSweep * u0) / st.st.lanes) * RAD, a1 = (st.st.ringStart + (st.st.ringSweep * u1) / st.st.lanes) * RAD, hw = (Math.abs(a1 - a0) * r) / 2, n = Math.max(2, Math.ceil(Math.abs(a1 - a0) / 0.12)), pa = pad / Math.max(8, r), A0 = a0 - pa, A1 = a1 + pa;
    b.hx = hw; b.hy = hh;
    for (let i = 0; i < n; i++) {
      const p = A0 + ((A1 - A0) * i) / n, q = A0 + ((A1 - A0) * (i + 1)) / n, up = (p - (a0 + a1) / 2) * r, uq = (q - (a0 + a1) / 2) * r, c = hh + pad, ro = r + c, ri = Math.max(0, r - c);
      st.loc(line, ro * Math.cos(p), ro * Math.sin(p), 1, P); b.v(P[0], P[1], P[2], up, -c); st.loc(line, ro * Math.cos(q), ro * Math.sin(q), 1, P); b.v(P[0], P[1], P[2], uq, -c);
      st.loc(line, ri * Math.cos(q), ri * Math.sin(q), 1, P); b.v(P[0], P[1], P[2], uq, c); st.loc(line, ri * Math.cos(p), ri * Math.sin(p), 1, P); b.v(P[0], P[1], P[2], up, c);
    }
  }
  set(shape, add, a, b, c, c1, a1, c2 = c1, a2 = a1) { this.b.setPar(shape + clamp(add, 0, 0.98) * 0.5, a, b, c, 1, 1, rgba(c1[0], c1[1], c1[2], a1), rgba(c2[0], c2[1], c2[2], a2)); }

  // ---- 文字 ----
  text(s, x, y, px, o = {}) {
    const { align = 0.5, c = WHITE, a = 1, add = 0, font = NUM_FONT, shear = 0, sx = 1, res = px } = o;
    const g = this.atlas.text(String(s), res * this.dpr, font), k = px / g.px, w = g.w * k, h = g.h * k, X = x - g.adv * k * align * sx - g.ox * k * sx;
    this.set(SH.GLYPH, add, 0, 0, 0, c, a); const b = this.b; b.hx = 1; b.hy = 1;
    const t = y - h / 2, bt = y + h / 2, st = shear * h * 0.5;
    b.v(X + st, t, 1, g.u0, g.v0); b.v(X + w * sx + st, t, 1, g.u1, g.v0); b.v(X + w * sx - st, bt, 1, g.u1, g.v1); b.v(X - st, bt, 1, g.u0, g.v1);
    return g.adv * k * sx;
  }
  /** 3版をずらして重ねた文字。d がズレ幅(px)。 */
  plates(s, x, y, px, d, o = {}) {
    const a = o.a ?? 1;
    if (d > 0.35) { this.text(s, x - d, y + d * 0.3, px, { ...o, c: this.C[0], a: a * 0.9, add: 1 }); this.text(s, x + d, y - d * 0.3, px, { ...o, c: this.C[1], a: a * 0.9, add: 1 }); this.text(s, x + d * 0.3, y + d, px, { ...o, c: this.C[2], a: a * 0.6, add: 1 }); }
    this.text(s, x, y, px, o);
  }
  digits(n, x, y, px, o = {}) {
    const s = String(n), res = o.res || 96, adv = this.atlas.text('0', res * this.dpr, NUM_FONT).adv * (px / this.atlas.text('0', res * this.dpr, NUM_FONT).px) * 0.98, w = adv * s.length, al = o.align ?? 0.5;
    let X = x - w * al; for (const ch of s) { this.plates(ch, X + adv / 2, y, px, o.d || 0, { ...o, align: 0.5, res }); X += adv; }
    return w;
  }

  // ---- ノーツ ----
  /** ノーツ1つの頭。ローカル座標で描くので、どの舞台の形でも使える。 */
  head(line, sty, x, w, v, al, o) {
    const st = this.st, kind = st.st.kind, l = sty.l, size = o.size, dim = o.dim || 1, c = o.hue ? hueRot(o.c || sty.c, o.hue) : o.c || sty.c, c2 = o.c ? o.c.map((q) => q * 0.62) : o.hue ? hueRot(sty.c2, o.hue) : sty.c2;
    const barLike = l.shape === 'bar' || l.shape === 'block' || (l.shape === 'img' && !sty.img);
    let X, Y, W = 1, hw, hh, R = 0, rot = o.rot * RAD, sc = 1, x0 = 0, x1 = 0;
    if (kind === 'ring') {
      const u = x + w / 2, a = (st.st.ringStart + (st.st.ringSweep * u) / st.st.lanes) * RAD; sc = st.scaleAt(v); R = st.ringR(v) + o.dy; X = R * Math.cos(a); Y = R * Math.sin(a);
      hh = (st.noteH * l.h * size * sc) / 2 * (barLike ? 0.42 : 1); hw = barLike ? hh * 2 : hh; if (!barLike || o.rot) rot += a + Math.PI / 2;
      if (barLike) { this.set(SH.BOX, 0, hh * l.round * 2, l.edge, l.glow, c, al * dim, c2); const g = 0.06; this.arc(line, x + g, x + w - g, R, hh, padOf(hh)); }
    } else if (kind === 'panel') { const p = st.cellPos(x); X = p[0] + o.dx; Y = p[1] + o.dy; hw = hh = (st.noteH * l.h * size) / 2; } else {
      if (kind === 'scan') { X = st.xpx(x + w / 2) + o.dx; Y = lerp(st.top, st.bot, v) + o.dy; hh = (st.noteH * l.h * size) / 2; hw = barLike ? ((st.lx(x + w) - st.lx(x)) * st.cross) / 2 : hh; } else {
        const gap = Math.min(3, st.cross * 0.004); x0 = st.xpx(x) + gap + o.dx; x1 = st.xpx(x + w) - gap + o.dx; W = st.wv(v); X = (x0 + x1) / 2; Y = -(1 + st.k) * st.H * v + o.dy; hw = Math.max(1, (x1 - x0) / 2); hh = (st.noteH * l.h * size) / 2 * (l.shape === 'block' ? 1.5 : 1);
        if (!barLike) hw = hh = Math.min(hh, st.st.lanes > 2 ? hw * 1.2 : 1e9);
      }
    }
    const pad = padOf(hh);
    if (kind === 'ring' && barLike) { /* 済 */ } else if (l.shape === 'img' && sty.img) {
      const g = sty.img, H = hh * 1.6, WW = barLike || hw > hh ? hw : H * g.ratio; this.set(SH.IMAGE, 0, 0, 0, 0, WHITE, al * dim); this.imgQuad(line, X, Y, W, Math.max(WW, hw), H, rot, g);
    } else {
      const sh = { bar: SH.BOX, block: SH.BOX, img: SH.BOX, circle: SH.CIRCLE, ring: SH.RING, diamond: SH.DIAMOND, hex: SH.HEX, arrow: SH.CHEV }[l.shape];
      if (sh === SH.CHEV) this.set(sh, 0, 0, 0, 0, c, al * dim, WHITE); else this.set(sh, 0, sh === SH.RING ? hh * 0.2 : hh * l.round * 2, l.edge, l.glow, c, al * dim, c2);
      if (kind === 'plane' && barLike && !rot) this.quadP(line, x0, x1, v, hh, pad); else this.quadL(line, X, Y, W, hw, hh, pad, rot);
    }
    if (al * dim < 0.12) return;
    this.core(line, l.core, X, Y, W, barLike && kind === 'ring' ? hh * 3 : hw, hh, rot, al * dim, c, barLike);
    if (l.icon !== 'none') this.icon(line, l.icon, X, Y, W, hw, hh, kind === 'ring' && !o.rot ? rot : 0, al * dim, c, o.dir);
  }
  imgQuad(line, X, Y, W, hw, hh, rot, g) { const st = this.st, b = this.b; b.hx = hw; b.hy = hh; const rx = Math.cos(rot), ry = Math.sin(rot); for (let i = 0; i < 4; i++) { const u = i === 0 || i === 3 ? -hw : hw, v = i < 2 ? -hh : hh; st.loc(line, X + u * rx - v * ry, Y + u * ry + v * rx, W, P); b.v(P[0], P[1], P[2], u < 0 ? g.u0 : g.u1, v < 0 ? g.v0 : g.v1); } }
  core(line, k, X, Y, W, hw, hh, rot, al, c, bar) {
    if (k === 'none') return;
    if (k === 'line') { this.set(SH.BOX, 0, 9, 0, 0, WHITE, al * 0.95); this.quadL(line, X, Y, W, hw * 0.7, Math.max(0.8, hh * 0.17), 1.5, rot); } else if (k === 'dot') { this.set(SH.CIRCLE, 0, 0, 0, 0, WHITE, al); this.quadL(line, X, Y, W, hh * 0.45, hh * 0.45, 2, rot); } else if (k === 'double') {
      this.set(SH.CIRCLE, 0, 0, 0, 0, WHITE, al); for (const q of [-0.5, 0.5]) this.quadL(line, X + (bar ? hw * q * Math.cos(rot) : 0), Y + (bar ? hw * q * Math.sin(rot) : hh * q), W, hh * 0.5, hh * 0.5, 2, rot);
    } else if (k === 'diamond') { const r = hh * 1.7; this.set(SH.DIAMOND, 0, 0, 0.9, 0.25, c, al, WHITE); this.quadL(line, X, Y, W, r, r, padOf(r) * 0.4, rot); } else if (k === 'ring') { this.set(SH.RING, 0, hh * 0.07, 0, 0, WHITE, al * 0.95); this.quadL(line, X, Y, W, hh * 0.6, hh * 0.6, 2, rot); this.set(SH.CIRCLE, 0, 0, 0, 0, WHITE, al * 0.95); this.quadL(line, X, Y, W, hh * 0.18, hh * 0.18, 2, rot); } else if (k === 'cross') { this.set(SH.CROSS, 0, hh * 0.2, 0, 0, WHITE, al * 0.9); this.quadL(line, X, Y, W, hh * 0.8, hh * 0.8, 1, rot); } else if (k === 'plates') {
      const t = Math.max(1, hh * 0.16); for (let i = 0; i < 3; i++) { this.set(SH.BOX, 0, 9, 0, 0, this.C[i], al); this.quadL(line, X, Y + (i - 1) * hh * 0.5, W, hw * 0.78, t, 1.5, rot); }
    }
  }
  icon(line, k, X, Y, W, hw, hh, rot, al, c, dir) {
    const S = clamp(hw * 0.62, this.st.noteH * 0.5, this.st.noteH * 1.05), an = k === 'flick', ang = (dir == null ? (k === 'down' ? 90 : -90) : dir) * RAD + rot, dx = Math.cos(ang), dy = Math.sin(ang), ph = an ? (this.time * 1.9) % 1 : 0.5, n = an ? 3 : 1, r = ang + Math.PI / 2;
    const step = S * 0.62, base = (dir == null || an) ? hh * (Math.abs(dy) > 0.5 || rot ? 1.1 : 0) + S * 0.55 : 0, bx = X + (Math.abs(dy) > 0.5 || rot ? dx * base : dx * hw * 0.25), by = Y + (Math.abs(dy) > 0.5 || rot ? dy * base : -hh * 1.1 - S * 0.5);
    for (let i = 0; i < n; i++) { const q = (i + ph) / n, a = an ? Math.sin(Math.PI * Math.min(1, q * 1.15)) : 1; if (a <= 0.02) continue; this.set(SH.CHEV, 0, 0, 0, 0, WHITE, al * a, c, al * a); this.quadL(line, bx + dx * (q - 0.3) * step * n * 0.8, by + dy * (q - 0.3) * step * n * 0.8, W, S * 0.9, S * 0.58, 1.5, r); }
  }

  /** 長いノーツの帯。 */
  body(n, sty, s, nowPos, al, o) {
    const st = this.st, kind = st.st.kind, S = n.S, m = S.length / 4, l = sty.l.body, k = n.spd / s.travel, col = o.hue ? hueRot(o.c && !sty.l.body.color ? o.c : sty.body, o.hue) : o.c && !sty.l.body.color ? o.c : sty.body, act = n.holding;
    const a = l.alpha * al * (o.dim || 1);
    this.set(SH.BODY, act ? 0.25 : 0, { flat: 0, stripe: 1, dots: 2 }[l.style] || 0, l.edge > 0 ? 1.4 : 0, act ? 0.32 + 0.14 * Math.sin(this.time * 20) : 0, col, a, [lerp(col[0], 1, 0.55), lerp(col[1], 1, 0.55), lerp(col[2], 1, 0.55)], l.edge * al * (o.dim || 1));
    const b = this.b, c1 = b.c1, c2 = b.c2; b.hx = 40; b.hy = 1;
    let have = false, pv = 0, lx = 0, ly = 0, lw = 1, rx = 0, ry = 0, rw = 1, py = 0;
    const narrow = l.w, fadeA = (v) => this.fade(v);
    const put = (t, pos, x, w) => {
      let v; const cx = x + w / 2 + o.dxu, hwu = (w / 2) * narrow; let ax, ay, aw, bx, by, bw, yl;
      if (kind === 'plane') { v = (pos - nowPos) * k; const W = st.wv(v), Y = -(1 + st.k) * st.H * v; st.loc(n.line, st.xpx(cx - hwu), Y, W, P); ax = P[0]; ay = P[1]; aw = P[2]; st.loc(n.line, st.xpx(cx + hwu), Y, W, P); bx = P[0]; by = P[1]; bw = P[2]; yl = pos * 600; } else if (kind === 'ring') { v = (pos - nowPos) * k; const r = st.ringR(v), an = (st.st.ringStart + (st.st.ringSweep * cx) / st.st.lanes) * RAD, h = st.noteH * 0.5 * narrow * st.scaleAt(v), X = r * Math.cos(an), Y = r * Math.sin(an), nx = -Math.sin(an) * h, ny = Math.cos(an) * h; st.loc(n.line, X + nx, Y + ny, 1, P); ax = P[0]; ay = P[1]; aw = P[2]; st.loc(n.line, X - nx, Y - ny, 1, P); bx = P[0]; by = P[1]; bw = P[2]; yl = r; } else return;
      const f = fadeA(v), ca = f < 1 ? this.fadeCol(c1, f) : c1, cb = f < 1 ? this.fadeCol(c2, f) : c2;
      if (have && Math.min(pv, v) < 1.02 && Math.max(pv, v) > -0.4) { b.v(lx, ly, lw, -1, py, this._pa, this._pb); b.v(rx, ry, rw, 1, py, this._pa, this._pb); b.v(bx, by, bw, 1, yl, ca, cb); b.v(ax, ay, aw, -1, yl, ca, cb); }
      have = true; pv = v; lx = ax; ly = ay; lw = aw; rx = bx; ry = by; rw = bw; py = yl; this._pa = ca; this._pb = cb;
    };
    const t = s.t; let i = 0;
    if (t > S[0] && !o.full) { sampleAt(S, t, S2); put(t, nowPos, S2[0], S2[1]); while (i < m && S[i * 4] <= t) i++; }
    for (; i < m; i++) put(S[i * 4], S[i * 4 + 1], S[i * 4 + 2], S[i * 4 + 3]);
  }
  fadeCol(c, f) { return ((c & 0xffffff) | (((c >>> 24) * f) << 24)) >>> 0; }
  fade(v) { let a = 1; if (v > 0.9) a = clamp((1.02 - v) / 0.12, 0, 1); if (this.sudden > 0) a *= 1 - smooth(1 - this.sudden - 0.05, 1 - this.sudden + 0.02, v); if (this.hidden > 0) a *= smooth(this.hidden - 0.03, this.hidden + 0.05, v); return a; }

  // ---- 1フレーム ----
  /** s: {stage, rt, judge, score, t, travel, opts, touches, dt, hud, paused, intro} */
  game(s) {
    if (this.lost) return;
    const gl = this.gl, { stage: st, rt, t } = s, ch = rt.chan, lk = rt.spec.look, q = this.quality, [w, h] = this.css;
    this.st = st; this.time += s.dt; this.setSpec(rt.spec);
    const bt = rt.timing.tick(Math.max(-60, t)) / 1920, ph = bt - Math.floor(bt), beat = t < -0.02 ? 0 : Math.exp(-ph * 4.2);
    this.sudden = clamp(ch.val('sudden', 0, t) + (s.opts.sudden || 0), 0, 1); this.hidden = clamp(ch.val('hidden', 0, t) + (s.opts.hidden || 0), 0, 1);
    const shake = ch.val('fx.shake', 0, t), split = Math.max(0, ch.val('fx.split', 0, t)), inv = clamp(this.paper ? 1 - ch.val('fx.invert', 0, t) : ch.val('fx.invert', 0, t), 0, 1), flash = clamp(ch.val('fx.flash', 0, t), 0, 1), dim = clamp(ch.val('fx.dim', 0, t), 0, 1);
    st.update(ch, t, shake * (s.opts.motion === false ? 0 : 1));
    const usePost = q >= 2 || (q >= 1 && split > 0.02);
    if (usePost) { this.post ||= new Post(gl); this.post.resize(this.cv.width, this.cv.height); this.post.bind(); } else { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, this.cv.width, this.cv.height); }
    const en = clamp((s.score?.combo || 0) / 100, 0, 1) * 0.6 + 0.4;
    this.bg.draw({ style: lk.bg, pw: this.cv.width, ph: this.cv.height, dpr: this.dpr, time: this.time * ch.val('bg.speed', 0, t) * (s.opts.motion === false ? 0.15 : 1), beat: beat * (s.opts.motion === false ? 0.3 : 1), energy: en, bright: lk.bright * (s.opts.bg ?? 1) * ch.val('bg.bright', 0, t) * (1 - dim), hue: ch.val('bg.hue', 0, t), gs: 12, colors: this.C, shapes: driftShapes(w, h, this.time * (s.opts.motion === false ? 0.2 : 1), beat, st.kind === 'ring' ? st.ax : st.R.x + st.R.w / 2) });
    this.b.begin(w, h, this.atlas.tex, this.time); this.b.calls = 0;
    this.lanes(s, beat, 1 - dim * 0.6);
    if (s.hud !== false) this.comboHud(s);
    this.notes(s);
    this.effects(s);
    for (const x of ch.texts) if (t >= x.t0 && t < x.t1 && x.s) { const p = (t - x.t0) / (x.t1 - x.t0), a = Math.min(1, (t - x.t0) / 0.15, (x.t1 - t) / 0.25) * x.alpha; this.plates(x.s, st.R.x + st.R.w * x.x, st.R.y + st.R.h * x.y, Math.min(st.R.w, st.R.h) * 0.075 * x.size, 10 * Math.max(0, 1 - p * 8), { a, res: 40 * Math.min(2, x.size) }); }
    if (s.hud !== false) this.hud(s, beat);
    if (flash > 0.003) { this.set(SH.QUAD, 0, 0, 0, 0, WHITE, flash); this.quadS(w / 2, h / 2, w / 2, h / 2); }
    this.b.flush();
    if (usePost) { this.post.finish({ bloom: q >= 2 ? 0.42 : 0, split: split * 9 * this.dpr, invert: inv }); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); } else if (inv > 0.003) { gl.blendFunc(gl.ONE_MINUS_DST_COLOR, gl.ONE_MINUS_SRC_COLOR); this.set(SH.QUAD, 0, 0, 0, 0, [inv, inv, inv], 1); this.quadS(w / 2, h / 2, w / 2, h / 2); this.b.flush(); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); }
  }

  lanes(s, beat, vis) {
    const { stage: st, rt, t } = s, lk = rt.spec.look, kind = st.st.kind, n = st.st.lanes, H = st.H, k = st.k, la = lk.laneA * (s.opts.lane ?? 1) * rt.chan.val('lane.alpha', 0, t) * vis, W2 = (st.cross * st.laneMul) / 2;
    const vAt = (y) => -y / (y * k + (1 + k) * H); // 判定線より y px 手前の v
    for (let i = 0; i < st.M.length; i++) {
      const al = st.alpha[i]; if (al < 0.004) continue;
      if (kind === 'plane') {
        const vb = vAt(st.vert ? Math.min(st.R.h, st.D) * 0.4 : st.R.w * 0.35), Y = (v) => -(1 + k) * H * v;
        const strip = (x0, x1, v0, v1, c, a0, a1) => { this.set(SH.QUAD, 0, 0, 0, 0, c, 1); const b = this.b, A = rgba(c[0], c[1], c[2], a0), B = rgba(c[0], c[1], c[2], a1); st.loc(i, x0, Y(v1), st.wv(v1), P); b.v(P[0], P[1], P[2], 0, 0, B, B); st.loc(i, x1, Y(v1), st.wv(v1), P); b.v(P[0], P[1], P[2], 0, 0, B, B); st.loc(i, x1, Y(v0), st.wv(v0), P); b.v(P[0], P[1], P[2], 0, 0, A, A); st.loc(i, x0, Y(v0), st.wv(v0), P); b.v(P[0], P[1], P[2], 0, 0, A, A); };
        if (la > 0.01) { strip(-W2, W2, 0, 0.75, this.laneBg, la * al, la * al * 0.85); strip(-W2, W2, 0.75, 1, this.laneBg, la * al * 0.85, 0); strip(-W2, W2, vb, 0, this.laneBg, la * al, la * al); }
        const rail = (x, c, a, r) => { this.set(SH.LINE, 0, r, 0, 0, c, 1); const b = this.b, e = r + 3; b.hx = 1; b.hy = e; const p = (v, sg, aa) => { st.loc(i, x + sg * e, Y(v), st.wv(v), P); b.v(P[0], P[1], P[2], 0, sg * e, rgba(c[0], c[1], c[2], aa), rgba(c[0], c[1], c[2], aa)); }; p(1, -1, 0); p(1, 1, 0); p(0.6, 1, a); p(0.6, -1, a); p(0.6, -1, a); p(0.6, 1, a); p(vb, 1, a); p(vb, -1, a); };
        if (st.st.div > 0 && lk.divA > 0) for (let j = st.st.div; j < n; j += st.st.div) rail(st.xpx(j), WHITE, lk.divA * al * vis, 0.6);
        if (lk.rail !== '#000000') { rail(-W2 - 3, this.C[0], 0.85 * al * vis, 1.1); rail(W2 + 3, this.C[1], 0.85 * al * vis, 1.1); rail(-W2, this.railC, 0.9 * al * vis, 1); rail(W2, this.railC, 0.9 * al * vis, 1); }
        if (lk.barline && s.opts.barline !== false) { // 小節線
          const np = this.nowPos[0]; let j = 0; const B = rt.bars; for (; j < B.length; j++) { const v = (B[j].pos[0] - np) / s.travel; if (v > 1 || v < vb) { if (v > 1 && rt.scrolls[0].simple) break; continue; } this.set(SH.LINE, 0, 0.7, 0, 0, WHITE, 0.3 * al * vis * this.fade(v)); this.quadP(i, -W2, W2, v, 2.5, 0); }
        }
      } else if (kind === 'ring') {
        this.set(SH.CIRCLE, 0, 0, 0, 0, this.laneBg, la * al * 0.9); this.quadL(i, 0, 0, 1, st.rad, st.rad, 2);
        for (let j = 0; j < n; j++) { const a = (st.st.ringStart + (st.st.ringSweep * j) / n) * RAD; this.set(SH.LINE, 0, 0.6, 0, 0, WHITE, lk.divA * al * vis); this.quadL(i, Math.cos(a) * st.rad * 0.62, Math.sin(a) * st.rad * 0.62, 1, st.rad * 0.38, 2.5, 0, a); }
        for (const d of [[3, this.C[1], 0.9], [-3, this.C[0], 0.9], [0, this.lineC, 1]]) { this.set(SH.RING, 0, 1.3, 0, 0, d[1], al * d[2] * vis); this.quadL(i, d[0] * (0.4 + beat), 0, 1, st.rad, st.rad, 3); }
        for (let j = 0; j < n; j++) { const a = (st.st.ringStart + (st.st.ringSweep * (j + 0.5)) / n) * RAD, r = 5 + beat * 2.5; this.set(SH.CIRCLE, 0, 0, 0, 0.6, WHITE, al * vis); this.quadL(i, Math.cos(a) * st.rad, Math.sin(a) * st.rad, 1, r, r, padOf(r)); }
      } else if (kind === 'panel') {
        for (let j = 0; j < n; j++) { const c = st.cellPos(j), r = (st.cell * (1 - st.st.gap)) / 2; this.set(SH.BOX, 0, r * 0.18, 0.16 + beat * 0.12, 0, this.laneBg, la * al, this.laneBg); this.quadL(i, c[0], c[1], 1, r, r, 2); }
      } else if (kind === 'scan') {
        const y = (st.top + st.bot) / 2, hh = (st.bot - st.top) / 2 + st.noteH * 0.7; this.set(SH.BOX, 0, 10, 0.1, 0, this.laneBg, la * al, this.laneBg); this.quadL(i, 0, y, 1, W2 + st.noteH * 0.4, hh, 2);
      }
      this.beams(s, i, al * vis);
      if (kind === 'plane' && lk.lineStyle !== 'none') {
        const ex = st.M.length > 1 && st.st.width >= 0.99 ? st.D * 1.3 : W2, g = 13 + beat * 8, thin = lk.lineStyle === 'thin';
        if (!thin) for (const d of [[-3.5, this.C[0]], [3.5, this.C[1]]]) { this.set(SH.LINE, 0, 1.1, 0, 0, d[1], 0.75 * al * vis); this.quadL(i, d[0] * 0.8, d[0], 1, ex, 3.5, 0); }
        this.set(SH.LINE, 0, thin ? 1 : 1.9, 0.5 + beat * 0.35, 0, this.lineC, al * vis, this.lineC, al * vis * 0.8); this.quadL(i, 0, 0, 1, ex, g, 0);
        if (lk.lineStyle === 'dots') for (let j = 0; j <= n; j += Math.max(1, st.st.div)) { this.set(SH.DIAMOND, 0, 0, 0, 0, this.lineC, al * vis); this.quadL(i, st.xpx(j), 0, 1, 5, 5, 2); }
        if (lk.marks && st.vert) for (const sg of [-1, 1]) { const r = 11, X = sg * (W2 + 17); st.loc(i, X, 0, 1, P); if (P[0] < 6 || P[0] > this.css[0] - 6) continue; this.set(SH.MARK, 0, 0.055, 0, 0, this.lineC, al * vis * 0.9); this.quadL(i, X, 0, 1, r, r, 2, (sg * (Math.floor(this.beatN || 0) + (1 - beat)) * Math.PI) / 8); }
      } else if (kind === 'scan') { const y = lerp(st.top, st.bot, s.scanY); for (const d of [[-3, this.C[0]], [3, this.C[1]]]) { this.set(SH.LINE, 0, 1.1, 0, 0, d[1], 0.8 * al); this.quadL(i, 0, y + d[0], 1, st.D, 3.5, 0); } this.set(SH.LINE, 0, 1.8, 0.7, 0, this.lineC, al, this.lineC, al); this.quadL(i, 0, y, 1, st.D, 18, 0); }
    }
  }
  beams(s, i, al) {
    const st = this.st, kind = st.st.kind, lk = s.rt.spec.look; if (lk.beam <= 0) return;
    const g = kind === 'plane' ? Math.max(1, st.st.div) : 1, n = Math.ceil(st.st.lanes / g), V = (this.beamV[i] ||= new Float32Array(n)), d = Math.exp(-s.dt * 13);
    for (let j = 0; j < n; j++) V[j] *= d;
    if (s.touches) for (const tc of s.touches.values()) for (const h of tc.hits) if (h.line === i) for (let j = Math.floor(h.u0 / g); j <= Math.floor(h.u1 / g); j++) if (j >= 0 && j < n) V[j] = 1;
    for (let j = 0; j < n; j++) {
      const a = V[j] * lk.beam * al; if (a < 0.02) continue;
      const u0 = j * g, u1 = Math.min(st.st.lanes, u0 + g), c = this.laneC[u0] && g === 1 ? this.laneC[u0] : WHITE;
      if (kind === 'plane') {
        const x0 = st.xpx(u0), x1 = st.xpx(u1), vt = 0.32 / (1 + st.k * 0.35), b = this.b, Y = (v) => -(1 + st.k) * st.H * v; this.set(SH.QUAD, 0.5, 0, 0, 0, c, 1);
        const A = rgba(c[0], c[1], c[2], a * 0.42), Z = rgba(c[0], c[1], c[2], 0); const p = (x, v, q) => { st.loc(i, x, Y(v), st.wv(v), P); b.v(P[0], P[1], P[2], 0, 0, q, q); }; p(x0, vt, Z); p(x1, vt, Z); p(x1, 0, A); p(x0, 0, A);
      } else if (kind === 'ring') { this.set(SH.DOT, 0.7, 0.2, 0, 0, c, a * 0.5); const q = (st.st.ringStart + (st.st.ringSweep * (j + 0.5)) / n) * RAD, r = st.noteH * 0.9; this.quadL(i, Math.cos(q) * st.rad, Math.sin(q) * st.rad, 1, r, r, 0); } else if (kind === 'panel') { const p = st.cellPos(j), r = (st.cell * (1 - st.st.gap)) / 2; this.set(SH.BOX, 0.4, r * 0.18, 0.6, 0, WHITE, a * 0.3); this.quadL(i, p[0], p[1], 1, r, r, 2); }
    }
  }

  notes(s) {
    const { stage: st, rt, t, travel } = s, ch = rt.chan, N = rt.notes, kind = st.st.kind, env = (this.env ||= new Float64Array(MOVE_VARS.length)), beat = rt.timing.tick(t) / 1920, nm = s.opts.noteSize || 1;
    const lay = rt.scrolls.map((_, i) => ({ a: ch.val('note.alpha', i, t), s: ch.val('note.size', i, t) * nm, x: ch.val('note.x', i, t), hue: ch.val('note.hue', i, t) })), np = this.nowPos;
    while (this.low < N.length && N[this.low].t1 < t - 1.2) this.low++;
    const vis = (this.vis ||= []); vis.length = 0; const far = 1.02;
    const page = kind === 'scan' ? rt.timing.sec(rt.timing.tick(t) + 1920 * st.st.scanBeats * 0.92) - t : 0;
    for (let i = this.low || 0; i < N.length; i++) {
      const n = N[i], done = n.state === 2 || n.state === 3; if (done && (!n.long || n.state === 2 || t > n.t1 + 0.25) && !(n.state === 3 && t < n.hitT + 0.22)) continue;
      if (kind === 'scan') { if (n.t - t > page || n.t1 < t - 0.6) { if (n.t - t > page + 1) break; continue; } vis.push(n); n._v = n.t; continue; }
      const k = n.spd / travel, v = (n.pos - np[n.layer]) * k; let v1 = v;
      if (n.long) v1 = (n.pos1 - np[n.layer]) * k;
      if (kind === 'panel') { if (v > 1 || n.t1 < t - 0.4) continue; } else if (Math.min(v, v1) > far) { if (rt.simple === undefined) rt.simple = rt.scrolls.every((c) => c.simple) && N.every((x) => x.spd === 1); if (rt.simple) break; if (!(n.long && n.t < t && n.t1 > t)) continue; } else if (Math.max(v, v1) < -0.35 && !(n.long && n.t1 > t)) continue;
      n._v = v; vis.push(n);
    }
    // 奥から手前へ
    for (let i = vis.length - 1; i >= 0; i--) {
      const n = vis[i], sty = this.styles.get(n.d.id); if (!n.long || !sty || kind === 'scan' || kind === 'panel') continue;
      const L = lay[n.layer], o = { hue: L.hue, dxu: L.x, c: sty.l.laneColor ? this.laneC[Math.floor(n.x)] : null, dim: n.dead || n.state === 3 ? 0.3 : t > n.t + 0.12 && !n.holding && n.d.hold !== 'free' && n.d.hold !== 'mash' && !s.judge?.auto && t < n.t1 ? 0.5 : 1 };
      let al = L.a; if (n.state === 3) al *= clamp(1 - (t - n.hitT) / 0.22, 0, 1); if (al > 0.01) this.body(n, sty, s, np[n.layer], al, o);
    }
    if (kind === 'scan') this.scanBodies(vis, s, lay);
    if (rt.spec.look.sim && s.opts.sim !== false && kind !== 'scan' && kind !== 'panel') for (const m of rt.sims) { const { a, b } = m; if (a.t < t || a.state || b.state) continue; const v = (a.pos - np[a.layer]) * (a.spd / travel); if (v > 1 || v < 0) { if (v > 1 && rt.simple) break; continue; } if (a.spd !== b.spd) continue; const f = this.fade(v) * lay[a.layer].a * 0.75; this.set(SH.LINE, 0, 1.3, 0, 0, WHITE, f); if (kind === 'plane') this.quadP(a.line, st.xpx(a.x + a.w / 2), st.xpx(b.x + b.w / 2), v, 3, 0); else { let u0 = a.x + a.w / 2, u1 = b.x + b.w / 2; if (u1 - u0 > st.st.lanes / 2) { const q = u0 + st.st.lanes; u0 = u1; u1 = q; } this.arc(a.line, u0, u1, st.ringR(v), 3, 0); } }
    for (let i = vis.length - 1; i >= 0; i--) {
      const n = vis[i], sty = this.styles.get(n.d.id) || this.styles.values().next().value, L = lay[n.layer], v = n._v; let al = L.a, x = n.x + L.x, w = n.w, dx = 0, dy = 0, rot = 0, size = L.s;
      if (kind === 'panel') { this.panelNote(n, sty, s, v, al, size); continue; }
      let V = v; if (kind === 'scan') { V = n.items[0]?.sy ?? 0; al *= smooth(page, page * 0.55, n.t - t); size *= 0.6 + 0.4 * smooth(page, page * 0.35, n.t - t); } else al *= this.fade(v);
      if (n.ty.move) { const m = n.ty.move; env[0] = v; env[1] = n.t - t; env[2] = n.tick / 1920 - beat; env[3] = n.x; env[4] = n.w; env[5] = n.i; env[6] = t; env[7] = beat; env[8] = n.rnd; env[9] = n.val; if (m.x) x += m.x(env); if (m.y) dy -= m.y(env) * st.noteH; if (m.s) size *= Math.max(0, m.s(env)); if (m.r) rot = m.r(env); if (m.a) al *= clamp(m.a(env), 0, 1); }
      const o = { size, hue: L.hue, dx, dy, rot, dir: n.dir ?? (n.d.dir === 'any' ? null : { up: -90, down: 90, left: 180, right: 0 }[n.d.dir] ?? null), c: sty.l.laneColor ? this.laneC[Math.floor(n.x)] : null, dim: 1 };
      if (n.long) {
        const E = n.items, tl = sty.l;
        for (const it of E) if ((it.kind === 'relay' || (it.kind === 'tail' && tl.tail !== 'none')) && it.t > t && !(it.done && it.tier !== 0)) { const vv = kind === 'scan' ? it.sy : (n.ty && this.posAt(rt, n, it.t) - np[n.layer]) * (n.spd / travel); if (kind !== 'scan' && (vv > 1.02 || vv < -0.1)) continue; const f = (kind === 'scan' ? al : L.a * this.fade(vv)); if (f < 0.02) continue; if (it.kind === 'relay') this.relay(n.line, sty, it, vv, f, o); else this.head(n.line, tl.tail === 'flick' ? { ...sty, l: { ...tl, icon: 'flick', core: 'line' }, c: this.flickC || (this.flickC = this.ink('#ff3d9a')), c2: this.ink('#b01560') } : { ...sty, l: { ...tl, icon: 'none', glow: tl.glow * 0.5 } }, it.x + L.x, it.w, vv, f, { ...o, dir: it.dir === 'any' ? null : typeof it.dir === 'number' ? it.dir : { up: -90, down: 90, left: 180, right: 0 }[it.dir] ?? null }); }
        if (t >= n.t && t < n.t1 && kind !== 'scan') { if (n.holding || s.judge?.auto) { sampleAt(n.S, t, S2); this.head(n.line, sty, S2[0] + L.x, S2[1], 0, L.a, { ...o, size: size * (1.05 + 0.08 * Math.sin(this.time * 30)) }); } else if (n.state === 0) this.head(n.line, sty, x, w, V, al, { ...o, dim: clamp(1 + v * 6, 0, 1) }); continue; }
        if (n.state !== 0 && kind !== 'scan') continue; if (n.state !== 0 && t > n.t) continue;
      }
      if (n.state === 3) { al *= clamp(1 - (t - n.hitT) / 0.2, 0, 1) * 0.35; } else if (v < 0 && kind === 'plane') al *= clamp(1 + v * 4, 0, 1);
      if (al < 0.01) continue; this.head(n.line, sty, x, w, V, al, o);
    }
  }
  posAt(rt, n, t) { return rt.scrolls[n.layer].pos(t); }
  relay(line, sty, it, v, al, o) {
    const k = sty.l.relay; if (k === 'none') return; const st = this.st, r = st.noteH * 0.34 * o.size; let X, Y, W = 1;
    if (st.st.kind === 'ring') { const a = (st.st.ringStart + (st.st.ringSweep * (it.x + it.w / 2)) / st.st.lanes) * RAD, R = st.ringR(v); X = R * Math.cos(a); Y = R * Math.sin(a); } else if (st.st.kind === 'scan') { X = st.xpx(it.x + it.w / 2); Y = lerp(st.top, st.bot, v); } else { X = st.xpx(it.x + it.w / 2); Y = -(1 + st.k) * st.H * v; W = st.wv(v); }
    this.set(k === 'dot' ? SH.CIRCLE : SH.DIAMOND, 0, 0, 0.9, 0.4, sty.c, al, WHITE); this.quadL(line, X, Y, W, r, r, padOf(r) * 0.6);
  }
  scanBodies(vis, s, lay) {
    const st = this.st, rt = s.rt, b = this.b;
    for (const n of vis) {
      if (!n.long) continue; const sty = this.styles.get(n.d.id), al = lay[n.layer].a * (n.state === 3 ? 0.3 : 1); if (!sty) continue; const S = n.S, m = S.length / 4, hw = st.noteH * 0.5 * sty.l.body.w; let pX = 0, pY = 0, have = false;
      const t0 = Math.max(n.t, s.t), steps = Math.max(2, Math.ceil((n.t1 - t0) / 0.03)); if (n.t1 <= t0) continue;
      this.set(SH.QUAD, 0, 0, 0, 0, sty.body, sty.l.body.alpha * al);
      for (let i = 0; i <= steps; i++) { const tt = t0 + ((n.t1 - t0) * i) / steps; sampleAt(S, tt, S2); const bt = rt.timing.tick(tt) / 1920 / st.st.scanBeats, f = ((bt % 2) + 2) % 2, sy = f < 1 ? 1 - f : f - 1, X = st.xpx(S2[0] + S2[1] / 2), Y = lerp(st.top, st.bot, sy); if (have) { const dx = X - pX, dy = Y - pY, L = Math.hypot(dx, dy); if (L > 0.5) { this.quadL(n.line, (X + pX) / 2, (Y + pY) / 2, 1, L / 2 + 0.4, hw, 0, Math.atan2(dy, dx)); } } pX = X; pY = Y; have = true; }
    }
  }
  panelNote(n, sty, s, v, al, size) {
    const st = this.st, c = st.cellPos(n.x), r = st.noteH / 2, t = s.t, col = sty.c;
    const p = clamp(1 - v, 0, 1);
    if (n.state === 3) al *= clamp(1 - (t - n.hitT) / 0.2, 0, 1) * 0.4; else if (v < 0 && !n.long) al *= clamp(1 + v * 3, 0, 1);
    this.set(SH.BOX, 0, r * 0.18, 0, 0, col, al * (0.12 + 0.2 * p)); this.quadL(n.line, c[0], c[1], 1, r, r, 1);
    if (n.long && t >= n.t) { const q = clamp((t - n.t) / (n.t1 - n.t), 0, 1), k = r * (1 - q); this.set(SH.BOX, 0, k * 0.2, 0.5, 0.4, n.holding ? WHITE : col, al * (n.holding ? 0.95 : 0.5), col); this.quadL(n.line, c[0], c[1], 1, k, k, 4); return; }
    if (n.long) { this.set(SH.BOX, 0, r * 0.18, 1, 0, col, al * 0.25); this.quadL(n.line, c[0], c[1], 1, r * 0.98, r * 0.98, 1); }
    const e = r * Math.max(0.02, p * p * 0.35 + p * 0.65) * Math.min(1.15, size); this.set(SH.BOX, 0, e * sty.l.round * 0.6, sty.l.edge, sty.l.glow * p, col, al, sty.c2); this.quadL(n.line, c[0], c[1], 1, e, e, padOf(e) * 0.4);
    if (v < 0.35) { const g = r * (1 + Math.max(0, v) * 1.2); this.set(SH.BOX, 0, g * 0.18, 1, 0, WHITE, 0); }
  }

  // ---- 効果 ----
  /** 判定が出た場所に効果を出す。 */
  hit(n, it, tier, t, x = it.x, w = it.w) {
    const sty = this.styles.get(n.d.id), T = this.tiers[tier]; if (!sty || n.d.fx === 'none') return;
    this.fxs.push({ line: n.line, x, w, t0: this.time, tier, top: tier === 0, c: sty.c, k: n.d.fx, s: n.d.fxSize * (it.kind === 'tick' ? 0.45 : it.kind === 'relay' ? 0.7 : 1), small: it.bin, sy: it.sy, tc: T.c });
    if (this.fxs.length > 70) this.fxs.shift();
    if (it.bin || this.quality < 1 || tier > 1) return;
    const p = this.where(n.line, x + w / 2, it.sy); if (!p) return;
    const hw = this.st.st.kind === 'plane' ? ((this.st.lx(x + w) - this.st.lx(x)) * this.st.cross) / 2 : this.st.noteH * 0.4, m = tier === 0 ? 9 : 5;
    for (let i = 0; i < m && this.parts.length < 400; i++) { const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.2, v = 120 + Math.random() * 380; this.parts.push({ x: p[0] + (Math.random() - 0.5) * hw * 1.6, y: p[1], vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: 0, l: 0.25 + Math.random() * 0.35, r: 1.5 + Math.random() * 3, c: i % 3 === 0 ? WHITE : i % 3 === 1 ? sty.c : this.C[(Math.random() * 3) | 0] }); }
  }
  where(line, u, sy) { const st = this.st; if (!st) return null; const k = st.st.kind; st.project(line, u, k === 'scan' ? sy : 0, 0, P); return [P[0] / P[2], P[1] / P[2]]; }
  effects(s) {
    const st = this.st, dt = s.dt, kind = st.st.kind; let k = 0;
    for (const f of this.fxs) {
      const a = this.time - f.t0; if (a > 0.5) continue; this.fxs[k++] = f; const p = a / (f.small ? 0.24 : 0.34); if (p >= 1) continue;
      const q = 1 - p, eo = 1 - q * q * q, col = f.c; let X, Y = 0, hw, hh = st.noteH * 0.5, rot = 0;
      if (kind === 'plane') { X = st.xpx(f.x + f.w / 2); hw = ((st.lx(f.x + f.w) - st.lx(f.x)) * st.cross * st.laneMul) / 2; } else if (kind === 'ring') { const an = (st.st.ringStart + (st.st.ringSweep * (f.x + f.w / 2)) / st.st.lanes) * RAD; X = Math.cos(an) * st.rad; Y = Math.sin(an) * st.rad; hw = hh; rot = an + Math.PI / 2; } else if (kind === 'panel') { const c = st.cellPos(f.x); X = c[0]; Y = c[1]; hw = hh; } else { X = st.xpx(f.x + f.w / 2); Y = lerp(st.top, st.bot, f.sy); hw = hh; }
      const S = f.s, bar = kind === 'plane';
      if (bar && !f.small) { const PH = st.R.h * 0.3 * S; this.set(SH.BEAM, 0.9, 1.7, 0.25, 0, f.top ? [lerp(col[0], 1, 0.4), lerp(col[1], 1, 0.4), lerp(col[2], 1, 0.4)] : col, 0.34 * q * q); this.quadL(f.line, X, -PH / 2, 1, hw * (1 + 0.05 * eo), PH / 2, 0); }
      if (f.k === 'plates' || f.k === 'ring') {
        const err = [0, 1.5, 5, 10, 14][Math.min(4, f.tier)] * (st.cross / 700 + 0.4), d = err + Math.max(0, 1 - a / 0.075) * 15 * S;
        for (let i = 0; i < 3; i++) { const an = i * 2.094 + 0.5, ox = Math.cos(an) * d, oy = Math.sin(an) * d * 0.7; if (f.k === 'ring' || !bar) { const r = hh * (0.8 + 0.9 * eo) * S; this.set(SH.RING, 0.95, Math.max(1, r * 0.09 * q), 0, 0, this.C[i], q); this.quadL(f.line, X + ox, Y + oy, 1, r, r, 3); } else { const g = f.small ? 0.6 : 1, a1 = hw * (1 + 0.1 * eo * S), b1 = hh * (0.42 + 0.4 * eo) * S * g; this.set(SH.BOX, 0.95, b1, 0, 0.3, this.C[i], q * 0.8); this.quadL(f.line, X + ox, oy, 1, a1, b1, padOf(b1) * 0.5); } }
      }
      if (!f.small || f.k === 'dots') { const R = (hh * 2 + (bar ? Math.min(hw, hh * 5) * 0.35 : 0)) * S * (bar ? 1 : 0.85); this.set(SH.HALFTONE, 0.9, clamp(R * 0.13, 5, 13), q * (f.top ? 0.95 : 0.7), 0.25 + 0.7 * eo, f.top ? [lerp(col[0], 1, 0.35), lerp(col[1], 1, 0.35), lerp(col[2], 1, 0.35)] : col, 0.62); this.quadL(f.line, X, Y, 1, bar ? hw + R * 0.45 : R, R * (bar ? 0.85 : 1), 0); }
    }
    this.fxs.length = k;
    // つかんでいる間の火花
    if (s.judge && this.quality >= 1 && !s.paused) for (const n of s.judge.longs || []) if (n.holding && n.S) { if (Math.random() < dt * 38 && this.parts.length < 400) { sampleAt(n.S, s.t, S2); const p = this.where(n.line, S2[0] + S2[1] * Math.random(), kind === 'scan' ? s.scanY : 0); const c = this.styles.get(n.d.id)?.c || WHITE; if (p) this.parts.push({ x: p[0], y: p[1], vx: (Math.random() - 0.5) * 120, vy: -160 - Math.random() * 260, t: 0, l: 0.3 + Math.random() * 0.25, r: 1.5 + Math.random() * 2.2, c: Math.random() < 0.4 ? WHITE : c }); } }
    k = 0;
    for (const p of this.parts) { p.t += dt; if (p.t >= p.l) continue; this.parts[k++] = p; p.vy += 900 * dt; p.x += p.vx * dt; p.y += p.vy * dt; const q = 1 - p.t / p.l, r = p.r * (0.4 + q) + 2; this.set(SH.DOT, 0.9, 0.25, 0, 0, p.c, q); this.quadS(p.x, p.y, r, r); }
    this.parts.length = k;
  }
  /** 判定文字を出す。 */
  judgeText(tier, dt, show, at = null) {
    if (this.spec.hud.judgeAt === 'note' && at) { this.jts.push({ tier, dt, t0: this.time, fs: show, at }); if (this.jts.length > 24) this.jts.shift(); } else this.jt = { tier, dt, t0: this.time, fs: show };
  }

  /** コンボ数。ノーツの邪魔をしないよう、ノーツより奥に描く。 */
  comboHud(s) {
    const st = this.st, H = s.rt.spec.hud, sc = s.score, R = st.R, o = s.opts, u = Math.min(R.w, R.h) / 390, big = Math.min(1.5, Math.max(0.8, u)), T = this.time;
    if (!sc) return;
    const ring = st.st.kind === 'ring', cx = ring ? st.ax : lerp(R.x, R.x + R.w, H.comboX) + (st.vert && H.comboX === 0.5 ? st.ax - (R.x + R.w / 2) : 0), cy = ring ? st.ay - st.rad * 0.14 : R.y + R.h * (H.comboY + (o.comboY || 0));
    const co = sc.combo;
    if (co !== this.lastCombo) { if (co > (this.lastCombo || 0)) this.comboT = T; this.lastCombo = co; }
    if (co >= 3 && o.combo !== false) { const a = Math.max(0, 1 - (T - this.comboT) / 0.12), px = (st.portrait ? 60 : 56) * big * H.comboS * (o.comboS || 1) * (1 + a * 0.1), al = (o.comboA ?? 0.8); this.digits(co, cx, cy, px, { d: a * 5, a: al, c: sc.allTop ? [1, 0.95, 0.62] : WHITE }); this.text('COMBO', cx, cy + px * 0.72, 13 * big * H.comboS, { a: al * 0.85, res: 24 }); }
  }
  hud(s, beat) {
    const st = this.st, H = s.rt.spec.hud, sc = s.score, R = st.R, o = s.opts, big = Math.min(1.5, Math.max(0.8, Math.min(R.w, R.h) / 390)), T = this.time, ring = st.st.kind === 'ring';
    if (!sc) return;
    for (const j of this.jt ? [this.jt, ...this.jts] : this.jts) {
      const a = T - j.t0, L = 0.55;
      if (a < L) {
        const tr = this.tiers[j.tier], miss = j.tier === this.tiers.length - 1, jx = j.at ? j.at[0] : ring ? st.ax : R.x + R.w * H.judgeX + (st.vert && H.judgeX === 0.5 ? st.ax - (R.x + R.w / 2) : 0), jy = j.at ? j.at[1] : ring ? st.ay + st.rad * 0.42 : R.y + R.h * (H.judgeY + (o.judgeY || 0)), k = 1 + 0.16 * Math.max(0, 1 - a / 0.08), px = (j.at ? 20 : 30) * big * H.judgeS * (o.judgeS || 1) * k, al = clamp((L - a) / 0.18, 0, 1), base = miss ? 0 : [0, 1.6, 4, 7.5, 9, 10][Math.min(5, j.tier)] * big, d = base + (miss ? 0 : Math.max(0, 1 - a / 0.07) * 9 * big), y = miss ? jy + a * 14 : jy;
        if (d > 0.4) { const sg = j.dt < 0 ? 1 : -1; this.text(tr.name, jx - d * sg, y, px, { c: this.C[0], a: al * 0.85, add: 1, res: 46, shear: 0.16 }); this.text(tr.name, jx + d * sg, y + d * 0.35, px, { c: this.C[1], a: al * 0.85, add: 1, res: 46, shear: 0.16 }); }
        this.text(tr.name, jx, y, px, { c: tr.c, a: al * (miss ? 0.7 : 1), res: 46, shear: 0.16 });
        if (j.fs && !miss) { const e = j.dt < 0; this.text(e ? 'FAST' : 'SLOW', jx, y + px * 0.86, 13 * big, { c: e ? this.C[0] : this.C[1], a: al, res: 24 }); if (o.showMs) this.text((e ? '-' : '+') + Math.abs(j.dt * 1000).toFixed(0), jx, y + px * 1.36, 13 * big, { c: WHITE, a: al * 0.8, res: 34 }); }
      }
    }
    const V = st.view, sf = V.safe || { t: 0, r: 0, b: 0, l: 0 }, right = !(V.block && V.block.x > this.css[0] / 2 && V.block.w < this.css[0] * 0.6), top = R.y + Math.max(8, R.y ? 6 : sf.t + 6), ex = right ? this.css[0] - sf.r - 58 : sf.l + 58, al = right ? 1 : 0;
    if (H.score && o.score !== false) {
      const v = sc.score, str = String(v).padStart(String(sc.spec.score.max).length, '0'), px = 23 * Math.min(1.25, big);
      let lead = str.length - String(v).length; const adv = this.atlas.text('0', 34 * this.dpr, NUM_FONT).adv * (px / this.atlas.text('0', 34 * this.dpr, NUM_FONT).px) * 0.98; let X = ex - adv * str.length * al;
      for (const c of str) { this.text(c, X + adv / 2, top + px * 0.55, px, { a: lead-- > 0 ? 0.28 : 1, res: 34 }); X += adv; }
      const sw = adv * str.length;
      if (H.life && sc.spec.life.on) { const lw = sw, lh = 5, ly = top + px * 1.25 + 4, lx = ex - sw * al, r = clamp(sc.life / sc.spec.life.max, 0, 1), cl = sc.spec.life.clear / sc.spec.life.max; this.set(SH.QUAD, 0, 0, 0, 0, WHITE, 0.2); this.quadS(lx + lw / 2, ly, lw / 2, lh / 2); const c = r < 0.25 ? this.C[1] : r >= cl ? this.C[0] : this.C[2]; this.set(SH.QUAD, 0, 0, 0, 0, c, 1); if (r > 0) this.quadS(lx + (lw * r) / 2, ly, (lw * r) / 2, lh / 2); if (cl > 0.05 && cl < 1) { this.set(SH.QUAD, 0, 0, 0, 0, WHITE, 1); this.quadS(lx + lw * cl, ly, 1, lh); } }
    }
    if (s.progress != null) { const y = R.y + 1.5; this.set(SH.QUAD, 0, 0, 0, 0, WHITE, 0.16); this.quadS(R.x + R.w / 2, y, R.w / 2, 1.5); this.set(SH.QUAD, 0, 0, 0, 0, WHITE, 0.9); const pw = R.w * clamp(s.progress, 0, 1); if (pw > 0) this.quadS(R.x + pw / 2, y, pw / 2, 1.5); }
    if (s.banner) { const a = T - (this.bnT ??= T), k = Math.min(1, a / 0.16), px = Math.min(R.w * 0.105, 74 * big); this.set(SH.QUAD, 0, 0, 0, 0, [0, 0, 0], 0.55 * k); this.quadS(R.x + R.w / 2, R.y + R.h * 0.45, R.w / 2, px * 0.95 * k); this.plates(s.banner, R.x + R.w / 2, R.y + R.h * 0.45, px * (1.25 - 0.25 * k), 26 * (1 - k) + 1.5, { a: k, res: 64, shear: 0.14 }); } else this.bnT = null;
    if (s.label) this.text(s.label, right ? ex : ex, top + 56 * Math.min(1.25, big), 12, { align: al, a: 0.7, res: 24 });
  }
  /** 今のソフラン位置を先に計算しておく。 */
  prepare(s) { this.nowPos = s.rt.scrolls.map((c) => c.pos(s.t)); this.beatN = s.rt.timing.tick(s.t) / 1920; }

  /** メニューの背景(紙に3色のインク)。 */
  menu(o) {
    if (this.lost) return;
    const gl = this.gl; gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, this.cv.width, this.cv.height); this.time += o.dt;
    this.bg.draw({ style: 'paper', pw: this.cv.width, ph: this.cv.height, dpr: this.dpr, time: this.time, gs: o.gs || 7, colors: o.colors, shapes: this.bg.glide(o.shapes, o.dt), tone: o.tone, paper: o.paper });
  }
}
export { TAU };
