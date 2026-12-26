// 音ゲー仕様(Spec)のデータ定義。ここにある既定値に、保存された差分を重ねて使う。
import { clamp, clone, isNum, merge, uid } from '../core/util.js';
import { normG } from '../core/grad.js';

export const SPEC_V = 1;
export const COLORS = { c: '#00b4f0', m: '#ff2e93', y: '#ffe500', g: '#1fd67a', r: '#ff3b1f', b: '#5a4bff', k: '#000000', w: '#ffffff' };

export const D_TIERS = [
  { id: 'just', name: 'JUST', color: '#ffffff', early: 28, late: 28, score: 1, combo: true, life: 0.5 },
  { id: 'perfect', name: 'PERFECT', color: '#ffe93b', early: 50, late: 50, score: 0.98, combo: true, life: 0.4 },
  { id: 'great', name: 'GREAT', color: '#ff4fa8', early: 85, late: 85, score: 0.7, combo: true, life: 0.1 },
  { id: 'good', name: 'GOOD', color: '#35d6ff', early: 120, late: 120, score: 0.4, combo: true, life: 0 },
  { id: 'miss', name: 'MISS', color: '#8a8f99', early: 0, late: 0, score: 0, combo: false, life: -8 },
];

export const D_STAGE = {
  kind: 'plane', lanes: 12, snap: 1, div: 2, weights: [], colors: [],
  width: 0.76, widthP: 0.98, ratio: 1.15, judgeY: 0.8, judgeYP: 0.8, len: 0.92, persp: 6, flow: 'down', noteH: 0.05,
  ringR: 0.4, ringStart: -90, ringSweep: 360, ringFlow: 'out',
  cols: 4, gap: 0.08, scanBeats: 4,
  touch: 'line', reach: 0,
  lines: [{ name: 'メイン', x: 0, y: 0, rot: 0, scale: 1, alpha: 1 }],
};
export const D_LINE = D_STAGE.lines[0];

export const D_NOTE = {
  id: '', name: '新しいノーツ', help: '', long: false,
  trig: 'press', dir: 'any', dirRule: 'free', fingers: 1,
  win: 1, winCustom: null, best: false, area: null,
  w: 3, weight: 1, life: 1, combo: true,
  hold: 'follow', tick: 0.5, tickWeight: 0.2, grace: 120, tail: 'keep', tailDir: 'any', tailWin: 2, bodyArea: 0.7, relay: true, mashRate: 8, headAs: '', tailAs: '',
  look: {
    shape: 'bar', surf: 'gloss', color: '#23c8ff', color2: '', h: 1, round: 0.35, edge: 0.85, core: 'line', glow: 0.5, icon: 'none', img: null, iconS: 1, coreS: 1, relayS: 1,
    body: { color: '', alpha: 0.42, edge: 0.9, w: 1, style: 'flat', color2: '', alpha2: null }, relay: 'diamond', tail: 'bar', // color2・alpha2: 終わりの色と濃さ(空なら始まりと同じ)
  },
  se: 'tap', seTail: 'release', seTick: 'tick', fx: 'burst', fxSize: 1,
  move: { x: '', y: '', s: '', r: '', a: '' },
};
/** ノーツの動きの式で使える変数。 */
export const MOVE_VARS = ['d', 't', 'b', 'x', 'w', 'i', 'now', 'beat', 'r', 'v'];
export const MOVE_VAR_HELP = [
  ['d', '判定線までの距離。出現=1、判定線=0'], ['t', '判定までの残り秒'], ['b', '判定までの残り拍'], ['x', 'ノーツのレーン位置'], ['w', 'ノーツの幅'],
  ['i', 'ノーツの通し番号'], ['now', '曲の現在秒'], ['beat', '曲の現在拍'], ['r', 'ノーツごとの乱数(0〜1)'], ['v', 'ノーツの個別値'],
];

export const D_EVENT = {
  id: '', name: '新しいギミック', color: '#ff2e93', mode: 'set', len: 0, ease: 'linear', text: false,
  params: [{ id: 'v', name: '値', def: 1, min: 0, max: 2, step: 0.01 }],
  outs: [{ target: 'scroll', op: 'mul', expr: 'v' }],
};
/** ギミックの式で使える変数(自分で作ったパラメータに加えて)。 */
export const EVENT_VARS = ['p', 't', 'b', 'from'];
export const EVENT_VAR_HELP = [['p', '進み具合(0→1)'], ['t', '始まってからの秒'], ['b', '始まってからの拍'], ['from', '直前の値']];

