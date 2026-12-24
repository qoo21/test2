// 譜面エディタの紙面。上が未来。描画・座標変換・当たり判定・指とマウスの操作。
import { clamp, ease, inkOn, mixHex } from '../core/util.js';
import { TPB } from '../core/timing.js';
import { endTick, pathAt } from '../game/compile.js';
import { BPM, SIG } from './core.js';

const DAY = { bg: '#ffffff', lane: '#ffffff', out: '#f2f2f4', line: '#00b4f0', text: '#000000', sub: '#5b5b66', play: '#ff3b1f', sel: '#000000', wave: '#00b4f0' }, NIGHT = { bg: '#0c0e13', lane: '#12151c', out: '#0c0e13', line: '#2a7fa3', text: '#ffffff', sub: '#a3a7b3', play: '#ff5a3d', sel: '#ffffff', wave: '#1d6f93' };
const FONT = '"LINE Seed JP","Hiragino Sans","Noto Sans JP",sans-serif';

export class Timeline {
  constructor(cv, core, o) { this.cv = cv; this.c = core; this.o = o; this.ps = new Map(); this.act = null; this.hover = null; this.peaks = null; this.touch = o.touch; this.need = true; this.off = []; this.cacheE = new Map(); this.bind(); this.un = core.on(() => { this.need = true; }); }
  dispose() { this.off.forEach((f) => f()); this.un(); }
  size() {
    const r = this.cv.getBoundingClientRect(), d = Math.min(2.5, devicePixelRatio || 1), w = Math.max(10, r.width), h = Math.max(10, r.height); this.rc = r; if (this.w !== w || this.h !== h || this.d !== d) { this.w = w; this.h = h; this.d = d; this.cv.width = Math.round(w * d); this.cv.height = Math.round(h * d); this.need = true; }
    const small = w < 620; this.gut = small ? 34 : 56; this.mini = small ? 24 : 34; this.evw = this.c.tool === 'event' || !small ? clamp(w * 0.26, 96, 170) : 26; const free = w - this.gut - this.mini - this.evw; this.lw = small ? free : Math.min(free, Math.max(380, Math.min(720, this.c.lanes * 52))); this.lx = this.gut + (small ? 0 : (free - this.lw) / 2); this.ex = this.lx + this.lw; if (!small) this.ex = Math.min(this.ex, w - this.mini - this.evw); this.base = h - (this.pad ?? (small ? 64 : 90)); this.nh = small ? 13 : 12;
  }
  get ppt() { return (this.c.zoom * 92) / TPB; }
  y(t) { return this.base - (t - this.c.view) * this.ppt; }
  t(y) { return this.c.view + (this.base - y) / this.ppt; }
  edge(u) { const W = this.c.spec.stage.weights, n = this.c.lanes; if (!W.length) return u / n; if (!this.E) { const s = W.reduce((a, b) => a + b, 0); let q = 0; this.E = [0, ...W.map((v) => (q += v / s))]; } const i = clamp(Math.floor(u), 0, n - 1); return this.E[i] + (this.E[i + 1] - this.E[i]) * (u - i); }
  x(u) { return this.lx + this.edge(u) * this.lw; }
  u(x) { const q = (x - this.lx) / this.lw, n = this.c.lanes; if (!this.c.spec.stage.weights.length) return q * n; this.edge(0); for (let i = 0; i < n; i++) if (q < this.E[i + 1] || i === n - 1) return i + (q - this.E[i]) / (this.E[i + 1] - this.E[i]); return n; }
  endT() { const c = this.c, d = this.o.dur?.() || 0; return Math.max(c.chart.notes.length ? endTick(c.chart.notes[c.chart.notes.length - 1]) + TPB * 8 : 0, d ? c.timing.tick(Math.max(0, d - c.chart.offset)) : 0, TPB * 64); }

