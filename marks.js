// 帯の中から、ノーツの頭・細いノーツ・フリックの矢印・中継点の白い線・粒(ひし形)を見つける。
import { K, MG } from './strip.js';

// 種類: 0 タップ(青) 1 クリティカル(黄) 2 フリック(桃) 3 スライドの頭と終わり(緑) / 細いノーツ 4 緑 5 黄
export const KIND = ['tap', 'crit', 'flick', 'green', 'trG', 'trY'];
const cls = (r, g, b) => (b >= 238 && r >= 188 && r <= 243 && g >= 218 && b - r >= 9 && b >= g - 3 ? 1 : 0) | (r >= 238 && g >= 226 && b >= 160 && b <= 219 && r - b >= 30 ? 2 : 0) | (r >= 240 && g >= 206 && g <= 246 && b >= 222 && r - g >= 7 && r - b >= -4 ? 4 : 0) | (g >= 240 && r >= 168 && r <= 236 && b >= 212 && g - r >= 14 && g - b >= 4 ? 8 : 0) | (r >= 66 && r <= 138 && g >= 218 && b >= 152 && b <= 204 && g - r >= 100 ? 16 : 0) | ((r >= 224 && g >= 202 && g <= 240 && b >= 106 && b <= 172 && r - b >= 72) || (r >= 236 && g >= 222 && g <= 238 && b > 172 && b <= 209 && r - g >= 6 && r - b >= 36) ? 32 : 0);
/** ノーツの両はしにある小さな四角の色か。 */
const sq = [(r, g, b) => b > 190 && r < 178 && g < 190 && b - r > 50, (r, g, b) => r > 205 && b < 142 && r - b > 95 && g < 215, (r, g, b) => r > 205 && g < 196 && r - g > 40, (r, g, b) => g > 180 && r < 158 && g - r > 55];

