// 画像の読み取りの依頼口。画像を開き、ワーカーに渡す。
const MAX = 6e7;
async function open(blob) {
  try { return await createImageBitmap(blob); } catch { /* 古い環境 */ }
  const u = URL.createObjectURL(blob); try { const i = new Image(); await new Promise((ok, ng) => { i.onload = ok; i.onerror = () => ng(new Error('画像を開けませんでした。')); i.src = u; }); return i; } finally { setTimeout(() => URL.revokeObjectURL(u), 1000); }
}
/** 画像を、読み取りに使う RGB の並びにする。大きな画像でも、少しずつ取り出すので止まりにくい。 */
export async function decode(blob) {
  const pic = await open(blob), w = pic.width, h = pic.height; if (w * h > MAX) throw new Error('画像が大きすぎます(縦×横で6000万画素まで)。'); if (w < 200 || h < 200) throw new Error('画像が小さすぎます。');
  const cw = Math.min(w, 1024), cv = document.createElement('canvas'); cv.width = cw; cv.height = h; const g = cv.getContext('2d', { willReadFrequently: true, alpha: false }), px = new Uint8Array(w * h * 3);
  for (let x = 0; x < w; x += cw) { const n = Math.min(cw, w - x); g.fillStyle = '#000'; g.fillRect(0, 0, cw, h); g.drawImage(pic, -x, 0); const d = g.getImageData(0, 0, n, h).data; for (let y = 0; y < h; y++) for (let i = 0, a = y * n * 4, b = (y * w + x) * 3; i < n; i++, a += 4, b += 3) { px[b] = d[a]; px[b + 1] = d[a + 1]; px[b + 2] = d[a + 2]; } await new Promise((r) => setTimeout(r)); }
  cv.width = cv.height = 1; return { pic, im: { w, h, n: 3, px } };
}
/** 1枚の画像を受け持つ読み取り役。使い終わったら close()。 */
export function scanner({ step }) {
  let w = null, seq = 0, local = null; const wait = new Map(); try { w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }); w.onmessage = ({ data }) => { const p = wait.get(data.id); if (!p) return; if (data.step) { step(data.step, data.p); return; } wait.delete(data.id); data.err ? p.ng(new Error(data.err)) : p.ok(data.res); }; w.onerror = (e) => { e.preventDefault?.(); const q = [...wait.values()]; wait.clear(); w?.terminate(); w = null; q.forEach((p) => p.retry()); }; } catch { w = null; }
  const here = async (m) => { const { convert } = await import('./scan.js'); await new Promise((r) => setTimeout(r, 40)); if (m.job === 'read') { local = convert(m.im, { beats: m.beats, step }); return { frame: local.frame, ...local.run({}) }; } return local.run(m.pick); };
  const run = (m, keep) => new Promise((ok, ng) => { const id = ++seq; if (!w) { here(m).then(ok, ng); return; } wait.set(id, { ok, ng, retry: () => here(keep ? keep() : m).then(ok, ng) }); w.postMessage({ id, ...m }); });
  return { read: (im, beats = 4) => run({ job: 'read', im, beats }), pick: (pick) => run({ job: 'pick', pick }), close: () => { w?.terminate(); w = null; wait.clear(); local = null; } };
}
