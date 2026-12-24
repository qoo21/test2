// 配置ルールの言語。文字列 → 構文木 → 関数。eval は使わない。
// 時刻と長さは「拍」と「秒」の両方を持つので、60ms とも 1/4拍 とも、そのまま比べられる。
import { TPB } from '../core/timing.js';
import { CONSTS, FUNCS, PROPS, near2 } from './lib.js';

export const SEVS = ['error', 'warn', 'info'];
const HEAD = new Set([...SEVS, 'let', 'fn']), CLAUSE = new Set(['for', 'when', 'unless', 'mark', 'at', 'within', 'let']);
export const KEYWORDS = [...SEVS, 'let', 'fn', 'for', 'in', 'within', 'when', 'unless', 'mark', 'at', 'and', 'or', 'not', 'if', 'then', 'else', 'true', 'false', 'none'];
const RESERVED = new Set(KEYWORDS);
/** 長さの単位。[拍, 秒] のどちらか。 */
const UNITS = { ms: [0, 0.001], ミリ秒: [0, 0.001], s: [0, 1], sec: [0, 1], 秒: [0, 1], beat: [1, 0], beats: [1, 0], 拍: [1, 0], bar: [4, 0], bars: [4, 0], 小節: [4, 0] };
const UNIT_RE = /^(ミリ秒|小節|ms|sec|s|秒|beats|beat|拍|bars|bar|分)(?![A-Za-z0-9_])/;

/** 時刻。t=tick, s=秒(1小節目の頭が0) */
export class Tm { constructor(t, s) { this.t = t; this.s = s; } }
/** 長さ。片方しか分からないとき、もう片方は NaN。 */
export class Du { constructor(t, s) { this.t = t; this.s = s; } }
export class RuleError extends Error { constructor(m, a, b) { super(m); this.a = a; this.b = b ?? a + 1; } }
export class RuleStop extends Error {}

// ---- 字句 ----
const ID = /[\p{L}_][\p{L}\p{N}_]*/uy, NUM = /(?:\d+\.?\d*|\.\d+)/y;
export function lex(src, from = 0, to = src.length, errs = []) {
  const out = []; let i = from, line0 = i === 0 || src[i - 1] === '\n';
  while (i < to) {
    const c = src[i]; if (c === '\n') { line0 = true; i++; continue; } if (c === ' ' || c === '\t' || c === '\r' || c === '　') { line0 = false; i++; continue; }
    if (c === '#' || (c === '/' && src[i + 1] === '/')) { while (i < to && src[i] !== '\n') i++; continue; }
    const a = i, top = line0; line0 = false; const put = (k, v, b, x) => { out.push({ k, v, a, b, top, ...x }); i = b; };
    NUM.lastIndex = i; let m = NUM.exec(src);
    if (m) {
      let v = parseFloat(m[0]), b = i + m[0].length; const fr = /^\s*\/\s*(\d+)\s*(?=beats?\b|拍|bars?\b|小節)/.exec(src.slice(b, b + 24)); if (fr) { v /= Number(fr[1]) || 1; b += fr[0].length; }
      const sp = /^ ?/.exec(src.slice(b, b + 1))[0].length, u = UNIT_RE.exec(src.slice(b + sp, b + sp + 8)); if (u) { b += sp + u[1].length; if (u[1] === '分') { put('dur', { t: (TPB * 4) / (v || 1), s: NaN }, b); continue; } const q = UNITS[u[1]]; put('dur', q[0] ? { t: v * q[0] * TPB, s: NaN } : { t: NaN, s: v * q[1] }, b); continue; }
      put('num', v, b); continue;
    }
    ID.lastIndex = i; m = ID.exec(src); if (m) { put(RESERVED.has(m[0]) ? 'kw' : 'id', m[0], i + m[0].length); continue; }
    if (c === '"' || c === "'" || c === '「') {
      const q = c === '「' ? '」' : c, parts = []; let s = '', j = i + 1, end = false;
      while (j < to) {
        const d = src[j]; if (d === '\n') break; if (d === q) { end = true; j++; break; }
        if (d === '\\') { const n = src[j + 1]; s += n === 'n' ? '\n' : n === undefined ? '' : n; j += 2; continue; }
        if (d === '{') { let k = j + 1, dep = 1, sq = ''; while (k < to && src[k] !== '\n') { const e = src[k]; if (sq) { if (e === '\\') k++; else if (e === sq) sq = ''; } else if (e === '"' || e === "'") sq = e; else if (e === '{') dep++; else if (e === '}' && !--dep) break; k++; } if (src[k] !== '}') { errs.push({ a: j, b: j + 1, m: '「}」で閉じてください' }); s += d; j++; continue; } if (s) parts.push(s); s = ''; parts.push({ a: j + 1, b: k }); j = k + 1; continue; }
        s += d; j++;
      }
      if (s || !parts.length) parts.push(s); if (!end) errs.push({ a: i, b: j, m: `文字は「${q}」で閉じてください` }); put('str', parts, j); continue;
    }
    const two = src.slice(i, i + 2); if (['<=', '>=', '==', '!=', '&&', '||', '=>'].includes(two)) { put('op', two, i + 2); continue; }
    if ('+-*/%()[]{},.<>=?:!'.includes(c)) { put('op', c, i + 1); continue; }
    if ('≦≧≠'.includes(c)) { put('op', { '≦': '<=', '≧': '>=', '≠': '!=' }[c], i + 1); continue; }
    errs.push({ a: i, b: i + 1, m: `使えない文字「${c}」があります` }); i++;
  }
  out.push({ k: 'end', v: '', a: to, b: to, top: true }); return out;
}

