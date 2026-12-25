// 譜面画像 → 譜面データ。画素の配列だけを受け取るので、画面の外(Worker)でも動く。
import { luma, findColumns, findRows, findLines, twice } from './layout.js';
import { timeMap, snapBeat } from './time.js';
import { K, makeStrip, MG } from './strip.js';
import { coverMask, findGems, findHaze, findNotes, hiddenFlicks, findRelays, findSeams } from './marks.js';
import { buildMarks, splitTraces } from './build.js';
import { clean, edgeMap } from './edges.js';
import { hiddenRelays, repairTime, rowTable } from './repair.js';
import { at, clusters, explore, improve, links, prepare, regions, solve } from './solve.js';

import { TICK } from './ticks.js';
export { TICK };
const NAME = ['tap', 'crit', 'flick', 'green', 'trace', 'traceC'];

/** 画像を1本の帯に直し、印と縁を拾うところまで。 */
export function read(im, { lanes = 12, beats = 4, sigs = null, step = () => {} } = {}) {
  step('列とレーンを探しています', 0.03); const src = im; let G = luma(im), cols = null, up = 1, bad = null; try { cols = findColumns(im, G, lanes); } catch (e) { bad = e; }
  // レーンの幅が狭い(縮小された)画像は、2倍にしてから読む
  if (im.w * im.h < 9e6) { const im2 = twice(im), G2 = luma(im2); let c2 = null; try { c2 = findColumns(im2, G2, lanes); } catch { /* 元の大きさで読む */ } if (c2 && c2.score > 0.2 && c2.L < 19) { im = im2; G = G2; cols = c2; up = 2; } }
  if (!cols || cols.score < 0.2) throw bad || new Error('レーンの線が見つかりませんでした。'); const rows = findRows(im, G, cols), Q = findLines(im, G, cols, rows), tm = timeMap(Q, { beats, sigs });
  step('ノーツを読んでいます', 0.1); const st = makeStrip(im, cols, rows, tm), raw = findNotes(st), notes = splitTraces(st, raw), bl = tm.bars.map((b) => st.rowOf(b.r)); let rel = findRelays(st, notes, bl); const hid = hiddenFlicks(st, notes, rel); if (hid.length) { for (let i = notes.length - 1; i >= 0; i--) { const q = notes[i]; if (q.t >= 4 && hid.some((m) => q.r - m.r > 2 && q.r - m.r < 17 && q.x0 >= m.x0 - 0.3 && q.x1 <= m.x1 + 0.3)) notes.splice(i, 1); } notes.push(...hid); notes.sort((a, b) => a.r - b.r || a.x0 - b.x0); rel = findRelays(st, notes, bl); }
  for (const m of notes) if (m.t < 4) for (const l of rel) if (Math.abs(l.r - m.r) < 3.7 && l.x0 <= m.x0 + 0.3 && l.x1 >= m.x1 - 0.3) l.r = m.r; // ノーツに重なる線は、ノーツと同じ時刻にそろえる
  step('粒と中継点を読んでいます', 0.2);
  const gems = findGems(st, notes), seams = findSeams(st, notes, rel, gems).map((s) => ({ ...s, v: 0.2, k: 3, tilt: 0, seam: true })), hz = findHaze(st, notes), M = buildMarks(st, notes, [...rel, ...hz, ...seams], gems);
  step('帯の縁を読んでいます', 0.28); const c = clean(st), mask = coverMask(st, M.filter((m) => m.k === 'n' || m.k === 't'), { gems }), E = edgeMap(st, c, mask), fixes = repairTime(st, tm, E, M);
  return { im: { w: src.w, h: src.h }, up, cols, rows, tm, st, M, gems, c, mask, E, fixes, beats, lanes };
}
/** 時間の表をもとに、帯のつなぎ方を解く。from..to(拍)を指定すると、その範囲だけ。 */
export function connect(X, { step = () => {}, range = null } = {}) {
  const { st, tm, M, E, mask, c, fixes } = X, T = rowTable(st, tm, fixes), odd = (t) => tm.odd.some((o) => t > o.beat - 0.01 && t < o.beat + o.n + 0.01);
  let N = [...M, ...hiddenRelays(st, E, T, M)].sort((a, b) => a.r - b.r || a.x0 - b.x0); if (range) N = N.filter((m) => { const t = T[Math.round(m.r)]; return t > range[0] - 0.03 && t < range[1] + 0.03; }); N = N.map((m) => ({ ...m })); for (const m of N) if (m.on) m.on = N.find((q) => q.k !== 'l' && q.r === m.on.r && q.x0 === m.on.x0) || null;
  const C = clusters(st, N, T, mask, { rows: tm.U * st.f, rough: odd }); step('帯の候補を出しています', 0.34); const LK = links(st, E, mask, T, C); step('帯の候補を出しています', 0.44); const { L, S, all } = prepare(st, c, E, mask, T, C, LK), R = regions(C, L), out = []; const w = R.map(([a, b]) => (b - a) ** 1.3 + 0.2), W = w.reduce((s, v) => s + v, 0); let d = 0;
  R.forEach(([a, b], i) => { let r = solve(st, C, L, S, T, { from: a, to: b }); let alts = []; if (b - a > 1) { r = improve(st, C, all, S, T, r, { from: a, to: b }); const e = explore(st, C, all, S, T, r, { from: a, to: b, max: Math.min(30, 4 + (b - a) * 2) }); r = e.sol; alts = e.alts; } out.push({ ...r, a, b, alts }); d += w[i]; if (i % 8 === 0 || w[i] > W * 0.03) step('帯のつながりを解いています', 0.46 + (0.4 * d) / W); });
  for (const r of out) { r.chains = tidy(r.chains, C); for (const q of r.alts || []) q.chains = tidy(q.chains, C); } const Y = { T, C, L, S, all, R, out }; retime(X, Y); return Y;
}
/** つなぎ方の仕上げ。見た目が同じになるつなぎ方が2通りあるときに、自然なほうを選ぶ。 */
function tidy(chains, C) {
  const out = chains.map((h) => ({ m: h.m, ls: [...h.ls] })), nr = (a, b) => Math.abs(a - b) < 0.3, D = { l: [1, 1], i: [0, 2], o: [2, 0] }, hid = (g) => !g.note && !g.inner;
  const slope = (l, end) => [l.b0 - l.a0, l.b1 - l.a1].map((d) => (d / Math.max(1e-6, C[l.j].t - C[l.i].t)) * D[l.e][end]), kink = (p, n) => { const a = slope(p, 1), b = slope(n, 0); return Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]); }, better = (a, b) => a < b * 0.6 && b - a > 1.5;
  // 同じ色の帯2本が同じ場所で出会い、片方だけが先へ続く所: 折れ曲がらずに続くほうを先へつなぐ
  for (const q of out) { const z = q.ls[q.ls.length - 1]; if (!hid(z.nz)) continue; for (const p of out) { if (p === q || p.m !== q.m) continue; const i = p.ls.findIndex((l) => l.i === z.j && nr(l.a0, z.b0) && nr(l.a1, z.b1)), u = p.ls[i - 1]; if (i < 1 || !nr(u.b0, z.b0) || !nr(u.b1, z.b1) || !better(kink(z, p.ls[i]), kink(u, p.ls[i]))) continue; q.ls.push(...p.ls.splice(i)); break; } }
  for (const q of out) { const f = q.ls[0]; if (!hid(f.na)) continue; for (const p of out) { if (p === q || p.m !== q.m) continue; const i = p.ls.findIndex((l) => l.i === f.i && nr(l.a0, f.a0) && nr(l.a1, f.a1)), u = p.ls[i - 1]; if (i < 1 || !nr(u.b0, f.a0) || !nr(u.b1, f.a1) || !better(kink(u, f), kink(u, p.ls[i]))) continue; const tail = p.ls.splice(i); p.ls.push(...q.ls.splice(0)); q.ls.push(...tail); break; } }
  // ノーツから出たガイドの先が、始点の見えない同じ色のスライドになっている所は、はじめから1本のスライド(終わりの側も同じ)
  for (const g of out) { if (g.m < 2) continue; const F = g.ls[0], Z = g.ls[g.ls.length - 1], h = F.na.note?.m, t = Z.nz.note?.m, used = (m) => out.some((q) => q.m < 2 && (q.ls[0].na.note?.m === m || q.ls[q.ls.length - 1].nz.note?.m === m));
    if (h && (h.t === 3 || (h.t === 1 && !h.dir)) && !used(h)) { const s = out.find((q) => q.m === g.m - 2 && q.ls[0].i === Z.j && nr(q.ls[0].a0, Z.b0) && nr(q.ls[0].a1, Z.b1) && hid(q.ls[0].na)); if (s) { s.ls.unshift(...g.ls.splice(0)); continue; } }
    if (t && t.t !== 0 && t.t !== 3 && !used(t)) { const s = out.find((q) => { const z = q.ls[q.ls.length - 1]; return q.m === g.m - 2 && z && z.j === F.i && nr(z.b0, F.a0) && nr(z.b1, F.a1) && hid(z.nz); }); if (s) s.ls.push(...g.ls.splice(0)); } }
  return out.filter((h) => h.ls.length);
}
/** 時間を、よくある割り方にそろえる。欠けた小節の割り当てを変えたときも、ここだけやり直せばよい。 */
export function retime(X, Y) {
  const { tm, st, fixes } = X, { C } = Y; Y.T = rowTable(st, tm, fixes);
  for (const q of C) { let t = null; for (const f of fixes) { const L2 = f.list[f.use]; f.rows.forEach((r, i) => { if (Math.abs(r - q.r) < 3) t = f.beat + L2.pos[i + 1]; }); } if (t === null) { const v = Y.T[Math.round(q.r)], b = Math.floor(v + 1e-3), m = Math.floor(b / X.beats) * X.beats, s = snapBeat(v - m, tm.U * st.f); t = m + s.q; } q.tick = Math.max(0, Math.round(t * TICK)); }
  // 近すぎて同じ時刻になった2つは、ノーツのあるほうを正しい位置に残し、もう片方をずらす
  for (let i = 1; i < C.length; i++) { const a = C[i - 1], b = C[i]; if (b.tick > a.tick || b.r - a.r <= 3.4) continue; const d = Math.max(1, Math.round((Y.T[Math.round(b.r)] - Y.T[Math.round(a.r)]) * TICK)); if (b.notes.length && !a.notes.length && b.tick - d > (C[i - 2]?.tick ?? -1)) a.tick = b.tick - d; else b.tick = a.tick + d; }
}

