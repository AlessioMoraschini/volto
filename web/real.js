/* Volto - realistic renderer: raw WebGL2, no libraries.
   Humans use ICT-FaceKit shapes (head-data.js); cats are sculpted here. Fur, hair, brows and lashes are real strands. */
(function () {
'use strict';
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, mix = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, v) => { v = clamp((v - a) / (b - a), 0, 1); return v * v * (3 - 2 * v); };
const rng = s => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const norm = v => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const g2 = (x, y, cx, cy, sx, sy) => Math.exp(-((x - cx) ** 2) / (2 * sx * sx) - ((y - cy) ** 2) / (2 * sy * sy));
const hash3 = (x, y, z) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); };
const noise3 = (x, y, z) => {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), f = t => t * t * (3 - 2 * t), u = f(x - i), v = f(y - j), w = f(z - k);
  const l = (a, b, t) => a + (b - a) * t, h = hash3;
  return l(l(l(h(i, j, k), h(i + 1, j, k), u), l(h(i, j + 1, k), h(i + 1, j + 1, k), u), v), l(l(h(i, j, k + 1), h(i + 1, j, k + 1), u), l(h(i, j + 1, k + 1), h(i + 1, j + 1, k + 1), u), v), w);
};

/* ---------- shaders ---------- */
const COMMON = `#version 300 es
precision highp float; precision highp sampler2DShadow;
uniform mat4 uVP, uLight; uniform mat3 uRot; uniform vec3 uPivot, uAccent, uCam; uniform float uTime, uKind, uMode;
uniform vec4 uLid, uFace, uEar, uHolo; uniform vec4 uEyeL, uEyeR; uniform vec2 uAper;`;
// Moves cat skin and fur with the expression. part: 0 head, 1 body, 2/3 ears, 4/5 eyes
const DEFORM = `
uniform float uTear;
vec3 rotZ(vec3 p,float a){float c=cos(a),s=sin(a);return vec3(c*p.x-s*p.y,s*p.x+c*p.y,p.z);}
vec3 rotY(vec3 p,float a){float c=cos(a),s=sin(a);return vec3(c*p.x+s*p.z,p.y,-s*p.x+c*p.z);}
vec3 rotX(vec3 p,float a){float c=cos(a),s=sin(a);return vec3(p.x,c*p.y-s*p.z,s*p.y+c*p.z);}
float mouthLine(float x){float a=abs(x);return -.40-.05*sin(min(a/.13,1.6)*1.9)+.10*smoothstep(.12,.3,a);}
vec3 catDeform(vec3 p,vec3 r,float part){
  if(part>1.5&&part<3.5){float s=part<2.5?-1.:1.;vec3 b=vec3(s*.50,.52,-.08);p-=b;float e=s<0.?uEar.x:uEar.y;
    p=rotZ(p,-s*e*.95);p=rotY(p,s*uEar.z*.9);p=rotX(p,-uEar.w);return p+b;}
  if(part>.5)return p+vec3(0,.012*sin(uTime*1.7),.01*sin(uTime*1.7));
  float ml=mouthLine(r.x),near=(1.-smoothstep(.16,.36,abs(r.x)))*smoothstep(.1,.45,r.z);
  float jaw=(1.-smoothstep(ml-.012,ml+.008,r.y))*near;
  p.y-=jaw*uFace.x*.17;p.z-=jaw*uFace.x*.05;
  float ck=exp(-pow((abs(r.x)-.24)/.13,2.)-pow((r.y+.33)/.12,2.))*step(0.,r.z);
  p.y+=ck*uFace.y*(uFace.y>0.?.085:.075);p.x+=sign(r.x)*ck*uFace.y*.05;p.z+=ck*max(uFace.y,0.)*.05;
  float mz=exp(-pow(abs(r.x)/.12,2.)-pow((r.y+.38)/.07,2.))*step(0.,r.z);p.y+=mz*max(-uFace.y,0.)*.03;                  // sad: the middle of the lip lifts while the corners fall
  float puff=exp(-pow((abs(r.x)-.40)/.14,2.)-pow((r.y+.14)/.12,2.))*step(0.,r.z)*max(uFace.y,0.);p.y+=puff*.045;p.z+=puff*.05;      // smiling cheeks push up under the eyes
  float fz=step(0.,r.z),bi=exp(-pow((abs(r.x)-.17)/.10,2.)-pow((r.y-.27)/.09,2.))*fz,bo=exp(-pow((abs(r.x)-.42)/.12,2.)-pow((r.y-.27)/.09,2.))*fz;
  p.y+=bi*uFace.z*.062+bo*uFace.w*.055;p.z+=(bi*max(-uFace.z,0.)+bo*max(-uFace.w,0.))*.04;p.x-=sign(r.x)*bi*max(-uFace.z,0.)*.03;
  return p;}
// signed eye opening test in the eye's own plane: >0 inside the aperture
float aperture(vec3 r,vec4 eye,float open,float side){
  vec2 e=r.xy-eye.xy;float t=-side*(.10+uLid.z);e=vec2(e.x*cos(t)-e.y*sin(t),e.x*sin(t)+e.y*cos(t))/uAper.x;
  float q0=1.-e.x*e.x,q=max(q0,1e-4);
  float hh=uAper.y/uAper.x,top=pow(q,.50)*hh*open*(.92-.16*e.x*side),bot=pow(q,.75)*hh*.92*min(1.,open*1.6)*(1.-1.18*uLid.w);
  return mix(-1.+min(q0,0.),min(top-e.y,e.y+bot),step(0.,q0)*step(0.,r.z));}
float eyeOpen(vec3 r){float s=step(0.,r.x);return aperture(r,mix(uEyeL,uEyeR,s),mix(uLid.x,uLid.y,s),s*2.-1.);}
vec3 pose(vec3 p,float w){return mix(p,uRot*(p-uPivot)+uPivot,w);}
float poseWeight(vec3 r,float part){return uKind>.5?(part>.5&&part<1.5?.18:1.):smoothstep(-17.,-7.,r.y+.35*r.z);}`;

