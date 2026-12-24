// 配置ルールを書く欄。CodeMirror に、色分け・候補・説明・間違いの印を付ける。大きいので、開いたときに読み込む。
import { KEYWORDS, compile, probe, tyName } from './lang.js';
import { CONSTS, FUNCS, PROPS, UNITS_DOC, WORDS } from './lib.js';
import { SAMPLES } from './presets.js';

let CM = null; export const loadCM = () => (CM ? Promise.resolve(CM) : import('../vendor/codemirror.js').then((m) => (CM = m)));
const SEV = { error: 'sevE', warn: 'sevW', info: 'sevI' }, CTL = new Set(['for', 'within', 'when', 'unless', 'mark', 'at', 'if', 'then', 'else']), DEF = new Set(['let', 'fn']), OPW = new Set(['and', 'or', 'not', 'in']), ATM = new Set(['true', 'false', 'none']);
const WORD = /[\p{L}_][\p{L}\p{N}_]*/u, UNIT = /^(ミリ秒|小節|ms|sec|s|秒|beats|beat|拍|bars|bar|分)(?![A-Za-z0-9_])/;

/** 色分け。文字の中の { } は、式として色を付ける。 */
const stream = {
  name: 'rules', startState: () => ({ q: '', st: [], num: false, dot: false }), copyState: (s) => ({ ...s, st: s.st.slice() }), languageData: { commentTokens: { line: '//' }, closeBrackets: { brackets: ['(', '[', '{', '"'] }, wordChars: '_' },
  token(s, z) {
    if (s.sol() && !z.st.length) z.q = ''; if (z.q) { if (s.peek() === z.q) { s.next(); z.q = ''; return 'string'; } while (!s.eol()) { const c = s.peek(); if (c === '{') { if (s.pos > s.start) return 'string'; s.next(); z.st.push(z.q); z.q = ''; return 'tmpl'; } if (c === z.q) break; s.next(); if (c === '\\') s.next(); } if (s.eol()) { z.q = ''; } return 'string'; }
    if (s.eatSpace()) return null; if (s.sol()) z.st = []; const num = z.num, dot = z.dot; z.num = z.dot = false;
    if (s.match('//') || s.peek() === '#') { s.skipToEnd(); return 'comment'; } if (s.match(/^(\d+\.?\d*|\.\d+)(\s*\/\s*\d+(?=\s*(beat|拍|bar|小節)))?/)) { z.num = true; return 'number'; } if (num && s.match(UNIT)) return 'unit';
    const c = s.peek(); if (c === '"' || c === "'" || c === '「') { s.next(); z.q = c === '「' ? '」' : c; return 'string'; } if (c === '}' && z.st.length) { s.next(); z.q = z.st.pop(); return 'tmpl'; }
    const m = s.match(WORD); if (m) { const w = m[0]; if (dot) return 'prop'; if (SEV[w]) return SEV[w]; if (CTL.has(w) && !(w === 'at' && s.peek() === '(')) return 'ctl'; if (DEF.has(w)) return 'def'; if (OPW.has(w)) return 'opw'; if (ATM.has(w)) return 'atm'; if (s.match(/^\s*\(/, false)) return 'fun'; if (CONSTS[w]) return 'cst'; return 'nam'; }
    s.next(); if (c === '.') { z.dot = true; return 'pun'; } return '()[]{},'.includes(c) ? 'pun' : 'opr';
  },
};
const COL = { sevE: '#ff8080', sevW: '#ffc552', sevI: '#74c7ff', ctl: '#cfa3ff', def: '#cfa3ff', opw: '#ff9fd2', atm: '#ffb58a', number: '#ffd98a', unit: '#ffb86b', string: '#a4e8ae', tmpl: '#ffd54a', prop: '#8ee6df', fun: '#86d6ff', cst: '#ffcf7d', nam: '#ffffff', pun: '#a9b4de', opr: '#ff9fd2', comment: '#8791bd' };

const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
/** 説明の吹き出し。 */
const card = (sig, doc, ex, ty) => { const d = document.createElement('div'); d.className = 'rdoc'; d.innerHTML = `<b>${esc(sig)}</b>${ty ? `<i>${esc(ty)}</i>` : ''}<p>${esc(doc)}</p>${ex ? `<code>${esc(ex)}</code>` : ''}`; return d; };
const propDoc = (k, of) => { const t = of && (of.list ? 'list' : of), T = t && PROPS[t] ? [t] : Object.keys(PROPS); for (const q of T) if (PROPS[q][k]) return { p: PROPS[q][k], q }; return null; };
/** カーソルの所の言葉の説明。 */
export function docAt(src, a, b) {
  const w = src.slice(a, b), dot = src[a - 1] === '.'; if (dot) { const r = probe(src, a, b), f = propDoc(w, r?.of); return f ? card(`.${w}`, f.p.doc, '', `${tyName(f.q === 'list' ? { list: 'any' } : f.q)}の情報 / ${tyName(typeof f.p.ty === 'function' ? 'any' : f.p.ty)}`) : null; }
  const F = FUNCS[w]; if (F && /^\s*\(/.test(src.slice(b, b + 3))) return card(F.sig, F.doc, F.ex, typeof F.ret === 'string' || F.ret?.list ? tyName(F.ret) : ''); if (WORDS[w]) return card(WORDS[w][0], WORDS[w][1]); if (F) return card(F.sig, F.doc, F.ex); if (CONSTS[w]) return card(w, CONSTS[w].doc, '', tyName(CONSTS[w].ty));
  const r = probe(src, a, b), v = r?.names?.find((q) => q[0] === w); if (v) return card(w, 'このルールで名前を付けたもの', '', tyName(v[1])); const g = r?.globals?.find((q) => q[0] === w); return g ? card(g[1].fn ? `${w}(${g[1].fn.join(', ')})` : w, g[1].fn ? '自分で作った関数' : '自分で名前を付けた値', '', g[1].fn ? '' : tyName(g[1])) : null;
}

/**
 * 欄を作る。o: {doc, readOnly, onChange(文), onCursor({line, col, sel}), onDiag(間違いの一覧), names():{types, names, specs, layers} 文字の候補}
 */
export async function createCode(host, o) {
  const C = await loadCM(), { EditorView, EditorState, Decoration } = C, T = C.tags, tbl = { sevE: T.deleted, sevW: T.changed, sevI: T.inserted, ctl: T.controlKeyword, def: T.definitionKeyword, opw: T.operatorKeyword, atm: T.atom, number: T.number, unit: T.unit, string: T.string, tmpl: T.special(T.string), prop: T.propertyName, fun: T.function(T.variableName), cst: T.standard(T.name), nam: T.variableName, pun: T.punctuation, opr: T.operator, comment: T.comment };
  const lang = C.StreamLanguage.define({ ...stream, tokenTable: tbl }), hl = C.HighlightStyle.define(Object.entries(tbl).map(([k, tag]) => ({ tag, color: COL[k], ...(/^sev|ctl|def/.test(k) ? { fontWeight: '700' } : {}) })));
  const S = C.snippetCompletion, opt = (label, detail, info, x = {}) => ({ label, detail, info: () => info, ...x });
  const HEADS = [S('error "${出す文}"\n  for ${a}\n  when ${条件}', { label: 'error', detail: 'エラーのルール', type: 'keyword', boost: 9, info: () => card(...WORDS.error) }), S('error "${出す文}"\n  for ${a}, ${b} within ${1拍}\n  when ${条件}', { label: 'error 2つの組', detail: '近くの2つを比べる', type: 'keyword', boost: 8 }), S('warn "${出す文}"\n  for ${a}\n  when ${条件}', { label: 'warn', detail: '注意のルール', type: 'keyword', boost: 7, info: () => card(...WORDS.warn) }), S('info "${出す文}"\n  for ${a}\n  when ${条件}', { label: 'info', detail: 'お知らせのルール', type: 'keyword', boost: 6, info: () => card(...WORDS.info) }), S('let ${名前} = ${60ms}', { label: 'let', detail: '値に名前を付ける', type: 'keyword', boost: 5, info: () => card(...WORDS.let) }), S('fn ${名前}(${n}) = ${式}', { label: 'fn', detail: '関数を作る', type: 'keyword', boost: 4, info: () => card(...WORDS.fn) }), ...SAMPLES.map(([n, d, t]) => ({ label: '見本: ' + n, detail: d, type: 'text', apply: t, boost: -9 }))];
  const fnOpts = Object.entries(FUNCS).map(([k, f]) => opt(k, f.sig.replace(/^\w+/, ''), card(f.sig, f.doc, f.ex), { type: 'function', apply: (v, c, a, b) => { const has = v.state.sliceDoc(b, b + 1) === '('; v.dispatch({ changes: { from: a, to: b, insert: k + (has ? '' : '()') }, selection: { anchor: a + k.length + 1 } }); } }));
  const kw = (L) => L.map((k) => opt(k, '', card(...WORDS[k]), { type: 'keyword', apply: k + (['true', 'false', 'none'].includes(k) ? '' : ' ') }));
  const complete = (c) => {
    const src = c.state.doc.toString(), line = c.state.doc.lineAt(c.pos), bef = line.text.slice(0, c.pos - line.from), m = /[\p{L}\p{N}_]*$/u.exec(bef), from = c.pos - m[0].length; if (/\/\/|^\s*#/.test(bef.replace(/"[^"]*"/g, ''))) return null;
    const q = /\.(type|name|spec|layerName|head|tail)\s*(?:==|!=|in\s*\[(?:[^\]]*,)?)\s*"([^"]*)$/.exec(bef); if (q) { const N = o.names?.() || {}, L = { type: N.types, name: N.names, head: N.names, tail: N.names, spec: N.specs, layerName: N.layers }[q[1]] || []; return { from: c.pos - q[2].length, options: L.map(([v, d]) => ({ label: v, detail: d || '', type: 'constant' })) }; }
    if (/difficulty\s*(==|!=)\s*"[^"]*$/.test(bef)) return { from, options: ['EASY', 'NORMAL', 'HARD', 'EXPERT', 'MASTER', 'EXTRA'].map((v) => ({ label: v, type: 'constant' })) };
    let inStr = false, dep = 0; for (let i = 0; i < bef.length - m[0].length; i++) { const h = bef[i]; if (!dep && h === '"') inStr = !inStr; else if (inStr && h === '{') dep++; else if (dep && h === '}') dep--; } if (inStr && !dep) return null;
    if (src[from - 1] === '.') { if (/\d\.$/.test(src.slice(Math.max(0, from - 2), from))) return null; const r = probe(src, from, c.pos), of = r?.of, k = of && of !== 'any' && of !== 'none' ? (of.list ? 'list' : of) : null, L = k && PROPS[k] ? [k] : ['note', 'time', 'dur', 'point', 'event', 'list']; const seen = new Set(); return { from, options: L.flatMap((t) => Object.entries(PROPS[t] || {}).filter(([n]) => !seen.has(n) && seen.add(n)).map(([n, p], i) => opt(n, tyName(typeof p.ty === 'function' ? 'any' : p.ty), card('.' + n, p.doc, '', tyName(t === 'list' ? { list: 'any' } : t) + 'の情報'), { type: 'property', boost: 60 - i }))), validFor: /^[\p{L}\p{N}_]*$/u }; }
    if (!m[0] && !c.explicit) return null; if (/^\d/.test(m[0])) return null; const top = from === line.from || (/^\s*$/.test(bef.slice(0, from - line.from)) && !/\S/.test(src.slice(0, line.from).split('\n').at(-2) || '')); if (top) return { from, options: HEADS, validFor: /^[\p{L}\p{N}_]*$/u };
    const r = probe(src, from, c.pos), vars = (r?.names || []).map(([n, t]) => ({ label: n, detail: tyName(t), type: 'variable', boost: 90 })), gl = (r?.globals || []).map(([n, t]) => ({ label: n, detail: t.fn ? `(${t.fn.join(', ')}) 自作の関数` : tyName(t), type: t.fn ? 'function' : 'variable', boost: 80, ...(t.fn ? { apply: n + '(' } : {}) })), start = /^\s*$/.test(bef.slice(0, from - line.from));
    if (start) return { from, options: [...kw(['for', 'when', 'unless', 'let', 'mark', 'at']).map((k, i) => ({ ...k, boost: 99 - i })), ...HEADS.map((h) => ({ ...h, boost: 0 }))], validFor: /^[\p{L}\p{N}_]*$/u };
    return { from, options: [...vars, ...gl, ...Object.entries(CONSTS).map(([n, v]) => opt(n, tyName(v.ty), card(n, v.doc, '', tyName(v.ty)), { type: 'constant', boost: 30 })), ...fnOpts, ...kw(KEYWORDS.filter((k) => WORDS[k] && !['error', 'warn', 'info', 'fn'].includes(k)))], validFor: /^[\p{L}\p{N}_]*$/u };
  };
  const hover = C.hoverTooltip((view, pos) => { const L = view.state.doc.lineAt(pos), re = /[\p{L}_][\p{L}\p{N}_]*/gu; let m; while ((m = re.exec(L.text))) { const a = L.from + m.index, b = a + m[0].length; if (pos < a) break; if (pos <= b) { const d = docAt(view.state.doc.toString(), a, b); return d ? { pos: a, end: b, above: true, create: () => ({ dom: d }) } : null; } } return null; }, { hoverTime: 260 });
  const lab = C.StateEffect.define(), labels = C.StateField.define({ create: () => Decoration.none, update(v, tr) { v = v.map(tr.changes); for (const e of tr.effects) if (e.is(lab)) v = Decoration.set(e.value.filter((x) => x.line <= tr.state.doc.lines).map((x) => Decoration.widget({ side: 1, widget: new Lab(x) }).range(tr.state.doc.line(x.line).to)), true); return v; }, provide: (f) => EditorView.decorations.from(f) });
  class Lab extends C.WidgetType { constructor(x) { super(); this.x = x; } eq(q) { return q.x.n === this.x.n && q.x.sev === this.x.sev; } toDOM() { const s = document.createElement('span'); s.className = 'rlab ' + this.x.sev + (this.x.n ? '' : ' zero'); s.textContent = this.x.n ? `${this.x.n}${this.x.more ? '以上' : ''}か所` : 'なし'; return s; } }
  const fold = C.foldService.of((st, from, to) => { const L = st.doc.lineAt(from); if (!/^\S/.test(L.text) || /^(\/\/|#)/.test(L.text)) return null; let e = L.number; while (e < st.doc.lines && /^\s+\S/.test(st.doc.line(e + 1).text)) e++; return e > L.number ? { from: L.to, to: st.doc.line(e).to } : null; });
  const indent = C.indentService.of((cx, pos) => { const L = cx.state.doc.lineAt(pos), p = L.text.slice(0, pos - L.from) || (L.number > 1 ? cx.state.doc.line(L.number - 1).text : ''); return /^(error|warn|info)\b/.test(p) ? 2 : /^\s*/.exec(p)[0].length; });
  let tm = 0; const check = (v) => { const src = v.state.doc.toString(), e = compile(src).errs; o.onDiag?.(e); show(v, e); };
  let run = []; const show = (v, e) => { v._e = e; const n = v.state.doc.length, f = (x) => { const a = Math.min(x.a, n); return { from: a, to: Math.min(Math.max(x.b, a), n), severity: x.sev === 'warn' ? 'warning' : 'error', message: x.m }; }; v.dispatch(C.setDiagnostics(v.state, [...e, ...run].map(f).sort((a, b) => a.from - b.from))); };
  const ro = new C.Compartment(), view = new EditorView({
    parent: host, state: EditorState.create({
      doc: o.doc || '', extensions: [C.lineNumbers(), C.highlightActiveLineGutter(), C.highlightSpecialChars(), C.history(), C.foldGutter({ openText: '▾', closedText: '▸' }), C.drawSelection(), C.dropCursor(), EditorState.allowMultipleSelections.of(true), C.indentOnInput(), C.bracketMatching(), C.closeBrackets(), C.rectangularSelection(), C.crosshairCursor(), C.highlightActiveLine(), C.highlightSelectionMatches(), C.search({ top: true }), C.lintGutter(), lang, C.syntaxHighlighting(hl), fold, indent, C.indentUnit.of('  '), EditorState.tabSize.of(2), hover, labels, C.tooltips({ position: 'fixed' }),
        C.autocompletion({ override: [complete], maxRenderedOptions: 80, icons: true }), C.keymap.of([...C.closeBracketsKeymap, ...C.defaultKeymap, ...C.searchKeymap, ...C.historyKeymap, ...C.foldKeymap, ...C.completionKeymap, ...C.lintKeymap, C.indentWithTab]), EditorView.contentAttributes.of({ 'aria-label': '配置ルール', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false' }), ro.of([EditorState.readOnly.of(!!o.readOnly), EditorView.editable.of(!o.readOnly)]),
        EditorState.phrases.of({ Find: 'さがす', Replace: '置き換え', next: '次へ', previous: '前へ', all: '全部', 'match case': '大文字と小文字を区別', 'by word': '単語だけ', regexp: '正規表現', replace: '置き換える', 'replace all': '全部置き換える', close: '閉じる', 'Go to line': '行へ移動', go: '移動', 'Folded lines': 'たたんだ行', 'current match': '今の場所', 'replaced $ matches': '$か所を置き換えました', 'on line': '行', 'No diagnostics': '間違いはありません', Diagnostics: '間違い', 'Unfolded lines': '開いた行', 'Fold line': '行をたたむ', 'Unfold line': '行を開く', 'folded code': 'たたんだ所', unfold: '開く', Completions: '候補' }),
        EditorView.updateListener.of((u) => { if (u.docChanged) { clearTimeout(tm); tm = setTimeout(() => check(view), 140); o.onChange?.(u.state.doc.toString()); } if (u.docChanged || u.selectionSet) cur(u.state); if (u.docChanged || u.geometryChanged || u.viewportChanged) o.onView?.(); }), EditorView.theme({}, { dark: true })],
    }),
  });
  const cur = (st) => { const s = st.selection.main, L = st.doc.lineAt(s.head); o.onCursor?.({ line: L.number, col: s.head - L.from + 1, sel: Math.abs(s.to - s.from), n: st.selection.ranges.length }); };
  view.scrollDOM.addEventListener('scroll', () => o.onView?.(), { passive: true }); check(view); cur(view.state);
  return {
    view, C, text: () => view.state.doc.toString(), focus: () => view.focus(), destroy: () => { clearTimeout(tm); view.destroy(); }, set(t) { view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: t } }); },
    /** 今の所に入れる。\u0001 があれば、そこにカーソルを置く。 */
    insert(t) { const i = t.indexOf('\u0001'), s = t.replace('\u0001', ''), r = view.state.selection.main; view.dispatch({ changes: { from: r.from, to: r.to, insert: s }, selection: { anchor: r.from + (i < 0 ? s.length : i) }, scrollIntoView: true, userEvent: 'input' }); view.focus(); },
    append(t) { const n = view.state.doc.length, s = view.state.doc.toString(), pre = s && !s.endsWith('\n\n') ? (s.endsWith('\n') ? '\n' : '\n\n') : ''; view.dispatch({ changes: { from: n, insert: pre + t + '\n' }, selection: { anchor: n + pre.length }, effects: EditorView.scrollIntoView(n + pre.length, { y: 'center' }) }); view.focus(); },
    goto(a) { const p = Math.min(a, view.state.doc.length); view.dispatch({ selection: { anchor: p }, effects: EditorView.scrollIntoView(p, { y: 'center' }) }); view.focus(); },
    labels(L) { view.dispatch({ effects: lab.of(L) }); }, runtime(e) { if (JSON.stringify(e) === JSON.stringify(run)) return; run = e; show(view, view._e || []); }, cmd: (k) => { C[k]?.(view); view.focus(); }, readOnly(v) { view.dispatch({ effects: ro.reconfigure([EditorState.readOnly.of(v), EditorView.editable.of(!v)]) }); },
  };
}
export { COL, UNITS_DOC };
