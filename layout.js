// 譜面画像の並び(列・レーン・小節・拍)を見つけて、1本の長い帯に直す。
// 画像は「列ごとに下から上へ進み、次の列は右」という並びを前提にする。

export const TPB = 1920;
const med = (a) => { const b = Float64Array.from(a).sort(); return b.length ? b[b.length >> 1] : 0; };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
/** 山の頂上を、となりの値から小数で求める。 */
const peak = (a, i) => { const p = a[i - 1] ?? a[i], q = a[i + 1] ?? a[i], d = p - 2 * a[i] + q; return Math.abs(d) < 1e-9 ? i : i + clamp((p - q) / (2 * d), -0.6, 0.6); };

/** 1画素ずつの明るさ。 */
/** たて横を2倍にする(となりの画素となめらかに混ぜる)。 */
export function twice(im) {
  const { w, h, px, n } = im, W = w * 2, H = h * 2, o = new Uint8Array(W * H * 3), xa = new Int32Array(W), xb = new Int32Array(W); for (let x = 0; x < W; x++) { const u = (x - 0.5) / 2, i = Math.floor(u); xa[x] = Math.max(0, i) * n; xb[x] = Math.min(w - 1, i + 1) * n; }
  for (let y = 0; y < H; y++) { const u = (y - 0.5) / 2, i = Math.floor(u), f = u - i > 0.5 ? 3 : 1, a = Math.max(0, i) * w * n, b = Math.min(h - 1, i + 1) * w * n; for (let x = 0, k = y * W * 3; x < W; x++, k += 3) { const g = x & 1 ? 1 : 3, p = xa[x], q = xb[x]; for (let c = 0; c < 3; c++) o[k + c] = ((px[a + p + c] * (4 - g) + px[a + q + c] * g) * (4 - f) + (px[b + p + c] * (4 - g) + px[b + q + c] * g) * f + 8) >> 4; } }
  return { w: W, h: H, n: 3, px: o };
}
export function luma(im) { const { w, h, px, n } = im, o = new Uint8Array(w * h); for (let i = 0, j = 0; i < o.length; i++, j += n) o[i] = (px[j] + px[j + 1] + px[j + 2]) / 3; return o; }

