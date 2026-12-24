// 入力。指・マウス・キーボード・ゲームパッド・MIDI を「押す/動く/はじく/離す」にそろえる。
//
// スマホ向けの工夫:
//  - 時刻は処理した時ではなく、指が触れた時(event.timeStamp)を使う。描画が重くても判定がずれない。
//  - 間引かれた移動(getCoalescedEvents)も全部見て、速いフリックを取りこぼさない。
//  - 拡大・選択・長押しメニュー・スクロールなど、ブラウザの動作を全部止める。
const now = () => performance.now();
const stamp = (e) => { const n = now(), t = e.timeStamp; return (t > 0 && n - t < 500 && n - t > -30 ? t : n) / 1000; };

export class Input {
  /** @param on(ev) ev={type:'down'|'move'|'flick'|'up'|'cancel', id, t, x, y, ang, g, fx, fy, code} t は秒 */
  constructor(el, on, o = {}) {
    this.el = el; this.on = on; this.sens = o.sens || 1; this.ps = new Map(); this.keys = new Set(); this.pads = new Map(); this.off = []; this.enabled = true; this.midi = null;
    const L = (t, k, f, opt) => { t.addEventListener(k, f, opt); this.off.push(() => t.removeEventListener(k, f, opt)); };
    const stop = (e) => { if (e.cancelable) e.preventDefault(); };
    L(el, 'pointerdown', (e) => this.down(e)); L(el, 'pointermove', (e) => this.move(e)); L(el, 'pointerup', (e) => this.up(e, 'up')); L(el, 'pointercancel', (e) => this.up(e, 'cancel')); L(el, 'lostpointercapture', (e) => this.up(e, 'up'));
    // iOS Safari の拡大鏡・ダブルタップ拡大・端スワイプの誤作動よけ
    for (const k of ['touchstart', 'touchmove', 'touchend', 'gesturestart', 'gesturechange', 'contextmenu', 'selectstart', 'dragstart']) L(el, k, stop, { passive: false });
    L(window, 'keydown', (e) => { if (!this.enabled || e.repeat || e.ctrlKey || e.metaKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName || '')) return; if (o.isKey && !o.isKey(e.code)) return; e.preventDefault(); this.key(e.code, true, stamp(e)); });
    L(window, 'keyup', (e) => { if (this.keys.has(e.code)) { e.preventDefault(); this.key(e.code, false, stamp(e)); } });
    L(window, 'blur', () => this.releaseAll());
    if (o.midi && navigator.requestMIDIAccess) navigator.requestMIDIAccess().then((m) => { if (this.dead) return; this.midi = m; for (const i of m.inputs.values()) i.onmidimessage = (e) => { const [s, n, v] = e.data, c = s & 0xf0; if (c === 0x90 && v > 0) this.key('Midi' + n, true, stamp(e)); else if (c === 0x80 || c === 0x90) this.key('Midi' + n, false, stamp(e)); }; }).catch(() => {});
  }
  dispose() { this.dead = true; this.off.forEach((f) => f()); if (this.midi) for (const i of this.midi.inputs.values()) i.onmidimessage = null; }
  pt(e) { const r = (this.rect ||= this.el.getBoundingClientRect()); return [e.clientX - r.left, e.clientY - r.top]; }
  refresh() { this.rect = null; }

  down(e) {
    if (!this.enabled || (e.pointerType === 'mouse' && e.button !== 0)) return;
    if (e.cancelable) e.preventDefault(); this.rect = null;
    try { if (e.pointerType === 'mouse') this.el.setPointerCapture(e.pointerId); } catch { /* 不要な環境 */ }
    const [x, y] = this.pt(e), t = stamp(e), p = { id: 't' + e.pointerId, s: [[t, x, y]], x, y, g: 0, fast: false, ang: 0, fx: x, fy: y };
    this.ps.set(e.pointerId, p); this.on({ type: 'down', id: p.id, t, x, y });
  }
  move(e) {
    const p = this.ps.get(e.pointerId); if (!p) return;
    const list = e.getCoalescedEvents?.() || [], a = list.length ? list : [e];
    for (const q of a) this.sample(p, stamp(q), ...this.pt(q));
    this.on({ type: 'move', id: p.id, t: stamp(e), x: p.x, y: p.y });
  }
  /** 直近の動きの速さを見て、はじきを検出する。 */
  sample(p, t, x, y) {
    const S = p.s, L = S[S.length - 1]; if (t < L[0]) return;
    S.push([t, x, y]); while (S.length > 2 && t - S[0][0] > 0.09) S.shift(); p.x = x; p.y = y;
    let i = S.length - 2; while (i > 0 && t - S[i][0] < 0.026) i--;
    const dt = Math.max(0.004, t - S[i][0]), dx = x - S[i][1], dy = y - S[i][2], d = Math.hypot(dx, dy), v = d / dt, need = 400 / this.sens;
    if (d >= 8 / this.sens && v >= need) {
      const ang = (Math.atan2(dy, dx) * 180) / Math.PI, turn = Math.abs(((ang - p.ang + 540) % 360) - 180);
      if (!p.fast || turn > 100) { p.g++; p.fx = S[i][1]; p.fy = S[i][2]; } p.fast = true; p.ang = ang;
      this.on({ type: 'flick', id: p.id, t, x, y, ang, g: p.g, fx: p.fx, fy: p.fy });
    } else if (v < need * 0.55) p.fast = false;
  }
  up(e, type) {
    const p = this.ps.get(e.pointerId); if (!p) return;
    this.ps.delete(e.pointerId); const t = stamp(e);
    if (type === 'up' && e.type !== 'lostpointercapture') { const [x, y] = this.pt(e); if (x !== p.x || y !== p.y) this.sample(p, t, x, y); }
    this.on({ type, id: p.id, t, x: p.x, y: p.y });
  }
  key(code, dn, t) { if (dn) { if (this.keys.has(code)) return; this.keys.add(code); this.on({ type: 'down', id: 'k' + code, code, t }); } else if (this.keys.delete(code)) this.on({ type: 'up', id: 'k' + code, code, t }); }
  /** ゲームパッドは毎フレーム読む。 */
  poll() {
    if (!navigator.getGamepads || !this.enabled) return;
    let list; try { list = navigator.getGamepads(); } catch { return; }
    for (const g of list) { if (!g) continue; const old = this.pads.get(g.index) || [], cur = g.buttons.map((b) => b.pressed || b.value > 0.4); g.axes.forEach((v, i) => { if (i < 6) cur.push(v < -0.6, v > 0.6); }); cur.forEach((v, i) => { if (v !== !!old[i]) { const c = i < g.buttons.length ? 'Pad' + i : 'Axis' + (i - g.buttons.length); this.key(c, v, now() / 1000); } }); this.pads.set(g.index, cur); }
  }
  releaseAll() { const t = now() / 1000; for (const p of this.ps.values()) this.on({ type: 'cancel', id: p.id, t, x: p.x, y: p.y }); this.ps.clear(); for (const c of [...this.keys]) this.key(c, false, t); }
}

const KN = { Space: 'スペース', Semicolon: ';', Quote: ':', Comma: ',', Period: '.', Slash: '/', BracketLeft: '@', BracketRight: '[', Backslash: ']', Minus: '-', Equal: '^', ShiftLeft: '左Shift', ShiftRight: '右Shift', ControlLeft: '左Ctrl', Enter: 'Enter', ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓', Tab: 'Tab', IntlRo: '_', IntlYen: '¥' };
export const keyName = (c) => KN[c] || c.replace(/^Key|^Digit/, '').replace(/^Numpad/, 'テンキー').replace(/^Pad(\d+)/, 'パッド$1').replace(/^Midi/, 'MIDI ');
