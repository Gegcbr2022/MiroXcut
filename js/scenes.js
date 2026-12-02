// MiroXcut — поиск смен кадров (склеек) в видео с точностью до кадра.
// Проход 1: видео проигрывается ускоренно, у каждого показанного кадра берутся «отпечатки»
//   (цвет по оттенку/насыщенности, яркость, грубая картинка 16×9) — ищутся места резких изменений.
// Проход 2: вокруг каждого места кадры разбираются по одному, и склейка подтверждается тремя проверками:
//   1) кадры ДО и ПОСЛЕ отличаются сильнее, чем кадры внутри каждого куска (тряска, смаз, эффекты так не проходят);
//   2) скачок на склейке намного больше обычного движения рядом;
//   3) картинка не возвращается к прежней в следующие ~0,75 с (вспышки, глитчи, удары-шейки на одном кадре отсекаются).
'use strict';
const SCN=(()=>{
const CW=64,CH=36,NPX=CW*CH;
const DETAIL_CACHE_FRAMES=256;
function mkFeat(){const c=document.createElement('canvas');c.width=CW;c.height=CH;const g=c.getContext('2d',{willReadFrequently:true});g.imageSmoothingEnabled=true;g.imageSmoothingQuality='high';
 return (v,detailed=false)=>{g.drawImage(v,0,0,CW,CH);const d=g.getImageData(0,0,CW,CH).data,hh=new Float32Array(12),vh=new Float32Array(8),gr=new Float32Array(144);
  const g2=detailed?new Float32Array(576):null;
  let lum=0;
  for(let i=0,y=0;y<CH;y++)for(let x=0;x<CW;x++,i+=4){const r=d[i],gg=d[i+1],b=d[i+2],mx=Math.max(r,gg,b),mn=Math.min(r,gg,b),df=mx-mn;let h=0;
   if(df>0){if(mx===r)h=60*((gg-b)/df);else if(mx===gg)h=60*((b-r)/df)+120;else h=60*((r-gg)/df)+240;if(h<0)h+=360}
   const s=mx?df/mx:0;hh[Math.min(11,Math.floor(h/30))]+=s+.05;vh[Math.min(7,mx>>5)]++;
   const q=Math.fround(.299*r+.587*gg+.114*b);
   gr[((y>>2)*16)+(x>>2)]+=q/16;
   if(g2){g2[((y>>1)*32)+(x>>1)]+=q/4;lum+=q}}
  let sh=0;for(let k=0;k<12;k++)sh+=hh[k];for(let k=0;k<12;k++)hh[k]/=sh||1;for(let k=0;k<8;k++)vh[k]/=NPX;
  let mu=0;for(let k=0;k<144;k++)mu+=gr[k];mu/=144;let sd=0;for(let k=0;k<144;k++){gr[k]-=mu;sd+=gr[k]*gr[k]}sd=Math.sqrt(sd/144)+3;for(let k=0;k<144;k++)gr[k]/=sd;
  return g2?{hh,vh,gr,g2,lum:lum/NPX}:{hh,vh,gr}}}
const bh=(p,q)=>{let s=0;for(let k=0;k<p.length;k++)s+=Math.sqrt(p[k]*q[k]);return Math.sqrt(Math.max(0,1-s))};
function dist(a,b){let cc=0;for(let k=0;k<144;k++)cc+=a.gr[k]*b.gr[k];cc/=144;return .25*bh(a.hh,b.hh)+.25*bh(a.vh,b.vh)+.5*Math.max(0,Math.min(1,(1-cc)/2))}
// то же, но картинка сравнивается с подбором сдвига (±4 клетки из 32×18): тряска и панорама не считаются склейкой
function adist(a,b){let best=-1;const A=a.g2,B=b.g2;
 for(let dy=-4;dy<=4;dy++)for(let dx=-4;dx<=4;dx++){const y0=Math.max(0,dy),y1=18+Math.min(0,dy),x0=Math.max(0,dx),x1=32+Math.min(0,dx);let n=0,sa=0,sb=0;
  for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++){sa+=A[y*32+x];sb+=B[(y-dy)*32+(x-dx)];n++}const ma=sa/n,mb=sb/n;let xy=0,xx=0,yy=0;
  for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++){const p=A[y*32+x]-ma,q=B[(y-dy)*32+(x-dx)]-mb;xy+=p*q;xx+=p*p;yy+=q*q}
  const c=xy/Math.sqrt(xx*yy+1e-6*n+9*n);if(c>best)best=c}
 return .25*bh(a.hh,b.hh)+.25*bh(a.vh,b.vh)+.5*Math.max(0,Math.min(1,(1-best)/2))}
