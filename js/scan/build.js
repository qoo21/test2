// 見つけた印を整理して、時間順の一覧(marks)にする。
import { K, MG } from './strip.js';
import { gem } from './marks.js'; // 粒の型

const TC = { 4: [98, 238, 180], 5: [245, 226, 135] };
/** 細いノーツを、色の切れ端と中心の粒から組み立て直す。線や帯が重なって途切れたもの、となり合って1本に見えるものも読む。 */
export function splitTraces(st, notes) {
  const { W, N, d } = st, out = notes.filter((m) => m.t < 4), P = notes.filter((m) => m.t >= 4), used = new Set();
  for (const p of P) {
    if (used.has(p)) continue; const g = P.filter((q) => !used.has(q) && q.t === p.t && Math.abs(q.r - p.r) < 1.6); for (const q of g) used.add(q);
    const w = g.reduce((s, q) => s + q.n, 0), r = g.reduce((s, q) => s + q.r * q.n, 0) / w, y = Math.round(r - 0.5); if (y < 8 || y > N - 9) continue;
    // 列ごとの確からしさ: 1 その色 / 0.7 白い線が重なった色 / 0.35 上下と境目がある / 0 なにもない
    const T = TC[p.t], ev = new Float32Array(W); for (let x = 0; x < W; x++) { let own = 0, wh = 0; const c = [0, 0, 0], u = [0, 0, 0], v = [0, 0, 0]; for (let e = -2; e <= 2; e++) { const j = ((y + e) * W + x) * 3; for (let k = 0; k < 3; k++) c[k] += d[j + k] / 5; let q = 0, m = 0; for (let k = 0; k < 3; k++) { q += (d[j + k] - T[k]) * (255 - T[k]); m += (255 - T[k]) ** 2; } const a = q / m; let s = 0; for (let k = 0; k < 3; k++) s += Math.abs(d[j + k] - T[k] - a * (255 - T[k])); if (s < 60 && a < 0.2) own++; else if (s < 60 && a < 0.75) wh++; }
      for (const e of [5, 6, 7]) for (let k = 0; k < 3; k++) { u[k] += d[((y + e) * W + x) * 3 + k] / 3; v[k] += d[((y - e) * W + x) * 3 + k] / 3; } const df = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]); ev[x] = own >= 3 ? 1 : own + wh >= 3 ? 0.7 : df(c, u) > 45 && df(c, v) > 45 ? 0.35 : 0; }
    for (const m of notes) if (m.t < 4 && Math.abs(m.r - r) < 7) for (let x = Math.max(0, Math.round((m.x0 + MG) * K)); x < Math.min(W, Math.round((m.x1 + MG) * K)); x++) ev[x] = 0; // ほかのノーツの上は数えない
    for (const m of notes) if (m.t < 4 && m.dir && r - m.r > 4 && r - m.r < 19) for (let x = Math.round((m.x0 + MG) * K); x < Math.round((m.x1 + MG) * K); x++) ev[x] = 0; // 矢印の中
    const X = (l) => Math.round((l + MG) * K), sum = (a, b) => { let s = 0; for (let x = X(a); x < X(b); x++) s += ev[x]; return s / Math.max(1, X(b) - X(a)); }, lo = Math.max(0, Math.floor(Math.min(...g.map((q) => q.x0)) - 2.5)), hi = Math.min(12, Math.ceil(Math.max(...g.map((q) => q.x1)) + 2.5)), C = [];
    for (let a = lo; a < hi; a++) for (let b = a + 1; b <= hi; b++) { let own = 0; for (let x = X(a); x < X(b); x++) if (ev[x] > 0.6) own++; if (own < 6) continue; const cov = sum(a, b); if (cov < 0.6) continue; const e0 = sum(a, a + 0.5), e1 = sum(b - 0.5, b); if (e0 < 0.25 || e1 < 0.25) continue; const m = gem(st, r, (a + b) / 2, a, b); if (m.v < 0.4 || m.a < 0.27 || (cov < 0.82 && m.v < 0.565)) continue; C.push({ a, b, s: (b - a) * (cov - 0.45) + m.v * 1.2 + (a > 0 && sum(a - 0.4, a) > 0.6 ? -0.25 : 0) + (b < 12 && sum(b, b + 0.4) > 0.6 ? -0.25 : 0), cov, g: m }); }
    // 重ならない組み合わせのうち、点数の合計がいちばん大きいもの
    C.sort((p, q) => p.b - q.b); const best = Array(hi + 1).fill(null).map(() => ({ s: 0, l: [] })); for (let e = lo; e <= hi; e++) { if (e > lo) best[e] = best[e - 1]; for (const c of C) if (c.b === e && best[c.a].s + c.s > best[e].s) best[e] = { s: best[c.a].s + c.s, l: [...best[c.a].l, c] }; }
    for (const c of best[hi].l) { const src = g.find((q) => q.dir && Math.abs((q.x0 + q.x1) / 2 - (c.a + c.b) / 2) < 1.5); out.push({ t: p.t, r, x0: c.a, x1: c.b, dir: src?.dir || '', arrow: src?.arrow, arrow2: src?.arrow2, n: c.b - c.a, cov: c.cov, gem: c.g.v }); }
  }
  return out.sort((a, b) => a.r - b.r || a.x0 - b.x0);
}

