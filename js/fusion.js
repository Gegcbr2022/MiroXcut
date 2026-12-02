// MiroXcut — пресеты DaVinci Resolve / Fusion (.setting) с Sapphire S_Shake.
// 1) parseFusion — читает текст .setting (это Lua-таблица) в обычный объект.
// 2) presetFromSetting — находит узлы S_Shake, их порядок, значения и анимационные кривые.
// 3) RUN.sxs — считает каждый узел по своей формуле и рисует цепочку на видеокарте.
'use strict';

// ===== Разбор текста Fusion =====
function parseFusion(src){let i=0;const n=src.length;
 const ws=()=>{for(;;){while(i<n&&/\s/.test(src[i]))i++;if(src[i]==='-'&&src[i+1]==='-'){while(i<n&&src[i]!=='\n')i++;continue}break}};
 const ident=()=>{const m=/^[A-Za-z_][A-Za-z0-9_.]*/.exec(src.slice(i,i+200));if(!m)throw new Error('Ожидалось имя в позиции '+i);i+=m[0].length;return m[0]};
 const str=()=>{const q=src[i++];let s='';while(i<n&&src[i]!==q){if(src[i]==='\\'){i++;const c=src[i++];s+=c==='n'?'\n':c==='t'?'\t':c}else s+=src[i++]}i++;return s};
 const num=()=>{const m=/^-?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?/.exec(src.slice(i,i+64));i+=m[0].length;return parseFloat(m[0])};
 function table(type){i++;const t={};if(type)t.__type=type;let k=0;
  for(;;){ws();if(src[i]==='}'){i++;return t}
   if(src[i]==='['){i++;ws();const key=value();ws();i++;ws();i++;t[key]=value()}
   else{const save=i;if(/[A-Za-z_]/.test(src[i])){const id=ident();ws();if(src[i]==='='&&src[i+1]!=='='){i++;t[id]=value()}else{i=save;t[k++]=value()}}else t[k++]=value()}
   ws();if(src[i]===','||src[i]===';')i++}}
 function value(){ws();const c=src[i];if(c==='{')return table(null);if(c==='"'||c==="'")return str();if(/[-\d.]/.test(c))return num();
  const id=ident();ws();if(src[i]==='('){let d=0;do{if(src[i]==='(')d++;else if(src[i]===')')d--;i++}while(d>0&&i<n);ws()}
  if(src[i]==='{')return table(id);if(id==='true')return true;if(id==='false')return false;if(id==='nil')return null;return{__id:id}}
 ws();return value()}

// ===== Кривые =====
// Отрезок кривой Безье между двумя ключами: ищем параметр s, при котором x(s)=x, и берём y(s)
function bezSeg(x,a,b){const x0=a.x,y0=a.y,x3=b.x,y3=b.y,dx=x3-x0,dy=y3-y0;const p1=a.rh||[x0+dx/3,y0+dy/3],p2=b.lh||[x3-dx/3,y3-dy/3];
 const B=(s,q0,q1,q2,q3)=>{const m=1-s;return m*m*m*q0+3*m*m*s*q1+3*m*s*s*q2+s*s*s*q3};let lo=0,hi=1;for(let k=0;k<28;k++){const md=(lo+hi)/2;if(B(md,x0,p1[0],p2[0],x3)<x)lo=md;else hi=md}return B((lo+hi)/2,y0,p1[1],p2[1],y3)}
function curveAt(pts,x){if(!pts.length)return 0;if(x<=pts[0].x)return pts[0].y;const L=pts[pts.length-1];if(x>=L.x)return L.y;for(let k=0;k<pts.length-1;k++)if(x<=pts[k+1].x)return bezSeg(x,pts[k],pts[k+1]);return L.y}
// Значение параметра узла в момент u (0..1 по длине клипа)
function sxVal(P,u,frames){if(typeof P==='number')return P;if(!P)return 0;
 if(P.c){let y=curveAt(P.c.pts,u);if(P.c.invert)y=1-y;return y*P.c.scale+P.c.offset}
 if(P.k)return curveAt(P.k.pts,P.k.f0+u*frames);return 0}

