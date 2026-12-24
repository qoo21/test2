// 1回のプレイの進行役。曲・判定・スコア・描画・効果音・入力をつなぐ。
import { clamp } from '../core/util.js';
import { audio, perf } from '../audio/engine.js';
import { autoKeys } from '../spec/model.js';
import { Judge } from './judge.js';
import { Score } from './score.js';
import { scanY } from './compile.js';
import { Input } from './input.js';

export class PlaySession {
  /**
   * @param o {rt, stage, renderer, source, touchEl, opts, auto, replay, from, to, loop, preview}
   * @param cb {onEnd(result), onState(state, info), onFail()}
   */
  constructor(o, cb = {}) {
    Object.assign(this, o); this.cb = cb; this.opts = o.opts || {}; this.spec = o.rt.spec; this.off = o.rt.chart.offset; this.state = 'idle'; this.last = perf(); this.rate = 1; this.blend = 0; this.blendX = 0;
    this.score = new Score(this.rt); this.rec = []; this.recording = !o.auto && !o.replay && !o.preview;
    this.judge = new Judge(this.rt, { auto: !!o.auto, areaAdd: this.opts.areaAdd || 0, onEvent: (e) => this.onJudge(e) });
    this.travel = this.spec.speed.base / clamp(this.opts.speed || this.spec.speed.def, 0.3, 60);
    this.jOff = (this.opts.judgeOffset || 0) / 1000; this.vOff = (this.opts.visualOffset || 0) / 1000; this.sOff = o.source.latencyKind === 'youtube' ? (this.opts.youtubeOffset || 0) / 1000 : (this.opts.audioOffset || 0) / 1000;
    const keys = this.opts.keys?.length ? this.opts.keys : this.spec.keys.length ? this.spec.keys : autoKeys(this.spec.stage.lanes);
    this.keyMap = new Map(); keys.forEach((k, i) => (Array.isArray(k) ? k : [k]).forEach((c) => { if (c) (this.keyMap.get(c) || this.keyMap.set(c, []).get(c)).push(i); }));
    this.input = o.touchEl && !o.auto && !o.replay ? new Input(o.touchEl, (e) => this.onInput(e), { sens: this.opts.flickSens || 1, isKey: (c) => this.keyMap.has(c), midi: this.opts.midi }) : null;
    this.sePtr = 0; this.seList = this.rt.items.filter((i) => i.trig !== 'avoid'); this.ri = 0; this.rtouch = new Map();
    this.un = [o.source.on('state', (s, i) => this.onSource(s, i))]; this.ended = false; this.frames = [];
  }
  get startSec() { return this.from ?? this.songStart ?? 0; }

  // ---- 時刻 ----
  /** 手元の時計 x のときの譜面の時刻(秒)。 */
  timeAt(x) {
    let t;
    if (this.virt) t = this.virt.t0 + (x - this.virt.x0) * this.rate; else { t = this.source.time(x) - this.sOff * this.rate; if (this.blend) { const k = Math.exp(-(x - this.blendX) * 5); t += this.blend * k; if (k < 0.004) this.blend = 0; } }
    return t - this.off;
  }

