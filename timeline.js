// 譜面エディタの紙面。上が未来。描画・座標変換・当たり判定・指とマウスの操作。
import { clamp, ease, hexRgb, inkOn, mixHex } from '../core/util.js';
import { gradient, hasGrad, stopsOf } from '../core/grad.js';
import { TPB } from '../core/timing.js';
import { endTick, pathAt } from '../game/compile.js';
import { BPM, SIG, ZOOM } from './core.js';
import { REV_EV, SPEC_EV, layerColor } from '../spec/model.js';

/** 紙面の色。画面のデザインに合わせて差し替えられる。 */
export const PAPER = { lane: '#0b1232', out: '#060a1c', line: '#4d62b8', text: '#ffffff', sub: '#a4afdb', play: '#ff4f93', sel: '#ffffff', acc: '#ffd21f', wave: '#2f6fd0', font: 'system-ui,sans-serif' };
/** 刻み線の色。約分した分母ごとに変えて、何分音符の線かを見分けられるようにする。 */
const TINT = { 2: '#5ab4ff', 3: '#c98aff', 4: '#ffd84d', 6: '#ff86c4', 8: '#ff9d57', 12: '#4fe0c8', 16: '#8bee7a', 24: '#e79bff', 32: '#ffc27d', 48: '#8fd2ff', 5: '#ff7d7d', 7: '#7dffd2' };
const EVC = { [BPM]: '#e9edf8', [SIG]: '#8f9ab5', [SPEC_EV]: '#5fdcec', [REV_EV]: '#ff9d5c' }, REVC = '#ff9d5c', SPECC = '#5fdcec', BAD = { error: '#ff4d4d', warn: '#ffb02e', info: '#4db8ff' };
const gcd = (a, b) => (b ? gcd(b, a % b) : a);
/** 線が細かすぎるときに、見える間隔になる約数へ落とす。 */
const thin = (snap, px, min) => { if (px / snap >= min) return snap; for (let d = Math.min(snap, Math.floor(px / min)); d > 1; d--) if (snap % d === 0) return d; return 1; };

export class Timeline {
  constructor(cv, core, o) { this.cv = cv; this.c = core; this.o = o; this.ps = new Map(); this.act = null; this.hover = null; this.peaks = null; this.sp = core.spec; this.E = null; this.touch = o.touch; this.need = true; this.off = []; this.fr = []; this.bind(); this.un = core.on(() => { this.need = true; }); }
  dispose() { this.off.forEach((f) => f()); this.un(); }
  size() {
    const r = this.cv.getBoundingClientRect(), d = Math.min(2.5, devicePixelRatio || 1), w = Math.max(10, r.width), h = Math.max(10, r.height); this.rc = r; if (this.w !== w || this.h !== h || this.d !== d) { this.w = w; this.h = h; this.d = d; this.cv.width = Math.round(w * d); this.cv.height = Math.round(h * d); this.need = true; }
    const small = w < 620; this.gut = small ? 38 : 60; this.mini = small ? 24 : 34; this.evw = this.c.tool === 'event' || !small ? clamp(w * 0.26, 96, 170) : 26; const free = w - this.gut - this.mini - this.evw; this.lw = small ? free : Math.min(free, Math.max(380, Math.min(720, Math.max(...this.c.segs.map((q) => q.spec.stage.lanes)) * 52))); this.lx = this.gut + (small ? 0 : (free - this.lw) / 2); this.ex = this.lx + this.lw; if (!small) this.ex = Math.min(this.ex, w - this.mini - this.evw); this.base = h - (this.pad ?? (small ? 64 : 90)); this.nh = small ? 13 : 12;
  }
  get ppt() { return (this.c.zoom * 92) / TPB; }
  y(t) { return this.base - (t - this.c.view) * this.ppt; }
  t(y) { return this.c.view + (this.base - y) / this.ppt; }
  /** 横の位置を、仕様 sp のレーンで計算するようにする(途中で仕様が変わる譜面用)。 */
  use(sp) { if (this.sp !== sp) { this.sp = sp; this.E = null; } return this; }
  /** t の所の仕様で計算する。 */
  at0(t) { return this.use(this.c.specAt(Math.max(0, t))); }
  edge(u) { const W = this.sp.stage.weights, n = this.sp.stage.lanes; if (!W.length) return u / n; if (!this.E) { const s = W.reduce((a, b) => a + b, 0); let q = 0; this.E = [0, ...W.map((v) => (q += v / s))]; } const i = clamp(Math.floor(u), 0, n - 1); return this.E[i] + (this.E[i + 1] - this.E[i]) * (u - i); }
  x(u) { return this.lx + this.edge(u) * this.lw; }
  u(x) { const q = (x - this.lx) / this.lw, n = this.sp.stage.lanes; if (!this.sp.stage.weights.length) return q * n; this.edge(0); for (let i = 0; i < n; i++) if (q < this.E[i + 1] || i === n - 1) return i + (q - this.E[i]) / (this.E[i + 1] - this.E[i]); return n; }
  endT() { const c = this.c, d = this.o.dur?.() || 0; return Math.max(c.chart.notes.length ? endTick(c.chart.notes[c.chart.notes.length - 1]) + TPB * 8 : 0, d ? c.timing.tick(Math.max(0, d - c.chart.offset)) : 0, TPB * 64); }

