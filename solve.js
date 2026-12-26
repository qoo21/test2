// 縁と白い線とノーツのすべてに筋が通る、帯のつなぎ方を探す。
import { K, MG } from './strip.js';
import { EASE } from './links.js';
import { gem } from './marks.js';
import { trace } from './edges.js';
import { snapBeat } from './time.js';

const GAP = { n: 6.2, t: 3.8, l: 2.4 };
/** 同じ高さの印をまとめる。runs は白い線のある範囲、ends はその端として見えている位置。 */
export function clusters(st, M, T, mask, { rows = 240, rough = () => false } = {}) {
  const C = []; M.forEach((m, id) => { m.id = id; const p = C[C.length - 1]; if (p && m.r - p.r0 < 2.7) { p.ms.push(m); p.r0 = Math.max(p.r0, Math.min(m.r, p.lo + 2.7)); } else C.push({ ms: [m], r0: m.r, lo: m.r }); });
  for (const c of C) { const q = c.ms.filter((m) => m.k === 'n' || m.k === 't'), l = c.ms.filter((m) => m.k === 'l'), ref = q.length ? q : l.length ? l : c.ms; c.r = ref.reduce((s, m) => s + m.r, 0) / ref.length; }
  C.forEach((c, i) => { c.i = i; const ln = c.ms.filter((m) => m.k === 'l'), nt = c.ms.filter((m) => m.k === 'n' || m.k === 't'), ref = nt.length ? nt : ln.length ? ln : c.ms; c.r = ref.reduce((s, m) => s + m.r, 0) / ref.length; const f = Math.floor(c.r - 0.5); c.t = T[f] + (T[f + 1] - T[f]) * (c.r - 0.5 - f); c.notes = nt; c.lines = ln; c.runs = [];
    const y = Math.round(c.r - 0.5), low = (x) => { let v = 0; for (const e of [-4, 4]) { const q = y + e; if (q < 0 || q >= st.N) continue; const j = (q * st.W + x) * 3; v = Math.max(v, Math.min(st.d[j], st.d[j + 1], st.d[j + 2])); } return v; };
    // 明るい所(帯が2枚重なった所)では白い線が見えないので、線の続きがあるかもしれない範囲として広げておく
    const near = (C[i - 1] && c.r - C[i - 1].r < 7.5) || (C[i + 1] && C[i + 1].r - c.r < 7.5), mn = (x, e) => { const j = ((y + e) * st.W + x) * 3; return Math.min(st.d[j], st.d[j + 1], st.d[j + 2]); }, fine = (x) => near && Math.max(mn(x, 0), mn(x, -1)) > 112 && Math.max(mn(x, 0), mn(x, -1)) - Math.min(mn(x, -2), mn(x, 2), mn(x, -3)) > 20;
    const mxx = (x, e) => { const r = y + e; if (r < 0 || r >= st.N) return 0; const j = (r * st.W + x) * 3; return Math.max(st.d[j], st.d[j + 1], st.d[j + 2]); }, cap = (x) => { const u = mxx(x, 5), v = mxx(x, -5); return (u < 40 && v > 90) || (v < 40 && u > 90); }; // 帯がそこで段になって終わる所
    const bright = (l) => { let n = 0; for (let x = Math.round((l + MG) * K) + 2; x < Math.round((l + 1 + MG) * K) - 1; x++) { const o = y * st.W + x, m = (e) => mask[o + e * st.W]; if (low(x) >= 204 || fine(x) || cap(x) || m(0) || ((m(3) === 1 || m(4) === 1) && (m(-3) === 1 || m(-4) === 1))) n++; } return n >= 5; }, P = ln.map((l) => { let a = l.x0, b = l.x1; if (!(a % 1) && !(b % 1)) { while (a > 0 && bright(a - 1)) a--; while (b < 12 && bright(b)) b++; } return { x0: a, x1: b, ls: [l] }; }).sort((p, q) => p.x0 - q.x0);
    const under = (x0, x1) => { let n = 0, h = 0; for (let x = Math.round((x0 + MG) * K) + 1; x < Math.round((x1 + MG) * K) - 1; x++) { n++; if (mask[y * st.W + x]) h++; } return h >= n * 0.9; }; // ノーツや矢印の下をくぐる線
    const pale = (x0, x1) => { let n = 0, h = 0; for (let x = Math.round((x0 + MG) * K); x < Math.round((x1 + MG) * K); x++) { n++; if (Math.max(mn(x, -1), mn(x, 0), mn(x, 1)) >= 165) h++; } return n > 0 && h >= n * 0.95; }; // 白っぽい帯の中では線が見えないので、左右の切れ端をつなぐ
    for (const l of P) { const p = c.runs[c.runs.length - 1]; if (p && (l.x0 <= p.x1 || under(p.x1, l.x0) || pale(p.x1, l.x0))) { p.x1 = Math.max(p.x1, l.x1); p.ls.push(...l.ls); } else c.runs.push({ x0: l.x0, x1: l.x1, ls: [...l.ls] }); }
    // となり合うノーツの下にすっかり隠れた線(見えないので、使うときは少し費用をかける)
    if (nt.length > 1) { const q = [...nt].sort((a, b) => a.x0 - b.x0); let g = [q[0]]; const flush = () => { if (g.length > 1) { const x0 = g[0].x0, x1 = Math.max(...g.map((m) => m.x1)); if (!c.runs.some((r) => r.x0 <= x0 && r.x1 >= x1)) { c.runs = c.runs.filter((r) => r.x1 <= x0 || r.x0 >= x1); c.runs.push({ x0, x1, ls: [], hid: true }); } } g = []; }; for (const m of q.slice(1)) { if (m.x0 <= Math.max(...g.map((z) => z.x1)) + 0.01) g.push(m); else { flush(); g = [m]; } } flush(); }
    for (const r of c.runs) { r.cap = new Set(); if (!r.hid) for (let l = Math.floor(r.x0); l < r.x1; l++) { let n = 0, k = 0; for (let x = Math.round((l + MG) * K) + 2; x < Math.round((l + 1 + MG) * K) - 1; x++) { k++; if (cap(x)) n++; } if (n > k * 0.6) r.cap.add(l); } r.ends = new Set(r.ls.flatMap((l) => [l.x0, l.x1])); r.soft = new Set(); if (r.hid) { r.ends.add(r.x0); r.ends.add(r.x1); for (const m of nt) if (m.x0 >= r.x0 && m.x1 <= r.x1) { r.soft.add(m.x0); r.soft.add(m.x1); } } for (const p of P) if (p.x0 >= r.x0 && p.x1 <= r.x1) for (let x = p.x0; x <= p.x1; x++) if (x < p.ls[0].x0 || x > p.ls[0].x1) r.soft.add(x); }
    // 本物の線は、よくある割り方の拍にぴったり乗り、左右で高さもずれない
    const q = snapBeat(c.t, rows); c.snap = q; const fit = rough(c.t) ? 1 : q.s < 0.62 ? 1 : q.s < 0.85 ? 0.6 : 0.3; for (const l of ln) l.conf = (nt.length ? 1 : fit) * (Math.abs(l.tilt || 0) > 1.35 ? 0.5 : 1) * (l.seam ? 0.6 : 1); c.weak = !nt.length && !c.ms.some((m) => m.k === 'g') && ln.every((l) => l.conf < 0.7);
    // 線の色味: 黄のガイドの上では暖かい色、緑のガイドやスライドの上では冷たい色になる
    for (const r of c.runs) { r.hue = []; for (let l = 0; l < 12; l++) { let v = 0, n = 0; if (l + 1 > r.x0 && l < r.x1) for (let x = Math.round((l + MG) * K) + 2; x < Math.round((l + 1 + MG) * K) - 1; x++) for (const e of [-1, 0, 1]) { const o = (y + e) * st.W + x; if (o < 0 || mask[o]) continue; v += st.d[o * 3] - st.d[o * 3 + 2]; n++; } r.hue.push(n > 8 ? v / n : null); } const hs = r.hue.filter((v) => v !== null), hi = Math.max(...hs), lo = Math.min(...hs); r.mid = hs.length > 1 && hi - lo > 22 ? (hi + lo) / 2 : 0; r.sp = hi - lo > 22; if (r.x0 % 1 === 0 && r.x1 % 1 === 0) for (let x = r.x0 + 1; x < r.x1; x++) { const a = r.hue[x - 1], b = r.hue[x]; if (a !== null && b !== null && Math.abs(a - b) > 14 && (a - r.mid) * (b - r.mid) < 0) r.ends.add(x); } }
    // 見える中継点の粒は、帯の中心の位置を教えてくれる
    c.gems = c.ms.filter((m) => m.k === 'g').map((m) => ({ q: m.c, h: Math.round(m.c * 2) / 2, v: m.v }));
  });
  return C;
}
const starts = (m) => m.t === 3 || m.t === 4 || m.t === 5 || (m.t === 1 && !m.dir), stops = (m) => m.t !== 0;
/** 帯の端になれる場所。[x0,x1] ごとに、ノーツか白い線か。 */
function points(c, side, out) { const S = new Map(); const add = (x, g) => { const v = S.get(x); if (!v || g < v) S.set(x, g); }; for (const m of c.notes) if (out ? starts(m) || m.t === 1 || m.t === 2 : stops(m)) { add(side ? m.x1 : m.x0, GAP[m.k]); if (m.x1 - m.x0 >= 2) for (let x = m.x0 + (side ? 1 : 0); x <= m.x1 - (side ? 0 : 1); x++) add(x, GAP[m.k]); } for (const r of c.runs) for (let x = r.x0; x <= r.x1; x += r.x0 % 1 || r.x1 % 1 ? 0.5 : 1) { if (side ? x > r.x0 : x < r.x1) add(x, GAP.l); } for (const g of c.gems) for (let w = 1; w <= 8; w++) { const x = g.h + (side ? w / 2 : -w / 2); if (x % 1 === 0 && x >= 0 && x <= 12) add(x, GAP.l); } return S; }

