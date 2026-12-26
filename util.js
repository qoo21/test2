// 小さな共通関数。DOM に依存しない。

export const TAU = Math.PI * 2;
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const invLerp = (a, b, v) => (b === a ? 0 : (v - a) / (b - a));
export const mod = (a, n) => ((a % n) + n) % n;
export const round = (v, step = 1) => Math.round(v / step) * step;
export const fix = (v, d = 3) => Number(Number(v).toFixed(d));
export const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

let uidSeq = 0;
export function uid(prefix = '') {
  uidSeq = (uidSeq + 1) % 1296;
  return prefix + Date.now().toString(36) + uidSeq.toString(36).padStart(2, '0') + Math.floor(Math.random() * 1679616).toString(36).padStart(4, '0');
}

export const clone = (o) => (o === undefined ? undefined : JSON.parse(JSON.stringify(o)));

/** 既定値 d に o を重ねる(配列は置き換え)。知らないキーも残す。 */
export function merge(d, o) {
  if (o === undefined) return clone(d);
  if (d === null || typeof d !== 'object' || Array.isArray(d)) return clone(o);
  if (o === null || typeof o !== 'object' || Array.isArray(o)) return clone(o);
  const r = {};
  for (const k of Object.keys(d)) r[k] = merge(d[k], o[k]);
  for (const k of Object.keys(o)) if (!(k in d)) r[k] = clone(o[k]);
  return r;
}

export function getPath(o, path) {
  let v = o;
  for (const k of path.split('.')) { if (v == null) return undefined; v = v[k]; }
  return v;
}
/** 元を変えずに path を書き換えた新しいオブジェクトを返す。 */
export function setPath(o, path, val) {
  const ks = Array.isArray(path) ? path : path.split('.');
  if (!ks.length) return val;
  const [k, ...rest] = ks;
  const base = Array.isArray(o) ? o.slice() : { ...(o || {}) };
  base[k] = setPath(base[k], rest, val);
  return base;
}

/** a[i].key <= v を満たす最後の i。無ければ -1。 */
export function lastLE(a, v, key) {
  let lo = 0, hi = a.length - 1, r = -1;
  while (lo <= hi) {
    const m = (lo + hi) >> 1;
    if ((key ? a[m][key] : a[m]) <= v) { r = m; lo = m + 1; } else hi = m - 1;
  }
  return r;
}
/** a[i].key >= v を満たす最初の i。無ければ a.length。 */
export function firstGE(a, v, key) {
  let lo = 0, hi = a.length;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if ((key ? a[m][key] : a[m]) < v) lo = m + 1; else hi = m;
  }
  return lo;
}

