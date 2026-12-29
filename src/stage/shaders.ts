// ---------- shaders ----------
const COMMON = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
uniform vec2 uView; uniform vec3 uCam; uniform float uTime, uQuiet, uPull, uUni, uDpr;
uniform vec4 uTail; uniform vec4 uSimMap; uniform sampler2D uSim, uPuck;
uniform vec4 uPuckRect; uniform vec3 uPuckAmp; uniform vec4 uGrab[2];
uniform vec3 uKey; uniform vec2 uSun;
uniform vec2 uDusk; uniform vec3 uDawn; // how far the dark has run from the thread and how far it can, then the mend's x, its width, what dark it leaves
float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float noise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
vec2 toScreen(vec2 w){ return (w-uCam.xy)*uCam.z+uView*.5; }
float pullAt(vec2 w){
  float t=distance(w,uTail.xy)/uTail.z;
  float x=clamp((uPull*(1.+uTail.w)-t)/uTail.w,0.,1.);
  return x*x*(3.-2.*x)*(1.-uUni)+uPull*uUni; }
float nightAt(vec2 w){
  float x=clamp((uDusk.x*1.6-distance(w,uTail.xy)/uDusk.y)/.6,0.,1.);
  return x*x*(3.-2.*x)*mix(uDawn.z,1.,smoothstep(uDawn.x-uDawn.y,uDawn.x+uDawn.y,w.x)); }
vec4 simAt(vec2 r){ return texture(uSim,((r+uSimMap.x)/uSimMap.y+.5)/uSimMap.zw); }
float puckH(vec2 w,float drawn){
  vec4 t=texture(uPuck,(w-uPuckRect.xy)/uPuckRect.zw);
  return ((t.r*uPuckAmp.x+t.g*uPuckAmp.y)*drawn+t.b*uPuckAmp.z); }
// folds that run back from a point where the cloth is being tugged
float foldH(vec2 r){
  float h=0.;
  for(int i=0;i<2;i++){
    vec4 g=uGrab[i]; float m=length(g.zw); if(m<.5) continue;
    vec2 d=g.zw/m, q=r-g.xy; float al=-dot(q,d), ac=dot(q,vec2(-d.y,d.x));
    float R=130.+m*1.6; if(dot(q,q)>R*R*5.) continue; float fan=26.+max(al,0.)*.16;
    h+=min(m,90.)*.075*exp(-dot(q,q)/(R*R))*smoothstep(-46.,60.,al)*cos(ac/fan*3.1416);
  }
  return h; }
vec2 slope(vec2 w,vec2 r,float flat_){
  float e=.42, drawn=pullAt(w)*(1.-.85*flat_);
  vec2 g=vec2(puckH(w+vec2(e,0),drawn)-puckH(w-vec2(e,0),drawn),puckH(w+vec2(0,e),drawn)-puckH(w-vec2(0,e),drawn))/(2.*e);
  if(max(dot(uGrab[0].zw,uGrab[0].zw),dot(uGrab[1].zw,uGrab[1].zw))>.25)
    g+=vec2(foldH(r+vec2(3,0))-foldH(r-vec2(3,0)),foldH(r+vec2(0,3))-foldH(r-vec2(0,3)))/6.;
  return g; }
vec2 deform(vec2 r){ vec4 s=simAt(r); vec2 c=(r-uView*vec2(.5,.45))/max(uView.x,uView.y); return r+s.xy+c*s.z*.12; }
`;
const WEAVE = `
// returns height 0..1, how open the fabric is 0..1
vec2 knitW(vec2 w,float a,float b){
  float x=w.x/a; float cx=abs(fract(x)-.5);
  float s=fract(w.y/b+cx*1.15+floor(x)*.0);
  float yarn=1.-pow(abs(2.*s-1.),2.2);
  float col=smoothstep(.0,.13,cx)*(1.-smoothstep(.40,.5,cx));
  float h=yarn*(.35+.65*col);
  float o=(1.-smoothstep(.0,.34,h));
  return vec2(h,o); }
vec2 twillW(vec2 w){
  vec2 p=w/.30; float d=fract((p.x+p.y)/3.);
  float rib=1.-pow(abs(2.*d-1.),2.);
  float y=.5+.5*sin(p.x*6.2832), z=.5+.5*sin(p.y*6.2832);
  float h=rib*.62+.38*mix(z,y,smoothstep(.35,.65,d));
  return vec2(h,(1.-smoothstep(.02,.32,h))*.7); }