export function findNotes(st) {
  const { W, N, d } = st, M = new Uint8Array(W * N); for (let i = 0, j = 0; i < M.length; i++, j += 3) M[i] = cls(d[j], d[j + 1], d[j + 2]);
  const out = [], xa = Math.round((MG - 0.12) * K), xb = Math.round((12 + MG + 0.12) * K), hz = (i) => { const j = i * 3; return Math.min(d[j], d[j + 1], d[j + 2]) >= 205; };
  for (let t = 0; t < 6; t++) {
    const bit = 1 << t, lo = t < 4 ? 5 : 3, hi = t < 4 ? 11 : 7, byRow = new Map();
    for (let x = xa; x < xb; x++) { let r = 1; while (r < N - 1) { if (!(M[r * W + x] & bit)) { r++; continue; } let e = r, last = r, n = 0; while (e < N && (M[e * W + x] & bit || (t < 4 && e - last <= 4 && hz(e * W + x)))) { if (M[e * W + x] & bit) { last = e; n++; } e++; } const len = last - r + 1; if (len >= lo && len <= hi && n >= lo - 1) { const c = Math.round(r + last); (byRow.get(c) || byRow.set(c, []).get(c)).push([x, r, last]); } r = last + 1; } }
    // 中心の行が同じ(±1行)縦の帯を、横につなげる
    const keys = [...byRow.keys()].sort((a, b) => a - b), used = new Set();
    for (const c of keys) { if (used.has(c)) continue; let g = []; for (let q = c; q <= c + 3; q++) if (byRow.has(q)) { g.push(...byRow.get(q)); } const ctr = g.length ? g.reduce((s, v) => s + v[1] + v[2], 0) / g.length : c; g = []; for (let q = Math.floor(ctr - 2.6); q <= Math.ceil(ctr + 2.6); q++) if (byRow.has(q) && !used.has(q)) { g.push(...byRow.get(q)); used.add(q); }
      g.sort((a, b) => a[0] - b[0]); let run = []; const flush = () => { if (run.length >= (t < 4 ? 4 : 5)) { const y = run.reduce((s, v) => s + v[1] + v[2] + 1, 0) / run.length / 2, h = run.reduce((s, v) => s + v[2] - v[1] + 1, 0) / run.length; out.push({ t, a: run[0][0], b: run[run.length - 1][0] + 1, r: y, n: run.length, h }); } run = []; };
      for (const v of g) { if (run.length && v[0] - run[run.length - 1][0] > (t < 4 ? 7 : 9)) flush(); if (!run.length || v[0] !== run[run.length - 1][0]) run.push(v); } flush(); }
  }
  // となり合った同じ色のノーツを、端の四角で分ける
  const res = []; for (const m of out) { if (m.t >= 4) { res.push(m); continue; } const s = [], f = sq[m.t], y = Math.round(m.r - 0.5); let x = Math.max(0, m.a - 5); while (x < Math.min(W, m.b + 5)) { let n = 0; for (const e of [-1, 0, 1]) { const j = ((y + e) * W + x) * 3; if (f(d[j], d[j + 1], d[j + 2])) n++; } if (n >= 2) { let q = x; while (q < Math.min(W, m.b + 5)) { let k = 0; for (const e of [-1, 0, 1]) { const j = ((y + e) * W + q) * 3; if (f(d[j], d[j + 1], d[j + 2])) k++; } if (k < 2) break; q++; } if (q - x <= 6) s.push((x + q) / 2); x = q; } x++; }
    m.sq = s; const cut = []; for (let i = 1; i < s.length - 1; i++) if (i % 2 && s[i + 1] - s[i] < 11 && s.length % 2 === 0) cut.push((s[i] + s[i + 1]) / 2); const bits = [m.a, ...cut, m.b]; if (!cut.length || bits.slice(1).some((b, i) => { const g = s.filter((q) => q > bits[i] && q < b); return g.length < 2 || g[0] - bits[i] > 9 || b - g[g.length - 1] > 9; })) { res.push(m); continue; } let a = m.a; for (const c of [...cut, m.b]) { res.push({ ...m, a, b: c, sq: s.filter((q) => q > a && q < c), split: true }); a = c; } }
  // 白い線が重なって途中で切れた1つのノーツをつなぐ: 左の切れ端は左の四角だけ、右の切れ端は右の四角だけを持つ
  const half = (m) => m.sq.length % 2 === 1; for (let i = 0; i < res.length; i++) { const p = res[i]; if (p.t >= 4 || !half(p) || (p.sq[p.sq.length - 1] - p.a > 12 && p.sq.length === 1)) continue; const q = res.filter((m) => m !== p && m.t === p.t && Math.abs(p.r - m.r) <= 1.6 && m.a > p.b && m.a - p.b <= 5 * K).sort((m, n) => m.a - n.a)[0]; if (!q || !half(q)) continue; let w = 0, n = 0; for (let x = p.b; x < q.a; x++) { n++; if (hz(Math.round(p.r - 0.5) * W + x)) w++; } if (w > n * 0.7) { p.b = q.b; p.sq = [...p.sq, ...q.sq]; p.r = (p.r + q.r) / 2; res.splice(res.indexOf(q), 1); i = -1; } }
  // 白っぽい帯が重なって色がうすれ、四角が見えなくなった強タップ: 切れ端の間も明るければ1つにつなぐ
  for (let i = 0; i < res.length; i++) { const p = res[i]; if (p.t !== 1 || p.sq.length) continue; const q = res.filter((m) => m !== p && m.t === 1 && !m.sq.length && Math.abs(p.r - m.r) <= 1.6 && m.a > p.b && m.a - p.b <= 26).sort((m, n) => m.a - n.a)[0]; if (!q) continue; let w = 0, n = 0; const y = Math.round(p.r - 0.5); for (let x = p.b; x < q.a; x++) for (const e of [-2, 0, 2]) { n++; const j = ((y + e) * W + x) * 3; if (Math.min(d[j], d[j + 1]) >= 215 && d[j + 2] >= 165) w++; } if (w > n * 0.85) { p.b = q.b; p.n += q.n; res.splice(res.indexOf(q), 1); i = -1; } }
  const L = []; for (const m of res) { ends(st, m); if (m.x1 - m.x0 < 0.6 || (m.t < 4 && m.sq.length < 2 && !solid(st, m))) continue; m.dir = arrow(st, m); L.push(m); }
  return L.sort((p, q) => p.r - q.r || p.x0 - q.x0);
}
const snap = (v) => { const i = Math.round(v); if (Math.abs(v - i) < 0.24) return i; return Math.round(v * 4) / 4; };
/** 左右の端をレーンの単位で決める。端の四角があればそれを、なければ塗りの端を使う。 */
function ends(st, m) {
  const a = m.a / K - MG, b = m.b / K - MG, s = m.sq || []; let x0 = a, x1 = b;
  if (m.t >= 4) { x0 = a - 0.1; x1 = b + 0.08; } else { const l = s.length && s[0] / K - MG < a + 0.5 ? s[0] / K - MG - 0.25 : null, r = s.length && s[s.length - 1] / K - MG > b - 0.5 ? s[s.length - 1] / K - MG + 0.17 : null; x0 = l ?? (a % 1 > 0.3 && a % 1 < 0.6 ? a - 0.42 : a); x1 = r ?? (b % 1 > 0.5 && b % 1 < 0.75 ? b + 0.38 : b); }
  m.x0 = snap(x0); m.x1 = snap(x1);
}
/** 四角が読めないとき、上下と左右に本物の縁があるかを確かめる。 */
function solid(st, m) {
  const { W, N, d } = st, y = Math.round(m.r - 0.5), df = (j, k) => Math.abs(d[j] - d[k]) + Math.abs(d[j + 1] - d[k + 1]) + Math.abs(d[j + 2] - d[k + 2]); if (y < 9 || y > N - 9) return true; let up = 0, dn = 0, n = 0; for (let x = m.a + 1; x < m.b - 1; x++) { const c = (y * W + x) * 3; n++; if (df(c, ((y + 7) * W + x) * 3) > 60) up++; if (df(c, ((y - 7) * W + x) * 3) > 60) dn++; }
  const X0 = Math.round((m.x0 + MG) * K), X1 = Math.round((m.x1 + MG) * K), c = (y * W + Math.round((X0 + X1) / 2) + 2) * 3; let l = 0, r = 0; for (const e of [-2, 0, 2]) { if (df(c, ((y + e) * W + Math.max(0, X0 - 4)) * 3) > 60) l++; if (df(c, ((y + e) * W + Math.min(W - 1, X1 + 3)) * 3) > 60) r++; } return n && (up > n * 0.6) + (dn > n * 0.6) + (l > 1 || m.x0 <= 0.1) + (r > 1 || m.x1 >= 11.9) >= 3; // 盤の端に接している側は、縁があるとみなす
}
// 矢印の外側の高さ(ノーツの中心から何行上か)を、幅を16等分して並べたもの
const UP = [0, 8, 9, 10.5, 12, 13, 14, 15, 15, 14, 13, 12, 10.5, 9.5, 9, 0], LF = [0, 8.5, 11, 14, 15, 15.5, 15, 14.5, 14, 14, 13.5, 13, 12.5, 0, 0, 0], RT = [...LF].reverse();
// 矢印の形。幅を16等分した列ごとに見る(1文字=1列、上の行ほどノーツから遠い)。#=縁の色、+=白っぽい内側
const AU = [14, '.......##.......', '......####......', '.....##..##.....', '....##....##....', '...###.++.###...', '..###.++++.###..', '..##..++++..##..', '.##..++++++..##.', '.#..++++++++..#.', '...++++++++++...'];
const AL = [15, '....###.........', '...##..###......', '...##....##.....', '...#.++.........', '..##.+++++......', '..##+++++++.....', '.##.+++++++.....', '.##.+++++++.....', '.#.++++++++.....', '...++++++++.....', '...++++++++.....'], AR = AL.map((q) => (typeof q === 'number' ? q : [...q].reverse().join('')));
const ARROWS = [['u', AU], ['l', AL], ['r', AR]].map(([k, [top, ...L]]) => { const on = [], inn = [], line = Array.from({ length: 16 }, () => []); L.forEach((q, i) => [...q].forEach((c, x) => { if (c === '#') { on.push(x * 20 + top - i); line[x].push(top - i); } else if (c === '+') inn.push(x * 20 + top - i); })); return { k, on, inn, mid: line.map((v) => (v.length && Math.min(...v) >= 9 ? (Math.min(...v) + Math.max(...v)) / 2 : 0)) }; });
/** ノーツの上の矢印の向き。''=なし。うしろに同じ色の帯があっても、縁のすぐ内側が白っぽいことで見分ける。 */
export function arrow(st, m) {
  if (m.t === 0 || m.t === 3 || m.t === 4) return ''; const { W, N, d } = st, r0 = Math.round(m.r - 0.5), pk = m.t === 2, S = pk ? [223, 131, 176] : [243, 200, 64], H = 20; if (r0 + H >= N) return pk ? 'u' : ''; const D = new Float32Array(16 * H), cl = (v) => Math.max(0, Math.min(1, v));
  for (let i = 0; i < 16; i++) { const x = (m.x0 + MG + ((m.x1 - m.x0) * (i + 0.5)) / 16) * K - 0.5, a = Math.max(0, Math.min(W - 2, Math.floor(x))), f = cl(x - a); for (let k = 3; k < H; k++) { const j = ((r0 + k) * W + a) * 3; let v = 0; for (let c = 0; c < 3; c++) v += Math.abs(d[j + c] * (1 - f) + d[j + 3 + c] * f - S[c]); D[i * H + k] = v; } }
  const at = (i, y) => { const k = Math.floor(y), f = y - k; return D[i * H + k] * (1 - f) + D[i * H + k + 1] * f; }, there = ({ mid }) => { let s = 0, n = 0; mid.forEach((t, i) => { if (!t) return; n++; let b = 0; for (let q = -1; q <= 1; q += 0.5) b = Math.max(b, cl((120 - at(i, t + q)) / 60) * cl((at(i, t + q - 3.6) - 45) / 30) - Math.abs(q) * 0.06); s += b; }); return s / n; };
  const look = ({ on, inn }) => { let best = -1; for (const q of [-1, 0, 1]) { let a = 0, b = 0; for (const j of on) a += cl((95 - D[j + q]) / 50); for (const j of inn) b += cl((D[j + q] - 50) / 40); best = Math.max(best, a / on.length + b / inn.length - 1 - (q ? 0.03 : 0)); } return best; };
  const f = ARROWS.map((q) => [q.k, look(q)]).sort((a, b) => b[1] - a[1]), v = Math.max(...ARROWS.map(there)); m.arrow = Math.round(v * 100) / 100; m.arrow2 = Math.round((f[0][1] - f[1][1]) * 100) / 100; return pk || v > 0.7 ? f[0][0] : '';
}

