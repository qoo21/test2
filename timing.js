// 拍(tick)と秒の変換、小節線の計算。
import { lastLE } from './util.js';

export const TPB = 1920; // 1拍(4分音符)あたりの tick 数
const gcd = (a, b) => (b ? gcd(b, a % b) : a || 1);

export class Timing {
  constructor(t = {}) {
    const b = (t.bpms?.length ? t.bpms : [{ t: 0, bpm: 120 }]).filter((e) => e.bpm > 0).map((e) => ({ t: Math.max(0, e.t | 0), bpm: e.bpm })).sort((a, z) => a.t - z.t);
    if (!b.length || b[0].t > 0) b.unshift({ t: 0, bpm: b[0]?.bpm || 120 });
    // 同じ位置は後のものを優先
    this.bpms = b.filter((e, i) => i === b.length - 1 || b[i + 1].t !== e.t);
    let s = 0;
    for (let i = 0; i < this.bpms.length; i++) {
      const e = this.bpms[i];
      e.k = 60 / e.bpm / TPB; // 秒/tick
      if (i) { const p = this.bpms[i - 1]; s += (e.t - p.t) * p.k; }
      e.s = s;
    }
    const g = (t.sigs?.length ? t.sigs : [{ t: 0, n: 4, d: 4 }]).map((e) => ({ t: Math.max(0, e.t | 0), n: Math.max(1, e.n | 0), d: e.d || 4 })).sort((a, z) => a.t - z.t);
    if (!g.length || g[0].t > 0) g.unshift({ t: 0, n: 4, d: 4 });
    this.sigs = g.filter((e, i) => i === g.length - 1 || g[i + 1].t !== e.t);
    let m = 0;
    for (let i = 0; i < this.sigs.length; i++) {
      const e = this.sigs[i];
      e.beat = (TPB * 4) / e.d; e.len = e.beat * e.n;
      if (i) { const p = this.sigs[i - 1]; m += Math.ceil((e.t - p.t) / p.len - 1e-6); }
      e.m = m;
    }
  }
  sec(t) { const e = this.bpms[Math.max(0, lastLE(this.bpms, t, 't'))]; return e.s + (t - e.t) * e.k; }
  tick(s) { const e = this.bpms[Math.max(0, lastLE(this.bpms, s, 's'))]; return e.t + (s - e.s) / e.k; }
  bpmAt(t) { return this.bpms[Math.max(0, lastLE(this.bpms, t, 't'))].bpm; }
  sigAt(t) { return this.sigs[Math.max(0, lastLE(this.sigs, t, 't'))]; }
  /** 最も長く使われる BPM。速度の基準に使う。 */
  mainBpm(endTick) {
    const acc = new Map();
    for (let i = 0; i < this.bpms.length; i++) {
      const e = this.bpms[i], n = this.bpms[i + 1]?.t ?? Math.max(endTick || 0, e.t + TPB);
      acc.set(e.bpm, (acc.get(e.bpm) || 0) + Math.max(0, n - e.t) * e.k);
    }
    let best = 120, w = -1;
    for (const [bpm, v] of acc) if (v > w) { w = v; best = bpm; }
    return best;
  }
  /** tick → {m:小節(0始まり), b:拍(0始まり), r:拍内の残り, sig} */
  pos(t) {
    const g = this.sigAt(Math.max(0, t)), d = t - g.t, m = Math.floor(d / g.len);
    const r = d - m * g.len, b = Math.floor(r / g.beat);
    return { m: g.m + m, b, r: r - b * g.beat, sig: g, start: g.t + m * g.len };
  }
  measureStart(m) {
    let g = this.sigs[0];
    for (const e of this.sigs) if (e.m <= m) g = e;
    return g.t + (m - g.m) * g.len;
  }
  label(t) {
    const p = this.pos(t), f = p.r / p.sig.beat;
    let s = `${p.m + 1}小節 ${p.b + 1}拍`;
    if (f > 1e-6) {
      const r = Math.round(p.r), g = gcd(r, Math.round(p.sig.beat)), d = Math.round(p.sig.beat) / g; if (d <= 480) return s + ` +${r / g}/${d}`;
      for (const q of [5, 7, 9, 11, 13]) { const n = f * q; if (Math.abs(n - Math.round(n)) < 0.004) return s + ` +${Math.round(n)}/${q}`; }
      s += ` +${r}tick`;
    }
    return s;
  }
  /** [t0,t1] にある拍線を返す。measure が true なら小節頭。 */
  lines(t0, t1) {
    const out = [];
    for (let i = 0; i < this.sigs.length; i++) {
      const g = this.sigs[i], end = this.sigs[i + 1]?.t ?? Infinity;
      if (end <= t0 || g.t > t1) continue;
      let k = Math.max(0, Math.floor((t0 - g.t) / g.beat));
      for (let t = g.t + k * g.beat; t <= t1 && t < end; k++, t = g.t + k * g.beat) if (t >= t0) out.push({ t, measure: k % g.n === 0, m: g.m + Math.floor(k / g.n) });
      if (out.length > 20000) break;
    }
    return out;
  }
  /** 拍の刻み(div: 1拍を何等分)に吸着。小節頭を基準にする。 */
  snap(t, div) {
    if (!div) return Math.max(0, Math.round(t));
    const p = this.pos(Math.max(0, t)), step = TPB / div;
    return Math.max(0, Math.round(p.start + Math.round((t - p.start) / step) * step));
  }
}
