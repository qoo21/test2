// 長いノーツの帯の色。始まりから終わりへ向けて、色と濃さを少しずつ変えられる。
// 点(始点・中継点・終点)は、それぞれ g: { c: '#色', a: 濃さ(0〜1) } を持てる。持たない所は、種類の設定か、前後の点のあいだの色になる。
import { clamp, hexRgb } from './util.js';

const HEX = /^#[0-9a-f]{6}$/i;
/** 保存された値を整える。何も無ければ null。 */
export function normG(g) { if (!g || typeof g !== 'object') return null; const o = {}; if (typeof g.c === 'string' && HEX.test(g.c)) o.c = g.c.toLowerCase(); if (typeof g.a === 'number' && Number.isFinite(g.a)) o.a = clamp(Math.round(g.a * 1000) / 1000, 0, 1); return o.c || o.a !== undefined ? o : null; }
const num = (v) => typeof v === 'number' && Number.isFinite(v);
/** このノーツの帯に、種類の1色とは違う所があるか。 */
export const hasGrad = (n, body) => !!(n.p?.length && (n.g || n.p.some((q) => q.g) || body?.color2 || num(body?.alpha2)));
/** 色と濃さの並び。{ c: [[t, '#色' | ''(種類の色)]], a: [[t, 濃さ]] } t は譜面の時刻(tick)。最初と最後の外側は、いちばん近い値のまま。 */
export function stopsOf(n, body) {
  const E = n.p[n.p.length - 1], c = [[n.t, n.g?.c || '']], a = [[n.t, n.g?.a ?? body?.alpha ?? 0.42]];
  for (const q of n.p) { const end = q === E, cc = q.g?.c || (end ? body?.color2 : ''), aa = q.g?.a ?? (end && num(body?.alpha2) ? body.alpha2 : undefined); if (cc) c.push([q.t, cc]); if (aa !== undefined) a.push([q.t, aa]); }
  return { c, a };
}
// OKLab で混ぜる。明るさがそろうので、離れた色どうしでも途中が暗く濁りにくい。
const lin = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4), gam = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
function toLab([r, g, b]) { r = lin(r); g = lin(g); b = lin(b); const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b); return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s]; }
function fromLab(L, A, B, o) { const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3, m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3, s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3; o[0] = clamp(gam(Math.max(0, 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s)), 0, 1); o[1] = clamp(gam(Math.max(0, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s)), 0, 1); o[2] = clamp(gam(Math.max(0, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s)), 0, 1); }
/** 時刻 t の色を out に入れる関数を作る。out: [赤, 緑, 青, 濃さ](0〜1)。base: 種類の色。conv: 色の文字 → [r,g,b] */
export function gradient(st, base, conv = hexRgb) {
  const C = st.c.map(([t, h]) => ({ t, c: h ? conv(h) : base })), A = st.a, one = C.length < 2; if (!one) for (const q of C) q.l = toLab(q.c);
  const f = (t, o) => {
    if (one || t <= C[0].t) { const c = C[0].c; o[0] = c[0]; o[1] = c[1]; o[2] = c[2]; } else { let i = 1; while (i < C.length && C[i].t < t) i++; if (i === C.length) { const c = C[i - 1].c; o[0] = c[0]; o[1] = c[1]; o[2] = c[2]; } else { const a = C[i - 1], b = C[i], p = (t - a.t) / Math.max(1e-9, b.t - a.t); fromLab(a.l[0] + (b.l[0] - a.l[0]) * p, a.l[1] + (b.l[1] - a.l[1]) * p, a.l[2] + (b.l[2] - a.l[2]) * p, o); } }
    if (A.length < 2 || t <= A[0][0]) o[3] = A[0][1]; else { let i = 1; while (i < A.length && A[i][0] < t) i++; if (i === A.length) o[3] = A[i - 1][1]; else { const a = A[i - 1], b = A[i], p = (t - a[0]) / Math.max(1e-9, b[0] - a[0]); o[3] = a[1] + (b[1] - a[1]) * p; } }
    return o;
  }; f.colors = !one; return f;
}
const hx = (v) => Math.round(clamp(v, 0, 1) * 255).toString(16).padStart(2, '0');
export const rgbHex = (o) => '#' + hx(o[0]) + hx(o[1]) + hx(o[2]);
/** 見本に使う CSS のグラデーション。いちばん濃い所が top になるようにして、薄い帯でも色がわかるようにする。 */
export function cssGrad(n, body, base, top = 0.85, dir = '90deg') { const st = stopsOf(n, body), m = Math.max(...st.a.map((q) => q[1])), k = m > 0.01 && m < top ? top / m : 1, f = gradient(st, hexRgb(base)), e = n.p[n.p.length - 1].t, o = [0, 0, 0, 0], N = 14; return `linear-gradient(${dir},${Array.from({ length: N + 1 }, (_, i) => { f(n.t + ((e - n.t) * i) / N, o); return rgbHex(o) + hx(o[3] * k); }).join(',')})`; }
