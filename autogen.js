// 自動譜面。音の一覧から、両手で無理なく叩ける配置を作る。どの仕様でも動く。
//
// hits: [{t, len, p, s, role}]  t,len=tick  p=高さ0〜1(無ければ null)  s=強さ0〜1  role='main'|'accent'|'run'
import { clamp, lerp, rng } from '../core/util.js';
import { Timing, TPB } from '../core/timing.js';

const pickType = (spec, f) => spec.notes.find(f)?.id || null;
export function typeMap(spec) {
  const g = (f) => pickType(spec, f);
  return {
    tap: g((n) => !n.long && n.trig === 'press' && n.fingers === 1 && !n.best) || g((n) => !n.long && n.trig !== 'avoid') || spec.notes[0].id,
    ex: g((n) => !n.long && n.trig === 'press' && n.best), two: g((n) => !n.long && n.fingers === 2),
    flick: g((n) => !n.long && n.trig === 'flick'), trace: g((n) => !n.long && n.trig === 'touch'),
    slide: g((n) => n.long && n.hold === 'follow' && n.tail !== 'flick' && n.trig !== 'touch') || g((n) => n.long && n.hold === 'press'), slideF: g((n) => n.long && n.tail === 'flick'), mash: g((n) => n.long && n.hold === 'mash'),
  };
}

/** level 1(やさしい)〜5(むずかしい)。0.5 刻みも可。 */
export function generate(hits, spec, { level = 3, seed = 1, timing = new Timing(), flicks = true, slides = true } = {}) {
  const st = spec.stage, L = st.lanes, T = typeMap(spec), r = rng(seed), out = [];
  const key = st.snap >= 1 && L <= 10, W = key ? 1 : L >= 10 ? [0, 4, 4, 3, 3, 3][Math.ceil(level)] : Math.max(1, Math.round(L / 4));
  const minGap = [0, 0.5, 0.36, 0.24, 0.16, 0.1][Math.floor(level)] || 0.24, sec = (t) => timing.sec(t);
  const snapW = (x) => clamp(Math.round(x / st.snap) * st.snap, 0, L - W);
  // 難易度に合わせて間引く(強いもの・拍の頭を優先)
  const grid = (t) => (t % (TPB * 4) === 0 ? 0.5 : t % TPB === 0 ? 0.35 : t % (TPB / 2) === 0 ? 0.15 : 0);
  const src = hits.slice().sort((a, b) => a.t - b.t), use = [];
  for (const h of src) {
    const L0 = use[use.length - 1], w = (h.s ?? 0.5) + grid(h.t) + (h.len >= TPB ? 0.2 : 0);
    if (L0 && h.t === L0.t) { if (w > L0.w) use[use.length - 1] = { ...h, w, both: L0.both || h.role === 'accent' }; else if (h.role === 'accent') L0.both = true; continue; }
    if (L0 && sec(h.t) - sec(L0.t) < minGap - 0.004 && !(h.role === 'run' && level >= 2)) { if (w > L0.w + 0.12 && !(use[use.length - 2] && sec(h.t) - sec(use[use.length - 2].t) < minGap - 0.004)) use[use.length - 1] = { ...h, w }; continue; }
    use.push({ ...h, w });
  }
  // 高さ → 横位置(前後の範囲で正規化)
  const ps = use.map((h) => h.p), pos = use.map((h, i) => { if (h.p == null) return 0.5 + Math.sin(i * 1.9) * 0.36; let lo = 1, hi = 0; for (let k = Math.max(0, i - 10); k < Math.min(ps.length, i + 11); k++) if (ps[k] != null) { lo = Math.min(lo, ps[k]); hi = Math.max(hi, ps[k]); } return hi - lo < 0.02 ? 0.5 : lerp(0.04, 0.96, (h.p - lo) / (hi - lo)); });
  const hand = [{ x: L * 0.25, t: -9, until: -9 }, { x: L * 0.75, t: -9, until: -9 }]; let last = 1, runDir = 1, runX = 0;
  const put = (k, t, x, w, p) => { const n = { k, t, x: snapW(x), w: Math.min(w, L) }; n.x = clamp(n.x, 0, L - n.w); if (p) n.p = p; out.push(n); return n; };
  const lane = (c, h) => { // 手ごとの担当範囲に収める
    let x = c * (L - W); const mid = (L - W) / 2, slack = key ? 0.5 : L * 0.12;
    x = h === 0 ? Math.min(x, mid + slack) : Math.max(x, mid - slack);
    const o = hand[1 - h]; if (o.until > -1 && sec(o.untilT || 0) > 0) { if (h === 0 && x + W > o.x) x = o.x - W; if (h === 1 && x < o.x + W) x = o.x + W; }
    return clamp(x, 0, L - W);
  };
  use.forEach((h, i) => {
    const s = sec(h.t), next = use[i + 1], gapN = next ? sec(next.t) - s : 9, free = [0, 1].filter((k) => hand[k].until < s - 0.02);
    if (!free.length) return;
    // 走句は「触れるだけ」で流す
    if (h.role === 'run' && T.trace) {
      if (!use[i - 1] || use[i - 1].role !== 'run' || h.t % (TPB * 2) === 0) { runDir = -runDir; runX = runDir > 0 ? 0 : L - W; }
      put(T.trace, h.t, runX, W); runX = clamp(runX + runDir * Math.max(st.snap, (L - W) / 7), 0, L - W); return;
    }
    let k = free.length === 1 ? free[0] : gapN > 0.6 && s - hand[last].t > 0.6 ? (pos[i] < 0.5 ? 0 : 1) : 1 - last;
    if (free.length === 2 && s - hand[last].t > 0.42) k = pos[i] < 0.46 ? 0 : pos[i] > 0.54 ? 1 : 1 - last;
    let x = snapW(lane(pos[i], k)); if (key && hand[k].t > s - 0.13 && x === hand[k].x) x = snapW(x + (k ? 1 : -1) * (x + (k ? 1 : -1) < 0 || x + (k ? 1 : -1) > L - 1 ? -1 : 1));
    const lenS = sec(h.t + (h.len || 0)) - s, phraseEnd = !next || gapN > 0.95 || (h.len >= TPB && gapN > 0.7);
    last = k; hand[k].x = x; hand[k].t = s;
    if (slides && T.slide && lenS > (level < 2 ? 0.7 : 0.45) && h.len >= TPB * 0.75) {
      const te = h.t + Math.max(TPB / 2, h.len - (level >= 3 ? TPB / 4 : TPB / 2)), nx = key ? x : snapW(lane(next ? pos[i + 1] : 1 - pos[i], k)), pts = [];
      if (!key && level >= 2.5 && h.len >= TPB * 1.5) pts.push({ t: h.t + Math.round((te - h.t) / 2 / 480) * 480, x: snapW(lane(1 - pos[i] * 0.8, k)), w: W, e: 'inout' });
      pts.push({ t: te, x: nx, w: W }); const n = put(flicks && phraseEnd && T.slideF && level >= 2 ? T.slideF : T.slide, h.t, x, W, pts); if (!key) n.e = pts.length > 1 ? 'inout' : level >= 2 ? 'out' : 'linear';
      hand[k].until = sec(te); hand[k].untilT = te; hand[k].x = nx;
    } else if (flicks && T.flick && phraseEnd && level >= 1.5) put(T.flick, h.t, x, W);
    else if (h.role === 'accent' && T.ex && h.w > 1.05) put(T.ex, h.t, clamp(x - 0.5, 0, L - W - 1), W + (key ? 0 : 1));
    else put(T.tap, h.t, x, W);
    // 強い所は両手
    if ((h.both || (h.role === 'accent' && r() < 0.3 + level * 0.1)) && level >= 2.5 && free.length === 2 && gapN > minGap * 1.5) { const o = 1 - k, xo = clamp(key ? L - 1 - x : L - W - x, 0, L - W); if (Math.abs(xo - x) >= W) { put(T.tap, h.t, xo, W); hand[o].x = snapW(xo); hand[o].t = s; } }
  });
  return tidy(out, spec);
}

