// ワーカーへの依頼口。ワーカーが使えない環境では同じ処理をその場で行う。
import { audio } from './engine.js';

let w = null, seq = 0; const wait = new Map();
function worker() {
  if (w !== null) return w;
  try { w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }); w.onmessage = (e) => { const p = wait.get(e.data.id); wait.delete(e.data.id); if (p) e.data.ok ? p.ok(e.data.res) : p.ng(new Error(e.data.err)); }; w.onerror = () => { const q = [...wait.values()]; wait.clear(); w = false; q.forEach((p) => p.retry()); }; } catch { w = false; }
  return w;
}
async function run(job, buf, extra = {}) {
  const ch = []; for (let i = 0; i < Math.min(2, buf.numberOfChannels); i++) ch.push(buf.getChannelData(i).slice());
  const msg = { job, ch, sr: buf.sampleRate, ...extra }, W = worker();
  const local = async () => { const d = await import('./dsp.js'); await new Promise((r) => setTimeout(r, 30)); const m = d.mono(ch); if (job === 'peaks') return d.peaks(m, msg.sr); if (job === 'stretch') return d.stretch(ch, msg.sr, msg.rate); const on = d.onsetEnv(m, msg.sr); return { bpm: d.detectBpm(on), onsets: d.onsets(on), peaks: d.peaks(m, msg.sr) }; };
  if (!W) return local();
  return new Promise((ok, ng) => { const id = ++seq; wait.set(id, { ok, ng, retry: () => local().then(ok, ng) }); W.postMessage({ id, ...msg }); });
}
export const analyze = (buf) => run('analyze', buf);
export const wavePeaks = (buf) => run('peaks', buf);
export async function stretched(buf, rate) { const r = await run('stretch', buf, { rate }), o = audio.ctx.createBuffer(r.length, r[0].length, buf.sampleRate); r.forEach((d, i) => o.copyToChannel(d, i)); return o; }