export const D_SPEC = {
  format: 'otograph.spec', v: SPEC_V, id: '', name: '新しい仕様', author: '', note: '',
  stage: D_STAGE,
  judge: { tiers: D_TIERS, pick: 'combo', area: 0.5, ghost: 'none' },
  notes: [], events: [],
  score: { max: 1000000, comboRate: 0, ranks: [{ name: 'S+', at: 0.99 }, { name: 'S', at: 0.97 }, { name: 'A', at: 0.92 }, { name: 'B', at: 0.85 }, { name: 'C', at: 0.7 }, { name: 'D', at: 0 }] },
  life: { on: true, max: 100, init: 100, clear: 1, dead: 'go' },
  look: {
    theme: 'light', bg: 'gate', bgImg: null, bright: 0.6, c1: '#2f9bff', c2: '#ff4f93', c3: '#ffd21f',
    lane: '#050814', laneA: 0.8, divA: 0.16, rail: '#ffffff', line: '#ffffff', lineStyle: 'bar', beam: 0.6, sim: true, barline: true, marks: true, gap: 1,
  },
  hud: { comboX: 0.5, comboY: 0.36, comboS: 1, judgeX: 0.5, judgeY: 0.6, judgeS: 1, judgeAt: 'fixed', score: true, life: true, fastSlow: true, font: 'auto', judgeFx: 'pop' },
  speed: { def: 10, base: 5, bpm: false },
  keys: [], keyFlick: true,
  sounds: [], rules: '',
};

const HEX = /^#[0-9a-f]{6}$/i;
const hex = (v, d) => (typeof v === 'string' && HEX.test(v) ? v : d);
const num = (v, d, a = -1e9, b = 1e9) => (isNum(v) ? clamp(v, a, b) : d);
const str = (v, d = '', n = 200) => (typeof v === 'string' ? v.slice(0, n) : d);
const oneOf = (v, list, d) => (list.includes(v) ? v : d);
export const dataUrl = (v, kind) => (typeof v === 'string' && v.startsWith(`data:${kind}/`) && !v.startsWith('data:image/svg') ? v : null);

/** 譜面だけが持つ特別な演出。#spec=途中で別の仕様に変える、#rev=指定した区間を逆走で見せる */
export const SPEC_EV = '#spec', REV_EV = '#rev';
/** 仕様が変わるときの見せ方。 */
export const SPEC_FX = [['morph', '変形する'], ['slide', '横へ流れる'], ['zoom', '奥から迫る'], ['flip', '裏返る'], ['drop', '落ちて入れ替わる'], ['spin', '回りながら'], ['glitch', 'ノイズで切り替わる'], ['cut', '一瞬で']];
/** 長いノーツの始点・終点を変えるときの特別な値。なし / 種類どおり。それ以外はノーツ種類の id。 */
export const END_NONE = '-', END_SELF = '=';
export const LAYER_COLORS = ['#7fb2ff', '#ff8fb3', '#ffd45e', '#6fe3a5', '#c79bff', '#ff9d5c', '#5fdcec', '#d6e36b'];
export const normLayer = (l, i) => ({ name: str(l?.name, i ? `レイヤー${i + 1}` : 'メイン', 30) || `レイヤー${i + 1}`, ...(hex(l?.color, '') ? { color: l.color } : {}), ...(isNum(l?.alpha) && l.alpha !== 1 ? { alpha: clamp(l.alpha, 0, 1) } : {}), ...(isNum(l?.speed) && l.speed !== 1 ? { speed: clamp(l.speed, -10, 10) } : {}), ...(l?.over ? { over: true } : {}), ...(l?.hide ? { hide: true } : {}), ...(l?.lock ? { lock: true } : {}) });
export const layerColor = (l, i) => l?.color || LAYER_COLORS[i % LAYER_COLORS.length];