vec2 fleeceW(vec2 w){
  vec2 k=knitW(w,.62,.46);
  float f=noise(w*5.)*.5+noise(w*11.+3.)*.3+noise(vec2(w.x*24.+noise(w*3.)*9.,w.y*7.))*.2;
  return vec2(mix(k.x,f,.55),k.y*.35*smoothstep(.35,.7,f)); }
vec2 weave(vec2 w,int t){
  if(t==0) return twillW(w);
  if(t==1) return knitW(w,.82,.60);
  if(t==2) return fleeceW(w);
  return knitW(w,1.18,.84); }
float yarnMM(int t){ return t==0?.45:t==1?.6:t==2?.5:.84; }
`;
export const CLOTH_VS =
  COMMON +
  `
layout(location=0) in vec2 aGrid; out vec2 vR; out vec3 vN; out float vFlat, vDark;
void main(){
  vec2 r=aGrid*(uView+2.*uSimMap.x)-uSimMap.x;
  vec4 s=simAt(r); float e=uSimMap.y;
  float gx=simAt(r+vec2(e,0)).z-simAt(r-vec2(e,0)).z, gy=simAt(r+vec2(0,e)).z-simAt(r-vec2(0,e)).z;
  vR=r; vN=vec3(gx,gy,0.)/(2.*e); vFlat=s.w; vDark=nightAt((r-uView*.5)/uCam.z+uCam.xy);
  vec2 p=deform(r)/uView*2.-1.; gl_Position=vec4(p.x,-p.y,0,1); }`;
export const CLOTH_FS =
  COMMON +
  WEAVE +
  `
in vec2 vR; in vec3 vN; in float vFlat, vDark;
uniform vec3 uDyeA,uDyeB,uDeepA,uDeepB; uniform int uTypeA,uTypeB; uniform vec4 uDip; // origin mm, radius, softness
uniform sampler2D uGapA,uGapB; uniform vec4 uGapRectA; uniform float uMendX,uMendW,uGapGain,uSunI;
layout(location=0) out vec4 c0; layout(location=1) out vec4 c1; layout(location=2) out vec4 c2;
vec2 wv(vec2 w,int t,float px,out vec2 g){
  float k=.30*smoothstep(2.2,6.,yarnMM(t)*px)+.70*smoothstep(9.,30.,yarnMM(t)*px); vec2 a=weave(w,t);
  g=vec2(0); if(k>.01){ float e=.03; g=(vec2(weave(w+vec2(e,0),t).x,weave(w+vec2(0,e),t).x)-a.x)/e*k*yarnMM(t)*.42; }
  return mix(vec2(.62,.18),a,k); }
void main(){
  vec2 w=(vR-uView*.5)/uCam.z+uCam.xy; float px=uCam.z*uDpr;
  float dipD=1e3,k=1.;
  if(uDip.z<9e3){ dipD=uDip.z-distance(w,uDip.xy)+(noise(w*.55)-.5)*7.+(noise(w*2.3)-.5)*2.2+(noise(vec2(w.x*9.,w.y*.6))-.5)*1.6; k=smoothstep(0.,uDip.w,dipD); }
  vec2 ga,gb,wa=vec2(0),wb=vec2(0); ga=gb=vec2(0);
  if(k<.999) wa=wv(w,uTypeA,px,ga); if(k>.001) wb=wv(w,uTypeB,px,gb);
  vec2 W=mix(wa,wb,k), gw=mix(ga,gb,k);
  float dark=vDark;
  vec3 dye=mix(uDyeA,uDyeB,k), lit=dye/max(max(dye.r,dye.g),dye.b); dye=mix(dye,mix(uDeepA,uDeepB,k),dark); dye*=1.-.35*k*(1.-smoothstep(0.,uDip.w*3.,dipD)); // wet edge
  dye*=.96+.08*noise(w*vec2(.35,2.4))*noise(w*vec2(3.1,.4));
  vec2 g=slope(w,vR,vFlat)+vN.xy;
  vec3 N=normalize(vec3(-(g*1.5+gw*.55),1.));
  float d=max(dot(N,uKey),0.)/uKey.z;
  float sun=uSunI*(.86+.62*exp(-dot(vR-uSun,vR-uSun)/(uView.x*uView.x*.07+uView.y*uView.y*.05)));
  float thick=1./(1.+1.3*dot(g,g));
  float p=pullAt(w);
  vec2 uv=(w-uGapRectA.xy)/uGapRectA.zw;
  vec4 gB=texture(uGapB,uv); vec2 mk=smoothstep(.12,.5,mix(texture(uGapA,uv).rg,gB.rg,k));
  float md=1.-smoothstep(uMendX-uMendW,uMendX,w.x);
  float open_=mix(mk.r,mk.g,md)*p*uGapGain*mix(1.,smoothstep(gB.b+.10,gB.b+.22,uPull),uUni*step(uPull,.999));
  // surface light from the room, then light that came through from the window behind
  c0=vec4((dye*(.10+.46*pow(d,1.7))*(.72+.4*W.x)+mix(dye,vec3(1.),.5)*.34*pow(max(d-1.,0.),1.2))*exp(-dark),1);
  c1=vec4(0);
  vec3 thru=dye*sun*(.42+.30*W.x+.75*W.y)*thick*.80*(.55+.45*d)*exp(-.55*dark);
  float sunG=.55+1.0*exp(-dot(vR-uSun,vR-uSun)/(uView.x*uView.x*.06+uView.y*uView.y*.05));
  vec3 day=mix(lit,vec3(1.,.95,.82),.62);
  thru+=day*open_*mix(sunG,1.1+.5*sunG,dark)*(1.7+6.5*W.y+1.2*W.x);
  c2=vec4(thru,1); }`;
export const THREAD_VS =
  COMMON +
  `