const MESH_VS = COMMON + DEFORM + `
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNor; layout(location=2) in vec3 aRest; layout(location=3) in vec4 aCol; layout(location=4) in float aPart;
uniform float uShadow; out vec3 vPos,vNor,vRest; out vec4 vCol; flat out float vPart; out vec4 vSh;
void main(){vec3 p=aPos,n=aNor;
  if(uKind>.5&&aPart<3.5){p=catDeform(aPos,aRest,aPart);if(aPart>1.5)n=normalize(catDeform(aPos+n*.01,aRest,aPart)-p);}
  float w=poseWeight(aRest,aPart);vec3 q=pose(p,w);n=normalize(mix(n,uRot*n,w));
  vPos=q;vNor=n;vRest=aRest;vCol=aCol;vPart=aPart;vSh=uLight*vec4(q+n*(uKind>.5?.02:.25),1.);gl_Position=uShadow>.5?uLight*vec4(q,1.):uVP*vec4(q,1.);}`;

const LIGHTING = `
uniform sampler2DShadow uShadowMap; uniform vec3 uSkin, uIris; uniform vec4 uLook, uPupil;
#ifdef ULTRA
float shadow(vec4 s){vec3 c=s.xyz/s.w*.5+.5;c.z-=.0022;float a=0.,r=6.2832*fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.0671,.00584))));
  for(int i=0;i<14;i++){float k=(float(i)+.5)/14.,t=r+float(i)*2.4;a+=textureLod(uShadowMap,c+vec3(vec2(cos(t),sin(t))*sqrt(k)*.0042,0.),0.);}return a/14.;}
#elif defined(LITE)
float shadow(vec4 s){vec3 c=s.xyz/s.w*.5+.5;c.z-=.005;return textureLod(uShadowMap,c,0.);}
#else
float shadow(vec4 s){vec3 c=s.xyz/s.w*.5+.5;c.z-=.0025;const float e=1.7/1024.;
  float a=textureLod(uShadowMap,c,0.)*2.+textureLod(uShadowMap,c+vec3(e,e,0),0.)+textureLod(uShadowMap,c+vec3(-e,e,0),0.)+textureLod(uShadowMap,c+vec3(e,-e,0),0.)+textureLod(uShadowMap,c+vec3(-e,-e,0),0.);return a/6.;}
#endif
const vec3 KEY=vec3(-.46,.52,.72),FILL=vec3(.75,.1,.6),RIM=vec3(.75,.35,-.55),RIM2=vec3(-.85,.2,-.5);
float h31(vec3 p){p=fract(p*.1031);p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);}
float vn(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z);}
vec4 glowOut(float l){return uHolo.a>.5?vec4(uHolo.rgb*min(1.25,l+.25),1.)*min(1.,l):vec4(vec3(l),1.);}
vec3 finish(vec3 c){c*=.80;c=(c*(2.51*c+.03))/(c*(2.43*c+.59)+.14);return pow(clamp(c,0.,1.),vec3(1./2.2));}`;

