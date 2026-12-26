// 舞台の配置と投影。画面サイズ・仕様・ギミックから「レーン座標 ⇔ 画面座標」を決める。
//
// 座標: u=レーン(0〜lanes) / v=判定線からの距離(0=線, 1=出現位置) / h=線の手前側へ浮かせる量(px)
// 出力は同次座標 (X,Y,W)。画面位置は (X/W, Y/W)。W を GPU に渡すので奥行きの補間が正しくなる。
import { clamp, lerp, mod, TAU } from '../core/util.js';

const RAD = Math.PI / 180;
const mul3 = (a, b) => [
  a[0] * b[0] + a[1] * b[3] + a[2] * b[6], a[0] * b[1] + a[1] * b[4] + a[2] * b[7], a[0] * b[2] + a[1] * b[5] + a[2] * b[8],
  a[3] * b[0] + a[4] * b[3] + a[5] * b[6], a[3] * b[1] + a[4] * b[4] + a[5] * b[7], a[3] * b[2] + a[4] * b[5] + a[5] * b[8],
  a[6] * b[0] + a[7] * b[3] + a[8] * b[6], a[6] * b[1] + a[7] * b[4] + a[8] * b[7], a[6] * b[2] + a[7] * b[5] + a[8] * b[8],
];
const inv3 = (m) => {
  const [a, b, c, d, e, f, g, h, i] = m, A = e * i - f * h, B = f * g - d * i, C = d * h - e * g;
  let q = a * A + b * B + c * C; if (Math.abs(q) < 1e-12) q = 1e-12;
  return [A / q, (c * h - b * i) / q, (b * f - c * e) / q, B / q, (a * i - c * g) / q, (c * d - a * f) / q, C / q, (b * g - a * h) / q, (a * e - b * d) / q];
};
const FLOW = { down: [1, 0, 0, 1], up: [1, 0, 0, -1], left: [0, 1, -1, 0], right: [0, 1, 1, 0] }; // [Rx,Ry, Dx,Dy] D=手前方向

export class Stage {
  constructor(spec) { this.spec = spec; this.st = spec.stage; this.tr = null; this.mw = 1; this.setLines(null); this.edges(); this.layout({ w: 800, h: 450 }); }
  setLines(chartLines) { this.lineDefs = chartLines || this.st.lines; this.M = this.lineDefs.map(() => [1, 0, 0, 0, 1, 0, 0, 0, 1]); this.I = this.M.slice(); this.alpha = this.lineDefs.map((l) => l.alpha); this.sc = this.lineDefs.map((l) => l.scale); }
  edges() {
    const { lanes, weights } = this.st;
    if (!weights.length) { this.E = null; return; }
    const s = weights.reduce((a, b) => a + b, 0); let c = 0;
    this.E = [0]; for (let i = 0; i < lanes; i++) this.E.push((c += weights[i] / s));
  }
  /** レーン座標 → 0〜1 */
  lx(u) {
    const n = this.st.lanes, E = this.E;
    if (!E) return u / n;
    if (u <= 0) return u * E[1];
    if (u >= n) return 1 + (u - n) * (1 - E[n - 1]);
    const i = Math.floor(u); return E[i] + (E[i + 1] - E[i]) * (u - i);
  }
  ul(x) {
    const n = this.st.lanes, E = this.E;
    if (!E) return x * n;
    if (x <= 0) return x / E[1];
    if (x >= 1) return n + (x - 1) / (1 - E[n - 1]);
    for (let i = 0; i < n; i++) if (x < E[i + 1]) return i + (x - E[i]) / (E[i + 1] - E[i]);
    return n;
  }

