// 画面のデザイン。9つから選べる。標準は ABYSS(js/ui/abyss.js)。次の4つも、ホームから結果までを作り込んだ一式(js/ui/arcade.js)。色と形は css/skins.css、配置は各画面が data-skin を見て変える。
import { hexRgb } from '../core/util.js';
import { PAPER } from '../editor/timeline.js';
import { jacketColors } from '../gfx/jacket.js';
import { get, songById } from './store.js';
import { editLook } from './paint.js';

const F = { jp: '"Hiragino Sans","Hiragino Kaku Gothic ProN","Yu Gothic UI","Noto Sans JP",sans-serif' };
export const SKINS = {
  abyss: { rich: 1, name: 'ABYSS', text: 'くらげの泳ぐ深い海で、泡と真珠を選ぶ。選ぶたびに、少しずつ深く潜っていく', theme: '#062a55', bg: 'abyss', bright: 1, cols: ['#2f9bff', '#ff7fc4', '#8ff0ff'], pre: '700', num: `"Comfortaa","M PLUS 2",${F.jp}`, ui: `"M PLUS 2",${F.jp}`, vp: [0.5, 0.4], ital: 0, paper: { lane: '#07264a', out: '#031430', line: '#3f7fae', text: '#ffffff', sub: '#a9d3e6', play: '#ff7fc4', sel: '#ffffff', acc: '#8ff0ff', wave: '#2f86c4' } },
  volt: { rich: 1, name: 'VOLT', text: '傾いた太い帯と、ピンクと水色にずれるふち。ゲームセンターの筐体のような画面', theme: '#07060f', bg: 'slant', bright: 1, cols: ['#ff2d78', '#16dcff', '#fff200'], pre: 'italic 900', num: `"M PLUS 2",${F.jp}`, ui: `"M PLUS 2",${F.jp}`, vp: [0.5, 0.4], ital: 1, paper: { lane: '#110e26', out: '#07060f', line: '#5a4f9c', text: '#ffffff', sub: '#b3a9dc', play: '#ff2d78', sel: '#ffffff', acc: '#fff200', wave: '#2a86b8' } },
  pop: { rich: 1, name: 'POP', text: '白く太いふちのシールと、はずむ動き。にぎやかで明るい画面', theme: '#1d0c4a', bg: 'burst', bright: 1, cols: ['#7a2cf0', '#ff4fa3', '#ffe23d'], pre: '900', num: `"M PLUS 2",${F.jp}`, ui: `"M PLUS 2",${F.jp}`, vp: [0.5, 0.5], ital: 0, paper: { lane: '#241155', out: '#170a3c', line: '#7c5ad0', text: '#ffffff', sub: '#cdb9ff', play: '#ff4fa3', sel: '#ffffff', acc: '#ffe23d', wave: '#2f9fd8' } },
  prism: { rich: 1, name: 'PRISM', text: 'ひし形に並ぶ曲と、虹色にふちどられたガラス。静かで透きとおった画面', theme: '#070a22', bg: 'facet', bright: 1, cols: ['#5d7bff', '#a066ff', '#8ff5ff'], pre: '500', num: `"M PLUS 2",${F.jp}`, ui: `"M PLUS 2",${F.jp}`, vp: [0.5, 0.4], ital: 0, paper: { lane: '#0d1233', out: '#070a22', line: '#4c5aa6', text: '#ffffff', sub: '#aab6e8', play: '#ff9ae0', sel: '#ffffff', acc: '#8ff5ff', wave: '#5d6fd0' } },
  stage: { rich: 1, name: 'STAGE', text: 'LEDの壁にジャケットが並び、照明とペンライトがゆれる。ライブ会場のような画面', theme: '#060608', bg: 'stage', bright: 1, cols: ['#ffab2e', '#ff3d5a', '#3a7bff'], pre: '800', num: `"M PLUS 2",${F.jp}`, ui: `"M PLUS 2",${F.jp}`, vp: [0.5, 0.42], ital: 0, paper: { lane: '#101116', out: '#060608', line: '#5d606e', text: '#ffffff', sub: '#b4b6c2', play: '#ff3d5a', sel: '#ffffff', acc: '#ffab2e', wave: '#a06a1c' } },
  highway: { name: 'HIGHWAY', text: '選ぶものがノーツになって、レーンの奥から流れてくる', theme: '#060a1c', bg: 'gate', bright: 1, cols: ['#2f9bff', '#ff4f93', '#ffd21f'], pre: 'italic 800', num: `"Kanit","M PLUS 2",${F.jp}`, ui: `"M PLUS 2",${F.jp}`, vp: [0.5, 0.13], ital: 1, paper: { lane: '#0b1232', out: '#060a1c', line: '#4d62b8', text: '#ffffff', sub: '#a4afdb', play: '#ff4f93', sel: '#ffffff', acc: '#ffd21f', wave: '#2f6fd0' } },
  jacket: { name: 'JACKET', text: '曲の絵を主役にして、色も曲ごとに変わる', theme: '#0a0b0e', bg: 'jacket', bright: 0.62, cols: ['#7fc8ff', '#ff8fb3', '#ffe08a'], pre: 'italic 700', num: `"Exo2","M PLUS 2",${F.jp}`, ui: `"M PLUS 2",${F.jp}`, vp: [0.5, 0.4], ital: 1, paper: { lane: '#14161b', out: '#0a0b0e', line: '#6d7484', text: '#ffffff', sub: '#a9afbb', play: '#ff6b6b', sel: '#ffffff', acc: '#7fc8ff', wave: '#5d6b86' } },
  booth: { name: 'DJ BOOTH', text: '円盤とパッドと液晶の、機材を操作する', theme: '#1a1b1d', bg: 'plain', bright: 0.6, cols: ['#ff8a1f', '#2fe86b', '#39b8ff'], pre: '700', num: `"Chakra","WD",${F.jp}`, ui: `"M PLUS 2",${F.jp}`, vp: [0.5, 0.3], ital: 0, paper: { lane: '#0b1216', out: '#141517', line: '#4b5a60', text: '#f1efe9', sub: '#a5a39b', play: '#ff8a1f', sel: '#ffffff', acc: '#2fe86b', wave: '#2c7fb0' } },
  atlas: { name: 'ATLAS', text: '星をたどって曲を選ぶ、静かで物語のある画面', theme: '#041a22', bg: 'atlas', bright: 0.85, cols: ['#1c8c93', '#ff7a59', '#e3bd72'], pre: '400', num: `"SM","Hiragino Mincho ProN","Yu Mincho",serif`, ui: `"M PLUS 2",${F.jp}`, vp: [0.5, 0.45], ital: 0, paper: { lane: '#07232c', out: '#041a22', line: '#4f7f86', text: '#f5ecd7', sub: '#9dbcbb', play: '#ff7a59', sel: '#ffffff', acc: '#e3bd72', wave: '#2a7f88' } },
};
export const skinId = () => (SKINS[get().settings.skin] ? get().settings.skin : 'highway');
export const skin = () => SKINS[skinId()];
/** 画面全体に今のデザインを効かせる。「ジャケット」は、選んでいる曲の色を使う。 */
export function applySkin() {
  const id = skinId(), s = SKINS[id], e = document.documentElement, st = e.style; if (e.dataset.skin !== id) e.dataset.skin = id; e.toggleAttribute('data-rich', !!s.rich); document.querySelector('meta[name=theme-color]')?.setAttribute('content', s.theme);
  const ed = editLook(); Object.assign(PAPER, s.paper, { font: s.ui, img: null }, ed.paper, { img: ed.img }); PAPER.rev = (PAPER.rev || 0) + 1;
  if (id !== 'jacket') { for (const k of ['--acc', '--a2', '--a3']) st.removeProperty(k); return; }
  const song = nowSong(); if (!song) return; const put = (c) => { if (skinId() !== 'jacket') return; st.setProperty('--acc', c[0]); st.setProperty('--a2', c[1]); st.setProperty('--a3', c[2]); s.cols = c; if (!editLook().paper.acc) PAPER.acc = c[0]; }, c = jacketColors(song, put); if (c) put(c);
}
/** いま選んでいる曲。無ければ最後に遊んだ曲、それも無ければ先頭の曲。 */
export function nowSong() { const g = get(); return songById(g.sel?.song) || songById(g.settings.last?.song) || g.songs[0]; }
/** 遊ぶ画面の背景。仕様が背景を決めていない(標準のまま)ときは、画面のデザインとそろえる。 */
export const autoBg = () => (skin().rich ? { scene: skin().bg, cols: skin().cols } : null);
export const lum = (h) => { const [r, g, b] = hexRgb(h); return 0.3 * r + 0.59 * g + 0.11 * b; };
