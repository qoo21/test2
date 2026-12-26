// 背景の見本。小さな別の画面で1枚ずつ描いて、画像として使い回す。
import { FULL_VS } from '../gfx/gl.js';
import { Background } from '../gfx/background.js';
import { BG_LIST, SCENES } from '../gfx/scenes.js';
import { jacketUrl } from '../gfx/jacket.js';
import { click, html, useEffect, useState } from './kit.js';
import { nowSong } from './skins.js';

const W = 256, H = 144, done = new Map(); let job = null;
async function make(ids, colors, step) {
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const gl = cv.getContext('webgl2', { alpha: false, preserveDrawingBuffer: true }); if (!gl) return; const bg = new Background(gl), s = nowSong(), img = s ? jacketUrl(s, 256) : null; if (img) { bg.image(img); await new Promise((r) => setTimeout(r, 160)); }
  for (const id of ids) { await new Promise((r) => requestAnimationFrame(r)); try { const o = { style: id, w: W, h: H, time: 11.3, bar: 23.7, beat: 0.6, energy: 0.7, colors, vp: [W / 2, H * 0.36], img, q: 2, bright: 1 }; bg.render(o); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H); bg.blit(o); done.set(id, cv.toDataURL('image/jpeg', 0.82)); step(); } catch (e) { console.warn(e.message); } }
  gl.getExtension('WEBGL_lose_context')?.loseContext(); void FULL_VS;
}
/** 背景を絵で選ぶ一覧。extra は先頭に足す項目 [id, 名前, 説明]。 */
export function BgPicker({ value, onChange, extra = [], colors = ['#2f9bff', '#ff4f93', '#ffd21f'] }) {
  const [, f] = useState(0); useEffect(() => { let on = true; const ids = BG_LIST.map((b) => b[0]).filter((i) => !done.has(i)); if (ids.length && !job) job = make(ids, colors, () => on && f((n) => n + 1)).finally(() => { job = null; }); else if (job) { const t = setInterval(() => { if (on) f((n) => n + 1); if (!job) clearInterval(t); }, 200); } return () => { on = false; }; }, []);
  return html`<div class="cards" role="radiogroup" aria-label="背景">${[...extra, ...BG_LIST.map(([id, n]) => [id, n, SCENES[id][2]])].map(([id, n, t]) => html`<button type="button" role="radio" key=${id} aria-checked=${value === id ? 'true' : 'false'} class=${value === id ? 'on' : ''} onClick=${click(() => onChange(id))}><i class="th" style=${done.has(id) ? `background-image:url(${done.get(id)})` : ''}></i><span>${n}${t ? html`<small>${t}</small>` : null}</span></button>`)}</div>`;
}