  // ---- 進行 ----
  /** ユーザー操作の直後に呼ぶ。 */
  start(from = this.startSec) {
    this.judge.restart(from > 0.01 ? from - this.off - 0.001 : -1e9); this.score.reset(); this.renderer.reset(); this.ended = false; this.rec = []; this.ri = 0; this.finishAt = 0; audio.stopScheduled(); this.sePtr = this.seList.findIndex((i) => i.t >= from - this.off - 0.01); if (this.sePtr < 0) this.sePtr = this.seList.length;
    const first = this.rt.items.find((i) => i.t >= from - this.off - 0.001), lead = clamp((this.preview ? 0.1 : 2.4) - ((first ? first.t + this.off : 1e9) - from) / this.rate, this.preview ? 0.05 : 0.9, 2.6);
    this.begin(from, lead);
  }
  begin(from, lead) {
    this.blend = 0; this.source.setRate(this.rate);
    if (this.source.kind === 'youtube') { this.virt = null; this.want = { from, lead }; this.setState('waiting'); this.source.play(from); } else { this.virt = null; this.source.play(from - lead * this.rate, 0.08); this.setState('playing'); }
  }
  onSource(s, info) {
    if (this.dead) return;
    if (this.source.kind === 'youtube') {
      if (s === 'playing') {
        if (this.state === 'paused' && !this.want) { this.setState('playing'); return; }
        if (this.want && this.want.lead > 1.2 && this.state === 'waiting') { // すぐ始まる譜面: 一度止めて、助走をつけてから鳴らす
          const w = this.want; this.want = null; this.source.pause(); this.source.seek(w.from); this.virt = { x0: perf(), t0: w.from - w.lead * this.rate, go: w.from }; this.setState('playing'); return;
        }
        if (this.virt?.played) { const x = perf(), a = this.timeAt(x) + this.off; this.virt = null; const b = this.source.time(x) - this.sOff * this.rate; this.blend = Math.abs(a - b) < 0.6 ? a - b : 0; this.blendX = x; } else if (this.state === 'waiting') this.setState('playing');
        this.want = null;
      } else if (s === 'waiting' && this.state === 'playing' && !this.virt) this.setState('waiting', { stall: true }); else if (s === 'paused' && info?.byPlayer && this.state !== 'paused') this.setState('paused', { byPlayer: true });
    } else if (s === 'playing' && this.state !== 'playing') this.setState('playing');
    if (s === 'error') this.setState('error', info);
    if (s === 'ended') this.srcEnded = true;
  }
  setState(s, i) { this.state = s; this.last = perf(); if (s !== 'playing') audio.stopScheduled(); this.cb.onState?.(s, i); }
  pause() { if (this.state === 'paused' || this.ended) return; this.pausedAt = this.timeAt(perf()) + this.off; this.virt = null; this.want = null; this.source.pause(); this.input?.releaseAll(); this.setState('paused'); }
  /** 少し戻して再開する。 */
  resume(back = this.opts.rewind ?? 1.5) {
    if (this.state !== 'paused') return; const at = this.pausedAt ?? this.startSec; this.pausedAt = null;
    const f = at - back * this.rate; this.sePtr = this.seList.findIndex((i) => i.t >= this.judge.now); if (this.sePtr < 0) this.sePtr = this.seList.length;
    if (this.source.kind === 'youtube') { this.want = null; this.virt = null; this.setState('waiting'); this.source.play(Math.max(0, f)); } else { this.source.play(f, 0.08); this.setState('playing'); }
  }
  setRate(r) { this.rate = r; this.source.setRate(r); }
  restart() { this.source.pause(); this.input?.releaseAll(); this.start(); }
  seek(sec) { const w = this.state; this.judge.restart(sec - this.off - 0.001); this.score.reset(); this.renderer.reset(); audio.stopScheduled(); this.sePtr = this.seList.findIndex((i) => i.t >= sec - this.off); if (this.sePtr < 0) this.sePtr = this.seList.length; this.finishAt = 0; if (w === 'playing') { this.virt = null; this.source.play(sec, 0.05); } else { this.source.seek(sec); this.pausedAt = sec; } }
  dispose() { this.dead = true; this.un.forEach((f) => f()); this.input?.dispose(); audio.stopScheduled(); }

