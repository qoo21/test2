// 作り込んだデザイン一式(VOLT・POP・PRISM・STAGE)。ホーム・曲選び・結果の部品を同じ考え方でそろえる。
// 並べ方は css/arcade.css。ここでは、どのデザインでも使う部品と、ホームの組み立てだけを書く。
import { comma, inkOn, signed } from '../core/util.js';
import { audio } from '../audio/engine.js';
import { chartStats } from '../game/compile.js';
import { specIds } from '../spec/model.js';
import { jacketUrl } from '../gfx/jacket.js';
import { ENV, get, setting, specById, useApp } from './store.js';
import { Btn, Icon, click, html, useEffect, useLayoutEffect, useRef, useState } from './kit.js';
import { G } from './gfx.js';
import { stopPreview } from './music.js';
import { MAIN, SUB } from './homes.js';

const LAMP = { no: 'NO PLAY', ng: 'FAILED', cl: 'CLEAR', fc: 'FULL COMBO', ap: 'PERFECT PLAY' };
export const lampOf = (b) => (!b ? 'no' : b.allTop ? 'ap' : b.fullCombo ? 'fc' : b.cleared ? 'cl' : 'ng');
export const wideOf = (t) => Math.max(1, [...t].reduce((a, c) => a + (c > '\u2e7f' ? 1.02 : 0.62), 0)).toFixed(1);
/** 7桁に0をうめた点数。 */
export const Digits = ({ v }) => { const s = String(Math.round(v || 0)), z = '0'.repeat(Math.max(0, 7 - s.length)); return html`<span class="sd">${z ? html`<i>${z}</i>` : null}${v ? s : html`<i>0</i>`}</span>`; };
const bpmOf = (c) => { const b = c.timing.bpms.map((x) => x.bpm), lo = Math.min(...b), hi = Math.max(...b); return lo === hi ? String(+lo.toFixed(2)) : `${+lo.toFixed(0)}-${+hi.toFixed(0)}`; };
/** 譜面の数字(ノーツ数・長さ・密度)。重いので、選んだあとで計算する。 */
function useStats(chart) { const [s, set] = useState(null); useEffect(() => { let on = true; set(null); if (!chart) return undefined; const t = setTimeout(() => { try { const r = chartStats(chart, specById(chart.specId), specById); if (on) set(r); } catch { /* 表示しない */ } }, 60); return () => { on = false; clearTimeout(t); }; }, [chart]); return s; }
/** これまでの記録の集計。 */
function tally({ songs, best }) { let n = 0, cl = 0, fc = 0, ap = 0; for (const s of songs) for (const c of s.charts) { n++; const b = best[c.id]; if (!b) continue; if (b.cleared) cl++; if (b.fullCombo) fc++; if (b.allTop) ap++; } return { songs: songs.length, n, cl, fc, ap }; }

/** 曲の帯・札・ひし形に共通の中身。 */
export function SongCell({ s, name, best, fav, size }) {
  const c = s.charts.find((x) => x.name === name) || s.charts[0], b = c && best[c.id];
  return html`<span class="in"><i class="plt"></i><i class="plt b"></i><span class="jw"><img src=${jacketUrl(s, size)} alt="" draggable="false" loading="lazy" /></span><span class="n"><b><span style=${`--l:${wideOf(s.title)}`}>${s.title}</span></b><small>${s.artist || ' '}</small></span>${c ? html`<span class="lvl" style=${`--sw:${c.color};--tx:${inkOn(c.color)}`}><b>${c.level}</b><small>${c.name}</small></span>` : null}<span class="lps">${s.charts.slice(0, 6).map((x) => html`<i key=${x.id} class=${lampOf(best[x.id])} style=${`--sw:${x.color}`}></i>`)}</span>${b ? html`<span class="rkc">${b.rank}</span>` : null}${fav ? html`<${Icon} n="starOn" s="15" />` : null}</span>`;
}

