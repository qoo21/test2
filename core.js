// 譜面エディタの中身。編集操作・取り消し・選択・再生位置を持つ。画面部品は知らない。
import { clamp, debounce, fix, hexRgb } from '../core/util.js';
import { gradient, hasGrad, normG, rgbHex, stopsOf } from '../core/grad.js';
import { Timing, TPB } from '../core/timing.js';
import { END_NONE, END_SELF, REV_EV, SPEC_EV, byTime, nextId } from '../spec/model.js';
import { chartParts, compileChart, endTick, partAt, pathAt } from '../game/compile.js';

export const BPM = '#bpm', SIG = '#sig';
/** グリッド。[1拍の分割数, 名前] 音符の名前は 4分音符=1拍 で数える。 */
export const GRID = [[1, '4分'], [2, '8分'], [3, '12分'], [4, '16分'], [6, '24分'], [8, '32分'], [12, '48分'], [16, '64分'], [24, '96分'], [32, '128分'], [48, '192分'], [480, '1920分'], [5, '5連'], [7, '7連'], [0, 'なし']];
export const ZOOM = [0.1, 96];
/** 左のバーから置ける中継点。 */
export const RELAY_KINDS = [['', '中継点', '見えて、判定もある点'], ['hide', '見えない中継点', '形を変えて、判定だけある点'], ['shape', '曲げ点', '形を変えるだけの点'], ['on', '乗せる中継点', '形を変えずに、線の上へ乗せる点']];
let clip = null; // クリップボード(曲をまたいで使える)

/** 仕様 a のノーツ種類に、いちばん近い b の種類。 */
export function matchType(k, a, b, long) {
  const same = b.notes.find((n) => n.id === k); if (same) return same; const d = a.notes.find((n) => n.id === k), L = d ? d.long : !!long, N = b.notes.filter((n) => n.long === L);
  return (d && (N.find((n) => n.trig === d.trig && (!L || (n.hold === d.hold && n.tail === d.tail))) || N.find((n) => n.trig === d.trig && (!L || n.tail === d.tail)) || N.find((n) => n.trig === d.trig))) || N[0] || b.notes[0];
}
/** ノーツを、別の仕様のレーン数と種類に合わせて直す。 */
export function convertNote(n, a, b) {
  if (a === b) return n; const L = b.stage.lanes, r0 = L / a.stage.lanes, sn = b.stage.snap || 0.01, d = matchType(n.k, a, b, !!n.p);
  const f = (q) => { const w = q.w === 0 ? 0 : Math.min(L, Math.max(sn, Math.round((q.w * r0) / sn) * sn)); return { ...q, w: fix(w, 3), x: fix(clamp(Math.round((q.x * r0) / sn) * sn, 0, L - w), 3) }; }, o = f(n); o.k = d.id;
  if (n.p && d.long) o.p = n.p.map(f); else { delete o.p; delete o.e; delete o.g; if (d.long) o.p = [{ t: n.t + TPB, x: o.x, w: o.w }]; }
  for (const k of ['h', 'z']) if (o[k] && o[k] !== END_NONE && o[k] !== END_SELF && !b.notes.some((q) => q.id === o[k])) delete o[k]; if ((o.n || 0) >= b.stage.lines.length) delete o.n; return o;
}

export class EditorCore {
  constructor(song, chart, spec, o = {}) {
    this.song = song; this.chart = chart; this.main = spec; this.spec = spec; this.seg = 0; this.mem = new Map(); this.specOf = o.specOf || (() => null); this.undoS = []; this.redoS = []; this.sel = new Set(); this.evSel = new Set(); this.subs = new Set(); this.rev = 0; this.saveFn = o.save;
    this.tool = 'put'; this.type = spec.notes[0].id; this.evType = 'scroll'; this.width = this.def(spec.notes[0].id).w; this.snap = o.snap ?? 4; this.xsnap = spec.stage.snap; this.line = 0; this.layer = 0; this.cursor = 0; this.view = 0; this.zoom = o.zoom || 1; this.playing = false; this.multi = false; this.dirty = false; this.rel = ''; this.pt = null; this.fresh = false; this.brush = new Map(); // brush:次に置く長いノーツの帯の色(種類ごと) rel:置く中継点の種類 pt:選んでいる点 fresh:置いた直後(枠を出さない)
    this.timing = new Timing(chart.timing); this.saveSoon = debounce(() => this.save(), 900);
  }
  on(f) { this.subs.add(f); return () => this.subs.delete(f); }
  bump() { this.rev++; this.subs.forEach((f) => f()); }
  def(id) { return this.spec.notes.find((n) => n.id === id) || this.spec.notes[0]; }
  evDef(id) { return this.spec.events.find((n) => n.id === id); }
  get lanes() { return this.spec.stage.lanes; }
  get lines() { return (this.seg ? null : this.chart.lines) || this.spec.stage.lines; }