layout(location=0) in vec2 aC; layout(location=1) in vec4 aSeg; layout(location=2) in float aLift;
layout(location=3) in vec4 aCol; layout(location=4) in vec3 aMisc; layout(location=5) in vec2 aT; layout(location=6) in vec4 aNight;
out vec2 vP; out vec2 vDim; flat out vec3 vAlb; flat out vec2 vDir; flat out float vSeed; flat out int vMat; flat out float vLift; out vec2 vG;
flat out vec2 vSh; flat out float vRoom;
void main(){
  float gr=clamp((uTime-aT.x)/.10,0.,1.), un=clamp((uTime-aT.y)/.12,0.,1.);
  vMat=int(aMisc.z+.5);
  if(gr<=0.||un>=1.){ gl_Position=vec4(2,2,2,1); return; }
  vec2 a=aSeg.xy,b=aSeg.zw; b=mix(a,b,gr); a=mix(a,b,un);
  vec2 ra=toScreen(a), rb=toScreen(b);
  vec2 sa=deform(ra)*uDpr, sb=deform(rb)*uDpr;
  vec2 d=sb-sa; float L=length(d); d=L>1e-4?d/L:vec2(1,0); vec2 n=vec2(-d.y,d.x);
  float hw=aMisc.x*.5*uCam.z*uDpr;
  float lift=aLift*uCam.z*uDpr + un*(1.-un)*24.*uDpr;
  vLift=lift; vec2 off=-uKey.xy*(hw*(vMat==1?.30:.55)+lift*.55); vSh=vec2(dot(off,d),dot(off,n));
  float soft=hw*.5+lift*.3;
  float m=soft*2.2+1.5+abs(vSh.y), me=(vMat==0?soft*1.2+abs(vSh.x)+1.5:hw+soft*2.2+abs(vSh.x)+1.5);
  vP=vec2(mix(-me,L+me,aC.y),aC.x*(hw+m)); vDim=vec2(L,hw);
  float dark=nightAt(a); vRoom=1.-uQuiet*dark;
  vAlb=pow(mix(aCol.rgb,aNight.rgb,smoothstep(.26,.38,dark)),vec3(2.2)); vDir=d; vSeed=aMisc.y;
  vec2 mid=mix(a,b,aC.y); vec2 rm=mix(ra,rb,aC.y); vec4 s=simAt(rm); float e=uSimMap.y;
  vG=slope(mid,rm,s.w)+vec2(simAt(rm+vec2(e,0)).z-simAt(rm-vec2(e,0)).z,simAt(rm+vec2(0,e)).z-simAt(rm-vec2(0,e)).z)/(2.*e);
  vec2 p=(mix(sa,sb,aC.y)+d*(vP.x-L*aC.y)+n*vP.y - vec2(0,lift*.35))/(uView*uDpr)*2.-1.; gl_Position=vec4(p.x,-p.y,0,1); }`;
export const THREAD_FS =
  COMMON +
  `