/** 縦線(レーンの区切り)から、列の間隔・レーンの幅・左端を割り出す。 */
export function findColumns(im, G, lanes = 12) {
  const { w, h } = im, st = Math.max(1, Math.floor(h / 420)), rows = Math.floor(h / st), prof = new Float32Array(w), hist = new Uint16Array(256);
  for (let x = 0; x < w; x++) { hist.fill(0); for (let y = 0, i = x; y < rows; y++, i += w * st) hist[G[i]]++; let k = 0, c = 0; const t = rows * 0.3; while (k < 255 && (c += hist[k]) < t) k++; prof[x] = k; }
  // 細い縦線だけを残す
  const ridge = (d) => { const r = new Float32Array(w); for (let x = d + 1; x < w - d - 1; x++) r[x] = Math.max(0, prof[x] - Math.max(Math.min(prof[x - d], prof[x - d - 1]), Math.min(prof[x + d], prof[x + d + 1]))); return r; };
  let best = null;
  for (const d of [2, 3, 5]) {
    const r = ridge(d), maxLag = Math.min(1600, Math.floor(w / 2)); let e = 0; for (const v of r) e += v * v; if (!e) continue;
    const ac = new Float32Array(maxLag + 1); for (let L = 40; L <= maxLag; L++) { let s = 0; for (let x = 0; x + L < w; x++) s += r[x] * Math.max(r[x + L], (r[x + L - 1] + (r[x + L + 1] || 0)) * 0.35); ac[L] = s / e / (1 - L / w); }
    let mx = 0; for (let L = 40; L <= maxLag; L++) mx = Math.max(mx, ac[L]); let P = 0; for (let L = 41; L < maxLag; L++) if (ac[L] > mx * 0.82 && ac[L] >= ac[L - 1] && ac[L] > ac[L + 1]) { P = L; break; }
    if (P && (!best || mx > best.mx * 1.1)) best = { d, r, P: peak(ac, P), mx };
  }
  if (!best) throw new Error('レーンの縦線が見つかりませんでした。');
  const { r } = best; let { P } = best;
  // 列の間隔をまとめて細かく合わせる
  const fold = (P) => { const N = Math.round(P * 4), f = new Float32Array(N), c = new Float32Array(N); for (let x = 0; x < w; x++) { const k = Math.floor(((x % P) / P) * N) % N; f[k] += r[x]; c[k]++; } let s = 0; for (let i = 0; i < N; i++) { f[i] /= c[i] || 1; s += f[i] * f[i]; } return { f, s, N }; };
  { let b = 0, bp = P; const nc = w / P; for (let q = P - 1; q <= P + 1; q += 0.25 / nc) { const s = fold(q).s; if (s > b) { b = s; bp = q; } } P = bp; }
  // レーンの幅と左端: lanes+1 本の線がいちばん乗る所
  const F = fold(P), at = (u) => { const k = (((u / P) % 1) + 1) % 1 * F.N, i = Math.floor(k); return Math.max(F.f[i % F.N], F.f[(i + 1) % F.N]); }; let q = null;
  for (let L = P / (lanes * 1.6); L <= P / (lanes * 1.005); L += 0.02) for (let x0 = 0; x0 < P; x0 += 0.25) { let s = 0, lo = 1e9, m = 0; for (let k = 0; k <= lanes; k++) { const v = Math.min(40, at(x0 + k * L)); s += v; lo = Math.min(lo, v); if (k < lanes) m += Math.min(40, at(x0 + (k + 0.5) * L)); } const v = s / (lanes + 1) - m / lanes + (Math.min(40, at(x0)) + Math.min(40, at(x0 + lanes * L))) * 0.12 + lo * 0.3; if (!q || v > q.v) q = { v, x0, L }; }
  let a = q.x0, L = q.L; for (let it = 0; it < 6; it++) { // 最小二乗で仕上げ
    const S = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], T = [0, 0, 0]; let n = 0; for (let x = 1; x < w - 1; x++) if (r[x] > 1.5 && r[x] >= r[x - 1] && r[x] > r[x + 1]) { const c = Math.floor((x - a + L * 0.5) / P), k = Math.round((x - a - c * P) / L); if (k < 0 || k > lanes || c < 0) continue; const X = peak(r, x); if (Math.abs(X - (a + c * P + k * L)) > Math.max(1.3, L * 0.13)) continue; const v = [1, c, k]; for (let i = 0; i < 3; i++) { T[i] += v[i] * X; for (let j = 0; j < 3; j++) S[i][j] += v[i] * v[j]; } n++; }
    const s = solve3(S, T); if (!s) break; [a, P, L] = s; }
  while (a - P > -L * 0.5) a -= P; while (a < -L) a += P; const cols = Math.floor((w - a - L * lanes * 0.98) / P) + 1;
  if (!(L > 3) || cols < 1) throw new Error('列の並びを読み取れませんでした。'); return { x0: a, P, L, cols, lanes, score: q.v };
}
function solve3(A, b) { const m = A.map((r, i) => [...r, b[i]]); for (let i = 0; i < 3; i++) { let p = i; for (let j = i + 1; j < 3; j++) if (Math.abs(m[j][i]) > Math.abs(m[p][i])) p = j; if (Math.abs(m[p][i]) < 1e-9) return null; [m[i], m[p]] = [m[p], m[i]]; for (let j = 0; j < 3; j++) if (j !== i) { const f = m[j][i] / m[i][i]; for (let k = i; k < 4; k++) m[j][k] -= f * m[i][k]; } } return m.map((r, i) => r[3] / r[i]); }

