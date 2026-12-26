// 画像の読み取り結果を、元の画像と見比べるための絵。時間は下から上へ進む(元の画像と同じ向き)。
import { html, useLayoutEffect, useRef } from './kit.js';

const LAN = 13.5, PAD = 0.75, EASE = { in: (v) => v * v, out: (v) => 1 - (1 - v) * (1 - v), i: (v) => v * v, o: (v) => 1 - (1 - v) * (1 - v) }, ez = (e, v) => (EASE[e] ? EASE[e](v) : v);
const COL = { tap: '#58b4ff', crit: '#ffd84a', flick: '#ff5fa0', flickC: '#ffd84a', trace: '#48eaa2', traceC: '#ffd84a', traceF: '#ff5fa0', traceFC: '#ffd84a', slide: '#3fe39a', slideC: '#ffd84a', endC: '#ffd84a', guide: '#2fc98a', guideY: '#e8ac22' }, THIN = new Set(['trace', 'traceC', 'traceF', 'traceFC']);

/** 拍の位置(tick)と、画像をつないだ帯の上の位置(px)を行き来する。 */
export function ruler(map, frame) {
  const M = map.length > 1 ? map : [[0, frame.start], [1920, frame.start + frame.U]], k = frame.U / 1920, find = (v, i) => { let a = 0, b = M.length - 1; while (b - a > 1) { const m = (a + b) >> 1; if (M[m][i] <= v) a = m; else b = m; } return a; };
  const conv = (v, i, s) => { const o = 1 - i, L = M.length - 1; if (v <= M[0][i]) return M[0][o] + (v - M[0][i]) * s; if (v >= M[L][i]) return M[L][o] + (v - M[L][i]) * s; const a = find(v, i), p = M[a], q = M[a + 1]; return p[o] + ((v - p[i]) / (q[i] - p[i])) * (q[o] - p[o]); };
  return { row: (t) => conv(t, 0, k), tick: (r) => conv(r, 1, 1 / k) };
}
/** 画像の、帯の上で r0〜r1 の部分を描く。列の切れ目は自動でつなぐ。y1 が r0 の位置(下)。 */
export function drawPic(g, pic, f, r0, r1, X, y1, W, k) {
  const sx = f.x0, sw = LAN * f.L; for (let c = Math.max(0, Math.floor(r0 / f.len)); c < f.cols && c * f.len < r1; c++) { const a = Math.max(r0, c * f.len), b = Math.min(r1, (c + 1) * f.len); if (b <= a) continue; const x = sx + c * f.P - PAD * f.L, sy = f.y1 - (b - c * f.len), sh = b - a, xa = Math.max(0, x), xb = Math.min(f.w, x + sw); try { g.drawImage(pic, xa, Math.max(0, sy), xb - xa, sh, X + ((xa - x) / sw) * W, y1 - (b - r0) * k, ((xb - xa) / sw) * W, (b - a) * k + 0.6); } catch { /* 範囲の外 */ } }
}
/** 時間順の点から、帯の形を作る。seg = [t0, x0, x1, t1, y0, y1, 曲がり方] の並び。 */
function band(g, segs, Y, X, fill, line, lw) {
  const A = [], B = []; for (const [t0, a0, a1, t1, b0, b1, e] of segs) { const ya = Y(t0), yb = Y(t1), n = EASE[e] ? Math.max(3, Math.min(24, Math.ceil(Math.abs(ya - yb) / 5))) : 1; for (let i = 0; i <= n; i++) { const v = i / n, q = ez(e, v), y = Y(t0 + (t1 - t0) * v); A.push([X(a0 + (b0 - a0) * q), y]); B.push([X(a1 + (b1 - a1) * q), y]); } }
  if (fill) { g.beginPath(); A.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); for (let i = B.length - 1; i >= 0; i--) g.lineTo(...B[i]); g.closePath(); g.fillStyle = fill; g.fill(); } if (line) { g.strokeStyle = line; g.lineWidth = lw; for (const P of [A, B]) { g.beginPath(); P.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); } }
}
const pathOf = (n) => { const Q = [n, ...n.p.filter((q) => q.k !== 'on')], S = []; for (let i = 0; i + 1 < Q.length; i++) { const a = Q[i], b = Q[i + 1]; S.push([a.t, a.x, a.x + a.w, b.t, b.x, b.x + b.w, a.e]); } return S; };
function bar(g, k, x0, x1, y, lane, dir) {
  const c = COL[k] || '#fff', thin = THIN.has(k), h = Math.max(thin ? 3 : 5, lane * (thin ? 0.32 : 0.62)), w = x1 - x0; g.fillStyle = c; g.beginPath(); g.roundRect(x0 + 0.5, y - h / 2, Math.max(2, w - 1), h, Math.min(3, h / 2)); g.fill(); g.strokeStyle = 'rgba(255,255,255,.95)'; g.lineWidth = thin ? 0.8 : 1.2; g.stroke();
  if (thin) dia(g, (x0 + x1) / 2, y, Math.max(3, lane * 0.32), '#fff', c);
  if (/^flick|F/.test(k)) { const m = (x0 + x1) / 2, r = Math.min(w * 0.5, lane * 1.1), t = dir === -135 ? -1 : dir === -45 ? 1 : 0, y0 = y - h / 2 - 2, up = Math.max(6, lane * 0.75); g.fillStyle = c; g.strokeStyle = '#fff'; g.lineWidth = 1; g.beginPath(); g.moveTo(m - r, y0); g.lineTo(m + t * r * 0.9, y0 - up); g.lineTo(m + r, y0); g.closePath(); g.fill(); g.stroke(); }
}
function dia(g, x, y, r, a, b) { g.beginPath(); g.moveTo(x, y - r); g.lineTo(x + r, y); g.lineTo(x, y + r); g.lineTo(x - r, y); g.closePath(); g.fillStyle = a; g.fill(); g.strokeStyle = b; g.lineWidth = 1.2; g.stroke(); }
/** 読み取った譜面を描く。over=true は画像の上に重ねるとき(線だけ)。 */
export function drawNotes(g, notes, Y, X, lane, t0, t1, over) {
  const L = notes.filter((n) => n.t <= t1 && (n.p ? n.p[n.p.length - 1].t : n.t) >= t0), long = L.filter((n) => n.p), G = (n) => /^guide/.test(n.k);
  for (const n of [...long.filter(G), ...long.filter((q) => !G(q))]) { const c = COL[n.k] || '#fff'; band(g, pathOf(n), Y, X, over ? null : c + (G(n) ? '3a' : '78'), c, over ? 1.6 : G(n) ? 0.8 : 1.2); }
  for (const n of long) { if (G(n)) continue; const c = COL[n.k]; for (const q of n.p.slice(0, -1)) if (!q.k || q.k === 'on') { const S = q.k ? pathOf(n).find((s) => s[0] <= q.t && s[3] >= q.t) : null, v = S ? ez(S[6], (q.t - S[0]) / Math.max(1, S[3] - S[0])) : 0, m = S ? (S[1] + (S[4] - S[1]) * v + S[2] + (S[5] - S[2]) * v) / 2 : q.x + q.w / 2; dia(g, X(m), Y(q.t), Math.max(3.4, lane * 0.36), '#fff', c); } }
  for (const n of L) { if (G(n)) continue; const z = n.p?.[n.p.length - 1]; if (n.p) { const zk = n.z || (n.k === 'slideC' ? 'endC' : 'slide'); if (n.z !== '-') bar(g, zk, X(z.x), X(z.x + z.w), Y(z.t), lane, n.v?.dir); if (n.h !== '-') bar(g, n.h || n.k, X(n.x), X(n.x + n.w), Y(n.t), lane); } else bar(g, n.k, X(n.x), X(n.x + n.w), Y(n.t), lane, n.v?.dir); }
}
const fit = (cv, w, h) => { const d = Math.min(2, devicePixelRatio || 1), W = Math.round(w * d), H = Math.round(h * d); if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; cv.style.width = w + 'px'; cv.style.height = h + 'px'; } const g = cv.getContext('2d', { alpha: false }); g.setTransform(d, 0, 0, d, 0, 0); return g; };
function lanes(g, X, y0, y1) { g.fillStyle = '#05070d'; g.fillRect(X(-PAD), y0, X(12 + PAD) - X(-PAD), y1 - y0); for (let l = 0; l <= 12; l++) { g.fillStyle = l % 2 ? 'rgba(255,255,255,.07)' : 'rgba(255,255,255,.2)'; g.fillRect(X(l) - 0.5, y0, 1, y1 - y0); } }