// STAGE 0 human skin, 1 cat skin, 2 eyes
const MESH_FS = stage => COMMON.replace('es\n', `es\n#define STAGE ${stage}\n`) + DEFORM + LIGHTING + `
in vec3 vPos,vNor,vRest; in vec4 vCol; flat in float vPart; in vec4 vSh; uniform float uShadow, uBeard; uniform vec3 uHair, uLips, uNose; uniform vec4 uGlow; out vec4 o;
float ggx(vec3 n,vec3 v,vec3 l,float r){vec3 h=normalize(v+l);float a=r*r,d=max(dot(n,h),0.);d=d*d*(a*a-1.)+1.;return a*a/(3.14*d*d)*.25/max(.25,dot(l,h)*dot(l,h))*max(dot(n,l),0.);}
// eyes: iris and pupil are painted on the sphere by direction, then lit with a wet cornea
vec3 eyeball(vec3 d,vec3 n,vec3 v,float sh,bool cat,out float glow){
  float ang=acos(clamp(d.z,-1.,1.)),az=atan(d.y,d.x),R=cat?1.02:.47;float k=ang/R;glow=0.;
  float fib=vn(vec3(az*9.,k*2.2,1.))*.55+vn(vec3(az*26.,k*4.,7.))*.45;
  vec3 iris=uIris*(.35+1.1*fib)*mix(1.2,.65,smoothstep(.35,.95,k))*(cat?1.:.62);
  if(cat)iris=mix(iris*vec3(1.02,1.04,.9),iris*vec3(1.08,1.,.8),smoothstep(.3,.9,k));else iris+=uIris*vec3(.7,.45,.1)*(1.-smoothstep(.3,.55,k))*.5;
  iris*=1.-.85*smoothstep(.82,1.,k);
  vec2 e=vec2(d.x/uPupil.x,d.y/uPupil.y);float pu=smoothstep(.92,1.06,length(e));iris*=pu;
  vec3 scl=vec3(.70,.655,.62)*(1.-.35*smoothstep(1.4,3.2,k));scl=mix(scl,vec3(.72,.40,.35),.35*smoothstep(1.9,3.,k)*vn(vec3(az*14.,k*3.,2.)));
  if(cat)scl=vec3(.05,.03,.02);
  vec3 c=mix(iris,scl,smoothstep(.94,1.05,k));glow=k<1.?(pu>.5?1.:.02):.45;
  float df=.35+.75*max(dot(n,normalize(KEY)),0.)*mix(.45,1.,sh)+.2*max(dot(n,normalize(FILL)),0.);
  // light entering the cornea brightens the side of the iris opposite to the key
  if(k<1.)df+=.55*max(dot(normalize(d.xy+1e-4),normalize(-KEY.xy)),0.)*k;
  return c*df;}
void main(){
  vec3 n=normalize(vNor),v=normalize(uCam-vPos),K=normalize(KEY),F=normalize(FILL);
#if STAGE==1
  float eo=vPart<.5?eyeOpen(vRest):-1.;if(eo>0.)discard;
#endif
  if(uShadow>.5){o=vec4(1);return;}
#if STAGE<2
  if(!gl_FrontFacing)n=-n;
#endif
  float sh=shadow(vSh);vec3 c;float glow=0.,stone=1.;
#if STAGE==2                                                    // eyeballs, vRest = direction in eye space
    bool cat=uKind>.5;
    vec3 d=normalize(vRest);c=eyeball(d,n,v,sh,cat,glow);
    float lid=vPart<6.5?uLid.x:uLid.y;vec3 wn=normalize(vPos-(uRot*((vPart<6.5?uEyeL.xyz:uEyeR.xyz)-uPivot)+uPivot));
    float up=(transpose(uRot)*wn).y;c*=mix(1.,.28,smoothstep(cat?.25:.05,cat?.85:.42,up/max(lid,.3)));
    vec3 hv=normalize(v+normalize(vec3(-.42,.6,.7)));float s=pow(max(dot(wn,hv),0.),cat?420.:700.);
    vec3 h2=normalize(v+normalize(vec3(.6,-.15,.8)));float s2=pow(max(dot(wn,h2),0.),160.);
    float fr=pow(1.-max(dot(wn,v),0.),4.);c+=vec3(1.,.97,.92)*s*2.6+vec3(.5,.62,.8)*s2*.16+vec3(.25,.3,.36)*fr*.35;c+=uTear*vec3(.55,.62,.7)*(s2*.5+.35*smoothstep(-.18,-.42,up)*step(-.62,up));
#ifdef ULTRA
    vec3 rf=reflect(-v,wn);float win=smoothstep(.02,.05,.17-abs(rf.x+.42))*smoothstep(.02,.05,.24-abs(rf.y-.55))*(1.-.7*smoothstep(.02,.0,abs(rf.x+.42)))*step(0.,rf.z);c+=vec3(.75,.85,1.)*win*.30+vec3(.16,.13,.10)*smoothstep(-.1,-.7,rf.y)*.35;
#endif
    if(uMode>2.5){o=vec4(glow>.9?vec3(1.):glow<.1?vec3(.02):uAccent*.45,1);return;}
    if(uMode>1.5)c=vec3(.62)*(.4+.7*max(dot(wn,K),0.))*(glow<.1?.35:glow>.9?.72:1.);
    else if(uMode>.5){o=glowOut(glow>.9?1.:glow<.1?.03:.42);return;}
    o=vec4(finish(c),1);
#else
  vec3 alb=vCol.rgb;float rough=.5,spec=.5,wr=1.;
#if STAGE==1
    if(vPart<.5&&vRest.z>0.){
      float ln=smoothstep(-.17,-.05,eo);alb=mix(alb,vec3(.045,.022,.018),ln);if(ln>.5){rough=.3;}
      vec2 q=vec2(vRest.x,(vRest.y+.188)*1.75);vec2 w=vec2(q.x/(.090+q.y*.60),q.y/.066);float ns=pow(pow(abs(w.x),3.2)+pow(abs(w.y),3.2),.3125);
      float nz=1.-smoothstep(.9,1.05,ns);float nost=smoothstep(.036,.02,length((vec2(abs(q.x)-.050,q.y+.026))*vec2(.85,1.5)));
      vec3 nc=uNose*(.85+.3*vn(vRest*90.));nc=mix(nc,vec3(.03,.012,.01),nost);alb=mix(alb,nc,nz);if(nz>.5){rough=.36;n=normalize(n+.12*(vec3(vn(vRest*110.),vn(vRest*110.+9.),0)-.5));}
      float ph=smoothstep(.013,.004,abs(vRest.x))*step(vRest.y,-.225)*step(-.41,vRest.y);
      float ml=abs(vRest.y-mouthLine(vRest.x));float mw=smoothstep(.015,.006,ml)*(1.-smoothstep(.20,.25,abs(vRest.x)));
      alb=mix(alb,vec3(.05,.02,.018),max(ph*.85,mw));if(uFace.x>.12)alb=mix(alb,vec3(.28,.07,.07),mw*.8);
    }
    float df=max(dot(n,K),0.)*mix(.3,1.,sh);
    c=alb*(vec3(1.,.95,.88)*df*1.15+vec3(.30,.35,.42)*(.55+.45*n.y)+vec3(.3)*max(dot(n,F),0.));
    if(rough<.45)c+=ggx(n,v,K,rough)*sh*.35+.02;
    o=vec4(finish(c),1);
#else                                                           // human
  vec3 r=vRest;float lip=0.,brow=0.;
  if(vPart>3.5){alb=vec3(.72,.66,.57);float dp=smoothstep(6.,10.3,r.z);alb*=mix(.12,1.,dp);rough=.22;spec=1.;wr=.6;}
  else if(vPart>2.5){alb=vec3(.42,.12,.11)*mix(.15,1.,smoothstep(6.,10.,r.z));rough=.3;}
  else if(vPart>1.5){alb=vec3(.16,.03,.03)*smoothstep(3.,11.,r.z);rough=.5;}
  else{
    lip=vCol.r;                                                 // painted per vertex: r lips, g scalp, b beard area
    float m1=vn(r*.9),m2=vn(r*3.1),m3=vn(r*9.);
    alb=uSkin*(.90+.16*m2+.07*m3);
    float red=exp(-pow((abs(r.x)-4.6)/2.1,2.)-pow((r.y-.2)/2.2,2.))+.9*exp(-dot(vec2(r.x,r.y+.2),vec2(r.x,r.y+.2))/2.6)*step(9.,r.z);
    red+=.5*vCol.r+.6*smoothstep(7.2,8.6,abs(r.x))*step(-4.,r.y)*step(r.y,6.);
    alb*=mix(vec3(1),vec3(1.05,.80,.76),clamp(red*(.6+.5*m1),0.,1.));
    alb*=1.-.22*exp(-pow((abs(r.x)-3.1)/1.7,2.)-pow((r.y-2.2)/.8,2.));                         // under-eye
    alb*=mix(1.,.93,smoothstep(.60,.75,vn(r*5.5+3.))*(.5+.5*m1));                              // freckly mottling
    alb=mix(alb,alb*vec3(.62,.63,.68),vCol.b*uBeard*(.55+.45*smoothstep(.35,.7,vn(r*16.))));
    vec3 lc=uLips*(.8+.35*vn(vec3(r.x*7.,r.y*1.2,r.z)));alb=mix(alb,lc,lip);
    alb=mix(alb,uHair*.6,vCol.g);
    float cloth=smoothstep(.12,-.12,r.y+13.6+.9*exp(-r.x*r.x/18.)*step(0.,r.z)-.02*r.x*r.x);alb=mix(alb,vec3(.022,.026,.032)*(.8+.4*vn(r*vec3(14.,14.,14.))),cloth);
    rough=mix(mix(.55,.38,lip)+.08*m3-.04,.9,cloth);rough-=.10*exp(-r.x*r.x/3.)*smoothstep(-1.,1.,r.y+1.);spec=mix(1.,1.2,lip)*(1.-.8*vCol.g)*(1.-.85*cloth);
#ifdef LITE
    vec3 bn=vec3(0);
#else
    float e=.012;vec3 pq=r*13.;float b0=vn(pq)+.6*vn(pq*2.1);
    vec3 bn=vec3(vn(pq+vec3(e*13.,0,0))+.6*vn((pq+vec3(e*13.,0,0))*2.1)-b0,vn(pq+vec3(0,e*13.,0))+.6*vn((pq+vec3(0,e*13.,0))*2.1)-b0,0.);
#endif
#ifdef ULTRA
    vec3 p2=r*34.;float f0=vn(p2);bn+=.55*vec3(vn(p2+vec3(.42,0,0))-f0,vn(p2+vec3(0,.42,0))-f0,0.);rough+=.10*(vn(r*24.)-.5);alb*=.965+.07*vn(r*41.);
    float ve=vn(r*vec3(1.3,1.1,1.3)+11.);alb*=mix(vec3(1.),vec3(1.03,.93,.92),smoothstep(.55,.8,ve)*.7);
#endif
    if(uMode<.5)n=normalize(n-uRot*bn*mix(.42,.3,lip));
    if(uTear>.35&&r.z>4.){                                       // a tear runs from each lower lid down the cheek
      float fall=fract(uTime*.13)*1.35,sd=step(0.,r.x),y0=1.75,yy=(y0-r.y)/8.5,xx=abs(r.x)-3.1-.35*yy-.12*sin(r.y*1.7+sd),tr=smoothstep(.17,.05,abs(xx))*step(0.,yy)*step(yy,min(fall,1.)),dr=smoothstep(.30,.12,length(vec2(xx,(r.y-(y0-8.5*fall))*.65)));
      float w=clamp(tr*.6+dr,0.,1.)*smoothstep(.35,.8,uTear)*(1.-cloth);rough=mix(rough,.12,w);spec=mix(spec,3.2,w);n=normalize(n+w*vec3(xx*2.2,0,0));alb*=1.-.18*w;}
  }
  float nl=dot(n,K);
  if(uMode>2.5){                                                // wireframe: glowing contours on the rest shape
    if(vPart>1.5){o=vec4(vPart>3.5?uAccent*.6:vec3(0),1);return;}
    vec2 g=vec2(r.x,r.y)/.95,f=fwidth(g)*1.15,l2=smoothstep(f,vec2(0.),abs(fract(g-.5)-.5));float l=max(l2.x*step(.18,abs(vNor.z)),l2.y);
    float edge=smoothstep(.0,.5,lip)*smoothstep(1.,.5,lip)*2.;float fade=1.-smoothstep(-11.,-18.,r.y);
    vec3 w=uAccent*(l*(.35+.45*max(n.z,0.))+.05+.10*max(nl,0.)+.55*edge+.18*lip);o=vec4(w*fade,mix(0.,.93,fade));return;}
  if(uMode>1.5){                                                // marble
    float vein=pow(abs(sin(r.x*.5+r.y*.32+2.4*vn(r*.35)*3.)),.10);stone=mix(.80,1.,vein);
    float df=max(nl,0.)*mix(.25,1.,sh);vec3 st=vec3(.80,.765,.71)*stone*(1.-.12*lip);
    if(vPart>1.5)st*=.45;
    c=st*(vec3(1.05,1.,.93)*df*1.05+vec3(.17,.19,.23)*(.7+.3*n.y)+vec3(.13,.13,.15)*max(dot(n,F),0.))+ggx(n,v,K,.34)*sh*.22+vec3(.5,.45,.4)*pow(1.-max(dot(n,v),0.),4.)*.25;
    o=vec4(finish(c),1);return;}
  if(uMode>.5){                                                 // light: luminance for glyphs and holograms
    float df=max(nl,0.)*mix(.35,1.,sh);float l=.08+.62*df*df+.14*df+.42*pow(max(dot(n,normalize(vec3(.95,.1,.1))),0.),2.)+.25*pow(1.-max(dot(n,v),0.),3.);
    if(vPart>3.5)l=.85;else if(vPart>1.5)l=.02;else l+=lip*.30;
    o=glowOut(l*(1.-uGlow.x*smoothstep(-11.,-17.,r.y)));return;}
  vec3 wrap=vec3(.42,.20,.13)*wr;vec3 df=clamp((nl+wrap)/(1.+wrap),0.,1.);df*=df*.35+.65;
  vec3 ss=mix(vec3(.13,.05,.035),vec3(1),sh);ss=pow(ss,vec3(.8,1.,1.1));
  float cav=vCol.a;float ao=mix(.55,1.,smoothstep(-.9,.35,n.y+.55*n.z))*cav;ss*=mix(vec3(.62,.42,.36),vec3(1),cav);
  c=alb*(vec3(1.12,1.02,.92)*df*ss*1.35+vec3(.24,.28,.36)*ao*(.75+.25*n.y)+vec3(.34,.31,.33)*max(dot(n,F)*.8+.2,0.)*.75);
  float fr=.028+.4*pow(1.-max(dot(n,v),0.),5.);
  c+=spec*cav*(ggx(n,v,K,rough)*.40*sh*(fr*9.)+ggx(n,v,K,rough*.62)*.05*sh+ggx(n,v,F,rough)*.8*fr*2.);
#ifdef ULTRA
  c+=alb*vec3(.55,.42,.36)*pow(1.-max(dot(n,v),0.),4.)*(.25+.75*max(nl*.5+.5,0.))*(1.-lip);          // light caught by the fine down on the skin
  c+=alb*vec3(.42,.07,.03)*smoothstep(.38,.0,abs(nl-.06))*.30*cav;                                    // blood glowing through at the edge of the light
#endif
  float rim=pow(1.-max(dot(n,v),0.),3.)*max(dot(n,normalize(RIM)),0.);c+=mix(vec3(.55,.6,.7),uAccent,.45)*rim*.9;
  c*=1.-uGlow.x*smoothstep(-13.,-20.,r.y);
  o=vec4(finish(c),1);
#endif
#endif
}`;

