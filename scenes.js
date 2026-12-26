// 背景の絵。1つの場面 = 1つの関数 vec3 scene(vec2 q)。q は画面中央が原点、高さが1、上が正。
// 使える値: uT 秒 / uBar 拍の通し番号 / uBeat 拍の直後に1→0 / uEn 盛り上がり / uC[3] 仕様の色 / uV レーンの奥の点 / uImg ジャケット

import { jellySheet } from './jelly.js';

export const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
uniform vec2 uRes,uV,uImgR; uniform float uT,uBeat,uBar,uEn; uniform vec3 uC[3]; uniform sampler2D uImg; out vec4 o;
#define PI 3.14159265
mat2 rot(float a){ float c=cos(a),s=sin(a); return mat2(c,-s,s,c); }
float h1(float n){ return fract(sin(n*127.1+3.7)*43758.5453); }
float h2(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float ns(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<4;i++){ s+=a*ns(p); p=rot(.5)*p*2.03; a*=.5; } return s; }
float box(vec2 p,vec2 b){ vec2 d=abs(p)-b; return length(max(d,0.))+min(max(d.x,d.y),0.); }
vec3 cyc(float t){ t=fract(t)*3.; return t<1.?mix(uC[0],uC[1],t):t<2.?mix(uC[1],uC[2],t-1.):mix(uC[2],uC[0],t-2.); }
vec3 stars(vec2 q,float d){ vec2 g=q*d,i=floor(g),f=fract(g)-.5; float h=h2(i); if(h<.86) return vec3(0.); vec2 c=(vec2(h2(i+3.1),h2(i+8.7))-.5)*.7; float r=length(f-c); return vec3(.8,.9,1.)*smoothstep(.09,.0,r)*(.35+.65*h2(i+1.7))*(.6+.4*sin(uT*(1.+h*3.)+h*40.)); }
`;
export const TAIL = `
void main(){ vec2 q=(gl_FragCoord.xy-.5*uRes)/uRes.y; o=vec4(max(scene(q),0.),1.); }`;

/** id: [名前, 解像度の倍率, 一言, GLSL, 使う絵を描く関数(なくてもよい。uImg に入る)] */
export const SCENES = {
  abyss: ['深い海', 0.62, 'くらげが泳ぐ、光の差す海', `
vec4 jl(vec2 q,float i,vec2 c,float r,float a,float ph){ vec2 p=rot(-a-.06*sin(uT*.35+ph))*(q-c)/r; float s=sin(uT*1.3+ph)*.03+uBeat*.045; p.x/=1.+s; p.y/=1.-s; float d=max(0.,-p.y); p.x+=(sin(d*2.1-uT*1.5+ph)+sin(uT*1.5-ph))*.1*smoothstep(.2,2.6,d);
 vec2 u=vec2(p.x*74./256.+.5,(128.-p.y*74.)/512.); if(u.x<.01||u.x>.99||u.y<.01||u.y>.99) return vec4(0.); return textureLod(uImg,vec2((u.x+i)*.25,u.y),max(0.,log2(74./(r*uRes.y)))); }
vec3 scene(vec2 q){
  float asp=uRes.x/uRes.y, d=q.y+.5; vec3 tint=mix(vec3(1.),uC[0]*1.7+.12,.22);
  vec3 c=mix(vec3(.008,.04,.12),vec3(.018,.13,.29),smoothstep(0.,.55,d)); c=mix(c,vec3(.045,.32,.47),smoothstep(.5,1.05,d)); c+=vec3(.2,.55,.62)*.42*exp(-dot((q-vec2(-.1,.62))*vec2(1.2,2.1),(q-vec2(-.1,.62))*vec2(1.2,2.1))*5.);
  float k=(q.x-(q.y-.75)*-.42)/(1.1-q.y), sh=pow(ns(vec2(k*6.,uT*.16)),2.)*.7+pow(ns(vec2(k*15.+3.,uT*.23)),2.6)*.6; c+=vec3(.32,.78,.86)*sh*pow(clamp(d,0.,1.),1.3)*(.3+.2*uBeat); c*=tint;
  c+=stars(q+vec2(0.,-uT*.006),13.)*.55;
  float w=clamp(asp*.36,.17,.9), pt=step(asp,1.), y0=mix(.1,.27,pt); vec2 a=vec2(-w,y0+.02*sin(uT*.31)), b=vec2(w*1.04,y0+.1+.018*sin(uT*.27+2.)), e=vec2(-w*.52,y0+.255+.012*sin(uT*.4+4.)), g=vec2(w*.58,y0+.29+.012*sin(uT*.36+1.)); float R=mix(.125,.075,pt);
  vec4 s=jl(q,3.,g,R*.27,.2,4.); c=c*(1.-s.a*.6)+s.rgb*.6; s=jl(q,2.,e,R*.36,-.25,2.); c=c*(1.-s.a*.7)+s.rgb*.7;
  c+=vec3(.16,.5,.95)*(.3+.3*uBeat)*exp(-dot(q-b,q-b)/(R*R*1.9)); s=jl(q,1.,b,R*.8,.24,3.); c=c*(1.-s.a*.9)+s.rgb*.9;
  c+=vec3(.95,.28,.68)*(.3+.34*uBeat)*exp(-dot(q-a,q-a)/(R*R*2.6)); s=jl(q,0.,a,R,-.34,0.); c=c*(1.-s.a*.94)+s.rgb*.94;
  for(int L=0;L<2;L++){ float fl=float(L), sc=4.+fl*3.5; vec2 h=q*sc; float col=floor(h.x), z=h1(col+fl*31.); h.y-=uT*(.3+.45*z)+z*9.; h.x+=.14*sin(h.y*1.9+z*20.); vec2 id=vec2(col,floor(h.y)), f=vec2(fract(h.x)-.5,fract(h.y)-.5); float n=h2(id); if(n>.7){ float Q=.05+.12*fract(n*13.), r=length(f); c+=vec3(.7,.93,1.)*(smoothstep(Q,Q-.035,r)*smoothstep(Q-.08,Q-.02,r)*.5+smoothstep(.035,.0,length(f-vec2(-.4,.4)*Q))*.7)*(1.-fl*.25); } }
  return c;
}`, jellySheet],
  gate: ['光のゲート', 0.8, '拍ごとに輪をくぐって進む', `
