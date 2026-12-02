// MiroXcut — эффекты, генераторы и общие помощники.
// Здесь живут все эффекты (FX — описание и ползунки, RUN — как рисуется кадр).
// Чтобы добавить свой эффект: добавь запись в FX (название, категория, параметры)
// и функцию с тем же ключом в RUN(src, dst, t, k, p, seed, layer).
'use strict';
let W=1280,H=720;            // размер кадра проекта
let A,B,C,T1,T2,Dm;          // рабочие буферы
const rnd=(i,s)=>{const x=Math.sin(i*127.1+s*311.7)*43758.5453;return x-Math.floor(x)};
const nz=(x,s)=>Math.sin(x+s*12.9)*.5+Math.sin(x*2.13+s*7.7)*.3+Math.sin(x*4.37+s*3.1)*.2;
const mkb=()=>{const c=document.createElement('canvas');c.width=W;c.height=H;return{c,x:c.getContext('2d')}};
const reset=c=>{c.setTransform(1,0,0,1,0,0);c.globalAlpha=1;c.filter='none';c.globalCompositeOperation='source-over';c.shadowBlur=0};
let shaderCapture=null;
const copy=(s,d)=>{if(shaderCapture)return;reset(d.x);d.x.drawImage(s.c,0,0)};
const gr=[0,1,2].map(()=>{const c=document.createElement('canvas');c.width=c.height=256;const g=c.getContext('2d'),im=g.createImageData(256,256);for(let i=0;i<im.data.length;i+=4){const v=Math.random()*255;im.data[i]=im.data[i+1]=im.data[i+2]=v;im.data[i+3]=255}g.putImageData(im,0,0);return c});
const sc=()=>Math.min(W,H)/720;
const cover=(mx,my,r)=>{r=Math.abs(r);const a=Math.max(W/H,H/W);return(Math.cos(r)+a*Math.sin(r))*(1+2*Math.max(mx/W,my/H))};
function xform2d(s,d,n,fn,cov){if(window.miroRaster?.transform?.(s,d,n,fn,cov))return;const c=d.x;reset(c);c.fillStyle='#000';c.fillRect(0,0,W,H);for(let i=0;i<n;i++){const T=fn(n>1?i/(n-1):0);c.globalAlpha=1/(i+1);c.filter=T.f||'none';c.setTransform(1,0,0,1,W/2+(T.x||0),H/2+(T.y||0));if(T.r)c.rotate(T.r);const z=(T.s||1)*(cov||1);c.scale(z,z);c.drawImage(s.c,-W/2,-H/2)}reset(c)}
// Трансформ + моушн-блюр на видеокарте: траектория делится на N отрезков, каждый пиксель берёт свою точку внутри отрезка,
// сумма во float. Число шагов растёт с длиной смаза в пикселях — смаз гладкий, без «гребёнки» и полос.
let FXF=null;
function xform(s,d,n,fn,cov){const T0=fn(0),flt=T0.f&&T0.f!=='none'?T0.f:'';if(flt.includes('blur')||!glInit()){xform2d(s,d,n,fn,cov);return}
 const pt=T=>[(T.x||0)/H,-(T.y||0)/H,-(T.r||0),(T.s||1)*(cov||1)];let N=1;
 if(n>1){const a=pt(T0),b=pt(fn(1)),m=pt(fn(.5)),R=Math.hypot(W,H)/2/H,sp=(q,w)=>Math.hypot(q[0]-w[0],q[1]-w[1])+Math.abs(q[2]-w[2])*R+Math.abs(q[3]-w[3])*R;const px=(sp(a,m)+sp(m,b))*H;N=Math.max(8,Math.min(39,Math.ceil(px/1.5)))}
 const S=[];for(let i=0;i<=N;i++)S.push(...pt(N>1?fn(i/N):T0));while(S.length<160)S.push(...S.slice(-4));
 glFx(s,d,{mode:5,n:N,S,jit:N>1?1:0});
 if(flt){if(!FXF){FXF=document.createElement('canvas')}if(FXF.width!==W||FXF.height!==H){FXF.width=W;FXF.height=H}const f=FXF.getContext('2d');f.clearRect(0,0,W,H);f.drawImage(d.c,0,0);reset(d.x);d.x.filter=flt;d.x.drawImage(FXF,0,0);reset(d.x)}}
function rgbSplit(s,d,dx,dy){const c=d.x;reset(c);c.fillStyle='#000';c.fillRect(0,0,W,H);c.globalCompositeOperation='lighter';const z=1+2*(Math.abs(dx)+Math.abs(dy))/Math.min(W,H);for(const[col,ox,oy]of[['#f00',dx,dy],['#0f0',0,0],['#00f',-dx,-dy]]){const x=T1.x;reset(x);x.fillStyle='#000';x.fillRect(0,0,W,H);x.setTransform(z,0,0,z,W/2*(1-z)+ox,H/2*(1-z)+oy);x.drawImage(s.c,0,0);reset(x);x.globalCompositeOperation='multiply';x.fillStyle=col;x.fillRect(0,0,W,H);reset(x);c.drawImage(T1.c,0,0)}reset(c)}
const P=(k,l,min,max,v,st)=>({k,l,min,max,v,st:st||1});
const COL=v=>({k:'col',l:'Цвет',t:'color',v:v||'#ffffff'});
const FONTS=[['Russo One',400],['Unbounded',800],['Rubik',800],['Inter',800]];
const CAT={mot:['Движение','#e2553a'],blr:['Блюр','#3f7fe0'],sty:['Стиль','#c9478a'],lit:['Свет','#c99a1e'],col:['Фильтр','#24a07c'],txt:['Текст','#8e63e6'],dist:['Искажение','#1fa6bd'],my:['Пресет','#d4703a']};
const ENV=[['soft','Мягкий удар — держится и плавно гаснет'],['hit','Удар — резко и затухает'],['fade','Плавно — вход и выход'],['rise','Нарастание'],['flat','Постоянно']];
const FX={
 shake:{n:'Шейк',c:'mot',e:'hit',d:.4,p:[P('amp','Сила, px',0,250,60),P('freq','Частота, Гц',1,40,14),P('rot','Поворот, °',0,25,4),P('zoom','Доп. зум, %',0,60,6),P('blur','Моушн-блюр',0,1,.7,.05)]},
 cam:{n:'Ручная камера',c:'mot',e:'flat',d:3,p:[P('amp','Сила, px',0,80,14),P('freq','Частота, Гц',.2,6,1.2,.1),P('rot','Поворот, °',0,8,1.2,.1),P('blur','Моушн-блюр',0,1,.2,.05)]},
 punch:{n:'Зум-панч',c:'mot',e:'hit',d:.35,p:[P('amount','Зум, %',0,120,30),P('blur','Зум-блюр',0,1,.8,.05)]},
 twitch:{n:'Твич',c:'mot',e:'flat',d:.6,p:[P('rate','Скачков в сек',1,30,14),P('pos','Сдвиг, px',0,200,40),P('scale','Масштаб, %',0,40,8),P('bright','Яркость, %',0,150,40),P('blur','Моушн-блюр',0,1,.6,.05)]},
 swing:{n:'Свинг',c:'mot',e:'fade',d:1,p:[P('angle','Угол, °',0,45,8),P('freq','Частота, Гц',.1,10,1.5,.1),P('blur','Моушн-блюр',0,1,.5,.05)]},
 dirblur:{n:'Направленный блюр',c:'blr',e:'hit',d:.3,p:[P('len','Длина, px',0,300,90),P('angle','Угол, °',0,180,0)]},
 radial:{n:'Радиальный блюр',c:'blr',e:'hit',d:.3,p:[P('amount','Сила, %',0,60,15)]},
 gblur:{n:'Размытие',c:'blr',e:'fade',d:.6,p:[P('radius','Радиус, px',0,60,12)]},
 rgb:{n:'RGB-сдвиг',c:'sty',e:'hit',d:.3,p:[P('amount','Сдвиг, px',0,80,14),P('angle','Угол, °',0,180,0)]},
 glitch:{n:'Глитч',c:'sty',e:'flat',d:.4,p:[P('amount','Сила',0,100,40),P('slices','Полос',1,30,10),P('rate','Смен в сек',1,30,16),P('rgb','RGB, px',0,60,16)]},
 glow:{n:'Глоу',c:'sty',e:'flat',d:2,p:[P('radius','Радиус, px',2,80,22),P('amount','Сила, %',0,100,60),P('thr','Порог',0,100,45),P('boost','Яркость, %',50,300,130)]},
 invert:{n:'Инверсия',c:'sty',e:'hit',d:.12,p:[P('amount','Сила, %',0,100,100)]},
 flash:{n:'Вспышка',c:'lit',e:'hit',d:.18,p:[P('amount','Сила, %',0,100,85),COL()]},
 strobe:{n:'Стробоскоп',c:'lit',e:'flat',d:.8,p:[P('rate','Миганий в сек',2,30,12),P('amount','Сила, %',0,100,70),COL()]},
 vignette:{n:'Виньетка',c:'col',e:'flat',all:1,p:[P('amount','Сила, %',0,100,55),P('size','Размер, %',10,100,60)]},
 color:{n:'Цветокор',c:'col',e:'flat',all:1,p:[P('bright','Яркость',-100,100,0),P('contrast','Контраст',-100,100,18),P('sat','Насыщенность',-100,100,15),P('hue','Оттенок, °',-180,180,0)]},
 grain:{n:'Зерно',c:'col',e:'flat',all:1,p:[P('amount','Сила, %',0,100,25),P('size','Размер',1,4,1.5,.1)]},
 letterbox:{n:'Кинорамка',c:'col',e:'flat',all:1,p:[P('amount','Сила, %',0,100,50)]},
 text:{n:'Текст',c:'txt',e:'flat',d:2,p:[{k:'text',l:'Текст',t:'text',v:'НОЧНОЙ ДРИФТ'},{k:'font',l:'Шрифт',o:FONTS.map(f=>[f[0],f[0]]),v:'Russo One'},P('size','Размер',10,300,96),COL(),P('x','По горизонтали, %',0,100,50),P('y','По вертикали, %',0,100,50),P('stroke','Обводка',0,20,0),P('glow','Свечение',0,80,20),{k:'anim',l:'Анимация',o:[['none','Нет'],['pop','Поп'],['zoom','Наезд'],['shake','Тряска'],['type','Печать']],v:'pop'}]}
};
const RUN={
 shake(s,d,t,k,p,sd){const A=p.amp*sc()*k,sh=p.blur*.05,n=p.blur>0?Math.min(12,2+Math.round(p.blur*10)):1;xform(s,d,n,f=>{const w=(t-f*sh)*p.freq*6.283;return{x:nz(w,sd)*A,y:nz(w,sd+5)*A,r:nz(w,sd+9)*p.rot*k*Math.PI/180,s:1+(p.zoom||0)/100*k}},cover(A,A,p.rot*k*Math.PI/180))},
 punch(s,d,t,k,p){const S=1+p.amount/100*k;xform(s,d,p.blur>0?10:1,f=>({s:Math.max(1,S*(1-f*p.blur*.14*k))}))},
 twitch(s,d,t,k,p,sd){const i=Math.floor(t*p.rate),m=p.pos*sc()*k;const T=j=>({x:(rnd(j,sd)*2-1)*m,y:(rnd(j,sd+1)*2-1)*m*.6,s:1+rnd(j,sd+2)*p.scale/100*k,b:Math.max(0,1+(rnd(j,sd+3)*2-1)*p.bright/100*k)});const a=T(i),b=T(i-1);xform(s,d,p.blur>0?8:1,f=>{const q=f*p.blur*.6,L=(u,v)=>u+(v-u)*q;return{x:L(a.x,b.x),y:L(a.y,b.y),s:L(a.s,b.s),f:`brightness(${a.b})`}},cover(m,m*.6,0))},
 swing(s,d,t,k,p){const am=p.angle*k*Math.PI/180;xform(s,d,p.blur>0?8:1,f=>({r:Math.sin((t-f*p.blur*.06)*p.freq*6.283)*am}),cover(0,0,am))},
 dirblur(s,d,t,k,p){const L=p.len*sc()*k,a=p.angle*Math.PI/180;xform(s,d,L>1?14:1,f=>({x:Math.cos(a)*(f-.5)*L,y:Math.sin(a)*(f-.5)*L}),cover(Math.abs(Math.cos(a))*L/2,Math.abs(Math.sin(a))*L/2,0))},
 radial(s,d,t,k,p){xform(s,d,14,f=>({s:1+f*p.amount/100*k}))},
 gblur(s,d,t,k,p){const r=p.radius*sc()*k;xform(s,d,1,()=>({s:1+r*3/Math.min(W,H),f:r>.1?`blur(${r}px)`:'none'}))},
 rgb(s,d,t,k,p){const a=p.angle*Math.PI/180,m=p.amount*sc()*k;rgbSplit(s,d,Math.cos(a)*m,Math.sin(a)*m)},
 glitch(s,d,t,k,p,sd){const i=Math.floor(t*p.rate),n=Math.round(p.slices),m=p.amount*sc()*k*3;copy(s,T2);for(let j=0;j<n;j++){const q=sd+j*7;if(rnd(i,q)>.75)continue;const y=Math.floor(rnd(i,q+1)*H),h=Math.min(H-y,Math.ceil((.01+rnd(i,q+2)*.1)*H));if(h<1)continue;T2.x.drawImage(s.c,0,y,W,h,(rnd(i,q+3)*2-1)*m,y,W,h)}const g=p.rgb*sc()*k;rgbSplit(T2,d,(rnd(i,sd+99)*2-1)*g,(rnd(i,sd+98)*2-1)*g*.3)},
 glow(s,d,t,k,p){copy(s,d);const c=d.x;c.globalCompositeOperation='screen';c.globalAlpha=Math.min(1,p.amount/100*k);c.filter=`contrast(${1+p.thr/40}) brightness(${p.boost/100}) blur(${p.radius*sc()}px)`;c.drawImage(s.c,0,0);reset(c)},
 invert(s,d,t,k,p){copy(s,d);const c=d.x;c.globalCompositeOperation='difference';c.globalAlpha=Math.min(1,p.amount/100*k);c.fillStyle='#fff';c.fillRect(0,0,W,H);reset(c)},
 flash(s,d,t,k,p){copy(s,d);const c=d.x;c.globalAlpha=Math.min(1,p.amount/100*k);c.fillStyle=p.col;c.fillRect(0,0,W,H);reset(c)},
 strobe(s,d,t,k,p){copy(s,d);if(Math.floor(t*p.rate)%2)return;const c=d.x;c.globalAlpha=Math.min(1,p.amount/100*k);c.fillStyle=p.col;c.fillRect(0,0,W,H);reset(c)},
 vignette(s,d,t,k,p){copy(s,d);const c=d.x,r=Math.hypot(W,H)/2,g=c.createRadialGradient(W/2,H/2,r*p.size/100*.8,W/2,H/2,r);g.addColorStop(0,'rgba(0,0,0,0)');g.addColorStop(1,`rgba(0,0,0,${Math.min(1,p.amount/100*k)})`);c.fillStyle=g;c.fillRect(0,0,W,H)},
 color(s,d,t,k,p){const c=d.x;reset(c);c.filter=`brightness(${Math.max(0,1+p.bright/100*k)}) contrast(${Math.max(0,1+p.contrast/100*k)}) saturate(${Math.max(0,1+p.sat/100*k)}) hue-rotate(${p.hue*k}deg)`;c.drawImage(s.c,0,0);reset(c)},
 grain(s,d,t,k,p){copy(s,d);const c=d.x,f=Math.floor(t*24),pat=c.createPattern(gr[f%3],'repeat'),z=p.size*sc();if(pat.setTransform)pat.setTransform(new DOMMatrix().scale(z).translate(rnd(f,1)*256,rnd(f,2)*256));c.globalCompositeOperation='overlay';c.globalAlpha=Math.min(1,p.amount/100*k);c.fillStyle=pat;c.fillRect(0,0,W,H);reset(c)},
 letterbox(s,d,t,k,p){copy(s,d);const c=d.x,h=Math.min(1,p.amount/100*k)*H*.22;c.fillStyle='#000';c.fillRect(0,0,W,h);c.fillRect(0,H-h,W,h)},
 text(s,d,t,k,p,sd,L){copy(s,d);const c=d.x,z=sc(),u=t-L.start;let str=String(p.text||''),q=1,dx=0,dy=0;if(p.anim==='pop'){const v=Math.min(1,u/.3);q=v<1?.4+v*.6+Math.sin(v*Math.PI)*.25:1}else if(p.anim==='zoom'){const v=Math.min(1,u/.5);q=1+(1-v)*(1-v)*1.2}else if(p.anim==='shake'){const w=t*32;dx=nz(w,sd)*12*z;dy=nz(w,sd+3)*12*z}else if(p.anim==='type'){str=str.slice(0,Math.ceil(str.length*Math.min(1,u/Math.max(.2,L.dur*.5))))}if(!str)return;const fw=(FONTS.find(f=>f[0]===p.font)||FONTS[0]);c.globalAlpha=Math.min(1,k);c.translate(W*p.x/100+dx,H*p.y/100+dy);c.scale(q,q);c.font=`${fw[1]} ${p.size*z}px "${fw[0]}",Inter,sans-serif`;c.textAlign='center';c.textBaseline='middle';if(p.stroke>0){c.lineJoin='round';c.lineWidth=p.stroke*z*2;c.strokeStyle='#000';c.strokeText(str,0,0)}if(p.glow>0){c.shadowColor=p.col;c.shadowBlur=p.glow*z}c.fillStyle=p.col;c.fillText(str,0,0);reset(c)}
};
RUN.cam=RUN.shake;