const HAIR_VS = COMMON + DEFORM + `
layout(location=0) in vec4 iPos; layout(location=1) in vec4 iRoot; layout(location=2) in vec4 iTan; layout(location=3) in vec4 aCol; layout(location=4) in vec4 aNor;
uniform vec2 uView; uniform float uShadow, uScale, uThin; uniform float uSway; out vec3 vPos,vTan,vNor,vCol; out float vT; out vec4 vSh;
void main(){vec3 aPos=iPos.xyz*uScale,aRoot=iRoot.xyz*uScale,aTan=iTan.xyz;vec2 aSide=vec2(iPos.w*uScale,iRoot.w);float part=floor(aCol.a*255.+.5);vec3 p=aPos,n=aNor.xyz;float t=aSide.y;
  if(uKind>.5){
    if(part<.5){float a=eyeOpen(aRoot);if(a>-.14){gl_Position=vec4(2,2,2,1);return;}
      float k=smoothstep(.14,.6,-a);p=mix(aRoot,p,mix(.35,1.,k));}
    p=catDeform(p,aRoot,part);}
  float sw=t*t*uSway;p+=sw*vec3(sin(uTime*1.3+aRoot.y*3.),0.,cos(uTime*1.1+aRoot.x*3.));
  float w=poseWeight(uKind>.5?aRoot:vec3(aRoot.xy,aRoot.z)-vec3(0,0,0),part);
  if(uKind<.5)w=mix(1.,smoothstep(-22.,-4.,aPos.y),step(aPos.y,2.));
  vec3 q=pose(p,w),T=normalize(mix(aTan,uRot*aTan,w));vNor=normalize(mix(n,uRot*n,w));
  vec3 V=normalize(uCam-q);if(uKind>.5)vNor=normalize(vNor+.38*V);vec3 S=normalize(cross(T,V));float wd=abs(aSide.x);
  float mn=uThin*length(uCam-q)*uView.y;                           // never thinner than about a pixel
  vPos=q;vTan=T;vT=t;vCol=aCol.rgb;vSh=uLight*vec4(q+vNor*(uKind>.5?.06:.5),1.);
  gl_Position=uVP*vec4(q+S*sign(aSide.x)*max(wd*(1.-.75*t*t),mn*(1.-.5*t)),1.);if(uShadow>.5)gl_Position=uLight*vec4(q+S*sign(aSide.x)*wd*1.6,1.);}`;