  // ---- 仕様の区間(途中で仕様が変わる譜面) ----
  /** [{t, t1, spec, k, len, fx, i}] 変わらない譜面では1つだけ。 */
  get segs() { const E = this.chart.events; if (this.sgE !== E || this.sgM !== this.main) { this.sgE = E; this.sgM = this.main; const P = chartParts(this.chart, this.main, this.specOf); this.sg = P.map((p, k) => ({ ...p, k, t1: P[k + 1]?.t ?? Infinity })); } return this.sg; }
  segAt(t) { const S = this.segs; return S[S.length > 1 ? partAt(S, t) : 0]; }
  specAt(t) { return this.segAt(t).spec; }
  defOf(n) { const s = this.specAt(n.t); return s.notes.find((q) => q.id === n.k) || s.notes[0]; }
  /** 触る区間を替える。ノーツの種類や幅は、仕様ごとに覚えておく。 */
  focus(k) {
    const g = this.segs[clamp(k, 0, this.segs.length - 1)], old = this.spec; this.seg = g.k; if (old === g.spec) return false;
    this.mem.set(old.id, { type: this.type, width: this.width, evType: this.evType, xsnap: this.xsnap }); const m = this.mem.get(g.spec.id), d = (m && g.spec.notes.find((n) => n.id === m.type)) || matchType(this.type, old, g.spec);
    this.spec = g.spec; this.type = d.id; this.width = m?.width ?? Math.min(d.w, g.spec.stage.lanes); this.xsnap = m?.xsnap ?? g.spec.stage.snap; this.line = Math.min(this.line, this.lines.length - 1); if (this.evType[0] !== '#' && !g.spec.events.some((e) => e.id === this.evType)) this.evType = g.spec.events[0]?.id || BPM; return true;
  }
  /** 区間の境目が変わったとき、仕様が変わったノーツだけを新しい仕様に合わせて直す。next.notes は今の譜面と同じ並び。 */
  respec(next, main = this.main) { const A = this.segs, B = chartParts(next, main, this.specOf); let ch = false; const notes = next.notes.map((n) => { const a = A[partAt(A, n.t)].spec, b = B[partAt(B, n.t)].spec; if (a === b) return n; ch = true; return convertNote(n, a, b); }); return ch ? { ...next, notes } : next; }
  /** プレイ用に組み立てた譜面。同じ譜面の間は使い回す。 */
  get rt() { if (this.rtC !== this.chart || this.rtM !== this.main) { this.rtC = this.chart; this.rtM = this.main; try { this.rtV = compileChart(this.chart, this.main, { specOf: this.specOf }); } catch (e) { console.error(e); this.rtV = null; } } return this.rtV; }

  /** 仕様の中身が変わったとき(配置ルールを書いた、写しを作った)に、読み直す。 */
  reload() { this.main = this.specOf(this.chart.specId) || this.main; this.sgE = null; const g = this.segs[Math.min(this.seg, this.segs.length - 1)]; this.seg = g.k; this.spec = g.spec; this.bump(); }

  // ---- レイヤー ----
  layOf(n) { return this.chart.layers[n.y || 0] || this.chart.layers[0]; }
  /** 触れるノーツか(隠したレイヤーと、鍵をかけたレイヤーは触れない)。 */
  free(n) { const l = this.layOf(n); return !l.hide && !l.lock; }
  setLayer(i, patch, key) { const c = this.chart; this.commit({ ...c, layers: c.layers.map((l, j) => { if (j !== i) return l; const o = { ...l, ...patch }; for (const k of Object.keys(o)) if (o[k] === undefined || o[k] === false || (k === 'alpha' && o[k] === 1) || (k === 'speed' && o[k] === 1)) delete o[k]; return o; }) }, key); }
  /** 番号の付け替え。f(古い番号) → 新しい番号(-1 なら消す)。 */
  relayer(layers, f, cur) { const c = this.chart, notes = [], events = []; for (const n of c.notes) { const y = f(n.y || 0); if (y < 0) { this.sel.delete(n.i); continue; } const o = { ...n }; if (y) o.y = y; else delete o.y; notes.push(o); } for (const e of c.events) { if (e.y < 0) { events.push(e); continue; } const y = f(e.y); if (y >= 0) events.push({ ...e, y }); } this.layer = clamp(cur, 0, layers.length - 1); this.commit({ ...c, layers, notes, events }); }
  addLayer() { const L = this.chart.layers; if (L.length >= 32) return; let k = L.length + 1; while (L.some((l) => l.name === `レイヤー${k}`)) k++; this.layer = L.length; this.commit({ ...this.chart, layers: [...L, { name: `レイヤー${k}` }] }); }
  /** レイヤー i を j の位置へ。大きい番号ほど手前。 */
  moveLayer(i, j) { const L = this.chart.layers.slice(); j = clamp(j, 0, L.length - 1); if (i === j) return; const ord = L.map((_, k) => k); ord.splice(j, 0, ord.splice(i, 1)[0]); this.relayer(ord.map((k) => L[k]), (y) => ord.indexOf(y), ord.indexOf(this.layer)); }
  removeLayer(i) { const L = this.chart.layers; if (L.length < 2) return; this.relayer(L.filter((_, k) => k !== i), (y) => (y === i ? -1 : y > i ? y - 1 : y), this.layer > i ? this.layer - 1 : this.layer); }
  /** 1つ奥のレイヤーに重ねて、1つにまとめる。 */
  mergeLayer(i) { const L = this.chart.layers; if (i < 1) return; this.relayer(L.filter((_, k) => k !== i), (y) => (y >= i ? y - 1 : y), this.layer >= i ? this.layer - 1 : this.layer); }
  toLayer(i) { this.mapSel((n) => { const o = { ...n }; if (i) o.y = i; else delete o.y; return o; }); if (this.evSel.size) { const E = this.evSel; this.commit({ ...this.chart, events: this.chart.events.map((e) => (E.has(e.i) && e.y >= 0 ? { ...e, y: i } : e)) }); } }
  save() { if (!this.dirty) return; this.dirty = false; this.song = { ...this.song, charts: this.song.charts.map((c) => (c.id === this.chart.id ? this.chart : c)) }; this.saveFn?.(this.song); this.bump(); }