// ===== Искажения на видеокарте (WebGL): рябь, ударная волна, волны, жидкость, пузырь =====
// Кадр загружается в шейдер, каждый пиксель смещается по формуле волны,
// плюс блик (light) и цветная кайма (ca) — как у Sapphire S_WarpRipple / S_WarpWaves.
const GLV='attribute vec2 p;varying vec2 v;void main(){v=p*0.5+0.5;gl_Position=vec4(p,0.0,1.0);}';
const GLF=`precision highp float;varying vec2 v;uniform sampler2D T,D,E;uniform vec2 R,C;
uniform float mode,k,time,prog,amp,wl,spd,decay,ca,light,ang,width,rad,n,lens,stc,jit;uniform vec4 S[40];uniform vec4 LA,LB,LC;
vec2 mir(vec2 u){return 1.0-abs(1.0-mod(u,2.0));}
// Моушн-блюр без полос: каждый пиксель берёт свои промежуточные положения между ключевыми точками траектории
// (стратифицированная выборка со сдвигом), а накопление идёт во float — как в Resolve/Sapphire, без 8-битной «каши».
vec2 hh(vec2 p){p=vec2(dot(p,vec2(127.1,311.7)),dot(p,vec2(269.5,183.3)));return -1.0+2.0*fract(sin(p)*43758.5453);}
float gn(vec2 p){vec2 i=floor(p),f=fract(p);vec2 u=f*f*(3.0-2.0*f);return mix(mix(dot(hh(i),f),dot(hh(i+vec2(1.0,0.0)),f-vec2(1.0,0.0)),u.x),mix(dot(hh(i+vec2(0.0,1.0)),f-vec2(0.0,1.0)),dot(hh(i+vec2(1.0,1.0)),f-vec2(1.0,1.0)),u.x),u.y);}
// фрактальный шум с «эволюцией» во времени: два слоя шума плавно сменяют друг друга
float fbm(vec2 p,float oc,float ev){float a=0.0,w=0.5,nn=0.0;for(int i=0;i<6;i++){if(float(i)>=oc)break;float e=ev*(1.0+float(i)*0.37);float fe=fract(e),ie=floor(e);
 float v=mix(gn(p+hh(vec2(ie,float(i)))*17.0),gn(p+hh(vec2(ie+1.0,float(i)))*17.0),smoothstep(0.0,1.0,fe));a+=v*w;nn+=w;w*=0.5;p=p*2.03+vec2(1.7,9.2);}return a/nn;}
float ign(){return fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(0.06711056,0.00583715))));}
// Резкая выборка (Catmull-Rom, 9 билинейных выборок): при искажении кадр не мылится, как при простой билинейной.
vec3 texCR(vec2 uv){vec2 sp=uv*R-0.5;vec2 tp=floor(sp)+0.5;vec2 f=sp-tp+0.5;
 vec2 w0=f*(-0.5+f*(1.0-0.5*f)),w1=1.0+f*f*(-2.5+1.5*f),w2=f*(0.5+f*(2.0-1.5*f)),w3=f*f*(-0.5+0.5*f);vec2 w12=w1+w2;vec2 o12=w2/w12;
 vec2 t0=(tp-1.0)/R,t3=(tp+2.0)/R,t12=(tp+o12)/R;
 vec3 c=texture2D(T,mir(vec2(t0.x,t0.y))).rgb*w0.x*w0.y+texture2D(T,mir(vec2(t12.x,t0.y))).rgb*w12.x*w0.y+texture2D(T,mir(vec2(t3.x,t0.y))).rgb*w3.x*w0.y
  +texture2D(T,mir(vec2(t0.x,t12.y))).rgb*w0.x*w12.y+texture2D(T,mir(vec2(t12.x,t12.y))).rgb*w12.x*w12.y+texture2D(T,mir(vec2(t3.x,t12.y))).rgb*w3.x*w12.y
  +texture2D(T,mir(vec2(t0.x,t3.y))).rgb*w0.x*w3.y+texture2D(T,mir(vec2(t12.x,t3.y))).rgb*w12.x*w3.y+texture2D(T,mir(vec2(t3.x,t3.y))).rgb*w3.x*w3.y;
 return max(c,0.0);}
void main(){float asp=R.x/R.y;float r0=jit>0.5?ign():0.0;
 if(mode>21.5){
  // АСТРАЛ (по образцу): поверх кадра — увеличенная копия того же кадра, которая растёт и тает. LA: прозрачность копии, масштаб, центр X, Y
  vec2 c=LA.zw;vec2 u=(v-c)/LA.y+c;vec3 a=texCR(v),b=texCR(mir(u));gl_FragColor=vec4(clamp(mix(a,b,LA.x),0.0,1.0),1.0);return;}
 if(mode>19.5){
  // НАЕЗД-ШЕЙК (по образцу, координаты y вниз как в замере): масштаб, поворот, сдвиг, линза + зум/поворот-смаз и экспозиция.
  // LA: масштаб, линза, поворот, зум-смаз; LB: сдвиг X/Y, поворот-смаз; LC: усиление rgb; S[0]: подъём rgb
  vec2 X=vec2(v.x-0.5,0.5-v.y);vec3 col=vec3(0.0);float jr=ign();float ns=(LA.w>0.004||abs(LB.z)>0.002||length(S[1].xy)>0.002)?24.0:1.0;
  for(int i=0;i<24;i++){if(float(i)>=ns)break;float t=ns>1.0?(float(i)+jr)/ns-0.5:0.0;float sc=LA.x*(1.0+LA.w*t),a=LA.z+LB.z*t;vec2 q=X*sc;float r2=dot(q,q);q*=1.0+LA.y*r2;
   float cr=cos(a),sr=sin(a);vec2 u=vec2(cr*q.x-sr*q.y,sr*q.x+cr*q.y)+LB.xy+S[1].xy*t;vec2 uv=vec2(u.x+0.5,0.5-u.y);col+=ns>1.0?texture2D(T,mir(uv)).rgb:texCR(mir(uv));}
  col/=ns;col=clamp(col*LC.rgb+S[0].rgb,0.0,1.0);gl_FragColor=vec4(col,1.0);return;}
 if(mode>18.5){
  // ШИРОКИЙ УГОЛ (по образцу): радиальная функция g(r)=c0+c1 r²+c2 r⁴+c3 r⁶, углы кадра почти на месте. LA — коэффициенты
  vec2 X=v-0.5;float r2=dot(X,X);float gg=LA.x+r2*(LA.y+r2*(LA.z+r2*LA.w));vec2 u=X*gg+0.5;
  gl_FragColor=vec4(clamp(texCR(mir(u)),0.0,1.0),1.0);return;}
 if(mode>17.5){
  // ПОЛЕ СДВИГА ИЗ АТЛАСА. LA: клетка A, клетка B, смесь, сила; LB: столбцов, строк, размер клетки, диапазон; LC: подсветка, кайма, смаз по сдвигу, —
  vec2 X=vec2(v.x,1.0-v.y);vec2 AS=vec2(LB.x,LB.y)*LB.z;
  vec2 dA=vec2(0.0),dB=vec2(0.0);
  for(int q=0;q<2;q++){float ci=q==0?LA.x:LA.y;vec2 cell=vec2(mod(ci,LB.x),floor(ci/LB.x));vec2 pp=clamp(X*LB.z-0.5,0.0,LB.z-1.0);vec2 i0=floor(pp),fr=pp-i0;vec2 i1=min(i0+1.0,LB.z-1.0);
   vec2 acc=vec2(0.0);
   for(int j=0;j<4;j++){vec2 ii=vec2(j==1||j==3?i1.x:i0.x,j>=2?i1.y:i0.y);vec2 wv=vec2(j==1||j==3?fr.x:1.0-fr.x,j>=2?fr.y:1.0-fr.y);
    vec3 t=texture2D(D,(cell*LB.z+ii+0.5)/AS).rgb*255.0;float lo=floor(t.b/16.0+0.001);vec2 e=vec2(floor(t.r+0.5)*16.0+lo,floor(t.g+0.5)*16.0+floor(t.b+0.5)-lo*16.0)/4095.0;
    acc+=((e-0.5)*2.0*LB.w)*wv.x*wv.y;}
   if(q==0)dA=acc;else dB=acc;}
  vec2 dd=mix(dA,dB,LA.z)*LA.w;vec2 sp=X+dd;vec3 col;
  if(S[0].x>0.0005){float jr=ign();vec3 acc=vec3(0.0),ws=vec3(0.0);for(int i=0;i<24;i++){float t=(float(i)+jr)/24.0;float sc=1.0+S[0].x*(t-0.5);vec2 u=(sp-0.5)*sc+0.5;
    vec3 w=mix(vec3(1.0),2.0*clamp(1.5-abs(t-vec3(1.0,0.5,0.0))*3.0,0.0,1.0),S[0].y);acc+=texture2D(T,mir(vec2(u.x,1.0-u.y))).rgb*w;ws+=w;}col=acc/ws;}
  else if(LC.z>0.001){vec2 dv=(dB-dA)*LA.w*LC.z;col=vec3(0.0);float jr=ign();for(int i=0;i<12;i++){float o=(float(i)+jr)/12.0-0.5;vec2 u=sp+dv*o;col+=texture2D(T,mir(vec2(u.x,1.0-u.y))).rgb;}col/=12.0;}
  else col=texCR(mir(vec2(sp.x,1.0-sp.y)));
  if(LC.x>0.0){vec2 AS2=vec2(LB.x,LB.y)*S[0].z;float sa=0.0;for(int q=0;q<2;q++){float ci=q==0?LA.x:LA.y;vec2 cell=vec2(mod(ci,LB.x),floor(ci/LB.x));vec2 pp=clamp(X*S[0].z,0.5,S[0].z-0.5);
    float vv=(texture2D(E,(cell*S[0].z+pp)/AS2).r*255.0-128.0)*2.0/255.0;sa+=q==0?vv*(1.0-LA.z):vv*LA.z;}col+=sa*LC.x;}
  if(LC.y>0.0){vec2 cd=dd*LC.y;col.r=texture2D(T,mir(vec2(sp.x+cd.x,1.0-sp.y-cd.y))).r;col.b=texture2D(T,mir(vec2(sp.x-cd.x,1.0-sp.y+cd.y))).b;}
  gl_FragColor=vec4(clamp(col,0.0,1.0),1.0);return;}
 if(mode>16.5){
  // АСТРАЛ: «душа» — увеличивающиеся/вращающиеся копии кадра поверх оригинала + свечение и вспышка.
  // LA: копии, разлёт, поворот, затухание; LB: свечение, вспышка, радуга, непрозрачность; LC: центр X/Y, порог яркости, сдвиг; S[0] — цвет
  vec3 base=texCR(v);vec3 acc=vec3(0.0);vec3 mx=base;float ws=0.0;vec3 YW=vec3(0.299,0.587,0.114);float jr=ign();
  for(int i=1;i<=32;i++){if(float(i)>LA.x)break;float f=float(i)/LA.x;
   float z=max(0.05,1.0+LA.y*f);float a=LA.z*f;vec2 d=(v-LC.xy)*vec2(asp,1.0);float ca=cos(a),sa=sin(a);
   d=vec2(ca*d.x-sa*d.y,sa*d.x+ca*d.y)/z;vec2 uu=d/vec2(asp,1.0)+LC.xy+vec2(LC.w*f,0.0);
   vec3 g=texture2D(T,mir(uu)).rgb;float l=dot(g,YW);g*=mix(1.0,smoothstep(LC.z,LC.z+0.3,l),step(0.001,LC.z));
   vec3 tint=LB.z>0.0?mix(vec3(1.0),(0.35+0.65*cos(6.2832*(LB.z*f+vec3(0.0,0.33,0.67))))*1.6,min(1.0,LB.z*1.5)):vec3(1.0);
   float w=pow(LA.w,float(i-1));vec3 gc=g*tint*S[0].rgb;mx+=max(gc-mx,0.0)*min(1.0,w*LB.w*0.55);mx-=max(mx-gc,0.0)*min(1.0,w*LB.w*0.12)*(1.0-step(0.001,LC.z));acc+=gc*w;ws+=w;}
  acc/=max(ws,1e-3);
  vec3 col=mx;col=1.0-(1.0-col)*(1.0-clamp(acc*LB.w*0.12,0.0,1.0));
  if(LB.x>0.0){vec3 bl=vec3(0.0);for(int i=0;i<16;i++){float fi=float(i)+0.5;float rr=sqrt(fi/16.0)*0.045*(1.0+LA.y);float aa=fi*2.39996+jr*6.28;
    vec3 c=texture2D(T,mir(v+vec2(cos(aa),sin(aa))*rr/vec2(asp,1.0))).rgb;bl+=c*smoothstep(0.7,1.0,dot(c,YW));}
   col=1.0-(1.0-col)*(1.0-clamp(bl/16.0*LB.x*S[0].rgb*1.2,0.0,1.0));}
  col=mix(col,vec3(1.0),clamp(LB.y,0.0,1.0));
  gl_FragColor=vec4(clamp(col,0.0,1.0),1.0);return;}
 if(mode>15.5){
  // SQUASH SHAKE (по образцу покадрово): анизотропный масштаб + сдвиг, «подушка» (линза внутрь), зубчатый
  // горизонтальный смаз и экспозиция. LA: масштаб X/Y, сдвиг X/Y; LB: линза X/Y, поворот, зубцы; LC: период зубцов, фаза, смаз; S[0]/S[1] — усиление и сдвиг цвета
  vec2 X=vec2(v.x-0.5,0.5-v.y);float r2=dot(X,X);vec2 q=X*(1.0+LB.xy*r2);float cr=cos(LB.z),sr=sin(LB.z);vec2 u=vec2(cr*q.x+sr*q.y,-sr*q.x+cr*q.y);
  float tz=fract(X.y/max(LC.x,1e-3)+LC.y);u.x+=LB.w*(abs(tz*2.0-1.0)*2.0-1.0);
  u=(u-LA.zw)/LA.xy;vec2 uv=vec2(u.x+0.5,0.5-u.y);vec3 col=vec3(0.0);
  if(LC.z>0.002){float jr=ign();for(int i=0;i<40;i++){float o=((float(i)+jr)/40.0-0.5)*LC.z;col+=texture2D(T,clamp(uv+vec2(o,0.0),0.0,1.0)).rgb;}col/=40.0;}
  else col=texCR(clamp(uv,0.0,1.0));
  col=clamp(col*S[0].rgb+S[1].rgb,0.0,1.0);gl_FragColor=vec4(col,1.0);return;}
 if(mode>14.5){
  // ЖИДКОЕ ИСКАЖЕНИЕ (по образцу покадрово). LA: сила X, сила Y, частота волн, горизонтальный смаз;
  // LB: октавы, эволюция, «мрамор» (завихрения), виньетка; LC: размытие краёв, зона, цветная кайма, пересвет; rad — сильнее к краям
  vec2 P=(v-0.5)*vec2(asp,1.0);float r2=dot(P,P)/(0.25*asp*asp+0.25);
  vec2 np=P*LA.z;float e=LB.y;
  vec2 d=vec2(fbm(np,LB.x,e),fbm(np+vec2(31.4,-17.9),LB.x,e+3.3))*LA.xy*1.8*mix(1.0,0.45+1.4*r2,rad);
  if(LB.z>0.0){vec2 q=P;float ep=0.02;for(int i=0;i<6;i++){vec2 z=q*LA.z*0.8;
    float gx=fbm(z+vec2(ep,0.0),2.0,e)-fbm(z-vec2(ep,0.0),2.0,e),gy=fbm(z+vec2(0.0,ep),2.0,e)-fbm(z-vec2(0.0,ep),2.0,e);
    q+=vec2(gy,-gx)/(2.0*ep)*LB.z*0.05;}d+=q-P;}
  vec2 u=(P+d)/vec2(asp,1.0)+0.5;float br=LC.x*smoothstep(LC.y,1.0,r2);vec3 col=vec3(0.0);float jr=ign();vec2 cd=(u-0.5)*LC.z*(0.3+r2);
  if(LA.w>0.002){for(int i=0;i<28;i++){float o=((float(i)+jr)/28.0-0.5)*LA.w;vec2 uu=u+vec2(o/asp,0.0);col+=vec3(texture2D(T,mir(uu+cd)).r,texture2D(T,mir(uu)).g,texture2D(T,mir(uu-cd)).b);}col/=28.0;}
  else if(br*R.y<0.7){col=texCR(u);if(LC.z>0.0){col.r=texCR(u+cd).r;col.b=texCR(u-cd).b;}}
  else{float ja=jr*6.2832;for(int i=0;i<24;i++){float fi=float(i)+0.5;float rr=sqrt(fi/24.0)*br;float a=fi*2.39996+ja;vec2 o=vec2(cos(a),sin(a))*rr/vec2(asp,1.0);
    col+=vec3(texture2D(T,mir(u+o+cd)).r,texture2D(T,mir(u+o)).g,texture2D(T,mir(u+o-cd)).b);}col/=24.0;}
  if(LC.w>0.0){vec3 ex=1.0-exp(-col*2.4*(1.0+LC.w*1.6));col=mix(col,ex,min(1.0,LC.w*1.4));float l=dot(col,vec3(0.299,0.587,0.114));col=mix(vec3(l),col,1.0+0.45*LC.w);}
  col*=1.0-LB.w*smoothstep(0.3,1.05,r2);
  gl_FragColor=vec4(clamp(col,0.0,1.0),1.0);return;}
 if(mode>13.5){
  // ЛУЧИ. LA: тип, порог, длина, яркость; LB: цвет rgb, мягкость порога; LC: число лучей, угол, острота, «свой цвет»; C — центр
  // 0 — объёмные лучи как DaVinci Light Rays, 1 — от краёв, 2 — звёздные, 3 — анаморфные, 4 — солнечные (рисованные), 5 — радужные
  float ty=LA.x;vec3 base=texture2D(T,v).rgb;float jr=ign();vec3 acc=vec3(0.0);vec3 YW=vec3(0.299,0.587,0.114);
  #define BR(c) (max(max(c.r,c.g),c.b)*0.55+dot(c,YW)*0.45)
  float th=LA.y,sf=max(LB.w*0.5,0.01);vec2 px=1.0/R;
  if(ty<1.5||ty>4.5){vec2 dir=C-v;float ws=0.0;
   for(int i=0;i<64;i++){if(float(i)>=n)break;float s=(float(i)+jr)/n*LA.z;float w=1.0-s/max(LA.z,1e-3);w*=w;vec2 uu=v+dir*s;vec3 c;
    if(ty>4.5){c=vec3(texture2D(T,uu).r,texture2D(T,v+dir*s*0.86).g,texture2D(T,v+dir*s*0.72).b);c*=smoothstep(th,th+sf,BR(c));
     c=mix(c,c*vec3(1.0+0.6*sin(s*14.0),1.0+0.6*sin(s*14.0+2.1),1.0+0.6*sin(s*14.0+4.2)),0.7);}
    else if(ty<0.5){c=texture2D(T,uu).rgb;c*=smoothstep(th,th+sf,BR(c));}
    else{float a=dot(texture2D(T,uu+vec2(px.x,0.0)).rgb-texture2D(T,uu-vec2(px.x,0.0)).rgb,YW);float b=dot(texture2D(T,uu+vec2(0.0,px.y)).rgb-texture2D(T,uu-vec2(0.0,px.y)).rgb,YW);
     c=texture2D(T,uu).rgb*smoothstep(th*0.5,th*0.5+sf,length(vec2(a,b))*4.0)*1.6;}
    acc+=c*w;ws+=1.0;}
   acc=acc/max(ws,1.0)*(ty>0.5&&ty<1.5?3.0:5.5);}
  else if(ty<3.5){float lines=ty<2.5?max(floor(LC.x*0.5+0.5),1.0):1.0;float ns=ty<2.5?24.0:48.0;
   for(int j=0;j<4;j++){if(float(j)>=lines)break;float a=LC.y+3.14159265*float(j)/lines;vec2 dd=vec2(cos(a)*R.y/R.x,sin(a))*LA.z*(ty<2.5?0.35:0.6);
    for(int i=0;i<48;i++){if(float(i)>=ns)break;float q=(float(i)+jr)/ns*2.0-1.0;vec3 c=texture2D(T,v+dd*q).rgb;c*=smoothstep(th,th+sf,BR(c));acc+=c*pow(1.0-abs(q),LC.z)/ns;}}
   acc*=ty<2.5?6.0:7.0;}
  else{vec2 d=(v-C)*vec2(asp,1.0);float r=length(d);vec2 an=d/max(r,1e-4);float a=atan(d.y,d.x);
   float nn=gn(an*LC.x*0.35+vec2(time*0.25,LC.y));float s1=0.5+0.5*sin(a*LC.x+LC.y+nn*2.4);float s2=0.5+0.5*sin(a*(LC.x*2.0+1.0)-LC.y*1.6+nn*4.0);
   float b=pow(s1,LC.z)*0.75+pow(s2,LC.z*1.6)*0.45;float fall=exp(-r/max(LA.z*0.9,0.02));
   acc=vec3(b*fall*smoothstep(0.0,0.05,r)+exp(-r*r*60.0)*0.8);}
  vec3 rc=mix(acc,LB.rgb*dot(acc,YW)*1.3,LC.w);
  vec3 o=1.0-(1.0-base)*exp(-max(rc*LA.w,0.0)*1.15);gl_FragColor=vec4(clamp(o,0.0,1.0),1.0);return;}
 if(mode>12.5){
  // ЛИНЗА + ВСПЫШКА. Сетка выборки: q = p·(A + B·r² + C·r⁴), r² = 2 в углах кадра (как у «Широкоугольного объектива» CapCut).
  // LA: A, B, C, тепло вспышки; LB: зум-блюр, эхо (непрозрачность), масштаб эха, цветная кайма
  // LC: вспышка, лучи, порог лучей, виньетка; n — шагов зум-блюра; stc — шагов лучей; R2 (ang,width) — точка света
  vec2 P=(v-C)*vec2(asp,1.0);float nr=8.0/(asp*asp+1.0);
  #define WQ(pp) ((pp)*(LA.x+LA.y*dot(pp,pp)*nr+LA.z*dot(pp,pp)*dot(pp,pp)*nr*nr))
  vec2 Q=WQ(P);if(amp>0.0){vec2 np=P*wl;Q+=vec2(fbm(np,3.0,time),fbm(np+vec2(31.4,-17.9),3.0,time+3.3))*amp*(0.4+dot(P,P)*nr*0.5);}float jr=ign();vec3 col=vec3(0.0);float cnt=0.0;
  float rq=dot(P,P)*nr*0.5;float zr=LB.x+LC.w*0.025*rq*rq*rq;
  float bl=length(Q)*zr*R.y;
  if(n<1.5||bl<0.75){vec2 u=Q/vec2(asp,1.0)+C;col=texCR(u);if(LB.w>0.0){vec2 cd=(u-C)*LB.w*0.4;col.r=texCR(u+cd).r;col.b=texCR(u-cd).b;}cnt=1.0;}
  else for(int i=0;i<32;i++){if(float(i)>=n)break;float s=(float(i)+jr)/n;vec2 u=Q*(1.0+zr*(s-0.25))/vec2(asp,1.0)+C;vec2 cd=(u-C)*LB.w*(0.4+s);
   col+=vec3(texture2D(T,mir(u+cd)).r,texture2D(T,mir(u)).g,texture2D(T,mir(u-cd)).b);cnt+=1.0;}
  col/=max(cnt,1.0);
  if(LB.y>0.0){vec2 ce=vec2(0.5,0.38);vec2 ue=ce+(v-ce)/LB.z;vec2 pe=(ue-C)*vec2(asp,1.0);vec2 qe=WQ(pe)/vec2(asp,1.0)+C;vec3 e=texture2D(T,mir(qe)).rgb;col=1.0-(1.0-col)*(1.0-e*LB.y);}
  vec2 Lp=vec2(ang,width);
  if(stc>0.5&&LC.y>0.0){vec3 ry=vec3(0.0);float wsum=0.0;for(int i=0;i<24;i++){if(float(i)>=stc)break;float s=(float(i)+jr)/stc;vec2 uu=mix(v,Lp,s*0.85);vec2 pp=(uu-C)*vec2(asp,1.0);vec3 c=texture2D(T,mir(WQ(pp)/vec2(asp,1.0)+C)).rgb;
    float l=dot(c,vec3(0.299,0.587,0.114));float w=pow(1.0-s,1.5);ry+=c*smoothstep(LC.z,1.0,l)*w;wsum+=w;}
   col+=ry/max(wsum,1e-3)*LC.y*2.2;}
  if(LC.x>0.0){vec3 fc=mix(vec3(1.0),vec3(1.0,0.84,0.82),LA.w);vec2 dl=(v-Lp)*vec2(asp,1.0);float g=exp(-dot(dl,dl)*3.2);
   col*=mix(vec3(1.0),vec3(1.12,0.93,0.93),LA.w*min(1.0,LC.x));col+=fc*LC.x*g;}
  float rr=length(P/vec2(asp,1.0))*1.41421;col*=1.0-LC.w*0.35*smoothstep(0.8,1.45,rr);
  gl_FragColor=vec4(clamp(col,0.0,1.0),1.0);return;}
 if(mode>10.5){
  // Турбулентное смещение (как Turbulent Displace / Displacement Map в After Effects и Alight Motion):
  // LA: сила по X и Y (доли высоты кадра), частота шума по X и Y; LB: октавы, эволюция, линза (бочка), виньетка
  // LC: блик (свет по наклону волн), размытие смаза, зерно ряби, 0
  vec2 p0=(v-0.5)*vec2(asp,1.0);float r2=dot(p0,p0);vec2 q=p0*(1.0+LB.z*r2)/(1.0+LB.z*(0.25*asp*asp+0.25));
  vec2 np=vec2(q.x*LA.z,q.y*LA.w);float e=LB.y;
  float dx=fbm(np,LB.x,e),dy=fbm(np+vec2(31.4,-17.9),LB.x,e+3.3);
  vec2 d=vec2(dx*LA.x,dy*LA.y)*1.8*mix(1.0,0.35+r2*3.0,LC.z);
  vec2 sp=q+d;vec2 u=sp/vec2(asp,1.0)+0.5;
  vec3 col;if(LC.y>0.0){col=vec3(0.0);float jr=ign();for(int i=0;i<6;i++){float t=(float(i)+jr)/6.0-0.5;vec2 uu=(q+d*(1.0+t*LC.y))/vec2(asp,1.0)+0.5;vec2 cd=(uu-0.5)*ca;col+=vec3(texture2D(T,mir(uu+cd)).r,texture2D(T,mir(uu)).g,texture2D(T,mir(uu-cd)).b);}col/=6.0;}
  else{vec2 cd=(u-0.5)*ca;col=vec3(texture2D(T,mir(u+cd)).r,texture2D(T,mir(u)).g,texture2D(T,mir(u-cd)).b);}
  float hx=fbm(np+vec2(0.02,0.0),LB.x,e)-dx;col+=hx*LC.x*12.0;
  col*=1.0-LB.w*smoothstep(0.25,0.85,sqrt(r2));
  gl_FragColor=vec4(clamp(col,0.0,1.0),1.0);return;}
 if(mode>5.5){vec2 p0=(v-0.5)*vec2(asp,1.0);vec3 acc=vec3(0.0);
  for(int i=0;i<8;i++){if(float(i)>=n)break;vec2 p=p0;
   for(int j=3;j>=0;j--){if(float(j)>=stc)continue;vec4 q=mix(S[i*4+j],S[i*4+4+j],r0);p=p-q.xy;float cs=cos(q.z),sn=sin(q.z);p=vec2(cs*p.x+sn*p.y,-sn*p.x+cs*p.y)/q.w;vec2 w=mir(p/vec2(asp,1.0)+0.5);p=(w-0.5)*vec2(asp,1.0);}
   vec2 u=p/vec2(asp,1.0)+0.5;vec2 cd=(p/vec2(asp,1.0))*ca;acc+=vec3(texture2D(T,mir(u+cd)).r,texture2D(T,mir(u)).g,texture2D(T,mir(u-cd)).b);}
  gl_FragColor=vec4(acc/max(n,1.0),1.0);return;}
 if(mode>4.5){vec2 p0=(v-0.5)*vec2(asp,1.0);vec3 acc=vec3(0.0);
  for(int i=0;i<39;i++){if(float(i)>=n)break;vec4 q=mix(S[i],S[i+1],r0);vec2 p=p0-q.xy;float cs=cos(q.z),sn=sin(q.z);p=vec2(cs*p.x+sn*p.y,-sn*p.x+cs*p.y)/q.w;p*=1.0+lens*dot(p,p);
   vec2 u=p/vec2(asp,1.0)+0.5;vec2 cd=(p/vec2(asp,1.0))*ca;acc+=vec3(texture2D(T,mir(u+cd)).r,texture2D(T,mir(u)).g,texture2D(T,mir(u-cd)).b);}
  gl_FragColor=vec4(acc/max(n,1.0),1.0);return;}
 vec2 d=v-C;d.x*=asp;float r=length(d);vec2 dir=r>1e-5?d/r:vec2(0.0);vec2 off=vec2(0.0);float h=0.0;
 if(mode<0.5){float ph=(r/wl-time*spd)*6.28318;float f=exp(-r*decay);off=dir*sin(ph)*f*amp*k;h=cos(ph)*f*k;}
 else if(mode<1.5){float R0=prog*rad;float x=(r-R0)/width;float e=exp(-x*x*4.0)*(1.0-prog*0.85);off=dir*(-x)*e*amp*k*4.0;h=-x*e*k*2.5;}
 else if(mode<2.5){vec2 a=vec2(cos(ang),sin(ang));vec2 q=vec2(v.x*asp,v.y);float ph=(dot(q,a)/wl-time*spd)*6.28318;off=vec2(-a.y,a.x)*sin(ph)*amp*k;h=cos(ph)*k;}
 else if(mode<3.5){vec2 q=vec2(v.x*asp,v.y)*wl;float tt=time*spd;vec2 n=vec2(sin(q.y*1.7+tt*1.3)+sin(q.y*3.1-tt*0.7+q.x),cos(q.x*1.9-tt)+cos(q.x*2.7+tt*1.1+q.y))*0.5;off=n*amp*k;h=(n.x+n.y)*0.5*k;}
 else{float q=r/rad;float f=clamp(1.0-q*q,0.0,1.0);off=d*f*min(amp*k,0.9);h=(smoothstep(0.75,1.0,q)-smoothstep(1.0,1.08,q))*k*1.2;}
 off.x/=asp;vec4 c;
 if(ca>0.0){vec2 o=off*ca;c=vec4(texture2D(T,mir(v-off-o)).r,texture2D(T,mir(v-off)).g,texture2D(T,mir(v-off+o)).b,1.0);}else c=texture2D(T,mir(v-off));
 c.rgb+=h*light*0.35;gl_FragColor=vec4(clamp(c.rgb,0.0,1.0),1.0);}`;