/** 帯の候補をすべて作る。 */
export function links(st, E, mask, T, C, { maxBeats = 34, min = 0.64 } = {}) {
  const out = [], { W, d } = st; for (const c of C) { c.gap = c.notes.length ? Math.max(...c.notes.map((m) => GAP[m.k])) : GAP.l; c.pt = [[points(c, 0, true), points(c, 1, true)], [points(c, 0, false), points(c, 1, false)]]; c.nodes = nodesOf(c); }
  for (let i = 0; i < C.length; i++) { const A = C[i]; if (!A.pt[0][0].size) continue; for (let j = i + 1; j < C.length; j++) {
    const Z = C[j], L = Z.r - A.r; if (Z.t - A.t > maxBeats) break; if (!Z.pt[1][0].size || L < 4.5) continue; const arcs = [new Map(), new Map()];
    for (const s of [0, 1]) for (const [x, g0] of A.pt[0][s]) for (const [y, g1] of Z.pt[1][s]) { if (Math.abs(x - y) * K > L * 9 + 24 || (x !== y && Z.t - A.t > 9)) continue; for (const e of x === y ? ['l'] : ['l', 'i', 'o']) { const q = trace(st, E, mask, T, A.r, A.t, x, Z.r, Z.t, y, e, s, g0, g1); if (q && q.s >= 0.12) { const k = `${x}>${y}`; let v = arcs[s].get(k); if (!v) arcs[s].set(k, (v = { x, y, e: {} })); v.e[e] = q; } else if (!q && L < g0 + g1 + 0.7) { const k = `${x}>${y}`; let v = arcs[s].get(k); if (!v) arcs[s].set(k, (v = { x, y, e: {} })); v.e.l = { s: 0.6, d: 0.9, n: 0, k: 0 }; } } }
    for (const l of arcs[0].values()) for (const r of arcs[1].values()) { if (r.x <= l.x - 0.01 || r.y <= l.y - 0.01 || (r.x - l.x < 0.4 && r.y - l.y < 0.4)) continue; const na = A.nodes(l.x, r.x, true), nz = Z.nodes(l.y, r.y, false); if (!na || !nz) continue;
      const both = l.x === l.y && r.x === r.y; for (const e of both ? ['l'] : ['l', 'i', 'o']) { const p = l.x === l.y ? l.e.l : l.e[e], q = r.x === r.y ? r.e.l : r.e[e]; if (!p || !q) continue; const sm = Math.min(p.s, q.s), av = (p.s + q.s) / 2; if ((av < min || sm < 0.4) && !(Math.max(p.s, q.s) > 0.92 && Math.min(p.n, q.n) >= 10 && sm > (Math.max(p.s, q.s) > 0.965 && Math.min(p.n, q.n) >= 14 && (na.note || na.line?.off === 0) && (nz.note || nz.line?.off <= 1) ? 0.12 : 0.3))) continue; out.push({ i, j, a0: l.x, a1: r.x, b0: l.y, b1: r.y, e, s: av, sm, d: (p.d + q.d) / 2, n: Math.min(p.n, q.n), na, nz }); } } } }
  // 数行しか離れていない線どうし: 縁がほとんど見えないので、線の端がそろう組み合わせはすべて候補にする
  const has = new Set(out.map((l) => `${l.i},${l.j},${l.a0},${l.a1},${l.b0},${l.b1}`)), nat = (c, dir) => { const r = []; for (const u of c.runs) { const e = [...new Set([...u.ends, ...(u.soft.size <= 3 ? u.soft : [])])].filter((x) => x >= u.x0 && x <= u.x1).sort((a, b) => a - b); for (let a = 0; a < e.length; a++) for (let b = a + 1; b < e.length; b++) r.push([e[a], e[b]]); } for (const m of c.notes) if (dir ? starts(m) : stops(m)) r.push([m.x0, m.x1]); return r; }, blk = (x, r) => { const j = (Math.round(r) * W + Math.round((x + MG) * K)) * 3; return Math.max(d[j], d[j + 1], d[j + 2]) < 40; };
  for (let i = 0; i < C.length; i++) for (let j = i + 1; j < C.length && C[j].r - C[i].r < 18; j++) { const A = C[i], Z = C[j], L = Z.r - A.r; if (L < 3.6) continue; for (const [a0, a1] of nat(A, true)) for (const [b0, b1] of nat(Z, false)) {
    const sh = Math.abs(a0 + a1 - b0 - b1) / 2; if (Math.abs(a1 - a0 - b1 + b0) > (L < 11 ? 6 : 2) || sh > 9) continue; const na = A.nodes(a0, a1, true), nz = Z.nodes(b0, b1, false); if (!na || !nz) continue;
    if (L < 11 && !has.has(`${i},${j},${a0},${a1},${b0},${b1}`)) { let bad = 0; for (const u of [0.35, 0.5, 0.65]) { const r = A.r - 0.5 + L * u, x0 = a0 + (b0 - a0) * u, x1 = a1 + (b1 - a1) * u; if (mask[Math.round(r) * W + Math.round(((x0 + x1) / 2 + MG) * K)]) continue; for (const f of [0.14, 0.3, 0.5, 0.7, 0.86]) if (blk(x0 + (x1 - x0) * f, r)) bad++; } if (bad < 2) { // 線と線のあいだの行に、予想した縁があるか
        let hit = 0, n = 0; for (let r = Math.ceil(A.r - 0.5 + 2.5); r <= Z.r - 0.5 - 2.5 || !n; r++) { if (r > Z.r + 2) break; const u = (r + 0.5 - A.r) / L; for (const [x, sl] of [[a0 + (b0 - a0) * u, ((b0 - a0) / L) * K], [a1 + (b1 - a1) * u, ((b1 - a1) / L) * K]]) { const X = (x + MG) * K + 0.35, q = Math.max(0, Math.min(W - 1, Math.round(X))), o = r * W + q; if (mask[o]) continue; n++; let z = 99; for (const H of E.H) if (H[o] !== 127) z = Math.min(z, Math.abs(q + H[o] / 8 - X)); if (z <= 1.6 * Math.hypot(1, sl) * 0.8 + 0.6) hit++; } if (!n && r > Z.r - 2) break; }
        const f = n ? hit / n : 0.5; out.push({ i, j, a0, a1, b0, b1, e: 'l', s: 0.45 + 0.47 * f, sm: 0.5, d: 0.6, n: 0, na, nz, near: true }); } }
    if (sh * K > L * 1.3 && Math.max(a1 - a0, b1 - b0) <= 3) for (const e of ['l', 'i', 'o']) { const q = ridge(st, mask, A, Z, a0, a1, b0, b1, e); if (q.f < 0.7) continue; const p = out.find((l) => l.i === i && l.j === j && l.a0 === a0 && l.a1 === a1 && l.b0 === b0 && l.b1 === b1 && l.e === e), v = 0.7 + 0.25 * q.f; if (p) { p.s = Math.max(p.s, v); p.sm = Math.max(p.sm, 0.7); p.ridge = q.k; p.d = Math.min(p.d, 0.6); } else out.push({ i, j, a0, a1, b0, b1, e, s: v - 0.08, sm: 0.7, d: 0.7, n: 4, na, nz, ridge: q.k }); } } }
  // 左右対称に置かれることが多いので、はっきり見える帯の鏡の位置は、縁が一部隠れていても候補に残す
  const all = new Set(out.map((l) => `${l.i},${l.j},${l.a0},${l.a1},${l.b0},${l.b1},${l.e}`)); for (const l of out.slice()) { if (l.s < 0.8 || l.near || l.n < 8 || (l.a0 + l.a1 === 12 && l.b0 + l.b1 === 12)) continue; const q = [12 - l.a1, 12 - l.a0, 12 - l.b1, 12 - l.b0], id = `${l.i},${l.j},${q.join(',')},${l.e}`; if (all.has(id)) continue; const A = C[l.i], Z = C[l.j], na = A.nodes(q[0], q[1], true), nz = Z.nodes(q[2], q[3], false); if (!na || !nz) continue; const u = trace(st, E, mask, T, A.r, A.t, q[0], Z.r, Z.t, q[2], l.e, 0, GAP.l, GAP.l, 1.25, true), v = trace(st, E, mask, T, A.r, A.t, q[1], Z.r, Z.t, q[3], l.e, 1, GAP.l, GAP.l, 1.25, true), s = ((u?.s || 0) + (v?.s || 0)) / 2; if (s < 0.3) continue; all.add(id); out.push({ i: l.i, j: l.j, a0: q[0], a1: q[1], b0: q[2], b1: q[3], e: l.e, s: Math.max(0.66, s), sm: 0.5, d: 0.8, n: l.n, na, nz, mirror: true }); }
  return out;
}
/** 細くて急な帯が、まわりと違う色の筋として見えているか。{f 見えている割合, k 1 黄 / -1 緑} */
function ridge(st, mask, A, Z, a0, a1, b0, b1, e) {
  const { W, N, d } = st, f = EASE[e], L = Z.r - A.r, n = Math.max(4, Math.min(12, Math.round((L - 5) * 0.8))); let y = 0, g = 0, t = 0;
  for (let i = 0; i < n; i++) { const u = (2.5 + ((L - 5) * (i + 0.5)) / n) / L, p = f(u), q = (f(Math.min(1, u + 0.02)) - f(Math.max(0, u - 0.02))) / 0.04 / L, c = ((a0 + a1) / 2 + ((b0 + b1 - a0 - a1) / 2) * p + MG) * K + 0.35, w = (a1 - a0 + (b1 - b0 - a1 + a0) * p) * K, sl = ((b0 + b1 - a0 - a1) / 2) * q * K, h = Math.hypot(1, sl), o = w / 2 / h + 2.8, r = A.r - 0.5 + L * u;
    const at = (x, r) => { const X = Math.round(x - 0.5), R = Math.round(r); if (X < 0 || X >= W || R < 0 || R >= N || mask[R * W + X]) return null; const j = (R * W + X) * 3; return [d[j], d[j + 1], d[j + 2]]; }, I = at(c, r); if (!I) continue; t++; let cl = null; for (const z of [-1, 1]) { const O = at(c + (z * o) / h, r - (z * o * sl) / h); if (!O) continue; const x = I[0] - O[0], v = I[1] - O[1], b = I[2] - O[2], k = x > 9 && x > b + 9 && x > v * 0.8 ? 1 : v > 8 && x < v * 0.6 ? -1 : 0; if (cl === null) cl = k; else if (cl !== k) cl = cl || k ? (cl && k ? 0 : cl || k) : 0; } if (cl === 1) y++; else if (cl === -1) g++; }
  return t < 3 ? { f: 0, k: 0 } : { f: Math.max(y, g) / t, k: y > g ? 1 : -1 };
}
/** その範囲がノーツと一致するか、白い線の一部か。 */
function nodesOf(c) { return (x0, x1, out) => { const r = []; for (const m of c.notes) if (m.x0 === x0 && m.x1 === x1 && (out ? starts(m) || m.t === 1 || m.t === 2 : stops(m))) r.push({ m, slot: out ? starts(m) : stops(m) }); let ln = null; for (const u of c.runs) if (u.x0 <= x0 && u.x1 >= x1) { const f = (x) => (u.ends.has(x) ? 0 : u.soft.has(x) ? 0.4 : 1); ln = { run: u, off: f(x0) + f(x1) + (u.hid ? 0.7 : 0), gem: c.gems.some((g) => Math.abs(g.q - (x0 + x1) / 2) < 0.2) }; } let inn = null; if (!r.length) for (const m of c.notes) if (m.t !== 0 && m.x0 <= x0 && m.x1 >= x1 && x1 - x0 < m.x1 - m.x0 && (out ? true : stops(m))) inn = m; if (!ln && !r.length && c.gems.some((g) => g.h === (x0 + x1) / 2)) ln = { run: null, off: 0.6, gem: true }; return r.length || ln || inn ? { note: r[0] || null, line: ln, inner: inn } : null; }; }