vec3 scene(vec2 q){
  vec2 p=q-uV; float r=length(p)+1e-4, a=atan(p.y,p.x); vec3 c=mix(uC[0],uC[1],.35)*.16*exp(-r*2.4)+uC[1]*.05*exp(-r*7.);
  float k=a*13.5, id=floor(k), s=h1(id), z=.16/r+uT*(.35+s*.5)+uBar*.12, f=fract(z*.6+s*7.);
  c+=mix(uC[0],vec3(1.),.35)*step(.62,s)*smoothstep(.5,.12,abs(fract(k)-.5))*smoothstep(0.,.05,f)*smoothstep(.34,.05,f)*smoothstep(.1,.75,r)*.5;
  float ph=uBar*.5, fr=fract(ph), n0=floor(ph);
  for(int i=0;i<10;i++){
    float t=float(i)+1.-fr, n=float(i)+n0, zz=t*.5, R=.46/zz; vec2 g=rot(n*.2618+uT*.06*(mod(n,2.)*2.-1.))*p; float m=mod(n,3.), d;
    if(m<.5) d=length(g)-R; else if(m<1.5){ vec2 u=abs(g); d=max(u.x*.866+u.y*.5,u.y)-R*.92; } else { vec2 u=abs(g); d=max(u.x,u.y)-R*.86; }
    float ad=abs(d), w=.0030/zz+.0006, fd=smoothstep(10.,5.5,t)*smoothstep(0.,.35,t); vec3 cc=m<.5?uC[0]:m<1.5?uC[1]:uC[2];
    float seg=smoothstep(.0,.08,abs(fract(atan(g.y,g.x)*6./PI+n*.5)-.5)-.12);
    c+=cc*fd*(smoothstep(w*1.6,w*.4,ad)*(.55+.45*seg)+.24*exp(-ad/(w*9.))+smoothstep(w*.9,w*.3,abs(ad-w*6.))*.5*seg)*(.55+.9*uBeat*smoothstep(2.2,.4,t)+.35*uEn);
  }
  return c;
}`],
  city: ['夜の街', 1, 'ビルの谷間を走り抜ける', `
vec4 wall(float side,float W,float z,float y,float t){
  float L=2.6+W*.5, id=floor(z/L), f=fract(z/L), s=h2(vec2(id,side*7.+W*3.)), H=1.1+W*.55+3.6*s*s; if(y>H||f<.07) return vec4(0.);
  vec3 c=mix(vec3(.010,.014,.036),mix(uC[0],uC[1],s)*.10,.45)*(.45+.9*f)*(1.+.5*smoothstep(H-1.6,H,y)); vec2 g=vec2(f*L*(3.2+floor(s*4.)),y*(4.+floor(fract(s*7.)*3.))), gi=floor(g), gf=fract(g); float lit=h2(gi+vec2(id*13.,side*5.)), fl=h2(vec2(gi.y,id*3.));
  float fw=clamp(t*.045,.03,.5), win=smoothstep(.2-fw,.2+fw,gf.x)*smoothstep(.8+fw,.8-fw,gf.x)*smoothstep(.3-fw,.3+fw,gf.y)*smoothstep(.78+fw,.78-fw,gf.y);
  vec3 wc=mix(vec3(1.,.74,.42),vec3(.62,.82,1.),step(.5,fract(s*13.))); c+=wc*win*(step(.5,lit)*.6+step(.74,fl)*.4)*(.4+.6*fract(lit*31.))*step(y,H-.18)*step(.09,f)*step(f,.97);
  if(s>.34){ float sx=.16+.5*fract(s*23.), a=abs(f-sx)*L, y0=H*(.35+.3*fract(s*5.)), hh=.55+.5*fract(s*17.), d=max(a-.17,abs(y-y0)-hh); vec3 sc=cyc(s*5.); float seg=step(.28,fract((y-y0)*3.4)); c=mix(c,sc*(.16+.95*seg*(.65+.6*uBeat)),smoothstep(.02,-.02,d)); c+=sc*.55*exp(-max(d,0.)*5.5)*(.6+.6*uBeat); }
  c+=mix(uC[0],uC[1],step(.5,fract(s*3.)))*(exp(-abs(y-H+.03)*26.)*step(.4,s)*1.1+exp(-f*L*24.)*step(.7,s)*.8); return vec4(c,1.);
}
vec3 scene(vec2 q){
  vec2 p=q-uV; float cam=.5, F=.74, sp=uT*3.; vec3 hz=mix(uC[1],vec3(.16,.12,.42),.45), sky=mix(hz*.62,vec3(.006,.008,.036),smoothstep(-.03,.5,p.y))+stars(q,34.)*smoothstep(.1,.5,p.y)*.7;
  for(int i=0;i<2;i++){ float fi=float(i), a=sin(uT*.23+fi*2.4)*.5+(fi-.5)*.9; vec2 d=vec2(sin(a),cos(a)), r=p-vec2((fi-.5)*.5,-.02); float l=dot(r,d), w=abs(r.x*d.y-r.y*d.x); sky+=mix(uC[0],vec3(1.),.4)*smoothstep(.012+l*.05,.0,w)*step(0.,l)*exp(-l*2.6)*.35; }
  vec3 c=sky; float ax=abs(p.x)+1e-4, sd=sign(p.x), up=p.y<0.?-1.:1.; bool hit=false; float ht=0.;
  for(int i=0;i<3;i++){ float W=i==0?1.5:i==1?3.1:5.4, t=W/ax, y=cam+p.y*t, z=F*t+sp; float ay=abs(y); if(y<0.) z+=(ns(vec2(z*5.,ay*26.))-.5)*.3; vec4 b=wall(sd,W,z,ay,t); if(b.a>.5){ c=mix(hz*.5,b.rgb,exp(-t*.07)); hit=true; ht=y; break; } }
  if(p.y<0.){ float t=-cam/p.y, x=p.x*t, z=F*t+sp, fd=exp(-t*.075), wet=.35+.3*ns(vec2(x*3.,z*1.3)); if(!hit||ht<0.||abs(x)<1.5){ c=c*wet*(hit&&ht<0.?1.:.35)+vec3(.004,.006,.014);
      for(int k=0;k<4;k++){ float kk=float(k), xx=k<2?-.55-kk*.42:.55+(kk-2.)*.42; vec3 lc=k<2?vec3(1.,.93,.8):uC[1]; float run=fract(z*.085+uT*(k<2?1.3+kk*.3:-.3-.2*kk)+kk*.37); c+=lc*(exp(-abs(x-xx)*34.)+.18*exp(-abs(x-xx)*7.))*smoothstep(.5,.0,run)*fd*1.5; }
      c+=vec3(.8)*smoothstep(.03,.012,abs(x))*step(.5,fract(z*.5))*fd*.35; } }
  return c*(1.+.2*uBeat);
}`],
  stage: ['ライブ会場', 0.6, '照明とペンライトが拍に合わせて動く', `