/** 中継点の種類。なし=見える中継点、hide=見えないが判定はある、shape=曲げるだけで判定しない、on=道のりを変えずに線の上へ乗せる */
export const RELAYS = ['hide', 'shape', 'on'];
export const TRIGS = ['press', 'touch', 'release', 'flick', 'avoid', 'none'];
export const SHAPES = ['bar', 'block', 'pill', 'slab', 'blade', 'cut', 'circle', 'ring', 'square', 'diamond', 'hex', 'tri', 'star', 'heart', 'plus', 'moon', 'flower', 'gear', 'drop', 'arrow', 'img'];
export const SHAPE_NAMES = ['横長のバー', '厚いブロック', '丸い帯', '斜めの帯', 'とがった帯', '角を落とした帯', '円', '輪', '四角', 'ひし形', '六角形', '三角', '星', 'ハート', '十字', '三日月', '花', '歯車', 'しずく', '矢印', '画像'];
/** 表面の質感。 */
export const SURFS = [['gloss', 'つや'], ['flat', '無地'], ['glass', 'ガラス'], ['metal', '金属'], ['neon', 'ネオン管'], ['candy', 'しましま'], ['gem', '宝石'], ['pixel', 'ドット絵'], ['holo', '虹色']];
export const CORES = [['none', 'なし'], ['line', '線'], ['ends', '両端の印'], ['split', '中央の切れ目'], ['dot', '点'], ['double', '2つの点'], ['diamond', 'ひし形'], ['star', '星'], ['tri', '三角'], ['ring', '輪'], ['cross', 'バツ'], ['plates', '3色の線']];
export const BODIES = [['flat', '無地'], ['core', '中心が明るい'], ['edge', 'ふちが明るい'], ['flow', '光が流れる'], ['chev', '矢羽根が流れる'], ['wave', '波がからむ'], ['stripe', 'しま'], ['grid', '格子'], ['block', 'モザイク'], ['dots', '網点']];
export const RELAY_LOOKS = [['diamond', 'ひし形'], ['bar', '横棒'], ['star', '星'], ['ring', '輪'], ['dot', '点'], ['none', 'なし']];
/** 判定・コンボ・点数の書体。 */
export const FONTS = [['auto', '画面のデザインに合わせる'], ['M PLUS 2', 'M PLUS 2(基本の書体)'], ['Kanit', '太い斜体'], ['BarlowC', '細長い斜体'], ['Exo2', '近未来の斜体'], ['SairaC', '細長い角'], ['Titil', '太い角丸'], ['Oxanium', '角ばった電子'], ['Chakra', '機材の表示'], ['Goldman', '横長の近未来'], ['Squada', '縦長の細字'], ['Marcellus', '碑文'], ['BodoniM', '細い飾り文字'], ['SM', '明朝'], ['WD', '細長いゴシック']];
export const JUDGE_FX = [['pop', 'はずむ'], ['slide', '横から入る'], ['stamp', '押しつける'], ['split', '色がずれる'], ['glow', '光る'], ['outline', 'ふちどり']];

