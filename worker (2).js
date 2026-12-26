// 画像の読み取りを、画面を止めずに行うワーカー。読んだあとは、選んだ候補を反映し直す役も受け持つ。
import { convert } from './scan.js';
let Z = null;
onmessage = ({ data }) => {
  try {
    if (data.job === 'read') { let last = 0, text = ''; Z = convert(data.im, { beats: data.beats, step: (t, p) => { const n = performance.now(); if (t !== text || n - last > 120) { last = n; text = t; postMessage({ id: data.id, step: t, p }); } } }); postMessage({ id: data.id, res: { frame: Z.frame, ...Z.run({}) } }); }
    else if (data.job === 'pick') { const { map, notes } = Z.run(data.pick); postMessage({ id: data.id, res: { map, notes } }); }
  } catch (e) { postMessage({ id: data.id, err: String(e?.message || e) }); }
};
