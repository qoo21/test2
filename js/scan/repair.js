// 録画のつなぎ目で一部が欠けた小節の、正しい時間を推し量る。
/** 斜めの縁が、ある行で一斉に跳ぶ所(= つなぎ目)を探す。E.list は行ごとの縁。 */
export function findCuts(E, a, b) {
  const L = E.list, out = [], near = (r, x, p, tol) => { let q = null; for (const e of L[r] || []) if ((e.p === p || e.p === 2 || p === 2) && Math.abs(e.x - x) <= tol && (!q || Math.abs(e.x - x) < Math.abs(q.x - x))) q = e; return q; };
  // r から dir の向きに n 行、なめらかに続いているか。続いていれば傾きも返す
  const run = (r, e, dir, n) => { let x = e.x, s = 0, k = 0; for (let i = 1; i <= n; i++) { const q = near(r + dir * i, x + s, e.p, 1.6); if (!q) return null; s = (s * k + (q.x - x)) / (k + 1); k++; x = q.x; } return (x - e.x) / n; };
  for (let r = a + 5; r < b - 6; r++) { let v = 0, sum = 0; for (const e of L[r] || []) { if (e.p === 2) continue; const s0 = run(r, e, -1, 4); if (s0 === null || near(r + 1, e.x - s0, e.p, 1.7)) continue; let best = null; for (const q of L[r + 1] || []) { if (q.p !== e.p) continue; const j = q.x - e.x; if (Math.abs(j) < 1.8 || Math.abs(j) > 60) continue; const s1 = run(r + 1, q, 1, 4); if (s1 === null || Math.abs(s1 + s0) > 1.2) continue; if (Math.abs(s1) > 0.05 && Math.sign(s1) !== Math.sign(j)) continue; if (!best || Math.abs(j) < Math.abs(best)) best = j; } if (best !== null) { v++; sum += Math.abs(best); } } if (v) out.push({ r: r + 1, v, j: sum / v }); }
  // となり合う行は1つにまとめる
  const keep = []; for (const c of out) { const p = keep[keep.length - 1]; if (p && c.r - p.r < 5) { if (c.v > p.v) Object.assign(p, c); } else keep.push(c); } return keep;
}

/**
 * 大きく欠けた小節について、中にある印(行)を拍に割り当て直す。
 * 欠けるだけで増えはしないので、印の間隔は見えている長さ以上。きりのよい拍・等しい間隔を優先して、よい順にいくつか返す。
 * rows: 印の行 / a, b: 小節の始まりと終わりの行 / s: 16分音符1つぶんの行数 / n: 16分音符の数 / cuts: 見えているつなぎ目
 */