const HAIR_FS = COMMON + LIGHTING + `
in vec3 vPos,vTan,vNor,vCol; in float vT; in vec4 vSh; uniform vec4 uGlow; uniform vec2 uStrand; uniform float uShadow; out vec4 o;
float kk(vec3 T,vec3 l,vec3 v,float e){float d=dot(T,normalize(l+v));return pow(sqrt(max(0.,1.-d*d)),e);}
void main(){if(uShadow>.5){o=vec4(1);return;}vec3 T=normalize(vTan),n=normalize(vNor),v=normalize(uCam-vPos),K=normalize(KEY);float sh=shadow(vSh);
  if(uMode>2.5){o=vec4(uAccent*1.1,1);return;}
  if(uMode>1.5){o=vec4(finish(vec3(.42,.40,.37)*(.25+.8*max(dot(n,K),0.)*mix(.3,1.,sh))),1);return;}
  if(uMode>.5){o=glowOut(.95);return;}
  float nl=dot(n,K),tl=sqrt(max(0.,1.-pow(dot(T,K),2.)));
  float df=mix(max(nl*.7+.3,0.),tl,.30)*smoothstep(-.5,.5,nl)*mix(.42,1.,sh)*(uKind>.5?.86:1.);
  float ao=mix(uStrand.x,1.,smoothstep(0.,.8,vT));
  vec3 c=vCol*ao*(vec3(1.06,.99,.90)*df*1.35+vec3(.26,.265,.285)*(.75+.25*n.y)+vec3(.30,.29,.30)*max(dot(n,normalize(FILL)),0.));
  c+=uStrand.y*sh*max(nl+.2,0.)*(kk(normalize(T+n*.10),K,v,70.)*vec3(.9,.85,.78)*(uKind>.5?.055:.13)+kk(normalize(T-n*.12),K,v,22.)*vCol*.45);
  float rim=pow(1.-max(dot(n,v),0.),2.5);c+=(max(dot(n,normalize(RIM)),0.)*mix(vec3(.7,.75,.85),uAccent,.6)+max(dot(n,normalize(RIM2)),0.)*vec3(.7,.72,.8)*.6)*rim*(vCol*.8+.10)*(uKind>.5?.9:.3);
  if(uKind<.5)c*=1.-uGlow.x*smoothstep(-13.,-20.,vPos.y);
  else c*=1.-.9*smoothstep(-1.05,-1.95,vPos.y);
  o=vec4(finish(c),1);}`;
