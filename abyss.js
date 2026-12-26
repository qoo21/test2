// ABYSS。深い海の中で、泡と真珠を選ぶデザイン。ホーム・曲選び・結果・プレイヤー情報の部品。
// 大きさの基準は --m(もとの絵 1560×720、縦は 780×1688 の1画素が、この画面で何pxか)。並べ方は css/abyss.css。
import { comma, hexRgb, signed } from '../core/util.js';
import { audio } from '../audio/engine.js';
import { chartStats } from '../game/compile.js';
import { specIds } from '../spec/model.js';
import { jacketUrl } from '../gfx/jacket.js';
import { get, setting, specById, useApp } from './store.js';
import { Sheet, Text, click, html, useEffect, useLayoutEffect, useRef, useState, useWin } from './kit.js';
import { G, safeArea } from './gfx.js';
import { preview, stopPreview } from './music.js';
import { TOP, career } from './career.js';
import { Ph } from './ph.js';

const PINK = '#ff7fc4', SKY = '#4fd8ff', LILAC = '#8f8bff', MINT = '#7dffd0';
/** 画面の大きさから、並べ方(横か縦か)と基準の大きさを決める。 */
export function useM() {
  const { w, h } = useWin(), ref = useRef(null), k = `${w}x${h}`; if (ref.current?.k !== k) ref.current = { k, ...safeArea() };
  const s = ref.current, iw = w - s.l - s.r, ih = h - s.t - s.b, yoko = w > h * 1.12, m = yoko ? Math.min(ih / 720, iw / 1500) : Math.min(iw / 780, ih / 1540);
  return { w, h, m, yoko, sf: s, cls: yoko ? 'yoko' : 'tate', style: `--m:${m.toFixed(4)}px;` };
}
const LAMP = { no: '', ng: 'FAILED', cl: 'CLEAR', fc: 'FULL COMBO', ap: 'PERFECT PLAY' };
export const lampOf = (b) => (!b ? 'no' : b.allTop ? 'ap' : b.fullCombo ? 'fc' : b.cleared ? 'cl' : 'ng');
const wideOf = (t) => Math.max(1, [...t].reduce((a, c) => a + (c > '\u2e7f' ? 1.02 : 0.62), 0)).toFixed(1);
const bpmOf = (c) => { const b = c.timing.bpms.map((x) => x.bpm), lo = Math.min(...b), hi = Math.max(...b); return lo === hi ? String(+lo.toFixed(1)) : `${+lo.toFixed(0)}-${+hi.toFixed(0)}`; };
const ink = (c) => { const [r, g, b] = hexRgb(c); return r * 0.3 + g * 0.59 + b * 0.11 < 0.2 ? '#fff' : '#04203a'; };
/** 選んでいる曲・記録から出す成績。もとのデータが変わったときだけ計算し直す。 */
let memo = null; export const careerNow = ({ songs, best }) => { if (!memo || memo.songs !== songs || memo.best !== best) memo = { songs, best, v: career({ songs, best }) }; return memo.v; };
function useStats(chart) { const [s, set] = useState(null); useEffect(() => { let on = true; set(null); if (!chart) return undefined; const t = setTimeout(() => { try { const r = chartStats(chart, specById(chart.specId), specById); if (on) set(r); } catch { /* 表示しない */ } }, 60); return () => { on = false; clearTimeout(t); }; }, [chart]); return s; }
/** 毎フレーム(1秒に30回まで)小さなキャンバスに描く。f(c, w, h, t, dt) */
function Live({ cls, draw, w, h }) {
  const ref = useRef(null), fn = useRef(draw); fn.current = draw;
  useEffect(() => { let on = true, last = 0; const f = (now) => { if (!on) return; requestAnimationFrame(f); const cv = ref.current; if (!cv || document.hidden || now - last < 28) return; const dt = Math.min(0.1, (now - last) / 1000); last = now; const d = Math.min(2, devicePixelRatio || 1), W = Math.round(cv.clientWidth * d), H = Math.round(cv.clientHeight * d); if (!W || !H) return; if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; } const c = cv.getContext('2d'); c.setTransform(W / w, 0, 0, H / h, 0, 0); c.clearRect(0, 0, w, h); fn.current(c, w, h, now / 1000, dt); }; requestAnimationFrame(f); return () => { on = false; }; }, []);
  return html`<canvas class=${cls} ref=${ref} aria-hidden="true"></canvas>`;
}
/** 泡のボタン。r: 半径 / k: 色 / ic: 印 */
export const Bub = ({ r, k, ic, t, s, cls = '', big, ...p }) => html`<button type="button" ...${p} class=${'bub ' + cls} style=${`--r:${r};--k:${k};--n:${[...t].length}`}><span><${Ph} n=${ic} /><b>${t}</b>${s ? html`<small>${s}</small>` : null}</span></button>`;
const Tool = ({ n, t, l, on, dot, ...p }) => html`<button type="button" class=${'tool ' + (on ? 'on' : '')} title=${t} aria-label=${t} ...${p}><i><${Ph} n=${n} /></i>${l ? html`<small>${l}</small>` : null}${dot ? html`<u></u>` : null}</button>`;

