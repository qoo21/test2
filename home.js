// ホーム。デザインごとに、レーン・表紙・機材・星図の形で並べる。
import { ENV, get, go, home, setting, songById, useApp } from './store.js';
import { Btn, Icon, click, html, useEffect, useRef, useState, useWin } from './kit.js';
import { audio } from '../audio/engine.js';
import { jacketUrl } from '../gfx/jacket.js';
import { G } from './gfx.js';
import { preview, stopPreview } from './music.js';
import { SKINS, nowSong, skinId } from './skins.js';
import { RICH_HOME } from './arcade.js';
import { AbyssHome } from './abyss.js';
import { HomePicker, Legal, MAIN, SUB, VIEWS, countOf, isWide } from './homes.js';

const Subs = ({ open }) => html`<nav class="hnav" aria-label="その他">${SUB.map(([k, j, i, t]) => html`<${Btn} key=${k} icon=${i} title=${j} onClick=${() => open([k])}>${t}<//>`)}</nav>`;

/** これまでの4種類を横長で並べるか。画面全体の「port」の条件(main.js)と合わせる。 */
const flat = (w, h) => w > h * 1.05 && !(w < 900 && h >= 560);

export function Home() {
  const { w, h } = useWin(), id = useApp(() => skinId()), ui = useApp((s) => (VIEWS[s.settings.homeUI] || s.settings.homeUI === 'skin' ? s.settings.homeUI : 'line')), song = useApp(() => nowSong()), [hot, setHot] = useState(0), [hit, setHit] = useState(-1), [pick, setPick] = useState(false), old = ui === 'skin', n = countOf(ui);
  useEffect(() => { G.cover = false; if (song && audio.ready) preview(song); }, [song?.id]); useEffect(() => () => stopPreview(), []); useEffect(() => { setHot(0); }, [ui]); useEffect(() => { if (!get().settings.seenUI) { setting({ seenUI: 1 }); setTimeout(() => get().route.name === 'home' && setPick(true), 900); } }, []);
  const open = (a) => { audio.unlock(); go(...a); }, press = (i) => () => { if (hit >= 0) return; audio.unlock(); audio.play('decide', 0, 0.5); setHot(i); setHit(i); setTimeout(() => go(...MAIN[i].go), get().settings.motion ? 190 : 0); };
  useEffect(() => { const k = (e) => { if (get().dialog || e.ctrlKey || e.metaKey) return; if (pick) { if (e.key === 'Escape') setPick(false); return; } const d = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 }[e.key], v = { ArrowUp: -1, ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1 }[e.key]; if (d) { e.preventDefault(); audio.play('ui', 0, 0.35); setHot((x) => (old ? (x + (id === 'highway' ? d : -d) + 3) % 3 : (x + v + n) % n)); } else if ((e.key === 'Enter' || e.code === 'Space') && !/BUTTON|A/.test(e.target.tagName)) { e.preventDefault(); if (hot < 3) press(hot)(); else open([SUB[hot - 3][0]]); } }; addEventListener('keydown', k); return () => removeEventListener('keydown', k); });
  const rich = old && !!SKINS[id].rich, V = old ? { highway: Highway, jacket: Cover, booth: Booth, atlas: Atlas, ...RICH_HOME }[id] : VIEWS[ui], it = (i) => ({ type: 'button', onClick: press(i), onPointerEnter: (e) => e.pointerType === 'mouse' && setHot(i), onFocus: () => setHot(i), 'data-k': MAIN[i].k }), at = Math.min(hot, n - 1), foot = html`<div class="hfoot"><button type="button" class="hpk" onClick=${click(() => setPick(!pick))}><${Icon} n="palette" s="16" />THEME</button>${old && ENV.artifact ? (id === 'abyss' ? html`<claude-share hidden><button type="button" class="legal" title="このゲームを共有">Share</button></claude-share>` : html`<claude-share></claude-share>`) : null}<${Legal} /></div>${pick ? html`<${HomePicker} onClose=${() => setPick(false)} />` : null}`;
  if (old && id === 'abyss') return html`<${AbyssHome} it=${it} hot=${hot} hit=${hit} open=${open} song=${song} theme=${() => setPick(!pick)}>${foot}<//>`;
  return html`<main class=${`scr home ${rich ? 'rh rh-' + id : old ? 'h-' + id : 'hm hm-' + ui} ${(old && !rich ? flat(w, h) : isWide(w, h)) ? 'yoko' + (rich && w < h * 1.32 ? ' sq' : '') : 'tate'}`}><${V} key=${ui} w=${w} h=${h} it=${it} hot=${at} hit=${hit} open=${open} press=${press} setHot=${setHot} song=${song} />${foot}</main>`;
}

