// WebGL2 の下回り: プログラム、頂点バッチ、文字アトラス、後処理。
import { clamp } from '../core/util.js';

export function program(gl, vs, fs, name) {
  const sh = (type, src) => {
    const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(`${name}: ${gl.getShaderInfoLog(s)}`);
    return s;
  };
  const p = gl.createProgram();
  gl.attachShader(p, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(`${name}: ${gl.getProgramInfoLog(p)}`);
  const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) || 0;
  for (let i = 0; i < n; i++) { const a = gl.getActiveUniform(p, i), k = a.name.replace('[0]', ''); u[k] = gl.getUniformLocation(p, a.name); }
  return { p, u };
}

export const FULL_VS = `#version 300 es
out vec2 vP; void main(){ vec2 q=vec2((gl_VertexID<<1)&2, gl_VertexID&2); vP=q; gl_Position=vec4(q*2.-1.,0.,1.); }`;

const VS = `#version 300 es
layout(location=0) in vec3 aPos; layout(location=1) in vec2 aUV; layout(location=2) in vec2 aHalf; layout(location=3) in vec4 aPar; layout(location=4) in vec4 aCol; layout(location=5) in vec4 aCol2;
uniform vec2 uRes; out vec2 vUV; flat out vec2 vHalf; flat out vec4 vPar; out vec4 vCol; out vec4 vCol2;
void main(){ gl_Position=vec4(aPos.x*2./uRes.x-aPos.z, aPos.z-aPos.y*2./uRes.y, 0., aPos.z); vUV=aUV; vHalf=aHalf; vPar=aPar; vCol=aCol; vCol2=aCol2; }`;

/** 図形の番号。par=(番号+加算率/2, a, b, c) */
export const SH = { QUAD: 0, BOX: 1, CIRCLE: 2, DIAMOND: 3, RING: 4, HEX: 5, GLYPH: 6, BODY: 7, CHEV: 8, DOT: 9, IMAGE: 10, BEAM: 11, LINE: 12, HALFTONE: 13, MARK: 14, CROSS: 15 };
export const padOf = (h) => h * 1.1 + 3;