const BACK_VS = `#version 300 es
out vec2 u;void main(){u=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(u*2.-1.,.9999,1);}`;
const BACK_FS = `#version 300 es
precision highp float;in vec2 u;uniform vec3 uAccent;uniform float uMode,uTone;out vec4 o;
void main(){float d=length((u-vec2(.52,.55))*vec2(1.,1.1));vec3 a=mix(vec3(.075,.082,.09),uAccent*(.09+.16*uTone),.4+.35*uTone);
 vec3 c=mix(a,vec3(.008,.009,.011),smoothstep(0.,.75,d));
 c+=vec3(.060,.040,.024)*exp(-7.*dot(u-vec2(.14,.80),u-vec2(.14,.80)))+vec3(.014,.022,.034)*exp(-6.*dot(u-vec2(.93,.45),u-vec2(.93,.45)));c+=(fract(sin(dot(gl_FragCoord.xy,vec2(12.9,78.2)))*43758.5)-.5)*.004;o=vec4(pow(max(c,0.),vec3(1./2.2)),1);}`;

/* ---------- small matrix kit (column-major) ---------- */
// cells: r glyph+1, g shade; the atlas holds one row per shade
const GLYPH_FS = `#version 300 es
precision highp float;precision highp usampler2D;in vec2 u;uniform usampler2D uCells;uniform sampler2D uAtlas;uniform vec2 uGrid,uSheet;out vec4 o;
void main(){vec2 g=vec2(u.x,1.-u.y)*uGrid;ivec2 i=ivec2(g);uvec4 c=texelFetch(uCells,i,0);if(c.r==0u){o=vec4(0);return;}o=textureLod(uAtlas,(vec2(float(c.r)-1.,float(c.g))+fract(g))/uSheet,0.);}`;
const mul = (a, b) => { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]; return o; };
const persp = (f, asp, n, z) => { const t = 1 / Math.tan(f / 2); return new Float32Array([t / asp, 0, 0, 0, 0, t, 0, 0, 0, 0, (z + n) / (n - z), -1, 0, 0, 2 * z * n / (n - z), 0]); };
const ortho = (s, n, z) => new Float32Array([1 / s, 0, 0, 0, 0, 1 / s, 0, 0, 0, 0, -2 / (z - n), 0, 0, 0, -(z + n) / (z - n), 1]);
const look = (e, c) => { const f = norm([c[0] - e[0], c[1] - e[1], c[2] - e[2]]), s = norm([-f[2], 0, f[0]]), u = [s[1] * f[2] - s[2] * f[1], s[2] * f[0] - s[0] * f[2], s[0] * f[1] - s[1] * f[0]], d = (a) => -(a[0] * e[0] + a[1] * e[1] + a[2] * e[2]);
  return new Float32Array([s[0], u[0], -f[0], 0, s[1], u[1], -f[1], 0, s[2], u[2], -f[2], 0, d(s), d(u), -d(f), 1]); };