float beam(vec2 q,vec2 og,float a,float w){ vec2 d=vec2(sin(a),-cos(a)), r=q-og; float l=dot(r,d), s=abs(r.x*d.y-r.y*d.x), k=w+max(l,0.)*.085; return exp(-s*s/(k*k)*2.2)*smoothstep(-.01,.05,l)*exp(-l*1.05); }
vec3 scene(vec2 q){
  float b4=floor(uBar/4.), asp=uRes.x/uRes.y; vec3 c=mix(vec3(.01,.012,.035),uC[0]*.12,smoothstep(-.4,.5,q.y)*.7); float hz=.55+.45*fbm(q*2.4+vec2(uT*.12,-uT*.05));
  for(int i=0;i<8;i++){ float fi=float(i), x=(fi-3.5)/3.5*asp*.52, m=h1(b4+fi*.31), sw=sin(uBar*PI*.25+fi*(m>.5?.9:1.7))*.55; c+=cyc(fi*.21+b4*.17)*beam(q,vec2(x,.6),sw-x*.35,.012)*(.5+.75*uBeat+.35*uEn)*hz; }
  for(int i=0;i<4;i++){ float fi=float(i), sg=i<2?-1.:1., x=sg*asp*(.56-.12*mod(fi,2.)); c+=cyc(.5+fi*.13)*beam(vec2(q.x,-q.y),vec2(x,.5),-sg*(.35+.25*sin(uBar*PI*.5+fi)),.01)*.55*hz; }
  vec2 l=q-vec2(0.,uV.y+.02); float md=max(abs(l.x)/.7,abs(l.y)/.2);
  if(md<1.){ vec2 g=l*62., gi=floor(g)+.5, gf=fract(g)-.5; vec2 u=gi/62.; float r=length(u*vec2(1.,1.4)), wv=sin(r*34.-uBar*PI*2.)*.5+.5, eq=step(abs(u.y),.17*ns(vec2(gi.x*.35,floor(uBar*4.)*.7))+.01); float v=mix(wv*smoothstep(.72,.1,r),eq,step(.5,fract(uBar/16.))); c=mix(c,cyc(r*1.2-uBar*.06)*v*(1.1+.6*uBeat),smoothstep(.42,.25,length(gf))*.72); }
  c+=vec3(1.)*exp(-abs(q.y-.6)*60.)*.4;
  for(int L=0;L<3;L++){ float fl=float(L), sc=26.-fl*7., y0=-.33-fl*.07; vec2 g=vec2(q.x*sc+fl*3.3,0.); float id=floor(g.x), h=h2(vec2(id,fl)), sway=sin(uBar*PI+h*1.2)*.22; float base=y0+h*.05+abs(sin(uBar*PI))*.012; vec2 f=vec2(fract(g.x)-.5-sway*(q.y-base)*9.,(q.y-base)*sc); float d=box(f-vec2(0.,.6),vec2(.055,.5)); vec3 pc=cyc(h*.9+fl*.2); c+=(pc*exp(-max(d,0.)*7.)*.55+mix(pc,vec3(1.),.6)*smoothstep(.05,-.03,d))*step(.25,h)*(.7-.1*fl); float hd=length(vec2(fract(g.x)-.5,(q.y-base+.03)*sc*.9)); c*=1.-.8*smoothstep(.36,.3,hd)*step(q.y,base+.04); }
  return c;
}`],
  stars: ['星の海', 1, '星のあいだを進む', `
vec3 scene(vec2 q){
  vec2 p=q-uV; float n=fbm(p*1.7+vec2(uT*.02,3.)), m=fbm(rot(.8)*p*2.6+vec2(9.,-uT*.03)+n); vec3 c=vec3(.004,.006,.022)+uC[0]*pow(n,3.)*.75*smoothstep(.2,.9,m)+uC[1]*pow(m,3.5)*.65;
  c+=stars(q,60.)*.5;
  for(int i=0;i<5;i++){ float f=fract(uT*.05+uBar*.012+float(i)/5.), s=mix(12.,.7,f); vec2 g=p*s*2.2+float(i)*17.3, id=floor(g), l=fract(g)-.5; float h=h2(id+float(i)*7.); if(h>.8){ vec2 of=(vec2(h2(id+3.),h2(id+9.))-.5)*.6, d=l-of; vec2 u=normalize(p+1e-4); float al=dot(d,u), pe=abs(d.x*u.y-d.y*u.x), st=.03+.16*uBeat*f; float r=length(vec2(max(abs(al)-st,0.),pe)), sz=.02+.045*fract(h*37.); float sp=exp(-abs(d.x)*34.)*exp(-abs(d.y)*150.)+exp(-abs(d.y)*34.)*exp(-abs(d.x)*150.); c+=mix(vec3(1.),cyc(h*7.),.55)*(smoothstep(sz,0.,r)*1.5+sp*.7*step(.93,h))*smoothstep(0.,.3,f)*smoothstep(1.,.75,f); } }
  return c;
}`],
  aurora: ['オーロラ', 0.55, '湖の上に光のカーテン', `
vec3 sky(vec2 q){
  vec3 c=mix(vec3(.01,.03,.07),vec3(.002,.004,.02),smoothstep(-.2,.5,q.y))+stars(q,46.)*.8*smoothstep(-.15,.2,q.y);
  for(int i=0;i<4;i++){ float fi=float(i), yb=-.06+fi*.055+.1*sin(q.x*(1.7+fi*.4)+fi*2.1+uT*.13)+.045*sin(q.x*4.7-uT*.21+fi*4.), y=q.y-yb, ray=ns(vec2(q.x*(21.+fi*6.)+sin(q.y*2.+fi)*1.5,uT*.55+fi*9.)), fo=ns(vec2(q.x*2.2-uT*.1,fi*5.+uT*.07)); float v=smoothstep(-.012,.014,y)*exp(-max(y,0.)*(4.6-fi*.5))*(.35+.85*ray)*(.25+1.1*fo); c+=mix(mix(uC[0],vec3(.6,1.,.8),.35),uC[1],smoothstep(.02,.34,y))*v*(.42+.22*uBeat+.25*uEn); }
  return c;
}
vec3 scene(vec2 q){
  float wy=-.2; vec2 s=q; float rp=0.; if(q.y<wy){ float d=wy-q.y; s=vec2(q.x+(ns(vec2(q.x*9.,d*90.-uT*1.4))-.5)*.05*(1.+d*5.),wy+d*(1.+.5*d)); rp=1.; }
  vec3 c=sky(s); float r1=wy+.05+.13*fbm(vec2(s.x*2.1+4.,1.)), r2=wy+.015+.075*fbm(vec2(s.x*4.3,7.)); c=mix(c,vec3(.012,.03,.055),smoothstep(r1+.004,r1-.004,s.y)); c=mix(c,vec3(.003,.009,.02),smoothstep(r2+.003,r2-.003,s.y));
  if(rp>.5) c=c*.55+uC[0]*.02; c+=uC[0]*.10*exp(-abs(q.y-wy)*30.); return c;
}`],
  water: ['水の中', 0.55, '光の差す海の底', `