/** 白い線の下に隠れて本体が見えない、矢印つきの黄色いノーツ。矢印の形と、下にのぞく黄色いふちで見つける。 */
export function hiddenFlicks(st, notes, lines) {
  const { W, N, d } = st, rows = new Set(), out = []; for (const l of lines) if (l.x1 - l.x0 >= 2 || l.v > 0.3) for (let q = -5; q <= 5; q++) { const r = Math.round(l.r - 0.5) + q; if (r > 8 && r < N - 22) rows.add(r); }
  const yel = (r, a, b) => { let v = 0, n = 0; for (let x = Math.round((a + MG) * K); x < Math.round((b + MG) * K); x++) for (let q = -4; q <= -3; q++) { const j = ((r + q) * W + x) * 3; v += Math.min(d[j], d[j + 1]) - d[j + 2]; n++; } return n ? v / n : 0; };
  for (const r of [...rows].sort((a, b) => a - b)) { const lane = Array.from({ length: 12 }, (_, l) => yel(r, l + 0.2, l + 0.8)); if (Math.max(...lane) < 60) continue; let best = null; for (let a = 0; a < 11; a++) for (let b = a + 2; b <= 12; b++) { let lo = 999, hi = -999; for (let l = a; l < b; l++) lo = Math.min(lo, lane[l]); if (lo < 60) break; for (const l of [a - 1, b]) if (l >= 0 && l < 12) hi = Math.max(hi, lane[l]); if (hi > lo - 25) continue; if (notes.some((m) => Math.abs(m.r - r) < 9 && Math.min(m.x1, b) - Math.max(m.x0, a) > 0.3)) continue; const m = { t: 1, r: r + 0.5, x0: a, x1: b }; m.dir = arrow(st, m); if (m.dir && m.arrow > 0.85 && (!best || m.arrow > best.arrow)) best = m; } if (best) { const p = out[out.length - 1]; if (p && best.r - p.r < 6 && p.x0 === best.x0 && p.x1 === best.x1) { if (best.arrow + best.arrow2 > p.arrow + p.arrow2) out[out.length - 1] = best; } else out.push(best); } }
  return out;
}

