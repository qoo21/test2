// 2つの時計のズレを推定して、なめらかな時刻を作る。
// 音の時計(AudioContext や YouTube の再生位置)は値が飛び飛びなので、そのまま使うとノーツがガタつく。
// 手元の時計 x に対する差 (y - x*rate) を集め、代表値へ少しずつ寄せる。
import { clamp } from '../core/util.js';

export class SyncClock {
  /**
   * @param o.window 集めておく個数
   * @param o.q      代表値の取り方。0.5 で中央値。報告が遅れて届くだけの相手(YouTube)では大きめにして、遅れの少ない報告を信じる
   * @param o.snap   これ以上ずれたら一気に合わせる(秒)
   * @param o.slew   1秒あたりに寄せる最大量(秒)
   * @param o.jump   今の推定からこれ以上離れた報告が jumpN 回続いたら、再生位置が飛んだとみなして取り直す
   */
  constructor({ window = 31, q = 0.5, snap = 0.08, slew = 0.02, jump = 0.25, jumpN = 5 } = {}) { this.N = window; this.q = q; this.snapAt = snap; this.slew = slew; this.jump = jump; this.jumpN = jumpN; this.reset(); }
  reset(rate = 1) { this.buf = []; this.i = 0; this.off = null; this.rate = rate; this.lastX = null; this.lastY = null; this.far = []; this.m = 0; this.jumps = 0; this.err = 0; }
  mid(a) { const s = a.slice().sort((p, r) => p - r); return s[Math.floor((s.length - 1) * this.q + 0.5)]; }
  /** x: 手元の時計(秒) y: 相手の時計(秒) fresh: 新しい報告か(false なら寄せる処理だけ行う) */
  push(x, y, fresh = true) {
    if (y === this.lastY) return; // 値が更新されていない読み取りは情報が無い
    this.lastY = y;
    const o = y - x * this.rate, dt = this.lastX === null ? 0 : Math.min(0.1, x - this.lastX); this.lastX = x;
    if (fresh || this.off === null) {
      if (this.off !== null && this.buf.length >= 3 && Math.abs(o - this.off) > this.jump) { this.far.push(o); if (this.far.length < this.jumpN) return; this.buf = this.far; this.i = 0; this.far = []; this.m = this.off = this.mid(this.buf); this.jumps++; return; }
      this.far = []; if (this.buf.length < this.N) this.buf.push(o); else { this.buf[this.i] = o; this.i = (this.i + 1) % this.N; } this.m = this.mid(this.buf);
    }
    const e = this.m - (this.off ?? this.m); this.err = e;
    if (this.off === null || this.buf.length < 6 && Math.abs(e) > 0.004) this.off = this.m; else if (Math.abs(e) > this.snapAt) { this.off = this.m; this.jumps++; } else this.off += clamp(e, -this.slew * dt, this.slew * dt);
  }
  get ready() { return this.off !== null; }
  at(x) { return this.off === null ? 0 : x * this.rate + this.off; }
  inv(y) { return this.off === null ? 0 : (y - this.off) / this.rate; }
}