const V = { l: 'linear', i: 'in', o: 'out' }, DIR = { l: -135, r: -45 };
/** 段々に細くなって消える帯の、いちばん上の段。1レーン幅の短い段は線として拾えないので、終わりのすぐ上を見て足す。 */
function tread(Z, C, T, X, busy) {
  const a = Math.round(Z.b0), b = Math.round(Z.b1); if (b - a < 2 || Math.abs(a - Z.b0) > 0.1 || Math.abs(b - Z.b1) > 0.1) return null; const { W, N, d } = X.st, y = Math.round(C[Z.j].r - 0.5), U = [];
  for (let u = a; u < b; u++) { const x = Math.round((u + 0.5 + MG) * K), lit = (r) => { let v = 0; for (let e = -2; e <= 2; e++) { const j = (r * W + x + e) * 3; v += Math.max(d[j], d[j + 1], d[j + 2]); } return v / 5; }; let k = 0; while (k < 22 && y + 3 + k < N - 4 && lit(y + 3 + k) > 95) k++; if (k < 22 && lit(y + 5 + k) > 45) return null; U.push(k); }
  const m = Math.max(...U); if (m < 3 || m > 20) return null; const on = U.map((k) => k >= m - 1), i = on.indexOf(true), j = on.lastIndexOf(true); if (j - i + 1 === U.length || (i > 0 && j < U.length - 1) || U.some((k, q) => (on[q] ? q < i || q > j : k > 1))) return null;
  for (let u = a + i; u <= a + j; u++) if (busy(y + 5, u + 0.5)) return null; const U1 = X.tm.U * X.st.f, v = T[Math.min(T.length - 1, y + 3 + m)], g = Math.floor(v / X.beats) * X.beats, same = 2 * C[Z.j].tick - C[Z.i].tick, t = Math.abs(v - same / TICK) * U1 < 3.4 ? same : Math.round((g + snapBeat(v - g, U1).q) * TICK); /* 前の段と同じ高さなら、それに合わせる */ return t > C[Z.j].tick ? { t, x0: a + i, x1: a + j + 1 } : null;
}
/** 1本のつながりを、譜面の部品にする。used には、始まりと終わりに使ったノーツを入れる。 */
export function chainObject(h, C, T, X, used, busy = () => false, own = (m) => m) {
  const slide = h.m < 2, P = [], add = (c, x0, x1, e, extra = {}) => P.push({ t: c.tick, x: x0, w: x1 - x0, e, ...extra }), F = h.ls[0], Z = h.ls[h.ls.length - 1], hm = slide ? F.na.note?.m || own(F.na.inner, h) || h.hm : null, tm = slide ? Z.nz.note?.m || own(Z.nz.inner, h) || h.tm : null, seen = (c, x0, x1) => slide && c.gems.some((g) => Math.abs(g.q - (x0 + x1) / 2) < 0.3);
  if (hm && !F.na.note) add(C[F.i], hm.x0, hm.x1, 'linear'); h.ls.forEach((l, i) => { const p = h.ls[i - 1]; if (p && (p.b0 !== l.a0 || p.b1 !== l.a1)) add(C[l.i], p.b0, p.b1, 'linear', { shape: true }); add(C[l.i], l.a0, l.a1, V[l.e], { shape: !seen(C[l.i], l.a0, l.a1) });
    // 帯の途中に乗っている粒
    if (slide) for (let k = l.i + 1; k < l.j; k++) for (const g of C[k].gems) { const x0 = at(l, C, T, C[k].r - 0.5, 0), x1 = at(l, C, T, C[k].r - 0.5, 1); if (Math.abs((x0 + x1) / 2 - g.q) < 0.45) P.push({ t: C[k].tick, x: x0, w: x1 - x0, on: true }); } }); add(C[Z.j], Z.b0, Z.b1, 'linear', { shape: true }); if (tm && !Z.nz.note) add(C[Z.j], tm.x0, tm.x1, 'linear'); if (!tm) { const q = tread(Z, C, T, X, busy); if (q) for (const t of [C[Z.j].tick, q.t]) P.push({ t, x: q.x0, w: q.x1 - q.x0, e: 'linear', shape: true }); }
  const n = P[0], o = { k: slide ? (h.m ? 'slideC' : 'slide') : h.m === 2 ? 'guide' : 'guideY', t: n.t, x: n.x, w: n.w }; if (n.e !== 'linear') o.e = n.e; o.p = P.slice(1).map((q, i, a) => ({ t: q.t, x: Math.round(q.x * 1000) / 1000, w: Math.round(q.w * 1000) / 1000, ...(q.e && q.e !== 'linear' ? { e: q.e } : {}), ...(i === a.length - 1 ? {} : q.on ? { k: 'on' } : q.shape ? { k: 'shape' } : {}) }));
  // 帯の端に粒があれば、色が帯にまぎれて見えなかった細いノーツ
  const thin = (c, x0, x1) => { if (!seen(c, x0, x1)) return '-'; const { W, d } = X.st, y = Math.round(c.r - 0.5), v = [0, 0]; for (let x = Math.round((x0 + 0.25 + MG) * K); x < Math.round((x1 - 0.25 + MG) * K); x++) { const j = (y * W + x) * 3; v[0] += d[j + 1] - d[j]; v[1] += d[j] - d[j + 2]; } return v[0] > v[1] ? 'trace' : 'traceC'; };
  if (slide) { if (hm) { used.add(hm.id); if (hm.t === 4) o.h = 'trace'; else if (hm.t === 5) o.h = 'traceC'; else if (hm.t === 1 && !h.m) o.h = 'crit'; else if (hm.t === 3 && h.m) o.h = 'slide'; } else o.h = thin(C[F.i], F.a0, F.a1); if (tm) { used.add(tm.id); const z = tm.t === 4 ? 'trace' : tm.t === 5 ? 'traceC' : tm.t === 2 ? 'flick' : tm.t === 1 ? (tm.dir ? 'flickC' : h.m ? '' : 'endC') : ''; if (z) o.z = z; if (DIR[tm.dir]) o.v = { dir: DIR[tm.dir] }; } else o.z = thin(C[Z.j], Z.b0, Z.b1); }
  return o;
}
/** 帯につながらなかったノーツ。 */
export const single = (m, c) => { const o = { k: m.t === 3 ? 'tap' : m.t === 1 && m.dir ? 'flickC' : m.t === 5 && m.dir ? 'traceFC' : NAME[m.t], t: c.tick, x: m.x0, w: m.x1 - m.x0 }; if (DIR[m.dir]) o.v = { dir: DIR[m.dir] }; return o; };

