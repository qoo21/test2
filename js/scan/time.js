// 帯の縦位置(行)と、曲の中の位置(拍)を対応づける。
// 画面録画をつないだ画像では、つなぎ目で数画素〜数拍ぶんが欠けたり重なったりするので、
// 目盛り線を小節ごとに数え直して、縮んだ所・伸びた所を直す。
const med = (a) => { const b = Float64Array.from(a).sort(); return b.length ? b[b.length >> 1] : 0; };

/** 小節線を選び、小節の長さの標準(行)と、列の高さのずれを求める。 */
export function pickBars(Q) {
  const all = Q.bars, S = all.filter((b) => !b.weak); if (S.length < 2) return { bars: S, M: 0, adj: 0 };
  // 標準の長さ: いちばん多い間隔
  const d = S.slice(1).map((b, i) => b.r - S[i].r).filter((v) => v > 20); let M = 0, bn = 0; for (const v of d) { const k = d.filter((u) => Math.abs(u / v - 1) < 0.012); if (k.length > bn || (k.length === bn && v < M)) { bn = k.length; M = med(k); } }
  const fit = () => { const a = [], b = []; for (let i = 1; i < S.length; i++) { const v = S[i].r - S[i - 1].r; if (Math.abs(v / M - 1) < 0.006) (S[i].c === S[i - 1].c ? a : S[i].c === S[i - 1].c + 1 ? b : []).push(v); } return [a.length > 2 ? med(a) : a.concat(b).length ? med(a.concat(b)) : M, b.length > 2 ? med(b) : null]; };
  const [m0, m1] = fit(), adj = m1 === null ? 0 : m0 - m1; M = m0; // 列をまたぐと adj だけ長く見えている
  const fix = (b) => ({ ...b, r: b.r + b.c * adj }), T = all.map(fix), out = [fix(S[0])];
  // 前後の長さの辻つまが合うように、弱い線で穴を埋める
  for (const s of S.slice(1).map(fix)) { let p = out[out.length - 1]; const gap = (s.r - p.r) / M; if (gap < 0.35) { if (s.v > p.v * 1.5) out[out.length - 1] = s; continue; } if (gap > 1.5) { const n = Math.round(gap), W = T.filter((b) => b.weak && b.r > p.r + M * 0.6 && b.r < s.r - M * 0.6); for (let k = 1; k < n; k++) { const want = p.r + ((s.r - p.r) / (n - k + 1)), e = p.r + M, f = s.r - (n - k) * M; let q = null; for (const b of W) { const c = Math.min(Math.abs(b.r - e), Math.abs(b.r - f)) / M - b.v * 0.004; if (b.r > p.r + M * 0.5 && Math.abs(b.r - want) < M * 0.25 && (!q || c < q.c)) q = { c, b }; } const g = q ? q.b : { r: want, c: -1, v: 0, guess: true }; out.push(g); p = g; } } out.push(s); }
  // 小節の途中の線を小節線と間違えたもの: 前後を合わせるとちょうど1小節になる
  for (let i = 1; i < out.length - 1; i++) { const p = (out[i].r - out[i - 1].r) / M, q = (out[i + 1].r - out[i].r) / M; if (p > 0.2 && q > 0.2 && p < 0.8 && q < 0.8 && Math.abs(p + q - 1) < 0.02) out.splice(i--, 1); }
  // いちばん下の小節線はうすくて見落としやすい。その前に1小節ぶん以上の余白があれば、そこにもあるとみなす
  while (out[0].r - M > -M * 0.01) out.unshift({ r: out[0].r - M, c: -1, v: 0, guess: true });
  return { bars: out, M, adj };
}