/** ノーツと矢印の下に隠れて、ほかのものが見えない所。1 ノーツの本体 / 2 矢印。 */
export function coverMask(st, notes, { soft = false, gems = [] } = {}) {
  const { W, N } = st, mask = new Uint8Array(W * N), P = { u: UP, l: LF, r: RT }; for (const m of notes) {
    if (soft && m.t >= 4 && m.cov < 0.86) continue; const a = (m.x0 + MG) * K, b = (m.x1 + MG) * K, X0 = Math.max(0, Math.round(a) - 1), X1 = Math.min(W, Math.round(b) + 1), h = m.t < 4 ? 6 : 3.5, c = m.r - 0.5; for (let r = Math.max(0, Math.round(c - h)); r <= Math.min(N - 1, c + h); r++) for (let x = X0; x < X1; x++) mask[r * W + x] = 1;
    if (m.dir) { const T = P[m.dir]; for (let x = X0; x < X1; x++) { const u = Math.max(0, Math.min(15.99, ((x + 0.5 - a) / (b - a)) * 16)), i = Math.floor(u), f = u - i, t = Math.max(T[i], T[Math.min(15, i + (f > 0.5 ? 1 : -1))] || 0), top = t ? t + 2.5 : 7.5; for (let r = Math.round(c + h); r <= Math.min(N - 1, c + top); r++) if (!mask[r * W + x]) mask[r * W + x] = 2; } } }
  for (const g of gems) { const y = Math.round(g.r - 0.5), X = Math.round((g.c + MG) * K - 0.5); for (let r = Math.max(0, y - 3); r <= Math.min(N - 1, y + 5); r++) for (let x = Math.max(0, X - 6); x <= Math.min(W - 1, X + 6); x++) if (!mask[r * W + x]) mask[r * W + x] = 3; } // 粒の模様
  return mask;
}

