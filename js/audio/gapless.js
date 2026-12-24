// MP3 と M4A は、作るときに先頭へ短い無音が足される。取り除くかどうかはブラウザによって違うので、
// そのままだと「PCで作った譜面が、別の端末では 25〜50ms ずれる」ことになる。
// ファイルに書いてある本来の長さと、読み込んだ音の長さを見比べて、先頭に残った余分を求める。

import { mp4Head } from './mp4.js';
const txt = (u, i, n) => { let s = ''; for (let k = 0; k < n; k++) s += String.fromCharCode(u[i + k] || 0); return s; };
const u32 = (u, i) => ((u[i] << 24) | (u[i + 1] << 16) | (u[i + 2] << 8) | u[i + 3]) >>> 0;
/** 長さがいちばん近い候補の [長さ, 先頭の余分] を選ぶ(単位はサンプル)。 */
const near = (len, list) => list.reduce((a, b) => (Math.abs(b[0] - len) < Math.abs(a[0] - len) ? b : a));

function mp3(u) {
  let p = 0; if (txt(u, 0, 3) === 'ID3') p = 10 + ((u[6] & 127) << 21 | (u[7] & 127) << 14 | (u[8] & 127) << 7 | (u[9] & 127)) + (u[5] & 16 ? 10 : 0);
  for (const e = Math.min(u.length - 200, p + 65536); p < e; p++) {
    if (u[p] !== 255 || (u[p + 1] & 0xe6) !== 0xe2) continue; // レイヤー3 の先頭の印
    const v = (u[p + 1] >> 3) & 3, r = (u[p + 2] >> 2) & 3; if (v === 1 || r === 3 || u[p + 2] >> 4 === 15) continue;
    const sr = [44100, 48000, 32000][r] / (v === 3 ? 1 : v === 2 ? 2 : 4), n = v === 3 ? 1152 : 576, mono = u[p + 3] >> 6 === 3; let q = p + 4 + (v === 3 ? (mono ? 17 : 32) : mono ? 9 : 17) + (u[p + 1] & 1 ? 0 : 2);
    if (!/^(Xing|Info)$/.test(txt(u, q, 4))) return null;
    const f = u32(u, q + 4); if (!(f & 1)) return null; const total = u32(u, q + 8) * n; q += 12 + (f & 2 ? 4 : 0) + (f & 4 ? 100 : 0) + (f & 8 ? 4 : 0);
    if (!/^[A-Za-z]{3}/.test(txt(u, q, 3))) return null; const a = (u[q + 21] << 4) | (u[q + 22] >> 4), b = ((u[q + 22] & 15) << 8) | u[q + 23], d = a + 529; if (!total || !a) return null;
    return (dur) => near(dur * sr, [[total - a - b, 0], [total - d, 0], [total, d], [total + n, d + n]])[1] / sr;
  }
  return null;
}
/** 読み込む前のファイルを渡すと、「音の長さ(秒)→ 先頭の余分(秒)」の関数を返す。わからない形式では常に 0。 */
export function headFinder(ab) { try { const u = new Uint8Array(ab), f = mp3(u) || mp4Head(u, near); if (f) return (dur) => { const h = f(dur); return h > 0 && h < 0.2 ? h : 0; }; } catch { /* 読めないときは補正しない */ } return () => 0; }