/** 解いた結果を、譜面の部品と「確かめてほしい所」にまとめる。 */
export function assemble(X, Y) {
  const { C, T, S, out } = Y, used = new Set(), taken = new Set(); for (const r of out) for (const h of r.chains) if (h.m < 2) { const F = h.ls[0], Z = h.ls[h.ls.length - 1]; for (const m of [F.na.note?.m || F.na.inner, Z.nz.note?.m || Z.nz.inner]) if (m) taken.add(m.id); }
  // 帯の端がノーツより広い(同じ時間に幅が変わる)もの: 重なっているノーツを始まりや終わりにする
  const fits = (h, end, m) => (h.m ? (end ? m.t === 1 || m.t === 5 || m.t === 2 : (m.t === 1 && !m.dir) || m.t === 5) : end ? m.t !== 0 : m.t === 3 || m.t === 4), hop = (h, end, c, x0, x1) => { let b = null, bv = 0; for (const m of c.notes) { if (taken.has(m.id) || !fits(h, end, m)) continue; const o = Math.min(m.x1, x1) - Math.max(m.x0, x0), v = o / Math.min(m.x1 - m.x0, x1 - x0); if (v > 0.74 && v > bv) { b = m; bv = v; } } if (b) taken.add(b.id); return b; };
  for (const r of out) for (const h of r.chains) if (h.m < 2) { const F = h.ls[0], Z = h.ls[h.ls.length - 1]; h.hm = h.tm = null; if (!F.na.note && !F.na.inner) h.hm = hop(h, false, C[F.i], F.a0, F.a1); if (!Z.nz.note && !Z.nz.inner) h.tm = hop(h, true, C[Z.j], Z.b0, Z.b1); }
  const all = out.flatMap((r) => r.chains.flatMap((h) => h.ls)), claim = new Map(), own = (m, h) => (m && (claim.get(m.id) || h) === h ? m : null); for (const r of out) for (const h of r.chains) if (h.m < 2) for (const m of [h.ls[0].na.note?.m, h.ls[h.ls.length - 1].nz.note?.m]) if (m && !claim.has(m.id)) claim.set(m.id, h); // ぴったり同じ幅の帯を優先する
  const busy = (r, x) => all.some((l) => C[l.i].r < r && C[l.j].r > r && at(l, C, T, r, 0) < x && at(l, C, T, r, 1) > x); const chains = out.flatMap((r, ri) => r.chains.map((h) => ({ h, ri }))), objs = chains.map(({ h, ri }, id) => ({ id, ri, i0: h.ls[0].i, i1: h.ls[h.ls.length - 1].j, key: h.ls.map((l) => l.id).join('-') + ':' + h.m, o: chainObject(h, C, T, X, used, busy, own), low: Math.min(...h.ls.map((l) => (l.near ? 1 : l.s))), top: Math.max(...h.ls.map((l) => l.cost)) })), lone = [], notes = []; for (const c of C) for (const m of c.notes) if (!used.has(m.id)) { notes.push({ ...single(m, c), id: m.id }); if (m.t === 3) lone.push({ c, m }); }
  // 説明できずに残った縁
  const left = []; for (const r of out) { for (let k = r.a; k < r.b; k++) { const s = S[k]; if (!s.it.length) continue; const u = new Uint32Array(s.W); for (const l of r.use) { const b = l.ev.get(k); if (b) for (let i = 0; i < u.length; i++) u[i] |= b[i]; } let v = 0; for (let i = 0; i < s.it.length; i++) if (!((u[i >> 5] >>> (i & 31)) & 1)) v += s.it[i].w; const len = C[k + 1].r - C[k].r; if (v > 24 && v / len > 0.75) left.push({ k, v }); } }
  return { objs, notes, lone, left };
}