/** 中継点の白い線: 上下より白っぽい、太さ3行ほどの横線。x0..x1 はレーン。 */
export function findRelays(st, notes, bars = []) {
  const { W, N, d } = st, A = new Uint8Array(W * N), xa = Math.round((MG - 0.3) * K), xb = Math.round((12 + MG + 0.3) * K), D = 3;
  // 1: ノーツの本体  2: 矢印の中
  const mask = coverMask(st, notes, { soft: true });
  const w3 = W * 3; for (let r = D + 2; r < N - D - 2; r++) for (let x = xa; x < xb; x++) {
    const o = r * W + x; if (mask[o]) continue; const j = o * 3; let a = 9; for (const s of [-1, 1]) { const q = o + s * D * W, q2 = q + s * W; if (mask[q] === 1) continue; let n = 0, m = 0; for (let k = 0; k < 3; k++) { const c = (d[j - w3 + k] + d[j + k] * 2 + d[j + w3 + k]) / 4, b = mask[q2] === 1 ? d[q * 3 + k] : (d[q * 3 + k] + d[q2 * 3 + k]) / 2, e = 262 - b; n += (c - b) * e; m += e * e; } a = Math.min(a, n / (m + 60)); }
    if (a > 8) continue; const mn = (q) => Math.min(d[q], d[q + 1], d[q + 2]), c = mn(j);
    // いちばん暗い色の成分だけで見ると、帯のはしに半分だけ乗った線もわかる
    if (c > 84) { const u = mn((o + D * W) * 3), v = mn((o + (D + 1) * W) * 3), p = mn((o - D * W) * 3), q = mn((o - (D + 1) * W) * 3), g = (c * 2 + mn(j + w3) + mn(j - w3)) / 4, b = Math.max(mask[o + D * W] === 1 ? 0 : Math.max(u, v), mask[o - D * W] === 1 ? 0 : Math.max(p, q)), z = (g - b) / (258 - b); if (z > 0.17) a = Math.max(a, z * 0.85); }
    if (a > 0.1 && Math.min(d[j], d[j + 1], d[j + 2]) > 60) A[o] = Math.min(255, a * 255);
  }
  // 小節線と重なる所: 上も下も黒い所に見えているのは、小節線そのもの
  const dark = (r, x) => { const j = (r * W + x) * 3; return Math.max(d[j], d[j + 1], d[j + 2]) < 34; };
  for (const b of bars) { const y = Math.round(b - 0.5); if (y < 7 || y > N - 8) continue; for (let x = xa; x < xb; x++) if ((dark(y + 5, x) || dark(y + 6, x)) && (dark(y - 5, x) || dark(y - 6, x))) for (let e = -2; e <= 2; e++) { const j = ((y + e) * W + x) * 3; if (Math.max(d[j], d[j + 1], d[j + 2]) < 118) A[(y + e) * W + x] = 0; } }
  // 行ごとに横の並びを取り、上下3行の中でいちばん強いものだけ残す
  const seg = []; for (let r = D + 2; r < N - D - 2; r++) { let x = xa; while (x < xb) { if (A[r * W + x] < 28) { x++; continue; } let e = x, last = x, s = 0, n = 0; while (e < xb && e - last <= 2) { const v = A[r * W + e]; if (v >= 28) { last = e; s += v; n++; } e++; } if (last - x >= 4 && s / n > 38) seg.push({ r, a: x, b: last + 1, s, n, v: s / n }); x = last + 3; } }
  // 同じ線を1つにまとめる
  const out = [], live = []; for (const s of seg) { let hit = null; for (let i = live.length - 1; i >= 0 && live[i].r1 >= s.r - 2; i--) { const g = live[i], ov = Math.min(g.b, s.b) - Math.max(g.a, s.a); if (g.r1 < s.r && ov > 0.6 * Math.min(g.b - g.a, s.b - s.a) && Math.abs(g.a - s.a) + Math.abs(g.b - s.b) < 14 + 0.3 * (g.b - g.a)) { hit = g; break; } } if (hit) { hit.r1 = s.r; hit.sr += s.s * s.r; hit.ss += s.s; hit.k++; if (s.s > hit.best.s) { hit.best = s; hit.a = s.a; hit.b = s.b; } } else { const g = { a: s.a, b: s.b, r0: s.r, r1: s.r, sr: s.s * s.r, ss: s.s, k: 1, best: s }; live.push(g); out.push(g); } }
  const row = (g, x) => { let v = 0; for (let e = -1; e <= 1; e++) v = Math.max(v, A[(g.best.r + e) * W + x] || 0); return v; };
  for (const g of out) { const v = []; for (let x = g.best.a; x < g.best.b; x++) v.push(row(g, x)); const p = [...v].sort((a, b) => a - b)[Math.floor(v.length * 0.6)] || 60, th = Math.max(20, p * 0.5); let a = g.best.a, b = g.best.b; while (a > xa && row(g, a - 1) >= th) a--; while (a < b - 3 && row(g, a) < th) a++; while (b < xb && row(g, b) >= th) b++; while (b > a + 3 && row(g, b - 1) < th) b--; const f = (x, o) => { const u = row(g, x), w = row(g, x + o); return u > w ? Math.max(0, Math.min(1, (u - th) / (u - w))) : 0.5; }; g.fa = a + 0.5 - f(a, -1); g.fb = b - 0.5 + f(b - 1, 1); }
  // 急に傾いた帯の切り口も太い横線に見えるので、左と右で高さがずれるものは除く
  const tilt = (g) => { const n = g.best.b - g.best.a, mid = (g.best.a + g.best.b) / 2, s = [0, 0, 0, 0, 0]; if (n < 7) return 0; for (let x = g.best.a; x < g.best.b; x++) { const u = x - mid + 0.5; let a = 0, b = 0; for (let e = -4; e <= 4; e++) { const v = A[(g.best.r + e) * W + x] || 0; if (v >= 28) { a += v; b += v * e; } } if (!a) continue; const y = b / a; s[0]++; s[1] += u; s[2] += y; s[3] += u * u; s[4] += u * y; } const D = s[0] * s[3] - s[1] * s[1]; return s[0] > 4 && D > 0 ? ((s[0] * s[4] - s[1] * s[2]) / D) * n : 0; };
  for (const g of out) g.tilt = tilt(g);
  return out.filter((g) => g.k <= 6 && g.k >= 2).map((g) => ({ r: g.sr / g.ss + 0.5, x0: g.fa / K - MG, x1: g.fb / K - MG, v: g.best.v / 255, k: g.k, tilt: g.tilt })).sort((p, q) => p.r - q.r);
}