/* ---------- ホーム ---------- */
const N = 64;
/** 曲の波形の細い線。鳴っていないときは、ゆっくりゆれる。 */
function Wave() {
  const q = useRef({ a: new Float32Array(2048), v: new Float32Array(N) }).current;
  return html`<${Live} cls="abwave" w=${150} h=${40} draw=${(c, w, h, t) => { const has = G.beat && audio.wave(q.a), vol = Math.max(0.12, audio.vol.music * audio.vol.master); c.beginPath(); for (let i = 0; i < N; i++) { const x = has ? (q.a[i * 20] + q.a[i * 20 + 4] + q.a[i * 20 + 8]) / 3 / vol : 0; q.v[i] += ((has ? Math.tanh(x * 1.6) : 0.22 * Math.sin(i * 0.34 + t * 2.2)) - q.v[i]) * 0.5; const e = Math.sin((Math.PI * i) / (N - 1)); c.lineTo(2 + (i / (N - 1)) * (w - 4), h / 2 + q.v[i] * e * (h / 2 - 3)); } c.strokeStyle = '#8ff0ff'; c.lineWidth = 3; c.lineCap = c.lineJoin = 'round'; c.stroke(); }} />`;
}
/** 最後に選んだ曲。押すと、すぐその譜面を遊べる。 */
function Pill({ song, open }) {
  const last = useApp((s) => s.settings.last), c = song?.charts.find((x) => x.id === last?.chart) || song?.charts[0], [on, set] = useState(!!G.beat); useEffect(() => { const t = setInterval(() => set(!!G.beat), 400); return () => clearInterval(t); }, []); if (!song || !c) return null;
  return html`<button type="button" class="abpill" aria-label=${`続けて遊ぶ: ${song.title} ${c.name} ${c.level}`} title="この曲をすぐ遊ぶ" onClick=${click(() => { stopPreview(); open(['play', { song: song.id, chart: c.id }]); }, 'decide')}><img src=${jacketUrl(song, 128)} alt="" draggable="false" /><span class="n"><small>${on ? 'Now playing' : 'Play again'}</small><b>${song.title}</b></span><${Wave} /><span class="ablv" style=${`--d:${c.color};color:${ink(c.color)}`}>${c.level}</span><${Ph} n="play" /></button>`;
}
/** 左上の、レベル・名前・レート。押すと成績が開く。 */
function Who({ onClick }) { const st = useApp(), c = careerNow(st), nm = st.settings.player || 'PLAYER'; return html`<button type="button" class="abwho" onClick=${click(onClick)} title="プレイヤー情報" aria-label=${`プレイヤー情報。${nm}、レベル${c.lv}、レート${c.rating.toFixed(2)}`}><span class="abo" style=${`--p:${(c.into / c.need).toFixed(3)}`}><i>${c.lv}</i></span><span class="n"><b>${nm}</b><small>Rating<b>${c.rating.toFixed(2)}</b></small></span></button>`; }
export function AbyssHome({ it, hot, hit, open, song, theme, children }) {
  const M = useM(), [prof, setProf] = useState(false);
  useEffect(() => { let on = true; const off = audio.onState((s) => { if (s === 'running' && on && song && get().route.name === 'home') preview(song); }); return () => { on = false; off?.(); }; }, [song?.id]); // 最初に触れたときから曲を流す
  const B = (i, r, k, ic, t, s, cls) => html`<${Bub} ...${it(i)} r=${r} k=${k} ic=${ic} t=${t} s=${s} cls=${`${cls} ${hot === i ? 'hot' : ''} ${hit === i ? 'hit' : ''}`} aria-label=${['遊ぶ', '譜面を描く', '仕様を作る'][i]} title=${['曲をえらんで遊ぶ', '好きな曲の譜面を作る', 'レーンやノーツから、自分の音ゲーを作る'][i]} />`;
  return html`<main class=${`scr home ab abH ${M.cls}`} style=${M.style}><i class="abdim"></i><h1 class="ablogo" aria-label="OTOGRAPH">otograph</h1><${Who} onClick=${() => setProf(true)} />
    <nav class="abtl" aria-label="その他"><${Tool} n="help" t="使い方" l="HELP" onClick=${click(() => open(['help']))} /><${Tool} n="timing" t="タイミング調整" l="TIMING" onClick=${click(() => open(['calib']))} /><${Tool} n="theme" t="画面のデザイン" l="THEME" onClick=${click(theme)} /><${Tool} n="gear" t="設定" l="OPTIONS" onClick=${click(() => open(['settings']))} /></nav>
    <div class="bubs">${B(0, 186, PINK, 'play', 'PLAY', 'Select a track', 'b-play')}${B(2, 92, LILAC, 'custom', 'CUSTOM', '', 'b-spec')}${B(1, 104, SKY, 'create', 'CREATE', '', 'b-edit')}<${Bub} r=${70} k=${MINT} ic="plus" t="IMPORT" cls="b-imp" aria-label="読み込みと書き出し" title="曲や譜面の読み込みと書き出し" onClick=${click(() => open(['library']))} /></div>
    <${Pill} song=${song} open=${open} />${children}${prof ? html`<${Profile} onClose=${() => setProf(false)} />` : null}</main>`;
}
/** プレイヤー情報。名前・レベル・レートと、レートに入っている譜面。 */
export function Profile({ onClose }) {
  const st = useApp(), c = careerNow(st);
  return html`<div class="veil2" onClick=${onClose}></div><${Sheet} title="PLAYER" onClose=${onClose}><div class="pf"><div class="pf1"><span class="abo" style=${`--p:${(c.into / c.need).toFixed(3)}`}><i>${c.lv}</i></span><div><label><small>NAME</small><${Text} label="プレイヤーの名前" value=${st.settings.player || ''} max=${16} placeholder="PLAYER" onChange=${(v) => setting({ player: v })} /></label></div></div>
    <dl class="pf2"><div><dt>LEVEL</dt><dd>${c.lv}</dd><p>あと ${Math.ceil(c.need - c.into)} で ${c.lv + 1}。1回遊ぶごとに60〜100増えます。</p></div><div><dt>RATING</dt><dd>${c.rating.toFixed(2)}</dd><p>上位${TOP}譜面の「レベル×達成率×達成率」の平均。${TOP}譜面に足りない分は0で数えます。</p></div></dl>
    <dl class="pf3"><div><dt>PLAYS</dt><dd>${comma(c.plays)}</dd></div><div><dt>CLEAR</dt><dd>${c.cl}<small>/${c.n}</small></dd></div><div><dt>FULL COMBO</dt><dd>${c.fc}</dd></div><div><dt>PERFECT PLAY</dt><dd>${c.ap}</dd></div></dl>
    <h4>BEST ${TOP}</h4>${c.top.length ? html`<ol class="pf4">${c.top.map((x) => html`<li key=${x.chart.id}><img src=${jacketUrl(x.song, 128)} alt="" /><span class="n"><b>${x.song.title}</b><small style=${`color:color-mix(in srgb,${x.chart.color} 60%,#fff)`}>${x.chart.name} ${x.chart.level}</small></span><span class="v"><small>${(x.rate * 100).toFixed(2)}%</small><b>${x.pt.toFixed(2)}</b></span></li>`)}</ol>` : html`<p class="note">1曲遊ぶと、ここに並びます。</p>`}</div><//>`;
}

/* ---------- 曲選び ---------- */
/** ジャケットのまわりの、音の輪。 */
function Ring({ col }) {
  const q = useRef({ b: null, v: new Float32Array(56) }).current;
  return html`<${Live} cls="abring" w=${516} h=${516} draw=${(c, w, h, t) => {
    const an = audio.an, on = !!G.beat && audio.wave((q.w ||= new Float32Array(2048))); if (on && an) { q.b ||= new Uint8Array(an.frequencyBinCount); an.getByteFrequencyData(q.b); } const beat = G.beat ? G.beat() : 0, vol = Math.max(0.2, Math.sqrt(audio.vol.music * audio.vol.master)); c.beginPath();
    for (let i = 0; i < 56; i++) { let x = 0.08 + 0.06 * Math.sin(i * 0.9 + t * 1.6) + 0.05 * Math.sin(i * 0.37 - t); if (on && q.b) { const a = Math.floor(3 * 1.082 ** i), z = Math.max(a + 1, Math.floor(3 * 1.082 ** (i + 1))); let s = 0; for (let k = a; k < z; k++) s = Math.max(s, q.b[Math.min(k, q.b.length - 1)]); x = Math.max(x, (s / 255 / vol) ** 1.9 * (0.72 + 0.35 * beat)); } q.v[i] += (Math.min(1, x) - q.v[i]) * (x > q.v[i] ? 0.6 : 0.16); }
    for (let i = 0; i < 111; i++) { const v = q.v[i < 56 ? i : 111 - i], a = Math.PI / 2 + ((i + 0.5) / 111) * Math.PI * 2, r0 = 214, r1 = r0 + 4 + v * 38; c.moveTo(w / 2 + Math.cos(a) * r0, h / 2 + Math.sin(a) * r0); c.lineTo(w / 2 + Math.cos(a) * r1, h / 2 + Math.sin(a) * r1); }
    c.strokeStyle = col || '#ffc9e6'; c.lineWidth = 4; c.lineCap = 'round'; c.stroke();
  }} />`;
}
/** まんなかの大きなジャケットと曲名。一覧を回している間は、通りすぎる曲に次々替わる。 */
export function Big({ song, chart, near, fav, onFav, onMore }) {
  const [n, set] = useState(null), s = n || song, st = useStats(chart), len = st ? Math.round(st.length) : 0, mv = n && n !== song; near.current = (x) => set(x === song ? null : x); useLayoutEffect(() => set(null), [song.id]);
  return html`<section class="abmid" aria-label="選んでいる曲"><${Ring} /><div class="abjk" key=${s.id}><img src=${jacketUrl(s, 512)} alt="" draggable="false" /></div><${Tool} n=${fav ? 'star' : 'starO'} on=${fav} t=${fav ? 'お気に入りから外す' : 'お気に入りに入れる'} onClick=${click(onFav)} /><${Tool} n="more" t="共有や曲の管理" onClick=${click(onMore)} />
    <div class="abtt"><h2 style=${`--l:${wideOf(s.title)}`}>${s.title}</h2><p class="abart">${s.artist || ' '}${song.audio.type === 'youtube' && !mv ? html`<a href=${'https://www.youtube.com/watch?v=' + song.audio.videoId} target="_blank" rel="noopener" title="YouTubeの動画を開く">YouTube</a>` : null}</p><p class=${'abmt ' + (mv ? 'mv' : '')}>${chart ? html`<span>BPM<b>${bpmOf(chart)}</b></span>` : null}<span>TIME<b>${st ? `${Math.floor(len / 60)}:${String(len % 60).padStart(2, '0')}` : '-:--'}</b></span><span>NOTES<b>${st ? comma(st.count) : '---'}</b></span></p></div></section>`;
}
/** 難易度の真珠。ゆるい曲線に並べる。多いときは横へ送れる。 */
export function Pearls({ song, chart, best, pickC, edit, addC, room = 520 }) {
  const ref = useRef(null), R = 41, S = 62, G0 = 22, list = [...song.charts, ...(edit ? [null] : [])], n = list.length; let x = 0; const P = list.map((c, i) => { const r = c && c === chart ? S : R; if (i) x += n > 5 ? 12 : G0; const p = { c, r, x: x + r }; x += r * 2; return p; }), full = Math.max(1, x), k = Math.max(0.84, Math.min(1, room / full)), dip = n > 1 ? Math.min(62, n * 13) : 0, Y = (v) => { const u = (v / full) * 2 - 1; return (62 - dip) * 0.6 + dip * (1 - u * u); };
  const path = Array.from({ length: 25 }, (_, i) => { const v = P[0].x + ((P[n - 1].x - P[0].x) * i) / 24; return `${i ? 'L' : 'M'}${v.toFixed(1)} ${(Y(v) + S).toFixed(1)}`; }).join('');
  useLayoutEffect(() => { const e = ref.current, on = e?.querySelector('.on'); if (on) e.scrollTo({ left: on.offsetLeft + on.offsetWidth / 2 - e.clientWidth / 2, behavior: get().settings.motion ? 'smooth' : 'instant' }); }, [chart?.id, song.id]);
  return html`<div class="abprl" ref=${ref} role="tablist" aria-label="譜面" style=${`--z:${k.toFixed(3)}`}><div class="abpin" style=${`--w:${full}`}><svg viewBox=${`0 0 ${full} ${S * 2 + 70}`} aria-hidden="true"><path d=${path} /></svg>${P.map(({ c, r, x: px }) => (c ? html`<button type="button" role="tab" key=${c.id} aria-selected=${c === chart ? 'true' : 'false'} aria-label=${`${c.name} ${c.level}`} title=${c.name} class=${`abpr ${c === chart ? 'on' : ''} ${lampOf(best[c.id])}`} style=${`--d:${c.color};--x:${px.toFixed(1)};--y:${(Y(px) + S).toFixed(1)};--r:${r};--s:${(r === S ? 56 : 36) * ([...String(c.level)].length > 2 ? 0.74 : 1)};color:${ink(c.color)}`} onClick=${click(() => pickC(c), 'uiMove')}>${c.level}<i></i></button>` : html`<button type="button" key="add" class="abpr add" title="新しい譜面" aria-label="新しい譜面" style=${`--x:${px.toFixed(1)};--y:${(Y(px) + S).toFixed(1)};--r:${r};--s:36`} onClick=${click(addC)}><${Ph} n="plus" /></button>`))}</div></div>`;
}
/** 曲選びの、一覧と曲名のほか。 */
export function AbyssDetail({ song, chart, best, near, edit, lack, main, pickC, addC, fav, onFav, onMore, hit }) {
  const b = chart && !edit ? best[chart.id] : null, lamp = lampOf(b), st = useStats(edit ? chart : null), sp = chart ? specIds(chart).map((id) => specById(id).name) : [];
  return html`<${Big} song=${song} chart=${chart} near=${near} fav=${fav} onFav=${onFav} onMore=${onMore} />
    <section class="abrgt" aria-label="難易度と記録"><${Pearls} song=${song} chart=${chart} best=${best} pickC=${pickC} edit=${edit} addC=${addC} /><p class="abdn">${chart ? html`<b>${chart.name}</b><small>${sp.join('　')}</small>` : html`<b>NO CHART</b><small>まだ譜面がありません</small>`}</p>
    <div class="abbst">${edit ? html`<small>Notes</small><b>${st ? comma(st.count) : '---'}</b><small class="b2">Peak<b>${st ? st.peak : '--'}</b>/s</small>` : html`<small>Best score</small><b>${b ? comma(b.score) : html`<i>-------</i>`}</b><span class=${'abrk ' + lamp}>${b ? b.rank : ''}</span><em class=${lamp}>${LAMP[lamp]}</em>`}</div>
    ${lack ? html`<p class="ablk" title=${song.audio.fileName}>音声を選ぶと遊べます${song.audio.fileName ? html`<small>${song.audio.fileName}</small>` : null}</p>` : null}
    <${Bub} r=${128} k=${edit ? SKY : lack ? MINT : PINK} ic=${edit ? 'create' : lack ? 'folder' : 'play'} t=${edit ? 'EDIT' : lack ? 'AUDIO' : 'PLAY'} cls=${'abgo ' + (hit ? 'hit' : '')} aria-label=${edit ? '編集する' : lack ? '音声を選ぶ' : '遊ぶ'} disabled=${!chart} onClick=${main} /></section>`;
}
/** 一覧の1曲。 */
export const AbyssCell = ({ s, name, best, fav }) => { const c = s.charts.find((x) => x.name === name) || s.charts[0], l = lampOf(c && best[c.id]); return html`<span class="in"><span class="jw"><img src=${jacketUrl(s, 256)} alt="" draggable="false" loading="lazy" /></span><span class="n"><b>${s.title}</b>${c ? html`<small style=${`--d:${c.color}`}>${c.level}</small>` : null}${fav ? html`<${Ph} n="star" />` : null}${l === 'fc' || l === 'ap' ? html`<i class=${'ablm ' + l}></i>` : null}</span></span>`; };
/** 一覧の曲線(点線)。--f の高さを中心に、上下へ弧を描く。 */
export function Trail({ M, f, cv }) {
  const H = M.h / M.m, c = H * f, y = (d) => c + d * 110, x = (d) => 206 - 24 * cv * d * d, n = Math.ceil(H / 110), P = []; for (let d = -n; d <= n; d += 0.25) P.push(`${P.length ? 'L' : 'M'}${x(d).toFixed(1)} ${y(d).toFixed(1)}`);
  return html`<svg class="abtrl" viewBox=${`0 0 620 ${H.toFixed(0)}`} aria-hidden="true"><path d=${P.join('')} />${M.yoko ? html`<path d=${`M224 ${c}H560`} />` : null}<circle cx="206" cy=${c} r="9" /></svg>`;
}
export function AbyssSelect({ edit, wheel, song, count, find, filters, sheets, tools, detail, children }) {
  const M = useM(), cv = M.yoko ? (M.h / M.m > 860 ? 0.62 : 1) : 0.5, f = M.yoko ? 0.5 + (50 * M.m) / M.h : 0.42;
  return html`<div class=${`scr ab abS ${M.cls} ${edit ? 'edit' : ''}`} style=${`${M.style}--fo:${f.toFixed(4)};--cv:${cv}`}><i class="abdim"></i><section class="ablist" aria-label="曲の一覧">${song ? html`<${TrailBox} M=${M} f=${f} cv=${cv} />${wheel}` : null}</section>${detail}
    <nav class="abhead"><${Tool} n="back" t="戻る" onClick=${click(tools.back, 'uiBack')} />${find ? null : html`<b>${edit ? 'CREATE' : 'SELECT'}</b><small>${count}</small>`}</nav><nav class="abtl">${find ? html`<${Tool} n="close" t="さがすのをやめる" onClick=${click(tools.find)} />` : html`<${Tool} n="shuffle" t="おまかせで選ぶ" onClick=${click(tools.shuffle)} /><${Tool} n="search" t="さがす・並べ替える" dot=${tools.filtered} onClick=${click(tools.find)} /><${Tool} n="plus" t="曲を追加" onClick=${click(tools.add)} />${edit ? null : html`<${Tool} n="gear" t="プレイ設定" onClick=${click(tools.opt)} />`}`}</nav>${find ? filters : null}${children}${sheets}</div>`;
}
/** 縦画面では一覧が画面の下だけなので、弧もその枠の中の高さで描く。 */
function TrailBox({ M, f, cv }) { const ref = useRef(null), [h, set] = useState(M.h); useLayoutEffect(() => { const e = ref.current.parentElement, g = () => set(e.clientHeight || M.h); g(); const ro = new ResizeObserver(g); ro.observe(e); return () => ro.disconnect(); }, [M.h, M.w]); return html`<div class="abtrb" ref=${ref}><${Trail} M=${{ ...M, h }} f=${f} cv=${cv} /></div>`; }

/* ---------- 結果 ---------- */
export function AbyssResult({ song, chart, spec, r, better, old, unsaved, adv, again, toSelect, save, toHome, cv, lf, Count, gain }) {
  const M = useM(), T = spec.judge.tiers, total = r.counts.reduce((a, b) => a + b, 0) || 1, diff = r.score - (old?.score || 0), lamp = r.allTop ? 'ap' : r.fullCombo ? 'fc' : r.cleared ? 'cl' : 'ng', ranks = (spec.score.ranks || []).filter((q) => q.at > 0.5), rec = better && old && !unsaved;
  const pos = (v) => Math.max(0, (v - 0.5) / 0.5), rate = pos(Math.min(1, r.rate)); // 輪は、達成率50%から100%までを1周で見せる
  return html`<main class=${`scr ab abR ${M.cls} ${lamp}`} style=${`${M.style}--rate:${rate.toFixed(4)}`}><i class="abdim"></i>
    <section class="abra"><div class="abrb" role="img" aria-label=${'ランク ' + r.rank}><i class="abrg"></i>${ranks.map((q) => html`<u key=${q.name} style=${`--a:${(pos(q.at) * 360).toFixed(1)}deg`}><b>${q.name}</b></u>`)}<span style=${`--n:${[...r.rank].length}`}>${r.rank}</span></div><p class="abrl">${LAMP[lamp]}</p>${rec ? html`<p class="abrn">NEW RECORD</p>` : unsaved ? html`<p class="abrn u">${unsaved}（記録なし）</p>` : null}</section>
    <section class="abrs"><div class="abrh"><img src=${jacketUrl(song, 256)} alt="" /><div><h2 style=${`--l:${wideOf(song.title)}`}>${song.title}</h2><p>${song.artist || ' '}</p></div><span class="ablv" style=${`--d:${chart.color};color:${ink(chart.color)}`}>${chart.level}</span><small>${chart.name}</small></div>
      <div class="abrsc"><small>Score</small><b><${Count} v=${r.score} /></b><p>${old && !unsaved ? html`Best ${comma(Math.max(old.score, r.score))}<i class=${diff < 0 ? 'less' : 'more'}>${diff < 0 ? '−' : '+'}${comma(Math.abs(diff))}</i>` : unsaved ? ' ' : 'First play'}</p></div>
      <ul class="abrt">${T.map((t, i) => html`<li key=${t.id} style=${`--i:${i};--d:${t.color};--v:${(r.counts[i] / total).toFixed(4)}`}><i></i><span>${t.name}</span><b>${comma(r.counts[i])}</b></li>`)}</ul>${gain ? html`<div class=${'abgain' + (T.length > 5 ? ' many' : '')}><span class="abo" style=${`--p:${gain.p.toFixed(3)}`}><i>${gain.lv}</i></span><span class="n"><small>${gain.up > 0 ? 'LEVEL UP' : 'Level'}</small><b>+${Math.round(gain.exp)}<i> exp</i></b></span><span class="n"><small>Rating</small><b>${gain.rating.toFixed(2)}${gain.d >= 0.005 ? html`<em>+${gain.d.toFixed(2)}</em>` : null}</b></span></div>` : null}</section>
    <section class="abrd"><dl><div><dt>MAX COMBO</dt><dd>${comma(r.maxCombo)}<small>/${comma(r.totalCombo)}</small></dd></div><div><dt>ACCURACY</dt><dd>${(r.rate * 100).toFixed(2)}<small>%</small></dd></div><div><dt>FAST</dt><dd>${r.fast}</dd></div><div><dt>SLOW</dt><dd>${r.slow}</dd></div></dl>
      <h3>TIMING<small>${signed(r.mean, 1)}ms　±${r.sd.toFixed(1)}</small></h3><canvas class="graph" ref=${cv}></canvas>${adv ? html`<p class="abad">${adv}</p>` : null}${spec.life.on ? html`<h3>LIFE</h3><canvas class="graph ablf" ref=${lf}></canvas>` : null}</section>
    <nav class="abtl"><${Tool} n="home" t="ホームへ" l="HOME" onClick=${click(toHome)} /><${Tool} n="image" t="結果の画像を保存" l="SAVE" onClick=${click(save)} /></nav>
    <footer class="abrf"><${Bub} r=${84} k=${SKY} ic="retry" t="RETRY" cls="b-re" aria-label="もう一度" onClick=${click(again)} /><${Bub} r=${112} k=${PINK} ic="next" t="NEXT" cls="b-nx" aria-label="曲をえらぶ" onClick=${click(toSelect)} /></footer></main>`;
}