// 材料: 0 スライド 1 クリティカルのスライド 2 緑のガイド 3 黄のガイド
const lerp = (T, r) => { const i = Math.floor(r); return T[i] + (T[i + 1] - T[i]) * (r - i); };
export const at = (l, C, T, r, k) => { const A = C[l.i], Z = C[l.j], p = Math.max(0, Math.min(1, (lerp(T, r) - A.t) / (Z.t - A.t))), f = EASE[l.e](p); return k ? l.a1 + (l.b1 - l.a1) * f : l.a0 + (l.b0 - l.a0) * f; };
/** 帯の材料を、縁のすぐ内側と外側の色から見分ける。戻り値は材料ごとの「合わなさ」。 */
export function material(st, c, mask, T, C, l, E) {
  const { W } = st, A = C[l.i], Z = C[l.j], r0 = A.r - 0.5 + 3, r1 = Z.r - 0.5 - 3, n = Math.min(14, Math.max(2, Math.round((r1 - r0) / 3))), V = [0, 0, 0, 0]; let tot = 0, dark = 0;
  for (let i = 0; i < n; i++) { const r = Math.round(r1 > r0 ? r0 + ((r1 - r0) * (i + 0.5)) / n : (A.r + Z.r) / 2 - 0.5), xl = (at(l, C, T, r, 0) + MG) * K + 0.35, xr = (at(l, C, T, r, 1) + MG) * K + 0.35; if (xr - xl < 5) continue; const q = Math.min(4, (xr - xl) * 0.35);
    // 縁が実際に見えている所だけで判断する(ほかの帯の下に隠れた縁では、色が混ざって当てにならない)
    const seen = (x) => { const p = Math.max(0, Math.min(W - 1, Math.round(x))), o = r * W + p; for (const H of E.H) if (H[o] !== 127 && Math.abs(p + H[o] / 8 - x) < 2.6) return true; return false; };
    for (const [xi, xo, xe] of [[xl + q, xl - 3.6, xl], [xr - q - 1, xr + 2.6, xr]]) { if (!l.near && !seen(xe)) continue; const a = Math.round(xi), b = Math.round(xo); if (a < 0 || a >= W || mask[r * W + a]) continue; const j = (r * W + a) * 3, R = c[j], G = c[j + 1], B = c[j + 2], mx = Math.max(R, G, B); let O = [0, 0, 0]; if (b >= 0 && b < W && !mask[r * W + b]) { const o = (r * W + b) * 3; O = [c[o], c[o + 1], c[o + 2]]; }
      if (mx < 26) { dark++; continue; } let v = -1;
      if (Math.max(...O) < 46) { if (mx > 150) { const u = R / mx, w = B / mx; v = u > 0.8 ? (w > 0.72 ? 1 : 3) : u < 0.36 ? 2 : G === mx && w > 0.7 ? 0 : -1; } else v = R >= G * 0.98 && R > B ? 3 : G >= R || B > R ? 2 : -1; if (v === 2 && mx > 150 && u0(R, mx) > 0.36) v = 0; }
      else { const s = Math.abs(R - O[0] * 0.19 - 102) + Math.abs(G - O[1] * 0.19 - 207) + Math.abs(B - O[2] * 0.19 - 176), t = Math.abs(R - O[0] * 0.19 - 202) + Math.abs(G - O[1] * 0.19 - 207) + Math.abs(B - O[2] * 0.19 - 185); if (Math.min(s, t) < 55) v = s < t ? 0 : 1; else { const x = R - O[0], y = G - O[1], z = B - O[2]; if (Math.abs(x) + Math.abs(y) + Math.abs(z) > 24) v = x > 12 && x > y * 0.9 && z < x * 0.55 ? 3 : y > 10 && y > x * 1.7 ? 2 : -1; } }
      if (v >= 0) { const w = Math.max(...O) < 46 ? 1 : v > 1 ? 0.35 : 0.8; V[v] += w; tot += w; } } }
  l.dark = dark / (dark + tot + 1e-6) * (dark > 1 ? 1 : 0); return tot >= 1.4 ? V.map((v) => 2.4 * (1 - v / tot) * Math.min(1, tot / 8)) : [0, 0, 0, 0];
}
const u0 = (r, m) => r / m;

