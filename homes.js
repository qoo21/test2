// 新しいホームのデザイン。どれも、選ぶのは「遊ぶ・描く・作る」の3つだけ。目立つものは1つにしぼる。
import { audio } from '../audio/engine.js';
import { clamp, hexRgb, mixHex } from '../core/util.js';
import { jacketColors, jacketUrl } from '../gfx/jacket.js';
import { ENV, get, go, setting, useApp } from './store.js';
import { Btn, Icon, Sheet, click, html, useEffect, useLayoutEffect, useRef, useState } from './kit.js';
import { G } from './gfx.js';
import { SKINS } from './skins.js';
import { stopPreview } from './music.js';

export const HOMES = [['skin', 'SAME AS THEME', '選んだデザインのホームをそのまま使う'], ['line', 'LINE', '曲の波形の上に、言葉が立つ'], ['type', 'TYPE', '大きな文字が、絵の具の窓になる'], ['slash', 'SLASH', '斜めに割った面から選ぶ'], ['dial', 'DIAL', '大きな円盤を回して選ぶ'], ['silk', 'SILK', '光の帯だけの静かな画面']];
export const MAIN = [{ k: 'play', e: 'PLAY', t: '遊ぶ', v: '遊ぶ', s: '曲をえらんで叩く', go: ['select'] }, { k: 'edit', e: 'CREATE', t: '譜面を描く', v: '描く', s: '好きな曲の譜面を作る', go: ['select', { mode: 'edit' }] }, { k: 'spec', e: 'CUSTOM', t: '仕様を作る', v: '作る', s: 'レーンやノーツから、自分の音ゲーを作る', go: ['specs'] }];
export const SUB = [['library', '読み込み', 'folder', 'IMPORT'], ['calib', 'タイミング調整', 'wave', 'TIMING'], ['settings', '設定', 'gear', 'OPTIONS'], ['help', '使い方', 'help', 'HELP']];

