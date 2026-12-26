// アプリ全体の状態。設定・曲・仕様・自己ベスト・画面遷移。
import { useLayoutEffect, useRef, useState } from '../vendor/preact.js';
import { debounce, isIOS, uid } from '../core/util.js';
import { db } from '../core/storage.js';
import { normSong, normSpec, packSong } from '../spec/model.js';
import { presetById, presets } from '../spec/presets.js';
import { audio } from '../audio/engine.js';

const android = /Android/.test(navigator.userAgent), reduce = matchMedia('(prefers-reduced-motion: reduce)').matches, coarse = matchMedia('(pointer: coarse)').matches;
export const DEF_SETTINGS = {
  speed: {}, volMaster: 1, volMusic: 0.8, volSe: 0.7, volYt: 80, seMode: android ? 'chart' : 'tap', seEmpty: false,
  judgeOffset: 0, audioOffset: 0, visualOffset: 0, youtubeOffset: 0,
  noteSize: 1, laneWidth: 1, judgeLine: 0, tilt: 1, lane: 1, bg: 1, mirror: false, random: 'none', sudden: 0, hidden: 0,
  fastSlow: true, showMs: false, combo: true, comboX: 0, comboY: 0, comboS: 1, judgeX: 0, judgeY: 0, judgeS: 1, markS: 1, sim: true, barline: true, score: true,
  quality: 'auto', maxDpr: 2, lowLatency: false, motion: !reduce, haptics: true, flickSens: 1, areaAdd: 0, pauseMode: coarse ? 'double' : 'tap', rewind: 1.5, ytPos: 'left', noFail: false, skin: 'abyss', homeUI: 'skin', seenUI: 1, uiv: 14, player: '', bgScene: 'auto', paint: { play: {}, edit: {}, bgPlay: null, bgEdit: null, sets: [] }, rules: null, lint: true, fullPC: false, last: null, keys: {}, midi: false, consentYT: 0, latencyHint: 'interactive', charter: '',
  editor: { zoom: 1, snap: 4, wave: true, follow: true, se: true, preview: true }, seenHelp: {}, intro: true,
};
let st = { ready: false, route: { name: 'home' }, stack: [], settings: DEF_SETTINGS, songs: [], specs: presets().slice(), best: {}, sel: null, toasts: [], dialog: null, err: null };
const subs = new Set();
export const get = () => st;
export function set(p) { st = { ...st, ...(typeof p === 'function' ? p(st) : p) }; subs.forEach((f) => f()); }
/** 状態を読む。描いてから登録するまでの間に変わった分も取りこぼさない(起動が速い端末で画面が止まるのを防ぐ)。 */
export function useApp(sel = (s) => s) { const [, f] = useState(0), seen = useRef(st); seen.current = st; useLayoutEffect(() => { const g = () => f((n) => n + 1); subs.add(g); if (st !== seen.current) g(); return () => subs.delete(g); }, []); return sel(st); }

// ---- 画面遷移 ----
export function go(name, p = {}) { st.stack.push(st.route); if (st.stack.length > 30) st.stack.shift(); set({ route: { name, ...p, k: uid() } }); }
export function replace(name, p = {}) { set({ route: { name, ...p, k: uid() } }); }
export function back(fallback = 'home') { const r = st.stack.pop(); set({ route: r ? { ...r, k: uid() } : { name: fallback, k: uid() } }); }
export function home() { st.stack.length = 0; set({ route: { name: 'home', k: uid() } }); }

// ---- お知らせ・確認 ----
export function toast(text, kind = 'info', ms = 3200) { const id = uid(); set((s) => ({ toasts: [...s.toasts.slice(-2), { id, text, kind }] })); setTimeout(() => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), ms); }
/** ダイアログを出して答えを待つ。body は関数コンポーネントでもよい。 */
export function ask({ title, text, body, ok = 'OK', cancel = 'やめる', danger = false, wide = false }) { return new Promise((res) => set({ dialog: { id: uid(), title, text, body, ok, cancel, danger, wide, done: (v) => { set({ dialog: null }); res(v); } } })); }

