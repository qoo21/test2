// 背景。場面(scenes.js)を小さめの解像度で描き、明るさ・色相を整えて画面いっぱいに引き伸ばす。
import { clamp, hexRgb } from '../core/util.js';
import { FULL_VS, program } from './gl.js';
import { HEAD, SCENES, TAIL } from './scenes.js';

const BLIT = `#version 300 es
precision highp float; in vec2 vP; uniform sampler2D uTex; uniform float uBright,uHue,uVig,uFlip,uBlur,uSat; uniform vec2 uK,uOff,uPx; out vec4 o;
vec3 soft(vec2 u){ if(uBlur<.01) return texture(uTex,u).rgb; vec3 s=vec3(0.); float l=max(0.,uBlur-1.5), w=0.; for(int i=0;i<16;i++){ float a=float(i)*2.39996, r=sqrt((float(i)+.5)/16.); s+=textureLod(uTex,u+vec2(cos(a),sin(a))*r*uPx*exp2(uBlur),l).rgb; w+=1.; } return s/w; }
void main(){ vec2 u=(vP-.5)*uK+.5+uOff; if(uFlip>.5) u.y=1.-u.y; vec3 c=soft(u); if(uSat!=1.){ float g=dot(c,vec3(.299,.587,.114)); c=max(vec3(0.),mix(vec3(g),c,uSat)); } if(abs(uHue)>.001){ const vec3 k=vec3(.57735); float a=cos(uHue),b=sin(uHue); c=clamp(c*a+cross(k,c)*b+k*dot(k,c)*(1.-a),0.,1.); }
 vec2 q=vP-.5; c*=uBright*(1.-uVig*smoothstep(.25,.85,length(q*vec2(1.1,1.)))); c=c/(1.+max(vec3(0.),c-.8)*.8); float d=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453); o=vec4(c+(d-.5)/255.,1.); }`;

/** 文字の窓。mask の赤・緑・青に1つずつ描いた形の中だけに、場面を見せる。 */
const MASK = `#version 300 es
precision highp float; in vec2 vP; uniform sampler2D uTex,uMask; uniform vec3 uGain,uPlain; uniform float uBright; out vec4 o;
void main(){ vec3 c=texture(uTex,vP).rgb*uBright, m=texture(uMask,vec2(vP.x,1.-vP.y)).rgb; float a=dot(m,uGain), k=max(m.r,max(m.g,m.b)); o=vec4(uPlain*(1.-k)+c*a+vec3(max(0.,a-1.)*.9)*k,1.); }`;