const med=a=>{if(!a.length)return 0;const b=a.slice().sort((x,y)=>x-y);return b[b.length>>1]};
function waitMedia(v,event,delay,signal,trigger){
 return new Promise((resolve,reject)=>{
  signal?.throwIfAborted();
  const release=()=>{clearTimeout(timer);v.removeEventListener(event,ready);v.removeEventListener('error',failed);signal?.removeEventListener('abort',aborted)};
  const ready=()=>{release();resolve()};
  const failed=()=>{release();reject(new Error('видео не открылось'))};
  const aborted=()=>{release();reject(signal.reason)};
  const timer=setTimeout(ready,delay);
  v.addEventListener(event,ready);v.addEventListener('error',failed);signal?.addEventListener('abort',aborted,{once:true});
  try{trigger()}catch(error){release();reject(error)}
 });
}
const seek=(v,x,signal)=>waitMedia(v,'seeked',2000,signal,()=>{v.currentTime=x});
function playFrames(v,signal,rate,delay,onFrame){
 return new Promise((resolve,reject)=>{
  signal?.throwIfAborted();
  let frame;
  const release=()=>{clearTimeout(timer);if(frame!=null)v.cancelVideoFrameCallback(frame);v.removeEventListener('ended',finish);signal?.removeEventListener('abort',aborted);v.pause()};
  const finish=()=>{release();resolve()};
  const aborted=()=>{release();reject(signal.reason)};
  const cb=(now,meta)=>{frame=undefined;try{if(onFrame(meta))finish();else frame=v.requestVideoFrameCallback(cb)}catch(error){release();reject(error)}};
  const timer=setTimeout(finish,delay);
  v.addEventListener('ended',finish,{once:true});signal?.addEventListener('abort',aborted,{once:true});
  v.playbackRate=rate;frame=v.requestVideoFrameCallback(cb);v.play().catch(finish);
 });
}
// частота кадров: короткий отрезок на половинной скорости, когда показывается каждый кадр
async function probeFps(v,signal){if(!('requestVideoFrameCallback' in v))return 30;const ts=[];await playFrames(v,signal,.5,2500,meta=>ts.push(meta.mediaTime)>=14);
 const ds=[];for(let i=1;i<ts.length;i++){const d=ts[i]-ts[i-1];if(d>.004)ds.push(d)}if(ds.length<4)return 30;const d0=Math.min(...ds),c=[23.976,24,25,29.97,30,48,50,59.94,60,90,120];
 let best=30,be=1e9;for(const f of c){const e=Math.abs(1/f-d0);if(e<be){be=e;best=f}}return best}