  // ---- 変更 ----
  /** 新しい譜面に差し替え、取り消しできるようにする。key が同じ連続操作はひとまとめ。 */
  commit(chart, key = null) {
    if (chart === this.chart) return; const now = Date.now(); if (!(key && key === this.lastKey && now - this.lastAt < 900)) { this.undoS.push({ c: this.chart, s: [...this.sel], e: [...this.evSel] }); if (this.undoS.length > 400) this.undoS.shift(); }
    this.lastKey = key; this.lastAt = now; this.redoS.length = 0; this.apply(chart);
  }
  apply(chart) { if (chart.timing !== this.chart.timing) this.timing = new Timing(chart.timing); if (chart.specId !== this.chart.specId) this.main = this.specOf(chart.specId) || this.main; this.chart = chart; this.layer = Math.min(this.layer, chart.layers.length - 1); this.focus(this.seg); this.dirty = true; this.saveSoon(); this.bump(); }
  undo() { const u = this.undoS.pop(); if (!u) return false; this.redoS.push({ c: this.chart, s: [...this.sel], e: [...this.evSel] }); this.sel = new Set(u.s); this.evSel = new Set(u.e); this.lastKey = null; this.apply(u.c); return true; }
  redo() { const u = this.redoS.pop(); if (!u) return false; this.undoS.push({ c: this.chart, s: [...this.sel], e: [...this.evSel] }); this.sel = new Set(u.s); this.evSel = new Set(u.e); this.lastKey = null; this.apply(u.c); return true; }
  setNotes(notes, key) { this.commit({ ...this.chart, notes: notes.sort(byTime) }, key); }
  addNotes(list, key) { const a = list.map((n) => ({ ...n, i: nextId() })); this.sel = new Set(a.map((n) => n.i)); this.evSel.clear(); this.pt = null; this.fresh = true; this.setNotes([...this.chart.notes, ...a], key); return a; }
  mapSel(f, key) { if (!this.sel.size) return; this.setNotes(this.chart.notes.map((n) => (this.sel.has(n.i) ? f(n) : n)), key); }
  replace(id, n, key) { this.setNotes(this.chart.notes.map((x) => (x.i === id ? n : x)), key); }
  removeIds(ids, key) { const s = new Set(ids); if (!s.size) return; for (const i of s) this.sel.delete(i); this.setNotes(this.chart.notes.filter((n) => !s.has(n.i)), key); }
  selected() { return this.chart.notes.filter((n) => this.sel.has(n.i)); }
  /** 選んでいる点(長いノーツの始まり・中継・終わり)。 */
  point() { if (!this.pt) return null; const n = this.chart.notes.find((q) => q.i === this.pt.id); if (!n || !this.sel.has(n.i) || (this.pt.i >= 0 && !n.p?.[this.pt.i])) return null; return { n, i: this.pt.i, q: this.pt.i < 0 ? n : n.p[this.pt.i], mid: this.pt.i >= 0 && this.pt.i < n.p.length - 1 }; }
  removeSel() {
    const pt = this.sel.size === 1 && this.point(); if (pt?.mid) { this.pt = null; this.delPoint(pt.n.i, pt.i); return 'point'; }
    if (this.sel.size) this.removeIds([...this.sel]);
    if (this.evSel.size) { const bs = [...this.evSel]; let c = this.chart; const E = new Set(bs); c = { ...c, events: c.events.filter((e) => !E.has(e.i)) }; const tm = { bpms: c.timing.bpms.filter((b) => !E.has('b' + b.t) || b.t === 0), sigs: c.timing.sigs.filter((b) => !E.has('s' + b.t) || b.t === 0) }; if (tm.bpms.length !== c.timing.bpms.length || tm.sigs.length !== c.timing.sigs.length) c = { ...c, timing: tm }; if (this.chart.events.some((e) => e.k === SPEC_EV && E.has(e.i))) c = this.respec(c); this.evSel.clear(); this.commit(c); }
  }

