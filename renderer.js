// プレイ画面とメニュー背景の描画。
import { clamp, hexRgb, lerp, TAU } from '../core/util.js';
import { gradient } from '../core/grad.js';
import { sampleAt } from '../game/compile.js';
import { MOVE_VARS } from '../spec/model.js';
import { flashAt } from '../game/segs.js';
import { Atlas, Batch, padOf, Post, rgba, SH, SURF } from './gl.js';
import { Background } from './background.js';

export let NUM_FONT = 'italic 800 %px "Kanit","M PLUS 2","Hiragino Sans","Yu Gothic UI","Noto Sans JP",sans-serif';
const WEIGHT = { 'M PLUS 2': '800', Kanit: 'italic 800', BarlowC: 'italic 800', Exo2: 'italic 700', SairaC: '900', Titil: '900', Oxanium: '800', Chakra: '700', Goldman: '700', Squada: '400', Marcellus: '400', BodoniM: '800', SM: '800', WD: '400' };
/** 仕様で選んだ書体。'auto' は画面のデザインに合わせる。%px を大きさに置き換えて使う。 */
export const hudFont = (spec) => { const k = spec?.hud?.font; return WEIGHT[k] ? `${WEIGHT[k]} %px "${k}",${NUM_FONT.slice(NUM_FONT.indexOf('%px') + 4)}` : NUM_FONT; };
/** 数字と判定の書体。画面のデザインと仕様で決まる。 */
export const setNumFont = (f) => { NUM_FONT = f; };
const RAD = Math.PI / 180, WHITE = [1, 1, 1];
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a || 1e-9), 0, 1); return t * t * (3 - 2 * t); };
const P = [0, 0, 1], S2 = [0, 0], GQ = [0, 0, 0, 0];
/** 横長の形。ノーツの幅いっぱいに描く。 */
const BARS = new Set(['bar', 'block', 'pill', 'slab', 'blade', 'cut']);
const SHAPE = { bar: SH.BOX, block: SH.BOX, pill: SH.BOX, slab: SH.SLAB, blade: SH.BLADE, cut: SH.CUT, img: SH.BOX, circle: SH.CIRCLE, ring: SH.RING, diamond: SH.DIAMOND, hex: SH.HEX, arrow: SH.CHEV, square: SH.BOX, star: SH.STAR, heart: SH.HEART, tri: SH.TRI, plus: SH.PLUS, moon: SH.MOON, flower: SH.FLOWER, gear: SH.GEAR, drop: SH.DROP };
const SDF = new Set([SH.BOX, SH.CIRCLE, SH.DIAMOND, SH.RING, SH.HEX, SH.SLAB, SH.BLADE, SH.CUT, SH.STAR, SH.HEART, SH.TRI, SH.PLUS, SH.MOON, SH.FLOWER, SH.GEAR, SH.DROP]);
const BODY = { flat: 0, stripe: 1, dots: 2, core: 3, edge: 4, flow: 5, chev: 6, wave: 7, grid: 8, block: 9 };

function hueRot(c, deg) {
  const a = deg * RAD, cs = Math.cos(a), sn = Math.sin(a), k = 0.57735, d = (c[0] + c[1] + c[2]) * k * k * (1 - cs);
  return [clamp(c[0] * cs + k * (c[2] - c[1]) * sn + d, 0, 1), clamp(c[1] * cs + k * (c[0] - c[2]) * sn + d, 0, 1), clamp(c[2] * cs + k * (c[1] - c[0]) * sn + d, 0, 1)];
}

/** 当たったときの効果。beam=光の柱の高さ、p=[数, 形, 速さ, 落ち方, 寿命, 大きさ, 回り方, 上向きか]、draw=広がる図形。 */
const ringSet = (o, r0, r1, th) => { const r = o.hh * (r0 + (r1 - r0) * o.eo) * o.S * 1.5; o.Q(SH.RING, 0.95, Math.max(1, r * th * o.q), 0, 0, o.hot, o.q, o.X, o.Y, r, r, 3); };
const FX = {
  plates: { beam: 0.3, beamA: 0.34, p: [9, undefined, 380, 900, 0.45, 2.6], draw(o) { const d = [0, 1.5, 5, 10, 14][Math.min(4, o.f.tier)] * o.u + Math.max(0, 1 - o.a / 0.075) * 15 * o.S; for (let i = 0; i < 3; i++) { const an = i * 2.094 + 0.5, x = o.X + Math.cos(an) * d, y = o.Y + Math.sin(an) * d * 0.7; if (!o.bar) { const r = o.hh * (0.8 + 0.9 * o.eo) * o.S; o.Q(SH.RING, 0.95, Math.max(1, r * 0.09 * o.q), 0, 0, o.C[i], o.q, x, y, r, r, 3); } else { const h = o.hh * (0.42 + 0.4 * o.eo) * o.S * (o.small ? 0.6 : 1); o.Q(SH.BOX, 0.95, h, 0, 0.3, o.C[i], o.q * 0.8, x, y, o.hw * (1 + 0.1 * o.eo * o.S), h, padOf(h) * 0.5); } } } },
  ring: { beam: 0.22, beamA: 0.3, p: [5, undefined, 300, 900, 0.4, 2.4], draw(o) { ringSet(o, 0.7, 2.6, 0.12); if (!o.small) ringSet(o, 0.4, 1.7, 0.07); } },
  dots: { beam: 0.2, beamA: 0.25, draw(o) { const R = (o.hh * 2 + (o.bar ? Math.min(o.hw, o.hh * 5) * 0.35 : 0)) * o.S; o.Q(SH.HALFTONE, 0.9, clamp(R * 0.13, 5, 13), o.q * (o.f.top ? 0.95 : 0.7), 0.25 + 0.7 * o.eo, o.hot, 0.8, o.X, o.Y, o.bar ? o.hw + R * 0.45 : R, R * (o.bar ? 0.85 : 1)); } },
  burst: { beam: 0.34, beamA: 0.4, p: [14, undefined, 560, 1100, 0.45, 3], draw(o) { const r = (o.hw * 0.5 + o.hh * 2.6) * (0.55 + 0.6 * o.eo) * o.S; o.Q(SH.RAYS, 0.95, 22, 0.55 + 0.4 * o.eo, o.f.rnd, o.hot, o.q, o.X, o.Y, r, r, 0, 0, WHITE); if (!o.small) o.Q(SH.DOT, 0.95, 0, 0, 0, WHITE, o.q * o.q, o.X, o.Y, o.hw * 0.9 + o.hh, o.hh * 1.5); } },
  pillar: { beam: 0.75, beamA: 0.7, p: [8, undefined, 700, -200, 0.6, 2.4], draw(o) { o.Q(SH.LINE, 0.9, 1.6 * o.q, 1.2, 0.4, WHITE, o.q, o.X, o.Y, o.hw * (1 + 0.35 * o.eo), 16 * o.S); } },
  shock: { beam: 0.12, beamA: 0.25, p: [4, undefined, 320, 700, 0.35, 2.4], draw(o) { const r = (o.hw * 0.55 + o.hh * 2.4) * (0.4 + 0.9 * o.eo) * o.S; o.Q(SH.SHOCK, 0.85, 0.94, 0.5 * o.q + 0.06, 0, o.hot, o.q * 0.9, o.X, o.Y, r * (o.bar ? 1.5 : 1), r * (o.bar ? 0.62 : 1)); } },
  shard: { beam: 0.2, beamA: 0.35, p: [13, SH.TRI, 520, 1250, 0.6, 6.5, 14], draw(o) { if (o.p < 0.4) o.Q(SH.BOX, 0.9, 3, 1, 0.8, o.hot, 1 - o.p * 2.5, o.X, o.Y, o.bar ? o.hw * (1 + 0.06 * o.eo) : o.hh * 1.2, o.hh * (o.bar ? 0.6 : 1.2), 8); } },
  petal: { beam: 0.2, beamA: 0.22, p: [12, SH.PETAL, 330, 190, 1.0, 8, 7], draw(o) { ringSet(o, 0.5, 2, 0.06); } },
  bubble: { beam: 0.1, beamA: 0.2, p: [11, SH.RING, 260, -260, 0.9, 7, 0], draw(o) { ringSet(o, 0.6, 1.9, 0.1); } },
  star: { beam: 0.26, beamA: 0.3, p: [12, SH.STAR, 480, 700, 0.75, 7, 9], draw(o) { const r = o.hh * 2.6 * (0.6 + 0.6 * o.eo) * o.S; o.Q(SH.STAR, 0.8, 0, 0, 0.5, o.hot, o.q * 0.8, o.X, o.Y, r, r, padOf(r), o.a * 3); } },
  note: { beam: 0.22, beamA: 0.3, p: [5, SH.GLYPH, 380, 240, 0.9, 8, 0], draw(o) { ringSet(o, 0.5, 2.1, 0.08); } },
  pixel: { beam: 0.24, beamA: 0.35, p: [16, SH.BOX, 520, 1300, 0.55, 5, 0], draw(o) { const s = o.hh * (1.1 + 2.0 * Math.round(o.eo * 4) / 4) * o.S; o.Q(SH.BOX, 0.7, 0, 1, 0, [0, 0, 0], 0, o.X, o.Y, 1, 1); for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) o.Q(SH.QUAD, 0.8, 0, 0, 0, o.hot, o.q, o.X + i * (s + (o.bar ? o.hw * 0.5 : 0)), o.Y + j * s, 4 * o.S * (0.5 + o.q), 4 * o.S * (0.5 + o.q)); } },
  bolt: { beam: 0.3, beamA: 0.3, p: [6, undefined, 620, 500, 0.3, 2.4], draw(o) { const n = o.small ? 1 : 3; for (let i = 0; i < n; i++) { const H = o.hh * (5 + i * 1.5) * o.S, r = o.f.rnd + i * 7 + Math.floor(o.a * 26); o.Q(SH.BOLT, 0.9, 0.9, 0, r, o.hot, o.q, o.X + (n > 1 ? (i - 1) * Math.min(o.hw * 0.7, o.hh * 3) : 0), o.Y - (o.bar ? H * 0.8 : 0), o.hh * 1.5, H, 0, o.bar ? 0 : i * 2.1); } o.Q(SH.LINE, 0.9, 1.5, 1, 0.3, WHITE, o.q, o.X, o.Y, o.bar ? o.hw : o.hh, 13); } },
  cross: { beam: 0.16, beamA: 0.3, p: [4, undefined, 360, 500, 0.35, 2.4], draw(o) { const L1 = (o.hw + o.hh * 5) * (0.6 + 0.6 * o.eo) * o.S; o.Q(SH.LINE, 0.95, 1.8 * o.q, 1.1, 0.95, WHITE, o.q, o.X, o.Y, L1, 12, 0, 0, o.hot); o.Q(SH.LINE, 0.95, 1.8 * o.q, 1.1, 0.95, WHITE, o.q, o.X, o.Y, o.hh * 5 * o.S, 12, 0, Math.PI / 2, o.hot); } },
  ink: { beam: 0, beamA: 0, p: [18, SH.DROP, 520, 1500, 0.55, 5, 0], draw(o) { const r = o.hh * (1.4 + 1.6 * o.eo) * o.S; for (let i = 0; i < 5; i++) { const an = o.f.rnd + i * 1.257, d = r * (0.5 + 0.35 * Math.sin(o.f.rnd * 3 + i * 5)); o.Q(SH.CIRCLE, 0.2, 0, 0, 0, o.col, o.q * 0.85, o.X + Math.cos(an) * d * (o.bar ? 1.6 : 1), o.Y + Math.sin(an) * d * 0.7, r * (0.22 + 0.1 * (i % 3)), r * (0.22 + 0.1 * (i % 3)), 1); } } },
  firework: { beam: 0.4, beamA: 0.3, p: [22, undefined, 640, 620, 0.7, 2.6, 0, 0], draw(o) { ringSet(o, 0.4, 3, 0.05); } },
  square: { beam: 0.18, beamA: 0.28, p: [5, SH.BOX, 340, 800, 0.5, 5, 9], draw(o) { for (let i = 0; i < (o.small ? 1 : 2); i++) { const s = o.hh * (1 + (1.6 + i) * o.eo) * o.S; for (const [dx, dy, w, h] of [[0, -1, 1, 0], [0, 1, 1, 0], [-1, 0, 0, 1], [1, 0, 0, 1]]) { const e = Math.max(1.2, 3.2 * o.q); o.Q(SH.QUAD, 0.9, 0, 0, 0, i ? o.C[1] : o.hot, o.q, o.X + dx * s, o.Y + dy * s, w ? s : e, h ? s : e, 0, 0); } } } },
};
export const FX_LIST = [['burst', '火花'], ['pillar', '光の柱'], ['shock', '衝撃波'], ['ring', '輪'], ['shard', '破片'], ['bolt', '稲妻'], ['star', '星くず'], ['petal', '花びら'], ['bubble', '泡'], ['note', '音符が舞う'], ['firework', '花火'], ['cross', '十字の閃光'], ['square', '四角の波紋'], ['pixel', 'ドット絵'], ['ink', 'しぶき'], ['plates', '色ズレ'], ['dots', '網点'], ['none', 'なし']];