async function detect(url,dur,sens,onp,dbg,options={}){const v=document.createElement('video');if(window.shaker?.runtime==='tauri')v.crossOrigin='anonymous';v.muted=true;v.playsInline=true;v.preload='auto';
 const {signal}=options;
 try{
 await waitMedia(v,'loadeddata',10000,signal,()=>{v.src=url});
 dur=Math.min(dur||v.duration||0,options.end??Infinity);
 const start=Math.max(0,Math.min(options.start??0,dur)),span=dur-start;
 if(span<=0)return [];
 if(start)await seek(v,start,signal);
 const feat=mkFeat(),fps=await probeFps(v,signal),fd=1/fps,NF=Math.max(1,Math.round(dur*fps)),firstFrame=Math.floor(start*fps);
 // ---- проход 1
 const S=[];
 if('requestVideoFrameCallback' in v){await seek(v,start,signal);S.push({t:start,f:feat(v)});await playFrames(v,signal,span>40?3:2,(span/1.5+20)*1000,meta=>{
   const tt=meta.mediaTime;if(tt>dur)return true;
   if(tt>S[S.length-1].t+1e-4)S.push({t:tt,f:feat(v)});
   if(onp)onp(Math.min(.6,(tt-start)/span*.6));return v.ended||tt>=dur-fd*1.5;})}
 if(S.length<Math.min(10,span*4)){S.length=0;for(let x=start+fd*.5;x<dur;x+=Math.max(fd,1/20)){await seek(v,x,signal);S.push({t:x,f:feat(v)});if(onp)onp((x-start)/span*.6)}}
// если при проигрывании браузер пропустил кадры (слабый компьютер) — дозаполняем дыры перемоткой, чтобы ничего не пропустить
 {const add=[];for(let i=1;i<S.length;i++){const a=S[i-1].t,b=S[i].t;if(b-a>3.5*fd)for(let x=a+2*fd;x<b-fd;x+=2*fd)add.push(x)}
  if(add.length){for(let j=0;j<add.length;j++){await seek(v,add[j],signal);S.push({t:add[j],f:feat(v)});if(onp&&j%10===0)onp(.6)}S.sort((p,q)=>p.t-q.t)}}
 const Ds=[0];for(let i=1;i<S.length;i++)Ds.push(dist(S[i-1].f,S[i].f));
 // кандидаты берём с запасом (лучше проверить лишнее, чем пропустить склейку): всё, что выше соседей и фона
 const cand=[];for(let i=1;i<S.length;i++){if(Ds[i]<.06||Ds[i]<Ds[i-1]||(i+1<S.length&&Ds[i]<Ds[i+1]))continue;
  const bg=med(Ds.slice(Math.max(1,i-7),i-1).concat(Ds.slice(i+2,i+9)));if(Ds[i]<1.25*Math.max(bg,.02))continue;cand.push(i)}
 // ---- проход 2: покадрово вокруг каждого места
 const thr=3.9-Math.max(0,Math.min(100,sens))/100*2,cache=new Map();
 const shown=()=>new Promise(r=>{if(!('requestVideoFrameCallback' in v)){r(null);return}let ok=false;const h=v.requestVideoFrameCallback((now,m)=>{if(!ok){ok=true;r(m.mediaTime)}});setTimeout(()=>{if(!ok){ok=true;try{v.cancelVideoFrameCallback(h)}catch(e){}r(null)}},120)});
 const frameF=async n=>{signal?.throwIfAborted();n=Math.max(firstFrame,Math.min(NF-1,n));if(cache.has(n))return cache.get(n);const w=shown();await seek(v,(n+.5)*fd,signal);const mt=await w;signal?.throwIfAborted();const f=feat(v,true);f.mt=mt!=null?mt:n*fd;cache.set(n,f);if(cache.size>DETAIL_CACHE_FRAMES)cache.delete(cache.keys().next().value);return f};
 const found=[];
 for(let ci=0;ci<cand.length;ci++){const i=cand[ci],a=S[i-1].t,b=S[i].t,na=Math.round(a*fps),nb=Math.round(b*fps);
  if(onp)onp(.6+.4*ci/cand.length);
  const n0=Math.max(firstFrame,na-9),n1=Math.min(NF-1,nb+9),F=[];for(let n=n0;n<=n1;n++)F.push(await frameF(n));
  const D=[0];for(let j=1;j<F.length;j++)D.push(dist(F[j-1],F[j]));
  let k=-1,bd=-1;for(let j=Math.max(1,na-n0);j<=Math.min(F.length-1,nb-n0);j++)if(D[j]>bd){bd=D[j];k=j}if(k<1)continue;
  const A=[];for(let j=Math.max(0,k-4);j<k;j++)A.push(F[j]);const B=[];for(let j=k+1;j<=Math.min(F.length-1,k+4);j++)B.push(F[j]);if(!B.length)B.push(F[k]);
  const pair=(X,Y)=>{const o=[];for(const x of X)for(const y of Y)o.push(adist(x,y));return med(o)},within=X=>{const o=[];for(let p=0;p<X.length;p++)for(let q=p+1;q<X.length;q++)o.push(adist(X[p],X[q]));return med(o)};
  const cross=pair(A,B),wa=A.length>1?within(A):0,wb=B.length>1?within(B):0,bg=med(D.slice(Math.max(1,k-8),k-1).concat(D.slice(k+2,k+9))),tk=(n0+k)*fd;
  const far=S.filter(s=>s.t>=tk+8*fd&&s.t<=tk+46*fd);let ret=1;for(const s of far){let m=0;for(const x of A)m+=dist(x,s.f);m/=A.length;if(m<ret)ret=m}
  const r1=cross/Math.max(wa,wb,.03),r2=D[k]/Math.max(bg,.025),r3=ret/Math.max(wa,bg,.03);let sc=A.length>1?Math.min(r1,r2,1.5*r3):Math.min(r2,1.5*r3);
  if(far.length<4)sc=Math.min(sc,(A.length>1?Math.min(r1,r2):r2)/1.25);   // у самого конца видео «возврат» не проверить — требуем больше
  {let la=0,lb=0;for(const x of A)la+=x.lum;la/=A.length;const BB=F.slice(k,k+3);for(const x of BB)lb+=x.lum;lb/=BB.length;if(lb<10&&la>25&&D[k]>.2)sc=Math.max(sc,thr+1)}   // резкий уход в чёрный — тоже склейка
  if(dbg)dbg.push({t:+F[k].mt.toFixed(3),sc:+sc.toFixed(2),r1:+r1.toFixed(2),r2:+r2.toFixed(2),r3:+r3.toFixed(2),far:far.length});
  if(sc<thr)continue;const fr=n0+k,tt=F[k].mt;const last=found[found.length-1];if(last&&fr-last.n<4){if(sc>last.s){last.n=fr;last.s=sc;last.t=tt}continue}found.push({n:fr,s:sc,t:tt})}
 return found.map(o=>Math.round(o.t*1000)/1000);
 }finally{v.pause();v.removeAttribute('src');v.load()}
}
return{detect}})();