float web(vec2 p){ float a=1.-abs(2.*ns(p+uT*.23)-1.), b=1.-abs(2.*ns(rot(1.1)*p*1.25-uT*.19)-1.); return pow(a*b,5.); }
vec3 scene(vec2 q){
  float d=q.y+.5; vec3 deep=mix(vec3(.0,.02,.06),uC[0]*.1,.4), c=mix(deep,mix(uC[0],vec3(.2,.8,.9),.45)*.42,pow(clamp(d,0.,1.),1.7));
  float k=(q.x-(q.y-.75)*-.42)/(1.1-q.y), sh=pow(ns(vec2(k*7.,uT*.22)),2.)*.8+pow(ns(vec2(k*17.+3.,uT*.31)),2.5)*.7; c+=mix(uC[0],vec3(.8,1.,1.),.55)*sh*pow(clamp(d,0.,1.),1.4)*(.42+.2*uBeat);
  c+=vec3(.75,1.,1.)*web(vec2(q.x/(1.25-q.y)*8.,1./(1.25-q.y)*5.))*smoothstep(.0,.55,q.y)*.9;
  float fl=-.36+.05*fbm(vec2(q.x*3.,2.)); if(q.y<fl){ float z=.2/(fl-q.y+.06); c=mix(deep*1.2,mix(uC[0],vec3(.4,.9,.9),.4)*.3,.5)+web(vec2(q.x*z*5.,z*4.))*uC[0]*.5; c*=smoothstep(3.4,.6,z)*.8+.2; }
  for(int L=0;L<4;L++){ float fl2=float(L), sc=4.+fl2*3.; vec2 g=q*sc; float col=floor(g.x), s=h1(col+fl2*31.); g.y-=uT*(.35+.5*s)*(1.+.15*fl2)+s*9.; g.x+=.16*sin(g.y*1.9+s*20.); vec2 id=vec2(col,floor(g.y)), f=vec2(fract(g.x)-.5,fract(g.y)-.5); float h=h2(id); if(h>.66){ float R=.07+.17*fract(h*13.), r=length(f); c+=mix(uC[0],vec3(1.),.6)*(smoothstep(R,R-.05,r)*smoothstep(R-.13,R,r)*.55+smoothstep(.04,.0,length(f-vec2(-.35,.35)*R))*.9)*(1.-fl2*.18); } }
  return c;
}`],
  kaleido: ['万華鏡', 0.7, '結晶が開いては閉じる', `
vec3 scene(vec2 q){
  vec2 p=(q-uV*.55)*(1.02-.03*uBeat); float r=length(p), a=atan(p.y,p.x)+uT*.045, n=8.; a=abs(mod(a,2.*PI/n)-PI/n); vec2 z=r*vec2(cos(a),sin(a)); vec3 c=vec3(0.); float s=1., g=9.; float w=uT*.11+floor(uBar/8.)*.35+smoothstep(0.,1.,fract(uBar/8.)*8.)*.35;
  for(int i=0;i<5;i++){ z=abs(z)-vec2(.21+.035*sin(w+float(i)),.115+.03*cos(w*.8)); z=rot(.72+.12*sin(w*.6+float(i)*.7))*z*1.36; s*=1.36; float d=abs(max(z.x,z.y))/s; g=min(g,d); vec2 id=sign(z); c+=cyc(float(i)*.19+r*.6-uT*.03+id.x*.08)*.12*step(0.,z.x*z.y)*(.6+.5*sin(float(i)*2.+w*3.)); c+=cyc(float(i)*.23+uT*.05)*(.0024/(d+.0024))*(.8+.6*uBeat)*exp(-float(i)*.18); }
  c*=smoothstep(1.9,.3,r)*(.8+.35*uEn); c+=mix(uC[2],vec3(1.),.4)*exp(-r*11.)*(.35+.6*uBeat); return c;
}`],
  eq: ['音の壁', 0.85, '両側の壁が音量計になる', `
float lv(float id,float s){ float t=uBar*4., k=floor(t), f=fract(t); float a=h2(vec2(id*1.7+s,k)), b=h2(vec2(id*1.7+s,k+1.)); float e=.35+.65*ns(vec2(id*.23,uBar*.25+s)); return mix(a,b,f*f)*e*(.62+.5*uEn)+.16*uBeat; }
vec3 scene(vec2 q){
  vec2 p=q-uV; float W=1., cam=.55, F=.8, ax=abs(p.x)+1e-4, t=W/ax, y=cam+p.y*t, z=F*t+uT*1.1, sd=sign(p.x); vec3 c=mix(uC[0],uC[1],.5)*.12*exp(-length(p)*3.)+vec3(.004,.005,.016); float ay=abs(y), fd=exp(-t*.075);
  if(ay<3.4&&t<40.){ float g=z*1.5, id=floor(g), f=fract(g), l=lv(id,sd*50.)*2.9, sg=ay*5.2, si=floor(sg), sf=fract(sg), fw=clamp(t*.05,.01,.5); float m=smoothstep(.12-fw*.3,.12+fw,f)*smoothstep(.88+fw*.3,.88-fw,f)*smoothstep(.16-fw*.3,.16+fw,sf)*smoothstep(.84+fw*.3,.84-fw,sf); float h=(si+.5)/5.2, on=step(h,l), pk=step(abs(h-l-.35),.12); vec3 lc=mix(uC[0],uC[1],clamp(h/2.2,0.,1.)); lc=mix(lc,uC[2],smoothstep(1.7,2.3,h)); vec3 w=lc*m*(on*(.75+.5*uBeat)+pk*.9+.035); c+=w*fd*(y<0.?.3:1.); }
  if(p.y<0.){ float tf=-cam/p.y, x=p.x*tf; if(abs(x)<W){ float zz=F*tf+uT*1.1; vec2 e=abs(fract(vec2(x*3.,zz*1.5))-.5); c+=uC[0]*(smoothstep(.47,.5,e.x)+smoothstep(.46,.5,e.y))*.12*exp(-tf*.12)*(1.+uBeat); } }
  return c;
}`],
  rain: ['雨のネオン', 0.8, '濡れた窓ごしの街明かり', `
