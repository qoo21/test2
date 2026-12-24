// AudioContext の管理と効果音。ページに1つだけ作る。
import { SyncClock } from './clock.js';
import { SE } from './se.js';

const perf = () => performance.now() / 1000;

class AudioEngine {
  constructor() { this.ctx = null; this.buf = new Map(); this.custom = new Map(); this.vol = { master: 1, music: 0.8, se: 0.7 }; this.clock = new SyncClock({ window: 25, snap: 0.05, slew: 0.01 }); this.live = new Set(); this.listeners = new Set(); }
  get ready() { return !!this.ctx && this.ctx.state === 'running'; }
  init(hint = 'interactive') {
    if (this.ctx) return this.ctx;
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
    this.session('playback');
    this.ctx = new AC({ latencyHint: hint });
    const c = this.ctx; this.gMaster = c.createGain(); this.gMusic = c.createGain(); this.gSe = c.createGain();
    this.gMusic.connect(this.gMaster); this.gSe.connect(this.gMaster); this.gMaster.connect(c.destination);
    this.setVolume(this.vol);
    for (const [k, v] of Object.entries(SE)) this.buf.set(k, this.fromData(v[1](c.sampleRate)));
    c.onstatechange = () => { this.clock.reset(); this.listeners.forEach((f) => f(c.state)); };
    return c;
  }
  /** iPhone・iPad: 'playback' は消音スイッチが入っていても鳴る。YouTube と同時のときは 'auto' にして、片方が止められるのを防ぐ。 */
  session(type) { try { if (navigator.audioSession && navigator.audioSession.type !== type) navigator.audioSession.type = type; } catch { /* 未対応 */ } }
  /** ユーザー操作の中で呼ぶ(ブラウザの自動再生制限を解除)。 */
  async unlock() {
    const c = this.init(); if (!c) return false;
    if (c.state !== 'running') { const s = c.createBufferSource(); s.buffer = c.createBuffer(1, 1, c.sampleRate); s.connect(c.destination); s.start(); try { await Promise.race([c.resume(), new Promise((r) => setTimeout(r, 800))]); } catch { /* 次の操作で再挑戦 */ } }
    return c.state === 'running';
  }
  onState(f) { this.listeners.add(f); return () => this.listeners.delete(f); }
  setVolume(v) { this.vol = { ...this.vol, ...v }; if (!this.ctx) return; const t = this.ctx.currentTime; this.gMaster.gain.setTargetAtTime(this.vol.master, t, 0.01); this.gMusic.gain.setTargetAtTime(this.vol.music, t, 0.01); this.gSe.gain.setTargetAtTime(this.vol.se, t, 0.01); }
  fromData(...ch) { const c = this.ctx, b = c.createBuffer(ch.length, ch[0].length, c.sampleRate); ch.forEach((d, i) => b.copyToChannel(d, i)); return b; }
  /** 毎フレーム。音の時計と手元の時計のズレを測る。 */
  tick() { if (this.ready) this.clock.push(perf(), this.ctx.currentTime); }
  /** 手元の時計(秒)での時刻 x に対応する音の時計。 */
  ctxAt(x) { return this.clock.ready ? this.clock.at(x) : this.ctx ? this.ctx.currentTime + (x - perf()) : 0; }
  /** 音が実際に耳に届くまでの遅れ(ブラウザの申告値)。 */
  get latency() { const c = this.ctx; if (!c) return 0; const o = c.outputLatency; if (Number.isFinite(o) && o > 0 && o < 0.6) return o; const b = c.baseLatency; return Number.isFinite(b) && b < 0.3 ? b : 0; }
  /** 今鳴っている曲の波形を a に入れる。音が出ていなければ false。 */
  wave(a) { if (!this.ready) return false; if (!this.an) { this.an = this.ctx.createAnalyser(); this.an.fftSize = 2048; this.gMusic.connect(this.an); } try { this.an.getFloatTimeDomainData(a); } catch { return false; } return true; }
  has(id) { return this.buf.has(id) || this.custom.has(id); }
  /** 効果音。when は音の時計での時刻(0 なら今すぐ)。 */
  play(id, when = 0, gain = 1, rate = 1) {
    if (!id || id === 'none' || !this.ready) return null;
    const b = this.custom.get(id) || this.buf.get(id); if (!b) return null;
    const c = this.ctx, s = c.createBufferSource(); s.buffer = b; if (rate !== 1) s.playbackRate.value = rate;
    if (gain !== 1) { const g = c.createGain(); g.gain.value = gain; s.connect(g); g.connect(this.gSe); } else s.connect(this.gSe);
    s.start(when > c.currentTime ? when : 0); this.live.add(s); s.onended = () => this.live.delete(s);
    return s;
  }
  stopScheduled() { for (const s of this.live) { try { s.stop(); } catch { /* 済み */ } } this.live.clear(); }
  /** 仕様に入っている独自の音を読み込む。 */
  async loadCustom(sounds = []) {
    if (!this.init()) return;
    const want = new Set(sounds.map((s) => s.id)); for (const k of this.custom.keys()) if (!want.has(k)) this.custom.delete(k);
    await Promise.all(sounds.map(async (s) => { if (this.custom.get(s.id)?.src === s.data) return; try { const raw = Uint8Array.from(atob(s.data.split(',')[1]), (q) => q.charCodeAt(0)).buffer, b = await this.decode(raw); b.src = s.data; this.custom.set(s.id, b); } catch { /* 読めない音は無音 */ } }));
  }
  decode(ab) { const c = this.init(); return new Promise((ok, ng) => { const p = c.decodeAudioData(ab, ok, ng); if (p?.then) p.then(ok, ng); }); }
}
export const audio = new AudioEngine();
export { perf };