in vec2 vP; in vec2 vDim; flat in vec3 vAlb; flat in vec2 vDir; flat in float vSeed; flat in int vMat; flat in float vLift; in vec2 vG; flat in vec2 vSh; flat in float vRoom;
layout(location=0) out vec4 c0; layout(location=1) out vec4 c1; layout(location=2) out vec4 c2;
float sd(vec2 p,float L,float hw){
  if(vMat==0) return max(abs(p.y)-hw,max(-p.x,p.x-L));
  if(vMat==3||vMat==4){ // needle and pin: x runs from eye/head to tip
    float t=clamp(p.x/L,0.,1.); float w=vMat==3?hw*(1.-.94*smoothstep(.55,1.,t))*(.86+.14*smoothstep(.0,.08,t)):hw*.34*(1.-.8*smoothstep(.8,1.,t));
    float dd=length(vec2(p.x-clamp(p.x,0.,L),p.y))-w;
    if(vMat==4) dd=min(dd,length(p)-hw*1.0);
    return dd; }
  return length(vec2(p.x-clamp(p.x,0.,L),p.y))-hw; }
void main(){
  float L=vDim.x,hw=vDim.y; vec2 p=vP;
  float e=sd(p,L,hw);
  float cov=clamp(.5-e,0.,1.);
  if(vMat==3){ vec2 q=p-vec2(L*.10,0); float hole=length(vec2(q.x-clamp(q.x,-L*.045,L*.045),q.y))-hw*.36; cov*=clamp(.5+hole,0.,1.); }
  float soft=hw*.42+vLift*.28;
  float es=sd(p-vSh,L,hw);
  float sh=(vMat==0?.46:vMat==1?.26:.50)*exp(-max(es,0.)/max(soft,.6)*1.3)/(1.+vLift*.012);
  if(vMat==5){ // an empty needle hole: a dark lip, and the window behind it
    float lip=clamp(.5-e,0.,1.)*.86; cov=clamp(.5-(e+hw*.52),0.,1.); float s=exp(-dot(gl_FragCoord.xy/uDpr-vec2(uSun.x,uView.y-uSun.y),gl_FragCoord.xy/uDpr-vec2(uSun.x,uView.y-uSun.y))/(uView.x*uView.x*.16));
    c0=vec4(0,0,0,max(lip,cov)); c1=vec4(0); c2=vec4(vec3(1.,.93,.80)*(2.2+3.2*s)*cov,cov); return; }
  if(cov+sh<.012) discard;
  float v=clamp(p.y/hw,-1.,1.), nz=sqrt(max(1.-v*v,0.)); vec2 n2=vec2(-vDir.y,vDir.x);
  vec3 col; vec3 alb=vAlb;
  vec3 V=vec3(0,0,1),H=normalize(uKey+V);
  if(vMat>=3){
    vec3 N=normalize(vec3(n2*v*1.1,nz+.12)); float s=dot(N,uKey);
    if(vMat==4 && length(p)<hw*1.02){ vec2 q=p/hw; N=normalize(vec3(vDir*q.x+n2*q.y,sqrt(max(1.-dot(q,q),0.))+.05));
      col=alb*(.35+.8*max(dot(N,uKey),0.))+pow(max(dot(N,H),0.),70.)*1.2; }
    else { float band=.5+.5*sin(v*3.4+.9+dot(vDir,uKey.xy)*2.); col=vec3(.62,.66,.72)*(.10+.95*band*band)+pow(max(dot(N,H),0.),40.)*1.1+vec3(1.,.97,.9)*1.8*exp(-pow((p.x/L-vSeed)*8.,2.)); alb=vec3(.4); } // the seed carries a glint along the steel
  } else {
    float lod=smoothstep(2.2,5.5,hw), fine=smoothstep(7.,16.,hw);
    float xu=(p.x+(vMat==2?vSeed*uDpr:vSeed*40.))/hw;
    // two plies laid round each other, about forty degrees off the axis
    float q=xu/2.5+asin(v)*.34; float f=fract(q)-.5; float groove=smoothstep(.30,.5,abs(f));
    vec2 ply=normalize(vec2(1.,.85))*f*1.5*lod;
    float fib=0.; if(fine>0.) fib=(noise(vec2(xu*.55+v*1.2,(v+xu*.18)*15.+vSeed*90.))-.5)*fine;
    float ax=min(p.x,L-p.x)/hw; if(vMat!=0) ax=vMat==2?9.:ax+1.1;
    float dive=exp(-max(ax,0.)*.95); float sg=p.x<L*.5?-1.:1.;
    float tilt=dive*.95*sg;
    vec3 N=normalize(vec3(vDir*(tilt+ply.x)+n2*(v*1.05+ply.y+fib*.5)-vG*1.1,nz+.22));
    vec3 T=normalize(vec3(vDir+n2*(.16*lod*sin(q*6.2832)+fib*.25),-(tilt*.75)-dot(vDir,-vG)));
    float nl=dot(N,uKey), df=clamp((nl+.25)/1.25,0.,1.);
    float th=dot(T,H), s2=sqrt(max(1.-th*th,0.));
    float th2=dot(normalize(T+N*.12),H), s3=sqrt(max(1.-th2*th2,0.));
    float body=clamp(nl*1.3+.1,0.,1.);
    float spec=pow(s2,90.)*.42*body, sheen=pow(s3,14.)*.20*body;
    float ao=(.50+.50*nz)*mix(1.,.42,dive)*(1.-.42*groove*lod);
    alb*=.90+.20*fract(vSeed*7.31)+fib*.45;
    col=alb*(.16+1.02*df)*ao+(alb*1.1+vec3(.15,.17,.21)*(.25+alb))*(spec+sheen)*1.6*mix(1.,.5,dive)*(1.-.5*groove*lod);
  }
  c0=vec4(col*cov*(vMat<3?vRoom:1.),cov+(1.-cov)*sh);
  c1=vec4(alb*cov,cov);
  c2=vec4(0,0,0,clamp(1.05-e,0.,1.)*step(.001,cov+clamp(1.05-e,0.,1.))); }`;
export const PATCH_VS =
  COMMON +
  `