const FS = `#version 300 es
precision highp float; precision highp int;
in vec2 vUV; flat in vec2 vHalf; flat in vec4 vPar; in vec4 vCol; in vec4 vCol2; uniform sampler2D uTex; uniform float uTime; out vec4 o;
float box(vec2 p, vec2 b, float r){ vec2 q=abs(p)-b+r; return length(max(q,0.))+min(max(q.x,q.y),0.)-r; }
float hex(vec2 p, float r){ vec3 k=vec3(-.8660254,.5,.5773503); p=abs(p); p-=2.*min(dot(k.xy,p),0.)*k.xy; p-=vec2(clamp(p.x,-k.z*r,k.z*r),r); return length(p)*sign(p.y); }
void main(){
  int s=int(vPar.x); float add=fract(vPar.x)*2.; vec4 c=vec4(0.);
  if(s==0){ c=mix(vCol,vCol2,clamp(vUV.y/vHalf.y*.5+.5,0.,1.)); c.rgb*=c.a; }
  else if(s==6){ float a=texture(uTex,vUV).a*vCol.a; c=vec4(vCol.rgb*a,a); }
  else if(s==10){ c=texture(uTex,vUV)*vCol.a; c.rgb*=vCol.rgb; }
  else if(s==7){
    float w=max(fwidth(vUV.x),1e-5), e=1.-abs(vUV.x), cov=clamp(e/w+.2,0.,1.), ed=1.-smoothstep(w*vPar.z,w*(vPar.z+1.3),e), st=1.;
    if(vPar.y>1.5){ vec2 q=vec2(vUV.x*vHalf.x,vUV.y)/11.; q=mat2(.707,-.707,.707,.707)*q; st=mix(.35,1.35,1.-smoothstep(.28,.42,length(fract(q)-.5))); }
    else if(vPar.y>.5) st=mix(.45,1.25,smoothstep(.45,.55,fract((vUV.y+abs(vUV.x)*vHalf.x*.6)/34.)));
    float a=vCol.a*st*(1.+vPar.w*.7); vec4 f=vec4(vCol.rgb*a,a); float ea=vCol2.a*ed; c=(f*(1.-ea)+vec4(vCol2.rgb*ea,ea))*cov;
  }
  else if(s==8){ vec2 p=vUV/vHalf; float d=abs(p.y+.42-abs(p.x)*.86)-.24, w=fwidth(d); float a=clamp(.5-d/w,0.,1.)*clamp((1.-abs(p.x))/max(fwidth(p.x),1e-4)+.5,0.,1.)*vCol.a; c=vec4(mix(vCol.rgb,vCol2.rgb,clamp(p.y+.5,0.,1.))*a,a); }
  else if(s==9){ float r=length(vUV/vHalf), a=smoothstep(1.,vPar.y,r)*vCol.a; c=vec4(vCol.rgb*a,a); }
  else if(s==11){ vec2 p=vUV/vHalf; float a=pow(clamp(.5-p.y*-.5,0.,1.),vPar.y)*smoothstep(1.,1.-vPar.z,abs(p.x))*vCol.a; c=vec4(vCol.rgb*a,a); }
  else if(s==12){ float y=abs(vUV.y), w=fwidth(vUV.y); float k=clamp((vPar.y-y)/w+.5,0.,1.), g=pow(clamp(1.-y/vHalf.y,0.,1.),2.5)*vPar.z; float xf=vPar.w>0.?smoothstep(1.,1.-vPar.w,abs(vUV.x/vHalf.x)):1.; float a=clamp(k,0.,1.)*vCol.a*xf; c=vec4(vCol.rgb*a+vCol2.rgb*g*vCol2.a*xf*(1.-k),a); }
  else if(s==13){ float gs=vPar.y; vec2 q=mat2(.9063,-.4226,.4226,.9063)*vUV; vec2 id=floor(q/gs)+.5, f=q-id*gs; vec2 cc=(id*gs)*mat2(.9063,-.4226,.4226,.9063); float r=length(cc/vHalf); float k=clamp(1.-abs(r-vPar.w)/.42,0.,1.)*vPar.z; float d=length(f)-gs*.62*k; float a=clamp(.5-d/max(fwidth(q.x),1e-4),0.,1.)*step(.02,k)*vCol.a*step(r,1.05); c=vec4(vCol.rgb*a,a); }
  else if(s==14){ vec2 p=vUV/vHalf; float w=fwidth(p.x), d=min(abs(length(p)-.56)-vPar.y,min(abs(p.x),abs(p.y))-vPar.y*.8); float a=clamp(.5-d/w,0.,1.)*vCol.a*step(max(abs(p.x),abs(p.y)),1.); c=vec4(vCol.rgb*a,a); }
  else if(s==15){ vec2 p=mat2(.707,-.707,.707,.707)*vUV; float d=min(abs(p.x),abs(p.y))-vPar.y; d=max(d,length(vUV)-vHalf.x); float a=clamp(.5-d/fwidth(d),0.,1.)*vCol.a; c=vec4(vCol.rgb*a,a); }
  else {
    float d, my=min(vHalf.x,vHalf.y);
    if(s==1) d=box(vUV,vHalf,min(vPar.y,my)); else if(s==3){ vec2 q=abs(vUV)/vHalf; d=(q.x+q.y-1.)*my*.72; } else if(s==5) d=hex(vUV,vHalf.x*.9); else d=length(vUV)-vHalf.x;
    if(s==4){ float th=vPar.y; d=abs(d+th)-th; }
    float w=max(fwidth(d),1e-4), f=clamp(.5-d/w,0.,1.), k=vUV.y/vHalf.y;
    vec3 col=mix(vCol.rgb,vCol2.rgb,smoothstep(-.3,1.,k)); col+=vec3(.28)*smoothstep(.15,1.,-k)*(s==4?0.:1.);
    float bw=max(my*.15,w*1.1); float b=smoothstep(-bw-w,-bw+w,d); col=mix(col,vec3(1.),b*vPar.z);
    float pad=vHalf.y*1.1+3., g=pow(clamp(1.-max(d,0.)/pad,0.,1.),2.6)*vPar.w*vCol.a;
    c=vec4(col*f*vCol.a+vCol.rgb*g*(1.-f)*.75,f*vCol.a);
  }
  o=vec4(c.rgb,c.a*(1.-add));
}`;

