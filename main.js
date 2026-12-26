// 起動。
import { html, render, useLayoutEffect } from './vendor/preact.js';
import { audio } from './audio/engine.js';
import { boot, get, home, songById, useApp } from './ui/store.js';
import { Dialog, useWin } from './ui/kit.js';
import { G, initGfx } from './ui/gfx.js';
import { setNumFont } from './gfx/renderer.js';
import { SKINS, applySkin, skin, skinId } from './ui/skins.js';
import { Wipe } from './ui/arcade.js';
import { Sea } from './ui/sea.js';
import { paintOf, paintUrl } from './ui/paint.js';
import { Home } from './ui/home.js';
import { SelectScreen } from './ui/select.js';
import { PlayScreen } from './ui/play.js';
import { ResultScreen } from './ui/result.js';
import { CalibScreen, SettingsScreen } from './ui/settings.js';
import { HelpScreen } from './ui/help.js';
import { PolicyScreen } from './ui/policy.js';
import { LibraryScreen, importFiles, importFromHash } from './ui/library.js';
import { ScanScreen } from './ui/scan.js';
import { EditorScreen } from './editor/editor.js';
import { SpecListScreen, SpecScreen } from './spec/editor.js';

const SCR = { home: Home, select: SelectScreen, play: PlayScreen, result: ResultScreen, settings: SettingsScreen, calib: CalibScreen, help: HelpScreen, policy: PolicyScreen, library: LibraryScreen, scan: ScanScreen, editor: EditorScreen, specs: SpecListScreen, spec: SpecScreen };

function App() {
  const { route, toasts, dialog, ready } = useApp(), { w, h } = useWin(), lay = w < 900 && (h > w * 1.05 || h >= 560) ? 'port' : h < 560 ? 'land' : 'wide';
  const id = useApp(() => skinId()), sel = useApp((s) => s.sel?.song), last = useApp((s) => s.settings.last?.song), paint = useApp((s) => s.settings.paint), homeUI = useApp((s) => s.settings.homeUI), bgu = useApp(() => paintUrl(paintOf().bgEdit?.key)); useLayoutEffect(() => { if (!ready) return; applySkin(); setNumFont(`${skin().pre} %px ${skin().num}`); }, [ready, id, sel, last, paint, bgu]);
  if (!ready) return html`<div class="splash">OTOGRAPH</div>`;
  const S = SCR[route.name] || Home, low = (route.name === 'play' || route.name === 'editor') && (route.test?.song || songById(route.song))?.audio.type === 'youtube'; // YouTube のプレイヤーに、お知らせを重ねない
  const sea = id === 'abyss' && (route.name === 'select' || route.name === 'result' || (route.name === 'home' && homeUI === 'skin'));
  return html`${sea ? html`<${Sea} key="sea" at=${route.name} />` : null}<div id="ui" key="ui" class=${lay}><${S} key=${route.k || route.name} route=${route} lay=${lay} /></div>${SKINS[id].rich && !low && ['home', 'select', 'play', 'result'].includes(route.name) ? html`<${Wipe} key=${'w' + (route.k || route.name)} kind=${id} />` : null}<div class=${'toasts' + (low ? ' low' : '')} role="status" aria-live="polite">${toasts.map((t) => html`<div key=${t.id} class=${'toast ' + t.kind}>${t.text}</div>`)}</div>${dialog ? html`<${Dialog} key=${dialog.id} d=${dialog} />` : null}`;
}

async function main() {
  const root = document.getElementById('app'); render(html`<${App} />`, root);
  // 最初の操作で音を使えるようにする。電話などで止められたあとも、次に触れたときに戻す
  const un = () => { if (!audio.ready) audio.unlock(); }; for (const k of ['pointerdown', 'keydown', 'touchend']) addEventListener(k, un, { capture: true, passive: true });
  document.addEventListener('gesturestart', (e) => e.preventDefault(), { passive: false }); document.addEventListener('contextmenu', (e) => { if (!/INPUT|TEXTAREA/.test(e.target.tagName)) e.preventDefault(); });
  document.addEventListener('dblclick', (e) => e.preventDefault(), { passive: false });
  addEventListener('dragover', (e) => e.preventDefault()); addEventListener('drop', (e) => { e.preventDefault(); if (e.dataTransfer?.files?.length && get().route.name !== 'play') importFiles([...e.dataTransfer.files]); });
  await boot(); initGfx(document.getElementById('gl')); G.onCrash = () => home();
  if (G.err) { document.getElementById('app').innerHTML = ''; const d = document.createElement('div'); d.className = 'splash'; d.textContent = 'このブラウザは WebGL2 に対応していないため、動かせません。Chrome・Safari・Edge・Firefox の新しい版で開いてください。'; document.body.append(d); return; }
  importFromHash(); addEventListener('hashchange', importFromHash);
  if (!window.claude && 'serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('./sw.js').catch(() => {});
  window.__og = { G, get }; // 動作確認用
}
main();
