// 曲の再生口。種類が違っても同じ使い方ができる。
//   play(秒) / pause() / seek(秒) / setRate(倍率) / poll() / time(手元の時計) / dispose()
//   state: 'idle' 'loading' 'ready' 'waiting' 'playing' 'paused' 'ended' 'error'
import { emitter } from '../core/util.js';
import { audio, perf } from './engine.js';
import { SyncClock } from './clock.js';

class Base {
  constructor() { this.ev = emitter(); this.state = 'idle'; this.rate = 1; this.pos = 0; this.duration = 0; this.latencyKind = 'webaudio'; }
  on(k, f) { return this.ev.on(k, f); }
  setState(s, info) { if (this.state === s) return; this.state = s; this.ev.emit('state', s, info); }
  poll() {}
  dispose() { this.ev.clear(); }
}

/** デコード済みの音声(手持ちファイル・内蔵曲)。いちばん正確に同期できる。 */
export class BufferMusic extends Base {
  constructor(buffer, { gain = 1, head = 0 } = {}) { super(); this.kind = 'buffer'; this.buffer = buffer; this.head = head; this.duration = buffer.duration - head; this.gain = gain; this.state = 'ready'; this.alt = null; }
  /** 音程を保った伸縮済みの音を使う(rate と組で渡す)。null で解除。 */
  setStretched(buffer, rate) { this.alt = buffer ? { buffer, rate } : null; }
  play(from = this.pos, delay = 0.05) {
    this.kill(); const c = audio.ctx, s = c.createBufferSource(), g = c.createGain(), alt = this.alt && this.alt.rate === this.rate ? this.alt : null;
    s.buffer = alt ? alt.buffer : this.buffer; s.playbackRate.value = alt ? 1 : this.rate; g.gain.value = this.gain; s.connect(g); g.connect(audio.gMusic);
    // from が負なら、その分だけ遅れて鳴り始める(曲の前の助走)
    const at = c.currentTime + Math.max(0.02, delay), lead = from < 0 ? -from / this.rate : 0, off = Math.max(0, from) + this.head;
    if (from < this.duration) s.start(at + lead, alt ? off / this.rate : off);
    this.src = s; this.g = g; this.t0 = at; this.from = from; this.setState('playing');
    s.onended = () => { if (this.src === s && this.state === 'playing') { this.pos = this.duration; this.setState('ended'); } };
  }
  kill() { if (this.src) { const s = this.src, g = this.g; this.src = null; s.onended = null; try { const t = audio.ctx.currentTime; g.gain.setTargetAtTime(0, t, 0.006); s.stop(t + 0.03); } catch { /* 済み */ } } }
  pause() { if (this.state === 'playing') this.pos = this.raw(perf()); this.kill(); this.setState('paused'); }
  seek(t) { if (this.state === 'playing') this.play(t); else this.pos = t; }
  setRate(r) { if (r === this.rate) return; const p = this.state === 'playing' ? this.raw(perf()) : this.pos; this.rate = r; if (this.state === 'playing') this.play(p); }
  raw(x) { return this.state === 'playing' && this.src ? (audio.ctxAt(x) - this.t0) * this.rate + this.from : this.pos; }
  /** 手元の時計 x のときに耳へ届いている曲の位置。 */
  time(x) { return this.state === 'playing' ? this.raw(x) - audio.latency * this.rate : this.pos; }
  /** 曲の位置 → 音の時計(効果音の予約用) */
  ctxOf(t) { return this.t0 + (t - this.from) / this.rate; }
  dispose() { this.kill(); super.dispose(); }
}

/** 曲なし。手元の時計だけで進む。 */
export class SilentMusic extends Base {
  constructor(dur = 120) { super(); this.kind = 'silent'; this.duration = dur; this.state = 'ready'; }
  play(from = this.pos, delay = 0.05) { this.t0 = perf() + delay; this.from = from; this.setState('playing'); }
  pause() { if (this.state === 'playing') this.pos = this.time(perf()); this.setState('paused'); }
  seek(t) { if (this.state === 'playing') this.play(t); else this.pos = t; }
  setRate(r) { const p = this.state === 'playing' ? this.time(perf()) : this.pos; this.rate = r; if (this.state === 'playing') this.play(p); }
  time(x) { return this.state === 'playing' ? (x - this.t0) * this.rate + this.from : this.pos; }
  ctxOf(t) { return audio.ctxAt(this.t0 + (t - this.from) / this.rate); }
  poll() { if (this.state === 'playing' && this.time(perf()) >= this.duration) { this.pos = this.duration; this.setState('ended'); } }
}