const F = 13, STRIDE = F * 4, MAXQ = 6000; // 1頂点 = float11 + 色2つ

/** 四角形をためて一度に描く。 */
export class Batch {
  constructor(gl) {
    this.gl = gl; this.n = 0; this.calls = 0;
    this.buf = new ArrayBuffer(MAXQ * 4 * STRIDE); this.f = new Float32Array(this.buf); this.u = new Uint32Array(this.buf);
    this.init();
  }
  init() {
    const gl = this.gl;
    this.prog = program(gl, VS, FS, 'batch');
    this.vao = gl.createVertexArray(); gl.bindVertexArray(this.vao);
    this.vbo = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo); gl.bufferData(gl.ARRAY_BUFFER, this.buf.byteLength, gl.DYNAMIC_DRAW);
    const at = (i, n, t, norm, off) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, t, norm, STRIDE, off); };
    at(0, 3, gl.FLOAT, false, 0); at(1, 2, gl.FLOAT, false, 12); at(2, 2, gl.FLOAT, false, 20); at(3, 4, gl.FLOAT, false, 28); at(4, 4, gl.UNSIGNED_BYTE, true, 44); at(5, 4, gl.UNSIGNED_BYTE, true, 48);
    const ix = new Uint16Array(MAXQ * 6);
    for (let i = 0, v = 0; i < ix.length; i += 6, v += 4) { ix[i] = v; ix[i + 1] = v + 1; ix[i + 2] = v + 2; ix[i + 3] = v; ix[i + 4] = v + 2; ix[i + 5] = v + 3; }
    this.ibo = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ibo); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, ix, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
  }
  begin(w, h, tex, time) { this.w = w; this.h = h; this.tex = tex; this.time = time; this.n = 0; }
  setPar(shape, a, b, c, hx, hy, c1, c2) { this.p0 = shape; this.p1 = a; this.p2 = b; this.p3 = c; this.hx = hx; this.hy = hy; this.c1 = c1; this.c2 = c2; }
  /** 頂点を1つ足す。4つで1枚。 */
  v(x, y, w, uu, vv, c1 = this.c1, c2 = this.c2) {
    let i = this.n * F; const f = this.f;
    f[i++] = x; f[i++] = y; f[i++] = w; f[i++] = uu; f[i++] = vv; f[i++] = this.hx; f[i++] = this.hy; f[i++] = this.p0; f[i++] = this.p1; f[i++] = this.p2; f[i++] = this.p3; this.u[i++] = c1; this.u[i] = c2;
    if (++this.n >= MAXQ * 4) this.flush();
  }
  flush() {
    const gl = this.gl; if (!this.n) return;
    gl.useProgram(this.prog.p); gl.uniform2f(this.prog.u.uRes, this.w, this.h); if (this.prog.u.uTime) gl.uniform1f(this.prog.u.uTime, this.time);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.tex); gl.uniform1i(this.prog.u.uTex, 0);
    gl.bindVertexArray(this.vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.f, 0, this.n * F);
    gl.drawElements(gl.TRIANGLES, (this.n / 4) * 6, gl.UNSIGNED_SHORT, 0);
    gl.bindVertexArray(null); this.n = 0; this.calls++;
  }
}

/** 0〜1 の色と濃さを 32bit にまとめる(ABGR)。 */
export const rgba = (r, g, b, a) => ((clamp(a, 0, 1) * 255) << 24 | (clamp(b, 0, 1) * 255) << 16 | (clamp(g, 0, 1) * 255) << 8 | (clamp(r, 0, 1) * 255)) >>> 0;