export function normNote(n) {
  const r = merge(D_NOTE, n);
  r.id = str(r.id, '', 40) || uid('n');
  r.name = str(r.name, 'ノーツ', 40); r.help = str(r.help, '', 80);
  r.trig = oneOf(r.trig, TRIGS, 'press');
  r.win = num(r.win, 1, 0.1, 10); r.tailWin = num(r.tailWin, 2, 0.1, 10);
  r.w = num(r.w, 1, 0.1, 64); r.fingers = Math.round(num(r.fingers, 1, 1, 10));
  r.weight = num(r.weight, 1, 0, 100); r.tickWeight = num(r.tickWeight, 0.2, 0, 100); r.life = num(r.life, 1, 0, 100);
  r.tick = num(r.tick, 0.5, 0, 64); r.grace = num(r.grace, 120, 0, 2000); r.mashRate = num(r.mashRate, 8, 0.5, 40);
  r.area = isNum(r.area) ? clamp(r.area, 0, 64) : null; r.bodyArea = num(r.bodyArea, 0.7, 0, 64);
  r.look.shape = oneOf(r.look.shape, SHAPES, 'bar'); r.look.surf = oneOf(r.look.surf, SURFS.map((q) => q[0]), 'gloss');
  r.look.color = hex(r.look.color, '#23c8ff'); r.look.color2 = hex(r.look.color2, ''); r.look.img = dataUrl(r.look.img, 'image');
  r.look.body.color = hex(r.look.body.color, ''); r.look.body.color2 = hex(r.look.body.color2, ''); r.look.body.alpha = num(r.look.body.alpha, 0.42, 0, 1); r.look.body.alpha2 = isNum(r.look.body.alpha2) ? clamp(r.look.body.alpha2, 0, 1) : null;
  for (const k of ['h', 'glow', 'edge', 'round', 'iconS', 'coreS', 'relayS']) r.look[k] = num(r.look[k], D_NOTE.look[k], 0, 10);
  r.headAs = str(r.headAs, '', 40); r.tailAs = str(r.tailAs, '', 40);
  r.fxSize = num(r.fxSize, 1, 0, 5);
  for (const k of Object.keys(D_NOTE.move)) r.move[k] = str(r.move[k], '', 600);
  if (r.winCustom && typeof r.winCustom === 'object') {
    const w = {};
    for (const [k, v] of Object.entries(r.winCustom)) if (Array.isArray(v)) w[k] = [num(v[0], 50, 0, 1000), num(v[1], 50, 0, 1000)];
    r.winCustom = w;
  } else r.winCustom = null;
  return r;
}
/** ノーツの取り方を、遊ぶ人向けの短い言葉にする。仕様を作った人が書いた説明があれば、それを使う。 */
export function howTo(n, auto) {
  if (n.help && !auto) return n.help;
  const one = { press: n.fingers > 1 ? `重なった瞬間に、${n.fingers}本の指で押す` : n.best ? '重なった瞬間に押す。少しずれても最高判定' : '重なった瞬間に押す', touch: '重なるときに、指が触れていればよい', flick: '触れて、はじく', release: '押しておいて、重なった瞬間に離す', avoid: '触れないように避ける', none: '飾りなので、叩かなくてよい' }[n.trig];
  if (!n.long || n.trig === 'none' || n.trig === 'avoid') return one;
  const a = { press: n.fingers > 1 ? `${n.fingers}本の指で押す` : '押す', touch: '触れる', flick: 'はじく', release: '離す' }[n.trig], b = { follow: '道をなぞる', press: '押し続ける', mash: '終わるまで連打する' }[n.hold], c = n.hold === 'follow' || n.hold === 'press' ? { release: '終わりで離す', flick: '終わりではじく' }[n.tail] : '';
  return [a, b, c].filter(Boolean).join(' → ');
}
export function normEvent(e) {
  const r = merge(D_EVENT, e);
  r.id = str(r.id, '', 40) || uid('e'); r.name = str(r.name, 'ギミック', 40); r.color = hex(r.color, '#ff2e93');
  r.mode = oneOf(r.mode, ['set', 'pulse'], 'set'); r.len = num(r.len, 0, 0, 256);
  r.params = (Array.isArray(r.params) ? r.params : []).slice(0, 12).map((p) => ({ id: (str(p.id, 'v', 12).toLowerCase().replace(/[^a-z0-9_]/g, '') || 'v'), name: str(p.name, '値', 30), def: num(p.def, 0), min: num(p.min, 0), max: num(p.max, 1), step: num(p.step, 0.01, 0.0001, 100) }));
  r.outs = (Array.isArray(r.outs) ? r.outs : []).slice(0, 12).map((o) => ({ target: str(o.target, 'scroll', 30), op: oneOf(o.op, ['mul', 'add'], 'mul'), expr: str(o.expr, 'v', 600) }));
  return r;
}
export function normSpec(s) {
  const r = merge(D_SPEC, s);
  r.format = 'otograph.spec'; r.v = SPEC_V;
  r.id = str(r.id, '', 60) || uid('s'); r.name = str(r.name, '仕様', 60) || '仕様'; r.note = str(r.note, '', 2000); r.author = str(r.author, '', 60);
  const st = r.stage;
  st.kind = oneOf(st.kind, ['plane', 'ring', 'panel', 'scan'], 'plane');
  st.lanes = Math.round(num(st.lanes, 12, 1, 64)); st.snap = num(st.snap, 1, 0.01, 16); st.div = Math.round(num(st.div, 1, 0, 64));
  st.cols = Math.round(num(st.cols, 4, 1, 16)); st.scanBeats = num(st.scanBeats, 4, 0.25, 64);
  st.persp = num(st.persp, 6, 0, 40); st.width = num(st.width, 0.76, 0.1, 1); st.widthP = num(st.widthP, 0.98, 0.1, 1); st.ratio = num(st.ratio, 1.15, 0.05, 6);
  st.len = num(st.len, 0.92, 0.1, 3); st.judgeY = num(st.judgeY, 0.8, 0.05, 1); st.judgeYP = num(st.judgeYP, 0.8, 0.05, 1); st.noteH = num(st.noteH, 0.05, 0.005, 0.5);
  st.lines = (Array.isArray(st.lines) && st.lines.length ? st.lines : [D_LINE]).slice(0, 16).map((l, i) => ({ name: str(l.name, `ライン${i + 1}`, 30), x: num(l.x, 0, -5, 5), y: num(l.y, 0, -5, 5), rot: num(l.rot, 0, -3600, 3600), scale: num(l.scale, 1, 0.01, 10), alpha: num(l.alpha, 1, 0, 1) }));
  const w = Array.isArray(st.weights) ? st.weights.slice(0, st.lanes).map((v) => num(v, 1, 0.1, 10)) : [];
  st.weights = w.length === st.lanes ? w : [];
  st.colors = Array.isArray(st.colors) ? st.colors.slice(0, 64).map((c) => hex(c, '')) : [];
  const j = r.judge;
  j.tiers = (Array.isArray(j.tiers) && j.tiers.length >= 2 ? j.tiers : clone(D_TIERS)).slice(0, 10).map((t, i, a) => ({
    id: str(t.id, '', 20) || 't' + i, name: str(t.name, 'T' + i, 20), color: hex(t.color, '#ffffff'), early: num(t.early, 50, 0, 2000), late: num(t.late, 50, 0, 2000),
    score: num(t.score, 0, 0, 10), combo: i === a.length - 1 ? !!t.combo : t.combo !== false, life: num(t.life, 0, -1000, 1000),
  }));
  j.area = num(j.area, 0.5, 0, 64);
  r.notes = (Array.isArray(r.notes) ? r.notes : []).slice(0, 100).map(normNote);
  r.events = (Array.isArray(r.events) ? r.events : []).slice(0, 100).map(normEvent);
  const seen = new Set();
  for (const a of [r.notes, r.events]) { seen.clear(); for (const n of a) { while (seen.has(n.id)) n.id += '_'; seen.add(n.id); } }
  if (!r.notes.length) r.notes.push(normNote({ id: 'tap', name: 'タップ' }));
  r.score.max = num(r.score.max, 1e6, 1, 1e9); r.score.comboRate = num(r.score.comboRate, 0, 0, 1);
  r.score.ranks = (Array.isArray(r.score.ranks) && r.score.ranks.length ? r.score.ranks : D_SPEC.score.ranks).slice(0, 20).map((k) => ({ name: str(k.name, '?', 8), at: num(k.at, 0, 0, 10) })).sort((a, b) => b.at - a.at);
  const lf = r.life; lf.max = num(lf.max, 100, 1, 1e6); lf.init = num(lf.init, lf.max, 0, lf.max); lf.clear = num(lf.clear, 1, 0, lf.max); lf.dead = oneOf(lf.dead, ['stop', 'go', 'recover'], 'go');
  for (const k of ['c1', 'c2', 'c3', 'lane', 'rail', 'line']) r.look[k] = hex(r.look[k], D_SPEC.look[k]);
  r.look.bgImg = dataUrl(r.look.bgImg, 'image'); r.look.bright = num(r.look.bright, 0.5, 0, 2); r.look.gap = num(r.look.gap, 1, 0, 6); r.rules = str(r.rules, '', 60000);
  r.sounds = (Array.isArray(r.sounds) ? r.sounds : []).slice(0, 40).map((s2) => ({ id: str(s2.id, uid('snd'), 40), name: str(s2.name, '音', 40), data: dataUrl(s2.data, 'audio') })).filter((s2) => s2.data);
  r.keys = Array.isArray(r.keys) ? r.keys.slice(0, st.lanes).map((k) => (Array.isArray(k) ? k : [k]).filter((c) => typeof c === 'string').map((c) => c.slice(0, 24)).slice(0, 6)) : [];
  r.speed.def = num(r.speed.def, 10, 0.5, 40); r.speed.base = num(r.speed.base, 5, 0.1, 60);
  return r;
}