/** レーン。画面上の高さを決めてから、傾いた面の上の位置へ直す。 */
function Highway({ w, h, it, hot, hit, open }) {
  const land = flat(w, h), a = (62 * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a), d = h, vy = h * (land ? 0.12 : 0.2), oy = vy + (d * c) / s, L = (y) => ((h - y) * d) / ((y - oy) * s + c * d), W = land ? Math.min(w * 1.3, h * 2.5) : w * 1.55;
  const R = land ? [[0.665, 0.905, 12, 76], [0.43, 0.6, 5, 72], [0.285, 0.385, 20, 77]] : [[0.735, 0.855, 13, 74], [0.555, 0.645, 6, 74], [0.435, 0.5, 16, 78]];
  const box = (i) => { const [y0, y1, x, ww] = R[i], l0 = L(y1 * h), l1 = L(y0 * h), ym = ((y0 + y1) / 2) * h, lm = L(ym), sc = d / (d + lm * s), k = ((L(ym - 1) - L(ym + 1)) / 2) * sc, fs = Math.min((y1 - y0) * h * 0.62, (W * sc * ww) / 100 / 6.1); return `bottom:${l0.toFixed(1)}px;height:${(l1 - l0).toFixed(1)}px;left:${x}%;width:${ww}%;--fs:${(fs / sc).toFixed(1)}px;--k:${k.toFixed(3)};--i:${i}`; };
  const X = (u, y) => (w / 2 + ((u - 0.5) * W * (y - vy)) / (h - vy)).toFixed(1), top = vy + h * 0.02, ty = R[1][0] * h, poly = (u0, u1, y0, y1) => `${X(u0, y1)},${y1} ${X(u1, y1)},${y1} ${X(u1, y0)},${y0} ${X(u0, y0)},${y0}`, step = L(h * 0.72) * 0.5;
  return html`<svg class="floor" viewBox=${`0 0 ${w} ${h}`} aria-hidden="true"><defs><linearGradient id="hf" x1="0" y1="0" x2="0" y2="1" gradientUnits="objectBoundingBox"><stop offset="0" stop-color="#fff" stop-opacity="0" /><stop offset=".3" stop-color="#fff" stop-opacity="1" /></linearGradient><mask id="hm"><rect x="0" y=${top} width=${w} height=${h - top} fill="url(#hf)" /></mask></defs><g mask="url(#hm)"><polygon points=${poly(0, 1, top, h)} fill="#070d2e" opacity=".93" />${[1, 2, 3, 4, 5].map((i) => html`<line key=${i} x1=${X(i / 6, top)} y1=${top} x2=${X(i / 6, h)} y2=${h} stroke="#fff" stroke-opacity=".2" />`)}<polygon class="tail" points=${poly(0.3, 0.5, top, ty)} /><polygon points=${poly(-0.012, 0.006, top, h)} fill="#2f9bff" /><polygon points=${poly(0.994, 1.012, top, h)} fill="#2f9bff" /><polygon points=${poly(0, 0.006, top, h)} fill="#fff" /><polygon points=${poly(0.994, 1, top, h)} fill="#fff" /></g></svg>
  <div class="road" style=${`perspective:${d}px;perspective-origin:50% ${oy.toFixed(1)}px;--st1:${step.toFixed(0)}px`}><div class="plane" style=${`width:${W.toFixed(0)}px;height:${L(R[2][0] * h).toFixed(0)}px`}>${[0, 1, 2, 3, 4, 5, 6, 7].map((i) => html`<i key=${'m' + i} class="mv" style=${`bottom:${(i * step).toFixed(0)}px;opacity:${(1 - i * 0.11).toFixed(2)}`}></i>`)}${MAIN.map((m, i) => html`<button key=${m.k} ...${it(i)} class=${`nt n-${m.k} ${hot === i ? 'on' : ''} ${hit === i ? 'hit' : ''}`} style=${box(i)}><b>${m.e}</b>${i === 2 ? html`<u></u><u></u>` : null}</button>`)}<i class="jl" style=${`bottom:${L(h * (land ? 0.955 : 0.89)).toFixed(0)}px`}></i></div></div>
  <h1 class="logo">OTOGRAPH</h1><${Subs} open=${open} />`;
}