const FALL = ['#4aa3ff', '#ff5c9a', '#ffd45e'];
/** 選んでいる曲の色。 */
export function useColors(song) { const [, f] = useState(0), c = song ? jacketColors(song, () => f((n) => n + 1)) : null, last = useRef(FALL); if (c) last.current = c; return last.current; }
/** 暗い背景に使う色。黄色は暗くすると濁るので、赤みへ寄せる。 */
const deep = (c) => { const [r, g, b] = hexRgb(c), mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn || 1e-6, H = (mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60; if (H < 38 || H > 100) return c; const k = H < 75 ? 1 : (100 - H) / 25; return mixHex(c, '#ff5a2c', 0.72 * k); };
/** 毎フレーム呼ぶ。動きを減らす設定のときは、ゆっくりにする。 */
function useFrame(f, deps = []) { const r = useRef(f); r.current = f; useEffect(() => { let on = 1, l = 0; const g = (t) => { if (!on) return; requestAnimationFrame(g); const dt = Math.min(0.05, (t - l) / 1000); l = t; if (!document.hidden) r.current(dt, t / 1000); }; requestAnimationFrame(g); return () => { on = 0; }; }, deps); }
/** このホームの背景。f(もとの設定) → 新しい設定 */
function useScene(f) { const r = useRef(f); r.current = f; useLayoutEffect(() => { const g = (o) => r.current(o); G.scene = g; return () => { if (G.scene === g) G.scene = null; }; }, []); }
const calm = () => !get().settings.motion;
/** 横長の並べ方にするか。Claude の横の枠のような、ほぼ正方形の画面も横長で見せる。 */
export const isWide = (w, h) => w > h * 0.92;

const Nav = ({ open, cls = '' }) => html`<nav class=${'hn ' + cls} aria-label="その他">${SUB.map(([k, j, , t]) => html`<button type="button" key=${k} title=${j} aria-label=${j} onClick=${click(() => open([k]))}>${t}</button>`)}${ENV.artifact ? html`<claude-share></claude-share>` : null}</nav>`;
const Logo = () => html`<h1 class="hl">OTOGRAPH</h1>`;
/** 最後に選んだ曲。押すと、すぐ遊べる。 */
const Now = ({ song, open }) => { const last = get().settings.last, c = song?.charts.find((x) => x.id === last?.chart) || song?.charts[0]; return song && c ? html`<button type="button" class="hs" onClick=${click(() => { stopPreview(); open(['play', { song: song.id, chart: c.id }]); }, 'decide')}><img src=${jacketUrl(song, 128)} alt="" draggable="false" /><span><b>${song.title}</b><small>${c.name} ${c.level}</small></span></button>` : null; };

// ---- ライン ----
/** 1本の線が、曲の波形になって揺れる。言葉はその線の上に立ち、線と一緒に揺れる。縦の画面では線が縦になり、言葉も縦書きで寄りかかる。 */
function Line({ w, h, it, hot, hit, open, song }) {
  const C = useColors(song), cv = useRef(null), box = useRef(null), S = useRef({ a: new Float32Array(2048), v: new Float32Array(200), k: 0, hit: 0 }), land = isWide(w, h);
  useScene((o) => ({ ...o, style: 'aura', colors: C.map(deep), bright: 0.9, vig: 0.3, vp: [w / 2, h / 2] }));
  useEffect(() => { if (hit >= 0) S.current.hit = 1; }, [hit]);
  useFrame((dt, t) => {
    const c = cv.current, q = S.current; if (!c) return; const d = Math.min(2, devicePixelRatio || 1), W = Math.round(w * d), H = Math.round(h * d); if (c.width !== W || c.height !== H) { c.width = W; c.height = H; } const g = c.getContext('2d'), n = q.v.length, on = audio.wave(q.a), vol = Math.max(0.12, audio.vol.music * audio.vol.master), slow = calm() ? 0.25 : 1; let e = 0;
    for (let i = 0; i < n; i++) { let v = 0; if (on) { const j = Math.floor((i / n) * 1500); v = (q.a[j] + q.a[j + 2] + q.a[j + 4] + q.a[j + 6]) / 4 / vol; } e += Math.abs(v); const y = Math.tanh(v * 1.5) * slow; q.v[i] += (y - q.v[i]) * (Math.abs(y) > Math.abs(q.v[i]) ? 0.45 : 0.22); } q.k += ((e / n > 0.004 ? 1 : 0) - q.k) * 0.06; q.hit = Math.max(0, q.hit - dt * 3);
    const len = land ? w : h, base = land ? h * LINE_Y : w * LINE_X, amp = (land ? h * 0.085 : w * 0.10), raw = (p) => { const x = clamp(p / len, 0, 1) * (n - 1), i = Math.floor(x), f = x - i, a = q.v[i] + ((q.v[i + 1] ?? q.v[i]) - q.v[i]) * f, tt = t * slow, idle = Math.sin(p * 0.0042 + tt * 0.9) * 0.15 + Math.sin(p * 0.0105 - tt * 1.3) * 0.07 + Math.sin(p * 0.027 + tt * 2.1) * 0.018; return (a * q.k + idle * (1 - q.k * 0.7)) * amp * Math.min(1, Math.sin(Math.PI * clamp(p / len, 0, 1)) * 2.4 + 0.15); };
    // 選んだ言葉の足元は、まっすぐな判定線になる
    const mid = q.mx === undefined ? 0 : raw(q.mx + q.mw / 2), off = (p) => { if (q.mx === undefined) return raw(p); const r = land ? 90 : 60, u = clamp(Math.max(q.mx - p, p - q.mx - q.mw) / r, 0, 1), k = u * u * (3 - 2 * u); return mid + (raw(p) - mid) * k; };
    // 言葉も線に乗せる
    const B = [...box.current.children], o0 = land ? box.current.offsetLeft : box.current.offsetTop; let mx = 0, mw = 0; for (const b of B) { const p = o0 + (land ? b.offsetLeft + b.offsetWidth / 2 : b.offsetTop + b.offsetHeight / 2), y = off(p); b.style.transform = land ? `translateY(${y.toFixed(1)}px)` : `translateX(${y.toFixed(1)}px)`; if (b.classList.contains('on')) { mx = o0 + (land ? b.offsetLeft : b.offsetTop); mw = land ? b.offsetWidth : b.offsetHeight; } } q.mx = q.mx === undefined ? mx : q.mx + (mx - q.mx) * 0.28; q.mw = q.mw === undefined ? mw : q.mw + (mw - q.mw) * 0.28;
    g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, w, h); const P = new Path2D(); for (let p = 0; p <= len + 6; p += 6) { const y = base + off(p); land ? P.lineTo(p, y) : P.lineTo(y, p); } const F = new Path2D(P); if (land) { F.lineTo(w, h); F.lineTo(0, h); } else { F.lineTo(0, h); F.lineTo(0, 0); }
    const fg = land ? g.createLinearGradient(0, base - amp, 0, h) : g.createLinearGradient(base + amp, 0, 0, 0); fg.addColorStop(0, C[0] + '3a'); fg.addColorStop(1, C[0] + '05'); g.fillStyle = fg; g.fill(F); const lg = land ? g.createLinearGradient(0, 0, w, 0) : g.createLinearGradient(0, 0, 0, h); if (land) { lg.addColorStop(0, C[0]); lg.addColorStop(0.5, '#ffffff'); lg.addColorStop(1, C[1]); } else { const u = 64 / h, z = 1 - 158 / h; lg.addColorStop(0, C[0] + '00'); lg.addColorStop(u, C[0] + '00'); lg.addColorStop(u + 0.05, C[0]); lg.addColorStop(0.45, '#ffffff'); lg.addColorStop(z - 0.06, C[1]); lg.addColorStop(z, C[1] + '00'); lg.addColorStop(1, C[1] + '00'); } g.lineJoin = 'round'; g.strokeStyle = lg; g.globalAlpha = 0.2 + 0.5 * q.hit; g.lineWidth = 13; g.stroke(P); g.globalAlpha = 1; g.lineWidth = 3; g.stroke(P);
    g.strokeStyle = '#fff'; g.lineWidth = 7 + q.hit * 9; g.lineCap = 'butt'; g.beginPath(); for (let p = q.mx; p <= q.mx + q.mw; p += 6) { const y = base + off(p); land ? g.lineTo(p, y) : g.lineTo(y, p); } g.stroke();
  }, [w, h]);
  const sm = land ? Math.min(h * 0.082, w * 0.043) : clamp(h * 0.026, 14, 26), gap = land ? clamp(w * 0.03, 16, 50) : h * 0.024, rest = MAIN.reduce((a, m, i) => a + (i === hot ? 0 : m.e.length), 0) * sm * (land ? 0.74 : 1.02), big = (n) => (land ? Math.min(h * 0.31, (w * 0.95 - rest - gap * 2) / (n * 0.74)) : Math.min(w * 0.36, (h - 86 - 176 - rest - gap * 2) / (n * 1.02)));
  return html`<canvas class="hcv" ref=${cv} aria-hidden="true"></canvas><${Logo} /><${Nav} open=${open} /><div class="lw" ref=${box} style=${`gap:${gap.toFixed(0)}px`}>${MAIN.map((m, i) => html`<button key=${m.k} ...${it(i)} class=${hot === i ? 'on' : ''} style=${`font-size:${(hot === i ? big(m.e.length) : sm).toFixed(1)}px`}><b>${m.e}</b></button>`)}</div><p class="ls" key=${hot}>${MAIN[hot].s}</p><${Now} song=${song} open=${open} />`;
}
const LINE_Y = 0.6, LINE_X = 0.13;