/** レーン数に合わせたキー割り当ての自動設定。 */
export function autoKeys(n) {
  const K = (s) => s.split(' ').map((c) => (c.length === 1 && /[A-Z]/.test(c) ? 'Key' + c : c));
  const T = {
    1: 'Space', 2: 'F J', 3: 'F Space J', 4: 'D F J K', 5: 'D F Space J K', 6: 'S D F J K L', 7: 'S D F Space J K L', 8: 'A S D F J K L Semicolon', 9: 'A S D F Space J K L Semicolon',
    10: 'Q W E R T Y U I O P', 11: 'A S D F G H J K L Semicolon Quote', 12: 'Q W E R T Y U I O P BracketLeft BracketRight',
  };
  if (T[n]) {
    const base = K(T[n]).map((c) => [c]);
    if (n === 12) K('A S D F G H J K L Semicolon Quote Backslash').forEach((c, i) => base[i].push(c));
    if (n === 2) { base[0].push('KeyD'); base[1].push('KeyK'); }
    return base;
  }
  if (n === 16) return K('Digit1 Digit2 Digit3 Digit4 Q W E R A S D F Z X C V').map((c) => [c]);
  const row = K('Q W E R T Y U I O P A S D F G H J K L Semicolon');
  return Array.from({ length: n }, (_, i) => [row[Math.floor((i * Math.min(row.length, n)) / n)] || 'Space']);
}