vec3 bok(vec2 q){ vec3 c=mix(mix(uC[1],vec3(.2,.1,.4),.5)*.16,vec3(.008,.014,.05),smoothstep(-.5,.35,q.y)); float asp=uRes.x/uRes.y; for(int i=0;i<22;i++){ float fi=float(i), h=h1(fi*3.1), k=h1(fi*7.7); vec2 p=vec2((h-.5)*asp*1.3+sin(uT*.05+fi)*.03,mix(-.38,.2,k*k)+.12*h1(fi*2.2)); float R=.04+.075*h1(fi*1.9), d=length(q-p); float v=smoothstep(R,R*.88,d)*(.5+.5*smoothstep(0.,R,d)); c+=cyc(fi*.17+.05)*(v*(.22+.3*h1(fi*5.3))+.05*exp(-d*7.))*(1.+uBeat*.8*step(.5,h1(fi*9.))); } return c; }
vec3 drop(vec2 q,float sc,float sp){
  vec2 k=vec2(sc,sc*.32), g=q*k; float col=floor(g.x), s=h1(col*1.31+sc), t=uT*sp*(.35+s)+s*13.; g.y+=t+.12*sin(t*5.); vec2 id=vec2(col,floor(g.y)), f=vec2(fract(g.x)-.5,fract(g.y)); float h=h2(id); if(h<.35) return vec3(0.);
  float yy=.22+.35*h, x=(h-.5)*.4+sin((f.y-yy)*11.+h*30.)*.045*smoothstep(yy,1.,f.y); vec2 d=vec2(f.x-x,(f.y-yy)*k.x/k.y); d.y*=d.y>0.?.62:1.; float R=.13+.13*fract(h*7.), r=length(d)/R; float m=smoothstep(1.,.86,r), tr=smoothstep(R*.55,R*.3,abs(f.x-x))*step(yy,f.y)*smoothstep(.98,yy,f.y)*(1.-m); return vec3((d/R)*m+vec2((f.x-x)/R*.8,0.)*tr,max(m,tr*.7));
}
vec3 scene(vec2 q){
  vec3 a=drop(q,7.,.45), b=drop(q+3.7,13.,.3); if(a.z>.02) b=vec3(0.); vec2 g=q*30., i=floor(g), f=fract(g)-.5; float h=h2(i); vec2 dc=f-(vec2(h2(i+2.),h2(i+5.))-.5)*.5; float R=.12+.14*fract(h*9.), r=length(dc)/R, dm=smoothstep(1.,.8,r)*step(.58,h)*(1.-min(1.,a.z+b.z)); vec2 n=a.xy+b.xy+dc/R*dm; float wet=max(max(a.z,b.z),dm);
  vec3 c=bok(q-n*.26)*(1.+wet*.55); float rm=dot(n,vec2(-.55,.83)); c+=vec3(.85,.94,1.)*smoothstep(.55,.95,rm)*.6*wet; c*=1.-.45*smoothstep(.5,1.,-rm)*wet; return c;
}`],
  jacket: ['ジャケット', 0.7, '曲のジャケットが割れて舞う', `
vec3 im(vec2 u,float l){ return textureLod(uImg,vec2(u.x,1.-u.y),l).rgb; }
vec3 bl(vec2 u){ vec3 c=vec3(0.); for(int i=0;i<8;i++){ float a=float(i)*PI/4.+.4; c+=im(u+vec2(cos(a),sin(a))*.09,5.); } return c/8.; }
vec3 scene(vec2 q){
  float asp=uRes.x/uRes.y; vec2 u=q/max(asp,1.)*.86+.5; vec3 c=bl(u+.02*vec2(sin(uT*.13),cos(uT*.11)))*(.62+.12*uBeat); float vg=smoothstep(1.1,.15,length(q*vec2(.75,1.)));
  c*=.35+.65*vg;
  for(int L=0;L<3;L++){ float fl=float(L), sc=2.1+fl*1.5; vec2 g=rot(.18+fl*.7)*q*sc+vec2(uT*(.05+.03*fl),uT*(.07+.02*fl))+fl*11.; vec2 id=floor(g), f=fract(g)-.5; float h=h2(id+fl*9.); if(h>.63){ vec2 e=rot(uT*(.25+h)*(h>.8?1.:-1.)+h*30.)*(f-(vec2(h2(id+1.),h2(id+4.))-.5)*.3); float ti=.35+.65*abs(cos(uT*(.5+h)+h*9.)); e.x/=ti; float R=.13+.13*fract(h*23.), d=max(dot(e,vec2(0.,-1.)),max(dot(e,vec2(.866,.5)),dot(e,vec2(-.866,.5))))-R*.55; float ed=smoothstep(.0,-.012*sc*.5,d); vec3 s=im(fract(vec2(.2+.6*h2(id+7.),.2+.6*h2(id+2.))+e*.55),1.5)*(1.15+.6*ti*uBeat); c=mix(c,s,ed*.88*(1.-fl*.22)); c+=mix(s,vec3(1.),.6)*smoothstep(.022,.0,abs(d+.004))*.6; } }
  return c;
}`],
  wire: ['光の地平', 1, '拍に合わせて山並みが波打つ', `
vec3 scene(vec2 q){
  vec2 v=uV; vec3 c=mix(mix(uC[1],vec3(.15,.1,.4),.5)*.42,vec3(.004,.006,.03),smoothstep(-.05,.55,q.y-v.y)); c+=stars(q,40.)*smoothstep(.0,.3,q.y-v.y); vec2 mp=q-v-vec2(0.,.12); float mr=length(mp); c+=mix(uC[2],vec3(1.),.3)*(smoothstep(.0035,.0,abs(mr-.2))*.9+smoothstep(.002,.0,abs(mr-.215))*.5+.16*exp(-mr*5.));
  float sp=uT*.9, fr=fract(sp), n0=floor(sp); vec3 ln=vec3(0.); float hid=0.;
  for(int i=0;i<26;i++){ float z=.62+(float(i)+1.-fr)*.36, id=float(i)+n0, x=(q.x-v.x)*z; float side=smoothstep(.55,1.9,abs(x)), h=(pow(ns(vec2(x*1.7+3.,id*.42)),2.)*1.35+.12*ns(vec2(x*6.,id)))*side*(.62+.3*sin(uBar*PI*.5+id*.4)+.25*uBeat); float y=v.y+(-.42+h*.5)/z; float d=q.y-y, w=.0016+.0012/z; vec3 lc=mix(uC[0],uC[1],clamp(h*1.1,0.,1.)); float fd=exp(-z*.16); ln+=lc*(smoothstep(w*1.5,w*.3,abs(d))+.10*exp(-abs(d)*90.))*fd*(1.-hid)*(.8+.6*uBeat*step(fract(id*.25),.1)); if(d<0.){ hid=1.; } }
  return mix(c,vec3(.004,.005,.018),hid*.94)+ln;
}`],
  petals: ['夜桜', 0.9, '月明かりに花びらが舞う', `