// ---- 構文 ----
const PREC = { '==': 1, '!=': 1, '<': 1, '>': 1, '<=': 1, '>=': 1 };
class Parser {
  constructor(src, toks, errs) { this.src = src; this.T = toks; this.p = 0; this.errs = errs; this.depth = 0; }
  get t() { return this.T[this.p]; }
  is(v) { const t = this.t; return (t.k === 'op' || t.k === 'kw') && t.v === v; }
  eat(v) { if (this.is(v)) return this.T[this.p++]; return null; }
  need(v, why) { const t = this.eat(v); if (!t) this.fail(why || `「${v}」が必要です`); return t; }
  fail(m, t = this.t) { throw new RuleError(t.k === 'end' ? m + '(ここで終わっています)' : m, t.a, Math.max(t.b, t.a + 1)); }
  word(why) { const t = this.t; if (t.k === 'id') { this.p++; return t; } this.fail(t.k === 'kw' ? `「${t.v}」は決まった意味の言葉なので、名前には使えません` : why); }
  program() {
    const out = []; while (this.t.k !== 'end') {
      const p0 = this.p; try { out.push(this.stmt()); } catch (e) { if (!(e instanceof RuleError)) throw e; this.errs.push({ a: e.a, b: e.b, m: e.message }); if (this.p === p0) this.p++; while (this.t.k !== 'end' && !(this.t.k === 'kw' && (SEVS.includes(this.t.v) || (this.t.top && HEAD.has(this.t.v))))) this.p++; }
    } return out;
  }
  stmt() {
    const t = this.t; if (t.k !== 'kw' || !HEAD.has(t.v)) this.fail(t.k === 'kw' && CLAUSE.has(t.v) ? `「${t.v}」の前に、error か warn か info が必要です` : 'ここには error・warn・info・let・fn のどれかを書きます'); this.p++;
    if (t.v === 'let') { const n = this.word('値の名前を書いてください'); this.need('='); const x = this.expr(); return { k: 'let', n: n.v, na: n.a, nb: n.b, x, a: t.a, b: x.b }; }
    if (t.v === 'fn') { const n = this.word('関数の名前を書いてください'), ps = []; this.need('('); if (!this.is(')')) do ps.push(this.word('引数の名前を書いてください')); while (this.eat(',')); this.need(')'); this.need('='); const x = this.expr(); return { k: 'fn', n: n.v, na: n.a, nb: n.b, ps: ps.map((q) => q.v), x, a: t.a, b: x.b }; }
    const m = this.t; if (m.k !== 'str') this.fail(`${t.v} の後ろに、表示する文を "" で囲んで書いてください`); this.p++; const r = { k: 'rule', sev: t.v, msg: this.str(m), cl: [], mark: null, at: null, a: t.a, b: m.b };
    for (;;) {
      const c = this.t; if (c.k !== 'kw' || (c.v === 'let' && c.top) || !CLAUSE.has(c.v)) break; this.p++;
      if (c.v === 'for') { const n = this.word('for の後ろに、名前を書いてください(例: for a, b)'), n2 = this.eat(',') ? this.word('2つ目の名前を書いてください') : null; let list = null, win = null; if (this.eat('in')) list = this.expr(); if (this.eat('within')) win = this.expr(); if (n2 && list) throw new RuleError('for a, b では in を使えません。for を2つ並べてください', c.a, list.b); if (win && !n2) throw new RuleError('within は、for a, b のときだけ使えます', c.a, win.b); r.cl.push({ k: 'for', n: n.v, n2: n2?.v, list, win, a: c.a, b: this.T[this.p - 1].b, na: n.a, nb: n.b, n2a: n2?.a, n2b: n2?.b }); }
      else if (c.v === 'within') this.fail('within は、for a, b のすぐ後ろに書いてください', c);
      else if (c.v === 'let') { const n = this.word('値の名前を書いてください'); this.need('='); const x = this.expr(); r.cl.push({ k: 'let', n: n.v, x, a: c.a, b: x.b, na: n.a, nb: n.b }); }
      else if (c.v === 'when' || c.v === 'unless') { const x = this.expr(); r.cl.push({ k: c.v, x, a: c.a, b: x.b }); }
      else if (c.v === 'mark') { r.mark ||= []; do r.mark.push(this.expr()); while (this.eat(',')); } else if (c.v === 'at') r.at = this.expr();
      r.b = this.T[this.p - 1].b;
    }
    if (this.t.k !== 'end' && !(this.t.k === 'kw' && HEAD.has(this.t.v))) this.fail(this.t.k === 'op' && this.t.v === '=' ? '等しいかを調べるときは「==」と書きます' : `「${this.src.slice(this.t.a, this.t.b)}」の意味がわかりません。for・when・unless・mark・at のどれかを続けてください`);
    return r;
  }
  str(t) { return { k: 'str', a: t.a, b: t.b, parts: t.v.map((q) => { if (typeof q === 'string') return q; const tk = lex(this.src, q.a, q.b, this.errs); if (tk.length < 2) { this.errs.push({ a: q.a - 1, b: q.b + 1, m: '{ } の中に、表示する値を書いてください' }); return ''; } const P = new Parser(this.src, tk, this.errs), x = P.expr(); if (P.t.k !== 'end') P.fail('{ } の中が読み取れません'); return x; }) }; }
  expr() {
    if (++this.depth > 120) this.fail('式が深すぎます'); try {
      const t = this.t; if (t.k === 'id' && this.T[this.p + 1].v === '=>') { this.p += 2; const x = this.expr(); return { k: 'lam', ps: [t.v], x, a: t.a, b: x.b }; }
      if (this.is('(')) { let q = this.p + 1; const ps = []; while (this.T[q].k === 'id') { ps.push(this.T[q].v); q++; if (this.T[q].v === ',') q++; else break; } if (ps.length && this.T[q].v === ')' && this.T[q + 1]?.v === '=>') { this.p = q + 2; const x = this.expr(); return { k: 'lam', ps, x, a: t.a, b: x.b }; } }
      if (this.eat('if')) { const c = this.expr(); this.need('then', 'if の条件の後ろに then が必要です'); const x = this.expr(); this.need('else', 'if には else も必要です'); const y = this.expr(); return { k: 'if', c, x, y, a: t.a, b: y.b }; }
      const c = this.or(); if (this.eat('?')) { const x = this.expr(); this.need(':'); const y = this.expr(); return { k: 'if', c, x, y, a: t.a, b: y.b }; } return c;
    } finally { this.depth--; }
  }
  or() { let l = this.and(); while (this.eat('or') || this.eat('||')) { const r = this.and(); l = { k: 'or', l, r, a: l.a, b: r.b }; } return l; }
  and() { let l = this.not(); while (this.eat('and') || this.eat('&&')) { const r = this.not(); l = { k: 'and', l, r, a: l.a, b: r.b }; } return l; }
  not() { const t = this.t; if (this.eat('not') || this.eat('!')) { const x = this.not(); return { k: 'not', x, a: t.a, b: x.b }; } return this.cmp(); }
  cmp() {
    const l = this.add(), ops = [], xs = [l]; for (;;) { const t = this.t; if (t.k === 'op' && PREC[t.v]) { this.p++; ops.push(t.v); xs.push(this.add()); } else if (this.eat('in')) { ops.push('in'); xs.push(this.add()); } else if (t.k === 'kw' && t.v === 'not' && this.T[this.p + 1].v === 'in') { this.p += 2; ops.push('notin'); xs.push(this.add()); } else break; }
    return ops.length ? { k: 'cmp', ops, xs, a: l.a, b: xs[xs.length - 1].b } : l;
  }
  add() { let l = this.mul(); for (;;) { const t = this.t; if (t.k === 'op' && (t.v === '+' || t.v === '-')) { this.p++; const r = this.mul(); l = { k: 'bin', op: t.v, l, r, a: l.a, b: r.b }; } else return l; } }
  mul() { let l = this.un(); for (;;) { const t = this.t; if (t.k === 'op' && (t.v === '*' || t.v === '/' || t.v === '%')) { this.p++; const r = this.un(); l = { k: 'bin', op: t.v, l, r, a: l.a, b: r.b }; } else return l; } }
  un() { const t = this.t; if (this.eat('-')) { if (++this.depth > 120) this.fail('式が深すぎます'); const x = this.un(); this.depth--; return { k: 'neg', x, a: t.a, b: x.b }; } return this.post(); }
  post() {
    let x = this.prim(); for (;;) {
      if (this.eat('.')) { const n = this.t; if (n.k !== 'id' && n.k !== 'kw') { const e = this.T[this.p - 1]; this.errs.push({ a: e.a, b: e.b, m: '「.」の後ろに、調べたい情報の名前を書いてください(例: a.width)' }); return { k: 'get', o: x, p: '', pa: e.b, pb: e.b, a: x.a, b: e.b }; } this.p++; x = { k: 'get', o: x, p: n.v, pa: n.a, pb: n.b, a: x.a, b: n.b }; }
      else if (this.is('(') && (x.k === 'id' || x.k === 'get')) { this.p++; const args = []; if (!this.is(')')) do args.push(this.expr()); while (this.eat(',')); const e = this.need(')', '「)」で閉じてください'); x = { k: 'call', f: x, args, a: x.a, b: e.b }; }
      else if (this.is('[')) { this.p++; const i = this.expr(), e = this.need(']'); x = { k: 'idx', o: x, i, a: x.a, b: e.b }; } else return x;
    }
  }
  prim() {
    const t = this.t; if (t.k === 'num') { this.p++; return { k: 'num', v: t.v, a: t.a, b: t.b }; } if (t.k === 'dur') { this.p++; return { k: 'dur', v: new Du(t.v.t, t.v.s), a: t.a, b: t.b }; } if (t.k === 'str') { this.p++; return this.str(t); }
    if (t.k === 'id') { this.p++; return { k: 'id', n: t.v, a: t.a, b: t.b }; } if (this.eat('true')) return { k: 'lit', v: true, ty: 'bool', a: t.a, b: t.b }; if (this.eat('false')) return { k: 'lit', v: false, ty: 'bool', a: t.a, b: t.b }; if (this.eat('none')) return { k: 'lit', v: null, ty: 'none', a: t.a, b: t.b };
    if (this.is('at') && this.T[this.p + 1].v === '(') { this.p++; return { k: 'id', n: 'at', a: t.a, b: t.b }; } // at(t) は関数としても使える
    if (this.eat('(')) { const x = this.expr(); this.need(')', '「)」で閉じてください'); return x; } if (this.eat('[')) { const L = []; if (!this.is(']')) do L.push(this.expr()); while (this.eat(',') && !this.is(']')); const e = this.need(']', '「]」で閉じてください'); return { k: 'list', L, a: t.a, b: e.b }; }
    this.fail(t.k === 'kw' ? `「${t.v}」の前に、値や条件が必要です` : t.k === 'end' ? '続きが必要です' : `ここに「${this.src.slice(t.a, t.b)}」は書けません`);
  }
}
export function parse(src) { const errs = [], T = lex(src, 0, src.length, errs), P = new Parser(src, T, errs), prog = P.program(); return { prog, errs }; }

