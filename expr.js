// 安全な数式。仕様に書かれた文字列を、eval を使わずに関数へ変換する。
// 例: "sin(b*tau)*0.3*(1-p)"  "if(d<0.4, 0, 1)"  "x>5 ? 1 : 0.5"
import { EASE, TAU, clamp, hash1, mod } from './util.js';

const noise = (x) => { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return (hash1(i) * (1 - u) + hash1(i + 1) * u) * 2 - 1; };

export const FUNCS = {
  sin: [1, Math.sin], cos: [1, Math.cos], tan: [1, Math.tan], asin: [1, Math.asin], acos: [1, Math.acos], atan: [1, Math.atan], atan2: [2, Math.atan2],
  abs: [1, Math.abs], sign: [1, Math.sign], floor: [1, Math.floor], ceil: [1, Math.ceil], round: [1, Math.round], fract: [1, (x) => x - Math.floor(x)],
  sqrt: [1, (x) => Math.sqrt(Math.max(0, x))], pow: [2, Math.pow], exp: [1, Math.exp], log: [1, (x) => Math.log(Math.max(1e-9, x))],
  min: [-1, Math.min], max: [-1, Math.max], clamp: [3, clamp], mod: [2, mod],
  mix: [3, (a, b, t) => a + (b - a) * t], step: [2, (e, x) => (x >= e ? 1 : 0)],
  smooth: [3, (a, b, x) => { const t = clamp((x - a) / (b - a || 1e-9), 0, 1); return t * t * (3 - 2 * t); }],
  rand: [1, (x) => hash1(Math.floor(x * 1000))], noise: [1, noise],
  tri: [1, (x) => 1 - 4 * Math.abs(mod(x + 0.25, 1) - 0.5)], saw: [1, (x) => mod(x, 1) * 2 - 1], square: [1, (x) => (mod(x, 1) < 0.5 ? 1 : -1)],
  easein: [1, (t) => EASE.in(clamp(t, 0, 1))], easeout: [1, (t) => EASE.out(clamp(t, 0, 1))], easeinout: [1, (t) => EASE.inout(clamp(t, 0, 1))],
  back: [1, (t) => EASE.backOut(clamp(t, 0, 1))], elastic: [1, (t) => EASE.elasticOut(clamp(t, 0, 1))], bounce: [1, (t) => EASE.bounceOut(clamp(t, 0, 1))],
  if: [3, (c, a, b) => (c ? a : b)],
};
const CONSTS = { pi: Math.PI, tau: TAU, e: Math.E };

function lex(src) {
  const out = []; let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) { i++; continue; }
    const n = /^(\d+\.?\d*|\.\d+)(e[+-]?\d+)?/i.exec(src.slice(i));
    if (n) { out.push({ k: 'n', v: parseFloat(n[0]), i }); i += n[0].length; continue; }
    const w = /^[A-Za-z_][A-Za-z0-9_]*/.exec(src.slice(i));
    if (w) { out.push({ k: 'w', v: w[0].toLowerCase(), i }); i += w[0].length; continue; }
    const two = src.slice(i, i + 2);
    if (['<=', '>=', '==', '!=', '&&', '||'].includes(two)) { out.push({ k: 'o', v: two, i }); i += 2; continue; }
    if ('+-*/%^()<>?:,!'.includes(c)) { out.push({ k: 'o', v: c, i }); i++; continue; }
    throw new ExprError(`使えない文字「${c}」があります`, i);
  }
  out.push({ k: 'end', v: '', i: src.length });
  return out;
}

export class ExprError extends Error { constructor(m, at) { super(m); this.at = at; } }

const BIN = { '||': 1, '&&': 2, '==': 3, '!=': 3, '<': 4, '>': 4, '<=': 4, '>=': 4, '+': 5, '-': 5, '*': 6, '/': 6, '%': 6, '^': 8 };
const OPS = {
  '+': (a, b) => (v) => a(v) + b(v), '-': (a, b) => (v) => a(v) - b(v), '*': (a, b) => (v) => a(v) * b(v),
  '/': (a, b) => (v) => { const d = b(v); return d === 0 ? 0 : a(v) / d; }, '%': (a, b) => (v) => mod(a(v), b(v) || 1),
  '^': (a, b) => (v) => Math.pow(a(v), b(v)),
  '<': (a, b) => (v) => (a(v) < b(v) ? 1 : 0), '>': (a, b) => (v) => (a(v) > b(v) ? 1 : 0), '<=': (a, b) => (v) => (a(v) <= b(v) ? 1 : 0), '>=': (a, b) => (v) => (a(v) >= b(v) ? 1 : 0),
  '==': (a, b) => (v) => (a(v) === b(v) ? 1 : 0), '!=': (a, b) => (v) => (a(v) !== b(v) ? 1 : 0),
  '&&': (a, b) => (v) => (a(v) && b(v) ? 1 : 0), '||': (a, b) => (v) => (a(v) || b(v) ? 1 : 0),
};