export class Background {
  constructor(gl) {
    this.gl = gl; this.vao = gl.createVertexArray(); this.pr = new Map(); this.blitP = program(gl, FULL_VS, BLIT, 'blit'); this.imgs = new Map(); this.buf = null; this.w = this.h = 0;
    this.blank = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, this.blank); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([24, 28, 52, 255]));
  }
  /** 使う場面の絵を先に用意しておく。作れない端末では無地にする。 */
  ensure(id) {
    if (!SCENES[id]) return null; let p = this.pr.get(id);
    if (p === undefined) { try { p = program(this.gl, FULL_VS, HEAD + SCENES[id][3] + TAIL, 'bg:' + id); } catch (e) { console.warn(e.message); p = null; } this.pr.set(id, p); }
    return p;
  }
  /** 画像をテクスチャにする。小さくした版も作り、ぼかしに使う。 */
  image(src) {
    if (!src) return null; let r = this.imgs.get(src); if (r) return r.t ? r : null;
    r = { t: null, w: 1, h: 1 }; this.imgs.set(src, r); if (this.imgs.size > 6) { const k = this.imgs.keys().next().value, o = this.imgs.get(k); if (o.t) this.gl.deleteTexture(o.t); this.imgs.delete(k); }
    const im = new Image(); im.onload = () => {
      const gl = this.gl, k = Math.min(1, Math.min(1920, gl.getParameter(gl.MAX_TEXTURE_SIZE)) / Math.max(im.width, im.height)); let s = im; if (k < 1) { s = document.createElement('canvas'); s.width = Math.max(1, im.width * k); s.height = Math.max(1, im.height * k); s.getContext('2d').drawImage(im, 0, 0, s.width, s.height); }
      const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, s); gl.generateMipmap(gl.TEXTURE_2D);
      for (const [a, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, a, v);
      r.t = t; r.w = s.width; r.h = s.height;
    }; im.src = src; return null;
  }
  /** 場面が使う絵(scenes.js の5つ目の値が描く)。最初に使うときに1度だけ作る。 */
  sheet(id, make) {
    const M = (this.sheets ||= new Map()); if (M.has(id)) return M.get(id); const gl = this.gl, t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, make()); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.generateMipmap(gl.TEXTURE_2D);
    for (const [a, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, a, v); const r = { t }; M.set(id, r); return r;
  }
  /** 描き先を2枚用意する。片方を見せている間に、もう片方を少しずつ描く。 */
  target(w, h) {
    if (this.buf && this.w === w && this.h === h) return false; const gl = this.gl; for (const b of this.buf || []) { gl.deleteFramebuffer(b.fb); gl.deleteTexture(b.tex); }
    this.w = w; this.h = h; this.front = 0; this.step = 0; this.buf = [0, 1].map(() => {
      const tex = gl.createTexture(), fb = gl.createFramebuffer(); gl.bindTexture(gl.TEXTURE_2D, tex); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, w, h);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0); return { tex, fb };
    }); return true;
  }
  /** o: {style, w, h(px, CSS), time, beat, bar, energy, colors[3], vp[x,y], img, q(画質0〜2)} 画面に出す前に呼ぶ。
   *  画質0〜1では、1枚を2〜3コマに分けて描く。ノーツの動きに使う時間を、背景に取られないようにするため。 */
  render(o) {
    const gl = this.gl, S = SCENES[o.style], P = S && this.ensure(o.style); this.kind = o.style === 'image' ? 'image' : P ? 'scene' : 'none'; if (!P) return;
    const cap = [230e3, 420e3, 950e3][o.q ?? 1], k = Math.min(S[1] * (o.q === 0 ? 0.6 : o.q === 1 ? 0.95 : 1.15), Math.sqrt(cap / Math.max(1, o.w * o.h))), w = Math.max(16, Math.round(o.w * k)), h = Math.max(16, Math.round(o.h * k)), u = P.u;
    const fresh = this.target(w, h) || this.style !== o.style, n = fresh ? 1 : [3, 2, 1][o.q ?? 1]; if (fresh || this.step >= n) this.step = 0; this.style = o.style; if (this.step === 0) this.job = o; const j = this.job, y0 = Math.round((h * this.step) / n), y1 = Math.round((h * (this.step + 1)) / n);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.buf[1 - this.front].fb); gl.viewport(0, 0, w, h); gl.disable(gl.BLEND); gl.useProgram(P.p); gl.bindVertexArray(this.vao); if (n > 1) { gl.enable(gl.SCISSOR_TEST); gl.scissor(0, y0, w, y1 - y0); }
    gl.uniform2f(u.uRes, w, h); gl.uniform1f(u.uT, j.time % 3600); gl.uniform1f(u.uBeat, j.beat || 0); gl.uniform1f(u.uBar, j.bar || 0); gl.uniform1f(u.uEn, j.energy ?? 0.5); const v = j.vp || [j.w / 2, j.h * 0.4]; gl.uniform2f(u.uV, clamp((v[0] - j.w / 2) / j.h, -2, 2), clamp((j.h / 2 - v[1]) / j.h, -0.5, 0.5));
    const c = []; for (const q of j.colors) c.push(...(Array.isArray(q) ? q : hexRgb(q))); gl.uniform3fv(u.uC, c);
    if (u.uImg) { const im = S[4] ? this.sheet(o.style, S[4]) : this.image(j.img); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, im?.t || this.blank); gl.uniform1i(u.uImg, 0); }
    gl.drawArrays(gl.TRIANGLES, 0, 3); if (n > 1) gl.disable(gl.SCISSOR_TEST); gl.bindVertexArray(null); gl.enable(gl.BLEND); if (++this.step >= n) { this.step = 0; this.front = 1 - this.front; }
  }
  /** 形の中だけに場面を出す。mask: {cv(描いた形), key(形が変わったら変える値), gain[3]} */
  masked(o) {
    const gl = this.gl, M = o.mask, P = (this.maskP ||= program(gl, FULL_VS, MASK, 'mask')), u = P.u; if (this.maskK !== M.key) { this.maskK = M.key; this.maskT ||= gl.createTexture(); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.maskT); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, M.cv); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); }
    gl.disable(gl.BLEND); gl.useProgram(P.p); gl.bindVertexArray(this.vao); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.maskT); gl.uniform1i(u.uMask, 1); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.buf[this.front].tex); gl.uniform1i(u.uTex, 0); gl.uniform3fv(u.uGain, M.gain); gl.uniform3fv(u.uPlain, o.plain || [0, 0, 0]); gl.uniform1f(u.uBright, o.bright ?? 1); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.bindVertexArray(null); gl.enable(gl.BLEND);
  }
  /** 今の描き先いっぱいに出す。 */
  blit(o) {
    if (o.mask && this.kind === 'scene') return this.masked(o); const gl = this.gl, im = this.kind === 'image' ? this.image(o.img) : null; if (this.kind === 'none' || (this.kind === 'image' && !im)) { const c = o.plain || [0, 0, 0]; gl.clearColor(c[0], c[1], c[2], 1); gl.clear(gl.COLOR_BUFFER_BIT); return; }
    const u = this.blitP.u; gl.disable(gl.BLEND); gl.useProgram(this.blitP.p); gl.bindVertexArray(this.vao); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, im ? im.t : this.buf[this.front].tex); gl.uniform1i(u.uTex, 0);
    gl.uniform1f(u.uBright, Math.max(0, (o.bright ?? 1) * (im && o.pose ? o.pose.bright ?? 1 : 1))); gl.uniform1f(u.uHue, ((o.hue || 0) * Math.PI) / 180); gl.uniform1f(u.uVig, o.vig ?? 0.35); gl.uniform1f(u.uFlip, im ? 1 : 0);
    let kx = 1, ky = 1, ox = 0, oy = 0; const q = im && o.pose; if (im) { const s = Math.max(o.w / im.w, o.h / im.h) * (q?.zoom || 1); kx = o.w / (im.w * s); ky = o.h / (im.h * s); if (q) { ox = (q.x || 0) * (1 - kx) * 0.5; oy = (q.y || 0) * (1 - ky) * 0.5; } } gl.uniform2f(u.uK, kx, ky); gl.uniform2f(u.uOff, ox, oy); gl.uniform1f(u.uSat, q?.sat ?? 1); gl.uniform1f(u.uBlur, q?.blur ? q.blur * 6.5 : 0); gl.uniform2f(u.uPx, im ? 1 / im.w : 0, im ? 1 / im.h : 0); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.bindVertexArray(null); gl.enable(gl.BLEND);
  }
}