const GL={ok:null,c:null,g:null,u:{},tex:null};
// Если видеокарта перегружена, браузер может «сбросить» WebGL. Тогда эффекты временно пропускаются (кадр без эффекта,
// а не чёрный экран), а после восстановления всё пересоздаётся само.
function glInit(){if(GL.lost)return false;if(GL.ok!==null)return GL.ok;try{const c=GL.c||document.createElement('canvas');if(!GL.c){c.addEventListener('webglcontextlost',e=>{e.preventDefault();GL.lost=true;for(const n in ATL)delete ATL[n].tex},false);c.addEventListener('webglcontextrestored',()=>{GL.lost=false;GL.ok=null;GL.u={}},false)}GL.c=c;
 const g=c.getContext('webgl',{premultipliedAlpha:false,preserveDrawingBuffer:true,antialias:false,powerPreference:'high-performance'});if(!g)throw new Error('no webgl');
 const sh=(type,src)=>{const o=g.createShader(type);g.shaderSource(o,src);g.compileShader(o);if(!g.getShaderParameter(o,g.COMPILE_STATUS))throw new Error(g.getShaderInfoLog(o));return o};
 const pr=g.createProgram();g.attachShader(pr,sh(g.VERTEX_SHADER,GLV));g.attachShader(pr,sh(g.FRAGMENT_SHADER,GLF));g.linkProgram(pr);if(!g.getProgramParameter(pr,g.LINK_STATUS))throw new Error(g.getProgramInfoLog(pr));g.useProgram(pr);
 const b=g.createBuffer();g.bindBuffer(g.ARRAY_BUFFER,b);g.bufferData(g.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),g.STATIC_DRAW);const loc=g.getAttribLocation(pr,'p');g.enableVertexAttribArray(loc);g.vertexAttribPointer(loc,2,g.FLOAT,false,0,0);
 GL.tex=g.createTexture();g.bindTexture(g.TEXTURE_2D,GL.tex);for(const[a,v]of[[g.TEXTURE_MIN_FILTER,g.LINEAR],[g.TEXTURE_MAG_FILTER,g.LINEAR],[g.TEXTURE_WRAP_S,g.CLAMP_TO_EDGE],[g.TEXTURE_WRAP_T,g.CLAMP_TO_EDGE]])g.texParameteri(g.TEXTURE_2D,a,v);g.pixelStorei(g.UNPACK_FLIP_Y_WEBGL,true);
 for(const n of['T','R','C','mode','k','time','prog','amp','wl','spd','decay','ca','light','ang','width','rad','n','lens','stc','jit','S','LA','LB','LC','D','E'])GL.u[n]=g.getUniformLocation(pr,n);g.uniform1i(GL.u.T,0);g.uniform1i(GL.u.D,1);g.uniform1i(GL.u.E,2);GL.c=c;GL.g=g;GL.ok=true}catch(e){console.warn('Шейдер недоступен:',e);GL.ok=false}return GL.ok}
