// ほかの形式の譜面を読み込む。SUS / osu!mania / BMS / MIDI。
import { clamp, clone } from './util.js';
import { Timing, TPB } from './timing.js';
import { presetById } from '../spec/presets.js';

const base = (title, chart) => ({ title, artist: '', audio: { type: 'none', dur: 180 }, charts: [chart] });
const text = (ab) => { const u = new Uint8Array(ab); try { return new TextDecoder('utf-8', { fatal: true }).decode(u); } catch { try { return new TextDecoder('shift_jis').decode(u); } catch { return new TextDecoder().decode(u); } } };

/** 鍵盤数に合わせた縦落ちの仕様を作る。 */
export function keySpec(K) {
  const { builtin, ...s } = clone(presetById('key4')); return { ...s, id: 'keys-' + K, name: K + 'キー', note: `縦に落ちる${K}レーン。`, author: '', stage: { ...s.stage, lanes: K, width: Math.min(0.92, 0.3 + 0.055 * K), widthP: Math.min(1, 0.82 + 0.03 * K), ratio: 0.3 + 0.08 * K, noteH: Math.max(0.036, 0.1 - 0.008 * K), colors: Array.from({ length: K }, (_, i) => (K % 2 && i === (K - 1) / 2 ? '#ffd400' : Math.min(i, K - 1 - i) % 2 ? '#ffffff' : '#19c3ff')) }, keys: [] };
}
/** 流れる速さの変化。前と同じ値は省く。 */
const scrolls = (L) => { const o = []; let v = 1; for (const [t, x] of L.sort((a, b) => a[0] - b[0])) { if (o.length && o[o.length - 1].t === t) o[o.length - 1].v.v = x; else if (Math.abs(x - v) > 1e-4) o.push({ k: 'scroll', t, l: 0, y: -1, n: -1, e: '', v: { v: x } }); v = x; } return o; };

export function importForeign(ab, ext, name) {
  const t = name.replace(/\.\w+$/, ''), r = ext === 'osu' ? osu(text(ab), t) : ext === 'sus' ? sus(text(ab), t) : ext.startsWith('mid') ? midi(new Uint8Array(ab), t) : bms(text(ab), t);
  if (!r.song.charts[0].notes.length) throw new Error('ノーツが見つかりませんでした。'); r.note = `${r.song.charts[0].notes.length}個のノーツを読み込みました。音源は「曲の管理」から設定してください。`; return r;
}

function osu(s, title) {
  const sec = {}; let cur = ''; for (const l of s.split(/\r?\n/)) { const m = /^\[(\w+)\]/.exec(l); if (m) { cur = m[1]; sec[cur] = []; } else if (l.trim() && !l.startsWith('//')) (sec[cur] ||= []).push(l); }
  const kv = (k) => Object.fromEntries((sec[k] || []).map((l) => { const i = l.indexOf(':'); return [l.slice(0, i).trim(), l.slice(i + 1).trim()]; })), G = kv('General'), M = kv('Metadata'), D = kv('Difficulty'); if (G.Mode !== '3') throw new Error('osu!mania の譜面だけ読み込めます。');
  const K = clamp(Math.round(+D.CircleSize || 4), 1, 18), all = (sec.TimingPoints || []).map((l) => l.split(',').map(Number)), tp = all.filter((a) => a[6] !== 0 && a[1] > 0); if (!tp.length) throw new Error('BPMの情報がありません。');
  const t0 = tp[0][0] / 1000, bpms = []; let tick = 0; tp.forEach((p, i) => { if (i) tick += ((p[0] - tp[i - 1][0]) / tp[i - 1][1]) * TPB; bpms.push({ t: Math.round(tick), bpm: Math.round((60000 / p[1]) * 1000) / 1000 }); });
  const T = new Timing({ bpms }), q = (ms) => { const k = T.tick(ms / 1000 - t0); for (const d of [4, 3, 8, 6, 16, 12]) { const g = TPB / d, r = Math.round(k / g) * g; if (Math.abs(T.sec(r) - T.sec(k)) < 0.003) return Math.max(0, r); } return Math.max(0, Math.round(k)); };
  const spec = K === 4 ? 'key4' : K === 8 ? 'key7' : 'keys-' + K, notes = (sec.HitObjects || []).map((l) => { const a = l.split(','), x = clamp(Math.floor((+a[0] * K) / 512), 0, K - 1), t = q(+a[2]); if (+a[3] & 128) { const e = q(parseInt(a[5], 10)); if (e > t) return { k: 'hold', t, x, w: 1, p: [{ t: e, x, w: 1 }] }; } return { k: 'tap', t, x, w: 1 }; });
  const events = scrolls(all.filter((a) => a[1] < 0 || a[6] !== 0).map((a) => [q(a[0]), a[1] < 0 ? clamp(Math.round((-100 / a[1]) * 1000) / 1000, 0.01, 10) : 1]));
  return { song: { ...base(M.TitleUnicode || M.Title || title, { name: 'EXPERT', level: '?', charter: M.Creator || '', specId: spec, offset: t0, timing: { bpms, sigs: [{ t: 0, n: 4, d: 4 }] }, notes, events }), artist: M.ArtistUnicode || M.Artist || '' }, spec: /^keys-/.test(spec) ? keySpec(K) : null };
}

