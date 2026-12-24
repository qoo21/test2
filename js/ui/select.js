import { comma, inkOn } from '../core/util.js';
import { chartStats } from '../game/compile.js';
import { DIFFS, normChart, normSong } from '../spec/model.js';
import { audio } from '../audio/engine.js';
import { jacketUrl } from '../gfx/jacket.js';
import { ask, back, deleteSong, get, go, saveSong, set, setSpeed, setting, songById, specById, speedOf, toast, useApp } from './store.js';
import { Btn, Color, Empty, Icon, Num, Row, Seg, Select, Sheet, Slider, Toggle, click, html, useEffect, useRef, useState } from './kit.js';
import { G } from './gfx.js';
import { preview, stopPreview } from './music.js';
import { newSongFlow, shareSongs } from './library.js';

const SRC = { youtube: 'YouTube', file: '手持ちの曲', builtin: '内蔵曲', none: '曲なし' };
export const Jacket = ({ song, size = 256 }) => html`<img src=${jacketUrl(song, size)} alt="" draggable="false" />`;
export const Chip = ({ c }) => html`<i class="chip" style=${`font-style:normal;background:${c.color};color:${inkOn(c.color)}`}>${c.level}</i>`;

export function SelectScreen({ route }) {
  const edit = route.mode === 'edit', { songs, best, settings, sel } = useApp(), [q, setQ] = useState(''), [sort, setSort] = useState('new'), [flt, setFlt] = useState('all'), [sheet, setSheet] = useState(null), ref = useRef(null);
  useEffect(() => { G.cover = false; return stopPreview; }, []);
  let list = songs.filter((s) => { const t = (s.title + ' ' + s.artist + ' ' + s.tags.join(' ')).toLowerCase(); return q.toLowerCase().split(/\s+/).every((w) => t.includes(w)) && (flt === 'all' || (flt === 'mine' ? !s.builtin : flt === 'fav' ? settings.favs?.includes(s.id) : s.charts.some((c) => c.specId === flt))); });
  list = list.slice().sort((a, b) => sort === 'title' ? a.title.localeCompare(b.title, 'ja') : sort === 'level' ? Math.min(...a.charts.map((c) => parseFloat(c.level) || 0), 99) - Math.min(...b.charts.map((c) => parseFloat(c.level) || 0), 99) : b.updated - a.updated);
  const song = songById(sel?.song) || list[0], ci = Math.max(0, song ? song.charts.findIndex((c) => c.id === sel?.chart) : 0), chart = song?.charts[ci];
  useEffect(() => { if (song) preview(song); }, [song?.id]);
  useEffect(() => { ref.current?.querySelector('.song.on')?.scrollIntoView({ block: 'nearest' }); }, []);
  useEffect(() => { const k = (e) => { if (get().dialog || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return; const i = list.indexOf(song); if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); const n = list[(i + (e.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length]; if (n) { pick(n); setTimeout(() => ref.current?.querySelector('.song.on')?.scrollIntoView({ block: 'nearest' })); } } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { const c = song?.charts[(ci + (e.key === 'ArrowRight' ? 1 : -1) + song.charts.length) % song.charts.length]; if (c) set({ sel: { song: song.id, chart: c.id } }); } else if (e.key === 'Enter' && e.target.tagName !== 'BUTTON') main(); else if (e.key === 'Escape') { sheet ? setSheet(null) : back(); } }; addEventListener('keydown', k); return () => removeEventListener('keydown', k); });
  const pick = (s) => { audio.unlock().then(() => preview(s)); const keep = s.charts.find((c) => c.name === chart?.name && c.specId === chart?.specId) || s.charts.find((c) => c.specId === chart?.specId) || s.charts[0]; set({ sel: { song: s.id, chart: keep?.id } }); };
  const main = () => { if (!song || !chart) return; audio.unlock(); stopPreview(); if (edit) go('editor', { song: song.id, chart: chart.id }); else go('play', { song: song.id, chart: chart.id }); };
  const fav = song && settings.favs?.includes(song.id);
  const specs = [...new Set(songs.flatMap((s) => s.charts.map((c) => c.specId)))].map((id) => [id, specById(id).name]);
  return html`<div class="scr"><header class="bar"><${Btn} icon="back" title="戻る" onClick=${() => back()} /><h1>${edit ? '譜面を描く' : '曲をえらぶ'}</h1><${Btn} icon="plus" onClick=${newSongFlow}>曲を追加<//></header>
  <div class="sbody2"><section class="list scroll" ref=${ref} aria-label="曲の一覧">
    <div class="filters"><input class="text" type="search" placeholder="曲名・アーティスト" aria-label="曲をさがす" value=${q} onInput=${(e) => setQ(e.target.value)} /><${Select} label="しぼり込み" value=${flt} onChange=${setFlt} options=${[['all', 'すべて'], ['mine', '自分の曲'], ['fav', 'お気に入り'], ...specs]} /><${Select} label="ならび順" value=${sort} onChange=${setSort} options=${[['new', '新しい順'], ['title', '曲名順'], ['level', 'レベル順']]} /></div>
    ${list.map((s) => html`<button type="button" key=${s.id} class=${'song ' + (s === song ? 'on' : '')} aria-current=${s === song ? 'true' : undefined} onClick=${click(() => pick(s))} onDblClick=${main}><${Jacket} song=${s} size=${128} /><span class="n"><b>${s.title}</b><small>${[s.artist, SRC[s.audio.type]].filter(Boolean).join(' / ')}</small><span class="chips">${s.charts.slice(0, 9).map((c) => html`<${Chip} key=${c.id} c=${c} />`)}</span></span>${settings.favs?.includes(s.id) ? html`<${Icon} n="starOn" s="18" />` : null}</button>`)}
    ${!list.length ? html`<${Empty} title="曲が見つかりません" text="言葉やしぼり込みを変えるか、新しい曲を追加してください。"><${Btn} icon="plus" onClick=${newSongFlow}>曲を追加<//><//>` : null}
  </section>
  ${song ? html`<section class="detail" aria-label="選んでいる曲"><div class="dscr"><div class="dtop"><div class="jk tonbo"><${Jacket} song=${song} size=${512} /></div><div class="dinfo"><h2>${song.title}</h2><p>${song.artist || 'アーティスト未設定'}</p>${chart ? html`<p>${bpmText(chart)}　${specById(chart.specId).name}</p>` : null}<div class="sw3"><${Btn} icon=${fav ? 'starOn' : 'star'} title=${fav ? 'お気に入りから外す' : 'お気に入りに入れる'} onClick=${() => setting({ favs: fav ? settings.favs.filter((x) => x !== song.id) : [...(settings.favs || []), song.id] })} /><${Btn} icon="share" title="この曲の譜面を共有" onClick=${() => shareSongs([song])} />${edit || !song.builtin ? html`<${Btn} icon="more" title="曲の編集・削除" onClick=${() => setSheet('song')} />` : null}</div></div></div>
    <div class="diffs" role="tablist" aria-label="譜面">${song.charts.map((c) => html`<button type="button" role="tab" key=${c.id} aria-selected=${c === chart ? 'true' : 'false'} class=${'df ' + (c === chart ? 'on' : '')} style=${`--sw:${c.color};--tx:${inkOn(c.color)}`} onClick=${click(() => set({ sel: { song: song.id, chart: c.id } }))}><em>${c.name}</em><b>${c.level}</b><small>${specById(c.specId).name}</small></button>`)}${edit ? html`<button type="button" class="df" style="--sw:#f2f2f4;--tx:#000;opacity:1" onClick=${click(() => addChart(song, chart))}><em>新しい譜面</em><b>＋</b><small>難易度・仕様を選ぶ</small></button>` : null}</div>
    ${chart ? html`<${Info} chart=${chart} best=${best[chart.id]} edit=${edit} />` : html`<p class="best">まだ譜面がありません。</p>`}</div>
    <div class="acts">${edit ? null : html`<${Btn} icon="gear" onClick=${() => setSheet('opt')}>プレイ設定<//>`}<button type="button" class="cta" disabled=${!chart} onClick=${click(main)}><i></i><span>${edit ? 'この譜面を編集' : '遊ぶ'}</span></button></div></section>` : null}
  </div>
  ${sheet ? html`<div class="veil2" onClick=${() => setSheet(null)}></div>` : null}
  ${sheet === 'opt' && chart ? html`<${PlayOptions} spec=${specById(chart.specId)} song=${song} chart=${chart} onClose=${() => setSheet(null)} />` : null}
  ${sheet === 'song' ? html`<${SongSheet} song=${song} onClose=${() => setSheet(null)} />` : null}</div>`;
}
const bpmText = (c) => { const b = c.timing.bpms.map((x) => x.bpm), lo = Math.min(...b), hi = Math.max(...b); return 'BPM ' + (lo === hi ? +lo.toFixed(2) : `${+lo.toFixed(1)}〜${+hi.toFixed(1)}`); };
function Info({ chart, best, edit }) {
  const [s, setS] = useState(null); useEffect(() => { let on = true; setS(null); const t = setTimeout(() => { try { const r = chartStats(chart, specById(chart.specId)); if (on) setS(r); } catch { /* 表示しない */ } }, 40); return () => { on = false; clearTimeout(t); }; }, [chart]);
  const mx = s ? Math.max(1, ...s.bins) : 1;
  return html`<div class="dense" aria-hidden="true">${(s?.bins || Array(48).fill(0)).map((v, i) => html`<i key=${i} style=${`height:${(v / mx) * 100}%`}></i>`)}</div><div class="best">${best && !edit ? html`<span class="rk">${best.rank}</span><b>${comma(best.score)}</b><small>${best.allTop ? '全て最高判定' : best.fullCombo ? 'フルコンボ' : best.cleared ? 'クリア済み' : '未クリア'}　${best.plays}回プレイ</small>` : html`<small>${s ? `${s.count}ノーツ　最大${s.peak}個/秒　${Math.floor(s.length / 60)}分${String(Math.round(s.length % 60)).padStart(2, '0')}秒` : '…'}${chart.charter ? `　譜面: ${chart.charter}` : ''}</small>`}</div>${s ? html`<div class="brk">${specById(chart.specId).notes.filter((n) => s.byType.get(n.id)).map((n) => { const v = s.byType.get(n.id); return html`<span>${n.name}</span><u><i style=${`width:${(v / s.count) * 100}%;--sw:${n.look.color === '#ffffff' ? n.look.color2 || '#000' : n.look.color}`}></i></u><b>${v}</b>`; })}</div>` : null}`;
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
    <h3 style="margin:20px 0 6px;font:400 17px var(--disp)">譜面</h3>${song.charts.map((c) => html`<${Row} key=${c.id} cls="tight" label=${`${c.name} ${c.level}`} hint=${specById(c.specId).name}><${Btn} icon="trash" title=${c.name + ' を削除'} onClick=${() => delChart(c)} /><//>`)}`}<//>`;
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
    <${Row} label="レーンの幅"><${Slider} label="レーンの幅" value=${s.laneWidth} min=${0.5} max=${1.4} step=${0.01} onChange=${set1('laneWidth')} reset=${1} fmt=${(v) => v.toFixed(2) + '倍'} /><//>
    <${Row} label="判定線の高さ"><${Slider} label="判定線の高さ" value=${-s.judgeLine} min=${-0.2} max=${0.3} step=${0.01} onChange=${(v) => setting({ judgeLine: -v })} reset=${0} fmt=${(v) => (v > 0 ? '+' : '') + Math.round(v * 100)} /><//>
    <${Row} label="レーンの傾き" hint="0で真上から見た形"><${Slider} label="レーンの傾き" value=${s.tilt} min=${0} max=${2} step=${0.05} onChange=${set1('tilt')} reset=${1} fmt=${(v) => v.toFixed(2) + '倍'} /><//>
    <${Row} label="ライフ0でも続ける" cls="tight"><${Toggle} label="ライフ0でも続ける" value=${s.noFail} onChange=${set1('noFail')} /><//>
    ${inPlay ? null : html`<p style="padding-top:10px"><${Btn} icon="gear" onClick=${() => { onClose(); go('settings'); }}>すべての設定<//></p>`}<//>`;
}
function ReplayBtn({ song, chart, onClose }) { const has = useApp((s) => s.best[chart.id]); return has ? html`<${Btn} icon="eye" onClick=${() => { onClose(); stopPreview(); audio.unlock(); go('play', { song: song.id, chart: chart.id, replay: true }); }}>自己ベストを再生<//>` : null; }
export { Color, Num };
