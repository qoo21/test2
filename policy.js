// 規約とプライバシー。YouTube API サービスの決まり(利用規約の明示・プライバシーポリシーの掲示)に合わせて、いつでも読めるようにする。
import { ENV, back, get } from './store.js';
import { Btn, Icon, click, html, useEffect, useState } from './kit.js';
import { G } from './gfx.js';
import { stopPreview } from './music.js';

/** この内容にした日。同意は、この日より後のものだけを有効とする。 */
export const POLICY_AT = Date.UTC(2026, 11, 24);
const A = ({ h, children }) => html`<a href=${h} target="_blank" rel="noopener">${children}</a>`;
export const TOS = 'https://www.youtube.com/t/terms', GPP = 'https://policies.google.com/privacy';
/** このページを公開した人の連絡先。index.html の meta に書く。 */
const contact = () => document.querySelector('meta[name="otograph:contact"]')?.content.trim() || '';

export const Terms = () => html`<h2>利用規約</h2><ul class="tx"><li>OTOGRAPH は、音楽ゲームを遊び、譜面や仕様を作るための無料のゲームです。会員登録や支払いはありません。</li><li><b>YouTubeの曲を使うと、<${A} h=${TOS}>YouTube 利用規約<//>に同意したことになります。</b></li><li>曲・画像・譜面は、自分が使ってよいものだけを入れてください。YouTubeの曲は、権利者が公開している公式の動画を使ってください。</li><li>YouTubeの動画を流している間は、プレイヤーを隠さず、広告も止めずに使います。動画の保存や、音だけの取り出しはできません。</li><li>このゲームは「そのまま」提供します。データが消えたときや、YouTubeの仕様が変わって曲が流れなくなったときの保証はありません。大事な譜面は、書き出して残してください。</li></ul>`;
export const Privacy = () => { const c = contact(); return html`<h2>プライバシーポリシー</h2><p>このゲームは、曲を流すために YouTube API サービスを使っています。Google による情報の扱いは、<${A} h=${GPP}>Google プライバシーポリシー<//>をご覧ください。</p>
  <h3>このゲームが扱う情報</h3><ul class="tx"><li>名前・メールアドレス・位置などの個人情報は、集めません。YouTubeやGoogleのアカウントにもつなぎません。</li><li>あなたが作った曲の一覧・動画のURL・譜面・仕様・設定・記録と、選んだ音声や画像は、このブラウザの中だけに保存します。</li><li>YouTubeのプレイヤーからは、再生中か・今の位置・動画の長さ・エラーの番号を受け取ります。ゲームを曲に合わせるためだけに使い、保存しません。</li></ul>
  <h3>使い道と、ほかの人への提供</h3><p>情報は、ゲームを動かすためだけに使います。このゲームを作った人にも、公開している人にも、ほかの会社にも送りません。「共有」を押したときだけ、あなたが選んだ相手に、選んだ譜面や仕様が渡ります。</p>
  <h3>YouTubeの動画と広告</h3><p>YouTubeの曲を選ぶと、Google のプレイヤーがページの中に表示されます。動画や広告は Google が配信し、見るために必要な情報(IPアドレスや、このページのアドレスなど)が Google に送られます。</p>
  <h3>端末への保存と Cookie</h3><p>このゲームは Cookie を使いません。データはブラウザの保存領域(IndexedDB)に、オフライン用のファイルはキャッシュに置きます。YouTubeのプレイヤーを表示すると、Google が Cookie や似た仕組みで、端末に情報を保存したり読み取ったりすることがあります。</p>
  <h3>消し方</h3><p>曲・譜面・仕様は、それぞれの画面から消せます。ブラウザの「閲覧データの消去」で、このサイトのデータを消すと、すべて無くなります。YouTube再生の同意はOPTIONS の DATA で取り消せます。Google のアカウントと連携していないので、連携を外す手続きは要りません。</p>
  <h3>子どもの利用</h3><p>子ども向けのサービスとしては作っていません。動画が「子ども向け」に設定されているかを調べる仕組みは入っていませんが、このゲーム自身は、どの動画でも視聴の記録や追跡をしません。</p>
  <h3>問い合わせ先</h3><p>${c || (ENV.artifact || ENV.file || /^(localhost|127\.)/.test(location.hostname) ? 'このページは、持ち主だけが見られる場所で動いています。人に公開するときは、index.html の「otograph:contact」に連絡先を書くと、ここに表示されます。' : 'このページを公開した人が、連絡先をまだ設定していません(index.html の「otograph:contact」)。')}</p><p class="note">2026年12月24日に定めました。変えるときは、このページに載せます。</p>`; };