/** 曲を並べた壁。押すと選び、もう一度押すと決まる。 */
export function Wall({ list, cur, pick, main, name, best, favs, api, add }) {
  const ref = useRef(null), cols = () => { const k = ref.current?.children; if (!k || k.length < 2) return 1; const y = k[0].offsetTop; let n = 0; while (n < k.length && k[n].offsetTop === y) n++; return n; };
  useLayoutEffect(() => { ref.current?.querySelector('.on')?.scrollIntoView({ block: 'nearest', behavior: get().settings.motion ? 'smooth' : 'instant' }); }, [cur?.id, list.length]);
  api.current = (d, ax) => { const i = list.indexOf(cur), n = Math.max(0, Math.min(list.length - 1, i + d * (ax === 'y' ? cols() : 1))); if (n !== i) { audio.play('uiMove', 0, 0.35); pick(list[n]); } };
  return html`<div class="wall scroll" ref=${ref}>${list.map((s) => html`<button type="button" key=${s.id} class=${'song ' + (s === cur ? 'on' : '')} aria-current=${s === cur ? 'true' : undefined} onClick=${() => { if (s === cur) main(); else { audio.play('uiMove', 0, 0.35); pick(s); } }}><${SongCell} s=${s} name=${name} best=${best} fav=${favs?.includes(s.id)} size=${256} /></button>`)}<button type="button" class="song add" onClick=${click(() => add())}><${Icon} n="plus" s="30" />ADD</button></div>`;
}

/** 曲選びの本体(一覧以外)。 */
export function RichDetail({ sk, song, chart, best, edit, lack, main, pickC, addC, fav, onFav, onShare, onMore, onOpt }) {
  const st = useStats(chart), b = chart && !edit ? best[chart.id] : null, lamp = lampOf(b), mx = st ? Math.max(1, ...st.bins) : 1, len = st ? Math.round(st.length) : 0, multi = new Set(song.charts.map((c) => c.specId)).size > 1;
  return html`<section class="sxd" aria-label="選んでいる曲"><div class="sxj" key=${song.id}><i class="p1"></i><i class="p2"></i><span class="fr"><img src=${jacketUrl(song, 512)} alt="" draggable="false" /></span>${sk === 'stage' ? html`<i class="led"></i>` : null}</div>
    <div class="sxt"><h2 key=${song.id}><span style=${`--l:${wideOf(song.title)}`}>${song.title}</span></h2><p class="ar">${song.artist || 'アーティスト未設定'}</p><p class="mt">${chart ? html`<span>BPM<b>${bpmOf(chart)}</b></span>` : null}${st ? html`<span>TIME<b>${Math.floor(len / 60)}:${String(len % 60).padStart(2, '0')}</b></span><span>NOTES<b>${st.count}</b></span>` : null}${chart ? html`<span class="spk">RULE<b>${specById(chart.specId).name}</b></span>` : null}${song.audio.type === 'youtube' ? html`<span><a href=${'https://www.youtube.com/watch?v=' + song.audio.videoId} target="_blank" rel="noopener">YouTubeの動画</a></span>` : null}</p><div class="ib"><${Btn} icon=${fav ? 'starOn' : 'star'} title=${fav ? 'お気に入りから外す' : 'お気に入りに入れる'} onClick=${onFav} /><${Btn} icon="share" title="この曲の譜面を共有" onClick=${onShare} />${onMore ? html`<${Btn} icon="more" title="曲の編集・削除" onClick=${onMore} />` : null}</div></div>
    <div class="sxf" role="tablist" aria-label="譜面">${song.charts.map((c) => html`<button type="button" role="tab" key=${c.id} aria-selected=${c === chart ? 'true' : 'false'} class=${`df ${c === chart ? 'on' : ''} ${lampOf(best[c.id])}`} style=${`--sw:${c.color};--tx:${inkOn(c.color)}`} onClick=${click(() => pickC(c))}><span class="dfi"><b>${c.level}</b><em>${c.name}</em>${multi || specIds(c).length > 1 ? html`<small>${specIds(c).map((id) => specById(id).name).join('→')}</small>` : null}<i class="dl"></i></span></button>`)}${edit ? html`<button type="button" class="df add" onClick=${click(addC)}><span class="dfi"><b>＋</b><em>NEW</em></span></button>` : null}</div>
    <div class=${'sxs ' + lamp}><span class="rkb">${b ? b.rank : '−'}</span><span class="sc2"><small>${b ? 'BEST SCORE' : chart ? 'NO RECORD' : 'NO CHART'}</small><${Digits} v=${b?.score} /></span><span class="lmp">${LAMP[lamp]}</span><span class="sxg" aria-hidden="true">${(st?.bins || Array(48).fill(0)).map((v, i) => html`<i key=${i} style=${`--v:${(v / mx).toFixed(3)}`}></i>`)}</span></div>
    ${lack ? html`<p class="lack">${song.audio.fileName ? `音声「${song.audio.fileName}」` : '曲の音声'}を選ぶと遊べます。</p>` : null}
    <div class="sxa">${edit ? null : html`<${Btn} icon="gear" cls="opt" onClick=${onOpt}>OPTIONS<//>`}<button type="button" class="gob" disabled=${!chart} onClick=${main}><i class="g1"></i><i class="g2"></i><span>${edit ? 'EDIT' : lack ? 'AUDIO' : 'PLAY'}</span></button></div></section>`;
}

