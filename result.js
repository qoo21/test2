import { comma, inkOn, signed } from '../core/util.js';
import { back, get, home, replace, songById, specById, toast } from './store.js';
import { Btn, click, html, useEffect, useRef, useState } from './kit.js';
import { G } from './gfx.js';
import { audio } from '../audio/engine.js';
import { jacketUrl } from '../gfx/jacket.js';
import { saveBlob } from './library.js';
import { SKINS, skin, skinId } from './skins.js';
import { RichResult } from './arcade.js';
import { AbyssResult, careerNow } from './abyss.js';
import { abyssCard } from './card.js';

/** 0から数え上げる数字。 */
function Count({ v, ms = 900, wait = 250, pad = 0 }) { const [n, set] = useState(get().settings.motion ? 0 : v); useEffect(() => { if (!get().settings.motion) return; let on = 1, last = 0; const t0 = performance.now() + wait, f = (t) => { if (!on) return; const k = Math.max(0, Math.min(1, (t - t0) / ms)); set(Math.round(v * (1 - Math.pow(1 - k, 3)))); if (t - last > 75 && k > 0 && k < 1) { last = t; audio.play('uiMove', 0, 0.18); } if (k < 1) requestAnimationFrame(f); }; requestAnimationFrame(f); return () => { on = 0; }; }, []); if (pad) { const t = String(n), z = '0'.repeat(Math.max(0, pad - t.length)); return html`<span class="sd">${z ? html`<i>${z}</i>` : null}${t}</span>`; } return comma(n); }

