// 最初から入っている仕様と、部品の見本(ノーツ・ギミック)。
// どれも特別扱いはなく、仕様エディタで作れるものだけでできている。
import { clone } from '../core/util.js';
import { COLORS as C, normEvent, normNote, normSpec } from './model.js';

const P = (id, name, def, min, max, step = 0.01) => ({ id, name, def, min, max, step });
const out = (target, op, expr) => ({ target, op, expr });

/** ギミックの見本。 */
export const EVENT_LIB = [
  { id: 'scroll', name: 'ソフラン(速さ)', color: C.m, mode: 'set', params: [P('v', '倍率', 1, -8, 8, 0.05)], outs: [out('scroll', 'mul', 'v')], hint: '1=ふつう、2=2倍、0=停止、マイナス=逆走' },
  { id: 'stop', name: '停止', color: C.r, mode: 'pulse', len: 1, params: [], outs: [out('scroll', 'mul', '0')], hint: '長さの分だけノーツが止まる' },
  { id: 'jump', name: 'ワープ', color: C.b, mode: 'set', params: [P('v', '飛ばす拍', 1, -16, 16, 0.25)], outs: [out('jump', 'add', 'v')], hint: 'ノーツの位置を一瞬で進める・戻す' },
  { id: 'wave', name: '速さの波', color: C.m, mode: 'pulse', len: 4, params: [P('a', '強さ', 0.6, 0, 3), P('n', '1往復の拍', 1, 0.125, 16, 0.125)], outs: [out('scroll', 'mul', '1+a*sin(b*tau/n)')], hint: '速くなったり遅くなったりを繰り返す' },
  { id: 'move', name: 'ラインの移動', color: C.c, mode: 'set', len: 1, ease: 'inout', params: [P('x', '横', 0, -1, 1), P('y', '縦', 0, -1, 1)], outs: [out('line.x', 'add', 'x'), out('line.y', 'add', 'y')], hint: '判定ラインごと動かす(画面の幅・高さが1)' },
  { id: 'spin', name: 'ラインの回転', color: C.c, mode: 'set', len: 1, ease: 'inout', params: [P('v', '角度', 0, -720, 720, 1)], outs: [out('line.rot', 'add', 'v')] },
  { id: 'lineA', name: 'ラインの濃さ', color: C.c, mode: 'set', len: 0.5, params: [P('v', '濃さ', 1, 0, 1)], outs: [out('line.alpha', 'mul', 'v')] },
  { id: 'lsize', name: 'ラインの大きさ', color: C.c, mode: 'set', len: 1, ease: 'inout', params: [P('v', '倍率', 1, 0.2, 3)], outs: [out('line.scale', 'mul', 'v')] },
  { id: 'kick', name: 'ズームで弾む', color: C.y, mode: 'pulse', len: 1, ease: 'out', params: [P('v', '強さ', 0.06, -0.5, 0.5, 0.005)], outs: [out('cam.zoom', 'mul', '1+v*(1-p)')] },
  { id: 'zoom', name: 'カメラの拡大', color: C.y, mode: 'set', len: 1, ease: 'inout', params: [P('v', '倍率', 1, 0.3, 3)], outs: [out('cam.zoom', 'mul', 'v')] },
  { id: 'roll', name: '画面の傾き', color: C.y, mode: 'set', len: 1, ease: 'inout', params: [P('v', '角度', 0, -360, 360, 1)], outs: [out('cam.roll', 'add', 'v')] },
  { id: 'swing', name: '首振り', color: C.y, mode: 'set', len: 1, ease: 'inout', params: [P('v', '強さ', 0, -1, 1)], outs: [out('cam.swing', 'add', 'v')] },
  { id: 'tilt', name: '奥行き', color: C.y, mode: 'set', len: 2, ease: 'inout', params: [P('v', '倍率', 1, 0, 4)], outs: [out('cam.persp', 'mul', 'v')], hint: '0で真上から見た平面になる' },
  { id: 'shake', name: 'ゆれ', color: C.r, mode: 'pulse', len: 0.5, params: [P('v', '強さ', 1, 0, 5)], outs: [out('fx.shake', 'add', 'v*(1-p)')] },
  { id: 'flash', name: '光', color: '#ffffff', mode: 'pulse', len: 1, ease: 'out', params: [P('v', '強さ', 0.5, 0, 1)], outs: [out('fx.flash', 'add', 'v*(1-p)')] },
  { id: 'invert', name: 'ネガポジ反転', color: C.k, mode: 'set', params: [P('v', '反転', 1, 0, 1, 1)], outs: [out('fx.invert', 'add', 'v')], hint: '1で反転、0で元に戻す' },
  { id: 'split', name: '色ズレ', color: C.m, mode: 'pulse', len: 1, ease: 'out', params: [P('v', '強さ', 1, 0, 6)], outs: [out('fx.split', 'add', 'v*(1-p)')] },
  { id: 'dim', name: '暗転', color: C.k, mode: 'set', len: 1, params: [P('v', '暗さ', 0.7, 0, 1)], outs: [out('fx.dim', 'add', 'v')] },
  { id: 'fade', name: 'ノーツの濃さ', color: C.g, mode: 'set', len: 1, params: [P('v', '濃さ', 0, 0, 1)], outs: [out('note.alpha', 'mul', 'v')] },
  { id: 'big', name: 'ノーツの厚み', color: C.g, mode: 'set', len: 1, params: [P('v', '倍率', 1.5, 0.1, 4)], outs: [out('note.size', 'mul', 'v')] },
  { id: 'hue', name: 'ノーツの色相', color: C.g, mode: 'set', len: 1, params: [P('v', '角度', 0, -360, 360, 5)], outs: [out('note.hue', 'add', 'v')] },
  { id: 'cover', name: '奥を隠す', color: C.b, mode: 'set', len: 1, params: [P('v', '範囲', 0.4, 0, 1)], outs: [out('sudden', 'add', 'v')] },
  { id: 'under', name: '手前を隠す', color: C.b, mode: 'set', len: 1, params: [P('v', '範囲', 0.4, 0, 1)], outs: [out('hidden', 'add', 'v')] },
  { id: 'laneA', name: 'レーンの濃さ', color: C.b, mode: 'set', len: 1, params: [P('v', '濃さ', 0, 0, 1)], outs: [out('lane.alpha', 'mul', 'v')] },
  { id: 'laneW', name: 'レーンの幅', color: C.b, mode: 'set', len: 1, ease: 'inout', params: [P('v', '倍率', 1, 0.2, 2)], outs: [out('lane.width', 'mul', 'v')] },
  { id: 'bg', name: '背景', color: C.b, mode: 'set', len: 1, params: [P('v', '明るさ', 1, 0, 3), P('h', '色相', 0, -360, 360, 5)], outs: [out('bg.bright', 'mul', 'v'), out('bg.hue', 'add', 'h')] },
  { id: 'text', name: '文字を出す', color: C.y, mode: 'pulse', len: 4, text: true, params: [P('x', '横位置', 0.5, 0, 1), P('y', '縦位置', 0.3, 0, 1), P('size', '大きさ', 1, 0.2, 6, 0.1), P('alpha', '濃さ', 1, 0, 1)], outs: [] },
  { id: 'jwin', name: '判定幅を変える', color: C.r, mode: 'set', params: [P('v', '倍率', 1, 0.2, 3)], outs: [out('judge.win', 'mul', 'v')] },
];
const ev = (...ids) => ids.map((id) => { const { hint, ...e } = EVENT_LIB.find((x) => x.id === id); return clone(e); });
const STD = ['scroll', 'stop', 'jump', 'wave', 'kick', 'zoom', 'roll', 'swing', 'tilt', 'move', 'spin', 'shake', 'flash', 'invert', 'split', 'dim', 'fade', 'hue', 'cover', 'under', 'laneA', 'laneW', 'bg', 'text'];

