import { comma, signed, inkOn } from '../core/util.js';
import { back, get, home, replace, songById, specById, toast } from './store.js';
import { Btn, click, html, useEffect, useRef } from './kit.js';
import { G } from './gfx.js';
import { audio } from '../audio/engine.js';
import { jacketUrl } from '../gfx/jacket.js';
import { saveBlob } from './library.js';

export function ResultScreen({ route }) {
  const { res: r, better, old, unsaved } = route, song = songById(route.song), chart = song.charts.find((c) => c.id === route.chart), spec = specById(chart.specId), T = spec.judge.tiers, total = r.counts.reduce((a, b) => a + b, 0) || 1, cv = useRef(null), lf = useRef(null);
  useEffect(() => { G.cover = false; drawHits(cv.current, r, T); drawLife(lf.current, r, spec); const k = (e) => { if (get().dialog) return; if (e.key === 'Escape') back(); else if (e.key === 'Enter' && e.target.tagName !== 'BUTTON') again(); }; addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, []);
  const again = () => { audio.unlock(); replace('play', { song: song.id, chart: chart.id }); };
  const diff = r.score - (old?.score || 0), title = r.allTop ? '全て最高判定' : r.fullCombo ? 'フルコンボ' : r.cleared ? 'クリア' : '失敗';
  const n = r.hits.length, adv = n > 20 ? (Math.abs(r.mean) > 12 ? `平均 ${signed(r.mean, 0)}ms ${r.mean < 0 ? '早め' : '遅め'}です。叩く感覚に合わせるなら「タイミング調整」の判定を ${signed(get().settings.judgeOffset + Math.round(r.mean), 0)}ms にすると中央に来ます。` : 'タイミングの中心は合っています。') : '';
  return html`<main class="scr res"><section class="l"><div class="rank" role="img" aria-label=${'ランク ' + r.rank}><i>${r.rank}</i><i>${r.rank}</i><i>${r.rank}</i><span>${r.rank}</span></div><div><span class="badge">${unsaved ? unsaved + '(記録なし)' : title}</span> ${better && old && !unsaved ? html`<span class="badge" style="background:var(--y);color:#000">自己ベスト更新</span>` : null}</div><div class="scoreline">${comma(r.score)}</div>${old && !unsaved ? html`<div>前回までの最高 ${comma(old.score)}（${diff < 0 ? '−' : '+'}${comma(Math.abs(diff))}）</div>` : null}
    <div class="acts"><button type="button" class="cta" onClick=${click(again)}><i></i><span>もう一度</span></button><${Btn} onClick=${() => back('select')}>曲をえらぶ<//><${Btn} icon="down" title="結果の画像を保存" onClick=${() => shareCard(song, chart, spec, r, title)} /></div></section>
  <section class="r"><p style="font-weight:700">${song.title}　<i class="chip" style=${`font-style:normal;display:inline-block;background:${chart.color};color:${inkOn(chart.color)}`}>${chart.name} ${chart.level}</i></p>
    <div style="margin:12px 0">${T.map((t, i) => html`<div class="tier" key=${t.id}><span>${t.name}</span><u><i style=${`width:${(r.counts[i] / total) * 100}%;--sw:${t.color === '#ffffff' ? '#000' : t.color}`}></i></u><b>${r.counts[i]}</b></div>`)}</div>
    <dl class="kv"><div><dt>最大コンボ</dt><dd>${r.maxCombo}<small style="font-size:14px"> / ${r.totalCombo}</small></dd></div><div><dt>達成率</dt><dd>${(r.rate * 100).toFixed(2)}%</dd></div><div><dt>早い / 遅い</dt><dd>${r.fast} / ${r.slow}</dd></div><div><dt>ズレの平均</dt><dd>${signed(r.mean, 1)}ms</dd></div><div><dt>ばらつき</dt><dd>±${r.sd.toFixed(1)}ms</dd></div></dl>
    <p style="font-weight:700;font-size:14px">1打ごとのズレ(上が早い、下が遅い)</p><canvas class="graph" ref=${cv}></canvas>${adv ? html`<p style="font-size:14px;margin:6px 0">${adv}</p>` : null}
    ${spec.life.on ? html`<p style="font-weight:700;font-size:14px;margin-top:12px">ライフの動き</p><canvas class="graph" style="height:64px" ref=${lf}></canvas>` : null}<p style="margin-top:14px"><${Btn} kind="quiet" onClick=${home}>ホームへ<//></p></section></main>`;
}
function ctx2(cv) { const d = Math.min(3, devicePixelRatio || 1), w = cv.clientWidth, h = cv.clientHeight; cv.width = w * d; cv.height = h * d; const c = cv.getContext('2d'); c.scale(d, d); return [c, w, h]; }
function drawHits(cv, r, T) {
  if (!cv) return; const [c, w, h] = ctx2(cv), mx = Math.max(60, ...T.slice(0, -1).map((t) => Math.max(t.early, t.late))), Y = (v) => h / 2 + (v / mx) * (h / 2 - 2), t1 = r.hits.length ? r.hits[r.hits.length - 1][0] : 1, t0 = r.hits[0]?.[0] || 0;
  c.fillStyle = '#f2f2f4'; c.fillRect(0, 0, w, h); const j = T[0]; c.fillStyle = '#ffe50066'; c.fillRect(0, Y(-j.early), w, Y(j.late) - Y(-j.early)); c.fillStyle = '#000'; c.fillRect(0, h / 2 - 0.5, w, 1);
  for (const [t, d, k] of r.hits) { c.fillStyle = k === 0 ? '#000' : d < 0 ? '#0090c4' : '#e0127a'; c.beginPath(); c.arc(((t - t0) / Math.max(1, t1 - t0)) * (w - 8) + 4, Y(Math.max(-mx, Math.min(mx, d))), 2.2, 0, 7); c.fill(); }
  if (r.hits.length) { c.fillStyle = '#ff3b1f'; c.fillRect(0, Y(r.mean) - 1, w, 2); }
}
function drawLife(cv, r, spec) { if (!cv || !r.lifeLog.length) return; const [c, w, h] = ctx2(cv), L = r.lifeLog, t1 = L[L.length - 1][0] || 1, m = spec.life.max; c.fillStyle = '#f2f2f4'; c.fillRect(0, 0, w, h); c.beginPath(); c.moveTo(0, h); for (const [t, v] of L) c.lineTo((Math.max(0, t) / t1) * w, h - (v / m) * h); c.lineTo(w, h); c.fillStyle = '#00b4f0'; c.fill(); if (spec.life.clear > 1) { c.fillStyle = '#ff3b1f'; c.fillRect(0, h - (spec.life.clear / m) * h, w, 2); } }
/** 結果を1枚の画像にする。 */
async function shareCard(song, chart, spec, r, title) {
  const cv = document.createElement('canvas'), W = (cv.width = 1200), H = (cv.height = 630), c = cv.getContext('2d'), D = '"Dela Gothic One","Hiragino Sans",sans-serif', U = '700 26px "LINE Seed JP","Hiragino Sans",sans-serif';
  c.fillStyle = '#fff'; c.fillRect(0, 0, W, H); c.globalCompositeOperation = 'multiply'; for (const [x, y, s, q] of [[250, 330, 300, '#ff2e93'], [90, 90, 150, '#00b4f0'], [470, 560, 160, '#ffe500']]) { c.fillStyle = q; c.beginPath(); c.arc(x, y, s, 0, 7); c.fill(); }
  c.font = `330px ${D}`; c.textBaseline = 'middle'; c.textAlign = 'center'; for (const [q, x, y] of [['#00b4f0', -12, 8], ['#ff2e93', 12, -6], ['#ffe500', 0, 0]]) { c.fillStyle = q; c.fillText(r.rank, 265 + x, 340 + y, 480); } c.globalCompositeOperation = 'source-over';
  c.textAlign = 'left'; c.fillStyle = '#000'; const im = new Image(); await new Promise((k) => { im.onload = im.onerror = k; im.src = jacketUrl(song, 512); }); try { c.drawImage(im, 590, 60, 170, 170); } catch { /* 省略 */ } c.font = `44px ${D}`; c.fillText(song.title, 785, 105, 380); c.font = U; c.fillText(`${chart.name} ${chart.level}　${spec.name}`, 785, 160, 380); c.fillText(title, 785, 205, 380);
  c.font = `92px ${D}`; c.fillText(comma(r.score), 585, 310, 580); c.font = U; spec.judge.tiers.forEach((t, i) => { c.fillText(t.name, 590 + (i % 3) * 195, 400 + Math.floor(i / 3) * 74, 180); c.font = `32px ${D}`; c.fillText(String(r.counts[i]), 590 + (i % 3) * 195, 434 + Math.floor(i / 3) * 74); c.font = U; }); c.fillText(`最大コンボ ${r.maxCombo}　ズレ ${signed(r.mean, 1)}ms ±${r.sd.toFixed(1)}`, 590, 570, 580); c.font = `22px ${D}`; c.fillText('OTOGRAPH', 1030, 602);
  cv.toBlob((b) => b ? saveBlob(b, `result_${song.title}.png`) : toast('画像を作れませんでした', 'err'), 'image/png');
}