// ---- 型の名前 ----
export const TY = { num: '数', str: '文字', bool: 'はい・いいえ', time: '時刻', dur: '長さ', note: 'ノーツ', point: '点', event: '演出', none: '無し', any: '値', fn: '条件式' };
export const tyName = (t) => (t && t.list ? `${tyName(t.list)}の一覧` : TY[t] || '値');
const isL = (t) => !!t && typeof t === 'object' && 'list' in t;
/** 型 t を want の所に渡せるか。分からないときは通す。 */
export function fits(t, want) { if (!want || want === 'any' || t === 'any' || t === 'none' || !t) return true; if (typeof want === 'string' && want.includes('|')) return want.split('|').some((w) => fits(t, w)); if (want === 'list') return isL(t); if (isL(want)) return isL(t) && fits(t.list, want.list); if (want === 'cond') return true; return t === want; }

// ---- 計算 ----
const isNumb = (v) => typeof v === 'number';
export const kindOf = (v) => (v === null || v === undefined ? 'none' : isNumb(v) ? 'num' : typeof v === 'string' ? 'str' : typeof v === 'boolean' ? 'bool' : v instanceof Tm ? 'time' : v instanceof Du ? 'dur' : Array.isArray(v) ? 'list' : typeof v === 'function' ? 'fn' : v.kind || 'any');
const kn = (v) => { const k = kindOf(v); return k === 'list' ? '一覧' : TY[k] || k; };
/** 大小。比べられないときは NaN。 */
export function order(a, b) {
  if (a === null || a === undefined || b === null || b === undefined) return NaN; const x = typeof a, y = typeof b; if (x === 'number' && y === 'number') return Math.abs(a - b) < 1e-9 ? 0 : a - b; if (x === 'string' && y === 'string') return a < b ? -1 : a > b ? 1 : 0; if (x === 'boolean' && y === 'boolean') return a - b;
  if (a instanceof Tm && b instanceof Tm) { const d = a.t - b.t; return Math.abs(d) < 0.01 ? 0 : d; }
  if (a instanceof Du && b instanceof Du) { if (a.s === a.s && b.s === b.s) { const d = a.s - b.s; return Math.abs(d) < 1e-7 ? 0 : d; } if (a.t === a.t && b.t === b.t) { const d = a.t - b.t; return Math.abs(d) < 0.01 ? 0 : d; } throw new RuleError('秒と拍は、そのままでは比べられません', 0); }
  if (a instanceof Du && y === 'number') { if (b === 0) return a.s === a.s ? a.s : a.t; throw new RuleError('長さと比べる数には、単位を付けてください(例: 60ms、1/4拍)', 0); }
  if (x === 'number' && b instanceof Du) return -order(b, a);
  if (a instanceof Tm && y === 'number') { if (b === 0) return a.t; throw new RuleError('時刻は、ほかの時刻と比べてください(例: a.time >= bar(3))', 0); } if (x === 'number' && b instanceof Tm) return -order(b, a);
  throw new RuleError(`${kn(a)}と${kn(b)}は比べられません`, 0);
}
export function same(a, b) { if (a === b) return true; const na = a === null || a === undefined, nb = b === null || b === undefined; if (na || nb) return na && nb; if (typeof a === 'object' && a.kind) return typeof b === 'object' && a.id !== undefined && a.kind === b.kind && a.id === b.id; if (typeof a === 'object' || typeof a !== typeof b) { try { return order(a, b) === 0; } catch (e) { if (e instanceof RuleError && kindOf(a) !== kindOf(b)) return false; throw e; } } return typeof a === 'number' ? Math.abs(a - b) < 1e-9 : false; }
export const truthy = (v) => (Array.isArray(v) ? v.length > 0 : v instanceof Du ? (v.s === v.s ? v.s : v.t) !== 0 : !!v);

