// 譜面(編集用データ)を、プレイ中に高速に扱える形へ変換する。
import { ease, hash1, rng } from '../core/util.js';
import { Timing, TPB } from '../core/timing.js';
import { compileExpr } from '../core/expr.js';
import { MOVE_VARS } from '../spec/model.js';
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

/**
 * @param opts mirror:左右反転 random:'none'|'random' seed
 */
export function compileChart(chart, spec, opts = {}) {
  const timing = new Timing(chart.timing), L = spec.stage.lanes;
  const types = new Map(), errors = [];
  for (const n of spec.notes) { const t = compileNoteType(n, spec); types.set(n.id, t); errors.push(...t.errors); }
  const fallback = types.values().next().value;
  let last = 0;
  for (const n of chart.notes) last = Math.max(last, endTick(n));
  const chan = new Channels(chart, spec, timing);
  errors.push(...chan.errors);
  const baseBpm = timing.mainBpm(last), endSec = timing.sec(last);
  const scrolls = chart.layers.map((_, i) => new Scroll(chan, i, timing, spec.speed.bpm, baseBpm, endSec));
  const lines = chart.lines || spec.stage.lines, nL = lines.length;
  const perm = laneOrder(spec, opts);
  const X = (x, w) => { if (perm && w === 1 && Number.isInteger(x) && x >= 0 && x < L) return perm[x]; return opts.mirror ? L - x - w : x; };

  const notes = [], items = [], missing = new Set();
  const top = spec.judge.tiers.length - 1;
  for (const n0 of chart.notes) {
    let ty = types.get(n0.k);
    if (!ty) { missing.add(n0.k); ty = fallback; }
    const d = ty.def, long = d.long && n0.p?.length > 0;
    const n = { ...n0, x: X(n0.x, n0.w), p: long ? n0.p.map((q) => ({ ...q, x: X(q.x, q.w) })) : null };
    const layer = Math.min(n.y || 0, scrolls.length - 1), sc = scrolls[layer], t = timing.sec(n.t);
    const r = {
      id: n0.i, i: 0, ty, d, long, line: Math.min(n.n || 0, nL - 1), layer, tick: n.t, t, x: n.x, w: n.w, pos: sc.pos(t), spd: n.v?.speed ?? 1, val: n.v?.v ?? 0, dir: n.v?.dir ?? null, rnd: hash1(n.t * 31 + Math.round(n.x * 97)),
      t1: t, pos1: 0, S: null, state: 0, hitT: 0, holding: false, touch: null, items: [], count: 0, need: 0, graceT: -1, dead: false, lastHold: -9, fx: 0,
    };
    r.pos1 = r.pos;
    const add = (kind, tk, trig, win, weight, x, w, area, combo, bin = false) => {
      const it = { n: r, i: 0, kind, trig, tick: tk, t: timing.sec(tk), t1: 0, x, w, area, win, weight, combo, bin, best: d.best, done: false, tier: -1, dt: 0, seen: -9, arm: null, parts: null, fingers: 1, dir: 'any', dirRule: 'free', head: kind === 'head', sy: 0 };
      r.items.push(it); items.push(it); return it;
    };
    if (long) {
      const te = endTick(n); r.t1 = timing.sec(te); r.pos1 = sc.pos(r.t1);
      r.S = samplePath(n, timing, sc);
      if (d.hold === 'mash') {
        const it = add('mash', n.t, 'mash', ty.headWin, d.weight, n.x, n.w, ty.area, d.combo);
        it.t1 = r.t1; r.need = Math.max(1, Math.round(n.v?.count ?? (r.t1 - r.t) * d.mashRate));
      } else {
        if (d.trig !== 'none') headItem(add('head', n.t, d.trig, ty.headWin, d.weight, n.x, n.w, ty.area, d.combo), d, r);
        const used = new Set([n.t, te]);
        if (d.hold !== 'free') {
          if (d.relay) for (const q of n.p.slice(0, -1)) if (q.k !== 'shape' && !used.has(q.t)) { used.add(q.t); const c = q.k === 'on' ? pathAt(n, q.t) : q; add('relay', q.t, 'touch', ty.bin, d.tickWeight, c.x, c.w, ty.bodyArea, d.combo, true).hide = q.k === 'hide'; }
          if (d.tick > 0) {
            const st = Math.max(30, Math.round(d.tick * TPB));
            for (let k = (Math.floor(n.t / st) + 1) * st; k < te; k += st) if (!used.has(k)) { const q = pathAt(n, k); add('tick', k, 'touch', ty.bin, d.tickWeight, q.x, q.w, ty.bodyArea, d.combo, true); }
          }
        }
        if (d.tail !== 'none') {
          const q = n.p[n.p.length - 1];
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
  notes.sort((a, b) => a.t - b.t || a.x - b.x); notes.forEach((n, i) => { n.i = i; });
  items.sort((a, b) => a.t - b.t || a.x - b.x || a.n.i - b.n.i); items.forEach((n, i) => { n.i = i; });
  if (spec.stage.kind === 'scan') for (const it of items) it.sy = scanY(timing, spec, it.t);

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
      for (let k = i; k < j; k++) { const n = notes[k]; if (n.d.trig === 'none' || n.d.trig === 'avoid' || n.d.trig === 'touch') continue; const key = n.line * 64 + n.layer; if (!by.has(key)) by.set(key, []); by.get(key).push(n); }
      for (const g of by.values()) if (g.length > 1) sims.push({ a: g[0], b: g[g.length - 1] });
    }
    i = j;
  }
  const bars = timing.lines(0, last + TPB * 8).filter((l) => l.measure).map((l) => { const s = timing.sec(l.t); return { t: s, pos: scrolls.map((c) => c.pos(s)) }; });
  return { chart, spec, timing, types, chan, scrolls, lines, notes, items, sims, bars, weight: weight || 1, combo, end: maxEnd, endTick: last, baseBpm, errors, top, maxWin: Math.max(0.05, ...[...types.values()].map((t) => Math.max(t.headWin.maxE, t.headWin.maxL, t.tailWin.maxE, t.tailWin.maxL, t.bin.maxE))) };
}

function headItem(it, d, r) {
  it.fingers = d.fingers; it.dirRule = d.dirRule;
  it.dir = r.dir ?? d.dir;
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
export function chartStats(chart, spec) {
  const timing = new Timing(chart.timing), byType = new Map(), T = [], deco = new Set(spec.notes.filter((d) => d.trig === 'none' && (!d.long || d.hold === 'free')).map((d) => d.id));
  for (const n of chart.notes) { byType.set(n.k, (byType.get(n.k) || 0) + 1); if (!deco.has(n.k)) T.push(timing.sec(n.t)); }
  T.sort((a, b) => a - b);
  let peak = 0;
  for (let i = 0, j = 0; i < T.length; i++) { while (T[i] - T[j] > 1) j++; peak = Math.max(peak, i - j + 1); }
  const span = T.length > 1 ? T[T.length - 1] - T[0] : 0;
  const bins = new Array(48).fill(0);
  if (span > 0) for (const t of T) bins[Math.min(47, Math.floor(((t - T[0]) / span) * 48))]++;
  const rt = compileChart(chart, spec);
  return { count: T.length, combo: rt.combo, byType, peak, avg: span > 0 ? T.length / span : 0, length: rt.end, bins, errors: rt.errors };
}
