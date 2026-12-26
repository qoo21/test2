// 編集中の譜面を、配置ルールで調べ続ける。画面を止めないように、少しずつ進める。
import { chartParts, partAt } from '../game/compile.js';
import { SEVS, Run, compile } from './lang.js';
import { makeCtx } from './lib.js';
import { DEFAULT_RULES } from './presets.js';

const memo = new Map();
/** 同じ文なら、組み立てた結果を使い回す。 */
export function compiled(src) { let p = memo.get(src); if (!p) { p = compile(src); memo.set(src, p); while (memo.size > 12) memo.delete(memo.keys().next().value); } return p; }
const lineOf = (src, a) => { let n = 1; for (let i = src.indexOf('\n'); i >= 0 && i < a; i = src.indexOf('\n', i + 1)) n++; return n; };

export class Linter {
  /** o: {common():共通のルールの文, dur():曲の長さ, on(結果)} */
  constructor(core, o) { this.core = core; this.o = o; this.un = core.on(() => this.poke()); this.res = { list: [], map: new Map(), errs: [], n: [0, 0, 0], ms: 0, done: false }; this.poke(); }
  dispose() { this.un(); clearTimeout(this.tm); clearTimeout(this.rt); this.dead = true; }
  key() { const c = this.core, dur = this.o.dur?.() || 0; return [c.chart, c.main, this.o.common(), dur]; }
  /** 譜面やルールが変わっていたら、少し待ってから調べ直す。 */
  poke(now) { if (this.dead) return; const k = this.key(); if (!now && this.k && k.every((v, i) => v === this.k[i])) return; this.k = k; clearTimeout(this.tm); clearTimeout(this.rt); this.tm = setTimeout(() => this.start(), now ? 0 : 220); }
  start() {
    const c = this.core, [chart, main, common, dur] = this.k, parts = chartParts(chart, main, c.specOf), S = [['common', common ?? DEFAULT_RULES, null]]; for (const s of new Set(parts.map((p) => p.spec))) if (s.rules?.trim()) S.push([s.id, s.rules, s]);
    this.job = { t0: performance.now(), i: 0, S, list: [], errs: [], used: 0, parts, ctx: makeCtx(chart, main, { timing: c.timing, specOf: c.specOf, dur, rt: c.rt }) }; this.go();
  }
  go() {
    const j = this.job; if (this.dead || !j) return; const t = performance.now(), lim = this.core.playing ? 3 : 9;
    while (j.i < j.S.length) {
      const [src, text, spec] = j.S[j.i]; if (!j.run) { const p = compiled(text); for (const e of p.errs) j.errs.push({ ...e, sev: e.sev || 'error', src, line: lineOf(text, e.a) }); j.run = new Run(p, j.ctx); }
      if (!j.run.step(Math.max(1, lim - (performance.now() - t)))) { j.used += performance.now() - t; this.rt = setTimeout(() => this.go(), this.core.playing ? 24 : 0); return; }
      for (const e of j.run.errs) j.errs.push({ ...e, src, line: lineOf(text, e.a), run: true }); for (const r of j.run.out) { if (spec && j.parts.length > 1 && j.parts[partAt(j.parts, r.t)].spec !== spec) continue; r.src = src; r.line = lineOf(text, j.run.p.rules[r.rule].a); r.pos = j.run.p.rules[r.rule].a; j.list.push(r); }
      j.i++; j.run = null; if (performance.now() - t > lim && j.i < j.S.length) { this.rt = setTimeout(() => this.go(), 0); return; }
    }
    j.used += performance.now() - t; if (j.S.length > 1) j.list.sort((a, b) => a.t - b.t || SEVS.indexOf(a.sev) - SEVS.indexOf(b.sev));
    const map = new Map(), n = [0, 0, 0]; for (const r of j.list) { const s = SEVS.indexOf(r.sev); n[s]++; for (const id of r.ids) { const o = map.get(id); if (!o) map.set(id, { msg: r.msg, sev: r.sev, s }); else { if (s < o.s) { o.s = s; o.sev = r.sev; o.msg = r.msg + (o.msg.includes(r.msg) ? '' : ' / ' + o.msg); } else if (!o.msg.includes(r.msg) && o.msg.length < 120) o.msg += ' / ' + r.msg; } } }
    this.res = { list: j.list, map, errs: j.errs, n, ms: j.used, done: true }; this.job = null; this.o.on?.(this.res);
  }
}
