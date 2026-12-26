// 重い音声処理を別スレッドで行う。
import { detectBpm, mono, onsetEnv, onsets, peaks, stretch } from './dsp.js';

self.onmessage = (e) => {
  const { id, job, ch, sr, rate } = e.data;
  try {
    if (job === 'analyze') { const m = mono(ch), on = onsetEnv(m, sr), pk = peaks(m, sr); self.postMessage({ id, ok: true, res: { bpm: detectBpm(on), onsets: onsets(on), peaks: pk } }, [pk.buffer]); } else if (job === 'peaks') { const pk = peaks(mono(ch), sr); self.postMessage({ id, ok: true, res: pk }, [pk.buffer]); } else if (job === 'stretch') { const r = stretch(ch, sr, rate); self.postMessage({ id, ok: true, res: r }, r.map((x) => x.buffer)); }
  } catch (err) { self.postMessage({ id, ok: false, err: String(err?.message || err) }); }
};