// ===== Чтение пресета =====
const SX_AX=['x','y','z','tilt'];
function presetFromSetting(text,fileName){const root=parseFusion(text),T=root&&root.Tools;if(!T||typeof T!=='object')throw new Error('В файле нет узлов Fusion');
 const tools={};for(const k in T)if(T[k]&&typeof T[k]==='object')tools[k]=T[k];
 const isShake=t=>t&&typeof t.__type==='string'&&/S_Shake$/.test(t.__type);const names=Object.keys(tools).filter(k=>isShake(tools[k]));if(!names.length)throw new Error('В пресете нет узлов шейка');
 let frames=44,fps=60;for(const k in tools){const t=tools[k];if(t.__type==='MediaIn'&&t.CustomData&&t.CustomData.MediaProps){const mp=t.CustomData.MediaProps;if(+mp.MEDIA_NUM_FRAMES>0)frames=+mp.MEDIA_NUM_FRAMES;if(+mp.MEDIA_SRC_FRAME_RATE>0)fps=+mp.MEDIA_SRC_FRAME_RATE}}
 const srcOf=t=>{const s=t.Inputs&&t.Inputs.Source;return s&&s.SourceOp};
 // порядок цепочки: от узла, который берёт исходное видео, вверх по проводам
 const order=[];let cur=names.find(k=>!names.includes(srcOf(tools[k])));const seen=new Set();while(cur&&!seen.has(cur)){seen.add(cur);order.push(cur);cur=names.find(k=>srcOf(tools[k])===cur&&!seen.has(k))}for(const k of names)if(!seen.has(k))order.push(k);
 const pts=(spline)=>{const out=[];for(const key in spline){if(key==='__type')continue;const e=spline[key];if(!e||typeof e!=='object')continue;const p={x:+key,y:+e[0]||0,rh:null,lh:null};if(e.RH&&e.RH[0]!=null)p.rh=[+e.RH[0],+e.RH[1]];if(e.LH&&e.LH[0]!=null)p.lh=[+e.LH[0],+e.LH[1]];out.push(p)}return out.sort((a,b)=>a.x-b.x)};
 const warn=new Set();
 const param=(inp)=>{if(!inp)return 0;if(inp.Value!=null&&typeof inp.Value==='number')return inp.Value;const op=inp.SourceOp&&tools[inp.SourceOp];if(!op){if(inp.SourceOp)warn.add('связь '+inp.SourceOp);return 0}
  if(op.__type==='LUTLookup'){const I=op.Inputs||{},lk=I.Lookup&&tools[I.Lookup.SourceOp];const sp=lk&&lk.KeyColorSplines&&lk.KeyColorSplines[0];return{c:{pts:sp?pts(sp):[{x:0,y:0},{x:1,y:1}],scale:I.Scale&&I.Scale.Value!=null?+I.Scale.Value:1,offset:I.Offset&&I.Offset.Value!=null?+I.Offset.Value:0,invert:!!(I.Invert&&+I.Invert.Value)}}}
  if(op.__type==='BezierSpline'&&op.KeyFrames){const p=pts(op.KeyFrames);return{k:{pts:p,f0:p.length?p[0].x:0}}}
  warn.add(op.__type);return 0};
 const stages=order.map(k=>{const I=tools[k].Inputs||{},g=n=>param(I[n]);const st={name:k,amp:g('amplitude'),freq:g('frequency'),phase:g('phase'),seed:+((I.seed&&I.seed.Value)||0),mb:+((I.motion_blur&&I.motion_blur.Value)||0),mbl:+((I.mo_blur_length&&I.mo_blur_length.Value)||1),wrap:+((I.wrap_x&&I.wrap_x.Value)||0)};
  for(const a of SX_AX)st[a]={ra:g(a+'_rand_amp'),rf:g(a+'_rand_freq'),wa:g(a+'_wave_amp'),wf:g(a+'_wave_freq'),ph:g(a+'_phase')};
  // группы (вкл/выкл осей) — если группа выключена в интерфейсе, значения всё равно действуют, как в Sapphire
  return st});
 const name=String(fileName||'Пресет').replace(/\.setting$/i,'').replace(/[_-]+/g,' ').trim().slice(0,40)||'Пресет';
 return{name,frames,fps,dur:frames/fps,stages,warn:[...warn]}}

// Проверка пресета, пришедшего из файла проекта или из памяти браузера
function cleanChain(o){try{if(!o||!Array.isArray(o.stages)||!o.stages.length||o.stages.length>4)return null;const N=(v,d)=>isFinite(+v)?+v:d;
 const P=v=>{if(typeof v==='number'||typeof v==='string')return N(v,0);if(v&&v.c&&Array.isArray(v.c.pts))return{c:{pts:v.c.pts.slice(0,32).map(cp),scale:N(v.c.scale,1),offset:N(v.c.offset,0),invert:!!v.c.invert}};if(v&&v.k&&Array.isArray(v.k.pts))return{k:{pts:v.k.pts.slice(0,64).map(cp),f0:N(v.k.f0,0)}};return 0};
 const cp=p=>({x:N(p&&p.x,0),y:N(p&&p.y,0),rh:p&&Array.isArray(p.rh)?[N(p.rh[0],0),N(p.rh[1],0)]:null,lh:p&&Array.isArray(p.lh)?[N(p.lh[0],0),N(p.lh[1],0)]:null});
 const stages=o.stages.map(s=>{const r={name:String(s.name||'').slice(0,40),amp:P(s.amp),freq:P(s.freq),phase:P(s.phase),seed:N(s.seed,0),mb:N(s.mb,0),mbl:N(s.mbl,1),wrap:N(s.wrap,2)};for(const a of SX_AX){const x=s[a]||{};r[a]={ra:P(x.ra),rf:P(x.rf),wa:P(x.wa),wf:P(x.wf),ph:P(x.ph)}}return r});
 const frames=Math.max(1,Math.min(100000,N(o.frames,44))),fps=Math.max(1,Math.min(240,N(o.fps,60)));return{name:String(o.name||'Пресет').slice(0,40),frames,fps,dur:frames/fps,stages,warn:[]}}catch(e){return null}}