const rot3 = (yaw, pitch, roll) => {       // y up, positive pitch looks down, positive roll tilts clockwise on screen
  const a = Math.cos(yaw), b = Math.sin(yaw), c = Math.cos(pitch), d = Math.sin(pitch), e = Math.cos(-roll), f = Math.sin(-roll);
  const m = (p, q) => { const o = []; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) o.push(p[i * 3] * q[j] + p[i * 3 + 1] * q[3 + j] + p[i * 3 + 2] * q[6 + j]); return o; };
  const r = m([e, -f, 0, f, e, 0, 0, 0, 1], m([a, 0, b, 0, 1, 0, -b, 0, a], [1, 0, 0, 0, c, -d, 0, d, c]));
  return new Float32Array([r[0], r[3], r[6], r[1], r[4], r[7], r[2], r[5], r[8]]);
};

/* ---------- geometry helpers ---------- */
class Strands {                              // ribbons packed in 28 bytes: position, width, root, t, tangent, normal, colour+part
  constructor(scale) { this.k = 32767 / scale; this.cap = 1 << 15; this.n = 0; this.grow(new ArrayBuffer(this.cap * 28)); this.idx = new Uint32Array(1 << 17); this.ni = 0; }
  grow(buf) { if (this.b) new Uint8Array(buf).set(this.b); this.buf = buf; this.s = new Int16Array(buf); this.b = new Uint8Array(buf); this.i8 = new Int8Array(buf); }
  add(pts, width, col, nor, part, colTip, origin) {
    const root = origin || pts[0], m = pts.length, K = this.k, tip = colTip || col;
    if (this.n + m * 2 > this.cap) { this.cap *= 2; this.grow(new ArrayBuffer(this.cap * 28)); }
    if (this.ni + m * 6 > this.idx.length) { const o = this.idx; this.idx = new Uint32Array(o.length * 2); this.idx.set(o); }
    for (let k = 0; k < m; k++) {
      const a = pts[Math.max(0, k - 1)], b = pts[Math.min(m - 1, k + 1)], t = norm([b[0] - a[0], b[1] - a[1], b[2] - a[2]]), u = k / (m - 1);
      for (let e = -1; e < 2; e += 2) {
        const o = this.n * 14, c = this.n * 28 + 16;
        for (let q = 0; q < 3; q++) { this.s[o + q] = pts[k][q] * K; this.s[o + 4 + q] = root[q] * K; this.i8[c + q] = t[q] * 127; this.i8[c + 4 + q] = nor[q] * 127; this.b[c + 8 + q] = clamp(mix(col[q], tip[q], u), 0, 1) * 255; }
        this.s[o + 3] = e * width * K; this.s[o + 7] = u * 32767; this.b[c + 11] = part; this.n++;
      }
      if (k) { const o = this.n - 2; this.idx.set([o - 2, o - 1, o, o - 1, o + 1, o], this.ni); this.ni += 6; }
    }
  }
}
function sphere(cx, cy, cz, r, part, out) {  // eyeball; aRest carries the direction, turned by the gaze every frame
  const A = 28, B = 40, o = out.pos.length / 3;
  for (let i = 0; i <= A; i++) for (let j = 0; j <= B; j++) {
    const a = i / A * 2.0, b = j / B * Math.PI * 2, d = [Math.sin(a) * Math.cos(b), Math.sin(a) * Math.sin(b), Math.cos(a)];
    out.pos.push(cx + d[0] * r, cy + d[1] * r, cz + d[2] * r); out.nor.push(...d); out.rest.push(...d); out.col.push(0, 0, 0, 255); out.part.push(part);
    if (i && j) { const k = o + i * (B + 1) + j; out.tri.push(k, k - 1, k - B - 1, k - 1, k - B - 2, k - B - 1); }
  }
}
function normals(pos, tri, out, weld) {
  out.fill(0);
  for (let i = 0; i < tri.length; i += 3) {
    const a = tri[i] * 3, b = tri[i + 1] * 3, c = tri[i + 2] * 3;
    const x1 = pos[b] - pos[a], y1 = pos[b + 1] - pos[a + 1], z1 = pos[b + 2] - pos[a + 2], x2 = pos[c] - pos[a], y2 = pos[c + 1] - pos[a + 1], z2 = pos[c + 2] - pos[a + 2];
    const nx = y1 * z2 - z1 * y2, ny = z1 * x2 - x1 * z2, nz = x1 * y2 - y1 * x2;
    out[a] += nx; out[a + 1] += ny; out[a + 2] += nz; out[b] += nx; out[b + 1] += ny; out[b + 2] += nz; out[c] += nx; out[c + 1] += ny; out[c + 2] += nz;
  }
  if (weld) for (let i = 0; i < weld.length; i += 2) { const a = weld[i] * 3, b = weld[i + 1] * 3; for (let k = 0; k < 3; k++) { const s = out[a + k] + out[b + k]; out[a + k] = s; } }
  if (weld) for (let i = 0; i < weld.length; i += 2) { const a = weld[i] * 3, b = weld[i + 1] * 3; for (let k = 0; k < 3; k++) out[b + k] = out[a + k]; }
  for (let i = 0; i < out.length; i += 3) { const l = 1 / (Math.hypot(out[i], out[i + 1], out[i + 2]) || 1); out[i] *= l; out[i + 1] *= l; out[i + 2] *= l; }
}

window.VoltoReal = { clamp, mix, smooth, rng, norm, g2, noise3, Strands, sphere, normals, mul, persp, ortho, look, rot3,
  shaders: { MESH_VS, MESH_FS, HAIR_VS, HAIR_FS, BACK_VS, BACK_FS, GLYPH_FS } };
})();