// ---- 曲・譜面 ----
export const DIFFS = [
  { name: 'EASY', color: '#1fc46a' }, { name: 'NORMAL', color: '#00b4f0' }, { name: 'HARD', color: '#ffd400' }, { name: 'EXPERT', color: '#ff3b1f' }, { name: 'MASTER', color: '#7a35ff' }, { name: 'EXTRA', color: '#000000' },
];

let seq = 1;
export const nextId = () => seq++;

export function normChart(c = {}) {
  const r = {
    id: str(c.id, '', 60) || uid('c'), name: str(c.name, 'NORMAL', 24) || 'NORMAL', color: hex(c.color, DIFFS.find((d) => d.name === c.name)?.color || '#00b4f0'), level: str(String(c.level ?? '1'), '1', 8), charter: str(c.charter, '', 60),
    specId: str(c.specId, 'std12', 60), offset: num(c.offset, 0, -600, 36000), speed: isNum(c.speed) ? c.speed : null,
    timing: { bpms: (c.timing?.bpms || [{ t: 0, bpm: 120 }]).map((b) => ({ t: Math.max(0, Math.round(num(b.t, 0))), bpm: num(b.bpm, 120, 1, 9999) })), sigs: (c.timing?.sigs || [{ t: 0, n: 4, d: 4 }]).map((s) => ({ t: Math.max(0, Math.round(num(s.t, 0))), n: Math.round(num(s.n, 4, 1, 64)), d: oneOf(s.d, [1, 2, 4, 8, 16, 32], 4) })) },
    layers: (Array.isArray(c.layers) && c.layers.length ? c.layers : [{ name: 'メイン' }]).slice(0, 32).map(normLayer),
    lines: Array.isArray(c.lines) && c.lines.length ? c.lines.slice(0, 16).map((l, i) => ({ name: str(l.name, `ライン${i + 1}`, 30), x: num(l.x, 0), y: num(l.y, 0), rot: num(l.rot, 0), scale: num(l.scale, 1, 0.01, 10), alpha: num(l.alpha, 1, 0, 1) })) : null,
    events: [], notes: [],
  };
  for (const e of Array.isArray(c.events) ? c.events.slice(0, 20000) : []) {
    if (!e || !isNum(e.t)) continue;
    const v = {};
    if (e.v && typeof e.v === 'object') for (const [k, x] of Object.entries(e.v)) if (isNum(x)) v[k] = x; else if (typeof x === 'string') v[k] = x.slice(0, 200);
    if (e.k === SPEC_EV) e.y = e.n = -1; // 仕様の切り替えは、全部のレイヤーに効く
    r.events.push({ i: nextId(), k: str(e.k, 'scroll', 40), t: Math.max(0, Math.round(e.t)), l: Math.max(0, Math.round(num(e.l, 0))), y: Math.round(num(e.y, 0, -1, 31)), n: Math.round(num(e.n, 0, -1, 15)), e: str(e.e, '', 20), v });
  }
  for (const n of Array.isArray(c.notes) ? c.notes.slice(0, 50000) : []) {
    if (!n || !isNum(n.t)) continue;
    const o = { i: nextId(), k: str(n.k, 'tap', 40), t: Math.max(0, Math.round(n.t)), x: num(n.x, 0, -64, 64), w: num(n.w, 1, 0, 64) };
    if (n.n) o.n = Math.round(num(n.n, 0, 0, 15));
    if (n.y) o.y = Math.round(num(n.y, 0, 0, 31));
    if (n.e) o.e = str(n.e, 'linear', 20);
    if (Array.isArray(n.p) && n.p.length) o.p = n.p.slice(0, 2000).map((q) => { const g = normG(q.g); return { t: Math.max(0, Math.round(num(q.t, 0))), x: num(q.x, o.x, -64, 64), w: num(q.w, o.w, 0, 64), ...(q.e ? { e: str(q.e, 'linear', 20) } : {}), ...(RELAYS.includes(q.k) ? { k: q.k } : {}), ...(g ? { g } : {}) }; }).sort((a, b) => a.t - b.t);
    if (o.p?.length && o.p[o.p.length - 1].k) delete o.p[o.p.length - 1].k; // 終わりの点は種類を持たない
    if (o.p) { const g = normG(n.g); if (g) o.g = g; if (typeof n.h === 'string' && n.h) o.h = str(n.h, '', 40); if (typeof n.z === 'string' && n.z) o.z = str(n.z, '', 40); }
    if (n.v && typeof n.v === 'object') { const v = {}; for (const [k, x] of Object.entries(n.v)) if (isNum(x)) v[k] = x; if (Object.keys(v).length) o.v = v; }
    r.notes.push(o);
  }
  r.notes.sort(byTime); r.events.sort(byTime);
  return r;
}
/** この譜面で使う仕様の id。最初の仕様と、途中で変わる先の仕様。 */
export const specIds = (c) => [...new Set([c.specId, ...(c.events || []).filter((e) => e.k === SPEC_EV && e.v?.spec).map((e) => e.v.spec)])];
/** 仕様の id を付け替えた譜面。 */
export const remapSpec = (c, from, to) => (specIds(c).includes(from) ? { ...c, specId: c.specId === from ? to : c.specId, events: c.events.map((e) => (e.k === SPEC_EV && e.v.spec === from ? { ...e, v: { ...e.v, spec: to } } : e)) } : c);
export const byTime = (a, b) => a.t - b.t || (a.x ?? 0) - (b.x ?? 0) || a.i - b.i;