/* ---------- 1つに絞れない所 ---------- */
/** 帯のつながりを「線と、その次の線」の表にする。候補を選んだときは、この表を少しだけ書き換える。 */
export function graph(chains) { const g = new Map(); for (const h of chains) { let last = null; for (const l of h.ls) { let k = `${l.id}:${h.m}`; while (g.has(k)) k += "'"; g.set(k, { l, m: h.m, nx: null }); if (last) g.get(last).nx = k; last = k; } } return g; }
const change = (A, B) => ({ del: [...A.keys()].filter((k) => !B.has(k)), add: [...B].filter(([k]) => !A.has(k)), nx: [...B].filter(([k, q]) => !A.has(k) || A.get(k).nx !== q.nx).map(([k, q]) => [k, q.nx]) });
const patch = (G, d) => { for (const k of d.del) G.delete(k); for (const [k, q] of d.add) G.set(k, { ...q }); for (const [k, s] of d.nx) if (G.has(k)) G.get(k).nx = s; return G; };
const copy = (G) => new Map([...G].map(([k, q]) => [k, { ...q }]));
/** 表からつながりに戻す。先の線が入れ替わっていたら、同じ場所から始まる同じ種類の線につなぐ。 */
export function toChains(G) {
  const has = new Set(); for (const q of G.values()) if (q.nx && G.has(q.nx)) { if (has.has(q.nx)) q.nx = null; else has.add(q.nx); }
  for (const [k, q] of G) if (!q.nx || !G.has(q.nx)) { const cut = q.nx; q.nx = null; if (!cut) continue; let b = null, bv = 0.7; for (const [k2, z] of G) if (k2 !== k && !has.has(k2) && z.m === q.m && z.l.i === q.l.j) { const v = (Math.min(z.l.a1, q.l.b1) - Math.max(z.l.a0, q.l.b0)) / Math.max(0.1, Math.max(z.l.a1, q.l.b1) - Math.min(z.l.a0, q.l.b0)); if (v > bv) { b = k2; bv = v; } } if (b) { q.nx = b; has.add(b); } }
  const out = []; for (const [k, q] of G) if (!has.has(k)) { const ls = []; for (let c = q, n = 0; c && n < 9999; c = c.nx ? G.get(c.nx) : null, n++) ls.push(c.l); out.push({ m: q.m, ls }); } return out.sort((a, b) => a.ls[0].i - b.ls[0].i || a.ls[0].a0 - b.ls[0].a0 || a.m - b.m);
}
/** 2組の帯の見た目の違い(レーン×拍)。ごく細かい所の進み方のような、見てもわからない差を除くため。 */
function unlike(C, T, a, b) {
  const all = [...a, ...b], t0 = Math.min(...all.map((l) => C[l.i].t)), t1 = Math.max(...all.map((l) => C[l.j].t)), n = Math.max(8, Math.min(80, Math.ceil((t1 - t0) * 64))); let v = 0; for (let i = 0; i < n; i++) { const t = t0 + ((t1 - t0) * (i + 0.5)) / n, E = [a, b].map((g) => [0, 1].map((z) => g.filter((l) => C[l.i].t < t && C[l.j].t > t).map((l) => { const A = C[l.i], B = C[l.j], r = A.r + ((B.r - A.r) * (t - A.t)) / (B.t - A.t); return at(l, C, T, r - 0.5, z); }).sort((p, q) => p - q))); if (E[0][0].length !== E[1][0].length) { v += 1; continue; } for (const z of [0, 1]) E[0][z].forEach((x, q) => { v += Math.abs(x - E[1][z][q]); }); } return (v / n) * (t1 - t0);
}
/** 線の色(スライドかガイドか、緑か黄か)だけが違うかどうか。 */
const recolor = (d) => { const f = (k) => k.split(':')[0], a = d.del.map(f).sort().join(), b = d.add.map(([k]) => f(k)).sort().join(); return a === b; };