/** 同じ場所・時刻の重なりを取り除く。 */
export function tidy(notes, spec) {
  const L = spec.stage.lanes, o = []; notes.sort((a, b) => a.t - b.t || a.x - b.x);
  const busy = []; // [until, x, w, line]
  for (const n of notes) {
    n.x = clamp(n.x, 0, Math.max(0, L - n.w));
    const te = n.p ? n.p[n.p.length - 1].t : n.t, hit = busy.some((b) => b[0] >= n.t && (b[3] || 0) === (n.n || 0) && n.x < b[1] + b[2] - 0.01 && n.x + n.w > b[1] + 0.01 && !(b[4] && !n.p));
    if (hit) continue; o.push(n); busy.push([te, n.x, n.w, n.n || 0, false]); if (busy.length > 24) busy.shift();
  }
  return o;
}

/** 音の立ち上がり(秒)から hits を作る。div は1拍の分割数。 */
export function hitsFromOnsets(on, timing, offset, div = 4) {
  const step = TPB / div, m = new Map();
  for (const o of on) { const t = Math.round(timing.tick(o.t - offset) / step) * step; if (t < 0) continue; const e = Math.abs(timing.sec(t) + offset - o.t); if (e > 0.07) continue; const q = m.get(t); if (!q || q.s < o.v) m.set(t, { t, len: step, p: null, s: clamp(o.v, 0, 1), role: o.v > 0.9 && t % TPB === 0 ? 'accent' : 'main' }); }
  const a = [...m.values()].sort((x, y) => x.t - y.t);
  for (let i = 0; i < a.length; i++) { const g = (a[i + 1]?.t ?? a[i].t + TPB) - a[i].t; if (g >= TPB) a[i].len = Math.min(g, TPB * 2); }
  return a;
}
