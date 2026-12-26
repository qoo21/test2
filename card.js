// ABYSS の、結果を1枚の画像にしたもの(1200×630)。
import { comma, hexRgb, signed } from '../core/util.js';
import { drawLife, drawSea } from '../gfx/jelly.js';

const F = (s, w = 700) => `${w} ${s}px "Comfortaa","M PLUS 2","Hiragino Sans","Yu Gothic UI",sans-serif`;
const mix = (h, k) => { const c = hexRgb(h); return `rgb(${c.map((v) => Math.round((v + (1 - v) * k) * 255)).join(',')})`; }, dark = (h, k) => { const c = hexRgb(h), b = [0.008, 0.078, 0.165]; return `rgb(${c.map((v, i) => Math.round((v * (1 - k) + b[i] * k) * 255)).join(',')})`; };
const TINT = { ap: '#ffcf6b', fc: '#ff7fc4', cl: '#4fd8ff', ng: '#8fb0dc' };
/** 真珠。 */
function pearl(c, x, y, r, col) { const g = c.createRadialGradient(x - r * 0.32, y - r * 0.48, 0, x - r * 0.1, y - r * 0.12, r * 1.2); g.addColorStop(0, '#fff'); g.addColorStop(0.28, mix(col, 0.68)); g.addColorStop(0.68, col); g.addColorStop(1, dark(col, 0.42)); c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); }
/** 幅に入るまで小さくして書く。 */
function fit(c, s, x, y, max, size, min = 20, w = 700) { let z = size; c.font = F(z, w); while (z > min && c.measureText(s).width > max) { z -= 2; c.font = F(z, w); } let t = s; if (c.measureText(t).width > max) { while (t.length > 1 && c.measureText(t + '…').width > max) t = t.slice(0, -1); t += '…'; } c.fillText(t, x, y); return z; }

