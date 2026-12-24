// 効果音をその場で合成する。音声ファイルを使わないので読み込み待ちも権利の心配も無い。
import { rng, TAU } from '../core/util.js';

const make = (sr, dur, f, seed = 7) => {
  const n = Math.ceil(sr * dur), o = new Float32Array(n), r = rng(seed), st = { lp: 0, hp: 0, a: 0, b: 0, ph: 0, ph2: 0 };
  let peak = 1e-6;
  for (let i = 0; i < n; i++) { const t = i / sr, v = f(t, () => r() * 2 - 1, st, 1 / sr) * Math.min(1, i / 12) * Math.min(1, (n - i) / 200); o[i] = v; if (Math.abs(v) > peak) peak = Math.abs(v); }
  for (let i = 0; i < n; i++) o[i] = (o[i] / peak) * 0.9;
  return o;
};
const e = Math.exp, sin = Math.sin;
const osc = (st, k, f, dt) => { st[k] += f * dt; return sin(st[k] * TAU); };
const hp = (st, x, a = 0.7) => { st.lp += (x - st.lp) * a; return x - st.lp; };
const bp = (st, x, f, q, dt) => { const w = 2 * sin(Math.PI * Math.min(0.24, f * dt)); st.a += w * st.b; const h = x - st.a - q * st.b; st.b += w * h; return st.b; };