// ---- タイポ ----
/** 選んだ言葉が、画面いっぱいの大きさになる。文字の中だけに、流れる絵の具が見える。 */
function Type({ w, h, it, hot, hit, open, song }) {
  const C = useColors(song), M = useRef({ cv: null, n: 0, g: [0.4, 0.4, 0.4], ch: null, sharp: false }), land = isWide(w, h), [ready, setReady] = useState(0), T = MAIN.map((m) => m.v);
  // 6文字それぞれの、行き先の中心と大きさ
  const top = land ? 70 : 78, bot = land ? 58 : 242, S = land ? Math.min(h - top - bot, w * 0.335) : Math.min((h - top - bot) / 2, w * 0.92), x0 = land ? Math.max(w * 0.035, 20) : (w - S) / 2, y0 = land ? top + (h - top - bot - S) / 2 : top, s2 = land ? Math.min(w * 0.108, S * 0.34) : Math.min(w * 0.165, 74), rx = x0 + S * 2 + w * 0.028, others = [0, 1, 2].filter((i) => i !== hot), ox = Math.max(16, Math.min((w - S) / 2 + 4, w - 18 - s2 * 4.5));
  const at = (i, j) => { if (i === hot) return land ? { x: x0 + S * (j + 0.5), y: y0 + S / 2, s: S } : { x: w / 2, y: y0 + S * (j + 0.5), s: S }; const k = others.indexOf(i); return land ? { x: rx + s2 * (j + 0.5), y: y0 + S - s2 * (0.5 + (1 - k) * 1.14), s: s2 } : { x: ox + s2 * (j + 0.5) + k * s2 * 2.5, y: h - bot + 30 + s2 / 2, s: s2 }; };
  const box = (i) => { const a = at(i, 0), b = at(i, 1), r = a.s / 2; return `left:${(a.x - r).toFixed(1)}px;top:${(a.y - r).toFixed(1)}px;width:${(b.x - a.x + a.s).toFixed(1)}px;height:${(b.y - a.y + a.s).toFixed(1)}px`; };
  useEffect(() => { let on = 1; Promise.resolve(document.fonts?.load('900 100px "M PLUS 2"', T.join(''))).catch(() => {}).then(() => on && setReady(1)); return () => { on = 0; }; }, []); useLayoutEffect(() => { M.current.sharp = false; }, [w, h, ready, hot]);
  const draw = (dt) => {
    const q = M.current, P = T.flatMap((t, i) => [...t].map((ch, j) => ({ ch, i, ...at(i, j) }))), snap = !q.ch || calm() || q.w !== w || q.h !== h, k = snap ? 1 : 1 - Math.exp(-dt * 15); let mv = 0; q.w = w; q.h = h; q.ch = P.map((p, n) => { const o = q.ch?.[n] || p, r = { ...p }; for (const c of ['x', 'y', 's']) { r[c] = o[c] + (p[c] - o[c]) * k; const d = Math.abs(p[c] - r[c]); if (d < 0.35) r[c] = p[c]; else mv = 1; } return r; }); if (!mv && q.sharp) return;
    // 動いている間は軽い大きさで描き、止まったら細かく描き直す
    q.sharp = !mv; const d = mv ? Math.min(1, 900 / Math.max(w, h)) : Math.min(2, devicePixelRatio || 1), c = (q.cv ||= document.createElement('canvas')), W = Math.max(2, Math.round(w * d)), H = Math.max(2, Math.round(h * d)); if (c.width !== W || c.height !== H) { c.width = W; c.height = H; } const g = c.getContext('2d'); g.setTransform(d, 0, 0, d, 0, 0); g.globalCompositeOperation = 'source-over'; g.fillStyle = '#000'; g.fillRect(0, 0, w, h); g.globalCompositeOperation = 'lighter'; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
    for (const p of q.ch) { g.font = `900 ${(p.s * 1.07).toFixed(2)}px "M PLUS 2","Hiragino Sans","Yu Gothic UI",sans-serif`; const m = g.measureText(p.ch); g.fillStyle = ['#f00', '#0f0', '#00f'][p.i]; g.fillText(p.ch, p.x, p.y + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2); } q.n++;
  };
  useScene((o) => { const q = M.current; draw(o.dt); q.g = q.g.map((v, i) => v + ((hit === i ? 2 : hot === i ? 1.08 : 0.5) - v) * Math.min(1, o.dt * 11)); return { ...o, style: 'ink', colors: C, bright: 0.86, plain: [0.022, 0.022, 0.028], vp: [w / 2, h / 2], mask: { cv: q.cv, key: q.n, gain: q.g } }; });
  return html`<${Logo} /><${Nav} open=${open} />${MAIN.map((m, i) => html`<button key=${m.k} ...${it(i)} class=${`tw ${hot === i ? 'on' : ''}`} aria-label=${m.t} style=${box(i)}></button>`)}<p class="ts" key=${hot} style=${land ? `left:${(rx + 4).toFixed(0)}px;top:${(y0 + S * 0.05).toFixed(0)}px` : `left:${(ox + 2).toFixed(0)}px;top:${(h - bot + 44 + s2).toFixed(0)}px`}><b>${MAIN[hot].t}</b>${MAIN[hot].s}</p>`;
}

