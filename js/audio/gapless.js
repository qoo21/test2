// MP3 と M4A は、作るときに先頭へ短い無音が足される。取り除くかどうかはブラウザによって違うので、
// そのままだと「PCで作った譜面が、別の端末では 25〜50ms ずれる」ことになる。
// ファイルに書いてある本来の長さと、読み込んだ音の長さを見比べて、先頭に残った余分を求める。

const txt = (u, i, n) => { let s = ''; for (let k = 0; k < n; k++) s += String.fromCharCode(u[i + k] || 0); return s; };
const u32 = (u, i) => ((u[i] << 24) | (u[i + 1] << 16) | (u[i + 2] << 8) | u[i + 3]) >>> 0;
const u64 = (u, i) => u32(u, i) * 4294967296 + u32(u, i + 4);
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
function mp4(u) {
  if (txt(u, 4, 4) !== 'ftyp') return null; const at = {}; const want = { elst: 1, mdhd: 1, mvhd: 1, iTun: 1 };
  for (let i = 4; i < u.length - 8; i++) { const c = u[i]; if (c !== 101 && c !== 109 && c !== 105) continue; const k = txt(u, i, 4); if (want[k] && !at[k] && (k !== 'iTun' || txt(u, i, 8) === 'iTunSMPB')) at[k] = i; }
  if (!at.mdhd) return null; const v = (i) => u[i + 4], ts = v(at.mdhd) ? u32(u, at.mdhd + 24) : u32(u, at.mdhd + 16), len = v(at.mdhd) ? u64(u, at.mdhd + 28) : u32(u, at.mdhd + 20); if (!ts) return null;
  if (at.iTun) { const m = / [0-9A-F]{8} ([0-9A-F]{8}) ([0-9A-F]{8}) ([0-9A-F]{16})/.exec(txt(u, at.iTun, 300)); if (m) { const [a, b, n] = m.slice(1).map((s) => parseInt(s, 16)); if (a && n) return (dur) => near(dur * ts, [[n, 0], [a + b + n, a]])[1] / ts; } }
  if (at.elst && at.mvhd) { const i = at.elst, w = v(i) ? 20 : 12, mts = v(at.mvhd) ? u32(u, at.mvhd + 24) : u32(u, at.mvhd + 16); for (let k = 0, c = Math.min(4, u32(u, i + 8)); k < c; k++) { const q = i + 12 + k * w, n = v(i) ? u64(u, q) : u32(u, q), a = v(i) ? u64(u, q + 8) : u32(u, q + 4); if (a >= 4294967295) continue; if (!a || !mts) return null; const cut = (n / mts) * ts; return (dur) => near(dur * ts, [[cut, 0], [len - a, 0], [len, a]])[1] / ts; } }
  return null;
}
/** 読み込む前のファイルを渡すと、「音の長さ(秒)→ 先頭の余分(秒)」の関数を返す。わからない形式では常に 0。 */
export function headFinder(ab) { try { const u = new Uint8Array(ab), f = mp3(u) || mp4(u); if (f) return (dur) => { const h = f(dur); return h > 0 && h < 0.2 ? h : 0; }; } catch { /* 読めないときは補正しない */ } return () => 0; }
