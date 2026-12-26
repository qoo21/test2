// ギミック(ソフラン・カメラ・画面効果など)の値を時刻から求める。
import { ease, lastLE } from '../core/util.js';
import { TPB } from '../core/timing.js';
import { compileExpr, FUNCS } from '../core/expr.js';
import { EVENT_VARS } from '../spec/model.js';

/** ギミックで動かせるもの。scope: layer=ソフランのレイヤーごと / line=判定ラインごと / global=全体 */
export const TARGETS = {
  scroll: { name: 'ノーツの速さ(倍率)', group: '流れ', scope: 'layer', base: 1 },
  jump: { name: 'ノーツの位置を飛ばす(拍)', group: '流れ', scope: 'layer', base: 0, point: true },
  'note.alpha': { name: 'ノーツの濃さ', group: 'ノーツ', scope: 'layer', base: 1 },
  'note.size': { name: 'ノーツの厚み', group: 'ノーツ', scope: 'layer', base: 1 },
  'note.x': { name: 'ノーツの横ずれ(レーン数)', group: 'ノーツ', scope: 'layer', base: 0 },
  'note.hue': { name: 'ノーツの色相(度)', group: 'ノーツ', scope: 'layer', base: 0 },
  'line.x': { name: 'ラインの横位置(画面幅=1)', group: 'ライン', scope: 'line', base: 0 },
  'line.y': { name: 'ラインの縦位置(画面高=1)', group: 'ライン', scope: 'line', base: 0 },
  'line.rot': { name: 'ラインの回転(度)', group: 'ライン', scope: 'line', base: 0 },
  'line.scale': { name: 'ラインの大きさ', group: 'ライン', scope: 'line', base: 1 },
  'line.alpha': { name: 'ラインの濃さ', group: 'ライン', scope: 'line', base: 1 },
  'lane.alpha': { name: 'レーン背景の濃さ', group: 'レーン', scope: 'global', base: 1 },
  'lane.width': { name: 'レーン幅', group: 'レーン', scope: 'global', base: 1 },
  'cam.zoom': { name: 'カメラの拡大', group: 'カメラ', scope: 'global', base: 1 },
  'cam.x': { name: 'カメラの横移動', group: 'カメラ', scope: 'global', base: 0 },
  'cam.y': { name: 'カメラの縦移動', group: 'カメラ', scope: 'global', base: 0 },
  'cam.roll': { name: 'カメラの傾き(度)', group: 'カメラ', scope: 'global', base: 0 },
  'cam.swing': { name: 'カメラの首振り', group: 'カメラ', scope: 'global', base: 0 },
  'cam.persp': { name: '奥行きの強さ', group: 'カメラ', scope: 'global', base: 1 },
  sudden: { name: '奥を隠す(0〜1)', group: '見え方', scope: 'global', base: 0 },
  hidden: { name: '手前を隠す(0〜1)', group: '見え方', scope: 'global', base: 0 },
  'bg.bright': { name: '背景の明るさ', group: '背景', scope: 'global', base: 1 },
  'bg.hue': { name: '背景の色相(度)', group: '背景', scope: 'global', base: 0 },
  'bg.speed': { name: '背景の動く速さ', group: '背景', scope: 'global', base: 1 },
  'fx.invert': { name: 'ネガポジ反転(0〜1)', group: '画面効果', scope: 'global', base: 0 },
  'fx.shake': { name: '画面のゆれ', group: '画面効果', scope: 'global', base: 0 },
  'fx.flash': { name: '白い光(0〜1)', group: '画面効果', scope: 'global', base: 0 },
  'fx.dim': { name: '暗転(0〜1)', group: '画面効果', scope: 'global', base: 0 },
  'fx.split': { name: '色ズレ', group: '画面効果', scope: 'global', base: 0 },
  'judge.win': { name: '判定幅(倍率)', group: '判定', scope: 'global', base: 1 },
};

const NV = EVENT_VARS.length;

