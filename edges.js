// 帯(スライド・ガイド)の縁を、行ごと・列ごとに拾っておく。
import { K, MG } from './strip.js';
import { EASE } from './links.js';

/** レーンの縦線を消した帯。縁を探すときだけ使う。 */
export function clean(st, lanes = 12) {
  const { W, N, d } = st, c = new Uint8Array(d); const xs = []; for (let l = 0; l <= lanes; l++) xs.push(Math.round((l + MG) * K)); xs.push(Math.round((lanes + MG) * K) + 3);
  for (let r = 0; r < N; r++) for (const x of xs) { const a = (r * W + x - 2) * 3, b = (r * W + Math.min(W - 1, x + 2)) * 3; for (let q = 1; q <= 3; q++) for (let k = 0; k < 3; k++) c[a + q * 3 + k] = d[a + k] + ((d[b + k] - d[a + k]) * q) / 4 + 0.5; }
  return c;
}

/**
 * 縁の地図。H は横に見たとき、V は縦に見たときの、いちばん近い縁までのずれ(1/8画素、±NONE で「なし」)。
 * 0 は左の縁(右側が明るい)、1 は右の縁。mask の付いた所(ノーツや矢印の上)は調べない。
 */
export const NONE = 127;
export function edgeMap(st, c, mask, th = 22) {
  const { W, N } = st, H = [new Int8Array(W * N).fill(NONE), new Int8Array(W * N).fill(NONE)], V = [new Int8Array(W * N).fill(NONE), new Int8Array(W * N).fill(NONE)], list = new Array(N), g = new Float32Array(Math.max(W, 16)), s = new Float32Array(W);
  const xa = Math.round((MG - 0.45) * K), xb = Math.round((12 + MG) * K) + 3; // 右はしの外枠は入れない
  const put = (M, base, step, pos, lo, hi) => { const p = Math.round(pos); for (let o = -7; o <= 7; o++) { const q = p + o; if (q < lo || q >= hi) continue; const v = Math.round((pos - q) * 8), i = base + q * step; if (Math.abs(v) < Math.abs(M[i])) M[i] = Math.max(-126, Math.min(126, v)); } };
  for (let r = 1; r < N - 1; r++) {
    const o = r * W * 3, L = (list[r] = []); for (let x = xa; x < xb; x++) { let m = 0, u = 0; for (let k = 0; k < 3; k++) { const j = o + x * 3 + k, v = (c[j] + c[j + 3] + c[j + 6] - c[j - 3] - c[j - 6] - c[j - 9]) / 3; m += Math.abs(v); u += v; } g[x] = m; s[x] = u; }
    g[xa - 1] = g[xb] = 0; for (let x = xa; x < xb; x++) { const m = g[x]; if (m < th || m < g[x - 1] || m <= g[x + 1] || mask[r * W + x] === 1) continue; const a = g[x - 1], b = g[x + 1], q = a - 2 * m + b, X = x + (q < -1e-3 ? (0.5 * (a - b)) / q : 0); if ((X > (12 + MG) * K - 2.5 && m < 44) || (X < MG * K + 2.5 && m < 34)) continue; /* 盤面の外枠 */ const amb = Math.abs(s[x]) < 0.3 * m; if (s[x] > 0 || amb) put(H[0], r * W, 1, X, 0, W); if (s[x] <= 0 || amb) put(H[1], r * W, 1, X, 0, W); L.push({ x: X, m, p: amb ? 2 : s[x] > 0 ? 0 : 1 }); }
  }
  // 縦向き: 急な傾きの縁のため。V[0] は「上が明るい」、V[1] は「上が暗い」
  const gv = new Float32Array(N), sv = new Float32Array(N); for (let x = xa; x < xb; x++) { for (let r = 3; r < N - 3; r++) { let m = 0, u = 0; for (let k = 0; k < 3; k++) { const j = (r * W + x) * 3 + k, w = W * 3, v = (c[j] + c[j + w] - c[j - w] - c[j - 2 * w]) / 2; m += Math.abs(v); u += v; } gv[r] = m; sv[r] = u; }
    for (let r = 4; r < N - 4; r++) { const m = gv[r]; if (m < th * 1.3 || m < gv[r - 1] || m <= gv[r + 1] || mask[r * W + x] === 1) continue; const a = gv[r - 1], b = gv[r + 1], q = a - 2 * m + b, R = r + (q < -1e-3 ? (0.5 * (a - b)) / q : 0), amb = Math.abs(sv[r]) < 0.3 * m; if (sv[r] > 0 || amb) put(V[0], x, W, R, 0, N); if (sv[r] <= 0 || amb) put(V[1], x, W, R, 0, N); } }
  return { H, V, list, th };
}

