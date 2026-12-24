// 音の解析(BPM・頭出し・音の立ち上がり)と、音程を保った速度変更。ワーカーから使う純粋な計算。
import { clamp } from '../core/util.js';

export function mono(ch) { const n = ch[0].length; if (ch.length === 1) return ch[0]; const o = new Float32Array(n); for (const c of ch) for (let i = 0; i < n; i++) o[i] += c[i] / ch.length; return o; }

/** 波形の表示用。1秒あたり rate 本の [最大音量]。 */
export function peaks(x, sr, rate = 100) {
  const n = Math.ceil((x.length / sr) * rate), o = new Float32Array(n), step = sr / rate;
  for (let i = 0; i < n; i++) { let m = 0; const b = Math.min(x.length, Math.floor((i + 1) * step)); for (let j = Math.floor(i * step); j < b; j += 2) { const v = Math.abs(x[j]); if (v > m) m = v; } o[i] = m; }
  return o;
}

const HOP_T = 0.005;
/** 音の立ち上がりの強さ。低音/中音/高音の3帯域で、音量の増え方を足し合わせる。 */
export function onsetEnv(x, sr) {
  const hop = Math.round(sr * HOP_T), n = Math.floor(x.length / hop), E = [new Float32Array(n), new Float32Array(n), new Float32Array(n)];
  const a1 = 1 - Math.exp((-2 * Math.PI * 180) / sr), a2 = 1 - Math.exp((-2 * Math.PI * 2500) / sr); let l1 = 0, l1b = 0, l2 = 0;
  for (let i = 0; i < n; i++) { let s0 = 0, s1 = 0, s2 = 0; for (let j = i * hop, e = j + hop; j < e; j++) { const v = x[j]; l1 += (v - l1) * a1; l1b += (l1 - l1b) * a1; l2 += (v - l2) * a2; const b = l2 - l1b, h = v - l2; s0 += l1b * l1b; s1 += b * b; s2 += h * h; } E[0][i] = Math.log1p(1e4 * s0 / hop); E[1][i] = Math.log1p(1e4 * s1 / hop); E[2][i] = Math.log1p(1e4 * s2 / hop); }
  const env = new Float32Array(n), W = [1.3, 1, 0.8];
  for (let b = 0; b < 3; b++) { const e = E[b]; for (let i = 2; i < n; i++) { const d = e[i] - (e[i - 1] + e[i - 2]) * 0.5; if (d > 0) env[i] += d * W[b]; } }
  // 局所平均を引いて、山だけ残す
  const o = new Float32Array(n), R = 40; let s = 0; for (let i = 0; i < Math.min(n, R); i++) s += env[i];
  for (let i = 0; i < n; i++) { if (i + R < n) s += env[i + R]; if (i - R - 1 >= 0) s -= env[i - R - 1]; o[i] = Math.max(0, env[i] - (s / (2 * R + 1)) * 1.2); }
  return { env: o, dt: hop / sr, bands: E }; // 44.1kHz では 5ms ちょうどにならないので、実際の間隔を返す
}

/** 山の一覧 [{t, v}] */
export function onsets({ env, dt }, { min = 0.055, sens = 1 } = {}) {
  const v = Float32Array.from(env).sort(), hi = v[Math.floor(v.length * 0.985)] || 1, th = hi * 0.22 / sens, o = [];
  for (let i = 1; i < env.length - 1; i++) if (env[i] > th && env[i] >= env[i - 1] && env[i] > env[i + 1]) { const L = o[o.length - 1], t = i * dt; if (L && t - L.t < min) { if (env[i] > L.v * hi) { L.t = t; L.v = env[i] / hi; } } else o.push({ t, v: env[i] / hi }); }
  return o;
}

