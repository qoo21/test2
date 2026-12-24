// 譜面エディタの中身。編集操作・取り消し・選択・再生位置を持つ。画面部品は知らない。
import { clamp, debounce, fix } from '../core/util.js';
import { Timing, TPB } from '../core/timing.js';
import { byTime, nextId } from '../spec/model.js';
import { endTick, pathAt } from '../game/compile.js';

export const BPM = '#bpm', SIG = '#sig';
/** グリッド。[1拍の分割数, 名前] 音符の名前は 4分音符=1拍 で数える。 */
export const GRID = [[1, '4分'], [2, '8分'], [3, '12分'], [4, '16分'], [6, '24分'], [8, '32分'], [12, '48分'], [16, '64分'], [24, '96分'], [32, '128分'], [48, '192分'], [480, '1920分'], [5, '5連'], [7, '7連'], [0, 'なし']];
export const ZOOM = [0.1, 96];
/** 左のバーから置ける中継点。 */
export const RELAY_KINDS = [['', '中継点', '見えて、判定もある点'], ['hide', '見えない中継点', '形を変えて、判定だけある点'], ['shape', '曲げ点', '形を変えるだけの点'], ['on', '乗せる中継点', '形を変えずに、線の上へ乗せる点']];
let clip = null; // クリップボード(曲をまたいで使える)

export class EditorCore {
  constructor(song, chart, spec, o = {}) {
    this.song = song; this.chart = chart; this.spec = spec; this.undoS = []; this.redoS = []; this.sel = new Set(); this.evSel = new Set(); this.subs = new Set(); this.rev = 0; this.saveFn = o.save;
    this.tool = 'put'; this.type = spec.notes[0].id; this.evType = 'scroll'; this.width = this.def(spec.notes[0].id).w; this.snap = o.snap ?? 4; this.xsnap = spec.stage.snap; this.line = 0; this.layer = 0; this.cursor = 0; this.view = 0; this.zoom = o.zoom || 1; this.playing = false; this.multi = false; this.dirty = false; this.rel = ''; this.pt = null; this.fresh = false; // rel:置く中継点の種類 pt:選んでいる点 fresh:置いた直後(枠を出さない)
    this.timing = new Timing(chart.timing); this.saveSoon = debounce(() => this.save(), 900);
  }
  on(f) { this.subs.add(f); return () => this.subs.delete(f); }
  bump() { this.rev++; this.subs.forEach((f) => f()); }
  def(id) { return this.spec.notes.find((n) => n.id === id) || this.spec.notes[0]; }
  evDef(id) { return this.spec.events.find((n) => n.id === id); }
  get lanes() { return this.spec.stage.lanes; }
  get lines() { return this.chart.lines || this.spec.stage.lines; }
  save() { if (!this.dirty) return; this.dirty = false; this.song = { ...this.song, charts: this.song.charts.map((c) => (c.id === this.chart.id ? this.chart : c)) }; this.saveFn?.(this.song); this.bump(); }