/** 文字や画像を1枚のテクスチャに並べて使い回す。 */
export class Atlas {
  constructor(gl, size = 2048) { this.gl = gl; this.size = Math.min(size, gl.getParameter(gl.MAX_TEXTURE_SIZE) || size); this.cv = document.createElement('canvas'); this.cx = this.cv.getContext('2d', { willReadFrequently: false }); this.init(); }
  init() {
    const gl = this.gl; this.tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, this.size, this.size);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    this.reset();
  }
  reset() { this.map = new Map(); this.x = 2; this.y = 2; this.row = 0; this.full = false; }
  place(w, h) {
    if (this.x + w + 2 > this.size) { this.x = 2; this.y += this.row + 2; this.row = 0; }
    if (this.y + h + 2 > this.size) { this.full = true; return null; }
    const r = [this.x, this.y]; this.x += w + 2; this.row = Math.max(this.row, h); return r;
  }
  upload(w, h, at) {
    const gl = this.gl; gl.bindTexture(gl.TEXTURE_2D, this.tex); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, at[0], at[1], w, h, gl.RGBA, gl.UNSIGNED_BYTE, this.cv);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  }
  /** 文字列の絵。{u0,v0,u1,v1,w,h,adv,base} 大きさは font の px 基準。 */
  text(s, px, font) {
    px = Math.max(8, Math.round(px / 4) * 4); const key = font + px + '|' + s; let r = this.map.get(key);
    if (r) return r;
    const cx = this.cx, f = `${px}px ${font}`; cx.font = f;
    const m = cx.measureText(s || ' '), pad = Math.ceil(px * 0.08) + 2, L = Math.ceil(Math.max(0, m.actualBoundingBoxLeft || 0)), adv = m.width;
    const w = Math.min(this.size - 8, Math.ceil(Math.max(adv, m.actualBoundingBoxRight || 0)) + L + pad * 2), h = Math.ceil(px * 1.28) + pad * 2;
    const at = this.place(w, h); if (!at) return this.map.get(font + px + '| ') || { u0: 0, v0: 0, u1: 0, v1: 0, w: 0, h: 0, adv: 0, ox: 0, px };
    this.cv.width = w; this.cv.height = h; cx.font = f; cx.textBaseline = 'middle'; cx.fillStyle = '#fff'; cx.fillText(s, pad + L, h / 2 + px * 0.04, w - pad * 2);
    this.upload(w, h, at);
    const S = this.size; r = { u0: at[0] / S, v0: at[1] / S, u1: (at[0] + w) / S, v1: (at[1] + h) / S, w, h, adv: Math.min(adv, w), ox: pad + L, px };
    this.map.set(key, r); return r;
  }
  image(key, img) {
    let r = this.map.get(key); if (r) return r;
    const k = Math.min(1, 256 / Math.max(img.width, img.height)), w = Math.max(1, Math.round(img.width * k)), h = Math.max(1, Math.round(img.height * k)), at = this.place(w, h); if (!at) return null;
    this.cv.width = w; this.cv.height = h; this.cx.drawImage(img, 0, 0, w, h); this.upload(w, h, at);
    const S = this.size; r = { u0: at[0] / S, v0: at[1] / S, u1: (at[0] + w) / S, v1: (at[1] + h) / S, w, h, ratio: w / h }; this.map.set(key, r); return r;
  }
}