/** 表示用の文字。 */
export function fmt(v, C) {
  const k = kindOf(v), n2 = (x, d = 2) => String(+x.toFixed(d)); if (k === 'none') return 'なし'; if (k === 'num') return n2(v); if (k === 'str') return v; if (k === 'bool') return v ? 'はい' : 'いいえ';
  if (k === 'time') { if (!C) return n2(v.s) + '秒'; const p = C.timing.pos(v.t); return `${p.m + 1}小節 ${n2(p.b + 1 + p.r / p.sig.beat)}拍`; } if (k === 'dur') { if (v.s === v.s) return Math.abs(v.s) < 1 ? `${Math.round(v.s * 1000)}ms` : n2(v.s) + '秒'; return n2(v.t / TPB, 3) + '拍'; }
  if (k === 'list') return v.slice(0, 8).map((x) => fmt(x, C)).join('、') + (v.length > 8 ? '…' : ''); if (k === 'fn') return '条件式'; return v.name || k;
}

// ---- 組み立て ----
const BINTY = (op, l, r) => {
  if (l === 'any' || r === 'any' || l === 'none' || r === 'none') return 'any'; const t = l + op + r, D = 'dur', T = 'time', N = 'num'; if (op === '+' && (l === 'str' || r === 'str')) return 'str'; if (isL(l) && isL(r) && op === '+') return l;
  return { [N + op + N]: N, [T + '-' + T]: D, [T + '-' + D]: T, [T + '+' + D]: T, [D + '+' + T]: T, [D + '+' + D]: D, [D + '-' + D]: D, [D + '*' + N]: D, [N + '*' + D]: D, [D + '/' + N]: D, [D + '/' + D]: N, [D + '%' + D]: D }[t] || null;
};
const OPN = { '+': '足せません', '-': '引けません', '*': '掛けられません', '/': '割れません', '%': '割れません' };