// 帯が何枚重なると何色に見えるか。[スライドの枚数][クリティカルの枚数] → ありうる色
const LAY = (() => { const S = [102, 207, 176], X = [202, 207, 185], put = (o, m) => o.map((v, k) => v * 0.19 + m[k]), T = []; for (let a = 0; a <= 3; a++) { T.push([]); for (let b = 0; b <= 3; b++) { let L = [{ a: 0, b: 0, c: [0, 0, 0] }]; for (let i = 0; i < a + b; i++) L = L.flatMap((q) => [q.a < a ? { a: q.a + 1, b: q.b, c: put(q.c, S) } : null, q.b < b ? { a: q.a, b: q.b + 1, c: put(q.c, X) } : null]).filter(Boolean); T[a].push(L.map((q) => q.c)); } } return T; })();
/** 色から、重なりの枚数ごとの合わなさ(0..1)を出す。ガイドが混じっていて読めない所は null。 */
function layers(R, G, B) { const t = new Float32Array(16); let best = 1e9; for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) { let m = 1e9; for (const c of LAY[a][b]) m = Math.min(m, Math.abs(R - c[0]) + Math.abs(G - c[1]) + Math.abs(B - c[2])); t[a * 4 + b] = m; if (m < best) best = m; } if (best > 46) return null; for (let i = 0; i < 16; i++) t[i] = Math.max(0, Math.min(1, (t[i] - Math.max(18, best)) / 34)); return t; }

/** となり合う高さのあいだに見えている縁を、項目として数え上げる。 */
export function evidence(st, c, E, mask, T, C, L) {
  const { W, N } = st, S = []; for (let k = 0; k + 1 < C.length; k++) { const ra = C[k].r - 0.5 + 2.6, rb = C[k + 1].r - 0.5 - 2.6, len = rb - ra, it = [], rows = []; if (len >= 0) { const n = Math.min(26, Math.max(1, Math.round(len / 2.6))); for (let i = 0; i < n; i++) rows.push(Math.round(ra + (len * (i + 0.5)) / n)); const step = Math.max(1.5, len / n); for (const r of rows) for (const e of E.list[r] || []) { if (mask[r * W + Math.min(W - 1, Math.round(e.x))]) continue; it.push({ r, x: e.x, p: e.p, m: e.m, w: Math.min(1, e.m / 45) * step * (len < 12 ? 1.6 : len < 24 ? 1.25 : 1) }); } } const sm = []; if (rows.length) { const n = Math.min(5, rows.length), step = Math.max(1.5, len / n); for (let i = 0; i < n; i++) { const r = rows[Math.floor(((i + 0.5) / n) * rows.length)]; for (let l = 0; l < 12; l++) { const x = Math.round((l + 0.5 + MG) * K), o = r * W + x; if (mask[o] || mask[o - 2] || mask[o + 2] || (E.list[r] || []).some((e) => Math.abs(e.x - x) < 3.2)) continue; let R = 0, G = 0, B = 0; for (const q of [-1, 0, 1]) { R += c[(o + q) * 3]; G += c[(o + q) * 3 + 1]; B += c[(o + q) * 3 + 2]; } const t = layers(R / 3, G / 3, B / 3); sm.push({ r, l: l + 0.5, t, w: step, lit: Math.max(R, G, B) > 120 }); } } }
    S.push({ k, rows, it, W: (it.length + 31) >> 5, sm, tot: it.reduce((s, e) => s + e.w, 0) }); }
  for (const l of L) { l.cv = new Map(); l.cb = new Map(); for (let k = l.i; k < l.j; k++) { const s = S[k], v = []; let r = -1, a = 0, b = 0; s.sm.forEach((m, i) => { if (m.r !== r) { r = m.r; a = at(l, C, T, r + 0.5, 0); b = at(l, C, T, r + 0.5, 1); } if (m.l > a && m.l < b) v.push(i); }); if (v.length) { l.cv.set(k, v); const c = [0, 0]; for (const i of v) c[i >> 5] |= 1 << (i & 31); l.cb.set(k, c); } } }
  for (const l of L) { l.ev = new Map(); let sum = 0; for (let k = l.i; k < l.j; k++) { const s = S[k]; if (!s.it.length) continue; const b = new Uint32Array(s.W); let any = false, pr = -1, X = null; for (let q = 0; q < s.it.length; q++) { const e = s.it[q]; if (e.r !== pr) { pr = e.r; const g = (r, z) => (at(l, C, T, r, z) + MG) * K + 0.35; X = [0, 1].map((z) => { const x = g(e.r + 0.5, z), h = Math.hypot(1, (g(e.r + 1.5, z) - g(e.r - 0.5, z)) / 2); return [x, h]; }); }
      for (const z of [0, 1]) { const v = (e.x - X[z][0]) * (z ? -1 : 1); if (Math.abs(v) <= 1.7 * X[z][1] + 0.2 || (v > 0 && v < 6.5 * X[z][1] && e.w < 1e9 && e.m < 62)) { b[q >> 5] |= 1 << (q & 31); sum += e.w; any = true; break; } } } if (any) l.ev.set(k, b); } l.gain = sum; }
  return S;
}