  // ---- 入力 → 判定 ----
  hitsFor(e) { if (e.code) { const ls = this.keyMap.get(e.code) || [], o = [], wide = this.spec.keyArea ?? (this.spec.stage.lanes >= 12 ? 0.9 : 0); for (const l of ls) for (let i = 0; i < this.rt.lines.length; i++) o.push({ line: i, u0: l + 0.1 - wide, u1: l + 0.9 + wide, d: 0 }); return o; } return this.stage.hits(e.x, e.y); }
  onInput(e) {
    if (this.state !== 'playing' || this.ended) { if (e.type === 'up' || e.type === 'cancel') this.judge.release(e.id, this.judge.now, false); return; }
    const t = this.timeAt(e.t) - this.jOff * this.rate, y = this.spec.stage.kind === 'scan' && !e.code ? this.stage.scanPos(e.y) : 0;
    this.feed(e.type, e.id, t, e.type === 'up' || e.type === 'cancel' ? null : this.hitsFor(e), y, e.ang, e.g, e.type === 'flick' ? this.hitsFor({ x: e.fx, y: e.fy }) : null, !!e.code);
  }
  feed(type, id, t, hits, y, ang, g, from, key) {
    if (this.recording && this.rec.length < 60000) this.rec.push([Math.round(t * 1e4) / 1e4, type, id, hits && hits.map((h) => [h.line, r3(h.u0), r3(h.u1)]), r3(y || 0), ang == null ? null : Math.round(ang), g ?? null, from && from.map((h) => [h.line, r3(h.u0), r3(h.u1)]), key ? 1 : 0]);
    if (type === 'down') { const used = this.judge.press(id, t, hits, y, key); if (!used && this.opts.seMode === 'tap' && this.opts.seEmpty) audio.play('tap2', 0, 0.35); } else if (type === 'move') this.judge.move(id, t, hits, y); else if (type === 'flick') { this.judge.move(id, t, hits, y); this.judge.flick(id, t, ang, g, from); } else this.judge.release(id, t, type === 'up');
  }
  onJudge(e) {
    if (e.type === 'judge') {
      const dead = this.score.apply(e), show = !(e.kind === 'mine' && !e.miss), d = e.n.d, R = this.renderer;
      if (show) {
        const at = this.spec.hud.judgeAt === 'note' ? R.where(e.n.line, e.it.x + e.it.w / 2, e.it.sy) : null;
        if (!e.miss) R.hit(e.n, e.it, e.tier, e.t);
        if (!e.it.bin || e.miss) R.judgeText(e.tier, e.dt, this.spec.hud.fastSlow && this.opts.fastSlow !== false && e.tier > 0 && !e.it.bin && e.it.trig !== 'touch', at && [at[0], at[1] - this.stage.noteH * 0.75]);
        if (e.miss && e.kind === 'mine') audio.play('miss', 0, 0.8);
        if (!e.miss && this.opts.haptics && navigator.vibrate && !this.judge.auto && !e.it.bin) { try { navigator.vibrate(e.tier === 0 ? 8 : 5); } catch { /* 未対応 */ } }
      }
      if (!e.miss && this.opts.seMode === 'tap' && !this.judge.auto) this.playSe(e.it, 0);
      if (dead && this.spec.life.dead === 'stop' && !this.opts.noFail && !this.preview) this.fail();
    } else if (e.type === 'mash') { const it = e.it; this.renderer.hit(e.n, { ...it, kind: 'relay', bin: true }, 0, e.t); audio.play(e.n.d.se, 0, 0.8); } else if (e.type === 'ghost' && e.bad) this.score.ghostBreak();
  }
  seOf(it) { const d = it.n.d; return it.kind === 'tick' || it.kind === 'relay' ? d.seTick : it.kind === 'tail' ? (d.tail === 'flick' && d.seTail === 'release' ? 'flick' : d.seTail) : d.se; }
  playSe(it, when) { audio.play(this.seOf(it), when, it.kind === 'tick' || it.kind === 'relay' ? 0.45 : it.kind === 'tail' ? 0.7 : 1); }
  /** 譜面どおりに効果音を先に予約する(端末の遅延の影響を受けない)。 */
  schedule(t) {
    if (this.opts.seMode === 'off' || (this.opts.seMode === 'tap' && !this.judge.auto)) return;
    const L = this.seList, ahead = 0.13 * Math.max(1, this.rate);
    while (this.sePtr < L.length && L[this.sePtr].t < t + ahead) { const it = L[this.sePtr++]; if (it.t < t - 0.02 || it.trig === 'mash') continue; const when = this.virt ? audio.ctxAt(this.virt.x0 + (it.t + this.off - this.virt.t0) / this.rate) : this.source.ctxOf(it.t + this.off + this.sOff * this.rate); this.playSe(it, when); }
  }
  metro(t) {
    if (!this.opts.metronome) return; const T = this.rt.timing, tk = T.tick(t + 0.12), b = Math.floor(tk / 1920); if (this.mb === undefined || Math.abs(b - this.mb) > 2) this.mb = b;
    while (this.mb < b) { this.mb++; const s = T.sec(this.mb * 1920), p = T.pos(this.mb * 1920); if (s > t - 0.01) audio.play(p.b === 0 ? 'metroHi' : 'metroLo', this.virt ? 0 : this.source.ctxOf(s + this.off + this.sOff * this.rate), 0.7); }
  }
  fail() { if (this.ended) return; this.ended = true; this.source.pause(); audio.stopScheduled(); this.input && (this.input.enabled = false); this.cb.onFail?.(this.score.result()); }

