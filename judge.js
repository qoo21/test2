// 判定。描画や音を知らない純粋なロジックで、入力の記録から同じ結果を再現できる(リプレイ・テスト用)。
//
// 使い方: 入力が起きた時刻 t(譜面秒)ごとに press / move / flick / release を呼ぶ。毎フレーム advance(t)。
// 指の状態は「次のイベントまで変わらない」とみなすので、結果はフレームレートに左右されない。
import { clamp } from '../core/util.js';
import { sampleAt } from './compile.js';

const EARLY_BIAS = 0.03; // 同じ場所に連続するノーツは、少し手前(先)のものを優先する
const PART_WAIT = 0.09; // 複数指ノーツで、残りの指を待つ時間
const tmp = [0, 0];

const DIRS = { up: -90, down: 90, left: 180, right: 0 };
const angDiff = (a, b) => Math.abs(((a - b + 540) % 360) - 180);

export class Judge {
  constructor(rt, opts = {}) {
    this.rt = rt; this.spec = rt.spec; this.auto = !!opts.auto; this.emit = opts.onEvent || (() => {});
    this.areaAdd = opts.areaAdd || 0; this.winMul = opts.winMul || 1;
    this.nT = rt.spec.judge.tiers.length - 1; this.pick = rt.spec.judge.pick; this.ghost = rt.spec.judge.ghost;
    this.latK = (0.045 * 12) / Math.max(1, rt.spec.stage.lanes);
    this.scan = rt.spec.stage.kind === 'scan';
    this.winCh = rt.chan.get('judge.win');
    this.touches = new Map();
    this.restart(-1e9);
  }

  /** from 秒より前のノーツは無かったことにして始め直す。 */
  restart(from) {
    this.now = from; this.next = 0; this.active = []; this.longs = []; this.left = 0; this.nextLong = 0;
    for (const it of this.rt.items) { it.done = it.t < from - 1e-6; it.tier = -1; it.dt = 0; it.seen = -9; it.passed = false; it.arm = null; it.parts = null; it.skip = it.done; if (!it.done) this.left++; }
    for (const n of this.rt.notes) { n.state = n.t < from - 1e-6 && !(n.long && n.t1 > from) ? 2 : 0; n.hitT = 0; n.holding = false; n.touch = null; n.count = 0; n.graceT = -1; n.dead = false; n.lastHold = -9; n.fx = 0; if (n.long && n.t < from && n.t1 > from) n.state = 1; }
    while (this.next < this.rt.items.length && this.rt.items[this.next].done) this.next++;
    for (const t of this.touches.values()) { t.gUsed = t.g; }
  }
  get finished() { return this.left <= 0; }

  winScale() { return this.winMul * (this.winCh ? Math.max(0.05, this.winCh.value(this.now)) : 1); }

  // ---- 指とノーツの重なり ----
  /** 指 h がアイテムからどれだけ外れているか(レーン単位)。範囲外は -1。 */
  off(tc, it, hits = tc.hits) {
    let best = -1;
    const area = it.area + this.areaAdd;
    for (const h of hits) {
      if (h.line !== it.n.line) continue;
      const o = Math.max(0, it.x - h.u1, h.u0 - (it.x + it.w));
      if (o > area + 1e-9) continue;
      if (this.scan && !tc.key && Math.abs(tc.y - it.sy) > 0.16 + (it.kind === 'tick' || it.kind === 'relay' ? 0.1 : 0)) continue;
      const v = o + (h.d || 0);
      if (best < 0 || v < best) best = v;
    }
    return best;
  }
  covered(it) { for (const tc of this.touches.values()) if (this.off(tc, it) >= 0) return tc; return null; }
  coversPath(n, t) {
    sampleAt(n.S, t, tmp);
    const a = n.ty.bodyArea + this.areaAdd, x = tmp[0], w = tmp[1];
    for (const tc of this.touches.values()) for (const h of tc.hits) if (h.line === n.line && h.u1 >= x - a && h.u0 <= x + w + a) return tc;
    return null;
  }

