// 曲の追加、読み込み、共有。
import { fix, mmss, safeName, uid } from '../core/util.js';
import { TPB } from '../core/timing.js';
import { fromCode, hashFile, packBundle, packSpecs, readBundle, toCode } from '../core/share.js';
import { importForeign } from '../core/importers.js';
import { db, keep } from '../core/storage.js';
import { DIFFS, normChart, normSong, normSpec, packSong, remapSpec, youtubeId } from '../spec/model.js';
import { audio } from '../audio/engine.js';
import { analyze } from '../audio/jobs.js';
import { readTags } from '../audio/dsp.js';
import { headFinder } from '../audio/gapless.js';
import { soundOf } from '../audio/mp4.js';
import { jacketUrl } from '../gfx/jacket.js';
import { ENV, ask, back, get, go, replace, saveSong, saveSpec, set, setting, specById, toast, useApp } from './store.js';
import { Btn, Icon, Num, Row, Seg, Select, Text, click, html, pickFile, useEffect, useState } from './kit.js';
import { G } from './gfx.js';
import { forgetBuffer, stopPreview } from './music.js';

export async function saveBlob(blob, name) {
  name = safeName(name.replace(/\.(\w+)$/, '')) + '.' + (/\.(\w+)$/.exec(name)?.[1] || 'json');
  if (window.claude?.use) { try { const d = await window.claude.use('downloads'); if (d) { await d.save({ filename: name, data: blob }); toast('保存しました', 'ok'); return true; } } catch { toast('保存しませんでした'); return false; } toast('この画面ではファイルを保存できません。共有コードを使ってください。', 'err', 5000); return false; }
  const u = URL.createObjectURL(blob), a = document.createElement('a'); a.href = u; a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 20000); toast(`${name} を保存しました`, 'ok'); return true;
}
export async function copyText(t) { try { await navigator.clipboard.writeText(t); toast('コピーしました', 'ok'); return true; } catch { const a = document.createElement('textarea'); a.value = t; a.style.cssText = 'position:fixed;opacity:0;user-select:text'; document.body.append(a); a.select(); let ok = false; try { ok = document.execCommand('copy'); } catch { /* 下で知らせる */ } a.remove(); toast(ok ? 'コピーしました' : 'コピーできませんでした', ok ? 'ok' : 'err'); return ok; } }

/** 画像を小さくして data URL にする。 */
export async function shrinkImage(file, max = 512) { const u = URL.createObjectURL(file); try { const im = new Image(); await new Promise((ok, ng) => { im.onload = ok; im.onerror = () => ng(new Error('画像を読み込めませんでした。')); im.src = u; }); const s = Math.min(im.width, im.height), k = Math.min(1, max / s), cv = document.createElement('canvas'); cv.width = cv.height = Math.round(s * k); cv.getContext('2d').drawImage(im, (im.width - s) / 2, (im.height - s) / 2, s, s, 0, 0, cv.width, cv.height); return cv.toDataURL('image/jpeg', 0.85); } finally { URL.revokeObjectURL(u); } }