export function normAudio(a = {}) {
  const type = oneOf(a.type, ['youtube', 'file', 'builtin', 'none'], 'none');
  const r = { type, start: num(a.start, 0, 0), end: isNum(a.end) && a.end > 0 ? a.end : null, preview: num(a.preview, 0, 0), gain: num(a.gain, 1, 0, 2) };
  if (type === 'youtube') r.videoId = /^[\w-]{6,20}$/.test(a.videoId || '') ? a.videoId : '';
  if (type === 'file') { r.fileId = str(a.fileId, '', 80); r.fileName = str(a.fileName, '', 200); r.dur = num(a.dur, 0, 0); }
  if (type === 'builtin') r.builtin = str(a.builtin, '', 40);
  if (type === 'none') r.dur = num(a.dur, 120, 1, 3600);
  return r;
}
export function normSong(s = {}) {
  return {
    format: 'otograph.song', v: 1, id: str(s.id, '', 60) || uid('m'), title: str(s.title, '無題の曲', 120) || '無題の曲', artist: str(s.artist, '', 120), tags: (Array.isArray(s.tags) ? s.tags : []).filter((t) => typeof t === 'string').map((t) => t.slice(0, 20)).slice(0, 12), note: str(s.note, '', 2000),
    audio: normAudio(s.audio), jacket: dataUrl(s.jacket?.img, 'image') ? { img: s.jacket.img } : { seed: Math.round(num(s.jacket?.seed, Math.floor(Math.random() * 1e6))) },
    charts: (Array.isArray(s.charts) ? s.charts : []).slice(0, 50).map(normChart),
    created: num(s.created, Date.now()), updated: num(s.updated, Date.now()), builtin: !!s.builtin, fav: !!s.fav,
  };
}

/** 保存・書き出し用に、内部だけの番号を落とす。 */
export function packChart(c) {
  return { ...c, notes: c.notes.map(({ i, ...n }) => n), events: c.events.map(({ i, ...e }) => e) };
}
export const packSong = (s) => ({ ...s, charts: s.charts.map(packChart) });

/** YouTube の URL や ID から動画 ID を取り出す。 */
export function youtubeId(s) {
  const t = String(s || '').trim();
  if (/^[\w-]{11}$/.test(t)) return t;
  const m = /(?:youtu\.be\/|youtube(?:-nocookie)?\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/|v\/))([\w-]{11})/.exec(t) || (/(?:youtube\.com|music\.youtube\.com)/.test(t) && /[?&]v=([\w-]{11})/.exec(t));
  return m ? m[1] : null;
}