// ノーツ本体の、中心の行と上下3行の差(白い線が重なっていないとき)。種類ごとの基準。
const HZ = [[9, 4, 2], [0, 0, 4], [0, 2, 1], [6, 1, 1]];
/** ノーツの上に重なって見える白い線(ガイドの始まり・終わりなど)を探す。 */
export function findHaze(st, notes) {
  const { W, N, d } = st, out = []; for (const m of notes) { if (m.t >= 4) continue; const y = Math.round(m.r - 0.5); if (y < 5 || y > N - 5) continue; const X0 = Math.round((m.x0 + MG) * K) + 1, X1 = Math.round((m.x1 + MG) * K) - 1, s = [];
    for (let x = X0; x < X1; x++) { let n = 0, q = 0; for (let k = 0; k < 3; k++) { const c = (d[((y - 1) * W + x) * 3 + k] + d[(y * W + x) * 3 + k] * 2 + d[((y + 1) * W + x) * 3 + k]) / 4, a = (d[((y - 3) * W + x) * 3 + k] + d[((y + 3) * W + x) * 3 + k]) / 2 + HZ[m.t][k], e = 262 - a; n += (c - a) * e; q += e * e; } s.push(n / (q + 60)); }
    let x = 0; while (x < s.length) { if (s[x] < 0.2) { x++; continue; } let e = x, last = x, sum = 0, n = 0; while (e < s.length && e - last <= 5) { if (s[e] >= 0.2) { last = e; sum += s[e]; n++; } e++; } if (last - x >= 5 && n > (last - x) * 0.6 && sum / n > 0.27) out.push({ r: m.r, x0: (X0 + x) / K - MG, x1: (X0 + last + 1) / K - MG, v: sum / n, haze: true, on: m }); x = last + 6; } }
  return out;
}

