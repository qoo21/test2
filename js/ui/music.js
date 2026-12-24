// 曲データの読み込みと、選曲中の試聴。
import { audio, perf } from '../audio/engine.js';
import { headFinder } from '../audio/gapless.js';
import { BufferMusic, SilentMusic, YouTubeMusic } from '../audio/sources.js';
import { db } from '../core/storage.js';
import { Timing } from '../core/timing.js';
import { ENV, ask, get, setting } from './store.js';
import { G } from './gfx.js';
import { html } from './kit.js';
import { POLICY_AT, Privacy, Terms } from './policy.js';

const bufs = new Map(); // key → {buffer, head}
const MARK = 0.10027, HEAD = 0.25;
/** 内蔵曲。先頭に入れた短いクリックの位置から、復号時の遅れを測って打ち消す。 */
async function builtin(id) {
  const r = await fetch(new URL(`../../audio/${id}.mp3`, import.meta.url)); if (!r.ok) throw new Error('曲を読み込めませんでした。通信状況を確認してください。');
  const b = await audio.decode(await r.arrayBuffer()), x = b.getChannelData(0), n = Math.floor(b.sampleRate * 0.2); let p = 0, v = 0; for (let i = 0; i < n; i++) { const a = Math.abs(x[i]); if (a > v) { v = a; p = i; } }
  return { buffer: b, head: HEAD + (v > 0.2 ? p / b.sampleRate - MARK : 0) };
}
export async function loadBuffer(a) {
  const key = a.type === 'builtin' ? 'b:' + a.builtin : 'f:' + a.fileId; if (bufs.has(key)) return bufs.get(key);
  audio.init(); let o;
  if (a.type === 'builtin') o = await builtin(a.builtin); else { const f = await db.get('audio', a.fileId); if (!f) throw new Error('nofile'); const ab = await (f.blob || f).arrayBuffer(), h = headFinder(ab), buffer = await audio.decode(ab); o = { buffer, head: h(buffer.duration) }; }
  bufs.set(key, o); while (bufs.size > 4) bufs.delete(bufs.keys().next().value); return o;
}
export const forgetBuffer = (id) => bufs.delete('f:' + id);

/** YouTube を初めて使う前の確認(API の規約で必要)。 */
export async function consentYT() {
  if (get().settings.consentYT >= POLICY_AT) return true;
  const ok = await ask({ title: 'YouTubeの曲を再生します', ok: '同意して続ける', cancel: 'やめる', body: () => html`<div><p>このゲームは YouTube API サービス(公式の埋め込みプレイヤー)を使って曲を流します。続けると、<a href="https://www.youtube.com/t/terms" target="_blank" rel="noopener">YouTube 利用規約</a>に同意したことになります。</p><p>プレイヤーを表示すると、視聴に必要な情報が Google に送られます。扱いは <a href="https://policies.google.com/privacy" target="_blank" rel="noopener">Google プライバシーポリシー</a>のとおりです。このゲーム自身は、あなたの情報をどこにも送りません。記録と設定は、この端末の中だけに保存します。</p><p>曲は、権利者が公開している公式の動画を使ってください。</p><details class="gp pol"><summary>このゲームの利用規約とプライバシーポリシー</summary><${Terms} /><${Privacy} /></details><p>「同意して続ける」を押すと、上の規約とプライバシーポリシーに同意したことになります。</p></div>` });
  if (ok) setting({ consentYT: Date.now() }); return !!ok;
}

export async function makeSource(a, { host } = {}) {
  audio.session(a.type === 'youtube' ? 'auto' : 'playback');
  if (a.type === 'youtube') { const s = new YouTubeMusic(a.videoId, host, { volume: get().settings.volYt }); return s; }
  if (a.type === 'none') return new SilentMusic(a.dur || 120);
  const { buffer, head } = await loadBuffer(a); return new BufferMusic(buffer, { gain: a.gain ?? 1, head });
}

// ---- 試聴 ----
let cur = null, seq = 0;
export function stopPreview() { seq++; if (cur) { cur.src.dispose(); cur = null; } G.beat = G.beatN = null; }
export async function preview(song) {
  if (cur?.id === song.id) return; stopPreview(); const me = seq, a = song.audio; if (a.type !== 'builtin' && a.type !== 'file') return;
  await new Promise((r) => setTimeout(r, 260)); if (me !== seq || !audio.ready) return;
  let o; try { o = await loadBuffer(a); } catch { return; } if (me !== seq || document.hidden) return;
  const src = new BufferMusic(o.buffer, { gain: (a.gain ?? 1) * 0.8, head: o.head }), T = new Timing(song.charts[0]?.timing), off = song.charts[0]?.offset || 0, p = Math.min(a.preview || 0, Math.max(0, src.duration - 5));
  cur = { id: song.id, src }; const go = () => { src.play(p, 0.03); const g = src.g.gain, c = audio.ctx.currentTime, v = src.gain; g.setValueAtTime(0, c); g.linearRampToValueAtTime(v, c + 0.5); };
  go(); const tm = setInterval(() => { if (cur?.src !== src) return clearInterval(tm); if (document.hidden) return stopPreview(); if (src.time(perf()) > p + 18 || src.state === 'ended') go(); }, 300);
  G.beatN = () => (cur?.src === src ? Math.max(0, T.tick(src.time(perf()) - off) / 1920) : 0);
  G.beat = () => { if (cur?.src !== src || src.state !== 'playing') return 0; const b = T.tick(src.time(perf()) - off) / 1920; return Math.exp(-(b - Math.floor(b)) * 4); };
}
document.addEventListener('visibilitychange', () => { if (document.hidden) stopPreview(); });
export { ENV };
