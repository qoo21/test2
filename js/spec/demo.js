// 仕様エディタの試し打ち用に、仕様だけから短い譜面を作る。
import { clamp } from '../core/util.js';
import { TPB as B } from '../core/timing.js';
import { TARGETS } from '../game/channels.js';
import { normChart } from './model.js';

/** @param focus {note?:id, event?:id} 見たい部品。無ければ全部を順に流す */
export function demoChart(spec, focus = {}) {
  const st = spec.stage, L = st.lanes, notes = [], events = [], sn = st.snap || 1, X = (f, w) => clamp(Math.round((f * (L - w)) / sn) * sn, 0, Math.max(0, L - w)), P = [0.12, 0.62, 0.35, 0.88, 0.5, 0.2, 0.75, 0.05], line = (i) => (st.lines.length > 1 && st.lines.some((l, j) => j && l.alpha > 0.05) ? i % st.lines.length : 0);
  const one = (d, t, i) => { const w = Math.min(d.w, L), x = X(P[i % P.length], w), n = { k: d.id, t: Math.round(t * B), x, w }, li = line(i); if (li) n.n = li; if (d.long) { const x2 = d.hold === 'press' || d.hold === 'mash' || (w === 1 && sn >= 1 && L < 11) ? x : X(P[(i + 1) % P.length], w); n.e = 'inout'; n.p = [{ t: n.t + B, x: x2, w, e: 'inout' }, { t: n.t + 2 * B, x, w }]; if (x2 === x) n.p = [{ t: n.t + 2 * B, x, w }]; } notes.push(n); return d.long ? 2.5 : 1; };
  const f = focus.note && spec.notes.find((n) => n.id === focus.note); let t = 2, end = 0;
  if (f) { for (let i = 0; i < (f.long ? 3 : 7); i++) t += one(f, t, i); end = t; } else if (focus.event) { const d = spec.notes.find((n) => !n.long && n.trig === 'press') || spec.notes[0]; for (let i = 0; i < 24; i++) one(d, 2 + i * 0.5, i); end = 14; } else { const N = spec.notes.filter((n) => n.trig !== 'none' || n.long); N.forEach((d, i) => { t += one(d, t, i); }); end = Math.max(t, 8); }
  const e = focus.event && spec.events.find((x) => x.id === focus.event);
  if (e) {
    const show = Object.fromEntries(e.params.map((p) => { const o = e.outs.find((q) => q.expr.includes(p.id)), base = o ? TARGETS[o.target]?.base ?? 0 : 0, neutral = e.mode === 'set' && Math.abs(p.def - base) < 1e-6; return [p.id, neutral ? (base === 1 ? Math.min(p.max, 2) : p.min + (p.max - p.min) * 0.7) : p.def]; })), len = Math.round(e.len * B);
    if (e.mode === 'set') { const back = Object.fromEntries(e.params.map((p) => { const o = e.outs.find((q) => q.expr.includes(p.id)); return [p.id, o ? TARGETS[o.target]?.base ?? 0 : p.def]; })); events.push({ k: e.id, t: 4 * B, l: len, v: show }, { k: e.id, t: 9 * B, l: len, v: back }); } else for (const q of e.len <= 1.01 ? [4, 6, 8, 10] : [4, 9]) events.push({ k: e.id, t: q * B, l: Math.max(len, 240), v: { ...show, text: '見本の文字' } });
  }
  return { chart: normChart({ name: 'demo', specId: spec.id, notes, events, timing: { bpms: [{ t: 0, bpm: focus.bpm || 120 }] } }), beats: Math.ceil(end) + 1 };
}