// 粒(ひし形)の型: 明るい山と、上側の暗いふち。行は上から +4..-2、列は左半分(中央まで)。
const GT = [[0, 0, 0, -3, -9, -13], [0, 0, -4, -15, -20, -8], [0, -10, -23, -14, 21, 38], [0, -12, -13, 18, 41, 45], [0, -6, -2, 15, 32, 34], [0, -4, -2, 0, 8, 12], [0, -2, -4, -4, -4, -4]].map((r) => [...r, ...r.slice(0, 5).reverse()]);
/** 行 r・レーン c に粒があるか。x0..x1 は粒が乗っているノーツや帯の幅。{v: 型との似かた 0..1, a: 強さ} */
export function gem(st, r, c, x0 = c - 1, x1 = c + 1, reach = 1) {
  const { W, N, d } = st, X = (c + MG) * K - 0.5, R0 = Math.round(r - 0.5); let best = { v: 0, a: 0, dr: 0, dx: 0 };
  for (let oy = -reach; oy <= reach; oy++) { const Y = R0 + oy; if (Y < 4 || Y > N - 6) continue; for (let ox = -1; ox <= 1; ox++) {
    const cx = Math.round(X) + ox, lo = Math.max(Math.ceil((x0 + MG) * K + 1), cx - 11), hi = Math.min(Math.floor((x1 + MG) * K - 2), cx + 11), P = []; let mp = 0, mt = 0, n = 0;
    for (let i = 0; i < 7; i++) { const y = Y + 4 - i, bg = [0, 0, 0]; const s = [[], [], []]; for (let x = lo; x <= hi; x++) { if (Math.abs(x - cx) < 5) continue; const j = (y * W + x) * 3; for (let k = 0; k < 3; k++) s[k].push(d[j + k]); } if (s[0].length < 2) return best; for (let k = 0; k < 3; k++) { s[k].sort((a, b) => a - b); bg[k] = s[k][s[k].length >> 1]; }
      for (let q = 0; q < 11; q++) { if (i < 2 && q === 5) { P.push(0); continue; } const x = cx - 5 + q, j = (y * W + x) * 3, v = x < 0 || x >= W ? 0 : (d[j] + d[j + 1] + d[j + 2] - bg[0] - bg[1] - bg[2]) / 3; P.push(v); mp += v; mt += GT[i][q]; n++; } }
    mp /= n; mt /= n; let a = 0, b = 0, e = 0; for (let i = 0, z = 0; i < 7; i++) for (let q = 0; q < 11; q++, z++) { if (i < 2 && q === 5) continue; const p = P[z] - mp, t = GT[i][q] - mt; a += p * t; b += p * p; e += t * t; } const v = a / Math.sqrt(b * e + 1); if (v > best.v) best = { v, a: a / e, dr: oy, dx: cx - X }; } }
  return best;
}

/** 帯の上にある粒を、すべての場所から探す。線のない中継点(帯に沿って置かれた粒)も拾える。 */
export function findGems(st, notes) {
  const { W, N, d } = st, out = [], sk = new Uint8Array(W * N), lum = (j) => (d[j] + d[j + 1] + d[j + 2]) / 3; for (const m of notes) { const X0 = Math.max(0, Math.round((m.x0 + MG) * K) - 3), X1 = Math.min(W, Math.round((m.x1 + MG) * K) + 3), y = m.r - 0.5, h = m.t < 4 ? 8 : 5; for (let r = Math.max(0, Math.round(y - h)); r <= Math.min(N - 1, y + h + (m.dir ? 12 : 0)); r++) for (let x = X0; x < X1; x++) sk[r * W + x] = 1; }
  for (let r = 6; r < N - 8; r++) for (let x = Math.round((0.4 + MG) * K); x < (11.6 + MG) * K; x += 2) { const c = (x + 0.5) / K - MG, i = (r + 1) * W + x; if (sk[r * W + x]) continue; const v = lum(i * 3), a = lum((i - 5) * 3), b = lum((i + 5) * 3); if (a < 100 || b < 100 || v - (a + b) / 2 < 7 || lum((i + 2 * W - 3) * 3) + lum((i + 2 * W + 3) * 3) > a + b - 6) continue; const g = gem(st, r + 0.5, c, c - 1, c + 1, 0); if (g.v > 0.6 && g.a > 0.28) out.push({ r: r + 0.5, c: c + g.dx / K, v: g.v, a: g.a }); }
  for (let r = 6; r < N - 8; r++) for (let x = Math.round((0.4 + MG) * K); x < (11.6 + MG) * K; x++) { const i = (r + 2) * W + x; if (sk[r * W + x] || d[i * 3] < 170 || d[i * 3 + 1] < 170 || d[i * 3 + 2] > 178) continue; const l = (i - 7) * 3 + 2, q = (i + 7) * 3 + 2; if (Math.min(d[l], d[q]) - d[i * 3 + 2] < 18) continue; const g = gemY(st, r, x); if (g && g.v > 0.74 && g.a > 0.45) out.push({ r: r + 0.5, c: (x + 0.5) / K - MG, v: g.v, a: g.a, y: true }); }
  out.sort((a, b) => b.v - a.v); const keep = []; for (const g of out) if (!keep.some((k) => Math.abs(k.r - g.r) < 5 && Math.abs(k.c - g.c) < 0.8)) keep.push(g); return keep.sort((a, b) => a.r - b.r);
}