// ---- スラッシュ ----
const ChartArt = () => { const N = [[0, 40, 3, 0], [3, 40, 3, 0], [8, 95, 4, 1], [1, 150, 3, 2], [6, 205, 3, 0], [9, 205, 3, 0], [4, 262, 4, 3], [0, 318, 3, 0], [7, 318, 3, 2], [2, 372, 3, 0]], F = ['#fff', '#ffe14d', '#ff7ab8', '#8effc7'], one = (dy) => html`<g transform=${`translate(0 ${dy})`} key=${dy}><path d="M120 95 L160 95 L120 262 L80 262 Z" fill="#8effc7" opacity=".45" transform="translate(0 0)" />${N.map(([x, y, w, c], i) => html`<rect key=${i} x=${x * 20 + 1.5} y=${y} width=${w * 20 - 3} height="11" rx="2" fill=${F[c]} />`)}${[0, 1, 2, 3, 4, 5, 6, 7].map((i) => html`<line key=${'l' + i} x1="0" x2="240" y1=${i * 50} y2=${i * 50} stroke="#fff" stroke-width=${i % 4 ? 0.6 : 1.8} opacity=${i % 4 ? 0.45 : 0.9} />`)}</g>`; return html`<svg class="art" viewBox="0 0 240 400" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><rect width="240" height="400" fill="#1a35e8" /><g class="mv">${one(-400)}${one(0)}</g>${[0, 2, 4, 6, 8, 10, 12].map((i) => html`<line key=${i} x1=${i * 20} x2=${i * 20} y1="0" y2="400" stroke="#fff" stroke-width=".8" opacity=".5" />`)}</svg>`; };
const SpecArt = () => html`<svg class="art" viewBox="0 0 400 400" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><rect width="400" height="400" fill="#e8322c" /><g fill="none" stroke="#fff" class="spn">${[0, 1, 2, 3, 4].map((i) => html`<circle key=${i} cx="200" cy="170" r=${26 + i * 34} stroke-width=${i === 4 ? 5 : 1.4} opacity=${i === 4 ? 1 : 0.6} />`)}${Array.from({ length: 12 }, (_, i) => { const a = (i * Math.PI) / 6; return html`<line key=${'s' + i} x1=${200 + Math.cos(a) * 26} y1=${170 + Math.sin(a) * 26} x2=${200 + Math.cos(a) * 162} y2=${170 + Math.sin(a) * 162} stroke-width="1.2" opacity=".55" />`; })}${[[0.4, 94, '#ffe14d'], [2.1, 128, '#fff'], [3.7, 60, '#fff'], [4.6, 128, '#12e0c0'], [5.5, 94, '#fff']].map(([a, r, c], i) => html`<circle key=${'n' + i} cx=${200 + Math.cos(a) * r} cy=${170 + Math.sin(a) * r} r=${7 + r * 0.06} fill=${c} stroke="none" />`)}</g></svg>`;
/** 斜めに割った3枚。選んだ面が広がり、色がつく。 */
function Slash({ w, h, it, hot, hit, open, song }) {
  const land = isWide(w, h); useScene((o) => ({ ...o, style: 'none', plain: [0.02, 0.02, 0.026] }));
  return html`<div class="sl">${MAIN.map((m, i) => html`<button key=${m.k} ...${it(i)} class=${`${hot === i ? 'on' : ''} ${hit === i ? 'hit' : ''} s-${m.k}`}><i class="in">${i === 0 ? html`<img class="art" src=${song ? jacketUrl(song, 768) : ''} alt="" draggable="false" />` : i === 1 ? html`<${ChartArt} />` : html`<${SpecArt} />`}</i><span><b>${m.e}</b><small>${m.s}</small></span></button>`)}</div><${Logo} /><${Nav} open=${open} />${land ? null : html`<${Now} song=${song} open=${open} />`}`;
}