// ---- YouTube(公式 IFrame Player API) ----
let apiP = null;
function loadYT() {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (apiP) return apiP;
  apiP = new Promise((ok, ng) => {
    const old = window.onYouTubeIframeAPIReady, tm = setTimeout(() => { apiP = null; ng(new Error('blocked')); }, 12000);
    window.onYouTubeIframeAPIReady = () => { old?.(); clearTimeout(tm); ok(window.YT); };
    const s = document.createElement('script'); s.src = 'https://www.youtube.com/iframe_api'; s.async = true; s.onerror = () => { clearTimeout(tm); apiP = null; s.remove(); ng(new Error('blocked')); }; document.head.append(s);
  });
  return apiP;
}
export const YT_ERR = {
  blocked: 'YouTubeに接続できませんでした。通信状況、または広告ブロッカーなどの設定を確認してください。このページの公開場所が外部サイトの埋め込みを禁止している場合も、この表示になります。',
  file: 'YouTubeの曲は、HTMLファイルを直接開いた状態(file://)では再生できません。httpsで公開したページから開いてください。',
  2: '動画のURLが正しくありません。', 5: 'このブラウザではこの動画を再生できません。', 100: '動画が見つかりません。削除されたか、非公開になっています。', 101: 'この動画は、投稿者がほかのサイトでの再生を許可していません。別の動画を選んでください。', 150: 'この動画は、投稿者がほかのサイトでの再生を許可していません。別の動画を選んでください。',
  153: 'YouTubeがこのページの身元を確認できませんでした(エラー153)。httpsで公開したページから開いてください。', timeout: 'YouTubeの応答がありません。通信状況を確認して、もう一度試してください。',
};