vec3 pet(vec2 q,float sc,float sp,float sd){
  vec2 g=q*sc+vec2(uT*.4*sp+.3*sin(uT*.4+q.y*3.+sd),uT*sp)+sd, id=floor(g), f=fract(g)-.5; float h=h2(id+sd); if(h<.55) return vec3(0.);
  float a=uT*(.5+h)*(h>.78?1.:-1.)+h*40.; vec2 p=rot(a)*(f-(vec2(h2(id+1.3),h2(id+6.1))-.5)*.42); float tw=.38+.62*abs(sin(uT*(1.1+h)+h*20.)), R=.17+.10*fract(h*19.); p.y/=tw; p/=R;
  float w=.72*sqrt(max(0.,1.-p.x*p.x))*(.72+.34*p.x), d=abs(p.y)-w; d=max(d,.2-length((p-vec2(1.02,0.))*vec2(1.,1.5))); if(abs(p.x)>1.) d=1.; float k=1.3*sc/(uRes.y*R*tw)+.01, m=smoothstep(k,-k,d); return vec3(m,(.45+.55*tw)*(.72+.28*p.x)*(1.-.25*exp(-abs(p.y)*22.)),h);
}
vec3 scene(vec2 q){
  float asp=uRes.x/uRes.y; vec3 c=mix(mix(uC[1],vec3(.2,.05,.3),.6)*.26,vec3(.008,.014,.052),smoothstep(-.5,.35,q.y)); vec2 mp=q-vec2(asp*.3,.25); float mr=length(mp); c+=stars(q,40.)*.5*smoothstep(-.1,.3,q.y)*smoothstep(.1,.3,mr);
  c+=vec3(1.,.94,.8)*(smoothstep(.094,.088,mr)*(.72+.34*fbm(mp*16.+3.))+.22*exp(-mr*4.5)); float cl=fbm(vec2(q.x*2.+uT*.03,q.y*5.)); c+=mix(uC[1],vec3(.7,.6,.9),.6)*smoothstep(.45,.85,cl)*.2*(1.-smoothstep(.3,.0,abs(q.y-.2))*.3);
  for(int i=0;i<8;i++){ float fi=float(i), x=(h1(fi*2.3)-.5)*asp*1.15, y=-.4+.1*h1(fi*5.1); float d=length((q-vec2(x,y))*vec2(1.,.82)); vec3 lc=mix(vec3(1.,.52,.22),uC[1],.25*fract(fi*.5)*2.); c+=lc*(smoothstep(.042,.030,d)*.5+.16*exp(-d*11.))*(.75+.4*uBeat); }
  vec3 pk=mix(vec3(1.,.66,.80),uC[1],.18); for(int L=0;L<4;L++){ float fl=float(L); vec3 p=pet(q,8.5-fl*2.1,.42+fl*.16,fl*13.7+2.); c=mix(c,mix(pk*.42,vec3(1.,.90,.94),p.y),p.x*(.55+.13*fl)); }
  return c;
}`],
  glitch: ['ノイズ', 0.8, '映像が乱れて走る', `
float cell(vec2 q,float ch){ float row=floor(q.y*24.), t=floor(uBar*2.), sp=(h1(row*1.7)-.5)*1.8, burst=step(.7,h2(vec2(row,t)))*uBeat; float x=q.x+(h2(vec2(row,t+3.))-.5)*burst*.45+ch*(.005+.03*burst)+uT*sp*.12; float w=2.+floor(h1(row*3.1)*13.); vec2 id=vec2(floor(x*w),row); float h=h2(id+7.), f=fract(x*w), e=step(.05,f)*step(.16,fract(q.y*24.)); float on=step(.62,h)*step(.2,h1(row*9.)), txt=step(.45,h2(vec2(floor(x*w*9.),floor(q.y*24.*5.)+row*3.))); return on*e*mix(1.,txt,step(.82,h))*(.25+.75*fract(h*51.)); }
vec3 scene(vec2 q){
  vec2 p=q-uV; vec3 c=vec3(cell(q,-1.),cell(q,0.),cell(q,1.)), tint=cyc(floor(q.y*24.)*.071+floor(uBar/4.)*.2); float dk=smoothstep(.0,.7,length(p*vec2(.8,1.))); c=c*mix(tint,vec3(1.),.22)*dk*1.05; c+=mix(uC[0],uC[1],.5+q.y)*.09;
  float sw=fract(q.y*.7+uT*.16); c+=uC[1]*smoothstep(.08,0.,sw)*.4; float bk=floor(uBar), bx=(h1(bk*1.9)-.5)*1.6, by=(h1(bk*4.3)-.5)*.8; float bd=box(q-vec2(bx,by),vec2(.12+.2*h1(bk),.012+.05*h1(bk*7.))); c=mix(c,vec3(1.)-c*.6,step(bd,0.)*step(.25,uBeat)*.85); c*=.8+.2*sin(gl_FragCoord.y*PI*.5); c+=(h2(gl_FragCoord.xy+fract(uT)*91.)-.5)*.06; return c;
}`],
  atlas: ['星図', 1, '回る星図と星座線', `
float cir(float r,float R,float w){ return smoothstep(w,w*.3,abs(r-R)); }
vec3 scene(vec2 q){
  vec2 ce=vec2(uV.x*.5,uV.y+.03), p=q-ce; float r=length(p), a=atan(p.y,p.x), px=1.3/uRes.y; vec3 br=mix(uC[2],vec3(.93,.83,.62),.55), c=mix(uC[0],vec3(.05,.28,.34),.6)*(.13+.16*exp(-r*2.))*(.8+.35*fbm(q*3.+uT*.015)); c+=stars(q,38.)*.65+stars(q+9.,21.)*.6;
  float ln=0.; for(int i=0;i<5;i++){ float R=.17+float(i)*.135; ln+=cir(r,R,px*1.1)*(i==2?.75:.32); }
  float A=a+uT*.018, B=a-uT*.03; float tk=fract(A*180./PI/3.), t10=fract(A*180./PI/15.); ln+=step(abs(tk-.5),.035/r*.4)*step(.44,r)*step(r,.452)*.75; ln+=step(abs(t10-.5),.012/r*.25)*step(.44,r)*step(r,.466); float tb=fract(B*180./PI/7.5); ln+=step(abs(tb-.5),.02/r*.2)*step(.698,r)*step(r,.71)*.8;
  float sp=abs(fract(A*6./PI+.5)-.5)*PI/6.*r; ln+=smoothstep(px,px*.3,sp)*.16*step(.17,r)*step(r,.71);
  vec2 e=rot(.4+uT*.01)*p-vec2(.09,.03); ln+=cir(length(e),.34,px*1.2)*.4;
  vec2 g=rot(uT*.018)*p*5.5, id=floor(g); vec2 pts[9]; int n=0; float co=0., sd=0.; for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 k=id+vec2(x,y); pts[n]=k+.5+(vec2(h2(k),h2(k+5.))-.5)*.72-g; n++; }
  for(int i=0;i<9;i++){ vec2 k=id+vec2(i%3-1,i/3-1); float h=h2(k+11.), R=.035+.07*h*h; float d=length(pts[i]); sd+=smoothstep(R,R*.35,d)*(.6+.4*sin(uT*2.*h+h*30.))+.12*exp(-d*9.)*h; if(i!=4&&h2(k*3.+id)>.0){ float lk=h2(min(k,id)*1.7+max(k,id)*.9); if(lk>.6){ vec2 A0=pts[4],B0=pts[i],ab=B0-A0; float t=clamp(dot(-A0,ab)/dot(ab,ab),.12,.88); co=max(co,smoothstep(.02,.006,length(A0+ab*t))); } } }
  c+=br*(ln*(.75+.5*uBeat)+co*.5)+mix(vec3(1.,.97,.9),br,.2)*sd*(1.+.6*uBeat); return c;
}`],
  shape: ['網点の図形', 0.8, '○□△がゆっくり漂う', `
