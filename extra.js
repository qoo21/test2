// 譜面エディタの追加パネル。レイヤー、途中の仕様切り替え、逆走。
import { clamp, fix } from '../core/util.js';
import { TPB } from '../core/timing.js';
import { END_NONE, END_SELF, REV_EV, SPEC_EV, SPEC_FX, layerColor } from '../spec/model.js';
import { get, go, specById } from '../ui/store.js';
import { Btn, Color, Icon, Num, Row, Select, Slider, Text, Toggle, click, html, useRef, useState } from '../ui/kit.js';
import { TickField, useCore } from './panels.js';

const pct = (v) => Math.round(v * 100) + '%';
/** レイヤー。上に並ぶものほど手前。 */
export function LayerPanel({ core, soflan }) {
  useCore(core); const L = core.chart.layers, [dr, setDr] = useState(null), box = useRef(null), cnt = L.map(() => 0), ev = L.map(() => 0); for (const n of core.chart.notes) cnt[Math.min(n.y || 0, L.length - 1)]++; for (const e of core.chart.events) if (e.y >= 0 && e.k[0] !== '#') ev[Math.min(e.y, L.length - 1)]++;
  const at = (y) => { const R = [...box.current.querySelectorAll('.lyr')]; let to = 0; R.forEach((r) => { const b = r.getBoundingClientRect(); if (y > b.top + b.height / 2) to++; }); return clamp(to, 0, L.length); };
  const down = (i) => (e) => { e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); setDr({ i, to: L.length - 1 - i }); }, move = (e) => { if (dr) setDr({ ...dr, to: at(e.clientY) }); }, up = () => { if (!dr) return; const from = L.length - 1 - dr.i, to = dr.to > from ? dr.to - 1 : dr.to; setDr(null); if (to !== from) core.moveLayer(dr.i, L.length - 1 - to); };
  return html`<div class="lyrs" ref=${box}><p>上にあるほど手前に描きます。ソフランは、レイヤーごとに別々に効きます。新しいノーツは、選んでいるレイヤーに入ります。</p>${L.map((_, q) => L.length - 1 - q).map((i, q) => { const l = L[i], on = core.layer === i; return html`<div key=${i} class=${`lyr ${on ? 'on' : ''} ${dr?.i === i ? 'drag' : ''} ${dr && dr.to === q ? 'ins' : ''} ${dr && dr.to === L.length && q === L.length - 1 ? 'end' : ''}`}>
    <div class="lh"><button type="button" class="grip" aria-label=${l.name + ' を並べ替える'} disabled=${L.length < 2} onPointerDown=${down(i)} onPointerMove=${move} onPointerUp=${up} onPointerCancel=${() => setDr(null)}><i></i></button><button type="button" class="ln" aria-pressed=${on ? 'true' : 'false'} onClick=${click(() => { core.layer = i; core.bump(); })}><i style=${`--sw:${layerColor(l, i)}`}></i><b>${l.name}</b><small>${cnt[i]}ノーツ${ev[i] ? `・演出${ev[i]}` : ''}</small></button><${Btn} cls="sm" icon=${l.hide ? 'eyeOff' : 'eye'} pressed=${!l.hide} title=${l.hide ? '見せる' : '隠す(編集画面だけ)'} onClick=${() => core.setLayer(i, { hide: !l.hide })} /><${Btn} cls="sm" icon=${l.lock ? 'lock' : 'unlock'} pressed=${!!l.lock} title=${l.lock ? '鍵を外す' : '動かないように鍵をかける'} onClick=${() => core.setLayer(i, { lock: !l.lock })} /></div>
    ${on ? html`<div class="lb"><${Row} label="名前"><${Text} label="レイヤーの名前" value=${l.name} max=${30} onChange=${(v) => core.setLayer(i, { name: v }, 'ln' + i)} /><//>
      <${Row} label="帯を手前に出す" hint="このレイヤーのスライドの帯を、奥のレイヤーのノーツより上に重ねます" cls="tight"><${Toggle} label="帯を手前に出す" value=${!!l.over} onChange=${(v) => core.setLayer(i, { over: v })} /><//>
      <${Row} label="濃さ"><${Slider} label="レイヤーの濃さ" value=${l.alpha ?? 1} min=${0} max=${1} step=${0.05} fmt=${pct} reset=${1} onChange=${(v) => core.setLayer(i, { alpha: v }, 'la' + i)} /><//>
      <${Row} label="流れる速さ" hint="このレイヤー全体の倍率。途中で変えるときは、下の「ソフランを置く」"><${Slider} label="レイヤーの速さ" value=${l.speed ?? 1} min=${-3} max=${5} step=${0.05} fmt=${(v) => v.toFixed(2) + '倍'} reset=${1} onChange=${(v) => core.setLayer(i, { speed: v }, 'ls' + i)} /><//>
      <${Row} label="目印の色"><${Color} label="目印の色" value=${layerColor(l, i)} onChange=${(v) => core.setLayer(i, { color: v }, 'lc' + i)} /><//>
      <div class="sw3">${soflan ? html`<${Btn} cls="sm" icon="bolt" onClick=${soflan}>ソフランを置く<//>` : null}${core.sel.size ? html`<${Btn} cls="sm" icon="layers" onClick=${() => core.toLayer(i)}>選んだ${core.sel.size}個をここへ<//>` : null}<${Btn} cls="sm" icon="arrowU" title="手前へ" disabled=${i === L.length - 1} onClick=${() => core.moveLayer(i, i + 1)} /><${Btn} cls="sm" icon="arrowD" title="奥へ" disabled=${i === 0} onClick=${() => core.moveLayer(i, i - 1)} /><${Btn} cls="sm" disabled=${i === 0} onClick=${() => core.mergeLayer(i)}>1つ奥とまとめる<//><${Btn} cls="sm" icon="trash" disabled=${L.length < 2} onClick=${() => core.removeLayer(i)}>消す<//></div></div>` : null}</div>`; })}<${Btn} icon="plus" disabled=${L.length >= 32} onClick=${() => core.addLayer()}>レイヤーを足す<//></div>`;
}