/* ---------- 結果 ---------- */
export function RichResult({ sk, song, chart, spec, r, better, old, unsaved, adv, title, again, toSelect, save, toHome, cv, lf, Count }) {
  const T = spec.judge.tiers, total = r.counts.reduce((a, b) => a + b, 0) || 1, diff = r.score - (old?.score || 0), lamp = r.allTop ? 'ap' : r.fullCombo ? 'fc' : r.cleared ? 'cl' : 'ng', jk = jacketUrl(song, 512), ranks = spec.score.ranks || [];
  return html`<main class=${`scr rr rr-${sk} ${lamp}`} style=${`--jk:url(${jk});--rate:${Math.min(1, r.rate).toFixed(4)}`}>${sk === 'stage' && r.cleared ? html`<div class="tape" aria-hidden="true">${Array.from({ length: 26 }, (_, i) => html`<i key=${i} style=${`--i:${i};--x:${(i * 37) % 100};--r:${(i * 53) % 90}`}></i>`)}</div>` : null}
    <section class="rra"><div class="rrj"><i class="p1"></i><i class="p2"></i><span class="fr"><img src=${jk} alt="" /></span></div><div class="rrt"><h2><span style=${`--l:${wideOf(song.title)}`}>${song.title}</span></h2><p>${song.artist || ' '}</p><span class="dfp" style=${`--sw:${chart.color};--tx:${inkOn(chart.color)}`}><b>${chart.level}</b>${chart.name}</span></div></section>
    <section class="rrb"><div class="rrk" role="img" aria-label=${'ランク ' + r.rank}><i class="k1"></i><i class="k2"></i><span data-t=${r.rank}>${r.rank}</span></div><div class="rrm"><b>${title}</b>${unsaved ? html`<small>${unsaved}（記録なし）</small>` : better && old ? html`<small>NEW RECORD</small>` : null}</div><div class="rrs"><${Count} v=${r.score} pad=${7} /></div><div class="rrg"><i class="fl"></i>${ranks.filter((q) => q.at > 0).map((q) => html`<u key=${q.name} style=${`left:${q.at * 100}%`}><b>${q.name}</b></u>`)}</div><p class="rrp">${old && !unsaved ? html`BEST ${comma(old.score)}（${diff < 0 ? '−' : '+'}${comma(Math.abs(diff))}）` : ' '}</p></section>
    <section class="rrc"><div class="tr2">${T.map((t, i) => html`<div class="t2" key=${t.id} style=${`--i:${i};--sw:${t.color};--w:${((r.counts[i] / total) * 100).toFixed(1)}%`}><span>${t.name}</span><b>${r.counts[i]}</b><i></i></div>`)}</div><dl class="k2"><div><dt>MAX COMBO</dt><dd>${r.maxCombo}<small>/${r.totalCombo}</small></dd></div><div><dt>ACCURACY</dt><dd>${(r.rate * 100).toFixed(2)}<small>%</small></dd></div><div><dt>FAST / SLOW</dt><dd>${r.fast}<small>/</small>${r.slow}</dd></div><div><dt>AVERAGE</dt><dd>${signed(r.mean, 1)}<small>ms</small></dd></div></dl>
      <h3>TIMING<small>上が早い、下が遅い</small></h3><canvas class="graph" ref=${cv}></canvas>${adv ? html`<p class="ad">${adv}</p>` : null}${spec.life.on ? html`<h3>LIFE</h3><canvas class="graph lf" ref=${lf}></canvas>` : null}</section>
    <footer class="rrf"><${Btn} icon="home" onClick=${toHome}>HOME<//><${Btn} icon="down" onClick=${save}>SAVE<//><${Btn} icon="list" onClick=${toSelect}>NEXT<//><button type="button" class="gob" onClick=${click(again)}><i class="g1"></i><i class="g2"></i><span>RETRY</span></button></footer></main>`;
}