export function ResultScreen({ route }) {
  const { res: r, better, old, unsaved, gain } = route, song = songById(route.song), chart = song.charts.find((c) => c.id === route.chart), spec = specById(chart.specId), T = spec.judge.tiers, total = r.counts.reduce((a, b) => a + b, 0) || 1, cv = useRef(null), lf = useRef(null), sk = skinId(), jk = jacketUrl(song, 512);
  useEffect(() => { G.cover = false; drawHits(cv.current, r, T); drawLife(lf.current, r, spec); const tm = setTimeout(() => audio.play(r.cleared ? 'orch' : 'thud', 0, 0.45), get().settings.motion ? 1180 : 0), k = (e) => { if (get().dialog) return; if (e.key === 'Escape') back(); else if (e.key === 'Enter' && e.target.tagName !== 'BUTTON') again(); }; addEventListener('keydown', k); return () => { clearTimeout(tm); removeEventListener('keydown', k); }; }, []);
  const again = () => { audio.unlock(); replace('play', { song: song.id, chart: chart.id }); };
  const diff = r.score - (old?.score || 0), title = r.allTop ? 'PERFECT PLAY' : r.fullCombo ? 'FULL COMBO' : r.cleared ? 'CLEAR' : 'FAILED';
  const n = r.hits.length, adv = n > 20 ? (Math.abs(r.mean) > 12 ? `平均 ${signed(r.mean, 0)}ms ${r.mean < 0 ? '早め' : '遅め'}です。叩く感覚に合わせるなら、TIMING の「判定」を ${signed(get().settings.judgeOffset + Math.round(r.mean), 0)}ms にすると中央に来ます。` : 'タイミングの中心は合っています。') : '';
  if (SKINS[sk].rich) return html`<${sk === 'abyss' ? AbyssResult : RichResult} sk=${sk} song=${song} chart=${chart} spec=${spec} r=${r} better=${better} old=${old} unsaved=${unsaved} adv=${adv} title=${title} again=${again} toSelect=${() => back('select')} save=${() => shareCard(song, chart, spec, r, title, unsaved)} toHome=${home} gain=${gain} cv=${cv} lf=${lf} Count=${Count} />`;
  return html`<main class=${`scr res rs-${sk}`} style=${`--jk:url(${jk});--rate:${Math.min(1, r.rate).toFixed(4)}`}><section class="l">${sk === 'highway' ? html`<div class="floor" aria-hidden="true"><i>${Array.from({ length: 9 }, (_, i) => html`<b key=${i}></b>`)}</i></div>` : null}<img class="rj" src=${jk} alt="" />
    <div class="rk"><div class="rank" role="img" aria-label=${'ランク ' + r.rank}><span data-t=${r.rank}>${r.rank}</span></div><div class="bdg"><span class="badge">${title}</span>${unsaved ? html`<span class="badge sub">${unsaved}（記録なし）</span>` : better && old ? html`<span class="badge sub">NEW RECORD</span>` : null}</div></div>
    <div class="sc"><div class="scoreline"><${Count} v=${r.score} /></div>${old && !unsaved ? html`<div class="pv">BEST ${comma(old.score)}（${diff < 0 ? '−' : '+'}${comma(Math.abs(diff))}）</div>` : null}</div>
    <div class="acts"><button type="button" class="cta" onClick=${click(again)}><i></i><span>RETRY</span></button><${Btn} onClick=${() => back('select')}>NEXT<//><${Btn} icon="down" title="結果の画像を保存" onClick=${() => shareCard(song, chart, spec, r, title)} /></div></section>
  <section class="r"><div class="rt"><h2>${song.title}</h2><i class="chip" style=${`font-style:normal;background:${chart.color};color:${inkOn(chart.color)}`}>${chart.name} ${chart.level}</i></div>
    <div class="tiers">${T.map((t, i) => html`<div class="tier" key=${t.id} style=${`--i:${i};--sw:${t.color}`}><span>${t.name}</span><u><i style=${`width:${(r.counts[i] / total) * 100}%`}></i></u><b>${r.counts[i]}</b></div>`)}</div>
    <dl class="kv"><div><dt>MAX COMBO</dt><dd>${r.maxCombo}<small> / ${r.totalCombo}</small></dd></div><div><dt>ACCURACY</dt><dd>${(r.rate * 100).toFixed(2)}%</dd></div><div><dt>FAST / SLOW</dt><dd>${r.fast} / ${r.slow}</dd></div><div><dt>AVERAGE</dt><dd>${signed(r.mean, 1)}ms</dd></div><div><dt>SPREAD</dt><dd>±${r.sd.toFixed(1)}ms</dd></div></dl>
    <h3>TIMING<small>上が早い、下が遅い</small></h3><canvas class="graph" ref=${cv}></canvas>${adv ? html`<p>${adv}</p>` : null}
    ${spec.life.on ? html`<h3>LIFE</h3><canvas class="graph" style="height:64px" ref=${lf}></canvas>` : null}<p style="margin-top:14px"><${Btn} kind="quiet" onClick=${home}>HOME<//></p></section></main>`;
}
function ctx2(cv) { const d = Math.min(3, devicePixelRatio || 1), w = cv.clientWidth, h = cv.clientHeight; cv.width = w * d; cv.height = h * d; const c = cv.getContext('2d'); c.scale(d, d); return [c, w, h]; }
const tok = (k) => getComputedStyle(document.documentElement).getPropertyValue(k).trim();
function drawHits(cv, r, T) {
  if (!cv) return; const [c, w, h] = ctx2(cv), mx = Math.max(60, ...T.slice(0, -1).map((t) => Math.max(t.early, t.late))), Y = (v) => h / 2 + (v / mx) * (h / 2 - 2), t1 = r.hits.length ? r.hits[r.hits.length - 1][0] : 1, t0 = r.hits[0]?.[0] || 0;
  c.fillStyle = tok('--p2'); c.fillRect(0, 0, w, h); T.slice(0, -1).reverse().forEach((t) => { c.fillStyle = t.color; c.globalAlpha = 0.13; c.fillRect(0, Y(-t.early), w, Y(t.late) - Y(-t.early)); }); c.globalAlpha = 1; c.fillStyle = tok('--fg'); c.fillRect(0, h / 2 - 0.5, w, 1);
  for (const [t, d, k] of r.hits) { c.fillStyle = T[Math.min(k, T.length - 1)].color; c.beginPath(); c.arc(((t - t0) / Math.max(1, t1 - t0)) * (w - 8) + 4, Y(Math.max(-mx, Math.min(mx, d))), 2.2, 0, 7); c.fill(); }
  if (r.hits.length) { c.fillStyle = tok('--acc'); c.fillRect(0, Y(r.mean) - 1, w, 2); }
}
function drawLife(cv, r, spec) { if (!cv || !r.lifeLog?.length) return; const [c, w, h] = ctx2(cv), L = r.lifeLog, t1 = L[L.length - 1][0] || 1, m = spec.life.max; c.fillStyle = tok('--p2'); c.fillRect(0, 0, w, h); c.beginPath(); c.moveTo(0, h); for (const [t, v] of L) c.lineTo((Math.max(0, t) / t1) * w, h - (v / m) * h); c.lineTo(w, h); c.fillStyle = tok('--a2'); c.fill(); if (spec.life.clear > 1) { c.fillStyle = tok('--acc'); c.fillRect(0, h - (spec.life.clear / m) * h, w, 2); } }
/** 結果を1枚の画像にする。 */
async function shareCard(song, chart, spec, r, title, auto) {
  const cv = document.createElement('canvas'), W = (cv.width = 1200), H = (cv.height = 630), c = cv.getContext('2d'), k = skin(), N = (s) => `${k.ital ? 'italic ' : ''}800 ${s}px ${k.num}`, U = (s) => `700 ${s}px ${k.ui}`, acc = tok('--acc'), im = new Image(); await new Promise((q) => { im.onload = im.onerror = q; im.src = jacketUrl(song, 768); });
  if (skinId() === 'abyss') { const g = get(), k1 = careerNow(g); try { await abyssCard(c, W, H, { song, chart, spec, r, img: im, player: g.settings.player || '', level: k1.lv, rating: k1.rating, auto }); } catch (e) { console.warn(e.message); } return out(); }
  c.fillStyle = k.theme; c.fillRect(0, 0, W, H); try { c.save(); c.filter = 'blur(38px) brightness(.5) saturate(1.3)'; c.drawImage(im, -60, -320, W + 120, W + 120); c.restore(); const g = c.createLinearGradient(0, 0, W, 0); g.addColorStop(0, k.theme + '55'); g.addColorStop(1, k.theme + 'ee'); c.fillStyle = g; c.fillRect(0, 0, W, H); c.save(); c.beginPath(); c.moveTo(0, 0); c.lineTo(520, 0); c.lineTo(400, H); c.lineTo(0, H); c.closePath(); c.clip(); c.drawImage(im, -55, 0, H, H); c.restore(); } catch { /* 絵なしで続ける */ }
  c.fillStyle = acc; c.beginPath(); c.moveTo(520, 0); c.lineTo(534, 0); c.lineTo(414, H); c.lineTo(400, H); c.fill(); c.textBaseline = 'alphabetic'; c.fillStyle = '#fff'; c.font = N(54); c.fillText(song.title, 560, 84, 600); c.font = N(28); c.fillStyle = chart.color === '#000000' ? '#fff' : chart.color; c.fillText(`${chart.name} ${chart.level}`, 552, 126, 300); c.fillStyle = '#ffffffb0'; c.font = U(22); c.fillText(spec.name, 552 + 20 + (c.font = N(28), c.measureText(`${chart.name} ${chart.level}`).width), 124, 300);
  c.fillStyle = acc; c.font = N(230); c.fillText(r.rank, 526, 330, 222); c.fillStyle = '#fff'; c.font = N(36); c.fillText(title, 830, 196, 340); c.font = N(92); c.fillText(comma(r.score), 760, 318, 410); c.font = U(24); spec.judge.tiers.forEach((t, i) => { const x = 500 + (i % 3) * 226, y = 408 + Math.floor(i / 3) * 78; c.fillStyle = t.color === '#000000' ? '#fff' : t.color; c.font = N(24); c.fillText(t.name, x, y, 210); c.fillStyle = '#fff'; c.font = N(38); c.fillText(String(r.counts[i]), x, y + 38); });
  c.fillStyle = '#ffffffc0'; c.font = U(22); c.fillText(`MAX COMBO ${r.maxCombo}　TIMING ${signed(r.mean, 1)}ms ±${r.sd.toFixed(1)}`, 470, 598, 500); c.fillStyle = '#fff'; c.font = N(30); c.textAlign = 'right'; c.fillText('OTOGRAPH', 1172, 600);
  return out(); function out() { cv.toBlob((b) => b ? saveBlob(b, `result_${song.title}.png`) : toast('画像を作れませんでした', 'err'), 'image/png'); }
}