function sus(s, title) {
  const meta = {}, bpmDef = {}, rows = [], len = {}, til = []; let off = 0, tpb = 480;
  for (const l of s.split(/\r?\n/)) { let m = /^#(\w+)\s+"?(.*?)"?\s*$/.exec(l); if (m && !/^\d/.test(m[1])) { meta[m[1].toUpperCase()] = m[2]; if (m[1].toUpperCase() === 'WAVEOFFSET') off = parseFloat(m[2]) || 0; continue; } m = /^#BPM(\w\w)\s*:\s*([\d.]+)/i.exec(l); if (m) { bpmDef[m[1]] = +m[2]; continue; } m = /ticks_per_beat\s+(\d+)/.exec(l); if (m) { tpb = +m[1]; continue; } m = /^#TIL(\w\w)\s*:\s*"(.*)"/i.exec(l); if (m) { if (!til.length) for (const q of m[2].split(',')) { const g = /(\d+)'(\d+):(-?[\d.]+)/.exec(q); if (g) til.push([+g[1], +g[2], +g[3]]); } continue; } m = /^#(\d{3})(\w{2,3})\s*:\s*(.+)$/.exec(l); if (m) { if (m[2] === '02') len[+m[1]] = parseFloat(m[3]); else rows.push([+m[1], m[2], m[3].replace(/\s/g, '')]); } }
  const st = [0], sig = []; let L = 4, max = Math.max(1, ...rows.map((r) => r[0])) + 1; for (let i = 0; i <= max; i++) { if (len[i] !== undefined && len[i] !== L) { L = len[i]; } if (i === 0 || (len[i] !== undefined)) sig.push({ t: Math.round(st[i] * TPB), n: Math.max(1, Math.round(L)), d: 4 }); st[i + 1] = st[i] + L; }
  const bpms = [], taps = [], dirs = [], sl = {}; const each = (r, f) => { const [m, , d] = r, n = d.length / 2, w = (st[m + 1] - st[m]) * TPB; for (let i = 0; i < n; i++) { const v = d.substr(i * 2, 2); if (v !== '00') f(Math.round(st[m] * TPB + (w * i) / n), v); } };
  for (const r of rows) { const c = r[1]; if (c === '08') each(r, (t, v) => bpmDef[v] && bpms.push({ t, bpm: bpmDef[v] })); else if (c[0] === '1') each(r, (t, v) => taps.push({ t, x: parseInt(c[1], 36), w: parseInt(v[1], 36), k: v[0] })); else if (c[0] === '5') each(r, (t, v) => dirs.push({ t, x: parseInt(c[1], 36), k: v[0] })); else if ((c[0] === '2' || c[0] === '3') && c.length === 3) each(r, (t, v) => (sl[c[0] + c[2]] ||= []).push({ t, x: parseInt(c[1], 36), w: parseInt(v[1], 36), k: v[0] })); }
  const fit = (n) => { const o = Math.max(0, ...taps.map((t) => t.x + t.w), ...Object.values(sl).flat().map((t) => t.x + t.w)) > 14 || taps.some((t) => t.x < 2) ? [0, 12 / 16] : [2, 1]; return { x: clamp((n.x - o[0]) * o[1], 0, 11.5), w: Math.max(0.5, n.w * o[1]) }; }, notes = [], used = new Set();
  for (const a of Object.values(sl)) { a.sort((p, q) => p.t - q.t); let cur = null; for (const p of a) { const q = { t: p.t, ...fit(p) }; if (p.k === '1') cur = { k: 'slide', ...q, p: [] }; else if (cur) { cur.p.push(p.k === '5' || p.k === '4' ? { ...q, k: 'shape' } : q); if (p.k === '2') { if (dirs.some((d) => d.t === p.t && d.x === p.x)) cur.k = 'slideF'; notes.push(cur); used.add(cur.t + ':' + a[0].x); cur = null; } } } }
  const heads = new Set(Object.values(sl).flat().map((p) => p.t + ':' + p.x)); for (const n of taps) { if (n.x > 15 || heads.has(n.t + ':' + n.x)) continue; const d = dirs.find((q) => q.t === n.t && q.x === n.x); notes.push({ k: d || n.k === '3' ? 'flick' : n.k === '2' ? 'ex' : n.k === '4' ? 'mine' : 'tap', t: n.t, ...fit(n), ...(d && (d.k === '3' || d.k === '4') ? { v: { dir: d.k === '3' ? -135 : -45 } } : {}) }); }
  return { song: { ...base(meta.TITLE || title, { name: 'MASTER', level: meta.PLAYLEVEL || '?', charter: meta.DESIGNER || '', specId: 'std12', offset: -off, timing: { bpms: bpms.length ? bpms : [{ t: 0, bpm: 120 }], sigs: sig }, notes, events: scrolls(til.map(([m, k, v]) => [Math.round(((st[m] ?? m * 4) + k / tpb) * TPB), clamp(v, -20, 20)])) }), artist: meta.ARTIST || '' } };
}

function bms(s, title) {
  const H = {}, ext = {}, rows = [], len = {}; for (const l of s.split(/\r?\n/)) { let m = /^\s*#(\d{3})(\w\w):(.+)$/.exec(l); if (m) { if (m[2] === '02') len[+m[1]] = parseFloat(m[3]) || 1; else rows.push([+m[1], m[2].toUpperCase(), m[3].trim()]); continue; } m = /^\s*#(\w+)\s+(.*)$/.exec(l); if (m) { const k = m[1].toUpperCase(); if (/^BPM\w\w$/.test(k)) ext[k.slice(3)] = +m[2]; else H[k] = m[2].trim(); } }
  const max = Math.max(0, ...rows.map((r) => r[0])) + 1, st = [0]; for (let i = 0; i <= max; i++) st[i + 1] = st[i] + 4 * (len[i] ?? 1);
  const ev = (r, f) => { const [m, , d] = r, n = Math.floor(d.length / 2); for (let i = 0; i < n; i++) { const v = d.substr(i * 2, 2).toUpperCase(); if (v !== '00') f(Math.round((st[m] + ((st[m + 1] - st[m]) * i) / n) * TPB), v); } };
  const bpms = [{ t: 0, bpm: parseFloat(H.BPM) || 130 }], LANE = { 6: 0, 1: 1, 2: 2, 3: 3, 4: 4, 5: 5, 8: 6, 9: 7 }, notes = [], ln = {};
  for (const r of rows) { const c = r[1]; if (c === '03') ev(r, (t, v) => bpms.push({ t, bpm: parseInt(v, 16) })); else if (c === '08') ev(r, (t, v) => ext[v] > 0 && bpms.push({ t, bpm: ext[v] })); else if (c[0] === '1' && c[1] in LANE) ev(r, (t, v) => { const x = LANE[c[1]]; if (H.LNOBJ && v === H.LNOBJ.toUpperCase()) { const p = notes.filter((n) => n.x === x && !n.p).sort((a, b) => b.t - a.t).find((n) => n.t < t); if (p) { p.k = 'hold'; p.p = [{ t, x, w: 1 }]; } } else notes.push({ k: 'tap', t, x, w: 1 }); }); else if (c[0] === '5' && c[1] in LANE) ev(r, (t) => (ln[c[1]] ||= []).push(t)); }
  for (const [k, a] of Object.entries(ln)) { a.sort((p, q) => p - q); for (let i = 0; i + 1 < a.length; i += 2) notes.push({ k: 'hold', t: a[i], x: LANE[k], w: 1, p: [{ t: a[i + 1], x: LANE[k], w: 1 }] }); }
  const sigs = [{ t: 0, n: 4, d: 4 }]; for (let i = 0; i <= max; i++) { const L = len[i] ?? 1, n = Math.max(1, Math.round(L * 4)), p = sigs[sigs.length - 1]; if (p.n !== n) { if (i === 0) sigs[0].n = n; else sigs.push({ t: Math.round(st[i] * TPB), n, d: 4 }); } }
  return { song: { ...base(H.TITLE || title, { name: 'EXPERT', level: H.PLAYLEVEL || '?', charter: H.SUBARTIST || '', specId: 'key7', offset: 0, timing: { bpms, sigs }, notes }), artist: H.ARTIST || '' } };
}

function midi(u, title) {
  let p = 0; const u32 = () => ((u[p++] << 24) | (u[p++] << 16) | (u[p++] << 8) | u[p++]) >>> 0, u16 = () => (u[p++] << 8) | u[p++], vl = () => { let v = 0, b; do { b = u[p++]; v = (v << 7) | (b & 127); } while (b & 128); return v; };
  if (u32() !== 0x4d546864) throw new Error('MIDIファイルではありません。'); u32(); u16(); const nt = u16(), div = u16(), k = TPB / div, bpms = [], sigs = [], on = new Map(), ns = [];
  for (let i = 0; i < nt && p < u.length; i++) { u32(); const end = u32() + p; let t = 0, rs = 0; while (p < end) { t += vl(); let s = u[p]; if (s & 128) { p++; rs = s; } else s = rs; if (s === 0xff) { const ty = u[p++], n = vl(); if (ty === 0x51) bpms.push({ t: Math.round(t * k), bpm: Math.round(6e10 / ((u[p] << 16) | (u[p + 1] << 8) | u[p + 2])) / 1000 }); else if (ty === 0x58) sigs.push({ t: Math.round(t * k), n: u[p], d: 1 << u[p + 1] }); p += n; } else if (s === 0xf0 || s === 0xf7) p += vl(); else { const c = s & 0xf0, a = u[p++], b = c === 0xc0 || c === 0xd0 ? 0 : u[p++], key = (s & 15) * 128 + a; if (c === 0x90 && b) on.set(key, t); else if ((c === 0x80 || c === 0x90) && on.has(key)) { ns.push({ t: on.get(key), e: t, n: a, c: s & 15 }); on.delete(key); } } } p = end; }
  if (!ns.length) throw new Error('音符が見つかりませんでした。'); const cnt = {}; for (const n of ns) if (n.c !== 9) cnt[n.c] = (cnt[n.c] || 0) + 1; const ch = Object.entries(cnt).sort((a, b) => b[1] - a[1])[0]?.[0], use = ch === undefined ? ns : ns.filter((n) => n.c === +ch), lo = Math.min(...use.map((n) => n.n)), hi = Math.max(...use.map((n) => n.n)), seen = new Set(), notes = [];
  for (const n of use.sort((a, b) => a.t - b.t)) { const t = Math.round((n.t * k) / 80) * 80, e = Math.round((n.e * k) / 240) * 240, x = Math.round(((n.n - lo) / Math.max(1, hi - lo)) * 9); if (seen.has(t + ':' + Math.floor(x / 3))) continue; seen.add(t + ':' + Math.floor(x / 3)); notes.push(e - t >= TPB ? { k: 'slide', t, x, w: 3, p: [{ t: e - 240, x, w: 3 }] } : { k: 'tap', t, x, w: 3 }); }
  return { song: base(title, { name: 'NORMAL', level: '?', specId: 'std12', offset: 0, timing: { bpms: bpms.length ? bpms : [{ t: 0, bpm: 120 }], sigs: sigs.length ? sigs : [{ t: 0, n: 4, d: 4 }] }, notes }) };
}