// クリティカルの帯の上の黄色い粒。明るい帯の上では明るさがほとんど変わらないので、青の成分のへこみで見る
const GB = [[-6, -12, -18, -23, -27, -30], [-9, -18, -30, -39, -43, -49], [-14, -26, -41, -48, -48, -47], [-17, -35, -44, -43, -31, -23], [-19, -31, -35, -33, -18, -12], [-12, -20, -24, -24, -16, -14]].map((r) => [...r, ...r.slice(0, 5).reverse()]);
function gemY(st, Y, cx) {
  const { W, d } = st, P = []; let mp = 0, mt = 0; for (let i = 0; i < 6; i++) { const y = Y + 4 - i, s = []; for (const o of [-9, -8, -7, 7, 8, 9]) { const x = cx + o; if (x < 9 || x > 152) continue; const j = (y * W + x) * 3; if (d[j] < 186 || d[j + 1] < 192 || d[j + 2] < 150) continue; s.push(d[j + 2]); } if (s.length < 3) return null; s.sort((a, b) => a - b); const b = s[s.length >> 1]; for (let q = 0; q < 11; q++) { const v = d[(y * W + cx - 5 + q) * 3 + 2] - b; P.push(v); mp += v; mt += GB[i][q]; } }
  mp /= 66; mt /= 66; let a = 0, b = 0, e = 0; for (let i = 0, z = 0; i < 6; i++) for (let q = 0; q < 11; q++, z++) { const p = P[z] - mp, t = GB[i][q] - mt; a += p * t; b += p * p; e += t * t; } return { v: a / Math.sqrt(b * e + 1), a: Math.min(a / e, mp / mt) };
}

/** 上と下で色がすぱっと変わる横の境目。白い線が見えなくても、帯の端や、別の帯に変わる所がわかる。 */
export function findSeams(st, notes, lines, gems = []) {
  const { W, N, d } = st, mask = coverMask(st, notes, { gems }), xa = Math.round(MG * K) + 1, xb = Math.round((12 + MG) * K) - 1, G = new Float32Array(W * N), out = [];
  for (let r = 4; r < N - 5; r++) for (let x = xa; x < xb; x++) { const o = r * W + x; if (mask[o] || mask[o + 2 * W] || mask[o - 2 * W]) continue; let s = 0; for (let k = 0; k < 3; k++) { const u = d[(o + 2 * W) * 3 + k] + d[(o + 3 * W) * 3 + k], v = d[(o - 2 * W) * 3 + k] + d[(o - 3 * W) * 3 + k]; s += Math.abs(u - v) / 2; } G[o] = s; }
  // 縦にいちばん強い行だけ残し、同じ行に並ぶものを横につなげる
  for (let r = 6; r < N - 7; r++) { let x = xa; while (x < xb) { const pk = (x) => { const v = G[r * W + x]; if (v < 34) return false; for (const e of [-3, -2, -1, 1, 2, 3]) if (G[(r + e) * W + x] * 0.86 > v) return false; return true; }; if (!pk(x)) { x++; continue; } let e = x, last = x, n = 0; const df = (x) => { const o = r * W + x; return [0, 1, 2].map((k) => (d[(o + 3 * W) * 3 + k] - d[(o - 3 * W) * 3 + k])); }, m0 = [0, 0, 0]; while (e < xb && e - last <= 3) { if (pk(e)) { const v = df(e), a = Math.hypot(...v), b = Math.hypot(...m0), c = (v[0] * m0[0] + v[1] * m0[1] + v[2] * m0[2]) / (a * b + 1e-6); if (n > 5 && (c < 0.82 || a > (b / n) * 2.2 || a < (b / n) * 0.4)) break; for (let k = 0; k < 3; k++) m0[k] += v[k]; last = e; n++; } e++; } let keep = 0; for (let q = x; q <= last; q++) { let v = 0; for (let k = 0; k < 3; k++) v += Math.abs(d[((r + 6) * W + q) * 3 + k] + d[((r + 5) * W + q) * 3 + k] - d[((r - 5) * W + q) * 3 + k] - d[((r - 6) * W + q) * 3 + k]) / 2; if (v > 34) keep++; } if (last - x > 14 && n > (last - x) * 0.72 && keep > (last - x) * 0.75) { const x0 = (x - 0.35) / K - MG, x1 = (last + 1 - 0.35) / K - MG, a = Math.round(x0), b = Math.round(x1); if (Math.abs(x0 - a) < 0.42 && Math.abs(x1 - b) < 0.42 && b - a >= 1) out.push({ r: r + 0.5, x0: a, x1: b, n: n / (last - x), g: Array.from({ length: last - x + 1 }, (_, i) => G[r * W + x + i]).reduce((p, q) => p + q, 0) }); } x = last + 4; } }
  out.sort((p, q) => q.g - p.g); const pick = []; for (const c of out) if (!pick.some((p) => Math.abs(p.r - c.r) < 5 && Math.min(p.x1, c.x1) > Math.max(p.x0, c.x0))) pick.push(c); out.length = 0; out.push(...pick.sort((p, q) => p.r - q.r));
  const cover = (L, s, h) => { let n = 0; for (let x = s.x0 + 0.25; x < s.x1; x += 0.5) if (L.some((m) => Math.abs(m.r - s.r) < (h || (m.t < 4 ? 11 : 9)) && m.x0 < x && m.x1 > x)) n++; return n > (s.x1 - s.x0) * 2 * 0.55; }; return out.filter((s) => !cover(lines, s, 5) && !cover(notes, s, 0));
}