/** 入力の候補用。カーソルの所(from〜pos は書きかけの言葉)の型と、使える名前を調べる。 */
export function probe(src, from, pos) { let r = null; try { compile(src.slice(0, from) + PROBE + src.slice(pos), (x) => { r = x; }); } catch { /* 書きかけ */ } return r; }
const PROBE = '__probe__';
export function compile(src, onProbe) {
  const { prog, errs } = parse(src), H = { c: null, n: 0, max: 3e7, dep: 0 }, G = new Map(), rules = []; // H.c=今の譜面 H.n=手数
  const bad = (m, n, sev = 'error') => errs.push({ a: n.a, b: Math.max(n.b, n.a + 1), m, sev }), tick = (n = 1) => { if ((H.n += n) > H.max) throw new RuleStop('時間がかかりすぎるので、途中で止めました。within を短くするか、条件を減らしてください。'); };
  /** 実行中のエラーに、場所を付ける。 */
  const loc = (e, n) => { if (e instanceof RuleError && !e.at) { e.at = 1; e.a = n.a; e.b = n.b; } return e; };
  const toTm = (t, s) => new Tm(t, s), T = () => H.c.timing;
  const add = (a, b, sg) => {
    if (a === null || a === undefined || b === null || b === undefined) return null; if (isNumb(a) && isNumb(b)) return a + sg * b;
    if (a instanceof Tm) { if (b instanceof Tm) { if (sg < 0) return new Du(a.t - b.t, a.s - b.s); } else if (b instanceof Du) { if (b.t === b.t) { const t = a.t + sg * b.t; return toTm(t, T().sec(t)); } const s = a.s + sg * b.s; return toTm(T().tick(s), s); } }
    if (a instanceof Du) { if (b instanceof Tm && sg > 0) return add(b, a, 1); if (b instanceof Du) { const t = a.t + sg * b.t, s = a.s + sg * b.s; if (t !== t && s !== s) throw new RuleError('秒と拍は、そのままでは足し引きできません', 0); return new Du(t, s); } }
    if (sg > 0 && (typeof a === 'string' || typeof b === 'string')) return fmt(a, H.c) + fmt(b, H.c); if (sg > 0 && Array.isArray(a) && Array.isArray(b)) return a.concat(b); throw new RuleError(`${kn(a)}と${kn(b)}は${sg > 0 ? '足せません' : '引けません'}`, 0);
  };
  const OP = {
    '+': (a, b) => add(a, b, 1), '-': (a, b) => add(a, b, -1),
    '*': (a, b) => (a == null || b == null ? null : isNumb(a) && isNumb(b) ? a * b : a instanceof Du && isNumb(b) ? new Du(a.t * b, a.s * b) : isNumb(a) && b instanceof Du ? new Du(a * b.t, a * b.s) : ng(a, b, '*')),
    '/': (a, b) => { if (a == null || b == null) return null; if (isNumb(b)) { if (!b) return null; if (isNumb(a)) return a / b; if (a instanceof Du) return new Du(a.t / b, a.s / b); } if (a instanceof Du && b instanceof Du) { const s = a.s === a.s && b.s === b.s, p = s ? a.s : a.t, q = s ? b.s : b.t; return q && p === p && q === q ? p / q : null; } return ng(a, b, '/'); },
    '%': (a, b) => { if (a == null || b == null) return null; const m = (x, y) => { const r = ((x % y) + y) % y; return y - r < 1e-9 ? 0 : r; }; if (isNumb(a) && isNumb(b)) return b ? m(a, b) : null; if (a instanceof Du && b instanceof Du) return new Du(m(a.t, b.t), m(a.s, b.s)); return ng(a, b, '%'); },
  }, ng = (a, b, op) => { throw new RuleError(`${kn(a)}と${kn(b)}は${OPN[op]}`, 0); };
  const CMP = { '<': (a, b) => order(a, b) < 0, '>': (a, b) => order(a, b) > 0, '<=': (a, b) => order(a, b) <= 0, '>=': (a, b) => order(a, b) >= 0, '==': same, '!=': (a, b) => !same(a, b), in: (a, b) => (Array.isArray(b) ? b.some((x) => same(a, x)) : typeof b === 'string' && typeof a === 'string' ? b.includes(a) : b == null ? false : (() => { throw new RuleError('in の後ろには、一覧か文字を書いてください', 0); })()), notin: (a, b) => !CMP.in(a, b) };
  const K = (v, ty) => ({ f: () => v, ty, c: true, v });

  class Scope { constructor(up, fr) { this.up = up; this.fr = fr || up.fr; this.m = new Map(); } add(n, ty) { const s = this.fr.n++; this.m.set(n, { s, ty }); return s; } get(n) { return this.m.get(n) || this.up?.get(n); } names() { return [...this.m.keys(), ...(this.up?.names() || [])]; } all() { return [...[...this.m].map(([k, v]) => [k, v.ty]), ...(this.up?.all() || [])]; } }
  const unknown = (n, S, what) => { const c = near2(n.n, [...S.names(), ...Object.keys(CONSTS), ...Object.keys(FUNCS), ...G.keys()]); bad(`「${n.n}」という${what}はありません${c ? `。もしかして「${c}」ですか` : ''}`, n); };
  function comp(n, S) {
    switch (n.k) {
      case 'num': return K(n.v, 'num'); case 'dur': return K(n.v, 'dur'); case 'lit': return K(n.v, n.ty);
      case 'str': { const P = n.parts.map((p) => (typeof p === 'string' ? p : comp(p, S))); if (P.every((p) => typeof p === 'string')) return K(P.join(''), 'str'); return { ty: 'str', f: (e) => { let s = ''; for (const p of P) s += typeof p === 'string' ? p : fmt(p.f(e), H.c); return s; } }; }
      case 'id': { if (n.n === PROBE && onProbe) { onProbe({ names: S.all(), globals: [...G].map(([k, g]) => [k, g.fn ? { fn: g.ps } : g.ty]) }); return K(null, 'any'); } const v = S.get(n.n); if (v) { const s = v.s; return { ty: v.ty, f: (e) => e[s] }; } const g = G.get(n.n); if (g) { if (g.fn) { bad(`「${n.n}」は関数です。${n.n}(${g.ps.join(', ')}) のように書いてください`, n); return K(null, 'any'); } return { ty: g.ty, f: () => g.val() }; } const c = CONSTS[n.n]; if (c) return { ty: c.ty, f: () => c.f(H.c) }; if (FUNCS[n.n]) { bad(`「${n.n}」は関数です。${FUNCS[n.n].sig} のように書いてください`, n); return K(null, 'any'); } unknown(n, S, '名前'); return K(null, 'any'); }
      case 'list': { const L = n.L.map((x) => comp(x, S)), t = L[0]?.ty || 'any'; return { ty: { list: L.every((x) => JSON.stringify(x.ty) === JSON.stringify(t)) ? t : 'any' }, f: (e) => L.map((x) => x.f(e)) }; }
      case 'lam': { bad('条件式(=>)は、関数の中でだけ使えます(例: count(notes, n => n.long))', n); return K(null, 'any'); }
      case 'if': { const c = comp(n.c, S), x = comp(n.x, S), y = comp(n.y, S); return { ty: JSON.stringify(x.ty) === JSON.stringify(y.ty) ? x.ty : x.ty === 'none' ? y.ty : y.ty === 'none' ? x.ty : 'any', f: (e) => (truthy(c.f(e)) ? x.f(e) : y.f(e)) }; }
      case 'and': { const l = comp(n.l, S), r = comp(n.r, S); return { ty: 'bool', f: (e) => truthy(l.f(e)) && truthy(r.f(e)) }; } case 'or': { const l = comp(n.l, S), r = comp(n.r, S); return { ty: 'bool', f: (e) => truthy(l.f(e)) || truthy(r.f(e)) }; } case 'not': { const x = comp(n.x, S); return { ty: 'bool', f: (e) => !truthy(x.f(e)) }; }
      case 'neg': { const x = comp(n.x, S); if (!fits(x.ty, 'num|dur')) bad(`${tyName(x.ty)}にマイナスは付けられません`, n); if (x.c && isNumb(x.v)) return K(-x.v, 'num'); return { ty: x.ty === 'dur' ? 'dur' : x.ty === 'num' ? 'num' : 'any', f: (e) => { const v = x.f(e); return v == null ? null : v instanceof Du ? new Du(-v.t, -v.s) : -v; } }; }
      case 'bin': { const l = comp(n.l, S), r = comp(n.r, S), ty = BINTY(n.op, l.ty, r.ty), o = OP[n.op]; if (ty === null) { const du = (l.ty === 'time' && r.ty === 'num') || (l.ty === 'num' && r.ty === 'time') || (l.ty === 'dur' && r.ty === 'num') || (l.ty === 'num' && r.ty === 'dur'); bad(du ? '時刻や長さに足し引きする数には、単位を付けてください(例: 60ms、1/4拍)' : `${tyName(l.ty)}と${tyName(r.ty)}は${OPN[n.op]}`, n); return K(null, 'any'); } return { ty, f: (e) => { H.n++; const a = l.f(e), b = r.f(e); try { return o(a, b); } catch (x) { throw loc(x, n); } } }; }
      case 'cmp': {
        const X = n.xs.map((x) => comp(x, S)); n.ops.forEach((op, i) => { const a = X[i], b = X[i + 1]; if (op === 'in' || op === 'notin') { if (!fits(b.ty, 'list|str')) bad(`in の後ろには、一覧か文字を書いてください(今は${tyName(b.ty)})`, n.xs[i + 1]); return; } if (a.ty === 'any' || b.ty === 'any' || a.ty === 'none' || b.ty === 'none') return; const q = [a, b], u = q.findIndex((v) => v.ty === 'num'), w = q[1 - u]; if (u >= 0 && (w.ty === 'dur' || w.ty === 'time')) { const z = q[u]; if (!(z.c && z.v === 0)) bad(w.ty === 'dur' ? '長さと比べる数には、単位を付けてください(例: 60ms、1/4拍)' : '時刻は、ほかの時刻と比べてください(例: a.time >= bar(3))', n.xs[i + u]); return; } if (JSON.stringify(a.ty) !== JSON.stringify(b.ty)) bad(`${tyName(a.ty)}と${tyName(b.ty)}を比べています。${op === '==' ? 'いつも「違う」になります' : ''}`, { a: n.xs[i].a, b: n.xs[i + 1].b }, op === '==' || op === '!=' ? 'warn' : 'error'); });
        const F = n.ops.map((o) => CMP[o]); if (F.length === 1) { const [l, r] = X, o = F[0]; return { ty: 'bool', f: (e) => { H.n++; const a = l.f(e), b = r.f(e); try { return o(a, b); } catch (x) { throw loc(x, n); } } }; }
        return { ty: 'bool', f: (e) => { H.n++; let a = X[0].f(e); try { for (let i = 0; i < F.length; i++) { const b = X[i + 1].f(e); if (!F[i](a, b)) return false; a = b; } } catch (x) { throw loc(x, n); } return true; } };
      }
      case 'get': {
        const o = comp(n.o, S), at = { a: n.pa, b: n.pb }; if (n.p === PROBE && onProbe) { onProbe({ of: o.ty }); return K(null, 'any'); } if (!n.p) return K(null, 'any'); const k = isL(o.ty) ? 'list' : o.ty, P = PROPS[k];
        if (P) { const p = P[n.p]; if (!p) { const c = near2(n.p, Object.keys(P)); bad(`${tyName(o.ty)}に「${n.p}」はありません${c ? `。もしかして「${c}」ですか` : ''}`, at); return K(null, 'any'); } const g = p.f; return { ty: typeof p.ty === 'function' ? p.ty(o.ty) : p.ty, f: (e) => { H.n++; const v = o.f(e); return v == null ? null : g(v, H.c); } }; }
        if (k !== 'any' && k !== 'none') { bad(`${tyName(o.ty)}には「.${n.p}」のような情報はありません`, at); return K(null, 'any'); }
        if (!Object.values(PROPS).some((q) => q[n.p])) bad(`「${n.p}」という情報はありません`, at); return { ty: 'any', f: (e) => { H.n++; const v = o.f(e); if (v == null) return null; const q = PROPS[kindOf(v)]?.[n.p]; if (!q) throw loc(new RuleError(`${kn(v)}に「${n.p}」はありません`, 0), at); return q.f(v, H.c); } };
      }
      case 'idx': { const o = comp(n.o, S), i = comp(n.i, S); if (!fits(o.ty, 'list|str')) bad('[ ] は、一覧に使います', n); return { ty: isL(o.ty) ? o.ty.list : 'any', f: (e) => { const v = o.f(e), k = i.f(e); if (v == null || !isNumb(k)) return null; const j = k < 0 ? v.length + k : k - 1; return v[j] ?? null; } }; } // 1から数える。-1 は最後
      case 'call': return call(n, S);
      default: throw new Error(n.k);
    }
  }
  /** 引数に書いた条件式。ps は受け取る型。 */
  function lam(n, S, ps) {
    if (n.k !== 'lam') { if (n.k === 'id' && !S.get(n.n)) { const g = G.get(n.n); if (g?.fn) return { ty: g.ty, mk: () => (...a) => g.call(a) }; const q = FUNCS[n.n]; if (q) return { ty: typeof q.ret === 'string' ? q.ret : 'any', mk: () => (x) => q.f(H.c, x) }; } const x = comp(n, S); return { ty: x.ty, mk: (e) => () => x.f(e) }; }
    const Q = new Scope(S), sl = n.ps.map((p, i) => Q.add(p, ps[i] || 'any')), x = comp(n.x, Q); return { ty: x.ty, mk: (e) => (...a) => { for (let i = 0; i < sl.length; i++) e[sl[i]] = a[i]; tick(); return x.f(e); } };
  }
  function call(n, S) {
    if (n.f.k === 'get') { bad(`「.${n.f.p}」は関数ではありません。( ) を外してください`, { a: n.f.pa, b: n.b }); return K(null, 'any'); } const name = n.f.n, g = S.get(name) ? null : G.get(name);
    if (g?.fn) { if (n.args.length !== g.ps.length) bad(`${name} には${g.ps.length}つ渡します(今は${n.args.length}つ)`, n); const A = n.args.map((x) => comp(x, S)); return { ty: g.ty, f: (e) => { try { return g.call(A.map((x) => x.f(e))); } catch (x) { throw loc(x, n); } } }; }
    const F = FUNCS[name]; if (!F || S.get(name) || g) { if (S.get(name) || g) bad(`「${name}」は関数ではありません`, n.f); else unknown(n.f, S, '関数'); n.args.forEach((x) => x.k !== 'lam' && comp(x, S)); return K(null, 'any'); }
    const [lo, hi] = F.n || [F.args.length, F.args.length]; if (n.args.length < lo || n.args.length > hi) { bad(`${name} の使い方が違います。${F.sig}`, n); return K(null, 'any'); }
    const tys = [], A = n.args.map((x, i) => { const w = F.args[Math.min(i, F.args.length - 1)]; if (w === 'fn' || (x.k === 'lam' && F.lam)) { const t0 = tys[0], el = isL(t0) ? t0.list : F.el || 'any', q = lam(x, S, [el, 'num']); tys.push(q.ty); return { lam: q.mk }; } const q = comp(x, S); tys.push(q.ty); if (!fits(q.ty, w)) bad(`${name} の${n.args.length > 1 ? `${i + 1}番目` : ''}には、${String(isL(w) ? 'list' : w).split('|').map((t) => (t === 'list' ? '一覧' : TY[t] || t)).join('か')}を渡します(今は${tyName(q.ty)})`, x); return q; });
    const ty = typeof F.ret === 'function' ? F.ret(tys) : F.ret, f = F.f, m = A.length, cost = F.cost || 1, [a0, a1, a2] = A, v = (x, e) => (x.lam ? x.lam(e) : x.f(e));
    const W = (go) => (e) => { tick(cost); try { return go(e); } catch (x) { throw loc(x, n); } };
    return { ty, f: W(m === 0 ? () => f(H.c) : m === 1 ? (e) => f(H.c, v(a0, e)) : m === 2 ? (e) => f(H.c, v(a0, e), v(a1, e)) : m === 3 ? (e) => f(H.c, v(a0, e), v(a1, e), v(a2, e)) : (e) => f(H.c, ...A.map((x) => v(x, e)))) };
  }

  // 先に関数と値の名前を登録してから、中身を組み立てる(後ろに書いた関数も使える)
  const dupe = (s) => { if (G.has(s.n) || CONSTS[s.n] || FUNCS[s.n]) { bad(`「${s.n}」は${G.has(s.n) ? 'もう使っている名前です' : 'はじめからある名前です。別の名前にしてください'}`, { a: s.na, b: s.nb }); return true; } return false; };
  for (const s of prog) if (s.k === 'fn' && !dupe(s)) G.set(s.n, { fn: 1, ps: s.ps, ty: 'any', call: () => null });
  const lets = []; for (const s of prog) if (s.k === 'let') { if (dupe(s)) continue; const fr = { n: 0 }, x = comp(s.x, new Scope(null, fr)), g = { ty: x.ty, on: 0, v: null }; g.val = () => { if (!g.on) { g.on = 1; g.v = x.f(new Array(fr.n)); } return g.v; }; lets.push(g); G.set(s.n, g); }
  for (const pass of [0, 1]) for (const s of prog) if (s.k === 'fn') { const g = G.get(s.n); if (!g?.fn || (pass && g.done)) continue; const n0 = errs.length, fr = { n: 0 }, S = new Scope(null, fr), sl = s.ps.map((p) => S.add(p, 'any')), x = comp(s.x, S); if (!pass) { errs.length = n0; g.ty = x.ty; continue; } g.done = 1; g.call = (a) => { if (++H.dep > 60) { H.dep = 0; throw new RuleError(`「${s.n}」が自分を呼び続けています`, s.a, s.b); } try { tick(); const e = new Array(fr.n); for (let i = 0; i < sl.length; i++) e[sl[i]] = a[i]; return x.f(e); } finally { if (H.dep) H.dep--; } }; }
  for (const s of prog) if (s.k === 'rule') rules.push(rule(s));

  function rule(s) {
    const fr = { n: 0 }, C = [], names = []; let S = new Scope(null, fr);
    for (const c of s.cl) {
      if (c.k === 'for') { const T0 = S; S = new Scope(S); for (const [nm, a, b] of [[c.n, c.na, c.nb], ...(c.n2 ? [[c.n2, c.n2a, c.n2b]] : [])]) if (CONSTS[nm] || FUNCS[nm] || G.has(nm)) bad(`「${nm}」は、もう意味のある名前です。a や n など、別の名前にしてください`, { a, b }); if (c.n2) { const w = c.win ? comp(c.win, T0) : null; if (w && !fits(w.ty, 'dur')) bad('within には長さを書いてください(例: 60ms、1拍)', c.win); const a = S.add(c.n, 'note'), b = S.add(c.n2, 'note'); names.push([a, 'note'], [b, 'note']); C.push({ k: 'pair', a, b, w }); } else { const L = c.list ? comp(c.list, T0) : null; if (L && !fits(L.ty, 'list')) bad(`in の後ろには、一覧を書いてください(今は${tyName(L.ty)})`, c.list); const ty = L ? (isL(L.ty) ? L.ty.list : 'any') : 'note', a = S.add(c.n, ty); names.push([a, ty]); C.push({ k: 'each', a, L, node: c.list }); } }
      else if (c.k === 'let') { const x = comp(c.x, S); if (CONSTS[c.n] || FUNCS[c.n]) bad(`「${c.n}」は、はじめからある名前です。別の名前にしてください`, { a: c.na, b: c.nb }); S = new Scope(S); C.push({ k: 'let', a: S.add(c.n, x.ty), x }); } else { const x = comp(c.x, S); if (x.c && c.k === 'when' && x.v === true) bad('この条件は、いつも成り立ちます', c.x, 'warn'); C.push({ k: c.k, x }); }
    }
    const msg = comp(s.msg, S), mark = s.mark?.map((x) => comp(x, S)), at = s.at && comp(s.at, S); if (at && !fits(at.ty, 'time|note|event|point')) bad('at には時刻を書いてください(例: at a.time)', s.at);
    if (!s.cl.length && !errs.some((e) => e.a >= s.a && e.a <= s.b + 1)) bad('条件がありません。for と when を続けてください', { a: s.a, b: s.msg.b }, 'warn');
    return { sev: s.sev, a: s.a, b: s.b, ok: true, fr, C, names, msg, mark, at, first: C.findIndex((c) => c.k === 'pair' || c.k === 'each') };
  }
  for (const r of rules) if (!r.C.length || errs.some((e) => (e.sev || 'error') === 'error' && e.a >= r.a && e.a <= r.b)) r.ok = false; // 書きかけ・書き間違いのルールは休ませる
  errs.sort((a, b) => a.a - b.a);
  return { errs, rules, src, H, reset() { for (const g of lets) { g.on = 0; g.v = null; } H.n = 0; H.dep = 0; } };
}