/** 画像と譜面を見比べる欄。普通のスクロールで動く。 */
export function Compare({ pic, data, spots, cur, seen, mode, zoom, onPick, jump }) {
  const box = useRef(null), cv = useRef(null), sc = useRef(null), sp = useRef(null), live = useRef({}); live.current = { pic, data, spots, cur, seen, mode, zoom, onPick };
  const geo = () => { const b = box.current, w = b.clientWidth, h = b.clientHeight, { mode: m, zoom: z, data: D } = live.current, gut = 46, side = m === 'side', pw = Math.min(side ? (w - gut - 6) / 2 : w - gut, 460), kx = pw / (LAN * D.frame.L), k = kx * z, x0 = Math.max(gut, (w - (side ? pw * 2 + 6 : pw) + gut) / 2); return { w, h, gut, side, pw, k, x0, lane: pw / LAN, total: D.frame.end * k + h * 0.5 }; };
  const draw = () => {
    const b = box.current; if (!b || !b.clientWidth) return; const { pic: P, data: D, spots: S, cur: C, seen: N, mode: m } = live.current, f = D.frame, o = geo(), R = ruler(D.map, f), g = fit(cv.current, o.w, o.h), base = o.h * 0.25, bottom = (o.total - o.h - sc.current.scrollTop - base) / o.k, Yr = (r) => o.h - (r - bottom) * o.k, Y = (t) => Yr(R.row(t)), r0 = bottom, r1 = bottom + o.h / o.k, t0 = R.tick(r0) - 40, t1 = R.tick(r1) + 40; g.fillStyle = '#0a0c12'; g.fillRect(0, 0, o.w, o.h);
    const Xa = (l) => o.x0 + ((l + PAD) / LAN) * o.pw, Xb = o.side ? (l) => Xa(l) + o.pw + 6 : Xa; g.save(); g.beginPath(); g.rect(o.x0, 0, o.pw, o.h); g.clip(); drawPic(g, P, f, Math.max(0, r0), Math.min(f.end, r1), o.x0, Yr(Math.max(0, r0)), o.pw, o.k); g.restore();
    if (o.side) { lanes(g, Xb, 0, o.h); } const beat = 1920, bar = f.beats * beat; for (let q = Math.max(0, Math.floor(t0 / beat)); q * beat <= t1; q++) { const y = Y(q * beat), head = q % f.beats === 0; if (o.side) { g.fillStyle = head ? 'rgba(255,255,255,.6)' : 'rgba(255,255,255,.2)'; g.fillRect(Xb(0), y - 0.5, Xb(12) - Xb(0), 1); } if (head) { g.fillStyle = '#c9d2ea'; g.font = '700 12px "M PLUS 2",sans-serif'; g.textAlign = 'left'; g.fillText(String(q / f.beats + 1), 6, y + 4); } else if (o.k * f.U > 60) { g.fillStyle = '#5c6681'; g.fillRect(6, y - 0.5, 8, 1); } } void bar;
    if (m !== 'pic') { const X = o.side ? Xb : Xa; g.save(); g.beginPath(); g.rect(X(-PAD), 0, o.pw, o.h); g.clip(); drawNotes(g, D.notes, Y, X, o.lane, t0, t1, m === 'over'); g.restore(); }
    for (const s of S) { const ya = Y(s.t0), yb = Y(s.t1); if (ya < -20 || yb > o.h + 20) continue; const on = s.id === C, h = Math.max(14, ya - yb), y = (ya + yb) / 2 - h / 2; g.fillStyle = on ? '#ffd84a' : N.has(s.id) ? '#3d7a5a' : s.deco ? '#6b5fae' : '#ff6b6b'; g.beginPath(); g.roundRect(30, y, on ? 9 : 7, h, 3); g.fill(); if (on) { g.strokeStyle = '#ffd84a'; g.lineWidth = 1.5; g.strokeRect(o.x0 + 1, y - 5, (o.side ? o.pw * 2 + 6 : o.pw) - 2, h + 10); } }
  };
  useLayoutEffect(() => { const b = box.current; let q = 0; const f = () => { if (!q) q = requestAnimationFrame(() => { q = 0; draw(); }); }; live.current.draw = f; const ro = new ResizeObserver(() => { size(); f(); }); ro.observe(b); sc.current.addEventListener('scroll', f, { passive: true }); size(); sc.current.scrollTop = 1e9; f(); return () => { ro.disconnect(); cancelAnimationFrame(q); }; }, []);
  // 大きさが変わっても、見ている場所を保つ
  const size = () => { const s = sc.current, o = geo(), old = live.current.g; let r = null; if (old && old.total > old.h) r = (old.total - old.h - s.scrollTop - old.h * 0.25 + old.h * 0.5) / old.k; sp.current.style.height = o.total + 'px'; if (r !== null) s.scrollTop = o.total - o.h - o.h * 0.25 + o.h * 0.5 - r * o.k; live.current.g = o; keep.current = o; }; const keep = useRef(null); live.current.g = keep.current;
  useLayoutEffect(() => { size(); draw(); }, [mode, zoom]); useLayoutEffect(() => { draw(); }, [data, spots, cur, seen]);
  useLayoutEffect(() => { if (!jump) return; const o = geo(), R = ruler(data.map, data.frame), r = (R.row(jump.t0) + R.row(jump.t1)) / 2, top = o.total - o.h - o.h * 0.25 + o.h * 0.5 - r * o.k; sc.current.scrollTop = Math.max(0, top); draw(); }, [jump]);
  const tap = (e) => { const b = box.current.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top, o = geo(), R = ruler(data.map, data.frame), bottom = (o.total - o.h - sc.current.scrollTop - o.h * 0.25) / o.k, Y = (t) => o.h - (R.row(t) - bottom) * o.k; let best = null, bd = x < 48 ? 26 : 12; for (const s of spots) { const a = Y(s.t1) - 4, z = Y(s.t0) + 4, d = y < a ? a - y : y > z ? y - z : 0; if (d < bd) { bd = d; best = s; } } if (best) onPick(best.id); };
  return html`<div class="cmp" ref=${box}><canvas ref=${cv} aria-hidden="true"></canvas><div class="cmps" ref=${sc} tabindex="0" role="img" aria-label="元の画像と、読み取った譜面" onClick=${tap}><div ref=${sp}></div></div></div>`;
}