/** ギミック定義のコンパイル。エラーは errors に集める。 */
export function compileEventType(et) {
  const vars = [...EVENT_VARS, ...et.params.map((p) => p.id)];
  const errors = [];
  et.params.forEach((p) => { if (EVENT_VARS.includes(p.id) || Object.hasOwn(FUNCS, p.id)) errors.push(`パラメータ名「${p.id}」は予約済みです`); });
  const outs = et.outs.map((o, i) => {
    const T = Object.hasOwn(TARGETS, o.target) ? TARGETS[o.target] : null;
    const c = compileExpr(o.expr, vars, o.op === 'mul' ? 1 : 0);
    if (!T) errors.push(`出力${i + 1}: 動かす対象が見つかりません`);
    if (c.error) errors.push(`出力${i + 1}: ${c.error}`);
    return { target: o.target, op: o.op, fn: c.fn, T };
  }).filter((o) => o.T);
  return { et, vars, outs, errors };
}

class Chan {
  constructor(base) { this.base = base; this.sets = []; this.pulses = []; }
  add(it) { (it.set ? this.sets : this.pulses).push(it); }
  seal() {
    this.sets.sort((a, b) => a.t0 - b.t0); this.pulses.sort((a, b) => a.t0 - b.t0);
    this.sets.forEach((s, i) => { s.from = i ? this.setAt(i - 1, s.t0) : this.base; });
    this.maxPulse = this.pulses.reduce((m, p) => Math.max(m, p.t1 - p.t0), 0);
    return this;
  }
  setAt(i, t) {
    const s = this.sets[i], p = s.t1 > s.t0 ? ease(s.ease, (t - s.t0) / (s.t1 - s.t0)) : 1;
    const e = evalItem(s, p, t);
    return s.from + ((s.op === 'mul' ? this.base * e : this.base + e) - s.from) * p;
  }
  value(t) {
    let v = this.base;
    if (this.sets.length) { const i = lastLE(this.sets, t, 't0'); if (i >= 0) v = this.setAt(i, t); }
    if (this.pulses.length) {
      for (let i = lastLE(this.pulses, t, 't0'); i >= 0 && this.pulses[i].t0 >= t - this.maxPulse; i--) {
        const s = this.pulses[i];
        if (t >= s.t1) continue;
        const e = evalItem(s, ease(s.ease, (t - s.t0) / (s.t1 - s.t0)), t);
        v = s.op === 'mul' ? v * e : v + e;
      }
    }
    return v;
  }
  /** [a,b] の間で値が動くか(ソフランの積分を細かくする判断用)。 */
  varies(a, b) {
    for (const s of this.sets) if (s.t0 < b && s.t1 > a) return true;
    for (const s of this.pulses) if (s.t0 < b && s.t1 > a) return true;
    return false;
  }
}
function evalItem(s, p, t) { const v = s.env; v[0] = p; v[1] = t - s.t0; v[2] = (t - s.t0) * s.bps; v[3] = s.from || 0; return s.fn(v); }

export class Channels {
  constructor(chart, spec, timing) {
    this.map = new Map(); this.texts = []; this.errors = [];
    this.nLayers = chart.layers.length; this.nLines = (chart.lines || spec.stage.lines).length;
    const types = new Map(spec.events.map((e) => [e.id, compileEventType(e)]));
    for (const t of types.values()) if (t.errors.length) this.errors.push(`ギミック「${t.et.name}」: ${t.errors[0]}`);
    for (const e of chart.events) {
      const c = types.get(e.k);
      if (!c) continue;
      const t0 = timing.sec(e.t), t1 = timing.sec(e.t + e.l), bps = timing.bpmAt(e.t) / 60;
      const env = () => { const v = new Float64Array(c.vars.length); c.et.params.forEach((p, i) => { v[NV + i] = typeof e.v[p.id] === 'number' ? e.v[p.id] : p.def; }); return v; };
      if (c.et.text) {
        const g = (k, d) => (typeof e.v[k] === 'number' ? e.v[k] : c.et.params.find((p) => p.id === k)?.def ?? d);
        this.texts.push({ t0, t1: e.l ? t1 : t0 + 2, s: String(e.v.text || ''), x: g('x', 0.5), y: g('y', 0.3), size: g('size', 1), alpha: g('alpha', 1) });
      }
      for (const o of c.outs) {
        const it = { t0, t1, set: c.et.mode === 'set' || o.T.point, op: o.op, ease: e.e || c.et.ease, env: env(), fn: o.fn, bps };
        const ids = o.T.scope === 'global' ? [0] : o.T.scope === 'layer' ? (e.y < 0 ? [...Array(this.nLayers).keys()] : [e.y]) : e.n < 0 ? [...Array(this.nLines).keys()] : [e.n];
        for (const id of ids) {
          const k = o.target + '|' + id;
          if (!this.map.has(k)) this.map.set(k, new Chan(o.T.base));
          this.map.get(k).add(ids.length > 1 ? { ...it, env: env() } : it);
        }
      }
    }
    for (const c of this.map.values()) c.seal();
  }
  get(target, id = 0) { return this.map.get(target + '|' + id) || null; }
  val(target, id, t) { const c = this.map.get(target + '|' + id); return c ? c.value(t) : TARGETS[target].base; }
}

