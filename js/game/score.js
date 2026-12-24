// スコア・コンボ・ライフ。判定イベントを受け取って集計する。
import { clamp } from '../core/util.js';

export class Score {
  constructor(rt) {
    this.rt = rt; this.spec = rt.spec; const T = this.spec.judge.tiers;
    this.miss = T.length - 1;
    this.reset();
  }
  reset() {
    const n = this.spec.judge.tiers.length;
    this.raw = 0; this.bonus = 0; this.combo = 0; this.maxCombo = 0; this.counts = new Array(n).fill(0); this.main = new Array(n).fill(0);
    this.fast = 0; this.slow = 0; this.hits = []; // [譜面秒, ズレms, tier]
    this.life = this.spec.life.init; this.lifeLog = [[0, this.life]]; this.dead = false; this.seen = 0; this.seenW = 0; this.mines = 0; this.deadAt = null;
    this.comboSum = 0;
    this.comboMax = (this.rt.combo * (this.rt.combo + 1)) / 2 || 1;
  }
  /** @returns {boolean} ライフが尽きた瞬間だけ true */
  apply(ev) {
    const { it } = ev, own = this.rt.segs?.[ev.seg || 0]?.spec || this.spec, L = own.judge.tiers, T = L[ev.tier], miss = ev.tier === L.length - 1, d = it.d || it.n.d, tier = this.map(own, ev.tier);
    if (it.kind === 'mine') {
      if (!miss) return false;
      this.mines++; this.combo = 0;
    } else {
      this.raw += it.weight * T.score; this.seenW += it.weight; this.seen++;
      this.counts[tier]++;
      if (it.kind === 'head' || it.kind === 'tail' || it.kind === 'mash') this.main[tier]++;
      if (it.combo) {
        if (T.combo) { this.combo++; if (this.combo > this.maxCombo) this.maxCombo = this.combo; this.comboSum += this.combo; } else this.combo = 0;
      }
      if (!miss && !it.bin && it.trig !== 'touch' && it.kind !== 'mash') {
        this.hits.push([ev.t, ev.dt * 1000, tier]);
        if (tier > 0) { if (ev.dt < 0) this.fast++; else this.slow++; }
      }
    }
    if (this.spec.life.on) {
      const k = it.kind === 'tick' || it.kind === 'relay' ? 0.3 : 1;
      this.life = clamp(this.life + T.life * d.life * k, 0, this.spec.life.max);
      this.lifeLog.push([ev.t, this.life]);
      if (this.life <= 0 && !this.dead) { this.dead = true; this.deadAt = ev.t; return true; }
    }
    return false;
  }
  /** ほかの仕様の判定を、この仕様の段階に当てはめる(最高→最高、ミス→ミス、間は順番の割合で)。 */
  map(own, tier) { const n = this.miss, m = own.judge.tiers.length - 1; return own === this.spec || m === n ? tier : tier === 0 ? 0 : tier === m ? n : Math.max(1, Math.min(n - 1, Math.round((tier / m) * n))); }
  ghostBreak() { this.combo = 0; }
  get rate() { return this.raw / this.rt.weight; }
  get score() {
    const k = this.spec.score.comboRate;
    return Math.round(this.spec.score.max * (this.rate * (1 - k) + (this.comboSum / this.comboMax) * k));
  }
  /** ここまでの達成率(まだ来ていないノーツは満点扱いにしない、実績だけの率)。 */
  get current() { return this.seenW ? this.raw / this.seenW : 1; }
  rank(r = this.score / this.spec.score.max) { for (const k of this.spec.score.ranks) if (r >= k.at - 1e-9) return k.name; return this.spec.score.ranks[this.spec.score.ranks.length - 1]?.name || '-'; }
  get fullCombo() { return this.seen > 0 && !this.counts.some((c, i) => c && !this.spec.judge.tiers[i].combo) && !this.mines; }
  get allTop() { return this.seen > 0 && this.counts.slice(1).every((c) => !c) && !this.mines; }
  /** dead: stop=尽きたら即終了 / go=最後まで遊べるが失敗扱い / recover=最後の残量だけで決める */
  get cleared() { return !this.spec.life.on || (this.life >= this.spec.life.clear && (this.spec.life.dead === 'recover' || !this.dead)); }
  result() {
    const h = this.hits, n = h.length;
    let mean = 0, sd = 0;
    if (n) { mean = h.reduce((a, x) => a + x[1], 0) / n; sd = Math.sqrt(h.reduce((a, x) => a + (x[1] - mean) ** 2, 0) / n); }
    return {
      score: this.score, max: this.spec.score.max, rate: this.rate, rank: this.rank(), counts: this.counts.slice(), maxCombo: this.maxCombo, totalCombo: this.rt.combo, fast: this.fast, slow: this.slow,
      mean, sd, hits: h.map((x) => [Math.round(x[0] * 100) / 100, Math.round(x[1] * 10) / 10, x[2]]), life: this.life, lifeLog: thin(this.lifeLog, 240), cleared: this.cleared, fullCombo: this.fullCombo, allTop: this.allTop, mines: this.mines, at: Date.now(),
    };
  }
}
function thin(a, n) { if (a.length <= n) return a.map((x) => x.slice()); const o = []; for (let i = 0; i < n; i++) o.push(a[Math.floor((i * (a.length - 1)) / (n - 1))]); return o; }