/** 迷う所・読み切れなかった所の一覧。opts[0] がいま採用している答え。 */
export function doubts(X, Y, A) {
  const { C, out } = Y, spots = [], touch = (a, b) => a.some((k) => b.includes(k)), span = (L) => [Math.min(...L.map((l) => l.i)), Math.max(...L.map((l) => l.j))];
  out.forEach((r, ri) => {
    const base = graph(r.chains), got = []; for (const alt of r.alts || []) {
      const d = change(base, graph(alt.chains)), L = [...d.del.map((k) => [k, base.get(k).l, 0]), ...d.add.map(([k, q]) => [k, q.l, 1])].sort((a, b) => a[1].i - b[1].i); let g = null; const parts = []; for (const q of L) { if (g && q[1].i < g.end) { g.q.push(q); g.end = Math.max(g.end, q[1].j); } else parts.push((g = { q: [q], end: q[1].j })); }
      for (const p of parts) { const ks = p.q.map((q) => q[0]), e = { del: ks.filter((k, i) => !p.q[i][2]), add: d.add.filter(([k]) => ks.includes(k)), nx: d.nx.filter(([k, s]) => ks.includes(k) || ks.includes(s) || ks.includes(base.get(k)?.nx)) }, key = [...ks].sort().join(); if (got.some((o) => o.key === key)) continue; const A0 = p.q.filter((q) => !q[2]).map((q) => q[1]), A1 = p.q.filter((q) => q[2]).map((q) => q[1]), hue = recolor(e), df = hue ? 1 : unlike(C, Y.T, A0, A1); if (df < 0.05) continue; const [i, j] = span(p.q.map((q) => q[1])); got.push({ key, ks, e, d: Math.max(0, alt.cost - r.cost) / parts.length, i, j, hue }); } }
    got.sort((a, b) => a.d - b.d); const mine = []; for (const o of got) { const hit = mine.filter((s) => s.opts.some((q) => touch(q.ks, o.ks))); if (hit.length > 1 || (hit.length && hit[0].opts.length >= 3)) continue; if (hit.length) { hit[0].opts.push(o); hit[0].i = Math.min(hit[0].i, o.i); hit[0].j = Math.max(hit[0].j, o.j); } else mine.push({ kind: 'choice', ri, i: o.i, j: o.j, opts: [o] }); }
    spots.push(...mine);
    // 同じ場所を通る同じ色のスライド2本は、交わるのか、はね返るのかが画像からは決められない
    const inn = new Map(), start = new Map(); for (const [k, q] of base) if (q.m < 2) { const a = `${q.l.j},${q.l.b0},${q.l.b1},${q.m}`, b = `${q.l.i},${q.l.a0},${q.l.a1},${q.m}`; (inn.get(a) || inn.set(a, []).get(a)).push(k); (start.get(b) || start.set(b, []).get(b)).push(k); }
    for (const [a, g] of inn) { if (g.length !== 2) continue; const [p, q] = g.map((k) => base.get(k)), s = [p.nx, q.nx]; if (!s[0] || !s[1] || !base.has(s[0]) || !base.has(s[1])) continue; const [u, v] = s.map((k) => base.get(k)), same = (x, y, e) => Math.abs(x[e + '0'] - y[e + '0']) < 0.3 && Math.abs(x[e + '1'] - y[e + '1']) < 0.3; if (u.l.i !== p.l.j || v.l.i !== p.l.j || (same(p.l, q.l, 'a') && p.l.i === q.l.i) || (same(u.l, v.l, 'b') && u.l.j === v.l.j)) continue; const e = { del: [], add: [], nx: [[g[0], s[1]], [g[1], s[0]]] }; spots.push({ kind: 'pair', ri, i: Math.max(p.l.i, q.l.i), j: Math.min(u.l.j, v.l.j), at: C[p.l.j].tick, opts: [{ key: a, ks: [...g, ...s], e, d: 0 }] }); }
  });
  for (const s of spots) { const base = graph(out[s.ri].chains), L = (G, chg) => [...G].filter(([, q]) => q.l.i < s.j && q.l.j > s.i).map(([k, q]) => ({ l: q.l, m: q.m, c: chg.has(k) })), all = new Set(s.opts.flatMap((o) => o.e.del)); s.opts = [{ d: 0, e: null, seg: L(base, all) }, ...s.opts.map((o) => { const G = patch(copy(base), o.e); return { d: o.d, e: o.e, hue: o.hue, seg: L(G, new Set(o.e.add.map((q) => q[0]))) }; })]; if (s.kind === 'pair') s.opts.forEach((o, n) => { const G = n ? patch(copy(base), o.e) : base; o.way = [...G].filter(([k, q]) => q.nx && G.has(q.nx) && Math.abs(C[q.l.j].tick - s.at) < 1 && s.opts[1].e.nx.some(([z]) => z === k)).map(([, q]) => [q.l, G.get(q.nx).l]); }); }
  X.fixes.forEach((f, n) => spots.push({ kind: 'cut', fix: n, b0: f.beat, b1: f.beat + f.n, bar: f.bar, opts: f.list.map((q) => ({ pos: q.pos })), first: f.use }));
  // 読み切れなかった縁(近いものはまとめる)
  let g = null; for (const l of A.left) { if (g && C[l.k].t - C[g.j].t <= 0.5) { g.j = l.k + 1; g.v += l.v; } else spots.push((g = { kind: 'left', i: l.k, j: l.k + 1, v: l.v, opts: [] })); }
  for (const q of A.lone) { const k = C.indexOf(q.c); spots.push({ kind: 'lone', i: k, j: k, note: q.m.id, opts: [{ as: 'slide' }, { as: 'tap' }, { as: 'trace' }] }); }
  C.forEach((c, k) => { for (const m of c.notes) if (m.arrow !== undefined && m.t !== 0 && m.t !== 3 && m.t !== 4 && ((m.t !== 2 && m.arrow > 0.6 && m.arrow < 0.8) || (m.dir && m.arrow2 < 0.05))) spots.push({ kind: 'arrow', i: k, j: k, note: m.id, opts: [m.dir || '-', ...['u', 'l', 'r', ...(m.t === 2 ? [] : ['-'])].filter((d) => d !== (m.dir || '-'))].map((d) => ({ dir: d })) }); });
  const T0 = (s) => (s.kind === 'cut' ? s.b0 * TICK : C[s.i].tick); return spots.sort((a, b) => T0(a) - T0(b)).map((s, id) => ({ ...s, id }));
}