function build(src, vars) {
  const tk = lex(src); let p = 0; const used = new Set(); let depth = 0;
  const peek = () => tk[p];
  const eat = (v) => { if (tk[p].v === v && tk[p].k === 'o') { p++; return true; } return false; };
  const need = (v) => { if (!eat(v)) throw new ExprError(`「${v}」が必要です`, tk[p].i); };
  const K = (n) => Object.assign(() => n, { c: n });
  const fold = (f, ...a) => (a.every((x) => x.c !== undefined) ? K(f(null)) : f);
  function expr(min = 0) {
    if (++depth > 200) throw new ExprError('式が複雑すぎます', tk[p].i);
    let l = unary();
    for (;;) {
      const t = peek();
      if (t.k !== 'o') break;
      if (t.v === '?' && min <= 0) {
        p++; const a = expr(0); need(':'); const b = expr(0); const c = l;
        l = fold((v) => (c(v) ? a(v) : b(v)), c, a, b); continue;
      }
      const pr = BIN[t.v];
      if (!pr || pr < min) break;
      p++;
      const r = expr(t.v === '^' ? pr : pr + 1);
      l = fold(OPS[t.v](l, r), l, r);
    }
    depth--;
    return l;
  }
  function unary() {
    if (eat('-')) { const a = expr(7); return fold((v) => -a(v), a); }
    if (eat('+')) return expr(7);
    if (eat('!')) { const a = expr(7); return fold((v) => (a(v) ? 0 : 1), a); }
    return prim();
  }
  function prim() {
    const t = tk[p++];
    if (t.k === 'n') return K(t.v);
    if (t.k === 'o' && t.v === '(') { const a = expr(0); need(')'); return a; }
    if (t.k === 'w') {
      if (eat('(')) {
        const fn = Object.hasOwn(FUNCS, t.v) ? FUNCS[t.v] : null;
        if (!fn) throw new ExprError(`関数「${t.v}」はありません`, t.i);
        const a = [];
        if (!eat(')')) { do a.push(expr(0)); while (eat(',')); need(')'); }
        if (fn[0] >= 0 && a.length !== fn[0]) throw new ExprError(`「${t.v}」は引数が${fn[0]}個必要です`, t.i);
        if (fn[0] < 0 && !a.length) throw new ExprError(`「${t.v}」は引数が必要です`, t.i);
        const f = fn[1], [x, y, z] = a;
        const g = a.length === 1 ? (v) => f(x(v)) : a.length === 2 ? (v) => f(x(v), y(v)) : a.length === 3 ? (v) => f(x(v), y(v), z(v)) : (v) => f(...a.map((q) => q(v)));
        return fold(g, ...a);
      }
      const s = vars.indexOf(t.v);
      if (s >= 0) { used.add(t.v); return (v) => v[s]; }
      if (Object.hasOwn(CONSTS, t.v)) return K(CONSTS[t.v]);
      throw new ExprError(`「${t.v}」は使えない名前です`, t.i);
    }
    if (t.k === 'end') throw new ExprError('式が途中で終わっています', t.i);
    throw new ExprError(`「${t.v}」の位置がおかしいです`, t.i);
  }
  const f = expr(0);
  if (peek().k !== 'end') throw new ExprError(`「${peek().v}」が余分です`, peek().i);
  return { f, used };
}

const cache = new Map();
/**
 * 式を関数にする。fn(env) の env は vars と同じ並びの数値配列。
 * 失敗しても例外は投げず、error に理由を入れて fallback を返す関数にする。
 */
export function compileExpr(src, vars, fallback = 0) {
  const key = vars.join(',') + '|' + fallback + '|' + src;
  let r = cache.get(key);
  if (r) return r;
  const s = String(src ?? '').trim();
  if (!s) r = { fn: () => fallback, error: null, used: new Set(), empty: true, constant: fallback };
  else {
    try {
      if (s.length > 600) throw new ExprError('式が長すぎます(600文字まで)', 600);
      const { f, used } = build(s, vars);
      r = { fn: (v) => { const n = f(v); return Number.isFinite(n) ? n : fallback; }, error: null, used, empty: false, constant: f.c };
    } catch (e) {
      if (!(e instanceof ExprError)) throw e;
      r = { fn: () => fallback, error: e.message, at: e.at, used: new Set(), empty: false, constant: fallback };
    }
  }
  if (cache.size > 2000) cache.clear();
  cache.set(key, r);
  return r;
}