/* ---------- ホーム ---------- */
const IC = { play: 'play', edit: 'pen', spec: 'wand' };
const Subs = ({ open, cls = '' }) => html`<nav class=${'rn ' + cls} aria-label="その他">${SUB.map(([k, t, i, e]) => html`<button type="button" key=${k} title=${t} aria-label=${t} onClick=${click(() => open([k]))}><${Icon} n=${i} s="22" /><span>${e}</span></button>`)}</nav>`;
/** 最後に選んだ曲。押すと、すぐ遊べる。 */
function Again({ song, open }) { const last = get().settings.last, c = song?.charts.find((x) => x.id === last?.chart) || song?.charts[0]; return song && c ? html`<button type="button" class="ag" onClick=${click(() => { stopPreview(); open(['play', { song: song.id, chart: c.id }]); }, 'decide')}><img src=${jacketUrl(song, 128)} alt="" draggable="false" /><span class="n"><small>PLAY AGAIN</small><b>${song.title}</b></span><span class="lvl" style=${`--sw:${c.color};--tx:${inkOn(c.color)}`}><b>${c.level}</b><small>${c.name}</small></span></button>` : null; }
const Tally = () => { const t = tally(useApp()); return html`<dl class="ty"><div><dt>TRACKS</dt><dd>${t.songs}</dd></div><div><dt>CLEAR</dt><dd>${t.cl}<small>/${t.n}</small></dd></div><div class="fc"><dt>FC</dt><dd>${t.fc}</dd></div><div class="ap"><dt>PERFECT</dt><dd>${t.ap}</dd></div></dl>`; };
const Logo = () => html`<h1 class="lgo" aria-label="OTOGRAPH">${[...'OTOGRAPH'].map((c, i) => html`<span key=${i} aria-hidden="true" style=${`--i:${i}`} data-c=${c}>${c}</span>`)}</h1>`;
const Mains = ({ it, hot, hit, deco }) => MAIN.map((m, i) => html`<button key=${m.k} ...${it(i)} class=${`mb m-${m.k} ${hot === i ? 'on' : ''} ${hit === i ? 'hit' : ''}`} style=${`--i:${i}`}><i class="p1"></i><i class="p2"></i>${deco?.(m, i)}<${Icon} n=${IC[m.k]} s="24" /><span class="mt2"><b>${m.e}</b><small>${m.s}</small></span></button>`);