/** 1小節の中の目盛り線を 0..n に数える。cost が大きいほど、欠けや重なりが疑わしい。 */
function count(a, b, L, n, s) {
  const P = [{ r: a, v: 1 }, ...L, { r: b, v: 1 }], N = P.length, C = P.map(() => new Float64Array(n + 1).fill(1e9)), from = P.map(() => Array(n + 1).fill(null)); C[0][0] = 0;
  const hop = (dr, k) => { const e = dr - k * s, x = Math.abs(e); let c = x < 1.8 ? (x / 1.8) ** 2 * 0.12 : 0.55 + Math.min(1.6, x / s) + (e > 0 ? 0.25 : 0); if (x > s * 0.6 && Math.abs(dr / s - Math.round(dr / s)) < 0.035) c -= 0.5; return c + (k - 1) * 0.42; }; // 目盛り1つぶん丸ごとの欠けは起こりやすい
  for (let i = 0; i < N; i++) for (let k = 0; k <= n; k++) { if (C[i][k] > 1e8) continue; let skip = 0; for (let j = i + 1; j < N; j++) { const dr = P[j].r - P[i].r; if (dr > s * 9) break; for (let q = 1; q <= Math.min(12, n - k); q++) { if (j < N - 1 && k + q >= n) break; if (dr < s * 0.42 && q > 0 && j < N - 1) continue; if (Math.abs(dr - q * s) > s * 6.5) continue; const c = C[i][k] + hop(dr, q) + skip; if (c < C[j][k + q]) { C[j][k + q] = c; from[j][k + q] = [i, k]; } } skip += P[j].v * 0.5; } }
  let i = N - 1, k = n; const out = []; if (C[i][k] > 1e8) return null; while (from[i][k]) { out.push([P[i].r, k]); [i, k] = from[i][k]; } out.push([a, 0]); return { an: out.reverse(), cost: C[N - 1][n] };
}

/** 行→拍、拍→行の対応表。sigs は小節ごとの拍数(省けば4)。 */
export function timeMap(Q, { beats = 4, sigs = null, div = 4 } = {}) {
  const { bars, M, adj } = pickBars(Q); if (bars.length < 2) throw new Error('小節の線が見つかりませんでした。'); const U = M / beats, s = U / div, lines = Q.lines.map((l) => ({ ...l, r: l.r + l.c * adj })), an = [], odd = [];
  // 最初の小節より前は、そのままの間隔でさかのぼる
  let beat = 0; const first = bars[0].r / U; an.push([bars[0].r - first * U, -first]);
  bars.forEach((b, i) => { an.push([b.r, beat]); const nx = bars[i + 1]; if (!nx) return; const n = sigs?.[i] ?? beats, dr = nx.r - b.r, off = dr - n * U; if (Math.abs(off) > U * 0.0125) { const L = lines.filter((l) => l.r > b.r + s * 0.35 && l.r < nx.r - s * 0.35), q = count(b.r, nx.r, L, n * div, s); if (q) for (const [r, k] of q.an.slice(1, -1)) an.push([r, beat + k / div]); odd.push({ bar: i, off, beat, n, an: q ? q.an.map(([r, k]) => [r, beat + k / div]) : null }); } beat += n; });
  const total = Q.len + adj, lastR = total * (Math.max(...Q.lines.map((l) => l.c), 0) + 1), z = an[an.length - 1]; an.push([lastR, z[1] + (lastR - z[0]) / U]);
  return { an, U, M, adj, len: total, bars, odd, beats, toBeat: (r) => interp(an, r, 0), toRow: (b) => interp(an, b, 1) };
}
export function interp(an, v, k) { let a = 0, b = an.length - 1; while (b - a > 1) { const m = (a + b) >> 1; if (an[m][k] <= v) a = m; else b = m; } const p = an[a], q = an[b], d = q[k] - p[k]; return d > 1e-9 ? p[1 - k] + ((v - p[k]) / d) * (q[1 - k] - p[1 - k]) : p[1 - k]; }

// 拍を割る数と、その「使われにくさ」。同じくらい合うなら、よくある割り方を選ぶ。
export const DENS = [[1, 0], [2, 0], [4, 0.03], [3, 0.16], [8, 0.14], [6, 0.26], [12, 0.42], [16, 0.34], [24, 0.62], [32, 0.56], [48, 0.95], [64, 1], [96, 1.4]];
/** 小節の頭からの拍 v を、よくある割り方に合わせる。rows は1拍の行数、sd は行の測り誤差。 */
export function snapBeat(v, rows = 240, sd = 0.75) {
  let b = null; for (const [d, c] of DENS) { const q = Math.round(v * d) / d, e = Math.abs(v - q) * rows, s = c + (e / sd) ** 2 * 0.22; if (!b || s < b.s - 1e-9) b = { q, d, s, e }; }
  // 拍や半拍のすぐ隣(1/64拍より近い所)に置くことはまず無いので、そこへ寄せる
  if (b.d >= 64) for (const d of [1, 2, 4, 3]) { const q = Math.round(v * d) / d, e = Math.abs(v - q) * rows; if (b.q !== q && Math.abs(b.q - q) < 0.0157 && e < 3.3) return { q, d, s: b.s, e }; }
  return b;
}