// ---- 設定 ----
const saveSettings = debounce(() => db.put('kv', 'settings', st.settings).catch(() => {}), 300);
export function setting(p) { set((s) => ({ settings: { ...s.settings, ...p } })); audio.setVolume({ master: st.settings.volMaster, music: st.settings.volMusic, se: st.settings.volSe }); saveSettings(); }
export const speedOf = (spec) => st.settings.speed[spec.id] ?? spec.speed.def;
export const setSpeed = (spec, v) => setting({ speed: { ...st.settings.speed, [spec.id]: Math.round(v * 10) / 10 } });

// ---- 曲・仕様 ----
export const specById = (id) => st.specs.find((s) => s.id === id) || presetById(id) || presets()[0];
export const songById = (id) => st.songs.find((s) => s.id === id);
export async function saveSong(song, touch = true) { const s = touch ? { ...song, updated: Date.now() } : song; set((q) => ({ songs: q.songs.some((x) => x.id === s.id) ? q.songs.map((x) => (x.id === s.id ? s : x)) : [s, ...q.songs] })); if (!s.builtin) await db.put('songs', s.id, packSong(s)); return s; }
export async function deleteSong(id) { const s = songById(id); set((q) => ({ songs: q.songs.filter((x) => x.id !== id) })); await db.del('songs', id); if (s?.audio.type === 'file' && !st.songs.some((x) => x.audio.fileId === s.audio.fileId)) await db.del('audio', s.audio.fileId); }
export async function saveSpec(spec) { const s = { ...spec, builtin: undefined, updated: Date.now() }; delete s.builtin; set((q) => ({ specs: q.specs.some((x) => x.id === s.id) ? q.specs.map((x) => (x.id === s.id ? s : x)) : [...q.specs, s] })); await db.put('specs', s.id, s); return s; }
export async function deleteSpec(id) { set((q) => ({ specs: q.specs.filter((x) => x.id !== id) })); await db.del('specs', id); }

// ---- 記録 ----
export async function saveScore(song, chart, res) {
  const { rec, hits, lifeLog, ...r } = res, key = chart.id, old = st.best[key], better = !old || r.score > old.score;
  const n = { ...(better ? r : old), plays: (old?.plays || 0) + 1, fullCombo: !!(old?.fullCombo || r.fullCombo), cleared: !!(old?.cleared || r.cleared), allTop: !!(old?.allTop || r.allTop), prev: old?.score || 0 };
  set((s) => ({ best: { ...s.best, [key]: n } })); await db.put('scores', key, { key, ...n }).catch(() => {});
  if (rec && better && rec.length) await db.put('replays', key, { rec, at: r.at, opts: res.replayOpts, score: r.score }).catch(() => {});
  return { better, old };
}

// ---- 起動 ----
export async function boot() {
  const [saved, songs, specs, scores] = await Promise.all([db.get('kv', 'settings'), db.all('songs'), db.all('specs'), db.all('scores')]);
  const settings = { ...DEF_SETTINGS, ...(saved || {}), editor: { ...DEF_SETTINGS.editor, ...(saved?.editor || {}) }, ...(saved && saved.uiv !== 14 ? { skin: 'abyss', homeUI: 'skin', seenUI: 1, uiv: 14 } : {}) }; // uiv: 標準のデザインが変わったときだけ、1度そちらへ切り替える(あとから元のデザインにも戻せる)
  let built = []; try { const r = await fetch(new URL('../../data/songs.json', import.meta.url)); if (r.ok) built = (await r.json()).map((s) => ({ ...normSong(s), builtin: true })); } catch { /* 内蔵曲なしで続行 */ }
  const user = []; for (const s of songs) { try { user.push(normSong({ ...s, builtin: false })); } catch { /* 壊れた項目は飛ばす */ } }
  const us = []; for (const s of specs) { try { us.push(normSpec(s)); } catch { /* 同上 */ } }
  user.sort((a, b) => b.updated - a.updated);
  set({ ready: true, settings, songs: [...user, ...built], specs: [...presets(), ...us], best: Object.fromEntries(scores.filter(Boolean).map((s) => [s.key, s])) });
  audio.setVolume({ master: settings.volMaster, music: settings.volMusic, se: settings.volSe });
}
export const ENV = { ios: isIOS(), android, coarse, pc: !coarse && !android && !isIOS(), standalone: matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: fullscreen)').matches || navigator.standalone === true, artifact: typeof window !== 'undefined' && !!window.claude, file: location.protocol === 'file:' };