export function debounce(fn, ms) {
  let t = 0;
  const f = (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
  f.cancel = () => clearTimeout(t);
  f.flush = (...a) => { clearTimeout(t); fn(...a); };
  return f;
}
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function emitter() {
  const m = new Map();
  return {
    on(k, f) { if (!m.has(k)) m.set(k, new Set()); m.get(k).add(f); return () => m.get(k)?.delete(f); },
    emit(k, ...a) { m.get(k)?.forEach((f) => f(...a)); },
    clear() { m.clear(); },
  };
}

// ---- 乱数・ノイズ(種つき) ----
export function rng(seed) {
  let s = (seed >>> 0) || 1;
  return () => {
    s |= 0; s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function hash1(n) {
  let x = Math.imul((n | 0) ^ 0x9e3779b9, 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
}
export function strHash(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

// ---- 緩急(イージング) ----
const pow = Math.pow, sin = Math.sin, cos = Math.cos, PI = Math.PI;
const bounceOut = (t) => {
  const n = 7.5625, d = 2.75;
  if (t < 1 / d) return n * t * t;
  if (t < 2 / d) return n * (t -= 1.5 / d) * t + 0.75;
  if (t < 2.5 / d) return n * (t -= 2.25 / d) * t + 0.9375;
  return n * (t -= 2.625 / d) * t + 0.984375;
};
const mk = (f) => ({ in: f, out: (t) => 1 - f(1 - t), inout: (t) => (t < 0.5 ? f(t * 2) / 2 : 1 - f(2 - t * 2) / 2), outin: (t) => (t < 0.5 ? (1 - f(1 - t * 2)) / 2 : 0.5 + f(t * 2 - 1) / 2) });
const Q = mk((t) => t * t), S = mk((t) => 1 - cos((t * PI) / 2)), C = mk((t) => t * t * t), U = mk((t) => pow(t, 4));
const X = mk((t) => (t <= 0 ? 0 : pow(2, 10 * t - 10))), CI = mk((t) => 1 - Math.sqrt(1 - t * t));
const B = mk((t) => 2.70158 * t * t * t - 1.70158 * t * t);
const EL = mk((t) => (t <= 0 ? 0 : t >= 1 ? 1 : -pow(2, 10 * t - 10) * sin((t * 10 - 10.75) * (TAU / 3))));
const BO = mk((t) => 1 - bounceOut(1 - t));
export const EASE = {
  linear: (t) => t, hold: (t) => (t >= 1 ? 1 : 0), jump: (t) => (t > 0 ? 1 : 0),
  in: Q.in, out: Q.out, inout: Q.inout, outin: Q.outin,
  sineIn: S.in, sineOut: S.out, sineInout: S.inout,
  cubicIn: C.in, cubicOut: C.out, cubicInout: C.inout,
  quartIn: U.in, quartOut: U.out, quartInout: U.inout,
  expoIn: X.in, expoOut: X.out, expoInout: X.inout,
  circIn: CI.in, circOut: CI.out, circInout: CI.inout,
  backIn: B.in, backOut: B.out, backInout: B.inout,
  elasticIn: EL.in, elasticOut: EL.out, elasticInout: EL.inout,
  bounceIn: BO.in, bounceOut: BO.out, bounceInout: BO.inout,
};
/** ノーツの曲線用(少数)と、ギミック用(全部)。 */
export const PATH_EASES = [
  ['linear', '直線'], ['in', '加速'], ['out', '減速'], ['inout', 'S字'], ['outin', '逆S字'], ['hold', '直角'],
];
export const EASE_LIST = [
  ['linear', '一定'], ['in', '加速'], ['out', '減速'], ['inout', '加速→減速'], ['outin', '減速→加速'], ['jump', '即時'], ['hold', '最後に切替'],
  ['sineIn', 'サイン 加速'], ['sineOut', 'サイン 減速'], ['sineInout', 'サイン 両方'],
  ['cubicIn', '強め 加速'], ['cubicOut', '強め 減速'], ['cubicInout', '強め 両方'],
  ['quartIn', 'もっと強め 加速'], ['quartOut', 'もっと強め 減速'], ['quartInout', 'もっと強め 両方'],
  ['expoIn', '急激 加速'], ['expoOut', '急激 減速'], ['expoInout', '急激 両方'],
  ['circIn', '円 加速'], ['circOut', '円 減速'], ['circInout', '円 両方'],
  ['backIn', '引いてから 加速'], ['backOut', '行きすぎ 減速'], ['backInout', '行きすぎ 両方'],
  ['elasticIn', 'ゴム 加速'], ['elasticOut', 'ゴム 減速'], ['elasticInout', 'ゴム 両方'],
  ['bounceIn', '跳ねる 加速'], ['bounceOut', '跳ねる 減速'], ['bounceInout', '跳ねる 両方'],
];
export const ease = (name, t) => (EASE[name] || EASE.linear)(clamp(t, 0, 1));

// ---- 色 ----
export function hexRgb(h) {
  if (typeof h !== 'string') return [1, 1, 1];
  let s = h.replace('#', '');
  if (s.length === 3) s = s[0] + s[0] + s[1] + s[1] + s[2] + s[2];
  const n = parseInt(s.slice(0, 6), 16);
  if (!Number.isFinite(n)) return [1, 1, 1];
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}
export const rgbHex = (r, g, b) => '#' + [r, g, b].map((v) => Math.round(clamp(v, 0, 1) * 255).toString(16).padStart(2, '0')).join('');
export const mixHex = (a, b, t) => { const p = hexRgb(a), q = hexRgb(b); return rgbHex(lerp(p[0], q[0], t), lerp(p[1], q[1], t), lerp(p[2], q[2], t)); };
export const luma = (h) => { const [r, g, b] = hexRgb(h).map((v) => (v <= 0.03928 ? v / 12.92 : pow((v + 0.055) / 1.055, 2.4))); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
/** 背景色に対して読みやすい文字色。 */
export const inkOn = (h) => (luma(h) > 0.2 ? '#000000' : '#ffffff');

// ---- 表示 ----
export function mmss(sec, ms = false) {
  const neg = sec < 0; sec = Math.abs(sec || 0);
  const m = Math.floor(sec / 60), s = sec - m * 60;
  return (neg ? '-' : '') + m + ':' + (ms ? s.toFixed(3).padStart(6, '0') : String(Math.floor(s)).padStart(2, '0'));
}
export const comma = (n) => Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
export const signed = (n, d = 0) => (n > 0 ? '+' : n < 0 ? '−' : '±') + Math.abs(n).toFixed(d);
export const safeName = (s) => String(s || 'untitled').replace(/[^\p{L}\p{N} ._-]+/gu, ' ').trim().slice(0, 60) || 'untitled';

export const isTouchDevice = () => typeof navigator !== 'undefined' && (navigator.maxTouchPoints > 0) && matchMedia('(pointer: coarse)').matches;
export const isIOS = () => typeof navigator !== 'undefined' && (/iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));