layout(location=0) in vec2 aQ; uniform vec4 uBox; uniform vec2 uPad; out vec2 vQ; out vec2 vR;
void main(){ vec2 r=mix(uBox.xy-uPad,uBox.zw+uPad,aQ); vQ=r-uBox.xy; vR=r; vec2 p=deform(r)/uView*2.-1.; gl_Position=vec4(p.x,-p.y,0,1); }`;
export const PATCH_FS =
  COMMON +
  WEAVE +
  `
in vec2 vQ; in vec2 vR; uniform vec4 uBox; uniform vec3 uDye; uniform int uKind,uType; uniform float uMM,uLiftP,uLive;
layout(location=0) out vec4 c0; layout(location=1) out vec4 c1; layout(location=2) out vec4 c2;
float shape(vec2 q,vec2 b){
  if(uKind==1) return max(-q.y,q.y-b.y);
  float z=7.; vec2 t=abs(fract(q/z)-.5)*z; // pinking shears
  vec2 m=min(q,b-q); return -min(m.x-t.y*.9,m.y-t.x*.9); }
void main(){
  vec2 b=uBox.zw-uBox.xy; float e=shape(vQ,b)*uDpr; float cov=clamp(.5-e,0.,1.);
  float es=shape(vQ+uKey.xy*(3.+uLiftP*9.),b); float sh=.42*exp(-max(es,0.)/(3.+uLiftP*8.));
  if(uKind==1) sh=.42*exp(-max(shape(vQ+uKey.xy*4.,b),0.)/5.);
  if(cov+sh<.01) discard;
  vec2 w=vQ/10.5; vec3 col,tr; vec3 dye=uDye;
  if(uKind==1){
    w=vQ/9.; float r=abs(fract(w.y*3.)-.5)*2.; vec2 g=vec2(0,(fract(w.y*3.)-.5)*.35);
    float mm=(vR.x-uView.x*.5)/uMM; float a=abs(fract(mm+.5)-.5)*uMM*uDpr; float i=floor(mm+.5);
    float five=step(abs(fract(i/5.+.5)-.5),.01), h=(five>.5?26.:15.);
    float tk=clamp(1.3*uDpr*.5+.5-a,0.,1.)*step(vQ.y,h);
    float hf=abs(fract(mm)-.5)*uMM*uDpr; tk=max(tk,uMM>18.?clamp(.6*uDpr*.5+.5-hf,0.,1.)*step(vQ.y,8.):0.);
    dye=mix(dye,vec3(.006,.007,.014),tk);
    vec3 N=normalize(vec3(-g,1)); col=dye*(.60+.42*dot(N,uKey)/uKey.z)*(.86+.14*r)*(1.-.25*exp(-min(vQ.y,b.y-vQ.y)/3.)); tr=dye*.06;
  } else {
    vec2 a=weave(w,uType); float k=.04; vec2 g=(vec2(weave(w+vec2(k,0),uType).x,weave(w+vec2(0,k),uType).x)-a.x)/k*yarnMM(uType)*.4;
    vec2 q=vQ/b-.5; vec3 N=normalize(vec3(-g*.55+q*.35,1));
    float d=max(dot(N,uKey),0.)/uKey.z;
    col=dye*(.16+.62*pow(d,1.4))*(.72+.4*a.x)*(1.+.25*uLive); tr=dye*(.10+.22*a.y+.1*a.x);
  }
  col*=1.-uQuiet*nightAt((vR-uView*.5)/uCam.z+uCam.xy);
  c0=vec4(col*cov,cov+(1.-cov)*sh); c1=vec4(dye*cov,cov); c2=vec4(tr*cov,cov); }`;
export const QUAD_VS = `#version 300 es
layout(location=0) in vec2 aQ; out vec2 vUv; void main(){ vUv=aQ; gl_Position=vec4(aQ*2.-1.,0,1); }`;
export const DOWN_FS = `#version 300 es
precision highp float; in vec2 vUv; uniform sampler2D uT; uniform vec2 uPx; uniform float uCut; out vec4 o;
void main(){ vec3 s=vec3(0); vec2 h=uPx;
  s+=texture(uT,vUv).rgb*.25;
  s+=(texture(uT,vUv+h*vec2(1,1)).rgb+texture(uT,vUv+h*vec2(-1,1)).rgb+texture(uT,vUv+h*vec2(1,-1)).rgb+texture(uT,vUv+h*vec2(-1,-1)).rgb)*.125;
  s+=(texture(uT,vUv+h*vec2(2,0)).rgb+texture(uT,vUv+h*vec2(-2,0)).rgb+texture(uT,vUv+h*vec2(0,2)).rgb+texture(uT,vUv+h*vec2(0,-2)).rgb)*.0625;
  if(uCut>0.){ float m=max(s.r,max(s.g,s.b)); s*=smoothstep(uCut,uCut*1.7,m); }
  o=vec4(s,1); }`;
export const UP_FS = `#version 300 es
precision highp float; in vec2 vUv; uniform sampler2D uT; uniform vec2 uPx; uniform float uK; out vec4 o;
void main(){ vec3 s=texture(uT,vUv).rgb*4.; vec2 h=uPx;
  s+=2.*(texture(uT,vUv+h*vec2(1,0)).rgb+texture(uT,vUv-h*vec2(1,0)).rgb+texture(uT,vUv+h*vec2(0,1)).rgb+texture(uT,vUv-h*vec2(0,1)).rgb);
  s+=texture(uT,vUv+h).rgb+texture(uT,vUv-h).rgb+texture(uT,vUv+h*vec2(1,-1)).rgb+texture(uT,vUv-h*vec2(1,-1)).rgb;
  o=vec4(s/16.*uK,uK); }`;
export const FINAL_FS = `#version 300 es
precision highp float; in vec2 vUv; uniform sampler2D uC0,uC1,uC2,uB0,uB1; uniform float uFlood, uExposure, uSpill; uniform vec2 uOrigin; out vec4 o;
float h(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
void main(){
  vec3 surf=texture(uC0,vUv).rgb, thru=texture(uC2,vUv).rgb; vec4 alb=texture(uC1,vUv);
  vec3 near=texture(uB1,vUv).rgb, air=texture(uB0,vUv).rgb;
  vec3 c=surf+thru+near*(alb.rgb*2.6+.05*alb.a)*(1.+.8*uSpill)+air*(.34+.25*uSpill)+near*.55*uSpill;
  c*=uExposure; vec3 x=max(c-.62,0.); c=min(c,vec3(.62))+.38*(1.-exp(-x/.42));
  c=mix(12.92*c,1.055*pow(max(c,1e-5),vec3(1./2.4))-.055,step(.0031308,c));
  if(uFlood > 0.){
    vec2 size=vec2(textureSize(uC0,0));
    float dist=length((vUv-uOrigin)*size)/length(size);
    float rim=uFlood*(length(max(uOrigin,1.-uOrigin)*size)/length(size)+.5), glow=1.-smoothstep(rim-.5,rim,dist);
    c=mix(c,vec3(1.,.982,.95),glow);
  }
  o=vec4(c+(h(gl_FragCoord.xy)-.5)/255.,1); }`;