export async function abyssCard(c, W, H, { song, chart, spec, r, img, player, level, rating, auto }) {
  await Promise.all([document.fonts?.load(F(40), 'otograph0123'), document.fonts?.load(F(40, 300), 'otograph'), document.fonts?.load('700 40px "M PLUS 2"', song.title + song.artist + player)].map((p) => p?.catch?.(() => {})));
  const lamp = r.allTop ? 'ap' : r.fullCombo ? 'fc' : r.cleared ? 'cl' : 'ng', tint = TINT[lamp], word = { ap: 'PERFECT PLAY', fc: 'FULL COMBO', cl: 'CLEAR', ng: 'FAILED' }[lamp], glow = (col, b) => { c.shadowColor = col; c.shadowBlur = b; }, off = () => { c.shadowColor = 'transparent'; c.shadowBlur = 0; };
  drawSea(c, W, H); drawLife(c, W, H, 41, [{ x: 432, y: 118, r: 34, tilt: -0.2, pal: 'mint', len: 2.6, far: 0.55, ph: 4 }, { x: 78, y: 470, r: 40, tilt: -0.2, pal: 'violet', len: 2.6, far: 0.5, ph: 2 }, { x: 1090, y: 172, r: 112, tilt: 0.3, pal: 'pink', len: 2.9, far: 0, ph: 0 }]);
  let g = c.createLinearGradient(0, 0, W, 0); g.addColorStop(0, 'rgba(1,11,26,.55)'); g.addColorStop(0.5, 'rgba(1,11,26,.42)'); g.addColorStop(1, 'rgba(1,11,26,.18)'); c.fillStyle = g; c.fillRect(0, 0, W, H);
  // ジャケット・曲名・難易度
  const X = 232, Y = 212, R = 160; glow('#ff9fd4', 60); c.fillStyle = '#fff'; c.beginPath(); c.arc(X, Y, R + 6, 0, 7); c.fill(); off(); c.save(); c.beginPath(); c.arc(X, Y, R, 0, 7); c.clip(); if (img?.width) c.drawImage(img, X - R, Y - R, R * 2, R * 2); c.restore();
  c.strokeStyle = '#ffc9e6'; c.lineWidth = 3.4; c.lineCap = 'round'; c.beginPath(); for (let i = 0; i < 96; i++) { const a = (i / 96) * Math.PI * 2, q = R + 18, z = q + 5 + 13 * Math.abs(Math.sin(i * 0.61) * Math.sin(i * 0.17 + 1)); c.moveTo(X + Math.cos(a) * q, Y + Math.sin(a) * q); c.lineTo(X + Math.cos(a) * z, Y + Math.sin(a) * z); } c.stroke();
  c.textBaseline = 'alphabetic'; c.textAlign = 'center'; c.fillStyle = '#fff'; glow('rgba(1,11,26,.9)', 14); fit(c, song.title, X, 452, 400, 42, 24); c.fillStyle = '#cfeefa'; fit(c, song.artist || '', X, 486, 380, 23, 16, 500); off();
  const lv = String(chart.level), nm = chart.name; c.font = F(28); const nw = c.measureText(nm).width, x0 = X - (nw + 66) / 2; pearl(c, x0 + 26, 542, 26, chart.color); c.fillStyle = 0.3 * hexRgb(chart.color)[0] + 0.59 * hexRgb(chart.color)[1] + 0.11 * hexRgb(chart.color)[2] < 0.2 ? '#fff' : '#04203a'; c.font = F(lv.length > 2 ? 19 : 25); c.fillText(lv, x0 + 26, 551); c.textAlign = 'left'; c.fillStyle = '#fff'; c.font = F(28); c.fillText(nm, x0 + 66, 552);
  // ランク・点数
  const LX = 486; c.font = F(190); glow(tint, 34); g = c.createLinearGradient(0, 70, 0, 230); g.addColorStop(0.3, '#fff'); g.addColorStop(1, mix(tint, 0.4)); c.fillStyle = g; c.fillText(r.rank, LX - 8, 224); const rw = c.measureText(r.rank).width; off(); c.fillStyle = mix(tint, 0.45); glow(tint, 18); c.font = F(32); c.fillText(auto || word, LX + rw + 22, 222); off();
  c.fillStyle = '#fff'; glow('#8ff0ff', 26); c.font = F(104); c.fillText(comma(r.score), LX - 5, 352); off();
  // 判定
  const T = spec.judge.tiers, n = T.length, cols = Math.min(n, 5), cw = Math.min(150, 690 / cols); T.forEach((t, i) => { const x = LX + (i % cols) * cw, y = 408 + Math.floor(i / cols) * 74; pearl(c, x + 8, y - 6, 8, t.color); c.fillStyle = mix(t.color, 0.62); c.font = F(18); fit(c, t.name, x + 23, y, cw - 30, 18, 11); c.fillStyle = '#fff'; c.font = F(32); c.fillText(comma(r.counts[i]), x, y + 37); });
  const by = n > 5 ? 560 : 528; c.fillStyle = '#bfeaf5'; c.font = F(20, 500); const kv = [['MAX COMBO', comma(r.maxCombo)], ['ACCURACY', (r.rate * 100).toFixed(2) + '%'], ['TIMING', signed(r.mean, 1) + 'ms']]; let x = LX; for (const [k, v] of kv) { c.fillStyle = '#bfeaf5'; c.font = F(18, 500); c.fillText(k, x, by); const w = c.measureText(k).width; c.fillStyle = '#fff'; c.font = F(24); c.fillText(v, x + w + 10, by); x += w + 34 + c.measureText(v).width; }
  // 名前と題
  if (player) { c.fillStyle = '#fff'; fit(c, player, LX, 594, 220, 24, 16); const w = c.measureText(player).width; c.fillStyle = '#bfeaf5'; c.font = F(19, 500); c.fillText(`Lv.${level}　Rating ${rating.toFixed(2)}`, LX + Math.min(220, w) + 20, 594); }
  c.textAlign = 'right'; c.fillStyle = '#fff'; glow('#8ff0ff', 20); c.font = F(48, 300); c.letterSpacing = '-2px'; c.fillText('otograph', 1166, 596); c.letterSpacing = '0px'; off(); c.textAlign = 'left';
}