/** 表紙。最後に選んだ曲の絵が画面の半分を占め、押すとその曲をすぐ遊べる。 */
function Cover({ it, hot, hit, open, song }) {
  const last = get().settings.last, ch = song?.charts.find((c) => c.id === last?.chart) || song?.charts[0];
  return html`<div class="cv" style=${song ? `background-image:url(${jacketUrl(song, 768)})` : ''}></div><i class="edge"></i><h1 class="logo">OTOGRAPH</h1>
    <div class="mn">${MAIN.map((m, i) => html`<button key=${m.k} ...${it(i)} class=${`${hot === i ? 'on' : ''} ${hit === i ? 'hit' : ''}`} style=${`--i:${i}`}><b>${m.e}</b></button>`)}</div>
    ${song && ch ? html`<button type="button" class="now" onClick=${click(() => { stopPreview(); open(['play', { song: song.id, chart: ch.id }]); })}><b>${song.title}</b><span>${ch.name} ${ch.level}<${Icon} n="play" s="16" /></span></button>` : null}<${Subs} open=${open} />`;
}

/** 機材。円盤は曲に合わせて回り、フェーダーは曲の音量。 */
function Booth({ it, hot, hit, open, song }) {
  const vol = useApp((s) => s.settings.volMusic), C = ['#2fe86b', '#ff8a1f', '#39b8ff'];
  return html`<div class="deck"><div class="lcd"><b class="logo">OTOGRAPH</b><p>${song ? song.title : ''}</p><${Meter} /></div>
    <${Jog} song=${song} /><div class="pads">${MAIN.map((m, i) => html`<button key=${m.k} ...${it(i)} class=${`pad big ${hot === i ? 'on' : ''} ${hit === i ? 'hit' : ''}`} style=${`--led:${C[i]}`}><b>${m.e}</b></button>`)}${SUB.map(([k, , , t]) => html`<button type="button" key=${k} class="pad" onClick=${click(() => open([k]))}><b>${t}</b></button>`)}</div>
    <label class="fad"><span>VOLUME</span><input type="range" min="0" max="1" step="0.01" value=${vol} aria-label="曲の音量" onInput=${(e) => setting({ volMusic: +e.target.value })} /></label></div>`;
}
/** 拍で跳ねる音量計。 */
export function Meter({ n = 22 }) {
  const ref = useRef(null); useEffect(() => { let on = 1, v = new Float32Array(n); const f = (t) => { if (!on) return; requestAnimationFrame(f); const b = G.beat ? G.beat() : 0, el = ref.current; if (!el) return; for (let i = 0; i < n; i++) { const x = G.beat ? Math.max(0, Math.min(1, (0.25 + 0.75 * b) * (0.55 + 0.45 * Math.sin(i * 1.9 + Math.floor(t / 90) * (1.3 + (i % 5) * 0.37))))) : 0.06; v[i] += (x - v[i]) * (x > v[i] ? 0.6 : 0.16); el.children[i].style.setProperty('--v', v[i].toFixed(2)); } }; requestAnimationFrame(f); return () => { on = 0; }; }, []);
  return html`<span class="mtr" ref=${ref} aria-hidden="true">${Array.from({ length: n }, (_, i) => html`<i key=${i}></i>`)}</span>`;
}
/** 円盤。onTurn があれば、回して曲を送れる。 */
export function Jog({ song, onTurn, children }) {
  const ref = useRef(null), A = useRef({ a: 0, sum: 0, held: false });
  useEffect(() => { let on = 1, l = 0; const f = (t) => { if (!on) return; requestAnimationFrame(f); const dt = Math.min(0.05, (t - l) / 1000); l = t; const q = A.current; if (!q.held) q.a += dt * (G.beat ? 200 : 18); ref.current?.style.setProperty('--rot', q.a.toFixed(1) + 'deg'); }; requestAnimationFrame(f); return () => { on = 0; }; }, []);
  const ang = (e) => { const r = ref.current.getBoundingClientRect(); return (Math.atan2(e.clientY - r.top - r.height / 2, e.clientX - r.left - r.width / 2) * 180) / Math.PI; };
  const dn = (e) => { if (!onTurn) return; e.preventDefault(); e.currentTarget.setPointerCapture?.(e.pointerId); Object.assign(A.current, { held: true, p: ang(e), sum: 0 }); }, mv = (e) => { const q = A.current; if (!q.held) return; const n = ang(e), d = ((n - q.p + 540) % 360) - 180; q.p = n; q.a += d; q.sum += d; while (Math.abs(q.sum) > 34) { const g = Math.sign(q.sum); q.sum -= g * 34; onTurn(g); } }, up = () => { A.current.held = false; };
  return html`<div class="jog" ref=${ref} onPointerDown=${dn} onPointerMove=${mv} onPointerUp=${up} onPointerCancel=${up} aria-hidden="true"><i class="rim"></i><i class="pl2"></i>${song ? html`<img src=${jacketUrl(song, 256)} alt="" draggable="false" />` : null}<i class="mk"></i>${children}</div>`;
}