// ---- 実行 ----
/** 譜面 c に対してルールを動かす。step(ミリ秒) を何度か呼ぶと、画面を止めずに少しずつ進む。 */
export class Run {
  constructor(prog, c, o = {}) { this.p = prog; this.c = c; this.out = []; this.errs = []; this.per = o.per || 500; this.total = o.total || 3000; this.k = 0; this.it = null; this.done = false; this.count = prog.rules.map(() => 0); prog.H.max = o.max || 6e7; this.bind(true); }
  bind(first) { this.p.H.c = this.c; if (first) this.p.reset(); }
  step(ms = 8) {
    const t0 = performance.now(), R = this.p.rules; this.bind();
    while (this.k < R.length) {
      const r = R[this.k]; if (!r.ok) { this.k++; continue; }
      try { this.it ||= iterate(r, this); for (let q = 0; ; q++) { if (this.it.next().done) break; if (this.count[this.k] >= this.per || this.out.length >= this.total) break; if ((q & 15) === 15 && performance.now() - t0 > ms) return false; } } catch (e) { if (e instanceof RuleStop) { this.errs.push({ a: r.a, b: r.a + 5, m: e.message, sev: 'warn' }); this.stop = true; break; } if (e instanceof RuleError) this.errs.push({ a: e.a || r.a, b: e.a ? e.b : r.a + 5, m: e.message, sev: 'error' }); else { console.error(e); this.errs.push({ a: r.a, b: r.a + 5, m: '計算できませんでした: ' + e.message, sev: 'error' }); } }
      this.it = null; this.k++; if (this.out.length >= this.total) break;
    }
    this.done = true; this.out.sort((a, b) => a.t - b.t || SEVS.indexOf(a.sev) - SEVS.indexOf(b.sev)); return true;
  }
}
const winEnd = (n, w, c) => (w == null ? n.end.t + TPB : w.t === w.t ? n.end.t + w.t : c.timing.tick(n.end.s + w.s));
function* iterate(r, run) {
  const { C, first } = r, c = run.c, e = new Array(r.fr.n), H = run.p.H;
  /** k 番目の節から後ろを動かす。 */
  const go = (k) => {
    for (; k < C.length; k++) {
      const q = C[k]; if (q.k === 'let') e[q.a] = q.x.f(e); else if (q.k === 'when') { if (!truthy(q.x.f(e))) return; } else if (q.k === 'unless') { if (truthy(q.x.f(e))) return; } else if (q.k === 'each') { const L = q.L ? q.L.f(e) : c.notes; if (!Array.isArray(L)) return; for (const v of L) { H.n++; e[q.a] = v; go(k + 1); if (full()) return; } return; } else { const N = c.notes, w = q.w ? q.w.f(e) : null; for (let i = 0; i < N.length; i++) { pair(q, N, i, w, k); if (full()) return; } return; }
    } emit();
  }, full = () => run.count[run.k] >= run.per || run.out.length >= run.total;
  const pair = (q, N, i, w, k) => { const hi = winEnd(N[i], w, c) + 0.01; for (let j = i + 1; j < N.length && N[j].time.t <= hi; j++) { if (++H.n > H.max) throw new RuleStop('時間がかかりすぎるので、途中で止めました。within を短くするか、条件を減らしてください。'); e[q.a] = N[i]; e[q.b] = N[j]; go(k + 1); if (full()) return; } };
  const emit = () => {
    const ids = new Set(), evs = new Set(); let t = null; const take = (v) => { if (v == null) return; if (Array.isArray(v)) v.forEach(take); else if (v.kind === 'note') { ids.add(v.id); t = t === null ? v.time.t : Math.max(t, v.time.t); } else if (v.kind === 'point') { ids.add(v.note.id); t = t === null ? v.time.t : Math.max(t, v.time.t); } else if (v.kind === 'event') { evs.add(v.id); t = t === null ? v.time.t : Math.max(t, v.time.t); } else if (v instanceof Tm) { t = t === null ? v.t : t; for (const n of c.at(v)) ids.add(n.id); } };
    if (r.mark) for (const m of r.mark) take(m.f(e)); else for (const [s] of r.names) take(e[s]);
    if (r.at) { const v = r.at.f(e); if (v instanceof Tm) t = v.t; else if (v?.time) t = v.time.t; }
    run.count[run.k]++; run.out.push({ sev: r.sev, msg: String(r.msg.f(e)).slice(0, 400), t: t ?? 0, ids: [...ids], evs: [...evs], rule: run.k });
  };
  // いちばん外側のくり返しだけ、途中で止まれるようにする
  if (first < 0) { go(0); return; } for (let k = 0; k < first; k++) { const q = C[k]; if (q.k === 'let') e[q.a] = q.x.f(e); else if (q.k === 'when') { if (!truthy(q.x.f(e))) return; } else if (truthy(q.x.f(e))) return; }
  const q = C[first]; if (q.k === 'each') { const L = q.L ? q.L.f(e) : c.notes; if (!Array.isArray(L)) return; for (const v of L) { if (++H.n > H.max) throw new RuleStop('時間がかかりすぎるので、途中で止めました。条件を減らしてください。'); e[q.a] = v; go(first + 1); yield; } } else { const N = c.notes, w = q.w ? q.w.f(e) : null; for (let i = 0; i < N.length; i++) { pair(q, N, i, w, first); yield; } }
}
/** 1回で最後まで動かす(試験用)。 */
export function runAll(prog, c, o) { const r = new Run(prog, c, o); while (!r.step(1e9)); return r; }