/** レーンの線がある行の範囲(上下の枠をのぞいた中身)。 */
export function findRows(im, G, C) {
  const { w, h } = im, f = (y) => { let s = 0, n = 0; for (let c = 0; c < C.cols; c++) for (let k = 0; k <= C.lanes; k += 2) { const x = Math.round(C.x0 + c * C.P + k * C.L), m = Math.round(C.x0 + c * C.P + (k + (k < C.lanes ? 0.5 : -0.5)) * C.L); if (x < 1 || x >= w - 1 || m >= w) continue; s += Math.max(G[y * w + x], G[y * w + x - 1], G[y * w + x + 1]) - G[y * w + m]; n++; } return s / Math.max(1, n); };
  const mid = med(Array.from({ length: 60 }, (_, i) => f(Math.floor(h * (0.1 + 0.8 * (i / 60)))))), t = mid * 0.6; let a = 0, b = h - 1; while (a < h * 0.2 && f(a) < t) a++; while (b > h * 0.8 && f(b) < t) b--;
  const fr = (y, z) => clamp((t - f(z)) / (f(y) - f(z) || 1), 0, 1); return { y0: a ? a - 1 + fr(a, a - 1) : 0, y1: b < h - 1 ? b + 2 - fr(b, b + 1) : h }; // y1 は「次の行の頭」
}

/** 小節線(レーンの左へはみ出す線)と、横に走る目盛り線を集める。 */
export function findLines(im, G, C, R) {
  const { w, h } = im, bars = [], lines = [], d = Math.max(2, Math.round(C.L / 5)), oc = im.cw || null;
  const len = R.y1 - R.y0;
  for (let c = 0; c < C.cols; c++) {
    const X = C.x0 + c * C.P, base = c * len, v = new Float32Array(h), i0 = Math.round(X - C.L * 0.185 - 0.5);
    if (i0 >= 1) for (let y = 0; y < h; y++) v[y] = G[y * w + i0]; // 左へ出た部分
    for (let y = Math.max(d + 1, Math.ceil(R.y0) + 1); y < Math.min(h - d - 1, R.y1 - 1); y++) { const nb = Math.max(v[y - d], v[y + d], v[y - d - 1], v[y + d + 1]); if (v[y] >= v[y - 1] && v[y] > v[y + 1] && v[y] > 2.4 && v[y] > nb * 1.5 + 1) { let s = 0, t = 0; for (let k = -2; k <= 2; k++) { const q = Math.max(0, v[y + k] - nb); s += q; t += q * (y + k); } bars.push({ c, y: t / s + 0.5, r: base + R.y1 - (t / s + 0.5), v: v[y], nb }); } }
    const xs = []; for (let k = 0; k < C.lanes; k++) for (let u = 0.2; u < 0.82; u += Math.max(0.1, 1 / C.L)) xs.push(Math.round(X + (k + u) * C.L)); const D = new Float32Array(h);
    for (let y = Math.max(d + 1, Math.ceil(R.y0) + d); y < Math.min(h - d - 1, R.y1 - d); y++) { let s = 0; for (const x of xs) { const g = (q) => G[q * w + x], e = g(y) - Math.max(g(y - d), g(y - d + 1 - (d > 2 ? 0 : 1)), g(y + d), g(y + d - 1 + (d > 2 ? 0 : 1))); if (e > 0.6) s++; } D[y] = s / xs.length; }
    for (let y = d + 1; y < h - d - 1; y++) if (D[y] > 0.3 && D[y] >= D[y - 1] && D[y] > D[y + 1] && D[y] >= Math.max(D[y - 2], D[y + 2])) { const s = D[y - 1] + D[y] + D[y + 1], yy = (D[y - 1] * (y - 1) + D[y] * y + D[y + 1] * (y + 1)) / s + 0.5; lines.push({ c, y: yy, r: base + R.y1 - yy, v: D[y] }); }
  }
  // 小さい画像や画質の低い画像では線がうすくなるので、その画像の中での濃さを基準にする
  const top = bars.map((b) => b.v).sort((p, q) => q - p).slice(0, C.cols), ref = clamp((top[top.length >> 1] || 0) / 70, 0.3, 1), ok = bars.filter((b) => b.v > 7 * ref && b.v > b.nb * 1.5 + 3 * ref); for (const b of ok) b.weak = !(b.v > 17 * ref && b.v > b.nb * (1 + ref) + 6 * ref); bars.length = 0; bars.push(...ok);
  bars.sort((p, q) => p.r - q.r); lines.sort((p, q) => p.r - q.r); return { bars, lines, len };
}