// Атласы смещений (сняты покадрово с образцов): картинка, где в каждой клетке — поле сдвига одного кадра.
// R — старшие 8 бит X, G — старшие 8 бит Y, B — младшие 4+4 бита. Читается без фильтрации, интерполяция в шейдере.
const ATL={};
function atlasImg(n){const e=ATL[n]||(ATL[n]={});if(!e.img&&typeof FXATLAS!=='undefined'&&FXATLAS[n]){e.img=new Image();e.img.src=FXATLAS[n].src}return e.img&&e.img.complete&&e.img.naturalWidth?e.img:null}
function atlasTex(n){const e=ATL[n];if(e&&e.tex)return e.tex;const im=atlasImg(n);if(!im)return null;const g=GL.g,t=g.createTexture();g.activeTexture(g.TEXTURE3);g.bindTexture(g.TEXTURE_2D,t);
 const fl=FXATLAS[n].lin?g.LINEAR:g.NEAREST;for(const[a,v]of[[g.TEXTURE_MIN_FILTER,fl],[g.TEXTURE_MAG_FILTER,fl],[g.TEXTURE_WRAP_S,g.CLAMP_TO_EDGE],[g.TEXTURE_WRAP_T,g.CLAMP_TO_EDGE]])g.texParameteri(g.TEXTURE_2D,a,v);
 g.pixelStorei(g.UNPACK_FLIP_Y_WEBGL,false);g.pixelStorei(g.UNPACK_COLORSPACE_CONVERSION_WEBGL,g.NONE);g.pixelStorei(g.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false);
 g.texImage2D(g.TEXTURE_2D,0,g.RGB,g.RGB,g.UNSIGNED_BYTE,im);g.pixelStorei(g.UNPACK_FLIP_Y_WEBGL,true);g.pixelStorei(g.UNPACK_COLORSPACE_CONVERSION_WEBGL,g.BROWSER_DEFAULT_WEBGL);g.activeTexture(g.TEXTURE0);
 ATL[n].tex=t;return t}
const atlasReady=n=>!!atlasImg(n);
function glFx(s,d,U){
 if(shaderCapture){shaderCapture.push(U);return}
 if(window.miroGpu?.draw(s,d,[U]))return;
 if(!glInit()||GL.g.isContextLost()){copy(s,d);return}const g=GL.g,c=GL.c;if(c.width!==W||c.height!==H){c.width=W;c.height=H}g.viewport(0,0,W,H);g.activeTexture(g.TEXTURE0);g.bindTexture(g.TEXTURE_2D,GL.tex);g.texImage2D(g.TEXTURE_2D,0,g.RGBA,g.RGBA,g.UNSIGNED_BYTE,s.c);
 if(U.atlas){const at=atlasTex(U.atlas),sh=U.shade?atlasTex(U.shade):null;g.activeTexture(g.TEXTURE1);g.bindTexture(g.TEXTURE_2D,at||GL.tex);g.activeTexture(g.TEXTURE2);g.bindTexture(g.TEXTURE_2D,sh||at||GL.tex);g.activeTexture(g.TEXTURE0)}
 const all=Object.assign({mode:0,k:1,time:0,prog:0,amp:0,wl:.1,spd:1,decay:2,ca:0,light:0,ang:0,width:.1,rad:1,C:[.5,.5],n:0,lens:0,stc:0,jit:0,LA:[0,0,1,1],LB:[1,0,0,0],LC:[0,0,0,0]},U);for(const n in all){const l=GL.u[n];if(!l)continue;const v=all[n];if(n==='S'||n==='LA'||n==='LB'||n==='LC')g.uniform4fv(l,v);else if(Array.isArray(v))g.uniform2f(l,v[0],v[1]);else g.uniform1f(l,v)}g.uniform2f(GL.u.R,W,H);g.drawArrays(g.TRIANGLE_STRIP,0,4);reset(d.x);d.x.drawImage(c,0,0)}

// These versions only submit a shader or copy the input. Others may draw intermediate Canvas layers.
const batchableEffects=new Set([
 'ripple','shock','waves','liquid','bubble','sshake','tglitch','twavy','tripple','wideang',
 'lrays','erays','srays','arays','sunb','prays','liqlens','tliqcut','tliqswirl','sqsh','astral',
 'astrald','astralf','astralr','astrals','astralt','astralg','cwavy','cbchroma','cripple','cwide',
 'vqsh','vqsh3','vqsh4','astral2','sxs','sshk',
]);
function captureEffectShaders(run){
 shaderCapture=[];
 try{run();return shaderCapture}finally{shaderCapture=null}
}
const CXY=[P('cx','Центр X, %',0,100,50),P('cy','Центр Y, %',0,100,50)];
Object.assign(FX,{
 ripple:{n:'Рябь',c:'dist',e:'fade',d:1.5,p:[P('amp','Сила',0,100,22),P('wl','Длина волны',2,50,9,.5),P('spd','Скорость',0,6,1.5,.1),P('decay','Затухание к краям',0,10,2.5,.1),...CXY,P('ca','Цветная кайма',0,100,35),P('light','Блик',0,100,40)]},
 shock:{n:'Ударная волна',c:'dist',e:'flat',d:.7,p:[P('amp','Сила',0,100,45),P('width','Толщина кольца',2,40,9),P('rad','Радиус, %',20,250,130),...CXY,P('ca','Цветная кайма',0,100,45),P('light','Блик',0,100,55)]},
 waves:{n:'Волны',c:'dist',e:'flat',d:2,p:[P('amp','Сила',0,100,14),P('wl','Длина волны',2,80,22,.5),P('angle','Направление, °',0,180,90),P('spd','Скорость',0,6,1,.1),P('ca','Цветная кайма',0,100,0),P('light','Блик',0,100,15)]},
 liquid:{n:'Жидкость',c:'dist',e:'flat',d:2,p:[P('amp','Сила',0,100,12),P('scale','Мелкость',1,30,8,.5),P('spd','Скорость',0,6,1.2,.1),P('ca','Цветная кайма',0,100,20)]},
 bubble:{n:'Пузырь',c:'dist',e:'fade',d:.6,p:[P('amp','Сила',0,100,45),P('rad','Радиус, %',5,100,35),...CXY,P('ca','Цветная кайма',0,100,25)]}
});
const cxy=p=>[p.cx/100,1-p.cy/100];
// Плавный шейк в стиле Sapphire S_Shake: колебание по овалу/шуму, моушн-блюр по траектории,
// отражённые края (без чёрных полос), линза по краям и цветная кайма.
FX.sshake={n:'Плавный шейк',c:'mot',e:'soft',d:.42,p:[{k:'type',l:'Тип',o:[['in','Колебание (после склейки)'],['out','Уход рывком (перед склейкой)']],v:'in'},P('amp','Сила, px',0,250,64),P('freq','Частота, Гц',.5,15,6,.1),{k:'shape',l:'Траектория',o:[['ellipse','Овал'],['noise','Плавный шум']],v:'ellipse'},P('ell','Ширина овала, %',0,100,30),P('slide','Влёт, px',0,600,280),P('sdir','Откуда влёт, °',0,360,0),P('dir','Направление рывка, °',0,360,60),P('tilt','Наклон, ° (минус — в другую сторону)',-25,25,10,.5),P('zoom','Зум-удар, %',0,60,6),P('blur','Моушн-блюр',0,2,.6,.05),P('lens','Линза по краям',0,100,45),P('ca','Цветная кайма',0,100,30)]};
RUN.sshake=function(s,d,t,k,p,sd,L){const out=p.type==='out',n=p.blur>0?Math.max(12,Math.min(39,Math.round(10+p.blur*22))):1,sh=p.blur/30,A=p.amp/720,w=p.freq*2*Math.PI,ph=(sd||0)*1.7,sg=rnd(3,sd||0)>.5?1:-1,S=[];
 const uAt=tt=>L&&L.dur?Math.max(0,Math.min(1,(tt-L.start)/L.dur)):.5;let eNow=0;
 for(let i=0;i<=n;i++){const tt=t-(n>1?i/n:0)*sh;let x,y,r,z;
  if(out){const e=Math.pow(uAt(tt),2)*k,a=p.dir*Math.PI/180;if(i===0)eNow=e;x=Math.cos(a)*A*3*e;y=Math.sin(a)*A*3*e;r=sg*p.tilt*Math.PI/180*e;z=1+p.zoom/100*e}
  else{const ex=p.ell/100;if(p.shape==='noise'){x=nz(tt*w*.5,sd)*A*1.3*ex;y=nz(tt*w*.5,sd+5)*A*1.3}else{x=Math.cos(tt*w+ph)*A*ex;y=Math.sin(tt*w+ph)*A}const uu=uAt(tt),e2=1-Math.pow(1-uu,2),sa=p.sdir*Math.PI/180,sl=(p.slide||0)/720*(1-e2);x=x*k+Math.cos(sa)*sl;y=y*k+Math.sin(sa)*sl;r=-p.tilt*Math.PI/180*((1-e2)+.25*Math.sin(tt*w*.5+ph)*k);z=1+p.zoom/100*k}
  S.push(x,-y,r,z)}
 while(S.length<160)S.push(...S.slice(-4));
 const kk=out?eNow:k;glFx(s,d,{mode:5,n,S,jit:n>1?1:0,lens:p.lens/100*.6*kk,ca:p.ca/100*.04*kk})};
Object.assign(RUN,{
 ripple(s,d,t,k,p){glFx(s,d,{mode:0,k,time:t,amp:p.amp/1000,wl:p.wl/100,spd:p.spd,decay:p.decay,C:cxy(p),ca:p.ca/100,light:p.light/100})},
 shock(s,d,t,k,p,sd,L){const pr=L&&L.dur?Math.max(0,Math.min(1,(t-L.start)/L.dur)):.5;glFx(s,d,{mode:1,k,prog:pr,amp:p.amp/1000,width:p.width/100,rad:p.rad/100,C:cxy(p),ca:p.ca/100,light:p.light/100})},
 waves(s,d,t,k,p){glFx(s,d,{mode:2,k,time:t,amp:p.amp/1000,wl:p.wl/100,ang:p.angle*Math.PI/180,spd:p.spd,ca:p.ca/100,light:p.light/100})},
 liquid(s,d,t,k,p){glFx(s,d,{mode:3,k,time:t,amp:p.amp/1000,wl:p.scale,spd:p.spd,ca:p.ca/100,light:.2})},
 bubble(s,d,t,k,p){glFx(s,d,{mode:4,k,amp:p.amp/100,rad:p.rad/100,C:cxy(p),ca:p.ca/100,light:.3})}
});
// ===== Глитч-разрыв, Волнистый глитч, Жидкая рябь — по образцам (60 к/с, 0,73 с) =====
// Удар на склейке на полную силу, дальше почти линейно гаснет до нуля к ~0,65 с; шум «живой» — меняется каждый кадр.
const TDP={
 tglitch:{ax:.17,ay:.025,fx:1.6,fy:22,oc:4,ev:9,lens:0,vig:0,light:0,mb:.15},
 twavy:{ax:.13,ay:.11,fx:2.4,fy:2.6,oc:2,ev:3.5,lens:.3,vig:0,light:.05,mb:.05},
 tripple:{ax:.34,ay:.24,fx:2.2,fy:2.0,oc:3,ev:4,lens:.55,vig:.6,light:.45,mb:.06,edge:1}};
const tdEnv=(L,t)=>{if(!L||!L.dur)return 1;const u=Math.max(0,Math.min(1,(t-L.start)/L.dur));return Math.max(0,1-u/.9)};
const TDPAR=()=>[P('amt','Сила, %',0,300,100),P('spd','Скорость шума, %',0,400,100),P('scale','Размер разрывов, %',20,400,100),{k:'decay',l:'Затухание',o:[['on','Гаснет к концу (как в образце)'],['off','Постоянная сила']],v:'on'},P('ca','Цветная кайма',0,100,0)];
FX.tglitch={n:'Глитч-разрыв',c:'sty',e:'flat',d:.73,p:TDPAR()};
FX.twavy={n:'Волнистый глитч (старый)',c:'dist',e:'flat',d:.73,p:TDPAR()};
FX.tripple={n:'Жидкая рябь (старая)',c:'dist',e:'flat',d:.73,p:TDPAR()};
for(const key of['tglitch','twavy','tripple'])RUN[key]=function(s,d,t,k,p,sd,L){const c=TDP[key],e=(p.decay==='off'?1:tdEnv(L,t))*k*p.amt/100,sz=100/p.scale,ev=(L?t-L.start:t)*c.ev*p.spd/100+(sd||0)*.13;
 glFx(s,d,{mode:11,ca:p.ca/100*.02*e,LA:[c.ax*e,c.ay*e,c.fx*sz,c.fy*sz],LB:[c.oc,ev,c.lens*e,c.vig*e],LC:[c.light*e,c.mb*e,c.edge||0,0]})};
// ===== Широкоугольный объектив (как в CapCut) и Вспышка с лучами =====
// Коэффициенты линзы сняты с записи CapCut: «Сила» 45 и 100 на одном и том же кадре (точность ~1 px на 465 px).
const waCoef=s=>{s=Math.max(0,Math.min(1.5,s));return[1+.6*Math.pow(s,2.6),-.85*Math.pow(s,3.1),.27*Math.pow(s,4)]};
FX.wideang={n:'Широкоугольный объектив',c:'dist',e:'flat',d:2,p:[P('amt','Сила',0,150,100)]};
RUN.wideang=function(s,d,t,k,p){const w=waCoef(p.amt/100*k);if(w[0]<1.0005){copy(s,d);return}glFx(s,d,{mode:13,n:1,stc:0,LA:[w[0],w[1],w[2],0],LB:[0,0,1,0],LC:[0,0,1,0],ang:.5,width:.85})};
// Вспышка: яркий засвет от точки света, лучи, искажение линзой со «стягиванием» к центру, зум-смаз, эхо-копия,
// виньетка и лёгкий расфокус в конце. Без шейка. Тайминг — по образцу (44 кадра при 60 к/с).
FX.tflash={n:'Вспышка с лучами',c:'lit',e:'flat',d:.73,p:[P('flash','Вспышка, %',0,200,100),P('rays','Лучи, %',0,200,100),P('warp','Искажение, %',0,200,100),P('zblur','Зум-смаз, %',0,200,100),P('echo','Эхо-копия, %',0,200,100),P('defocus','Расфокус в конце, %',0,200,100),P('vig','Размытие краёв, %',0,200,100),P('ca','Цветная кайма, %',0,200,100),P('warm','Тёплый цвет вспышки, %',0,100,70),P('cx','Свет X, %',0,100,50),P('cy','Свет Y, %',0,100,15)]};
let FLB=null;
RUN.tflash=function(s,d,t,k,p,sd,L){const u=L&&L.dur?Math.max(0,Math.min(1,(t-L.start)/L.dur)):.3,f=u*44,X=v=>v/100;
 const fl=2.1*Math.exp(-f/3.3)*X(p.flash)*k,ry=.22*(Math.exp(-f/6)*.9+.1*Math.max(0,1-f/30))*X(p.rays)*k;
 const w=3.4*Math.pow(Math.max(0,1-f/36),1.7)*X(p.warp)*k,zb=(.5*Math.exp(-f/6))*X(p.zblur)*k;
 const ec=.55*Math.sin(Math.PI*Math.max(0,Math.min(1,(f-8)/30)))*X(p.echo)*k,vg=X(p.vig)*Math.min(1,k*1.5);
 const c=[1+.6*w,-.85*w,.27*w],n=zb+vg*.09>.004?Math.max(8,Math.min(32,Math.round((zb+vg*.09)*90))):1;
 const tb=.32*Math.pow(Math.max(0,1-f/30),1.3)*Math.min(1,f/2+.3)*X(p.warp)*k;
 glFx(s,d,{mode:13,n,stc:ry>.01?20:0,amp:tb,wl:2.2,time:(L?t-L.start:t)*5+(sd||0)*.13,C:[.5,.5],ang:X(p.cx),width:1-X(p.cy),LA:[c[0],c[1],c[2],X(p.warm)],LB:[zb,ec,1.7,.012*X(p.ca)*Math.min(1,w+zb*2)],LC:[fl,ry,.62,vg]});
 const df=5*sc()*(f>31?Math.pow(Math.min(1,(f-31)/11),1.1):0)*X(p.defocus)*k;
 if(df>.3){if(!FLB)FLB=document.createElement('canvas');if(FLB.width!==W||FLB.height!==H){FLB.width=W;FLB.height=H}const g=FLB.getContext('2d');g.clearRect(0,0,W,H);g.drawImage(d.c,0,0);reset(d.x);const z=1+df*3/Math.min(W,H);d.x.setTransform(z,0,0,z,W/2*(1-z),H/2*(1-z));d.x.filter=`blur(${df}px)`;d.x.drawImage(FLB,0,0);reset(d.x)}};
