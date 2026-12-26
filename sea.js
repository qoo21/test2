// 深い海。ホーム → 曲選び → 結果と進むほど、同じ海を少しずつ潜っていく。画面が替わっても1枚のキャンバスを使い続ける。
import { drawLife, drawSea } from '../gfx/jelly.js';
import { clamp } from '../core/util.js';
import { ENV, get } from './store.js';
import { html, useEffect, useRef } from './kit.js';
import { G, safeArea } from './gfx.js';

const DIVE = { home: 0, select: 1, result: 1.7 };
let clock = 40; // 遊んで戻ってきても、くらげは続きから泳ぐ
export function Sea({ at }) {
  const ref = useRef(null), q = useRef({ dive: null, k: 1, gap: 33, key: '', sea: null }).current; q.goal = DIVE[at] ?? 1;
  useEffect(() => {
    G.sea = true; let on = true, last = 0, prev = 0, n = 0, late = 0, cost = 0; if (q.dive === null) q.dive = q.goal; // 遊んだあとに戻ったときは、その深さから
    const f = (now) => {
      if (!on) return; requestAnimationFrame(f); const cv = ref.current; if (!cv || document.hidden) { prev = now; return; } const calm = !get().settings.motion, gapNow = now - prev; prev = now; if (now - last < q.gap - 5) return;
      const dt = clamp((now - last) / 1000, 0, 0.1); last = now; const w = innerWidth, h = innerHeight, low = get().settings.quality === '0', near = Math.abs(q.goal - q.dive) < 0.004;
      q.dive = near || calm ? q.goal : q.dive + (q.goal - q.dive) * (1 - Math.exp(-dt * 3)); if (!calm) clock += dt * (q.goal > 0.5 ? 0.8 : 1);
      // 曲選びから先は、少しぼかして文字を読みやすくする。粗く描いて引き伸ばすので、軽くもなる
      const d = Math.min(ENV.coarse ? 1.5 : 1.6, devicePixelRatio || 1) * q.k * (q.goal > 0.5 ? 0.62 : 1) * (low ? 0.7 : 1), W = Math.max(2, Math.round(w * d)), H = Math.max(2, Math.round(h * d)), key = `${W}x${H}`;
      if (calm && q.still === key + q.goal) return; q.still = calm ? key + q.goal : ''; const t0 = performance.now(), c = cv.getContext('2d');
      if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
      if (q.key !== key) { q.key = key; q.ins = safeArea(); const s = (q.sea ||= document.createElement('canvas')), z = Math.min(1, 900 / W); s.width = Math.ceil(W * z); s.height = Math.ceil(H * z); const x = s.getContext('2d'); x.scale(s.width / w, s.height / h); drawSea(x, w, h); }
      const z = 1 + 0.09 * q.dive, y = -h * 0.045 * q.dive; c.setTransform(d * z, 0, 0, d * z, (W * (1 - z)) / 2, (H * (1 - z)) / 2 + y * d); c.drawImage(q.sea, 0, 0, w, h); drawLife(c, w, h, clock, null, q.dive, q.ins, calm ? null : (q.spr ||= []));
      // 重い端末では、細かさ → 枚数の順に下げる
      cost += performance.now() - t0; late += gapNow > 27 ? 1 : 0; if (++n >= 45) { if (!calm && (cost / n > 11 || late / n > 0.45)) { if (q.k > 0.55) q.k *= 0.74; else q.gap = Math.min(100, q.gap * 1.5); } n = cost = late = 0; }
    };
    requestAnimationFrame(f); return () => { on = false; G.sea = false; };
  }, []);
  return html`<canvas class="sea" ref=${ref} aria-hidden="true"></canvas>`;
}