// ---- 後処理(高画質時の光のにじみ、版ズレ) ----
const DOWN = `#version 300 es
precision highp float; in vec2 vP; uniform sampler2D uTex; uniform vec2 uPx; uniform float uThr; out vec4 o;
void main(){ vec3 c=texture(uTex,vP+uPx*vec2(-1,-1)).rgb+texture(uTex,vP+uPx*vec2(1,-1)).rgb+texture(uTex,vP+uPx*vec2(-1,1)).rgb+texture(uTex,vP+uPx*vec2(1,1)).rgb; c*=.25; float l=max(c.r,max(c.g,c.b)); c*=smoothstep(uThr,uThr+.35,l); o=vec4(c,1.); }`;
const UP = `#version 300 es
precision highp float; in vec2 vP; uniform sampler2D uTex; uniform vec2 uPx; uniform float uK; out vec4 o;
void main(){ vec3 c=texture(uTex,vP).rgb*4.; for(int i=0;i<4;i++){ vec2 d=i==0?vec2(1,0):i==1?vec2(-1,0):i==2?vec2(0,1):vec2(0,-1); c+=texture(uTex,vP+d*uPx*1.5).rgb*2.; } for(int i=0;i<4;i++){ vec2 d=vec2(i<2?1.:-1.,(i&1)==0?1.:-1.); c+=texture(uTex,vP+d*uPx*1.5).rgb; } o=vec4(c/16.*uK,1.); }`;
const COMP = `#version 300 es
precision highp float; in vec2 vP; uniform sampler2D uTex,uBloom; uniform vec2 uPx; uniform float uK,uSplit,uInv; out vec4 o;
void main(){ vec3 c; if(uSplit>.01){ vec2 d=uPx*uSplit; c=vec3(texture(uTex,vP+d*vec2(-1,.3)).r,texture(uTex,vP+d*vec2(.2,-1)).g,texture(uTex,vP+d*vec2(1,.5)).b); } else c=texture(uTex,vP).rgb; c+=texture(uBloom,vP).rgb*uK; c=min(c,vec3(1.)); o=vec4(mix(c,1.-c,uInv),1.); }`;

export class Post {
  constructor(gl) { this.gl = gl; this.lv = []; this.w = 0; this.down = program(gl, FULL_VS, DOWN, 'down'); this.up = program(gl, FULL_VS, UP, 'up'); this.comp = program(gl, FULL_VS, COMP, 'comp'); }
  target(w, h) {
    const gl = this.gl, tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, w, h);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    const fbo = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    return { tex, fbo, w, h };
  }
  resize(w, h) {
    if (this.w === w && this.h === h) return;
    for (const l of this.lv) { this.gl.deleteTexture(l.tex); this.gl.deleteFramebuffer(l.fbo); }
    this.w = w; this.h = h; this.lv = [this.target(w, h)];
    let a = w, b = h; for (let i = 0; i < 5; i++) { a = Math.max(2, a >> 1); b = Math.max(2, b >> 1); this.lv.push(this.target(a, b)); }
  }
  bind() { const gl = this.gl; gl.bindFramebuffer(gl.FRAMEBUFFER, this.lv[0].fbo); gl.viewport(0, 0, this.w, this.h); }
  pass(pr, src, dst) { const gl = this.gl; gl.bindFramebuffer(gl.FRAMEBUFFER, dst ? dst.fbo : null); gl.viewport(0, 0, dst ? dst.w : this.w, dst ? dst.h : this.h); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, src.tex); gl.uniform1i(pr.u.uTex, 0); gl.uniform2f(pr.u.uPx, 1 / src.w, 1 / src.h); gl.drawArrays(gl.TRIANGLES, 0, 3); }
  finish({ bloom = 0.7, split = 0, invert = 0 }) {
    const gl = this.gl, L = this.lv; gl.disable(gl.BLEND);
    if (bloom > 0) {
      gl.useProgram(this.down.p);
      for (let i = 1; i < L.length; i++) { gl.uniform1f(this.down.u.uThr, i === 1 ? 0.55 : -1); this.pass(this.down, L[i - 1], L[i]); }
      gl.useProgram(this.up.p); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.uniform1f(this.up.u.uK, 0.85);
      for (let i = L.length - 1; i > 1; i--) this.pass(this.up, L[i], L[i - 1]);
      gl.disable(gl.BLEND);
    }
    gl.useProgram(this.comp.p); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, L[1].tex); gl.uniform1i(this.comp.u.uBloom, 1);
    gl.uniform1f(this.comp.u.uK, bloom); gl.uniform1f(this.comp.u.uSplit, split); gl.uniform1f(this.comp.u.uInv, invert);
    this.pass(this.comp, L[0], null); gl.enable(gl.BLEND);
  }
}
