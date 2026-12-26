// 深い海とくらげ。線と面で描く、少しイラスト調の2D。t(秒)で動く。
import { rng, TAU } from '../core/util.js';

const PAL = {
  pink: { hi: '#fff4fc', lt: '#ffc4e8', mid: '#ff84cc', dk: '#c44fc6', deep: '#7a35b8', tip: '#8f4be0', glow: '#ff6fc0' },
  blue: { hi: '#f2fdff', lt: '#b4efff', mid: '#5cc4ff', dk: '#3578e6', deep: '#2a4bc0', tip: '#3f5be0', glow: '#4fb8ff' },
  violet: { hi: '#faf4ff', lt: '#d9c4ff', mid: '#a88bff', dk: '#6f56dc', deep: '#4a37ac', tip: '#5a48c8', glow: '#9a7bff' },
  mint: { hi: '#f2fffa', lt: '#b8ffe4', mid: '#5fe6c4', dk: '#2aa79c', deep: '#1c7480', tip: '#2a8f96', glow: '#5fe6c4' },
  peach: { hi: '#fffaf0', lt: '#ffe0bc', mid: '#ffb07a', dk: '#ea7a70', deep: '#b2506c', tip: '#c25f86', glow: '#ff9f70' },
};
const hex = (h, a) => { const n = parseInt(h.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; };
const SC = 9; // ふちの波の数
const rim = Array.from({ length: SC + 1 }, (_, i) => { const a = (Math.PI * i) / SC; return [Math.cos(a), 0.2 + 0.17 * Math.sin(a)]; }); // 右から左へ
function rimCurve(c, dy = 0, k = 1) { for (let i = 0; i < SC; i++) { const [ax, ay] = rim[i], [bx, by] = rim[i + 1], mx = (ax + bx) / 2, my = (ay + by) / 2; c.quadraticCurveTo(mx * 1.05, my + 0.085 * k + dy, bx, by + dy); } }
function bell(c) { c.beginPath(); c.moveTo(-1, 0.2); c.bezierCurveTo(-1.05, -0.44, -0.62, -0.93, 0, -0.93); c.bezierCurveTo(0.62, -0.93, 1.05, -0.44, 1, 0.2); rimCurve(c); c.closePath(); }
/** 先へ細くなる帯。ruf>0 でふちがひらひらする */
function ribbon(c, x0, y0, L, w0, amp, fq, ph, drift, t, ruf = 0, n = 22) {
  const P = []; for (let i = 0; i <= n; i++) { const s = i / n, e = s * s * (3 - 2 * s); P.push([x0 * (1 - 0.3 * s) + amp * e * Math.sin(s * fq + ph + t) + drift * s * s, y0 + L * s]); }
  c.beginPath(); const R = []; for (let i = 0; i <= n; i++) { const a = P[Math.max(0, i - 1)], b = P[Math.min(n, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], q = Math.hypot(dx, dy) || 1, s = i / n; let w = w0 * (1 - s) ** 0.75 * (0.55 + 0.45 * Math.min(1, s * 9)); if (ruf) w *= 0.66 + ruf * Math.sin(s * 30 + ph * 3 + t * 1.4); const nx = (-dy / q) * w, ny = (dx / q) * w; if (i) c.lineTo(P[i][0] + nx, P[i][1] + ny); else c.moveTo(P[i][0] + nx, P[i][1] + ny); let v = w; if (ruf) v = w0 * (1 - s) ** 0.75 * (0.66 + ruf * Math.sin(s * 27 + ph * 5 + 2 + t * 1.4)); R.push([P[i][0] - (-dy / q) * v, P[i][1] - (dx / q) * v]); }
  for (let i = n; i >= 0; i--) c.lineTo(R[i][0], R[i][1]); c.closePath(); return P;
}
const line = (c, P, m = 0) => { c.beginPath(); c.moveTo(P[0][0], P[0][1]); const n = m || P.length - 1; for (let i = 1; i < n; i++) c.quadraticCurveTo(P[i][0], P[i][1], (P[i][0] + P[i + 1][0]) / 2, (P[i][1] + P[i + 1][1]) / 2); };
const glowCache = new Map();
/** ふわっとした光の玉。色ごとに1枚だけ作って使い回す */
function glow(col) { if (!glowCache.has(col)) { const v = document.createElement('canvas'); v.width = v.height = 64; const x = v.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, hex(col, 1)); g.addColorStop(0.18, hex(col, 0.62)); g.addColorStop(0.5, hex(col, 0.17)); g.addColorStop(1, hex(col, 0)); x.fillStyle = g; x.fillRect(0, 0, 64, 64); glowCache.set(col, v); } return glowCache.get(col); }
const orb = (c, col, x, y, r, a = 1) => { c.globalAlpha *= a; c.drawImage(glow(col), x - r, y - r, r * 2, r * 2); c.globalAlpha /= a; };
/** くらげ1匹。o: x y r(半径) tilt pal len(足の長さ) far(0〜1: 遠さ) bare(まわりの光を描かない) */
export function drawJelly(c, o, t = 0) {
  const p = PAL[o.pal] || PAL.pink, far = o.far || 0, big = o.r > 60, ph = o.ph || 0, beat = Math.sin(t * 1.25 + ph), L = o.len || 3, sw = t * 0.75 + ph, sq = beat * 0.028; c.save(); const A = 1 - far * 0.5; c.globalAlpha = A;
  c.translate(o.x, o.y + Math.sin(t * 0.5 + ph) * o.r * 0.05); c.rotate(o.tilt + Math.sin(t * 0.32 + ph) * 0.025); c.scale(o.r, o.r); c.lineCap = c.lineJoin = 'round';
  if (!o.bare) { c.globalCompositeOperation = 'lighter'; orb(c, p.glow, 0, -0.05, 2.5, 0.5); orb(c, p.glow, 0.1, 0.9, 1.5, 0.26); c.globalCompositeOperation = 'source-over'; }
  const fall = (a, b, k, al) => { const q = c.createLinearGradient(0, 0.15, 0, 0.2 + k); q.addColorStop(0, hex(a, al)); q.addColorStop(0.4, hex(b, al * 0.8)); q.addColorStop(1, hex(p.tip, 0)); return q; };
  // 奥の足
  const nb = big ? 9 : 5; for (let i = 0; i < nb; i++) { const u = (i + 0.5) / nb, x = Math.cos(Math.PI * u) * 0.86, l = L * (0.7 + 0.24 * Math.sin(i * 2.3 + ph)); ribbon(c, x, 0.1, l, big ? 0.019 : 0.034, 0.22, 5, i * 1.7 + ph, 0.2, -sw * 0.9, 0, 18); c.fillStyle = fall(p.mid, p.dk, l, 0.62); c.fill(); }
  // 傘の内がわ
  c.save(); c.scale(1 + sq, 1 - sq * 1.3); c.beginPath(); c.ellipse(0, 0.2, 0.985, 0.2, 0, 0, TAU); c.fillStyle = hex(p.deep, 0.55); c.fill(); c.strokeStyle = hex(p.lt, 0.4); c.lineWidth = 0.014; c.stroke(); c.restore();
  // まんなかの、ひらひらした腕
  const na = big ? 5 : 3; for (let i = 0; i < na; i++) { const x = (i - (na - 1) / 2) * 0.17, l = L * (0.52 + 0.16 * Math.sin(i * 2.1 + ph)); const P = ribbon(c, x, 0.1, l, big ? 0.125 : 0.12, 0.2, 4.2, i * 1.3 + ph + 1, 0.16, -sw, 0.32, big ? 36 : 18); c.fillStyle = fall(i % 2 ? p.lt : p.hi, p.mid, l, i % 2 ? 0.62 : 0.74); c.fill(); if (big) { line(c, P, 26); c.strokeStyle = hex(p.dk, 0.3); c.lineWidth = 0.011; c.stroke(); } }
  c.save(); c.scale(1 + sq, 1 - sq * 1.3);
  // 傘: すける面 + 境目のあるかげ
  bell(c); let g = c.createLinearGradient(-0.4, -0.95, 0.35, 0.4); g.addColorStop(0, hex(p.lt, 0.86)); g.addColorStop(0.42, hex(p.mid, 0.74)); g.addColorStop(1, hex(p.dk, 0.72)); c.fillStyle = g; c.fill(); c.save(); bell(c); c.clip();
  c.beginPath(); c.rect(-1.2, -1.1, 2.4, 1.7); c.ellipse(-0.17, -0.22, 1.02, 0.94, -0.2, 0, TAU); c.fillStyle = hex(p.dk, 0.36); c.fill('evenodd'); c.beginPath(); c.rect(-1.2, -1.1, 2.4, 1.7); c.ellipse(-0.08, -0.13, 1.06, 0.98, -0.2, 0, TAU); c.fillStyle = hex(p.deep, 0.3); c.fill('evenodd');
  c.globalCompositeOperation = 'lighter'; orb(c, p.glow, 0.02, 0.12, 0.85, 0.42); c.globalCompositeOperation = 'source-over';
  // 中の丸い体
  c.beginPath(); c.moveTo(-0.6, -0.02); c.bezierCurveTo(-0.64, -0.48, -0.36, -0.72, -0.02, -0.72); c.bezierCurveTo(0.34, -0.72, 0.6, -0.48, 0.56, -0.02); for (let i = 0; i < 4; i++) { const a = 0.56 - i * 0.29; c.quadraticCurveTo(a - 0.145, 0.13, a - 0.29, -0.02); } c.closePath(); g = c.createLinearGradient(0, -0.72, 0, 0.08); g.addColorStop(0, hex(p.hi, 0.42)); g.addColorStop(1, hex(p.lt, 0.12)); c.fillStyle = g; c.fill();
  // 花びらのもよう(4枚)
  const cx = -0.02, cy = -0.27; for (const [a, l, w] of [[-Math.PI / 2, 0.23, 0.15], [Math.PI - 0.1, 0.36, 0.13], [0.1, 0.36, 0.13], [Math.PI / 2, 0.21, 0.17]]) { const dx = Math.cos(a), dy = Math.sin(a), nx = -dy * w, ny = dx * w; c.beginPath(); c.moveTo(cx + dx * 0.035, cy + dy * 0.035); c.bezierCurveTo(cx + dx * l * 0.5 + nx * 1.25, cy + dy * l * 0.5 + ny * 1.25, cx + dx * l * 1.08 + nx, cy + dy * l * 1.08 + ny, cx + dx * l, cy + dy * l); c.bezierCurveTo(cx + dx * l * 1.08 - nx, cy + dy * l * 1.08 - ny, cx + dx * l * 0.5 - nx * 1.25, cy + dy * l * 0.5 - ny * 1.25, cx + dx * 0.035, cy + dy * 0.035); c.closePath(); g = c.createRadialGradient(cx, cy, 0.02, cx, cy, l); g.addColorStop(0, hex(p.mid, 0.5)); g.addColorStop(0.55, hex(p.lt, 0.66)); g.addColorStop(1, hex(p.hi, 0.95)); c.fillStyle = g; c.fill(); if (o.r > 44) { c.strokeStyle = hex(p.hi, 0.75); c.lineWidth = 0.011; c.stroke(); } }
  // すじ
  if (o.r > 30) { c.strokeStyle = hex(p.hi, big ? 0.3 : 0.24); c.lineWidth = big ? 0.009 : 0.018; for (let i = 1; i < SC; i++) { const [x, y] = rim[i]; c.beginPath(); c.moveTo(x * 0.16, -0.9); c.quadraticCurveTo(x * 0.98, -0.62, x, y); c.stroke(); } }
  // ふちの帯
  c.beginPath(); c.moveTo(1, 0.2); rimCurve(c); c.strokeStyle = hex(p.lt, 0.66); c.lineWidth = 0.13; c.stroke(); c.beginPath(); c.moveTo(1, 0.125); rimCurve(c, -0.075); c.strokeStyle = hex(p.hi, 0.7); c.lineWidth = 0.01; c.stroke();
  // つや
  c.strokeStyle = 'rgba(255,255,255,.9)'; c.lineWidth = 0.07; c.beginPath(); c.ellipse(0, -0.05, 0.8, 0.72, 0, Math.PI * 1.15, Math.PI * 1.33); c.stroke(); c.lineWidth = 0.06; c.beginPath(); c.ellipse(0, -0.05, 0.8, 0.72, 0, Math.PI * 1.385, Math.PI * 1.39); c.stroke(); c.strokeStyle = hex(p.hi, 0.5); c.lineWidth = 0.022; c.beginPath(); c.ellipse(0, -0.05, 0.89, 0.8, 0, Math.PI * 1.72, Math.PI * 1.94); c.stroke();
  c.restore();
  bell(c); c.strokeStyle = hex(p.glow, 0.22); c.lineWidth = 0.06; c.stroke(); c.strokeStyle = hex(p.hi, 0.92); c.lineWidth = Math.max(0.0125, 1.15 / o.r); c.stroke(); c.restore();
  // 手前の足: 明るい芯と、まわりの光
  const nf = big ? 10 : 6; for (let i = 0; i < nf; i++) { const u = (i + 0.5) / nf, a = Math.PI * (0.05 + 0.9 * u), x = Math.cos(a) * (1 + sq), y = 0.225 + 0.17 * Math.sin(a), l = L * (0.8 + 0.26 * Math.sin(i * 1.9 + ph * 2)), arg = [x, y, l, 0, 0.27, 5.4, i * 0.85 + ph, 0.3, -sw * 1.05, 0, big ? 28 : 18]; arg[3] = big ? 0.05 : 0.07; ribbon(c, ...arg); c.fillStyle = fall(p.glow, p.glow, l, 0.24); c.fill(); arg[3] = big ? 0.0225 : 0.036; const P = ribbon(c, ...arg); c.fillStyle = fall(p.hi, p.lt, l, 0.95); c.fill(); if (big) { c.globalCompositeOperation = 'lighter'; orb(c, p.lt, x, y, 0.085, 0.9); if (i % 2) for (let j = 5; j < 21; j += 5) orb(c, p.lt, P[j][0], P[j][1], 0.075 * (1 - j / 36), 0.85); c.globalCompositeOperation = 'source-over'; } }
  c.restore();
}
const star = (c, x, y, r) => { c.beginPath(); for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4, q = i % 2 ? r * 0.2 : r; c.lineTo(x + Math.sin(a) * q, y - Math.cos(a) * q); } c.closePath(); c.fill(); };
export function drawBubble(c, x, y, r, a = 0.8) { c.lineWidth = Math.max(1, r * 0.09); c.strokeStyle = `rgba(214,246,255,${a})`; c.beginPath(); c.arc(x, y, r, 0, TAU); c.stroke(); c.fillStyle = `rgba(214,246,255,${a * 0.1})`; c.fill(); if (r > 4) { c.lineCap = 'round'; c.lineWidth = r * 0.15; c.strokeStyle = `rgba(255,255,255,${a})`; c.beginPath(); c.arc(x, y, r * 0.68, Math.PI * 1.08, Math.PI * 1.42); c.stroke(); } }
/** プレイ画面の背景に使う、くらげ4匹の絵。横に4つ並べて1枚にする(傘の半径74、中心は上から128) */
export function jellySheet() { const v = document.createElement('canvas'); v.width = 1024; v.height = 512; const c = v.getContext('2d'); ['pink', 'blue', 'violet', 'mint'].forEach((pal, i) => { c.save(); c.beginPath(); c.rect(i * 256, 0, 256, 512); c.clip(); drawJelly(c, { x: i * 256 + 128, y: 128, r: 74, tilt: 0, pal, len: 3.5 + (i % 2) * 0.4, ph: i * 1.7 + 1, bare: 1 }, 0); c.restore(); }); return v; }
/** くらげの並べ方。w×h の大きさに合わせる。ins: 切り欠きなど、よける幅 */
export function layout(w, h, ins = { t: 0, r: 0, b: 0, l: 0 }) {
  const wide = w / h > 1.1, W = w - ins.l - ins.r, H = h - ins.t - ins.b, s = wide ? Math.min(H / 720, W / 1400) : Math.min(H / 1340, W / 620), at = (x, y, r, tilt, pal, len, far, ph) => ({ x: ins.l + x * W, y: ins.t + y * H, r: r * s, tilt, pal, len, far, ph });
  return { s, jellies: wide ? [at(0.098, 0.56, 50, -0.26, 'violet', 2.6, 0.5, 2), at(0.562, 0.2, 34, 0.1, 'mint', 2.7, 0.6, 4), at(0.236, 0.655, 36, -0.16, 'peach', 2.5, 0.5, 1), at(0.668, 0.27, 74, 0.2, 'blue', 3.2, 0.28, 3), at(0.434, 0.355, 164, -0.36, 'pink', 2.9, 0, 0)]
    : [at(0.1, 0.27, 42, -0.3, 'violet', 3, 0.55, 2), at(0.92, 0.5, 32, 0.1, 'mint', 2.7, 0.6, 4), at(0.1, 0.53, 40, -0.16, 'peach', 2.6, 0.5, 1), at(0.87, 0.27, 62, 0.2, 'blue', 3.2, 0.28, 3), at(0.45, 0.325, 150, -0.3, 'pink', 3, 0, 0)] };
}
/** 動かない部分(水の色・海底)。1度だけ描いて使い回す */
export function drawSea(c, w, h) {
  let g = c.createLinearGradient(0, 0, 0, h); [[0, '#0d5f86'], [0.22, '#08426f'], [0.52, '#062a55'], [0.8, '#04173a'], [1, '#020b20']].forEach(([p, k]) => g.addColorStop(p, k)); c.fillStyle = g; c.fillRect(0, 0, w, h);
  g = c.createRadialGradient(w * 0.42, -h * 0.12, 0, w * 0.42, -h * 0.12, Math.max(w, h) * 0.6); g.addColorStop(0, 'rgba(110,232,246,.5)'); g.addColorStop(0.4, 'rgba(60,176,220,.17)'); g.addColorStop(1, 'rgba(40,130,200,0)'); c.fillStyle = g; c.fillRect(0, 0, w, h);
  const r = rng(77), u = h / 720, hill = (base, amp, k, top) => { c.beginPath(); c.moveTo(0, h); for (let x = 0; x <= w + 12; x += 12) c.lineTo(x, h - base - amp * (0.5 + 0.5 * Math.sin(x * k + base)) - amp * 0.4 * Math.sin(x * k * 2.7 + 1)); c.lineTo(w, h); c.closePath(); const q = c.createLinearGradient(0, h - base - amp * 1.4, 0, h); q.addColorStop(0, top); q.addColorStop(1, '#020b20'); c.fillStyle = q; c.fill(); };
  const weed = (x, H, col, n) => { for (let i = 0; i < n; i++) { ribbonUp(c, x + (i - n / 2) * 17 * u, h + 6, H * (0.6 + r() * 0.5), 5.5 * u, 18 * u, r() * 6); c.fillStyle = col; c.fill(); } };
  hill(62 * u, 34 * u, 0.0052 / u, '#062a55'); weed(w * 0.045, 150 * u, '#062b56', 4); weed(w * 0.96, 190 * u, '#062b56', 5); hill(26 * u, 30 * u, 0.0083 / u, '#041c40');
}
function ribbonUp(c, x, y, H, w, amp, ph) { const L = [], R = [], n = 14; for (let i = 0; i <= n; i++) { const s = i / n, q = x + amp * s * Math.sin(s * 5 + ph), k = w * (1 - s) ** 0.6 * (0.8 + 0.35 * Math.sin(s * 16 + ph)); L.push([q - k, y - H * s]); R.push([q + k, y - H * s]); } c.beginPath(); c.moveTo(...L[0]); L.forEach((p) => c.lineTo(...p)); R.reverse().forEach((p) => c.lineTo(...p)); c.closePath(); }
const DOTS = (() => { const r = rng(31), o = []; for (let i = 0; i < 74; i++) o.push([r(), r(), r(), r()]); return o; })();
/** 遠くのくらげは、3コマに1回だけ描き直して、あとは絵を貼る。描く手間が3分の1になる。 */
function sprite(c, j, t, q, i) {
  const k = c.getTransform().a, R = j.r, W = Math.max(8, Math.ceil(R * 5.4 * k)), H = Math.max(8, Math.ceil(R * 6.8 * k)), s = (q[i] ||= { W: 0 }), big = Math.abs(W / s.W - 1) > 0.12;
  if (big || (q.n + i) % 3 === 0) { s.cv ||= document.createElement('canvas'); if (big) { s.cv.width = s.W = W; s.cv.height = H; } const x = s.cv.getContext('2d'), z = s.W / (R * 5.4); x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, s.cv.width, s.cv.height); x.setTransform(z, 0, 0, z, 0, 0); drawJelly(x, { ...j, x: R * 2.7, y: R * 2.7 }, t); }
  c.drawImage(s.cv, j.x - R * 2.7, j.y - R * 2.7, R * 5.4, (R * 5.4 * s.cv.height) / s.cv.width);
}
/** 動く部分: 光の筋・粒・くらげ・泡。cache: 遠くのくらげの絵を取っておく入れもの。dive: 潜った深さ(近いくらげほど大きく上へ動く) */
export function drawLife(c, w, h, t = 0, only = null, dive = 0, ins = undefined, cache = null) {
  const L = layout(w, h, ins), s = L.s; c.save();
  for (let i = 0; i < 7; i++) { const x = w * (0.02 + i * 0.155) + Math.sin(t * 0.13 + i * 1.7) * 18 * s, a = (0.115 + 0.05 * Math.sin(t * 0.4 + i * 2.1)) * (i % 2 ? 0.75 : 1), W = (46 + ((i * 37) % 40)) * s, dx = h * 0.34; for (const k of [1, 0.5]) { const g = c.createLinearGradient(0, 0, 0, h * 0.86); g.addColorStop(0, `rgba(160,244,255,${a})`); g.addColorStop(1, 'rgba(120,220,255,0)'); c.fillStyle = g; c.beginPath(); c.moveTo(x - W * 0.4 * k, 0); c.lineTo(x + W * 0.4 * k, 0); c.lineTo(x + dx + W * 1.5 * k, h * 0.86); c.lineTo(x + dx - W * 1.0 * k, h * 0.86); c.closePath(); c.fill(); } }
  DOTS.forEach(([a, b, d, e], i) => { const y = (((b - t * 0.004 * (0.4 + d)) % 1) + 1) % 1, x = a * w + Math.sin(t * 0.3 + e * 9) * 8 * s, tw = 0.45 + 0.55 * Math.sin(t * (0.6 + e) + i); c.fillStyle = `rgba(226,250,255,${0.26 + 0.5 * Math.max(0, tw) * d})`; if (i % 9 === 0) star(c, x, y * h, (4 + d * 5) * s); else { c.beginPath(); c.arc(x, y * h, (0.9 + d * 2.1) * s, 0, TAU); c.fill(); } });
  if (cache) cache.n = (cache.n || 0) + 1; (only || L.jellies).forEach((q, i) => { const j = dive ? { ...q, y: q.y - h * 0.05 * dive * (1 - q.far), r: q.r * (1 + 0.05 * dive * (1 - q.far)) } : q; if (cache && j.far > 0) sprite(c, j, t, cache, i); else drawJelly(c, j, t); });
  for (let i = 0; i < 16; i++) { const [a, b, d] = DOTS[i + 40], y = (((b - t * 0.018 * (0.5 + d)) % 1.1) + 1.1) % 1.1, x = (i % 2 ? 0.62 + a * 0.36 : a * 0.5) * w + Math.sin(t * 0.7 + i) * 6 * s; drawBubble(c, x, y * h, (2.4 + d * d * 13) * s, 0.45 + d * 0.3); }
  c.restore();
}
