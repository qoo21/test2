// 譜面(編集用データ)を、プレイ中に高速に扱える形へ変換する。
import { ease, hash1, lastLE, rng } from '../core/util.js';
import { Timing, TPB } from '../core/timing.js';
import { compileExpr } from '../core/expr.js';
import { hasGrad, stopsOf } from '../core/grad.js';
import { END_NONE, END_SELF, MOVE_VARS, REV_EV, SPEC_EV } from '../spec/model.js';
import { Channels, Scroll } from './channels.js';

/** ノーツ種類の前計算。 */
export function compileNoteType(n, spec) {
  const tiers = spec.judge.tiers, nT = tiers.length - 1;
  const win = (scale, custom) => {
    const E = [], L = [];
    for (let i = 0; i < nT; i++) {
      const c = custom?.[tiers[i].id];
      E.push((c ? c[0] : tiers[i].early * scale) / 1000); L.push((c ? c[1] : tiers[i].late * scale) / 1000);
    }
    return { E, L, maxE: Math.max(0, ...E), maxL: Math.max(0, ...L) };
  };
  const g = n.grace / 1000, mv = {}, errors = [];
  let moves = false;
  for (const k of ['x', 'y', 's', 'r', 'a']) {
    const c = compileExpr(n.move[k], MOVE_VARS, k === 's' || k === 'a' ? 1 : 0);
    mv[k] = c.empty ? null : c.fn;
    if (!c.empty) moves = true;
    if (c.error) errors.push(`ノーツ「${n.name}」の動き(${k}): ${c.error}`);
  }
  return {
    def: n, id: n.id, area: n.area ?? spec.judge.area, bodyArea: n.bodyArea,
    headWin: win(n.win, n.winCustom), tailWin: win(n.tailWin, null), bin: { E: Array(nT).fill(g), L: Array(nT).fill(g), maxE: g, maxL: g },
    move: moves ? mv : null, errors,
  };
}

/** 長いノーツの、時刻 tick での中心の形。 */
export function pathAt(n, t) {
  let a = n;
  for (const b of n.p) {
    if (b.k === 'on') continue; // 線に乗せただけの点は、道のりに影響しない
    if (t <= b.t) {
      const r = b.t > a.t ? ease(a.e || 'linear', (t - a.t) / (b.t - a.t)) : 1;
      return { x: a.x + (b.x - a.x) * r, w: a.w + (b.w - a.w) * r };
    }
    a = b;
  }
  return { x: a.x, w: a.w };
}
export const endTick = (n) => (n.p?.length ? n.p[n.p.length - 1].t : n.t);