  tierOf(it, dt, s = this.winScale()) {
    if (it.best) return dt >= -it.win.maxE * s && dt <= it.win.maxL * s ? 0 : this.nT;
    const { E, L } = it.win;
    for (let i = 0; i < this.nT; i++) if (dt >= -E[i] * s - 1e-9 && dt <= L[i] * s + 1e-9) return i;
    return this.nT;
  }

  finish(it, tier, dt, tc) {
    if (it.done) return;
    it.done = true; it.tier = tier; it.dt = dt; this.left--;
    const n = it.n, miss = tier === this.nT;
    if (it.kind === 'head') {
      n.hitT = this.now;
      if (n.long) { if (miss) { if (n.d.hold === 'press') n.dead = true; n.state = 1; } else { n.state = 1; n.touch = tc?.id ?? null; } } else n.state = miss ? 3 : 2;
    } else if (it.kind === 'tail' || it.kind === 'mash') { n.hitT = this.now; if (it.kind === 'mash' || !miss) n.state = 2; else n.state = 3; }
    else if (it.kind === 'mine') { n.state = tier === this.nT ? 2 : 3; n.hitT = this.now; }
    this.emit({ type: 'judge', it, n, kind: it.kind, tier, dt, miss, touch: tc || null, t: this.now });
  }

  // ---- 時間を進める ----
  advance(t) {
    if (t <= this.now) return;
    const from = this.now, items = this.rt.items, mw = this.rt.maxWin * Math.max(1, this.winScale()) + 0.05;
    this.now = t;
    while (this.next < items.length && items[this.next].t - mw <= t) { const it = items[this.next++]; if (!it.done) this.active.push(it); }
    const notes = this.rt.notes;
    while (this.nextLong < notes.length && notes[this.nextLong].t <= t + 0.2) { const n = notes[this.nextLong++]; if (n.long && n.t1 > from - 0.5 && n.state !== 2) { if (!n.hasHead) n.state = 1; this.longs.push(n); } }
    this.graceCheck(t);
    const s = this.winScale();
    let alive = 0;
    for (let i = 0; i < this.active.length; i++) { const it = this.active[i]; if (!it.done) this.step(it, t, from, s); if (!it.done) this.active[alive++] = it; }
    this.active.length = alive;
  }

  step(it, t, from, s) {
    const n = it.n, w = it.win;
    if (this.auto) {
      if (it.trig === 'mash') {
        if (t >= it.t) { const c = Math.min(n.need, Math.ceil(((t - it.t) / Math.max(0.05, it.t1 - it.t)) * n.need * 1.05)); while (n.count < c) { n.count++; this.emit({ type: 'mash', it, n, t }); } if (n.count >= n.need) this.finish(it, 0, 0, null); }
      } else if (it.trig === 'avoid') { if (t >= it.t) this.finish(it, 0, 0, null); } else if (t >= it.t) this.finish(it, 0, 0, null);
      return;
    }
    if (n.dead && it.kind !== 'head') { if (t >= it.t) this.finish(it, this.nT, 0, null); return; }
    switch (it.trig) {
      case 'touch': {
        const tc = this.covered(it);
        if (t < it.t) { if (tc && it.t - t <= w.maxE * s) it.seen = t; return; }
        if (!it.passed) { // ちょうどの時刻に触れていたか、直前まで触れていたか
          it.passed = true;
          if (tc) return this.finish(it, 0, 0, tc);
          if (it.seen >= it.t - w.maxE * s) { const dt = it.seen - it.t; return this.finish(it, it.bin ? 0 : this.tierOf(it, dt, s), dt, null); }
        }
        if (tc && t - it.t <= w.maxL * s) return this.finish(it, it.bin ? 0 : this.tierOf(it, t - it.t, s), t - it.t, tc);
        if (t - it.t > w.maxL * s) this.finish(it, this.nT, 0, null);
        return;
      }
      case 'avoid':
        if (t >= it.t - it.mineE && from <= it.t + it.mineL) { const tc = this.covered(it); if (tc) return this.finish(it, this.nT, t - it.t, tc); }
        if (t > it.t + it.mineL) this.finish(it, 0, 0, null);
        return;
      case 'mash':
        if (t >= it.t1) this.finishMash(it);
        return;
      default:
        if (it.arm) { // 早めに始まったはじき。動いているうちに時刻が来たら最良、止まったらその時点で判定
          const fresh = t - it.arm.t <= 0.045, just = -w.E[0] * s;
          if (fresh && t < it.t + just) return;
          const dt = fresh ? Math.max(it.arm.t - it.t, just) : it.arm.t - it.t;
          return this.finish(it, this.dirTier(it, it.arm.ang, this.tierOf(it, dt, s)), dt, it.arm.tc);
        }
        if (it.parts && t - it.parts[0].t > PART_WAIT) { const dt = it.parts[0].t - it.t; return this.finish(it, Math.max(this.nT - 1, 0), dt, it.parts[0].tc); }
        if (t - it.t > w.maxL * s) this.finish(it, this.nT, 0, null);
    }
  }
  finishMash(it) {
    const r = it.n.count / it.n.need;
    let k = this.nT;
    if (r >= 1) k = 0; else if (r > 0) k = clamp(Math.round((1 - r) * this.nT), 1, this.nT);
    this.finish(it, k, 0, null);
  }
  dirTier(it, ang, tier) {
    if (it.dir === 'any' || it.dirRule === 'free' || ang == null) return tier;
    const want = DIRS[it.dir] ?? Number(it.dir);
    if (!Number.isFinite(want) || angDiff(ang, want) <= 62) return tier;
    return it.dirRule === 'soft' ? Math.min(this.nT - 1, tier + 1) : this.nT;
  }
  dirOk(it, ang) {
    if (it.dir === 'any' || it.dirRule !== 'strict' || ang == null) return true;
    const want = DIRS[it.dir] ?? Number(it.dir);
    return !Number.isFinite(want) || angDiff(ang, want) <= 62;
  }