/** 予想した縁が、画像の縁と合っているか。side 0 左 / 1 右。T は行→拍の表。 */
export function trace(st, E, mask, T, r0, t0, a, r1, t1, b, e, side, c0, c1, tol = 1.25, full = false) {
  const { W } = st, f = EASE[e], s0 = r0 + c0, s1 = r1 - c1, D = t1 - t0; if (s1 - s0 < 0.6 || D <= 0) return null; const steep = Math.abs(b - a) * K / (r1 - r0) > 1.1, n = Math.min(26, Math.max(steep ? 5 : 3, Math.round((s1 - s0) / (steep ? 1 : 2)))); let hit = 0, sum = 0, kn = 0, bias = 0; const H = E.H[side], HO = E.H[1 - side], OFF = 0.35;
  // 全体に散らして調べ、はじめの数か所で外れたらすぐやめる
  const jump = n < 8 ? 1 : [7, 5, 3, 11, 13].find((q) => n % q) || 1; for (let z0 = 0; z0 < n; z0++) {
    const i = (z0 * jump) % n, r = s0 + ((s1 - s0) * (i + 0.5)) / n, ri = Math.floor(r), fr = r - ri, tt = T[ri] + (T[ri + 1] - T[ri]) * fr, p = Math.max(0, Math.min(1, (tt - t0) / D)), dp = 0.004, pa = Math.max(0, p - dp), pb = Math.min(1, p + dp), sl = (((b - a) * (f(pb) - f(pa))) / (pb - pa) / (r1 - r0)) * K, h = Math.hypot(1, sl), X = (a + (b - a) * f(p) + MG) * K + OFF, xi = Math.round(X - 0.5); if (xi < 0 || xi >= W) { kn++; continue; }
    if (mask[ri * W + xi]) continue; kn++; let q = 99, qo = 99; // qo は、明るさの向きが逆の縁(となりの帯のほうが明るいとき)
    if (Math.abs(sl) < 2.4) { const Xr = X + (ri + 0.5 - r) * sl, x2 = Math.max(0, Math.min(W - 1, Math.round(Xr))), v = H[ri * W + x2], u = HO[ri * W + x2]; if (v !== NONE) q = (x2 + v / 8 - Xr) / h; if (u !== NONE) qo = (x2 + u / 8 - Xr) / h; }
    if (Math.abs(sl) > 0.7) { // 右上がりの左の縁 = 下が明るい
      const up = (side === 0) === sl < 0 ? 0 : 1; for (const g of [0, 1]) { const v = E.V[g ? 1 - up : up][Math.round(r) * W + xi]; if (v === NONE) continue; const w = ((Math.round(r) + v / 8 - r) * Math.abs(sl)) / h; if (!g) { if (Math.abs(w) < Math.abs(q)) q = -w * Math.sign(sl); } else if (Math.abs(w) < Math.abs(qo)) qo = -w * Math.sign(sl); } }
    let z = Math.abs(q), g = 1; if (z > tol && Math.abs(qo) <= tol) { z = Math.abs(qo); q = qo; g = 0.78; } if (z <= tol) { hit += g; sum += z * g; bias += q * g; } else if (z <= tol * 2) { hit += 0.35; sum += z * 0.35; bias += q * 0.35; } else if (!full && ((kn > 3 && !hit) || (kn > 7 && hit < kn * 0.12))) return null; }
  if (!kn) return { s: 0.7, d: 0.8, n: 0, k: 0 }; if (!hit) return null; return { s: hit / kn, d: sum / hit, b: bias / hit, n: kn, k: kn / n };
}