/** 始点・終点に置くノーツの選択肢。 */
export function endOptions(core, n, end) {
  const d = core.defOf(n), as = end ? d.tailAs : d.headAs, N = core.specAt(n.t).notes; return [['', as ? '仕様の設定どおり' : `そのまま(${d.name})`], ...(as ? [[END_SELF, `${d.name}そのもの`]] : []), [END_NONE, 'なし'], ...N.filter((q) => !q.long && q.trig !== 'avoid').map((q) => [q.id, q.name])];
}

const ms = (v) => `${+v.toFixed(3)}秒`;
export function SpecEvent({ core, e }) {
  const s = specById(e.v.spec), S = get().specs, before = core.specAt(e.t - 1); return html`<${Row} label="変わる先の仕様" hint=${s ? `${s.stage.lanes}レーン・ノーツ${s.notes.length}種類` : ''}><${Select} label="変わる先の仕様" value=${s?.id} options=${S.map((q) => [q.id, q.name])} onChange=${(v) => core.patchEvent(e.i, { v: { spec: v } })} /><//>
    <${Row} label="変わる位置"><${TickField} core=${core} t=${e.t} label="変わる位置" onChange=${(t) => core.patchEvent(e.i, { t: Math.max(1, t) }, 'evt')} /><//>
    <${Row} label="入れ替わる長さ" hint="変わる位置の、この長さだけ手前から新しい舞台が見え始めます"><${Num} label="入れ替わる長さ" value=${fix(e.l / TPB, 4)} min=${0} max=${64} step=${0.5} unit="拍" onChange=${(v) => core.patchEvent(e.i, { l: Math.round(v * TPB) }, 'len')} /><//>
    <${Row} label="見せ方"><${Select} label="見せ方" value=${e.v.fx || 'morph'} options=${SPEC_FX} onChange=${(v) => core.patchEvent(e.i, { v: { fx: v } })} /><//>
    <${Row} label="変わる瞬間の光"><${Slider} label="変わる瞬間の光" value=${e.v.flash ?? 0.25} min=${0} max=${1} step=${0.05} fmt=${pct} reset=${0.25} onChange=${(v) => core.patchEvent(e.i, { v: { flash: v } }, 'fl')} /><//>
    <p>ここから後は「${s?.name}」のレーンとノーツになります。${before && s && before !== s ? `先に置いてあったノーツは、${before.stage.lanes}レーンから${s.stage.lanes}レーンに合わせて自動で直しました。` : ''}</p><${Btn} cls="sm" icon="layers" onClick=${() => { core.save(); go('spec', { id: s.id }); }}>この仕様を開く<//>`;
}
export function RevEvent({ core, e }) {
  const { a, b } = e.v, T = core.timing, end = core.revEnd(e), len = (b - a) / TPB, took = (end - e.t) / TPB, gap = (a - end) / TPB, ahead = e.t < a, set = (v) => core.setRev(e.i, v, 'rv'), L = core.chart.layers;
  return html`<p>${ahead ? '区間の最後のノーツから順に、判定線から奥へ逆向きに流れます。終わると、同じ区間がふつうに流れてきます。' : '過ぎた区間を、巻き戻すように逆向きに流します。'}</p>
    <dl class="kv"><div><dt>区間の長さ</dt><dd>${+len.toFixed(3)}拍</dd></div><div><dt>逆走する時間</dt><dd>${+took.toFixed(3)}拍</dd></div><div><dt>秒数</dt><dd>${ms(T.sec(end) - T.sec(e.t))}</dd></div></dl>
    <${Row} label="区間の頭"><${TickField} core=${core} t=${a} label="区間の頭" onChange=${(t) => set({ a: t })} /><//><${Row} label="区間の終わり"><${TickField} core=${core} t=${b} label="区間の終わり" onChange=${(t) => set({ b: t })} /><//>
    <${Row} label="逆走を見せる場所" hint="ここで、区間の終わりが判定線に重なります"><${TickField} core=${core} t=${e.t} label="逆走を見せる場所" onChange=${(t) => core.patchEvent(e.i, { t: Math.max(0, t), v: { fit: 0 } }, 'evt')} /><//>
    <${Row} label="いつも区間の直前に合わせる" hint="逆走が終わった瞬間に、同じノーツがそのまま折り返して流れます。ソフランも計算に入れます" cls="tight"><${Toggle} label="区間の直前に合わせる" value=${!!e.v.fit} onChange=${(v) => { core.patchEvent(e.i, { v: { fit: v ? 1 : 0 } }); if (v) core.fitRev(e.i, 'rv'); }} /><//>
    ${ahead && gap < -0.004 ? html`<p class="note">逆走が終わる前に区間の頭が来るので、そこで打ち切られます。</p>` : ahead && gap > 0.02 ? html`<p class="note">逆走が終わってから区間の頭まで、${+gap.toFixed(2)}拍 空いています。<br /><${Btn} cls="sm" onClick=${() => core.fitRev(e.i, 'rv')}>すき間なく合わせる<//></p>` : null}
    <${Row} label="濃さ"><${Slider} label="逆走の濃さ" value=${e.v.alpha ?? 1} min=${0.1} max=${1} step=${0.05} fmt=${pct} reset=${1} onChange=${(v) => core.patchEvent(e.i, { v: { alpha: v } }, 'al')} /><//>
    ${ahead ? html`<${Row} label="逆走が終わるまで、もとのノーツを隠す" cls="tight"><${Toggle} label="もとのノーツを隠す" value=${e.v.hide !== 0} onChange=${(v) => core.patchEvent(e.i, { v: { hide: v ? 1 : 0 } })} /><//>` : null}
    ${L.length > 1 ? html`<${Row} label="逆走させるレイヤー"><${Select} label="逆走させるレイヤー" value=${e.y} options=${[[-1, '全部'], ...L.map((l, i) => [i, l.name])]} onChange=${(v) => core.patchEvent(e.i, { y: v })} /><//>` : null}
    <p>この場所にソフランを置くと、逆走する速さも一緒に変わります。</p>`;
}
/** 途中で仕様が変わる譜面で、触っている区間を示す札。 */
export function SegTabs({ core, ed }) { useCore(core); const S = core.segs; if (S.length < 2) return null; return html`<div class="segs" role="tablist" aria-label="仕様の区間">${S.map((s) => html`<button type="button" role="tab" key=${s.k} aria-selected=${core.seg === s.k ? 'true' : 'false'} class=${core.seg === s.k ? 'on' : ''} onClick=${click(() => { core.focus(s.k); core.sel.clear(); ed.seek(s.k ? s.t : 0, true); })}><small>${core.timing.pos(s.t).m + 1}小節〜</small>${s.spec.name}</button>`)}</div>`; }
export { Icon, REV_EV, SPEC_EV };
