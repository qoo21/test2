// 1枚の WebGL キャンバスを、メニュー背景・プレイ・プレビューで使い回す。
import { clamp, hexRgb } from '../core/util.js';
import { audio, perf } from '../audio/engine.js';
import { Renderer } from '../gfx/renderer.js';
import { jacketUrl } from '../gfx/jacket.js';
import { nowSong, skin } from './skins.js';
import { ENV, get } from './store.js';

export const G = { scene: null, r: null, err: null, client: null, el: null, last: 0, beat: null, beatN: null, scale: 1, q: 1 };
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
  if (G.sea) { audio.tick(); return; } // 別のキャンバス(sea.js)が背景を描いているとき
  if (G.cover) return; // 画面全体が不透明なパネルのときは描かない
  G.skip = !G.skip; if (ENV.coarse && G.skip) { G.acc = dt; return; }
  audio.tick(); const k = skin(), n = G.beatN ? G.beatN() : x * 1.1, mo = get().settings.motion, song = nowSong(), home = get().route.name === 'home';
  const o = { dt: (dt + (ENV.coarse ? G.acc || 0 : 0)) * (mo ? 1 : 0.15), style: k.bg, colors: k.cols, vp: [innerWidth * k.vp[0], innerHeight * (home && innerHeight > innerWidth ? k.vp[1] * 1.55 : k.vp[1])], img: song ? jacketUrl(song, 256) : null, bar: mo ? n : 0, beat: mo ? (G.beat ? G.beat() : 0) : 0, energy: 0.5, bright: k.bright * (home ? 1 : 0.8), vig: 0.45, plain: hexRgb(k.theme) }; G.r.menu(G.scene ? G.scene(o) : o); // G.scene: ホームのデザインが、背景を自分で決めるとき
}
/** 端末の安全領域(ノッチ・ホームバー)を px で得る。 */
export function safeArea() { const d = document.createElement('div'); d.style.cssText = 'position:fixed;visibility:hidden;padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px)'; document.body.append(d); const c = getComputedStyle(d), r = { t: parseFloat(c.paddingTop) || 0, r: parseFloat(c.paddingRight) || 0, b: parseFloat(c.paddingBottom) || 0, l: parseFloat(c.paddingLeft) || 0 }; d.remove(); return r; }
