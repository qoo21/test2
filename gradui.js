// 帯の色の設定。始まりから終わりへ向けて、色と濃さを変える。選んだノーツにも、これから置くノーツにも使う。
import { cssGrad, gradient, normG, stopsOf } from '../core/grad.js';
import { hexRgb } from '../core/util.js';
import { toast } from '../ui/store.js';
import { Btn, Color, Row, Slider, click, html, useLayoutEffect, useState } from '../ui/kit.js';

const same = (c) => { const [r, g, b] = hexRgb(c); return r > 0.6 && g < 0.6 ? '#19c3ff' : '#ff3d9a'; }; // 「2色」を選んだときの、最初の相手の色
/** 見本に使う、置く前のノーツ。 */
const ghost = (core, d) => { const b = core.brush.get(core.spec.id + d.id) || []; return { t: 0, x: 0, w: 1, k: d.id, ...(b[0] ? { g: b[0] } : {}), p: [{ t: 1000, x: 0, w: 1, ...(b[1] ? { g: b[1] } : {}) }] }; };
const baseOf = (core, d, n) => d.look.body.color || (d.look.laneColor && n ? core.baseColor(n) : d.look.color);
/** 次に置く帯の色の、小さな見本(ボタンの中に出す)。 */
export const brushGrad = (core, dir = '0deg') => { const d = core.def(core.type), n = ghost(core, d); return cssGrad(n, d.look.body, baseOf(core, d), 0.95, dir); };
export const canGrad = (d) => !!d?.long && d.hold !== 'mash';

/** next=true: これから置くノーツの色。それ以外は、選んでいるノーツの色。 */
export function GradBox({ core, next }) {
  const [, f] = useState(0), [at, setAt] = useState(-1); useLayoutEffect(() => core.on(() => f((x) => x + 1)), [core]);
  const s = next ? [] : core.selected().filter((n) => core.hasBody(n)), d = next ? core.def(core.type) : s[0] && core.defOf(s[0]); if (next ? !canGrad(d) : !s.length) return null;
  const n = next ? ghost(core, d) : s[0], one = next || s.length === 1, body = d.look.body, base = next ? baseOf(core, d) : core.baseColor(n, d), E = n.p[n.p.length - 1], key = core.spec.id + d.id;
  const pts = [[0, '始点', n], ...(one ? n.p.slice(0, -1).map((q, i) => [i + 1, `中継${i + 1}`, q]) : []), [-1, '終点', E]], cur = pts.find((p) => p[0] === at) || pts[pts.length - 1], k = cur[0], g = cur[2].g, val = gradient(stopsOf(n, body), hexRgb(base)), v = val(cur[2].t, [0, 0, 0, 0]), fix = (o) => '#' + [0, 1, 2].map((i) => Math.round(o[i] * 255).toString(16).padStart(2, '0')).join('');
  const put = (patch, id) => { if (!next) return core.setGrad(k, patch, id); const b = [...(core.brush.get(key) || [null, null])], i = k === 0 ? 0 : 1; b[i] = normG({ ...b[i], ...patch }); core.brush.set(key, b); core.bump(); };
  const ends = (a, b) => { if (next) { core.brush.set(key, [normG(a), normG(b)]); core.bump(); } else core.setEndsColor(a, b); }, c0 = n.g?.c ? { c: n.g.c } : null, cE = E.g?.c ? { c: E.g.c } : null, plain = !n.g && n.p.every((q) => !q.g);
  const P = [['type', '種類どおり', () => ends(null, null), plain], ['out', '消えていく', () => { ends(c0, { ...cE, a: 0 }); setAt(-1); }, E.g?.a === 0 && !(n.g?.a === 0)], ['in', '現れる', () => { ends({ ...c0, a: 0 }, { ...cE, a: body.alpha || 0.42 }); setAt(0); }, n.g?.a === 0], ['two', '色を変える', () => { ends(n.g || null, { ...E.g, c: E.g?.c || same(n.g?.c || base) }); setAt(-1); }, !!E.g?.c]];
  return html`<div class="gbox"><h4>帯の色${next ? html`<small>次に置くノーツ</small>` : null}</h4><div class="gbar" style=${`--g:${cssGrad(n, body, base)}`} role="img" aria-label="始点から終点までの色"><span>始点</span><span>終点</span></div>
    <div class="gpre" role="group" aria-label="色の変え方">${P.map(([id, t, go, on]) => html`<button type="button" key=${id} class=${on ? 'on' : ''} aria-pressed=${on ? 'true' : 'false'} onClick=${click(go)}>${t}</button>`)}</div>
    <div class="gpts" role="radiogroup" aria-label="色を決める点">${pts.map(([i, t, q]) => { const c = val(q.t, [0, 0, 0, 0]); return html`<button type="button" role="radio" key=${i} aria-checked=${i === k ? 'true' : 'false'} class=${`${i === k ? 'on' : ''} ${q.g ? 'own' : ''}`} onClick=${click(() => setAt(i))}><i style=${`--sw:${fix(c)};opacity:${(0.2 + 0.8 * Math.min(1, c[3] * 1.8)).toFixed(2)}`}></i>${t}</button>`; })}</div>
    <${Row} label=${cur[1] + 'の色'}><${Color} label=${cur[1] + 'の色'} value=${g?.c || ''} none=${k === 0 ? '種類の色にする' : k < 0 ? '始点と同じ色にする' : '前後のあいだの色にする'} onChange=${(c) => put({ c: c || undefined }, 'gc' + k)} /><//>
    <${Row} label=${cur[1] + 'の濃さ'}><${Slider} label=${cur[1] + 'の濃さ'} value=${Math.round(v[3] * 100) / 100} min=${0} max=${1} step=${0.01} fmt=${(x) => Math.round(x * 100) + '%'} reset=${body.alpha} onChange=${(a) => put({ a }, 'ga' + k)} /><//>
    <div class="sw3"><${Btn} cls="sm" icon="flip" onClick=${() => (next ? (core.brush.set(key, [n.g || null, E.g || null].reverse()), core.bump()) : core.swapGrad())}>始点と終点を入れかえる<//>${next || plain ? null : html`<${Btn} cls="sm" onClick=${() => { core.brush.set(key, [n.g || null, E.g || null]); core.bump(); toast(`次に置く「${d.name}」も、この色になります`, 'ok'); }}>次に置くノーツにも使う<//>`}</div></div>`;
}