// ===== Математика S_Shake =====
// Смещение — доля высоты кадра, наклон — градусы; и то и другое умножается на Amplitude.
// Частота оси = Frequency × частота оси, фаза — в долях периода (Phase + фаза оси).
function sxStage(st,u,tau,frames,mul){const A=sxVal(st.amp,u,frames)*mul.amt,F=sxVal(st.freq,u,frames)*mul.spd,ph=sxVal(st.phase,u,frames);
 const ax=(a,i)=>{const o=st[a],wa=sxVal(o.wa,u,frames),ra=sxVal(o.ra,u,frames);let v=0;if(wa)v+=wa*Math.sin(2*Math.PI*(F*sxVal(o.wf,u,frames)*tau+ph+sxVal(o.ph,u,frames)));if(ra)v+=ra*nz(2*Math.PI*F*sxVal(o.rf,u,frames)*tau*.5,st.seed*13+i*5+1);return v};
 const x=A*ax('x',0),y=A*ax('y',1),z=A*ax('z',2),tl=A*ax('tilt',3)*mul.tilt;return[x,y,tl*Math.PI/180,Math.max(.05,1+z)]}

FX.sxs={n:'Пресет шейка',c:'my',e:'flat',d:44/60,p:[{k:'fit',l:'Длина эффекта',o:[['clip','Под клип'],['beat','От метки до метки'],['fixed','Как в пресете']],v:'clip'},P('amt','Сила, %',0,300,100),P('spd','Скорость колебаний, %',10,300,100),P('tiltm','Наклон, %',0,300,100),P('blur','Моушн-блюр (в пресете выкл.)',0,2,0,.05),P('ca','Цветная кайма',0,100,0)]};
RUN.sxs=function(s,d,t,k,p,sd,L){const ch=p.chain;if(!ch||!ch.stages){copy(s,d);return}const D=L&&L.dur?L.dur:ch.dur,u0=L&&L.dur?(t-L.start)/D:.5,stc=Math.min(4,ch.stages.length),mul={amt:(p.amt/100)*k,spd:p.spd/100,tilt:p.tiltm/100};
 const mbOn=p.blur>0||ch.stages.some(st=>st.mb>0),n=mbOn?8:1,sh=p.blur>0?p.blur/30:Math.max(...ch.stages.map(st=>st.mb>0?st.mbl/ch.fps:0)),S=[];
 for(let i=0;i<=n;i++){const tt=(n>1?i/n:0)*sh,u=Math.max(0,Math.min(1,u0-tt/D)),tau=u*D;for(let j=0;j<4;j++){if(j<stc){const q=sxStage(ch.stages[j],u,tau,ch.frames,mul);S.push(q[0],q[1],q[2],q[3])}else S.push(0,0,0,1)}}
 while(S.length<160)S.push(0,0,0,1);glFx(s,d,{mode:6,n,stc,S,jit:n>1?1:0,ca:p.ca/100*.03*k})};