/** ノーツの見本。仕様エディタの「見本から追加」に出す。 */
export const NOTE_LIB = [
  { id: 'tap', name: 'タップ', hint: 'タイミングよく押す', trig: 'press', w: 3, se: 'tap', look: { shape: 'bar', color: '#2fa8ff', core: 'line' } },
  { id: 'ex', name: 'EXタップ', hint: '判定幅に入れば必ず最高判定', trig: 'press', best: true, w: 4, se: 'ex', fx: 'pillar', fxSize: 1.3, look: { shape: 'bar', surf: 'metal', color: '#ffd21f', color2: '#c26a00', core: 'ends', glow: 1 } },
  { id: 'slide', name: 'スライド', hint: '押したまま道をなぞる。離すタイミングは問わない', long: true, trig: 'press', hold: 'follow', tail: 'keep', tick: 0.5, w: 3, se: 'slide', seTail: 'slideEnd', fx: 'ring', look: { shape: 'bar', color: '#24d97e', core: 'line', body: { alpha: 0.5, style: 'core' }, relay: 'diamond' } },
  { id: 'slideF', name: 'スライド→フリック', hint: 'なぞって最後にはじく', long: true, trig: 'press', hold: 'follow', tail: 'flick', tailWin: 1.4, tick: 0.5, w: 3, se: 'slide', seTail: 'flick', fx: 'ring', look: { shape: 'bar', color: '#24d97e', core: 'line', body: { alpha: 0.5, color: '#24d97e', style: 'chev' }, relay: 'diamond', tail: 'flick' } },
  { id: 'flick', name: 'フリック', hint: '触れてはじく。向きはノーツごとに指定できる', trig: 'flick', win: 1.4, w: 3, se: 'flick', fx: 'shock', fxSize: 1.2, look: { shape: 'bar', color: '#ff4f93', core: 'line', icon: 'flick' } },
  { id: 'trace', name: 'なぞり(触れるだけ)', hint: '指を置いてあるだけで取れる', trig: 'touch', win: 1.6, w: 3, weight: 0.5, se: 'trace', fx: 'star', fxSize: 0.7, look: { shape: 'bar', color: '#ffe500', h: 0.45, core: 'diamond', glow: 0.35, edge: 0.4 } },
  { id: 'hold', name: 'ロング(離す判定あり)', hint: '押し続けて、終わりで離す', long: true, trig: 'press', hold: 'press', tail: 'release', tailWin: 1.8, tick: 0, w: 3, se: 'tap', seTail: 'release', fx: 'square', look: { shape: 'bar', color: '#ff8a1f', core: 'line', body: { alpha: 0.6, style: 'stripe' } } },
  { id: 'release', name: '離しノーツ', hint: '押しておいて、線に来たら離す', trig: 'release', win: 1.3, w: 3, se: 'release', fx: 'cross', look: { shape: 'bar', color: '#a58bff', core: 'none', icon: 'up', h: 0.8 } },
  { id: 'mash', name: '連打', hint: '時間内にたくさん叩く', long: true, trig: 'press', hold: 'mash', tail: 'none', mashRate: 8, w: 6, se: 'tap', look: { shape: 'block', color: '#ff3b1f', core: 'line', body: { alpha: 0.7, style: 'stripe' }, relay: 'none', tail: 'bar' } },
  { id: 'two', name: '2本指', hint: '2本の指で同時に押す', trig: 'press', fingers: 2, w: 6, se: 'ex', fxSize: 1.4, look: { shape: 'bar', color: '#ff8a1f', core: 'double', h: 1.25, glow: 0.8 } },
  { id: 'mine', name: '地雷', hint: '触れるとミス。避ける', trig: 'avoid', w: 3, weight: 0, se: 'none', combo: false, look: { shape: 'bar', color: '#5a0f1a', color2: '#ff2a3d', core: 'cross', edge: 0.6, glow: 0.2 } },
  { id: 'guide', name: 'ガイド線(判定なし)', hint: '見た目だけの飾り', long: true, trig: 'none', hold: 'free', tail: 'none', tick: 0, relay: false, w: 2, weight: 0, combo: false, se: 'none', seTail: 'none', look: { shape: 'bar', color: '#ffffff', h: 0.2, core: 'none', edge: 0, glow: 0, body: { alpha: 0.18 }, relay: 'none', tail: 'none' } },
  { id: 'neon', name: 'ネオン管', hint: '中が透ける、光る枠だけの見た目', trig: 'press', w: 3, se: 'synth', fx: 'bolt', look: { shape: 'pill', surf: 'neon', color: '#3df2e0', core: 'none', glow: 1.4 } },
  { id: 'crystal', name: '結晶', hint: '宝石の面と、砕ける効果', trig: 'press', w: 3, se: 'glass', fx: 'shard', look: { shape: 'blade', surf: 'gem', color: '#8f7bff', core: 'none', glow: 0.8, h: 1.3 } },
  { id: 'candy', name: 'キャンディ', hint: 'しましま模様と、音符が舞う効果', trig: 'press', w: 3, se: 'marimba', fx: 'note', look: { shape: 'pill', surf: 'candy', color: '#ff6fa8', core: 'none', h: 1.25 } },
  { id: 'gem8', name: 'ドット絵', hint: '昔のゲーム風の見た目と音', trig: 'press', w: 3, se: 'pico', fx: 'pixel', look: { shape: 'bar', surf: 'pixel', color: '#8bee3a', color2: '#2f7d12', round: 0, core: 'none' } },
  { id: 'sakura', name: '花', hint: '花の形と、花びらが散る効果', trig: 'press', w: 3, se: 'chime', fx: 'petal', look: { shape: 'flower', surf: 'gloss', color: '#ff9fc4', color2: '#ff5f97', core: 'dot', h: 2.2 } },
  { id: 'holo', name: '虹色フリック', hint: '時間で色が変わる、はじくノーツ', trig: 'flick', win: 1.4, w: 3, se: 'sparkle', fx: 'firework', look: { shape: 'cut', surf: 'holo', color: '#ffffff', core: 'none', icon: 'flick', glow: 1 } },
  { id: 'wave', name: 'ゆらゆら', hint: '左右にゆれながら落ちてくる(動きの式の見本)', trig: 'press', w: 3, se: 'tap', look: { shape: 'bar', color: '#7af0ff', core: 'line' }, move: { x: 'sin(d*tau)*1.5*d' } },
  { id: 'pop', name: '直前に現れる', hint: '近くまで見えない(濃さの式の見本)', trig: 'press', w: 3, se: 'tap', look: { shape: 'bar', color: '#ffffff', core: 'line' }, move: { a: 'smooth(0.5,0.35,d)', s: '1+2*smooth(0.35,0.5,d)' } },
];
const nt = (id, o = {}) => { const { hint, ...n } = clone(NOTE_LIB.find((x) => x.id === id)); return { ...n, ...o, look: { ...n.look, ...(o.look || {}), body: { ...(n.look.body || {}), ...(o.look?.body || {}) } } }; };

