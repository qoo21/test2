// 途中で仕様が変わる譜面で、いま見えている舞台と、入れ替わるときの動きを決める。
import { clamp, hash1 } from '../core/util.js';

const sm = (x) => { const t = clamp(x, 0, 1); return t * t * (3 - 2 * t); }, out3 = (x) => 1 - (1 - x) ** 3, in3 = (x) => x ** 3;
/** 時刻 t に主役になっている区間の番号。 */
export function mainSeg(rt, t) { let k = 0; const S = rt.segs; for (let i = 1; i < S.length; i++) if (t >= S[i].t0) k = i; else break; return k; }
/** 見えている区間。[{k, pi:入ってくる進み, po:出ていく進み}] */
export function visible(rt, t) {
  const S = rt.segs, o = [];
  for (let k = 0; k < S.length; k++) {
    const s = S[k], pi = !k ? 1 : s.tin < s.t0 ? clamp((t - s.tin) / (s.t0 - s.tin), 0, 1) : t >= s.t0 ? 1 : 0, po = k + 1 === S.length ? 0 : s.o1 > s.o0 ? clamp((t - s.o0) / (s.o1 - s.o0), 0, 1) : t >= s.o1 ? 1 : 0;
    if (pi > 0 && po < 1) o.push({ k, pi, po });
  }
  if (!o.length) o.push({ k: mainSeg(rt, t), pi: 1, po: 0 }); return o;
}
/** 1つの見せ方を、位置・大きさ・濃さに直す。p は進み、inn は入ってくる側か。 */
function act(q, fx, p, inn, W, H, ratio) {
  if (p <= 0 && !inn) return; if (p >= 1 && inn) return;
  if (fx === 'slide') { q.x += (inn ? 1 - out3(p) : -in3(p)) * W * 1.06; q.a *= inn ? sm(p * 2) : 1 - sm(p * 2 - 1); } else if (fx === 'zoom') { q.z *= inn ? 0.5 + 0.5 * out3(p) : 1 + 1.1 * in3(p); q.a *= inn ? sm(p * 1.5) : 1 - sm(p * 1.3); } else if (fx === 'flip') { const c = Math.cos(p * Math.PI) * (inn ? -1 : 1); q.sx *= Math.max(0.002, c); if (c <= 0) q.a = 0; } else if (fx === 'drop') { const e = inn ? 1 - out3(clamp(p * 1.25 - 0.25, 0, 1)) : in3(clamp(p * 1.25, 0, 1)); q.y += (inn ? -1 : 1) * e * H * 1.05; q.r += (inn ? -1 : 1) * e * 5; } else if (fx === 'spin') { q.r += inn ? -(1 - out3(p)) * 110 : in3(p) * 110; q.z *= inn ? 0.35 + 0.65 * out3(p) : 1 - 0.65 * in3(p); q.a *= inn ? sm(p * 1.4) : 1 - sm(p * 1.4 - 0.2); } else if (fx === 'glitch') { const f = Math.floor(p * 26), on = hash1(f * 7 + 3) < p; q.a *= on === inn ? 1 : 0; q.x += (hash1(f * 13 + 5) - 0.5) * W * 0.16 * Math.sin(p * Math.PI); q.sy *= 1 + (hash1(f * 5 + 1) - 0.5) * 0.1 * Math.sin(p * Math.PI); } else if (fx === 'cut') q.a *= inn ? 0 : 1; else { const e = sm(p); q.a *= inn ? sm(p * 1.25) : 1 - sm(p * 1.25 - 0.25); q.w *= inn ? ratio + (1 - ratio) * e : 1 + (ratio - 1) * e; }
}
/**
 * 描く区間の一覧を作り、それぞれの舞台に動きを付ける。
 * @param Q 区間ごとの {rt, stage, ...} @returns 見えている Q(濃さ a つき)
 */
export function pose(rt, Q, t) {
  if (rt.segs.length < 2) { Q[0].a = 1; Q[0].stage.tr = null; return [Q[0]]; }
  const V = visible(rt, t), out = [];
  for (const { k, pi, po } of V) {
    const g = Q[k], st = g.stage, S = rt.segs, q = { x: 0, y: 0, z: 1, sx: 1, sy: 1, r: 0, a: 1, w: 1 }, W = st.R.w, H = st.R.h;
    if (k && pi < 1) act(q, S[k].fx, pi, true, W, H, Q[k - 1].stage.cross / st.cross); if (po > 0) act(q, S[k + 1].fx, po, false, W, H, Q[k + 1].stage.cross / st.cross);
    g.a = clamp(q.a, 0, 1); st.mw = q.w;
    if (q.x || q.y || q.z !== 1 || q.sx !== 1 || q.sy !== 1 || q.r) { const a = (q.r * Math.PI) / 180, c = Math.cos(a) * q.z, s = Math.sin(a) * q.z, cx = st.ax, cy = st.R.y + H * 0.5, A = c * q.sx, B = -s * q.sy, C = s * q.sx, D = c * q.sy; st.tr = [A, B, cx + q.x - A * cx - B * cy, C, D, cy + q.y - C * cx - D * cy, 0, 0, 1]; } else st.tr = null;
    out.push(g);
  }
  return out;
}
/** 仕様が変わる瞬間の白い光(0〜1)。 */
export function flashAt(rt, t) { let v = 0; for (let k = 1; k < rt.segs.length; k++) { const s = rt.segs[k], d = t - s.t0; if (d >= -0.06 && d < 0.5) v = Math.max(v, s.flash * (d < 0 ? 1 + d / 0.06 : Math.exp(-d * 9))); } return v; }