  /**
   * @param view {w,h, safe:{t,r,b,l}, block:{x,y,w,h}|null, touch}  block は YouTube プレイヤーなど避ける場所
   * @param user {width, judge, tilt, shift} 遊ぶ人の微調整
   */
  layout(view, user = {}) {
    const st = this.st, { w, h } = view, sf = view.safe || { t: 0, r: 0, b: 0, l: 0 }, bl = view.block;
    let R = { x: sf.l, y: 0, w: w - sf.l - sf.r, h };
    const band = bl && bl.w > R.w * 0.6;
    if (band) { if (bl.y + bl.h / 2 < h / 2) R = { ...R, y: bl.y + bl.h, h: h - bl.y - bl.h }; else R = { ...R, h: bl.y }; }
    this.view = view; this.R = R; this.w = w; this.h = h; this.user = user;
    const portrait = h > w * 1.05, vert = st.flow === 'down' || st.flow === 'up';
    this.portrait = portrait; this.vert = vert;
    const A = vert ? R.h : R.w, C = vert ? R.w : R.h, small = Math.min(w, h);
    const relax = view.touch ? (small < 520 ? 1.8 : 1.3) : small < 520 ? 1.5 : 1;
    let cross = Math.min(C * (portrait ? st.widthP : st.width), A * st.ratio * relax) * (user.width || 1);
    cross = Math.min(cross, C * 1.0);
    const jf = clamp((portrait ? st.judgeYP : st.judgeY) + (user.judge || 0), 0.06, 0.97);
    this.cross = cross;
    this.K0 = st.persp * (user.tilt ?? 1) * (portrait && st.kind === 'plane' ? 0.75 : 1);
    this.H0 = A * jf * st.len;
    if (st.kind === 'ring') {
      const m = Math.min(R.w, R.h - (portrait ? 0 : 8));
      this.rad = m * st.ringR * (user.width || 1);
      this.ax = R.x + R.w / 2; this.ay = R.y + R.h * (portrait ? 0.56 : 0.5) + (user.judge || 0) * R.h * 0.5;
      this.noteH = this.rad * 2 * st.noteH;
    } else if (st.kind === 'panel') {
      const rows = Math.ceil(st.lanes / st.cols), cell = Math.min((R.w * 0.96) / st.cols, (R.h * 0.94) / rows) * (user.width || 1);
      this.cell = cell; this.rows = rows; this.ax = R.x + R.w / 2; this.ay = R.y + R.h * (portrait ? 0.6 : 0.5) + (user.judge || 0) * R.h * 0.5;
      if (portrait) this.ay = Math.min(this.ay, R.y + R.h - (rows * cell) / 2 - sf.b - 8);
      this.cross = cell * st.cols; this.noteH = cell * (1 - st.gap);
    } else if (st.kind === 'scan') {
      this.ax = R.x + R.w / 2; this.ay = R.y + R.h / 2;
      this.top = -R.h * 0.36; this.bot = R.h * 0.38; this.noteH = Math.min(cross / st.lanes * 1.5, small * 0.24) * (st.noteH / 0.11);
    } else {
      if (vert) { this.ax = R.x + R.w / 2 + (user.shift || 0) * R.w; this.ay = st.flow === 'down' ? R.y + R.h * jf : R.y + R.h * (1 - jf); } else { this.ax = st.flow === 'right' ? R.x + R.w * jf : R.x + R.w * (1 - jf); this.ay = R.y + R.h * (portrait ? 0.5 : 0.46); }
      this.noteH = cross * st.noteH;
    }
    // プレイヤー枠とレーンが重ならないように横へずらす・縮める
    if (bl && !band) this.avoid(bl, R);
    this.D = Math.hypot(R.w, R.h);
    this.update(null, 0);
  }
  avoid(bl, R) {
    const left = bl.x + bl.w / 2 < this.w / 2, pad = 6, edgeX = left ? bl.x + bl.w + pad : bl.x - pad, by = bl.y + bl.h;
    const kind = this.st.kind;
    if (kind !== 'plane') {
      const half = kind === 'ring' ? this.rad + this.noteH * 0.5 : this.cross / 2 + (kind === 'scan' ? this.noteH / 2 : 0);
      const room = left ? R.x + R.w - edgeX : edgeX - R.x;
      if (left ? this.ax - half < edgeX : this.ax + half > edgeX) {
        const k = Math.min(1, room / 2 / half);
        this.ax = left ? Math.min(edgeX + half * k, R.x + R.w - half * k) : Math.max(edgeX - half * k, R.x + half * k);
        if (k < 1) { this.rad *= k; this.cell *= k; this.cross *= k; this.noteH *= k; }
      }
      return;
    }
    if (!this.vert || this.lineDefs.length > 2) return;
    const half = this.cross / 2, k = this.K0, dy = this.ay - by; // プレイヤー下端でのレーンの半幅
    if (dy >= this.H0) return;
    const q = clamp(dy / this.H0, 0, 1), v = q / (1 + k - k * q), s = 1 / (1 + k * v), hw = half * s;
    const cur = left ? this.ax - hw : this.ax + hw, need = left ? edgeX - cur : cur - edgeX;
    if (need <= 0) return;
    const room = left ? R.x + R.w - (this.ax + half) - 2 : this.ax - half - R.x - 2;
    const mv = Math.min(need, Math.max(0, room));
    this.ax += left ? mv : -mv;
    if (need > mv) { // まだ足りない分は幅を縮める
      const rest = need - mv, nk = clamp(1 - rest / (half * (1 + s)), 0.5, 1), nh = half * nk;
      this.cross *= nk; this.noteH *= nk; this.ax += (left ? 1 : -1) * (half - nh);
    }
  }

