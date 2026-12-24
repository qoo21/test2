// 背景。メニューは「紙にインク」、プレイ中は「暗い舞台に光」。どちらも ○□△ の3版が主役。
import { hexRgb, lerp } from '../core/util.js';
import { FULL_VS, program } from './gl.js';

const FS = `#version 300 es
precision highp float; precision highp int;
uniform vec2 uRes; uniform float uT,uBeat,uEn,uBright,uHue,uGs,uFlood; uniform int uStyle; uniform vec3 uC[3]; uniform vec4 uS[3]; uniform vec3 uTone; uniform vec3 uPaper; uniform sampler2D uImg; uniform vec2 uImgR; out vec4 o;
mat2 rot(float a){ float c=cos(a),s=sin(a); return mat2(c,-s,s,c); }
float h1(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
vec3 hue(vec3 c,float a){ if(abs(a)<.001) return c; const vec3 k=vec3(.57735); float cs=cos(a),sn=sin(a); return clamp(c*cs+cross(k,c)*sn+k*dot(k,c)*(1.-cs),0.,1.); }
vec2 lp(int i,vec2 p){ return rot(uS[i].w)*(p-uS[i].xy); }
float sdS(int i,vec2 p){
  float r=uS[i].z; p=lp(i,p);
  if(i==0) return length(p)-r;
  if(i==1){ vec2 q=abs(p)-r*.88; return length(max(q,0.))+min(max(q.x,q.y),0.); }
  const float k=1.7320508; r*=1.12; p.y=-p.y+r*.12; p.x=abs(p.x)-r; p.y=p.y+r/k; if(p.x+k*p.y>0.) p=vec2(p.x-k*p.y,-k*p.x-p.y)/2.; p.x-=clamp(p.x,-2.*r,0.); return -length(p)*sign(p.y);
}
float dots(vec2 p,float ang,float gs,out vec2 cc){ mat2 R=rot(ang); vec2 q=R*p/gs; vec2 id=floor(q)+.5; cc=(id*gs)*R; return length(q-id); }
void main(){
  vec2 p=vec2(gl_FragCoord.x,uRes.y-gl_FragCoord.y); float px=1.; vec3 col;
  float A[3]; A[0]=.2618; A[1]=1.309; A[2]=.7854;
  if(uStyle>=10){ // 紙
    col=uPaper;
    for(int i=0;i<3;i++){
      vec2 cc; float r=dots(p,A[i],uGs,cc); float d=sdS(i,p); vec2 l=lp(i,cc); float g=dot(l,normalize(vec2(.5,.86)))/max(uS[i].z,1.);
      float v=1.-uTone[i]*smoothstep(-.5,1.05,g); float rad=sqrt(v)*.74; float w=.75/uGs*1.4;
      float cov=clamp(.5-d,0.,1.)*mix(1.,smoothstep(rad+w,rad-w,r),step(.004,uTone[i]));
      col*=mix(vec3(1.),uC[i],cov);
    }
    o=vec4(col,1.); return;
  }
  vec2 q=(p-.5*uRes)/uRes.y; col=vec3(0.);
  if(uStyle==1){
    for(int i=0;i<3;i++){
      vec2 cc; float r=dots(p,A[i],uGs,cc); float d=sdS(i,cc)/uS[i].z; float v=smoothstep(.12,-.75,d)*(.55+.45*uEn)+exp(-abs(d)*9.)*(.18+.5*uBeat);
      float rad=sqrt(clamp(v,0.,1.))*.56, w=.9/uGs; col+=hue(uC[i],uHue)*smoothstep(rad+w,rad-w,r)*step(.05,rad)*(.3+.2*uBeat);
    }
    col*=mix(.55,1.,smoothstep(.75,.1,length(q*vec2(.7,1.))));
  } else if(uStyle==2){
    float y=q.y+.22; vec3 a=hue(uC[0],uHue), b=hue(uC[1],uHue);
    if(y>.002){ float z=.32/y; vec2 g=vec2(q.x*z*4.,z*3.+uT*1.2); vec2 f=abs(fract(g)-.5), w=fwidth(g); vec2 L=smoothstep(w*1.6,vec2(0.),.5-f); float fade=smoothstep(.0,.32,y); col=a*max(L.x,L.y)*fade*(.32+.3*uBeat); col+=b*exp(-y*22.)*(.25+.35*uBeat); }
    else { col=b*exp(y*9.)*(.22+.3*uBeat); }
  } else if(uStyle==3){
    for(int i=0;i<3;i++){ float f=fract(uT*.045+float(i)/3.), s=mix(9.,.6,f); vec2 g=q*s*2.4+float(i)*17.3; vec2 id=floor(g), c=fract(g)-.5; float h=h1(id+float(i)*7.); if(h>.8){ vec2 of=(vec2(h1(id+3.),h1(id+9.))-.5)*.7; float r=length(c-of), sz=.035+.05*fract(h*37.); col+=hue(uC[int(fract(h*91.)*3.)],uHue)*smoothstep(sz,0.,r)*smoothstep(0.,.25,f)*smoothstep(1.,.7,f)*(1.1+uBeat); } }
    col+=hue(uC[0],uHue)*.05*(1.-length(q));
  } else if(uStyle==4){
    for(int i=0;i<3;i++){ float fi=float(i); float y=q.y-.12-fi*.11-.05*sin(q.x*(3.+fi)+uT*(.5+fi*.22)+fi*2.)-.03*sin(q.x*7.+uT*.9+fi)-uBeat*.012*(3.-fi); vec2 cc; float r=dots(p,A[i],uGs,cc); vec2 qc=(cc-.5*uRes)/uRes.y; float yc=qc.y-.12-fi*.11-.05*sin(qc.x*(3.+fi)+uT*(.5+fi*.22)+fi*2.); float v=clamp(yc*3.2,0.,1.); col+=hue(uC[i],uHue)*(smoothstep(.004,.0,abs(y))*.7+smoothstep(sqrt(v)*.55+.06,sqrt(v)*.55,r)*step(0.,yc)*.26); }
  } else if(uStyle==5){
    vec2 s=uRes/uImgR; float k=max(s.x,s.y); vec2 uv=(p-.5*uRes)/(uImgR*k)+.5; col=hue(texture(uImg,uv).rgb,uHue)*(.85+.15*uBeat);
  }
  o=vec4(col*uBright*mix(.75,1.15,uEn),1.);
}`;