  // ---- 長押しの途切れ ----
  graceCheck(t) {
    let k = 0;
    for (const n of this.longs) {
      if (n.graceT >= 0 && t > n.graceT) { n.graceT = -1; n.dead = true; this.emit({ type: 'break', n, t: this.now }); }
      if (!n.hasTail && t > n.t1 && n.state === 1) n.state = 2;
      if (t <= n.t1 + 0.5 && n.state !== 2 && n.state !== 3) this.longs[k++] = n; else n.holding = false;
    }
    this.longs.length = k;
  }
  /** 表示用: 今つかめているか。毎フレーム1回呼ぶ。 */
  updateHolds(t) {
    for (const n of this.longs) {
      if (t < n.t || t > n.t1 || n.dead) { n.holding = false; continue; }
      if (this.auto) n.holding = true;
      else if (n.d.hold === 'press' && n.hasHead) n.holding = n.touch != null && this.touches.has(n.touch);
      else if (n.d.hold === 'mash') n.holding = false;
      else n.holding = !!this.coversPath(n, t);
      if (n.holding) n.lastHold = t;
    }
  }

  // ---- 入力 ----
  /** 押した。hits:[{line,u0,u1,d}] u はレーン座標、d は他のラインとの優先度(0が最優先)。idle=触れたことだけ覚えて、ノーツは取らない */
  press(id, t, hits, y = 0, key = false, idle = false) {
    this.advance(t);
    const tc = { id, hits, y, key, g: 0, gUsed: -1, t };
    this.touches.set(id, tc);
    if (this.auto) return null;
    const it = idle ? null : this.choose(tc, t, 'press');
    let used = null;
    if (it) {
      used = it;
      if (it.fingers > 1) {
        (it.parts ||= []).push({ id, t, tc });
        if (it.parts.length >= it.fingers) { const dt = it.parts.reduce((a, p) => a + p.t, 0) / it.parts.length - it.t; this.finish(it, this.tierOf(it, dt), dt, tc); } else this.emit({ type: 'part', it, n: it.n, t });
      } else this.finish(it, this.tierOf(it, t - it.t), t - it.t, tc);
    }
    for (const n of this.longs) {
      if (!idle && n.d.hold === 'mash' && t >= n.t - 0.05 && t <= n.t1 && n.count < n.need && this.off(tc, n.items[0]) >= 0) {
        n.count++; used ||= n.items[0]; this.emit({ type: 'mash', it: n.items[0], n, t, touch: tc });
        if (n.count >= n.need) this.finish(n.items[0], 0, 0, tc);
      } else if (n.d.hold === 'press' && n.graceT >= 0 && !n.dead) { if (this.touchOnPath(tc, n, t)) { n.graceT = -1; n.touch = id; used ||= n.items[0]; } }
    }
    this.recheck(t);
    if (idle) return used;
    if (!used) {
      const near = this.active.some((a) => this.off(tc, a) >= 0) || this.longs.some((n) => t >= n.t && this.touchOnPath(tc, n, t));
      this.emit({ type: 'ghost', touch: tc, t, bad: !near && this.ghost === 'break' });
    }
    if (key && this.spec.keyFlick) this.flick(id, t, null);
    return used;
  }
  touchOnPath(tc, n, t) {
    sampleAt(n.S, t, tmp); const a = n.ty.bodyArea + this.areaAdd;
    return tc.hits.some((h) => h.line === n.line && h.u1 >= tmp[0] - a && h.u0 <= tmp[0] + tmp[1] + a);
  }
  move(id, t, hits, y = 0) {
    const tc = this.touches.get(id);
    if (!tc) return;
    this.advance(t);
    tc.hits = hits; tc.y = y;
    if (!this.auto) this.recheck(t);
  }
  /** 今触れている指で、遅れて取れる「触れるだけ」系を処理する。 */
  recheck(t) {
    const s = this.winScale();
    for (const it of this.active) if (!it.done && it.trig === 'touch') { if (it.t > t) { if (it.t - t <= it.win.maxE * s && this.covered(it)) it.seen = t; } else this.step(it, t, t, s); }
  }