/** BPM と 1拍目の位置を推定する。候補も返す(半分/倍の取り違えに備える)。 */
export function detectBpm(on, { lo = 70, hi = 220 } = {}) {
  const { env, dt } = on, n = env.length; if (n < 400) return null;
  const maxLag = Math.min(n - 1, Math.ceil(60 / lo / dt) * 4 + 8), ac = new Float32Array(maxLag + 2);
  const st = Math.max(1, Math.floor(n / 24000));
  for (let L = 1; L <= maxLag; L++) { let s = 0; for (let i = 0; i + L < n; i += st) s += env[i] * env[i + L]; ac[L] = s / (n - L); }
  const at = (f) => { const i = Math.floor(f); return i + 1 < ac.length ? ac[i] + (ac[i + 1] - ac[i]) * (f - i) : 0; };
  const cand = [];
  for (let b = lo; b <= hi; b += 0.25) { const p = 60 / b / dt; let s = 0; for (let k = 1; k <= 4; k++) { let m = 0; for (let q = -1; q <= 1; q += 0.5) m = Math.max(m, at(p * k + q)); s += m / Math.sqrt(k); } const pr = Math.exp(-(Math.log2(b / 140) ** 2) / 0.9); cand.push({ b, s: s * (0.65 + 0.35 * pr) }); }
  cand.sort((a, b) => b.s - a.s);
  const top = []; for (const c of cand) { if (top.every((t) => Math.abs(t.b - c.b) > 3)) top.push(c); if (top.length >= 5) break; }
  // 全体を通して拍の格子が合うように細かく詰める
  const comb = (b, ph) => { const p = 60 / b / dt; let s = 0, k = 0; for (let f = ph; f < n - 1; f += p, k++) { const i = Math.floor(f); s += Math.max(env[i], env[i + 1], i ? env[i - 1] : 0); } return s / Math.max(1, k); };
  const fine = (b0) => {
    let best = { s: -1 };
    const scan = (r, step) => { const c = best.b || b0; for (let b = c - r; b <= c + r + 1e-9; b += step) { const p = 60 / b / dt; for (let ph = 0; ph < p; ph += 1) { const s = comb(b, ph); if (s > best.s) best = { b, ph, s }; } } };
    scan(1.5, 0.1); scan(0.1, 0.01); const r = Math.round(best.b); if (Math.abs(best.b - r) < 0.06) { const p = 60 / r / dt; let q = { s: -1 }; for (let ph = 0; ph < p; ph += 0.5) { const s = comb(r, ph); if (s > q.s) q = { b: r, ph, s }; } if (q.s > best.s * 0.97) best = q; }
    return best;
  };
  /** 拍ごとの山の位置に直線を当てはめて、BPM と頭の位置を 1ms 前後まで詰める。 */
  const fit = (f) => {
    const p = 60 / f.b / dt, P = []; for (let k = 0, c = f.ph; c < n - 3; k++, c += p) { let m = -1, v = 0; for (let i = Math.max(1, Math.round(c) - 2); i <= Math.min(n - 2, Math.round(c) + 3); i++) if (env[i] > v) { v = env[i]; m = i; } if (m < 0) continue; const a = env[m - 1], z = env[m + 1], q = a - 2 * v + z; P.push([k, m + (q < 0 ? clamp((a - z) / (2 * q), -0.5, 0.5) : 0), v]); }
    if (P.length < 8) return f; const reg = (L) => { let w = 0, sx = 0, sy = 0, xx = 0, xy = 0; for (const [k, y, v] of L) { w += v; sx += v * k; sy += v * y; xx += v * k * k; xy += v * k * y; } const d = w * xx - sx * sx, g = d > 0 ? (w * xy - sx * sy) / d : p; return [g, (sy - g * sx) / w]; };
    let [g, o] = reg(P); const L = P.filter(([k, y]) => Math.abs(y - o - g * k) < 1.6); if (L.length >= 8) [g, o] = reg(L); let b = 60 / (g * dt); if (Math.abs(b - f.b) > 0.4) return f;
    for (const u of [1, 2, 4, 10]) { const r = Math.round(b * u) / u; if (Math.abs(b - r) < 0.035 / Math.sqrt(u)) { b = r; break; } } g = 60 / b / dt; let w = 0, s = 0; for (const [k, y, v] of L.length >= 8 ? L : P) { w += v; s += v * (y - g * k); }
    return { ...f, b, ph: Math.max(0, s / w + 0.35) };
  };
  const res = top.slice(0, 3).map((t) => { const f = fit(fine(t.b)); return { bpm: Math.round(f.b * 100) / 100, offset: f.ph * dt, score: f.s * (0.7 + 0.3 * (t.s / top[0].s)) }; }).sort((a, b) => b.score - a.score);
  // 小節頭: 4拍のうち低音が最も強い拍
  const r = res[0], p = 60 / r.bpm, low = on.bands[0], acc = [0, 0, 0, 0];
  for (let k = 0; r.offset + k * p < n * dt - 0.05; k++) { const i = Math.round((r.offset + k * p) / dt); acc[k % 4] += Math.max(0, low[Math.min(n - 1, i + 3)] - low[Math.max(0, i - 6)]); }
  let bar = 0; for (let k = 1; k < 4; k++) if (acc[k] > acc[bar] * 1.04) bar = k;
  return { bpm: r.bpm, offset: r.offset + bar * p, candidates: res.map((c) => c.bpm) };
}