// ---- 音源 ----
const SOUND = 'audio/*,video/mp4,video/quicktime,video/webm,.mp3,.m4a,.ogg,.wav,.flac,.opus,.aac,.mp4,.mov,.webm', isSound = (x) => /^(audio|video)\//.test(x.type) || /\.(mp3|m4a|ogg|wav|flac|opus|aac|mp4|m4v|mov|webm)$/i.test(x.name);
/** 選んだファイルを、曲の音として端末に保存する。動画は音声だけを取り出す(音も時刻も変えない)。 */
async function takeAudio(x0) {
  let x = x0; try { x = (await soundOf(x0)) || x0; } catch { /* そのまま読む */ } if (x.size > 4e8) throw new Error('ファイルが大きすぎます。音声だけのファイルを選んでください。');
  const ab = await x.arrayBuffer(), id = await hashFile(ab); let buf; try { buf = await audio.decode(ab.slice(0)); } catch { throw new Error('このファイルの音は、このブラウザでは再生できません。MP3・M4A・WAV・OGG を試してください。'); }
  forgetBuffer(id); await db.put('audio', id, { blob: new Blob([ab], { type: x.type || 'audio/mp4' }), name: x0.name }).catch(() => toast('端末の空き容量が足りず、音声を保存できませんでした。', 'err', 5000)); keep(); return { id, name: x0.name, ab, buf };
}
/** 譜面だけを受け取った曲に、手元の音声を結びつける。 */
export async function attachAudio(song) {
  const f = (await pickFile(SOUND))[0]; if (!f) return null; toast('音声を読み込んでいます…');
  try {
    const a = await takeAudio(f), d = song.audio.dur, len = a.buf.duration;
    if (a.id !== song.audio.fileId && d && Math.abs(len - d) > 1 && !(await ask({ title: '長さの違う音声です', text: `譜面は ${mmss(d)} の音声に合わせて作られています。\n選んだ音声は ${mmss(len)} なので、ノーツと音がずれるかもしれません。`, ok: 'この音声を使う', cancel: 'やめる' }))) return null;
    const s = await saveSong({ ...song, audio: normSong({ audio: { ...song.audio, type: 'file', fileId: a.id, fileName: a.name, dur: len } }).audio }, false); toast('音声を登録しました', 'ok'); return s;
  } catch (e) { toast(e.message, 'err', 6000); return null; }
}
export const hasAudio = async (song) => song.audio.type !== 'file' || (await db.keys('audio')).includes(song.audio.fileId);