  // ---- ノーツの形 ----
  snapT(t) { return this.timing.snap(t, this.snap); }
  snapX(x, w = this.width) { const s = this.xsnap || 0.01; return clamp(fix(Math.round(x / s) * s, 3), 0, Math.max(0, this.lanes - w)); }
  /** レーン位置 u(指の中心)に置くノーツを作る。 */
  make(u, t, t2 = null, u2 = null) {
    const d = this.def(this.type), w = Math.min(this.width, this.lanes), x = this.snapX(u - w / 2, w), n = { k: d.id, t, x, w: w || (d.trig === 'none' ? 0 : this.xsnap || 0.1) }; if (this.line) n.n = this.line; if (this.layer) n.y = this.layer;
    if (d.long) { const e = Math.max(t + Math.max(4, Math.round(TPB / Math.max(1, this.snap || 64))), t2 ?? t + TPB); n.p = [{ t: e, x: u2 == null ? x : this.snapX(u2 - w / 2, w), w }]; const b = this.brush.get(this.spec.id + d.id); if (b?.[0]) n.g = b[0]; if (b?.[1]) n.p[0].g = b[1]; }
    return n;
  }
  shift(n, dt, dx) { const o = { ...n, t: n.t + dt, x: fix(n.x + dx, 3) }; if (n.p) o.p = n.p.map((q) => ({ ...q, t: q.t + dt, x: fix(q.x + dx, 3) })); return o; }
  /** 動かした先が別の仕様の区間なら、そこに合わせて直す。 */
  shiftFit(n, dt, dx) { const m = this.shift(n, dt, dx); return dt && this.segs.length > 1 ? convertNote(m, this.specAt(n.t), this.specAt(m.t)) : m; }
  /** 選択をまとめて動かせる範囲に収める。 */
  bound(notes, dt, dx) { let a = -Infinity, b = Infinity, t0 = Infinity; for (const n of notes) { const L = this.specAt(n.t).stage.lanes; t0 = Math.min(t0, n.t); for (const q of [n, ...(n.p || [])]) { a = Math.max(a, -q.x); b = Math.min(b, L - q.x - q.w); } } return [Math.max(dt, -t0), clamp(dx, Math.min(0, a), Math.max(0, b))]; }
  /** 始点・終点が何も無い(帯だけの)状態か。 */
  bare(n, end) { const d = this.defOf(n), v = end ? n.z || d.tailAs : n.h || d.headAs; return v === END_NONE || ((!v || v === END_SELF) && (end ? d.tail === 'none' : d.trig === 'none')); }
  /** 始点・終点の見せ方。{def:ノーツ種類|null, own:種類そのものか} */
  endDef(n, end) { const d = this.defOf(n), v = end ? n.z || d.tailAs : n.h || d.headAs; if (v === END_NONE) return { def: null, own: false }; const q = v && v !== END_SELF ? this.specAt(n.t).notes.find((x) => x.id === v) : null; return q && q !== d ? { def: q, own: false } : { def: d, own: true }; }
  /** その点でいちばん狭くできる幅。中継点・飾り・始点や終点が無い側は、幅0(線)にできる。 */
  minW(n, i = -1) { const s = this.specAt(n.t).stage.snap || 0.1; if (!n.p) return this.defOf(n).trig === 'none' ? 0 : s; if (i >= 0 && i < n.p.length - 1) return 0; return this.bare(n, i >= 0) ? 0 : s; }
  /** 点 q の幅を w にする。範囲と最小の幅を守る。 */
  wide(n, i, q, w) { const L = this.specAt(n.t).stage.lanes, v = clamp(fix(w, 3), this.minW(n, i), L); return { ...q, w: v, x: fix(clamp(q.x, 0, L - v), 3) }; }
  /** 選んだノーツの、全部の点の幅を変える。f(今の幅) → 新しい幅。 */
  widen(f, key) { this.mapSel((n) => { const o = this.wide(n, -1, n, f(n.w)); if (n.p) o.p = n.p.map((q, i) => this.wide(n, i, q, f(q.w))); return o; }, key); }
  /** 始点・終点を別のノーツにする。v: ''=種類の設定どおり、'='=種類そのもの、'-'=なし、ほかはノーツ種類の id */
  setEnd(end, v) { const k = end ? 'z' : 'h'; this.mapSel((n) => { if (!n.p) return n; const o = { ...n }; if (v) o[k] = v; else delete o[k]; const s = this.specAt(n.t).stage.snap || 0.1; if (!this.bare(o, end)) { const q = end ? o.p[o.p.length - 1] : o; if (q.w < s) { const L = this.specAt(n.t).stage.lanes, m = { ...q, w: s, x: clamp(q.x, 0, L - s) }; if (end) o.p = [...o.p.slice(0, -1), m]; else Object.assign(o, { w: m.w, x: m.x }); } } return o; }); }
  nudge(dt, dx) { const s = this.selected(); if (s.length) { const [a, b] = this.bound(s, dt, dx); this.mapSel((n) => this.shiftFit(n, a, b), 'nudge'); } if (this.evSel.size && dt) this.moveEvents(dt, 'nudge'); }
  resizeSel(d) {
    const pt = this.sel.size === 1 && this.point(); if (pt && pt.n.p) { const q = this.wide(pt.n, pt.i, pt.q, pt.q.w + d); this.editPoint(pt.n.i, pt.i, { w: q.w, x: q.x }, 'resize'); return; }
    if (!this.sel.size) { this.width = clamp(fix(this.width + d, 3), this.def(this.type).trig === 'none' ? 0 : this.xsnap || 0.1, this.lanes); this.bump(); return; } this.widen((w) => w + d, 'resize'); this.width = this.selected()[0]?.w ?? this.width;
  }
  mirror() { this.mapSel((n) => { const L = this.specAt(n.t).stage.lanes, f = (q) => ({ ...q, x: fix(L - q.x - q.w, 3) }), o = f(n); if (n.p) o.p = n.p.map(f); if (typeof n.v?.dir === 'number') o.v = { ...n.v, dir: ((180 - n.v.dir + 540) % 360) - 180 }; return o; }); }
  /** 時間方向に反転。 */
  flipTime() { const s = this.selected(); if (!s.length) return; const a = Math.min(...s.map((n) => n.t)), b = Math.max(...s.map(endTick)), R = (t) => a + b - t; this.mapSel((n) => { if (!n.p) return { ...n, t: R(n.t) }; const pts = [{ t: n.t, x: n.x, w: n.w, e: n.e, g: n.g }, ...n.p].reverse(); const { h, z, g, ...m } = n; return { ...m, ...(z ? { h: z } : {}), ...(h ? { z: h } : {}), ...(pts[0].g ? { g: pts[0].g } : {}), t: R(pts[0].t), x: pts[0].x, w: pts[0].w, e: pts[1].e, p: pts.slice(1).map((q, i) => ({ t: R(q.t), x: q.x, w: q.w, ...(pts[i + 2]?.e ? { e: pts[i + 2].e } : {}), ...(q.k ? { k: q.k } : {}), ...(q.g ? { g: q.g } : {}) })) }; }); }
  scaleTime(k) { const s = this.selected(); if (!s.length) return; const a = Math.min(...s.map((n) => n.t)), f = (t) => Math.round(a + (t - a) * k); this.mapSel((n) => ({ ...n, t: f(n.t), ...(n.p ? { p: n.p.map((q) => ({ ...q, t: f(q.t) })) } : {}) })); }
  quantize() { this.mapSel((n) => { const t = this.snapT(n.t); return { ...n, t, ...(n.p ? { p: n.p.map((q, i) => ({ ...q, t: Math.max(t + (i + 1) * 4, this.snapT(q.t)) })) } : {}) }; }); }
  /** 「選ぶ」中は選んだノーツの種類を変え、それ以外は次に置く種類を変える。 */
  setType(id, conv = this.tool === 'select') { const d = this.def(id); this.type = id; if (!conv) this.sel.clear(); if (this.sel.size) this.mapSel((n) => { if (this.specAt(n.t) !== this.spec) return n; const o = { ...n, k: id }; if (d.long && !o.p) o.p = [{ t: n.t + TPB, x: n.x, w: n.w }]; if (!d.long) { delete o.p; delete o.e; delete o.h; delete o.z; delete o.g; if (o.w < (this.xsnap || 0.1) && d.trig !== 'none') o.w = this.xsnap || 0.1; } return o; }); else { const w = this.def(id).w; this.width = Math.min(w, this.lanes); } this.bump(); }
  /** 長いノーツの途中に点を足す。 */
  addPoint(id, t) { const n = this.chart.notes.find((q) => q.i === id); if (!n?.p) return; const e = endTick(n); if (t <= n.t || t >= e || n.p.some((q) => q.t === t)) return; let a = n, r = null; for (const b of n.p) { if (t < b.t) { const k = (t - a.t) / (b.t - a.t); r = { t, x: this.snapX(a.x + (b.x - a.x) * k, a.w), w: fix(a.w + (b.w - a.w) * k, 2), ...(a.e ? { e: a.e } : {}) }; break; } a = b; } if (r) this.replace(id, { ...n, p: [...n.p, r].sort((p, q) => p.t - q.t) }); }
  /** 中継点を置ける相手を探す。選んでいるノーツ → 指の下の帯 → いちばん近い帯 の順。 */
  relayTarget(u, t) {
    let best = null, bd = 1e9; for (const n of this.chart.notes) { if (!n.p || (n.n || 0) !== this.line || !this.free(n) || this.defOf(n).hold === 'mash') continue; const on = this.sel.has(n.i), e = endTick(n); if (t <= n.t || t >= e) { if (!on || t === n.t || t === e) continue; } const q = pathAt(n, clamp(t, n.t, e)), d = Math.max(0, q.x - u, u - q.x - q.w) + (on ? -1000 : 0) + Math.abs(q.x + q.w / 2 - u) * 0.01; if (d < bd) { bd = d; best = n; } } return best;
  }
  /** 中継点を足した形を返す。始まりより前・終わりより後なら、そこまで伸ばす。{note, i} */
  withRelay(n, t, u, kind = this.rel, w0 = null) {
    const e = endTick(n), at = pathAt(n, clamp(t, n.t, e)), w = Math.min(this.lanes, w0 ?? at.w), x = kind === 'on' && t > n.t && t < e ? at.x : this.snapX(u - w / 2, w), q = { t, x: fix(x, 3), w: fix(w, 3) };
    if (t < n.t) { const { e: e0, ...m } = n; return { note: { ...m, ...q, p: [{ t: n.t, x: n.x, w: n.w, ...(e0 ? { e: e0 } : {}) }, ...n.p] }, i: -1 }; }
    if (t > e) { const { g, ...z } = n.p[n.p.length - 1]; return { note: { ...n, p: [...n.p.slice(0, -1), z, g ? { ...q, g } : q] }, i: n.p.length }; } if (t === n.t || t === e) return { note: n, i: t === e ? n.p.length - 1 : -1 };
    let a = n; for (const b of n.p) { if (b.k !== 'on' && b.t < t) a = b; } if (kind) q.k = kind; if (kind !== 'on' && a.e) q.e = a.e;
    const p = [...n.p.filter((b) => b.t !== t), q].sort((c, d) => c.t - d.t); return { note: { ...n, p }, i: p.indexOf(q) };
  }
  /** 点 q の片側を d だけ動かす。 */
  edge(n, i, q, side, d) { const s = this.minW(n, i), L = this.specAt(n.t).stage.lanes; let x = q.x, w = q.w; if (side === 'R') w = clamp(q.w + d, s, L - q.x); else { x = clamp(q.x + d, 0, q.x + q.w - s); w = q.x + q.w - x; } return { ...q, x: fix(x, 3), w: fix(w, 3) }; }
  /** 選んだノーツの片側の幅をまとめて変える。d はレーン数。 */
  edgeSel(side, d, src, key) {
    const m = new Map(src.map((n) => [n.i, n]));
    this.setNotes(this.chart.notes.map((n) => { const o = m.get(n.i); if (!o) return n; const r = this.edge(o, -1, o, side, d); if (o.p) r.p = o.p.map((q, i) => this.edge(o, i, q, side, d)); return r; }), key);
  }
  delPoint(id, i) { const n = this.chart.notes.find((q) => q.i === id); if (!n?.p || n.p.length < 2) return; const g = i === n.p.length - 1 ? n.p[i].g : null; this.replace(id, { ...n, p: n.p.filter((_, j) => j !== i).map((q, j, a) => (g && j === a.length - 1 ? { ...q, g } : q)) }); }
  editPoint(id, i, patch, key) { const n = this.chart.notes.find((q) => q.i === id); if (!n) return; if (i < 0) { const m = { ...n, ...patch }; if (m.p && m.p[0].t <= m.t) m.t = m.p[0].t - 1; this.replace(id, m, key); return; } const p = n.p.map((q, j) => (j === i ? { ...q, ...patch } : q)), lo = i ? p[i - 1].t + 1 : n.t + 1, hi = i < p.length - 1 ? p[i + 1].t - 1 : Infinity; p[i].t = clamp(p[i].t, lo, hi); this.replace(id, { ...n, p }, key); }
  split(id, t) { const n = this.chart.notes.find((q) => q.i === id); if (!n?.p || t <= n.t || t >= endTick(n)) return; this.addPoint(id, t); const m = this.chart.notes.find((q) => q.i === id), i = m.p.findIndex((q) => q.t === t); if (i < 0 || i === m.p.length - 1) return; const { z, ...m1 } = m, { h: h0, g: g0, ...m2 } = m, a = { ...m1, p: m.p.slice(0, i + 1) }, h = m.p[i], b = { ...m2, i: nextId(), t: h.t, x: h.x, w: h.w, e: h.e, p: m.p.slice(i + 1) }; const body = this.defOf(m).look.body; if (hasGrad(m, body)) { const v = gradient(stopsOf(m, body), hexRgb(this.baseColor(m)))(t, [0, 0, 0, 0]), g = normG({ c: rgbHex(v), a: v[3] }); a.p = [...a.p.slice(0, -1), { ...h, g }]; b.g = g; if (!a.g) a.g = normG({ a: body.alpha }); if (!b.p[b.p.length - 1].g) { const w = gradient(stopsOf(m, body), hexRgb(this.baseColor(m)))(endTick(m), [0, 0, 0, 0]); b.p = [...b.p.slice(0, -1), { ...b.p[b.p.length - 1], g: normG({ c: rgbHex(w), a: w[3] }) }]; } } this.setNotes([...this.chart.notes.filter((q) => q.i !== id), a, b]); }