export function assign(rows, a, b, s, n, cuts, top = 4) {
  const P = [a, ...rows, b], grid = []; for (let i = 0; i <= n; i++) grid.push([i, i % 4 === 0 ? 0 : i % 2 === 0 ? 0.12 : 0.35]); for (let i = 0; i < n * 3; i++) if (i % 3) grid.push([i / 3, i % 4 === 0 ? 0.6 : 0.85]); grid.sort((x, y) => x[0] - y[0]);
  let St = new Map([['0|0', [{ c: 0, p: [0], t: 0 }]]]); for (let i = 1; i < P.length; i++) {
    const len = (P[i] - P[i - 1]) / s, cs = cuts.filter((c) => c > P[i - 1] + 2 && c < P[i] - 2).length, nx = new Map(); for (const L of St.values()) for (const q of L) { const x = q.p[q.p.length - 1]; for (const [g, w] of grid) { const t = g - x; if (t < len - 0.16 || (i === P.length - 1 ? g !== n : g >= n)) continue; const loss = t - len; let c = q.c + w; if (loss > 0.13) c += (cs ? 0.08 : 0.6) + 0.03 * loss; else if (cs) c += 0.4; if (q.t && Math.abs(t - q.t) > 0.1) c += 0.14; const id = `${g.toFixed(2)}|${t.toFixed(2)}`, v = nx.get(id) || nx.set(id, []).get(id); v.push({ c, p: [...q.p, g], t }); } }
    for (const [k, v] of nx) { v.sort((x, y) => x.c - y.c); nx.set(k, v.slice(0, top)); } St = nx; if (!St.size) return []; }
  const out = [].concat(...St.values()).sort((x, y) => x.c - y.c), seen = new Set(), res = []; for (const q of out) { const id = q.p.map((v) => v.toFixed(2)).join(','); if (seen.has(id)) continue; seen.add(id); res.push(q); if (res.length >= top) break; } return res;
}
/** 割り当てから、行→拍の対応点を作る。つなぎ目の前後では、そのままの速さで進む。 */
export function anchors(q, rows, a, b, s, cuts, beat) {
  const P = [a, ...rows, b], an = [[a, beat]]; for (let i = 1; i < P.length; i++) { const x0 = q.p[i - 1], x1 = q.p[i], len = (P[i] - P[i - 1]) / s, loss = x1 - x0 - len; if (loss > 0.13) { let cs = cuts.filter((c) => c > P[i - 1] + 2 && c < P[i] - 2); if (!cs.length) cs = [(P[i - 1] + P[i]) / 2]; let x = x0, r = P[i - 1]; for (const c of cs) { x += (c - r) / s; an.push([c - 0.01, beat + x / 4]); x += loss / cs.length; an.push([c + 0.01, beat + x / 4]); r = c; } } an.push([P[i], beat + x1 / 4]); } return an;
}
/** 帯(strip)の行→拍の対応を直す。戻り値の fixes には、小節ごとの候補が入る。 */
export function repairTime(st, tm, E, M, { limit = 0.8 } = {}) {
  const s = (tm.U * st.f) / 4, fixes = []; for (const o of tm.odd) {
    if (-o.off * st.f < s * limit) continue; const a = st.rowOf(o.an[0][0]), b = st.rowOf(o.an[o.an.length - 1][0]); let R = []; for (const pass of [0, 1]) { R = []; for (const m of M) { if (m.r < a + 5 || m.r > b - 5 || m.k === 'g' || m.haze || m.thin) continue; if (m.k === 'l' && (!pass || m.v < 0.2)) continue; const p = R[R.length - 1]; if (p !== undefined && m.r - p < 3.5) { R[R.length - 1] = (p + m.r) / 2; continue; } R.push(m.r); } if (R.length >= 3) break; }
    const cuts = findCuts(E, Math.round(a), Math.round(b)).filter((c) => c.j < 14 && !M.some((m) => m.k !== 'g' && Math.abs(m.r - c.r) < (m.k === 'n' ? (m.dir ? 18 : 8) : 5))).map((c) => c.r), L = assign(R, a, b, s, o.n * 4, cuts); if (!L.length) continue;
    fixes.push({ bar: o.bar, beat: o.beat, n: o.n, a, b, rows: R, cuts, list: L.map((q) => ({ cost: q.c, pos: q.p.map((v) => v / 4), an: anchors(q, R, a, b, s, cuts, o.beat) })), use: 0 }); }
  return fixes;
}
/** 行ごとの拍の表。fixes の use 番目の候補を使う。 */
export function rowTable(st, tm, fixes) {
  const { N } = st, T = new Float32Array(N + 2); for (let r = 0; r < N + 2; r++) T[r] = tm.toBeat(st.rOf(r)); for (const f of fixes) { const an = f.list[f.use].an; let i = 0; for (let r = Math.ceil(f.a); r <= Math.floor(f.b) && r < N + 2; r++) { while (i < an.length - 2 && an[i + 1][0] <= r) i++; const p = an[i], q = an[i + 1]; T[r] = p[1] + ((r - p[0]) / Math.max(1e-6, q[0] - p[0])) * (q[1] - p[1]); } } return T;
}

/**
 * 明るい帯が重なっていて白い線が見えない所の、中継点の候補。
 * 縁が整数のレーンで縦に折り返している所(曲線の頂点)が左右でそろっていれば、そこに線があるとみなす。
 */