// ===== Лучи: как DaVinci Light Rays + разные виды =====
const hexRGB=h=>{const n=parseInt(String(h||'#ffffff').slice(1),16)||0;return[(n>>16&255)/255,(n>>8&255)/255,(n&255)/255]};
const RC=(x,y)=>[P('cx','Центр X, %',0,100,x),P('cy','Центр Y, %',0,100,y)];
const RFL=P('flick','Мерцание, %',0,100,0);
FX.lrays={n:'Лучи света',c:'lit',e:'flat',d:2,p:[...RC(50,30),P('thr','Порог яркости',0,100,70),P('soft','Мягкость порога',0,100,30),P('len','Длина лучей',0,100,60),P('bri','Яркость, %',0,400,100),P('tint','Свой цвет, %',0,100,0),COL('#ffffff'),RFL]};
FX.erays={n:'Лучи от краёв',c:'lit',e:'flat',d:2,p:[...RC(50,40),P('thr','Порог краёв',0,100,35),P('soft','Мягкость',0,100,30),P('len','Длина лучей',0,100,45),P('bri','Яркость, %',0,400,120),P('tint','Свой цвет, %',0,100,60),COL('#ffd28a'),RFL]};
FX.srays={n:'Звёздные лучи',c:'lit',e:'flat',d:2,p:[P('pts','Число лучей',2,8,4,2),P('ang','Поворот, °',-180,180,45),P('spin','Вращение, °/с',-360,360,0),P('thr','Порог яркости',0,100,82),P('soft','Мягкость',0,100,15),P('len','Длина',0,100,35),P('sharp','Острота',1,8,3,.1),P('bri','Яркость, %',0,400,140),P('tint','Свой цвет, %',0,100,0),COL('#ffffff'),RFL]};
FX.arays={n:'Анаморфные блики',c:'lit',e:'flat',d:2,p:[P('ang','Угол, °',-90,90,0),P('thr','Порог яркости',0,100,84),P('soft','Мягкость',0,100,15),P('len','Длина',0,100,80),P('sharp','Острота',1,8,2,.1),P('bri','Яркость, %',0,400,130),P('tint','Свой цвет, %',0,100,75),COL('#5aa8ff'),RFL]};
FX.sunb={n:'Солнечные лучи',c:'lit',e:'flat',d:3,p:[...RC(50,8),P('pts','Число лучей',3,40,14,1),P('ang','Поворот, °',-180,180,0),P('spin','Вращение, °/с',-90,90,6),P('len','Длина',0,100,60),P('sharp','Острота',1,12,4,.1),P('bri','Яркость, %',0,300,70),COL('#ffe2a8'),RFL]};
FX.prays={n:'Радужные лучи',c:'lit',e:'flat',d:2,p:[...RC(50,35),P('thr','Порог яркости',0,100,70),P('soft','Мягкость порога',0,100,30),P('len','Длина лучей',0,100,70),P('bri','Яркость, %',0,400,120)]};
const RTY={lrays:0,erays:1,srays:2,arays:3,sunb:4,prays:5};
for(const key in RTY)RUN[key]=function(s,d,t,k,p,sd,L){const ty=RTY[key],c=hexRGB(p.col),fl=p.flick?1-p.flick/100*(.5+.5*nz(t*11,sd||0)):1,u=L?t-L.start:t;
 const ang=((p.ang||0)+(p.spin||0)*u)*Math.PI/180,b=(p.bri/100)*k*fl;if(b<=0){copy(s,d);return}
 glFx(s,d,{mode:14,C:[(p.cx??50)/100,1-(p.cy??50)/100],n:ty===5?48:64,time:u,LA:[ty,(p.thr??50)/100,(p.len??50)/100,b],LB:[c[0],c[1],c[2],(p.soft??30)/100],LC:[ty===4?Math.round(p.pts):(p.pts||4),ty===2||ty===3?-ang:ang,p.sharp||1,ty===4?1:ty===5?0:(p.tint||0)/100]})};
// ===== Жидкое искажение (по образцу file_for_clodddd): мелкие «жидкие» волны по всему кадру, всё время живые,
// + мягко размытые края, как у старого объектива. Без затухания — держится всю длину слоя.
FX.liqlens={n:'Жидкое искажение',c:'dist',e:'flat',d:2,p:[P('amt','Сила волн, %',0,400,100),P('edge','Сильнее к краям, %',0,100,100),P('scale','Размер волн, %',25,400,100),P('spd','Скорость, %',0,400,100),P('det','Детали',1,4,2,1),P('eblur','Размытие краёв, %',0,300,100),P('ezone','Зона размытия, %',0,100,15),P('vig','Затемнение краёв, %',0,100,40),P('ca','Цветная кайма, %',0,200,40)]};
RUN.liqlens=function(s,d,t,k,p,sd,L){const a=.065*p.amt/100*k,u=L?t-(L.full?0:L.start):t;
 glFx(s,d,{mode:15,rad:p.edge/100,LA:[a,a*.8,3*100/p.scale,0],LB:[Math.round(p.det),u*4.5*p.spd/100+(sd||0)*.37,0,.7*p.vig/100*Math.min(1,k)],LC:[.045*p.eblur/100*Math.min(1,k),p.ezone/100,.006*p.ca/100*Math.min(1,k),0]})};
// Склейки из образца: за 2 кадра до склейки картинка размазывается вбок и плывёт, через 2 кадра после — снова резкая.
// Вихрь — последние кадры образца: кадр «течёт» мраморными завихрениями, пересвечен и пёстрый.
const LQP=()=>[P('amt','Сила, %',0,300,100),P('smear','Смаз вбок, %',0,300,100),P('scale','Размер волн, %',25,400,100),P('spd','Скорость, %',0,400,100)];
FX.tliqcut={n:'Жидкая склейка',c:'dist',e:'flat',d:.1,p:LQP()};
FX.tliqswirl={n:'Жидкий вихрь',c:'dist',e:'flat',d:.12,p:LQP()};
for(const[key,c]of[['tliqcut',{ax:.05,ay:.025,f:2.4,oc:2,sm:.17,mb:0,eb:.035,ex:.2,vg:.35,w:.2}],['tliqswirl',{ax:.04,ay:.035,f:1.2,oc:2,sm:0,mb:1,eb:.03,ex:.85,vg:.1,w:.2}]])
 RUN[key]=function(s,d,t,k,p,sd,L){const u=L&&L.dur?(t-L.start)/L.dur:.5,g=Math.exp(-Math.pow((u-.5)/c.w,2))*k,a=g*p.amt/100,ev=(L?t-L.start:t)*9*p.spd/100+(sd||0)*.37;if(g<.01){copy(s,d);return}
  glFx(s,d,{mode:15,rad:.6,LA:[c.ax*a,c.ay*a,c.f*100/p.scale,c.sm*g*p.smear/100],LB:[c.oc,ev,c.mb*a,c.vg*g],LC:[c.eb*g,.1,.012*a,c.ex*Math.min(1.5,a)]})};
// ===== Шейк mains — снят покадрово с образца shake_mains.mp4 (1080×1080, 60 к/с): 44 кадра, потом цикл повторяется.
// В каждом кадре измерены сдвиг (доля высоты кадра) и поворот (°) относительно спокойного кадра; моушн-блюра в образце нет,
// края — зеркальные. Между кадрами — плавная интерполяция, поэтому совпадает и при 24/30/50 к/с.
const SMAINS=[[-0.06505,0.06714,3.376],[-0.13233,0.21494,5.055],[-0.20985,0.34363,5.675],[-0.22955,0.38985,5.343],[-0.19053,0.378,4.367],[-0.14137,0.33357,3.012],[-0.10454,0.27486,1.534],[-0.08175,0.21883,0.086],[-0.06686,0.16888,-1.196],[-0.05356,0.12636,-2.207],[-0.04079,0.0883,-2.955],[-0.03015,0.05316,-3.371],[-0.02085,0.02232,-3.534],[-0.01339,-0.0012,-3.454],[-0.00827,-0.01525,-3.177],[-0.00601,-0.02086,-2.67],[-0.00438,-0.02066,-2.06],[-0.00289,-0.01651,-1.41],[-0.00126,-0.00942,-0.707],[0.0,0.0,0.0],[0.00106,0.01105,0.663],[0.00198,0.02291,1.224],[0.00193,0.03583,1.704],[-0.00564,0.04934,2.07],[-0.01227,0.06291,2.289],[-0.02022,0.07653,2.41],[-0.02905,0.08965,2.389],[-0.03795,0.10215,2.256],[-0.04564,0.11363,2.014],[-0.05114,0.12384,1.689],[-0.05368,0.13215,1.301],[-0.05324,0.13801,0.881],[-0.05272,0.13997,0.433],[-0.05738,0.13716,0.017],[-0.07197,0.12824,-0.388],[-0.09563,0.1138,-0.728],[-0.11328,0.0969,-1.028],[-0.10639,0.08597,-1.257],[-0.08711,0.09413,-1.369],[-0.10757,0.13367,-1.401],[-0.15459,0.20255,-1.363],[-0.10803,0.26078,-1.227],[-0.13123,0.2341,-1.026],[-0.10073,0.31733,-0.764]];
FX.smains={n:'Шейк mains',c:'mot',e:'flat',d:44/60,p:[P('amt','Сила, %',0,300,100),P('rot','Поворот, %',0,300,100),P('spd','Скорость, %',25,400,100),{k:'mode',l:'Длина',o:[['loop','Повторять цикл (как в образце)'],['fit','Растянуть цикл на длину слоя'],['once','Один раз, потом покой']],v:'loop'},P('zoom','Зум (запас по краям), %',0,100,0),P('blur','Моушн-блюр',0,1,0,.05)]};
RUN.smains=function(s,d,t,k,p,sd,L){const N=SMAINS.length,u0=L?t-(L.full?0:L.start):t,D=L&&L.dur?L.dur:N/60,am=p.amt/100*k,rm=p.rot/100*k;
 const at=uu=>{let f;if(p.mode==='fit')f=Math.max(0,uu)/D*N;else f=Math.max(0,uu)*60*p.spd/100;if(p.mode==='once'&&f>=N-1)f=N-1+Math.min(1,(f-N+1));else if(p.mode!=='once')f=((f%N)+N)%N;
  const i=Math.floor(f),q=f-i,a=SMAINS[Math.min(N-1,i)],b=SMAINS[(i+1)%N],lerp=(x,y)=>x+(y-x)*q,rest=p.mode==='once'&&f>=N-1?Math.max(0,1-(f-N+1)):1;
  return{x:lerp(a[0],b[0])*H*am*rest,y:lerp(a[1],b[1])*H*am*rest,r:lerp(a[2],b[2])*Math.PI/180*rm*rest,s:1+p.zoom/100}};
 const sh=p.blur/60,n=p.blur>0?12:1;xform(s,d,n,f=>at(u0-f*sh))};
// В каталоге оставлены только эти эффекты (остальные описания живут дальше, чтобы старые проекты открывались).
// ===== Kozel Shake =====
// Снят покадрово с образца (60 к/с): цикл 38 кадров повторяется на каждой склейке. Строка: [сдвиг X, сдвиг Y (доля высоты), поворот °, масштаб].
// Начало цикла — резкий рывок вправо с волной/линзой и зум-смазом, дальше «наезд» с плавным покачиванием и подскок в конце.
const KOZEL=[[-0.20049,0.11201,-0.33,1.0099],[-0.19458,0.11222,-0.73,0.9796],[-0.18152,0.10522,-0.704,0.986],[-0.17368,0.10102,-0.688,0.9898],[-0.11621,0.07022,-0.571,1.0179],[0.00135,0.00722,-0.332,1.0753],[0.03532,-0.01098,-0.264,1.0918],[0.06667,-0.02778,-0.2,1.1071],[0.05917,-0.0275,-0.16,1.1064],[0.04951,-0.01724,-0.424,1.1183],[0.04278,0.01326,-0.335,1.172],[0.03872,0.0454,-0.201,1.1981],[0.03844,0.06444,-0.222,1.1684],[0.04299,0.07726,-0.302,1.1665],[0.04969,0.08007,-0.16,1.1915],[0.05344,0.06924,0.307,1.2053],[0.04622,0.04951,0.298,1.2207],[0.02684,0.02809,-0.167,1.2363],[0.00601,0.01337,-0.318,1.2467],[-0.01062,0.00583,-0.328,1.2655],[-0.02326,0.00024,-0.4,1.2898],[-0.02899,-0.00566,-0.415,1.3179],[-0.02493,-0.00931,-0.37,1.3444],[-0.01431,-0.00861,-0.278,1.3515],[-0.00469,-0.00517,-0.19,1.3595],[0.00094,-0.00156,-0.148,1.3771],[0.00451,0.00111,-0.112,1.3949],[0.00483,0.0016,-0.062,1.4128],[0.00038,0.00035,-0.03,1.4273],[-0.00455,0.0,-0.008,1.441],[-0.01139,0.00222,0.05,1.4532],[-0.02111,0.00535,0.048,1.4623],[-0.03033,0.00632,0.036,1.4749],[-0.04108,0.02052,0.125,1.5004],[-0.04243,0.05472,0.309,1.5311],[-0.02788,0.07045,-0.128,1.5331],[-0.02238,0.06094,-1.125,1.5136],[-0.04167,0.0625,-1.0,1.5143]];
FX.kozel={n:'Kozel Shake',c:'mot',e:'flat',d:38/60,p:[P('amt','Сила, %',0,300,100),P('rot','Поворот, %',0,300,100),P('zin','Наезд (зум цикла), %',0,200,100),P('spd','Скорость, %',25,400,100),{k:'mode',l:'Длина',o:[['loop','Повторять цикл (как в образце)'],['fit','Растянуть цикл на длину слоя'],['once','Один раз, потом покой']],v:'loop'},P('blur','Моушн-блюр',0,1.5,1,.05),P('warp','Волна и линза в начале, %',0,200,100),P('zblur','Зум-смаз в рывке, %',0,200,100),P('zoom','Зум (запас по краям), %',0,100,6)]};
let KZB=null;
RUN.kozel=function(s,d,t,k,p,sd,L){const N=KOZEL.length,u0=L?t-(L.full?0:L.start):t,D=L&&L.dur?L.dur:N/60,am=p.amt/100*k,rm=p.rot/100*k,zi=p.zin/100*k;
 const fr=uu=>{let f;if(p.mode==='fit')f=Math.max(0,uu)/D*N;else f=Math.max(0,uu)*60*p.spd/100;if(p.mode==='once')return Math.min(f,N-1+Math.min(1,Math.max(0,f-N+1)));return((f%N)+N)%N};
 const at=uu=>{const f=fr(uu),i=Math.floor(f),q=f-i,a=KOZEL[Math.min(N-1,i)],b=KOZEL[Math.min(N-1,i+1)],lerp=(x,y)=>x+(y-x)*q,rest=p.mode==='once'&&f>=N-1?Math.max(0,1-(f-N+1)):1;
  return{x:lerp(a[0],b[0])*H*am*rest,y:lerp(a[1],b[1])*H*am*rest,r:lerp(a[2],b[2])*Math.PI/180*rm*rest,s:(1+(lerp(a[3],b[3])/.9796-1)*zi*rest)*(1+p.zoom/100)}};
 const f0=fr(u0),onc=p.mode==='once'&&f0>=N-1,wv=onc?0:Math.exp(-f0/3.2)*(f0<12?1:0)*p.warp/100*k,zb=onc?0:.13*Math.exp(-Math.pow((f0-4)/2.2,2))*p.zblur/100*k;
 const sh=p.blur/60,n=p.blur>0?12:1,fx=wv>.01||zb>.005;
 if(!fx){xform(s,d,n,f=>at(u0-f*sh));return}
 if(!KZB||KZB.c.width!==W||KZB.c.height!==H)KZB=mkb();xform(s,KZB,n,f=>at(u0-f*sh));
 const c=waCoef(.8*wv),nn=zb>.004?Math.max(8,Math.min(32,Math.round(zb*90))):1;
 glFx(KZB,d,{mode:13,n:nn,stc:0,amp:.15*wv,wl:.7,time:u0*3+(sd||0)*.13,C:[.5,.5],ang:.5,width:.85,LA:[c[0],c[1],c[2],0],LB:[zb,0,1.7,.006*Math.min(1,wv+zb*2)],LC:[0,0,1,0]})};