function laneOrder(spec, opts) {
  const L = spec.stage.lanes;
  if (opts.random === 'random' && spec.stage.snap >= 1) {
    const r = rng(opts.seed || 1), a = [...Array(L).keys()];
    for (let i = L - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }
  return null;
}

/** 途中で変わる仕様の一覧。先頭は譜面の仕様。[{t, spec, fx, len, flash, i}] specOf は id から仕様を返す関数。 */
export function chartParts(chart, spec, specOf) {
  const out = [{ t: 0, spec, fx: 'cut', len: 0, flash: 0, i: null }];
  if (specOf) for (const e of chart.events.filter((q) => q.k === SPEC_EV && q.v?.spec).sort((a, b) => a.t - b.t)) {
    const s = specOf(e.v.spec); if (!s) continue;
    const p = { t: Math.max(0, e.t), spec: s, fx: e.v.fx || 'morph', len: Math.max(0, e.l || 0), flash: typeof e.v.flash === 'number' ? e.v.flash : 0.25, i: e.i }, z = out[out.length - 1];
    if (p.t === z.t) out[out.length - 1] = { ...p, len: p.t ? p.len : 0 }; else out.push(p);
  }
  return out;
}
/** tick のときに使う仕様の番号。 */
export function partAt(parts, t) { let k = 0; for (let i = 1; i < parts.length; i++) if (parts[i].t <= t) k = i; else break; return k; }

/**
 * 譜面を組み立てる。仕様が途中で変わる譜面は、区間ごとに分けて segs に入れる(変わらない譜面は1つだけ)。
 * @param opts mirror:左右反転 random:'none'|'random' seed specOf:(id)=>仕様
 */
export function compileChart(chart, spec, opts = {}) {
  const timing = new Timing(chart.timing), parts = chartParts(chart, spec, opts.specOf); let last = 0;
  for (const n of chart.notes) last = Math.max(last, endTick(n));
  const G = { timing, last, baseBpm: timing.mainBpm(last), endSec: timing.sec(last) };
  const segs = parts.map((p, k) => { const a = p.t, b = parts[k + 1]?.t ?? Infinity, q = compilePart(chart, p.spec, opts, G, k, a, b); Object.assign(q, { k, fx: p.fx, len: p.len, flash: p.flash, t0: k ? timing.sec(a) : -Infinity, tin: k ? timing.sec(Math.max(0, a - p.len)) : -Infinity, o0: Infinity, o1: Infinity, tickA: a, tickB: b }); return q; });
  // 前の舞台は、またいで続くノーツが終わるまで残す
  for (let k = 0; k + 1 < segs.length; k++) { const s = segs[k], n = segs[k + 1]; s.o1 = Math.max(n.t0, s.end > n.t0 ? s.end + 0.1 : n.t0); s.o0 = s.o1 - (n.t0 - n.tin); }
  let rt = segs[0];
  if (segs.length > 1) {
    const by = (a, b) => a.t - b.t || a.x - b.x;
    rt = { ...segs[0], multi: true, notes: segs.flatMap((s) => s.notes).sort(by), items: segs.flatMap((s) => s.items).sort(by), weight: segs.reduce((a, s) => a + (s.items.length ? s.weight : 0), 0) || 1, combo: segs.reduce((a, s) => a + s.combo, 0), end: Math.max(...segs.map((s) => s.end)), errors: [...new Set(segs.flatMap((s) => s.errors))], maxWin: Math.max(...segs.map((s) => s.maxWin)), texts: segs.flatMap((s) => s.chan.texts) };
  } else rt.texts = rt.chan.texts;
  rt.segs = segs; reverses(chart, rt, segs, timing);
  return rt;
}

/** 逆走演出。区間 [a,b) のノーツを、場所 t から、判定線を起点に逆向きへ流して見せる。 */
function reverses(chart, rt, segs, timing) {
  for (const s of segs) s.revs = [];
  for (const e of chart.events) {
    if (e.k !== REV_EV) continue; const a = Math.max(0, Math.round(e.v?.a ?? 0)), b = Math.round(e.v?.b ?? 0); if (!(b > a)) continue;
    const src = segs[partAt(segs.map((s) => ({ t: s.tickA })), a)], tgt = segs[partAt(segs.map((s) => ({ t: s.tickA })), e.t)], t0 = timing.sec(e.t), A = timing.sec(a), hide = e.v.hide !== 0 && t0 < A;
    const lay = src.scrolls.map((c, l) => { const T = tgt.scrolls[l], p0 = T.pos(t0), pa = c.pos(A), pb = c.pos(timing.sec(b)); let t1 = T.when(p0 + (pb - pa), t0); if (t0 < A) t1 = Math.min(t1, A); return { p0, a: pa, b: pb, t1, T }; });
    const notes = src.notes.filter((n) => n.tick >= a && n.tick < b && (e.y < 0 || n.layer === e.y)), used = notes.length ? [...new Set(notes.map((n) => n.layer))] : [Math.max(0, e.y)], end = Math.max(...used.map((l) => lay[l].t1));
    const r = { i: e.i, t0, t1: end, lay, src, notes, alpha: typeof e.v.alpha === 'number' ? e.v.alpha : 1, bars: src.bars.filter((q) => q.tick >= a && q.tick < b), k: tgt.spec.stage.lanes / src.spec.stage.lanes, sims: src.sims.filter((m) => notes.includes(m.a) && notes.includes(m.b)), gap: t0 < A ? A - end : 1 };
    if (hide) { for (const n of notes) n.hideTo = Math.max(n.hideTo, lay[n.layer].t1); for (const q of r.bars) q.hideTo = Math.max(q.hideTo, lay[0].t1); }
    tgt.revs.push(r);
  }
}

function compilePart(chart, spec, opts, G, part, from, to) {
  const { timing, last, baseBpm, endSec } = G, L = spec.stage.lanes, own = part === 0 && to === Infinity;
  const types = new Map(), errors = [];
  for (const n of spec.notes) { const t = compileNoteType(n, spec); types.set(n.id, t); errors.push(...t.errors); }
  const fallback = types.values().next().value;
  const chan = new Channels(own ? chart : { ...chart, lines: part ? null : chart.lines, events: chart.events.filter((e) => e.t >= from && e.t < to) }, spec, timing);
  errors.push(...chan.errors);
  const scrolls = chart.layers.map((l, i) => new Scroll(chan, i, timing, spec.speed.bpm, baseBpm, endSec, l.speed ?? 1));
  const lines = (part ? null : chart.lines) || spec.stage.lines, nL = lines.length;
  // 長いノーツの始点・終点に使う種類。null=なし
  const endOf = (v, ty) => (v === END_NONE ? null : !v || v === END_SELF || !types.has(v) ? ty : types.get(v));
  const perm = laneOrder(spec, opts);
  const X = (x, w) => { if (perm && w === 1 && Number.isInteger(x) && x >= 0 && x < L) return perm[x]; return opts.mirror ? L - x - w : x; };

  const notes = [], items = [], missing = new Set();
  const top = spec.judge.tiers.length - 1;
  for (const n0 of chart.notes) {
    if (!own && (n0.t < from || n0.t >= to)) continue;
    let ty = types.get(n0.k);
    if (!ty) { missing.add(n0.k); ty = fallback; }
    const d = ty.def, long = d.long && n0.p?.length > 0;
    const n = { ...n0, x: X(n0.x, n0.w), p: long ? n0.p.map((q) => ({ ...q, x: X(q.x, q.w) })) : null };
    const layer = Math.min(n.y || 0, scrolls.length - 1), sc = scrolls[layer], t = timing.sec(n.t);
    const r = {
      id: n0.i, i: 0, ty, d, long, line: Math.min(n.n || 0, nL - 1), layer, tick: n.t, t, x: n.x, w: n.w, pos: sc.pos(t), spd: n.v?.speed ?? 1, val: n.v?.v ?? 0, dir: n.v?.dir ?? null, rnd: hash1(n.t * 31 + Math.round(n.x * 97)),
      hd: d, td: null, hty: ty, tty: null, seg: part, jl: 0, jr: 0, grad: null, hideTo: -Infinity, sy: spec.stage.kind === 'scan' ? scanY(timing, spec, t) : 0,
      t1: t, pos1: 0, S: null, state: 0, hitT: 0, holding: false, touch: null, items: [], count: 0, need: 0, graceT: -1, dead: false, lastHold: -9, fx: 0,
    };
    r.pos1 = r.pos;
    const add = (kind, tk, trig, win, weight, x, w, area, combo, bin = false, as = d) => {
      const it = { n: r, d: as, i: 0, kind, trig, tick: tk, t: timing.sec(tk), t1: 0, x, w, area, win, weight, combo, bin, best: as.best, done: false, tier: -1, dt: 0, seen: -9, arm: null, parts: null, fingers: 1, dir: 'any', dirRule: 'free', head: kind === 'head', sy: 0 };
      r.items.push(it); items.push(it); return it;
    };
    if (long) {
      const te = endTick(n); r.t1 = timing.sec(te); r.pos1 = sc.pos(r.t1);
      r.S = samplePath(n, timing, sc); if (hasGrad(n, d.look.body)) { const g = stopsOf(n, d.look.body); for (const q of [...g.c, ...g.a]) q[0] = timing.sec(q[0]); r.grad = g; }
      if (d.hold === 'mash') {
        const it = add('mash', n.t, 'mash', ty.headWin, d.weight, n.x, n.w, ty.area, d.combo);
        it.t1 = r.t1; r.need = Math.max(1, Math.round(n.v?.count ?? (r.t1 - r.t) * d.mashRate));
      } else {
        const H = endOf(n.h || d.headAs, ty), Z = endOf(n.z || d.tailAs, ty), h = H?.def; r.hty = H; r.hd = h || null;
        if (h && h.trig !== 'none' && h.trig !== 'avoid') headItem(add('head', n.t, h.trig, H.headWin, h.weight, n.x, n.w, H.area, h.combo, false, h), h, r);
        const used = new Set([n.t, te]);
        if (d.hold !== 'free') {
          if (d.relay) for (const q of n.p.slice(0, -1)) if (q.k !== 'shape' && !used.has(q.t)) { used.add(q.t); const c = q.k === 'on' ? pathAt(n, q.t) : q; add('relay', q.t, 'touch', ty.bin, d.tickWeight, c.x, c.w, ty.bodyArea, d.combo, true).hide = q.k === 'hide'; }
          if (d.tick > 0) {
            const st = Math.max(30, Math.round(d.tick * TPB));
            for (let k = (Math.floor(n.t / st) + 1) * st; k < te; k += st) if (!used.has(k)) { const q = pathAt(n, k); add('tick', k, 'touch', ty.bin, d.tickWeight, q.x, q.w, ty.bodyArea, d.combo, true); }
          }
        }
        const q = n.p[n.p.length - 1];
        if (Z && Z !== ty) { // 終点を別のノーツにする
          const z = Z.def; r.td = z; r.tty = Z; r.tail = { x: q.x, w: q.w, t: r.t1 };
          if (z.trig !== 'none' && z.trig !== 'avoid') headItem(add('tail', te, z.trig, Z.headWin, z.weight, q.x, q.w, Math.max(Z.area, ty.bodyArea), z.combo, false, z), z, r);
        } else if (Z && d.tail !== 'none') {
          const it = add('tail', te, d.tail === 'keep' ? 'touch' : d.tail, ty.tailWin, d.weight, q.x, q.w, Math.max(ty.area, ty.bodyArea), d.combo);
          if (d.tail === 'flick') { it.dir = r.dir ?? d.tailDir; it.dirRule = d.dirRule; }
        }
      }
    } else if (d.trig !== 'none') {
      if (d.trig === 'avoid') { const it = add('mine', n.t, 'avoid', ty.headWin, 0, n.x, n.w, Math.min(ty.area, 0), false); it.mineE = ty.headWin.E[0]; it.mineL = ty.headWin.L[0]; } else headItem(add('head', n.t, d.trig, ty.headWin, d.weight, n.x, n.w, ty.area, d.combo), d, r);
    }
    r.hasHead = r.items.some((q) => q.kind === 'head' || q.kind === 'mash'); r.hasTail = r.items.some((q) => q.kind === 'tail' || q.kind === 'mash');
    notes.push(r);
  }
  if (missing.size) errors.push(`この仕様に無いノーツ種類があります: ${[...missing].join(', ')}`);
  notes.sort((a, b) => a.t - b.t || a.x - b.x); notes.forEach((n, i) => { n.i = i; }); joins(notes);
  items.sort((a, b) => a.t - b.t || a.x - b.x || a.n.i - b.n.i); items.forEach((n, i) => { n.i = i; });
  if (spec.stage.kind === 'scan') for (const it of items) it.sy = scanY(timing, spec, it.t);
  joinTails(items);

  let weight = 0, combo = 0, maxEnd = 0;
  for (const it of items) { weight += it.weight; if (it.combo) combo++; maxEnd = Math.max(maxEnd, it.t, it.t1); }
  for (const n of notes) maxEnd = Math.max(maxEnd, n.t1);

  // 同時押しの線
  const sims = [];
  for (let i = 0; i < notes.length;) {
    let j = i + 1;
    while (j < notes.length && notes[j].tick === notes[i].tick) j++;
    if (j - i > 1) {
      const by = new Map();
      for (let k = i; k < j; k++) { const n = notes[k]; if (!n.hd || n.hd.trig === 'none' || n.hd.trig === 'avoid' || n.hd.trig === 'touch') continue; const key = n.line * 64 + n.layer; if (!by.has(key)) by.set(key, []); by.get(key).push(n); }
      for (const g of by.values()) if (g.length > 1 && !g.every((n, q) => !q || (n.jl && g[q - 1].jr))) sims.push({ a: g[0], b: g[g.length - 1] }); // すき間なく並ぶノーツどうしは、線でつながない(1つに見えてしまうため)
    }
    i = j;
  }
  const bars = timing.lines(from, Math.min(to - 1, last + TPB * 8)).filter((l) => l.measure).map((l) => { const s = timing.sec(l.t); return { t: s, tick: l.t, pos: scrolls.map((c) => c.pos(s)), hideTo: -Infinity }; });
  return { chart, spec, timing, types, chan, scrolls, lines, notes, items, sims, bars, layers: chart.layers, weight: weight || 1, combo, end: maxEnd, endTick: last, baseBpm, errors, top, maxWin: Math.max(0.05, ...[...types.values()].map((t) => Math.max(t.headWin.maxE, t.headWin.maxL, t.tailWin.maxE, t.tailWin.maxL, t.bin.maxE))) };
}

function headItem(it, d, r) {
  it.fingers = d.fingers; it.dirRule = d.dirRule;
  it.dir = r.dir ?? d.dir;
}
/** 同じ時刻に、すき間なく隣り合うノーツに印をつける(描くときに、間をあけて2つに見せる)。 */
function joins(N) {
  for (let i = 0; i < N.length;) {
    let j = i + 1; while (j < N.length && N[j].tick === N[i].tick) j++;
    for (let a = i; a < j; a++) for (let b = a + 1; b < j; b++) { const p = N[a], q = N[b]; if (p.line !== q.line || !p.hd || !q.hd) continue; if (Math.abs(p.x + p.w - q.x) < 0.1) { p.jr = 1; q.jl = 1; } else if (Math.abs(q.x + q.w - p.x) < 0.1) { q.jr = 1; p.jl = 1; } }
    i = j;
  }
}
/** 終点どうし、終点とほかのノーツの頭が隣り合うときも同じ。 */
function joinTails(items) {
  const by = new Map(); for (const it of items) if (it.kind === 'tail' || it.kind === 'head' || it.kind === 'mine') { const k = it.tick + '|' + it.n.line; if (!by.has(k)) by.set(k, []); by.get(k).push(it); }
  for (const L of by.values()) if (L.length > 1 && L.some((q) => q.kind === 'tail')) for (const p of L) for (const q of L) if (p !== q && Math.abs(p.x + p.w - q.x) < 0.1) { p.jr = 1; q.jl = 1; if (p.kind !== 'tail') p.n.jr = 1; if (q.kind !== 'tail') q.n.jl = 1; }
}

function samplePath(n, timing, sc) {
  const out = [];
  let a = n, ta = timing.sec(a.t);
  const push = (t, x, w) => out.push(t, sc.pos(t), x, w);
  push(ta, a.x, a.w);
  for (const b of n.p) {
    if (b.k === 'on') continue;
    const tb = timing.sec(b.t), e = a.e || 'linear', straight = sc.simple && (e === 'linear' || (a.x === b.x && a.w === b.w));
    if (tb > ta) {
      if (e === 'hold') { push(tb, a.x, a.w); push(tb, b.x, b.w); } else {
        const k = straight ? 1 : Math.min(96, Math.max(6, Math.ceil((tb - ta) / 0.02)));
        for (let q = 1; q <= k; q++) { const r = ease(e, q / k), t = ta + ((tb - ta) * q) / k; push(q === k ? tb : t, a.x + (b.x - a.x) * r, a.w + (b.w - a.w) * r); }
      }
    } else push(tb, b.x, b.w);
    a = b; ta = tb;
  }
  return Float64Array.from(out);
}

/** samples から時刻 t の x,w を求める。 */
export function sampleAt(S, t, out) {
  const n = S.length / 4;
  let lo = 0, hi = n - 1;
  if (t <= S[0]) { out[0] = S[2]; out[1] = S[3]; return out; }
  if (t >= S[hi * 4]) { out[0] = S[hi * 4 + 2]; out[1] = S[hi * 4 + 3]; return out; }
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (S[m * 4] <= t) lo = m; else hi = m; }
  const d = S[hi * 4] - S[lo * 4], r = d > 0 ? (t - S[lo * 4]) / d : 1;
  out[0] = S[lo * 4 + 2] + (S[hi * 4 + 2] - S[lo * 4 + 2]) * r;
  out[1] = S[lo * 4 + 3] + (S[hi * 4 + 3] - S[lo * 4 + 3]) * r;
  return out;
}