/** YouTube の決まりと、このゲームでの扱い。 */
const Y = [
  ['公式の埋め込みプレイヤーだけを使う', '音や動画を抜き出したり、保存したりしません。'], ['プレイヤーを200×200ピクセルより小さくしない', 'どの端末でも、縦横とも200ピクセル以上で表示します。'], ['プレイヤーの上に何も重ねない', 'ノーツもメニューも、プレイヤーの外に置きます。別の画面が重なるときは、再生を止めてから隠します。'], ['見えない所で流さない', '別のタブや画面に移ると、曲も止まります。'], ['広告のじゃまをしない', '広告が流れている間は待ち、終わってからノーツが動きます。'], ['使う前に、規約とプライバシーポリシーに同意してもらう', '初めて使うときに確認します。このページは、ホームの右下からいつでも読めます。'],
];
const YouTubeRules = () => html`<h2>YouTubeの曲を使うときの決まり</h2><p>YouTubeの規約(開発者ポリシーなど)のうち、このゲームに関わるものです。2026年12月24日に確かめました。</p>
  <h3>このゲームが守っていること</h3><dl class="tx">${Y.map(([a, b]) => html`<dt>${a}</dt><dd>${b}</dd>`)}</dl>
  <h3>使う人が守ること</h3><ul class="tx"><li>権利者が公開している公式の動画を選ぶ。無断で上げられた動画は使わない。</li><li>自分や友だちと、個人で楽しむ範囲で使う。店やイベント、上映会では流さない。</li><li>YouTubeの曲を目当てにした広告や有料化をしない。視聴の見返りに、ポイントや景品を付けない。</li><li>自分のサイトに置くときは、連絡先を書き、サイトの名前に「YouTube」を入れない。子ども向けのサイトにするときは、Google の手続きに従う。</li></ul>
  <h3>はっきりしないこと</h3><p>「動画に合わせてノーツを流してよい」と書いた決まりも、「いけない」と書いた決まりもありません。このゲームは、書かれている条件を満たすように作っていますが、YouTubeの審査や許可を受けたものではありません。決まりは変わることがあるので、大きく公開する前に、<${A} h="https://developers.google.com/youtube/terms/developer-policies">開発者ポリシー<//>と<${A} h="https://developers.google.com/youtube/terms/required-minimum-functionality">プレイヤーの条件<//>を確かめ、迷ったら Google の審査(API Compliance Audit)に申し込んでください。</p>`;

export function PolicyScreen({ route }) {
  const [t, setT] = useState(route.tab || 'yt'); useEffect(() => { G.cover = true; stopPreview(); const k = (e) => e.key === 'Escape' && !get().dialog && back(); addEventListener('keydown', k); return () => { G.cover = false; removeEventListener('keydown', k); }; }, []);
  return html`<div class="scr solid"><header class="bar"><${Btn} icon="back" title="戻る" onClick=${() => back()} /><h1>Terms & Privacy</h1></header><div class="pane"><nav class="tabs">${[['yt', 'yt', 'YouTubeの曲'], ['terms', 'list', '利用規約'], ['priv', 'lock', 'プライバシー']].map(([k, i, n]) => html`<button type="button" key=${k} class=${t === k ? 'on' : ''} aria-current=${t === k ? 'page' : undefined} onClick=${click(() => setT(k))}><${Icon} n=${i} s="18" />${n}</button>`)}</nav><div class="pbody" key=${t}><div class="in pol">${t === 'yt' ? html`<${YouTubeRules} />` : t === 'terms' ? html`<${Terms} />` : html`<${Privacy} />`}</div></div></div></div>`;
}