/** レイヤーごとの「流れた距離」。速さを時間で積分した折れ線。単位は等速時の秒。 */
export class Scroll {
  constructor(chan, layer, timing, bpmLinked, baseBpm, endSec, mul = 1) {
    const sp = chan.get('scroll', layer), jp = chan.get('jump', layer);
    const bpmK = (t) => (bpmLinked ? timing.bpmAt(timing.tick(t) + 1e-6) / baseBpm : 1) * mul;
    const cuts = new Set([0, endSec + 5]);
    if (sp) for (const s of [...sp.sets, ...sp.pulses]) { cuts.add(Math.max(0, s.t0)); cuts.add(Math.max(0, s.t1)); }
    if (bpmLinked) for (const b of timing.bpms) cuts.add(b.s);
    const jumps = jp ? jp.sets.map((s) => ({ t: s.t0, d: (evalItem(s, 1, s.t0) * 60) / baseBpm })) : [];
    for (const j of jumps) cuts.add(Math.max(0, j.t));
    const ts = [...cuts].sort((a, b) => a - b);
    const T = [], P = []; let p = 0, ji = 0;
    this.v0 = (sp ? sp.value(0) : 1) * bpmK(0);
    this.simple = !sp && !jumps.length && !(bpmLinked && timing.bpms.length > 1);
    for (let i = 0; i < ts.length; i++) {
      const a = ts[i], b = ts[i + 1];
      T.push(a); P.push(p);
      let jumped = false;
      while (ji < jumps.length && jumps[ji].t <= a + 1e-9) { p += jumps[ji].d; ji++; jumped = true; }
      if (jumped) { T.push(a); P.push(p); }
      if (b === undefined) break;
      const k = bpmK((a + b) / 2);
      if (sp && sp.varies(a, b)) {
        const n = Math.min(4000, Math.max(2, Math.ceil((b - a) / 0.008))), h = (b - a) / n;
        let va = sp.value(a + 1e-7);
        for (let q = 1; q <= n; q++) {
          const vb = sp.value(q === n ? b - 1e-7 : a + h * q);
          p += ((va + vb) / 2) * h * k; va = vb;
          if (q < n) { T.push(a + h * q); P.push(p); }
        }
      } else p += (sp ? sp.value((a + b) / 2) : 1) * k * (b - a);
    }
    this.T = Float64Array.from(T); this.P = Float64Array.from(P);
    this.v1 = (sp ? sp.value(endSec + 5) : 1) * bpmK(endSec + 5);
  }
  pos(t) {
    if (t <= 0) return t < 0 ? t * this.v0 : this.P[lastLE(this.T, 0)];
    const T = this.T, P = this.P, i = lastLE(T, t), n = T.length - 1;
    if (i >= n) return P[n] + (t - T[n]) * this.v1;
    const d = T[i + 1] - T[i];
    return d > 0 ? P[i] + ((P[i + 1] - P[i]) * (t - T[i])) / d : P[i];
  }
  /** 時刻 from より後で、流れた距離が初めて p に届く時刻。届かなければ Infinity。 */
  when(p, from = 0) {
    const T = this.T, P = this.P, n = T.length - 1; let i = Math.max(0, lastLE(T, from)), a = from, pa = this.pos(from); if (pa >= p) return from;
    for (; i < n; i++) { const b = T[i + 1], pb = P[i + 1]; if (b < a) continue; if (pb >= p) { const d = pb - pa; return d > 1e-12 ? a + ((b - a) * (p - pa)) / d : b; } a = b; pa = pb; }
    return this.v1 > 1e-9 ? a + (p - pa) / this.v1 : Infinity;
  }
}
export { TPB };
