import { ENV, get, go, home, setting, useApp } from './store.js';
import { Btn, html, useEffect, useWin, click } from './kit.js';
import { audio } from '../audio/engine.js';
import { G, homeShapes } from './gfx.js';
import { stopPreview } from './music.js';

export function Home() {
  const { w, h } = useWin(), S = homeShapes(w, h), last = useApp((s) => s.settings.lastEdit);
  useEffect(() => { G.cover = false; stopPreview(); }, []);
  const box = (i, k = 1) => `left:${S[i][0] - S[i][2] * k}px;top:${S[i][1] - S[i][2] * k}px;width:${S[i][2] * 2 * k}px;height:${S[i][2] * 2 * k}px;--fs:${Math.round(Math.min(54, S[i][2] * 0.25))}px`;
  const open = (name, p) => async () => { audio.unlock(); go(name, p); };
  return html`<main class="scr home">
    <h1 class="logo">OTOGRAPH</h1><p class="lead">遊べる、描ける、仕様から作れる音ゲー</p>
    <button type="button" class="shape o" style=${box(0)} onClick=${click(open('select'))}><span><b>遊ぶ</b></span><small>曲と譜面をえらぶ</small></button>
    <button type="button" class="shape" style=${box(1, 0.9)} onClick=${click(open('select', { mode: 'edit' }))}><span><b>譜面を描く</b></span><small>${last ? '前回の続きもここから' : '自分の曲に譜面をつける'}</small></button>
    <button type="button" class="shape t" style=${box(2, 1.1) + `;padding-bottom:${S[2][2] * 0.46}px`} onClick=${click(open('specs'))}><span><b>仕様を作る</b></span><small>ノーツ・判定・ソフラン</small></button>
    <nav class="hnav" aria-label="その他"><${Btn} icon="folder" onClick=${open('library')}>読み込み<//><${Btn} icon="wave" onClick=${open('calib')}>タイミング調整<//><${Btn} icon="gear" onClick=${open('settings')}>設定<//><${Btn} icon="help" title="使い方" onClick=${open('help')} />${ENV.artifact ? html`<claude-share></claude-share>` : null}</nav>
  </main>`;
}
export { ENV, get, home, setting };