// ===== Squash Shake =====
// Снят покадрово с образца (60 к/с, 52 кадра). Строка: масштаб X, Y, сдвиг X, Y, линза X, Y, поворот, зубцы, смаз,
// усиление R, G, B, подъём R, G, B. Удар: сжатие по вертикали с зубчатым смазом и пересветом, потом плавный возврат.
const SQSH=[[1.0011,0.9996,0.0026,-0.0025,0.0041,-0.0008,0.0,0,0,1.005,1.005,1.005,-0.003,-0.003,-0.003],[1.0007,0.9997,0.0051,-0.005,0.0018,0.0001,0.0001,0,0,1.004,1.004,1.004,-0.002,-0.002,-0.002],[1.0003,0.9989,0.01,-0.0099,0.0003,-0.0022,0.0001,0,0,1.005,1.005,1.005,-0.002,-0.003,-0.003],[0.9972,1.0,0.0148,0.0048,-0.0099,-0.0017,-0.0001,0,0,1.002,1.002,1.002,-0.0,-0.001,-0.0],[0.992,0.9941,0.0197,0.0049,-0.0285,-0.0223,-0.0002,0,0,1.001,1.001,1.001,-0.0,-0.0,0.0],[0.981,0.9824,0.0242,0.0245,-0.0698,-0.0668,-0.0008,0,0,1.0,1.0,0.999,0.001,0.001,0.001],[0.9649,0.966,-0.0052,0.029,-0.1297,-0.1277,-0.001,0,0,1.0,1.0,1.0,0.001,0.001,0.001],[0.9426,0.9437,-0.0049,0.0329,-0.2128,-0.2113,-0.0008,0,0,0.997,0.996,0.997,0.003,0.003,0.004],[0.9139,0.912,-0.0365,-0.0048,-0.3177,-0.3289,-0.0002,0.007,0.02,0.995,0.995,0.993,0.002,0.003,0.003],[0.8782,0.876,-0.0388,-0.0049,-0.4465,-0.4645,0.0006,0.007,0.02,0.994,0.994,0.993,0.003,0.002,0.003],[0.8431,0.8357,-0.0178,-0.0195,-0.557,-0.6,-0.0025,0.0175,0.05,1.005,1.005,1.006,-0.001,-0.002,-0.003],[0.8119,0.8041,-0.0148,-0.021,-0.6,-0.6,-0.0004,0.0315,0.09,1.022,1.015,1.006,-0.012,-0.011,-0.009],[0.8057,0.7758,0.0054,-0.0012,-0.501,-0.6,-0.0112,0.049,0.14,1.03,1.02,1.004,-0.014,-0.013,-0.01],[0.8277,0.7282,-0.0025,-0.0451,-0.6,-0.6,-0.0194,0.07,0.2,1.061,1.027,0.961,0.009,0.02,0.035],[0.8304,0.7244,0.0072,-0.0538,-0.4446,-0.6,0.0012,0.07,0.2,1.072,1.039,0.977,-0.012,-0.0,0.015],[0.81,0.7381,0.015,-0.03,-0.6,-0.6,0,0.07,0.2,1.307,1.257,1.274,-0.028,-0.005,-0.022],[0.8111,0.7511,0.0253,-0.007,-0.6,-0.6,0.0045,0.049,0.14,1.422,1.374,1.466,-0.014,0.035,0.059],[0.8217,0.7549,0.0167,-0.0051,-0.6,-0.6,-0.0036,0.049,0.14,1.714,1.634,1.39,-0.204,-0.21,-0.014],[0.8179,0.772,0.005,0.08,-0.6,-0.6,0,0.049,0.14,1.421,1.401,1.457,0.007,0.025,0.023],[0.81,0.7918,0,0.08,-0.6,-0.6,0,0.049,0.012,1.397,1.376,1.38,0.028,0.04,0.042],[0.7974,0.8142,0.0019,0.0789,-0.6,-0.6,-0.0133,0.0096,0.012,1.421,1.404,1.408,0.021,0.031,0.031],[0.8069,0.8353,0.0013,0.0725,-0.6,-0.6,-0.0127,0.0061,0.012,1.444,1.431,1.431,0.008,0.018,0.021],[0.8216,0.8079,-0.0035,0.073,-0.6,-0.6,-0.0126,0.001,0.012,1.418,1.39,1.388,-0.011,0.004,0.009],[0.8257,0.8235,0.005,0.0322,-0.6,-0.6,0.0021,0,0.012,1.383,1.366,1.368,-0.003,0.008,0.015],[0.8332,0.835,0.0091,0.0074,-0.6,-0.6,-0.001,0,0,1.349,1.335,1.332,0.004,0.015,0.016],[0.85,0.8455,0.0141,-0.026,-0.5358,-0.5781,-0.0016,0,0.012,1.323,1.311,1.299,0.002,0.011,0.013],[0.8643,0.8512,0.0184,-0.0434,-0.4818,-0.5531,-0.0001,0,0,1.262,1.252,1.246,0.003,0.011,0.013],[0.873,0.8649,0.0235,-0.0366,-0.4509,-0.5075,-0.0003,0,0,1.165,1.172,1.16,0.006,0.005,0.012],[0.8819,0.8787,0.0119,-0.019,-0.4246,-0.4554,-0.001,0,0,1.101,1.092,1.079,-0.001,0.006,0.011],[0.89,0.8905,0.0153,-0.0155,-0.4006,-0.4145,-0.001,0,0,1.063,1.056,1.041,-0.001,0.003,0.01],[0.9026,0.9008,0.0006,-0.0006,-0.3443,-0.3719,-0.0009,0,0,1.04,1.032,1.018,-0.003,0.003,0.009],[0.9118,0.9124,0.0008,-0.0007,-0.3134,-0.3281,-0.0008,0,0,1.022,1.014,1.005,-0.001,0.003,0.009],[0.9209,0.9196,0.0,-0.0006,-0.2745,-0.3029,-0.0014,0,0,1.014,1.006,0.997,-0.002,0.003,0.007],[0.9288,0.9269,0.0104,-0.0109,-0.2513,-0.2735,-0.001,0,0,1.005,0.999,0.992,-0.001,0.002,0.006],[0.9377,0.9357,0.0097,-0.0102,-0.2269,-0.2422,-0.0002,0,0,0.999,1.007,1.012,0.001,-0.002,-0.006],[0.9434,0.9408,0.0198,-0.0198,-0.2097,-0.2212,-0.0003,0,0,0.996,1.002,1.005,0.001,-0.001,-0.003],[0.9504,0.9486,0.0184,-0.0183,-0.1855,-0.1922,-0.0004,0,0,0.993,1.0,1.005,0.003,0.001,-0.003],[0.9556,0.9555,0.0169,-0.0168,-0.1684,-0.1658,-0.0003,0,0,0.997,1.0,1.003,0.003,0.001,-0.001],[0.9611,0.9607,0.0152,-0.0152,-0.1459,-0.1462,-0.0003,0,0,0.996,1.0,1.004,0.002,0.0,-0.002],[0.9675,0.9691,0.0137,-0.0019,-0.1182,-0.1173,-0.0002,0,0,0.998,1.0,1.002,0.002,0.001,-0.0],[0.9726,0.974,0.0121,-0.0018,-0.1014,-0.0966,-0.0002,0,0,0.998,1.002,1.005,0.002,-0.0,-0.002],[0.976,0.9791,0.0104,0.0104,-0.0887,-0.0799,-0.0005,0,0,1.0,1.002,1.003,0.001,0.0,-0.001],[0.9807,0.9816,0.009,0.009,-0.0706,-0.069,-0.0001,0,0,0.999,1.001,1.004,0.002,-0.0,-0.002],[0.9834,0.985,0.0072,0.0073,-0.0618,-0.0557,-0.0004,0,0,0.999,1.001,1.002,0.002,0.0,-0.0],[0.9864,0.988,0.0055,0.0057,-0.0507,-0.0447,-0.0005,0,0,0.999,1.001,1.004,0.001,-0.0,-0.002],[0.9892,0.9925,0.0027,0.0027,-0.0409,-0.0271,-0.0003,0,0,1.002,1.003,1.004,-0.0,-0.001,-0.001],[0.9919,0.9949,0.0019,0.0019,-0.0299,-0.0183,-0.0005,0,0,1.001,1.003,1.006,0.0,-0.002,-0.003],[0.9925,0.9954,-0.0,-0.0,-0.0303,-0.0148,0.0,0,0,1.0,1.001,1.002,0.001,0.0,-0.001],[0.9946,0.9972,-0.0,-0.0,-0.0209,-0.0082,-0.0,0,0,0.998,1.001,1.003,0.002,-0.0,-0.001],[0.9958,0.9983,-0.0,0.0,-0.0167,-0.0041,-0.0002,0,0,0.998,1.0,1.002,0.002,0.0,-0.0],[0.9971,0.9989,-0.0,0.0,-0.0118,-0.0019,-0.0001,0,0,0.998,1.0,1.003,0.002,-0.0,-0.001],[0.9977,0.9994,0.0,0.0,-0.0101,-0.0011,0.0001,0,0,0.999,1.0,1.002,0.002,-0.0,-0.0]];
FX.sqsh={n:'Squash Shake',c:'mot',e:'flat',d:52/60,p:[P('amt','Сила движения, %',0,200,100),P('lens','Линза, %',0,200,100),P('jag','Зубчатый смаз, %',0,200,100),P('expo','Пересвет, %',0,200,100),P('spd','Скорость, %',25,400,100),{k:'mode',l:'Длина',o:[['once','Один раз (как в образце)'],['fit','Растянуть на длину слоя'],['loop','Повторять']],v:'once'}]};
RUN.sqsh=function(s,d,t,k,p,sd,L){const N=SQSH.length,u0=L?t-(L.full?0:L.start):t,D=L&&L.dur?L.dur:N/60;
 let f=p.mode==='fit'?Math.max(0,u0)/D*(N-1):Math.max(0,u0)*60*p.spd/100;if(p.mode==='loop')f=f%N;if(f>=N-1){copy(s,d);return}
 const i=Math.floor(f),q=f-i,a=SQSH[i],b=SQSH[Math.min(N-1,i+1)],g=j=>a[j]+(b[j]-a[j])*q,X=v=>v/100*k,m=(v,id,w)=>id+(v-id)*w;
 const am=X(p.amt),ln=X(p.lens),jg=X(p.jag),ex=X(p.expo);
 glFx(s,d,{mode:16,LA:[m(g(0),1,am),m(g(1),1,am),g(2)*am,g(3)*am],LB:[g(4)*ln,g(5)*ln,g(6)*am,g(7)*1.3*jg],LC:[.055,0,g(8)*.55*jg,0],
  S:[m(g(9),1,ex),m(g(10),1,ex),m(g(11),1,ex),0,g(12)*ex,g(13)*ex,g(14)*ex,0].concat(new Array(152).fill(0))})};
// ===== Астрал =====
// «Выход души»: копии кадра разлетаются от центра (увеличиваются/вращаются), светятся и пульсируют.
const ASTR={
 astral:{n:'Астрал',d:2,v:{cnt:10,spread:32,rot:0,decay:85,op:90,glow:30,rb:0,thr:0,pulse:100,spd:2,flash:0}},
 astrald:{n:'Астрал густой',d:2,v:{cnt:22,spread:40,rot:0,decay:93,op:90,glow:60,rb:0,thr:0,pulse:60,spd:2,flash:0}},
 astralf:{n:'Астрал со вспышкой',d:.8,v:{cnt:16,spread:45,rot:0,decay:88,op:95,glow:70,rb:0,thr:0,pulse:0,spd:2,flash:100},hit:1},
 astralr:{n:'Астрал радужный',d:2,v:{cnt:14,spread:40,rot:0,decay:90,op:110,glow:40,rb:100,thr:0,pulse:80,spd:2,flash:0}},
 astrals:{n:'Астрал вихрь',d:2,v:{cnt:16,spread:28,rot:35,decay:88,op:80,glow:40,rb:0,thr:0,pulse:80,spd:1.5,flash:0}},
 astralt:{n:'Астрал провал',d:2,v:{cnt:16,spread:-45,rot:0,decay:90,op:75,glow:30,rb:0,thr:0,pulse:80,spd:2,flash:0}},
 astralg:{n:'Астрал свечение',d:2,v:{cnt:12,spread:35,rot:0,decay:90,op:100,glow:90,rb:0,thr:55,pulse:70,spd:2,flash:0}}
};
const hex3=h=>{h=(h||'#ffffff').replace('#','');if(h.length===3)h=h.split('').map(c=>c+c).join('');const n=parseInt(h,16)||0xffffff;return[(n>>16&255)/255,(n>>8&255)/255,(n&255)/255]};
for(const id in ASTR){const A=ASTR[id],v=A.v;
 FX[id]={n:A.n,c:'lit',e:'flat',d:A.d,p:[P('cnt','Копий',1,32,v.cnt,1),P('spread','Разлёт, % (минус — внутрь)',-90,150,v.spread),P('rot','Поворот копий, °',-180,180,v.rot),P('decay','Длина хвоста, %',30,99,v.decay),
  P('op','Яркость копий, %',0,150,v.op),P('glow','Свечение, %',0,200,v.glow),P('rb','Радуга, %',0,200,v.rb),P('thr','Только светлое, %',0,95,v.thr),P('pulse','Пульс, %',0,100,v.pulse),P('spd','Скорость пульса',0,8,v.spd,.1),
  P('flash','Вспышка, %',0,200,v.flash),P('cx','Центр X, %',0,100,50),P('cy','Центр Y, %',0,100,50),COL('#ffffff')]};
 RUN[id]=function(s,d,t,k,p,sd,L){const u0=L?t-(L.full?0:L.start):t,X=q=>q/100;let sp=X(p.spread),op=X(p.op)*k,fl=0;
  if(A.hit){const D=L&&L.dur?L.dur:A.d,u=Math.max(0,Math.min(1,u0/D)),f=u*D*60;sp*=1-Math.pow(1-u,2.4);op*=Math.pow(1-u,.8)*Math.min(1,f/1.5+.3);fl=1.15*Math.exp(-f/3)*X(p.flash)*k}
  else{const ph=.5+.5*Math.sin(u0*p.spd*6.2832);sp*=1-X(p.pulse)*.6*(1-ph);op*=1-X(p.pulse)*.35*(1-ph);fl=X(p.flash)*k*.6*Math.pow(Math.max(0,Math.sin(u0*p.spd*6.2832)),24)}
  const c=hex3(p.col);
  glFx(s,d,{mode:17,LA:[Math.round(p.cnt),sp*k,p.rot*Math.PI/180*k,X(p.decay)],LB:[X(p.glow)*k,fl,X(p.rb)*.8,op],LC:[p.cx/100,1-p.cy/100,X(p.thr),0],S:c.concat([0]).concat(new Array(156).fill(0))})};
}
// ===== Эффекты по образцам CapCut (поле сдвига снято покадрово) =====
const AFX=(name,s,d,t,k,p,L,extra)=>{const M=typeof FXATLAS!=='undefined'&&FXATLAS[name];if(!M||!glInit()||!atlasTex(name)){copy(s,d);return false}
 const u0=L?t-(L.full?0:L.start):t,D=L&&L.dur?L.dur:M.n/60;let f=p.mode==='fit'?Math.max(0,u0)/D*(M.n-1):Math.max(0,u0)*60*(p.spd||100)/100;
 const tail=M.tail||0;if(p.mode==='loop')f=f%(M.n+tail);if(p.dir==='rev')f=(M.n-1+tail)-Math.min(f,M.n-1+tail);if(f>=M.n-1+tail){copy(s,d);return false}f=Math.max(0,f);
 let fade=1;if(f>M.n-1){fade=1-(f-(M.n-1))/tail;f=M.n-1}const i=Math.floor(f),j=Math.min(M.n-1,i+1),Z=new Array(160).fill(0);
 glFx(s,d,Object.assign({mode:18,atlas:name,LA:[i,j,f-i,(p.amt/100)*k*fade],LB:[M.cols,M.rows,M.G,M.rng],LC:[0,0,0,0],S:Z},extra?extra(fade,i,j,f-i):{}));return true};
