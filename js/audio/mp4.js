// MP4・MOV・M4A の箱(ボックス)をたどる。
// ・動画から音声だけを取り出し、小さな M4A に組み直す。音は作り直さないので、音質も時刻も変わらない。
// ・先頭に入っている余分な無音の長さを、音声トラックの情報から求める。
const dv = (u) => new DataView(u.buffer, u.byteOffset, u.byteLength);
const u32 = (u, i) => dv(u).getUint32(i), u64 = (u, i) => u32(u, i) * 4294967296 + u32(u, i + 4);
const txt = (u, i, n = 4) => { let s = ''; for (let k = 0; k < n; k++) s += String.fromCharCode(u[i + k] || 0); return s; };
const KIDS = /^(moov|trak|mdia|minf|stbl|edts|udta)$/;

/** 箱の並びを読む。[{t:種類, at:始まり, h:見出しの長さ, end:終わり}] */
function boxes(u, a = 0, b = u.length) {
  const out = [];
  for (let p = a; p + 8 <= b && out.length < 5000;) { let n = u32(u, p), h = 8; if (n === 1 && p + 16 <= b) { n = u64(u, p + 8); h = 16; } else if (n === 0) n = b - p; if (n < h || p + n > b + 3) break; const e = Math.min(b, p + n); out.push({ t: txt(u, p + 4), at: p, h, end: e }); p += n; }
  return out;
}
function find(u, path, box = { at: 0, h: 0, end: u.length }) { for (const t of path) { box = boxes(u, box.at + box.h, box.end).find((x) => x.t === t); if (!box) return null; } return box; }
const body = (b) => b.at + b.h;
/** 音声トラックを探す。moov は moov の箱(見出しごと)の中身。 */
function tracks(u) {
  const mv = find(u, ['moov']); if (!mv) return null;
  const all = boxes(u, body(mv), mv.end).filter((x) => x.t === 'trak').map((k) => { const h = find(u, ['mdia', 'hdlr'], k); return { k, kind: h ? txt(u, body(h) + 8) : '' }; });
  return { mv, sound: all.find((x) => x.kind === 'soun')?.k || null, video: all.some((x) => x.kind === 'vide') };
}

/** 「読み込んだ音の長さ(秒)→ 先頭の余分(秒)」の関数を返す。わからなければ null。 */
export function mp4Head(u, near) {
  if (txt(u, 4) !== 'ftyp') return null; const T = tracks(u); if (!T?.sound) return null;
  const md = find(u, ['mdia', 'mdhd'], T.sound); if (!md) return null; const m = body(md), v = u[m], ts = v ? u32(u, m + 20) : u32(u, m + 12), len = v ? u64(u, m + 24) : u32(u, m + 16); if (!ts) return null;
  // iTunes が書く正確な情報があれば、それを使う
  const ud = find(u, ['udta'], T.mv); if (ud) { const s = txt(u, ud.at, Math.min(60000, ud.end - ud.at)), i = s.indexOf('iTunSMPB'), q = i >= 0 && / [0-9A-F]{8} ([0-9A-F]{8}) ([0-9A-F]{8}) ([0-9A-F]{16})/.exec(s.slice(i, i + 300)); if (q) { const [a, b, n] = q.slice(1).map((x) => parseInt(x, 16)); if (a && n) return (d) => near(d * ts, [[n, 0], [a + b + n, a]])[1] / ts; } }
  const mh = find(u, ['mvhd'], T.mv), el = find(u, ['edts', 'elst'], T.sound); if (!mh || !el) return null;
  const mb = body(mh), mts = u[mb] ? u32(u, mb + 20) : u32(u, mb + 12), e = body(el), w = u[e] ? 20 : 12;
  for (let k = 0, c = Math.min(4, u32(u, e + 4)); k < c; k++) { const q = e + 8 + k * w, n = u[e] ? u64(u, q) : u32(u, q), a = u[e] ? u64(u, q + 8) : u32(u, q + 4); if (a >= 4294967295) continue; if (!a || !mts) return null; const cut = (n / mts) * ts; return (d) => near(d * ts, [[cut, 0], [len - a, 0], [len, a]])[1] / ts; }
  return null;
}