  choose(tc, t, trig, ang = null, hits2 = null) {
    const s = this.winScale();
    let best = null, bc = Infinity; this.cost = Infinity;
    for (const it of this.active) {
      if (it.done || it.trig !== trig || it.arm) continue;
      const dt = t - it.t;
      if (dt < -it.win.maxE * s || dt > it.win.maxL * s) continue;
      if (it.n.dead || (it.kind === 'tail' && it.n.state !== 1)) continue;
      if (it.parts?.some((p) => p.id === tc.id)) continue;
      let o = this.off(tc, it);
      if (o < 0 && hits2) o = this.off(tc, it, hits2);
      if (o < 0) continue;
      if (trig === 'flick' && !this.dirOk(it, ang)) continue;
      let cu = 0;
      for (const h of tc.hits) if (h.line === it.n.line) cu = Math.abs((h.u0 + h.u1) / 2 - it.x - it.w / 2) / (it.w + 1);
      const lat = o * this.latK + cu * 0.004;
      const c = this.pick === 'earliest' ? it.t + lat * 0.5 : (dt >= 0 ? dt : -dt + (this.pick === 'combo' ? EARLY_BIAS : 0)) + lat;
      if (c < bc) { bc = c; best = it; }
    }
    this.cost = bc; return best;
  }

  /**
   * はじいている最中の指。速い動きが続く間、毎サンプル呼ぶ。
   * @param ang 画面上の向き(度, 右=0 下=90)。キー入力は null。
   * @param g 1回のはじき動作の番号。同じ動作で2つ取らないため。
   * @param from はじき始めの位置
   */
  flick(id, t, ang, g = -2, from = null) {
    const tc = this.touches.get(id);
    if (!tc || this.auto) return null;
    this.advance(t);
    for (const it of this.active) if (it.arm && it.arm.id === id && it.arm.g === g && !it.done) { it.arm.t = t; return it; }
    if (g !== -2 && tc.gUsed === g) return null;
    const it = this.choose(tc, t, 'flick', ang, from);
    if (!it) return null;
    tc.gUsed = g;
    const s = this.winScale(), dt = t - it.t;
    // 早めにはじき始めたときは、動いている間に判定時刻が来れば最良とする
    if (dt < -it.win.E[0] * s && ang != null) { it.arm = { id, t, ang, g, tc }; return it; }
    this.finish(it, this.dirTier(it, ang, this.tierOf(it, dt)), dt, tc);
    return it;
  }

