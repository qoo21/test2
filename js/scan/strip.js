// 列に分かれた譜面を、時間の向きにつないだ1本の帯(下が始まり)にする。
// 横は1レーン = K 画素、左右に M レーンの余白。縦も同じ倍率にそろえる。
export const K = 12, MG = 0.75;

export function makeStrip(im, C, R, tm) {
  const { w, px, n } = im, f = K / C.L, W = Math.round((C.lanes + MG * 2) * K), N = Math.round(tm.len * C.cols * f), d = new Uint8Array(W * N * 3);
  // 横方向の拡大縮小の重みは、どの行でも同じなので先に作る
  const map = []; for (let c = 0; c < C.cols; c++) { const X = C.x0 + c * C.P, a = new Int32Array(W), b = new Int32Array(W); for (let i = 0; i < W; i++) { const x0 = X + ((i / K) - MG) * C.L, x1 = X + ((i + 1) / K - MG) * C.L; a[i] = Math.round(x0 * 256); b[i] = Math.round(x1 * 256); } map.push([a, b]); }
  const row = new Float32Array(W * 3), sc = 1 / f;
  for (let i = 0; i < N; i++) {
    const r0 = i * sc, r1 = (i + 1) * sc, c = Math.min(C.cols - 1, Math.floor(((r0 + r1) / 2) / tm.len)), ya = R.y1 - (r1 - c * tm.len), yb = R.y1 - (r0 - c * tm.len); row.fill(0); let sw = 0; const lo = Math.max(Math.ceil(R.y0), Math.floor(ya)), hi = Math.min(Math.floor(R.y1) - 1, Math.ceil(yb) - 1);
    if (hi < lo) { const y = Math.max(0, Math.min(im.h - 1, Math.min(Math.floor(R.y1) - 1, Math.max(Math.ceil(R.y0), lo)))); addRow(row, px, y, w, n, map[c], W, 1); sw = 1; } else for (let y = lo; y <= hi; y++) { const g = Math.min(y + 1, yb) - Math.max(y, ya); if (g > 1e-3) { addRow(row, px, y, w, n, map[c], W, g); sw += g; } }
    if (sw <= 0) { addRow(row, px, Math.max(0, Math.min(im.h - 1, Math.round(ya))), w, n, map[c], W, 1); sw = 1; } const o = i * W * 3; for (let k = 0; k < W * 3; k++) d[o + k] = row[k] / sw + 0.5;
  }
  return { W, N, d, K, x: (lane) => (lane + MG) * K, lane: (x) => x / K - MG, f, rowOf: (r) => r * f, rOf: (i) => i / f };
}
function addRow(row, px, y, w, n, [a, b], W, g) {
  const base = y * w; for (let i = 0; i < W; i++) { const x0 = a[i], x1 = b[i]; let i0 = x0 >> 8, i1 = (x1 - 1) >> 8, r = 0, q = 0, s = 0, t = 0; for (let x = i0; x <= i1; x++) { if (x < 0 || x >= w) continue; const e = Math.min(x1, (x + 1) << 8) - Math.max(x0, x << 8), j = (base + x) * n; r += px[j] * e; q += px[j + 1] * e; s += px[j + 2] * e; t += e; } if (t) { const v = g / t; row[i * 3] += r * v; row[i * 3 + 1] += q * v; row[i * 3 + 2] += s * v; } }
}
