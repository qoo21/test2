// 画面の色と背景画像。プレイ画面と制作画面で、別々に決められる。空の色は、画面のデザインや仕様のまま。
import { db } from '../core/storage.js';
import { hashFile } from '../core/share.js';
import { mixHex } from '../core/util.js';
import { get, set, setting, toast } from './store.js';

export const PLAY_COLORS = [['lane', 'レーンの地', '#050814'], ['line', '判定線', '#ffffff'], ['rail', 'レーンの枠', '#ffffff'], ['div', '仕切り線', '#ffffff'], ['bar', '小節の線', '#ffffff'], ['combo', 'コンボ', '#ffffff'], ['score', '点数', '#ffffff'], ['life', 'ライフ', '#2f9bff'], ['c1', '光の色1', '#2f9bff'], ['c2', '光の色2', '#ff4f93'], ['c3', '光の色3', '#ffd21f']];
export const EDIT_COLORS = [['lane', '譜面の地', '#0b1232'], ['out', '譜面の外側', '#060a1c'], ['line', 'レーンの線', '#4d62b8'], ['text', '小節の線と文字', '#ffffff'], ['sub', '細かい文字', '#a4afdb'], ['play', '再生位置', '#ff4f93'], ['acc', '選んだノーツの枠', '#ffd21f'], ['wave', '波形', '#2f6fd0'], ['p1', 'パネル', '#0f1838'], ['p2', 'ボタン', '#1a2550'], ['fg', 'パネルの文字', '#ffffff'], ['ui', '選んだボタン', '#ffd21f']];
export const D_BG = { key: '', name: '', blur: 0, bright: 0.7, sat: 1, zoom: 1, x: 0, y: 0, veil: 0.62 };
export const D_PAINT = { play: {}, edit: {}, bgPlay: null, bgEdit: null, sets: [] };
/** 色の組み合わせの見本。 */
export const PAINT_SETS = [
  { name: '白黒', play: { lane: '#0a0a0b', line: '#ffffff', rail: '#ffffff', c1: '#ffffff', c2: '#9a9aa2', c3: '#d8d8de' }, edit: { lane: '#17181a', out: '#0c0d0e', line: '#5c5f66', text: '#f4f4f5', sub: '#9b9ea6', play: '#ffffff', acc: '#ffffff', wave: '#56595f', p1: '#1b1c1f', p2: '#2a2c30', ui: '#f4f4f5' } },
  { name: '朱', play: { lane: '#12080a', line: '#ffe9dc', rail: '#ff5a3c', c1: '#ff5a3c', c2: '#ff9a5c', c3: '#ffd9a0', combo: '#ffe9dc' }, edit: { lane: '#200f12', out: '#140709', line: '#8a4640', text: '#ffeae0', sub: '#d3a196', play: '#ffd9a0', acc: '#ff7a55', wave: '#94453a', p1: '#25100f', p2: '#3a1a18', ui: '#ff7a55' } },
  { name: '若竹', play: { lane: '#04130f', line: '#e7fff4', rail: '#3fe0a0', c1: '#3fe0a0', c2: '#66d9e8', c3: '#e6f58a' }, edit: { lane: '#0a211b', out: '#051410', line: '#357866', text: '#e8fff6', sub: '#93c4b2', play: '#e6f58a', acc: '#3fe0a0', wave: '#1f7f63', p1: '#0c241d', p2: '#14382e', ui: '#3fe0a0' } },
  { name: '藤', play: { lane: '#0d0818', line: '#f5eeff', rail: '#b48cff', c1: '#b48cff', c2: '#ff8fd0', c3: '#8fc7ff' }, edit: { lane: '#1a1230', out: '#0f0a1e', line: '#6d5aa6', text: '#f5eeff', sub: '#b5a6d8', play: '#ff8fd0', acc: '#c3a2ff', wave: '#5b479c', p1: '#1c1434', p2: '#2c214e', ui: '#c3a2ff' } },
  { name: '目にやさしい', play: { lane: '#101312', line: '#dfe6dc', rail: '#8fa396', div: '#8fa396', c1: '#8fb8a8', c2: '#c2a878', c3: '#dfe6dc', combo: '#dfe6dc' }, edit: { lane: '#1b211e', out: '#131715', line: '#4e5c54', text: '#dfe6dc', sub: '#98a69c', play: '#d9a066', acc: '#b9cf9a', wave: '#3f5a4e', p1: '#1c221f', p2: '#2a322d', fg: '#dfe6dc', ui: '#b9cf9a' } },
  { name: 'くっきり', play: { lane: '#000000', line: '#ffff00', rail: '#ffffff', div: '#ffffff', c1: '#00e5ff', c2: '#ffff00', c3: '#ffffff', combo: '#ffff00' }, edit: { lane: '#000000', out: '#000000', line: '#8c8c8c', text: '#ffffff', sub: '#e0e0e0', play: '#ff4040', acc: '#ffff00', wave: '#0077cc', p1: '#000000', p2: '#262626', fg: '#ffffff', ui: '#ffff00' } },
];
const clean = (o) => Object.fromEntries(Object.entries(o || {}).filter(([, v]) => /^#[0-9a-f]{6}$/i.test(v || '')));
export const paintOf = (s = get().settings) => ({ ...D_PAINT, ...(s.paint || {}) });

// ---- 画像 ----
const urls = new Map();
/** 保存した画像の URL。まだ読み込んでいなければ読み込み、できたら画面を描き直す。 */
export function paintUrl(key) {
  if (!key) return null; if (urls.has(key)) return urls.get(key); urls.set(key, null);
  db.get('kv', key).then((v) => { const b = v?.blob || v; if (b instanceof Blob) { urls.set(key, URL.createObjectURL(b)); set({}); } }).catch(() => {}); return null;
}
/** 画像を縮めて保存する。大きさは長い辺で 1920px まで。 */
export async function saveImage(file) {
  const u = URL.createObjectURL(file); try {
    const im = new Image(); await new Promise((ok, ng) => { im.onload = ok; im.onerror = () => ng(new Error('画像を読み込めませんでした。別の画像を選んでください。')); im.src = u; });
    const k = Math.min(1, 1920 / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(im.naturalWidth * k)); c.height = Math.max(1, Math.round(im.naturalHeight * k)); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
    const b = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.88)); if (!b) throw new Error('画像を保存できませんでした。'); const key = 'img:' + (await hashFile(await b.arrayBuffer())); await db.put('kv', key, { blob: b, name: file.name || '' }).catch(() => toast('画像を端末に保存できませんでした。このページを閉じるまでは使えます。', 'err', 6000)); urls.set(key, URL.createObjectURL(b)); return { key, name: file.name || '画像' };
  } finally { URL.revokeObjectURL(u); }
}
export const setPaint = (p) => setting({ paint: { ...paintOf(), ...p } });
/** 使わなくなった画像を消す。 */
export async function dropImage(key) { const p = paintOf(); if (!key || p.bgPlay?.key === key || p.bgEdit?.key === key || p.sets.some((s) => s.bgPlay?.key === key || s.bgEdit?.key === key)) return; const u = urls.get(key); if (u) URL.revokeObjectURL(u); urls.delete(key); await db.del('kv', key); }

