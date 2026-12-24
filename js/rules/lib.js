// 配置ルールで使える値・関数・情報。説明文は、入力の候補・説明の吹き出し・一覧にそのまま使う。
import { TPB } from '../core/timing.js';
import { chartParts, endTick, partAt, pathAt } from '../game/compile.js';
import { END_NONE, END_SELF, REV_EV, SPEC_EV } from '../spec/model.js';
import { Du, RuleError, Tm, fmt, order, same, truthy } from './lang.js';

const EPS = 2; // 同じ時刻とみなす tick の差
const L = (t) => ({ list: t });
/** 似た名前を探す。 */
export function near2(s, all) { let best = null, bd = 3; const a = s.toLowerCase(); for (const w of new Set(all)) { const b = w.toLowerCase(); if (a === b) return w; if (Math.abs(a.length - b.length) > 3) continue; let p = Array.from({ length: b.length + 1 }, (_, i) => i), o = null; for (let i = 1; i <= a.length; i++) { const q = [i]; for (let j = 1; j <= b.length; j++) { q[j] = Math.min(p[j] + 1, q[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); if (o && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) q[j] = Math.min(q[j], o[j - 2] + 1); } o = p; p = q; } const d = p[b.length] - (b.startsWith(a) || a.startsWith(b) ? 1.5 : 0); if (d < bd && d < Math.max(a.length, 2) * 0.6) { bd = d; best = w; } } return best; }

// ---- 譜面を、ルールから見える形にする ----
class RNote {
  constructor(n, spec, T, idx) {
    this.kind = 'note'; this.id = n.i; this.n = n; this.spec = spec; this.idx = idx; const d = (this.d = spec.notes.find((q) => q.id === n.k) || null), e = endTick(n); this.time = new Tm(n.t, T.sec(n.t)); this.end = n.p ? new Tm(e, T.sec(e)) : this.time;
    const pick = (v) => (v && v !== END_SELF && v !== d?.id ? spec.notes.find((q) => q.id === v) : null); if (!n.p) { this.H = d; this.Z = undefined; } else { const h = n.h || d?.headAs, z = n.z || d?.tailAs; this.H = h === END_NONE ? null : pick(h) || d; this.Z = z === END_NONE ? null : pick(z) || (d?.tail === 'none' ? null : { ...d, own: true, trig: { flick: 'flick', release: 'release' }[d?.tail] || 'touch' }); }
  }
  get name() { return this.d?.name || this.n.k; }
  get last() { return this.n.p ? this.n.p[this.n.p.length - 1] : this.n; }
  get points() { if (this._p) return this._p; const n = this.n, T = this.T; let i = 0; const mk = (q, type) => { const s = q.k === 'on' ? { ...q, ...pathAt(n, q.t) } : q; return { kind: 'point', note: this, name: { start: '始点', relay: '中継点', end: '終点' }[type], type, time: new Tm(q.t, T.sec(q.t)), x: s.x, w: s.w, rel: q.k || '', idx: ++i, id: n.i + ':' + i }; }; return (this._p = n.p ? [mk(n, 'start'), ...n.p.map((q, j) => mk(q, j < n.p.length - 1 ? 'relay' : 'end'))] : [mk(n, 'start')]); }
  /** tick の所の横の位置と幅。範囲の外なら null */
  pos(t) { const n = this.n; if (!n.p) return Math.abs(t - n.t) <= EPS ? n : null; if (t < n.t - EPS || t > this.end.t + EPS) return null; return pathAt(n, Math.max(n.t, Math.min(this.end.t, t))); }
  near(t) { const n = this.n; return n.p ? pathAt(n, Math.max(n.t, Math.min(this.end.t, t))) : n; }
}
/** chart と仕様から、ルールが見る世界を作る。o: {timing, specOf, dur(曲の長さ・秒), rt(組み立てた譜面)} */
export function makeCtx(chart, spec, o) {
  const T = o.timing, P = chartParts(chart, spec, o.specOf), tm = (t) => new Tm(t, T.sec(t)), notes = chart.notes.map((n, i) => { const r = new RNote(n, P[partAt(P, n.t)].spec, T, i + 1); r.T = T; r.layers = chart.layers; return r; });
  let maxLen = 0, last = 0; for (const n of notes) { maxLen = Math.max(maxLen, n.end.t - n.time.t); last = Math.max(last, n.end.t); }
  const from = (t) => { let lo = 0, hi = notes.length; while (lo < hi) { const m = (lo + hi) >> 1; if (notes[m].time.t < t) lo = m + 1; else hi = m; } return lo; };
  const C = {
    chart, spec, timing: T, notes, parts: P, rt: o.rt || null, songEnd: o.dur ? new Tm(T.tick(o.dur - chart.offset), o.dur - chart.offset) : null, end: last, tm,
    at: (t) => { const out = []; for (let i = from(t.t - EPS); i < notes.length && notes[i].time.t <= t.t + EPS; i++) out.push(notes[i]); return out; },
    holding: (t) => { const out = []; for (let i = from(t.t - maxLen - EPS); i < notes.length && notes[i].time.t < t.t - EPS; i++) if (notes[i].end.t > t.t + EPS) out.push(notes[i]); return out; },
    between: (a, b) => { const out = []; for (let i = from(a.t - 0.01); i < notes.length && notes[i].time.t < b.t - 0.01; i++) out.push(notes[i]); return out; },
    near: (n, w) => { const [a, b] = w.t === w.t ? [n.time.t - w.t, n.time.t + w.t] : [T.tick(n.time.s - w.s), T.tick(n.time.s + w.s)], out = []; for (let i = from(a - 0.01); i < notes.length && notes[i].time.t <= b + 0.01; i++) if (notes[i] !== n) out.push(notes[i]); return out; },
    specAt: (t) => P[partAt(P, t)].spec,
    /** その瞬間に必要な指の数。押さえている指の上にある「触れるだけ」「はじく」は、同じ指で取れるので数えない。 */
    fingers(t) {
      const hold = C.holding(t).filter((n) => n.d && n.d.hold !== 'free'), at = C.at(t); let c = 0; for (const h of hold) c += h.d.fingers || 1;
      for (const n of at) { const d = n.d; if (!d || (n.H ? n.H.trig === 'avoid' : !d.long)) continue; const body = d.long && d.hold !== 'free'; if (!body && (!n.H || n.H.trig === 'none')) continue; if (!body && (n.H.trig === 'touch' || n.H.trig === 'flick') && hold.some((h) => { const q = h.near(t.t); return Math.min(q.x + q.w, n.n.x + n.n.w) - Math.max(q.x, n.n.x) > 0.01; })) continue; c += Math.max(d.fingers || 1, n.H?.fingers || 1); }
      return c;
    },
  };
  const revLen = (e) => { for (const s of C.rt?.segs || []) for (const g of s.revs || []) if (g.i === e.i && Number.isFinite(g.t1)) return Math.max(0, T.tick(g.t1) - e.t); return 0; };
  const lazy = (k, f) => { let v; Object.defineProperty(C, k, { get: () => (v ??= f()) }); };
  lazy('times', () => { const out = []; for (const n of notes) if (!out.length || n.time.t > out[out.length - 1].t + 0.01) out.push(n.time); return out; });
  lazy('bars', () => T.lines(0, last).filter((q) => q.measure).map((q) => tm(q.t))); lazy('beats', () => T.lines(0, last).map((q) => tm(q.t)));
  lazy('points', () => notes.filter((n) => n.n.p).flatMap((n) => n.points));
  lazy('events', () => { const ev = (id, type, name, t, l, v, e) => ({ kind: 'event', id, type, name, time: tm(t), end: tm(t + (l || 0)), val: v, e }); return [...chart.timing.bpms.map((b) => ev('b' + b.t, 'bpm', 'BPM変更', b.t, 0, b.bpm)), ...chart.timing.sigs.map((b) => ev('s' + b.t, 'sig', '拍子変更', b.t, 0, b.n)), ...chart.events.map((e) => { const d = C.specAt(e.t).events.find((q) => q.id === e.k), first = d?.params[0]; return e.k === REV_EV ? ev(e.i, 'reverse', '逆走', e.t, revLen(e), 1, e) : e.k === SPEC_EV ? ev(e.i, 'spec', '仕様の切り替え', e.t, 0, 1, e) : ev(e.i, e.k, d?.name || e.k, e.t, e.l, typeof e.v[first?.id] === 'number' ? e.v[first.id] : first?.def ?? null, e); })].sort((a, b) => a.time.t - b.time.t); });
  return C;
}

// ---- 値 ----
const c = (ty, f, doc) => ({ ty, f, doc });
export const CONSTS = {
  notes: c(L('note'), (C) => C.notes, 'すべてのノーツ。早い順に並んでいます'), times: c(L('time'), (C) => C.times, 'ノーツが始まる時刻。同時押しは1つにまとまります'), bars: c(L('time'), (C) => C.bars, '小節の頭の時刻。最後のノーツまで'), beats: c(L('time'), (C) => C.beats, '拍の頭の時刻。最後のノーツまで'),
  points: c(L('point'), (C) => C.points, '長いノーツの、始点・中継点・終点'), events: c(L('event'), (C) => C.events, 'BPM変更・ソフランなどの演出'), lanes: c('num', (C) => C.spec.stage.lanes, 'レーンの数(最初の仕様)。ノーツごとに調べるときは a.lanes'), songEnd: c('time', (C) => C.songEnd, '曲が終わる時刻。曲が無いときは none'), difficulty: c('str', (C) => C.chart.name, '難易度の名前(MASTER など)'), level: c('str', (C) => C.chart.level, '譜面のレベル(文字)'),
};

// ---- 情報(ドットの後ろに書くもの) ----
const p = (ty, f, doc) => ({ ty, f, doc });
const T0 = (f) => ({ bar: p('num', (v, C) => C.timing.pos(f(v).t).m + 1, '何小節目か(1から)'), beat: p('num', (v, C) => { const q = C.timing.pos(f(v).t); return q.b + 1 + q.r / q.sig.beat; }, '小節の中の何拍目か(1から。裏拍は 1.5 など)') });
const DIR = { up: -90, down: 90, left: 180, right: 0 };
export const PROPS = {
  note: {
    time: p('time', (n) => n.time, '始まりの時刻'), end: p('time', (n) => n.end, '終わりの時刻。短いノーツは始まりと同じ'), length: p('dur', (n) => new Du(n.end.t - n.time.t, n.end.s - n.time.s), '長さ。短いノーツは 0'), ...T0((n) => n.time),
    left: p('num', (n) => n.n.x, '左端の位置。いちばん左が 0'), right: p('num', (n) => n.n.x + n.n.w, '右端の位置'), width: p('num', (n) => n.n.w, '幅(レーン)'), center: p('num', (n) => n.n.x + n.n.w / 2, '中心の位置'), lane: p('num', (n) => Math.floor(n.n.x + 1e-6) + 1, '左端が何番目のレーンか(1から)'),
    endLeft: p('num', (n) => n.last.x, '終点の左端'), endRight: p('num', (n) => n.last.x + n.last.w, '終点の右端'), endWidth: p('num', (n) => n.last.w, '終点の幅'), endCenter: p('num', (n) => n.last.x + n.last.w / 2, '終点の中心'),
    type: p('str', (n) => n.n.k, '種類の id。仕様の中での名前("tap" など)'), name: p('str', (n) => n.name, '種類の名前("タップ" など)'), known: p('bool', (n) => !!n.d, 'その種類が、仕様にあるか'),
    long: p('bool', (n) => !!n.n.p, '長いノーツか(スライド・ホールドなど)'), tap: p('bool', (n) => !n.n.p && n.d?.trig === 'press', '短い「押す」ノーツか'), press: p('bool', (n) => n.H?.trig === 'press', '始まりが「押す」か。長いノーツも含みます'), flick: p('bool', (n) => n.H?.trig === 'flick', '始まりが「はじく」か'), tailFlick: p('bool', (n) => n.Z?.trig === 'flick', '終わりが「はじく」か'), trace: p('bool', (n) => n.H?.trig === 'touch', '「触れるだけ」のノーツか'), release: p('bool', (n) => n.H?.trig === 'release', '「離す」ノーツか'), mine: p('bool', (n) => n.H?.trig === 'avoid', '「避ける」ノーツ(地雷)か'), guide: p('bool', (n) => !!n.d && n.d.trig === 'none' && (!n.n.p || n.d.hold === 'free'), '判定しない飾りか(ガイド線など)'), mash: p('bool', (n) => !!n.n.p && n.d?.hold === 'mash', '連打のノーツか'), hold: p('bool', (n) => !!n.n.p && n.d?.hold === 'press', '「押し続ける」長いノーツか'),
    head: p('str', (n) => (n.H && n.H.trig !== 'none' ? n.H.name : null), '始点のノーツの名前。始点が無いときは none'), tail: p('str', (n) => (n.Z ? n.Z.name : null), '終点のノーツの名前。終点が無いときは none'), hasHead: p('bool', (n) => !!n.H && n.H.trig !== 'none', '始点があるか'), hasTail: p('bool', (n) => !!n.Z && n.Z.trig !== 'none', '終点があるか'), judged: p('bool', (n) => !!n.d && !(n.d.trig === 'none' && (!n.n.p || n.d.hold === 'free')) , '判定があるか'),
    fingers: p('num', (n) => n.d?.fingers || 1, '取るのに必要な指の数'), dir: p('num', (n) => n.n.v?.dir ?? DIR[n.H?.dir] ?? null, 'はじく向き(度)。右0、上-90、左180、下90。決めていないときは none'), speed: p('num', (n) => n.n.v?.speed ?? 1, '個別の速さ(倍)'), value: p('num', (n) => n.n.v?.v ?? 0, '個別値 v'),
    layer: p('num', (n) => (n.n.y || 0) + 1, 'レイヤーの番号(1から)'), layerName: p('str', (n) => n.layers[n.n.y || 0]?.name || '', 'レイヤーの名前'), line: p('num', (n) => (n.n.n || 0) + 1, '判定ラインの番号(1から)'), lanes: p('num', (n) => n.spec.stage.lanes, 'その場所のレーンの数'), spec: p('str', (n) => n.spec.name, 'その場所の仕様の名前'),
    points: p(L('point'), (n) => n.points, '始点・中継点・終点の一覧'), relays: p(L('point'), (n) => n.points.filter((q) => q.type === 'relay'), '中継点だけの一覧'), index: p('num', (n) => n.idx, '譜面の中で何番目のノーツか(1から)'),
  },
  point: { time: p('time', (q) => q.time, 'その点の時刻'), ...T0((q) => q.time), left: p('num', (q) => q.x, '左端の位置'), right: p('num', (q) => q.x + q.w, '右端の位置'), width: p('num', (q) => q.w, '幅(レーン)'), center: p('num', (q) => q.x + q.w / 2, '中心の位置'), type: p('str', (q) => q.type, '"start"(始点) か "relay"(中継点) か "end"(終点)'), name: p('str', (q) => q.name, '始点・中継点・終点'), visible: p('bool', (q) => q.type !== 'relay' || q.rel === '' || q.rel === 'on', '見える点か'), judged: p('bool', (q) => q.rel !== 'shape', '判定がある点か(曲げ点は無し)'), note: p('note', (q) => q.note, 'その点を持つ長いノーツ'), index: p('num', (q) => q.idx, '何番目の点か(始点が1)') },
  event: { time: p('time', (e) => e.time, '始まりの時刻'), end: p('time', (e) => e.end, '終わりの時刻'), length: p('dur', (e) => new Du(e.end.t - e.time.t, e.end.s - e.time.s), '長さ'), ...T0((e) => e.time), type: p('str', (e) => e.type, '種類の id。"bpm"、"sig"、"scroll"(ソフラン)、"reverse"(逆走)、"spec"(仕様の切り替え) など'), name: p('str', (e) => e.name, '種類の名前'), value: p('num', (e) => e.val, '最初の値(ソフランなら倍率、BPM変更ならBPM)'), layer: p('num', (e) => (e.e ? (e.e.y < 0 ? 0 : e.e.y + 1) : 0), '効くレイヤーの番号。全部に効くときは 0') },
  time: { ...T0((t) => t), sec: p('num', (t) => t.s, '1小節目の頭からの秒'), ms: p('num', (t) => t.s * 1000, '1小節目の頭からのミリ秒') },
  dur: { ms: p('num', (d, C) => (d.s === d.s ? d.s : null) * 1000, 'ミリ秒の数'), sec: p('num', (d) => (d.s === d.s ? d.s : null), '秒の数'), beats: p('num', (d) => (d.t === d.t ? d.t / TPB : null), '拍の数') },
  list: { length: p('num', (a) => a.length, '個数'), first: p((t) => t.list, (a) => a[0] ?? null, '最初の1つ'), last: p((t) => t.list, (a) => a[a.length - 1] ?? null, '最後の1つ') },
  str: { length: p('num', (s) => [...s].length, '文字数') },
};

// ---- 関数 ----
const span = (a, b) => { const t = Math.max(a.time.t, b.time.t); return [a.near(t), b.near(t)]; };
const wide = (q, r) => Math.min(q.x + q.w, r.x + r.w) - Math.max(q.x, r.x);
/** a と b が同時にある間の、調べる時刻。 */
const both = (a, b) => { const lo = Math.max(a.time.t, b.time.t), hi = Math.min(a.end.t, b.end.t), out = []; if (hi < lo) return out; const S = new Set([lo, hi]); for (const n of [a, b]) for (const q of n.n.p || []) if (q.t > lo && q.t < hi) S.add(q.t); const A = [...S].sort((x, y) => x - y); A.forEach((t, i) => { out.push(t); if (i + 1 < A.length) for (let k = 1; k < 8; k++) out.push(t + ((A[i + 1] - t) * k) / 8); }); return out; };
const need = (v, k, m) => { if (!v || v.kind !== k) throw new RuleError(m, 0); return v; };
const el = (t) => (t && t.list ? t.list : 'any'), arr = (v) => { if (Array.isArray(v)) return v; throw new RuleError('一覧を渡してください', 0); };
const GRIDS = [1, 2, 4, 8, 12, 16, 24, 32, 48, 64, 96, 128, 192, 384, 1920];
const onGrid = (C, t, n) => { const st = (TPB * 4) / n, d = t.t - C.timing.pos(t.t + 0.01).start, r = Math.abs(d / st - Math.round(d / st)) * st; return r <= (Number.isInteger(st) ? 0.5 : 1.01); };
const best = (sg) => (C, a, f, ...r) => { if (!Array.isArray(a)) { let b = a; for (const v of [f, ...r]) if (v !== undefined && !(sg * order(v, b) <= 0)) b = v; return b; } let b = null; for (let i = 0; i < a.length; i++) { const v = typeof f === 'function' ? f(a[i], i + 1) : a[i]; if (v == null) continue; if (b === null || sg * order(v, b) > 0) b = v; } return b; };
const total = (C, a, f) => { let s = 0, du = null; arr(a).forEach((x, i) => { const v = f ? f(x, i + 1) : x; if (v == null) return; if (v instanceof Du) du = du ? new Du(du.t + v.t, du.s + v.s) : v; else if (typeof v === 'number') s += v; else if (typeof v === 'boolean') s += v ? 1 : 0; else throw new RuleError('数か長さだけを足せます', 0); }); return du || s; };
const F = (sig, args, ret, f, doc, ex, x = {}) => ({ sig, args, ret, f, doc, ex, ...x });
const side = (g) => (C, a, t) => { const q = need(a, 'note', 'ノーツを渡してください').pos(t.t); return q ? g(q) : null; };
export const GROUPS = [['位置と重なり', ['overlap', 'gap', 'maxOverlap', 'crosses', 'inside', 'leftAt', 'rightAt', 'centerAt', 'widthAt']], ['まわりのノーツ', ['near', 'at', 'holding', 'between', 'prev', 'next', 'fingers']], ['時間', ['bar', 'sec', 'onGrid', 'grid', 'bpm', 'scroll']], ['一覧', ['count', 'any', 'all', 'filter', 'map', 'sum', 'avg', 'min', 'max', 'first', 'last', 'sort', 'unique', 'range']], ['数と文字', ['abs', 'round', 'floor', 'ceil', 'sqrt', 'clamp', 'sign', 'ms', 'str', 'join', 'contains', 'startsWith', 'param']]];
export const FUNCS = {
  overlap: F('overlap(a, b)', ['note', 'note'], 'num', (C, a, b) => { const [q, r] = span(a, b); return Math.max(0, wide(q, r)); }, '横に重なっている幅(レーン)。重なっていなければ 0。長いノーツは、もう片方が始まる瞬間の形で調べます', 'when overlap(a, b) > 0'),
  gap: F('gap(a, b)', ['note', 'note'], 'num', (C, a, b) => { const [q, r] = span(a, b); return -wide(q, r); }, '横のすき間(レーン)。ぴったり隣なら 0、重なっていればマイナス', 'when gap(a, b) >= 6'),
  maxOverlap: F('maxOverlap(a, b)', ['note', 'note'], 'num', (C, a, b) => Math.max(0, ...both(a, b).map((t) => wide(a.near(t), b.near(t)))), '2つが同時にある間で、いちばん大きく重なったときの幅', 'when a.long and b.long and maxOverlap(a, b) > 0', { cost: 40 }),
  crosses: F('crosses(a, b)', ['note', 'note'], 'bool', (C, a, b) => { let s = 0; for (const t of both(a, b)) { const q = a.near(t), r = b.near(t), d = q.x + q.w / 2 - r.x - r.w / 2; if (Math.abs(d) < 1e-6) continue; if (s && Math.sign(d) !== s) return true; s = Math.sign(d); } return false; }, '同時に流れている間に、左右が入れ替わるか', 'when crosses(a, b)', { cost: 40 }),
  inside: F('inside(a, 時刻)', ['note', 'time'], 'bool', (C, a, t) => t.t >= a.time.t - EPS && t.t <= a.end.t + EPS, 'その時刻に、ノーツがあるか(始まりと終わりを含む)', 'when inside(a, b.time)'),
  leftAt: F('leftAt(a, 時刻)', ['note', 'time'], 'num', side((q) => q.x), 'その時刻での左端の位置。ノーツが無い時刻なら none', 'leftAt(a, b.time)'), rightAt: F('rightAt(a, 時刻)', ['note', 'time'], 'num', side((q) => q.x + q.w), 'その時刻での右端の位置', 'rightAt(a, b.time)'), centerAt: F('centerAt(a, 時刻)', ['note', 'time'], 'num', side((q) => q.x + q.w / 2), 'その時刻での中心の位置', 'centerAt(a, b.time)'), widthAt: F('widthAt(a, 時刻)', ['note', 'time'], 'num', side((q) => q.w), 'その時刻での幅', 'widthAt(a, b.time)'),
  near: F('near(a, 長さ)', ['note', 'dur'], L('note'), (C, a, w) => C.near(a, w), 'a の前後、その長さまでに始まるノーツの一覧(a は除く)', 'when count(near(a, 1/2拍)) > 6', { cost: 8 }), at: F('at(時刻)', ['time'], L('note'), (C, t) => C.at(t), 'その時刻に始まるノーツの一覧', 'when count(at(t)) > 4', { cost: 4 }), holding: F('holding(時刻)', ['time'], L('note'), (C, t) => C.holding(t), 'その時刻に、途中まで流れている長いノーツの一覧', 'when count(holding(t)) > 2', { cost: 8 }),
  between: F('between(時刻, 時刻)', ['time', 'time'], L('note'), (C, a, b) => C.between(a, b), '2つの時刻の間に始まるノーツの一覧(後ろの時刻ちょうどは含まない)', 'count(between(t, t + 1拍))', { cost: 8 }),
  prev: F('prev(a, 条件)', ['note', 'fn'], 'note', (C, a, f) => { for (let i = a.idx - 2; i >= 0; i--) if (C.notes[i].time.t < a.time.t - EPS && (!f || truthy(f(C.notes[i])))) return C.notes[i]; return null; }, 'a より前にある、いちばん近いノーツ。条件は省けます', 'let q = prev(a, n => n.flick)', { n: [1, 2], el: 'note', cost: 4 }), next: F('next(a, 条件)', ['note', 'fn'], 'note', (C, a, f) => { for (let i = a.idx; i < C.notes.length; i++) if (C.notes[i].time.t > a.time.t + EPS && (!f || truthy(f(C.notes[i])))) return C.notes[i]; return null; }, 'a より後にある、いちばん近いノーツ。条件は省けます', 'let q = next(a)', { n: [1, 2], el: 'note', cost: 4 }),
  fingers: F('fingers(時刻)', ['time'], 'num', (C, t) => C.fingers(t), 'その瞬間に必要な指の数。押さえている長いノーツも数えます', 'when fingers(t) > 2', { cost: 12 }),
  bar: F('bar(小節, 拍)', ['num', 'num'], 'time', (C, m, b = 1) => { const s = C.timing.measureStart(Math.floor(m) - 1), g = C.timing.sigAt(Math.max(0, s)); return C.tm(s + (b - 1) * g.beat); }, 'その小節の時刻。拍は省けます(省くと1拍目)', 'when a.time >= bar(9) and a.time < bar(17)', { n: [1, 2] }), sec: F('sec(秒)', ['num'], 'time', (C, s) => new Tm(C.timing.tick(s), s), '1小節目の頭からの秒を、時刻にします', 'when a.time < sec(3)'),
  onGrid: F('onGrid(時刻, 分割)', ['time', 'num'], 'bool', (C, t, n) => n > 0 && onGrid(C, t, n), 'その時刻が、何分音符の刻みに乗っているか。16なら16分', 'unless onGrid(a.time, 48)'), grid: F('grid(時刻)', ['time'], 'num', (C, t) => GRIDS.find((n) => onGrid(C, t, n)) ?? null, 'その時刻が乗る、いちばん大きい刻み(4なら4分)。どれにも乗らなければ none', 'when grid(a.time) > 32'),
  bpm: F('bpm(時刻)', ['time'], 'num', (C, t) => C.timing.bpmAt(t.t), 'その時刻のBPM', 'bpm(a.time)'), scroll: F('scroll(時刻, レイヤー)', ['time', 'num'], 'num', (C, t, y = 1) => { const S = C.rt?.segs; if (!S) return 1; const q = S[partAt(C.parts, t.t)] || S[0]; return q.chan.val('scroll', Math.max(0, Math.min(q.scrolls.length - 1, y - 1)), t.s); }, 'その時刻のソフランの倍率。レイヤーは省けます(省くと1)', 'when scroll(a.time, a.layer) > 3', { n: [1, 2] }),
  count: F('count(一覧, 条件)', ['list', 'fn'], 'num', (C, a, f) => (f ? arr(a).reduce((s, x, i) => s + (truthy(f(x, i + 1)) ? 1 : 0), 0) : arr(a).length), '条件に合うものの数。条件を省くと、全部の数', 'count(at(t), n => n.flick)', { n: [1, 2] }), any: F('any(一覧, 条件)', ['list', 'fn'], 'bool', (C, a, f) => arr(a).some((x, i) => truthy(f ? f(x, i + 1) : x)), '1つでも条件に合うか', 'any(near(a, 1/4拍), n => n.mine)', { n: [1, 2] }), all: F('all(一覧, 条件)', ['list', 'fn'], 'bool', (C, a, f) => arr(a).every((x, i) => truthy(f ? f(x, i + 1) : x)), '全部が条件に合うか', 'all(at(t), n => n.trace)', { n: [1, 2] }),
  filter: F('filter(一覧, 条件)', ['list', 'fn'], (t) => t[0], (C, a, f) => arr(a).filter((x, i) => truthy(f(x, i + 1))), '条件に合うものだけの一覧', 'filter(notes, n => n.flick)'), map: F('map(一覧, 式)', ['list', 'fn'], (t) => L(t[1]), (C, a, f) => arr(a).map((x, i) => f(x, i + 1)), '1つずつ計算した一覧', 'map(at(t), n => n.width)'),
  sum: F('sum(一覧, 式)', ['list', 'fn'], (t) => (t.length > 1 ? t[1] === 'dur' ? 'dur' : 'num' : el(t[0]) === 'dur' ? 'dur' : 'num'), total, '合計', 'sum(at(t), n => n.width)', { n: [1, 2] }), avg: F('avg(一覧, 式)', ['list', 'fn'], (t) => (t.length > 1 ? t[1] === 'dur' ? 'dur' : 'num' : el(t[0]) === 'dur' ? 'dur' : 'num'), (C, a, f) => { const n = arr(a).length; if (!n) return null; const s = total(C, a, f); return s instanceof Du ? new Du(s.t / n, s.s / n) : s / n; }, '平均', 'avg(notes, n => n.width)', { n: [1, 2] }),
  min: F('min(値, 値) / min(一覧, 式)', ['any', 'any'], (t) => (t[0]?.list ? (t.length > 1 ? t[1] : t[0].list) : t[0]), best(-1), 'いちばん小さい値', 'min(at(t), n => n.left)', { n: [1, 8], lam: 1 }), max: F('max(値, 値) / max(一覧, 式)', ['any', 'any'], (t) => (t[0]?.list ? (t.length > 1 ? t[1] : t[0].list) : t[0]), best(1), 'いちばん大きい値', 'max(at(t), n => n.right)', { n: [1, 8], lam: 1 }),
  first: F('first(一覧, 条件)', ['list', 'fn'], (t) => el(t[0]), (C, a, f) => (f ? arr(a).find((x, i) => truthy(f(x, i + 1))) : arr(a)[0]) ?? null, '条件に合う最初の1つ', 'first(notes, n => n.long)', { n: [1, 2] }), last: F('last(一覧, 条件)', ['list', 'fn'], (t) => el(t[0]), (C, a, f) => { const A = f ? arr(a).filter((x, i) => truthy(f(x, i + 1))) : arr(a); return A[A.length - 1] ?? null; }, '条件に合う最後の1つ', 'last(notes)', { n: [1, 2] }),
  sort: F('sort(一覧, 式)', ['list', 'fn'], (t) => t[0], (C, a, f) => arr(a).map((x, i) => [f ? f(x, i + 1) : x, x]).sort((x, y) => order(x[0], y[0]) || 0).map((x) => x[1]), '小さい順に並べた一覧', 'sort(at(t), n => n.left)', { n: [1, 2] }), unique: F('unique(一覧, 式)', ['list', 'fn'], (t) => t[0], (C, a, f) => { const K = [], out = []; arr(a).forEach((x, i) => { const v = f ? f(x, i + 1) : x; if (!K.some((k) => same(k, v))) { K.push(v); out.push(x); } }); return out; }, '同じものを1つにまとめた一覧', 'unique(notes, n => n.type)', { n: [1, 2] }),
  range: F('range(始め, 終わり)', ['num', 'num'], L('num'), (C, a, b) => { const n = Math.min(5000, Math.max(0, Math.floor(b - a) + 1)); return Array.from({ length: n }, (_, i) => a + i); }, '始めから終わりまでの、1つおきの数の一覧', 'for i in range(1, lanes)'),
  abs: F('abs(値)', ['num|dur'], (t) => t[0], (C, a) => (a == null ? null : a instanceof Du ? new Du(Math.abs(a.t), Math.abs(a.s)) : Math.abs(a)), 'マイナスを取った大きさ', 'abs(a.center - b.center)'), round: F('round(数, 桁)', ['num', 'num'], 'num', (C, a, d = 0) => (a == null ? null : Math.round(a * 10 ** d) / 10 ** d), '四捨五入。桁は小数の桁数で、省けます', 'round(a.width, 1)', { n: [1, 2] }), floor: F('floor(数)', ['num'], 'num', (C, a) => (a == null ? null : Math.floor(a + 1e-9)), '小数を切り捨て', 'floor(a.left)'), ceil: F('ceil(数)', ['num'], 'num', (C, a) => (a == null ? null : Math.ceil(a - 1e-9)), '小数を切り上げ', 'ceil(a.right)'), sqrt: F('sqrt(数)', ['num'], 'num', (C, a) => (a == null ? null : Math.sqrt(Math.max(0, a))), '平方根', 'sqrt(9)'),
  clamp: F('clamp(数, 下, 上)', ['num', 'num', 'num'], 'num', (C, a, l, h) => (a == null ? null : Math.min(h, Math.max(l, a))), '下から上までに収めた数', 'clamp(a.left, 0, 4)'), sign: F('sign(数)', ['num|dur'], 'num', (C, a) => (a == null ? null : Math.sign(a instanceof Du ? (a.s === a.s ? a.s : a.t) : a)), 'プラスなら1、マイナスなら-1、0なら0', 'sign(b.center - a.center)'),
  ms: F('ms(長さ)', ['dur'], 'str', (C, d) => (d == null ? 'なし' : d.s === d.s ? `${Math.round(d.s * 1000)}ms` : fmt(d, C)), '長さを「60ms」の形の文字にします', '"{ms(b.time - a.time)} しか空いていません"'), str: F('str(値)', ['any'], 'str', (C, v) => fmt(v, C), '文字にします', 'str(a.width)'), join: F('join(一覧, 区切り)', ['list', 'str'], 'str', (C, a, s = '、') => arr(a).map((x) => fmt(x, C)).join(s), '一覧をつないだ文字', 'join(map(at(t), n => n.name))', { n: [1, 2] }), contains: F('contains(文字, 探す文字)', ['str', 'str'], 'bool', (C, a, b) => !!a && a.includes(b), 'その文字を含むか', 'contains(a.name, "フリック")'), startsWith: F('startsWith(文字, 始まり)', ['str', 'str'], 'bool', (C, a, b) => !!a && a.startsWith(b), 'その文字で始まるか', 'startsWith(difficulty, "MASTER")'),
  param: F('param(演出, 名前)', ['event', 'str'], 'num', (C, e, k) => { const d = C.specAt(e.time.t).events.find((q) => q.id === e.type), q = d?.params.find((x) => x.id === k || x.name === k); return q ? e.e.v[q.id] ?? q.def : typeof e.e?.v[k] === 'number' ? e.e.v[k] : null; }, '演出の、名前を指定した値', 'param(e, "v")'),
};
/** 決まった言葉の説明。 */
export const WORDS = {
  error: ['error "文" for … when …', 'エラーにする配置を書きます。赤い印が付きます。文の中の { } には、値を入れられます'], warn: ['warn "文" for … when …', '注意にする配置を書きます。黄色い印が付きます'], info: ['info "文" for … when …', 'お知らせにする配置を書きます。青い印が付きます'],
  for: ['for a / for a, b / for t in times', '調べるものに名前を付けます。a だけなら全部のノーツ、a, b なら近くにある2つの組(a が先)、in を付けると一覧から1つずつ'], in: ['x in 一覧', '一覧に含まれるか。for の中では、どの一覧から取り出すか'], within: ['for a, b within 長さ', '組にする範囲。a の始まりから、a の終わりより後ろへこの長さまでに始まるノーツを b にします。省くと1拍'],
  when: ['when 条件', 'この条件に合うときだけ、続きへ進みます。いくつ並べてもかまいません'], unless: ['unless 条件', 'この条件に合わないときだけ、続きへ進みます'], let: ['let 名前 = 式', '値に名前を付けます。行の先頭に書くと全部のルールで、字下げして書くとそのルールの中だけで使えます'], fn: ['fn 名前(a, b) = 式', '自分の関数を作ります。行の先頭に書きます'], mark: ['mark a, b', '印を付けるノーツを選びます。省くと、for で名前を付けた全部に付きます'], at: ['at 時刻', '一覧に出す場所を決めます。省くと、いちばん後ろのノーツの場所'],
  and: ['条件 and 条件', '両方に合うとき'], or: ['条件 or 条件', 'どちらかに合うとき'], not: ['not 条件', '条件に合わないとき'], if: ['if 条件 then 値 else 値', '条件で値を切り替えます'], then: ['if 条件 then 値 else 値', '条件に合うときの値'], else: ['if 条件 then 値 else 値', '条件に合わないときの値'], true: ['true', 'はい'], false: ['false', 'いいえ'], none: ['none', '値が無いこと。見つからないノーツや、決めていない向きなど'],
};
export const UNITS_DOC = [['60ms', 'ミリ秒。60ミリ秒 とも書けます'], ['0.5秒', '秒。0.5s とも書けます'], ['1拍', '拍(4分音符)。1beat とも書けます'], ['1/4拍', '分数も使えます。1/4beat と同じ'], ['16分', '16分音符の長さ。1/4拍 と同じ'], ['1小節', '4拍と同じ。1bar とも書けます']];