  // ---- 帯の色 ----
  /** 種類どおりの帯の色。 */
  baseColor(n, d = this.defOf(n)) { const l = d.look; if (l.body.color) return l.body.color; if (l.laneColor) { const q = this.specAt(n.t).stage.colors[Math.floor(n.x)]; if (q) return q; } return l.color; }
  /** 帯の色を変えられるノーツか。 */
  hasBody(n) { return !!n.p && this.defOf(n).hold !== 'mash'; }
  /** 選んだノーツの点 k の色を変える。k: 0=始点、-1=終点、1〜=中継点。patch: { c, a }(undefined で種類どおりに戻す) */
  setGrad(k, patch, key) {
    this.mapSel((n) => {
      if (!this.hasBody(n)) return n; const put = (q) => { const { g, ...o } = q, v = normG({ ...g, ...patch }); return v ? { ...o, g: v } : o; }; if (k === 0) return put(n);
      const i = k < 0 ? n.p.length - 1 : k - 1; return n.p[i] ? { ...n, p: n.p.map((q, j) => (j === i ? put(q) : q)) } : n;
    }, key);
  }
  /** 選んだノーツの帯の色を、まとめて決める。s: 始点、e: 終点({c, a} か null)。中継点の色は消す。 */
  setEndsColor(s, e) { this.mapSel((n) => { if (!this.hasBody(n)) return n; const { g, ...o } = n, L = n.p.length - 1; o.p = n.p.map((q, j) => { const { g: _, ...r } = q; return j === L && e ? { ...r, g: normG(e) } : r; }); if (s) o.g = normG(s); return o; }); }
  /** 始まりと終わりの色を入れ替える(中継点の色も、逆の並びにする)。 */
  swapGrad() { this.mapSel((n) => { if (!this.hasBody(n)) return n; const b = this.defOf(n).look.body, v = hasGrad(n, b) ? [n.g || {}, n.p[n.p.length - 1].g || {}] : null; if (!v) return n; const f = gradient(stopsOf(n, b), hexRgb(this.baseColor(n))), at = (t) => { const o = f(t, [0, 0, 0, 0]); return normG({ c: rgbHex(o), a: o[3] }); }, e = endTick(n), { g, ...o } = n; o.g = at(e); o.p = n.p.map((q, j) => (j === n.p.length - 1 ? { ...q, g: at(n.t) } : q.g ? { ...q, g: at(n.t + e - q.t) } : q)); return o; }); }