float dts(vec2 p,float an,float gs,out vec2 cc){ mat2 R=rot(an); vec2 q=R*p/gs, id=floor(q)+.5; cc=(id*gs)*R; return length(q-id); }
vec3 scene(vec2 q){
  vec3 c=vec3(0.); float gs=.032, k=1.+uBeat*.035; for(int i=0;i<3;i++){ float fi=float(i); vec2 ce=i==0?vec2(-.42+sin(uT*.11)*.08,.2+cos(uT*.13)*.05):i==1?vec2(.46+cos(uT*.09)*.08,.16+sin(uT*.12)*.06):vec2(sin(uT*.07)*.12,.34+sin(uT*.1)*.05); float R=(i==1?.34:.4)*k, an=i==0?.26:i==1?1.31:.785; vec2 cc; float r=dts(q,an,gs,cc); vec2 p=rot(uT*(.05+fi*.01)+fi)*(cc-ce); float d=i==0?length(p)-R:i==1?box(p,vec2(R*.86)):max(-p.y-R*.5,max(p.y*.5+p.x*.866,p.y*.5-p.x*.866)-R*.5); d/=R; float v=smoothstep(.12,-.75,d)*(.55+.45*uEn)+exp(-abs(d)*9.)*(.2+.5*uBeat), rd=sqrt(clamp(v,0.,1.))*.56; c+=uC[i]*smoothstep(rd+.06,rd-.06,r)*step(.05,rd)*(.5+.3*uBeat); } return c*mix(.55,1.,smoothstep(.85,.1,length(q*vec2(.7,1.))));
}`],
  grid: ['光の床', 1, '奥へ流れる格子', `
vec3 scene(vec2 q){ float y=uV.y+.02-q.y; vec3 a=uC[0], b=uC[1], c; if(y>.002){ float z=.32/y; vec2 g=vec2((q.x-uV.x)*z*4.,z*3.+uT*1.2), f=abs(fract(g)-.5), w=fwidth(g); vec2 L=smoothstep(w*1.6,vec2(0.),.5-f); float fd=smoothstep(.0,.32,y); c=a*max(L.x,L.y)*fd*(.6+.5*uBeat)+b*exp(-y*22.)*(.5+.6*uBeat); } else c=b*exp(y*9.)*(.42+.5*uBeat)+stars(q,44.)*.7; return c; }`],
  wave: ['波', 0.9, '3色の波が重なる', `
vec3 scene(vec2 q){ vec3 c=mix(uC[0],uC[1],.5+q.x*.4)*.06*(1.-smoothstep(-.5,.5,q.y)); for(int i=0;i<3;i++){ float fi=float(i), b=.16-fi*.15, am=.07+.02*fi; float ln=0.; for(int k=0;k<14;k++){ float fk=float(k), y=q.y-b+fk*(.010+.004*fi)-am*sin(q.x*(2.4+fi*.8)+uT*(.45+fi*.2)+fi*2.+fk*.085)-.035*sin(q.x*6.3-uT*.8+fi+fk*.14)*(1.+uBeat*.7); ln+=smoothstep(.0030,.0006,abs(y))*(1.-fk*.062); } c+=uC[i]*ln*(.75+.4*uBeat); } return c; }`],
  silk: ['絹', 0.9, '細い光の帯が、ゆっくりねじれる', `
vec4 rib(vec2 q,float k,float n,vec3 ca,vec3 cb){
  float t=uT*.13+k*4.7, x=q.x*(1.05+k*.11)+k*2.3, c=.17*sin(x*1.35+t)+.09*sin(x*2.6-t*1.7+k*3.)+.03*sin(x*5.1+t*2.1), w=.17*sin(x*.95-t*.9+k*2.1)+.10*sin(x*2.05+t*.6)+.035*sin(x*4.4-t*1.4); w*=1.+.18*uBeat;
  float a=abs(w)+.010, u=(q.y-c)/a, in1=smoothstep(1.,.96,abs(u)); if(abs(u)>1.) return vec4(0.);
  float sl=clamp(.5+.5*sin(u*1.25*sign(w)+x*1.1+t*2.4),0.,1.), px=n*.5/(a*uRes.y), f=abs(fract(u*n*.5)-.5)*2., ln=smoothstep(max(.0,1.-px*2.6),1.,f)*min(1.,.9/px); float fd=.34+.66*sl*sl;
  vec3 col=mix(ca,cb,clamp(.5+.5*u*sign(w)*.8+q.x*.25,0.,1.)); float tw=exp(-abs(w)*22.); return vec4(col*(ln*fd*1.05+sl*sl*sl*.13+.022)+vec3(1.)*(ln*pow(sl,7.)*.55+tw*ln*.35),1.)*in1;
}
vec3 scene(vec2 q){
  q.y-=.06; vec3 c=mix(mix(uC[0],uC[1],.4)*.13,uC[0]*.018,smoothstep(-.55,.6,q.y))+mix(uC[1],uC[2],.3)*.05*exp(-length((q-vec2(.35,-.3))*vec2(.8,1.4))*2.6);
  c+=rib(q+vec2(0.,-.16),2.,34.,uC[1],uC[2]).rgb*.42; c+=rib(q+vec2(.1,.02),1.,46.,uC[0],mix(uC[1],vec3(1.),.2)).rgb*.95; c+=rib(q+vec2(-.2,.12),.0,30.,uC[2],uC[0]).rgb*.6; return c*(.92+.22*uEn);
}`],
  aura: ['光のにじみ', 0.35, '3色の光が、ゆっくり混ざる', `
vec3 scene(vec2 q){
  float t=uT*.09; vec2 p=q+.10*vec2(sin(q.y*2.6+t*3.),cos(q.x*2.1-t*2.3)); vec3 c=uC[0]*.035;
  vec2 a=vec2(sin(t*1.1)*.75,-.34+.16*cos(t*1.7)), b=vec2(.55+.4*cos(t*.8+1.),.10+.26*sin(t*1.3)), d=vec2(-.62+.3*sin(t*.7+2.),.30+.18*cos(t*.9));
  c+=uC[0]*.62*exp(-dot(p-a,p-a)*3.1); c+=uC[1]*.46*exp(-dot(p-b,p-b)*4.2); c+=uC[2]*.24*exp(-dot(p-d,p-d)*5.); c+=mix(uC[0],uC[1],.5)*.10*uBeat*exp(-dot(p-a,p-a)*2.); return c*.8;
}`],
  ink: ['絵の具', 0.7, '3色の絵の具が、混ざらずに流れる', `
vec3 scene(vec2 q){
  float t=uT*.045; vec2 p=q*1.35+vec2(t*.6,t*.25), r=vec2(fbm(p*1.2+vec2(0.,t)),fbm(p*1.2+vec2(5.2,1.3-t))), s=vec2(fbm(p+2.4*r+vec2(1.7,9.2)),fbm(p+2.4*r+vec2(8.3,2.8)+t)); float f=fbm(p*1.1+2.2*s), e=.006, v=fract(f*2.7+q.y*.22-q.x*.12+t*.9+.012*uBeat);
  vec3 c=uC[0]; c=mix(c,uC[1],smoothstep(.36-e,.36+e,v)); c=mix(c,vec3(1.),smoothstep(.60-e,.60+e,v)*.94); c=mix(c,uC[2],smoothstep(.655-e,.655+e,v)); c=mix(c,uC[0],smoothstep(1.-e*2.,1.,v)); float l=fbm(p*1.7+3.*s+3.), g=fbm(p*5.+6.*s); return c*(.56+.52*l+.12*g)*(1.+.08*uBeat);
}`],
  slant: ['斜めの光帯', 0.9, '2色の帯が、斜めに走り抜ける', `