const LAM = 0.055, LAM2 = 0.02, INF = 6;
/** ノーツや線を、帯の始まりとして使うときの、材料ごとの費用。 */
function capCost(n, end) {
  const c = [INF, INF, INF, INF], put = (a) => a.forEach((v, i) => { c[i] = Math.min(c[i], v); }); const m = n.note?.m;
  if (m) { if (!end) { if (m.t === 3) put([0, INF, 0.9, 0.9]); else if (m.t === 1) put(m.dir ? [INF, INF, 0.5, 0.5] : [INF, 0, 0.35, 0.35]); else if (m.t === 4) put([0, INF, 0.9, 0.9]); else if (m.t === 5) put([INF, 0, 0.9, 0.9]); else put([INF, INF, 0.6, 0.6]); } else put(m.t === 3 ? [0, 3, 0.9, 0.9] : m.t === 1 ? [m.dir ? 0.15 : 0.4, 0, 0.9, 0.9] : m.t === 2 ? [0, 0.6, 0.9, 0.9] : m.t === 4 ? [0, 1.5, 0.6, 0.6] : [0.4, 0, 0.6, 0.6]); }
  if (n.inner) { const t = n.inner.t, f = n.inner.dir; if (!end) put(t === 3 ? [0.5, INF, 0.6, 0.6] : t === 1 ? (f ? [INF, INF, 0.6, 0.6] : [INF, 0.5, 0.6, 0.6]) : t === 4 ? [0.5, INF, 0.8, 0.8] : t === 5 ? [INF, 0.5, 0.8, 0.8] : [INF, INF, 0.7, 0.7]); else put(t === 3 ? [0.5, 3, 0.9, 0.9] : t === 1 ? [0.8, 0.5, 0.9, 0.9] : t === 2 ? [0.5, 1.1, 0.9, 0.9] : t === 4 ? [0.5, 1.6, 0.8, 0.8] : [0.9, 0.5, 0.8, 0.8]); }
  if (n.line) { const o = 0.3 * n.line.off; put(end ? [0.7 + o, 0.7 + o, 0.4 + o, 0.4 + o] : [0.8 + o, 0.8 + o, 0.4 + o, 0.4 + o]); }
  return c;
}