// ===== Встроенный пресет rxwalq «S_Shake 2» (перенесён из присланного .setting) =====
const SX_BUILTIN=[{"name":"Удар-шейк","frames":44,"fps":60,"dur":0.7333333333333333,"stages":[{"name":"start","amp":{"c":{"pts":[{"x":0,"y":0,"rh":[0.119429590017825,0.377777777777778],"lh":null},{"x":1,"y":1,"rh":null,"lh":[0.559714795008913,0.859259259259259]}],"scale":0.095,"offset":0.01,"invert":true}},"freq":{"c":{"pts":[{"x":0,"y":0,"rh":[0.10873440285205,0.637037037037037],"lh":null},{"x":1,"y":1,"rh":null,"lh":[0.586452762923351,0.903703703703705]}],"scale":2,"offset":1.5,"invert":true}},"phase":0,"seed":0,"mb":0,"mbl":1,"wrap":2,"x":{"ra":0,"rf":2.992,"wa":0.614,"wf":2.906,"ph":0},"y":{"ra":0,"rf":1,"wa":1,"wf":2.064,"ph":0},"z":{"ra":0,"rf":1,"wa":0,"wf":2.244,"ph":0},"tilt":{"ra":0,"rf":1,"wa":0,"wf":0.079,"ph":0}},{"name":"startangle","amp":0.1,"freq":8,"phase":-0.12,"seed":0,"mb":0,"mbl":5,"wrap":2,"x":{"ra":0,"rf":1.89,"wa":0,"wf":0.516190476190476,"ph":0.01},"y":{"ra":0,"rf":5,"wa":0,"wf":0.5,"ph":0},"z":{"ra":0,"rf":1,"wa":0,"wf":2.244,"ph":0},"tilt":{"ra":0,"rf":1,"wa":{"c":{"pts":[{"x":0,"y":0,"rh":[0.194295900178253,0.688888888888889],"lh":null},{"x":1,"y":1,"rh":null,"lh":[0.532976827094474,0.918518518518519]}],"scale":25,"offset":0,"invert":true}},"wf":{"c":{"pts":[{"x":0,"y":0,"rh":[0.135472370766488,0.777777777777778],"lh":null},{"x":1,"y":1,"rh":null,"lh":[0.527629233511586,0.896296296296296]}],"scale":0.35,"offset":0.2,"invert":true}},"ph":-0.07}},{"name":"finish","amp":{"c":{"pts":[{"x":0,"y":0,"rh":[0.750445632798574,0.014814814814815],"lh":null},{"x":1,"y":1,"rh":null,"lh":[0.966131907308378,0.185185185185185]}],"scale":0.095,"offset":0,"invert":false}},"freq":{"c":{"pts":[{"x":0,"y":0,"rh":[0.648841354723708,0.0222222222222222],"lh":null},{"x":1,"y":1,"rh":null,"lh":[0.971479500891265,0.266666666666668]}],"scale":1.5,"offset":0,"invert":false}},"phase":0.03,"seed":0,"mb":0,"mbl":1,"wrap":2,"x":{"ra":0,"rf":2.992,"wa":0.614,"wf":2.906,"ph":0},"y":{"ra":0,"rf":1,"wa":1,"wf":2.064,"ph":0},"z":{"ra":0,"rf":1,"wa":0,"wf":2.244,"ph":0},"tilt":{"ra":0,"rf":1,"wa":0,"wf":0.079,"ph":0}}],"warn":[]}];

// ===== S_Shake (Sapphire) как обычный эффект — все ползунки узла S_Shake, считаются тем же движком, что и пресеты =====
{const AXN={x:'X',y:'Y',z:'Z (зум)',tilt:'Наклон'};
 const AXD={x:[0,2.992,1,2.906],y:[0,1,1,2.064],z:[0,1,0,2.244],tilt:[0,1,0,.079]};
 const ps=[P('amp','Сила',0,.5,.05,.005),P('freq','Частота',0,20,2,.05),P('phase','Фаза',-1,1,0,.01),P('seed','Seed',0,100,0,1)];
 for(const a of SX_AX){const d=AXD[a],n=AXN[a];ps.push(P(a+'_ra',n+': случайная сила',0,a==='tilt'?90:3,d[0],a==='tilt'?.5:.01),P(a+'_rf',n+': случайная частота',0,20,d[1],.01),P(a+'_wa',n+': сила волны',0,a==='tilt'?90:3,d[2],a==='tilt'?.5:.01),P(a+'_wf',n+': частота волны',0,20,d[3],.01))}
 ps.push(P('mb','Моушн-блюр',0,1,0,1),P('mbl','Длина блюра',0,4,1,.05),P('ca','Цветная кайма',0,100,0));
 FX.sshk={n:'Классический шейк',c:'mot',e:'flat',d:1,p:ps};FXI.push({n:FX.sshk.n,c:'mot',list:[['sshk']]});
 RUN.sshk=function(s,d,t,k,p,sd,L){const st={amp:p.amp,freq:p.freq,phase:p.phase,seed:Math.round(p.seed)+(sd||0)};for(const a of SX_AX)st[a]={ra:p[a+'_ra'],rf:p[a+'_rf'],wa:p[a+'_wa'],wf:p[a+'_wf'],ph:0};
  const t0=L?t-(L.full?0:L.start):t,mul={amt:k,spd:1,tilt:1},mbOn=p.mb>=.5&&p.mbl>0,n=mbOn?8:1,sh=p.mbl/30,S=[];
  for(let i=0;i<=n;i++){const tau=Math.max(0,t0-(n>1?i/n:0)*sh),q=sxStage(st,0,tau,1,mul);S.push(q[0],q[1],q[2],q[3],0,0,0,1,0,0,0,1,0,0,0,1)}
  while(S.length<160)S.push(0,0,0,1);glFx(s,d,{mode:6,n,stc:1,S,jit:n>1?1:0,ca:p.ca/100*.03*k})}}