export function hiddenRelays(st, E, T, marks, { K = 12, MG = 0.75 } = {}) {
  const { W, N, d } = st, OFF = 0.35, runs = []; for (let l = 0; l <= 12; l++) { const X = (l + MG) * K + OFF; let a = -1, miss = 0, last = -1; const put = (b) => { if (a >= 0 && b - a >= 9 && b - a <= 170) runs.push({ l, a, b }); a = -1; }; for (let r = 1; r < N - 1; r++) { const hit = (E.list[r] || []).some((e) => Math.abs(e.x - X) < 1.5); if (hit) { if (a < 0) a = r; last = r; miss = 0; } else if (a >= 0 && ++miss > 3) put(last); } put(last); }
  const lo = (r, x) => { const j = (r * W + x) * 3; return Math.min(d[j], d[j + 1], d[j + 2]); }, out = [], rows = []; { let r = 1; const step = 1 / 24; for (let q = Math.ceil(T[1] / step); r < N - 1; q++) { const b = q * step; while (r < N - 1 && T[r] < b) r++; if (q % 2 === 0 || q % 3 === 0) rows.push(r + 0.5); } }
  for (const r of rows) { if (marks.some((m) => m.k !== 'g' && Math.abs(m.r - r) < 5)) continue; const on = runs.filter((u) => u.a + 2 <= r && u.b - 2 >= r).map((u) => u.l).sort((a, b) => a - b); if (on.length < 2) continue; for (let i = 0; i < on.length; i++) for (let j = i + 1; j < on.length; j++) { const a = Math.round((on[i] + MG) * K) + 3, b = Math.round((on[j] + MG) * K) - 3; let n = 0, k = 0; for (let x = a; x <= b; x++) { n++; if (lo(Math.round(r), x) >= 198) k++; } if (n && k > n * 0.8) out.push({ k: 'l', t: 9, r, x0: on[i], x1: on[j], v: 0, tilt: 0, virt: true, on: null, raw: [on[i], on[j]] }); } }
  // 縁が左右とも同じ行で折れ曲がっている所(ぎざぎざの谷や山)。線が帯の色にまぎれて見えないときに使う
  const near = (r, x, w) => { let b = null; for (const e of E.list[r] || []) if (Math.abs(e.x - x) < w && (!b || Math.abs(e.x - x) < Math.abs(b.x - x))) b = e; return b; }, turn = new Map(), AR = marks.filter((m) => m.dir), arw = (r, l) => AR.some((m) => r - m.r > -6 && r - m.r < 18 && l >= m.x0 - 0.5 && l <= m.x1 + 0.5); for (let r = 7; r < N - 7; r++) for (let l = 0; l <= 12; l++) { const X = (l + MG) * K + OFF; if (!near(r, X, 2) && !near(r - 1, X, 2) && !near(r + 1, X, 2)) continue; if (arw(r, l)) continue; for (const g of [-1, 1]) if ([2, 3, 4, 5].some((k) => [r + k, r - k].every((q) => { const e = near(q, X + g * 6, 4.4); return e && (e.x - X) * g > 1.6; }))) { const k = turn.get(r) || turn.set(r, []).get(r); k.push([l, g]); } }
  const ks = [...turn.keys()].sort((p, q) => p - q), U = (T[N - 2] - T[2]) / (N - 4); let g0 = []; const flush = () => { if (!g0.length) return; const n = Math.max(...g0.map((y) => turn.get(y).length)), G = g0.filter((y) => turn.get(y).length === n), y = G[G.length >> 1], V = turn.get(y); g0 = []; if (V.length < 2) return;
    let r = y + 0.5, d = 9; for (const st2 of [32, 24]) { const w = Math.round(T[y] * st2) / st2, k = (w - T[y]) / Math.max(1e-6, (T[y + 3] - T[y - 3]) / 6 || U); if (Math.abs(k) < Math.abs(d)) d = k; } if (Math.abs(d) > 2.3) return; r += d;
    if (marks.some((m) => m.k !== 'g' && Math.abs(m.r - r) < 4.5) || out.some((m) => Math.abs(m.r - r) < 4.5)) return; for (const [p, g] of V) for (const [q, h] of V) if (q - p >= 1 && q - p <= 8 && g === -h) out.push({ k: 'l', t: 9, r, x0: p, x1: q, v: 0, tilt: 0, virt: true, on: null, raw: [p, q] }); };
  for (const y of ks) { if (g0.length && y - g0[g0.length - 1] > 1) flush(); g0.push(y); } flush();
  return out;
}