/** スキャン型: 時刻 t の判定線の高さ(0=上,1=下)。往復する。 */
export function scanY(timing, spec, t) {
  const b = timing.tick(t) / TPB / spec.stage.scanBeats, f = ((b % 2) + 2) % 2;
  return f < 1 ? 1 - f : f - 1;
}

/** 譜面の統計(密度・種類別の数)。触らなくてよい飾りは、合計に数えない。 */
export function chartStats(chart, spec, specOf) {
  const timing = new Timing(chart.timing), byType = new Map(), types = new Map(), T = [], parts = chartParts(chart, spec, specOf);
  for (const n of chart.notes) {
    const N = parts[partAt(parts, n.t)].spec.notes, d = N.find((q) => q.id === n.k), hit = (id) => { const q = id && N.find((x) => x.id === id); return !!q && q.trig !== 'none'; }; byType.set(n.k, (byType.get(n.k) || 0) + 1);
    const name = d?.name || n.k, y = types.get(name) || { name, color: d?.look.color || '#8a8f99', n: 0 }; y.n++; types.set(name, y); // 途中で仕様が変わる譜面は、名前でまとめる
    if (!(d && d.trig === 'none' && (!d.long || d.hold === 'free') && !hit(n.h) && !hit(n.z))) T.push(timing.sec(n.t));
  }
  T.sort((a, b) => a - b);
  let peak = 0;
  for (let i = 0, j = 0; i < T.length; i++) { while (T[i] - T[j] > 1) j++; peak = Math.max(peak, i - j + 1); }
  const span = T.length > 1 ? T[T.length - 1] - T[0] : 0;
  const bins = new Array(48).fill(0);
  if (span > 0) for (const t of T) bins[Math.min(47, Math.floor(((t - T[0]) / span) * 48))]++;
  const rt = compileChart(chart, spec, { specOf });
  return { count: T.length, combo: rt.combo, byType, types: [...types.values()], peak, avg: span > 0 ? T.length / span : 0, length: rt.end, bins, errors: rt.errors };
}