  // ---- 描画 ----
  draw() {
    this.size(); if (!this.need && !this.c.playing && !this.act) return; this.need = false;
    const g = this.cv.getContext('2d'), c = this.c, { w, h, d } = this, K = this.o.night?.() ? NIGHT : DAY, st = c.spec.stage; this.K = K; g.setTransform(d, 0, 0, d, 0, 0); g.fillStyle = K.out; g.fillRect(0, 0, w, h); g.fillStyle = K.lane; g.fillRect(this.lx, 0, this.lw, h);
    const t0 = this.t(h), t1 = this.t(0);
    if (this.peaks && this.o.wave?.()) { g.fillStyle = K.wave; g.globalAlpha = 0.24; const cx = this.lx + this.lw / 2, P = this.peaks; g.beginPath(); let a = 0; for (let y = 0; y <= h; y += 2) { const tk = this.t(y), s = (tk < 0 ? tk * c.timing.bpms[0].k : c.timing.sec(tk)) + c.chart.offset, v = s < 0 ? 0 : P[Math.floor(s * 100)] || 0; a = v * this.lw * 0.48; g.rect(cx - a, y, a * 2, 2); } g.fill(); g.globalAlpha = 1; }
    // 刻み線・拍線
    const beatPx = TPB * this.ppt; if (c.snap > 1 && beatPx / c.snap > 5) { g.strokeStyle = K.line; g.globalAlpha = 0.22; g.lineWidth = 1; g.beginPath(); for (const L of c.timing.lines(Math.max(0, t0 - TPB), t1)) { const st2 = TPB / c.snap; for (let k = 1; k * st2 < c.timing.sigAt(L.t).beat - 1; k++) { const y = Math.round(this.y(L.t + k * st2)) + 0.5; g.moveTo(this.lx, y); g.lineTo(this.lx + this.lw, y); } } g.stroke(); }
    g.globalAlpha = 1; g.font = `700 ${this.gut < 40 ? 13 : 15}px ${FONT}`; g.textAlign = 'right'; g.textBaseline = 'middle';
    for (const L of c.timing.lines(Math.max(0, t0 - 10), t1)) { const y = Math.round(this.y(L.t)) + 0.5; g.strokeStyle = K.line; g.globalAlpha = L.measure ? 1 : 0.5; g.lineWidth = L.measure ? 2 : 1; if (!L.measure && beatPx < 7) continue; g.beginPath(); g.moveTo(this.lx - (L.measure ? 8 : 0), y); g.lineTo(this.ex + this.evw, y); g.stroke(); g.globalAlpha = 1; if (L.measure && beatPx * 4 > 14) { g.fillStyle = K.text; g.fillText(String(L.m + 1), this.lx - 10 < 24 ? 26 : this.lx - 11, y - 1); } }
    // レーン
    g.strokeStyle = K.line; for (let i = 0; i <= c.lanes; i++) { const x = Math.round(this.x(i)) + 0.5, e = i === 0 || i === c.lanes, m = st.div > 0 && i % st.div === 0; g.globalAlpha = e ? 1 : m ? 0.5 : 0.18; g.lineWidth = e ? 2 : 1; g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); } g.globalAlpha = 1;
    if (st.colors.length && c.lanes <= 10) { st.colors.forEach((q, i) => { if (!q || q === '#ffffff') return; g.fillStyle = q; g.globalAlpha = 0.07; g.fillRect(this.x(i), 0, this.x(i + 1) - this.x(i), h); }); g.globalAlpha = 1; }
    this.sims(g, t0, t1);
    // ノーツ
    const vis = c.chart.notes.filter((n) => n.t <= t1 + TPB && endTick(n) >= t0 - TPB), drag = this.act?.kind === 'move' ? this.act : null;
    for (const pass of [0, 1]) for (const n of vis) { const on = (n.n || 0) === c.line; if ((pass === 0) === on) continue; if (drag && c.sel.has(n.i)) continue; this.note(g, n, on ? ((n.y || 0) === c.layer || c.chart.layers.length < 2 ? 1 : 0.55) : 0.16, c.sel.has(n.i)); }
    if (drag) for (const n of drag.prev) this.note(g, n, 0.9, true);
    if (this.act?.ghost) this.note(g, this.act.ghost, 0.85, false, true); else if (this.hover?.ghost) this.note(g, this.hover.ghost, 0.4, false);
    this.events(g, t0, t1);
    // 録音中のノーツ
    if (this.o.live) for (const n of this.o.live()) this.note(g, n, 0.9, false);
    if (this.act?.box) { const b = this.act.box; g.strokeStyle = K.sel; g.setLineDash([5, 4]); g.lineWidth = 2; g.strokeRect(Math.min(b[0], b[2]), Math.min(b[1], b[3]), Math.abs(b[2] - b[0]), Math.abs(b[3] - b[1])); g.setLineDash([]); }
    // 再生位置
    const py = this.y(c.cursor); if (py > -10 && py < h + 10) { g.fillStyle = K.play; g.fillRect(this.lx - 6, py - 1.25, this.ex + this.evw - this.lx + 6, 2.5); g.beginPath(); g.moveTo(this.lx - 7, py - 8); g.lineTo(this.lx + 4, py); g.lineTo(this.lx - 7, py + 8); g.fill(); }
    this.minimap(g); if (this.act?.tip) this.tip(g, this.act.tip, this.act.tx, this.act.ty);
  }
  color(n) { const l = this.c.def(n.k).look; if (l.laneColor) { const q = this.c.spec.stage.colors[Math.floor(n.x)]; if (q) return q; } return l.color; }
  note(g, n, al, sel, big) {
    const c = this.c, K = this.K, d = c.def(n.k), col = this.color(n), dark = this.o.night?.(), fill = col === '#ffffff' && !dark ? '#ffffff' : col, line = dark ? '#ffffff' : '#000000'; g.globalAlpha = al; const nh = this.nh * (big ? 1.15 : 1);
    if (n.p) {
      const L = [], R = []; let a = { t: n.t, x: n.x, w: n.w, e: n.e }; const k0 = d.look.body.w ?? 1; const put = (t, x, w) => { const m = x + w / 2, q = (w / 2) * k0; L.push([this.x(m - q), this.y(t)]); R.push([this.x(m + q), this.y(t)]); }; put(n.t, n.x, n.w);
      for (const b of n.p) { const e = a.e || 'linear', st = e === 'linear' || (a.x === b.x && a.w === b.w) ? 1 : 14; if (e === 'hold') { put(b.t, a.x, a.w); put(b.t, b.x, b.w); } else for (let i = 1; i <= st; i++) { const r = ease(e, i / st); put(a.t + ((b.t - a.t) * i) / st, a.x + (b.x - a.x) * r, a.w + (b.w - a.w) * r); } a = b; }
      g.beginPath(); L.forEach((q, i) => (i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]))); for (let i = R.length - 1; i >= 0; i--) g.lineTo(R[i][0], R[i][1]); g.closePath(); g.fillStyle = d.look.body.color || (fill === '#ffffff' ? '#c9c9d0' : fill); g.globalAlpha = al * 0.42; g.fill(); g.globalAlpha = al; g.strokeStyle = sel ? K.sel : d.look.body.color || (fill === '#ffffff' ? '#8a8f99' : fill); g.lineWidth = sel ? 2 : 1; g.stroke();
      n.p.forEach((q, i) => { const end = i === n.p.length - 1, y = this.y(q.t); if (end) { if (d.tail === 'none') return; this.bar(g, q.x, q.w, y, nh * 0.72, d.tail === 'flick' ? '#ff3d9a' : fill, line, sel, 1.5); if (d.tail === 'flick') this.arrow(g, this.x(q.x + q.w / 2), y - nh * 0.9, -90, '#ff3d9a'); } else { const x = this.x(q.x + q.w / 2), r = nh * 0.42; g.fillStyle = q.k === 'shape' ? K.lane : fill; g.strokeStyle = line; g.lineWidth = 1.5; g.beginPath(); g.moveTo(x, y - r); g.lineTo(x + r, y); g.lineTo(x, y + r); g.lineTo(x - r, y); g.closePath(); g.fill(); g.stroke(); } });
    }
    if (d.trig === 'none' && !n.p) { this.bar(g, n.x, n.w, this.y(n.t), nh * 0.4, fill, line, sel); } else if (d.trig !== 'none' || n.p) {
      const y = this.y(n.t), thin = d.trig === 'touch' ? 0.62 : 1; this.bar(g, n.x, n.w, y, nh * thin, fill, line, sel, 2, d.look.color2); const cx = this.x(n.x + n.w / 2);
      if (d.trig === 'flick') this.arrow(g, cx, y - nh * 1.05, typeof n.v?.dir === 'number' ? n.v.dir : { up: -90, down: 90, left: 180, right: 0 }[d.dir] ?? -90, col); else if (d.trig === 'avoid') { g.strokeStyle = '#fff'; g.lineWidth = 2; const r = nh * 0.3; g.beginPath(); g.moveTo(cx - r, y - r); g.lineTo(cx + r, y + r); g.moveTo(cx + r, y - r); g.lineTo(cx - r, y + r); g.stroke(); } else if (d.trig === 'release') this.arrow(g, cx, y - nh * 0.9, -90, line);
    }
    if (n.v?.speed !== undefined && al > 0.3) { g.font = `700 13px ${FONT}`; g.textAlign = 'left'; g.fillStyle = K.text; g.fillText('×' + n.v.speed, this.x(n.x + n.w) + 3, this.y(n.t)); } g.globalAlpha = 1;
  }
  bar(g, x, w, y, h, fill, line, sel, r = 2, c2) { const a = this.x(x) + 1, b = this.x(x + w) - 1; g.fillStyle = fill; g.beginPath(); g.roundRect(a, y - h / 2, Math.max(3, b - a), h, r); g.fill(); if (c2) { g.fillStyle = c2; g.fillRect(a + 1, y, Math.max(1, b - a - 2), h / 2 - 1); } g.strokeStyle = sel ? this.K.sel : line; g.lineWidth = sel ? 3 : 1; g.stroke(); if (sel) { g.strokeStyle = '#ffe500'; g.lineWidth = 1.2; g.stroke(); } }
  arrow(g, x, y, deg, col) { const r = this.nh * 0.5; g.save(); g.translate(x, y); g.rotate(((deg + 90) * Math.PI) / 180); g.strokeStyle = col; g.lineWidth = 3; g.lineCap = 'round'; g.lineJoin = 'round'; g.beginPath(); g.moveTo(-r, r * 0.6); g.lineTo(0, -r * 0.5); g.lineTo(r, r * 0.6); g.stroke(); g.restore(); }
  sims(g, t0, t1) { const N = this.c.chart.notes; g.strokeStyle = this.K.text; g.globalAlpha = 0.35; g.lineWidth = 1.5; for (let i = 0; i < N.length; i++) { if (N[i].t < t0 || N[i].t > t1) continue; let j = i; while (j + 1 < N.length && N[j + 1].t === N[i].t && (N[j + 1].n || 0) === (N[i].n || 0)) j++; if (j > i && (N[i].n || 0) === this.c.line) { const y = this.y(N[i].t); g.beginPath(); g.moveTo(this.x(N[i].x + N[i].w / 2), y); g.lineTo(this.x(N[j].x + N[j].w / 2), y); g.stroke(); } i = j; } g.globalAlpha = 1; }
  events(g, t0, t1) {
    const c = this.c, K = this.K, X = this.ex + 4, W = this.evw - 8, small = this.evw < 60; g.textAlign = 'left'; g.font = `700 13px ${FONT}`; const slots = []; this.evBox = [];
    for (const e of c.allEvents()) {
      if (e.t > t1 + 10 || e.t + e.l < t0 - TPB) continue; const d = c.evDef(e.k), col = e.k === BPM ? '#000000' : e.k === SIG ? '#5b5b66' : d?.color || '#8a8f99', y = this.y(e.t), H = small ? 16 : 22; let s = 0; while (slots[s] !== undefined && slots[s] < y + H + 1 && slots[s] > -1e8 && Math.abs(slots[s] - y) < H) s++; slots[s] = y;
      const n = small ? 1 : 2, cw = small ? W : (W - 4) / n, bx = X + (small ? s * 5 : (s % n) * (cw + 4)), sel = c.evSel.has(e.i), other = (e.y >= 0 && c.chart.layers.length > 1 && e.y !== c.layer) ? 0.5 : 1; g.globalAlpha = other;
      if (e.l) { g.fillStyle = col; g.globalAlpha = 0.28 * other; g.fillRect(bx, this.y(e.t + e.l), Math.min(cw, 14), e.l * this.ppt); g.globalAlpha = other; }
      g.fillStyle = col; g.beginPath(); g.roundRect(bx, y - H, cw, H, 3); g.fill(); if (sel) { g.strokeStyle = K.sel; g.lineWidth = 3; g.stroke(); g.strokeStyle = '#ffe500'; g.lineWidth = 1.2; g.stroke(); } else if (this.o.night?.() && luma0(col)) { g.strokeStyle = '#fff6'; g.lineWidth = 1; g.stroke(); }
      if (!small) { g.fillStyle = inkOn(col); g.save(); g.beginPath(); g.rect(bx + 2, y - H, cw - 4, H); g.clip(); g.fillText(label(e, d), bx + 5, y - H / 2 + 0.5); g.restore(); } g.globalAlpha = 1; this.evBox.push([bx, y - H, bx + cw, y, e.i]);
    }
  }
  minimap(g) {
    const c = this.c, { w, h, mini: m } = this, X = w - m, E = this.endT(), K = this.K, Y = (t) => h - 6 - (t / E) * (h - 12); g.fillStyle = K.out; g.fillRect(X, 0, m, h); this.mmE = E;
    if (this.mmRev !== c.chart.notes) { const b = new Float32Array(120); for (const n of c.chart.notes) b[Math.min(119, Math.floor((n.t / E) * 120))]++; this.mm = b; this.mmRev = c.chart.notes; this.mmMax = Math.max(1, ...b); }
    g.fillStyle = K.line; const bh = (h - 12) / 120; for (let i = 0; i < 120; i++) if (this.mm[i]) g.fillRect(X + 3, h - 6 - (i + 1) * bh, (m - 6) * Math.max(0.15, this.mm[i] / this.mmMax), bh + 0.5);
    const a = Y(this.t(0)), b = Y(Math.max(0, this.t(h))); g.fillStyle = K.text; g.globalAlpha = 0.16; g.fillRect(X, a, m, Math.max(8, b - a)); g.globalAlpha = 1; g.fillStyle = K.play; g.fillRect(X, Y(c.cursor) - 1, m, 2.5);
  }
  tip(g, s, x, y) { g.font = `700 14px ${FONT}`; const w = g.measureText(s).width + 20, X = clamp(x - w / 2, 4, this.w - w - 4), Y = clamp(y, 4, this.h - 34); g.fillStyle = '#000'; g.beginPath(); g.roundRect(X, Y, w, 30, 4); g.fill(); g.fillStyle = '#fff'; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText(s, X + 10, Y + 15.5); }

  // ---- 当たり判定 ----
  hit(x, y) {
    if (x >= this.w - this.mini) return { k: 'mini' }; if (x < this.lx - (this.touch ? 2 : 0)) return { k: 'gut' };
    if (x > this.ex + 1 && this.evBox) { for (let i = this.evBox.length - 1; i >= 0; i--) { const b = this.evBox[i], p = this.touch ? 8 : 1; if (x >= b[0] - p && x <= b[2] + p && y >= b[1] - p && y <= b[3] + p) return { k: 'ev', id: b[4] }; } return { k: 'evcol' }; }
    const c = this.c, tol = this.touch ? 15 : 8, N = c.chart.notes; let best = null, bd = 1e9;
    for (const n of N) {
      if ((n.n || 0) !== c.line) continue; const y0 = this.y(n.t); if (y0 < -30 || this.y(endTick(n)) > this.h + 30) continue;
      const near = (q, i) => { const yy = this.y(q.t), dy = Math.abs(yy - y), a = this.x(q.x), b = this.x(q.x + q.w); if (dy < tol && x > a - 7 && x < b + 7) { const s = dy + (c.sel.has(n.i) ? -4 : 0) + (i >= 0 ? 1 : 0); if (s < bd) { bd = s; const ew = Math.min(9, (b - a) * 0.22); best = { k: x < a + ew ? 'L' : x > b - ew ? 'R' : 'note', n, i }; } } }; near(n, -1); if (n.p) n.p.forEach((q, i) => near(q, i));
    }
    if (best) return best; const t = this.t(y); for (let i = N.length - 1; i >= 0; i--) { const n = N[i]; if (!n.p || (n.n || 0) !== c.line || t < n.t || t > endTick(n)) continue; const q = pathAt(n, t); if (x > this.x(q.x) - 3 && x < this.x(q.x + q.w) + 3) return { k: 'body', n, i: -1 }; }
    return { k: 'lane' };
  }

  // ---- 操作 ----
  bind() {
    const cv = this.cv, L = (t, k, f, o) => { t.addEventListener(k, f, o); this.off.push(() => t.removeEventListener(k, f, o)); };
    L(cv, 'pointerdown', (e) => this.down(e)); L(cv, 'pointermove', (e) => this.move(e)); L(cv, 'pointerup', (e) => this.up(e)); L(cv, 'pointercancel', (e) => this.up(e, true)); L(cv, 'pointerleave', () => { this.hover = null; this.need = true; });
    L(cv, 'wheel', (e) => this.wheel(e), { passive: false }); L(cv, 'contextmenu', (e) => e.preventDefault()); for (const k of ['touchstart', 'touchmove']) L(cv, k, (e) => e.cancelable && e.preventDefault(), { passive: false });
  }
  xy(e) { const r = this.cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
  down(e) {
    e.preventDefault(); this.o.onTouch?.(); const [x, y] = this.xy(e), c = this.c; this.touch = e.pointerType !== 'mouse'; try { this.cv.setPointerCapture(e.pointerId); } catch { /* 合成イベント */ } this.ps.set(e.pointerId, { x, y, x0: x, y0: y });
    if (this.ps.size === 2) { this.abort(); const [a, b] = [...this.ps.values()]; this.pinch = { d: Math.abs(a.y - b.y) + Math.abs(a.x - b.x) * 0.3 || 1, z: c.zoom, my: (a.y + b.y) / 2, v: c.view }; return; } if (this.ps.size > 2) return;
    if (e.button === 1) { this.act = { kind: 'pan', y, v: c.view }; return; }
    const h = this.hit(x, y), u = this.u(x), t = c.snapT(this.t(y)), erase = e.button === 2 || c.tool === 'erase', add = e.shiftKey || e.ctrlKey || e.metaKey || c.multi;
    if (h.k === 'mini') { this.act = { kind: 'mini' }; this.seekMini(y); return; } if (h.k === 'gut') { this.act = { kind: 'head' }; this.o.seek(t); return; }
    if (erase) { this.act = { kind: 'erase' }; this.eraseAt(x, y); return; }
    if (h.k === 'ev') { if (add) { c.evSel.has(h.id) ? c.evSel.delete(h.id) : c.evSel.add(h.id); } else if (!c.evSel.has(h.id)) { c.evSel = new Set([h.id]); c.sel.clear(); } this.act = { kind: 'evmove', t0: t, dt: 0, y }; c.bump(); this.o.onEvent?.(); return; }
    if (h.k === 'evcol') { if (c.tool === 'event' || e.detail >= 2) { c.addEvent(t); this.o.onEvent?.(); } else { this.o.seek(t); c.evSel.clear(); c.bump(); } return; }
    if (h.n) {
      if (h.k === 'body' && c.tool === 'put' && !c.def(c.type).long && !c.sel.has(h.n.i)) { this.startPut(x, y, u, t); return; }
      if (add && c.sel.has(h.n.i)) { c.sel.delete(h.n.i); c.bump(); return; } if (!c.sel.has(h.n.i)) { if (!add) c.sel.clear(); c.sel.add(h.n.i); c.evSel.clear(); c.bump(); }
      const src = c.selected(); if (h.i >= 0 || ((h.k === 'L' || h.k === 'R') && src.length === 1 && c.xsnap)) { this.act = { kind: h.k === 'note' || (this.touch && h.i >= 0) ? 'point' : 'edge', side: h.k, id: h.n.i, i: h.i, o: h.i < 0 ? h.n : h.n.p[h.i], u0: u, x, y }; return; }
      this.act = { kind: 'move', src, prev: src, u0: u, t0: this.t(y), g: h.n, x, y, copy: e.altKey, moved: false }; return;
    }
    if (c.tool === 'put') this.startPut(x, y, u, t); else { if (!add) { c.sel.clear(); c.evSel.clear(); } this.act = { kind: 'box', box: [x, y, x, y], t0: this.t(y), base: new Set(c.sel), x, y }; c.bump(); }
  }
  startPut(x, y, u, t) { const c = this.c; c.sel.clear(); c.evSel.clear(); const g = c.make(u, t); this.act = { kind: 'put', ghost: g, u0: u, t0: t, x, y, long: !!g.p, far: false }; if (g.p) this.act.ghost = c.make(u, t); this.tipFor(x, y); c.bump(); }
  tipFor(x, y) { const a = this.act, n = a.ghost; if (!n) return; a.tip = `${this.c.timing.label(n.t)}　${fmtX(n.x)}〜${fmtX(n.x + n.w)}`; a.tx = x; a.ty = y - (this.touch ? 92 : 52); }
  move(e) {
    const p = this.ps.get(e.pointerId), [x, y] = this.xy(e), c = this.c;
    if (!p) { if (e.pointerType === 'mouse') { const h = this.hit(x, y); this.cv.style.cursor = h.k === 'L' || h.k === 'R' ? 'ew-resize' : h.n || h.k === 'ev' ? 'grab' : h.k === 'mini' || h.k === 'gut' ? 'ns-resize' : 'crosshair'; this.hover = { ghost: c.tool === 'put' && (h.k === 'lane' || (h.k === 'body' && !c.def(c.type).long)) ? c.make(this.u(x), c.snapT(this.t(y))) : null, x, y }; this.need = true; } return; }
    p.x = x; p.y = y; this.need = true;
    if (this.pinch && this.ps.size >= 2) { const [a, b] = [...this.ps.values()], d = Math.abs(a.y - b.y) + Math.abs(a.x - b.x) * 0.3 || 1, my = (a.y + b.y) / 2, P = this.pinch; const tk = P.v + (this.base - P.my) / ((P.z * 92) / TPB); c.zoom = clamp(P.z * (d / P.d), 0.12, 8); c.view = this.clampV(tk - (this.base - my) / this.ppt); this.o.scrolled?.(); return; }
    const a = this.act; if (!a) return; const u = this.u(x), t = c.snapT(this.t(y));
    if (a.kind === 'pan') { c.view = this.clampV(a.v + (y - a.y) / this.ppt); this.o.scrolled?.(); } else if (a.kind === 'mini') this.seekMini(y); else if (a.kind === 'head') this.o.seek(t); else if (a.kind === 'erase') this.eraseAt(x, y); else if (a.kind === 'put') {
      const dx = Math.abs(x - a.x), dy = Math.abs(y - a.y);
      if (a.long) { if (dy > 8 || dx > 10) a.far = true; if (a.far && t > a.t0) a.ghost = c.make(a.u0, a.t0, t, u); else if (a.far && t < a.t0) { a.ghost = c.make(u, t, a.t0, a.u0); } } else if (!this.touch && dx > 14 && dy < 26) { const s = c.xsnap || 0.01, A = Math.floor(Math.min(a.u0, u) / s) * s, B = Math.ceil(Math.max(a.u0, u) / s) * s, w = clamp(B - A, s, c.lanes); a.ghost = { ...a.ghost, t: a.t0, x: clamp(A, 0, c.lanes - w), w }; a.wide = w; } else if (this.touch || dy > 26) a.ghost = c.make(u, t);
      this.tipFor(x, y); this.auto(y);
    } else if (a.kind === 'move') {
      if (!a.moved && Math.hypot(x - a.x, y - a.y) < (this.touch ? 9 : 4)) return; a.moved = true; const gt = c.snapT(a.g.t + this.t(y) - a.t0), gx = c.snapX(a.g.x + (u - a.u0), a.g.w), [dt, dx] = c.bound(a.src, gt - a.g.t, gx - a.g.x); a.dt = dt; a.dx = dx; a.prev = a.src.map((n) => c.shift(n, dt, dx)); a.tip = `${c.timing.label(a.g.t + dt)}　${fmtX(a.g.x + dx)}〜${fmtX(a.g.x + dx + a.g.w)}`; a.tx = x; a.ty = y - (this.touch ? 92 : 52); this.auto(y);
    } else if (a.kind === 'edge') { const s = c.xsnap || 0.01, q = Math.round(u / s) * s, o = a.o; let nx = o.x, w = o.w; if (a.side === 'R') w = clamp(q - o.x, s, c.lanes - o.x); else { nx = clamp(q, 0, o.x + o.w - s); w = o.x + o.w - nx; } c.editPoint(a.id, a.i, { x: +nx.toFixed(3), w: +w.toFixed(3) }, 'edge' + a.id + a.i + a.x); c.width = +w.toFixed(3); } else if (a.kind === 'point') { if (!a.moved && Math.hypot(x - a.x, y - a.y) < 6) return; a.moved = true; c.editPoint(a.id, a.i, { t, x: c.snapX(a.o.x + (u - a.u0), a.o.w) }, 'pt' + a.id + a.i + a.x); a.tip = c.timing.label(t); a.tx = x; a.ty = y - (this.touch ? 92 : 52); } else if (a.kind === 'box') { a.box[2] = x; a.box[3] = y; this.boxSel(e); this.auto(y); } else if (a.kind === 'evmove') { if (!a.moved && Math.abs(y - a.y) < 7) return; a.moved = true; const d = t - a.t0 - a.dt; if (d) { a.dt += d; c.moveEvents(d, 'ev' + a.t0 + a.y); } }
  }
  boxSel() { const a = this.act, c = this.c, x0 = Math.min(a.box[0], a.box[2]), x1 = Math.max(a.box[0], a.box[2]), ya = this.t(a.box[3]), t0 = Math.min(a.t0, ya), t1 = Math.max(a.t0, ya); a.box[1] = this.y(a.t0); const s = new Set(a.base); for (const n of c.chart.notes) if ((n.n || 0) === c.line && n.t >= t0 && n.t <= t1 && this.x(n.x + n.w) > x0 && this.x(n.x) < x1) s.add(n.i); c.sel = s; const E = new Set(); if (x1 > this.ex) for (const e of c.allEvents()) if (e.t >= t0 && e.t <= t1) E.add(e.i); c.evSel = E; c.bump(); }
  /** 端まで引っぱったら自動で送る。 */
  auto(y) { clearInterval(this.at); const d = y < 46 ? 1 : y > this.h - 26 ? -1 : 0; if (!d) return; this.at = setInterval(() => { if (!this.act) return clearInterval(this.at); this.c.view = this.clampV(this.c.view + (d * 9) / this.ppt); this.o.scrolled?.(); const p = [...this.ps.entries()][0]; if (p) this.move({ pointerId: p[0], clientX: p[1].x + this.cv.getBoundingClientRect().left, clientY: p[1].y + this.cv.getBoundingClientRect().top, pointerType: this.touch ? 'touch' : 'mouse' }); }, 16); }
  up(e, cancel) {
    const had = this.ps.delete(e.pointerId); clearInterval(this.at); this.need = true; if (!had) return; if (this.pinch) { if (!this.ps.size) this.pinch = null; this.act = null; return; } const a = this.act, c = this.c; this.act = null; if (!a || cancel) return;
    if (a.kind === 'put') { if (a.wide) c.width = a.wide; c.addNotes([a.ghost]); this.o.placed?.(a.ghost); } else if (a.kind === 'move' && a.moved && (a.dt || a.dx)) { if (a.copy) c.addNotes(a.prev.map(({ i, ...n }) => n)); else { const m = new Map(a.prev.map((n) => [n.i, n])); c.setNotes(c.chart.notes.map((n) => m.get(n.i) || n)); } }
    c.bump();
  }
  abort() { this.act = null; clearInterval(this.at); this.need = true; }
  eraseAt(x, y) { const h = this.hit(x, y), c = this.c; if (h.n) { if (h.i >= 0 && h.i < h.n.p.length - 1 && h.k !== 'body') c.delPoint(h.n.i, h.i); else c.removeIds([h.n.i], 'erase'); } else if (h.k === 'ev') { c.evSel = new Set([h.id]); c.sel.clear(); c.removeSel(); } }
  clampV(v) { return clamp(v, -TPB * 0.5, this.endT()); }
  seekMini(y) { const t = clamp(((this.h - 6 - y) / (this.h - 12)) * (this.mmE || this.endT()), 0, this.endT()); this.c.view = this.clampV(t - ((this.base * 0.35) / this.ppt)); this.o.seek(this.c.snapT(t)); }
  wheel(e) {
    e.preventDefault(); const c = this.c, [, y] = this.xy(e), d = Math.sign(e.deltaY || e.deltaX); if (e.ctrlKey || e.metaKey) { const t = this.t(y); c.zoom = clamp(c.zoom * (d > 0 ? 0.88 : 1.136), 0.12, 8); c.view = this.clampV(t - (this.base - y) / this.ppt); } else if (e.shiftKey) { c.resizeSel(d > 0 ? -(c.xsnap || 0.5) : c.xsnap || 0.5); if (this.hover?.ghost) this.hover.ghost = c.make(this.u(this.hover.x), c.snapT(this.t(this.hover.y))); } else if (e.altKey) this.o.stepSnap?.(d > 0 ? -1 : 1); else c.view = this.clampV(c.view - (e.deltaMode ? e.deltaY * 30 : e.deltaY) / this.ppt); this.need = true; this.o.scrolled?.(); c.bump();
  }
  /** t が見えるように送る。 */
  reveal(t, pos = 0.3) { this.size(); const y = this.y(t); if (y < 60 || y > this.h - 30) this.c.view = this.clampV(t - (this.base * pos) / this.ppt); this.need = true; }
}
const luma0 = (c) => c === '#000000' || c === '#5b5b66';
const fmtX = (v) => String(+(v + (Number.isInteger(v) ? 0 : 0)).toFixed(2));
export function label(e, d) { if (e.k === BPM) return `BPM ${+e.v.bpm.toFixed(2)}`; if (e.k === SIG) return `${e.v.n}/${e.v.d}拍子`; if (!d) return e.k; const p = d.params[0]; if (d.text) return `「${e.v.text || ''}」`; const v = p ? e.v[p.id] ?? p.def : null; return `${d.name.replace(/\(.*\)/, '')}${v !== null ? ' ' + +Number(v).toFixed(2) : ''}`; }
export { mixHex };