  // ---- コピー ----
  copy() { const s = this.selected(), ev = this.chart.events.filter((e) => this.evSel.has(e.i)); if (!s.length && !ev.length) return 0; clip = { t: Math.min(...s.map((n) => n.t), ...ev.map((e) => e.t)), notes: s, events: ev, specs: s.map((n) => this.specAt(n.t)) }; return s.length + ev.length; }
  cut() { const n = this.copy(); if (n) { this.pt = null; this.removeSel(); } return n; }
  paste(at = this.cursor, flip = false) {
    if (!clip) return 0; const d = this.snapT(at) - clip.t, nl = this.chart.layers.length;
    const notes = clip.notes.map((n, i) => { const m = this.shift(n, d, 0), sp = this.specAt(m.t), L = sp.stage.lanes, o = { ...convertNote(m, clip.specs[i], sp) }, f = (q) => ({ ...q, x: fix(L - q.x - q.w, 3) }); if (flip) { Object.assign(o, f(o)); if (o.p) o.p = o.p.map(f); } if ((o.y || 0) >= nl) delete o.y; if (!sp.notes.some((q) => q.id === o.k)) o.k = sp.notes[0].id; o.i = nextId(); return o; }), events = clip.events.filter((e) => e.k === REV_EV || (e.k !== SPEC_EV && this.specAt(e.t + d).events.some((q) => q.id === e.k))).map((e) => ({ ...e, t: e.t + d, y: Math.min(e.y, nl - 1), ...(e.k === REV_EV ? { v: { ...e.v, a: e.v.a + d, b: e.v.b + d } } : {}), i: nextId() }));
    this.sel = new Set(notes.map((n) => n.i)); this.evSel = new Set(events.map((e) => e.i)); this.commit({ ...this.chart, notes: [...this.chart.notes, ...notes].sort(byTime), events: [...this.chart.events, ...events].sort(byTime) }); return notes.length + events.length;
  }
  get hasClip() { return !!clip; }
  /** 選択範囲のすぐ後ろに複製。 */
  duplicate() { const s = this.selected(); if (!s.length) return; const keep = clip, a = Math.min(...s.map((n) => n.t)), b = Math.max(...s.map(endTick)), st = TPB / Math.max(1, this.snap || 4), len = Math.max(TPB, Math.ceil((b - a + 1) / TPB) * TPB); this.copy(); this.paste(a + (b - a < st ? TPB : len)); clip = keep; }