const RAW = [
  {
    id: 'std12', name: 'スタンダード3D', note: '12分割のレーンに、好きな幅のノーツを置ける標準仕様。タップ・スライド・フリック・なぞりが基本。',
    stage: { kind: 'plane', lanes: 12, snap: 1, div: 2, persp: 6 },
    notes: ['tap', 'ex', 'slide', 'slideF', 'flick', 'trace', 'hold', 'mine', 'guide'].map((k) => nt(k)), events: ev(...STD),
  },
  {
    id: 'std12x', name: 'スタンダード3D＋強調', note: '標準仕様に、黄色い強調ノーツと、緑・黄2色のスライドとガイド線を足したもの。画像から読み取った譜面はこの仕様になる。',
    stage: { kind: 'plane', lanes: 12, snap: 1, div: 2, persp: 6 },
    notes: [
      nt('tap'), nt('ex', { id: 'crit', name: '強タップ', hint: '', best: false, w: 3, weight: 2 }),
      nt('flick'), nt('flick', { id: 'flickC', name: '強フリック', weight: 2, se: 'ex', look: { surf: 'metal', color: '#ffd21f', color2: '#c26a00', core: 'ends' } }),
      nt('trace', { look: { color: '#3be79a' } }), nt('trace', { id: 'traceC', name: '強なぞり', weight: 1, look: { color: '#ffd21f' } }),
      nt('flick', { id: 'traceF', name: 'なぞりフリック', weight: 0.5, look: { h: 0.45, core: 'diamond', glow: 0.35 } }), nt('flick', { id: 'traceFC', name: '強なぞりフリック', weight: 1, look: { h: 0.45, core: 'diamond', glow: 0.35, color: '#ffd21f' } }),
      nt('slide'), nt('slide', { id: 'slideC', name: '強スライド', weight: 2, tickWeight: 0.4, look: { color: '#ffd21f', body: { color: '#ffcf33', alpha: 0.5 } } }),
      nt('trace', { id: 'endC', name: '強い終点', help: 'スライドの終わりだけを黄色くする', weight: 2, win: 2, se: 'ex', fx: 'pillar', look: { color: '#ffd21f', surf: 'metal', color2: '#c26a00', h: 1, core: 'ends', edge: 0.85, glow: 0.8 } }),
      nt('guide', { name: 'ガイド(緑)', look: { color: '#37e59b', body: { alpha: 0.24 } } }), nt('guide', { id: 'guideY', name: 'ガイド(黄)', look: { color: '#ffc21f', body: { alpha: 0.24 } } }),
    ],
    events: ev(...STD),
  },
  {
    id: 'key4', name: '4キー', note: '縦に落ちる4レーン。キーボードでも親指2本でも遊べる。',
    stage: { kind: 'plane', lanes: 4, snap: 1, div: 1, persp: 0, width: 0.52, widthP: 0.94, ratio: 0.62, len: 1, judgeY: 0.84, noteH: 0.085, colors: ['#2fa8ff', '#ffffff', '#ffffff', '#2fa8ff'] },
    judge: { area: 0.35, pick: 'combo' },
    notes: [nt('tap', { w: 1, fx: 'square', look: { laneColor: true, round: 0.2 } }), nt('hold', { w: 1, tailWin: 2, look: { laneColor: true, body: { style: 'flat', alpha: 0.5 } } }), nt('trace', { w: 1 }), nt('mine', { w: 1 })],
    events: ev('scroll', 'stop', 'jump', 'wave', 'kick', 'move', 'spin', 'shake', 'flash', 'invert', 'split', 'cover', 'under', 'fade', 'bg', 'text'),
    keys: [['KeyD'], ['KeyF'], ['KeyJ'], ['KeyK']], speed: { def: 9 }, look: { bg: 'eq', bright: 0.5 },
  },
  {
    id: 'key7', name: '7鍵+皿', note: 'BPMに合わせて流れの速さも変わる、鍵盤タイプ。ゲージは80%以上残せばクリア。',
    stage: { kind: 'plane', lanes: 8, snap: 1, div: 1, weights: [1.6, 1, 1, 1, 1, 1, 1, 1], persp: 0, width: 0.6, widthP: 1, ratio: 0.8, len: 1, judgeY: 0.86, judgeYP: 0.82, noteH: 0.034, colors: ['#ff2a3d', '#ffffff', '#39a0ff', '#ffffff', '#ffd400', '#ffffff', '#39a0ff', '#ffffff'] },
    judge: { area: 0.25, pick: 'combo', tiers: [
      { id: 'just', name: 'BEST', color: '#ffffff', early: 20, late: 20, score: 1, combo: true, life: 0.3 }, { id: 'great', name: 'GREAT', color: '#ffe93b', early: 42, late: 42, score: 0.75, combo: true, life: 0.3 },
      { id: 'good', name: 'GOOD', color: '#35d6ff', early: 105, late: 105, score: 0.25, combo: true, life: 0.1 }, { id: 'bad', name: 'BAD', color: '#ff4fa8', early: 150, late: 150, score: 0, combo: false, life: -2 }, { id: 'miss', name: 'POOR', color: '#8a8f99', early: 0, late: 0, score: 0, combo: false, life: -5 }] },
    life: { on: true, max: 100, init: 22, clear: 80, dead: 'recover' },
    notes: [nt('tap', { id: 'tap', name: '鍵盤', w: 1, se: 'key', fx: 'pillar', look: { laneColor: true, round: 0.1, core: 'none', edge: 0.5 } }), nt('hold', { name: 'チャージ', w: 1, se: 'key', seTail: 'none', tailWin: 1.5, look: { laneColor: true, core: 'none', round: 0.1, body: { alpha: 0.7, w: 0.86 } } }), nt('mine', { w: 1 })],
    events: ev('scroll', 'stop', 'jump', 'wave', 'cover', 'under', 'flash', 'text'),
    keys: [['ShiftLeft', 'KeyA'], ['KeyZ'], ['KeyS'], ['KeyX'], ['KeyD'], ['KeyC'], ['KeyF'], ['KeyV']], speed: { def: 9, bpm: true }, look: { bg: 'city', bright: 0.5, barline: true, lineStyle: 'thin' },
  },
  {
    id: 'side2', name: '横スクロール', note: '右から流れてくる2段。画面の左半分で上段、右半分で下段を叩く。',
    stage: { kind: 'plane', lanes: 2, snap: 1, div: 1, persp: 0, flow: 'left', width: 0.5, widthP: 0.34, ratio: 9, len: 0.86, judgeY: 0.8, judgeYP: 0.76, noteH: 0.36, touch: 'split', colors: ['#2fa8ff', '#ff4f93'] },
    judge: { area: 0.4 },
    notes: [nt('tap', { w: 1, look: { shape: 'circle', laneColor: true, core: 'ring' } }), nt('two', { name: '両方', w: 2, look: { shape: 'block', color: '#7a5bff', core: 'double', round: 1 } }), nt('hold', { w: 1, tail: 'keep', look: { shape: 'circle', laneColor: true, core: 'ring', body: { w: 0.5, alpha: 0.6 } } }), nt('trace', { name: 'ひろう', w: 1, look: { shape: 'diamond', h: 0.6, core: 'none' } }), nt('mash', { w: 2, look: { shape: 'circle', core: 'ring' } }), nt('mine', { w: 1, look: { shape: 'hex', core: 'cross' } })],
    events: ev('scroll', 'stop', 'jump', 'wave', 'kick', 'move', 'shake', 'flash', 'invert', 'fade', 'bg', 'text'),
    keys: [['KeyD', 'KeyF'], ['KeyJ', 'KeyK']], speed: { def: 6 }, look: { bg: 'petals', laneA: 0.6 },
  },
  {
    id: 'ring8', name: '円形8方向', note: '中心から外の輪へ広がる8方向。輪に重なったらその場所を叩く。',
    stage: { kind: 'ring', lanes: 8, snap: 1, div: 1, persp: 1.2, ringR: 0.42, ringStart: -112.5, ringSweep: 360, noteH: 0.13 },
    judge: { area: 0.3 },
    notes: [nt('tap', { w: 1, fx: 'firework', look: { shape: 'circle', color: '#ff4f93', core: 'ring' } }), nt('ex', { w: 1, fx: 'star', look: { shape: 'star', core: 'dot', h: 1.35 } }), nt('slide', { name: 'ホールド', w: 1, look: { shape: 'circle', core: 'ring', body: { w: 0.55 } } }), nt('trace', { w: 1, look: { shape: 'diamond', h: 0.7, core: 'none' } }), nt('flick', { w: 1, look: { shape: 'circle', color: '#2fa8ff', core: 'ring', icon: 'flick' } })],
    events: ev('scroll', 'stop', 'jump', 'wave', 'kick', 'zoom', 'roll', 'swing', 'move', 'spin', 'shake', 'flash', 'invert', 'split', 'fade', 'bg', 'text'),
    keys: [['KeyW'], ['KeyE'], ['KeyD'], ['KeyC'], ['KeyX'], ['KeyZ'], ['KeyA'], ['KeyQ']], speed: { def: 6 }, look: { bg: 'kaleido', bright: 0.62 },
  },
  {
    id: 'lines', name: '動く判定ライン', note: '判定ラインそのものが動き、回り、増える。ラインの向きに合わせて横位置だけを見て判定する。',
    stage: { kind: 'plane', lanes: 16, snap: 0.5, div: 0, persp: 0, width: 1, widthP: 1, ratio: 1.9, len: 1.4, judgeY: 0.76, judgeYP: 0.72, noteH: 0.022, lines: [{ name: 'ラインA', x: 0, y: 0, rot: 0, scale: 1, alpha: 1 }, { name: 'ラインB', x: 0, y: -0.25, rot: 180, scale: 1, alpha: 0 }, { name: 'ラインC', x: 0, y: -0.25, rot: 90, scale: 1, alpha: 0 }] },
    judge: { area: 1.1, pick: 'nearest', tiers: [
      { id: 'just', name: 'PERFECT', color: '#ffe93b', early: 80, late: 80, score: 1, combo: true, life: 0.5 }, { id: 'good', name: 'GOOD', color: '#35d6ff', early: 160, late: 160, score: 0.65, combo: true, life: 0.1 }, { id: 'miss', name: 'MISS', color: '#8a8f99', early: 0, late: 0, score: 0, combo: false, life: -6 }] },
    notes: [nt('tap', { w: 3, win: 1, fx: 'square', look: { round: 0.5 } }), nt('trace', { name: 'ドラッグ', w: 3, win: 1, look: { h: 0.8, core: 'dot' } }), nt('flick', { w: 3, win: 1, look: { icon: 'none', core: 'plates' } }), nt('slide', { id: 'hold', name: 'ホールド', w: 3, tick: 0, look: { color: '#2fa8ff', body: { alpha: 0.5, color: '#dff6ff' } } })],
    events: ev('move', 'spin', 'lineA', 'lsize', 'scroll', 'stop', 'wave', 'kick', 'shake', 'flash', 'invert', 'split', 'dim', 'fade', 'bg', 'text'),
    speed: { def: 7 }, look: { bg: 'stars', laneA: 0, divA: 0, rail: '#000000', barline: false, marks: false, beam: 0 },
  },
  {
    id: 'scan', name: 'スキャンライン', note: '線が上下に往復する。線がノーツに重なった瞬間に、その場所を叩く。',
    stage: { kind: 'scan', lanes: 8, snap: 0.5, div: 0, width: 0.86, widthP: 0.9, ratio: 1.8, scanBeats: 4, noteH: 0.11 },
    judge: { area: 0.6 },
    notes: [nt('tap', { w: 1, fx: 'bubble', look: { shape: 'circle', core: 'ring' } }), nt('slide', { name: 'なぞり道', w: 1, look: { shape: 'circle', core: 'ring', body: { w: 0.35 } } }), nt('trace', { w: 1, look: { shape: 'circle', h: 0.55, core: 'dot' } }), nt('flick', { w: 1, look: { shape: 'circle', core: 'ring', icon: 'flick' } })],
    events: ev('kick', 'zoom', 'roll', 'shake', 'flash', 'invert', 'split', 'dim', 'fade', 'bg', 'text'),
    speed: { def: 5 }, look: { bg: 'water', laneA: 0.4, barline: false }, hud: { judgeAt: 'note' },
  },
  {
    id: 'pad16', name: '4×4パネル', note: '光ったマスを、枠が重なる瞬間に押す16マス。',
    stage: { kind: 'panel', lanes: 16, cols: 4, snap: 1, gap: 0.07, noteH: 0.2 },
    judge: { area: 0.15 },
    notes: [nt('tap', { w: 1, fx: 'cross', look: { shape: 'block', round: 0.4, core: 'none' } }), nt('hold', { name: '長押し', w: 1, tail: 'release', look: { shape: 'block', color: '#ff8a1f', round: 0.4, core: 'none' } })],
    events: ev('kick', 'zoom', 'roll', 'move', 'spin', 'shake', 'flash', 'invert', 'split', 'fade', 'bg', 'text'),
    speed: { def: 6 }, look: { bg: 'stage', bright: 0.5, barline: false }, hud: { judgeAt: 'note' },
  },
  {
    id: 'sky2', name: '地上と空中', note: '地面の12分割に加えて、上にもう1本の判定ライン。高い位置を触ると空中ノーツになる。',
    stage: { kind: 'plane', lanes: 12, snap: 1, div: 3, persp: 5, judgeY: 0.84, judgeYP: 0.82, len: 0.9, reach: 0.2, lines: [{ name: '地上', x: 0, y: 0, rot: 0, scale: 1, alpha: 1 }, { name: '空中', x: 0, y: -0.3, rot: 0, scale: 0.72, alpha: 0.75 }] },
    notes: [nt('tap'), nt('slide'), nt('flick'), nt('trace'), nt('tap', { id: 'sky', name: '空タップ', fx: 'shard', look: { shape: 'diamond', color: '#ffffff', color2: '#8fe4ff', h: 1.3, core: 'none', glow: 0.9 } }), nt('slide', { id: 'arc', name: '空なぞり', tick: 0.25, trig: 'touch', se: 'trace', look: { color: '#ff5fb0', h: 0.6, body: { alpha: 0.7, w: 0.5 } } })],
    events: ev(...STD), speed: { def: 9 }, look: { bg: 'aurora', bright: 0.7 },
  },
];

let cache = null;
/** 標準仕様の一覧(id → Spec)。 */
export function presets() { if (!cache) cache = RAW.map((r) => ({ ...normSpec({ author: 'OTOGRAPH', ...r }), builtin: true })); return cache; }
export const presetById = (id) => presets().find((p) => p.id === id) || null;
export const noteSample = (id) => { const { hint, ...n } = NOTE_LIB.find((x) => x.id === id); return normNote(n); };
export const eventSample = (id) => { const { hint, ...n } = EVENT_LIB.find((x) => x.id === id); return normEvent(n); };
