import { clamp, comma, inkOn } from '../core/util.js';
import { chartStats } from '../game/compile.js';
import { DIFFS, normChart, normSong, specIds } from '../spec/model.js';
import { audio } from '../audio/engine.js';
import { jacketUrl } from '../gfx/jacket.js';
import { ask, back, deleteSong, get, go, saveSong, set, setSpeed, setting, songById, specById, speedOf, toast, useApp } from './store.js';
import { Btn, Color, Empty, Icon, Num, Row, Seg, Select, Sheet, Slider, Toggle, click, html, useEffect, useLayoutEffect, useRef, useState } from './kit.js';
import { G } from './gfx.js';
import { Jog, Star } from './home.js';
import { nowSong, skinId } from './skins.js';
import { preview, stopPreview } from './music.js';
import { attachAudio, hasAudio, newSongFlow, shareSongs } from './library.js';
import { PaintPanel } from './paintui.js';
/** 題名のおおよその幅(全角1つ=1)。長い題名は、枠に入るまで少し小さくする。 */
const wide = (t) => Math.max(1, [...t].reduce((a, c) => a + (c > '\u2e7f' ? 1.02 : 0.64), 0)).toFixed(1);

const SRC = { youtube: 'YouTube', file: '手持ちの曲', builtin: '内蔵曲', none: '曲なし' };
export const Jacket = ({ song, size = 256 }) => html`<img src=${jacketUrl(song, size)} alt="" draggable="false" />`;
export const Chip = ({ c }) => html`<i class="chip" style=${`font-style:normal;background:${c.color};color:${inkOn(c.color)}`}>${c.level}</i>`;

/** 曲の輪。慣性で回り、止まったところの曲を選ぶ。曲が少ないときは繰り返して並べ、どちらへも回し続けられる。
 *  各項目に中央からのずれ --d(符号つき)・--a(絶対値)・--q(2乗)を渡し、曲げ方や傾きはデザインごとの CSS で決める。 */