const AMODE={k:'mode',l:'Длина',o:[['once','Один раз (как в образце)'],['fit','Растянуть на длину слоя'],['loop','Повторять']],v:'once'};
const ADIR={k:'dir',l:'Направление',o:[['fwd','После склейки (затухает)'],['rev','Перед склейкой (нарастает)']],v:'fwd'};
FX.cwavy={n:'Волнистый глитч',c:'dist',e:'flat',d:44/60,p:[P('amt','Сила, %',0,250,100),P('spd','Скорость, %',25,400,100),P('blur','Смаз по движению, %',0,200,0),P('ca','Цветная кайма, %',0,200,0),AMODE,ADIR]};
RUN.cwavy=function(s,d,t,k,p,sd,L){AFX('wavy',s,d,t,k,p,L,()=>({LC:[0,p.ca/100*.25,p.blur/100*2,0]}))};
FX.cbchroma={n:'Размытие с хромой',c:'dist',e:'flat',d:88/60,p:[P('amt','Сила, %',0,200,100),P('chroma','Радужная кайма, %',0,300,100),P('blur','Смаз по движению, %',0,300,100),{k:'mode',l:'Длина',o:[['fit','Растянуть на длину слоя'],['once','Один раз (1,47 с, как в образце)'],['loop','Повторять']],v:'fit'},P('spd','Скорость, %',25,400,100)]};
const BCENV=[0.0,0.0,0.0,0.0,0.0,0.0,0.001,0.003,0.004,0.008,0.012,0.016,0.023,0.031,0.038,0.048,0.059,0.068,0.081,0.095,0.106,0.122,0.136,0.149,0.166,0.18,0.192,0.206,0.218,0.227,0.237,0.241,0.242,0.243,0.243,0.242,0.236,0.261,0.299,0.354,0.414,0.49,0.586,0.728,1.0,0.832,0.712,0.622,0.545,0.474,0.416,0.365,0.321,0.279,0.251,0.242,0.238,0.234,0.229,0.225,0.216,0.208,0.2,0.19,0.178,0.167,0.154,0.14,0.128,0.115,0.101,0.089,0.076,0.064,0.054,0.044,0.034,0.027,0.019,0.013,0.009,0.005,0.003,0.002,0.001,0.0,0.0,0.0];
RUN.cbchroma=function(s,d,t,k,p,sd,L){AFX('bchroma',s,d,t,k,p,L,(fd,i,j,q)=>{const e=(BCENV[i]+(BCENV[j]-BCENV[i])*q)*k,Z=new Array(160).fill(0);Z[0]=.055*e*p.blur/100;Z[1]=Math.min(1,p.chroma/100);return{S:Z}})};
FX.cripple={n:'Жидкая рябь',c:'dist',e:'flat',d:44/60,p:[P('amt','Сила искажения, %',0,200,100),P('shade','Блики и тени, %',0,200,100),P('spd','Скорость, %',25,400,100),P('blur','Смаз по движению, %',0,200,0),P('ca','Цветная кайма, %',0,200,0),AMODE,ADIR]};
RUN.cripple=function(s,d,t,k,p,sd,L){AFX('ripple',s,d,t,k,p,L,(fd)=>{const Z=new Array(160).fill(0);Z[2]=FXATLAS.ripple_s.G;return{shade:'ripple_s',LC:[p.shade/100*k*fd,p.ca/100*.25,p.blur/100*2,0],S:Z}})};
// Широкий угол: 88 кадров (наезд линзы и обратно), коэффициенты сняты с образца покадрово.
const CWIDE=[[1.0,0.0,0.0,0.0],[1.00119,-0.00427,3e-05,0.0083],[1.00223,-0.00835,0.00212,0.01254],[1.00356,-0.01379,0.00727,0.01345],[1.00512,-0.02057,0.01624,0.00984],[1.00693,-0.02887,0.02894,0.00274],[1.00905,-0.03893,0.04544,-0.00725],[1.01146,-0.05041,0.06398,-0.01792],[1.01414,-0.06291,0.0834,-0.0283],[1.01707,-0.07671,0.1053,-0.04052],[1.02031,-0.09196,0.12943,-0.05369],[1.02384,-0.10853,0.1548,-0.06631],[1.0277,-0.12676,0.1831,-0.08072],[1.03192,-0.14694,0.21561,-0.09885],[1.03652,-0.16909,0.25224,-0.12065],[1.04152,-0.1935,0.29346,-0.14604],[1.04698,-0.2204,0.33971,-0.17519],[1.05289,-0.24961,0.39015,-0.20719],[1.05926,-0.28107,0.44382,-0.24039],[1.06616,-0.31518,0.50191,-0.27571],[1.07364,-0.35258,0.56685,-0.3162],[1.08179,-0.39401,0.64122,-0.36502],[1.09066,-0.44002,0.72685,-0.42454],[1.10028,-0.49039,0.8221,-0.49236],[1.11069,-0.54492,0.92455,-0.5643],[1.12199,-0.60448,1.03696,-0.64332],[1.13431,-0.67023,1.16363,-0.7345],[1.14778,-0.74322,1.30714,-0.83989],[1.16258,-0.82474,1.47125,-0.96359],[1.17889,-0.91651,1.66198,-1.11343],[1.19695,-1.02045,1.88555,-1.29648],[1.217,-1.13807,2.14524,-1.51471],[1.23929,-1.27114,2.44519,-1.77143],[1.26426,-1.42306,2.7955,-2.07778],[1.29244,-1.59826,3.20944,-2.44784],[1.32454,-1.80275,3.70695,-2.90438],[1.36157,-2.04605,4.32099,-3.48643],[1.40486,-2.33924,5.0842,-4.22645],[1.4562,-2.69551,6.02898,-5.15108],[1.51926,-3.15172,7.29181,-6.43912],[1.60103,-3.78672,9.19557,-8.53964],[1.68323,-4.44032,11.20381,-10.80091],[1.81549,-5.57415,14.98374,-15.3947],[2.00715,-7.25608,20.59835,-22.12865],[2.26973,-9.45735,27.50705,-29.93193],[1.9723,-6.85888,18.89056,-19.6051],[1.81262,-5.54174,14.84854,-15.20202],[1.68486,-4.33358,10.42992,-9.42874],[1.60607,-3.74666,8.7918,-7.78144],[1.55198,-3.37094,7.82069,-6.87412],[1.49555,-2.96282,6.69788,-5.73708],[1.4478,-2.62615,5.79281,-4.83957],[1.40612,-2.33526,5.01338,-4.07205],[1.36945,-2.08501,4.35657,-3.43799],[1.3371,-1.87236,3.82283,-2.94092],[1.30821,-1.68814,3.37742,-2.53815],[1.28209,-1.52498,2.99195,-2.19631],[1.25831,-1.3792,2.65536,-1.9046],[1.23655,-1.24841,2.36119,-1.65675],[1.21661,-1.1311,2.10571,-1.44927],[1.19827,-1.02554,1.88252,-1.27392],[1.18135,-0.92969,1.68324,-1.11912],[1.16568,-0.84225,1.50422,-0.98151],[1.15113,-0.7623,1.34422,-0.86178],[1.1376,-0.68891,1.20022,-0.75659],[1.125,-0.62136,1.06953,-0.66238],[1.11326,-0.55919,0.95117,-0.57839],[1.10232,-0.50179,0.84312,-0.50241],[1.0921,-0.44852,0.74359,-0.43294],[1.08256,-0.39931,0.65368,-0.37253],[1.07367,-0.35411,0.57333,-0.32097],[1.0654,-0.3126,0.50108,-0.27594],[1.05772,-0.27456,0.43632,-0.23681],[1.0506,-0.23946,0.37662,-0.20023],[1.04399,-0.20682,0.32007,-0.1638],[1.0379,-0.17692,0.2688,-0.13105],[1.03231,-0.15005,0.2246,-0.1047],[1.02722,-0.12595,0.18663,-0.08391],[1.02259,-0.10435,0.15396,-0.06787],[1.01844,-0.08529,0.12651,-0.05621],[1.01476,-0.06876,0.10457,-0.04944],[1.0115,-0.05448,0.08751,-0.04753],[1.00869,-0.04208,0.07305,-0.04706],[1.00631,-0.03124,0.05835,-0.04275],[1.00433,-0.02172,0.04237,-0.03281],[1.00273,-0.01365,0.02682,-0.02033],[1.00153,-0.00738,0.01357,-0.00817],[1.00028,-0.00033,-0.004,0.01133]];
FX.cwide={n:'Широкий угол',c:'dist',e:'flat',d:88/60,p:[P('amt','Сила, %',0,200,100),{k:'mode',l:'Длина',o:[['fit','Растянуть на длину слоя'],['once','Один раз (1,47 с, как в образце)'],['loop','Повторять'],['hold','Держать пик']],v:'fit'},P('spd','Скорость, %',25,400,100)]};
RUN.cwide=function(s,d,t,k,p,sd,L){const N=CWIDE.length,u0=L?t-(L.full?0:L.start):t,D=L&&L.dur?L.dur:N/60;let f;
 if(p.mode==='hold')f=44;else if(p.mode==='fit')f=Math.max(0,u0)/D*(N-1);else{f=Math.max(0,u0)*60*p.spd/100;if(p.mode==='loop')f=f%N}
 if(f>=N-1&&p.mode!=='hold'){copy(s,d);return}const i=Math.floor(f),q=f-i,a=CWIDE[i],b=CWIDE[Math.min(N-1,i+1)],am=p.amt/100*k,c=[0,1,2,3].map(j=>{const v=a[j]+(b[j]-a[j])*q,id=j?0:1;return id+(v-id)*am});
 glFx(s,d,{mode:19,LA:c})};
// ===== VQ Shake =====
// Снят покадрово с образца (60 к/с, цикл 35 кадров): удар-отъезд с линзой и зум-смазом, плавный наезд и лёгкий отъезд в конце.
// Строка: поворот (рад), масштаб, сдвиг X, Y, линза, зум-смаз, поворот-смаз, усиление R,G,B, подъём R,G,B.
const VQSH=[[0.02347,1.5186,-0.00877,0.01697,-0.4655,0.2235,-0.08958,0.79191,0.79506,0.81229,0.2015,0.17898,0.15638],[0.02624,1.51279,-0.01048,0.01799,-0.47143,0.2647,-0.0333,0.87789,0.89112,0.90652,0.16259,0.14611,0.12937],[0.0255,1.49303,-0.00951,0.00883,-0.46984,0.3237,-0.01881,0.88071,0.89217,0.90752,0.15545,0.14121,0.12523],[0.0238,1.46545,-0.00815,-0.00911,-0.4701,0.2736,-0.00412,0.88058,0.89503,0.90705,0.15176,0.13962,0.12513],[0.02168,1.43638,-0.00581,-0.01557,-0.46593,0.07808,0.00382,0.88228,0.90103,0.90989,0.14601,0.13533,0.1226],[0.02086,1.41375,0.00064,-0.01414,-0.46206,0.01413,0.03531,0.89297,0.91071,0.91863,0.13613,0.12566,0.11353],[0.01964,1.39167,0.01535,-0.01354,-0.45724,0.01062,0.02599,0.89061,0.91008,0.91896,0.13181,0.12072,0.10843],[0.0192,1.36978,0.01879,-0.01459,-0.45326,0.01296,0.01005,0.88841,0.90728,0.91471,0.12917,0.11861,0.10681],[0.01813,1.34696,0.01739,-0.01411,-0.44951,0.0072,0.00716,0.89574,0.91367,0.91981,0.12149,0.11202,0.10177],[0.01693,1.3243,0.0156,-0.0123,-0.4451,0.0249,0.0,0.93841,0.95265,0.95678,0.1015,0.09596,0.08714],[0.01553,1.2901,0.0133,-0.0072,-0.4101,0.02605,0.0,0.95301,0.96561,0.96963,0.08794,0.08178,0.07436],[0.01588,1.2681,0.0136,0.0017,-0.3977,0.0238,0.0,0.96198,0.97372,0.97808,0.07993,0.07467,0.06733],[0.01466,1.2441,0.0121,0.0035,-0.3847,0.02055,0.0,0.96998,0.98381,0.98823,0.06886,0.0633,0.05781],[0.01309,1.2188,0.0102,0.0008,-0.3654,0.01897,0.0,0.97609,0.98941,0.99395,0.06163,0.05629,0.05102],[0.01117,1.1945,0.0077,-0.0038,-0.3432,0.01603,0.0,0.97984,0.99316,0.99717,0.0554,0.04955,0.04577],[0.00977,1.1719,0.0067,-0.0045,-0.3205,0.01395,0.0,0.98656,0.99921,1.00359,0.04559,0.04092,0.03715],[0.00855,1.1488,0.006,-0.0044,-0.2923,0.01008,0.0,0.98694,0.99972,1.00387,0.04112,0.0356,0.03316],[0.00733,1.1274,0.0045,-0.0045,-0.2638,0.0075,0.0,0.9897,1.00192,1.00687,0.03373,0.0292,0.02633],[0.00611,1.1065,0.0016,-0.0046,-0.2307,0.00732,0.0,0.99666,1.00699,1.01106,0.02584,0.02182,0.02055],[0.00506,1.0866,0.0002,-0.0047,-0.1962,0.00713,0.0,1.00239,1.01078,1.01484,0.01834,0.01604,0.01445],[0.00419,1.0668,-0.0007,-0.0043,-0.1576,0.00622,0.0,1.00587,1.01069,1.01441,0.01152,0.00999,0.00941],[0.00332,1.0497,-0.0011,-0.0014,-0.1202,0.00605,0.0,1.00841,1.01132,1.01507,0.00654,0.00618,0.00521],[0.00209,1.0318,-0.0011,-0.0004,-0.0801,0.0031,0.0,1.00733,1.0085,1.01224,0.00296,0.00256,0.00258],[0.00105,1.0152,-0.0009,-0.0001,-0.0399,0.0011,0.0,1.00627,1.00651,1.0092,0.00031,0.00092,0.00035],[0.0,1.0001,0.0,-0.0,-0.0009,0.0022,0.0,1.00146,1.00138,1.00126,-0.00067,-0.00057,-0.0005],[-0.00105,0.985,0.0014,-0.001,0.0464,0.0012,0.0,1.00267,1.00221,1.00191,-0.00229,-0.00168,-0.00221],[-0.00209,0.9712,0.0009,-0.001,0.0906,0.0001,0.0,0.99774,0.99806,0.99795,-0.00017,-0.0007,-0.00072],[-0.00314,0.9566,-0.0007,-0.0006,0.144,0.0147,0.0,0.99468,0.99567,0.99657,-4e-05,-0.00036,-0.00165],[-0.00367,0.9451,-0.0043,0.0019,0.1925,0.0279,0.0,0.99484,0.99673,0.99825,0.00043,-0.0004,-0.00157],[-0.00436,0.9338,-0.0077,0.0008,0.2369,0.0406,0.0,0.99203,0.99344,0.99552,0.00056,0.00049,-0.00129],[-0.00506,0.9253,-0.0107,-0.0082,0.2719,0.046,0.0,0.98779,0.99003,0.99255,0.00396,0.00297,0.0009],[-0.00506,0.9167,-0.0065,-0.0154,0.3104,0.0517,0.0,0.988,0.99104,0.99463,0.00394,0.00368,3e-05],[-0.00559,0.9099,0.0103,-0.0208,0.3372,0.0467,0.0,0.98128,0.98525,0.98837,0.0065,0.00577,0.00164],[-0.00733,0.9024,0.0205,-0.015,0.3789,0.0892,0.0,0.95516,0.95949,0.96255,0.01757,0.01545,0.00923],[-0.00663,0.8988,0.0216,0.0035,0.3841,0.0974,0.0,0.95529,0.96089,0.96568,0.0156,0.0136,0.00712]];
FX.vqsh={n:'VQ Shake',c:'mot',e:'flat',d:35/60,p:[P('amt','Сила, %',0,200,100),P('lens','Линза, %',0,200,100),P('blur','Смаз, %',0,200,100),P('expo','Пересвет, %',0,200,100),P('spd','Скорость, %',25,400,100),{k:'mode',l:'Длина',o:[['loop','Повторять цикл (как в образце)'],['fit','Растянуть цикл на длину слоя'],['once','Один раз']],v:'loop'},P('zoom','Зум (запас по краям), %',0,60,0)]};
RUN.vqsh=function(s,d,t,k,p,sd,L){const N=VQSH.length,u0=L?t-(L.full?0:L.start):t,D=L&&L.dur?L.dur:N/60;let f=p.mode==='fit'?Math.max(0,u0)/D*N:Math.max(0,u0)*60*p.spd/100;
 if(p.mode==='once'){if(f>=N-1){copy(s,d);return}}else f=((f%N)+N)%N;const i=Math.floor(f),q=f-i,a=VQSH[i],b=VQSH[(i+1)%N],g=j=>a[j]+(b[j]-a[j])*q,X=v=>v/100*k,m=(v,id,w)=>id+(v-id)*w;
 const am=X(p.amt),Z=new Array(160).fill(0);Z[0]=g(10)*X(p.expo);Z[1]=g(11)*X(p.expo);Z[2]=g(12)*X(p.expo);
 glFx(s,d,{mode:20,LA:[m(g(1),1,am)/(1+p.zoom/100),g(4)*X(p.lens),g(0)*am,g(5)*X(p.blur)],LB:[g(2)*am,g(3)*am,g(6)*X(p.blur),0],LC:[m(g(7),1,X(p.expo)),m(g(8),1,X(p.expo)),m(g(9),1,X(p.expo)),0],S:Z})};