/** id → [名前, 生成関数] */
export const SE = {
  tap: ['タップ', (sr) => make(sr, 0.09, (t, n, s, d) => hp(s, n(), 0.35) * e(-t * 190) * 0.9 + osc(s, 'ph', 1150 + 1500 * e(-t * 160), d) * e(-t * 75) * 0.8)],
  tap2: ['タップ(やわらかめ)', (sr) => make(sr, 0.1, (t, n, s, d) => osc(s, 'ph', 620 + 700 * e(-t * 120), d) * e(-t * 55) + hp(s, n(), 0.4) * e(-t * 260) * 0.35)],
  ex: ['強タップ', (sr) => make(sr, 0.34, (t, n, s, d) => hp(s, n(), 0.3) * e(-t * 130) * 0.7 + osc(s, 'ph', 900 + 1500 * e(-t * 140), d) * e(-t * 60) * 0.7 + (sin(t * TAU * 2637) + 0.6 * sin(t * TAU * 3951) + 0.35 * sin(t * TAU * 5274)) * e(-t * 16) * 0.34)],
  slide: ['スライド開始', (sr) => make(sr, 0.13, (t, n, s, d) => hp(s, n(), 0.35) * e(-t * 200) * 0.6 + osc(s, 'ph', 880 + 900 * e(-t * 90), d) * e(-t * 42) * 0.8 + sin(t * TAU * 1760) * e(-t * 50) * 0.25)],
  slideEnd: ['スライド終わり', (sr) => make(sr, 0.12, (t, n, s, d) => osc(s, 'ph', 1320 + 700 * (1 - e(-t * 40)), d) * e(-t * 42) * 0.8 + hp(s, n(), 0.3) * e(-t * 220) * 0.3)],
  release: ['離す', (sr) => make(sr, 0.09, (t, n, s, d) => osc(s, 'ph', 760 - 260 * (1 - e(-t * 60)), d) * e(-t * 60) * 0.7 + hp(s, n(), 0.35) * e(-t * 240) * 0.35)],
  flick: ['フリック', (sr) => make(sr, 0.2, (t, n, s, d) => bp(s, n(), 1800 + 5200 * Math.min(1, t * 9), 0.35, d) * Math.min(1, t * 60) * e(-t * 26) * 1.5 + osc(s, 'ph', 1500 + 1700 * Math.min(1, t * 10), d) * e(-t * 45) * 0.45)],
  trace: ['なぞり', (sr) => make(sr, 0.06, (t, n, s, d) => osc(s, 'ph', 2500, d) * e(-t * 120) * 0.7 + hp(s, n(), 0.3) * e(-t * 380) * 0.4)],
  tick: ['小さな刻み', (sr) => make(sr, 0.035, (t, n, s, d) => osc(s, 'ph', 3100, d) * e(-t * 220) * 0.7)],
  key: ['鍵盤', (sr) => make(sr, 0.07, (t, n, s, d) => osc(s, 'ph', 340 + 900 * e(-t * 260), d) * e(-t * 85) + hp(s, n(), 0.5) * e(-t * 420) * 0.6)],
  kick: ['バスドラム', (sr) => make(sr, 0.26, (t, n, s, d) => osc(s, 'ph', 46 + 150 * e(-t * 42), d) * e(-t * 13) + hp(s, n(), 0.3) * e(-t * 300) * 0.3)],
  snare: ['スネア', (sr) => make(sr, 0.2, (t, n, s, d) => hp(s, n(), 0.25) * e(-t * 24) * 0.8 + osc(s, 'ph', 185 + 90 * e(-t * 60), d) * e(-t * 30) * 0.7)],
  clap: ['手拍子', (sr) => make(sr, 0.2, (t, n, s, d) => bp(s, n(), 1500, 0.5, d) * (e(-((t % 0.011) * 260)) * (t < 0.033 ? 1 : 0) + (t >= 0.03 ? e(-(t - 0.03) * 26) : 0)))],
  hat: ['ハイハット', (sr) => make(sr, 0.07, (t, n, s) => hp(s, hp({ lp: s.a }, n(), 0.2), 0.15) * e(-t * 85))],
  wood: ['木', (sr) => make(sr, 0.08, (t, n, s, d) => osc(s, 'ph', 980, d) * e(-t * 70) + osc(s, 'ph2', 1740, d) * e(-t * 110) * 0.5)],
  bell: ['ベル', (sr) => make(sr, 0.5, (t) => (sin(t * TAU * 2093) + 0.55 * sin(t * TAU * 3136) + 0.3 * sin(t * TAU * 5587)) * e(-t * 9))],
  don: ['太鼓(面)', (sr) => make(sr, 0.24, (t, n, s, d) => osc(s, 'ph', 110 + 70 * e(-t * 50), d) * e(-t * 17) + osc(s, 'ph2', 236, d) * e(-t * 38) * 0.4 + hp(s, n(), 0.5) * e(-t * 250) * 0.3)],
  ka: ['太鼓(縁)', (sr) => make(sr, 0.08, (t, n, s, d) => osc(s, 'ph', 1650, d) * e(-t * 85) * 0.8 + hp(s, n(), 0.3) * e(-t * 160) * 0.6)],
  laser: ['レーザー', (sr) => make(sr, 0.16, (t, n, s, d) => Math.sign(osc(s, 'ph', 400 + 3200 * e(-t * 30), d)) * e(-t * 24) * 0.7)],
  coin: ['電子音', (sr) => make(sr, 0.16, (t, n, s, d) => Math.sign(osc(s, 'ph', t < 0.045 ? 988 : 1319, d)) * e(-t * 16) * 0.6)],
  metroHi: ['メトロノーム(強)', (sr) => make(sr, 0.06, (t, n, s, d) => osc(s, 'ph', 1760, d) * e(-t * 70))],
  metroLo: ['メトロノーム(弱)', (sr) => make(sr, 0.05, (t, n, s, d) => osc(s, 'ph', 1175, d) * e(-t * 85) * 0.8)],
  miss: ['ミス', (sr) => make(sr, 0.12, (t, n, s, d) => osc(s, 'ph', 130, d) * e(-t * 30) + hp(s, n(), 0.7) * e(-t * 90) * 0.3)],
  ui: ['UI', (sr) => make(sr, 0.05, (t, n, s, d) => osc(s, 'ph', 1400, d) * e(-t * 100) * 0.8)],
  uiOk: ['UI決定', (sr) => make(sr, 0.18, (t, n, s, d) => (osc(s, 'ph', t < 0.05 ? 1047 : 1568, d) * 0.7 + hp(s, n(), 0.3) * e(-t * 300) * 0.3) * e(-t * 20))],
};
export const SE_LIST = [['none', 'なし'], ...Object.entries(SE).filter(([k]) => !k.startsWith('ui') && !k.startsWith('metro')).map(([k, v]) => [k, v[0]])];