  /** ギミックの値を反映する。毎フレーム呼ぶ。 */
  update(chan, t, shake = 0) {
    const R = this.R, g = (k, id = 0) => (chan ? chan.val(k, id, t) : undefined);
    this.k = Math.max(0, this.K0 * (g('cam.persp') ?? 1)); this.H = this.H0;
    this.laneMul = Math.max(0.01, (g('lane.width') ?? 1) * this.mw);
    const cx = R.x + R.w / 2, cy = R.y + R.h / 2, z = Math.max(0.02, g('cam.zoom') ?? 1), ro = (g('cam.roll') ?? 0) * RAD, sw = clamp(g('cam.swing') ?? 0, -1.5, 1.5);
    let tx = (g('cam.x') ?? 0) * R.w, ty = (g('cam.y') ?? 0) * R.h;
    if (shake) { const a = shake * Math.min(R.w, R.h) * 0.02; tx += Math.sin(t * 91.7) * a; ty += Math.cos(t * 73.3) * a; }
    const c = Math.cos(ro) * z, s = Math.sin(ro) * z;
    let cam = [c, -s, cx + tx - c * cx + s * cy, s, c, cy + ty - s * cx - c * cy, 0, 0, 1];
    if (sw) cam = mul3([1, 0, 0, 0, 1, 0, sw / R.w, 0, 1 - (sw * cx) / R.w], cam);
    if (this.tr) cam = mul3(this.tr, cam);
    this.cam = cam; this.zoom = z;
    const f = this.st.kind === 'plane' ? FLOW[this.st.flow] || FLOW.down : FLOW.down;
    for (let i = 0; i < this.lineDefs.length; i++) {
      const l = this.lineDefs[i], x = l.x + (g('line.x', i) ?? 0), y = l.y + (g('line.y', i) ?? 0), r = (l.rot + (g('line.rot', i) ?? 0)) * RAD, sc = Math.max(0.01, l.scale * (g('line.scale', i) ?? 1));
      const co = Math.cos(r) * sc, si = Math.sin(r) * sc;
      this.sc[i] = sc; this.alpha[i] = clamp(chan?.get('line.alpha', i) ? (l.alpha || 1) * g('line.alpha', i) : l.alpha, 0, 1);
      const rx = co * f[0] - si * f[1], ry = si * f[0] + co * f[1], dx = co * f[2] - si * f[3], dy = si * f[2] + co * f[3];
      this.M[i] = mul3(cam, [rx, dx, this.ax + x * R.w, ry, dy, this.ay + y * R.h, 0, 0, 1]);
      this.I[i] = inv3(this.M[i]);
    }
  }