/** 音程を保って速さを変える(WSOLA)。rate<1 で遅く。 */
export function stretch(chs, sr, rate, onProg) {
  const N = Math.round(sr * 0.06) & ~1, H = N >> 1, S = Math.round(sr * 0.012), n = chs[0].length, out = Math.ceil(n / rate) + N, ref = mono(chs), res = chs.map(() => new Float32Array(out)), win = new Float32Array(N);
  for (let i = 0; i < N; i++) win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N);
  let prev = 0; const D = 6;
  for (let o = 0, k = 0; o + N < out; o += H, k++) {
    const want = Math.round(o * rate); let pos = want;
    if (k) { // 直前の続きと最も似ている位置を探す
      const nat = prev + H; let best = -Infinity;
      for (let d = -S; d <= S; d += 4) { const c = want + d; if (c < 0 || c + N >= n || nat + H >= n) continue; let s = 0, e = 1e-6; for (let i = 0; i < H; i += D) { const v = ref[c + i]; s += v * ref[nat + i]; e += v * v; } s /= Math.sqrt(e); if (s > best) { best = s; pos = c; } }
    }
    if (pos + N >= n) break;
    for (let c = 0; c < chs.length; c++) { const x = chs[c], y = res[c]; for (let i = 0; i < N; i++) y[o + i] += x[pos + i] * win[i]; }
    prev = pos; if (onProg && k % 400 === 0) onProg(o / out);
  }
  return res;
}

/** MP3 などの ID3v2 タグから曲名・アーティスト・画像を読む。 */
export function readTags(buf) {
  const u = new Uint8Array(buf), out = {}; if (!(u[0] === 0x49 && u[1] === 0x44 && u[2] === 0x33)) return out;
  const ver = u[3], ss = (i) => (u[i] << 21) | (u[i + 1] << 14) | (u[i + 2] << 7) | u[i + 3], end = Math.min(u.length, 10 + ss(6)); let p = 10;
  const dec = (a, enc) => { try { let s = new TextDecoder(['iso-8859-1', 'utf-16', 'utf-16be', 'utf-8'][enc] || 'utf-8').decode(a); if (enc === 0 && /[\x80-\xff]/.test(s)) { try { s = new TextDecoder('shift_jis', { fatal: true }).decode(a); } catch { /* そのまま */ } } return s.replace(/\0+.*$/s, '').trim(); } catch { return ''; } };
  while (p + 10 < end) {
    const id = String.fromCharCode(...u.subarray(p, p + (ver === 2 ? 3 : 4))); if (!/^[A-Z0-9]+$/.test(id)) break;
    const sz = ver === 2 ? (u[p + 3] << 16) | (u[p + 4] << 8) | u[p + 5] : ver === 4 ? ss(p + 4) : (u[p + 4] << 24) | (u[p + 5] << 16) | (u[p + 6] << 8) | u[p + 7], b = p + (ver === 2 ? 6 : 10); if (sz <= 0 || b + sz > end) break;
    const d = u.subarray(b, b + sz);
    if (id === 'TIT2' || id === 'TT2') out.title = dec(d.subarray(1), d[0]); else if (id === 'TPE1' || id === 'TP1') out.artist = dec(d.subarray(1), d[0]); else if (id === 'TBPM') out.bpm = parseFloat(dec(d.subarray(1), d[0])) || undefined; else if (id === 'APIC' && sz < 8e6) {
      let i = 1; while (d[i]) i++; const mime = dec(d.subarray(1, i), 0); i += 2; if (d[0] === 1 || d[0] === 2) { while (i + 1 < d.length && (d[i] || d[i + 1])) i += 2; i += 2; } else { while (d[i]) i++; i++; } out.image = { mime: mime.includes('png') ? 'image/png' : 'image/jpeg', data: d.slice(i) };
    }
    p = b + sz;
  }
  return out;
}
export const clampRate = (r) => clamp(r, 0.25, 2);