/** 区切り(どの帯もまたがない所)ごとに解く。ban は使わないことにする帯。戻り値の chains は {m: 材料, ls: つながった帯}。 */
export function solve(st, C, L, S, TT, { beam = 160, look = 12, ban = null, only = null, from = 0, to = C.length - 1 } = {}) {
  const out = new Map(); for (const l of L) { if ((ban && ban.has(l.id)) || (only && !only.has(l.id))) continue; if (l.i < from || l.j > to) continue; const q = out.get(l.i) || out.set(l.i, []).get(l.i); q.push(l); if (l.twice) q.push(l); }
  // 状態: c 費用 / a いま通っている帯(l 帯, v 材料ごとの費用, p ひとつ前) / rec ここで終わった帯の記録
  let St = [{ c: 0, a: [], rec: null }]; const key = (a) => { if (a.length === 1) return `${a[0].l.id}`; if (a.length === 2) { const x = a[0].l.id, y = a[1].l.id; return x < y ? `${x},${y}` : `${y},${x}`; } return a.map((q) => q.l.id).sort((x, y) => x - y).join(','); };
  const cnt = new Uint8Array(64), gd = new Uint8Array(64);
  const stack = (s, act, rem) => { if (!s.sm.length) return 0; const n = s.sm.length; cnt.fill(0, 0, n); gd.fill(0, 0, n); for (const q of act) { const v = q.l.cv.get(s.k); if (!v) continue; const m = q.l.mm; for (const i of v) if (m > 1) gd[i] = 1; else cnt[i] += m ? 1 : 4; } let c = 0; for (let i = 0; i < n; i++) { const m = s.sm[i]; if (gd[i]) { if (!cnt[i] && m.t) c += m.t[0] < 0.1 ? m.w : m.t[0] > 0.9 ? m.w * 0.9 : 0; continue; } if (rem?.sm[i]) continue; if (!m.t) { if (!cnt[i] && m.lit) c += m.w; continue; } const a = Math.min(3, cnt[i] >> 2), b = Math.min(3, cnt[i] & 3); c += m.t[a * 4 + b] * m.w; } return c * LAM2; };
  // 縁の重さは、8個ずつの組の表を引いて足す
  const table = (s) => { if (s.tab) return s.tab; const nb = s.W * 4, t = new Float32Array(nb * 256); for (let b = 0; b < nb; b++) for (let v = 1; v < 256; v++) { const lo = v & -v, i = b * 8 + (31 - Math.clz32(lo)); t[b * 256 + v] = t[b * 256 + (v ^ lo)] + (i < s.it.length ? s.it[i].w : 0); } return (s.tab = t); };
  const weigh = (s, u) => { const t = table(s); let v = 0; for (let i = 0; i < u.length; i++) { const q = u[i], b = i * 1024; v += t[b + (q & 255)] + t[b + 256 + ((q >>> 8) & 255)] + t[b + 512 + ((q >>> 16) & 255)] + t[b + 768 + (q >>> 24)]; } return v; };
  const buf = new Uint32Array(64), union = (j, n, act, init) => { const u = buf.subarray(0, n); if (init) u.set(init); else u.fill(0); for (const q of act) { const b = q.l.ev.get(j); if (b) for (let i = 0; i < n; i++) u[i] |= b[i]; } return u; };
  const edges = (s, act, rem) => (s.it.length ? (s.tot - weigh(s, union(s.k, s.W, act, rem?.b))) * LAM : 0);
  const uncovered = (s, act, rem) => (s ? edges(s, act, rem) + stack(s, act, rem) : 0);
  // この先で始まる帯では、もう説明できない縁の重さ。見込みのない組み合わせを早く捨てるための見積もり
  const dead = new Map(), gone = (j, k) => { const id = j * 4096 + k; let v = dead.get(id); if (v === undefined) { const s = S[j], m = new Uint32Array(s.W), q = []; let n = 0, w = 0; s.it.forEach((it, i) => { if ((it.last ?? -1) <= k) { m[i >> 5] |= 1 << (i & 31); n++; w += it.w; } }); s.sm.forEach((z, i) => { if ((z.last ?? -1) <= k && (!z.t ? z.lit : z.t[0] > 0.5)) q.push(i); }); v = n || q.length ? { m, n, w, q } : null; dead.set(id, v); } return v; };
  const ahead = (k, act) => { let v = 0; for (let j = k + 1; j < Math.min(to, k + 1 + look); j++) { const g = gone(j, k); if (!g) continue; const s = S[j]; if (g.n) { const u = union(j, s.W, act); for (let i = 0; i < u.length; i++) u[i] &= g.m[i]; v += (g.w - weigh(s, u)) * LAM; } if (g.q.length) { let c0 = 0, c1 = 0; for (const q of act) { const c = q.l.cb.get(j); if (c) { c0 |= c[0]; c1 |= c[1]; } } for (const i of g.q) if (!(((i < 32 ? c0 : c1) >>> (i & 31)) & 1)) v += s.sm[i].w * LAM2; } } return v; };
  for (let k = from; k <= to; k++) {
    const c = C[k], O = out.get(k) || [], s = k < to ? S[k] : null; let cur = [];
    // まだ調べていない帯で説明できるものは、途中の順位では大目に見る
    const rem = Array(O.length); if (s) { let r = { b: new Uint32Array(s.W), sm: new Uint8Array(s.sm.length) }; for (let i = O.length - 1; i >= 0; i--) { rem[i] = r; r = { b: Uint32Array.from(r.b), sm: Uint8Array.from(r.sm) }; const b = O[i].ev.get(k); if (b) for (let z = 0; z < b.length; z++) r.b[z] |= b[z]; for (const z of O[i].cv.get(k) || []) r.sm[z] = 1; } }
    for (const q of St) { const arr = q.a.filter((t) => t.l.j === k), act = q.a.filter((t) => t.l.j !== k); cur.push({ c: q.c, act, arr, inn: arr, add: [], rec: q.rec, u: uncovered(s, act), h: ahead(k, act) }); }
    for (const [oi, l] of O.entries()) { const nx = [], rm = rem[oi], w = cur[cur.length - 1], lim = cur.length >= beam ? w.c + w.u + w.h : Infinity;
      for (const q of cur) { q.u = uncovered(s, q.act, rm); nx.push(q); const mk = (v, base, arr, p, hop) => { if (q.c + base + l.cost > lim) return; const t = { l, v, p }, act = [...q.act, t]; nx.push({ c: q.c + base + l.cost, act, arr, inn: q.inn, add: [...q.add, l], hops: hop ? [...(q.hops || []), [...hop, l]] : q.hops, rec: q.rec, u: uncovered(s, act, rm), h: ahead(k, act) }); };
        if (l.mm < 2 ? q.add.filter((z) => z.id === l.id).length < 2 : !q.add.some((z) => z.id === l.id)) { const sc = l.sc, mn = Math.min(...l.mat.map((m, i) => m + sc[i])); mk(l.mat.map((m, i) => m + sc[i] - mn), mn, q.arr, null); }
        if (l.na.line) q.arr.forEach((t, i) => { let hop = 0; if (!t.l.nz.line) return; if (t.l.b0 !== l.a0 || t.l.b1 !== l.a1) { if (t.l.nz.note || l.na.note) return; const x0 = Math.min(t.l.b0, l.a0), x1 = Math.max(t.l.b1, l.a1); const r = l.na.line.run, e = (x) => r?.ends.has(x) || r?.soft.has(x); if (!r || r !== t.l.nz.line.run || r.hid || !e(x0) || !e(x1)) return; const full = c.lines.some((m) => !m.virt && Math.abs(m.x0 - x0) < 0.01 && Math.abs(m.x1 - x1) < 0.01), over = Math.min(t.l.b1, l.a1) - Math.max(t.l.b0, l.a0); if (!full && over <= 0) return; let step = over > 0; for (let q = Math.floor(x0); q < x1; q++) { const a = q >= t.l.b0 && q < t.l.b1, b = q >= l.a0 && q < l.a1; if (a !== b && !r.cap.has(q)) step = false; } hop = step ? 0.25 : full ? 0.45 : 0.8; } const v = l.mat.map((m, z) => m + hop + t.v[z] + (l.gem && z > 1 ? 0.8 : 0) + (l.na.line.off ? 0.12 * l.na.line.off : 0)), mn = Math.min(...v); mk(v.map((x) => x - mn), mn, q.arr.filter((_, z) => z !== i), t, hop ? [Math.min(t.l.b0, l.a0), Math.max(t.l.b1, l.a1)] : null); }); }
      nx.sort((a, b) => a.c + a.u + a.h - b.c - b.u - b.h); const seen = new Set(); cur = []; for (const q of nx) { const z = key(q.act) + '|' + q.arr.map((t) => t.l.id).join(','); if (seen.has(z)) continue; seen.add(z); cur.push(q); if (cur.length >= beam) break; } }
    // 残った帯はここで終わり。使われなかった線やノーツには費用がかかる
    const fin = []; for (const q of cur) { let cost = q.c, rec = q.rec; for (const t of q.arr) { const e = t.v.map((v, i) => v + t.l.ec[i]), mn = Math.min(...e); cost += mn; rec = { t, m: e.indexOf(mn), prev: rec }; } const all = [...q.inn.map(({ l }) => [l.b0, l.b1, l, l.nz.inner]), ...q.add.map((l) => [l.a0, l.a1, l, l.na.inner]), ...(q.hops || [])];
      for (const m of c.lines) { let cov = 0; const w = m.x1 - m.x0, n = 24, H = c.runs.find((r) => r.ls.includes(m))?.hue; for (let i = 0; i < n; i++) { const x = m.x0 + (w * (i + 0.5)) / n, u = H && H[Math.floor(x)] !== null ? H[Math.floor(x)] - (c.runs.find((r) => r.ls.includes(m))?.mid || 0) : 0; let v = 0; for (const a of all) if (a[0] <= x && a[1] >= x && !(m.on && a[2].mm < 2)) v = Math.max(v, (u > 13 && (a[2].mm === 2 || a[2].mm === 0)) || (u < -13 && a[2].mm === 3) ? 0.5 : 1); cov += v; } cost += (1 - cov / n) * (m.virt ? 0 : m.thin ? 0.15 : m.haze ? 0.25 : 2 * Math.min(1, m.v / 0.26) * m.conf); }
      for (const g of c.gems) if (!all.some((a) => a[2].mm < 2 && Math.abs((a[0] + a[1]) / 2 - g.q) < 0.3) && !q.act.some((t) => t.l.mm < 2 && t.l.i < k && Math.abs((at(t.l, C, TT, c.r - 0.5, 0) + at(t.l, C, TT, c.r - 0.5, 1)) / 2 - g.q) < 0.4)) cost += 1.2;
      for (const m of c.notes) { if (m.t === 0) continue; const n = all.filter((a) => ((a[0] === m.x0 && a[1] === m.x1) || a[3] === m) && a[2].mm < 2).length; if (m.t === 3 && !n) cost += 3; if (n > 1) cost += 1.6 * (n - 1); }
      fin.push({ c: cost + q.u, a: q.act, rec, h: q.h }); }
    fin.sort((a, b) => a.c + a.h - b.c - b.h); const seen = new Set(); St = []; for (const q of fin) { const z = key(q.a); if (seen.has(z)) continue; seen.add(z); St.push(q); if (St.length >= beam) break; }
  }
  const b = St.find((q) => !q.a.length) || St[0], chains = []; for (let r = b?.rec; r; r = r.prev) { const ls = []; for (let t = r.t; t; t = t.p) ls.push(t.l); chains.push({ m: r.m, ls: ls.reverse() }); }
  chains.sort((p, q) => p.ls[0].i - q.ls[0].i || p.ls[0].a0 - q.ls[0].a0); return { cost: b ? b.c : 1e9, chains, use: chains.flatMap((h) => h.ls) };
}

