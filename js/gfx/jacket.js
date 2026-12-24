// 自動ジャケット。曲ごとの番号(seed)から、配色と構図を決めて1枚の絵を描く。
import { hexRgb, rng, strHash, TAU } from '../core/util.js';

const PAL = [
  ['#10133a', '#2b3fd4', '#ff5470', '#ffd166', '#f7f3ea'], ['#0b2b2f', '#0f8b8d', '#ec9a29', '#f4e7c5', '#a8201a'], ['#24103a', '#7b2cbf', '#ff6d9e', '#ffc2a1', '#3df2e0'], ['#071f3c', '#0077b6', '#48cae4', '#fff3b0', '#ff7b54'], ['#1d1a12', '#c1440e', '#f2a541', '#f7e3af', '#2f6f5e'], ['#0c1445', '#5c4bd6', '#e85dad', '#ffb86b', '#fdfbd4'],
  ['#06281c', '#0f9d58', '#c6f36b', '#fff9d6', '#ff5e5b'], ['#2a0a1f', '#c9184a', '#ff758f', '#ffe5d9', '#3a86ff'], ['#111827', '#1f6feb', '#7ee0ff', '#ffe45e', '#ff6392'], ['#1c1433', '#3f2b96', '#a8c0ff', '#f9f871', '#ff9671'], ['#0e2433', '#1b6b93', '#4fc0d0', '#a2ff86', '#fef9d9'], ['#33110f', '#e4572e', '#ffc914', '#17bebb', '#fdf6e3'],
];
const DRAW = {
  // 太陽と水面
  sun(c, S, P, r) { const g = c.createLinearGradient(0, 0, 0, S); g.addColorStop(0, P[0]); g.addColorStop(0.55, P[1]); g.addColorStop(1, P[2]); c.fillStyle = g; c.fillRect(0, 0, S, S); const x = S * (0.35 + r() * 0.3), y = S * 0.5, R = S * (0.24 + r() * 0.08); c.fillStyle = P[3]; c.beginPath(); c.arc(x, y, R, 0, TAU); c.fill(); c.save(); c.beginPath(); c.rect(0, y + R * 0.12, S, S); c.clip(); c.fillStyle = P[1]; c.fillRect(0, y + R * 0.12, S, S); for (let i = 0; i < 16; i++) { const t = i / 16, h = S * (0.006 + t * 0.02), w = R * (2.1 - t * 1.1) * (0.6 + r() * 0.7); c.fillStyle = i % 4 === 3 ? P[4] : P[3]; c.globalAlpha = 0.95 - t * 0.35; c.fillRect(x - w / 2 + (r() - 0.5) * S * 0.08, y + R * 0.16 + t * S * 0.42, w, h); } c.restore(); c.globalAlpha = 1; },
  // 立方体の積み木
  cubes(c, S, P, r) { c.fillStyle = P[0]; c.fillRect(0, 0, S, S); const n = 5 + Math.floor(r() * 3), a = S / n, h = a * 0.5; for (let y = -1; y < n * 2.4; y++) for (let x = -1; x < n + 1; x++) { const px = x * a + (y % 2 ? a / 2 : 0) + a / 2, py = y * h * 1.0 - (r() < 0.45 ? h * r() * 1.6 : 0), k = r() < 0.16 ? 3 : r() < 0.3 ? 2 : 1, q = [[P[k], 1], [P[k], 0.62], [P[k], 0.36]]; const face = (pts, s) => { c.fillStyle = shade(q[s][0], q[s][1]); c.beginPath(); pts.forEach((v, i) => (i ? c.lineTo(px + v[0] * a, py + v[1] * a) : c.moveTo(px + v[0] * a, py + v[1] * a))); c.closePath(); c.fill(); }; face([[0, -0.25], [0.5, 0], [0, 0.25], [-0.5, 0]], 0); face([[-0.5, 0], [0, 0.25], [0, 0.85], [-0.5, 0.6]], 1); face([[0.5, 0], [0, 0.25], [0, 0.85], [0.5, 0.6]], 2); } },
  // 流れる線
  flow(c, S, P, r) { const g = c.createRadialGradient(S * 0.3, S * 0.25, 0, S * 0.5, S * 0.5, S * 0.9); g.addColorStop(0, P[1]); g.addColorStop(1, P[0]); c.fillStyle = g; c.fillRect(0, 0, S, S); const a = r() * 6, b = 1.4 + r() * 2; c.lineCap = 'round'; for (let i = 0; i < 150; i++) { let x = r() * S * 1.2 - S * 0.1, y = r() * S * 1.2 - S * 0.1; c.strokeStyle = P[2 + Math.floor(r() * 3)]; c.lineWidth = S * (0.003 + r() * r() * 0.022); c.globalAlpha = 0.35 + r() * 0.6; c.beginPath(); c.moveTo(x, y); for (let k = 0; k < 26; k++) { const t = Math.sin((x / S) * b * 2 + a) * 1.5 + Math.cos((y / S) * b * 2.4 - a) * 1.5; x += Math.cos(t) * S * 0.018; y += Math.sin(t) * S * 0.018; c.lineTo(x, y); } c.stroke(); } c.globalAlpha = 1; },
  // 重なる山と月
  ridge(c, S, P, r) { const g = c.createLinearGradient(0, 0, 0, S); g.addColorStop(0, P[0]); g.addColorStop(1, P[2]); c.fillStyle = g; c.fillRect(0, 0, S, S); for (let i = 0; i < 60; i++) { c.fillStyle = P[4]; c.globalAlpha = r(); const q = S * (0.001 + r() * 0.003); c.fillRect(r() * S, r() * S * 0.6, q, q); } c.globalAlpha = 1; c.fillStyle = P[4]; c.beginPath(); c.arc(S * (0.25 + r() * 0.5), S * 0.27, S * 0.13, 0, TAU); c.fill(); for (let k = 0; k < 5; k++) { const y0 = S * (0.42 + k * 0.12), p1 = r() * 9, f = 1.2 + r() * 1.6; c.fillStyle = mix(P[2], P[0], 0.25 + k * 0.18); if (k === 1) c.fillStyle = mix(P[3], P[1], 0.35); c.beginPath(); c.moveTo(0, S); for (let x = 0; x <= 60; x++) { const u = x / 60; c.lineTo(u * S, y0 - S * (0.10 * Math.abs(Math.sin(u * f * 3 + p1)) + 0.045 * Math.sin(u * 13 + p1 * 2) * (0.4 + 0.6 * Math.sin(u * 5)))); } c.lineTo(S, S); c.fill(); } },
  // 円と縞
  disc(c, S, P, r) { c.fillStyle = P[1]; c.fillRect(0, 0, S, S); c.save(); c.translate(S / 2, S / 2); c.rotate(-0.5 + r()); c.fillStyle = P[0]; for (let i = -9; i < 10; i++) c.fillRect(-S, i * S * 0.09, S * 2, S * 0.045); c.restore(); const x = S * 0.5, y = S * 0.5; [[0.40, P[3]], [0.33, P[2]], [0.25, P[0]], [0.16, P[4]], [0.055, P[2]]].forEach(([q, k], i) => { c.fillStyle = k; c.beginPath(); c.arc(x + (i % 2 ? 1 : -1) * S * 0.012 * i, y, S * q, 0, TAU); c.fill(); }); c.save(); c.beginPath(); c.arc(x, y, S * 0.33, 0, TAU); c.clip(); c.globalAlpha = 0.9; c.fillStyle = P[1]; c.beginPath(); const a = r() * TAU; c.moveTo(x, y); c.arc(x, y, S * 0.34, a, a + 0.9); c.fill(); c.restore(); c.globalAlpha = 1; },
  // ガラス玉
  orbs(c, S, P, r) { const g = c.createLinearGradient(0, S, S, 0); g.addColorStop(0, P[0]); g.addColorStop(1, mix(P[0], P[1], 0.7)); c.fillStyle = g; c.fillRect(0, 0, S, S); c.globalCompositeOperation = 'screen'; for (let i = 0; i < 13; i++) { const x = r() * S, y = r() * S, R = S * (0.08 + r() * r() * 0.36), k = P[1 + Math.floor(r() * 3)], q = c.createRadialGradient(x - R * 0.3, y - R * 0.35, R * 0.05, x, y, R); q.addColorStop(0, mix(k, '#ffffff', 0.35)); q.addColorStop(0.55, k); q.addColorStop(0.97, mix(k, P[0], 0.7)); q.addColorStop(1, '#000000'); c.fillStyle = q; c.globalAlpha = 0.85; c.beginPath(); c.arc(x, y, R, 0, TAU); c.fill(); } c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1; },
  // 曲線のタイル
  tile(c, S, P, r) { c.fillStyle = P[0]; c.fillRect(0, 0, S, S); const n = 5 + Math.floor(r() * 2), a = S / n; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const k = r(); c.save(); c.translate(x * a + a / 2, y * a + a / 2); c.rotate(Math.floor(r() * 4) * (Math.PI / 2)); c.fillStyle = P[1 + Math.floor(k * 4)]; if (k > 0.16) { c.beginPath(); c.moveTo(-a / 2, -a / 2); c.arc(-a / 2, -a / 2, a, 0, Math.PI / 2); c.fill(); c.fillStyle = P[(1 + Math.floor(k * 4)) % 4]; c.beginPath(); c.moveTo(-a / 2, -a / 2); c.arc(-a / 2, -a / 2, a * 0.5, 0, Math.PI / 2); c.fill(); } else { c.beginPath(); c.arc(0, 0, a * 0.42, 0, TAU); c.fill(); } c.restore(); } },
  // 光の筋
  beam(c, S, P, r) { c.fillStyle = P[0]; c.fillRect(0, 0, S, S); const x = S * (0.3 + r() * 0.4), y = S * (0.86 + r() * 0.2); c.globalCompositeOperation = 'screen'; for (let i = 0; i < 26; i++) { const a = -Math.PI / 2 + (r() - 0.5) * 2.7, w = 0.012 + r() * 0.07, L = S * 1.7, g = c.createRadialGradient(x, y, 0, x, y, S * 1.15), k = P[1 + Math.floor(r() * 3)]; g.addColorStop(0, k); g.addColorStop(1, '#000000'); c.fillStyle = g; c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(a - w) * L, y + Math.sin(a - w) * L); c.lineTo(x + Math.cos(a + w) * L, y + Math.sin(a + w) * L); c.fill(); } c.globalCompositeOperation = 'source-over'; c.fillStyle = P[4]; c.beginPath(); c.arc(x, y, S * 0.17, 0, TAU); c.fill(); },
};
const KEYS = Object.keys(DRAW), hx = (v) => Math.max(0, Math.min(255, Math.round(v * 255))).toString(16).padStart(2, '0');
const mix = (a, b, t) => { const p = hexRgb(a), q = hexRgb(b); return '#' + p.map((v, i) => hx(v + (q[i] - v) * t)).join(''); }, shade = (a, k) => mix('#000000', a, k);
export function drawJacket(cv, seed, size) {
  cv.width = cv.height = size; const c = cv.getContext('2d'), r = rng(seed * 7919 + 13), S = size; for (let i = 0; i < 3; i++) r();
  const P = PAL[(seed * 5 + 1) % PAL.length], k = KEYS[seed % KEYS.length]; DRAW[k](c, S, P, r);
  if (S >= 200) { const n = 96, g = document.createElement('canvas'); g.width = g.height = n; const x = g.getContext('2d'), d = x.createImageData(n, n); for (let i = 0; i < d.data.length; i += 4) { const v = r() * 255; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 16; } x.putImageData(d, 0, 0); c.fillStyle = c.createPattern(g, 'repeat'); c.fillRect(0, 0, S, S); } // 紙のざらつき
  return cv;
}
const cache = new Map();
/** 使い回し用の画像 URL。 */
export function jacketUrl(song, size = 256) {
  if (song.jacket?.img) return song.jacket.img;
  const k = (song.jacket?.seed || 1) + '|' + size; if (!cache.has(k)) { const cv = document.createElement('canvas'); drawJacket(cv, song.jacket?.seed || strHash(song.id) % 900 || 1, size); cache.set(k, cv.toDataURL(size > 200 ? 'image/jpeg' : 'image/png', 0.9)); if (cache.size > 200) cache.delete(cache.keys().next().value); }
  return cache.get(k);
}
const pals = new Map();
/** ジャケットの主な色を3つ。暗い画面で見えるよう、明るめにそろえる。すぐ分からないときは then に渡す。 */
export function jacketColors(song, then) {
  const key = song.jacket?.img ? song.jacket.img.length + song.jacket.img.slice(-40) : 's' + (song.jacket?.seed || 1); if (pals.has(key)) return pals.get(key);
  const im = new Image(); im.onload = () => {
    const n = 32, cv = document.createElement('canvas'); cv.width = cv.height = n; const c = cv.getContext('2d', { willReadFrequently: true }); c.drawImage(im, 0, 0, n, n); const d = c.getImageData(0, 0, n, n).data, B = new Array(24).fill(0).map(() => [0, 0, 0, 0]);
    for (let i = 0; i < d.length; i += 4) { const [r, g, b] = [d[i], d[i + 1], d[i + 2]].map((v) => v / 255), mx = Math.max(r, g, b), mn = Math.min(r, g, b), s = mx ? (mx - mn) / mx : 0; if (s < 0.25 || mx < 0.2) continue; const e = mx - mn, h = mx === r ? ((g - b) / e + 6) % 6 : mx === g ? (b - r) / e + 2 : (r - g) / e + 4, w = s * mx, k = B[Math.floor(h * 4) % 24]; k[0] += r * w; k[1] += g * w; k[2] += b * w; k[3] += w; }
    const L = B.map((b, i) => [b, i]).filter((x) => x[0][3] > 0).sort((a, b) => b[0][3] - a[0][3]), out = []; for (const [b, i] of L) { if (out.some((o) => Math.min(Math.abs(o[1] - i), 24 - Math.abs(o[1] - i)) < 3)) continue; let q = [0, 1, 2].map((k) => b[k] / b[3]); const m = Math.max(...q); q = q.map((v) => v / m); const lum = 0.3 * q[0] + 0.59 * q[1] + 0.11 * q[2]; if (lum < 0.55) q = q.map((v) => v + (1 - v) * ((0.55 - lum) / (1 - lum))); out.push(['#' + q.map(hx).join(''), i]); if (out.length === 3) break; }
    const r = out.map((o) => o[0]); while (r.length < 3) r.push(['#7fc8ff', '#ff8fb3', '#ffe08a'][r.length]); pals.set(key, r); then?.(r);
  }; im.src = jacketUrl(song, 256); return null;
}