  // ---- 毎フレーム ----
  frame() {
    if (this.dead) return;
    const x = perf(), dt = clamp(x - this.last, 0, 0.1); this.last = x; audio.tick(); this.source.poll(); this.input?.poll();
    if (this.virt && !this.virt.played && x >= this.virt.x0 + (this.virt.go - this.virt.t0) / this.rate - 0.12) { this.virt.played = true; this.source.play(this.virt.go); }
    const run = this.state === 'playing'; let t = run ? this.timeAt(x) : (this.pausedAt ?? this.lastT + this.off ?? 0) - this.off; if (!Number.isFinite(t)) t = this.startSec - this.off;
    if (run) {
      if (this.replay) this.feedReplay(t - this.jOff * this.rate);
      this.judge.advance(t - this.jOff * this.rate); this.judge.updateHolds(t - this.jOff * this.rate); this.schedule(t); this.metro(t); this.lastT = t;
      const end = this.to != null ? this.to - this.off : null;
      if (end != null && t > end) { if (this.loop) { this.start(this.startSec); return; } if (!this.finishAt) this.finishAt = x + 0.3; }
      if (!this.finishAt && !this.preview && ((this.judge.finished && t > this.rt.end + 0.9) || (this.srcEnded && t > this.rt.end - 0.5))) this.finishAt = x + (this.score.fullCombo ? 1.9 : 1.0);
      if (this.finishAt && x > this.finishAt && !this.ended && !this.preview) { this.ended = true; this.cb.onEnd?.({ ...this.score.result(), rec: this.recording ? this.rec : null }); }
      if (this.preview && this.loop && t > this.rt.end + 0.8) { this.start(this.startSec); return; }
    }
    this.draw(t + (run ? this.vOff * this.rate : 0), run ? dt : dt * 0.2);
    return t;
  }
  feedReplay(t) {
    const R = this.replay; while (this.ri < R.length && R[this.ri][0] <= t) { const [a, type, id, h, y, ang, g, f, key] = R[this.ri++], M = (q) => q && q.map(([line, u0, u1]) => ({ line, u0, u1, d: 0 })); if (type === 'down') this.judge.press(id, a, M(h), y, !!key); else if (type === 'move') this.judge.move(id, a, M(h), y); else if (type === 'flick') { this.judge.move(id, a, M(h), y); this.judge.flick(id, a, ang, g, M(f)); } else this.judge.release(id, a, type === 'up'); }
  }
  draw(t, dt) {
    const R = this.renderer, endMsg = this.finishAt && !this.preview && this.score.fullCombo;
    const s = { stage: this.stage, rt: this.rt, judge: this.judge, score: this.score, t, travel: this.travel, dt, opts: this.opts, touches: this.judge.auto ? null : this.judge.touches, hud: this.hud, jacket: this.jacket, paused: this.state !== 'playing', progress: this.preview ? null : clamp(t / Math.max(1, this.rt.end), 0, 1), scanY: this.spec.stage.kind === 'scan' ? scanY(this.rt.timing, this.spec, t) : 0, label: this.judge.auto && !this.preview ? 'AUTO' : this.replay ? 'REPLAY' : null };
    if (endMsg) s.banner = this.score.allTop ? 'ALL ' + this.spec.judge.tiers[0].name : 'FULL COMBO';
    R.prepare(s); R.game(s);
  }
}
const r3 = (v) => Math.round(v * 1000) / 1000;