  // ---- 演出・BPM ----
  /** 表示用に BPM・拍子・ギミックを1つの一覧にする。 */
  allEvents() { const c = this.chart; return [...c.timing.bpms.map((b) => ({ i: 'b' + b.t, k: BPM, t: b.t, l: 0, v: { bpm: b.bpm } })), ...c.timing.sigs.map((b) => ({ i: 's' + b.t, k: SIG, t: b.t, l: 0, v: { n: b.n, d: b.d } })), ...c.events].sort((a, b) => a.t - b.t); }
  addEvent(t) {
    const c = this.chart;
    if (this.evType === BPM) { if (c.timing.bpms.some((b) => b.t === t)) { this.evSel = new Set(['b' + t]); this.sel.clear(); this.bump(); return; } this.evSel = new Set(['b' + t]); this.sel.clear(); this.commit({ ...c, timing: { ...c.timing, bpms: [...c.timing.bpms, { t, bpm: this.timing.bpmAt(t) }].sort((a, b) => a.t - b.t) } }); return; }
    if (this.evType === SIG) { const m = this.timing.pos(t + 1).start; if (!c.timing.sigs.some((b) => b.t === m)) { const s = this.timing.sigAt(m); this.evSel = new Set(['s' + m]); this.sel.clear(); this.commit({ ...c, timing: { ...c.timing, sigs: [...c.timing.sigs, { t: m, n: s.n, d: s.d }].sort((a, b) => a.t - b.t) } }); } else { this.evSel = new Set(['s' + m]); this.bump(); } return; }
    if (this.evType === SPEC_EV) { const old = c.events.find((e) => e.k === SPEC_EV && e.t === t); if (old) { this.evSel = new Set([old.i]); this.sel.clear(); this.bump(); return; } const sp = this.nextSpec?.(this.specAt(t)); if (!sp || t <= 0) return; const e = { i: nextId(), k: SPEC_EV, t, l: TPB * 2, y: -1, n: -1, e: '', v: { spec: sp.id, fx: 'morph', flash: 0.25 } }; this.evSel = new Set([e.i]); this.sel.clear(); this.commit(this.respec({ ...c, events: [...c.events, e].sort(byTime) })); return; }
    if (this.evType === REV_EV) { const s = this.selected(), len = this.timing.sigAt(t).len; if (s.length > 1) this.addRev(Math.min(...s.map((n) => n.t)), Math.max(...s.map(endTick)) + 1, t); else this.addRev(t, t + len); return; }
    const d = this.evDef(this.evType) || this.spec.events[0]; if (!d) return; const e = { i: nextId(), k: d.id, t, l: Math.round(d.len * TPB), y: this.layer, n: this.line, e: '', v: Object.fromEntries(d.params.map((p) => [p.id, p.def])) }; if (d.text) e.v.text = '文字'; this.evSel = new Set([e.i]); this.sel.clear(); this.commit({ ...c, events: [...c.events, e].sort(byTime) });
  }
  patchEvent(id, patch, key) {
    const c = this.chart; if (typeof id === 'string') { const k = id[0] === 'b' ? 'bpms' : 'sigs', t = +id.slice(1), list = c.timing[k].map((b) => (b.t === t ? { ...b, ...patch } : b)); if (patch.t !== undefined) { if (t === 0 || list.filter((b) => b.t === patch.t).length > 1) return; this.evSel = new Set([id[0] + patch.t]); } this.commit({ ...c, timing: { ...c.timing, [k]: list.sort((a, b) => a.t - b.t) } }, key); return; }
    const next = { ...c, events: c.events.map((e) => (e.i === id ? { ...e, ...patch, v: patch.v ? { ...e.v, ...patch.v } : e.v } : e)).sort(byTime) }, me = c.events.find((e) => e.i === id);
    this.commit(me?.k === SPEC_EV && (patch.t !== undefined || patch.v?.spec) ? this.respec(next) : next, key);
  }