/** 星図。3つの大きい星と4つの小さい星を、星座のように線で結ぶ。 */
function Atlas({ w, h, it, hot, hit, open }) {
  const land = flat(w, h), P = land ? [[27, 63], [50, 29], [73, 60], [88, 27], [92, 48], [90, 70], [84, 89]] : [[34, 34], [66, 50], [34, 66], [14, 87], [38, 82], [62, 88], [86, 82]], E = land ? [[0, 1], [1, 2], [2, 0], [2, 5], [5, 4], [4, 3], [5, 6]] : [[0, 1], [1, 2], [2, 0], [2, 4], [4, 3], [4, 5], [5, 6]];
  return html`<svg class="cons" viewBox=${`0 0 ${w} ${h}`} aria-hidden="true">${E.map(([a, b], i) => html`<line key=${i} x1=${(P[a][0] * w) / 100} y1=${(P[a][1] * h) / 100} x2=${(P[b][0] * w) / 100} y2=${(P[b][1] * h) / 100} pathLength="1" style=${`--i:${i}`} />`)}</svg><h1 class="logo">OTOGRAPH</h1>
    ${MAIN.map((m, i) => html`<button key=${m.k} ...${it(i)} class=${`star big ${hot === i ? 'on' : ''} ${hit === i ? 'hit' : ''}`} style=${`left:${P[i][0]}%;top:${P[i][1]}%;--i:${i}`}><${Star} n=${8} /><b>${m.e}</b></button>`)}
    ${SUB.map(([k, , , t], j) => html`<button type="button" key=${k} class="star" onClick=${click(() => open([k]))} style=${`left:${P[j + 3][0]}%;top:${P[j + 3][1]}%;--i:${j + 3}`}><${Star} n=${4} /><b>${t}</b></button>`)}`;
}
/** n本の光をもつ星。 */
export const Star = ({ n = 8, r = 0.34 }) => { const p = []; for (let i = 0; i < n * 2; i++) { const a = (i * Math.PI) / n - Math.PI / 2, q = i % 2 ? r * (n > 4 ? 1.25 : 0.72) : n > 4 && i % 4 ? 0.62 : 1; p.push(`${(50 + Math.cos(a) * 48 * q).toFixed(1)},${(50 + Math.sin(a) * 48 * q).toFixed(1)}`); } return html`<svg class="st" viewBox="0 0 100 100" aria-hidden="true"><polygon points=${p.join(' ')} /></svg>`; };
export { ENV, get, home, setting, songById };