/** 答えのうち、まだ説明できていない縁を説明する帯を足してみて、よくなる限り直す。 */
export function improve(st, C, L, S, T, sol, { from, to, rounds = 6, ban = null } = {}) {
  const pool = L.filter((l) => l.i >= from && l.j <= to && !(ban && ban.has(l.id))); let cur = sol; const tried = new Set();
  for (let z = 0; z < rounds; z++) {
    const used = new Set(cur.use.map((l) => l.id)), U = new Map(); for (let k = from; k < to; k++) if (S[k].it.length) U.set(k, new Uint32Array(S[k].W)); for (const l of cur.use) for (const [k, b] of l.ev) { const u = U.get(k); if (u) for (let i = 0; i < u.length; i++) u[i] |= b[i]; }
    const gain = (l) => { let v = 0; for (const [k, b] of l.ev) { const u = U.get(k); if (!u) continue; const it = S[k].it; for (let i = 0; i < it.length; i++) if (((b[i >> 5] & ~u[i >> 5]) >>> (i & 31)) & 1) v += it[i].w; } return v * LAM; }, pick = []; let P = pool.filter((l) => !used.has(l.id)).map((l) => [l, gain(l)]).filter((q) => q[1] > 0.12);
    while (pick.length < 20 && P.length) { P.sort((a, b) => b[1] - b[0].cost - (a[1] - a[0].cost)); const [l, g] = P[0]; if (g < 0.12 || g - l.cost < -0.4) break; pick.push(l); for (const [k, b] of l.ev) { const u = U.get(k); if (u) for (let i = 0; i < u.length; i++) u[i] |= b[i]; } P = P.slice(1, 260).map(([q]) => [q, gain(q)]); }
    // 足した帯の両端につながるものも一緒に試す
    const ids = new Set(used), ends = new Set(); for (const l of pick) { ids.add(l.id); ends.add(`${l.i}|${l.a0}|${l.a1}`); ends.add(`${l.j}|${l.b0}|${l.b1}`); } const near = pool.filter((l) => !ids.has(l.id) && (ends.has(`${l.i}|${l.a0}|${l.a1}`) || ends.has(`${l.j}|${l.b0}|${l.b1}`))).sort((a, b) => a.net - b.net).slice(0, 24); for (const l of near) ids.add(l.id);
    const key = [...ids].sort((a, b) => a - b).join(','); if (tried.has(key)) break; tried.add(key); const q = solve(st, C, L, S, T, { from, to, only: ids }); if (q.cost < cur.cost - 0.01) cur = q; else break; }
  // 説明できない縁が残っている所のまわりだけ、候補を広げて解き直す
  for (let pass = 0; pass < 2; pass++) { let any = false; const used = new Set(cur.use.map((l) => l.id)), left = new Float32Array(to + 1); for (let k = from; k < to; k++) { const s = S[k]; if (!s.it.length) continue; const u = new Uint32Array(s.W); for (const l of cur.use) { const b = l.ev.get(k); if (b) for (let i = 0; i < u.length; i++) u[i] |= b[i]; } let v = 0; for (let i = 0; i < s.it.length; i++) if (!((u[i >> 5] >>> (i & 31)) & 1)) v += s.it[i].w; left[k] = v * LAM; }
    const spots = []; for (let k = from; k < to; k++) if (left[k] > 0.5) spots.push(k); let last = -9; for (const k of spots) { if (k - last < 4) continue; last = k; const u = new Set(cur.use.map((l) => l.id)), ids = new Set(u), W = pool.filter((l) => !u.has(l.id) && l.i >= k - 5 && l.i <= k + 3 && l.j >= k - 1).sort((a, b) => a.net - b.net).slice(0, 70); for (const l of W) ids.add(l.id); const q = solve(st, C, L, S, T, { from, to, only: ids, beam: 120 }); if (q.cost < cur.cost - 0.01) { cur = q; any = true; } }
    if (!any) break; }
  return cur;
}

/**
 * 使った帯を1本ずつ禁じて解き直し、もっとよい答えがあれば乗り換える。ほとんど同じくらい筋の通る別の答えは alts に残す。
 * これが「1つに絞れない所」になる。
 */
const MIRROR_TRIES = 10;
export function explore(st, C, L, S, T, sol, { from, to, max = 24, near = 0.9 } = {}) {
  const pool = L.filter((l) => l.i >= from && l.j <= to), sig = (q) => q.chains.map((h) => h.ls.map((l) => l.id).join('-') + ':' + h.m).sort().join('|'); let cur = sol, alts = new Map(), n = 0; const done = new Set();
  // 迷いやすさ: 同じ端を使う別の候補が、どれだけ近い費用で並んでいるか
  const A0 = new Map(), Z0 = new Map(), put = (M, k, l) => { const g = M.get(k); if (g) g.push(l); else M.set(k, [l]); }, ak = (l) => `${l.i},${l.a0},${l.a1}`, zk = (l) => `${l.j},${l.b0},${l.b1}`, val = (l) => l.cost - l.gain * LAM * 0.25; for (const q of pool) { put(A0, ak(q), q); put(Z0, zk(q), q); }
  const doubt = (l) => { let b = 9; for (const g of [A0.get(ak(l)), Z0.get(zk(l))]) for (const q of g || []) if (q !== l) b = Math.min(b, val(q) - val(l)); return b - l.cost * 0.6; };
  for (;;) { const next = cur.use.filter((l) => !done.has(l.id)).map((l) => [l, l.doubt ??= doubt(l)]).sort((a, b) => a[1] - b[1])[0]; if (!next || n >= max || next[1] > 1.2) break; const l = next[0]; done.add(l.id); n++;
    const ids = new Set(cur.use.map((q) => q.id)); for (const q of pool.filter((q) => !ids.has(q.id) && q.i >= l.i - 2 && q.j <= l.j + 3 && q.j > l.i && q.i < l.j).sort((a, b) => a.net - b.net).slice(0, 60)) ids.add(q.id); ids.delete(l.id);
    const q = solve(st, C, L, S, T, { from, to, only: ids, beam: 100 }), d = q.cost - cur.cost; if (d < -0.01) { alts.set(sig(cur), cur); cur = q; } else if (d < near) { const k = sig(q); if (!alts.has(k) || alts.get(k).cost > q.cost) alts.set(k, q); } }
  // 左右対称の相手がまだ使われていない帯: 相手も置いた形を試す(この種の譜面は左右対称に作られることが多い)
  const key = (l, f) => (f ? [l.i, l.j, 12 - l.a1, 12 - l.a0, 12 - l.b1, 12 - l.b0, l.e] : [l.i, l.j, l.a0, l.a1, l.b0, l.b1, l.e]).join(), M = new Map(pool.map((l) => [key(l), l])), seen = new Set(); let tries = 0;
  for (;;) { const ids = new Set(cur.use.map((q) => q.id)), q = cur.use.map((l) => M.get(key(l, true))).filter((l) => l && !ids.has(l.id) && !seen.has(l.id)).sort((a, b) => a.net - b.net)[0]; if (!q || tries >= MIRROR_TRIES) break; seen.add(q.id); tries++; n++;
    const near2 = pool.filter((l) => !ids.has(l.id) && l !== q && ((l.i >= q.i - 1 && l.i <= q.i + 1) || (l.j >= q.j - 1 && l.j <= q.j + 1))).sort((a, b) => a.net - b.net).slice(0, 40); ids.add(q.id); for (const l of near2) ids.add(l.id); const c0 = q.cost; q.cost -= 5; const z = solve(st, C, L, S, T, { from, to, only: ids, beam: 100 }); q.cost = c0; if (!z.use.some((l) => l.id === q.id)) continue; z.cost += 5; const d = z.cost - cur.cost; if (d < -0.01) { alts.set(sig(cur), cur); cur = z; } else if (d < near + 0.9) { z.mirror = q.id; const k = sig(z); if (!alts.has(k) || alts.get(k).cost > z.cost) alts.set(k, z); } }
  alts.delete(sig(cur)); return { sol: cur, alts: [...alts.values()].filter((q) => q.cost < cur.cost + (q.mirror !== undefined ? near + 0.9 : near)).sort((a, b) => a.cost - b.cost), tried: n };
}