function Volt({ it, hot, hit, open, song }) {
  return html`<div class="mq" aria-hidden="true">${[0, 1, 2].map((k) => html`<p key=${k} style=${`--k:${k}`}>${'OTOGRAPH　'.repeat(6)}</p>`)}</div><div class="hj" aria-hidden="true"><i class="p1"></i><i class="p2"></i><span class="fr">${song ? html`<img key=${song.id} src=${jacketUrl(song, 768)} alt="" />` : null}</span></div><${Logo} /><div class="mm"><${Mains} it=${it} hot=${hot} hit=${hit} /></div><div class="ft"><${Again} song=${song} open=${open} /><${Tally} /><${Subs} open=${open} /></div>`;
}
function Pop({ it, hot, hit, open, song }) { return html`<${Logo} /><div class="mm"><${Mains} it=${it} hot=${hot} hit=${hit} /></div><${Again} song=${song} open=${open} /><${Tally} /><${Subs} open=${open} />`; }
function Prism({ it, hot, hit, open, song }) { return html`<i class="ax" aria-hidden="true"></i><${Logo} /><div class="mm"><${Mains} it=${it} hot=${hot} hit=${hit} deco=${(m, i) => (i === 0 && song ? html`<img class="ghost" src=${jacketUrl(song, 512)} alt="" />` : null)} /></div><p class="cap" key=${hot}>${MAIN[Math.min(2, hot)].s}</p><${Again} song=${song} open=${open} /><${Subs} open=${open} />`; }
/** 客席に向いた大きな画面。曲のジャケットと、音に合わせて動く帯を映す。 */
function Screen({ song }) {
  const ref = useRef(null), N = 32; useEffect(() => { let on = 1; const v = new Float32Array(N), a = new Float32Array(2048), f = () => { if (!on) return; requestAnimationFrame(f); const el = ref.current; if (!el || document.hidden) return; const has = audio.wave(a), b = G.beat ? G.beat() : 0, vol = Math.max(0.12, audio.vol.music * audio.vol.master); for (let i = 0; i < N; i++) { let x = 0.05; if (has) { let e = 0; const o = Math.floor((i / N) * 1700); for (let k = 0; k < 40; k += 4) e += Math.abs(a[o + k]); x = Math.min(1, (e / 10 / vol) * 1.9 + b * 0.12); } v[i] += (x - v[i]) * (x > v[i] ? 0.55 : 0.12); el.children[i].style.transform = `scaleY(${Math.max(0.04, v[i]).toFixed(3)})`; } }; requestAnimationFrame(f); return () => { on = 0; }; }, []);
  return html`<div class="lsc" aria-hidden="true"><div class="lsi">${song ? html`<img key=${song.id} src=${jacketUrl(song, 768)} alt="" />` : null}<div class="lspc" ref=${ref}>${Array.from({ length: N }, (_, i) => html`<i key=${i}></i>`)}</div></div><i class="led"></i></div>`;
}
function Stage({ it, hot, hit, open, song }) { return html`<div class="truss" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i></div><${Screen} song=${song} /><${Logo} /><div class="mm"><${Mains} it=${it} hot=${hot} hit=${hit} deco=${() => html`<i class="hole"></i><i class="foil"></i>`} /></div><${Again} song=${song} open=${open} /><${Subs} open=${open} />`; }
export const RICH_HOME = { volt: Volt, pop: Pop, prism: Prism, stage: Stage };

/** 画面が変わるときの幕。変わったあとの画面を一瞬おおって、開いて見せる。 */
export function Wipe({ kind }) {
  const [on, set] = useState(true); useEffect(() => { const t = setTimeout(() => set(false), 620); return () => clearTimeout(t); }, []); if (!on || !get().settings.motion) return null;
  return html`<div class=${'wipe w-' + kind} aria-hidden="true">${Array.from({ length: kind === 'abyss' ? 16 : kind === 'prism' ? 12 : kind === 'pop' ? 1 : 6 }, (_, i) => html`<i key=${i} style=${`--i:${i};--p:${((i * 37 + 11) % 100) / 100};--q:${((i * 61 + 29) % 100) / 100}`}></i>`)}</div>`;
}
export { ENV, setting };