  // ---- 描画 ----
  draw() {
    this.size(); if (!this.need && !this.c.playing && !this.act) return; this.need = false;
    const g = this.cv.getContext('2d'), c = this.c, { w, h, d } = this, K = PAPER, im = K.img; this.K = K; g.setTransform(d, 0, 0, d, 0, 0); if (im) g.clearRect(0, 0, w, h); g.globalAlpha = im ? im.veil * 0.72 : 1; g.fillStyle = K.out; if (im) { g.fillRect(0, 0, this.lx, h); g.fillRect(this.lx + this.lw, 0, w - this.lx - this.lw, h); } else g.fillRect(0, 0, w, h); g.globalAlpha = im ? im.veil : 1; g.fillStyle = K.lane; g.fillRect(this.lx, 0, this.lw, h); g.globalAlpha = 1;
    const t0 = this.t(h), t1 = this.t(0), px = TPB * this.ppt, pad = 34 / this.ppt;
    const SG = c.segs.filter((q) => q.t <= t1 + pad && q.t1 >= t0 - pad).map((q) => ({ ...q, ya: q.k ? Math.min(h, this.y(q.t)) : h, yb: q.t1 === Infinity ? 0 : Math.max(0, this.y(q.t1)) }));
    for (const q of SG) { const st = q.spec.stage; if (!st.colors.length || st.lanes > 10) continue; this.use(q.spec); st.colors.forEach((k, i) => { if (!k || k === '#ffffff') return; g.fillStyle = k; g.globalAlpha = 0.09; g.fillRect(this.x(i), q.yb, this.x(i + 1) - this.x(i), q.ya - q.yb); }); g.globalAlpha = 1; }
    if (this.peaks && this.o.wave?.()) { g.fillStyle = K.wave; g.globalAlpha = 0.34; const cx = this.lx + this.lw / 2, P = this.peaks; g.beginPath(); let a = 0; for (let y = 0; y <= h; y += 2) { const tk = this.t(y), s = (tk < 0 ? tk * c.timing.bpms[0].k : c.timing.sec(tk)) + c.chart.offset, v = s < 0 ? 0 : P[Math.floor(s * 100)] || 0; a = v * this.lw * 0.48; g.rect(cx - a, y, a * 2, 2); } g.fill(); g.globalAlpha = 1; }
    this.grid(g, t0, t1, px);
    // レーン
    for (const q of SG) { const st = q.spec.stage, L = st.lanes; this.use(q.spec); g.strokeStyle = K.line; for (let i = 0; i <= L; i++) { const x = Math.round(this.x(i)) + 0.5, e = i === 0 || i === L, m = st.div > 0 && i % st.div === 0; g.globalAlpha = e ? 1 : m ? 0.55 : 0.24; g.lineWidth = e ? 2 : 1; g.beginPath(); g.moveTo(x, q.yb); g.lineTo(x, q.ya); g.stroke(); } } g.globalAlpha = 1;
    this.revs(g, t0, t1); this.cuts(g, SG); this.sims(g, t0, t1);
    // ノーツ
    const A = this.act, drag = A?.kind === 'move' ? A : null, rl = A?.kind === 'relay' ? A : !A && c.tool === 'relay' ? this.hover?.relay : null, vis = c.chart.notes.filter((n) => n.t <= t1 + pad && endTick(n) >= t0 - pad && !c.layOf(n).hide), LY = c.chart.layers; this.lint = this.o.lint?.() || null; this.nl = LY.length; if (LY.length > 1) vis.sort((a, b) => (a.y || 0) - (b.y || 0) || a.t - b.t);
    for (const pass of [0, 1]) for (const n of vis) { const on = (n.n || 0) === c.line; if ((pass === 0) === on || (drag && !drag.copy && c.sel.has(n.i)) || rl?.note?.i === n.i) continue; this.note(g, n, on ? ((n.y || 0) === c.layer || LY.length < 2 ? 1 : c.layOf(n).lock ? 0.3 : 0.5) : 0.15, c.sel.has(n.i)); }
    if (drag) for (const n of drag.prev) this.note(g, n, 0.95, true);
    if (rl?.note) { this.note(g, rl.note, 1, true); const q = this.at(rl.note, rl.i); this.mark(g, { ...this.box(q, 1e9, false, rl.note.t), n: rl.note, i: rl.i }, true, false); }
    if (A?.ghost) this.note(g, A.ghost, 0.9, false, true); else if (this.hover?.ghost) this.note(g, this.hover.ghost, 0.42, false);
    this.fr = rl || A?.kind === 'put' || A?.kind === 'box' ? [] : this.frames(drag ? drag.prev : null); this.whole = null; this.marks(g);
    this.events(g, t0, t1); if (A?.kind === 'rev' || A?.kind === 'cut') this.band(g, A);
    if (this.o.live) for (const n of this.o.live()) this.note(g, n, 0.9, false); // 録音中のノーツ
    if (A?.box) { const b = A.box; g.fillStyle = K.acc; g.globalAlpha = 0.12; g.fillRect(b[0], b[1], b[2] - b[0], b[3] - b[1]); g.globalAlpha = 1; g.strokeStyle = K.acc; g.setLineDash([5, 4]); g.lineWidth = 2; g.strokeRect(Math.min(b[0], b[2]), Math.min(b[1], b[3]), Math.abs(b[2] - b[0]), Math.abs(b[3] - b[1])); g.setLineDash([]); }
    // 再生位置
    const py = this.y(c.cursor); if (py > -10 && py < h + 10) { g.fillStyle = K.play; g.fillRect(this.lx - 6, py - 1.25, this.ex + this.evw - this.lx + 6, 2.5); g.beginPath(); g.moveTo(this.lx - 8, py - 9); g.lineTo(this.lx + 5, py); g.lineTo(this.lx - 8, py + 9); g.fill(); }
    this.minimap(g); if (A?.tip) this.tip(g, A.tip, A.tx, A.ty); else if (this.hover?.msg) this.tip(g, this.hover.msg, this.hover.x, this.hover.y - 52, BAD[this.hover.sev]);
  }
  /** 拍線・小節線・刻み線と、左の位置の文字。 */
  grid(g, t0, t1, px) {
    const c = this.c, K = this.K, x0 = this.lx, x1 = this.lx + this.lw, div = (this.div = c.snap > 1 ? thin(c.snap, px, this.touch ? 7 : 5.5) : 1), L = c.timing.lines(Math.max(0, t0 - TPB * 2), t1);
    if (div > 1) {
      const st = TPB / div, by = new Map(); for (const b of L) { const len = c.timing.sigAt(b.t).beat; for (let k = Math.max(1, Math.floor((t0 - b.t) / st)); k * st < len - 0.5; k++) { const t = b.t + k * st; if (t > t1) break; const q = div / gcd(k, div); let P = by.get(q); if (!P) by.set(q, (P = [])); P.push(Math.round(this.y(t)) + 0.5); } }
      g.lineWidth = 1; for (const [q, P] of by) { g.strokeStyle = TINT[q] || K.line; g.globalAlpha = q <= 4 ? 0.5 : q <= 16 ? 0.38 : q <= 48 ? 0.32 : 0.55; g.beginPath(); for (const y of P) { g.moveTo(x0, y); g.lineTo(x1, y); } g.stroke(); }
      // 大きく拡大したときは、拍の中の位置も分数で出す
      const lab = thin(c.snap, px, 46); if (lab > 1 && px > 150) { const s2 = TPB / lab; g.font = `700 12px ${K.font}`; g.textAlign = 'right'; g.textBaseline = 'middle'; for (const b of L) { const len = c.timing.sigAt(b.t).beat; for (let k = Math.max(1, Math.floor((t0 - b.t) / s2)); k * s2 < len - 0.5; k++) { const t = b.t + k * s2; if (t > t1) break; const a = gcd(k, lab); if (lab / a > 96) continue; g.fillStyle = TINT[lab / a] || K.sub; g.globalAlpha = 0.95; g.fillText(`${k / a}/${lab / a}`, x0 - 6, this.y(t)); } } }
    }
    g.globalAlpha = 1; g.textAlign = 'right'; g.textBaseline = 'middle';
    for (const b of L) { if (b.t < t0 - 10) continue; const y = Math.round(this.y(b.t)) + 0.5; if (!b.measure && px < 7) continue; g.strokeStyle = b.measure ? K.text : K.line; g.globalAlpha = b.measure ? 0.85 : 0.8; g.lineWidth = b.measure ? 2 : 1; g.beginPath(); g.moveTo(x0 - (b.measure ? 8 : 0), y); g.lineTo(b.measure ? this.ex + this.evw : x1, y); g.stroke(); g.globalAlpha = 1; if (b.measure && px * 4 > 14) { g.font = `700 ${this.gut < 40 ? 14 : 16}px ${K.font}`; g.fillStyle = K.text; g.fillText(String(b.m + 1), x0 - 10, y - 1); } else if (px > 60) { g.font = `500 12px ${K.font}`; g.fillStyle = K.sub; g.fillText('.' + (c.timing.pos(b.t).b + 1), x0 - 6, y); } }
  }
  /** 途中で仕様が変わる所の線と、入れ替わる長さ。 */
  cuts(g, SG) {
    const K = this.K, x0 = this.lx, W = this.lw; for (const q of SG) {
      if (!q.k) continue; const y = this.y(q.t); if (y < -40 || y > this.h + 40) { if (y > this.h + 40 || this.y(q.t - q.len) < 0) continue; } const ya = this.y(q.t - q.len); g.save(); g.beginPath(); g.rect(x0, y, W, ya - y); g.clip(); g.strokeStyle = SPECC; g.globalAlpha = 0.16; g.lineWidth = 6; for (let x = x0 - (ya - y); x < x0 + W; x += 22) { g.beginPath(); g.moveTo(x, ya); g.lineTo(x + (ya - y), y); g.stroke(); } g.restore();
      g.globalAlpha = 1; g.strokeStyle = SPECC; g.lineWidth = 3; g.beginPath(); g.moveTo(x0 - 8, y); g.lineTo(x0 + W, y); g.stroke(); g.font = `700 14px ${K.font}`; const t = `ここから「${q.spec.name}」`, w = g.measureText(t).width + 18; g.fillStyle = SPECC; g.beginPath(); g.roundRect(x0 + 6, y - 27, w, 23, 4); g.fill(); g.fillStyle = '#04141a'; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText(t, x0 + 15, y - 15);
    }
  }
  /** 逆走: 見せる場所(長さと、流れるノーツの影)と、もとの区間。 */
  revs(g, t0, t1) {
    const c = this.c, K = this.K, x0 = this.lx, W = this.lw, T = c.timing; this.revH = null; const E = c.chart.events.filter((e) => e.k === REV_EV); if (!E.length) return; const G = (c.rt?.segs || []).flatMap((s) => s.revs);
    for (const e of E) {
      const r = G.find((q) => q.i === e.i), end = c.revEnd(e), on = c.evSel.has(e.i), { a, b } = e.v;
      if (e.t < t1 && end > t0) { // 見せる場所
        const y0 = this.y(e.t), y1 = this.y(end); g.fillStyle = REVC; g.globalAlpha = on ? 0.2 : 0.12; g.fillRect(x0, y1, W, y0 - y1); g.save(); g.beginPath(); g.rect(x0, y1, W, y0 - y1); g.clip(); g.strokeStyle = REVC; g.globalAlpha = 0.3; g.lineWidth = 3; const m = x0 + W / 2, s = Math.min(26, W * 0.06); for (let y = y0 - 18; y > y1; y -= 54) { g.beginPath(); g.moveTo(m - s, y); g.lineTo(m, y - s * 0.62); g.lineTo(m + s, y); g.stroke(); } g.restore();
        if (r) for (const n of r.notes) { const q = r.lay[n.layer], tk = T.tick(q.T.when(q.p0 + (q.b - n.pos), r.t0)); if (!Number.isFinite(tk) || tk < t0 - 50 || tk > t1 + 50 || tk > end + 2) continue; this.at0(e.t); const A = this.x(n.x * r.k), B = this.x((n.x + n.w) * r.k), y = this.y(tk); g.globalAlpha = 0.7; g.strokeStyle = n.hd?.look.color || REVC; g.setLineDash([4, 3]); g.lineWidth = 1.6; g.beginPath(); g.roundRect(A + 1.5, y - this.nh * 0.4, Math.max(3, B - A - 3), this.nh * 0.8, 2); g.stroke(); g.setLineDash([]); }
        g.globalAlpha = 1; g.strokeStyle = REVC; g.lineWidth = 2.5; for (const y of [y0, y1]) { g.beginPath(); g.moveTo(x0, y); g.lineTo(x0 + W, y); g.stroke(); }
        const beats = +((b - a) / TPB).toFixed(2), took = +((end - e.t) / TPB).toFixed(2), s1 = `逆走 ${beats}拍ぶん(${T.pos(a).m + 1}〜${T.pos(Math.max(a, b - 1)).m + 1}小節)${Math.abs(took - beats) > 0.01 ? `を ${took}拍で` : ''}`; g.font = `700 14px ${K.font}`; const w = g.measureText(s1).width + 18, yy = clamp(y0 - 27, Math.min(y0 - 27, y1 + 4), this.h - 30); g.fillStyle = REVC; g.beginPath(); g.roundRect(x0 + W - w - 6, yy, w, 23, 4); g.fill(); g.fillStyle = '#1a0a00'; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText(s1, x0 + W - w + 3, yy + 12);
      }
      if (a < t1 && b > t0) { // もとの区間
        const ya = this.y(a), yb = this.y(b); g.globalAlpha = on ? 0.13 : 0.05; g.fillStyle = REVC; g.fillRect(x0, yb, W, ya - yb); g.globalAlpha = 1; g.strokeStyle = REVC; g.lineWidth = on ? 4 : 2.5; g.beginPath(); g.moveTo(x0 + 12, yb + 1); g.lineTo(x0 + 2, yb + 1); g.lineTo(x0 + 2, ya - 1); g.lineTo(x0 + 12, ya - 1); g.stroke();
      }
      if (on && c.evSel.size === 1) { this.revH = { id: e.i, L: [] }; for (const [k, t, s1] of [['b', b, '区間の終わり'], ['a', a, '区間の頭']]) { const y = this.y(t); if (y < -30 || y > this.h + 30) continue; g.font = `700 13px ${K.font}`; const w = g.measureText(s1).width + 34, X = x0 + 4, Y = k === 'b' ? y - 30 : y + 3; g.fillStyle = REVC; g.beginPath(); g.roundRect(X, Y, w, 27, 5); g.fill(); g.strokeStyle = '#1a0a00'; g.lineWidth = 2; g.lineCap = 'round'; g.beginPath(); g.moveTo(X + 12, Y + 7); g.lineTo(X + 12, Y + 20); g.moveTo(X + 8, Y + 11); g.lineTo(X + 12, Y + 7); g.lineTo(X + 16, Y + 11); g.moveTo(X + 8, Y + 16); g.lineTo(X + 12, Y + 20); g.lineTo(X + 16, Y + 16); g.stroke(); g.lineCap = 'butt'; g.fillStyle = '#1a0a00'; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText(s1, X + 24, Y + 14); this.revH.L.push([X, Y, X + w, Y + 27, k]); } }
    } g.globalAlpha = 1;
  }
  /** 引っぱっている最中の、逆走の区間・仕様が変わる場所。 */
  band(g, a) { const x0 = this.lx, W = this.lw; if (a.kind === 'cut') { const y = this.y(a.t); g.strokeStyle = SPECC; g.lineWidth = 4; g.setLineDash([9, 6]); g.beginPath(); g.moveTo(x0 - 8, y); g.lineTo(x0 + W, y); g.stroke(); g.setLineDash([]); return; } const y0 = this.y(Math.min(a.a, a.b)), y1 = this.y(Math.max(a.a, a.b)); g.fillStyle = REVC; g.globalAlpha = 0.25; g.fillRect(x0, y1, W, y0 - y1); g.globalAlpha = 1; g.strokeStyle = REVC; g.lineWidth = 3; g.strokeRect(x0, y1, W, Math.max(2, y0 - y1)); }
  color(n, d = this.c.defOf(n)) { const l = d.look; if (l.laneColor) { const q = this.c.specAt(n.t).stage.colors[Math.floor(n.x)]; if (q) return q; } return l.color; }
  /** 色が変わる帯の、塗りと線。すっかり消える所も、つかめるように少しだけ残す。 */
  gradFill(g, n, body, base) {
    const e = endTick(n), f = gradient(stopsOf(n, body), hexRgb(base)), y0 = this.y(n.t), y1 = this.y(e), A = g.createLinearGradient(0, y0, 0, y1), B = g.createLinearGradient(0, y0, 0, y1), q = [0, 0, 0, 0], N = 16, a0 = Math.max(0.05, body.alpha || 0.42);
    for (let i = 0; i <= N; i++) { f(n.t + ((e - n.t) * i) / N, q); const c = `${Math.round(q[0] * 255)},${Math.round(q[1] * 255)},${Math.round(q[2] * 255)}`, r = q[3] / a0; A.addColorStop(i / N, `rgba(${c},${clamp(r * 0.4, 0.07, 0.85).toFixed(3)})`); B.addColorStop(i / N, `rgba(${c},${clamp(0.3 + r * 0.7, 0.3, 1).toFixed(3)})`); } return [A, B];
  }
  note(g, n, al, sel, big) {
    const c = this.c, K = this.K, d = c.defOf(n), fill = this.color(n, d), dark = '#05070e', nh = this.nh * (big ? 1.15 : 1), bad = this.lint?.get(n.i); this.at0(n.t); g.globalAlpha = al;
    if (n.p) {
      const L = [], R = [], bc = d.look.body.color || fill, k0 = d.look.body.w ?? 1, put = (t, x, w) => { const m = x + w / 2, q = (w / 2) * k0, y = this.y(t); let A = this.x(m - q), B = this.x(m + q); if (B - A < 2) { const z = (A + B) / 2; A = z - 1; B = z + 1; } L.push([A, y]); R.push([B, y]); }; let a = { t: n.t, x: n.x, w: n.w, e: n.e }; put(n.t, n.x, n.w);
      for (const b of n.p) { if (b.k === 'on') continue; const e = a.e || 'linear', st = e === 'linear' || (a.x === b.x && a.w === b.w) ? 1 : 16; if (e === 'hold') { put(b.t, a.x, a.w); put(b.t, b.x, b.w); } else for (let i = 1; i <= st; i++) { const r = ease(e, i / st); put(a.t + ((b.t - a.t) * i) / st, a.x + (b.x - a.x) * r, a.w + (b.w - a.w) * r); } a = b; }
      g.beginPath(); L.forEach((q, i) => (i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]))); for (let i = R.length - 1; i >= 0; i--) g.lineTo(R[i][0], R[i][1]); g.closePath(); const G = hasGrad(n, d.look.body) ? this.gradFill(g, n, d.look.body, bc) : null; if (G) { g.globalAlpha = al; g.fillStyle = G[0]; } else { g.fillStyle = bc; g.globalAlpha = al * 0.4; } g.fill(); g.globalAlpha = al; g.strokeStyle = sel ? K.sel : G ? G[1] : bc; g.lineWidth = sel ? 2 : 1; g.stroke();
      const Z = c.endDef(n, true), last = n.p.length - 1; n.p.forEach((q, i) => {
        const y = this.y(q.t); if (i < last) { this.dot(g, this.at(n, i), q.k, y, nh, q.g?.c || fill); return; }
        if (!Z.def || (Z.own && d.tail === 'none')) { this.none(g, q, y, nh, sel); return; } if (!Z.own) { this.headBar(g, q, y, nh * 0.86, Z.def, this.color({ ...n, x: q.x }, Z.def), dark, sel, null); return; }
        this.bar(g, q.x, q.w, y, nh * 0.72, d.tail === 'flick' ? '#ff4f93' : fill, dark, sel); if (d.tail === 'flick') this.arrow(g, this.x(q.x + q.w / 2), y - nh * 0.9, -90, '#ff4f93');
      });
    }
    const y = this.y(n.t), H = n.p ? c.endDef(n, false) : { def: d, own: true };
    if (!H.def) this.none(g, n, y, nh, sel); else if (H.def.trig === 'none') this.bar(g, n.x, n.w, y, nh * 0.4, H.own ? fill : H.def.look.color, dark, sel); else this.headBar(g, n, y, nh, H.def, H.own ? fill : this.color(n, H.def), dark, sel, n.v?.dir);
    if (this.nl > 1 && n.y && al > 0.3) { g.fillStyle = layerColor(c.chart.layers[n.y], n.y); g.fillRect(this.x(n.x) - 5, y - nh * 0.5, 3.5, nh); }
    if (bad && al > 0.1) { const A = this.x(n.x) - 4, B = Math.max(A + 14, this.x(n.x + n.w) + 4), col = BAD[bad.sev]; g.globalAlpha = 1; g.strokeStyle = col; g.lineWidth = 2.4; g.beginPath(); g.roundRect(A, y - nh * 0.5 - 4, B - A, nh + 8, 4); g.stroke(); g.fillStyle = col; g.beginPath(); g.arc(B, y - nh * 0.5 - 4, 8, 0, 7); g.fill(); g.fillStyle = '#0b0c10'; g.font = `800 13px ${K.font}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('!', B, y - nh * 0.5 - 3.5); }
    if (n.v?.speed !== undefined && al > 0.3) { g.font = `700 13px ${K.font}`; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillStyle = K.text; g.fillText('×' + n.v.speed, this.x(n.x + n.w) + 3, this.y(n.t)); } g.globalAlpha = 1;
  }
  /** ノーツの頭。取り方がわかる印を付ける。 */
  headBar(g, q, y, nh, d, fill, dark, sel, dir) {
    const cx = this.x(q.x + q.w / 2); this.bar(g, q.x, q.w, y, nh * (d.trig === 'touch' ? 0.62 : 1), fill, dark, sel, d.look.color2);
    if (d.trig === 'flick') this.arrow(g, cx, y - nh * 1.05, typeof dir === 'number' ? dir : { up: -90, down: 90, left: 180, right: 0 }[d.dir] ?? -90, fill); else if (d.trig === 'avoid') { g.strokeStyle = '#fff'; g.lineWidth = 2; const r = nh * 0.3; g.beginPath(); g.moveTo(cx - r, y - r); g.lineTo(cx + r, y + r); g.moveTo(cx + r, y - r); g.lineTo(cx - r, y + r); g.stroke(); } else if (d.trig === 'release') this.arrow(g, cx, y - nh * 0.9, -90, '#fff');
  }
  /** 始点・終点が「なし」の所。つかめるように、点線だけ見せる。 */
  none(g, q, y, nh, sel) { const a = this.x(q.x), b = this.x(q.x + q.w), m = (a + b) / 2, W = Math.max(10, b - a); g.strokeStyle = sel ? this.K.sel : '#fff'; g.lineWidth = sel ? 2.2 : 1.4; g.setLineDash([3, 3]); g.beginPath(); g.moveTo(m - W / 2, y); g.lineTo(m + W / 2, y); g.stroke(); g.setLineDash([]); void nh; }
  /** 中継点。見える=ひし形、見えない=点線のひし形、曲げ=小さい丸、乗せる=ひし形に横線。 */
  dot(g, q, k, y, nh, fill) {
    const x = this.x(q.x + q.w / 2), r = nh * 0.5; g.lineWidth = 1.6; g.strokeStyle = '#fff'; g.beginPath(); if (k === 'shape') { g.arc(x, y, r * 0.62, 0, 7); g.fillStyle = '#05070e'; g.fill(); g.stroke(); return; }
    g.moveTo(x, y - r); g.lineTo(x + r, y); g.lineTo(x, y + r); g.lineTo(x - r, y); g.closePath(); if (k === 'hide') { g.setLineDash([2.5, 2]); g.stroke(); g.setLineDash([]); return; } g.fillStyle = k === 'on' ? '#fff' : fill; g.fill(); g.stroke(); if (k === 'on') { g.beginPath(); g.moveTo(this.x(q.x) + 2, y); g.lineTo(x - r, y); g.moveTo(x + r, y); g.lineTo(this.x(q.x + q.w) - 2, y); g.stroke(); }
  }
  bar(g, x, w, y, h, fill, line, sel, c2) { let a = this.x(x) + 1.5, b = this.x(x + w) - 1.5; const W = Math.max(3, b - a); if (b - a < 3) { const m = (a + b) / 2; a = m - 1.5; b = m + 1.5; } g.fillStyle = fill; g.beginPath(); g.roundRect(a, y - h / 2, W, h, 2.5); g.fill(); if (c2) { g.fillStyle = c2; g.fillRect(a + 1, y, Math.max(1, W - 2), h / 2 - 1); } if (h > 7) { g.fillStyle = '#ffffffb0'; g.fillRect(a + 3, y - h / 2 + 1.5, Math.max(1, W - 6), 1.6); } g.strokeStyle = sel ? this.K.sel : line; g.lineWidth = sel ? 2.4 : 1; g.beginPath(); g.roundRect(a, y - h / 2, W, h, 2.5); g.stroke(); }
  arrow(g, x, y, deg, col) { const r = this.nh * 0.5; g.save(); g.translate(x, y); g.rotate(((deg + 90) * Math.PI) / 180); g.strokeStyle = col; g.lineWidth = 3; g.lineCap = 'round'; g.lineJoin = 'round'; g.beginPath(); g.moveTo(-r, r * 0.6); g.lineTo(0, -r * 0.5); g.lineTo(r, r * 0.6); g.stroke(); g.restore(); }
  sims(g, t0, t1) { const N = this.c.chart.notes.filter((n) => n.t >= t0 && n.t <= t1 && !this.c.layOf(n).hide); g.strokeStyle = this.K.text; g.globalAlpha = 0.45; g.lineWidth = 1.5; for (let i = 0; i < N.length; i++) { if (N[i].t < t0 || N[i].t > t1) continue; let j = i; while (j + 1 < N.length && N[j + 1].t === N[i].t && (N[j + 1].n || 0) === (N[i].n || 0)) j++; if (j > i && (N[i].n || 0) === this.c.line) { this.at0(N[i].t); const y = this.y(N[i].t); g.beginPath(); g.moveTo(this.x(N[i].x + N[i].w / 2), y); g.lineTo(this.x(N[j].x + N[j].w / 2), y); g.stroke(); } i = j; } g.globalAlpha = 1; }

  // ---- 選んだノーツの枠 ----
  /** 点の今の位置と幅。線に乗せた点は、線の形から求める。 */
  at(n, i) { const q = i < 0 ? n : n.p[i]; if (q.k !== 'on') return q; const a = pathAt(n, q.t); return { ...q, x: a.x, w: a.w }; }
  /** 枠の大きさ。中央=動かす、左右の外側=幅を変えるつまみ。狭いノーツでも、つまみ同士がくっつかないようにする。 */
  box(q, gap = 1e9, many = false, t0 = q.t) { this.at0(t0); const t = this.touch, gw = many ? (t ? 22 : 12) : t ? 32 : 18, H = clamp(gap * 0.94, t ? 26 : 20, t ? 58 : 36), a = this.x(q.x), b = this.x(q.x + q.w), m = (a + b) / 2, hw = Math.max((b - a) / 2 + 3, many ? 8 : t ? 23 : 10); return { x0: m - hw, x1: m + hw, y: this.y(q.t), hh: H / 2, gw }; }
  frames(list) {
    const c = this.c; if (c.tool === 'erase' || c.tool === 'event' || c.fresh || !c.sel.size || c.sel.size > 80 || c.playing) return []; const S = (list || c.selected()).filter((n) => (n.n || 0) === c.line), one = S.length === 1, out = [];
    for (const n of S) { const P = [-1, ...(one && n.p ? n.p.map((_, i) => i) : [])], Y = P.map((i) => this.y((i < 0 ? n : n.p[i]).t)); P.forEach((i, j) => { if (Y[j] < -70 || Y[j] > this.h + 70) return; const gap = Math.min(j ? Math.abs(Y[j - 1] - Y[j]) : 1e9, j < P.length - 1 ? Math.abs(Y[j + 1] - Y[j]) : 1e9); out.push({ n, i, ...this.box(this.at(n, i), gap, !one, n.t) }); }); }
    return out;
  }
  marks(g) {
    const F = this.fr, c = this.c, K = this.K; if (!F.length) return; const one = c.sel.size === 1, hv = this.hover?.fh; for (const f of F) this.mark(g, f, !one || F.length === 1 || !c.pt || (c.pt.id === f.n.i && c.pt.i === f.i), hv && hv.f && hv.f.i === f.i && hv.f.n.i === f.n.i ? hv.k : null);
    const n = one && F[0].n; if (n?.p) { this.at0(n.t); // 全体を動かすつまみ
      const a = clamp(n.t, this.t(this.h - 40), this.t(40)), b = clamp(endTick(n), this.t(this.h - 40), this.t(40)); let t = (a + b) / 2; const near = F.map((f) => Math.abs(f.y - this.y(t))).sort((p, q) => p - q)[0], q = pathAt(n, t), r = this.touch ? 23 : 15, y = this.y(t); let x = this.x(q.x + q.w) + (this.touch ? 34 : 30) + (near < 40 ? F[0].gw + 6 : 0); if (x + r > this.ex + this.evw - 4) x = this.x(q.x) - (this.touch ? 34 : 30) - (near < 40 ? F[0].gw + 6 : 0); x = clamp(x, r + 2, this.w - this.mini - r - 2);
      this.whole = { x, y, r, n }; g.strokeStyle = K.acc; g.lineWidth = 1.5; g.setLineDash([3, 3]); g.beginPath(); g.moveTo(this.x(q.x + q.w / 2), y); g.lineTo(x, y); g.stroke(); g.setLineDash([]); g.fillStyle = hv?.k === 'all' ? '#fff' : K.acc; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.strokeStyle = '#05070e'; g.lineWidth = 2; g.lineCap = 'round'; g.lineJoin = 'round'; const s = r * 0.56, h = r * 0.2; g.beginPath(); for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { g.moveTo(x, y); g.lineTo(x + dx * s, y + dy * s); g.moveTo(x + dx * s - dx * h - dy * h, y + dy * s - dy * h - dx * h); g.lineTo(x + dx * s, y + dy * s); g.lineTo(x + dx * s - dx * h + dy * h, y + dy * s - dy * h + dx * h); } g.stroke(); g.lineCap = 'butt';
    }
  }
  mark(g, f, on, hot) {
    const K = this.K, { x0, x1, y, hh, gw } = f; g.fillStyle = K.acc; g.globalAlpha = on ? 0.2 : 0.1; g.beginPath(); g.roundRect(x0 - gw, y - hh, x1 - x0 + gw * 2, hh * 2, 6); g.fill(); g.globalAlpha = on ? 1 : 0.6; g.strokeStyle = K.acc; g.lineWidth = on ? 2.2 : 1.4; g.stroke();
    for (const [s, x] of [['L', x0 - gw], ['R', x1]]) { g.fillStyle = hot === s ? '#fff' : K.acc; g.globalAlpha = on || hot === s ? 1 : 0.55; g.beginPath(); g.roundRect(x, y - hh, gw, hh * 2, s === 'L' ? [6, 0, 0, 6] : [0, 6, 6, 0]); g.fill(); g.globalAlpha = 1; g.strokeStyle = '#05070e'; g.lineWidth = 2; const m = x + gw / 2, k = Math.min(7, hh * 0.42), a = s === 'L' ? -1 : 1, q = Math.min(4, gw * 0.18); g.lineCap = 'round'; g.lineJoin = 'round'; g.beginPath(); g.moveTo(m - a * q, y - k); g.lineTo(m + a * q, y); g.lineTo(m - a * q, y + k); g.stroke(); g.lineCap = 'butt'; } g.globalAlpha = 1;
  }
  frameHit(x, y) {
    const w = this.whole; if (w && Math.hypot(x - w.x, y - w.y) < w.r + 5) return { k: 'all', n: w.n }; let best = null, bd = 1e9; for (const f of this.fr) { const dy = Math.abs(y - f.y); if (dy > f.hh + 1 || x < f.x0 - f.gw - 3 || x > f.x1 + f.gw + 3) continue; const k = x < f.x0 ? 'L' : x > f.x1 ? 'R' : 'C', s = dy + (k === 'C' ? 0 : 5) + (this.c.pt && this.c.pt.i === f.i && this.c.pt.id === f.n.i ? -4 : 0); if (s < bd) { bd = s; best = { k, f, n: f.n, i: f.i, dy }; } } return best;
  }

  events(g, t0, t1) {
    const c = this.c, K = this.K, X = this.ex + 4, W = this.evw - 8, small = this.evw < 60; g.textAlign = 'left'; g.textBaseline = 'middle'; g.font = `700 13px ${K.font}`; const slots = []; this.evBox = [];
    for (const e of c.allEvents()) {
      if (e.t > t1 + 30 / this.ppt || e.t + e.l < t0 - 30 / this.ppt) continue; const d = (e.k[0] === '#' ? null : c.specAt(e.t).events.find((q) => q.id === e.k)) || null, col = EVC[e.k] || (d?.color === '#000000' ? '#e9edf8' : d?.color) || '#8a8f99', y = this.y(e.t), H = small ? 16 : 22; let s = 0; while (slots[s] !== undefined && slots[s] < y + H + 1 && slots[s] > -1e8 && Math.abs(slots[s] - y) < H) s++; slots[s] = y;
      const n = small ? 1 : 2, cw = small ? W : (W - 4) / n, bx = X + (small ? s * 5 : (s % n) * (cw + 4)), sel = c.evSel.has(e.i), other = (typeof e.i === 'number' && e.y >= 0 && c.chart.layers.length > 1 && e.y !== c.layer) ? 0.5 : 1; g.globalAlpha = other;
      if (e.l && e.k !== SPEC_EV) { g.fillStyle = col; g.globalAlpha = 0.34 * other; g.fillRect(bx, this.y(e.t + e.l), Math.min(cw, 14), e.l * this.ppt); g.globalAlpha = other; }
      g.fillStyle = col; g.beginPath(); g.roundRect(bx, y - H, cw, H, 3); g.fill(); if (sel) { g.strokeStyle = K.acc; g.lineWidth = 3; g.stroke(); }
      if (!small) { g.fillStyle = inkOn(col); g.save(); g.beginPath(); g.rect(bx + 2, y - H, cw - 4, H); g.clip(); const lc = typeof e.i === 'number' && e.y >= 0 && c.chart.layers.length > 1; if (lc) { g.fillStyle = layerColor(c.chart.layers[e.y], e.y); g.fillRect(bx, y - H, 5, H); g.fillStyle = inkOn(col); } g.fillText(label(e, d, c), bx + (lc ? 9 : 5), y - H / 2 + 0.5); g.restore(); } g.globalAlpha = 1; this.evBox.push([bx, y - H, bx + cw, y, e.i]);
    }
  }
  minimap(g) {
    const c = this.c, { w, h, mini: m } = this, X = w - m, E = this.endT(), K = this.K, Y = (t) => h - 6 - (t / E) * (h - 12); g.fillStyle = K.out; g.fillRect(X, 0, m, h); this.mmE = E;
    if (this.mmRev !== c.chart.notes || this.mmE0 !== E) { const b = new Float32Array(120); for (const n of c.chart.notes) b[Math.min(119, Math.floor((n.t / E) * 120))]++; this.mm = b; this.mmRev = c.chart.notes; this.mmE0 = E; this.mmMax = Math.max(1, ...b); }
    g.fillStyle = K.line; const bh = (h - 12) / 120; for (let i = 0; i < 120; i++) if (this.mm[i]) g.fillRect(X + 3, h - 6 - (i + 1) * bh, (m - 6) * Math.max(0.15, this.mm[i] / this.mmMax), bh + 0.5);
    const a = Y(this.t(0)), b = Y(Math.max(0, this.t(h))); g.fillStyle = K.text; g.globalAlpha = 0.22; g.fillRect(X, a, m, Math.max(6, b - a)); g.globalAlpha = 1; g.fillStyle = K.play; g.fillRect(X, Y(c.cursor) - 1, m, 2.5);
  }
  tip(g, s, x, y, col = this.K.acc) { g.font = `700 15px ${this.K.font}`; const w = g.measureText(s).width + 22, X = clamp(x - w / 2, 4, this.w - w - 4), Y = clamp(y, 4, this.h - 36); g.fillStyle = col; g.beginPath(); g.roundRect(X, Y, w, 32, 4); g.fill(); g.fillStyle = inkOn(col); g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText(s, X + 11, Y + 16.5); }

  // ---- 当たり判定 ----
  hit(x, y) {
    if (x >= this.w - this.mini) return { k: 'mini' }; if (x < this.lx - (this.touch ? 2 : 0)) return { k: 'gut' };
    if (x > this.ex + 1 && this.evBox) { for (let i = this.evBox.length - 1; i >= 0; i--) { const b = this.evBox[i], p = this.touch ? 8 : 1; if (x >= b[0] - p && x <= b[2] + p && y >= b[1] - p && y <= b[3] + p) return { k: 'ev', id: b[4] }; } return { k: 'evcol' }; }
    const c = this.c, tol = this.touch ? 15 : 8, N = c.chart.notes, m = 34 / this.ppt, lo = this.t(this.h) - m, hi = this.t(0) + m; let best = null, bd = 1e9;
    for (const n of N) {
      if ((n.n || 0) !== c.line || !c.free(n)) continue; if (n.t > hi) break; if (endTick(n) < lo) continue; this.at0(n.t);
      const near = (q, i) => { const dy = Math.abs(this.y(q.t) - y), a = this.x(q.x), b = this.x(q.x + q.w); if (dy < tol && x > a - 7 && x < b + 7) { const s = dy + (c.sel.has(n.i) ? -4 : 0) + (i >= 0 ? 1 : 0); if (s < bd) { bd = s; const ew = Math.min(9, (b - a) * 0.22); best = { k: x < a + ew ? 'L' : x > b - ew ? 'R' : 'note', n, i, dy }; } } }; near(n, -1); if (n.p) n.p.forEach((_, i) => near(this.at(n, i), i));
    }
    if (best) return best; const t = this.t(y); let bl = null; for (let i = N.length - 1; i >= 0; i--) { const n = N[i]; if (!n.p || (n.n || 0) !== c.line || !c.free(n) || t < n.t || t > endTick(n)) continue; this.at0(n.t); const q = pathAt(n, t); if (x > this.x(q.x) - 3 - (q.w ? 0 : 4) && x < this.x(q.x + q.w) + 3 + (q.w ? 0 : 4) && (!bl || (n.y || 0) > (bl.y || 0))) bl = n; }
    return bl ? { k: 'body', n: bl, i: -1 } : { k: 'lane' };
  }

  // ---- 操作 ----
  bind() {
    const cv = this.cv, L = (t, k, f, o) => { t.addEventListener(k, f, o); this.off.push(() => t.removeEventListener(k, f, o)); };
    L(cv, 'pointerdown', (e) => this.down(e)); L(cv, 'pointermove', (e) => this.move(e)); L(cv, 'pointerup', (e) => this.up(e)); L(cv, 'pointercancel', (e) => this.up(e, true)); L(cv, 'pointerleave', () => { this.hover = null; this.need = true; });
    L(cv, 'wheel', (e) => this.wheel(e), { passive: false }); L(cv, 'contextmenu', (e) => e.preventDefault()); for (const k of ['touchstart', 'touchmove']) L(cv, k, (e) => e.cancelable && e.preventDefault(), { passive: false });
  }
  xy(e) { const r = this.cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
  down(e) {
    e.preventDefault(); this.o.onTouch?.(); const [x, y] = this.xy(e), c = this.c; this.touch = e.pointerType !== 'mouse'; this.hover = null; try { this.cv.setPointerCapture(e.pointerId); } catch { /* 合成イベント */ } this.ps.set(e.pointerId, { x, y, x0: x, y0: y });
    if (this.ps.size === 2) { this.abort(); const [a, b] = [...this.ps.values()]; this.pinch = { d: Math.abs(a.y - b.y) + Math.abs(a.x - b.x) * 0.3 || 1, z: c.zoom, my: (a.y + b.y) / 2, v: c.view }; return; } if (this.ps.size > 2) return;
    if (e.button === 1) { this.act = { kind: 'pan', y, v: c.view }; return; }
    if (this.revH && e.button === 0 && !(c.tool === 'event' && c.evType === SPEC_EV)) { const p = this.touch ? 8 : 2, b = this.revH.L.find((q) => x >= q[0] - p && x <= q[2] + p && y >= q[1] - p && y <= q[3] + p); if (b) { this.act = { kind: 'revedge', id: this.revH.id, side: b[4], y, y0: this.y(c.chart.events.find((q) => q.i === this.revH.id).v[b[4]]) }; return; } }
    if (x < this.w - this.mini && c.segs.length > 1 && c.focus(c.segAt(Math.max(0, this.t(y))).k)) c.bump(); this.use(c.spec);
    const erase = e.button === 2 || c.tool === 'erase', add = e.shiftKey || e.ctrlKey || e.metaKey || c.multi, u = this.u(x), t = c.snapT(this.t(y)), fh = erase || add ? null : this.frameHit(x, y);
    if (fh && this.grab(fh, x, y, u, e)) return;
    const h = this.hit(x, y);
    if (h.k === 'mini') { this.act = { kind: 'mini' }; this.seekMini(y); return; } if (h.k === 'gut') { this.act = { kind: 'head' }; this.o.seek(t); return; }
    if (erase) { this.act = { kind: 'erase' }; this.eraseAt(x, y); return; }
    if (c.tool === 'event' && !erase && c.evType === REV_EV && h.k !== 'ev' && h.k !== 'evcol') { this.act = { kind: 'rev', a: t, b: t, y, x }; return; }
    if (c.tool === 'event' && !erase && c.evType === SPEC_EV && (h.k === 'lane' || h.k === 'body')) { c.addEvent(t); this.o.onEvent?.(); return; }
    if (h.k === 'ev') { if (add) { c.evSel.has(h.id) ? c.evSel.delete(h.id) : c.evSel.add(h.id); } else if (!c.evSel.has(h.id)) { c.evSel = new Set([h.id]); c.sel.clear(); } const sv = c.chart.events.find((q) => q.i === h.id && q.k === SPEC_EV); this.act = sv ? { kind: 'cut', id: sv.i, t: sv.t, o: sv.t, t0: t, y } : { kind: 'evmove', t0: t, dt: 0, y }; c.bump(); this.o.onEvent?.(); return; }
    if (h.k === 'evcol') { if (c.tool === 'event' || e.detail >= 2) { c.addEvent(t); this.o.onEvent?.(); } else { this.o.seek(t); c.evSel.clear(); c.bump(); } return; }
    if (c.tool === 'relay' && !(h.n && h.i >= 0 && h.k !== 'body')) { this.startRelay(x, y, u); return; }
    if (h.n) {
      if (h.k === 'body' && c.tool === 'put' && !c.def(c.type).long && !c.sel.has(h.n.i)) { this.startPut(x, y, u, t); return; }
      if (add && c.sel.has(h.n.i)) { c.sel.delete(h.n.i); c.pt = null; c.fresh = false; c.bump(); return; } const was = c.sel.has(h.n.i); if (!was) { if (!add) c.sel.clear(); c.sel.add(h.n.i); c.evSel.clear(); } c.fresh = false; c.pt = h.k === 'body' ? null : { id: h.n.i, i: h.i }; c.bump(); const src = c.selected();
      if (h.i >= 0) { this.act = { kind: 'point', id: h.n.i, i: h.i, o: this.at(h.n, h.i), u0: u, t0: this.t(y), x, y }; return; }
      if ((h.k === 'L' || h.k === 'R') && !this.touch && src.length === 1 && !h.n.p) { this.act = { kind: 'edge', side: h.k, src, o: h.n, u0: u, x, y }; return; }
      this.act = { kind: 'move', src, prev: src, u0: u, t0: this.t(y), g: h.n, x, y, copy: e.altKey, moved: false }; return;
    }
    if (c.tool === 'put') this.startPut(x, y, u, t); else { if (!add) { c.sel.clear(); c.evSel.clear(); c.pt = null; } c.fresh = false; this.act = { kind: 'box', box: [x, y, x, y], t0: this.t(y), base: new Set(c.sel), x, y }; c.bump(); }
  }
  /** 枠のつまみをつかむ。 */
  grab(f, x, y, u, e) {
    const c = this.c, src = c.selected(), one = src.length === 1, base = { u0: u, t0: this.t(y), x, y, moved: false }; if (!src.length) return false;
    if (f.k === 'all') { c.pt = null; this.act = { kind: 'move', src, prev: src, g: f.n, copy: e.altKey, ...base }; return true; }
    c.pt = { id: f.n.i, i: f.i }; if (f.k === 'L' || f.k === 'R') { this.act = one && f.n.p ? { kind: 'edge', side: f.k, id: f.n.i, i: f.i, o: this.at(f.n, f.i), ...base } : { kind: 'edge', side: f.k, src, o: f.n, ...base }; this.edgeTip(x, y); c.bump(); return true; }
    // 「置く」のとき、枠の中でもノーツから離れた所を軽く叩いたら、そこへ新しく置く
    const tap = c.tool === 'put' && f.dy > this.nh * 0.9 ? { x, y } : null;
    this.act = one && f.n.p ? { kind: 'point', id: f.n.i, i: f.i, o: this.at(f.n, f.i), tap, ...base } : { kind: 'move', src, prev: src, g: f.n, copy: e.altKey, tap, ...base }; c.bump(); return true;
  }
  startPut(x, y, u, t) { const c = this.c; c.sel.clear(); c.evSel.clear(); c.pt = null; const g = c.make(u, t); this.act = { kind: 'put', ghost: g, u0: u, t0: t, x, y, long: !!g.p, far: false }; this.tipFor(x, y); c.bump(); }
  startRelay(x, y, u) { const c = this.c, n = c.relayTarget(u, this.t(y)); if (!n) { this.o.msg?.(c.chart.notes.some((q) => q.p) ? 'スライドなど、長いノーツの上を押してください' : '先に、スライドなどの長いノーツを置いてください'); this.act = { kind: 'pan', y, v: c.view }; return; } this.act = { kind: 'relay', base: n, x, y }; this.relayTo(x, y); }
  relayTo(x, y) { const c = this.c, a = this.act, r = c.withRelay(a.base, c.snapT(this.t(y)), this.u(x)); a.note = r.note; a.i = r.i; const q = this.at(r.note, r.i); a.tip = `${c.timing.label(q.t)}　${fmtX(q.x)}〜${fmtX(q.x + q.w)}`; a.tx = x; a.ty = y - (this.touch ? 96 : 56); }
  tipFor(x, y) { const a = this.act, n = a.ghost; if (!n) return; a.tip = `${this.c.timing.label(n.t)}　${fmtX(n.x)}〜${fmtX(n.x + n.w)}`; a.tx = x; a.ty = y - (this.touch ? 92 : 52); }
  edgeTip(x, y) { const a = this.act, n = this.c.chart.notes.find((q) => q.i === (a.id ?? a.o.i)); if (!n) return; const q = a.id !== undefined ? this.at(n, a.i) : n; a.tip = `幅 ${fmtX(q.w)}　${fmtX(q.x)}〜${fmtX(q.x + q.w)}`; a.tx = x; a.ty = this.y(q.t) - (this.touch ? 92 : 58); }
  move(e) {
    if (this.act && this.act.kind !== 'put') this.use(this.c.spec);
    const p = this.ps.get(e.pointerId), [x, y] = this.xy(e), c = this.c;
    if (!p) { if (e.pointerType === 'mouse') this.over(x, y, e); return; }
    p.x = x; p.y = y; this.need = true;
    if (this.pinch && this.ps.size >= 2) { const [a, b] = [...this.ps.values()], d = Math.abs(a.y - b.y) + Math.abs(a.x - b.x) * 0.3 || 1, my = (a.y + b.y) / 2, P = this.pinch; const tk = P.v + (this.base - P.my) / ((P.z * 92) / TPB); c.zoom = clamp(P.z * (d / P.d), ZOOM[0], ZOOM[1]); c.view = this.clampV(tk - (this.base - my) / this.ppt); this.o.scrolled?.(); return; }
    const a = this.act; if (!a) return; const u = this.u(x), t = c.snapT(this.t(y)), far = Math.hypot(x - a.x, y - a.y);
    if (a.kind === 'pan') { c.view = this.clampV(a.v + (y - a.y) / this.ppt); this.o.scrolled?.(); } else if (a.kind === 'mini') this.seekMini(y); else if (a.kind === 'head') this.o.seek(t); else if (a.kind === 'erase') this.eraseAt(x, y); else if (a.kind === 'relay') { this.relayTo(x, y); this.auto(y); } else if (a.kind === 'rev') { a.b = t; a.tip = `${+(Math.abs(a.b - a.a) / TPB).toFixed(3)}拍ぶん`; a.tx = x; a.ty = y - (this.touch ? 92 : 52); this.auto(y); } else if (a.kind === 'cut') { if (!a.moved && Math.abs(y - a.y) < 7) return; a.moved = true; a.t = Math.max(1, a.o + t - a.t0); a.tip = c.timing.label(a.t); a.tx = x; a.ty = y - (this.touch ? 92 : 52); this.auto(y); } else if (a.kind === 'revedge') { const q = c.snapT(this.t(y - a.y + a.y0)); c.setRev(a.id, { [a.side]: q }, 'revE' + a.id + a.y); a.tip = c.timing.label(q); a.tx = x; a.ty = y - (this.touch ? 92 : 52); this.auto(y); } else if (a.kind === 'put') {
      if (!a.long && c.segs.length > 1) { if (c.focus(c.segAt(Math.max(0, t)).k)) c.bump(); } this.use(c.spec); const u = this.u(x);
      const dx = Math.abs(x - a.x), dy = Math.abs(y - a.y);
      if (a.long) { if (dy > 8 || dx > 10) a.far = true; if (a.far && t > a.t0) a.ghost = c.make(a.u0, a.t0, t, u); else if (a.far && t < a.t0) { a.ghost = c.make(u, t, a.t0, a.u0); } } else if (!this.touch && dx > 14 && dy < 26) { const s = c.xsnap || 0.01, A = Math.floor(Math.min(a.u0, u) / s) * s, B = Math.ceil(Math.max(a.u0, u) / s) * s, w = clamp(B - A, s, c.lanes); a.ghost = { ...a.ghost, t: a.t0, x: clamp(A, 0, c.lanes - w), w }; a.wide = w; } else if (this.touch || dy > 26) a.ghost = c.make(u, t);
      this.tipFor(x, y); this.auto(y);
    } else if (a.kind === 'move') {
      if (!a.moved && far < (this.touch ? 9 : 4)) return; a.moved = true; let gt = c.snapT(a.g.t + this.t(y) - a.t0), gx = c.snapX(a.g.x + (u - a.u0), a.g.w); if (e.shiftKey) { if (Math.abs(x - a.x) > Math.abs(y - a.y)) gt = a.g.t; else gx = a.g.x; } const [dt, dx] = c.bound(a.src, gt - a.g.t, gx - a.g.x); a.dt = dt; a.dx = dx; a.prev = a.src.map((n) => c.shiftFit(n, dt, dx)); a.tip = `${c.timing.label(a.g.t + dt)}　${fmtX(a.g.x + dx)}〜${fmtX(a.g.x + dx + a.g.w)}`; a.tx = x; a.ty = y - (this.touch ? 92 : 52); this.auto(y);
    } else if (a.kind === 'edge') {
      if (!a.moved && far < 3) return; a.moved = true; const s = c.xsnap || 0.01, o = a.o, e0 = a.side === 'R' ? o.x + o.w : o.x, d = Math.round((e0 + u - a.u0) / s) * s - e0, key = 'edge' + a.x + a.y; if (a.src) { c.edgeSel(a.side, d, a.src, key); c.width = c.selected()[0]?.w ?? c.width; } else { const n = c.chart.notes.find((q) => q.i === a.id); if (n) { const q = c.edge(n, a.i, o, a.side, d); c.editPoint(a.id, a.i, { x: q.x, w: q.w }, key); } } this.edgeTip(x, y);
    } else if (a.kind === 'point') {
      if (!a.moved && far < (this.touch ? 8 : 4)) return; a.moved = true; let nt = c.snapT(a.o.t + this.t(y) - a.t0), nx = c.snapX(a.o.x + (u - a.u0), a.o.w); if (e.shiftKey) { if (Math.abs(x - a.x) > Math.abs(y - a.y)) nt = a.o.t; else nx = a.o.x; } c.editPoint(a.id, a.i, { t: Math.max(0, nt), x: nx }, 'pt' + a.x + a.y); const n = c.chart.notes.find((q) => q.i === a.id), q = n && this.at(n, a.i); if (q) a.tip = `${a.i < 0 ? '始点' : a.i === n.p.length - 1 ? '終点' : '中継点'}　${c.timing.label(q.t)}　${fmtX(q.x)}〜${fmtX(q.x + q.w)}`; a.tx = x; a.ty = y - (this.touch ? 92 : 52); this.auto(y);
    } else if (a.kind === 'box') { a.box[2] = x; a.box[3] = y; this.boxSel(e); this.auto(y); } else if (a.kind === 'evmove') { if (!a.moved && Math.abs(y - a.y) < 7) return; a.moved = true; const d = t - a.t0 - a.dt; if (d) { a.dt += d; c.moveEvents(d, 'ev' + a.t0 + a.y); } }
  }
  /** マウスを乗せたときの下書きとカーソル。 */
  over(x, y, e) {
    const c = this.c; if (c.segs.length > 1 && x < this.w - this.mini && x > this.lx && !c.playing && c.focus(c.segAt(Math.max(0, this.t(y))).k)) c.bump(); this.use(c.spec);
    const fh = this.frameHit(x, y), h = fh ? null : this.hit(x, y), H = { x, y, fh }; let cur; const bad = this.lint?.get((h?.n || fh?.n)?.i); if (bad) { H.msg = bad.msg; H.sev = bad.sev; } this.use(c.spec);
    if (fh) cur = fh.k === 'L' || fh.k === 'R' ? 'ew-resize' : 'move'; else if (h.k === 'mini' || h.k === 'gut') cur = 'ns-resize'; else if (h.k === 'ev') cur = 'grab'; else if (c.tool === 'relay' && !(h.n && h.i >= 0 && h.k !== 'body') && h.k !== 'evcol') { const n = c.relayTarget(this.u(x), this.t(y)); if (n) H.relay = c.withRelay(n, c.snapT(this.t(y)), this.u(x)); cur = n ? 'copy' : 'not-allowed'; } else { cur = h.n && c.tool !== 'erase' ? ((h.k === 'L' || h.k === 'R') && !h.n.p ? 'ew-resize' : 'grab') : 'crosshair'; if (c.tool === 'put' && !e.shiftKey && (h.k === 'lane' || (h.k === 'body' && !c.def(c.type).long))) H.ghost = c.make(this.u(x), c.snapT(this.t(y))); }
    this.cv.style.cursor = cur; this.hover = H; this.need = true;
  }
  boxSel() { const a = this.act, c = this.c, x0 = Math.min(a.box[0], a.box[2]), x1 = Math.max(a.box[0], a.box[2]), ya = this.t(a.box[3]), t0 = Math.min(a.t0, ya), t1 = Math.max(a.t0, ya); a.box[1] = this.y(a.t0); const s = new Set(a.base); for (const n of c.chart.notes) if ((n.n || 0) === c.line && c.free(n) && this.at0(n.t) && n.t >= t0 && n.t <= t1 && this.x(n.x + n.w) > x0 && this.x(n.x) < x1) s.add(n.i); c.sel = s; const E = new Set(); if (x1 > this.ex) for (const e of c.allEvents()) if (e.t >= t0 && e.t <= t1) E.add(e.i); c.evSel = E; c.bump(); }
  /** 端まで引っぱったら自動で送る。 */
  auto(y) { clearInterval(this.tmr); const d = y < 46 ? 1 : y > this.h - 26 ? -1 : 0; if (!d) return; this.tmr = setInterval(() => { if (!this.act) return clearInterval(this.tmr); this.c.view = this.clampV(this.c.view + (d * 9) / this.ppt); this.o.scrolled?.(); const p = [...this.ps.entries()][0]; if (p) this.move({ pointerId: p[0], clientX: p[1].x + this.cv.getBoundingClientRect().left, clientY: p[1].y + this.cv.getBoundingClientRect().top, pointerType: this.touch ? 'touch' : 'mouse' }); }, 16); }
  up(e, cancel) {
    const had = this.ps.delete(e.pointerId); clearInterval(this.tmr); this.need = true; if (!had) return; if (this.pinch) { if (!this.ps.size) this.pinch = null; this.act = null; return; } const a = this.act, c = this.c; this.act = null; if (!a || cancel) return;
    if (a.kind === 'rev') { const len = Math.abs(a.b - a.a); if (len < 4) { const s = c.selected(), one = c.timing.sigAt(a.a).len; if (s.length > 1) { const lo = Math.min(...s.map((n) => n.t)), hi = Math.max(...s.map(endTick)), st = TPB / Math.max(1, c.snap || 4); c.addRev(lo, hi + st); } else c.addRev(a.a, a.a + one); } else c.addRev(Math.min(a.a, a.b), Math.max(a.a, a.b)); this.o.onEvent?.(); c.bump(); return; }
    if (a.kind === 'cut') { if (a.moved && a.t !== a.o) c.patchEvent(a.id, { t: a.t }); c.bump(); return; }
    if (a.kind === 'put') { if (a.wide) c.width = a.wide; c.addNotes([a.ghost]); this.o.placed?.(a.ghost); } else if (a.kind === 'relay' && a.note) { c.sel = new Set([a.note.i]); c.evSel.clear(); c.pt = { id: a.note.i, i: a.i }; c.fresh = false; c.replace(a.note.i, a.note); this.o.placed?.(a.note, true); } else if (a.kind === 'move' && a.moved && (a.dt || a.dx)) { if (a.copy) { c.addNotes(a.prev.map(({ i, ...n }) => n)); c.fresh = false; } else { const m = new Map(a.prev.map((n) => [n.i, n])); c.setNotes(c.chart.notes.map((n) => m.get(n.i) || n)); } } else if (a.tap && !a.moved) { const n = c.make(this.u(a.tap.x), c.snapT(this.t(a.tap.y))); c.addNotes([n]); this.o.placed?.(n); }
    c.bump();
  }
  abort() { this.act = null; clearInterval(this.tmr); this.need = true; }
  eraseAt(x, y) { const h = this.hit(x, y), c = this.c; if (h.n) { c.pt = null; if (h.i >= 0 && h.i < h.n.p.length - 1 && h.k !== 'body') c.delPoint(h.n.i, h.i); else c.removeIds([h.n.i], 'erase'); } else if (h.k === 'ev') { c.evSel = new Set([h.id]); c.sel.clear(); c.removeSel(); } }
  clampV(v) { return clamp(v, -TPB * 0.5, this.endT()); }
  seekMini(y) { const t = clamp(((this.h - 6 - y) / (this.h - 12)) * (this.mmE || this.endT()), 0, this.endT()); this.c.view = this.clampV(t - ((this.base * 0.35) / this.ppt)); this.o.seek(this.c.snapT(t)); }
  wheel(e) {
    e.preventDefault(); const c = this.c, [x, y] = this.xy(e), d = Math.sign(e.deltaY || e.deltaX); if (e.ctrlKey || e.metaKey) { const t = this.t(y); c.zoom = clamp(c.zoom * (Math.abs(e.deltaY) < 40 ? Math.exp(-e.deltaY * 0.012) : d > 0 ? 0.82 : 1.22), ZOOM[0], ZOOM[1]); c.view = this.clampV(t - (this.base - y) / this.ppt); } else if (e.shiftKey) { c.resizeSel(d > 0 ? -(c.xsnap || 0.5) : c.xsnap || 0.5); } else if (e.altKey) this.o.stepSnap?.(d > 0 ? -1 : 1); else c.view = this.clampV(c.view - (e.deltaMode ? e.deltaY * 30 : e.deltaY) / this.ppt); this.draw(); if (!this.act) this.over(x, y, e); this.need = true; this.o.scrolled?.(); c.bump();
  }
  /** t が見えるように送る。 */
  reveal(t, pos = 0.3) { this.size(); const y = this.y(t); if (y < 60 || y > this.h - 30) this.c.view = this.clampV(t - (this.base * pos) / this.ppt); this.need = true; }
}
const fmtX = (v) => String(+(+v).toFixed(2));
export function label(e, d, c) { if (e.k === SPEC_EV) return `仕様: ${c?.specOf(e.v.spec)?.name || '見つかりません'}`; if (e.k === REV_EV) return `逆走 ${+((e.v.b - e.v.a) / TPB).toFixed(2)}拍`; if (e.k === BPM) return `BPM ${+e.v.bpm.toFixed(2)}`; if (e.k === SIG) return `${e.v.n}/${e.v.d}拍子`; if (!d) return e.k; const p = d.params[0]; if (d.text) return `「${e.v.text || ''}」`; const v = p ? e.v[p.id] ?? p.def : null; return `${d.name.replace(/\(.*\)/, '')}${v !== null ? ' ' + +Number(v).toFixed(2) : ''}`; }
export { mixHex };