// ===== Vq shake 3 / Vq shake 4 =====
// Сняты покадрово с образцов (60 к/с): цикл 28 и 25 кадров. Строка: поворот, масштаб, сдвиг X, Y, линза, зум-смаз,
// поворот-смаз, усиление R,G,B, подъём R,G,B, смаз по направлению X, Y.
const VQT={vqsh3:[[-0.001,0.99264,-0.06642,0.15353,0.02925,0.00589,0.00517,1.0214,1.02706,1.02594,-0.00044,-0.00086,0.00039,0.01543,0.04025],[-0.00082,1.00588,-0.06468,0.1356,-0.06563,0.00941,-0.00104,1.17825,1.17333,1.18905,0.0051,0.00702,0.00333,0.00314,0.07058],[-0.00128,0.99922,-0.06068,0.08098,0.01214,0.00428,0.01527,1.36911,1.36873,1.39512,0.00137,0.00391,-0.00224,-0.0068,0.08012],[-0.00124,0.99911,-0.04319,0.04598,0.01037,0.00499,0.0051,1.37067,1.36429,1.36336,0.01984,0.02066,0.02162,-0.03105,0.03594],[0.00053,1.00199,-0.00033,0.04222,-0.01155,0.01116,0.02307,1.33507,1.32896,1.31609,0.03132,0.03134,0.03315,0.06504,0.00632],[0.00079,1.0022,0.04156,0.04684,-0.01747,0.02236,0.02164,1.33577,1.32913,1.31367,0.02414,0.02446,0.02678,0.04269,0.00934],[0.00086,1.00211,0.06249,0.05932,-0.01634,0.00486,-0.00447,1.34855,1.34002,1.32875,0.00803,0.01001,0.01175,0.00096,0.03669],[0.00208,1.00223,0.06457,0.09041,-0.01555,0.00827,-0.00414,1.32651,1.32341,1.32005,0.00279,0.00374,0.00439,-0.00556,0.04645],[0.00221,1.00069,0.0614,0.11602,-0.01457,0.00142,-0.00369,1.27939,1.27605,1.27253,0.00449,0.00506,0.00613,-0.00583,0.02328],[0.00197,0.9996,0.05583,0.12033,-0.00791,0.0017,0.0102,1.24177,1.23747,1.23299,0.00798,0.00824,0.01003,-0.00033,-0.0005],[0.00219,1.00112,0.04804,0.11383,-0.01547,0.00967,-0.00254,1.22482,1.21883,1.21484,0.00195,0.00367,0.00458,0.01137,0.02089],[0.00149,1.00034,0.03286,0.09239,0.00317,0.01207,-0.00034,1.21747,1.21542,1.20693,-0.0013,0.0001,0.00147,0.01898,0.0337],[0.00074,0.99974,0.01975,0.06984,0.00745,0.00601,9e-05,1.19683,1.19481,1.1868,-0.00151,-0.00093,0.00115,0.00811,0.0244],[0.00071,1.00003,0.01672,0.05797,-0.0004,0.00033,0.00142,1.14251,1.1417,1.13329,-0.00176,-0.00192,0.0016,5e-05,0.00488],[0.00091,1.00068,0.02112,0.0538,-0.00592,0.00151,-0.00101,1.08898,1.08786,1.0816,-0.00285,-0.00299,-0.00053,0.00165,-0.00109],[0.0008,1.00137,0.0239,0.04949,-0.00808,0.00243,-0.00075,1.06099,1.05863,1.05144,-0.00236,-0.0026,0.00043,0.0023,-0.00017],[0.00079,1.00156,0.02852,0.04737,-0.01154,0.00047,0.00249,1.03861,1.03621,1.02473,-0.00133,-0.00131,0.00197,-0.00026,0.00032],[0.00071,1.00198,0.02917,0.04198,-0.01322,0.00213,0.00682,1.02749,1.02424,1.01089,-0.00089,-0.00091,0.00306,-0.00063,0.00045],[0.00046,1.00103,0.0278,0.03459,-0.00904,0.00013,-9e-05,1.02096,1.01631,1.00339,-0.0009,-0.00059,0.00315,5e-05,9e-05],[0.00054,1.002,0.0262,0.02241,-0.01441,0.00218,-0.00073,1.01562,1.01056,1.00189,-0.00466,-0.00275,-0.00101,0.00092,0.02416],[0.00038,1.00129,0.02369,0.00363,-0.01138,0.00157,-0.00087,1.00787,1.003,0.99684,-0.00243,-0.00113,0.00032,0.00124,0.01996],[0.00046,1.00003,0.02007,-0.00135,-0.0048,0.00549,-0.00186,1.00997,1.00954,1.00778,-0.00094,-0.0016,-0.00042,0.00234,-0.00051],[0.00044,1.00102,0.01462,0.00297,-0.00774,0.00012,0.00271,1.00835,1.00727,1.005,-0.00074,-0.00143,0.00019,-0.00384,0.00424],[0.00037,1.00113,0.00879,0.00921,-0.00721,0.00209,0.00802,1.00907,1.00704,1.00435,-0.00112,-0.0017,0.00032,-0.00339,0.00195],[0.00015,1.00119,0.0025,0.01119,-0.00773,0.01048,0.00348,1.00446,1.00183,0.99755,-0.00059,-0.00082,0.00135,0.00084,0.00257],[6e-05,1.00043,-0.00297,0.003,-0.00458,0.0056,0.01094,1.00037,0.99791,0.99432,0.00048,0.0,0.00206,0.00019,0.00198],[0,1,0,0,0,0,0,1.0,1.0,1.0,-0.0,-0.0,-0.0,0,0],[-0.00159,0.99811,0.02044,0.00122,0.02528,0.00386,-0.00972,1.00131,1.00115,0.99816,-0.00099,-0.00061,-0.00023,0.01334,0.00406]],vqsh4:[[-0.0023,1.01146,-0.12174,0.09018,0.11432,0.10022,-0.02758,0.79898,0.77387,0.79345,0.0581,0.06962,0.06361,0.07732,0.0433],[0.0001,1.07298,-0.11409,0.1106,0.04162,0.01647,-0.01291,0.91205,0.91582,0.93951,0.02647,0.02951,0.01995,0.00697,0.03758],[0.00015,1.0659,-0.10446,0.08884,0.02218,0.0037,-0.00744,0.98125,0.96966,1.00809,0.06679,0.07607,0.06139,-0.01605,0.07384],[0.00349,1.06224,-0.09596,0.0377,-0.02042,0.01313,-0.01675,1.11815,1.13154,1.16765,0.07696,0.07952,0.06534,-0.0165,0.07339],[0.00099,1.05939,-0.08449,0.00926,-0.00444,0.01242,0.01356,1.06509,1.07201,1.10357,0.10571,0.10844,0.09281,0.02057,-0.02872],[0.00141,1.04964,-0.05553,0.0123,0.06034,0.00882,0.01587,1.09923,1.11938,1.15153,0.09465,0.09419,0.07995,0.07289,0.00332],[-0.00055,1.04504,0.00435,0.01715,0.03141,0.02469,0.00956,1.08247,1.07368,1.10638,0.08971,0.09511,0.07791,0.07992,7e-05],[0.00133,1.03853,0.03635,0.02202,0.01016,0.03065,0.05336,1.11433,1.14867,1.19028,0.056,0.04928,0.03485,0.00648,0.00375],[0.00058,1.03648,0.03831,0.03148,0.00096,0.00778,-0.00255,1.05907,1.05338,1.0718,0.05945,0.06239,0.05311,-0.01371,0.02901],[0.00093,1.03317,0.03379,0.05591,0.00818,0.00274,-0.00414,1.13256,1.14501,1.17247,0.03196,0.03203,0.02218,-0.01366,0.03887],[-0.00071,1.03176,0.02671,0.07724,0.03348,0.01078,0.00394,1.02019,1.01698,1.03554,0.05454,0.05776,0.04798,0.0134,-0.01654],[0.0009,1.03098,0.01695,0.07425,0.02736,0.00561,-0.00313,1.07637,1.08478,1.10478,0.02783,0.0272,0.0209,0.0127,0.02384],[0.00144,1.03124,0.00269,0.05077,0.01444,0.00607,0.00013,0.99193,0.97916,0.99551,0.04216,0.04945,0.04053,0.01486,0.03548],[0.00107,1.03138,-0.00717,0.02774,0.00519,0.0034,0.00101,1.06328,1.06741,1.08124,0.01456,0.01543,0.01125,-0.00313,-0.02458],[-7e-05,1.02842,-0.00872,0.01421,0.00783,0.00871,-0.00229,0.93239,0.92082,0.92471,0.03037,0.03517,0.03043,0.00562,-0.00986],[0.00038,1.02374,-0.00799,0.00541,0.00871,0.00098,-0.00068,0.98953,0.99165,0.99877,0.00399,0.00568,0.00246,-0.00555,0.00743],[0.00011,1.01804,-0.00624,0.0001,0.0076,0.00188,0.00411,0.9069,0.89202,0.89171,0.02318,0.02817,0.02525,-0.00198,0.00199],[0.0001,1.01167,-0.00096,0.00081,0.00197,0.01237,0.00176,0.986,0.98503,0.98867,-0.00188,-0.00078,-0.00183,-0.00435,0.00097],[3e-05,1.00481,0.00257,0.00239,0.00082,0.00471,0.0018,0.93017,0.91588,0.91516,0.0188,0.02314,0.02106,-0.00272,0.00328],[0,1,0,0,0,0,0,1.0,1.0,1.0,-0.0,-0.0,-0.0,0,0],[-0.00013,0.99461,-0.00589,-0.00366,-0.00171,0.00063,0.0,0.93063,0.91709,0.91422,0.0224,0.02547,0.02432,0.0012,-0.00108],[-0.00012,0.98827,-0.01328,-0.00747,-0.00378,0.00876,0.00386,1.0108,1.00965,1.00858,-0.00095,-0.00094,-0.00026,0.00673,0.00101],[-0.0002,0.98266,-0.02169,-0.01181,-0.00678,0.00263,0.0031,0.90047,0.8821,0.88226,0.0237,0.02861,0.02623,0.00783,0.00079],[-0.00029,0.97846,-0.03041,-0.01557,-0.01231,0.00272,0.00521,0.98888,0.98718,0.98682,-0.00188,-0.00059,-0.00147,0.01332,0.00195],[-0.00192,0.97387,-0.0394,-0.01541,0.0094,0.00693,0.00485,0.88895,0.87163,0.87759,0.02786,0.03168,0.02816,0.01738,0.00099]]};
for(const[id,nm]of[['vqsh3','Vq shake 3'],['vqsh4','Vq shake 4']]){const TB=VQT[id],N=TB.length;
 FX[id]={n:nm,c:'mot',e:'flat',d:N/60,p:[P('amt','Сила, %',0,200,100),P('lens','Линза, %',0,200,100),P('blur','Смаз, %',0,200,100),P('expo','Яркость/цвет, %',0,200,100),P('spd','Скорость, %',25,400,100),{k:'mode',l:'Длина',o:[['loop','Повторять цикл (как в образце)'],['fit','Растянуть цикл на длину слоя'],['once','Один раз']],v:'loop'},P('zoom','Зум (запас по краям), %',0,60,4)]};
 RUN[id]=function(s,d,t,k,p,sd,L){const u0=L?t-(L.full?0:L.start):t,D=L&&L.dur?L.dur:N/60;let f=p.mode==='fit'?Math.max(0,u0)/D*N:Math.max(0,u0)*60*p.spd/100;
  if(p.mode==='once'){if(f>=N-1){copy(s,d);return}}else f=((f%N)+N)%N;const i=Math.floor(f),q=f-i,a=TB[i],b=TB[(i+1)%N],g=j=>a[j]+(b[j]-a[j])*q,X=v=>v/100*k,m=(v,id0,w)=>id0+(v-id0)*w;
  const am=X(p.amt),bl=X(p.blur),ex=X(p.expo),Z=new Array(160).fill(0);Z[0]=g(10)*ex;Z[1]=g(11)*ex;Z[2]=g(12)*ex;Z[4]=g(13)*bl;Z[5]=g(14)*bl;
  glFx(s,d,{mode:20,LA:[m(g(1),1,am)/(1+p.zoom/100),g(4)*X(p.lens),g(0)*am,g(5)*bl],LB:[g(2)*am,g(3)*am,g(6)*bl,0],LC:[m(g(7),1,ex),m(g(8),1,ex),m(g(9),1,ex),0],S:Z})}}
// ===== Астрал (по образцу astral.mp4) =====
// 44 кадра при 60 к/с: поверх кадра появляется его копия, которая плавно увеличивается до ×1,4 и одновременно растворяется.
// Строка: прозрачность копии, масштаб копии (сняты покадрово, точность ~1–2 уровня яркости).
const ASTRAL2=[[1.0,1.0],[0.9674,1.0724],[0.9265,1.1109],[0.8891,1.1398],[0.8539,1.1633],[0.8208,1.1835],[0.7902,1.2011],[0.7583,1.2168],[0.7303,1.231],[0.703,1.2439],[0.6741,1.2557],[0.6488,1.2667],[0.6225,1.2768],[0.5955,1.2862],[0.573,1.2951],[0.5481,1.3032],[0.5218,1.311],[0.5005,1.3181],[0.4774,1.3249],[0.4523,1.3313],[0.4329,1.3373],[0.4099,1.3429],[0.3857,1.3482],[0.368,1.353],[0.3459,1.3577],[0.3234,1.3621],[0.3069,1.366],[0.2854,1.3699],[0.2635,1.3735],[0.2487,1.3766],[0.2273,1.3797],[0.2062,1.3826],[0.1933,1.3848],[0.1726,1.3873],[0.1516,1.3896],[0.1395,1.3912],[0.1198,1.3932],[0.1006,1.3946],[0.0897,1.3955],[0.0712,1.397],[0.053,1.3976],[0.0431,1.3982],[0.0264,1.399],[0.0148,1.3991]];
FX.astral2={n:'Астрал',c:'lit',e:'flat',d:44/60,p:[P('amt','Сила (видимость копии), %',0,200,100),P('size','Размер копии, %',0,300,100),P('cx','Центр X, %',0,100,50),P('cy','Центр Y, %',0,100,50),P('spd','Скорость, %',25,400,100),{k:'mode',l:'Длина',o:[['once','Один раз (как в образце)'],['fit','Растянуть на длину слоя'],['loop','Повторять']],v:'once'}]};
RUN.astral2=function(s,d,t,k,p,sd,L){const N=ASTRAL2.length,u0=L?t-(L.full?0:L.start):t,D=L&&L.dur?L.dur:N/60;let f=p.mode==='fit'?Math.max(0,u0)/D*(N-1):Math.max(0,u0)*60*p.spd/100;
 if(p.mode==='loop')f=f%N;if(f>=N-1){copy(s,d);return}const i=Math.floor(f),q=f-i,a=ASTRAL2[i],b=ASTRAL2[Math.min(N-1,i+1)],g=j=>a[j]+(b[j]-a[j])*q;
 const op=Math.min(1,g(0)*p.amt/100*k),sc=1+(g(1)-1)*p.size/100;if(op<.002||Math.abs(sc-1)<1e-4){copy(s,d);return}
 glFx(s,d,{mode:22,LA:[op,sc,p.cx/100,1-p.cy/100]})};
const FX_KEEP=['astral2','vqsh3','vqsh4','vqsh','sqsh','kozel','smains','tglitch','cwavy','cripple','cbchroma','cwide','liqlens','tliqcut','tliqswirl','tflash','wideang','lrays','erays','srays','arays','sunb','prays'];
const FXI=FX_KEEP.map(k=>({n:FX[k].n,c:FX[k].c,list:[[k]]}));
const TRANS=[{n:'Глитч-разрыв',list:[['tglitch',{},.73,'flat',0]]},{n:'Волнистый глитч',list:[['cwavy',{},44/60,'flat',0]]},{n:'Жидкая рябь',list:[['cripple',{},56/60,'flat',0]]},{n:'Вспышка с лучами',list:[['tflash',{},.73,'flat',0]]},{n:'Жидкая склейка',list:[['tliqcut',{},.1,'flat',-.05]]},{n:'Жидкий вихрь',list:[['tliqswirl',{},.12,'flat',-.06]]},{n:'Шейк mains',list:[['smains',{},44/60,'flat',0]]},{n:'Kozel Shake',list:[['kozel',{},38/60,'flat',0]]},{n:'Squash Shake',list:[['sqsh',{},52/60,'flat',0]]},{n:'VQ Shake',list:[['vqsh',{},35/60,'flat',0]]},{n:'Vq shake 3',list:[['vqsh3',{},28/60,'flat',0]]},{n:'Vq shake 4',list:[['vqsh4',{},25/60,'flat',0]]}];
const FILT=[{n:'Цветокор',list:[['color']]},{n:'Тёплый',list:[['color',{hue:-12,sat:25,contrast:15,bright:4}]]},{n:'Холодный',list:[['color',{hue:15,sat:-15,contrast:22,bright:-4}]]},{n:'Ч/Б',list:[['color',{sat:-100,contrast:35}]]},{n:'Ночной неон',list:[['color',{sat:55,contrast:30,hue:-20}],['glow',{amount:45}]]},{n:'Плёнка',list:[['color',{sat:-18,contrast:12}],['grain',{amount:35}],['vignette']]},{n:'Кино',list:[['letterbox'],['vignette',{amount:40}],['color',{contrast:25,sat:-10}]]},{n:'Виньетка',list:[['vignette']]},{n:'Зерно',list:[['grain',{amount:45}]]},{n:'Кинорамка',list:[['letterbox']]}];
const TEXTI=[{n:'Заголовок',list:[['text']]},{n:'Удар-текст',list:[['text',{text:'BOOST',size:150,anim:'shake',stroke:6,glow:40,col:'#ff3b30'}]]},{n:'Наезд',list:[['text',{text:'FULL SEND',anim:'zoom',font:'Unbounded',size:80}]]},{n:'Печать',list:[['text',{text:'0–100 за 3.2 с',anim:'type',font:'Rubik',size:64,y:80,glow:0}]]},{n:'Подпись',list:[['text',{text:'@твой_ник',anim:'none',font:'Inter',size:34,y:90,glow:0}]]},{n:'Неон',list:[['text',{text:'NIGHT RUN',col:'#22d3e6',glow:70,font:'Unbounded',size:80}]]}];
function demo(c,t){const hz=H*.56,g=c.createLinearGradient(0,0,0,hz);g.addColorStop(0,'#0b1236');g.addColorStop(1,'#ff6a3d');c.fillStyle=g;c.fillRect(0,0,W,hz);c.fillStyle='#ffd067';c.beginPath();c.arc(W/2,hz,Math.min(W,H)*.17,Math.PI,0);c.fill();c.fillStyle='#121218';c.fillRect(0,hz,W,H-hz);c.fillStyle='#24242d';c.beginPath();c.moveTo(W*.48,hz);c.lineTo(W*.52,hz);c.lineTo(W*.98,H);c.lineTo(W*.02,H);c.fill();
 for(let i=0;i<12;i++){const z=((i+t*3)%12)/12,y=hz+(H-hz)*z*z,w=2+z*z*22,h=2+z*z*70;c.fillStyle=`rgba(255,255,255,${.3+z*.7})`;c.fillRect(W/2-w/2,y,w,h);const px=W*.5+(W*.55)*z*z;c.fillStyle='#ff6a3d';c.fillRect(px,y-h*2.2,w*.7,h*2.2);c.fillRect(W-px-w*.7,y-h*2.2,w*.7,h*2.2)}
 const cy=H*.8+Math.sin(t*9)*H*.004,cw=Math.min(W*.34,H*.6),ch=cw*.44,cx=W/2-cw/2;c.fillStyle='#08080b';c.beginPath();c.roundRect(cx+cw*.14,cy-ch*.62,cw*.72,ch*.7,ch*.18);c.fill();c.beginPath();c.roundRect(cx,cy-ch*.2,cw,ch*.62,ch*.12);c.fill();
 c.fillStyle='#ff1f3d';c.shadowColor='#ff1f3d';c.shadowBlur=H*.04;c.fillRect(cx+cw*.04,cy-ch*.05,cw*.25,ch*.1);c.fillRect(cx+cw*.71,cy-ch*.05,cw*.25,ch*.1);c.shadowBlur=0}
function fitDraw(g,src,sw,sh,tw,th){const z=Math.max(tw/sw,th/sh);g.drawImage(src,(tw-sw*z)/2,(th-sh*z)/2,sw*z,sh*z)}
// огибающая силы эффекта: u — положение внутри слоя от 0 до 1
function envRaw(e,u){if(u<0||u>1)return 0;switch(e){case'soft':return 1-u*u;case'hit':return u<.04?1:Math.pow(1-(u-.04)/.96,2);case'fade':return Math.min(1,u/.25,(1-u)/.25);case'rise':return u*u;default:return 1}}