/** 線の色味から、その場所を通る帯の材料を絞る。 */
function tint(n, x0, x1) { const r = n.line?.run; if (!r?.hue) return [0, 0, 0, 0]; let w = 0, c = 0, k = 0; for (let l = Math.floor(x0); l < x1; l++) { const v = r.hue[l]; if (v === null || v === undefined) continue; k++; if (v - r.mid > 9) w++; else if (v - r.mid < -9) c++; } if (!k) return [0, 0, 0, 0]; w /= k; c /= k; return [0.45 * w, 0.2 * w + 0.35 * c, 0.5 * w, 0.5 * c]; }
/** 費用などをそろえてから解く準備。 */
export function prepare(st, c, E, mask, T, C, L) {
  L.forEach((l) => { const p = tint(l.na, l.a0, l.a1), q = tint(l.nz, l.b0, l.b1); const g = l.ridge === 1 ? [0.7, 0.4, 0.7, 0] : l.ridge === -1 ? [0.1, 0.7, 0, 0.7] : [0, 0, 0, 0]; l.mat = material(st, c, mask, T, C, l, E).map((v, i) => v + p[i] + q[i] + g[i]); l.mm = l.mat.indexOf(Math.min(...l.mat)); }); let K2 = L.filter((l) => l.dark < 0.4); const S = evidence(st, c, E, mask, T, C, K2);
  for (const l of K2) { const nt = (n) => (n.note ? 0 : n.line ? n.line.off : 0.6); l.cost = 0.15 + (l.sm < 0.45 && !l.near && !l.mirror ? 0.6 : 0) + 0.1 * Math.min(2, nt(l.na) + nt(l.nz)) + (C[l.i].weak ? 0.25 : 0) + (C[l.j].weak ? 0.25 : 0) + 2.2 * (1 - l.s) * Math.min(1, Math.max(0.35, l.n / 8)) + 0.22 * l.d + (l.e === 'l' ? 0 : 0.04) + 1.2 * l.dark + (l.a1 - l.a0 < 0.3 ? 0.45 : 0) + (l.b1 - l.b0 < 0.3 ? 0.45 : 0); const wk = (c, q) => (c.weak ? q.map((v) => v + 0.6) : q); l.sc = wk(C[l.i], capCost(l.na, false)); l.ec = wk(C[l.j], capCost(l.nz, true)); l.gem = !!l.na.line?.gem; }
  // 同じ帯が2枚ぴったり重なっていそうなもの
  for (const l of K2) { let g = 0; if (l.mm < 2) for (const [k, v] of l.cv) for (const i of v) { const m = S[k].sm[i]; if (m.t) { const one = l.mm ? 1 : 4; g += (m.t[one] - m.t[one * 2]) * m.w; } } l.twice = g * LAM2 > 0.3; }
  // 見込みのない候補を減らす: 使って得られるもの(縁・線・ノーツ・粒の説明)より費用のほうが大きいものは、答えに入らない
  const worth = (c, x0, x1, m) => { let v = 0; for (const q of c.lines) { if (q.on && m < 2) continue; const o = Math.min(q.x1, x1) - Math.max(q.x0, x0); if (o > 0) v += (q.virt ? 0.3 : q.thin ? 0.15 : q.haze ? 0.25 : 2 * Math.min(1, q.v / 0.26) * q.conf) * (o / (q.x1 - q.x0)); } if (m < 2) { for (const g of c.gems) if (Math.abs((x0 + x1) / 2 - g.q) < 0.3) v += 1.2; for (const q of c.notes) if (q.x0 === x0 && q.x1 === x1) v += q.t === 3 ? 3 : 0.8; else if (q.t !== 0 && q.x0 <= x0 && q.x1 >= x1) v += q.t === 3 ? 2.4 : 0.4; } return v; };
  for (const l of K2) { let q = 0; for (const [k, v] of l.cv) for (const i of v) { const m = S[k].sm[i]; q += m.w * (m.t ? m.t[0] : m.lit ? 1 : 0); } l.net = l.cost - l.gain * LAM - q * LAM2 - worth(C[l.i], l.a0, l.a1, l.mm) - worth(C[l.j], l.b0, l.b1, l.mm); }
  // 中が真っ黒な帯と、同じ両端で明らかに劣る進み方は除く
  K2 = K2.filter((l) => { let b = 0, n = 0; for (const [k, v] of l.cv) for (const i of v) { const m = S[k].sm[i]; n += m.w; if (m.t && m.t[0] < 0.1) b += m.w; } return !(b > 300 || (b > 6 && b > n * 0.1)); });
  const pr = new Map(); for (const l of K2) { const id = `${l.i},${l.j},${l.a0},${l.a1},${l.b0},${l.b1}`, p = pr.get(id); if (!p || l.cost < p) pr.set(id, l.cost); } K2 = K2.filter((l) => l.cost <= pr.get(`${l.i},${l.j},${l.a0},${l.a1},${l.b0},${l.b1}`) + 0.3);
  const all = K2.filter((l) => l.net < 0.3); all.sort((a, b) => a.i - b.i || a.a0 - b.a0); all.forEach((l, i) => { l.id = i; });
  const by = new Map(); for (const l of K2) if (l.net < 0) (by.get(l.i) || by.set(l.i, []).get(l.i)).push(l); K2 = []; for (const g of by.values()) { g.sort((a, b) => a.net - b.net); const top = [], ends = new Map(); for (const l of g) { const n = ends.get(l.j) || 0; if (n < (l.j - l.i < 7 ? 12 : 4)) { ends.set(l.j, n + 1); top.push(l); } } K2.push(...top.slice(0, 72)); }
  for (const l of K2) { for (const [k, b] of l.ev) S[k].it.forEach((e, i) => { if ((b[i >> 5] >>> (i & 31)) & 1) e.last = Math.max(e.last ?? -1, l.i); }); for (const [k, v] of l.cv) for (const i of v) { const m = S[k].sm[i]; m.last = Math.max(m.last ?? -1, l.i); } }
  K2.sort((a, b) => a.i - b.i || a.a0 - b.a0); return { L: K2, all, S };
}
/** どの帯もまたがない所で区切る。 */
export function regions(C, L) { const n = C.length, on = new Uint8Array(n); for (const l of L) for (let k = l.i; k < l.j; k++) on[k] = 1; const R = []; let a = 0; for (let k = 0; k < n; k++) if (!on[k]) { R.push([a, k]); a = k + 1; } return R; }
