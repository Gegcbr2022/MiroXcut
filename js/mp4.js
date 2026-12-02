// MiroXcut — сборка MP4 без сторонних библиотек.
// Принимает уже сжатые кадры H.264 (VideoEncoder) и звук AAC или Opus (AudioEncoder)
// и пишет обычный MP4 с «быстрым стартом» (moov в начале файла), как делают Premiere и Resolve.
'use strict';
function muxMP4(o){
 // o = {video:{w,h,fps,avcC,chunks:[{data,key,ts}]}, audio:{codec:'aac'|'opus',sr,ch,cfg,chunks:[{data,ts,dur}]}|null}
 const enc=new TextEncoder();
 const u8=n=>new Uint8Array(n);
 const cat=parts=>{let L=0;for(const p of parts)L+=p.length;const r=u8(L);let o2=0;for(const p of parts){r.set(p,o2);o2+=p.length}return r};
 const be=(n,b)=>{const r=u8(b);for(let i=b-1;i>=0;i--){r[i]=n&255;n=Math.floor(n/256)}return r};
 const u16=n=>be(n,2),u32=n=>be(n>>>0,4),u64=n=>be(n,8);
 const box=(type,...parts)=>{const body=cat(parts.flat(Infinity));return cat([u32(body.length+8),enc.encode(type),body])};
 const full=(type,v,f,...parts)=>box(type,u8(1).fill(v),be(f,3),...parts);
 const mat=[0x10000,0,0,0,0x10000,0,0,0,0x40000000].map(u32);
 const V=o.video,A=o.audio&&o.audio.chunks.length?o.audio:null;

 // --- раскладка в mdat: видео и звук перемежаются по времени, ~0.5 с на кусок
 const vts=90000,vd=Math.round(vts/V.fps);
 const items=[];
 V.chunks.forEach((c,i)=>items.push({tr:0,i,t:i/V.fps,data:c.data}));
 if(A)A.chunks.forEach((c,i)=>items.push({tr:1,i,t:c.ts/1e6,data:c.data}));
 items.sort((a,b)=>a.t-b.t||a.tr-b.tr);
 const sizes=[V.chunks.map(c=>c.data.length),A?A.chunks.map(c=>c.data.length):[]];

 // --- описание дорожек (смещения считаются после того, как известен размер moov)
 const stts=runs=>full('stts',0,0,u32(runs.length),runs.map(([n,d])=>[u32(n),u32(d)]));
 const stsz=s=>full('stsz',0,0,u32(0),u32(s.length),s.map(u32));
 const stsc=()=>full('stsc',0,0,u32(1),u32(1),u32(1),u32(1));
 const co64=offs=>full('co64',0,0,u32(offs.length),offs.map(u64));
 const dinf=box('dinf',full('dref',0,0,u32(1),full('url ',0,1)));
 const tkhd=(id,dur,vid)=>full('tkhd',0,3,u32(0),u32(0),u32(id),u32(0),u32(dur),u32(0),u32(0),u16(0),u16(0),u16(vid?0:0x0100),u16(0),mat,u32(vid?V.w*65536:0),u32(vid?V.h*65536:0));
 const mdhd=(ts,dur)=>full('mdhd',0,0,u32(0),u32(0),u32(ts),u32(dur),u16(0x55c4),u16(0));
 const hdlr=(t,n)=>full('hdlr',0,0,u32(0),enc.encode(t),u32(0),u32(0),u32(0),enc.encode(n+'\0'));
 const movieDurV=Math.round(V.chunks.length/V.fps*1000);

 function vTrak(offs){
  const name=u8(32);const nm=enc.encode('MiroXcut H.264');name[0]=nm.length;name.set(nm,1);
  const avc1=box('avc1',u8(6),u16(1),u16(0),u16(0),u32(0),u32(0),u32(0),u16(V.w),u16(V.h),u32(0x480000),u32(0x480000),u32(0),u16(1),name,u16(0x18),u16(0xffff),box('avcC',V.avcC),box('pasp',u32(1),u32(1)));
  const keys=[];V.chunks.forEach((c,i)=>{if(c.key)keys.push(i+1)});
  const stbl=box('stbl',full('stsd',0,0,u32(1),avc1),stts([[V.chunks.length,vd]]),full('stss',0,0,u32(keys.length),keys.map(u32)),stsc(),stsz(sizes[0]),co64(offs));
  const mdur=V.chunks.length*vd;
  return box('trak',tkhd(1,movieDurV,true),box('mdia',mdhd(vts,mdur),hdlr('vide','VideoHandler'),box('minf',full('vmhd',0,1,u16(0),u16(0),u16(0),u16(0)),dinf,stbl)))}

 function esds(asc){
  const d=(tag,...p)=>{const b=cat(p.flat(Infinity));return cat([u8(1).fill(tag),u8(1).fill(b.length),b])};
  const dsi=d(5,asc),dcd=d(4,u8(1).fill(0x40),u8(1).fill(0x15),be(0,3),u32(A.br||256000),u32(A.br||256000),dsi),es=d(3,u16(0),u8(1),dcd,d(6,u8(1).fill(2)));
  return full('esds',0,0,es)}
 function aTrak(offs){
  let entry;
  if(A.codec==='opus'){
   let pre=312;const c=A.cfg;if(c&&c.length>=12&&String.fromCharCode(...c.slice(0,8))==='OpusHead')pre=c[10]|(c[11]<<8);
   const dOps=box('dOps',u8(1),u8(1).fill(A.ch),u16(pre),u32(A.sr),u16(0),u8(1));
   entry=box('Opus',u8(6),u16(1),u32(0),u32(0),u16(A.ch),u16(16),u16(0),u16(0),u32(A.sr*65536),dOps)}
  else{const asc=A.cfg&&A.cfg.length?A.cfg:new Uint8Array([0x11,0x90]);entry=box('mp4a',u8(6),u16(1),u32(0),u32(0),u16(A.ch),u16(16),u16(0),u16(0),u32(A.sr*65536),esds(asc))}
  const runs=[];for(const c of A.chunks){const d=Math.max(1,Math.round(c.dur*A.sr/1e6));if(runs.length&&runs[runs.length-1][1]===d)runs[runs.length-1][0]++;else runs.push([1,d])}
  const mdur=runs.reduce((s,[n,d])=>s+n*d,0);
  return box('trak',tkhd(2,Math.round(mdur/A.sr*1000),false),box('mdia',mdhd(A.sr,mdur),hdlr('soun','SoundHandler'),box('minf',full('smhd',0,0,u16(0),u16(0)),dinf,box('stbl',full('stsd',0,0,u32(1),entry),stts(runs),stsc(),stsz(sizes[1]),co64(offs)))))}

 function moov(base){
  const offs=[[],[]];let p=base;for(const it of items){offs[it.tr][it.i]=p;p+=it.data.length}
  const mvhd=full('mvhd',0,0,u32(0),u32(0),u32(1000),u32(movieDurV),u32(0x10000),u16(0x0100),u16(0),u32(0),u32(0),mat,u8(24),u32(A?3:2));
  return box('moov',mvhd,vTrak(offs[0]),A?aTrak(offs[1]):[])}

 const ftyp=box('ftyp',enc.encode('isom'),u32(512),enc.encode('isomiso2avc1mp41'));
 let mdatLen=0;for(const it of items)mdatLen+=it.data.length;
 const mdatHead=cat([u32(1),enc.encode('mdat'),u64(mdatLen+16)]);
 const m0=moov(0),base=ftyp.length+m0.length+mdatHead.length,m1=moov(base);
 return new Blob([ftyp,m1,mdatHead,...items.map(it=>it.data)],{type:'video/mp4'})}