/** 候補1つ分の小さな絵。画像の上に、その候補の線を重ねる。 */
export function OptPic({ pic, frame, map, spot, i, w = 150, h = 170 }) {
  const cv = useRef(null); useLayoutEffect(() => {
    const g = fit(cv.current, w, h), R = ruler(map, frame), o = spot.opts[i], pad = 0.35 * frame.L * 2, a0 = R.row(spot.t0), a1 = R.row(spot.t1); g.fillStyle = '#05070d'; g.fillRect(0, 0, w, h);
    let x0 = 0, x1 = 12; if (o?.seg?.length || spot.opts.some((q) => q.seg)) { const c = spot.opts.flatMap((q) => q.seg || []).filter((q) => q[8]); if (c.length) { x0 = Math.min(...c.flatMap((q) => [q[1], q[4]])); x1 = Math.max(...c.flatMap((q) => [q[2], q[5]])); } } if (spot.kind === 'pair') { const c = spot.opts.flatMap((q) => (q.way || []).flat()); x0 = Math.min(...c.flatMap((q) => [q[1], q[4]])); x1 = Math.max(...c.flatMap((q) => [q[2], q[5]])); }
    const need = Math.max((a1 - a0 + pad * 2) / h, (x1 - x0 + 1) * frame.L / w), lp = Math.min(w / LAN * 3, frame.L / need), k = lp / frame.L, mid = (a0 + a1) / 2, r0 = mid - h / 2 / k, r1 = mid + h / 2 / k, cx = lp * LAN > w ? Math.max(-PAD + w / lp / 2, Math.min(12 + PAD - w / lp / 2, (x0 + x1) / 2)) : 6, X = (l) => w / 2 + (l - cx) * lp, Y = (t) => h - (R.row(t) - r0) * k; drawPic(g, pic, frame, Math.max(0, r0), Math.min(frame.end, r1), X(-PAD), h - (Math.max(0, r0) - r0) * k, LAN * lp, k);
    if (spot.kind === 'cut') { g.fillStyle = 'rgba(5,7,13,.6)'; g.fillRect(0, 0, w, h); const n = Math.round((spot.t1 - spot.t0) / 1920), y = (v) => h - 12 - (v / n) * (h - 24); for (let q = 0; q <= n; q++) { g.fillStyle = 'rgba(255,255,255,.4)'; g.fillRect(8, y(q) - 0.5, w - 16, 1); g.fillStyle = '#aeb9d6'; g.font = '700 10px sans-serif'; g.textAlign = 'left'; if (q < n) g.fillText(`${q + 1}拍`, 8, y(q) - 3); } for (const v of o.pos) { g.fillStyle = v % 1 ? '#7fe0ff' : '#ffd84a'; g.fillRect(40, y(v) - 1.5, w - 52, 3); } return; }
    if (o?.seg) { g.lineJoin = 'round'; for (const c of [0, 1]) for (const [t0, p0, p1, t1, q0, q1, e, m, ch] of o.seg) { if (ch !== c) continue; const col = [COL.slide, COL.slideC, COL.guide, COL.guideY][m]; band(g, [[t0, p0, p1, t1, q0, q1, e]], Y, X, ch ? col + '30' : null, ch ? '#000' : col, ch ? 4 : 1); if (ch) band(g, [[t0, p0, p1, t1, q0, q1, e]], Y, X, null, col, 2); } }
    if (o?.way) { const pal = ['#ff5fa0', '#58b4ff']; o.way.forEach((w2, j) => { const P = [[w2[0][0], (w2[0][1] + w2[0][2]) / 2], [w2[0][3], (w2[0][4] + w2[0][5]) / 2 + (j ? 0.16 : -0.16)], [w2[1][3], (w2[1][4] + w2[1][5]) / 2]]; g.lineCap = 'round'; for (const [c, l] of [['#000', 6], [pal[j], 3]]) { g.strokeStyle = c; g.lineWidth = l; g.beginPath(); P.forEach(([t, x], z) => (z ? g.lineTo(X(x), Y(t)) : g.moveTo(X(x), Y(t)))); g.stroke(); } }); }
    if (o?.dir) { g.fillStyle = '#ffd84a'; g.font = '800 28px sans-serif'; g.textAlign = 'center'; g.fillText({ u: '↑', l: '↖', r: '↗', '-': '×' }[o.dir], w / 2, 34); }
  }, [spot, i, map, w, h, pic]);
  return html`<canvas ref=${cv} aria-hidden="true"></canvas>`;
}