/** 曲を追加、または情報を直す。 */
export async function newSongFlow(song0, dropped) {
  const edit = song0?.id ? song0 : null; stopPreview();
  const f = edit ? { type: edit.audio.type, url: edit.audio.videoId ? 'https://youtu.be/' + edit.audio.videoId : '', title: edit.title, artist: edit.artist, tags: edit.tags.join(' '), jacket: edit.jacket, audio: edit.audio, dur: edit.audio.dur || 120, start: edit.audio.start || 0, end: edit.audio.end || 0, preview: edit.audio.preview || 0 } : { type: 'youtube', url: '', title: '', artist: '', tags: '', jacket: { seed: Math.floor(Math.random() * 1e6) }, audio: null, dur: 120, bpm: 120, offset: 0, spec: get().sel ? specById(get().songs.find((s) => s.id === get().sel.song)?.charts.find((c) => c.id === get().sel.chart)?.specId).id : 'std12', diff: 'NORMAL', start: 0, end: 0, preview: 0 };
  let err = '', busy = '', rer = () => {};
  const file = async (one) => {
    const x = one || (await pickFile(SOUND))[0]; if (!x) return; busy = '読み込んでいます…'; err = ''; rer();
    try {
      const { id, name, ab, buf } = await takeAudio(x), tags = readTags(ab.slice(0, Math.min(ab.byteLength, 1.2e7)));
      f.audio = { type: 'file', fileId: id, fileName: name, dur: buf.duration }; if (!f.title) f.title = tags.title || x.name.replace(/\.[^.]+$/, ''); if (!f.artist && tags.artist) f.artist = tags.artist;
      if (tags.image && !f.jacket.img) { try { f.jacket = { img: await shrinkImage(new Blob([tags.image.data], { type: tags.image.mime })) }; } catch { /* 画像なし */ } }
      if (!edit) { busy = 'BPMを調べています…'; rer(); try { const r = await analyze(buf); if (r.bpm) { f.bpm = r.bpm.bpm; f.offset = fix(r.bpm.offset - headFinder(ab)(buf.duration), 3); f.cand = r.bpm.candidates; } } catch { /* 手入力で */ } }
    } catch (e) { err = e.message; } busy = ''; rer();
  };
  if (dropped instanceof Blob) { f.type = 'file'; file(dropped); }
  const Body = ({ done }) => { const [, u] = useState(0); rer = () => u((n) => n + 1); const S = (k) => (v) => { f[k] = v; rer(); }, id = youtubeId(f.url); return html`<div>${edit ? null : html`<p class="fromimg">譜面の画像があれば、読み取って譜面にできます。<${Btn} cls="sm" icon="image" onClick=${() => done('scan')}>画像から作る<//></p>`}
    <${Row} label="音源"><${Seg} label="音源" value=${f.type} onChange=${S('type')} options=${[['youtube', 'YouTube'], ['file', '手持ちの曲'], ['none', '曲なし'], ...(f.type === 'builtin' ? [['builtin', '内蔵曲']] : [])]} /><//>
    ${f.type === 'youtube' ? html`<${Row} label="動画のURL" hint=${f.url && !id ? 'URLを読み取れません。動画ページのURLを貼り付けてください。' : '権利者が公開している公式動画を使ってください'}><${Text} label="動画のURL" value=${f.url} placeholder="https://www.youtube.com/watch?v=..." onChange=${S('url')} /><//>${ENV.artifact || ENV.file ? html`<p class="note">今開いている場所ではYouTubeの埋め込みが許可されていないため、再生できません。httpsで公開した版で開くと遊べます。</p>` : null}` : null}
    ${f.type === 'file' ? html`<${Row} label="音声か動画" hint=${busy || (f.audio?.type === 'file' ? f.audio.fileName : '動画を選ぶと、音声だけを使います。端末の中だけに保存し、外には送りません')}><${Btn} icon="file" disabled=${!!busy} onClick=${() => file()}>ファイルを選ぶ<//><//>` : null}
    ${f.type === 'none' ? html`<${Row} label="長さ"><${Num} label="長さ" value=${f.dur} min=${5} max=${3600} unit="秒" onChange=${S('dur')} /><//>` : null}
    ${err ? html`<p style="color:var(--bad);font-weight:700">${err}</p>` : null}
    <${Row} label="曲名"><${Text} label="曲名" value=${f.title} max=${120} onChange=${S('title')} /><//><${Row} label="アーティスト"><${Text} label="アーティスト" value=${f.artist} max=${120} onChange=${S('artist')} /><//>
    <${Row} label="ジャケット"><img src=${jacketUrl({ jacket: f.jacket })} alt="" style="width:64px;height:64px;border-radius:2px" /><${Btn} onClick=${() => { f.jacket = { seed: Math.floor(Math.random() * 1e6) }; rer(); }}>別の絵柄<//><${Btn} onClick=${async () => { const x = (await pickFile('image/*'))[0]; if (x) { try { f.jacket = { img: await shrinkImage(x) }; } catch (e) { err = e.message; } rer(); } }}>画像を選ぶ<//><//>
    ${edit ? html`<${Row} label="曲を使う範囲" hint="終わりを0にすると最後まで"><${Num} label="開始" value=${f.start} min=${0} unit="秒から" w="128px" onChange=${S('start')} /><${Num} label="終わり" value=${f.end} min=${0} unit="秒まで" w="128px" onChange=${S('end')} /><//><${Row} label="試聴の開始位置"><${Num} label="試聴の開始位置" value=${f.preview} min=${0} unit="秒" onChange=${S('preview')} /><//><${Row} label="タグ" hint="空白で区切る"><${Text} label="タグ" value=${f.tags} onChange=${S('tags')} /><//>` : html`<${Row} label="BPM" hint=${f.cand ? `候補: ${f.cand.join(' / ')}(あとで直せます)` : 'わからなければ、エディタで拍に合わせて叩いて測れます'}><${Num} label="BPM" value=${f.bpm} min=${1} max=${999} step=${1} onChange=${S('bpm')} /><//><${Row} label="音ゲーの仕様"><${Select} label="仕様" value=${f.spec} onChange=${S('spec')} options=${get().specs.map((s) => [s.id, s.name])} /><//><${Row} label="難易度"><${Select} label="難易度" value=${f.diff} onChange=${S('diff')} options=${DIFFS.map((d) => [d.name, d.name])} /><//>`}</div>`; };
  for (;;) {
    const go1 = await ask({ title: edit ? 'TRACK INFO' : 'NEW TRACK', ok: edit ? '保存' : '作って編集する', body: Body, wide: true }); if (go1 === 'scan') { go('scan'); return null; } if (!go1) return null;
    const vid = youtubeId(f.url);
    if (busy) { err = 'ファイルの読み込みが終わるまで待ってください。'; continue; } if (f.type === 'youtube' && !vid) { err = 'YouTubeの動画のURLを入れてください。'; continue; } if (f.type === 'file' && f.audio?.type !== 'file') { err = '音声か動画のファイルを選んでください。'; continue; }
    const base = { start: f.start, end: f.end > f.start ? f.end : null, preview: f.preview, gain: f.audio?.gain ?? 1 }, a = f.type === 'youtube' ? { ...base, type: 'youtube', videoId: vid } : f.type === 'file' ? { ...f.audio, ...base } : f.type === 'builtin' ? { ...edit.audio, ...base } : { ...base, type: 'none', dur: f.dur };
    if (edit) { const s = await saveSong({ ...edit, title: f.title.trim() || '無題の曲', artist: f.artist.trim(), tags: f.tags.split(/[\s　]+/).filter(Boolean), jacket: f.jacket, audio: normSong({ audio: a }).audio }); toast('保存しました', 'ok'); return s; }
    const c = normChart({ name: f.diff, color: DIFFS.find((d) => d.name === f.diff).color, level: '1', specId: f.spec, charter: get().settings.charter, offset: f.offset || 0, timing: { bpms: [{ t: 0, bpm: f.bpm }], sigs: [{ t: 0, n: 4, d: 4 }] } });
    const s = await saveSong(normSong({ title: f.title.trim() || '無題の曲', artist: f.artist.trim(), jacket: f.jacket, audio: a, charts: [c], created: Date.now() })); set({ sel: { song: s.id, chart: s.charts[0].id } }); go('editor', { song: s.id, chart: s.charts[0].id }); return s;
  }
}

// ---- 共有 ----
export async function shareSongs(songs) { return shareObj(packBundle(songs, get().specs), songs.length === 1 ? songs[0].title : 'OTOGRAPH 譜面集', songs.some((s) => s.audio.type === 'file')); }
export const shareSpec = (spec) => shareObj(packSpecs([spec]), spec.name, false);
async function shareObj(o, name, hasFile) {
  const code = await toCode(o), url = !ENV.artifact && !ENV.file && code.length < 60000 ? location.origin + location.pathname + '#s=' + code : null, blob = () => new Blob([JSON.stringify(o)], { type: 'application/json' }), fn = safeName(name) + '.json', f = typeof File !== 'undefined' ? new File([blob()], fn, { type: 'application/json' }) : null, os = !ENV.artifact && f && navigator.canShare?.({ files: [f] });
  return ask({ title: '共有する', ok: '', cancel: '閉じる', body: () => html`<div><p>「${name}」の譜面データです。${hasFile ? '音声は含みません。受け取った人が、同じ曲の音声か動画を選ぶと遊べます。' : ''}</p><div style="display:grid;gap:10px;margin:12px 0"><${Btn} icon="down" onClick=${() => saveBlob(blob(), fn)}>ファイルに保存<//><${Btn} icon="copy" onClick=${() => copyText(code)}>共有コードをコピー（${Math.ceil(code.length / 1024)}KB）<//>${url ? html`<${Btn} icon="share" onClick=${() => copyText(url)}>リンクをコピー<//>` : null}${os ? html`<${Btn} icon="share" onClick=${() => navigator.share({ files: [f], title: name }).catch(() => {})}>ほかのアプリに送る<//>` : null}</div></div>` });
}
export async function importBundle(b, force) {
  const { specs, songs } = get(), body = (o) => { const { updated, fav, builtin, created, ...x } = o.charts ? packSong(o) : o; return JSON.stringify(x); }, dup = (L, A) => A.filter((s) => { const o = L.find((x) => x.id === s.id); return o && !o.builtin && body(o) !== body(s); });
  const ds = dup(songs, b.songs), dp = dup(specs, b.specs), names = [...ds.map((s) => '曲: ' + s.title), ...dp.map((s) => '仕様: ' + s.name)];
  const keep2 = !force && names.length ? !(await ask({ title: '同じものが、違う内容ですでにあります', text: [...names.slice(0, 6), ...(names.length > 6 ? [`ほか${names.length - 6}件`] : []), '上書きすると、手元の内容は消えます。'].join('\n'), ok: '上書きする', cancel: '別に追加する' })) : false;
  for (const s of b.specs) { const old = specs.find((x) => x.id === s.id); if (old?.builtin || (keep2 && dp.includes(s))) { const id = uid('s'); for (const g of b.songs) g.charts = g.charts.map((c) => remapSpec(c, s.id, id)); s.id = id; } await saveSpec(s); }
  let last = null, over = 0; for (const s of b.songs) { const old = songs.find((x) => x.id === s.id); if (old?.builtin || (keep2 && ds.includes(s))) { s.id = uid('m'); s.charts = s.charts.map((c) => ({ ...c, id: uid('c') })); } else if (old) over++; last = await saveSong(s, false); }
  toast(`${b.songs.length ? `${b.songs.length}曲` : ''}${b.songs.length && b.specs.length ? 'と' : ''}${b.specs.length ? `仕様${b.specs.length}つ` : ''}を読み込みました${over ? `（${over}曲は上書き）` : ''}`, 'ok', 4200); if (b.missing?.length) toast('一部の譜面の仕様が見つかりません。標準仕様で表示します。', 'err', 5000);
  if (last) set({ sel: { song: last.id, chart: last.charts[0]?.id } }); return last;
}
/** 読み込んだ曲を、選曲画面ですぐに見せる。編集中の画面は動かさない。 */
const showSong = (s) => { const n = s ? get().route.name : ''; if (n === 'library') replace('select'); else if (n === 'home') go('select'); };
export async function importFiles(files) {
  let last = null;
  for (const x of files) {
    try {
      if (/^image\//.test(x.type)) { if (get().route.name !== 'editor') go('scan', { file: x }); else toast('画像から譜面を作るときは、曲の管理画面から選んでください。', 'info', 5000); return; }
      if (isSound(x)) { await newSongFlow(null, x); continue; }
      if (x.size > 6e7) throw new Error('ファイルが大きすぎます。'); const ab = await x.arrayBuffer(), ext = (/\.(\w+)$/.exec(x.name)?.[1] || '').toLowerCase();
      if (['sus', 'osu', 'bms', 'bme', 'bml', 'mid', 'midi'].includes(ext)) { const r = importForeign(ab, ext, x.name); last = (await importBundle({ songs: [normSong(r.song)], specs: r.spec && !get().specs.some((s) => s.id === r.spec.id) ? [normSpec(r.spec)] : [] })) || last; if (r.note) toast(r.note, 'info', 6000); continue; }
      const t = new TextDecoder().decode(ab); last = (await importBundle(/^\s*OG[01]\./.test(t) ? await fromCode(t) : readBundle(JSON.parse(t)))) || last;
    } catch (e) { toast(`${x.name}: ${e instanceof SyntaxError ? '中身を読み取れませんでした。' : e.message}`, 'err', 6000); }
  }
  showSong(last);
}
/** 開いた URL に共有コードが付いていたら読み込む。 */
export async function importFromHash() {
  const m = /[#&]s=(OG[01]\.[\w-]+)/.exec(location.hash); if (!m) return; history.replaceState(null, '', location.pathname + location.search);
  try { const b = await fromCode(m[1]); if (await ask({ title: '共有された譜面を読み込みますか', text: [...b.songs.map((s) => `曲: ${s.title}（${s.charts.map((c) => c.name).join('・')}）`), ...b.specs.map((s) => `仕様: ${s.name}`)].join('\n'), ok: '読み込む' })) { const s = await importBundle(b); if (s) go('select'); } } catch (e) { toast(e.message, 'err', 6000); }
}

export function LibraryScreen() {
  const { songs, specs } = useApp(), [code, setCode] = useState(''), mine = songs.filter((s) => !s.builtin), ms = specs.filter((s) => !s.builtin); useEffect(() => { G.cover = true; return () => { G.cover = false; }; }, []);
  const [tab, setTab] = useState('in');
  return html`<div class="scr solid"><header class="bar"><${Btn} icon="back" title="戻る" onClick=${() => back()} /><h1>IMPORT & EXPORT</h1></header><div class="pane"><nav class="tabs">${[['in', 'down', 'IMPORT'], ['out', 'up', 'EXPORT'], ['bk', 'folder', 'BACKUP']].map(([k, i, t]) => html`<button type="button" key=${k} class=${tab === k ? 'on' : ''} onClick=${click(() => setTab(k))}><${Icon} n=${i} s="18" />${t}</button>`)}</nav>
  <div class="pbody"><div class="in">${tab === 'in' ? html`<h2>From files</h2><p>OTOGRAPH の譜面・仕様ファイル(.json)のほか、SUS、osu!mania(.osu)、BMS、MIDI の譜面も読み込めます。${ENV.coarse ? '' : 'どの画面でも、ファイルを落とすだけで読み込めます。'}</p><${Btn} icon="folder" onClick=${async () => importFiles(await pickFile('', true))}>ファイルを選ぶ<//><h2>From a chart image</h2><p>列が並んだ譜面画像を読み取って、編集できる譜面にします。</p><${Btn} icon="image" onClick=${() => go('scan')}>画像から譜面を作る<//><h2>From a share code</h2><${Text} area mono label="共有コード" placeholder="OG1. で始まる文字列を貼り付け" max=${9e6} value=${code} onChange=${setCode} /><p><${Btn} icon="check" disabled=${!code.trim()} onClick=${async () => { try { const s = await importBundle(await fromCode(code)); setCode(''); showSong(s); } catch (e) { toast(e.message, 'err', 5000); } }}>読み込む<//></p><h2>New track</h2><${Btn} icon="plus" onClick=${newSongFlow}>曲を追加<//>` : null}
  ${tab === 'out' ? html`<h2>My tracks</h2>${mine.length ? mine.map((s) => html`<${Row} key=${s.id} cls="tight" label=${s.title} hint=${s.charts.map((c) => c.name).join('・') || '譜面なし'}><${Btn} icon="share" onClick=${() => shareSongs([s])}>共有<//><//>`) : html`<p>まだありません。</p>`}<h2>My rules</h2>${ms.length ? ms.map((s) => html`<${Row} key=${s.id} cls="tight" label=${s.name}><${Btn} icon="share" onClick=${() => shareSpec(s)}>共有<//><//>`) : html`<p>まだありません。</p>`}` : null}
  ${tab === 'bk' ? html`<h2>Backup</h2><p>自分の曲の譜面、仕様、設定、自己ベストを1つのファイルにします。音声ファイルは入りません。ブラウザのデータを消すと記録も消えるので、ときどき保存しておくと安心です。</p><p><${Btn} icon="down" disabled=${!mine.length && !ms.length && !Object.keys(get().best).length} onClick=${() => saveBlob(new Blob([JSON.stringify({ ...packBundle(mine, specs), specs: ms.map(({ builtin, ...s }) => s), settings: get().settings, best: get().best })], { type: 'application/json' }), 'otograph_backup.json')}>バックアップを保存<//></p><h2>Restore</h2><p>同じ曲は、バックアップの内容で上書きします。</p><${Btn} icon="folder" onClick=${async () => { const x = (await pickFile('.json,application/json'))[0]; if (!x) return; try { const o = JSON.parse(await x.text()); await importBundle(readBundle(o), true); if (o.settings) { const { consentYT, ...s } = o.settings; setting(s); } if (o.best) { set({ best: { ...get().best, ...o.best } }); for (const [k, v] of Object.entries(o.best)) await db.put('scores', k, { ...v, key: k }); } } catch (e) { toast(e.message, 'err', 5000); } }}>ファイルから戻す<//>` : null}</div></div></div></div>`;
}
export { TPB };