function Wheel({ list, cur, pick, main, side, favs, api }) {
  const ref = useRef(null), S = useRef({ i: -1, tm: 0, raf: 0, busy: 0 }), n = list.length, rep = n && n < 12 ? Math.ceil(24 / n) | 1 : 1, items = rep > 1 ? Array.from({ length: n * rep }, (_, i) => list[i % n]) : list;
  const el = () => ref.current, kids = () => el().children, pos = (k) => { const c = kids()[k + 1]; return side ? c.offsetLeft + c.offsetWidth / 2 : c.offsetTop + c.offsetHeight / 2; }, foc = () => { const e = el(), f = parseFloat(getComputedStyle(e).getPropertyValue('--f')) || 0.5; return (side ? e.clientWidth : e.clientHeight) * f; };
  const near = () => { const e = el(), p = (side ? e.scrollLeft : e.scrollTop) + S.current.f; let lo = 0, hi = items.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (pos(m) < p) lo = m + 1; else hi = m; } return lo > 0 && Math.abs(pos(lo - 1) - p) < Math.abs(pos(lo) - p) ? lo - 1 : lo; };
  const paint = () => { const e = el(); if (!e || !n) return; const q = S.current, p = (side ? e.scrollLeft : e.scrollTop) + q.f, step = items.length > 1 ? pos(1) - pos(0) : 100, c = near(); for (let i = Math.max(0, c - 14); i < Math.min(items.length, c + 15); i++) { const k = kids()[i + 1], d = (pos(i) - p) / step, st = k.style; st.setProperty('--d', d.toFixed(3)); st.setProperty('--a', Math.abs(d).toFixed(3)); st.setProperty('--q', (d * d).toFixed(3)); } if (c !== q.i) { if (q.i >= 0) { kids()[q.i + 1]?.classList.remove('on'); if (!q.busy) audio.play('uiMove', 0, 0.35); } q.i = c; kids()[c + 1]?.classList.add('on'); } };
  const to = (i, smooth = true) => { const e = el(), v = pos(i) - S.current.f; S.current.busy = smooth ? 1 : 0; e.scrollTo({ [side ? 'left' : 'top']: v, behavior: smooth && get().settings.motion ? 'smooth' : 'instant' }); };
  const settle = () => { const q = S.current; q.busy = 0; if (!el() || !n) return; let i = near(); if (rep > 1) { const m = Math.floor(rep / 2) * n + (i % n); if (Math.abs(m - i) >= n) { to(m, false); i = m; } } paint(); const s = items[i]; if (s && s.id !== S.current.cur?.id) pick(s); };
  S.current.cur = cur; const onScroll = () => { const q = S.current; if (!q.raf) q.raf = requestAnimationFrame(() => { q.raf = 0; paint(); }); clearTimeout(q.tm); q.tm = setTimeout(settle, 130); };
  const find = () => { const k = list.findIndex((s) => s.id === cur?.id); return k < 0 ? 0 : Math.floor(rep / 2) * n + k; };
  const hset = () => el().parentElement.style.setProperty('--H', el().parentElement.clientHeight + 'px');
  useLayoutEffect(() => { if (!n) return; hset(); S.current.f = foc(); S.current.i = -1; for (const k of kids()) k.classList.remove('on'); to(find(), false); paint(); const ro = new ResizeObserver(() => { S.current.f = foc(); hset(); to(find(), false); paint(); }); ro.observe(el()); return () => ro.disconnect(); }, [list.map((s) => s.id).join(), side, rep]);
  api.current = (d) => { if (!n) return; const i = clamp(near() + d, 0, items.length - 1); to(i); };
  const tap = (i) => () => { if (i === S.current.i && items[i].id === cur?.id) main(); else { audio.unlock(); to(i); } };
  return html`<div class="wheel scroll" ref=${ref} onScroll=${onScroll}><i class="pad0"></i>${items.map((s, i) => html`<button type="button" key=${i} class="song" tabindex=${s === cur ? 0 : -1} aria-current=${s === cur ? 'true' : undefined} onClick=${tap(i)}><span class="in"><${Jacket} song=${s} size=${side ? 256 : 128} /><span class="n"><b><span style=${`--l:${wide(s.title)}`}>${s.title}</span></b><small>${s.artist || SRC[s.audio.type]}</small></span><span class="chips">${s.charts.slice(0, 6).map((c) => html`<${Chip} key=${c.id} c=${c} />`)}</span>${favs?.includes(s.id) ? html`<${Icon} n="starOn" s="16" />` : null}</span></button>`)}<i class="pad0"></i></div>`;
}
export function SelectScreen({ route, lay }) {
  const edit = route.mode === 'edit', { songs, best, settings, sel } = useApp(), sk = skinId(), [q, setQ] = useState(''), [sort, setSort] = useState(settings.sort || 'new'), [flt, setFlt] = useState('all'), [find, setFind] = useState(false), [sheet, setSheet] = useState(null), turn = useRef(null);
  useEffect(() => { G.cover = false; return stopPreview; }, []);
  let list = songs.filter((s) => { const t = (s.title + ' ' + s.artist + ' ' + s.tags.join(' ')).toLowerCase(); return q.toLowerCase().split(/\s+/).every((w) => t.includes(w)) && (flt === 'all' || (flt === 'mine' ? !s.builtin : flt === 'fav' ? settings.favs?.includes(s.id) : s.charts.some((c) => specIds(c).includes(flt)))); });
  list = list.slice().sort((a, b) => sort === 'title' ? a.title.localeCompare(b.title, 'ja') : sort === 'level' ? Math.min(...a.charts.map((c) => parseFloat(c.level) || 0), 99) - Math.min(...b.charts.map((c) => parseFloat(c.level) || 0), 99) : b.updated - a.updated);
  const now = nowSong(), song = list.includes(now) ? now : list[0], want = sel?.chart || settings.last?.chart, ci = Math.max(0, song ? song.charts.findIndex((c) => c.id === want) : 0), chart = song?.charts[ci];
  const [lack, setLack] = useState(false); useEffect(() => { let on = true; setLack(false); if (song?.audio.type === 'file') hasAudio(song).then((v) => on && setLack(!v)); return () => { on = false; }; }, [song?.id, song?.audio.fileId]);
  useEffect(() => { if (song) preview(song); }, [song?.id]);
  const pick = (s) => { audio.unlock().then(() => preview(s)); const keep = s.charts.find((c) => c.name === chart?.name && c.specId === chart?.specId) || s.charts.find((c) => c.specId === chart?.specId) || s.charts[0]; set({ sel: { song: s.id, chart: keep?.id } }); }, pickC = (c) => { audio.play('uiMove', 0, 0.4); set({ sel: { song: song.id, chart: c.id } }); };
  const main = async () => { if (!song || !chart) return; audio.unlock(); if (lack && !edit) { const s = await attachAudio(song); if (s) { setLack(false); preview(s); } return; } audio.play('decide', 0, 0.55); stopPreview(); setting({ last: { song: song.id, chart: chart.id } }); if (edit) go('editor', { song: song.id, chart: chart.id }); else go('play', { song: song.id, chart: chart.id }); };
  useEffect(() => { const k = (e) => { if (get().dialog || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return; const side = sk === 'jacket', V = { ArrowDown: [0, 1], ArrowUp: [0, -1], ArrowRight: [1, 1], ArrowLeft: [1, -1] }[e.key]; if (V && !sheet) { e.preventDefault(); const songs = V[0] === (side ? 1 : 0); if (songs) turn.current?.(V[1]); else if (song?.charts.length) pickC(song.charts[(ci + V[1] + song.charts.length) % song.charts.length]); } else if (e.key === 'Enter' && !/BUTTON/.test(e.target.tagName)) main(); else if (e.key === 'Escape') { sheet ? setSheet(null) : find ? setFind(false) : back(); } else if (e.key === '/' ) { e.preventDefault(); setFind(true); } }; addEventListener('keydown', k); return () => removeEventListener('keydown', k); });
  const fav = song && settings.favs?.includes(song.id), specs = [...new Set(songs.flatMap((s) => s.charts.flatMap(specIds)))].map((id) => [id, specById(id).name]), multi = song && new Set(song.charts.map((c) => c.specId)).size > 1, b = chart && best[chart.id];
  const Diffs = song ? html`<div class="diffs" role="tablist" aria-label="譜面" style=${`--n:${Math.max(2, ...song.charts.map((c) => [...String(c.level)].length))}`}>${song.charts.map((c) => html`<button type="button" role="tab" key=${c.id} aria-selected=${c === chart ? 'true' : 'false'} class=${'df ' + (c === chart ? 'on' : '')} style=${`--sw:${c.color};--tx:${inkOn(c.color)}`} onClick=${click(() => pickC(c))}>${sk === 'atlas' ? html`<${Star} />` : null}<b>${c.level}</b><em>${c.name}</em>${multi || specIds(c).length > 1 ? html`<small>${specIds(c).map((id) => specById(id).name).join('から')}</small>` : null}</button>`)}${edit ? html`<button type="button" class="df add" onClick=${click(() => addChart(song, chart))}><b>＋</b><em>新しい譜面</em></button>` : null}</div>` : null;
  return html`<div class=${`scr sl-${sk}`}><header class="bar"><${Btn} icon="back" title="戻る" onClick=${() => back()} /><h1>${edit ? '譜面を描く' : '曲をえらぶ'}</h1><${Btn} icon="search" pressed=${find || !!q || flt !== 'all'} title="さがす・並べ替える" onClick=${() => setFind(!find)} /><${Btn} icon="plus" onClick=${newSongFlow}>曲を追加<//></header>
  ${find ? html`<div class="filters"><input class="text" type="search" placeholder="曲名・アーティスト" aria-label="曲をさがす" value=${q} onInput=${(e) => setQ(e.target.value)} /><${Select} label="しぼり込み" value=${flt} onChange=${setFlt} options=${[['all', 'すべて'], ['mine', '自分の曲'], ['fav', 'お気に入り'], ...specs]} /><${Select} label="ならび順" value=${sort} onChange=${(v) => { setSort(v); setting({ sort: v }); }} options=${[['new', '新しい順'], ['title', '曲名順'], ['level', 'レベル順']]} /></div>` : null}
  <div class="sbody2"><section class="list" aria-label="曲の一覧">${list.length ? html`<${Wheel} list=${list} cur=${song} pick=${pick} main=${main} side=${sk === 'jacket'} favs=${settings.favs} api=${turn} /><i class="cursor"></i>` : html`<${Empty} title="曲が見つかりません" text="言葉やしぼり込みを変えるか、新しい曲を追加してください。"><${Btn} icon="plus" onClick=${newSongFlow}>曲を追加<//><//>`}</section>
  ${song ? html`<section class="detail" key=${sk} aria-label="選んでいる曲">${sk === 'booth' ? html`<${Jog} song=${song} onTurn=${(d) => { audio.play('uiMove', 0, 0.25); turn.current?.(d); }} />` : null}<div class="dscr"><div class="dtop"><div class="jk" key=${song.id}><${Jacket} song=${song} size=${512} /></div><div class="dinfo"><h2>${song.title}</h2><p>${song.artist || 'アーティスト未設定'}</p>${chart ? html`<p class="bp">${bpmText(chart)}</p>` : null}${song.audio.type === 'youtube' ? html`<p class="bp"><a href=${'https://www.youtube.com/watch?v=' + song.audio.videoId} target="_blank" rel="noopener">YouTubeの動画</a>で再生します</p>` : null}<div class="ib"><${Btn} icon=${fav ? 'starOn' : 'star'} title=${fav ? 'お気に入りから外す' : 'お気に入りに入れる'} onClick=${() => setting({ favs: fav ? settings.favs.filter((x) => x !== song.id) : [...(settings.favs || []), song.id] })} /><${Btn} icon="share" title="この曲の譜面を共有" onClick=${() => shareSongs([song])} />${edit || !song.builtin ? html`<${Btn} icon="more" title="曲の編集・削除" onClick=${() => setSheet('song')} />` : null}</div></div></div>
    ${lack ? html`<p class="lack">${song.audio.fileName ? `音声「${song.audio.fileName}」` : '曲の音声'}を選ぶと遊べます。</p>` : null}${Diffs}${chart ? html`<${Info} chart=${chart} best=${b} edit=${edit} />` : html`<p class="best">まだ譜面がありません。</p>`}</div>
    <div class="acts">${edit ? null : html`<${Btn} icon="gear" onClick=${() => setSheet('opt')}>プレイ設定<//>`}<button type="button" class="cta" disabled=${!chart} onClick=${main}><i></i><span>${edit ? '編集する' : lack ? '音声を選ぶ' : '遊ぶ'}</span></button></div></section>` : null}
  </div>
  ${sheet ? html`<div class="veil2" onClick=${() => setSheet(null)}></div>` : null}
  ${sheet === 'opt' && chart ? html`<${PlayOptions} spec=${specById(chart.specId)} song=${song} chart=${chart} onClose=${() => setSheet(null)} />` : null}
  ${sheet === 'song' ? html`<${SongSheet} song=${song} onClose=${() => setSheet(null)} />` : null}</div>`;
}
const bpmText = (c) => { const b = c.timing.bpms.map((x) => x.bpm), lo = Math.min(...b), hi = Math.max(...b); return 'BPM ' + (lo === hi ? +lo.toFixed(2) : `${+lo.toFixed(1)}〜${+hi.toFixed(1)}`); };
function Info({ chart, best, edit }) {
  const [s, setS] = useState(null); useEffect(() => { let on = true; setS(null); const t = setTimeout(() => { try { const r = chartStats(chart, specById(chart.specId), specById); if (on) setS(r); } catch { /* 表示しない */ } }, 40); return () => { on = false; clearTimeout(t); }; }, [chart]);
  const mx = s ? Math.max(1, ...s.bins) : 1;
  return html`<div class="dense" aria-hidden="true">${(s?.bins || Array(48).fill(0)).map((v, i) => html`<i key=${i} style=${`height:${(v / mx) * 100}%`}></i>`)}</div><div class="best">${best && !edit ? html`<span class="rk">${best.rank}</span><b>${comma(best.score)}</b><small>${best.allTop ? '全て最高判定' : best.fullCombo ? 'フルコンボ' : best.cleared ? 'クリア' : '未クリア'}${s ? `　${s.count}ノーツ` : ''}</small>` : html`<small>${s ? `${s.count}ノーツ　最大${s.peak}個/秒　${Math.floor(Math.round(s.length) / 60)}分${String(Math.round(s.length) % 60).padStart(2, '0')}秒` : '…'}${chart.charter ? `　譜面: ${chart.charter}` : ''}</small>`}</div>${s ? html`<div class="brk">${s.types.map((y) => html`<span>${y.name}</span><u><i style=${`width:${Math.min(100, (y.n / Math.max(1, s.count)) * 100)}%;--sw:${y.color}`}></i></u><b>${y.n}</b>`)}</div>` : null}`;
}
async function addChart(song, from) {
  let name = DIFFS.find((d) => !song.charts.some((c) => c.name === d.name))?.name || 'EXTRA', specId = from?.specId || 'std12', copy = 'timing';
  const Body = () => { const [, f] = useState(0), r = () => f((n) => n + 1), { specs } = get(); return html`<div><${Row} label="難易度の名前"><${Select} label="難易度" value=${name} onChange=${(v) => { name = v; r(); }} options=${DIFFS.map((d) => [d.name, d.name])} /><//><${Row} label="音ゲーの仕様" hint="レーン数やノーツの種類が決まります"><${Select} label="仕様" value=${specId} onChange=${(v) => { specId = v; r(); }} options=${specs.map((s) => [s.id, s.name])} /><//>${from ? html`<${Row} label="引き継ぐもの"><${Seg} label="引き継ぐもの" value=${copy} onChange=${(v) => { copy = v; r(); }} options=${[['timing', 'BPM・拍子だけ'], ['all', 'ノーツも全部']]} /><//>` : null}</div>`; };
  if (!(await ask({ title: '新しい譜面', ok: '作って編集する', body: Body }))) return;
  const c = normChart(from ? { ...from, id: undefined, name, color: DIFFS.find((d) => d.name === name).color, specId, ...(copy === 'timing' ? { notes: [], events: [] } : {}), charter: get().settings.charter } : { name, specId, charter: get().settings.charter });
  const base = song.builtin ? normSong({ ...song, id: undefined, builtin: false, title: song.title, charts: [] }) : song; // 内蔵曲は写しを作って編集
  const s = await saveSong({ ...base, charts: [...base.charts, c] }); set({ sel: { song: s.id, chart: c.id } }); stopPreview(); go('editor', { song: s.id, chart: c.id });
}
function SongSheet({ song, onClose }) {
  const ro = song.builtin; const del = async () => { if (await ask({ title: `「${song.title}」を削除しますか`, text: '譜面と、この端末に保存した音声も消えます。元には戻せません。', ok: '削除する', danger: true })) { onClose(); set({ sel: null }); await deleteSong(song.id); toast('削除しました'); } };
  const delChart = async (c) => { if (await ask({ title: `${c.name} の譜面を削除しますか`, text: '元には戻せません。', ok: '削除する', danger: true })) saveSong({ ...song, charts: song.charts.filter((x) => x !== c) }); };
  return html`<${Sheet} title="曲の管理" onClose=${onClose}>${ro ? html`<p class="note">内蔵曲はそのまま残ります。「写しを作る」と自由に編集できます。</p><${Btn} icon="dup" onClick=${async () => { const s = normSong({ ...song, id: undefined, builtin: false, title: song.title + ' (編集用)', charts: song.charts.map((c) => ({ ...c, id: undefined })), created: Date.now() }); await saveSong(s); set({ sel: { song: s.id, chart: s.charts[0]?.id } }); onClose(); toast('写しを作りました', 'ok'); }}>写しを作る<//>` : html`<${Btn} icon="pen" onClick=${() => { onClose(); newSongFlow(song); }}>曲の情報・音源を編集<//> <${Btn} icon="trash" kind="danger" onClick=${del}>曲を削除<//>
    <h3 style="margin:20px 0 6px;font:var(--hd);font-size:17px">譜面</h3>${song.charts.map((c) => html`<${Row} key=${c.id} cls="tight" label=${`${c.name} ${c.level}`} hint=${specById(c.specId).name}><${Btn} icon="trash" title=${c.name + ' を削除'} onClick=${() => delChart(c)} /><//>`)}`}<//>`;
}

/** プレイ前の設定。よく変えるものだけ。 */
export function PlayOptions({ spec, song, chart, onClose, inPlay, style }) {
  const s = useApp((x) => x.settings), sp = speedOf(spec), ms = Math.round((spec.speed.base / sp) * 1000), set1 = (k) => (v) => setting({ [k]: v });
  return html`<${Sheet} style=${style} title="プレイ設定" onClose=${onClose}>
    <${Row} label="ノーツの速さ" hint=${`出てから線に届くまで ${ms}ミリ秒`}><${Slider} label="ノーツの速さ" value=${sp} min=${1} max=${Math.max(20, spec.speed.def * 2)} step=${0.1} onChange=${(v) => setSpeed(spec, v)} reset=${spec.speed.def} /><//>
    ${inPlay ? null : html`<div class="sw3" style="padding:8px 0"><${Btn} icon="play" onClick=${() => { onClose(); stopPreview(); audio.unlock(); go('play', { song: song.id, chart: chart.id, auto: true }); }}>自動で見る<//><${Btn} icon="rewind" onClick=${() => { onClose(); stopPreview(); audio.unlock(); go('play', { song: song.id, chart: chart.id, practice: true }); }}>練習する<//><${ReplayBtn} song=${song} chart=${chart} onClose=${onClose} /></div>`}
    <${Row} label="左右反転" hint=${inPlay ? '「最初から」で反映' : ''} cls="tight"><${Toggle} label="左右反転" value=${s.mirror} onChange=${set1('mirror')} /><//>
    ${spec.stage.snap >= 1 && spec.notes.some((n) => n.w === 1) ? html`<${Row} label="レーンの並べ替え" hint=${inPlay ? '「最初から」で反映' : ''} cls="tight"><${Seg} label="レーンの並べ替え" value=${s.random} onChange=${set1('random')} options=${[['none', 'なし'], ['random', 'ランダム']]} /><//>` : null}
    <${Row} label="奥を隠す" hint="ノーツが近くに来るまで見えない"><${Slider} label="奥を隠す" value=${s.sudden} max=${0.8} onChange=${set1('sudden')} fmt=${(v) => Math.round(v * 100) + '%'} reset=${0} /><//>
    <${Row} label="手前を隠す" hint="線の直前で見えなくなる"><${Slider} label="手前を隠す" value=${s.hidden} max=${0.8} onChange=${set1('hidden')} fmt=${(v) => Math.round(v * 100) + '%'} reset=${0} /><//>
    <${Row} label="ノーツの厚み"><${Slider} label="ノーツの厚み" value=${s.noteSize} min=${0.5} max=${2} step=${0.05} onChange=${set1('noteSize')} reset=${1} fmt=${(v) => v.toFixed(2) + '倍'} /><//>
    <${Row} label="矢印などの印の大きさ"><${Slider} label="矢印などの印の大きさ" value=${s.markS} min=${0.4} max=${3} step=${0.05} onChange=${set1('markS')} reset=${1} fmt=${(v) => v.toFixed(2) + '倍'} /><//>
    <${Row} label="コンボの左右の位置"><${Slider} label="コンボの左右の位置" value=${s.comboX} min=${-0.5} max=${0.5} step=${0.01} onChange=${set1('comboX')} reset=${0} fmt=${(v) => (Math.abs(v) < 0.005 ? '中央' : (v < 0 ? '左へ ' : '右へ ') + Math.round(Math.abs(v) * 100))} /><//>
    <${Row} label="レーンの幅"><${Slider} label="レーンの幅" value=${s.laneWidth} min=${0.5} max=${1.4} step=${0.01} onChange=${set1('laneWidth')} reset=${1} fmt=${(v) => v.toFixed(2) + '倍'} /><//>
    <${Row} label="判定線の高さ"><${Slider} label="判定線の高さ" value=${-s.judgeLine} min=${-0.2} max=${0.3} step=${0.01} onChange=${(v) => setting({ judgeLine: -v })} reset=${0} fmt=${(v) => (v > 0 ? '+' : '') + Math.round(v * 100)} /><//>
    <${Row} label="レーンの傾き" hint="0で真上から見た形"><${Slider} label="レーンの傾き" value=${s.tilt} min=${0} max=${2} step=${0.05} onChange=${set1('tilt')} reset=${1} fmt=${(v) => v.toFixed(2) + '倍'} /><//>
    <${Row} label="ライフ0でも続ける" cls="tight"><${Toggle} label="ライフ0でも続ける" value=${s.noFail} onChange=${set1('noFail')} /><//>
    <details class="gp"><summary>色と背景</summary><${PaintPanel} part="play" compact /></details>
    ${inPlay ? null : html`<p style="padding-top:10px"><${Btn} icon="gear" onClick=${() => { onClose(); go('settings'); }}>すべての設定<//></p>`}<//>`;
}
function ReplayBtn({ song, chart, onClose }) { const has = useApp((s) => s.best[chart.id]); return has ? html`<${Btn} icon="eye" onClick=${() => { onClose(); stopPreview(); audio.unlock(); go('play', { song: song.id, chart: chart.id, replay: true }); }}>自己ベストを再生<//>` : null; }
export { Color, Num };