const w32 = (...v) => { const o = new Uint8Array(v.length * 4), d = dv(o); v.forEach((x, i) => d.setUint32(i * 4, x)); return o; };
const join = (a) => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of a) { o.set(x, i); i += x.length; } return o; };
const box = (t, ...p) => { const b = join(p), o = new Uint8Array(b.length + 8); dv(o).setUint32(0, o.length); for (let i = 0; i < 4; i++) o[4 + i] = t.charCodeAt(i); o.set(b, 8); return o; };

/** 動画ファイルなら、音声だけの M4A にして返す。動画でない・読めないときは null。ファイル全体はメモリに載せない。 */
export async function soundOf(file) {
  const rd = async (a, n) => new Uint8Array(await file.slice(a, a + n).arrayBuffer());
  const top = await rd(0, 16); if (!/^(ftyp|moov|wide|mdat|free|skip)$/.test(txt(top, 4))) return null;
  let u = null; for (let p = 0, k = 0; p + 8 <= file.size && k < 400; k++) { const q = await rd(p, 16); if (q.length < 8) break; let n = u32(q, 0); const t = txt(q, 4); if (n === 1) n = u64(q, 8); else if (n === 0) n = file.size - p; if (n < 8) return null; if (t === 'moof') return null; if (t === 'moov') { if (n > 8e7) return null; u = await rd(p, n); break; } p += n; }
  const T = u && tracks(u); if (!T?.sound || !T.video) return null;
  const raw = (b) => u.slice(b.at, b.end), get = (...path) => find(u, path, T.sound), st = get('mdia', 'minf', 'stbl'), S = (t) => find(u, [t], st), need = [S('stsd'), S('stts'), S('stsc'), S('stsz'), S('stco') || S('co64')]; if (need.some((x) => !x)) return null;
  // 音のかけらが、元のファイルのどこにあるか
  const z = body(need[3]), one = u32(u, z + 4), N = u32(u, z + 8), size = (i) => one || u32(u, z + 12 + i * 4), c = body(need[2]), nC = u32(u, c + 4), o = body(need[4]), big = need[4].t === 'co64', nO = u32(u, o + 4), at = (i) => (big ? u64(u, o + 8 + i * 8) : u32(u, o + 8 + i * 4));
  const parts = []; let i = 0, bytes = 0;
  for (let k = 0, e = 0; k < nO && i < N; k++) { while (e + 1 < nC && u32(u, c + 8 + (e + 1) * 12) <= k + 1) e++; const p = at(k); let n = 0; for (let j = u32(u, c + 8 + e * 12 + 4); j > 0 && i < N; j--) n += size(i++); const L = parts[parts.length - 1]; if (L && L[0] + L[1] === p) L[1] += n; else parts.push([p, n]); bytes += n; }
  if (i < N || !bytes || bytes > 4e9) return null;
  // 組み直す。64個ずつのまとまりにする
  const G = 64, nG = Math.ceil(N / G), rest = N % G, stsc = rest && nG > 1 ? box('stsc', w32(0, 2, 1, G, 1, nG, rest, 1)) : box('stsc', w32(0, 1, 1, nG > 1 ? G : N, 1));
  const ftyp = box('ftyp', join([...['M4A ', '\0\0\0\0', 'M4A ', 'mp42', 'isom'].map((s) => Uint8Array.from(s, (x) => x.charCodeAt(0)))]));
  const moov = (off) => { const co = new Uint32Array(nG); for (let g = 0, p = off, s = 0; g < nG; g++) { co[g] = p; for (let j = 0; j < G && s < N; j++) p += size(s++); } const keep = (...path) => { const b = get(...path); return b ? [raw(b)] : []; };
    return box('moov', raw(find(u, ['mvhd'], T.mv)), box('trak', ...keep('tkhd'), ...keep('edts'), box('mdia', ...keep('mdia', 'mdhd'), ...keep('mdia', 'hdlr'), box('minf', ...keep('mdia', 'minf', 'smhd'), ...keep('mdia', 'minf', 'dinf'), box('stbl', raw(need[0]), raw(need[1]), stsc, raw(need[3]), box('stco', w32(0, nG, ...co))))))); };
  const head = ftyp.length + moov(0).length + 8, m = moov(head), md = new Uint8Array(8); dv(md).setUint32(0, bytes + 8); md.set([109, 100, 97, 116], 4);
  return new File([ftyp, m, md, ...parts.map(([p, n]) => file.slice(p, p + n))], (file.name || 'audio').replace(/\.\w+$/, '') + '.m4a', { type: 'audio/mp4' });
}