export class Renderer {
  constructor(canvas, o = {}) {
    this.cv = canvas; this.lost = false; this.o = o;
    const gl = (this.gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance', desynchronized: !!o.lowLatency, preserveDrawingBuffer: !!o.keep }));
    if (!gl) throw new Error('WebGL2 が使えません');
    this.css = [300, 150]; this.dpr = 1; this.quality = 1; this.time = 0;
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.lost = true; });
    canvas.addEventListener('webglcontextrestored', () => { this.lost = false; this.init(); this.looks = new WeakMap(); this.resize(...this.css, this.dpr); if (this.spec) this.setSpec(this.spec, true); });
    this.looks = new WeakMap(); this.user = {}; this.userK = '{}'; this.ga = 1; this.lows = new Map(); this.beamsOf = new Map(); this.mk = 1;
    this.init(); this.parts = []; this.fxs = []; this.jt = null; this.jts = []; this.comboT = -9;
  }
  init() { const gl = this.gl; gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); this.b = new Batch(gl); this.atlas = new Atlas(gl, 2048); this.bg = new Background(gl); this.post = null; }
  resize(w, h, dpr) {
    this.css = [w, h]; this.dpr = dpr;
    const a = Math.max(1, Math.round(w * dpr)), b = Math.max(1, Math.round(h * dpr));
    if (this.cv.width !== a || this.cv.height !== b) { this.cv.width = a; this.cv.height = b; }
  }

  // ---- 仕様に合わせた色の準備 ----
  /** 遊ぶ人が選んだ色({lane,line,rail,div,c1,c2,c3,combo,score,life})。空なら仕様の色。 */
  setUser(u) { const k = JSON.stringify(u || {}); if (k === this.userK) return; this.userK = k; this.user = u || {}; this.looks = new WeakMap(); const sp = this.spec; this.spec = null; if (sp) this.setSpec(sp); }
  setSpec(spec, force) {
    if (this.spec === spec && !force) return; let L = force ? null : this.looks.get(spec); if (!L) { L = this.makeLook(spec); this.looks.set(spec, L); }
    this.spec = spec; Object.assign(this, L);
  }
  makeLook(spec) {
    const U = this.user, lk = { ...spec.look }, paper = lk.theme === 'paper'; for (const k of ['c1', 'c2', 'c3', 'lane', 'rail', 'line']) if (U[k]) lk[k] = U[k];
    const ink = (h) => { const c = hexRgb(h); return paper ? [1 - c[0], 1 - c[1], 1 - c[2]] : c; }, or = (h) => (h ? ink(h) : WHITE), styles = new Map();
    for (const n of spec.notes) {
      const l = n.look, c = ink(l.color), c2 = l.color2 ? ink(l.color2) : c.map((v) => v * 0.62);
      styles.set(n.id, { l, c, c2, body: l.body.color ? ink(l.body.color) : c, img: null, src: l.img });
      if (l.img) { const im = new Image(); im.onload = () => { const q = styles.get(n.id); if (q && q.src === l.img) q.img = this.atlas.image(n.id + l.img.length + l.img.slice(-24), im); }; im.src = l.img; }
    }
    const tiers = spec.judge.tiers.map((t) => ({ ...t, c: ink(t.color) })); if (paper) tiers.forEach((t) => { if (t.color === '#ffffff') t.c = WHITE; });
    if (lk.bg === 'image') this.bg.image(lk.bgImg);
    return { nf: hudFont(spec), ink, paper, lk, C: [ink(lk.c1), ink(lk.c2), ink(lk.c3)], styles, tiers, laneC: spec.stage.colors.map((c) => (c ? ink(c) : null)), laneBg: paper && !U.lane ? [0, 0, 0] : ink(lk.lane), railC: lk.rail === '#ffffff' ? WHITE : ink(lk.rail), lineC: lk.line === '#ffffff' ? WHITE : ink(lk.line), divC: or(U.div), barC: or(U.bar), comboC: U.combo ? ink(U.combo) : null, scoreC: or(U.score), lifeC: U.life ? ink(U.life) : null, flickC: ink('#ff3d9a'), flickC2: ink('#b01560') };
  }
  /** 区間 q(舞台・譜面・判定の組)を描く準備をする。 */
  use(q, t) { this.st = q.stage; this.setSpec(q.rt.spec); if (t !== undefined) q.np = q.rt.scrolls.map((c) => c.pos(t)); this.nowPos = q.np; this.beamV = this.beamsOf.get(q.rt) || (this.beamsOf.set(q.rt, []), this.beamsOf.get(q.rt)); this.ga = q.a ?? 1; }
  /** 使う文字を先に作っておき、プレイ中の引っかかりを防ぐ。 */
  prewarm(texts = []) {
    if (this.atlas.full) this.atlas.reset(); this.nf = hudFont(this.spec); this.bg.ensure(this.spec.look.bg);
    const k = this.dpr, big = Math.round(96 * Math.min(2, k));
    for (const c of '0123456789.%+-,') { this.atlas.text(c, big, this.nf); this.atlas.text(c, Math.round(34 * k), this.nf); }
    for (const t of this.tiers) this.atlas.text(t.name, Math.round(46 * k), this.nf);
    for (const t of ['FAST', 'SLOW', 'COMBO', 'AUTO', 'READY', 'FULL COMBO', 'ALL ' + this.tiers[0].name]) this.atlas.text(t, Math.round(24 * k), this.nf);
    for (const t of texts) this.atlas.text(t.s, Math.round(40 * k * Math.min(2, t.size)), this.nf);
  }
  reset() { this.fxs.length = 0; this.parts.length = 0; this.beamsOf.clear(); this.lows.clear(); this.jt = null; this.jts = []; this.comboT = -9; }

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
  set(shape, add, a, b, c, c1, a1, c2 = c1, a2 = a1) { if (this.ga < 1) { a1 *= this.ga; a2 *= this.ga; } if (SDF.has(shape)) b = (this.sf || 0) + clamp(b, 0, 1) * 0.98; this.b.setPar(shape + clamp(add, 0, 0.98) * 0.5, a, b, c, 1, 1, rgba(c1[0], c1[1], c1[2], a1), rgba(c2[0], c2[1], c2[2], a2)); }

  // ---- 文字 ----
  text(s, x, y, px, o = {}) {
    const { align = 0.5, c = WHITE, a = 1, add = 0, font = this.nf || NUM_FONT, shear = 0, sx = 1, res = px } = o;
    const g = this.atlas.text(String(s), res * this.dpr, font), k = px / g.px, w = g.w * k, h = g.h * k, X = x - g.adv * k * align * sx - g.ox * k * sx;
    this.set(SH.GLYPH, add, 0, 0, 0, c, a); const b = this.b; b.hx = 1; b.hy = 1;
    const t = y - h / 2, bt = y + h / 2, st = shear * h * 0.5;
    b.v(X + st, t, 1, g.u0, g.v0); b.v(X + w * sx + st, t, 1, g.u1, g.v0); b.v(X + w * sx - st, bt, 1, g.u1, g.v1); b.v(X - st, bt, 1, g.u0, g.v1);
    return g.adv * k * sx;
  }
  /** 頂点ごとに色を変えるときの色。区間の濃さも掛ける。 */
  ca(c, a) { return rgba(c[0], c[1], c[2], a * this.ga); }
  /** 3版をずらして重ねた文字。d がズレ幅(px)。 */
  plates(s, x, y, px, d, o = {}) {
    const a = o.a ?? 1;
    if (d > 0.35) { this.text(s, x - d, y + d * 0.3, px, { ...o, c: this.C[0], a: a * 0.9, add: 1 }); this.text(s, x + d, y - d * 0.3, px, { ...o, c: this.C[1], a: a * 0.9, add: 1 }); this.text(s, x + d * 0.3, y + d, px, { ...o, c: this.C[2], a: a * 0.6, add: 1 }); }
    this.text(s, x, y, px, o);
  }
  digits(n, x, y, px, o = {}) {
    const s = String(n), res = o.res || 96, adv = this.atlas.text('0', res * this.dpr, this.nf).adv * (px / this.atlas.text('0', res * this.dpr, this.nf).px) * 0.98, w = adv * s.length, al = o.align ?? 0.5;
    let X = x - w * al; for (const ch of s) { this.plates(ch, X + adv / 2, y, px, o.d || 0, { ...o, align: 0.5, res }); X += adv; }
    return w;
  }

  // ---- ノーツ ----
  /** ノーツ1つの頭。ローカル座標で描くので、どの舞台の形でも使える。 */
  head(line, sty, x, w, v, al, o) {
    const st = this.st, kind = st.st.kind, l = sty.l, size = o.size, dim = o.dim || 1, c = o.hue ? hueRot(o.c || sty.c, o.hue) : o.c || sty.c, c2 = o.c ? o.c.map((q) => q * 0.62) : o.hue ? hueRot(sty.c2, o.hue) : sty.c2;
    const barLike = BARS.has(l.shape) || (l.shape === 'img' && !sty.img), round = l.shape === 'pill' ? 99 : l.round * 2;
    let X, Y, W = 1, hw, hh, R = 0, rot = o.rot * RAD, sc = 1, x0 = 0, x1 = 0;
    if (kind === 'ring') {
      const u = x + w / 2, a = (st.st.ringStart + (st.st.ringSweep * u) / st.st.lanes) * RAD; sc = st.scaleAt(v); R = st.ringR(v) + o.dy; X = R * Math.cos(a); Y = R * Math.sin(a);
      hh = (st.noteH * l.h * size * sc) / 2 * (barLike ? 0.42 : 1); hw = barLike ? hh * 2 : hh; if (!barLike || o.rot) rot += a + Math.PI / 2;
      if (barLike) { this.sf = SURF[l.surf] || 0; this.set(SHAPE[l.shape] || SH.BOX, 0, hh * round, l.edge, l.glow, c, al * dim, c2); this.sf = 0; const g = 0.06, j = 0.07 * (this.lk.gap ?? 1); this.arc(line, x + g + (o.jl ? j : 0), x + w - g - (o.jr ? j : 0), R, hh, padOf(hh)); }
    } else if (kind === 'panel') { const p = st.cellPos(x); X = p[0] + o.dx; Y = p[1] + o.dy; hw = hh = (st.noteH * l.h * size) / 2; } else {
      if (kind === 'scan') { X = st.xpx(x + w / 2) + o.dx; Y = lerp(st.top, st.bot, v) + o.dy; hh = (st.noteH * l.h * size) / 2; hw = barLike ? ((st.lx(x + w) - st.lx(x)) * st.cross) / 2 : hh; } else {
        W = st.wv(v); const gu = this.lk.gap ?? 1, g0 = Math.min(3, st.cross * 0.004), gj = gu > 0 ? Math.max(g0, clamp(st.noteH * 0.13, 2.5, 8) * gu, 1.5 * W * Math.min(1, gu)) : g0, mxg = Math.max(0, (st.xpx(x + w) - st.xpx(x)) * 0.3); x0 = st.xpx(x) + Math.min(mxg, o.jl ? gj : g0) + o.dx; x1 = st.xpx(x + w) - Math.min(mxg, o.jr ? gj : g0) + o.dx; X = (x0 + x1) / 2; Y = -(1 + st.k) * st.H * v + o.dy; hw = Math.max(1, (x1 - x0) / 2); hh = (st.noteH * l.h * size) / 2 * (l.shape === 'block' ? 1.5 : 1);
        if (!barLike) hw = hh = Math.min(hh, st.st.lanes > 2 ? hw * 1.2 : 1e9);
      }
    }
    const pad = padOf(hh);
    if (kind === 'ring' && barLike) { /* 済 */ } else if (l.shape === 'img' && sty.img) {
      const g = sty.img, H = hh * 1.6, WW = barLike || hw > hh ? hw : H * g.ratio; this.set(SH.IMAGE, 0, 0, 0, 0, WHITE, al * dim); this.imgQuad(line, X, Y, W, Math.max(WW, hw), H, rot, g);
    } else {
      const sh = SHAPE[l.shape] || SH.BOX; this.sf = SURF[l.surf] || 0;
      if (sh === SH.CHEV) this.set(sh, 0, 0, 0, 0, c, al * dim, WHITE); else this.set(sh, 0, sh === SH.RING ? hh * 0.2 : hh * round, l.edge, l.glow, c, al * dim, c2); this.sf = 0;
      if (kind === 'plane' && barLike && !rot) this.quadP(line, x0, x1, v, hh, pad); else this.quadL(line, X, Y, W, hw, hh, pad, rot);
    }
    if (al * dim < 0.12) return;
    if ((o.jl || o.jr) && kind === 'plane' && barLike && !rot && hw > hh * 1.1 && (this.lk.gap ?? 1) > 0) { const e = Math.max(1, hh * 0.13), y = hh * 0.8; for (const [on, xx] of [[o.jl, x0 + e * 2.4], [o.jr, x1 - e * 2.4]]) if (on) { this.set(SH.BOX, 0, e, 0, 0, WHITE, al * dim * 0.95); this.quadP(line, xx - e, xx + e, v, y, 1); } } // 隣り合う端に、ふちと同じ傾きの線を入れて、2つに見せる
    if (l.core !== 'none') this.core(line, l.core, X, Y, W, barLike && kind === 'ring' ? hh * 3 : hw, hh, rot, al * dim, c, barLike, l.coreS ?? 1, kind === 'plane' && barLike && !rot ? v : null);
    if (l.icon !== 'none') this.icon(line, l.icon, X, Y, W, hw, hh, kind === 'ring' && !o.rot ? rot : 0, al * dim, c, o.dir, (l.iconS ?? 1) * this.mk);
  }
  imgQuad(line, X, Y, W, hw, hh, rot, g) { const st = this.st, b = this.b; b.hx = hw; b.hy = hh; const rx = Math.cos(rot), ry = Math.sin(rot); for (let i = 0; i < 4; i++) { const u = i === 0 || i === 3 ? -hw : hw, v = i < 2 ? -hh : hh; st.loc(line, X + u * rx - v * ry, Y + u * ry + v * rx, W, P); b.v(P[0], P[1], P[2], u < 0 ? g.u0 : g.u1, v < 0 ? g.v0 : g.v1); } }
  /** 頭の中の印。pv は、奥行きのあるレーンで横長のノーツを描くときの位置(ふちと同じ傾きにする)。 */
  core(line, k, X, Y, W, hw, hh, rot, al, c, bar, z = 1, pv = null) {
    if (z !== 1 && k !== 'line' && k !== 'plates' && k !== 'ends') hh *= z;
    if (k === 'star' || k === 'tri') { this.set(k === 'star' ? SH.STAR : SH.TRI, 0, 0, 0, 0, WHITE, al); this.sf = 0; const q = hh * (bar ? 1.05 : 0.62); this.quadL(line, X, Y, W, q, q, 2, rot); } else if (k === 'split') { this.set(SH.QUAD, 0, 0, 0, 0, [0.02, 0.03, 0.06], al * 0.85); const e = bar ? Math.max(2, hh * 0.22) : hh * 0.16; if (pv !== null) this.quadP(line, X - e, X + e, pv, hh, 0); else this.quadL(line, X, Y, W, e, hh, 0, rot); } else if (k === 'ends') { const e = Math.max(1.5, hh * 0.2 * z), y = hh * Math.min(0.95, 0.62 * z), r = hw - Math.max(3, hh * 0.45); for (const q of [-r, r]) { this.set(SH.BOX, 0, 2, 0, 0, WHITE, al * 0.95); if (pv !== null) this.quadP(line, X + q - e, X + q + e, pv, y, 1.5); else this.quadL(line, X + q * Math.cos(rot), Y + q * Math.sin(rot), W, e, y, 1.5, rot); } } else if (k === 'line') { this.set(SH.BOX, 0, 9, 0, 0, WHITE, al * 0.95); this.quadL(line, X, Y, W, Math.min(hw * 0.92, hw * 0.7 * Math.sqrt(z)), Math.max(0.8, hh * 0.17 * z), 1.5, rot); } else if (k === 'dot') { this.set(SH.CIRCLE, 0, 0, 0, 0, WHITE, al); this.quadL(line, X, Y, W, hh * 0.45, hh * 0.45, 2, rot); } else if (k === 'double') {
      this.set(SH.CIRCLE, 0, 0, 0, 0, WHITE, al); for (const q of [-0.5, 0.5]) this.quadL(line, X + (bar ? hw * q * Math.cos(rot) : 0), Y + (bar ? hw * q * Math.sin(rot) : hh * q), W, hh * 0.5, hh * 0.5, 2, rot);
    } else if (k === 'diamond') { const r = Math.min(hh * 1.7, Math.max(hh * 0.72, hw * 0.8)); this.set(SH.DIAMOND, 0, 0, 0.9, 0.25, c, al, WHITE); this.quadL(line, X, Y, W, r, r, padOf(r) * 0.4, rot); } else if (k === 'ring') { this.set(SH.RING, 0, hh * 0.07, 0, 0, WHITE, al * 0.95); this.quadL(line, X, Y, W, hh * 0.6, hh * 0.6, 2, rot); this.set(SH.CIRCLE, 0, 0, 0, 0, WHITE, al * 0.95); this.quadL(line, X, Y, W, hh * 0.18, hh * 0.18, 2, rot); } else if (k === 'cross') { this.set(SH.CROSS, 0, hh * 0.2, 0, 0, WHITE, al * 0.9); this.quadL(line, X, Y, W, hh * 0.8, hh * 0.8, 1, rot); } else if (k === 'plates') {
      const t = Math.max(1, hh * 0.16); for (let i = 0; i < 3; i++) { this.set(SH.BOX, 0, 9, 0, 0, this.C[i], al); this.quadL(line, X, Y + (i - 1) * hh * 0.5, W, hw * 0.78, t, 1.5, rot); }
    }
  }
  icon(line, k, X, Y, W, hw, hh, rot, al, c, dir, z = 1) {
    if (z <= 0.01) return; const S = clamp(hw * 0.62, this.st.noteH * 0.5, this.st.noteH * 1.05) * z, an = k === 'flick', ang = (dir == null ? (k === 'down' ? 90 : -90) : dir) * RAD + rot, dx = Math.cos(ang), dy = Math.sin(ang), ph = an ? (this.time * 1.9) % 1 : 0.5, n = an ? 3 : 1, r = ang + Math.PI / 2;
    const step = S * 0.62, base = (dir == null || an) ? hh * (Math.abs(dy) > 0.5 || rot ? 1.1 : 0) + S * 0.55 : 0, bx = X + (Math.abs(dy) > 0.5 || rot ? dx * base : dx * hw * 0.25), by = Y + (Math.abs(dy) > 0.5 || rot ? dy * base : -hh * 1.1 - S * 0.5);
    for (let i = 0; i < n; i++) { const q = (i + ph) / n, a = an ? Math.sin(Math.PI * Math.min(1, q * 1.15)) : 1; if (a <= 0.02) continue; this.set(SH.CHEV, 0, 0, 0, 0, WHITE, al * a, c, al * a); this.quadL(line, bx + dx * (q - 0.3) * step * n * 0.8, by + dy * (q - 0.3) * step * n * 0.8, W, S * 0.9, S * 0.58, 1.5, r); }
  }

  /** 帯の色を時刻から求める関数。種類の色が変わらない間は使い回す。 */
  gradOf(n, sty, c) { if (n.gk !== sty) { n.gk = sty; n.gf = gradient(n.grad, c && !sty.l.body.color ? c : sty.body, this.ink); } return n.gf; }
  /** 長いノーツの帯。 */
  body(n, sty, s, nowPos, al, o) {
    const st = this.st, kind = st.st.kind, S = n.S, m = S.length / 4, l = sty.l.body, k = n.spd / s.travel, col = o.hue ? hueRot(o.c && !sty.l.body.color ? o.c : sty.body, o.hue) : o.c && !sty.l.body.color ? o.c : sty.body, act = n.holding;
    const a = l.alpha * al * (o.dim || 1);
    this.set(SH.BODY, act ? 0.25 : 0, BODY[l.style] || 0, l.edge > 0 ? 1.4 : 0, act ? 0.32 + 0.14 * Math.sin(this.time * 20) : 0, col, a, [lerp(col[0], 1, 0.55), lerp(col[1], 1, 0.55), lerp(col[2], 1, 0.55)], l.edge * al * (o.dim || 1));
    const b = this.b, c1 = b.c1, c2 = b.c2, G = n.grad ? this.gradOf(n, sty, o.c) : null, ga = al * (o.dim || 1) * Math.min(1, this.ga); b.hx = 40; b.hy = 1; // G: 色や濃さが途中で変わる帯
    let have = false, pv = 0, lx = 0, ly = 0, lw = 1, rx = 0, ry = 0, rw = 1, py = 0;
    const narrow = l.w, fadeA = (v) => this.fade(v);
    const put = (t, pos, x, w) => {
      let v; const cx = x + w / 2 + o.dxu, hwu = (w / 2) * narrow; let ax, ay, aw, bx, by, bw, yl;
      if (kind === 'plane') { v = (pos - nowPos) * k; const W = st.wv(v), Y = -(1 + st.k) * st.H * v; let X0 = st.xpx(cx - hwu), X1 = st.xpx(cx + hwu); const mn = 2.6 * W; if (X1 - X0 < mn) { const m = (X0 + X1) / 2; X0 = m - mn / 2; X1 = m + mn / 2; } st.loc(n.line, X0, Y, W, P); ax = P[0]; ay = P[1]; aw = P[2]; st.loc(n.line, X1, Y, W, P); bx = P[0]; by = P[1]; bw = P[2]; yl = pos * 600; } else if (kind === 'ring') { v = (pos - nowPos) * k; const r = st.ringR(v), an = (st.st.ringStart + (st.st.ringSweep * cx) / st.st.lanes) * RAD, h = st.noteH * 0.5 * narrow * st.scaleAt(v), X = r * Math.cos(an), Y = r * Math.sin(an), nx = -Math.sin(an) * h, ny = Math.cos(an) * h; st.loc(n.line, X + nx, Y + ny, 1, P); ax = P[0]; ay = P[1]; aw = P[2]; st.loc(n.line, X - nx, Y - ny, 1, P); bx = P[0]; by = P[1]; bw = P[2]; yl = r; } else return;
      let d1 = c1, d2 = c2; if (G) { G(t, GQ); const q = o.hue ? hueRot(GQ, o.hue) : GQ, z = l.alpha > 0.01 ? Math.min(1, GQ[3] / l.alpha) : 1; d1 = rgba(q[0], q[1], q[2], GQ[3] * ga); d2 = rgba(lerp(q[0], 1, 0.55), lerp(q[1], 1, 0.55), lerp(q[2], 1, 0.55), l.edge * z * ga); }
      const f = fadeA(v), ca = f < 1 ? this.fadeCol(d1, f) : d1, cb = f < 1 ? this.fadeCol(d2, f) : d2;
      if (have && Math.min(pv, v) < 1.02 && Math.max(pv, v) > -0.4) { b.v(lx, ly, lw, -1, py, this._pa, this._pb); b.v(rx, ry, rw, 1, py, this._pa, this._pb); b.v(bx, by, bw, 1, yl, ca, cb); b.v(ax, ay, aw, -1, yl, ca, cb); }
      have = true; pv = v; lx = ax; ly = ay; lw = aw; rx = bx; ry = by; rw = bw; py = yl; this._pa = ca; this._pb = cb;
    };
    // 色が変わる帯は、途中の色も正しく出るように細かく区切る
    const T = G?.colors ? (S[(m - 1) * 4] - S[0]) / 12 : 0, span = (t0, p0, x0, w0, t1, p1, x1, w1) => { const k = T > 0 ? Math.min(12, Math.ceil((t1 - t0) / T - 1e-6)) : 1; for (let j = 1; j < k; j++) { const u = j / k; put(t0 + (t1 - t0) * u, p0 + (p1 - p0) * u, x0 + (x1 - x0) * u, w0 + (w1 - w0) * u); } put(t1, p1, x1, w1); };
    const t = s.t; let i = 0;
    if (o.clip) { // 逆走: 判定線より手前と、区間の外は描かない
      const [lo, hi] = o.clip, q = o.k || 1, cut = (a, b, p) => a + (b - a) * p;
      for (let j = 0; j + 1 < m; j++) { const a = j * 4, b = a + 4, p0 = S[a + 1], p1 = S[b + 1], d = p1 - p0; let u0 = 0, u1 = 1; if (Math.abs(d) < 1e-9) { if (p0 < lo || p0 > hi) { have = false; continue; } } else { const ua = (lo - p0) / d, ub = (hi - p0) / d; u0 = Math.max(0, Math.min(ua, ub)); u1 = Math.min(1, Math.max(ua, ub)); } if (u1 < u0) { have = false; continue; } if (u0 > 0) have = false; const A = [cut(S[a], S[b], u0), cut(p0, p1, u0), cut(S[a + 2], S[b + 2], u0) * q, cut(S[a + 3], S[b + 3], u0) * q]; put(...A); span(...A, cut(S[a], S[b], u1), cut(p0, p1, u1), cut(S[a + 2], S[b + 2], u1) * q, cut(S[a + 3], S[b + 3], u1) * q); }
      return;
    }
    let A = null; if (t > S[0] && !o.full) { sampleAt(S, t, S2); A = [t, nowPos, S2[0], S2[1]]; put(...A); while (i < m && S[i * 4] <= t) i++; }
    for (; i < m; i++) { const j = i * 4; if (T > 0 && A) span(...A, S[j], S[j + 1], S[j + 2], S[j + 3]); else put(S[j], S[j + 1], S[j + 2], S[j + 3]); if (T > 0) A = [S[j], S[j + 1], S[j + 2], S[j + 3]]; }
  }
  fadeCol(c, f) { return ((c & 0xffffff) | (((c >>> 24) * f) << 24)) >>> 0; }
  fade(v) { let a = 1; if (v > 0.9) a = clamp((1.02 - v) / 0.12, 0, 1); if (this.sudden > 0) a *= 1 - smooth(1 - this.sudden - 0.05, 1 - this.sudden + 0.02, v); if (this.hidden > 0) a *= smooth(this.hidden - 0.03, this.hidden + 0.05, v); return a; }

  // ---- 1フレーム ----
  /** s: {segs:[{stage, rt, judge, travel, scanY, a}](見えている区間), main:主役, score, t, opts, dt, hud, paused, intro} segs が無ければ s 自身を1つの区間とみなす */
  game(s) {
    if (this.lost) return;
    const gl = this.gl, { t } = s, L = s.segs || [s], m = s.main || L[L.length - 1], { stage: st, rt } = m, ch = rt.chan, q = this.quality, [w, h] = this.css;
    this.time += s.dt; this.mk = s.opts.markS || 1; this.setUser(s.opts.colors); this.st = st; this.setSpec(rt.spec); const lk = rt.spec.look;
    const bt = rt.timing.tick(Math.max(-60, t)) / 1920, ph = bt - Math.floor(bt), beat = t < -0.02 ? 0 : Math.exp(-ph * 4.2);
    this.sudden = clamp(ch.val('sudden', 0, t) + (s.opts.sudden || 0), 0, 1); this.hidden = clamp(ch.val('hidden', 0, t) + (s.opts.hidden || 0), 0, 1);
    const shake = ch.val('fx.shake', 0, t), split = Math.max(0, ch.val('fx.split', 0, t)), inv = clamp(this.paper ? 1 - ch.val('fx.invert', 0, t) : ch.val('fx.invert', 0, t), 0, 1), flash = clamp(ch.val('fx.flash', 0, t) + (s.all?.segs.length > 1 && s.opts.motion !== false ? flashAt(s.all, t) : 0), 0, 1), dim = clamp(ch.val('fx.dim', 0, t), 0, 1);
    for (const x of L) x.stage.update(x.rt.chan, t, shake * (s.opts.motion === false ? 0 : 1));
    const mo = s.opts.motion !== false, own = s.opts.bgScene === 'user' && s.opts.bgUser, scn = own ? 'image' : s.opts.bgScene && s.opts.bgScene !== 'auto' && s.opts.bgScene !== 'user' ? s.opts.bgScene : lk.bg, auto = !own && scn === 'gate' && scn === lk.bg && s.opts.bgScene !== 'gate' ? s.opts.autoBg : null;
    const B = { style: auto ? auto.scene : scn === 'print' ? 'shape' : scn, w, h, time: this.time * ch.val('bg.speed', 0, t) * (mo ? 1 : 0.15), bar: mo ? bt : bt * 0.12, beat: beat * (mo ? 1 : 0.25), energy: clamp((s.score?.combo || 0) / 100, 0, 1) * 0.6 + 0.4, colors: auto && lk.c1 === '#2f9bff' && lk.c2 === '#ff4f93' && !['c1', 'c2', 'c3'].some((k) => s.opts.colors?.[k]) ? auto.cols : this.C, vp: this.vanish(st), img: own ? own.src : scn === 'image' ? lk.bgImg : s.jacket, pose: own || null, q, bright: (own ? 1 : lk.bright * 1.25) * (s.opts.bg ?? 1) * ch.val('bg.bright', 0, t) * (1 - dim), hue: ch.val('bg.hue', 0, t) }; this.bg.render(B);
    const usePost = q >= 2 || (q >= 1 && split > 0.02);
    if (usePost) { this.post ||= new Post(gl); this.post.resize(this.cv.width, this.cv.height); this.post.bind(); } else { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, this.cv.width, this.cv.height); }
    this.bg.blit(B);
    this.b.begin(w, h, this.atlas.tex, this.time); this.b.calls = 0;
    const each = (f) => { for (const x of L) { if ((x.a ?? 1) < 0.004) continue; this.use(x); f(x === s ? s : { ...s, ...x, touches: s.touches === undefined && x.judge && !x.judge.auto ? x.judge.touches : s.touches }); } this.use(m); this.ga = 1; };
    each((x) => this.lanes(x, beat, 1 - dim * 0.6));
    if (s.hud !== false) this.comboHud({ ...s, rt, stage: st });
    each((x) => this.notes(x));
    this.fxs = this.fxs.filter((f) => this.time - f.t0 <= 0.5); each((x) => this.effects(x)); this.particles(s);
    for (const x of s.all?.texts || ch.texts) if (t >= x.t0 && t < x.t1 && x.s) { const p = (t - x.t0) / (x.t1 - x.t0), a = Math.min(1, (t - x.t0) / 0.15, (x.t1 - t) / 0.25) * x.alpha; this.plates(x.s, st.R.x + st.R.w * x.x, st.R.y + st.R.h * x.y, Math.min(st.R.w, st.R.h) * 0.075 * x.size, 10 * Math.max(0, 1 - p * 8), { a, res: 40 * Math.min(2, x.size) }); }
    if (s.hud !== false) this.hud({ ...s, rt, stage: st }, beat);
    if (flash > 0.003) { this.set(SH.QUAD, 0, 0, 0, 0, WHITE, flash); this.quadS(w / 2, h / 2, w / 2, h / 2); }
    this.b.flush();
    if (usePost) { this.post.finish({ bloom: q >= 2 ? 0.42 : 0, split: split * 9 * this.dpr, invert: inv }); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); } else if (inv > 0.003) { gl.blendFunc(gl.ONE_MINUS_DST_COLOR, gl.ONE_MINUS_SRC_COLOR); this.set(SH.QUAD, 0, 0, 0, 0, [inv, inv, inv], 1); this.quadS(w / 2, h / 2, w / 2, h / 2); this.b.flush(); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); }
  }

  lanes(s, beat, vis) {
    const { stage: st, rt, t } = s, lk = this.lk, kind = st.st.kind, n = st.st.lanes, H = st.H, k = st.k, la = lk.laneA * (s.opts.lane ?? 1) * rt.chan.val('lane.alpha', 0, t) * vis, W2 = (st.cross * st.laneMul) / 2;
    const vAt = (y) => -y / (y * k + (1 + k) * H); // 判定線より y px 手前の v
    for (let i = 0; i < st.M.length; i++) {
      const al = st.alpha[i]; if (al < 0.004) continue;
      if (kind === 'plane') {
        const vb = vAt(st.vert ? Math.min(st.R.h, st.D) * 0.4 : st.R.w * 0.35), Y = (v) => -(1 + k) * H * v;
        const strip = (x0, x1, v0, v1, c, a0, a1) => { this.set(SH.QUAD, 0, 0, 0, 0, c, 1); const b = this.b, A = this.ca(c, a0), B = this.ca(c, a1); st.loc(i, x0, Y(v1), st.wv(v1), P); b.v(P[0], P[1], P[2], 0, 0, B, B); st.loc(i, x1, Y(v1), st.wv(v1), P); b.v(P[0], P[1], P[2], 0, 0, B, B); st.loc(i, x1, Y(v0), st.wv(v0), P); b.v(P[0], P[1], P[2], 0, 0, A, A); st.loc(i, x0, Y(v0), st.wv(v0), P); b.v(P[0], P[1], P[2], 0, 0, A, A); };
        if (la > 0.01) { strip(-W2, W2, 0, 0.75, this.laneBg, la * al, la * al * 0.85); strip(-W2, W2, 0.75, 1, this.laneBg, la * al * 0.85, 0); strip(-W2, W2, vb, 0, this.laneBg, la * al, la * al); }
        const rail = (x, c, a, r) => { this.set(SH.LINE, 0, r, 0, 0, c, 1); const b = this.b, e = r + 3; b.hx = 1; b.hy = e; const p = (v, sg, aa) => { st.loc(i, x + sg * e, Y(v), st.wv(v), P); const z = this.ca(c, aa); b.v(P[0], P[1], P[2], 0, sg * e, z, z); }; p(1, -1, 0); p(1, 1, 0); p(0.6, 1, a); p(0.6, -1, a); p(0.6, -1, a); p(0.6, 1, a); p(vb, 1, a); p(vb, -1, a); };
        if (st.st.div > 0 && lk.divA > 0) for (let j = st.st.div; j < n; j += st.st.div) rail(st.xpx(j), this.divC, lk.divA * al * vis, 0.6);
        if (lk.rail !== '#000000') { rail(-W2 - 3, this.C[0], 0.85 * al * vis, 1.1); rail(W2 + 3, this.C[1], 0.85 * al * vis, 1.1); rail(-W2, this.railC, 0.9 * al * vis, 1); rail(W2, this.railC, 0.9 * al * vis, 1); }
        if (lk.barline && s.opts.barline !== false) { // 小節線
          const np = this.nowPos[0], bar = (v, a) => { this.set(SH.LINE, 0, 0.7, 0, 0, this.barC, a * al * vis * this.fade(v)); this.quadP(i, -W2, W2, v, 2.5, 0); }; let j = 0; const B = rt.bars; for (; j < B.length; j++) { const v = (B[j].pos[0] - np) / s.travel; if (v > 1 || v < vb) { if (v > 1 && rt.scrolls[0].simple) break; continue; } if (B[j].hideTo > t) continue; bar(v, 0.3); }
          for (const g of rt.revs || []) if (t >= g.t0 && t < g.lay[0].t1) { const now = g.lay[0].b - (np - g.lay[0].p0); for (const q of g.bars) { const v = (q.pos[0] - now) / s.travel; if (v > 0 && v < 1) bar(v, 0.3 * g.alpha); } }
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
        const ls = lk.lineStyle, H1 = st.noteH * 0.5;
        if (ls === 'frame') { for (const y of [-H1, H1]) { this.set(SH.LINE, 0, 1.3, 0.5 + beat * 0.4, 0, this.lineC, al * vis, this.C[0], al * vis * 0.8); this.quadL(i, 0, y, 1, ex, 12, 0); } this.set(SH.QUAD, 0.4, 0, 0, 0, this.C[0], al * vis * (0.10 + 0.12 * beat)); this.quadL(i, 0, 0, 1, ex, H1, 0); if (st.st.div > 0) for (let j = 0; j <= n; j += st.st.div) { this.set(SH.QUAD, 0, 0, 0, 0, this.lineC, al * vis * 0.55); this.quadL(i, st.xpx(j), 0, 1, 0.8, H1, 0); } }
        if (ls === 'double') for (const y of [-5, 5]) { this.set(SH.LINE, 0, 1.1, 0.4, 0, this.lineC, al * vis * 0.85, this.C[1], al * vis * 0.6); this.quadL(i, 0, y, 1, ex, 9, 0); }
        if (ls === 'dash') { const m = Math.max(1, Math.round(n / Math.max(1, st.st.div || 1))) * 2, u = (ex * 2) / m; for (let j = 0; j < m; j++) { this.set(SH.BOX, 0, 3, 0, 0.8, this.lineC, al * vis * (0.75 + 0.25 * beat)); this.quadL(i, -ex + u * (j + 0.5), 0, 1, u * 0.32, 2, 6); } }
        if (ls === 'glow') { this.set(SH.LINE, 0.5, 2.2, 1.6 + beat, 0, this.C[0], al * vis * 0.8, this.C[0], al * vis); this.quadL(i, 0, 0, 1, ex, 34 + beat * 14, 0); }
        if (ls === 'bar' || ls === 'dots' || !['glow', 'frame', 'double', 'dash', 'thin'].includes(ls)) for (const d of [[-3.5, this.C[0]], [3.5, this.C[1]]]) { this.set(SH.LINE, 0, 1.1, 0, 0, d[1], 0.75 * al * vis); this.quadL(i, d[0] * 0.8, d[0], 1, ex, 3.5, 0); }
        if (!['frame', 'double', 'dash'].includes(ls)) { this.set(SH.LINE, 0, thin ? 1 : 1.9, 0.5 + beat * 0.35, 0, this.lineC, al * vis, this.lineC, al * vis * 0.8); this.quadL(i, 0, 0, 1, ex, g, 0); }
        if (lk.lineStyle === 'dots') for (let j = 0; j <= n; j += Math.max(1, st.st.div)) { this.set(SH.DIAMOND, 0, 0, 0, 0, this.lineC, al * vis); this.quadL(i, st.xpx(j), 0, 1, 5, 5, 2); }
        if (lk.marks && st.vert) for (const sg of [-1, 1]) { const r = 7 + beat * 3, X = sg * (W2 + 16); st.loc(i, X, 0, 1, P); if (P[0] < 6 || P[0] > this.css[0] - 6) continue; this.set(SH.DIAMOND, 0, 0, 0, 0.7, this.C[sg < 0 ? 0 : 1], al * vis, WHITE); this.quadL(i, X, 0, 1, r, r, 9); }
      } else if (kind === 'scan') { const y = lerp(st.top, st.bot, s.scanY); for (const d of [[-3, this.C[0]], [3, this.C[1]]]) { this.set(SH.LINE, 0, 1.1, 0, 0, d[1], 0.8 * al); this.quadL(i, 0, y + d[0], 1, st.D, 3.5, 0); } this.set(SH.LINE, 0, 1.8, 0.7, 0, this.lineC, al, this.lineC, al); this.quadL(i, 0, y, 1, st.D, 18, 0); }
    }
  }
  beams(s, i, al) {
    const st = this.st, kind = st.st.kind, lk = this.lk; if (lk.beam <= 0) return;
    const g = kind === 'plane' ? Math.max(1, st.st.div) : 1, n = Math.ceil(st.st.lanes / g), V = (this.beamV[i] ||= new Float32Array(n)), d = Math.exp(-s.dt * 13);
    for (let j = 0; j < n; j++) V[j] *= d;
    if (s.touches) for (const tc of s.touches.values()) for (const h of tc.hits) if (h.line === i) for (let j = Math.floor(h.u0 / g); j <= Math.floor(h.u1 / g); j++) if (j >= 0 && j < n) V[j] = 1;
    for (let j = 0; j < n; j++) {
      const a = V[j] * lk.beam * al; if (a < 0.02) continue;
      const u0 = j * g, u1 = Math.min(st.st.lanes, u0 + g), c = this.laneC[u0] && g === 1 ? this.laneC[u0] : WHITE;
      if (kind === 'plane') {
        const x0 = st.xpx(u0), x1 = st.xpx(u1), vt = 0.32 / (1 + st.k * 0.35), b = this.b, Y = (v) => -(1 + st.k) * st.H * v; this.set(SH.QUAD, 0.5, 0, 0, 0, c, 1);
        const A = this.ca(c, a * 0.42), Z = this.ca(c, 0); const p = (x, v, q) => { st.loc(i, x, Y(v), st.wv(v), P); b.v(P[0], P[1], P[2], 0, 0, q, q); }; p(x0, vt, Z); p(x1, vt, Z); p(x1, 0, A); p(x0, 0, A);
      } else if (kind === 'ring') { this.set(SH.DOT, 0.7, 0.2, 0, 0, c, a * 0.5); const q = (st.st.ringStart + (st.st.ringSweep * (j + 0.5)) / n) * RAD, r = st.noteH * 0.9; this.quadL(i, Math.cos(q) * st.rad, Math.sin(q) * st.rad, 1, r, r, 0); } else if (kind === 'panel') { const p = st.cellPos(j), r = (st.cell * (1 - st.st.gap)) / 2; this.set(SH.BOX, 0.4, r * 0.18, 0.6, 0, WHITE, a * 0.3); this.quadL(i, p[0], p[1], 1, r, r, 2); }
    }
  }

  notes(s) {
    const { stage: st, rt, t, travel } = s, ch = rt.chan, N = rt.notes, kind = st.st.kind, LY = rt.layers || [], nL = rt.scrolls.length, nm = s.opts.noteSize || 1, np = this.nowPos;
    const lay = rt.scrolls.map((_, i) => ({ a: ch.val('note.alpha', i, t) * (LY[i]?.alpha ?? 1), s: ch.val('note.size', i, t) * nm, x: ch.val('note.x', i, t), hue: ch.val('note.hue', i, t) }));
    let low = this.lows.get(rt) || 0; while (low < N.length && N[low].t1 < t - 1.2) low++; this.lows.set(rt, low);
    const B = (this.bk ||= []); while (B.length < nL) B.push([]); for (let i = 0; i < nL; i++) B[i].length = 0; const far = 1.02;
    const page = kind === 'scan' ? rt.timing.sec(rt.timing.tick(t) + 1920 * st.st.scanBeats * 0.92) - t : 0;
    if (rt.simple === undefined) rt.simple = rt.scrolls.every((c) => c.simple) && N.every((x) => x.spd === 1);
    for (let i = low; i < N.length; i++) {
      const n = N[i], done = n.state === 2 || n.state === 3; if (done && (!n.long || n.state === 2 || t > n.t1 + 0.25) && !(n.state === 3 && t < n.hitT + 0.22)) continue;
      if (kind === 'scan') { if (n.t - t > page || n.t1 < t - 0.6) { if (n.t - t > page + 1) break; continue; } B[n.layer].push(n); n._v = n.t; continue; }
      const k = n.spd / travel, v = (n.pos - np[n.layer]) * k; let v1 = v;
      if (n.long) v1 = (n.pos1 - np[n.layer]) * k;
      if (kind === 'panel') { if (v > 1 || n.t1 < t - 0.4) continue; } else if (Math.min(v, v1) > far) { if (rt.simple) break; if (!(n.long && n.t < t && n.t1 > t)) continue; } else if (Math.max(v, v1) < -0.35 && !(n.long && n.t1 > t)) continue;
      if (n.hideTo > t) continue; // 逆走演出で見せている間は、もとのノーツを隠す
      n._v = v; B[n.layer].push(n);
    }
    // 1つのレイヤーの中は奥から手前へ。レイヤーは、番号が大きいほど手前。「帯を手前に」のレイヤーの前で区切って、奥のノーツを先に描く
    const C = { s, lay, page, beat: rt.timing.tick(t) / 1920 }, flush = (a, b) => {
      if (kind !== 'panel') { if (kind === 'scan') for (let l = a; l < b; l++) this.scanBodies(B[l], s, lay); else for (let l = a; l < b; l++) for (let i = B[l].length - 1; i >= 0; i--) if (B[l][i].long) this.bodyOf(B[l][i], C); }
      if (rt.spec.look.sim && s.opts.sim !== false && kind !== 'scan' && kind !== 'panel') this.sims(s, lay, a, b);
      for (let l = a; l < b; l++) for (let i = B[l].length - 1; i >= 0; i--) this.noteOf(B[l][i], C);
    };
    let a = 0; for (let l = 1; l <= nL; l++) if (l === nL || LY[l]?.over) { flush(a, l); a = l; }
    if (rt.revs?.length && kind !== 'scan') this.ghosts(s, C);
  }
  bodyOf(n, { s, lay }) {
    const sty = this.styles.get(n.d.id), t = s.t, L = lay[n.layer]; if (!sty) return;
    const o = { hue: L.hue, dxu: L.x, c: sty.l.laneColor ? this.laneC[Math.floor(n.x)] : null, dim: n.dead || n.state === 3 ? 0.3 : t > n.t + 0.12 && !n.holding && n.d.hold !== 'free' && n.d.hold !== 'mash' && !s.judge?.auto && t < n.t1 ? 0.5 : 1 };
    let al = L.a; if (n.state === 3) al *= clamp(1 - (t - n.hitT) / 0.22, 0, 1); if (al > 0.01) this.body(n, sty, s, this.nowPos[n.layer], al, o);
  }
  /** 同時押しの線。レイヤー a〜b-1 のぶん。 */
  sims(s, lay, a0, b0, list = s.rt.sims, at = null, al0 = 1, kx = 1) {
    const { stage: st, rt, t, travel } = s, np = this.nowPos, kind = st.st.kind;
    for (const m of list) {
      const { a, b } = m; if (a.layer < a0 || a.layer >= b0) continue; if (!at && (a.t < t || a.state || b.state || a.hideTo > t)) continue;
      const v = (a.pos - (at ? at(a.layer) : np[a.layer])) * (a.spd / travel); if (v > 1 || v < 0) { if (v > 1 && rt.simple && !at) break; continue; } if (a.spd !== b.spd) continue;
      const f = this.fade(v) * lay[a.layer].a * 0.75 * al0; this.set(SH.LINE, 0, 1.3, 0, 0, WHITE, f);
      if (kind === 'plane') this.quadP(a.line, st.xpx((a.x + a.w / 2) * kx), st.xpx((b.x + b.w / 2) * kx), v, 3, 0); else { let u0 = (a.x + a.w / 2) * kx, u1 = (b.x + b.w / 2) * kx; if (u1 - u0 > st.st.lanes / 2) { const q = u0 + st.st.lanes; u0 = u1; u1 = q; } this.arc(a.line, u0, u1, st.ringR(v), 3, 0); }
    }
  }
  /** ノーツごとの「動き(式)」。{x, dx, dy, size, rot, al} を書きかえる。 */
  moved(n, ty, v, dt, db, beat, t, o) {
    const m = ty.move, env = (this.env ||= new Float64Array(MOVE_VARS.length)); env[0] = v; env[1] = dt; env[2] = db; env[3] = n.x; env[4] = n.w; env[5] = n.i; env[6] = t; env[7] = beat; env[8] = n.rnd; env[9] = n.val;
    if (m.x) o.x += m.x(env); if (m.y) o.dy -= m.y(env) * this.st.noteH; if (m.s) o.size *= Math.max(0, m.s(env)); if (m.r) o.rot = m.r(env); if (m.a) o.al *= clamp(m.a(env), 0, 1);
  }
  dirOf(d, v) { return typeof v === 'number' ? v : v && v !== 'any' ? { up: -90, down: 90, left: 180, right: 0 }[v] ?? null : d && d.dir !== 'any' ? { up: -90, down: 90, left: 180, right: 0 }[d.dir] ?? null : null; }
  noteOf(n, C) {
    const { s, lay, page, beat } = C, { stage: st, t, travel } = s, kind = st.st.kind, np = this.nowPos, own = this.styles.get(n.d.id) || this.styles.values().next().value, sty = !n.hty ? null : n.hty.def === n.d ? own : this.styles.get(n.hty.id) || own, L = lay[n.layer], v = n._v;
    if (kind === 'panel') { this.panelNote(n, own, s, v, L.a, L.s); return; }
    const q = { x: n.x + L.x, dx: 0, dy: 0, size: L.s, rot: 0, al: L.a }; let V = v;
    if (kind === 'scan') { V = n.sy; q.al *= smooth(page, page * 0.55, n.t - t); q.size *= 0.6 + 0.4 * smooth(page, page * 0.35, n.t - t); } else q.al *= this.fade(v);
    if (n.hty?.move) this.moved(n, n.hty, v, n.t - t, n.tick / 1920 - beat, beat, t, q);
    const o = { size: q.size, hue: L.hue, dx: q.dx, dy: q.dy, rot: q.rot, dir: this.dirOf(n.hd, n.dir), c: sty?.l.laneColor ? this.laneC[Math.floor(n.x)] : null, dim: 1, jl: n.jl, jr: n.jr }; let al = q.al;
    if (n.long) {
      this.ends(n, own, s, L, o, al, (tt) => (this.posAt(s.rt, n, tt) - np[n.layer]) * (n.spd / travel), t);
      if (t >= n.t && t < n.t1 && kind !== 'scan') {
        if (!sty) return; if (n.holding || s.judge?.auto) { sampleAt(n.S, t, S2); this.head(n.line, n.state === 0 ? sty : own, S2[0] + L.x, S2[1], 0, L.a, { ...o, jl: 0, jr: 0, c: own.l.laneColor ? o.c || this.laneC[Math.floor(n.x)] : null, size: q.size * (1.05 + 0.08 * Math.sin(this.time * 30)) }); } else if (n.state === 0) this.head(n.line, sty, q.x, n.w, V, al, { ...o, dim: clamp(1 + v * 6, 0, 1) }); return;
      }
      if (n.state !== 0 && kind !== 'scan') return; if (n.state !== 0 && t > n.t) return;
    }
    if (!sty) return;
    if (n.state === 3) { al *= clamp(1 - (t - n.hitT) / 0.2, 0, 1) * 0.35; } else if (v < 0 && kind === 'plane') al *= clamp(1 + v * 4, 0, 1);
    if (al < 0.01) return; this.head(n.line, sty, q.x, n.w, V, al, o);
  }
  /** 長いノーツの中継点と終わり。at(秒) は今の距離、from より前のものは描かない。 */
  ends(n, own, s, L, o, al, at, from, k = 1, a0 = 1) {
    const kind = this.st.st.kind, tl = own.l, put = (it, sty, extra) => { const vv = kind === 'scan' ? it.sy : at(it.t); if (kind !== 'scan' && (vv > 1.02 || vv < (k === 1 && a0 === 1 ? -0.1 : 0))) return; const f = (kind === 'scan' ? al : L.a * this.fade(vv)) * a0; if (f < 0.02) return; if (it.kind === 'relay') this.relay(n.line, own, k === 1 ? it : { ...it, x: it.x * k, w: it.w * k }, vv, f, o); else this.head(n.line, sty, it.x * k + L.x, it.w * k, vv, f, { ...o, jl: it.jl, jr: it.jr, ...extra }); };
    for (const it of n.items) {
      if (!(it.t > from) || (it.done && it.tier !== 0 && a0 === 1)) continue; if (it.kind === 'relay') { if (!it.hide) put(it); continue; } if (it.kind !== 'tail') continue;
      if (it.d !== n.d) { const y = this.styles.get(it.d.id); if (y) put(it, y, { c: y.l.laneColor ? this.laneC[Math.floor(it.x)] : null, dir: this.dirOf(it.d, it.dir) }); } else if (tl.tail !== 'none') put(it, tl.tail === 'flick' ? { ...own, l: { ...tl, icon: 'flick', core: 'line' }, c: this.flickC, c2: this.flickC2 } : { ...own, l: { ...tl, icon: 'none', glow: tl.glow * 0.5 } }, { dir: this.dirOf(null, it.dir) });
    }
    if (n.tail && n.td && (n.td.trig === 'none' || n.td.trig === 'avoid') && n.t1 > from) { const y = this.styles.get(n.td.id); if (y) put({ ...n.tail, sy: n.sy }, y, { c: null }); }
  }
  /** 逆走演出。区間のノーツを、判定線から奥へ向かって流す。判定はしない。 */
  ghosts(s, C) {
    const { stage: st, rt, t, travel } = s, main = this.spec, kind = st.st.kind;
    for (const r of rt.revs) {
      if (t < r.t0 || t >= r.t1 + 0.14) continue; const now = (l) => r.lay[l].b - (rt.scrolls[l].pos(Math.min(t, r.lay[l].t1)) - r.lay[l].p0), fade = (l) => (t < r.lay[l].t1 ? 1 : r.gap > 0.04 ? clamp(1 - (t - r.lay[l].t1) / 0.14, 0, 1) : 0) * r.alpha;
      if (r.src.spec !== main) this.setSpec(r.src.spec); const s2 = { ...s, rt: r.src };
      for (let i = r.notes.length - 1; i >= 0; i--) { const n = r.notes[i], a = fade(n.layer), sty = this.styles.get(n.d.id), L = C.lay[n.layer]; if (!n.long || !sty || a < 0.01 || kind === 'panel') continue; const p = now(n.layer); this.body(n, sty, s2, p, L.a * a, { hue: L.hue, dxu: L.x, c: sty.l.laneColor ? this.laneC[Math.floor(n.x)] : null, clip: [Math.max(p, r.lay[n.layer].a), r.lay[n.layer].b], k: r.k }); }
      if (r.src.spec.look.sim && s.opts.sim !== false && kind !== 'panel') this.sims(s2, C.lay, 0, 1e9, r.sims, now, fade(0), r.k);
      for (let i = r.notes.length - 1; i >= 0; i--) {
        const n = r.notes[i], a = fade(n.layer), own = this.styles.get(n.d.id), L = C.lay[n.layer]; if (!own || a < 0.01) continue; const p = now(n.layer), at = (tt) => { const q = r.src.scrolls[n.layer].pos(tt); return q > r.lay[n.layer].b + 1e-6 ? 9 : (q - p) * (n.spd / travel); }, v = at(n.t);
        const sty = !n.hty ? null : n.hty.def === n.d ? own : this.styles.get(n.hty.id), q = { x: n.x * r.k + L.x, dx: 0, dy: 0, size: L.s, rot: 0, al: L.a * a * this.fade(v) * smooth(-0.004, 0.02, v) };
        const o = { size: L.s, hue: L.hue, dx: 0, dy: 0, rot: 0, dir: this.dirOf(n.hd, n.dir), c: own.l.laneColor ? this.laneC[Math.floor(n.x)] : null, dim: 1, jl: n.jl, jr: n.jr };
        if (n.long) this.ends(n, own, s2, L, o, q.al, at, -Infinity, r.k, a * 0.9999); if (!sty || v < 0 || v > 1.02) continue; if (kind === 'panel') { this.panelNote({ ...n, state: 0, long: false }, own, s2, v, L.a * a, L.s); continue; }
        if (n.hty.move) { this.moved(n, n.hty, v, v * travel, v * travel, C.beat, t, q); Object.assign(o, { size: q.size, dx: q.dx, dy: q.dy, rot: q.rot }); } this.head(n.line, sty, q.x, n.w * r.k, v, q.al, o);
      }
      if (r.src.spec !== main) this.setSpec(main);
    }
  }
  posAt(rt, n, t) { return rt.scrolls[n.layer].pos(t); }
  relay(line, sty, it, v, al, o) {
    const k = sty.l.relay; if (k === 'none') return; const st = this.st, r = st.noteH * 0.34 * o.size * (sty.l.relayS ?? 1); let X, Y, W = 1;
    if (st.st.kind === 'ring') { const a = (st.st.ringStart + (st.st.ringSweep * (it.x + it.w / 2)) / st.st.lanes) * RAD, R = st.ringR(v); X = R * Math.cos(a); Y = R * Math.sin(a); } else if (st.st.kind === 'scan') { X = st.xpx(it.x + it.w / 2); Y = lerp(st.top, st.bot, v); } else { X = st.xpx(it.x + it.w / 2); Y = -(1 + st.k) * st.H * v; W = st.wv(v); }
    if (k === 'bar' && st.st.kind === 'plane' && it.w > 0.01) { const h2 = Math.max(1.5, r * 0.32); this.set(SH.BOX, 0, h2, 0, 0.3, WHITE, al); { const a = st.xpx(it.x) + 2, b = st.xpx(it.x + it.w) - 2, m = (a + b) / 2, e = Math.max(3, (b - a) / 2); this.quadP(line, m - e, m + e, v, h2, 4); } return; }
    this.set({ dot: SH.CIRCLE, star: SH.STAR, ring: SH.RING }[k] || SH.DIAMOND, 0, k === 'ring' ? r * 0.18 : 0, 0.9, 0.4, sty.c, al, WHITE); this.quadL(line, X, Y, W, r, r, padOf(r) * 0.6);
  }
  scanBodies(vis, s, lay) {
    const st = this.st, rt = s.rt, b = this.b;
    for (const n of vis) {
      if (!n.long) continue; const sty = this.styles.get(n.d.id), al = lay[n.layer].a * (n.state === 3 ? 0.3 : 1); if (!sty) continue; const S = n.S, m = S.length / 4, hw = st.noteH * 0.5 * sty.l.body.w; let pX = 0, pY = 0, have = false;
      const t0 = Math.max(n.t, s.t), steps = Math.max(2, Math.ceil((n.t1 - t0) / 0.03)); if (n.t1 <= t0) continue;
      this.set(SH.QUAD, 0, 0, 0, 0, sty.body, sty.l.body.alpha * al); const G = n.grad ? this.gradOf(n, sty, null) : null;
      for (let i = 0; i <= steps; i++) { const tt = t0 + ((n.t1 - t0) * i) / steps; sampleAt(S, tt, S2); if (G) { G(tt, GQ); this.set(SH.QUAD, 0, 0, 0, 0, GQ, GQ[3] * al); } const bt = rt.timing.tick(tt) / 1920 / st.st.scanBeats, f = ((bt % 2) + 2) % 2, sy = f < 1 ? 1 - f : f - 1, X = st.xpx(S2[0] + S2[1] / 2), Y = lerp(st.top, st.bot, sy); if (have) { const dx = X - pX, dy = Y - pY, L = Math.hypot(dx, dy); if (L > 0.5) { this.quadL(n.line, (X + pX) / 2, (Y + pY) / 2, 1, L / 2 + 0.4, hw, 0, Math.atan2(dy, dx)); } } pX = X; pY = Y; have = true; }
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
  hit(n, it, tier, t, q = null) {
    if (q) this.use(q); const d = it.d || n.d, x = it.x, w = it.w, sty = this.styles.get(d.id) || this.styles.get(n.d.id), T = this.tiers[tier], F = FX[d.fx]; if (!sty || !F) return;
    this.fxs.push({ q: q?.rt || null, line: n.line, x, w, t0: this.time, tier, top: tier === 0, c: sty.c, k: d.fx, F, s: d.fxSize * (it.kind === 'tick' ? 0.45 : it.kind === 'relay' ? 0.7 : 1), small: it.bin, sy: it.sy, tc: T.c, rnd: Math.random() * 50 });
    if (this.fxs.length > 70) this.fxs.shift();
    if (this.quality < 1 || tier > 1 || !F.p) return;
    const p = this.where(n.line, x + w / 2, it.sy); if (!p) return; const [m, shape, spd, g, life, size, spin = 0, up = 1] = F.p;
    const hw = this.st.st.kind === 'plane' ? ((this.st.lx(x + w) - this.st.lx(x)) * this.st.cross) / 2 : this.st.noteH * 0.4, cnt = Math.round(m * (it.bin ? 0.3 : tier === 0 ? 1 : 0.6)), k = clamp(Math.sqrt(this.st.noteH / 24), 0.75, 1.45);
    for (let i = 0; i < cnt && this.parts.length < 420; i++) { const a = up ? -Math.PI / 2 + (Math.random() - 0.5) * 2.3 : Math.random() * TAU, v = spd * (0.3 + Math.random() * 0.9) * k; this.parts.push({ x: p[0] + (Math.random() - 0.5) * hw * 1.6, y: p[1], vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: 0, l: life * (0.6 + Math.random() * 0.7), r: size * (0.6 + Math.random() * 0.8) * k, c: i % 3 === 0 ? WHITE : i % 3 === 1 ? sty.c : this.C[(Math.random() * 3) | 0], sh: shape, g: g * k, a: Math.random() * TAU, s: (Math.random() - 0.5) * spin }); }
  }
  where(line, u, sy) { const st = this.st; if (!st) return null; const k = st.st.kind; st.project(line, u, k === 'scan' ? sy : 0, 0, P); return [P[0] / P[2], P[1] / P[2]]; }
  effects(s) {
    const st = this.st, dt = s.dt, kind = st.st.kind;
    for (const f of this.fxs) {
      if (f.q && f.q !== s.rt) continue; const a = this.time - f.t0, p = a / (f.small ? 0.24 : 0.34); if (p >= 1) continue;
      const q = 1 - p, eo = 1 - q * q * q, col = f.c; let X, Y = 0, hw, hh = st.noteH * 0.5, rot = 0;
      if (kind === 'plane') { X = st.xpx(f.x + f.w / 2); hw = ((st.lx(f.x + f.w) - st.lx(f.x)) * st.cross * st.laneMul) / 2; } else if (kind === 'ring') { const an = (st.st.ringStart + (st.st.ringSweep * (f.x + f.w / 2)) / st.st.lanes) * RAD; X = Math.cos(an) * st.rad; Y = Math.sin(an) * st.rad; hw = hh; rot = an + Math.PI / 2; } else if (kind === 'panel') { const c = st.cellPos(f.x); X = c[0]; Y = c[1]; hw = hh; } else { X = st.xpx(f.x + f.w / 2); Y = lerp(st.top, st.bot, f.sy); hw = hh; }
      const S = f.s, bar = kind === 'plane', hot = f.top ? [lerp(col[0], 1, 0.4), lerp(col[1], 1, 0.4), lerp(col[2], 1, 0.4)] : col, F = f.F, L = f.line, Q = (sh, add, a1, b1, c1, c, al, x, y, w, h, pad = 0, ro = rot, cc = c) => { this.set(sh, add, a1, b1, c1, c, al, cc); this.quadL(L, x, y, 1, w, h, pad, ro); };
      if (bar && !f.small && F.beam) { const PH = st.R.h * F.beam * S; Q(SH.BEAM, 0.9, 1.7, 0.25, 0, hot, F.beamA * q * q, X, -PH / 2, hw * (1 + 0.05 * eo), PH / 2); }
      F.draw?.({ f, p, q, eo, a, X, Y, hw, hh, S, bar, col, hot, Q, C: this.C, u: st.cross / 700 + 0.4, bh: bar ? 0.42 : 1, small: f.small });
    }
    // つかんでいる間の火花
    if (s.judge && this.quality >= 1 && !s.paused) for (const n of s.judge.longs || []) if (n.holding && n.S) { if (Math.random() < dt * 38 && this.parts.length < 400) { sampleAt(n.S, s.t, S2); const p = this.where(n.line, S2[0] + S2[1] * Math.random(), kind === 'scan' ? s.scanY : 0); const c = this.styles.get(n.d.id)?.c || WHITE; if (p) this.parts.push({ x: p[0], y: p[1], vx: (Math.random() - 0.5) * 120, vy: -160 - Math.random() * 260, t: 0, l: 0.3 + Math.random() * 0.25, r: 1.5 + Math.random() * 2.2, c: Math.random() < 0.4 ? WHITE : c }); } }
  }
  /** 飛び散る粒。画面の座標で動くので、区間に関係なく1回だけ描く。 */
  particles({ dt }) {
    let k = 0;
    for (const p of this.parts) { p.t += dt; if (p.t >= p.l) continue; this.parts[k++] = p; p.vy += (p.g ?? 900) * dt; p.x += p.vx * dt; p.y += p.vy * dt; const q = 1 - p.t / p.l; if (p.sh === undefined) { const r = p.r * (0.4 + q) + 2; this.set(SH.DOT, 0.9, 0.25, 0, 0, p.c, q); this.quadS(p.x, p.y, r, r); continue; } p.a += p.s * dt; const al = Math.min(1, q * 2.2), fl = p.sh === SH.PETAL || p.sh === SH.BOX ? 0.35 + 0.65 * Math.abs(Math.cos(p.a * 1.7 + p.r)) : 1; if (p.sh === SH.PETAL) this.set(SH.PETAL, 0, 0, 0, 0, [lerp(p.c[0], 1, 0.35), lerp(p.c[1], 1, 0.35), lerp(p.c[2], 1, 0.35)], al, p.c); else if (p.sh === SH.RING) this.set(SH.RING, 0.4, p.r * 0.14, 0, 0, p.c, al); else if (p.sh === SH.GLYPH) { this.text('♪', p.x, p.y, p.r * 3.4, { c: p.c, a: al, res: 40 }); continue; } else this.set(p.sh, 0.5, 0, 0, 0.3, p.c, al); this.quadS(p.x, p.y, p.r, p.r * fl, p.sh === SH.PETAL || p.sh === SH.RING ? 2 : padOf(p.r * fl), p.a); }
    this.parts.length = k;
  }
  /** 判定文字を出す。 */
  judgeText(tier, dt, show, at = null) {
    if (this.spec.hud.judgeAt === 'note' && at) { this.jts.push({ tr: this.tiers[tier], miss: tier === this.tiers.length - 1, tier, dt, t0: this.time, fs: show, at }); if (this.jts.length > 24) this.jts.shift(); } else this.jt = { tr: this.tiers[tier], miss: tier === this.tiers.length - 1, tier, dt, t0: this.time, fs: show };
  }

  /** コンボ数。ノーツの邪魔をしないよう、ノーツより奥に描く。 */
  comboHud(s) {
    const st = this.st, H = s.rt.spec.hud, sc = s.score, R = st.R, o = s.opts, u = Math.min(R.w, R.h) / 390, big = Math.min(1.5, Math.max(0.8, u)), T = this.time;
    if (!sc) return;
    const ring = st.st.kind === 'ring', big0 = 56 * big * H.comboS * (o.comboS || 1), cx = clamp((ring ? st.ax : lerp(R.x, R.x + R.w, H.comboX) + (st.vert && H.comboX === 0.5 ? st.ax - (R.x + R.w / 2) : 0)) + R.w * (o.comboX || 0), R.x + big0 * 0.9, R.x + R.w - big0 * 0.9), cy = ring ? st.ay - st.rad * 0.14 + R.h * (o.comboY || 0) : R.y + R.h * (H.comboY + (o.comboY || 0));
    const co = sc.combo;
    if (co !== this.lastCombo) { if (co > (this.lastCombo || 0)) this.comboT = T; this.lastCombo = co; }
    if (co >= 3 && o.combo !== false) { const a = Math.max(0, 1 - (T - this.comboT) / 0.12), px = (st.portrait ? 60 : 56) * big * H.comboS * (o.comboS || 1) * (1 + a * (H.judgeFx === 'split' ? 0.1 : 0.2)), al = (o.comboA ?? 0.8); this.digits(co, cx, cy, px, { d: H.judgeFx === 'split' ? a * 5 : 0, a: al, c: this.comboC || (sc.allTop ? [1, 0.95, 0.62] : WHITE) }); this.text('COMBO', cx, cy + px * 0.72, 13 * big * H.comboS * (o.comboS || 1), { a: al * 0.85, res: 24, c: this.comboC || WHITE }); }
  }
  hud(s, beat) {
    const st = this.st, H = s.rt.spec.hud, sc = s.score, R = st.R, o = s.opts, big = Math.min(1.5, Math.max(0.8, Math.min(R.w, R.h) / 390)), T = this.time, ring = st.st.kind === 'ring';
    if (!sc) return;
    for (const j of this.jt ? [this.jt, ...this.jts] : this.jts) {
      const a = T - j.t0, L = 0.55;
      if (a < L) {
        const { tr, miss } = j, jx = j.at ? j.at[0] : (ring ? st.ax : R.x + R.w * H.judgeX + (st.vert && H.judgeX === 0.5 ? st.ax - (R.x + R.w / 2) : 0)) + R.w * (o.judgeX || 0), jy = j.at ? j.at[1] : ring ? st.ay + st.rad * 0.42 : R.y + R.h * (H.judgeY + (o.judgeY || 0)), k = 1 + 0.16 * Math.max(0, 1 - a / 0.08), px = (j.at ? 20 : 30) * big * H.judgeS * (o.judgeS || 1) * k, al = clamp((L - a) / 0.18, 0, 1), base = miss ? 0 : [0, 1.6, 4, 7.5, 9, 10][Math.min(5, j.tier)] * big, d = base + (miss ? 0 : Math.max(0, 1 - a / 0.07) * 9 * big), y = miss ? jy + a * 14 : jy;
        const st0 = H.judgeFx, K = 1 - Math.min(1, a / 0.11), e3 = K * K * K, x = st0 === 'slide' ? jx + e3 * 90 * big * (j.dt < 0 ? -1 : 1) : jx, p1 = st0 === 'stamp' ? px * (1 + e3 * 1.1) : st0 === 'pop' ? px * (1 + 0.22 * Math.sin(Math.min(1, a / 0.13) * Math.PI)) : px, A = st0 === 'stamp' || st0 === 'slide' ? al * (1 - e3 * 0.8) : al;
        if (st0 === 'split' && d > 0.4) { const sg = j.dt < 0 ? 1 : -1; this.text(tr.name, jx - d * sg, y, px, { c: this.C[0], a: al * 0.85, add: 1, res: 46 }); this.text(tr.name, jx + d * sg, y + d * 0.35, px, { c: this.C[1], a: al * 0.85, add: 1, res: 46 }); }
        if (st0 === 'glow' && !miss) for (const [q, w] of [[1.06, 0.5], [1.14, 0.3], [1.26, 0.16]]) this.text(tr.name, x, y, p1 * q, { c: tr.c, a: A * w, add: 1, res: 46 });
        if (st0 === 'outline' || st0 === 'stamp') { const q = Math.max(1.4, px * 0.055); for (let i = 0; i < 8; i++) this.text(tr.name, x + Math.cos(i * 0.785) * q, y + Math.sin(i * 0.785) * q, p1, { c: st0 === 'outline' ? [tr.c[0] * 0.16, tr.c[1] * 0.16, tr.c[2] * 0.2] : [0, 0, 0], a: A * (st0 === 'outline' ? 1 : 0.5), res: 46 }); }
        this.text(tr.name, x, y, p1, { c: tr.c, a: A * (miss ? 0.7 : 1), res: 46 });
        if (j.fs && !miss) { const e = j.dt < 0; this.text(e ? 'FAST' : 'SLOW', jx, y + px * 0.86, 13 * big, { c: e ? this.C[0] : this.C[1], a: al, res: 24 }); if (o.showMs) this.text((e ? '-' : '+') + Math.abs(j.dt * 1000).toFixed(0), jx, y + px * 1.36, 13 * big, { c: WHITE, a: al * 0.8, res: 34 }); }
      }
    }
    const V = st.view, sf = V.safe || { t: 0, r: 0, b: 0, l: 0 }, right = !(V.block && V.block.x > this.css[0] / 2 && V.block.w < this.css[0] * 0.6), top = R.y + Math.max(8, R.y ? 6 : sf.t + 6), ex = right ? this.css[0] - sf.r - 58 : sf.l + 58, al = right ? 1 : 0;
    if (H.score && o.score !== false) {
      const v = sc.score, str = String(v).padStart(String(sc.spec.score.max).length, '0'), px = 23 * Math.min(1.25, big);
      let lead = str.length - String(v).length; const adv = this.atlas.text('0', 34 * this.dpr, this.nf).adv * (px / this.atlas.text('0', 34 * this.dpr, this.nf).px) * 0.98; let X = ex - adv * str.length * al;
      for (const c of str) { this.text(c, X + adv / 2, top + px * 0.55, px, { a: lead-- > 0 ? 0.28 : 1, res: 34, c: this.scoreC }); X += adv; }
      const sw = adv * str.length;
      if (H.life && sc.spec.life.on) { const lw = sw, lh = 5, ly = top + px * 1.25 + 4, lx = ex - sw * al, r = clamp(sc.life / sc.spec.life.max, 0, 1), cl = sc.spec.life.clear / sc.spec.life.max; this.set(SH.QUAD, 0, 0, 0, 0, WHITE, 0.2); this.quadS(lx + lw / 2, ly, lw / 2, lh / 2); const c = this.lifeC || (r < 0.25 ? this.C[1] : r >= cl ? this.C[0] : this.C[2]); this.set(SH.QUAD, 0, 0, 0, 0, c, 1); if (r > 0) this.quadS(lx + (lw * r) / 2, ly, (lw * r) / 2, lh / 2); if (cl > 0.05 && cl < 1) { this.set(SH.QUAD, 0, 0, 0, 0, WHITE, 1); this.quadS(lx + lw * cl, ly, 1, lh); } }
    }
    if (s.progress != null) { const y = R.y + 1.5; this.set(SH.QUAD, 0, 0, 0, 0, WHITE, 0.16); this.quadS(R.x + R.w / 2, y, R.w / 2, 1.5); this.set(SH.QUAD, 0, 0, 0, 0, WHITE, 0.9); const pw = R.w * clamp(s.progress, 0, 1); if (pw > 0) this.quadS(R.x + pw / 2, y, pw / 2, 1.5); }
    if (s.banner) { const a = T - (this.bnT ??= T), k = Math.min(1, a / 0.16), px = Math.min(R.w * 0.105, 74 * big); this.set(SH.QUAD, 0, 0, 0, 0, [0, 0, 0], 0.55 * k); this.quadS(R.x + R.w / 2, R.y + R.h * 0.45, R.w / 2, px * 0.95 * k); this.plates(s.banner, R.x + R.w / 2, R.y + R.h * 0.45, px * (1.25 - 0.25 * k), 26 * (1 - k) + 1.5, { a: k, res: 64 }); } else this.bnT = null;
    if (s.label) this.text(s.label, right ? ex : ex, top + 56 * Math.min(1.25, big), 12, { align: al, a: 0.7, res: 24 });
  }
  /** 今のソフラン位置を先に計算しておく。 */
  prepare(s) { for (const q of s.segs || [s]) q.np = q.rt.scrolls.map((c) => c.pos(s.t)); }

  /** レーンの奥が集まる点(画面座標)。背景の奥行きをそろえる。 */
  vanish(st) { const [w, h] = this.css; if (!st || st.st.kind !== 'plane' || !st.vert || st.k < 0.5) return [st?.ax ?? w / 2, st?.st.kind === 'ring' ? st.ay : h * 0.36]; const v = 1e5; st.loc(0, 0, -(1 + st.k) * st.H * v, 1 + st.k * v, P); return [clamp(P[0] / P[2], -w, w * 2), clamp(P[1] / P[2], 0, h * 0.5)]; }
  /** メニューの背景。 */
  menu(o) {
    if (this.lost) return; const gl = this.gl, [w, h] = this.css; this.time += o.dt; const B = { ...o, w, h, time: this.time, q: this.quality };
    this.bg.render(B); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, this.cv.width, this.cv.height); this.bg.blit(B);
  }
}
export { TAU };