  // ---- 逆走 ----
  /** 区間 [a,b) を逆走で見せる演出を足す。置く場所を省くと、区間の直前(終わりが区間の頭に重なる所)にする。 */
  addRev(a, b, at = null) {
    if (b < a) [a, b] = [b, a]; if (b - a < 4) return; const e = { i: nextId(), k: REV_EV, t: at ?? Math.max(0, 2 * a - b), l: 0, y: -1, n: -1, e: '', v: { a, b, alpha: 1, hide: 1, fit: 1 } }, c = this.chart;
    this.evSel = new Set([e.i]); this.sel.clear(); this.commit({ ...c, events: [...c.events, e].sort(byTime) }); if (at === null) this.fitRev(e.i, 'rev' + e.i); else this.patchEvent(e.i, { v: { fit: 0 } }, 'rev' + e.i);
  }
  /** 逆走の区間を変える。「直前に合わせる」が入っていれば、置く場所も付いてくる。 */
  setRev(id, v, key) { const e = this.chart.events.find((x) => x.i === id); if (!e) return; const n = { ...e.v, ...v }; if (n.b < n.a + 4) return; n.a = Math.max(0, n.a); this.patchEvent(id, { v: n }, key); if (n.fit) this.fitRev(id, key); }
  /** 逆走の終わりが、ちょうど区間の頭に重なるように、置く場所を決める。ソフランも計算に入れる。 */
  fitRev(id, key) {
    const e = this.chart.events.find((x) => x.i === id), rt = this.rt; if (!e || !rt) return; const S = rt.segs[partAt(this.segs, e.v.a)], sc = S.scrolls[Math.max(0, e.y)] || S.scrolls[0], T = this.timing, want = 2 * sc.pos(T.sec(e.v.a)) - sc.pos(T.sec(e.v.b)), t = sc.when(want, 0); this.patchEvent(id, { t: Math.max(0, Math.min(e.v.a, Math.round(T.tick(Number.isFinite(t) ? t : 0)))) }, key);
  }
  /** 逆走している時間の終わり(tick)。 */
  revEnd(e) { for (const s of this.rt?.segs || []) for (const g of s.revs) if (g.i === e.i) return Number.isFinite(g.t1) ? this.timing.tick(g.t1) : e.t + TPB * 64; return e.t; }
  moveEvents(dt, key) { const ids = [...this.evSel]; for (const id of ids) { if (typeof id === 'string') { const t = +id.slice(1); this.patchEvent(id, { t: Math.max(1, id[0] === 's' ? this.timing.pos(Math.max(0, t + dt)).start : t + dt) }, key); } else { const e = this.chart.events.find((x) => x.i === id); if (e) this.patchEvent(id, { t: Math.max(0, e.t + dt), ...(e.k === REV_EV ? { v: { fit: 0 } } : {}) }, key); } } }
}
