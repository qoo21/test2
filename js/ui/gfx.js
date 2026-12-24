// 1枚の WebGL キャンバスを、メニュー背景・プレイ・プレビューで使い回す。
import { clamp } from '../core/util.js';
import { audio, perf } from '../audio/engine.js';
import { Renderer } from '../gfx/renderer.js';
import { ENV, get } from './store.js';

export const G = { r: null, err: null, client: null, el: null, last: 0, beat: null, scale: 1, q: 1 };
let size = [0, 0, 0], slow = 0, fast = 0, n = 0;

export function initGfx(cv) {
  G.cv = cv;
  try { G.r = new Renderer(cv, { lowLatency: get().settings.lowLatency }); } catch (e) { G.err = e.message; return; }
  G.q = pickQuality(); requestAnimationFrame(loop);
}
export function pickQuality() { const q = get().settings.quality; G.scale = 1; slow = fast = 0; return q === 'auto' ? (ENV.coarse ? 1 : 2) : Number(q); }
/** client.frame() を毎フレーム呼ぶ。el を渡すとその枠の中だけに描く。 */
export function setClient(client, el = null) { G.client = client; G.el = el; G.q = pickQuality(); G.cv.classList.toggle('pv', !!el); size = [0, 0, 0]; G.css = ''; if (!el) G.cv.style.cssText = ''; }
export function clearClient(client) { if (G.client === client) setClient(null); }

function fit() {
  let w = innerWidth, h = innerHeight;
  if (G.el) { const r = G.el.getBoundingClientRect(); w = Math.max(2, r.width); h = Math.max(2, r.height); const css = `left:${r.left}px;top:${r.top}px;width:${w}px;height:${h}px`; if (G.css !== css) { G.cv.style.cssText = css; G.css = css; } } else G.css = '';
  const cap = Math.min(get().settings.maxDpr || 2, G.q >= 2 ? 2 : 2.5), d = clamp((window.devicePixelRatio || 1), 1, cap) * G.scale;
  if (size[0] !== w || size[1] !== h || Math.abs(size[2] - d) > 0.001) { size = [w, h, d]; G.r.resize(w, h, d); G.client?.resize?.(w, h); G.onSize?.(w, h); }
}
/** 重い端末では、解像度→にじみ効果の順に自動で軽くする。 */
function adapt(ms) {
  if (get().settings.quality !== 'auto' || !G.client || document.hidden) return; n++;
  if (ms > 21.5) slow++; else fast++;
  if (n >= 90) { if (slow > 34) { if (G.q >= 2) G.q = 1; else if (G.scale > 0.62) G.scale = Math.max(0.6, G.scale - 0.2); else if (G.q > 0) G.q = 0; } n = slow = fast = 0; }
}
function loop() {
  requestAnimationFrame(loop); const x = perf(), dt = clamp(x - G.last, 0, 0.1), ms = (x - G.last) * 1000; G.last = x;
  if (document.hidden || !G.r) return;
  fit(); G.r.quality = G.q;
  if (G.client) { adapt(ms); try { G.client.frame(dt); } catch (e) { console.error(e); G.client = null; G.cv.classList.remove('pv'); G.cv.style.cssText = ''; G.onCrash?.(e); } return; }
  if (G.cover) return; // 画面全体が不透明なパネルのときは描かない
  G.skip = !G.skip; if (ENV.coarse && G.skip) { G.acc = dt; return; }
  audio.tick(); const [w, h] = [innerWidth, innerHeight], b = G.beat ? G.beat() : 0, S = menuShapes(get().route.name, w, h, x, b);
  G.r.menu({ dt: dt + (ENV.coarse ? G.acc || 0 : 0), shapes: S.s, tone: S.tone, colors: ['#ff2e93', '#00b4f0', '#ffe500'], paper: [1, 1, 1], gs: S.gs || 7 });
}
/** ホームの3つの図形の位置。ボタンの位置もこれに合わせる。 */
export function homeShapes(w, h) {
  if (h > w * 1.05) { const r = Math.min(w * 0.37, h * 0.17); return [[w * 0.36, Math.max(h * 0.27, 78 + r), r], [w * 0.63, h * 0.5, r * 0.97], [w * 0.37, h * 0.735, r * 1.06]]; }
  if (h > w * 0.72 && w < 1000) { const r = Math.min(w, h) * 0.22; const c = w / 2; return [[c - r * 0.88, Math.max(h * 0.345, 80 + r), r], [c + r * 0.79, h * 0.365, r * 0.97], [c - r * 0.08, h * 0.7, r * 1.06]]; } // 正方形に近い窓
  const r = Math.min(h * 0.345, w * 0.19), y = h * 0.57; return [[w / 2 - r * 1.62, y, r], [w / 2, y + r * 0.02, r * 0.97], [w / 2 + r * 1.64, y + r * 0.03, r * 1.06]];
}
function menuShapes(name, w, h, t, b) {
  const m = Math.max(w, h), k = 1 + b * 0.03, wob = get().settings.motion ? 1 : 0, s = (a, q) => Math.sin(t * a + q) * wob;
  if (name === 'home') { const H = homeShapes(w, h); return { s: [[...H[0].slice(0, 2), H[0][2] * k, s(0.2, 0) * 0.04], [...H[1].slice(0, 2), H[1][2] * k, s(0.23, 1) * 0.022], [...H[2].slice(0, 2), H[2][2] * k, s(0.21, 2) * 0.022]], tone: [0.5, 0.5, 0.42], gs: ENV.coarse ? 6 : 7 }; }
  if (name === 'result') return h > w ? { s: [[w * 0.5, h * 0.2, h * 0.42 * k, 0], [w * 0.98, h * 0.02, w * 0.16 * k, 0.5 + s(0.1, 0) * 0.1], [w * 0.99, h * 0.4, w * 0.12 * k, 0.2]], tone: [0.45, 0.4, 0.4] } : { s: [[w * 0.2, h * 0.5, m * 0.42 * k, 0], [w * 0.42, h * 0.05, m * 0.075 * k, 0.5 + s(0.1, 0) * 0.1], [w * 0.41, h * 0.97, m * 0.08 * k, 0.2]], tone: [0.45, 0.4, 0.4] };
  // 選曲: 画面をマゼンタが覆う
  return { s: [[w * 0.5, h * 0.5, m * 0.74, 0], [w * 0.04 + s(0.13, 0) * 14, h * 0.96, m * 0.13 * k, 0.4 + s(0.1, 1) * 0.1], [w * 0.98, h * 0.05 + s(0.11, 2) * 12, m * 0.17 * k, 0.35]], tone: [0.5, 0.35, 0.3] };
}
/** 端末の安全領域(ノッチ・ホームバー)を px で得る。 */
export function safeArea() { const d = document.createElement('div'); d.style.cssText = 'position:fixed;visibility:hidden;padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px)'; document.body.append(d); const c = getComputedStyle(d), r = { t: parseFloat(c.paddingTop) || 0, r: parseFloat(c.paddingRight) || 0, b: parseFloat(c.paddingBottom) || 0, l: parseFloat(c.paddingLeft) || 0 }; d.remove(); return r; }