/** 選んだ候補を反映した譜面を作る。pick = {迷う所の番号: 候補の番号}。 */
export function answer(X, Y, spots = [], pick = {}) {
  for (const s of spots) if (s.kind === 'cut') X.fixes[s.fix].use = pick[s.id] ?? s.first; retime(X, Y); const use = (s) => (pick[s.id] > 0 ? s.opts[pick[s.id]] : null), hit = spots.filter((s) => (s.kind === 'choice' || s.kind === 'pair') && use(s)), out = hit.length ? Y.out.map((r, ri) => { const h = hit.filter((s) => s.ri === ri); if (!h.length) return r; const G = copy(graph(r.chains)); for (const s of h) patch(G, use(s).e); return { ...r, chains: toChains(G) }; }) : Y.out;
  const back = []; for (const s of spots) if (s.kind === 'arrow' && use(s)) for (const m of Y.C[s.i].notes) if (m.id === s.note) { back.push([m, m.dir]); m.dir = use(s).dir === '-' ? '' : use(s).dir; }
  const A = assemble(X, { ...Y, out }), lone = new Map(spots.filter((s) => s.kind === 'lone').map((s) => [s.note, s.opts[pick[s.id] || 0].as])); for (const [m, d] of back) m.dir = d;
  const notes = [...A.objs.map((q) => q.o), ...A.notes.map(({ id, ...n }) => { const as = lone.get(id); if (!as || as === 'tap') return n; if (as === 'trace') return { ...n, k: 'trace' }; return { ...n, k: 'slide', p: [{ t: n.t + TICK / 32, x: n.x, w: n.w }], z: '-' }; })].sort((a, b) => a.t - b.t || a.x - b.x); return { A, notes };
}
/** 画面側に渡す形にする。 */
export function view(X, Y, spots, notes) {
  const { C } = Y, map = []; for (const c of C) { const r = X.st.rOf(c.r) / X.up, p = map[map.length - 1]; if (!p || (c.tick > p[0] && r > p[1])) map.push([c.tick, r]); }
  const seg = (q) => [C[q.l.i].tick, q.l.a0, q.l.a1, C[q.l.j].tick, q.l.b0, q.l.b1, q.l.e, q.m, q.c ? 1 : 0], tk = (s) => (s.kind === 'cut' ? [Math.round(s.b0 * TICK), Math.round(s.b1 * TICK)] : [C[s.i].tick, C[s.j].tick]);
  return { map, notes, spots: spots.map((s) => { const [t0, t1] = tk(s); return { id: s.id, kind: s.kind, t0, t1, ...(s.kind === 'choice' && s.opts.every((o) => o.seg.every((q) => !q.c || q.m > 1)) ? { deco: 1 } : {}), ...(s.bar !== undefined ? { bar: s.bar } : {}), ...(s.at !== undefined ? { at: s.at } : {}), first: s.first || 0, opts: s.opts.map((o) => ({ ...(o.d !== undefined ? { d: Math.round(o.d * 1000) / 1000 } : {}), ...(o.hue ? { hue: 1 } : {}), ...(o.seg ? { seg: o.seg.map(seg) } : {}), ...(o.way ? { way: o.way.map((w) => w.map((l) => seg({ l, m: 0 }))) } : {}), ...(o.pos ? { pos: o.pos } : {}), ...(o.as ? { as: o.as } : {}), ...(o.dir ? { dir: o.dir } : {}) })) }; }) };
}
/** 画像の中の位置(列・行)を求めるのに必要な値。 */
export const frame = (X) => { const u = X.up; return { lanes: X.lanes, beats: X.beats, bars: X.tm.bars.length, up: u, w: X.im.w, h: X.im.h, x0: X.cols.x0 / u, P: X.cols.P / u, L: X.cols.L / u, cols: X.cols.cols, y0: X.rows.y0 / u, y1: X.rows.y1 / u, len: X.tm.len / u, U: X.tm.U / u, start: X.tm.bars[0].r / u, end: (X.tm.len * X.cols.cols) / u }; };
/** 画像1枚を最後まで読む。返り値の pick(…) で、候補を選び直した譜面が得られる。 */
export function convert(im, opts = {}) {
  const X = read(im, opts), Y = connect(X, opts); (opts.step || (() => {}))('迷う所をまとめています', 0.95); const spots = doubts(X, Y, assemble(X, Y));
  const run = (pick = {}) => { const { notes } = answer(X, Y, spots, pick); return view(X, Y, spots, notes); }; return { X, Y, spots, frame: frame(X), run };
}