const sn = (v) => Math.round(v);
/** 白い線に粒が乗っている所。線の上下に細いノーツの色が残っていれば、ノーツと線が重なったもの。 */
function underLine(st, l) {
  const { W, d } = st, y = Math.round(l.r - 0.5), a = Math.round((l.x0 + MG) * K) + 2, b = Math.round((l.x1 + MG) * K) - 2, hit = { 4: 0, 5: 0 }; let n = 0;
  for (let x = a; x < b; x++) { n++; const j = [-1, 0, 1].map((e) => ((y + e) * W + x) * 3), G = Math.max(...j.map((q) => d[q + 1])), R = d[j[1]], B = Math.min(...j.map((q) => d[q + 2])); if (G >= 236 && d[j[1] + 1] - R >= 64) hit[4]++; else if (R >= 232 && B <= 196 && d[j[1] + 1] >= 200) hit[5]++; }
  const t = hit[4] >= hit[5] ? 4 : 5; return hit[t] > n * 0.6 ? t : 0;
}
/** 印の一覧。k: n ノーツ / t 細いノーツ / l 白い線。gem は見える中継点の粒、on は線と同じ場所にあるノーツ。 */
export function buildMarks(st, notes, lines, gems = []) {
  notes = notes.filter((m) => !notes.some((q) => q !== m && q.t === m.t && Math.abs(q.r - m.r) < 3 && q.x0 <= m.x0 && q.x1 >= m.x1 && q.x1 - q.x0 > m.x1 - m.x0)); // 別のノーツの切れ端
  const M = notes.map((m) => ({ k: m.t < 4 ? 'n' : 't', t: m.t, r: m.r, x0: sn(m.x0), x1: sn(m.x1), dir: m.dir || '', arrow: m.arrow, arrow2: m.arrow2 })), L = [];
  // ノーツのすぐそばの短い「線」は、斜めに出ていく帯の切り口であることが多い
  const wedge = (l) => !l.haze && l.x1 - l.x0 < 1.35 && (Math.abs(l.tilt) > 2.4 || notes.some((m) => m.t < 4 && Math.abs(m.r - l.r) < 13 && Math.abs(m.r - l.r) > 5 && l.x1 > m.x0 - 0.3 && l.x0 < m.x1 + 0.3 && (Math.abs(l.tilt) > 0.85 || l.x1 - l.x0 < 0.75)));
  const arrow = (l) => !l.haze && notes.some((m) => m.dir && l.r - m.r > 5 && l.r - m.r < 13.2 && l.x0 >= m.x0 - 0.3 && l.x1 <= m.x1 + 0.3); // 矢印の模様
  for (const l of lines) { if (wedge(l) || arrow(l)) continue;
    const x0 = sn(l.x0), x1 = sn(l.x1); if (x1 - x0 < 1) { if (l.x1 - l.x0 < 0.35 || l.haze) continue; L.push({ k: 'l', t: 9, r: l.r, x0: sn(l.x0 * 2) / 2, x1: Math.max(sn(l.x1 * 2) / 2, sn(l.x0 * 2) / 2 + 0.5), v: l.v, thin: true, raw: [l.x0, l.x1] }); continue; }
    const m = { k: 'l', t: 9, r: l.r, x0, x1, v: l.v, haze: !!l.haze, tilt: l.tilt || 0, seam: l.seam, raw: [l.x0, l.x1] };
    // 線の上の粒で区切った範囲ごとに、下に細いノーツがあるかを見る
    if (!l.haze) { const G = gems.filter((g) => Math.abs(g.r - l.r) < 3.2 && g.c > x0 && g.c < x1).map((g) => Math.round(g.c * 2) / 2).sort((p, q) => p - q), P = []; let s = x0; for (const g of G) { const e = 2 * g - s; if (e <= s || e > x1) continue; P.push([s, e]); s = e; } if (s !== x1) { P.length = 0; if (G.includes((x0 + x1) / 2)) P.push([x0, x1]); else { const g = gem(st, l.r, (x0 + x1) / 2, x0, x1); if ((g.v > 0.4 && g.a > 0.27) || (l.v > 0.6 && g.v > 0.24 && g.a > 0.16)) P.push([x0, x1]); } }
      for (const [p, q] of P) { const t = underLine(st, { r: l.r, x0: p, x1: q }); if (!t) continue; if (M.some((z) => z.t === t && Math.abs(z.r - l.r) < 3 && z.x0 === p && z.x1 === q)) continue; for (let i = M.length - 1; i >= 0; i--) if (M[i].k === 't' && Math.abs(M[i].r - l.r) < 6 && Math.min(M[i].x1, q) - Math.max(M[i].x0, p) > 0.7 * (M[i].x1 - M[i].x0)) M.splice(i, 1); M.push({ k: 't', t, r: l.r, x0: p, x1: q, dir: '', white: true }); } }
    L.push(m);
  }
  for (const m of M) if (m.k === 't') { const l = L.find((q) => !q.thin && Math.abs(q.r - m.r) < 3 && q.x0 <= m.x0 && q.x1 >= m.x1 && q.x0 + q.x1 === m.x0 + m.x1 && q.x1 - q.x0 > m.x1 - m.x0 && q.x1 - q.x0 <= m.x1 - m.x0 + 3); if (l) { m.x0 = l.x0; m.x1 = l.x1; } }
  // 同じ場所のノーツと、ほぼ同じ行の同じ幅の線
  for (const l of L) l.on = M.find((m) => Math.abs(m.r - l.r) < (m.k === 'n' ? 5.5 : 3) && Math.min(m.x1, l.x1) - Math.max(m.x0, l.x0) > 0.5 * (l.x1 - l.x0)) || null;
  L.sort((a, b) => a.r - b.r || a.x0 - b.x0); const keep = []; for (const l of L) { const p = keep.findLast((q) => Math.abs(q.r - l.r) < 3 && Math.abs(q.x0 - l.x0) + Math.abs(q.x1 - l.x1) <= 0.5); if (p) { if (l.v > p.v && !l.haze) Object.assign(p, l); continue; } keep.push(l); }
  // どのノーツにも属さない粒は、見える中継点
  const free = gems.filter((g) => !M.some((m) => Math.abs(m.r - g.r) < (m.k === 'n' ? 8 : 4) && m.x0 < g.c + 0.3 && m.x1 > g.c - 0.3)).map((g) => ({ k: 'g', t: 8, r: g.r, c: g.c, x0: g.c - 0.5, x1: g.c + 0.5, v: g.v }));
  return [...M, ...keep, ...free].sort((a, b) => a.r - b.r || a.x0 - b.x0);
}
