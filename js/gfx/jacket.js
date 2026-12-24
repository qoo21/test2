// 自動ジャケット。曲ごとの番号(seed)から、3色の重ね刷りの絵柄を作る。
import { rng, strHash, TAU } from '../core/util.js';

const INK = ['#00b4f0', '#ff2e93', '#ffe500'], cache = new Map();
export function drawJacket(cv, seed, size, title = '') {
  cv.width = cv.height = size; const c = cv.getContext('2d'), r = rng(seed * 7919 + strHash(title) % 1000 + 13), S = size;
  c.fillStyle = '#fff'; c.fillRect(0, 0, S, S); c.globalCompositeOperation = 'multiply';
  const order = [0, 1, 2].sort(() => r() - 0.5), kinds = ['disc', 'bars', 'tri', 'arc', 'box', 'wave', 'steps'];
  order.forEach((k, i) => {
    const kind = kinds[Math.floor(r() * kinds.length)], x = S * (0.2 + r() * 0.6), y = S * (0.2 + r() * 0.6), R = S * (0.28 + r() * 0.26 - i * 0.04), a = Math.floor(r() * 8) * (Math.PI / 4);
    c.save(); c.fillStyle = INK[k]; c.translate(x, y); c.rotate(a); c.beginPath();
    if (kind === 'disc') c.arc(0, 0, R, 0, TAU); else if (kind === 'box') c.rect(-R * 0.86, -R * 0.86, R * 1.72, R * 1.72); else if (kind === 'tri') { c.moveTo(0, -R * 1.15); c.lineTo(R * 1.05, R * 0.72); c.lineTo(-R * 1.05, R * 0.72); c.closePath(); } else if (kind === 'arc') { c.arc(0, 0, R * 1.15, 0, Math.PI); c.arc(0, 0, R * 0.55, Math.PI, 0, true); c.closePath(); } else if (kind === 'bars') { const n = 4 + Math.floor(r() * 4), w = (R * 2.4) / n; for (let q = 0; q < n; q++) { const h = R * (0.5 + r() * 1.6); c.rect(-R * 1.2 + q * w, -h / 2, w * 0.62, h); } } else if (kind === 'steps') { const n = 5, w = (R * 2.2) / n; for (let q = 0; q < n; q++) c.rect(-R * 1.1 + q * w, R - ((q + 1) * R * 2) / n, w, ((q + 1) * R * 2) / n); } else { c.moveTo(-S, 0); for (let q = -40; q <= 40; q++) c.lineTo((q / 40) * S, Math.sin(q * 0.22 + r() * 0.02) * R * 0.4); c.lineTo(S, R * 0.7); for (let q = 40; q >= -40; q--) c.lineTo((q / 40) * S, Math.sin(q * 0.22 + 0.4) * R * 0.4 + R * 0.62); c.closePath(); }
    if (r() < 0.45) { // 網点で塗る
      c.clip(); const g = S / 26, an = [0.26, 1.3, 0.78][k]; c.rotate(an - a); for (let u = -34; u <= 34; u++) for (let v = -34; v <= 34; v++) { const px = u * g, py = v * g, q = Math.min(1, Math.max(0.08, 0.55 + py / (R * 2.2))); c.beginPath(); c.arc(px, py, g * 0.72 * Math.sqrt(q), 0, TAU); c.fill(); }
    } else c.fill();
    c.restore();
  });
  c.globalCompositeOperation = 'source-over'; return cv;
}
/** 使い回し用の画像 URL。 */
export function jacketUrl(song, size = 256) {
  if (song.jacket?.img) return song.jacket.img;
  const k = (song.jacket?.seed || 1) + '|' + size; if (!cache.has(k)) { const cv = document.createElement('canvas'); drawJacket(cv, song.jacket?.seed || 1, size); cache.set(k, cv.toDataURL('image/png')); if (cache.size > 200) cache.delete(cache.keys().next().value); }
  return cache.get(k);
}