float bnd(float u,float w){ return smoothstep(0.,.008,u)*smoothstep(w,w-.008,u); }
vec3 scene(vec2 q){
  vec2 p=vec2(q.x+q.y*.36,q.y); vec3 c=mix(uC[0]*.10,uC[1]*.05,smoothstep(-.5,.5,q.y))+vec3(.012,.006,.03);
  for(int i=0;i<5;i++){ float fi=float(i), dir=mod(fi,2.)*2.-1., k=.8+fi*.62, u=p.x*k+uT*(.03+.016*fi)*dir+fi*3.7, id=floor(u), f=fract(u), r=h1(id*1.7+fi*11.3); if(r<.4) continue; float w=.2+.62*h1(id*3.1+fi); vec3 col=r>.7?uC[0]:uC[1]; float g=.5+.5*sin(q.y*2.2+fi*1.9+uT*.4); c+=col*bnd(f,w)*(.03+.12*g*g)*(1.+uBeat*.4*step(.8,r)); c+=mix(col,vec3(1.),.25)*smoothstep(.0042*k,.0,abs(f-w))*.55*(.25+.75*g); }
  vec2 d=rot(.36)*q*46.; float s=clamp(-(q.y+q.x*.35)*1.5-.1,0.,1.); c+=uC[0]*.24*smoothstep(.44*s+.02,.44*s-.08,length(fract(d)-.5))*s;
  for(int i=0;i<8;i++){ float fi=float(i), x=(h1(fi*7.7)-.5)*2.1, sp=.7+h1(fi*3.3)*1.3, y=fract(uT*sp*.2+h1(fi*5.1)+uBar*.02)*4.2-2.1, l=.2+.4*h1(fi*9.1); c+=mix(uC[1],vec3(1.),.5)*smoothstep(.0032,.0,abs(p.x-x))*smoothstep(l,0.,abs(q.y*1.1-y))*.85; }
  return c;
}`],
  burst: ['太陽と星', 0.85, '放射の光が回り、星や輪がはずむ', `
float str(vec2 p,float r){ const vec2 k1=vec2(.809017,-.587785), k2=vec2(-.809017,-.587785); p.x=abs(p.x); p-=2.*max(dot(k1,p),0.)*k1; p-=2.*max(dot(k2,p),0.)*k2; p.x=abs(p.x); p.y-=r; vec2 ba=.48*vec2(.587785,.809017)-vec2(0.,1.); float h=clamp(dot(p,ba)/dot(ba,ba),0.,r); return length(p-ba*h)*sign(p.y*ba.x-p.x*ba.y); }
vec3 scene(vec2 q){
  vec2 p=q-uV; float r=length(p), a=atan(p.y,p.x)+uT*.05, f=fract(a/(2.*PI)*14.), w=.004/max(r,.05), s=smoothstep(0.,w,f)*smoothstep(.5+w,.5,f);
  vec3 c=mix(uC[0]*.16,mix(uC[0],uC[1],.42)*.34,s); c*=1.+1.1*exp(-r*2.6); vec2 g=rot(.6)*q*28.; float k=clamp((r-.28)*1.05+uBeat*.03,0.,.72); c=mix(c,uC[0]*.055,smoothstep(k,k-.12,length(fract(g)-.5))*.85);
  for(int i=0;i<14;i++){ float fi=float(i), h=h1(fi*5.3), x=(h1(fi*1.9)-.5)*2.2, y=fract(h+uT*(.014+.016*h1(fi*2.7)))*1.5-.75, sz=.016+.026*h1(fi*8.1); vec2 v=rot(sin(uT*.6+fi)*.5)*(q-vec2(x,y+abs(sin((uBar+h*2.)*PI))*.018)); float m=mod(fi,3.), d=m<.5?str(v,sz*1.5):m<1.5?length(v)-sz*.8:abs(length(v)-sz)-sz*.26; c=mix(c,uC[0]*.07,smoothstep(.0045,.0,d-.010)*.75); c=mix(c,mix(cyc(h1(fi*4.4)),vec3(1.),.12),smoothstep(.0026,.0,d)*.9); }
  return c;
}`],
  facet: ['結晶の面', 0.9, '三角の面が光を受けて、虹色にふちどられる', `
vec3 iri(float t){ vec3 k=.5+.5*cos(6.2831*(t+vec3(0.,.33,.67))); return mix(k,mix(uC[0],uC[1],k.x),.62)*vec3(1.05,.95,1.15); }
vec3 scene(vec2 q){
  vec3 c=mix(uC[1]*.12,uC[0]*.10,smoothstep(-.5,.6,q.y)); for(int i=0;i<5;i++){ float fi=float(i); vec2 v=rot(-.5+fi*.25+sin(uT*.05+fi)*.06)*(q-vec2(-.25+fi*.12,.8)); float w=.012+.05*h1(fi*3.1)-.05*v.y; c+=mix(uC[0],vec3(1.),.35)*smoothstep(w,0.,abs(v.x))*step(v.y,0.)*exp(v.y*1.1)*.13*(1.+uBeat*.35); }
  for(int L=0;L<2;L++){ float fl=float(L); vec2 p=q*(2.1+fl*2.3)+vec2(uT*(.02+fl*.015),uT*.012)+fl*3.3, k=vec2(p.x+p.y*.57735,p.y*1.1547), id=floor(k), f=fract(k); float up=step(f.x+f.y,1.); vec3 b=up>.5?vec3(f.x,f.y,1.-f.x-f.y):vec3(1.-f.x,1.-f.y,f.x+f.y-1.); float e=min(b.x,min(b.y,b.z)), r=h2(id+up*17.3+fl*5.), tw=.5+.5*sin(uT*.4+r*30.+uBar*.25), on=smoothstep(.58,1.,r), px=fwidth(p.x)*1.1; c+=on*iri(r*3.+q.x*.5+q.y*.4)*tw*(.11-.05*fl); c+=iri(r+q.y*.8+uT*.03)*smoothstep(px*1.4,.0,e)*(.05+.36*on*tw)*(1.-.45*fl)*smoothstep(1.25,.15,length(q)); }
  return c+stars(q,60.)*.45;
}`],
};
export const BG_LIST = [['abyss', 0], ['gate', 0], ['city', 0], ['stage', 0], ['stars', 0], ['aurora', 0], ['water', 0], ['kaleido', 0], ['eq', 0], ['rain', 0], ['petals', 0], ['wire', 0], ['jacket', 0], ['glitch', 0], ['atlas', 0], ['shape', 0], ['grid', 0], ['wave', 0], ['silk', 0], ['aura', 0], ['ink', 0], ['slant', 0], ['burst', 0], ['facet', 0]].map(([id]) => [id, SCENES[id][0]]);