/** プレイ画面の描画に渡す、色・背景画像・印の大きさ。 */
export function userLook(s = get().settings) { const p = paintOf(s), b = p.bgPlay, src = s.bgScene === 'user' && b?.key ? paintUrl(b.key) : null; return { colors: clean(p.play), bgUser: src ? { ...D_BG, ...b, src } : null }; }
/** 制作画面の紙面の色と、画像。 */
export function editLook(s = get().settings) { const p = paintOf(s), c = clean(p.edit), b = p.bgEdit, src = b?.key ? paintUrl(b.key) : null, { p1, p2, fg, ui, ...paper } = c; return { paper, img: src ? { ...D_BG, ...b, src } : null, vars: Object.entries({ '--p1': p1, '--bg': p1 && mixHex(p1, '#000000', 0.5), '--in': p1 && mixHex(p1, '#000000', 0.42), '--p2': p2, '--p3': p2 && mixHex(p2, '#ffffff', 0.13), '--ln2': p2 && mixHex(p2, '#ffffff', 0.3), '--ish': p2 && `inset 0 -2px 0 ${mixHex(p2, '#ffffff', 0.3)}`, '--fg': fg, '--mute': fg && fg + 'b8', '--acc': ui, '--on': ui && on(ui) }).filter(([, v]) => v).map(([k, v]) => `${k}:${v}`).join(';') }; }
const on = (h) => { const n = parseInt(h.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255; return 0.3 * r + 0.59 * g + 0.11 * b > 140 ? '#0b0c10' : '#ffffff'; };
