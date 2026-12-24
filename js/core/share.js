// 書き出し・読み込み・共有コード。音声ファイルの中身は含めない(権利と容量のため)。
import { normSong, normSpec, packSong, specIds } from '../spec/model.js';
import { presetById } from '../spec/presets.js';

const b64 = (u) => { let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const un64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
/** 圧縮・展開。展開は大きさに上限を設ける(極端に膨らむデータよけ)。 */
async function pipe(u, T, max = 4e7) {
  const rd = new Blob([u]).stream().pipeThrough(T).getReader(), a = []; let n = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; n += value.length; if (n > max) { rd.cancel().catch(() => {}); throw new Error('データが大きすぎます。'); } a.push(value); }
  const o = new Uint8Array(n); let i = 0; for (const c of a) { o.set(c, i); i += c.length; } return o;
}

/** 曲と、使っている仕様をひとまとめにする。 */
export function packBundle(songs, specs) {
  const need = new Map(); for (const s of songs) for (const c of s.charts) for (const id of specIds(c)) { const sp = specs.find((x) => x.id === id); if (sp && !sp.builtin) need.set(sp.id, sp); }
  return { format: 'otograph.pack', v: 1, songs: songs.map((s) => { const { fav, builtin, ...p } = packSong(s); return p; }), specs: [...need.values()] };
}
export const packSpecs = (specs) => ({ format: 'otograph.pack', v: 1, songs: [], specs: specs.map(({ builtin, ...s }) => s) });

export async function toCode(obj) {
  const u = new TextEncoder().encode(JSON.stringify(obj));
  if (typeof CompressionStream === 'undefined') return 'OG0.' + b64(u);
  return 'OG1.' + b64(await pipe(u, new CompressionStream('deflate-raw')));
}
export async function fromCode(s) {
  const m = /OG([01])\.([\w-]+)/.exec(String(s).replace(/\s+/g, '')); if (!m) throw new Error('共有コードが見つかりません。「OG1.」で始まる文字列を貼り付けてください。');
  let o; try {
    let u = un64(m[2]); if (m[1] === '1') { if (typeof DecompressionStream === 'undefined') throw new Error('このブラウザは共有コードの展開に対応していません。ファイルで受け取ってください。'); u = await pipe(u, new DecompressionStream('deflate-raw')); }
    o = JSON.parse(new TextDecoder().decode(u));
  } catch (e) { throw /[ぁ-ん]/.test(e.message) ? e : new Error('共有コードが途中で切れているか、壊れています。もう一度コピーしてください。'); }
  return readBundle(o);
}
/** 受け取ったデータを検査して、曲と仕様の一覧にする。 */
export function readBundle(o) {
  if (!o || typeof o !== 'object') throw new Error('読み込めない形式です。');
  let songs = [], specs = [];
  if (o.format === 'otograph.pack') { songs = Array.isArray(o.songs) ? o.songs : []; specs = Array.isArray(o.specs) ? o.specs : []; } else if (o.format === 'otograph.song') songs = [o]; else if (o.format === 'otograph.spec') specs = [o]; else throw new Error('OTOGRAPH のデータではありません。');
  specs = specs.slice(0, 100).map((s) => normSpec({ ...s, builtin: undefined })); songs = songs.slice(0, 500).map((s) => ({ ...normSong({ ...s, builtin: false }), fav: false }));
  const known = new Set(specs.map((s) => s.id)), missing = new Set(); for (const s of songs) for (const c of s.charts) for (const id of specIds(c)) if (!known.has(id) && !presetById(id)) missing.add(id);
  return { songs, specs, missing: [...missing] };
}
export async function hashFile(buf) { try { const h = new Uint8Array(await crypto.subtle.digest('SHA-256', buf)); return [...h.slice(0, 12)].map((b) => b.toString(16).padStart(2, '0')).join(''); } catch { const u = new Uint8Array(buf); let h = 2166136261; for (let i = 0; i < u.length; i += 97) { h ^= u[i]; h = Math.imul(h, 16777619); } return 'f' + (h >>> 0).toString(16) + u.length.toString(16); } }