  /** 離した。judge=false は着信などの中断で、離すノーツの判定をしない。 */
  release(id, t, judge = true) {
    const tc = this.touches.get(id);
    if (!tc) return;
    this.advance(t);
    if (!this.auto) {
      const it = judge ? this.choose(tc, t, 'release') : null;
      if (it) this.finish(it, this.tierOf(it, t - it.t), t - it.t, tc);
      for (const a of this.active) if (a.trig === 'touch' && !a.done && a.t > t && a.t - t <= a.win.maxE * this.winScale() && this.off(tc, a) >= 0) a.seen = t;
    }
    this.touches.delete(id);
    if (this.auto) return;
    for (const n of this.longs) {
      if (n.d.hold !== 'press' || n.touch !== id || n.dead || n.state !== 1) continue;
      const other = this.coversPath(n, t);
      if (other) { n.touch = other.id; continue; }
      const tail = n.items[n.items.length - 1];
      if (tail.kind === 'tail' && !tail.done && tail.t - t <= tail.win.maxE * this.winScale()) { if (tail.trig === 'touch') tail.seen = Math.max(tail.seen, t); continue; }
      n.graceT = t + n.d.grace / 1000;
    }
  }
}

/** 仕様が途中で変わる譜面用。区間ごとの判定をまとめ、1つの指が2つの区間のノーツを同時に取らないようにする。 */
export class Judges {
  constructor(rt, opts = {}) { this.rt = rt; this.auto = !!opts.auto; this.J = rt.segs.map((s, k) => new Judge(s, { ...opts, onEvent: (e) => { e.seg = k; opts.onEvent?.(e); } })); this.touches = this.J[0].touches; }
  get now() { return Math.max(...this.J.map((j) => j.now)); }
  get finished() { return this.J.every((j) => j.finished); }
  restart(from) { for (const j of this.J) j.restart(from); }
  advance(t) { for (const j of this.J) j.advance(t); }
  updateHolds(t) { for (const j of this.J) j.updateHolds(t); }
  main(t) { let k = 0; this.rt.segs.forEach((s, i) => { if (i && t >= s.t0 - 0.001) k = i; }); return k; }
  /** hits は区間ごとの配列。 */
  press(id, t, hits, y = 0, key = false) {
    let k = -1, c = Infinity; if (!this.auto) this.J.forEach((j, i) => { j.advance(t); const tc = { id, hits: hits[i], y, key }; if (j.choose(tc, t, 'press') && j.cost < c) { c = j.cost; k = i; } if (key && j.spec.keyFlick && j.choose(tc, t, 'flick') && j.cost < c) { c = j.cost; k = i; } });
    if (k < 0) k = this.main(t); let used = null; this.J.forEach((j, i) => { const u = j.press(id, t, hits[i], y, key, i !== k); if (i === k) used = u; }); return used;
  }
  move(id, t, hits, y = 0) { this.J.forEach((j, i) => j.move(id, t, hits[i], y)); }
  flick(id, t, ang, g = -2, from = null) {
    if (this.auto) return null; let k = -1, c = Infinity;
    this.J.forEach((j, i) => { j.advance(t); if (j.active.some((q) => q.arm && q.arm.id === id && q.arm.g === g && !q.done)) { k = i; c = -1; } const tc = j.touches.get(id); if (tc && c >= 0 && !(g !== -2 && tc.gUsed === g) && j.choose(tc, t, 'flick', ang, from?.[i]) && j.cost < c) { c = j.cost; k = i; } });
    if (k < 0) return null; const r = this.J[k].flick(id, t, ang, g, from?.[k]); if (r) for (const j of this.J) { const tc = j.touches.get(id); if (tc) tc.gUsed = g; } return r;
  }
  release(id, t, judge = true) {
    let k = -1, c = Infinity; if (judge && !this.auto) this.J.forEach((j, i) => { j.advance(t); const tc = j.touches.get(id); if (tc && j.choose(tc, t, 'release') && j.cost < c) { c = j.cost; k = i; } });
    this.J.forEach((j, i) => j.release(id, t, judge && i === k));
  }
}
export const makeJudge = (rt, opts) => (rt.segs.length > 1 ? new Judges(rt, opts) : new Judge(rt, opts));