// ---- ダイヤル ----
/** 端からはみ出した大きな円盤。回すか、上下で選ぶ。 */
function Dial({ w, h, press, setHot, hot, hit, open, song }) {
  const C = useColors(song), land = isWide(w, h), L = [...MAIN.map((m, i) => ({ t: m.e, s: m.s, i, big: 1 })), ...SUB.map(([k, , , t]) => ({ t, k }))], n = L.length, S = useRef({ a: hot, spin: 0, wheel: 0, drag: null }), ring = useRef(null), dots = useRef(null), disc = useRef(null), list = useRef(null), now = useRef(null), mod = (v) => ((v % n) + n) % n, off = (v) => mod(v + n / 2) - n / 2; now.current = hot; // off: 輪の上での近いほうの差
  const cy = land ? h * 0.5 : h * 0.43, R = land ? Math.min(h * 0.66, w * 0.47) : Math.min(w * 0.66, Math.min(cy - 24, h - 96 - cy) / 0.794 - 30), cx = land ? Math.max(-R * 0.32, w * 0.04 - R * 0.35) : -R * 0.56, gap = land ? 5.5 : 6, step = land ? Math.min(15.5, ((Math.asin(Math.min(0.99, (h * 0.488 - 24) / (R + 30))) * 180) / Math.PI - gap) / 3) : 15.5, D = R * (land ? 0.55 : 0.7);
  useScene((o) => ({ ...o, style: 'aura', colors: [deep(C[0]), mixHex(deep(C[0]), '#14208a', 0.55), deep(C[1])], bright: 0.72, vig: 0.4, vp: [w / 2, h / 2] }));
  useFrame((dt) => {
    const q = S.current, tg = q.drag ? q.drag.v : q.a + off(hot - q.a); q.a += (tg - q.a) * Math.min(1, dt * (q.drag ? 30 : calm() ? 60 : 13)); q.spin += dt * (G.beat ? 40 : 8) * (calm() ? 0 : 1); ring.current?.setAttribute('transform', `rotate(${(-q.a * step).toFixed(2)})`); disc.current?.setAttribute('transform', `rotate(${q.spin.toFixed(1)})`);
    [...(list.current?.children || [])].forEach((el, i) => { const d = off(i - q.a), ad = Math.abs(d), a = ((d * step + Math.sign(d) * Math.min(1, ad) * gap) * Math.PI) / 180, near = Math.max(0, 1 - ad), edge = clamp((n / 2 - ad) / 0.42, 0, 1), x = cx + Math.cos(a) * (R + (land ? 34 : 20) + near * (land ? 26 : 8)), y = cy + Math.sin(a) * (R + 30); el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translateY(-50%) scale(${(L[i].big ? (land ? 0.34 : 0.56) + near * (land ? 0.66 : 0.44) : 0.62 + near * 0.38).toFixed(3)})`; el.style.opacity = (clamp(1.12 - ad * 0.12, 0, 1) * edge).toFixed(2); el.style.pointerEvents = edge < 0.5 ? 'none' : ''; const c = dots.current?.children[i]; if (c) { const r = (d * step * Math.PI) / 180; c.setAttribute('cx', (R * 0.89 * Math.cos(r)).toFixed(1)); c.setAttribute('cy', (R * 0.89 * Math.sin(r)).toFixed(1)); c.setAttribute('opacity', (edge * (0.5 + 0.5 * near)).toFixed(2)); } });
  }, [w, h, hot]);
  const act = (i) => () => { const o = L[i]; if (performance.now() - (S.current.turned || -999) < 260) return; if (o.big) return press(i)(); audio.play('decide', 0, 0.5); const far = i !== hot && !calm(); setHot(i); if (far) setTimeout(() => open([o.k]), 190); else open([o.k]); }, move = (i) => { if (i === now.current) return; audio.play('uiMove', 0, 0.35); setHot(i); };
  const dn = (e) => { S.current.drag = { y: e.clientY, a: S.current.a, v: S.current.a, wait: !!e.target.closest('.dl') }; if (!S.current.drag.wait) e.currentTarget.setPointerCapture?.(e.pointerId); }, mv = (e) => { const q = S.current.drag; if (!q) return; if (q.wait) { if (Math.abs(e.clientY - q.y) < 9) return; q.wait = false; q.y = e.clientY; e.currentTarget.setPointerCapture?.(e.pointerId); } S.current.turned = performance.now(); q.v = q.a - (e.clientY - q.y) / (R * 0.0174 * step); move(mod(Math.round(q.v))); }, up = () => { S.current.drag = null; }, wh = (e) => { const q = S.current; q.wheel += e.deltaY; if (Math.abs(q.wheel) > 50) { move(mod(hot + Math.sign(q.wheel))); q.wheel = 0; } };
  const hand = { onPointerDown: dn, onPointerMove: mv, onPointerUp: up, onPointerCancel: up, onWheel: wh }; // 文字の上から回し始めてもよい
  const o = L[hot] || L[0], tick = (i, a, b, op, sw) => { const t = (i * Math.PI) / 180, x = Math.cos(t), y = Math.sin(t); return html`<line key=${i} x1=${(x * a).toFixed(1)} y1=${(y * a).toFixed(1)} x2=${(x * b).toFixed(1)} y2=${(y * b).toFixed(1)} opacity=${op} stroke-width=${sw} />`; };
  return html`<div class="dpad" ...${hand}><svg class="hcv" viewBox=${`0 0 ${w} ${h}`} aria-hidden="true"><defs><clipPath id="dcl"><circle r=${D} /></clipPath></defs><g transform=${`translate(${cx} ${cy})`}><circle r=${R} fill="#00000040" stroke="#fff" stroke-width="2" /><g ref=${ring} stroke="#fff">${Array.from({ length: 360 }, (_, i) => tick(i, R * (i % 5 ? 0.975 : i % 15 ? 0.955 : 0.93), R, i % 5 ? 0.4 : i % 15 ? 0.75 : 1, i % 15 ? 1 : 2.4))}</g><g ref=${dots} fill="#fff">${L.map((x, i) => html`<circle key=${'c' + i} r=${x.big ? 5.5 : 3} />`)}</g><circle r=${R * 0.79} fill="none" stroke="#fff" stroke-width="1" opacity=".5" /><g ref=${disc}>${song ? html`<g clip-path="url(#dcl)"><image href=${jacketUrl(song, 768)} x=${-D} y=${-D} width=${D * 2} height=${D * 2} preserveAspectRatio="xMidYMid slice" /></g>` : null}<circle r=${D} fill="none" stroke="#fff" stroke-width="2" /></g><circle r=${R * 0.05} fill="#0b0c14" stroke="#fff" stroke-width="2" /><path d=${`M${D + R * 0.05} 0H${R + (land ? 22 : 12)}`} stroke=${C[1]} stroke-width="5" /><path d=${`M${R + (land ? 30 : 17)} 0l-16 -9v18z`} fill=${C[1]} /></g></svg></div>
    <div class="dls" ref=${list} ...${hand}>${L.map((x, i) => html`<button type="button" key=${x.t} class=${`dl ${x.big ? 'big' : ''} ${i === hot ? 'on' : ''} ${hit === i ? 'hit' : ''}`} onClick=${act(i)} data-k=${x.k || MAIN[i]?.k}>${x.t}</button>`)}</div><${Logo} /><p class="ds" key=${hot} style=${land ? `left:${(cx + R + 92).toFixed(0)}px;top:${(cy + Math.min(h * 0.185, w * 0.11) * 0.5 + 4).toFixed(0)}px` : `left:${(cx + R + 32).toFixed(0)}px;top:${(cy + w * 0.062 + 6).toFixed(0)}px`}>${o.s || { library: '譜面や仕様のファイルを取り込む', calib: '音と判定のズレを直す', settings: 'デザイン・音・操作を変える', help: '遊び方と作り方' }[o.k]}</p><${Now} song=${song} open=${open} />${ENV.artifact ? html`<nav class="hn"><claude-share></claude-share></nav>` : null}`;
}

// ---- シルク ----
/** 光の帯だけの、静かな画面。 */
function Silk({ w, h, it, hot, hit, open, song }) {
  const C = useColors(song); useScene((o) => ({ ...o, style: 'silk', colors: C, bright: 1.15, vig: 0.25, vp: [w / 2, h / 2] }));
  return html`<${Logo} /><${Nav} open=${open} /><div class="kw">${MAIN.map((m, i) => html`<button key=${m.k} ...${it(i)} class=${`${hot === i ? 'on' : ''} ${hit === i ? 'hit' : ''}`}><b>${m.e}</b><small>${m.s}</small></button>`)}</div><${Now} song=${song} open=${open} />`;
}

export const VIEWS = { line: Line, type: Type, slash: Slash, dial: Dial, silk: Silk };
/** 選べる数。 */
export const countOf = (id) => (id === 'dial' ? MAIN.length + SUB.length : MAIN.length);

/** ホームのデザインを選ぶ。押すと、すぐ後ろの画面が変わる。 */
const Card = ({ on, name, text, img, pick }) => html`<button type="button" role="radio" aria-checked=${on ? 'true' : 'false'} class=${on ? 'on' : ''} onClick=${click(pick)}><i class="th" style=${`background-image:url(img/${img}.jpg)`}></i><span>${name}<small>${text}</small></span></button>`;
/** 画面のデザインを選ぶ。rich=true は、ホームから結果までを作り込んだ一式(選ぶとホームも替わる)。 */
export function SkinCards({ rich, cls = '' }) {
  const st = useApp((s) => s.settings); return html`<div class=${'cards ' + cls} role="radiogroup" aria-label=${rich ? '画面のデザイン' : 'これまでの画面のデザイン'}>${Object.entries(SKINS).filter(([, v]) => !!v.rich === !!rich).map(([k, v]) => html`<${Card} key=${k} on=${st.skin === k && (!rich || st.homeUI === 'skin')} name=${v.name} text=${v.text} img=${'skin-' + k} pick=${() => setting(rich ? { skin: k, homeUI: 'skin' } : { skin: k, ...(SKINS[st.skin]?.rich && st.homeUI === 'skin' ? { homeUI: 'line' } : {}) })} />`)}</div>`;
}
export function HomePicker({ onClose, list }) {
  const id = useApp((s) => s.settings.homeUI), B = html`<div class="cards hpick" role="radiogroup" aria-label="ホームのデザイン">${HOMES.map(([k, t, d]) => html`<${Card} key=${k} on=${id === k} name=${t} text=${d} img=${'home-' + k} pick=${() => setting({ homeUI: k })} />`)}</div>`;
  return list ? B : html`<${Sheet} title="THEME" cls="half" onClose=${onClose}><p class="hp1">ホームから曲選び、結果まで、画面ごと替わります。</p><${SkinCards} rich cls="hpick" /><h3 class="hp2">Home only</h3>${B}<p><${Btn} cls="sm" icon="gear" onClick=${() => go('settings', { tab: 'look' })}>これまでのデザインと、色や背景の設定<//></p><//>`;
}
/** いつも見える、規約とプライバシーの入口。 */
export const Legal = () => html`<button type="button" class="legal" title="規約とプライバシー" aria-label="規約とプライバシー" onClick=${click(() => go('policy'))}>Terms & Privacy</button>`;
export { Icon, hexRgb };