const STYLE = { plain: 0, print: 1, grid: 2, stars: 3, wave: 4, image: 5, paper: 10 };

export class Background {
  constructor(gl) { this.gl = gl; this.pr = program(gl, FULL_VS, FS, 'bg'); this.vao = gl.createVertexArray(); this.img = null; this.imgSrc = null; this.blank = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, this.blank); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255])); this.cur = null; }
  setImage(src) {
    if (this.imgSrc === src) return; this.imgSrc = src; this.img = null;
    if (!src) return;
    const im = new Image(); im.onload = () => {
      if (this.imgSrc !== src) return;
      const gl = this.gl, t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, im);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      this.img = { t, w: im.width, h: im.height };
    }; im.src = src;
  }
  draw(o) {
    const gl = this.gl, u = this.pr.u, st = STYLE[o.style] ?? 0;
    gl.disable(gl.BLEND); gl.useProgram(this.pr.p); gl.bindVertexArray(this.vao);
    gl.uniform2f(u.uRes, o.pw, o.ph); gl.uniform1f(u.uT, o.time); gl.uniform1f(u.uBeat, o.beat || 0); gl.uniform1f(u.uEn, o.energy ?? 0.5); gl.uniform1f(u.uBright, o.bright ?? 1); gl.uniform1f(u.uHue, ((o.hue || 0) * Math.PI) / 180);
    gl.uniform1i(u.uStyle, st === 5 && !this.img ? 0 : st); gl.uniform1f(u.uGs, (o.gs || 13) * o.dpr);
    const c = []; for (const h of o.colors) c.push(...(Array.isArray(h) ? h : hexRgb(h))); gl.uniform3fv(u.uC, c);
    const s = []; for (const q of o.shapes) s.push(q[0] * o.dpr, q[1] * o.dpr, q[2] * o.dpr, q[3]); gl.uniform4fv(u.uS, s);
    const t = o.tone || [0, 0, 0]; gl.uniform3f(u.uTone, t[0], t[1], t[2]); const pp = o.paper || [1, 1, 1]; gl.uniform3f(u.uPaper, pp[0], pp[1], pp[2]);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.img?.t || this.blank); gl.uniform1i(u.uImg, 0); gl.uniform2f(u.uImgR, this.img?.w || 1, this.img?.h || 1);
    gl.drawArrays(gl.TRIANGLES, 0, 3); gl.bindVertexArray(null); gl.enable(gl.BLEND);
  }
  /** 画面が変わっても滑らかにつながるよう、目標の配置へ寄せる。 */
  glide(target, dt, k = 7) {
    if (!this.cur) this.cur = target.map((s) => s.slice());
    const a = 1 - Math.exp(-dt * k);
    this.cur.forEach((s, i) => { for (let j = 0; j < 4; j++) s[j] = lerp(s[j], target[i][j], a); });
    return this.cur;
  }
}
/** プレイ中の ○□△ のゆっくりした漂い。 */
export function driftShapes(w, h, t, beat, cx = w / 2) {
  const m = Math.min(w, h), k = 1 + beat * 0.035;
  return [
    [cx - m * 0.42 + Math.sin(t * 0.11) * m * 0.08, h * 0.3 + Math.cos(t * 0.13) * m * 0.05, m * 0.4 * k, t * 0.05],
    [cx + m * 0.46 + Math.cos(t * 0.09) * m * 0.08, h * 0.34 + Math.sin(t * 0.12) * m * 0.06, m * 0.34 * k, 0.5 + t * 0.06],
    [cx + Math.sin(t * 0.07) * m * 0.12, h * 0.16 + Math.sin(t * 0.1) * m * 0.05, m * 0.4 * k, Math.sin(t * 0.05) * 0.5],
  ];
}