// ===== MOV без потерь: кадры PNG (RGB, каждый пиксель как в превью) + звук PCM 16 бит =====
// Файл пишется кусками прямо на диск: сначала заголовок, затем данные, в конце — оглавление (moov).
const MOV={
 enc:new TextEncoder(),
 cat(parts){let L=0;for(const p of parts)L+=p.length;const r=new Uint8Array(L);let o=0;for(const p of parts){r.set(p,o);o+=p.length}return r},
 be(n,b){const r=new Uint8Array(b);for(let i=b-1;i>=0;i--){r[i]=n%256;n=Math.floor(n/256)}return r},
 box(type,...parts){const body=MOV.cat(parts.flat(Infinity));return MOV.cat([MOV.be(body.length+8,4),MOV.enc.encode(type),body])},
 full(type,v,f,...parts){return MOV.box(type,new Uint8Array([v]),MOV.be(f,3),...parts)},
 // ftyp + заголовок mdat с 64-битным размером (размер дописывается в конце)
 head(){const ftyp=MOV.box('ftyp',MOV.enc.encode('qt  '),MOV.be(0x20050300,4),MOV.enc.encode('qt  '));return{bytes:MOV.cat([ftyp,MOV.be(1,4),MOV.enc.encode('mdat'),MOV.be(0,8)]),sizeAt:ftyp.length+8,mdatAt:ftyp.length}},
 // o={w,h,fps,frames:[{off,size}],audio:{sr,ch,chunks:[{off,n}],total}|null}
 moov(o){const{be,box,full,enc}=MOV,u16=n=>be(n,2),u32=n=>be(n,4),u64=n=>be(n,8);
  const mat=[0x10000,0,0,0,0x10000,0,0,0,0x40000000].map(u32),vts=90000,vd=Math.round(vts/o.fps),nf=o.frames.length,dur=Math.round(nf/o.fps*1000);
  const dinf=box('dinf',full('dref',0,0,u32(1),full('alis',0,1)));
  const dh=full('hdlr',0,0,enc.encode('dhlr'),enc.encode('alis'),u32(0),u32(0),u32(0),new Uint8Array([4]),enc.encode('Data'));
  const hdlr=(t,n)=>full('hdlr',0,0,enc.encode('mhlr'),enc.encode(t),u32(0),u32(0),u32(0),new Uint8Array([n.length]),enc.encode(n));
  const tkhd=(id,d,vid)=>full('tkhd',0,15,u32(0),u32(0),u32(id),u32(0),u32(d),u32(0),u32(0),u16(0),u16(0),u16(vid?0:0x100),u16(0),mat,u32(vid?o.w*65536:0),u32(vid?o.h*65536:0));
  const mdhd=(ts,d)=>full('mdhd',0,0,u32(0),u32(0),u32(ts),u32(d),u16(0x7fff),u16(0));
  const name=new Uint8Array(32),nm=enc.encode('PNG');name[0]=nm.length;name.set(nm,1);
  const png=box('png ',new Uint8Array(6),u16(1),u16(0),u16(0),enc.encode('appl'),u32(0),u32(512),u16(o.w),u16(o.h),u32(0x480000),u32(0x480000),u32(0),u16(1),name,u16(24),u16(0xffff));
  const vstbl=box('stbl',full('stsd',0,0,u32(1),png),full('stts',0,0,u32(1),u32(nf),u32(vd)),full('stsc',0,0,u32(1),u32(1),u32(1),u32(1)),full('stsz',0,0,u32(0),u32(nf),o.frames.map(f=>u32(f.size))),full('co64',0,0,u32(nf),o.frames.map(f=>u64(f.off))));
  const vtrak=box('trak',tkhd(1,dur,true),box('mdia',mdhd(vts,nf*vd),hdlr('vide','Video'),box('minf',full('vmhd',0,1,u16(64),u16(32768),u16(32768),u16(32768)),dh,dinf,vstbl)));
  let traks=[vtrak];
  const A=o.audio;if(A&&A.chunks.length){const runs=[];for(let i=0;i<A.chunks.length;i++){const n=A.chunks[i].n;if(!runs.length||runs[runs.length-1][1]!==n)runs.push([i+1,n])}
   const sowt=box('sowt',new Uint8Array(6),u16(1),u16(0),u16(0),u32(0),u16(A.ch),u16(16),u16(0),u16(0),u32(A.sr*65536));
   const astbl=box('stbl',full('stsd',0,0,u32(1),sowt),full('stts',0,0,u32(1),u32(A.total),u32(1)),full('stsc',0,0,u32(runs.length),runs.map(([f,n])=>[u32(f),u32(n),u32(1)])),full('stsz',0,0,u32(A.ch*2),u32(A.total)),full('co64',0,0,u32(A.chunks.length),A.chunks.map(c=>u64(c.off))));
   traks.push(box('trak',tkhd(2,Math.round(A.total/A.sr*1000),false),box('mdia',mdhd(A.sr,A.total),hdlr('soun','Sound'),box('minf',full('smhd',0,0,u16(0),u16(0)),dh,dinf,astbl))))}
  const mvhd=full('mvhd',0,0,u32(0),u32(0),u32(1000),u32(dur),u32(0x10000),u16(0x100),new Uint8Array(10),mat,new Uint8Array(24),u32(traks.length+1));
  return box('moov',mvhd,traks)}};