export class YouTubeMusic extends Base {
  /** @param host プレイヤーを置く要素。200x200px以上で、上に何も重ねないこと。 */
  constructor(videoId, host, { volume = 100 } = {}) {
    super(); this.kind = 'youtube'; this.latencyKind = 'youtube'; this.videoId = videoId; this.host = host; this.volume = volume; this.clock = new SyncClock({ window: 32, q: 0.8, snap: 0.09, slew: 0.008, jump: 0.045, jumpN: 3 }); this.blockedPlay = false; this.mark(); this.want = false;
  }
  async prepare(startAt = 0) {
    if (location.protocol === 'file:') { this.setState('error', YT_ERR.file); throw new Error('file'); }
    this.setState('loading');
    let YT; try { YT = await loadYT(); } catch { this.setState('error', YT_ERR.blocked); throw new Error('blocked'); }
    if (this.dead) return;
    const f = document.createElement('iframe'), q = new URLSearchParams({ enablejsapi: '1', origin: location.origin, playsinline: '1', rel: '0', fs: '0', disablekb: '1', controls: '1' });
    if (startAt > 1) q.set('start', String(Math.floor(startAt)));
    f.src = `https://www.youtube.com/embed/${encodeURIComponent(this.videoId)}?${q}`; f.allow = 'autoplay; encrypted-media; picture-in-picture'; f.referrerPolicy = 'strict-origin-when-cross-origin'; f.title = 'YouTube プレイヤー'; f.style.cssText = 'width:100%;height:100%;border:0;display:block';
    this.host.replaceChildren(f); this.frame = f; this.startAt = startAt; this.pos = startAt;
    await new Promise((ok, ng) => {
      const tm = setTimeout(() => { this.setState('error', YT_ERR.timeout); ng(new Error('timeout')); }, 20000);
      this.p = new YT.Player(f, { events: {
        onReady: () => { clearTimeout(tm); if (this.dead) return; try { this.p.setVolume(this.volume); this.duration = this.p.getDuration() || 0; } catch { /* 後で取れる */ } this.setState('ready'); ok(); },
        onStateChange: (e) => this.onYt(e.data), onError: (e) => { clearTimeout(tm); this.setState('error', YT_ERR[e.data] || `YouTubeの再生エラー(${e.data})`); ng(new Error('yt' + e.data)); },
        onAutoplayBlocked: () => { this.blockedPlay = true; this.ev.emit('needtap'); },
      } });
    });
  }
  onYt(s) {
    if (s === 1) { this.blockedPlay = false; this.clock.reset(this.rate); this.mark(); if (!this.duration) this.duration = this.p.getDuration() || 0; if (this.state !== 'playing') this.setState('waiting'); } else if (s === 2) { this.pos = this.p.getCurrentTime(); if (this.state !== 'paused') { const user = this.want; this.want = false; this.setState('paused', { byPlayer: user }); } } else if (s === 0) { this.pos = this.duration; this.want = false; this.setState('ended'); } else if (s === 3) { if (this.state === 'playing') this.setState('waiting'); }
  }
  mark() { this.last = { y: -1, x: perf(), moved: 0, raw: null, rx: perf(), n: 0 }; }
  /**
   * 再生位置が本当に動き出したのを確かめてから playing にする(広告やバッファ待ちの間は waiting)。
   * getCurrentTime() は、報告が来ない間も最大1秒ぶん先を見積もって返すので、広告の間も進んで見えることがある。
   * 見積もり前の値(playerInfo)が動いたか、見える値が1秒より多く進んだときだけ、曲が鳴っているとみなす。
   */
  poll() {
    if (!this.p?.getCurrentTime || (this.state !== 'playing' && this.state !== 'waiting')) return;
    const x = perf(), y = this.p.getCurrentTime() || 0, L = this.last, raw = this.p.playerInfo?.currentTime, seen = Number.isFinite(raw), news = seen && raw !== L.raw;
    if (news) { if (L.raw !== null && raw > L.raw && raw - L.raw < 3) L.n++; else L.n = 0; L.raw = raw; L.rx = x; }
    if (y !== L.y) {
      // 報告が届くまでの間は y が一定の速さで進むだけ。新しい報告のときだけ、時計合わせの材料にする(1.5ms は時計の刻みの誤差ぶん)
      const dy = y - L.y, dx = x - L.x, o = y - x * this.rate, fresh = seen ? news : L.o === undefined || Math.abs(o - L.o) > 0.0015; if (fresh) L.o = o;
      if (L.y >= 0 && dy > -0.3 && dy < dx * this.rate * 3 + 0.6) { this.clock.push(x, y, fresh); L.moved += dy; } else { this.clock.reset(this.rate); L.moved = 0; }
      L.y = y; L.x = x;
      if (this.state === 'waiting' && this.clock.ready && (seen ? L.n > 0 && L.moved > 0.12 : L.moved > 1.08 * this.rate)) this.setState('playing');
    }
    if (this.state === 'playing' && (x - L.x > 0.7 || (seen && x - L.rx > 1.6))) { this.setState('waiting'); this.clock.reset(this.rate); L.moved = 0; L.n = 0; }
    this.pos = y;
  }
  play(from) { this.want = true; if (from != null && Math.abs(from - (this.p.getCurrentTime() || 0)) > 0.25) this.p.seekTo(Math.max(0, from), true); this.clock.reset(this.rate); this.mark(); this.setState('waiting'); this.p.playVideo(); clearTimeout(this.tapT); this.tapT = setTimeout(() => { if (this.state === 'waiting' && this.want) { const s = this.p.getPlayerState?.(); if (s !== 1 && s !== 3) this.ev.emit('needtap'); } }, 1800); }
  pause() { this.want = false; clearTimeout(this.tapT); this.pos = this.state === 'playing' ? this.clock.at(perf()) : this.pos; this.setState('paused'); try { this.p?.pauseVideo(); } catch { /* 未準備 */ } }
  seek(t) { this.pos = t; this.clock.reset(this.rate); this.mark(); try { this.p?.seekTo(Math.max(0, t), true); } catch { /* 未準備 */ } if (this.state === 'playing') this.setState('waiting'); }
  setRate(r) { this.rate = r; try { this.p?.setPlaybackRate(r); } catch { /* 未準備 */ } this.clock.reset(r); }
  setVolume(v) { this.volume = v; try { this.p?.setVolume(v); } catch { /* 未準備 */ } }
  rates() { try { return this.p.getAvailablePlaybackRates() || [1]; } catch { return [1]; } }
  time(x) { return this.state === 'playing' && this.clock.ready ? this.clock.at(x) : this.pos; }
  ctxOf(t) { return audio.ctxAt(this.clock.inv(t)) - audio.latency; }
  dispose() { this.dead = true; clearTimeout(this.tapT); try { this.p?.destroy(); } catch { /* 済み */ } this.host.replaceChildren(); super.dispose(); }
}