  /** ローカル(px, 線の上が原点) → 画面の同次座標 */
  loc(line, X, Y, W, o) { const m = this.M[line]; o[0] = m[0] * X + m[1] * Y + m[2] * W; o[1] = m[3] * X + m[4] * Y + m[5] * W; o[2] = m[6] * X + m[7] * Y + m[8] * W; return o; }
  /** レーン u の、線の上での横位置(px) */
  xpx(u) { return (this.lx(u) - 0.5) * this.cross * this.laneMul; }
  wv(v) { return Math.max(0.03, 1 + this.k * v); }
  project(line, u, v, h, o) {
    const kind = this.st.kind;
    if (kind === 'ring') { const a = (this.st.ringStart + (this.st.ringSweep * u) / this.st.lanes) * RAD, r = this.ringR(v) + h; return this.loc(line, r * Math.cos(a), r * Math.sin(a), 1, o); }
    if (kind === 'panel') { const c = this.cellPos(u); return this.loc(line, c[0], c[1] - h, 1, o); }
    if (kind === 'scan') return this.loc(line, this.xpx(u), lerp(this.top, this.bot, v) - h, 1, o);
    const W = this.wv(v);
    return this.loc(line, this.xpx(u), -(1 + this.k) * this.H * v - h, W, o);
  }
  ringR(v) {
    const k = this.k;
    if (this.st.ringFlow === 'in') return this.rad * (1 + (1.3 * (1 + k) * v) / Math.max(0.1, 1 + k * v));
    return (this.rad * Math.max(0, 1 - v)) / Math.max(0.1, 1 + k * v);
  }
  cellPos(u) { const i = clamp(Math.floor(u), 0, this.st.lanes - 1), c = i % this.st.cols, r = Math.floor(i / this.st.cols); return [(c + 0.5 - this.st.cols / 2) * this.cell, (r + 0.5 - this.rows / 2) * this.cell]; }
  /** 距離 v での縮尺(線の上=1) */
  scaleAt(v) { if (this.st.kind === 'plane') return 1 / this.wv(v); if (this.st.kind === 'ring') return clamp(this.ringR(v) / this.rad, 0.12, 1.4); return 1; }
  /** 厚み px(縮尺込みで見た目が比例する)を v の差に直す */
  dv(px, v) { const W = this.wv(v); return (px * W) / ((1 + this.k) * this.H); }

  /** 画面の点 → 触れているラインとレーン。d は優先度の低さ。 */
  hits(x, y) {
    const st = this.st, n = st.lanes, out = [];
    if (st.touch === 'split' && st.kind === 'plane') { const u = Math.floor(clamp((x - this.R.x) / this.R.w, 0, 0.9999) * n) + 0.5; for (let i = 0; i < this.M.length; i++) out.push({ line: i, u0: u, u1: u, d: 0 }); return out; }
    const L = [];
    for (let i = 0; i < this.M.length; i++) {
      const m = this.I[i], W = m[6] * x + m[7] * y + m[8], X = (m[0] * x + m[1] * y + m[2]) / W, Y = (m[3] * x + m[4] * y + m[5]) / W;
      if (st.kind === 'ring') {
        if (Math.hypot(X, Y) < this.rad * 0.3) continue;
        const u = (mod(Math.atan2(Y, X) - st.ringStart * RAD, TAU) / (st.ringSweep * RAD)) * n;
        for (const q of [u, u - (360 / st.ringSweep) * n, u + (360 / st.ringSweep) * n]) if (q > -1 && q < n + 1) out.push({ line: i, u0: q, u1: q, d: 0 });
      } else if (st.kind === 'panel') {
        const c = Math.floor(X / this.cell + st.cols / 2), r = Math.floor(Y / this.cell + this.rows / 2);
        if (c >= 0 && c < st.cols && r >= 0 && r < this.rows) { const u = r * st.cols + c + 0.5; out.push({ line: i, u0: u, u1: u, d: 0 }); }
      } else {
        const u = this.ul(X / (this.cross * this.laneMul) + 0.5), dist = Math.abs(Y) * this.sc[i];
        if (this.alpha[i] <= 0.01 && this.M.length > 1) continue;
        L.push({ line: i, u0: u, u1: u, d: 0, dist });
      }
    }
    if (L.length > 1 && st.reach > 0) { L.sort((a, b) => a.dist - b.dist); return [L[0]]; }
    return out.length ? out : L;
  }
  /** スキャン型で使う、上下位置(0〜1)。 */
  scanPos(y) { const m = this.I[0], q = (m[3] * this.ax + m[4] * y + m[5]) / (m[6] * this.ax + m[7] * y + m[8]); return (q - this.top) / (this.bot - this.top); }
}