  // ---- 変更 ----
  /** 新しい譜面に差し替え、取り消しできるようにする。key が同じ連続操作はひとまとめ。 */
  commit(chart, key = null) {
    if (chart === this.chart) return; const now = Date.now(); if (!(key && key === this.lastKey && now - this.lastAt < 900)) { this.undoS.push({ c: this.chart, s: [...this.sel], e: [...this.evSel] }); if (this.undoS.length > 400) this.undoS.shift(); }
    this.lastKey = key; this.lastAt = now; this.redoS.length = 0; this.apply(chart);
  }
  apply(chart) { if (chart.timing !== this.chart.timing) this.timing = new Timing(chart.timing); this.chart = chart; this.dirty = true; this.saveSoon(); this.bump(); }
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
    if (this.evSel.size) { const bs = [...this.evSel]; let c = this.chart; const E = new Set(bs); c = { ...c, events: c.events.filter((e) => !E.has(e.i)) }; const tm = { bpms: c.timing.bpms.filter((b) => !E.has('b' + b.t) || b.t === 0), sigs: c.timing.sigs.filter((b) => !E.has('s' + b.t) || b.t === 0) }; if (tm.bpms.length !== c.timing.bpms.length || tm.sigs.length !== c.timing.sigs.length) c = { ...c, timing: tm }; this.evSel.clear(); this.commit(c); }
  }

  // ---- ノーツの形 ----
  snapT(t) { return this.timing.snap(t, this.snap); }
  snapX(x, w = this.width) { const s = this.xsnap || 0.01; return clamp(fix(Math.round(x / s) * s, 3), 0, Math.max(0, this.lanes - w)); }
  /** レーン位置 u(指の中心)に置くノーツを作る。 */
  make(u, t, t2 = null, u2 = null) {
    const d = this.def(this.type), w = Math.min(this.width, this.lanes), x = this.snapX(u - w / 2, w), n = { k: d.id, t, x, w }; if (this.line) n.n = this.line; if (this.layer) n.y = this.layer;
    if (d.long) { const e = Math.max(t + Math.max(4, Math.round(TPB / Math.max(1, this.snap || 64))), t2 ?? t + TPB); n.p = [{ t: e, x: u2 == null ? x : this.snapX(u2 - w / 2, w), w }]; }
    return n;
  }
  shift(n, dt, dx) { const o = { ...n, t: n.t + dt, x: fix(n.x + dx, 3) }; if (n.p) o.p = n.p.map((q) => ({ ...q, t: q.t + dt, x: fix(q.x + dx, 3) })); return o; }
  /** 選択をまとめて動かせる範囲に収める。 */
  bound(notes, dt, dx) { let lo = Infinity, hi = -Infinity, t0 = Infinity; for (const n of notes) { t0 = Math.min(t0, n.t); for (const q of [n, ...(n.p || [])]) { lo = Math.min(lo, q.x); hi = Math.max(hi, q.x + q.w); } } return [Math.max(dt, -t0), clamp(dx, Math.min(0, -lo), Math.max(0, this.lanes - hi))]; }
  nudge(dt, dx) { const s = this.selected(); if (s.length) { const [a, b] = this.bound(s, dt, dx); this.mapSel((n) => this.shift(n, a, b), 'nudge'); } if (this.evSel.size && dt) this.moveEvents(dt, 'nudge'); }
  resizeSel(d) { const pt = this.sel.size === 1 && this.point(); if (pt && pt.n.p) { const w = clamp(fix(pt.q.w + d, 3), this.xsnap || 0.1, this.lanes); this.editPoint(pt.n.i, pt.i, { w, x: clamp(pt.q.x, 0, this.lanes - w) }, 'resize'); return; } if (!this.sel.size) { this.width = clamp(fix(this.width + d, 3), this.xsnap || 0.1, this.lanes); this.bump(); return; } this.mapSel((n) => { const f = (q) => { const w = clamp(fix(q.w + d, 3), this.xsnap || 0.1, this.lanes); return { ...q, w, x: clamp(q.x, 0, this.lanes - w) }; }; const o = f(n); if (n.p) o.p = n.p.map(f); return o; }, 'resize'); this.width = this.selected()[0]?.w ?? this.width; }
  mirror() { const L = this.lanes; const f = (q) => ({ ...q, x: fix(L - q.x - q.w, 3) }); this.mapSel((n) => { const o = f(n); if (n.p) o.p = n.p.map(f); if (typeof n.v?.dir === 'number') o.v = { ...n.v, dir: ((180 - n.v.dir + 540) % 360) - 180 }; return o; }); }
  /** 時間方向に反転。 */
  reverse() { const s = this.selected(); if (!s.length) return; const a = Math.min(...s.map((n) => n.t)), b = Math.max(...s.map(endTick)), R = (t) => a + b - t; this.mapSel((n) => { if (!n.p) return { ...n, t: R(n.t) }; const pts = [{ t: n.t, x: n.x, w: n.w, e: n.e }, ...n.p].reverse(); return { ...n, t: R(pts[0].t), x: pts[0].x, w: pts[0].w, e: pts[1].e, p: pts.slice(1).map((q, i) => ({ t: R(q.t), x: q.x, w: q.w, ...(pts[i + 2]?.e ? { e: pts[i + 2].e } : {}), ...(q.k ? { k: q.k } : {}) })) }; }); }
  scaleTime(k) { const s = this.selected(); if (!s.length) return; const a = Math.min(...s.map((n) => n.t)), f = (t) => Math.round(a + (t - a) * k); this.mapSel((n) => ({ ...n, t: f(n.t), ...(n.p ? { p: n.p.map((q) => ({ ...q, t: f(q.t) })) } : {}) })); }
  quantize() { this.mapSel((n) => { const t = this.snapT(n.t); return { ...n, t, ...(n.p ? { p: n.p.map((q, i) => ({ ...q, t: Math.max(t + (i + 1) * 4, this.snapT(q.t)) })) } : {}) }; }); }
  /** 「選ぶ」中は選んだノーツの種類を変え、それ以外は次に置く種類を変える。 */
  setType(id, conv = this.tool === 'select') { const d = this.def(id); this.type = id; if (!conv) this.sel.clear(); if (this.sel.size) this.mapSel((n) => { const o = { ...n, k: id }; if (d.long && !o.p) o.p = [{ t: n.t + TPB, x: n.x, w: n.w }]; if (!d.long) { delete o.p; delete o.e; } return o; }); else { const w = this.def(id).w; this.width = Math.min(w, this.lanes); } this.bump(); }
  /** 長いノーツの途中に点を足す。 */
  addPoint(id, t) { const n = this.chart.notes.find((q) => q.i === id); if (!n?.p) return; const e = endTick(n); if (t <= n.t || t >= e || n.p.some((q) => q.t === t)) return; let a = n, r = null; for (const b of n.p) { if (t < b.t) { const k = (t - a.t) / (b.t - a.t); r = { t, x: this.snapX(a.x + (b.x - a.x) * k, a.w), w: fix(a.w + (b.w - a.w) * k, 2), ...(a.e ? { e: a.e } : {}) }; break; } a = b; } if (r) this.replace(id, { ...n, p: [...n.p, r].sort((p, q) => p.t - q.t) }); }
  /** 中継点を置ける相手を探す。選んでいるノーツ → 指の下の帯 → いちばん近い帯 の順。 */
  relayTarget(u, t) {
    let best = null, bd = 1e9; for (const n of this.chart.notes) { if (!n.p || (n.n || 0) !== this.line || this.def(n.k).hold === 'mash') continue; const on = this.sel.has(n.i), e = endTick(n); if (t <= n.t || t >= e) { if (!on || t === n.t || t === e) continue; } const q = pathAt(n, clamp(t, n.t, e)), d = Math.max(0, q.x - u, u - q.x - q.w) + (on ? -1000 : 0) + Math.abs(q.x + q.w / 2 - u) * 0.01; if (d < bd) { bd = d; best = n; } } return best;
  }
  /** 中継点を足した形を返す。始まりより前・終わりより後なら、そこまで伸ばす。{note, i} */
  withRelay(n, t, u, kind = this.rel, w0 = null) {
    const e = endTick(n), at = pathAt(n, clamp(t, n.t, e)), w = Math.min(this.lanes, w0 ?? at.w), x = kind === 'on' && t > n.t && t < e ? at.x : this.snapX(u - w / 2, w), q = { t, x: fix(x, 3), w: fix(w, 3) };
    if (t < n.t) { const { e: e0, ...m } = n; return { note: { ...m, ...q, p: [{ t: n.t, x: n.x, w: n.w, ...(e0 ? { e: e0 } : {}) }, ...n.p] }, i: -1 }; }
    if (t > e) return { note: { ...n, p: [...n.p, q] }, i: n.p.length }; if (t === n.t || t === e) return { note: n, i: t === e ? n.p.length - 1 : -1 };
    let a = n; for (const b of n.p) { if (b.k !== 'on' && b.t < t) a = b; } if (kind) q.k = kind; if (kind !== 'on' && a.e) q.e = a.e;
    const p = [...n.p.filter((b) => b.t !== t), q].sort((c, d) => c.t - d.t); return { note: { ...n, p }, i: p.indexOf(q) };
  }
  /** 選んだノーツの片側の幅をまとめて変える。d はレーン数。 */
  edgeSel(side, d, src, key) {
    const s = this.xsnap || 0.01, f = (q) => { let x = q.x, w = q.w; if (side === 'R') w = clamp(q.w + d, s, this.lanes - q.x); else { x = clamp(q.x + d, 0, q.x + q.w - s); w = q.x + q.w - x; } return { ...q, x: fix(x, 3), w: fix(w, 3) }; }, m = new Map(src.map((n) => [n.i, n]));
    this.setNotes(this.chart.notes.map((n) => { const o = m.get(n.i); if (!o) return n; const r = f(o); if (o.p) r.p = o.p.map(f); return r; }), key);
  }
  delPoint(id, i) { const n = this.chart.notes.find((q) => q.i === id); if (!n?.p || n.p.length < 2) return; this.replace(id, { ...n, p: n.p.filter((_, j) => j !== i) }); }
  editPoint(id, i, patch, key) { const n = this.chart.notes.find((q) => q.i === id); if (!n) return; if (i < 0) { const m = { ...n, ...patch }; if (m.p && m.p[0].t <= m.t) m.t = m.p[0].t - 1; this.replace(id, m, key); return; } const p = n.p.map((q, j) => (j === i ? { ...q, ...patch } : q)), lo = i ? p[i - 1].t + 1 : n.t + 1, hi = i < p.length - 1 ? p[i + 1].t - 1 : Infinity; p[i].t = clamp(p[i].t, lo, hi); this.replace(id, { ...n, p }, key); }
  split(id, t) { const n = this.chart.notes.find((q) => q.i === id); if (!n?.p || t <= n.t || t >= endTick(n)) return; this.addPoint(id, t); const m = this.chart.notes.find((q) => q.i === id), i = m.p.findIndex((q) => q.t === t); if (i < 0 || i === m.p.length - 1) return; const a = { ...m, p: m.p.slice(0, i + 1) }, h = m.p[i], b = { ...m, i: nextId(), t: h.t, x: h.x, w: h.w, e: h.e, p: m.p.slice(i + 1) }; this.setNotes([...this.chart.notes.filter((q) => q.i !== id), a, b]); }

  // ---- コピー ----
  copy() { const s = this.selected(), ev = this.chart.events.filter((e) => this.evSel.has(e.i)); if (!s.length && !ev.length) return 0; clip = { t: Math.min(...s.map((n) => n.t), ...ev.map((e) => e.t)), notes: s, events: ev, lanes: this.lanes }; return s.length + ev.length; }
  cut() { const n = this.copy(); if (n) { this.pt = null; this.removeSel(); } return n; }
  paste(at = this.cursor, flip = false) {
    if (!clip) return 0; const d = this.snapT(at) - clip.t, L = this.lanes, k = clip.lanes === L ? 1 : L / clip.lanes, known = new Set(this.spec.notes.map((n) => n.id)), evs = new Set(this.spec.events.map((n) => n.id)), f = (q) => { const w = Math.max(this.xsnap || 0.1, k === 1 ? q.w : Math.round(q.w * k)); let x = k === 1 ? q.x : this.snapX(q.x * k, w); if (flip) x = fix(L - x - w, 3); return { ...q, x: clamp(x, 0, Math.max(0, L - w)), w }; };
    const notes = clip.notes.map((n) => { const o = f(this.shift(n, d, 0)); if (o.p) o.p = o.p.map(f); if (!known.has(o.k)) o.k = this.spec.notes[0].id; o.i = nextId(); return o; }), events = clip.events.filter((e) => evs.has(e.k)).map((e) => ({ ...e, t: e.t + d, i: nextId() }));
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
    const d = this.evDef(this.evType) || this.spec.events[0]; if (!d) return; const e = { i: nextId(), k: d.id, t, l: Math.round(d.len * TPB), y: this.layer, n: this.line, e: '', v: Object.fromEntries(d.params.map((p) => [p.id, p.def])) }; if (d.text) e.v.text = '文字'; this.evSel = new Set([e.i]); this.sel.clear(); this.commit({ ...c, events: [...c.events, e].sort(byTime) });
  }
  patchEvent(id, patch, key) {
    const c = this.chart; if (typeof id === 'string') { const k = id[0] === 'b' ? 'bpms' : 'sigs', t = +id.slice(1), list = c.timing[k].map((b) => (b.t === t ? { ...b, ...patch } : b)); if (patch.t !== undefined) { if (t === 0 || list.filter((b) => b.t === patch.t).length > 1) return; this.evSel = new Set([id[0] + patch.t]); } this.commit({ ...c, timing: { ...c.timing, [k]: list.sort((a, b) => a.t - b.t) } }, key); return; }
    this.commit({ ...c, events: c.events.map((e) => (e.i === id ? { ...e, ...patch, v: patch.v ? { ...e.v, ...patch.v } : e.v } : e)).sort(byTime) }, key);
  }
  moveEvents(dt, key) { const ids = [...this.evSel]; for (const id of ids) { if (typeof id === 'string') { const t = +id.slice(1); this.patchEvent(id, { t: Math.max(1, id[0] === 's' ? this.timing.pos(Math.max(0, t + dt)).start : t + dt) }, key); } else { const e = this.chart.events.find((x) => x.i === id); if (e) this.patchEvent(id, { t: Math.max(0, e.t + dt) }, key); } } }

  // ---- 点検 ----
  check(dur) {
    const o = [], T = this.timing, N = this.chart.notes, L = this.lanes, ids = new Set(this.spec.notes.map((n) => n.id)), last = new Map();
    for (const n of N) {
      const d = this.def(n.k), add = (m) => o.push({ t: n.t, i: n.i, m }); if (!ids.has(n.k)) add(`この仕様に無い種類「${n.k}」です`);
      if ([n, ...(n.p || [])].some((q) => q.x < -0.01 || q.x + q.w > L + 0.01)) add('レーンからはみ出しています'); if (n.p && T.sec(endTick(n)) - T.sec(n.t) < 0.06) add('長いノーツが短すぎます'); if (dur && T.sec(n.t) + this.chart.offset > dur) add('曲が終わった後にあります');
      if (d.trig === 'press') { for (const m of last.values()) if ((m.n || 0) === (n.n || 0) && m.x < n.x + n.w - 0.01 && m.x + m.w > n.x + 0.01) { const g = T.sec(n.t) - T.sec(m.t); if (n.t === m.t) add('同じ場所に重なっています'); else if (g < 0.06) add(`同じ場所の連打が速すぎます(${Math.round(g * 1000)}ミリ秒)`); else if (m.p && endTick(m) > n.t && this.def(m.k).hold === 'press') add('押し続けるノーツの上に重なっています'); } last.set(n.i, n); for (const [k, m] of last) if (endTick(m) < n.t - TPB * 2) last.delete(k); }
    }
    let i = 0; while (i < N.length) { let j = i; const hold = N.filter((m) => m.p && m.t < N[i].t && endTick(m) > N[i].t && this.def(m.k).hold !== 'free').length; let c = hold; while (j < N.length && N[j].t === N[i].t) { const d = this.def(N[j].k); if (d.trig !== 'none' && d.trig !== 'avoid') c += d.fingers; j++; } if (c > 2 && this.spec.stage.lanes >= 10) o.push({ t: N[i].t, i: N[i].i, m: `同時に${c}本の指が必要です(親指だけでは押せません)`, soft: true }); i = j; }
    return o;
  }
}
