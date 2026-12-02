// MiroXcut — движок монтажа: медиатека, дорожки, клипы, воспроизведение, интерфейс.
// Файл разбит на разделы (ищи «=====»). Эффекты лежат в js/effects.js.
'use strict';
{
const $=s=>document.querySelector(s);
const cv=$('#cv'),ctx=cv.getContext('2d'),tlEl=$('#tl'),tlin=$('#tlin'),inspEl=$('#insp'),grid=$('#grid');
const HD=76;                                   // ширина заголовков дорожек
const IS_APP=!!(window.shaker&&window.shaker.isApp);
const IS_TAURI=window.shaker?.runtime==='tauri';
const STORE='shaker3';                        // старый формат (один проект) — переносится автоматически
const IKEY='shaker:index',PKEY='shaker:p:',LKEY='shaker:last';  // список проектов, данные проекта, последний открытый

// ===== Состояние =====
let menuMk=0,msel=new Set(),snapHit=null,clipBoard=null,magnet=true,sceneSens=55,sceneBusy=false,keyCap=null,menuAt=0;
let t=0,playing=false,clk0=0,tl0=0,dirty=true,exporting=false,rec=null,chunks=[],pps=60,res=720,fps=30,mbps=14,aspect='orig',bgMode='blur',snapOn=true,drag=null,dl=null,lastBlob=null,lastExt='mp4',lastPath='',pname='Проект 1',pfps=30;
let media=[],tracks=[],clips=[],layers=[],markers=[],hist=[],hi=-1,hovL=[],hovI=null,sens=55,tab='media',cat='all',cardTok=0,cardT=0,userMarked=false,demoJson='',sel=null,insTab='video',actx=null,master=null,xdest=null,saveT=0,inspT=0;
const els=new Map();
const mediaCache=new Map();                    // файлы, уже открытые в этом сеансе (для быстрого переключения проектов)
let projId='';                           // клип → его <video>/<audio>
const DEMO={id:'demo',name:'Демо-сцена',kind:'demo',dur:8,w:1280,h:720,thumbs:[],audio:false};

// ===== Помощники =====
const I={bolt:'<path d="M10 1.5 3.5 10H9l-1 6.5L14.5 8H9z"/>',pc:'<path d="M10 1.5 3.5 10H9l-1 6.5L14.5 8H9z"/>',ripple:'<circle cx="9" cy="9" r="2"/><circle cx="9" cy="9" r="5" stroke-opacity=".7"/><circle cx="9" cy="9" r="8" stroke-opacity=".4"/>',liquid:'<path d="M9 1.8c3 3.6 5 6.3 5 8.8a5 5 0 01-10 0c0-2.5 2-5.2 5-8.8z"/><path d="M6.6 11.2c.3 1.2 1.2 2 2.4 2.2" stroke-opacity=".6"/>',smear:'<path d="M1.5 5.5h9M4 9h12.5M1.5 12.5h9"/><path d="M14 6.5l2.5 2.5-2.5 2.5"/>',pre:'<path d="M4 2.5h10v13l-5-3.2-5 3.2z"/><path d="M7 6.5h4M7 9h4"/>',
 shake:'<rect x="4.5" y="4.5" width="9" height="9" rx="1.5"/><path d="M1.5 6v6M16.5 6v6M3 3.5l-1 1M15 14.5l1-1"/>',
 wave:'<path d="M1.5 6c2-2 3.5-2 5 0s3 2 5 0 3.5-2 5 0M1.5 12c2-2 3.5-2 5 0s3 2 5 0 3.5-2 5 0"/>',
 glitch:'<path d="M2 4h9M5 7h11M2 10h7M8 13h8M3 16h6"/>',
 flash:'<path d="M10 1.5L4 10h5l-1 6.5L14 8H9z"/>',
 lens:'<circle cx="9" cy="9" r="7"/><path d="M4.5 9c0-2.5 2-4.5 4.5-4.5M9 2v14M2 9h14" stroke-opacity=".45"/>',
 rays:'<circle cx="9" cy="9" r="2.6"/><path d="M9 1.5v3M9 13.5v3M1.5 9h3M13.5 9h3M3.7 3.7l2 2M12.3 12.3l2 2M3.7 14.3l2-2M12.3 5.7l2-2"/>',
 star:'<path d="M9 1.5v15M1.5 9h15M4 4l10 10M14 4L4 14" stroke-opacity=".9"/><circle cx="9" cy="9" r="1.6"/>',
 streak:'<path d="M1.5 9h15"/><circle cx="9" cy="9" r="2"/><path d="M4 7.5h3M11 10.5h3" stroke-opacity=".5"/>',
 sun:'<path d="M2 16a7 7 0 0114 0"/><path d="M9 2v4M3.5 4.5l2.3 2.8M14.5 4.5l-2.3 2.8M1.5 10h2.5M14 10h2.5"/>',
 rainbow:'<path d="M2 14a7 7 0 0114 0M4.5 14a4.5 4.5 0 019 0M7 14a2 2 0 014 0"/>',
 edge:'<path d="M3 15l4-11 4 7 4-4"/><path d="M3 15l-1.5 1.5M15 7l1.5-1.5" stroke-opacity=".5"/>',
 none:'<circle cx="9" cy="9" r="6.5"/><path d="M4.5 13.5l9-9"/>',
 fade:'<rect x="3" y="4" width="12" height="10" rx="1.5" stroke-dasharray="2 2"/><rect x="6" y="7" width="6" height="4" rx="1" fill="currentColor" fill-opacity=".35"/>',
 zoom:'<rect x="5.5" y="6" width="7" height="6" rx="1"/><path d="M2 2.5l3 3M16 2.5l-3 3M2 15.5l3-3M16 15.5l-3-3"/>',
 shrink:'<rect x="2" y="3" width="14" height="12" rx="1.5" stroke-opacity=".4"/><circle cx="9" cy="9" r="1.6" fill="currentColor"/>',
 slideL:'<rect x="7" y="4.5" width="9" height="9" rx="1.5"/><path d="M5 9H1.5M3.5 7L1.5 9l2 2"/>',
 slideR:'<rect x="2" y="4.5" width="9" height="9" rx="1.5"/><path d="M13 9h3.5M14.5 7l2 2-2 2"/>',
 slideU:'<rect x="4.5" y="7" width="9" height="9" rx="1.5"/><path d="M9 5V1.5M7 3.5l2-2 2 2"/>',
 slideD:'<rect x="4.5" y="2" width="9" height="9" rx="1.5"/><path d="M9 13v3.5M7 14.5l2 2 2-2"/>',
 spin:'<path d="M15 9a6 6 0 11-2-4.5"/><path d="M13.5 1.5v3h-3"/>',
 blur:'<circle cx="9" cy="9" r="6.5" stroke-dasharray="1.5 2"/><circle cx="9" cy="9" r="3.5" stroke-opacity=".5"/>',
 txt:'<path d="M3 4h12M9 4v11M6.5 15h5"/>',col:'<circle cx="6.5" cy="7" r="4"/><circle cx="11.5" cy="7" r="4"/><circle cx="9" cy="11.5" r="4"/>',scene:'<rect x="1.5" y="4" width="6.5" height="10" rx="1"/><rect x="10" y="4" width="6.5" height="10" rx="1"/><path d="M9 1.5v15" stroke-dasharray="2 2"/>',link:'<path d="M7.5 10.5l3-3"/><path d="M6 8.5l-2 2a2.5 2.5 0 003.5 3.5l2-2M12 9.5l2-2a2.5 2.5 0 00-3.5-3.5l-2 2"/>',kbd:'<rect x="1.5" y="4.5" width="15" height="9" rx="1.5"/><path d="M4.5 7.5h1M8.5 7.5h1M12.5 7.5h1M5 10.5h8"/>',lock:'<rect x="4" y="8" width="10" height="7" rx="1.2"/><path d="M6 8V6a3 3 0 016 0v2"/>',unlock:'<rect x="4" y="8" width="10" height="7" rx="1.2"/><path d="M6 8V6a3 3 0 015.6-1.5"/>',open:'<path d="M2 5h5l2 2h7v8H2z"/>',save:'<path d="M4 3h8l3 3v9H4z"/><path d="M6 3v4h5V3M6 15v-4h6v4"/>',proj:'<path d="M3 3h12v12H3z"/><path d="M3 7h12M7 7v8"/>',media:'<rect x="2" y="4" width="14" height="10" rx="1.5"/><path d="M7.5 7l3.5 2-3.5 2z"/>',fx:'<path d="M9 2l1.7 4.3L15 8l-4.3 1.7L9 14l-1.7-4.3L3 8l4.3-1.7z"/>',trans:'<rect x="2" y="4" width="6" height="10" rx="1"/><rect x="10" y="4" width="6" height="10" rx="1"/>',text:'<path d="M4 4h10M9 4v10"/>',filt:'<circle cx="7" cy="8" r="4.2"/><circle cx="11" cy="10.5" r="4.2"/>',split:'<path d="M9 2v14"/><path d="M5.5 6L3 9l2.5 3M12.5 6L15 9l-2.5 3"/>',del:'<path d="M3.5 5h11M7 5V3h4v2M5 5l1 10h6l1-10"/>',dup:'<rect x="6" y="6" width="9" height="9" rx="1"/><path d="M3 12V3h9"/>',freeze:'<rect x="3" y="3" width="12" height="12" rx="1.5"/><path d="M7 6.5v5M11 6.5v5"/>',detach:'<path d="M1.5 9h3l2-4 2.5 8 2-6 1.5 2h4"/>',undo:'<path d="M6 4L3 7l3 3"/><path d="M3 7h8a4 4 0 010 8H8"/>',redo:'<path d="M12 4l3 3-3 3"/><path d="M15 7H7a4 4 0 000 8h3"/>',mark:'<path d="M5 2v14"/><path d="M5 3h9l-2 3 2 3H5"/>',unmark:'<path d="M5 2v14"/><path d="M5 3h9l-2 3 2 3H5"/><path d="M2 16L16 2"/>',wand:'<path d="M3 15l9-9"/><path d="M13 2v3M11.5 3.5h3M15.5 7.5v2M14.5 8.5h2"/>',mag:'<path d="M5 3v6a4 4 0 008 0V3"/><path d="M5 6h3M10 6h3"/>',zin:'<circle cx="8" cy="8" r="5"/><path d="M6 8h4M8 6v4M12 12l4 4"/>',zout:'<circle cx="8" cy="8" r="5"/><path d="M6 8h4M12 12l4 4"/>',fit:'<path d="M3 7V3h4M15 7V3h-4M3 11v4h4M15 11v4h-4"/>',eye:'<path d="M1.5 9S4.5 4 9 4s7.5 5 7.5 5-3 5-7.5 5S1.5 9 1.5 9z"/><circle cx="9" cy="9" r="2"/>',eyeoff:'<path d="M2 2l14 14"/><path d="M1.5 9S4.5 4 9 4c1.4 0 2.6.4 3.7 1M16.5 9s-3 5-7.5 5c-1.4 0-2.6-.4-3.7-1"/>',snd:'<path d="M3 7h3l4-3v10l-4-3H3z"/><path d="M12.5 6.5a3.5 3.5 0 010 5"/>',sndoff:'<path d="M3 7h3l4-3v10l-4-3H3z"/><path d="M12 7l4 4M16 7l-4 4"/>',film:'<rect x="2" y="4" width="14" height="10" rx="1"/><path d="M5 4v10M13 4v10"/>',note:'<path d="M7 14V4l8-2v10"/><circle cx="5" cy="14" r="2"/><circle cx="13" cy="12" r="2"/>'};
const ic=(n,s)=>`<svg width="${s||18}" height="${s||18}" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${I[n]}</svg>`;
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid=()=>Math.random().toString(36).slice(2,9);
const p2=n=>String(n).padStart(2,'0');
const kadr=n=>n+' кадр'+(n%10===1&&n%100!==11?'':n%10>=2&&n%10<=4&&(n%100<12||n%100>14)?'а':'ов');
const fmtTC=s=>{s=Math.max(0,s||0);const F=pfps||30,f=Math.floor(s*F+1e-6),ff=f%F,ss=Math.floor(f/F);return p2(Math.floor(ss/60))+':'+p2(ss%60)+':'+p2(ff)};
const fmtS=s=>(Math.round(s*10)/10).toFixed(1)+' с';
const fmtN=v=>{v=+v;return Math.abs(v)<10&&v%1?v.toFixed(2):Math.round(v)};
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const toast=m=>{const e=$('#toast');e.textContent=m;e.classList.add('on');clearTimeout(toast.h);toast.h=setTimeout(()=>e.classList.remove('on'),3000)};
// Сборные клипы: содержимое (дорожки, клипы, эффекты) хранится в comps, а на таймлайне — один клип, который на него ссылается.
const comps=new Map();
const med=id=>id==='demo'?DEMO:comps.get(id)||media.find(m=>m.id===id);
function withScope(sc,tt,fn){const sv=[tracks,clips,layers,t];tracks=sc.tracks;clips=sc.clips;layers=sc.layers;t=tt;try{return fn()}finally{tracks=sv[0];clips=sv[1];layers=sv[2];t=sv[3]}}
const compAud=m=>!!m&&m.kind==='comp'&&m.comp.clips.some(c=>{const q=med(c.mid);return!c.mute&&(hasAud(q)||compAud(q))});
const trOf=id=>tracks.find(x=>x.id===id);
const mainTr=()=>tracks.find(x=>x.main);
const isVis=m=>!!m&&(m.kind==='video'||m.kind==='image'||m.kind==='demo'||m.kind==='comp');
const hasAud=m=>!!m&&(m.kind==='video'||m.kind==='audio')&&(!!m.audio||(IS_TAURI&&!m.missing&&m.audio!==false));
const isMainC=c=>{const tr=trOf(c.tr);return!!tr&&tr.main};
const onATr=c=>{const tr=trOf(c.tr);return!!tr&&tr.type==='audio'};
const clipById=id=>clips.find(c=>c.id===id);
const selClip=()=>sel&&sel.k==='c'?clipById(sel.id):null;
const selLayer=()=>sel&&sel.k==='l'?layers.find(l=>l.id===sel.id):null;
const clone=o=>JSON.parse(JSON.stringify(o));

// ===== Время клипа, скорость и кривые =====
// curve — точки [p, v]: p от 0 до 1 по длине клипа, v — множитель скорости
const CURVES=[['Своя',[[0,1],[.25,1],[.5,1],[.75,1],[1,1]]],['Монтаж',[[0,3],[.3,.5],[.5,.5],[.7,3],[1,3]]],['Герой',[[0,1],[.3,1],[.45,.2],[.6,.2],[.75,1],[1,1]]],['Пуля',[[0,2.5],[.4,2.5],[.5,.3],[.65,.3],[.75,2.5],[1,2.5]]],['Прыжок',[[0,1],[.4,1],[.5,5],[.6,1],[1,1]]],['Разгон',[[0,.3],[1,4]]],['Торможение',[[0,4],[1,.3]]]];
function cvAt(cu,p){if(p<=cu[0][0])return cu[0][1];for(let i=1;i<cu.length;i++)if(p<=cu[i][0]){const a=cu[i-1],b=cu[i];return a[1]+(b[1]-a[1])*(p-a[0])/((b[0]-a[0])||1)}return cu[cu.length-1][1]}
function cvInt(cu,x){let s=0;for(let i=1;i<cu.length;i++){const a=cu[i-1],b=cu[i];if(x<=a[0])break;const e=Math.min(x,b[0]),ve=a[1]+(b[1]-a[1])*(e-a[0])/((b[0]-a[0])||1);s+=(e-a[0])*(a[1]+ve)/2}return s}
const cvAvg=cu=>cvInt(cu,1)||1;
function cdur(c){const m=med(c.mid);if(c.freeze)return c.fd;if(m&&m.kind==='image')return c.out-c.in;return(c.out-c.in)/(c.speed*(c.curve?cvAvg(c.curve):1))}
const cend=c=>c.start+cdur(c);
function srcAt(c,u){const m=med(c.mid);if(c.freeze)return c.in;if(m&&m.kind==='image')return 0;if(!c.curve)return c.in+u*c.speed;const D=cdur(c);return c.in+c.speed*D*(window.miroTimeline.curveIntegral||cvInt)(c.curve,clamp(u/D,0,1))}
function rateAt(c,u){if(c.freeze)return 0;if(!c.curve)return c.speed;return c.speed*cvAt(c.curve,clamp(u/cdur(c),0,1))}
function tlOfSrc(c,s){let a=0,b=cdur(c);for(let i=0;i<32;i++){const m=(a+b)/2;if(srcAt(c,m)<s)a=m;else b=m}return c.start+(a+b)/2}

// ===== Ключевые кадры и анимации =====
const PROPS=[['x','Позиция X, %',-150,150,1],['y','Позиция Y, %',-150,150,1],['s','Масштаб, %',5,500,1],['r','Поворот, °',-180,180,1],['o','Непрозрачность, %',0,100,1]];
const KEPS=1/60;
// ===== Кривые ключей (интерполяция от ключа до следующего) =====
// У ключа k: k.e — тип кривой (по умолчанию 'smooth'), k.b — [x1,y1,x2,y2] для своей кривой Безье.
const bezEase=(b,q)=>{const[x1,y1,x2,y2]=b,B=(s,a,c)=>{const m=1-s;return 3*m*m*s*a+3*m*s*s*c+s*s*s};let lo=0,hi=1;for(let i=0;i<30;i++){const md=(lo+hi)/2;if(B(md,x1,x2)<q)lo=md;else hi=md}return B((lo+hi)/2,y1,y2)};
const bOut=q=>{const n=7.5625,d=2.75;if(q<1/d)return n*q*q;if(q<2/d){q-=1.5/d;return n*q*q+.75}if(q<2.5/d){q-=2.25/d;return n*q*q+.9375}q-=2.625/d;return n*q*q+.984375};
const EIN={sine:q=>1-Math.cos(q*Math.PI/2),quad:q=>q*q,cubic:q=>q*q*q,quart:q=>q*q*q*q,quint:q=>q*q*q*q*q,expo:q=>q<=0?0:Math.pow(2,10*q-10),circ:q=>1-Math.sqrt(Math.max(0,1-q*q)),
 back:q=>2.70158*q*q*q-1.70158*q*q,elastic:q=>q<=0?0:q>=1?1:-Math.pow(2,10*q-10)*Math.sin((q*10-10.75)*2*Math.PI/3),bounce:q=>1-bOut(1-q)};
const EFAM=[['sine','Sine'],['quad','Quad'],['cubic','Cubic'],['quart','Quart'],['quint','Quint'],['expo','Expo'],['circ','Circ'],['back','Back (с перелётом)'],['elastic','Elastic (пружина)'],['bounce','Bounce (отскок)']];
const EBZ={ae:[.33,0,.67,1],strong:[.8,0,.2,1],ramp:[.9,0,.1,1],rampin:[.85,0,1,1],rampout:[0,0,.15,1],css:[.25,.1,.25,1],snap:[.7,-.4,.3,1.4]};
// Пресеты кривых как в CapCut (окно «Пресеты кривых») — те же формы, в том же порядке.
const CCE=[['cc-none','Нет','lin'],['cc-lin','Прямая линия','lin'],['cc-smooth','Плавный','sine-in'],['cc-quadin','Квадратичный вход','quad-in'],['cc-cubin','Вход-куб','cubic-in'],
 ['cc-out','Наружу','sine-out'],['cc-quadout','Квадратичный вылет','quad-out'],['cc-cubout','Вылет-куб','cubic-out'],['cc-ease','Замедление','sine-io'],['cc-easequad','Замедление: квадрат','quad-io'],
 ['cc-easecub','Замедление: куб','cubic-io'],['cc-easecirc','Замедление: круг','circ-io'],['cc-backin','Обратный разгон','back-in'],['cc-popup','Всплытие','back-out']];
const CCM=Object.fromEntries(CCE.map(([id,,b])=>[id,b]));
const EASES=[['Популярные',CCE.map(([id,n])=>[id,n])],['Обычные',[['lin','Линейно'],['smooth','Плавно (по умолчанию)'],['in','Разгон'],['out','Торможение'],['inout','Разгон и торможение'],['hold','Стоп-кадр (ступенька)']]],
 ['Монтажные',[['ae','Easy Ease'],['strong','Сильно плавно'],['ramp','Спид-рамп'],['rampin','Спид-рамп: разгон'],['rampout','Спид-рамп: торможение'],['css','Мягкий старт'],['snap','Рывок с перелётом']]],
 ['Профессиональные',EFAM.flatMap(([f,n])=>[[f+'-in',n+' — In'],[f+'-out',n+' — Out'],[f+'-io',n+' — In-Out']])],
 ['Своя',[['bez','Своя кривая (тяни ручки на графике)']]]];
const EASEN=Object.fromEntries(EASES.flatMap(g=>g[1]));
function easeQ(k,q){const e=k.e||'smooth';if(CCM[e])return easeQ({e:CCM[e]},q);if(e==='smooth')return q*q*(3-2*q);if(e==='lin')return q;if(e==='hold')return 0;
 if(e==='in')return q*q*q;if(e==='out')return 1-Math.pow(1-q,3);if(e==='inout')return q<.5?4*q*q*q:1-Math.pow(-2*q+2,3)/2;
 if(e==='bez')return bezEase(Array.isArray(k.b)?k.b:EBZ.ae,q);if(EBZ[e])return bezEase(EBZ[e],q);
 const m=/^(\w+)-(in|out|io)$/.exec(e),f=m&&EIN[m[1]];if(!f)return q*q*(3-2*q);
 return m[2]==='in'?f(q):m[2]==='out'?1-f(1-q):q<.5?f(2*q)/2:1-f(2-2*q)/2}
function cleanEase(k,o){
 if(o&&typeof o.e==='string'&&EASEN[o.e]&&o.e!=='smooth')k.e=o.e;
 if(o&&Array.isArray(o.b)&&o.b.length===4&&o.b.every(x=>isFinite(+x)))k.b=o.b.map((x,i)=>i%2?clamp(+x,-2,3):clamp(+x,0,1));
 if(Array.isArray(o?.phase)&&o.phase.length===3&&o.phase.every(Number.isFinite)&&o.phase[0]>=0&&o.phase[0]<o.phase[1]&&o.phase[1]<=1)k.phase=o.phase.slice();
 // Values sampled from overshooting curves can fall outside the inspector's editable range.
 if(o?.sampled===true&&Number.isFinite(o.v)){k.sampled=true;k.v=o.v}
 return k
}
function keysAtT(o,tt){const r=[];for(const k in o.kf||{})for(const q of o.kf[k])if(Math.abs(q.t-tt)<KEPS)r.push(q);return r}
function keyTimes(o){const ts=[];for(const k in o.kf||{})for(const q of o.kf[k])if(!ts.some(x=>Math.abs(x-q.t)<KEPS))ts.push(q.t);return ts.sort((a,b)=>a-b)}
function ezTarget(o,u){const ts=keyTimes(o);if(ts.length<1)return null;const on=ts.find(x=>Math.abs(x-u)<KEPS);if(on!=null)return on;const pr=ts.filter(x=>x<u);return pr.length&&pr.length<ts.length?pr[pr.length-1]:null}
function setEase(o,tt,e,b){for(const q of keysAtT(o,tt)){delete q.phase;if(e==='smooth')delete q.e;else q.e=e;if(e==='bez')q.b=(b||q.b||EBZ.ae).slice();else delete q.b}}
function kCopy(q,t){
 const copy={...q,t};
 if(q.b)copy.b=q.b.slice();
 if(q.phase)copy.phase=q.phase.slice();
 return copy
}
const phaseEase=(k,u)=>u<=0?0:u>=1?1:easeQ(k,u);
function segmentValue(a,b,q){
 if(q<=0)return a.v;
 if(q>=1)return b.v;
 if(a.e==='hold')return a.v;
 if(!a.phase)return a.v+(b.v-a.v)*easeQ(a,q);
 // Keep the original easing over a cut segment, with its new keys as editable endpoints.
 const [from,to,strength]=a.phase,e0=phaseEase(a,from),e1=phaseEase(a,to);
 const curve=phaseEase(a,from+(to-from)*q)-(e0+(e1-e0)*q);
 return a.v+(b.v-a.v)*q+strength*curve
}
function kfAt(keys,u,fallback){
 if(!keys?.length)return fallback;
 if(u<=keys[0].t)return keys[0].v;
 const last=keys.at(-1);
 if(u>=last.t)return last.v;
 for(let i=1;i<keys.length;i++){
  const a=keys[i-1],b=keys[i];
  if(u<b.t)return segmentValue(a,b,(u-a.t)/(b.t-a.t))
 }
 return last.v
}
function kfSet(k,u,v){const i=k.findIndex(x=>Math.abs(x.t-u)<KEPS);if(i>=0){k[i].v=v;delete k[i].sampled}else{k.push({t:u,v});k.sort((a,b)=>a.t-b.t)}}
function splitKeyframes(keys,cut){
 if(!keys.length)return [[],[]];
 const index=keys.findIndex(key=>key.t>=cut);
 const left=keys.slice(0,index<0?keys.length:index).map(key=>kCopy(key,key.t));
 const right=index<0?[]:keys.slice(index).map(key=>kCopy(key,Math.max(0,key.t-cut)));
 if(index===0)return [[{t:cut,v:keys[0].v,sampled:true}],right];
 if(index<0)return [left,[{t:0,v:keys.at(-1).v,sampled:true}]];
 if(right[0].t===0){left.push(kCopy(right[0],cut));return [left,right]}
 const a=left.at(-1),b=keys[index],q=(cut-a.t)/(b.t-a.t);
 const boundary=segmentValue(a,b,q);
 const [from,to,strength]=a.phase||[0,1,b.v-a.v];
 const mid=from+(to-from)*q;
 const start=kCopy(a,0);
 start.v=boundary;
 start.sampled=true;
 start.phase=[mid,to,strength];
 a.phase=[from,mid,strength];
 left.push({t:cut,v:boundary,sampled:true});
 right.unshift(start);
 return [left,right]
}
// Ключи эффектов (ромбы): L.kf[параметр]=[{t,v}], t — от начала слоя. 'mix' — интенсивность.
const lU=L=>t-(L.full?0:L.start);
function lkv(L,k,u){const d=k==='mix'?L.mix:L.p[k];return L.kf&&L.kf[k]&&L.kf[k].length?(k==='mix'?clamp(kfAt(L.kf[k],u==null?lU(L):u,d),0,200):kfAt(L.kf[k],u==null?lU(L):u,d)):d}
function layP(L){if(!L.kf)return L.p;let o=null;const u=lU(L),fp=FX[L.type].p;for(const k in L.kf){if(k==='mix'||!L.kf[k].length)continue;if(!o)o=Object.assign({},L.p);const q=fp.find(x=>x.k===k);o[k]=kfAt(L.kf[k],u,L.p[k]);if(q&&q.min!=null)o[k]=clamp(o[k],q.min,q.max)}return o||L.p}
const kNum=q=>!q.t&&!q.o;
function valAt(c,p,u){const k=c.kf[p];if(!k||!k.length)return c.tf[p];const v=kfAt(k,u,c.tf[p]),P=PROPS.find(x=>x[0]===p);return P?clamp(v,P[2],P[3]):v}
const kfIdx=(c,p,u)=>c.kf[p].findIndex(k=>Math.abs(k.t-u)<KEPS);
function setProp(c,p,v,u){const k=c.kf[p];if(k.length){const i=kfIdx(c,p,u);if(i>=0)k[i].v=v;else{k.push({t:u,v});k.sort((a,b)=>a.t-b.t)}}else c.tf[p]=v}
const ANIMS=[['none','Нет'],['fade','Растворение'],['zoom','Наезд'],['shrink','Из точки'],['slideL','Сдвиг ←'],['slideR','Сдвиг →'],['slideU','Сдвиг ↑'],['slideD','Сдвиг ↓'],['spin','Вращение'],['shake','Тряска'],['blur','Размытие']];
function anim(T,type,k,u){switch(type){case'fade':T.o*=1-k;break;case'zoom':T.s*=1+k*.6;T.o*=1-k*.5;break;case'shrink':T.s*=Math.max(.01,1-k);break;case'slideL':T.x-=k*100;break;case'slideR':T.x+=k*100;break;case'slideU':T.y-=k*100;break;case'slideD':T.y+=k*100;break;case'spin':T.r+=k*180;T.s*=1-k*.6;break;case'shake':T.x+=nz(u*45,3)*k*10;T.y+=nz(u*45,7)*k*10;break;case'blur':T.f=`blur(${(k*30*sc()).toFixed(1)}px)`;T.o*=1-k*.4;break}}
function tfAt(c,u){const T={x:valAt(c,'x',u),y:valAt(c,'y',u),s:valAt(c,'s',u),r:valAt(c,'r',u),o:valAt(c,'o',u),f:''};const D=cdur(c),ei=x=>1-Math.pow(1-x,3);if(c.ain.t!=='none'&&u<c.ain.d)anim(T,c.ain.t,1-ei(u/c.ain.d),u);if(c.aout.t!=='none'&&u>D-c.aout.d)anim(T,c.aout.t,ei((u-(D-c.aout.d))/c.aout.d),u);return T}

// ===== Клипы и дорожки =====
function mkClip(m,tr,start,isMain){return{id:uid(),mid:m.id,tr,start,in:0,out:m.kind==='image'?3:m.dur,speed:1,curve:null,cvn:'',vol:100,fin:0,fout:0,mute:false,pitch:true,fit:isMain?'cover':'contain',blend:'source-over',tf:{x:0,y:0,s:isMain?100:55,r:0,o:100},kf:{x:[],y:[],s:[],r:[],o:[],vol:[]},ain:{t:'none',d:.5},aout:{t:'none',d:.5},freeze:false,fd:2}}
function newTrack(type){const tr={id:uid(),type,main:false,mute:false,hide:false};if(type==='video'){let i=-1;tracks.forEach((x,j)=>{if(x.type==='video')i=j});tracks.splice(i+1,0,tr)}else tracks.push(tr);return tr}
function cleanTracks(){tracks=tracks.filter(tr=>tr.main||clips.some(c=>c.tr===tr.id))}
function compact(){const tr=mainTr();if(!tr||!magnet)return;if(globalThis.miroEdit?.compact(clips,tr.id,cdur))return;const cs=clips.filter(c=>c.tr===tr.id).sort((a,b)=>a.start-b.start);let x=0;for(const c of cs){c.start=x;x+=cdur(c)}}
function projDur(){let d=0;for(const c of clips)d=Math.max(d,cend(c));for(const L of layers)if(!L.full)d=Math.max(d,L.start+L.dur);return Math.max(d,1)}
const overlaps=(trId,s,e,ex)=>clips.some(c=>c!==ex&&c.tr===trId&&c.start<e-1e-3&&cend(c)>s+1e-3);
function mainCuts(){const tr=mainTr();return clips.filter(c=>c.tr===tr.id).map(cend).sort((a,b)=>a-b).slice(0,-1)}
function placeMedia(m,tgt,at){if(!m||m.missing){toast('Файл не найден — импортируй его заново');return null}let c;
 if(isVis(m)){const main=mainTr();if((!tgt||tgt===main.id)&&!magnet){c=mkClip(m,main.id,Math.max(0,at),true);if(overlaps(main.id,c.start,cend(c))){let e2=0;for(const x of clips)if(x.tr===main.id)e2=Math.max(e2,cend(x));c.start=e2}clips.push(c)}
  else if(!tgt||tgt===main.id){c=mkClip(m,main.id,0,true);let pos=0;for(const x of clips.filter(x=>x.tr===main.id).sort((a,b)=>a.start-b.start))if(at>x.start+cdur(x)/2)pos=cend(x);c.start=pos-.0005;clips.push(c);compact()}
  else{let tr=tgt==='newv'?null:trOf(tgt);if(tr&&tr.type!=='video')tr=null;c=mkClip(m,'',Math.max(0,at),false);if(!tr||overlaps(tr.id,c.start,cend(c)))tr=newTrack('video');c.tr=tr.id;clips.push(c)}}
 else{let tr=tgt&&tgt!=='newa'?trOf(tgt):null;if(tr&&tr.type!=='audio')tr=null;c=mkClip(m,'',Math.max(0,at),false);c.tf.s=100;if(!tr)tr=tracks.find(x=>x.type==='audio'&&!overlaps(x.id,c.start,cend(c)));if(!tr||overlaps(tr.id,c.start,cend(c)))tr=newTrack('audio');c.tr=tr.id;clips.push(c)}
 return c}
function clipUnder(at){const cs=clips.filter(c=>at>=c.start&&at<cend(c));const s=selClip();if(s&&cs.includes(s))return s;const tr=mainTr();return cs.find(c=>c.tr===tr.id)||cs[0]||null}
function splitClip(c,at){
 const duration=cdur(c),m=med(c.mid),frame=1/pfps;
 const edit=globalThis.miroEdit?.split(c,at,m?.kind,duration,c.curve?cvAvg(c.curve):1,frame);
 if(edit===null){toast('Оставь хотя бы один кадр с каждой стороны разреза');return null}
 if(edit){
  const right={...clone(c),...edit.right,id:uid()};
  Object.assign(c,edit.left);
  clips.splice(clips.indexOf(c)+1,0,right);compact();
  if(edit.flattenedRamp)toast('Недопустимая кривая скорости заменена постоянной');
  return right;
 }
 const u=at-c.start,minimum=Math.min(.03,frame)-1e-9;if(u<minimum||u>duration-minimum){toast('Поставь плейхед внутрь клипа');return null}if(c.curve){c.speed*=cvAvg(c.curve);c.curve=null;c.cvn='';toast('Кривая скорости заменена обычной скоростью')}
 const s=srcAt(c,u),n=clone(c);n.id=uid();n.start=at;
 if(c.freeze){n.fd=c.fd-u;c.fd=u}else if(m?.kind==='image'){n.out=c.out-u;c.out=u}else{n.in=s;c.out=s}
 for(const p of Object.keys(c.kf)){[c.kf[p],n.kf[p]]=splitKeyframes(c.kf[p],u)}
 c.aout={t:'none',d:.5};n.ain={t:'none',d:.5};clips.splice(clips.indexOf(c)+1,0,n);compact();return n}

// ===== Медиатека: импорт, превью, анализ звука =====
function kindOf(f) {
  if (/^video\//.test(f.type) || /\.(mp4|mov|m4v|webm|mkv)$/i.test(f.name)) return 'video';
  if (/^image\//.test(f.type) || /\.(png|jpe?g|webp|gif|bmp|avif|ico)$/i.test(f.name)) return 'image';
  if (/^audio\//.test(f.type) || /\.(mp3|wav|m4a|aac|ogg|flac|opus)$/i.test(f.name)) return 'audio';
  return null;
}
function probe(m) {
  return new Promise(resolve => {
    const element = m.kind === 'image' ? new Image() : document.createElement(m.kind);
    const timeout = setTimeout(() => finish(false), 12000);
    function finish(ok) {
      clearTimeout(timeout);
      element.onload = element.onloadedmetadata = element.onerror = null;
      if (element !== m.img) {
        element.removeAttribute('src');
        if (element instanceof HTMLMediaElement) element.load();
      }
      resolve(ok);
    }
    element.onerror = () => finish(false);
    if (IS_TAURI) element.crossOrigin = 'anonymous';
    if (m.kind === 'image') {
      element.onload = () => {
        m.img = element;
        m.w = element.naturalWidth;
        m.h = element.naturalHeight;
        m.dur = 0;
        finish(true);
      };
    } else {
      element.preload = 'metadata';
      element.muted = true;
      element.onloadedmetadata = () => {
        m.dur = Number.isFinite(element.duration) ? element.duration : 0;
        if (m.kind === 'video') {
          m.w = element.videoWidth;
          m.h = element.videoHeight;
          if (!m.w) m.kind = 'audio';
        }
        finish(m.dur > 0);
      };
    }
    element.src = m.url;
  });
}

function importFiles(files, hint) {
  return importMedia(files.map(file => ({name: file.name, type: file.type, file})), hint);
}
function importMediaPaths(paths, hint) {
  return importMedia(paths.map(path => ({name: path.split(/[\\/]/).pop(), path})), hint);
}
function prepareMedia(m, file) {
  genThumbs(m).catch(() => {});
  if (m.kind === 'image') m.audio = false;
  // Video stays on disk until the user needs waveforms, beat detection or an export.
  else if (!IS_TAURI || m.kind === 'audio') analyze(m, file).catch(() => {});
}
let pendingImport = Promise.resolve();
function importMedia(items, hint) {
  ensureCtx();
  const project = projId;
  const job = pendingImport.then(() => {
    if (project === projId) return importIntoProject(items, hint, project);
  });
  pendingImport = job.catch(() => {});
  return job.catch(() => toast('Не получилось импортировать файлы'));
}
async function importIntoProject(items,hint,project){const added=[];let rel=0;
 for (const item of items) {
  const kind = kindOf(item);
  if (!kind) { toast('Не поддерживается: ' + item.name); continue; }
  const path = item.path || (IS_APP ? window.shaker.pathFor?.(item.file) || '' : '');
  const url = item.file ? URL.createObjectURL(item.file) : window.shaker.mediaUrl(path);
  const relinked = media.find(m => m.missing && m.name === item.name && (m.kind === kind || (m.kind === 'audio' && kind === 'video')));
  const m = {id: relinked?.id || uid(), name: item.name, kind, url, path, dur: 0, w: 0, h: 0, thumbs: [], audio: null, missing: false};
  const ok = await probe(m);
  if (!ok || projId !== project) {
    if (item.file) URL.revokeObjectURL(url);
    if (projId !== project) return;
    toast('Не удалось открыть «' + item.name + '»');
    continue;
  }
  if (relinked) {
    if (relinked.url.startsWith('blob:')) URL.revokeObjectURL(relinked.url);
    pendingAudio.delete(relinked);
    delete relinked.abuf;
    Object.assign(relinked, m);
    dropEls(relinked.id);
    prepareMedia(relinked, item.file);
    rel++;
  } else {
    media.push(m);
    added.push(m);
    prepareMedia(m, item.file);
  }
 }
 if(rel){save();toast('Файлы найдены: '+rel)}
 if(added.length){const onlyDemo=!clips.length||(clips.length===1&&clips[0].mid==='demo');
  if(onlyDemo&&!hint){clips=[];if(demoJson&&demoLayerState(layers)===demoJson)layers=[];demoJson='';if(!userMarked)markers=[];sel=null}
  if(onlyDemo||hint){let at=hint?hint.at:0;for(const m of added){const c=placeMedia(m,hint?hint.tgt:(isVis(m)?null:'newa'),isVis(m)&&!hint?projDur()+1:at);if(c&&hint)at=cend(c)}}
  else toast(added.length===1?'Добавлено в медиа — перетащи на таймлайн или нажми +':`Добавлено файлов: ${added.length} — перетащи их на таймлайн`)
  if(aspect==='orig')setSize();cleanTracks();push();if(onlyDemo)fitZoom();tl();insp()}
 renderGrid();dirty=true}
// ===== Извлечение звука из видео: WAV без потерь (16 бит, 48 кГц), сохраняется файлом и добавляется в медиа =====
function wavOf(ab){const ch=Math.min(2,ab.numberOfChannels),n=ab.length,sr=ab.sampleRate,buf=new ArrayBuffer(44+n*ch*2),v=new DataView(buf),w=(o,s)=>{for(let i=0;i<s.length;i++)v.setUint8(o+i,s.charCodeAt(i))};
 w(0,'RIFF');v.setUint32(4,36+n*ch*2,true);w(8,'WAVE');w(12,'fmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,ch,true);v.setUint32(24,sr,true);v.setUint32(28,sr*ch*2,true);v.setUint16(32,ch*2,true);v.setUint16(34,16,true);w(36,'data');v.setUint32(40,n*ch*2,true);
 const C=[];for(let c=0;c<ch;c++)C.push(ab.getChannelData(c));let o=44;for(let i=0;i<n;i++)for(let c=0;c<ch;c++){const x=Math.max(-1,Math.min(1,C[c][i]));v.setInt16(o,x<0?x*32768:x*32767,true);o+=2}return buf}
let xaBusy=false;
async function extractAudio(m){if(!m||m.missing){toast('Файл не найден');return}if(m.kind!=='video'){toast('Извлечь звук можно из видео');return}if(m.audio===false){toast('В этом видео нет звука');return}if(xaBusy){toast('Звук уже извлекается…');return}
 xaBusy=true;toast('Извлекаю звук…');try{const data=await(await fetch(m.url)).arrayBuffer();const Ctx=window.OfflineAudioContext||window.webkitOfflineAudioContext;let ab;try{ab=await new Ctx(2,1,48000).decodeAudioData(data)}catch(e){toast('В этом видео нет звука');return}
  const wav=wavOf(ab),name=(m.name.replace(/\.[^.]+$/,'')||'видео')+' (звук).wav';
  if(IS_APP){const r=await window.shaker.saveFile(name,'wav',wav);if(!r||!r.ok){toast('Отменено');return}
   const fileName=r.path.split(/[\\/]/).pop();
   if(IS_TAURI)await importMediaPaths([r.path]);else{const f=new File([wav],fileName,{type:'audio/wav'});await importFiles([f]);const nm=media.filter(x=>x.name===f.name).pop();if(nm){nm.path=r.path;save()}}
   toast('Звук сохранён и добавлен в медиа: '+fileName)}
  else{const url=URL.createObjectURL(new Blob([wav],{type:'audio/wav'})),a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();await importFiles([new File([wav],name,{type:'audio/wav'})]);toast('Звук скачан и добавлен в медиа')}}
 catch(e){toast('Не удалось извлечь звук: '+(e&&e.message||e))}finally{xaBusy=false}}
async function genThumbs(m){const tok=m._tok=(m._tok||0)+1,th=60,ar=m.w&&m.h?m.w/m.h:16/9,tw=Math.max(16,Math.round(th*ar)),out=[];const mk=()=>{const c=document.createElement('canvas');c.width=tw;c.height=th;return c};
 if(m.kind==='demo'){const tmp=document.createElement('canvas');tmp.width=W;tmp.height=H;const g=tmp.getContext('2d');for(let i=0;i<8;i++){reset(g);demo(g,i+.5);const c=mk();fitDraw(c.getContext('2d'),tmp,W,H,tw,th);out.push({t:i+.5,c})}}
 else if(m.kind==='image'&&m.img){const c=mk();fitDraw(c.getContext('2d'),m.img,m.w,m.h,tw,th);out.push({t:0,c})}
 else if(m.kind==='video'){const v=document.createElement('video');if(IS_TAURI)v.crossOrigin='anonymous';v.muted=true;v.preload='auto';v.src=m.url;await new Promise(r=>{v.onloadeddata=r;v.onerror=r;setTimeout(r,6000)});const n=clamp(Math.ceil(m.dur),4,60);
  for(let i=0;i<n;i++){if(tok!==m._tok)return;const tt=Math.min(m.dur-.05,(i+.5)/n*m.dur);await new Promise(r=>{const f=()=>{v.removeEventListener('seeked',f);r()};v.addEventListener('seeked',f);v.currentTime=tt;setTimeout(f,1500)});const c=mk();if(v.videoWidth)fitDraw(c.getContext('2d'),v,v.videoWidth,v.videoHeight,tw,th);out.push({t:tt,c});if(i%8===7){m.thumbs=out.slice();tl()}}v.removeAttribute('src');v.load()}
 if(tok!==m._tok)return;m.thumbs=out;tl();if(tab==='media')drawMediaThumbs()}
const pendingAudio=new WeakMap();
let audioQueue=Promise.resolve();
function analyze(m, file) {
  const pending = pendingAudio.get(m);
  if (pending && pending.url === m.url && pending.path === m.path) return pending.result;
  if (m.audio !== null) return Promise.resolve(m.audio);
  const request = {url: m.url, path: m.path};
  const isCurrent = () => pendingAudio.get(m) === request && !m.missing && m.url === request.url && m.path === request.path;
  request.result = audioQueue.then(async () => {
    if (!isCurrent()) return null;
    const audio = await readAudio(request, file, isCurrent);
    if (!isCurrent()) return null;
    m.audio = audio;
    if (media.includes(m)) {
      tl();
      if (!sel || selClip()?.mid === m.id) insp();
      if (tab === 'media') renderGrid();
    }
    return audio;
  }).finally(() => {
    if (pendingAudio.get(m) === request) pendingAudio.delete(m);
  });
  pendingAudio.set(m, request);
  audioQueue = request.result.catch(() => {});
  return request.result;
}
async function readAudio({url, path}, file, isCurrent) {
  if (IS_TAURI && path && window.shaker.analyzeAudio) {
    try { return await window.shaker.analyzeAudio(path); } catch { /* The WebView can decode other codecs. */ }
  }
  return isCurrent() ? decodeBrowserAudio(url, file) : null;
}
async function decodeBrowserAudio(url, file) {
  try {
    const bytes = file ? await file.arrayBuffer() : await (await fetch(url)).arrayBuffer();
    const Context = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    const audio = await new Context(1, 1, 44100).decodeAudioData(bytes);
    const sr = audio.sampleRate;
    const hop = Math.round(sr / 100);
    const n = Math.floor(audio.length / hop);
    const left = audio.getChannelData(0);
    const right = audio.numberOfChannels > 1 ? audio.getChannelData(1) : null;
    const peaks = new Float32Array(n);
    const bass = new Float32Array(n);
    const full = new Float32Array(n);
    const fl = new Float32Array(n);
    const alpha = 1 - Math.exp(-2 * Math.PI * 160 / sr);
    let low = 0;
    let mx = 0;
    for (let i = 0; i < n; i++) {
      let peak = 0;
      let bassEnergy = 0;
      let fullEnergy = 0;
      for (let j = i * hop, end = j + hop; j < end; j++) {
        const sample = right ? (left[j] + right[j]) * 0.5 : left[j];
        peak = Math.max(peak, Math.abs(sample));
        low += alpha * (sample - low);
        bassEnergy += low * low;
        fullEnergy += sample * sample;
      }
      peaks[i] = peak;
      if (peaks[i] > mx) mx = peaks[i];
      bass[i] = Math.sqrt(bassEnergy / hop);
      full[i] = Math.sqrt(fullEnergy / hop);
      if (i >= 2) {
        fl[i] = Math.max(0, bass[i] - Math.max(bass[i - 1], bass[i - 2]))
          + 0.4 * Math.max(0, full[i] - Math.max(full[i - 1], full[i - 2]));
      }
    }
    return mx > 0.001 ? {peaks, fl, n, mx} : false;
  } catch {
    return false;
  }
}
function pickBeats(au){const{fl,n}=au,Wn=50,mult=2.6-sens/100*1.6,gap=18+Math.round((100-sens)/100*16),ps=new Float64Array(n+1);let mxf=0;for(let i=0;i<n;i++){ps[i+1]=ps[i]+fl[i];if(fl[i]>mxf)mxf=fl[i]}const floor=mxf*(.12-sens/100*.09),out=[];let last=-1e9;
 for(let i=4;i<n-4;i++){const v=fl[i];if(v<floor)continue;const lo=Math.max(0,i-Wn),h2=Math.min(n,i+Wn);if(v<(ps[h2]-ps[lo])/(h2-lo)*mult)continue;let ok=true;for(let j=i-4;j<=i+4;j++)if(fl[j]>v){ok=false;break}if(!ok||i-last<gap)continue;out.push(i/100);last=i}return out}
function beatClips(){const r=clips.filter(c=>!c.freeze&&hasAud(med(c.mid)));return r.sort((a,b)=>(trOf(b.tr).type==='audio')-(trOf(a.tr).type==='audio')||a.start-b.start)}
function beatsFrom(c){const m=med(c.mid);if(!m||!m.audio)return[];return pickBeats(m.audio).filter(s=>s>=c.in&&s<=c.out).map(s=>Math.round(tlOfSrc(c,s)*100)/100).filter(x=>x>=0)}

// ===== Звук и элементы воспроизведения =====
function ensureCtx(){if(actx){if(actx.state==='suspended')actx.resume();return}try{actx=new AudioContext();master=actx.createGain();master.connect(actx.destination);xdest=actx.createMediaStreamDestination();master.connect(xdest);for(const e of els.values())connectEl(e)}catch(e){actx=null}}
function connectEl(e){if(e.g||!actx)return;try{const s=actx.createMediaElementSource(e.el);e.g=actx.createGain();s.connect(e.g);e.g.connect(master)}catch(err){}}
function elFor(c){const m=med(c.mid);if(!m||m.missing||!m.url||(m.kind!=='video'&&m.kind!=='audio'))return null;let e=els.get(c.id);if(e&&e.url===m.url)return e;if(e)dropEl(c.id);
 const el=document.createElement(m.kind==='audio'?'audio':'video');el.preload='auto';el.playsInline=true;el.crossOrigin='anonymous';
 for(const event of ['loadedmetadata','loadeddata','seeked'])el.addEventListener(event,()=>{dirty=true});
 el.src=m.url;e={el,url:m.url,g:null,mid:m.id};els.set(c.id,e);connectEl(e);return e}
function dropEl(id){const e=els.get(id);if(!e)return;try{e.el.pause();e.el.removeAttribute('src');e.el.load()}catch(err){}els.delete(id)}
function dropEls(mid){for(const[id,e]of[...els])if(e.mid===mid)dropEl(id)}
function gainOf(c,u){const tr=trOf(c.tr);if(c.mute||c.freeze||(tr&&tr.mute))return 0;const D=cdur(c);let g=(c.kf&&c.kf.vol&&c.kf.vol.length?kfAt(c.kf.vol,u,c.vol):c.vol)/100;if(c.fin>0&&u<c.fin)g*=u/c.fin;if(c.fout>0&&u>D-c.fout)g*=Math.max(0,(D-u)/c.fout);return g}
function sync(){const live=new Set();syncIn(t,1,live,false);
 for(const[id,e]of els){if(live.has(id))continue;if(!anyClip(id)){dropEl(id);continue}if(!e.el.paused)e.el.pause()}}
function anyClip(id){const f=cs=>cs.some(c=>c.id===id||(med(c.mid)&&med(c.mid).kind==='comp'&&f(med(c.mid).comp.clips)));return f(clips)}
function syncIn(tt,gm,live,pre){
 for(const c of window.miroTimeline.sync(tracks,clips,tt,cdur)){const m=med(c.mid);
  if(m&&m.kind==='comp'){const p2=pre||tt<c.start,u=Math.max(0,tt-c.start),lt=srcAt(c,u),g=p2?0:gainOf(c,u);withScope(m.comp,lt,()=>syncIn(lt,gm*g,live,p2));continue}
  const e=elFor(c);if(!e)continue;live.add(c.id);const el=e.el;
  if(tt<c.start||pre){if(!el.paused)el.pause();const s0=srcAt(c,Math.max(0,tt-c.start));if(!el.seeking&&Math.abs(el.currentTime-s0)>.05)el.currentTime=s0;if(e.g)e.g.gain.value=0;continue}
  const u=tt-c.start,ramp=c.curve&&!c.freeze?window.miroTimeline.ramp?.(c.curve,c.in,c.speed,cdur(c),u):null;
  const src=ramp?ramp[0]:srcAt(c,u),rate=ramp?ramp[1]:rateAt(c,u),g=gainOf(c,u)*gm;
  if(e.g)e.g.gain.value=g;else el.volume=clamp(g,0,1);
  if(playing&&rate>=.0625){const r=clamp(rate,.0625,16);if(Math.abs(el.playbackRate-r)>.01)el.playbackRate=r;el.preservesPitch=c.pitch!==false;if(el.paused){el.currentTime=src;el.play().catch(()=>{})}else if(!el.seeking&&Math.abs(el.currentTime-src)>.45&&performance.now()-(e.sk||0)>1500){e.sk=performance.now();el.currentTime=src}}
  else{if(!el.paused)el.pause();if(!el.seeking&&Math.abs(el.currentTime-src-.001)>(playing?.06:.012))el.currentTime=src+.001}}}

// ===== Кадр: сборка дорожек и эффектов =====
const sc2=()=>Math.min(W,H)/720;
// Кадр источника клипа. Пока видео подгружает новую точку (перемотка), показываем последний готовый кадр
// этого клипа, а если его ещё нет — ближайшее превью из медиатеки. Так плеер никогда не мигает чёрным.
function cacheFrame(e,el){const vw=el.videoWidth,vh=el.videoHeight;if(!vw)return;const z=Math.min(1,Math.max(W,H)/Math.max(vw,vh)),cw=Math.max(2,Math.round(vw*z)),ch=Math.max(2,Math.round(vh*z));if(!e.cv){e.cv=document.createElement('canvas')}if(e.cv.width!==cw||e.cv.height!==ch){e.cv.width=cw;e.cv.height=ch}e.cv.getContext('2d').drawImage(el,0,0,cw,ch);e.cvT=el.currentTime}
function thumbAt(m,s0){if(!m.thumbs||!m.thumbs.length)return null;let b=m.thumbs[0];for(const o of m.thumbs)if(Math.abs(o.t-s0)<Math.abs(b.t-s0))b=o;return[b.c,b.c.width,b.c.height]}
function compBufs(m){if(!m.bf||m.bf.a.c.width!==W||m.bf.a.c.height!==H)m.bf={a:mkb(),b:mkb(),out:null};return m.bf}
function renderComp(m,lt){const R=compBufs(m);withScope(m.comp,lt,()=>{composite(R.a,true);R.out=renderEffects(R.a,R.b,m.dur,false)});return R.out}
function srcOf(c,u){const m=med(c.mid);if(!m||m.missing)return null;if(m.kind==='comp'){const o=renderComp(m,srcAt(c,u));return[o.c,W,H]}if(m.kind==='demo'){reset(Dm.x);demo(Dm.x,srcAt(c,u));return[Dm.c,W,H]}if(m.kind==='image')return m.img?[m.img,m.w,m.h]:null;if(m.kind!=='video')return null;
 const e=elFor(c);if(!e)return thumbAt(m,srcAt(c,u));const el=e.el,want=srcAt(c,u),ok=el.readyState>=2&&el.videoWidth&&!el.seeking;
 if(ok&&(playing||Math.abs(el.currentTime-want)<(exporting?.08:.5/pfps+.003))){if(e.cvT!==el.currentTime&&((!playing&&!offx?.native)||!e.cv||Math.abs(el.currentTime-e.cvT)>.3))cacheFrame(e,el);return[el,el.videoWidth,el.videoHeight]}
 if(e.cv&&e.cv.width>2)return[e.cv,e.cv.width,e.cv.height];if(ok){cacheFrame(e,el);return[el,el.videoWidth,el.videoHeight]}return thumbAt(m,want)}
function drawClip(g,c,u,isMain){const S=srcOf(c,u);if(!S)return;const[src,sw,sh]=S,T=tfAt(c,u);
 if(isMain&&c.fit==='contain'&&bgMode==='blur'){const z=Math.max(W/sw,H/sh)*1.08;g.filter=`blur(${(28*sc2()).toFixed(1)}px) brightness(.62)`;g.setTransform(z,0,0,z,W/2-sw*z/2,H/2-sh*z/2);g.drawImage(src,0,0);reset(g)}
 const fit=c.fit==='contain'?Math.min(W/sw,H/sh):Math.max(W/sw,H/sh);g.globalAlpha=clamp(T.o/100,0,1);g.globalCompositeOperation=c.blend||'source-over';g.setTransform(1,0,0,1,W/2+T.x*W/100,H/2+T.y*H/100);if(T.r)g.rotate(T.r*Math.PI/180);const z=fit*T.s/100;g.scale(z,z);if(T.f)g.filter=T.f;g.drawImage(src,-sw/2,-sh/2);reset(g)}
function composite(d,clear){
 const g=d.x;reset(g);
 if(clear)g.clearRect(0,0,W,H);else{g.fillStyle='#000';g.fillRect(0,0,W,H)}
 for(const [clip,track] of window.miroTimeline.plan(tracks,clips,t,cdur))drawClip(g,clip,t-clip.start,track.main);
}
function envL(L,PD){
 const normalized=L.full?t/PD:(t-L.start)/L.dur;
 return (window.miroTimeline.envelope||envRaw)(L.e,normalized);
}
function renderEffects(source,output,duration,opaque){
 let s=source,d=output;
 const active=window.miroTimeline.effects?.(layers,t,duration)??lord();
 const all=opaque&&hovL.length&&!playing&&!exporting?active.concat(hovL):active;
 const maxPasses=opaque?(window.miroGpu?.batchLimit()??0):0;
 const shaders=[],deferred=[];
 const swap=()=>{const previous=s;s=d;d=previous};
 const draw=(effect,strength,params)=>{
  if(!window.miroRaster?.apply(effect.type,s,d,t,strength,params,effect.seed,effect))RUN[effect.type](s,d,t,strength,params,effect.seed,effect);
  swap();
 };
 const flush=()=>{
  if(!shaders.length)return;
  if(window.miroGpu.draw(s,d,shaders))swap();
  else for(const [effect,strength,params] of deferred)draw(effect,strength,params);
  shaders.length=deferred.length=0;
 };
 for(const effect of all){
  if(!effect.on)continue;
  const strength=effect.pv?1:envL(effect,duration)*lkv(effect,'mix')/100;
  if(strength<=0)continue;
  const params=layP(effect);
  if(maxPasses&&batchableEffects.has(effect.type)){
   const pass=captureEffectShaders(()=>RUN[effect.type](s,d,t,strength,params,effect.seed,effect));
   if(pass.length){
    if(shaders.length+pass.length>maxPasses)flush();
    shaders.push(...pass);
    deferred.push([effect,strength,params]);
   }
  }else{flush();draw(effect,strength,params)}
 }
 flush();
 return s;
}
function render(off){composite(A);const s=renderEffects(A,B,projDur(),true);if(off)return s.c;reset(ctx);ctx.drawImage(s.c,0,0);if(!exporting){drawSel();if(!clips.length){ctx.fillStyle='rgba(255,255,255,.55)';ctx.font=`500 ${Math.round(22*sc2())}px Inter,sans-serif`;ctx.textAlign='center';ctx.fillText('Новый проект — нажми «Импорт» или перетащи видео в окно',W/2,H/2);ctx.textAlign='start'}}}
function clipBox(c){const u=t-c.start,S=srcOf(c,u);if(!S)return null;const[,sw,sh]=S,T=tfAt(c,u),fit=c.fit==='contain'?Math.min(W/sw,H/sh):Math.max(W/sw,H/sh),z=fit*T.s/100,a=T.r*Math.PI/180,cx=W/2+T.x*W/100,cy=H/2+T.y*H/100;return[[-1,-1],[1,-1],[1,1],[-1,1]].map(([i,j])=>{const x=i*sw*z/2,y=j*sh*z/2;return[cx+x*Math.cos(a)-y*Math.sin(a),cy+x*Math.sin(a)+y*Math.cos(a)]})}
function drawSel(){const c=selClip();if(!c||onATr(c)||!isVis(med(c.mid))||t<c.start||t>=cend(c)||playing)return;const P=clipBox(c);if(!P)return;ctx.strokeStyle='#22d3e6';ctx.lineWidth=2*sc2();ctx.setLineDash([8*sc2(),5*sc2()]);ctx.beginPath();P.forEach((p,i)=>i?ctx.lineTo(...p):ctx.moveTo(...p));ctx.closePath();ctx.stroke();ctx.setLineDash([])}
// Качество превью: картинка в плеере считается в меньшем размере (эффекты легче в 2–4 раза). Экспорт всегда в полном.
let pq=(()=>{try{return localStorage.getItem('shaker:pq')||'auto'}catch(e){return'auto'}})(),pvS=1,pvLock=false,rEma=0,rGood=0,rCool=0;
let pqForce=0;
const pqWant=()=>pqForce||(pvLock?1:pq==='auto'?(playing?pvS:1):(+pq||100)/100);
function aspA(){let a=16/9;if(aspect==='orig'){const c=clips.filter(x=>isMainC(x)).sort((x,y)=>x.start-y.start).map(x=>med(x.mid)).find(m=>m&&m.w&&m.h&&m.kind!=='demo');if(c)a=c.w/c.h}else{const[x,y]=aspect.split(':').map(Number);a=x/y}return a}
function dimsFor(q,resolution=res){const a=aspA(),r2=Math.max(180,Math.round(resolution*q/2)*2);return a>=1?[Math.round(r2*a/2)*2,r2]:[r2,Math.round(r2/a/2)*2]}
function setSize(light){
 const[nW,nH]=dimsFor(pqWant());if(nW===W&&nH===H&&A)return;W=nW;H=nH;cv.width=W;cv.height=H;A=mkb();B=mkb();C=mkb();T1=mkb();T2=mkb();Dm=mkb();dirty=true;if(!light){genThumbs(DEMO);scheduleCards()}}

// ===== Слои эффектов =====
function mkL(type,start,over,d,e){const f=FX[type],PD=projDur();d=Math.min(d||f.d||1,Math.max(PD,.1));const L={id:uid(),type,start:f.all?0:Math.max(0,start),dur:f.all?PD:d,e:e||f.e,mix:100,on:true,full:!!f.all,seed:Math.round(Math.random()*1000)/10,p:Object.assign(Object.fromEntries(f.p.map(q=>[q.k,q.v])),over||{})};return L}
function addItem(it,at,noPush,centered){if(it.fxp!=null&&fxPresets[it.fxp]){applyFxPreset(fxPresets[it.fxp],at);return}let last=null;for(const[ty,o,d,e,off]of it.list){const f=FX[ty],ex=f.all&&layers.find(l=>l.type===ty&&l.full);if(ex){Object.assign(ex.p,Object.fromEntries(f.p.map(q=>[q.k,q.v])),o||{});ex.on=true;last=ex;continue}const L=mkL(ty,at,o,d,e);if(ty==='sxs')fitSx(L,at);else if(!L.full){if(off!=null)L.start=Math.max(0,at+off);else if(centered)L.start=Math.max(0,at-L.dur/2)}layers.push(L);last=L}
 if(noPush)return;if(last)sel={k:'l',id:last.id};push();tl();insp();dirty=true}
function fitSx(L,at){const ch=L.p.chain,fit=L.p.fit;if(fit==='clip'){const c=clipUnder(at);if(c&&!onATr(c)){L.start=c.start;L.dur=cdur(c);return}}if(fit==='beat'){const nm=markers.find(m=>m>at+.05);if(nm!=null){L.start=at;L.dur=nm-at;return}}L.start=Math.max(0,at);L.dur=ch?ch.dur:44/60}
function demoLayers(){return[mkL('tglitch',1),mkL('sxs',2,{chain:SX_BUILTIN[0],name:SX_BUILTIN[0].name}),mkL('cwavy',3),mkL('cripple',4),mkL('tglitch',5),mkL('twavy',6)]}
function demoLayerState(list, ignoreSeed = false) {
  return JSON.stringify(list.map(({id, seed, row, ...layer}) => ({ ...layer, row: row ?? 0, seed: ignoreSeed ? undefined : seed })));
}

// ===== История и сохранение =====
const snap0=()=>JSON.stringify({clips,tracks,layers,markers,userMarked,aspect,pfps,magnet});
let editRevision=0;
const revisionToken=()=>`${projId}:${editRevision}`;
function projData(){return{app:'shaker',v:3,name:pname,aspect,res,fps:pfps,bg:bgMode,userMarked,magnet,demoEffects:!!demoJson&&demoLayerState(layers)===demoJson,media:media.map(m=>({id:m.id,name:m.name,kind:m.kind,path:m.path||'',dur:m.dur,w:m.w,h:m.h})),comps:[...comps.values()].map(m=>({id:m.id,name:m.name,dur:m.dur,comp:m.comp})),tracks,clips,layers,markers}}
function readIdx(){try{const a=JSON.parse(localStorage.getItem(IKEY)||'[]');return Array.isArray(a)?a.filter(x=>x&&typeof x.id==='string'):[]}catch(e){return[]}}
function writeIdx(a){try{localStorage.setItem(IKEY,JSON.stringify(a))}catch(e){}}
function thumbData(){try{const c=document.createElement('canvas');c.width=192;c.height=108;const g=c.getContext('2d');g.fillStyle='#000';g.fillRect(0,0,192,108);const z=Math.min(192/W,108/H);g.drawImage(cv,(192-W*z)/2,(108-H*z)/2,W*z,H*z);return c.toDataURL('image/jpeg',.7)}catch(e){return''}}
function saveNow(){clearTimeout(saveT);if(!projId)return;try{localStorage.setItem(PKEY+projId,JSON.stringify(projData()));const idx=readIdx();let e=idx.find(x=>x.id===projId);if(!e){e={id:projId};idx.unshift(e)}e.name=pname;e.updated=Date.now();e.dur=projDur();e.thumb=thumbData();writeIdx(idx);localStorage.setItem(LKEY,projId);$('#saved').textContent='Сохранено '+new Date().toTimeString().slice(0,5)}catch(e){$('#saved').textContent='Не сохранено: мало места'}}
function save(){clearTimeout(saveT);saveT=setTimeout(saveNow,400)}
function push(){
 const plan=window.miroEdit?.history(hi,hist.length,'push',120);
 const snapshot=snap0();
 if(plan){hist=hist.slice(plan.skip,plan.keep);hist.push(snapshot);hi=plan.index}
 else{hist=hist.slice(0,hi+1);hist.push(snapshot);if(hist.length>120)hist.shift();hi=hist.length-1}
 editRevision++;save();updTools();
}
function restoreSnap(j){
 const o=JSON.parse(j);const oldAspect=aspect;
 ({clips,tracks,layers,markers,userMarked,aspect,pfps,magnet}=o);
 if(sel&&!(sel.k==='c'?clipById(sel.id):layers.find(l=>l.id===sel.id)))sel=null;
 if(oldAspect!==aspect){$('#asp').value=aspect;setSize(true)}
 t=clamp(t,0,projDur());editRevision++;dirty=true;tl();insp();save();updTools();
}
function stepHistory(direction){
 const plan=window.miroEdit?.history(hi,hist.length,direction,120);
 const next=plan?.index??(direction==='undo'?Math.max(0,hi-1):Math.min(hist.length-1,hi+1));
 if(next!==hi&&hist[next]){hi=next;restoreSnap(hist[hi])}
}
const undo=()=>stepHistory('undo'),redo=()=>stepHistory('redo');
function loadMediaMeta(list) {
  for (const item of list || []) {
    if (!item || item.id === 'demo') continue;
    const id = String(item.id);
    const kind = item.kind;
    if (media.some(m => m.id === id) || !['video', 'image', 'audio'].includes(kind)) continue;
    const path = typeof item.path === 'string' ? item.path : '';
    const cached = mediaCache.get(id);
    if (cached && !cached.missing && cached.path === path && cached.kind === kind) {
      media.push(cached);
      continue;
    }
    const m = {id, name: String(item.name || 'файл').slice(0, 200), kind, path,
      dur: +item.dur || 0, w: +item.w || 0, h: +item.h || 0, thumbs: [], audio: null, missing: true, url: ''};
    media.push(m);
    if (!IS_APP || !path) continue;
    m.url = window.shaker.mediaUrl(path);
    // Probe a copy so an old source cannot change the metadata of a file relinked while probing.
    const candidate = {...m};
    probe(candidate).then(ok => {
      if (!media.includes(m) || !m.missing || m.url !== candidate.url || m.path !== path) return;
      if (ok) {
        Object.assign(m, candidate, {missing: false});
        prepareMedia(m);
      }
      tl();
      renderGrid();
      if (aspect === 'orig') setSize();
      dirty = true;
    });
  }
}
function applyProject(o){pname=typeof o.name==='string'?o.name.slice(0,60):pname;$('#pname').value=pname;if(ASP.some(x=>x[0]===o.aspect))aspect=o.aspect;res=o.res===1080?1080:720;pfps=PFPS.includes(+o.fps)?+o.fps:30;bgMode=o.bg==='black'?'black':'blur';userMarked=!!o.userMarked;magnet=o.magnet!==false;loadMediaMeta(o.media);
 comps.clear();for(const q of Array.isArray(o.comps)?o.comps:[]){if(!q||!q.comp||typeof q.id!=='string')continue;const T2=parseTracks(q.comp.tracks,false),sc={tracks:T2,clips:[],layers:[]};withScope(sc,0,()=>{sc.clips=parseClips(q.comp.clips);sc.layers=parseLayers(q.comp.layers)});
  comps.set(q.id,{id:q.id,kind:'comp',name:String(q.name||'Сборный клип').slice(0,60),dur:Math.max(.05,+q.dur||1),comp:{tracks:T2,clips:sc.clips,layers:sc.layers},thumbs:[]})}
 tracks=parseTracks(o.tracks,true);clips=parseClips(o.clips);layers=parseLayers(o.layers);
 const starterClip=clips.length===1&&clips[0].mid==='demo';
 const starterEffects=o.demoEffects===true||(o.demoEffects==null&&starterClip&&demoLayerState(layers,true)===demoLayerState(parseLayers(demoLayers()),true));
 demoJson=starterClip&&starterEffects?demoLayerState(layers):'';
 markers=(Array.isArray(o.markers)?o.markers:[]).map(Number).filter(x=>isFinite(x)&&x>=0).sort((a,b)=>a-b);compact()}
const num=(v,d)=>isFinite(+v)?+v:d;
function parseTracks(a,top){const T=(Array.isArray(a)?a:[]).filter(x=>x&&(x.type==='video'||x.type==='audio')).map(x=>({id:String(x.id),type:x.type,main:!!x.main,mute:!!x.mute,hide:!!x.hide,lock:!!x.lock}));if(top&&!T.some(x=>x.main))T.unshift({id:'main',type:'video',main:true,mute:false,hide:false});return T}
function parseClips(a){return(Array.isArray(a)?a:[]).filter(c=>c&&med(c.mid)&&trOf(c.tr)).map(c=>{const m=med(c.mid),n=mkClip(m,String(c.tr),num(c.start,0),false);n.id=String(c.id||uid());n.in=Math.max(0,num(c.in,0));const end=num(c.out,n.out);n.out=end>n.in?end:n.in+.05;n.speed=clamp(num(c.speed,1),.1,10);n.curve=Array.isArray(c.curve)&&c.curve.length>=2?c.curve.map(p=>[clamp(num(p[0],0),0,1),clamp(num(p[1],1),.1,10)]):null;n.cvn=String(c.cvn||'').slice(0,20);n.vol=clamp(num(c.vol,100),0,200);n.fin=clamp(num(c.fin,0),0,10);n.fout=clamp(num(c.fout,0),0,10);n.mute=!!c.mute;n.pitch=c.pitch!==false;n.fit=c.fit==='contain'?'contain':'cover';n.blend=BLENDS.some(b=>b[0]===c.blend)?c.blend:'source-over';for(const[p,,mn,mx]of PROPS){n.tf[p]=clamp(num(c.tf&&c.tf[p],n.tf[p]),mn,mx);n.kf[p]=(c.kf&&Array.isArray(c.kf[p])?c.kf[p]:[]).map(k=>cleanEase({t:Math.max(0,num(k.t,0)),v:clamp(num(k.v,0),mn,mx)},k)).sort((a,b)=>a.t-b.t)}n.kf.vol=(c.kf&&Array.isArray(c.kf.vol)?c.kf.vol:[]).map(k=>cleanEase({t:Math.max(0,num(k.t,0)),v:clamp(num(k.v,100),0,200)},k)).sort((a,b)=>a.t-b.t);const an=a=>({t:ANIMS.some(x=>x[0]===(a&&a.t))?a.t:'none',d:clamp(num(a&&a.d,.5),.1,5)});n.ain=an(c.ain);n.aout=an(c.aout);n.freeze=!!c.freeze;const freezeDuration=num(c.fd,2);n.fd=freezeDuration>0?Math.min(freezeDuration,60):.1;return n})}
function parseLayers(a){return(Array.isArray(a)?a:[]).filter(L=>L&&FX[L.type]).map(L=>{const fx=FX[L.type],n=mkL(L.type,0);if(L.type==='sxs'){const ch=cleanChain(L.p&&L.p.chain);if(!ch)return null;n.p.chain=ch;n.p.name=String((L.p&&L.p.name)||ch.name).slice(0,40)}n.id=String(L.id||uid());n.start=Math.max(0,num(L.start,0));n.dur=Math.max(.04,num(L.dur,n.dur));n.full=!!L.full;n.e=ENV.some(x=>x[0]===L.e)?L.e:fx.e;n.mix=clamp(num(L.mix,100),0,200);n.on=L.on!==false;n.seed=num(L.seed,n.seed);if(Number.isFinite(L.row))n.row=L.row;for(const q of fx.p){const v=L.p&&L.p[q.k];if(v==null)continue;if(q.t==='text')n.p[q.k]=String(v).slice(0,60);else if(q.t==='color')n.p[q.k]=/^#[0-9a-f]{6}$/i.test(v)?v:q.v;else if(q.o)n.p[q.k]=q.o.some(x=>x[0]===v)?v:q.v;else n.p[q.k]=clamp(num(v,q.v),q.min,q.max)}if(L.kf&&typeof L.kf==='object'){n.kf={};for(const q of fx.p.filter(kNum).concat([{k:'mix',min:0,max:200}])){const a=L.kf[q.k];if(Array.isArray(a)&&a.length)n.kf[q.k]=a.map(k=>cleanEase({t:Math.max(0,num(k.t,0)),v:clamp(num(k.v,q.v||0),q.min,q.max)},k)).sort((a,b)=>a.t-b.t)}}return n}).filter(Boolean)}
function demoProject(){tracks=[{id:'main',type:'video',main:true,mute:false,hide:false}];clips=[mkClip(DEMO,'main',0,true)];markers=[1,2,3,4,5,6,7];userMarked=false;layers=demoLayers();demoJson=demoLayerState(layers)}

// ===== Воспроизведение =====
function updBtn(){$('#play').innerHTML=playing?'<svg width="16" height="16" viewBox="0 0 16 16"><path d="M3 2h3.5v12H3zM9.5 2H13v12H9.5z" fill="currentColor"/></svg>':'<svg width="16" height="16" viewBox="0 0 16 16"><path d="M4 2l10 6-10 6z" fill="currentColor"/></svg>';$('#play').setAttribute('aria-label',playing?'Пауза':'Играть')}
function play(){if(playing)return;pcStop();ensureCtx();hovL=[];$('#pvh').textContent='';if(t>=projDur()-.02)t=0;playing=true;previewFrame=-1;rEma=0;rGood=0;if(pcHas(Math.floor(t*pfps+1e-6)))pvS=1;if(pq==='auto')setSize(true);clk0=performance.now();tl0=t;updBtn()}
function pause(){if(!playing)return;playing=false;for(const e of els.values())if(!e.el.paused)e.el.pause();if(pq==='auto')setSize(true);updBtn();dirty=true;scheduleCards();inspSoon()}
function seek(x){pcStop();t=clamp(x,0,projDur());if(playing){clk0=performance.now();tl0=t}dirty=true;scheduleCards();inspSoon()}
function inspSoon(){if(!(selClip()||selLayer())||playing)return;clearTimeout(inspT);inspT=setTimeout(()=>{if(!drag||drag.k==='seek')insp()},60)}
function updPH(){const p=$('#ph');if(p){p.style.left=(HD+t*pps)+'px';const l=p.querySelector('.phl');if(l)l.textContent=fmtTC(t)+' · кадр '+(Math.round(t*pfps)+1)}$('#tc').innerHTML=`<b>${fmtTC(t)}</b> / ${fmtTC(projDur())}`;if(playing){const x=t*pps;if(x>tlEl.scrollLeft+tlEl.clientWidth-HD-40||x<tlEl.scrollLeft)tlEl.scrollLeft=x-40}if(exporting){const b=$('#pb');if(b)b.style.width=(t/projDur()*100)+'%'}}
function renderPreview(){
 const playhead=t;
 if(!playing&&!exporting){
  const duration=projDur();
  // The end of the timeline is exclusive. Keep the final frame visible there.
  if(duration>0&&t>=duration)t=window.miroTimeline.lastFrame?.(duration,pfps)??Math.max(0,Math.ceil(duration*pfps-1e-6)-1)/pfps;
 }
 try{
  if(!playing)sync();
  if(!pcShow()){
   const started=performance.now();
   render();
   if(playing&&!exporting)pvAdapt(performance.now()-started);
  }
 }finally{t=playhead}
 updPH();
}
let previewFrame=-1;
function loop(){
 if(!offx){
  if(playing){
   t=tl0+(performance.now()-clk0)/1000;
   const duration=projDur();
   if(t>=duration){
    t=duration;
    if(exporting){
     playing=false;
     for(const e of els.values())e.el.pause();
     updBtn();
     endExport();
    }else pause();
   }
   const frame=window.miroTimeline.frame?.(t,pfps)??Math.floor(t*pfps+1e-6);
   if(exporting||frame!==previewFrame||!playing)dirty=true;
   previewFrame=playing?frame:-1;
   if(playing)sync();
  }
  if(dirty){dirty=false;renderPreview()}
  else if(!playing)pcIdle();
 }
 requestAnimationFrame(loop);
}
// Авто-качество: если кадр считается дольше ~28 мс (меньше 30 к/с), превью на время проигрывания уменьшается; на паузе — полное.
function pvAdapt(ms){rEma=rEma?rEma*.8+ms*.2:ms;const now=performance.now();if(pq!=='auto'||now<rCool)return;
 if(rEma>28&&pvS>.5){pvS=pvS>.8?.75:.5;rCool=now+900;rEma=0;rGood=0;setSize(true)}
 else if(rEma<11&&pvS<1){if(!rGood)rGood=now;else if(now-rGood>2500){pvS=pvS<.6?.75:1;rCool=now+900;rEma=0;rGood=0;setSize(true)}}else rGood=0}

// ===== Предобработка (5.6.2) =====
// Кадры с эффектами заранее считаются и хранятся сжатыми (JPEG). При просмотре они просто показываются — без лагов.
// Таймлайн поделён на куски по 1 секунде; у каждого куска «подпись» из того, что в нём лежит (клипы, эффекты, настройки).
// Поменял что-то — подпись меняется только у задетых кусков, и пересчитываются только они. Отмена (Ctrl+Z) возвращает старые кадры.
const PC=(()=>{let o={};try{o=JSON.parse(localStorage.getItem('shaker:pc')||'{}')||{}}catch(e){}return{on:o.on!==false,auto:o.auto!==false,q:o.q==='eco'?'eco':'full',fr:new Map(),bytes:0,live:new Set(),dec:0,memo:new Map(),memoT:0,job:null,last2:performance.now()+2000,last:0,idleT:0,barH:'',barT:0,gc:0}})();
const pcSave=()=>{try{localStorage.setItem('shaker:pc',JSON.stringify({on:PC.on,auto:PC.auto,q:PC.q}))}catch(e){}};
const PC_CAP=2.2e9;
const pcQf=()=>(pq==='auto'?1:(+pq||100)/100)*(PC.q==='eco'?.6:1);
const pcNF=()=>Math.max(1,Math.round(projDur()*pfps));
function pcHash(str){let h1=0xdeadbeef,h2=0x41c6ce57;for(let i=0;i<str.length;i++){const ch=str.charCodeAt(i);h1=Math.imul(h1^ch,2654435761);h2=Math.imul(h2^ch,1597334677)}h1=Math.imul(h1^(h1>>>16),2246822507)^Math.imul(h2^(h2>>>13),3266489909);h2=Math.imul(h2^(h2>>>16),2246822507)^Math.imul(h1^(h1>>>13),3266489909);return(h2>>>0).toString(36)+(h1>>>0).toString(36)}
const pcCR=(k,v)=>k==='vol'||k==='fin'||k==='fout'||k==='mute'||k==='pitch'||k[0]==='_'?undefined:v;
const pcLR=(k,v)=>k==='row'||k==='pv'||k[0]==='_'?undefined:v;
// Подпись куска seg (секунда seg … seg+1). memo — только пока идёт проигрывание (во время него ничего не меняется)
function pcSig(seg,memo){if(memo){const now=performance.now();if(now-PC.memoT>250){PC.memo.clear();PC.memoT=now}const v=PC.memo.get(seg);if(v)return v}
 const a=seg,b=seg+1,PD=projDur(),[w,h]=dimsFor(pcQf()),parts=[w,h,aspect,bgMode,pfps];
 for(const tr of tracks){if(tr.type!=='video'||tr.hide)continue;parts.push('T'+tr.id+(tr.main?'m':''));for(const c of clips)if(c.tr===tr.id&&c.start<b&&cend(c)>a){const m=med(c.mid);parts.push(JSON.stringify(c,pcCR),m?(m.kind==='comp'?JSON.stringify(m.comp):m.missing?'miss':(m.url||m.id)):'')}}
 for(const L of lord())if(L.on&&lSt(L)<b&&(L.full?PD:lEn(L))>a)parts.push(JSON.stringify(L,pcLR),L.full?PD:'');
 const v=pcHash(parts.join('\u0001'));if(memo)PC.memo.set(seg,v);return v}
function pcGet(f,memo){const r=PC.fr.get(f);if(!r)return null;return r.s===pcSig(Math.floor(f/pfps),memo)?r:null}
const pcHas=f=>!!(PC.on&&pcGet(f,false));
function pcDrop(f){const r=PC.fr.get(f);if(!r)return;PC.bytes-=r.b.size;if(r.bm){r.bm.close();PC.live.delete(f)}PC.fr.delete(f)}
function pcPut(f,sig,blob){pcDrop(f);PC.fr.set(f,{s:sig,b:blob,bm:null,p:null});PC.bytes+=blob.size;if(PC.bytes>PC_CAP)pcEvict()}
// Освобождаем память: сначала устаревшие кадры, потом самые далёкие от плейхеда
function pcEvict(){const sig=new Map(),ok=f=>{const g=Math.floor(f/pfps);if(!sig.has(g))sig.set(g,pcSig(g));return PC.fr.get(f).s===sig.get(g)};
 for(const f of[...PC.fr.keys()])if(!ok(f))pcDrop(f);if(PC.bytes<=PC_CAP*.9)return;
 const cur=Math.round(t*pfps),ks=[...PC.fr.keys()].sort((x,y)=>Math.abs(y-cur)-Math.abs(x-cur));for(const f of ks){if(PC.bytes<=PC_CAP*.85)break;pcDrop(f)}}
function pcClear(){pcStop();for(const f of[...PC.fr.keys()])pcDrop(f);PC.bytes=0;PC.barH='';pcBarSoon()}
function unmuteEls(){for(const e of els.values())try{e.el.muted=false}catch(err){}}
// Подгружаем (распаковываем) кадры чуть впереди плейхеда — в отдельном потоке браузера, главный поток не тормозит
function pcPump(f){const ahead=playing?Math.max(6,Math.round(pfps*.7)):1;
 for(let i=f;i<=f+ahead;i++){if(PC.dec>=6)break;const r=pcGet(i,playing);if(r&&!r.bm&&!r.p){PC.dec++;r.p=createImageBitmap(r.b).then(bm=>{r.p=null;PC.dec--;if(PC.fr.get(i)!==r){bm.close();return}r.bm=bm;PC.live.add(i);if(!playing)dirty=true}).catch(()=>{r.p=null;PC.dec--})}}
 if(PC.live.size>ahead+8)for(const k of[...PC.live])if(k<f-2||k>f+ahead+pfps){const r=PC.fr.get(k);if(r&&r.bm){r.bm.close();r.bm=null}PC.live.delete(k)}}
// Показать кадр из предобработки. true — кадр показан (или вот-вот будет), рендер не нужен
function pcShow(){if(!PC.on||exporting||offx||hovL.length||!PC.fr.size||(drag&&drag.k!=='seek'&&drag.mv))return false;const f=Math.floor(t*pfps+1e-6);if(f>=pcNF())return false;const r=pcGet(f,playing);if(!r)return false;pcPump(f);
 if(r.bm){reset(ctx);if(cv.width!==W||cv.height!==H){cv.width=W;cv.height=H}ctx.drawImage(r.bm,0,0,W,H);if(!playing)drawSel();PC.last=f;return true}
 if(playing){if(PC.last!==f-1&&PC.last!==f-2)return false;dirty=true;return true}  // кадр распаковывается — секунду держим предыдущий
 return true}
// ---- Ручная предобработка участка [a,b) секунд — с окном прогресса
async function pcRun(a,b,label){if(offx||PC.busy){toast('Сейчас идёт другая обработка');return}pcStop();const PD=projDur();if(PD<=0)return;a=clamp(a,0,PD);b=clamp(b,a,PD);
 const NF=pcNF(),f0=Math.min(NF-1,Math.floor(a*pfps+1e-6)),f1=Math.min(NF,Math.max(f0+1,Math.ceil(b*pfps-1e-6))),sg=new Map(),sig=f=>{const g=Math.floor(f/pfps);if(!sg.has(g))sg.set(g,pcSig(g));return sg.get(g)};
 const todo=[];for(let f=f0;f<f1;f++){const r=PC.fr.get(f);if(!r||r.s!==sig(f))todo.push(f)}
 if(!todo.length){toast((label||'Участок')+' уже предобработан — будет играть без лагов');pcBarSoon();return}
 const job=offx={cancel:false},t0=t,wasRes=[W,H];PC.busy=true;exporting=true;pause();pqForce=pcQf();setSize(true);
 modal('Предобработка…',`<p class="mu" style="margin:0">${esc(label||'Участок')} · ${fmtTC(f0/pfps)} – ${fmtTC(f1/pfps)} · ${W}×${H}</p><div class="prog"><i id="pb"></i></div><p class="mu" id="xst" style="margin:6px 0 0">Подготовка…</p>`,[['Остановить',()=>{job.cancel=true;const x=$('#xst');if(x)x.textContent='Останавливаю — готовые кадры сохранятся…'}]]);
 const st=(p,txt)=>{const x=$('#pb');if(x)x.style.width=(clamp(p,0,1)*100).toFixed(1)+'%';const y=$('#xst');if(y&&!job.cancel)y.textContent=txt};
 let fly=0,done=0,lastUi=0,full=false;const T0=performance.now();
 try{for(const f of todo){if(job.cancel)break;const s0=sig(f);t=f/pfps;await prepFrame(t);if(job.cancel)break;render();
   while(fly>5)await sleep(1);fly++;cv.toBlob(bl=>{fly--;if(bl&&!job.dead)pcPut(f,s0,bl)},'image/jpeg',.9);done++;
   if(PC.bytes>PC_CAP*.95){full=true;break}
   const now=performance.now();if(now-lastUi>150){lastUi=now;const el=(now-T0)/1000,left=el/done*(todo.length-done);updPH();st(done/todo.length,`Кадр ${done} из ${todo.length} · ${(done/el).toFixed(1)} к/с · осталось ≈ ${left>=60?Math.floor(left/60)+' мин '+p2(Math.ceil(left%60))+' с':Math.ceil(left)+' с'}`)}}
  let w=0;while(fly>0&&w++<400)await sleep(5)}
 catch(e){console.warn('Предобработка:',e)}
 finally{offx=null;exporting=false;PC.busy=false;pqForce=0;setSize(true);unmuteEls();t=t0;dirty=true;closeM();tl();if(tab==='pc')renderGrid();
  toast(full?'Память для предобработки закончилась — часть кадров готова. Сбрось старую в «Предобработке»':job.cancel?`Остановлено · готово кадров: ${done}`:`Готово · ${kadr(done)} — теперь играет без лагов`)}}
function pcRange(){const{cs,ls}=selItems();let a=1e9,b=-1;for(const c of cs){if(onATr(c))continue;a=Math.min(a,c.start);b=Math.max(b,cend(c))}for(const L of ls){a=Math.min(a,lSt(L));b=Math.max(b,L.full?projDur():lEn(L))}return b>a?[a,b]:null}
function pcSel(){const r=pcRange();if(!r){pcRun(0,projDur(),'Весь проект');return}pcRun(r[0],r[1],'Выделенное')}
// ---- Фоновая предобработка: когда ничего не делаешь 1,5 с, программа тихо считает кадры от плейхеда вперёд.
// Плеер и таймлайн при этом не трогаются; любое движение/клик/клавиша сразу её останавливает.
function pcAct(){PC.last2=performance.now();if(PC.job)pcStop()}
function pcStop(){const j=PC.job;if(!j)return;j.cancel=true;PC.job=null;if(offx!==j)return;t=j.t0;offx=null;exporting=false;dirty=true;unmuteEls();pcBarSoon()}
function pcIdle(){const now=performance.now();if(!PC.on||!PC.auto||PC.job||PC.busy||offx||playing||drag||!$('#modal').hidden||now<PC.idleT||now-(PC.last2||0)<1500||!clips.length)return;
 const[w,h]=dimsFor(pcQf());if(w!==W||h!==H){PC.idleT=now+3000;return}
 if(PC.bytes>PC_CAP*.9){PC.idleT=now+5000;return}
 const NF=pcNF(),cur=Math.min(NF-1,Math.max(0,Math.floor(t*pfps+1e-6))),sg=new Map(),sig=f=>{const g=Math.floor(f/pfps);if(!sg.has(g))sg.set(g,pcSig(g));return sg.get(g)},todo=[];
 for(let k=0;k<NF&&todo.length<pfps*20;k++){const f=(cur+k)%NF,r=PC.fr.get(f);if(!r||r.s!==sig(f))todo.push(f)}
 if(!todo.length){PC.idleT=now+1200;return}
 const job=PC.job={cancel:false,t0:t};offx=job;pcBg(job,todo,sig)}
async function pcBg(job,todo,sig){let n=0;try{for(const f of todo){await sleep(0);if(job.cancel)return;const s0=sig(f);t=f/pfps;await prepFrame(t);if(job.cancel)return;
  exporting=true;let c;try{c=render(true)}finally{exporting=false}
  await new Promise(r=>c.toBlob(bl=>{if(bl&&PC.job===job)pcPut(f,s0,bl);r()},'image/jpeg',.9));if(job.cancel)return;
  if(++n%Math.max(4,Math.round(pfps/2))===0)pcBarSoon();if(PC.bytes>PC_CAP*.9)break}}
 catch(e){console.warn('Фоновая предобработка:',e)}
 finally{if(PC.job===job&&offx===job){PC.job=null;t=job.t0;offx=null;exporting=false;dirty=true;unmuteEls();PC.idleT=performance.now()+800;pcBarSoon();if(tab==='pc')pcStats()}}}
for(const ev of['pointerdown','keydown','wheel'])addEventListener(ev,pcAct,true);
addEventListener('pointermove',e=>{PC.last2=performance.now();if(PC.job&&e.target.closest&&e.target.closest('#grid,#tl,#stage,#insp'))pcStop()},true);
// ---- Полоска над линейкой: зелёная — предобработано, жёлтая — что-то поменялось, надо пересчитать
function pcBarSoon(){clearTimeout(PC.barT);PC.barT=setTimeout(pcBar,120)}
function pcBar(){let h='';if(PC.fr.size){const NF=pcNF(),sg=new Map();let run=null;const flush=()=>{if(run&&run.k)h+=`<i class="${run.k}" style="left:${run.a/pfps*pps}px;width:${(run.b-run.a)/pfps*pps}px"></i>`};
  for(let f=0;f<NF;f++){const r=PC.fr.get(f);let k='';if(r){const g=Math.floor(f/pfps);if(!sg.has(g))sg.set(g,pcSig(g));k=r.s===sg.get(g)?'ok':'old'}if(run&&run.k===k)run.b=f+1;else{flush();run={k,a:f,b:f+1}}}flush()}
 if(h!==PC.barH){PC.barH=h;const el=$('#pcb');if(el)el.innerHTML=h}if(tab==='pc')pcStats()}
function pcCover(){const NF=pcNF(),sg=new Map();let ok=0;for(let f=0;f<NF;f++){const r=PC.fr.get(f);if(!r)continue;const g=Math.floor(f/pfps);if(!sg.has(g))sg.set(g,pcSig(g));if(r.s===sg.get(g))ok++}return[ok,NF]}
const fmtMB=b=>b>=1e9?(b/1e9).toFixed(2)+' ГБ':Math.round(b/1e6)+' МБ';
function pcStats(){const el=$('#pcst');if(!el)return;const[ok,NF]=pcCover(),pct=Math.round(ok/NF*100);el.innerHTML=`<div class="pcm"><i style="width:${pct}%"></i></div><p class="mu"><b>${pct}%</b> проекта готово · ${fmtTC(ok/pfps)} из ${fmtTC(NF/pfps)}<br>Занято памяти: ${fmtMB(PC.bytes)} из ${fmtMB(PC_CAP)}${PC.job?'<br><span class="pcbg">● считаю в фоне…</span>':''}</p>`}
function pcHtml(){const[w,h]=dimsFor(pcQf());return`<div class="blk pcblk"><h4>${ic('bolt',16)} Предобработка</h4><p class="mu">Программа заранее просчитывает кадры со всеми шейками и эффектами. Потом таймлайн и плеер играют плавно, без лагов и подтормаживаний — даже самые тяжёлые эффекты.</p>
<div class="pcbtns"><button class="acc" data-pc="all">${ic('bolt',15)} Весь проект</button><button data-pc="sel">Выделенное</button><button data-pc="ph">10 секунд от плейхеда</button><button data-pc="view">Видимую часть таймлайна</button></div>
<p class="mu" style="margin:8px 0 0">Ещё быстрее: правая кнопка мыши по клипу или эффекту → «Предобработка». Клавиши: Alt+R — выделенное, Alt+Shift+R — весь проект.</p></div>
<div class="blk"><h4>Состояние</h4><div id="pcst"></div><button data-pc="clr"${PC.fr.size?'':' disabled'}>Сбросить предобработку</button></div>
<div class="blk"><h4>Настройки</h4>
<label class="ck"><input type="checkbox" id="pcOn"${PC.on?' checked':''}><span>Играть из предобработки</span></label>
<label class="ck"><input type="checkbox" id="pcAuto"${PC.auto?' checked':''}${PC.q==='eco'?' disabled':''}><span>Авто-предобработка в фоне, пока ничего не делаешь</span></label>
<label class="f"><span>Качество кадров</span><select id="pcQ"><option value="full"${PC.q==='full'?' selected':''}>Полное — как в плеере (${w}×${h})</option><option value="eco"${PC.q==='eco'?' selected':''}>Экономное — меньше памяти</option></select></label>
<p class="mu" style="margin:8px 0 0">Поменял клип или эффект — пересчитается только этот кусок (на полоске над линейкой он станет жёлтым). Зелёная полоска — готово, играет без лагов. Экспорт всегда считается заново в полном качестве.</p></div>`}
function pcClick(a){if(a==='all')pcRun(0,projDur(),'Весь проект');else if(a==='sel'){const r=pcRange();if(!r){toast('Сначала выдели клипы или эффекты на таймлайне');return}pcRun(r[0],r[1],'Выделенное')}else if(a==='ph')pcRun(t,t+10,'10 секунд от плейхеда');else if(a==='view'){const a0=tlEl.scrollLeft/pps,b0=a0+(tlEl.clientWidth-HD)/pps;pcRun(a0,b0,'Видимая часть')}else if(a==='clr'){pcClear();renderGrid();toast('Предобработка сброшена, память освобождена')}}

// ===== Левая панель: медиа, эффекты, переходы, текст, фильтры =====
// Вкладки «Переходы», «Текст», «Фильтры» убраны (5.5.9). Сами эффекты остались — старые проекты открываются как раньше.
const TABS=[['media','Медиа'],['fx','Эффекты'],['pre','Пресеты'],['pc','Кэш превью','Предобработка кадров']];
const CATS={pc:[['all','Главное']],media:[['all','Файлы'],['beat','Флажки']],fx:[['all','Все']],pre:[['mine','Мои'],['resolve','Шейки'],['all','Все']],trans:[['all','Все']],text:[['all','Все']],filt:[['all','Все']]};
let userPresets=[];try{userPresets=(JSON.parse(localStorage.getItem('shaker:presets')||'[]')||[]).map(cleanChain).filter(Boolean)}catch(e){}
const saveUserPresets=()=>{try{localStorage.setItem('shaker:presets',JSON.stringify(userPresets))}catch(e){toast('Не хватает места для пресета')}};
TRANS.push({n:'Удар-шейк',list:[['sxs',{chain:SX_BUILTIN[0],name:SX_BUILTIN[0].name}]]});
function presetItems(){return[...SX_BUILTIN,...userPresets].map((ch,i)=>({n:ch.name,c:'my',user:i>=SX_BUILTIN.length?i-SX_BUILTIN.length:-1,list:[['sxs',{chain:ch,name:ch.name}]]}))}
const items=()=>tab==='fx'?FXI.concat(presetItems().slice(0,1)):tab==='pre'?(cat==='mine'?fxpItems():cat==='resolve'?presetItems():fxpItems().concat(presetItems())):tab==='trans'?TRANS:tab==='text'?TEXTI:tab==='filt'?FILT:[];
function renderTabs(){
 const categories=CATS[tab];
 const focus=document.activeElement;
 $('#tabs').innerHTML=TABS.map(([k,n,hint])=>`<button data-tab="${k}" class="${k===tab?'on':''}" aria-pressed="${k===tab}"${hint?` title="${hint}"`:''}>${ic(k,16)}<span>${n}</span></button>`).join('');
 $('#cats').hidden=categories.length<2;
 $('#cats').innerHTML=categories.map(([k,n])=>`<button data-cat="${k}" class="${k===cat?'on':''}" aria-pressed="${k===cat}">${n}</button>`).join('');
 if(focus?.dataset.tab)$('#tabs .on')?.focus({preventScroll:true});
 if(focus?.dataset.cat&&!$('#cats').hidden)$('#cats .on')?.focus({preventScroll:true});
 renderGrid();
}
$('#tabs').onclick=e=>{const b=e.target.closest('[data-tab]');if(!b||b.dataset.tab===tab)return;tab=b.dataset.tab;cat=CATS[tab][0][0];renderTabs()};
$('#cats').onclick=e=>{const b=e.target.closest('[data-cat]');if(!b)return;cat=b.dataset.cat;renderTabs()};
function renderGrid(){hovL=[];hovI=null;$('#pvh').textContent='';dirty=true;if(tab==='media'){renderMedia();return}if(tab==='pc'){grid.innerHTML=pcHtml();pcStats();return}const head=tab==='pre'&&cat==='mine'?`<div class="blk"><h4>Мои пресеты</h4><p class="mu">Выдели один или несколько эффектов на таймлайне и нажми кнопку — они сохранятся вместе с настройками, ромбами и кривыми. Потом ставятся одним кликом на плейхед.</p><button class="acc" id="saveFx">Сохранить выделенные эффекты</button>${fxPresets.length?'':'<p class="mu" style="margin:8px 0 0">Пока пусто.</p>'}</div>`:tab==='pre'&&cat==='resolve'?`<div class="blk"><h4>Шейки и импорт пресетов</h4><p class="mu">Можно импортировать файл пресета шейка (.setting) — он перенесётся по настоящим значениям и кривым. Эффект растягивается на клип под плейхедом, как Adjustment Clip.</p><button class="acc" id="impSet">Импорт .setting</button></div>`:'';grid.innerHTML=head+items().map((it,i)=>`<div class="card" role="button" tabindex="0" data-i="${i}" title="${tab==='trans'?'Нажми — встанет на ближайшую склейку':it.c==='my'?'Нажми — встанет на клип под плейхедом':'Нажми, чтобы добавить на плейхед'}"><div class="th">${cardArt(it)}<b>+</b>${it.user>=0?`<button class="pdel" data-delp="${it.user}" title="Удалить пресет" aria-label="Удалить пресет">×</button>`:''}${it.fxp!=null?`<button class="pdel" data-delf="${it.fxp}" title="Удалить пресет" aria-label="Удалить пресет">×</button>`:''}</div><span>${esc(it.n)}</span></div>`).join('');scheduleCards(true)}
function beatHtml(){const src=beatClips(),opts=TRANS.map((x,i)=>`<option value="t${i}">${esc(x.n)}</option>`).join('')+presetItems().map((x,i)=>`<option value="p${i}">Пресет: ${esc(x.n)} (от метки до метки)</option>`).join('')+FXI.map((x,i)=>`<option value="f${i}">${esc(x.n)}</option>`).join('');
 return`<div class="blk"><h4>Авто-биты</h4>${src.length?`<label class="f"><span>Источник звука</span><select id="bsrc">${src.map(c=>{const m=med(c.mid);return`<option value="${c.id}">${trOf(c.tr).type==='audio'?'Музыка':'Клип'}: ${esc(m.name)} · ${fmtTC(c.start)}</option>`}).join('')}</select></label>`:`<p class="mu">Добавь на таймлайн музыку или видео со звуком — метки встанут сами.</p>`}
 <label class="f"><span>Чувствительность<output id="sv">${sens}</output></span><input type="range" id="sens" min="0" max="100" value="${sens}"></label><div class="r2"><button class="acc" id="bfind">${ic('wand',16)}Найти биты</button><span class="mu" id="bcnt">Меток: ${markers.length}</span></div></div>
 <div class="blk"><h4>Смены кадров в исходнике</h4><p class="mu">Находит, где внутри видео меняется кадр (склейки в самом исходнике), и ставит туда флажки точно на первый кадр нового плана. Тряска, смаз, вспышки, глитчи, затемнения и эффекты-удары склейкой не считаются. 55 — рекомендуется; меньше — строже, больше — находит даже очень похожие планы.</p><label class="f"><span>Чувствительность<output id="scv">${sceneSens}</output></span><input type="range" id="scs" min="0" max="100" value="${sceneSens}"></label><div class="acts"><button class="acc" id="scAllB">${ic('scene',16)}Флажки во всех клипах</button><button id="scSelB">Только в выбранном</button><button id="scCutB">Нарезать по сменам</button></div></div>
 <div class="blk"><h4>Склейки таймлайна</h4><p class="mu" style="margin-bottom:8px">Флажки на все стыки клипов основной дорожки.</p><div class="acts"><button id="cutsMkB">${ic('mark',16)}Флажки на склейки</button><button id="unmarkB" class="dan">Убрать все флажки</button></div></div>
 <div class="blk"><h4>Эффект на каждую метку</h4><label class="f"><span>Что ставить</span><select id="bfx">${opts}</select></label><label class="f"><span>Как часто</span><select id="bev"><option value="1">На каждый бит</option><option value="2">Через бит</option><option value="4">Каждый 4-й</option><option value="8">Каждый 8-й</option></select></label><button id="bapply">${ic('mark',16)}Поставить на метки</button></div>
 <div class="blk"><h4>Нарезка под бит</h4><p class="mu" style="margin-bottom:8px">Разрезает основную дорожку по каждой метке — удобно, чтобы потом менять скорость или удалять куски.</p><button id="bcut">${ic('split',16)}Разрезать по меткам</button></div>`}
function renderMedia(){if(cat==='beat'){grid.innerHTML=beatHtml();return}
 grid.innerHTML=`<div class="blk"><button class="imp" id="imp"><span>${ic('open',16)}Импорт файлов</span><small>Или перетащи сюда видео, фото или звук</small></button></div>`+[DEMO,...media].map(m=>`<div class="card mc${m.missing?' miss':''}" role="button" tabindex="0" draggable="${m.missing?'false':'true'}" data-m="${esc(m.id)}" title="${m.missing?'Файл не найден — импортируй его заново, он подхватится по имени':'Перетащи на таймлайн или нажми +'}"><div class="th"><canvas data-mt="${esc(m.id)}" width="208" height="117"></canvas>${m.missing?'':'<b>+</b>'}<em class="dur">${m.kind==='image'?'фото':fmtTC(m.dur)}</em></div><span>${m.missing?'Нет файла · ':''}${esc(m.name)}</span></div>`).join('');drawMediaThumbs()}
function drawMediaThumbs(){for(const cvs of grid.querySelectorAll('canvas[data-mt]')){const m=med(cvs.dataset.mt);if(!m)continue;const g=cvs.getContext('2d');g.fillStyle='#000';g.fillRect(0,0,208,117);
 if(m.thumbs&&m.thumbs.length){const b=m.thumbs[Math.min(1,m.thumbs.length-1)].c;fitDraw(g,b,b.width,b.height,208,117)}
 else if(m.kind==='audio'){g.fillStyle='#173a2a';g.fillRect(0,0,208,117);if(m.audio){const{peaks,n,mx}=m.audio;g.fillStyle='#5fd59a';for(let x=0;x<208;x++){const a=Math.floor(x/208*n),b=Math.max(a+1,Math.floor((x+1)/208*n));let pk=0;for(let i=a;i<b;i++)if(peaks[i]>pk)pk=peaks[i];const h=Math.max(1,pk/mx*90);g.fillRect(x,58-h/2,1,h)}}else{g.fillStyle='#5fd59a';g.font='600 15px Inter';g.textAlign='center';g.fillText('♪ музыка',104,64)}}}}
grid.addEventListener('click',e=>{const pcb=e.target.closest('[data-pc]');if(pcb){pcClick(pcb.dataset.pc);return}if(e.target.closest('#saveFx')){saveFxPreset();return}const df=e.target.closest('[data-delf]');if(df){e.stopPropagation();const k=+df.dataset.delf,p0=fxPresets[k];if(df.dataset.sure){fxPresets.splice(k,1);saveFxPresets();renderGrid();toast('Пресет удалён')}else{df.dataset.sure='1';df.textContent='?';toast(`Нажми ещё раз, чтобы удалить «${p0?p0.name:''}»`);setTimeout(()=>{if(df.isConnected){delete df.dataset.sure;df.textContent='×'}},3000)}return}
 const dp=e.target.closest('[data-delp]');if(dp){e.stopPropagation();const k=+dp.dataset.delp,p0=userPresets[k];if(dp.dataset.sure){userPresets.splice(k,1);saveUserPresets();renderGrid();toast('Пресет удалён')}else{dp.dataset.sure='1';dp.textContent='?';toast(`Нажми ещё раз, чтобы удалить «${p0?p0.name:''}»`);setTimeout(()=>{if(dp.isConnected){delete dp.dataset.sure;dp.textContent='×'}},3000)}return}
 const c=e.target.closest('.card[data-i]');if(c){addFromCatalog(items()[+c.dataset.i],tab,t);return}
 const mc=e.target.closest('.card[data-m]');if(mc){const m=med(mc.dataset.m);if(m.missing){openImportDialog();return}ensureCtx();const cl=placeMedia(m,isVis(m)?null:'newa',t);if(cl){sel={k:'c',id:cl.id};if(aspect==='orig')setSize();push();tl();insp();dirty=true}return}
 const b=e.target.closest('button');if(!b)return;const id=b.id;if(id==='imp')openImportDialog();else if(id==='impSet')$('#sfile').click();else if(id==='bfind')findBeats();else if(id==='bapply')beatApply();else if(id==='bcut')cutOnBeats();else if(id==='scAllB')sceneMarkers('all');else if(id==='scSelB')sceneMarkers('sel');else if(id==='scCutB')cutOnScenes();else if(id==='cutsMkB')cutsMarkers();else if(id==='unmarkB')clearMarkers()});
function addFromCatalog(it,tb,at){if(!it)return;hovL=[];hovI=null;$('#pvh').textContent='';if(tb==='trans'){const cuts=mainCuts();let best=null;for(const x of cuts)if(Math.abs(x-at)<1.5&&(best===null||Math.abs(x-at)<Math.abs(best-at)))best=x;if(best!==null){addItem(it,best,false,true);toast('Переход поставлен на склейку');return}}addItem(it,at);if(it.c==='my')toast(`«${it.n}» — на весь клип под плейхедом`)}
$('#sfile').onchange=async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;try{const pr=presetFromSetting(await f.text(),f.name),ch=cleanChain(pr);if(!ch)throw new Error('пресет не прошёл проверку');userPresets.push(ch);saveUserPresets();tab='fx';cat='my';renderTabs();toast(`Пресет «${ch.name}» добавлен: узлов шейка — ${ch.stages.length}`+(pr.warn.length?`. Не перенесено: ${pr.warn.join(', ')}`:''))}catch(err){toast('Не получилось прочитать пресет: '+err.message)}};
grid.addEventListener('keydown',e=>{if((e.key==='Enter'||e.key===' ')&&e.target.matches('.card')){e.preventDefault();e.stopPropagation();e.target.click()}});
grid.addEventListener('change',e=>{const id=e.target.id;if(id==='pcOn'){PC.on=e.target.checked;pcSave();dirty=true;toast(PC.on?'Плеер играет из предобработки':'Предобработка не используется при просмотре')}else if(id==='pcAuto'){PC.auto=e.target.checked;pcSave();if(!PC.auto)pcStop()}else if(id==='pcQ'){PC.q=e.target.value;pcSave();pcStop();renderGrid();pcBarSoon()}});
grid.addEventListener('input',e=>{if(e.target.id==='sens'){sens=+e.target.value;$('#sv').textContent=sens}else if(e.target.id==='scs'){sceneSens=+e.target.value;$('#scv').textContent=sceneSens}});
let menuMed=null;grid.addEventListener('contextmenu',e=>{const mc=e.target.closest('.card[data-m]');if(!mc)return;e.preventDefault();const m=med(mc.dataset.m);if(!m)return;menuMed=m.id;showMenu(e.clientX,e.clientY,[['mxAudio','Извлечь звук в файл (WAV) и в медиа',m.kind==='video'&&!m.missing&&m.audio!==false]])});
grid.addEventListener('dragstart',e=>{const mc=e.target.closest('.card[data-m]');if(!mc)return;e.dataTransfer.setData('text/plain','shaker-media:'+mc.dataset.m);e.dataTransfer.effectAllowed='copy'});
grid.addEventListener('pointerover',e=>{if(e.pointerType!=='mouse'||playing||exporting||tab==='media')return;const c=e.target.closest('.card[data-i]'),i=c?+c.dataset.i:null;if(i===hovI)return;hovI=i;hovL=c?items()[i].list.map(([ty,o,d,en])=>{const L=mkL(ty,0,o,d,en);L.full=false;if(ty==='sxs'){L.dur=(o&&o.chain?o.chain.dur:.73);L.start=t-.12*L.dur}else{L.start=t-.6;L.dur=Math.max(1.2,L.dur)}L.pv=1;return L}):[];$('#pvh').textContent=c?'Превью: '+items()[i].n:'';dirty=true});
grid.addEventListener('pointerleave',()=>{hovI=null;hovL=[];$('#pvh').textContent='';dirty=true});
function scheduleCards(){/* карточки — готовые картинки, ничего не пересчитываем */}
// Карточки каталога: у каждой — своя зацикленная анимация эффекта (кадры считаются в фоне, потом просто листаются)
const FXICON={astral2:'star',vqsh3:'shake',vqsh4:'shake',vqsh:'shake',cwavy:'wave',cripple:'ripple',cwide:'lens',cbchroma:'rainbow',astral:'star',astrald:'star',astralf:'flash',astralr:'rainbow',astrals:'spin',astralt:'lens',astralg:'sun',sqsh:'shake',kozel:'shake',smains:'shake',liqlens:'liquid',tliqcut:'smear',tliqswirl:'spin',tglitch:'glitch',twavy:'wave',tripple:'ripple',tflash:'flash',wideang:'lens',lrays:'rays',erays:'edge',srays:'star',arays:'streak',sunb:'sun',prays:'rainbow',sxs:'shake',sshk:'shake',sshake:'shake',shake:'shake',text:'txt',color:'col',vignette:'col',grain:'col',letterbox:'col'};
const cardIcon=it=>it.fxp!=null?'pre':FXICON[it.list[0][0]]||(tab==='trans'?'trans':'fx');
const cardCol=it=>{const f=FX[it.list[0][0]];return it.fxp!=null?'#22d3e6':f&&CAT[f.c]?CAT[f.c][1]:'#22d3e6'};
let CFR=[],CBASE=null;const CFN=12;
// Картинки карточек: нарисованы стилями (градиент цвета эффекта + узор + иконка) — ничего не рендерится, не тормозит.
const ART={ripple:'p-ripple',liquid:'p-liquid',smear:'p-smear',glitch:'p-glitch',wave:'p-wave',flash:'p-flash',lens:'p-lens',rays:'p-rays',edge:'p-edge',star:'p-star',streak:'p-streak',sun:'p-sun',rainbow:'p-rainbow',shake:'p-shake',spin:'p-swirl',pre:'p-pre',trans:'p-trans',fx:'p-fx'};
function cardArt(it){const k=cardIcon(it),c=cardCol(it),L0=it.list[0],o=L0[1]||{};
 if(k==='txt')return`<div class="art p-txt" style="--c:${c}"><em style="font-family:'${esc(o.font||'Russo One')}',sans-serif;color:${esc(o.col||'#ffffff')}">${esc(String(o.text||'Текст').slice(0,9))}</em></div>`;
 if(k==='col'){let f='',ov='';for(const[ty,q]of it.list){const p=q||{};if(ty==='color')f+=`brightness(${1+(p.bright||0)/100}) contrast(${1+(p.contrast!=null?p.contrast:18)/100}) saturate(${1+(p.sat!=null?p.sat:15)/100}) hue-rotate(${p.hue||0}deg) `;if(ty==='glow')f+='brightness(1.12) ';if(ty==='vignette')ov+='<i class="ov-vig"></i>';if(ty==='grain')ov+='<i class="ov-grain"></i>';if(ty==='letterbox')ov+='<i class="ov-lb"></i>'}
  return`<div class="art p-scene"><i class="scn" style="filter:${f||'none'}"></i>${ov}</div>`}
 return`<div class="art ${ART[k]||'p-fx'}" style="--c:${c}"><span class="ai">${ic(k,34)}</span></div>`}
function drawCards(){if(playing||exporting||offx||!A)return;const cs=[...grid.querySelectorAll('canvas[data-i]')],its=items(),tok=++cardTok;CFR=cs.map(()=>[]);
 composite(A);if(!CBASE||CBASE.c.width!==W||CBASE.c.height!==H)CBASE=mkb();copy(A,CBASE);const jobs=[];for(let f=0;f<CFN;f++)for(let j=0;j<cs.length;j++)jobs.push([j,f]);let q=0;
 const step=()=>{if(tok!==cardTok||playing||exporting)return;const s0=performance.now();
  while(q<jobs.length&&performance.now()-s0<14){const[j,f]=jobs[q++],it=its[+cs[j].dataset.i];if(!it)continue;let s=CBASE,d=B;
   for(const[ty,o,dd,en,off]of it.list){const L=mkL(ty,0,o,dd,en);let D;if(ty==='sxs'){D=(o&&o.chain?o.chain.dur:.73);L.dur=D}else{D=Math.max(1,L.dur);L.dur=D}L.full=false;L.start=off>0?off:0;
    const tt=L.start+(f+.5)/CFN*D,k=envRaw(L.e,(tt-L.start)/D)||(L.e==='flat'?1:0);if(k>0){RUN[ty](s,d,tt,k,L.p,L.seed,L);s=d;d=s===B?C:B}}
   const fc=document.createElement('canvas');fc.width=208;fc.height=117;const g=fc.getContext('2d');g.fillStyle='#000';g.fillRect(0,0,208,117);fitDraw(g,s.c,W,H,208,117);CFR[j][f]=fc;
   if(f===0){const g2=cs[j].getContext('2d');g2.drawImage(fc,0,0)}}
  if(q<jobs.length)setTimeout(step,0)};step()}

function drawCardsOld(){if(playing||exporting||!A)return;const cs=[...grid.querySelectorAll('canvas[data-i]')],its=items(),tok=++cardTok;let j=0;const step=()=>{if(tok!==cardTok||playing)return;composite(A);const s0=performance.now();
 while(j<cs.length&&performance.now()-s0<14){const it=its[+cs[j].dataset.i];if(it){let s=A,d=B;for(const[ty,o,dd,en]of it.list){const L=mkL(ty,0,o,dd,en);if(ty==='sxs'){L.dur=(o&&o.chain?o.chain.dur:.73);L.start=t-.12*L.dur}else{L.start=t-.6;L.dur=Math.max(1.2,L.dur)}RUN[ty](s,d,t,1,L.p,L.seed,L);s=d;d=s===B?C:B}const g=cs[j].getContext('2d');g.fillStyle='#000';g.fillRect(0,0,208,117);fitDraw(g,s.c,W,H,208,117)}j++}if(j<cs.length)setTimeout(step,0)};step()}
function findBeats() {
  const source = $('#bsrc');
  const selected = selClip();
  const clip = (source && clipById(source.value)) || (selected && hasAud(med(selected.mid)) ? selected : beatClips()[0]);
  if (clip) setBeatsFromClip(clip);
  else toast('Добавь музыку или видео со звуком');
}
async function setBeatsFromClip(clip) {
  const m = med(clip.mid);
  if (!m || m.missing) { toast('Файл клипа не найден'); return; }
  if (m.audio === null) {
    const project = projId;
    toast('Анализируем звук…');
    try { if (await analyze(m) === null) return; } catch { toast('Не удалось обработать звук'); return; }
    if (project !== projId || !clips.includes(clip)) return;
  }
  if (!m.audio) { toast('В этом клипе нет звука'); return; }
  markers = beatsFrom(clip);
  userMarked = true;
  push();
  tl();
  const count = $('#bcnt');
  if (count) count.textContent = 'Меток: ' + markers.length;
  toast(`Найдено битов: ${markers.length}`);
}
function beatApply(){if(!markers.length){toast('Сначала поставь метки: «Найти биты» или клавиша M');return}const v=$('#bfx').value,ev=+$('#bev').value,it0=v[0]==='t'?TRANS[+v.slice(1)]:v[0]==='p'?presetItems()[+v.slice(1)]:FXI[+v.slice(1)],it={...it0,list:it0.list.map(x=>x[0]==='sxs'?[x[0],{...x[1],fit:'beat'},x[2],x[3],x[4]]:x)};let n=0;markers.forEach((m,i)=>{if(i%ev)return;addItem(it,m,true,v[0]==='t');n++});push();tl();insp();dirty=true;toast(`Поставлено на ${n} меток`)}
function cutOnBeats(){if(!markers.length){toast('Сначала поставь метки');return}const tr=mainTr();let n=0;for(const mk of markers){const c=clips.find(x=>x.tr===tr.id&&mk>x.start+.05&&mk<cend(x)-.05);if(c&&splitClip(c,mk))n++}push();tl();insp();dirty=true;toast(n?`Разрезано в ${n} местах`:'Метки не попали внутрь клипов')}

// ===== Смены кадров в исходнике =====
const seekTo=(v,x)=>new Promise(r=>{let ok=false;const f=()=>{if(ok)return;ok=true;v.removeEventListener('seeked',f);r()};v.addEventListener('seeked',f);v.currentTime=x;setTimeout(f,1500)});
// Поиск смен кадров. Для каждого кадра берём «отпечаток»: гистограммы яркости и цвета + маленькую
// карту яркости 16×9 (структура кадра). Склейка — место, где кадры ДО и ПОСЛЕ сильно отличаются друг от
// друга, но внутри каждой группы похожи между собой. Поэтому тряска, смаз, панорама и вспышки (которые
// меняют кадр постепенно или на 1–2 кадра) не считаются склейкой.
async function detectScenes(m,sv,onp,options={}){if(!m||m.kind!=='video'||m.missing||!m.url)throw new Error('нужно видео');const key='v2_'+sv+(options.end==null?'':`_${options.start.toFixed(3)}_${options.end.toFixed(3)}`);m.scn=m.scn||{};if(m.scn[key])return m.scn[key];
 // точный покадровый поиск склеек (js/scenes.js): отсекает тряску, смаз, вспышки, глитчи и эффекты-удары
 const cuts=await SCN.detect(m.url,m.dur,sv,onp,undefined,options);m.scn[key]=cuts;return cuts}
const sceneClips=scope=>{const s0=selClip(),base=scope==='sel'&&s0?[s0]:scope==='main'?clips.filter(c=>isMainC(c)):clips;return base.filter(c=>{const m=med(c.mid);return m&&m.kind==='video'&&!m.missing&&!onATr(c)&&!c.freeze})};
async function scenesFor(cs){const mids=[...new Set(cs.map(c=>c.mid))],out=new Map();let k=0;for(const mid of mids){out.set(mid,await detectScenes(med(mid),sceneSens,p=>toast(`Ищу смены кадров${mids.length>1?` (${k+1}/${mids.length})`:''}: ${Math.round(p*100)}%`)));k++}return out}
async function sceneMarkers(scope){if(sceneBusy){toast('Анализ уже идёт');return}const cs=sceneClips(scope);if(!cs.length){toast(scope==='sel'?'Выбери видеоклип на таймлайне':'Нет видео-клипов для анализа');return}sceneBusy=true;updTools();let add=0;
 try{const res=await scenesFor(cs);for(const c of cs){if(!clips.includes(c))continue;for(const s0 of res.get(c.mid)){if(s0<=c.in+.02||s0>=c.out-.02)continue;const x=Math.round(tlOfSrc(c,s0)*100)/100;if(!markers.some(y=>Math.abs(y-x)<.03)){markers.push(x);add++}}}markers.sort((a,b)=>a-b);userMarked=true;push();tl();insp();toast(add?`Поставлено меток на смены кадров: ${add}`:'Смен кадров не найдено — подними чувствительность')}
 catch(e){toast('Не получилось: '+e.message)}finally{sceneBusy=false;updTools()}}
async function cutOnScenes(){if(sceneBusy){toast('Анализ уже идёт');return}const cs=sceneClips('main');if(!cs.length){toast('На основной дорожке нет видео');return}sceneBusy=true;updTools();let n=0;
 try{const res=await scenesFor(cs);for(const c of cs){if(!clips.includes(c))continue;const pts=res.get(c.mid).filter(s0=>s0>c.in+.05&&s0<c.out-.05).sort((a,b)=>b-a);for(const s0 of pts){if(splitClip(c,tlOfSrc(c,s0)))n++}}push();tl();insp();dirty=true;toast(n?`Нарезано по сменам кадров: ${n} разрезов`:'Смен кадров не найдено — подними чувствительность')}
 catch(e){toast('Не получилось: '+e.message)}finally{sceneBusy=false;updTools()}}
function cutsMarkers(){const cuts=mainCuts();let n=0;for(const x0 of cuts){const x=Math.round(x0*100)/100;if(!markers.some(y=>Math.abs(y-x)<.03)){markers.push(x);n++}}markers.sort((a,b)=>a-b);userMarked=true;push();tl();toast(n?`Поставлено меток на склейки: ${n}`:'Склеек нет — на основной дорожке один клип')}

// ===== Ряды эффектов =====
// Эффекты лежат на рядах, как дорожки в CapCut: ряд выше — эффект применяется поверх рядов ниже.
// Слой можно перетащить мышью на другой ряд (или на пустую полосу сверху — новый ряд), а также «Слой выше / ниже».
const PFPS=[24,25,30,50,60];
const snapF=x=>Math.round(Math.max(0,x)*pfps)/pfps;
const lSt=L=>L.full?0:L.start,lEn=L=>L.full?1e9:L.start+L.dur,lOver=(a,b)=>lSt(a)<lEn(b)-1e-4&&lSt(b)<lEn(a)-1e-4;
function rowFree(r,L){return!layers.some(o=>o!==L&&o.row===r&&lOver(o,L))}
function normRows(fix){let top=-1;for(const L of layers)if(Number.isFinite(L.row))top=Math.max(top,L.row);
 for(const L of layers)if(!Number.isFinite(L.row)){if(top>=0&&rowFree(top,L))L.row=top;else L.row=++top}
 if(fix)for(let i=0;i<layers.length;i++){const L=layers[i];const hit=r=>layers.some((o,j)=>j<i&&o.row===r&&lOver(o,L));if(!hit(L.row))continue;let r=L.row+.5;while(hit(r)||layers.some((o,j)=>j>i&&o.row===r))r+=.01;L.row=r}
 if(fix||!drag){const rs=[...new Set(layers.map(L=>L.row))].sort((a,b)=>a-b);for(const L of layers)L.row=rs.indexOf(L.row)}}
const lord=()=>layers.slice().sort((a,b)=>(Number.isFinite(a.row)?a.row:1e9)-(Number.isFinite(b.row)?b.row:1e9));
// ===== Таймлайн =====
function rulLabel(s){const F=pfps,n=Math.round(s*F),fr=n%F;return fr?fr+'f':p2(Math.floor(n/F/60))+':'+p2(Math.floor(n/F)%60)}
function hdTrack(tr){const vis=tr.type==='video';return`<div class="hd">${tr.main?'<small>основная</small>':''}${vis?`<button data-th="${tr.id}" title="${tr.hide?'Показать':'Скрыть'} дорожку">${ic(tr.hide?'eyeoff':'eye',15)}</button>`:ic('note',15)}<button data-tm="${tr.id}" class="${tr.mute?'on':''}" title="${tr.mute?'Включить':'Выключить'} звук дорожки">${ic(tr.mute?'sndoff':'snd',15)}</button><button data-tl="${tr.id}" class="${tr.lock?'on':''}" title="${tr.lock?'Разблокировать':'Заблокировать'} дорожку">${ic(tr.lock?'lock':'unlock',14)}</button></div>`}
function clipHtml(c){const m=med(c.mid),D=cdur(c),sl=msel.has('c:'+c.id),prim=sel&&sel.k==='c'&&sel.id===c.id,miss=!m||m.missing;const badge=c.freeze?'стоп-кадр':c.curve?'кривая'+(c.cvn?' · '+c.cvn:''):c.speed!==1?(+c.speed.toFixed(2))+'x':'';let kd='';
 if(prim){const ts=new Set();for(const p of Object.keys(c.kf))for(const k of c.kf[p])ts.add(+k.t.toFixed(3));for(const s of ts)kd+=kdB(c,s)}
 const label=esc(m?m.name:'Файл')+(miss?' · нет файла':'');
 return`<div class="cl k-${onATr(c)?'audio':m?m.kind:'x'}${sl?' sel':''}${trLocked(c)?' locked':''}${miss?' miss':''}${c.mute&&m&&m.kind!=='image'?' muted':''}" data-c="${c.id}" title="${label}" style="left:${c.start*pps}px;width:${Math.max(4,D*pps)}px"><canvas class="th"></canvas><canvas class="wv"></canvas><span class="cn">${label}<u>${fmtTC(D)}</u></span>${badge?`<i class="bd">${esc(badge)}</i>`:''}${kd}</div>`}
function kdB(o,s){const q=keysAtT(o,s)[0]||{},e=q.e||'smooth',isC=!!o.mid,st=isC?o.start:lSt(o);return`<b class="kd${e==='hold'?' kh':e==='lin'?' kl':''}${Math.abs(st+s-t)<KEPS?' on':''}" style="left:${Math.max(5,s*pps)}px" data-kt="${s}" title="Ключ ${fmtS(s)} · ${esc(EASEN[e]||'')} — тяни, чтобы сдвинуть; правый клик — кривая"></b>`}
function lkdHtml(L){if(!L.kf)return'';const ts=new Set();for(const k in L.kf)for(const q of L.kf[k])ts.add(+q.t.toFixed(4));let h='';for(const s of ts)h+=kdB(L,s);return h}
let rulerPaint=0,rulerRange=null;
function updateRuler(){
 const target=tlin.querySelector('.ruler-ticks');
 if(!target)return;
 const width=Math.max(0,tlEl.clientWidth-HD),left=tlEl.scrollLeft,right=left+width;
 if(rulerRange&&rulerRange[0]<=left&&rulerRange[1]>=right)return;
 const padding=Math.max(128,width/2),from=Math.max(0,left-padding),to=right+padding;
 const {ticks,frames}=window.miroTimeline.ruler(projDur(),pps,pfps,from,to);
 target.innerHTML=ticks.map(([time,major])=>`<i class="${major?'mj':''}" style="left:${time*pps}px"><b>${rulLabel(time)}</b></i>`).join('')+
  frames.map(time=>`<i class="fr" style="left:${time*pps}px"></i>`).join('');
 rulerRange=[from,to];
}
tlEl.addEventListener('scroll',()=>{
 if(rulerPaint)return;
 rulerPaint=requestAnimationFrame(()=>{rulerPaint=0;updateRuler()});
},{passive:true});
function tl(){syncSel();normRows(!(drag&&drag.k==='l'&&drag.mv));window.miroTimeline.invalidate();const PD=projDur(),w=Math.max((PD+8)*pps,tlEl.clientWidth-HD),dg=drag&&drag.k==='c'&&drag.mv&&drag.m==='m'?drag.tgt:null,ldg=drag&&drag.k==='l'&&drag.mv&&drag.m==='m'&&!drag.grp?drag.tr:null;
 let h=`<div class="row rul"><div class="hd"></div><div class="lane" style="width:${w}px"><div id="pcb">${PC.barH}</div><div class="ruler-ticks" aria-hidden="true"></div>`;
 markers.forEach((m,i)=>h+=`<em class="mkr" data-m="${i}" title="Флажок: тяни — переместить, двойной клик — удалить, правый клик — меню" style="left:${m*pps}px"></em>`);h+='</div></div>';
 const rows=[...new Set(layers.map(L=>L.row))].sort((a,b)=>b-a);
 if(layers.length)h+=`<div class="row nrow lnew${ldg==='new'?' tgt':''}" data-lr="new" title="Перетащи сюда эффект — он станет новым верхним рядом"><div class="hd"></div><div class="lane" style="width:${w}px"></div></div>`;
 for(const r of rows){const ls=layers.filter(L=>L.row===r),on=ls.some(L=>L.on);h+=`<div class="row lrow${ldg===r?' tgt':''}" data-lr="${r}"><div class="hd"><small>${rows.length>1?'ряд '+(r+1):''}</small><button data-eyer="${r}" title="${on?'Скрыть':'Показать'} эффекты ряда">${ic(on?'eye':'eyeoff',15)}</button></div><div class="lane" style="width:${w}px">`;
  for(const L of ls){const i=layers.indexOf(L),f=FX[L.type],nm=L.type==='text'?'T  '+L.p.text:L.type==='sxs'?L.p.name||f.n:f.n,l0=lSt(L),ld=L.full?PD:L.dur;h+=`<div class="bar${msel.has('l:'+L.id)?' sel':''}${L.on?'':' off'}${drag&&drag.k==='l'&&drag.L===L&&drag.mv&&ldg!=null&&ldg!==r?' lift':''}" data-i="${i}" title="${esc(nm)}" style="left:${l0*pps}px;width:${Math.max(8,ld*pps)}px;--c:${CAT[f.c][1]}"><span>${ic('fx',12)}${esc(nm)}</span>${ld*pps>String(nm).length*6.6+78?`<u>${Math.round(ld*pfps)}f</u>`:''}${lkdHtml(L)}</div>`}
  h+='</div></div>'}
 const lane=tr=>{const cs=clips.filter(c=>c.tr===tr.id);return`<div class="lane" style="width:${w}px">${cs.map(clipHtml).join('')}${tr.main&&!cs.length?'<span class="empty" style="top:22px">Перетащи сюда видео или фото из «Медиа»</span>':''}</div>`};
 h+=`<div class="row nrow${dg==='newv'?' tgt':''}" data-tr="newv"><div class="hd"></div><div class="lane" style="width:${w}px"></div></div>`;
 for(const tr of tracks.filter(x=>x.type==='video').reverse())h+=`<div class="row trow ${tr.main?'mrow':'vrow2'}${dg===tr.id?' tgt':''}" data-tr="${tr.id}">${hdTrack(tr)}${lane(tr)}</div>`;
 for(const tr of tracks.filter(x=>x.type==='audio'))h+=`<div class="row trow arow${dg===tr.id?' tgt':''}" data-tr="${tr.id}">${hdTrack(tr)}${lane(tr)}</div>`;
 h+=`<div class="row nrow${dg==='newa'?' tgt':''}" data-tr="newa"><div class="hd"></div><div class="lane" style="width:${w}px"></div></div>`;
 markers.forEach(m=>h+=`<div class="mline" style="left:${HD+m*pps}px"></div>`);if(drag&&drag.mv&&snapHit!=null)h+=`<div id="snapl" style="left:${HD+snapHit*pps}px"></div>`;if(drag&&drag.k==='l'&&drag.mv&&drag.L){const L=drag.L,a=lSt(L),e2=a+(L.full?PD:L.dur),nf=Math.round((e2-a)*pfps),x=drag.m==='r'?e2:a;h+=`<div id="dtip" style="left:${HD+x*pps}px"><b>${drag.m==='r'?'конец ':drag.m==='l'?'начало ':''}${fmtTC(x)}</b><i>${kadr(nf)} · ${fmtTC(e2-a)}</i></div>`}
 h+=`<div id="ph"${drag&&drag.k==='seek'?' class="on"':''}><i class="phg" title="Тяни — перемотка"></i><b class="phh" title="Тяни — покадровая перемотка"></b><span class="phl"></span></div>`;tlin.style.width=(w+HD)+'px';tlin.innerHTML=h;
 rulerRange=null;updateRuler();
 for(const el of tlin.querySelectorAll('.cl')){const c=clipById(el.dataset.c);if(c)drawClipCanvases(el,c)}updPH();pcBarSoon()}
// Готовые картинки клипов (кадры + волна) кешируются: при перетаскивании таймлайн их не пересчитывает, а просто копирует
const CCV=new Map();
function drawClipCanvases(el,c){const m=med(c.mid);if(!m)return;const h=el.clientHeight,key=[m.id,c.in,c.out,c.speed,JSON.stringify(c.curve),c.freeze,c.vol,c.tr,Math.round(cdur(c)*pps),h,pps.toFixed(3),m.thumbs?m.thumbs.length:0,m.audio?m.audio.n:0,JSON.stringify(c.kf&&c.kf.vol||0)].join('|'),hit=CCV.get(c.id),th=el.querySelector('.th'),wv=el.querySelector('.wv');
 if(hit&&hit.key===key){for(const[cn,src]of[[th,hit.th],[wv,hit.wv]]){if(!src){cn.style.display='none';continue}cn.width=src.width;cn.height=src.height;cn.style.width=src.sw;cn.style.height=src.sh;cn.getContext('2d').drawImage(src,0,0)}return}
 drawClipCanvases0(el,c);const cp=cn=>{if(cn.style.display==='none'||!cn.width)return null;const x=document.createElement('canvas');x.width=cn.width;x.height=cn.height;x.getContext('2d').drawImage(cn,0,0);x.sw=cn.style.width;x.sh=cn.style.height;return x};
 CCV.delete(c.id);CCV.set(c.id,{key,th:cp(th),wv:cp(wv)});if(CCV.size>150)CCV.delete(CCV.keys().next().value)}
function drawClipCanvases0(el,c){const m=med(c.mid);if(!m)return;const D=cdur(c),wCss=Math.max(4,D*pps),h=el.clientHeight,th=el.querySelector('.th'),wv=el.querySelector('.wv'),tr=trOf(c.tr),onA=!!tr&&tr.type==='audio',vis=isVis(m)&&!onA;
 const wvH=m.kind==='audio'||onA?h:(hasAud(m)&&tr&&tr.main&&!c.freeze?14:0),thH=vis?h-wvH:0,cw=Math.max(1,Math.min(Math.round(wCss),6000)),f=cw/wCss;
 if(vis&&m.thumbs&&m.thumbs.length&&thH>0){th.width=cw;th.height=thH;th.style.width=wCss+'px';th.style.height=thH+'px';const g=th.getContext('2d'),tile=Math.max(8,thH*(m.w&&m.h?m.w/m.h:16/9));for(let x=0;x<wCss;x+=tile){const s=srcAt(c,Math.min(D,(x+tile/2)/pps));let b=m.thumbs[0];for(const o of m.thumbs)if(Math.abs(o.t-s)<Math.abs(b.t-s))b=o;g.drawImage(b.c,x*f,0,Math.ceil(tile*f)+1,thH)}}else th.style.display='none';
 if(wvH>0&&m.audio){wv.width=cw;wv.height=wvH;wv.style.width=wCss+'px';wv.style.height=wvH+'px';const g=wv.getContext('2d'),{peaks,n,mx}=m.audio,half=wvH/2;g.fillStyle=onA?'rgba(120,230,170,.85)':'rgba(95,227,238,.8)';
  for(let x=0;x<cw;x++){let a=Math.floor(srcAt(c,x/f/pps)*100),b=Math.floor(srcAt(c,Math.min(D,(x+1)/f/pps))*100);if(b<a){const q=a;a=b;b=q}b=Math.max(a+1,b);let pk=0;for(let i=Math.max(0,a);i<b&&i<n;i++)if(peaks[i]>pk)pk=peaks[i];const hh=Math.max(1,pk/mx*(wvH-2)*(c.vol/100));g.fillRect(x,half-hh/2,1,Math.min(wvH,hh))}}else wv.style.display='none'}
function snapT(v,ex){if(!snapOn)return v;const th=9/pps;let b=v,bd=th;const cand=[...markers,t,0];const skip=o=>o===ex||(drag&&drag.grp&&drag.grp.some(g=>g.o===o));for(const o of clips)if(!skip(o))cand.push(o.start,cend(o));for(const L of layers)if(!skip(L)&&!L.full)cand.push(L.start,L.start+L.dur);for(const m of cand){const q=Math.abs(m-v);if(q<bd){bd=q;b=m}}if(b!==v)snapHit=b;return b}
const lx=e=>e.clientX-tlin.getBoundingClientRect().left-HD;
// Перемотка плейхедом: если тянешь к краю таймлайна, он сам едет в ту сторону (чем ближе к краю — тем быстрее)
function edgeLoop(){if(!drag||drag.k!=='seek')return;const R=tlEl.getBoundingClientRect(),x=drag.cx,L0=R.left+HD,Z=Math.min(90,(R.width-HD)/4);let v=0;
 if(x<L0+Z)v=-Math.pow(Math.min(1.6,(L0+Z-x)/Z),2)*22;else if(x>R.right-Z)v=Math.pow(Math.min(1.6,(x-(R.right-Z))/Z),2)*22;
 if(v){const s0=tlEl.scrollLeft;tlEl.scrollLeft=clamp(s0+v,0,Math.max(0,tlEl.scrollWidth-tlEl.clientWidth));if(tlEl.scrollLeft!==s0||x<L0||x>R.right){const nt=snapF(clamp((x-tlin.getBoundingClientRect().left-HD)/pps,0,projDur()));if(Math.abs(nt-t)>1e-6)seek(nt)}}
 requestAnimationFrame(edgeLoop)}
// ----- выделение: одно главное (sel) + набор (msel) для группы -----
const skey=s0=>s0.k+':'+s0.id;
function syncSel(){for(const k of[...msel]){const id=k.slice(2);if(k[0]==='c'?!clipById(id):!layers.some(l=>l.id===id))msel.delete(k)}if(sel&&!(sel.k==='c'?clipById(sel.id):layers.some(l=>l.id===sel.id)))sel=null;if(!sel)msel.clear();else if(!msel.has(skey(sel)))msel=new Set([skey(sel)])}
function selToggle(k,id){const key=k+':'+id;if(msel.has(key)){msel.delete(key);if(sel&&skey(sel)===key){const f=[...msel][0];sel=f?{k:f[0],id:f.slice(2)}:null}}else{msel.add(key);sel={k,id}}}
function selItems(){const cs=[],ls=[];for(const key of msel){const id=key.slice(2);if(key[0]==='c'){const c=clipById(id);if(c)cs.push(c)}else{const L=layers.find(l=>l.id===id);if(L)ls.push(L)}}return{cs,ls}}
const trLocked=c=>{const tr=trOf(c.tr);return!!tr&&!!tr.lock};
function selAll(){msel=new Set();for(const c of clips)if(!trLocked(c))msel.add('c:'+c.id);for(const L of layers)msel.add('l:'+L.id);const f=[...msel][0];sel=f?{k:f[0],id:f.slice(2)}:null;if(sel)msel.add(skey(sel));tl();insp();toast(`Выделено: ${msel.size}`)}
function kdOwner(el){const cb=el.closest('.cl');if(cb){const c=clipById(cb.dataset.c);return c?{o:c,isC:true,st:c.start,dur:cdur(c)}:null}const bar=el.closest('.bar'),L=bar&&layers[+bar.dataset.i];return L?{o:L,isC:false,st:lSt(L),dur:L.full?projDur():L.dur}:null}
tlin.addEventListener('pointerdown',e=>{hideMenu();if(e.button!==0||e.target.closest('.hd'))return;
 const kd=e.target.closest('.kd');if(kd){const w=kdOwner(kd);if(w){const t0=+kd.dataset.kt;sel={k:w.isC?'c':'l',id:w.o.id};msel=new Set([sel.k+':'+w.o.id]);drag={k:'kd',o:w.o,st:w.st,dur:w.dur,t0,cur:t0,ks:keysAtT(w.o,t0),x0:lx(e),mv:false};e.preventDefault();e.stopPropagation();return}}if(e.target.closest('.phh')||e.target.closest('.phg')){drag={k:'seek',cx:e.clientX};pause();e.preventDefault();tl();requestAnimationFrame(edgeLoop);return}const cb=e.target.closest('.cl'),bar=e.target.closest('.bar'),add=e.ctrlKey||e.metaKey||e.shiftKey;
 if(cb||bar){const isC=!!cb,obj=isC?clipById(cb.dataset.c):layers[+bar.dataset.i];if(!obj)return;const k=isC?'c':'l',key=k+':'+obj.id;
  if(add){selToggle(k,obj.id);insp();tl();e.preventDefault();return}
  const wasIn=msel.has(key)&&msel.size>1;if(!msel.has(key)){sel={k,id:obj.id};msel=new Set([key])}else sel={k,id:obj.id};
  if(isC&&trLocked(obj)){insp();tl();toast('Дорожка заблокирована — сними замок слева');return}
  const el=isC?cb:bar,r=el.getBoundingClientRect(),bx=e.clientX-r.left,eg=Math.min(10,r.width/3),edge=bx<eg?'l':bx>r.width-eg?'r':'m';
  if(!isC&&obj.full){obj.full=false;obj.start=0;obj.dur=projDur()}
  let grp=null;if(edge==='m'&&msel.size>1){grp=[];for(const kk of msel){const id=kk.slice(2),o=kk[0]==='c'?clipById(id):layers.find(l=>l.id===id);if(!o||o===obj)continue;if(kk[0]==='c'&&((isMainC(o)&&magnet)||trLocked(o)))continue;if(kk[0]==='l'&&o.full)continue;grp.push({o,s0:o.start})}if(!grp.length)grp=null}
  drag=isC?{k:'c',c:obj,m:edge,x0:lx(e),s:clone(obj),mv:false,tgt:obj.tr,grp,wasIn}:{k:'l',L:obj,m:edge,x0:lx(e),y0:e.clientY,s0:obj.start,d0:obj.dur,mv:false,grp,wasIn,tr:null};insp();tl();e.preventDefault();return}
 const mk=e.target.closest('.mkr');if(mk){const i=+mk.dataset.m;drag={k:'mk',i,v0:markers[i],x0:lx(e),mv:false};e.preventDefault();return}
 if(e.target.closest('.rul')){drag={k:'seek',cx:e.clientX};pause();seek(snapF(lx(e)/pps));tl();requestAnimationFrame(edgeLoop);return}
 drag={k:'box',x0:e.clientX,y0:e.clientY,add,base:new Set(msel),mv:false};e.preventDefault()});
const keyOfEl=el=>el.classList.contains('cl')?'c:'+el.dataset.c:'l:'+(layers[+el.dataset.i]||{}).id;
function moveItems(raw,first,second,group,base){
 const plan=window.miroEdit?.move(raw,first,second,group?.map(item=>item.s0)??[],base);
 const start=plan?.start??Math.max(0,Math.abs(first-raw)<=Math.abs(second-raw)?first:second);
 if(group)group.forEach((item,index)=>{item.o.start=plan?.groupStarts[index]??Math.max(0,item.s0+start-base)});
 return start;
}
addEventListener('pointermove',e=>{if(!drag||drag.k==='crv'||drag.k==='ez')return;snapHit=null;
 if(drag.k==='kd'){const x=lx(e);if(!drag.mv&&Math.abs(x-drag.x0)<3)return;drag.mv=true;const nt=clamp(snapF(drag.st+drag.t0+(x-drag.x0)/pps)-drag.st,0,drag.dur);if(Math.abs(nt-drag.cur)<1e-6)return;
  const arrs=Object.values(drag.o.kf);if(arrs.some(a=>a.some(q=>Math.abs(q.t-nt)<KEPS&&!drag.ks.includes(q))))return;for(const q of drag.ks)q.t=nt;for(const a of arrs)a.sort((p,q)=>p.t-q.t);drag.cur=nt;dirty=true;tl();return}
 if(drag.k==='pv'){const c=drag.c;drag.mv=true;setProp(c,'x',Math.round((drag.vx+(e.clientX-drag.x0)/drag.rw*100)*10)/10,drag.u);setProp(c,'y',Math.round((drag.vy+(e.clientY-drag.y0)/drag.rh*100)*10)/10,drag.u);dirty=true;return}
 if(drag.k==='box'){if(!drag.mv&&Math.hypot(e.clientX-drag.x0,e.clientY-drag.y0)<5)return;drag.mv=true;const R=tlin.getBoundingClientRect(),x1=Math.min(e.clientX,drag.x0),x2=Math.max(e.clientX,drag.x0),y1=Math.min(e.clientY,drag.y0),y2=Math.max(e.clientY,drag.y0);let q=$('#mq');if(!q){q=document.createElement('div');q.id='mq';tlin.appendChild(q)}Object.assign(q.style,{left:(x1-R.left)+'px',top:(y1-R.top)+'px',width:(x2-x1)+'px',height:(y2-y1)+'px'});
  const hit=new Set(drag.add?drag.base:[]);let last=null;for(const el of tlin.querySelectorAll('.cl,.bar')){const r=el.getBoundingClientRect();if(r.right<x1||r.left>x2||r.bottom<y1||r.top>y2)continue;if(el.classList.contains('cl')){const c=clipById(el.dataset.c);if(c&&trLocked(c))continue}const k=keyOfEl(el);hit.add(k);last=k}
  msel=hit;for(const el of tlin.querySelectorAll('.cl,.bar'))el.classList.toggle('sel',hit.has(keyOfEl(el)));if(last)sel={k:last[0],id:last.slice(2)};else if(!hit.size)sel=null;return}
 const x=lx(e);if(drag.k==='seek'){drag.cx=e.clientX;const nt=snapF(clamp(x/pps,0,projDur()));if(Math.abs(nt-t)>1e-6)seek(nt);return}if(drag.k==='mk'){if(!drag.mv&&Math.abs(x-drag.x0)<3)return;drag.mv=true;let v=Math.max(0,drag.v0+(x-drag.x0)/pps);if(snapOn){const th=9/pps;let bd=th;for(const c0 of[t,...clips.flatMap(c=>[c.start,cend(c)])]){if(Math.abs(c0-v)<bd){bd=Math.abs(c0-v);snapHit=c0}}if(snapHit!=null)v=snapHit}markers[drag.i]=Math.round(v*100)/100;tl();return}const dt=(x-drag.x0)/pps;if(Math.abs(x-drag.x0)>2||(drag.k==='l'&&drag.m==='m'&&Math.abs(e.clientY-drag.y0)>5))drag.mv=true;if(!drag.mv)return;
 if(drag.k==='l'){const{L,s0,d0}=drag;if(drag.m==='m'){const el=document.elementFromPoint(e.clientX,e.clientY),rr=el&&el.closest('[data-lr]');if(rr)drag.tr=rr.dataset.lr==='new'?'new':+rr.dataset.lr;else if(el&&el.closest('.rul'))drag.tr='new'}const fq=1/pfps;if(drag.m==='m'){const raw=s0+dt,a=snapT(raw,L),b=snapT(raw+d0,L)-d0,f=snapF(raw);L.start=moveItems(raw,snapHit==null?f:a,snapHit==null?f:b,drag.grp,s0)}else if(drag.m==='l'){let ns=snapT(s0+dt,L);if(snapHit==null)ns=snapF(ns);ns=clamp(ns,0,s0+d0-fq);L.dur=s0+d0-ns;L.start=ns}else{let ne=snapT(s0+d0+dt,L);if(snapHit==null)ne=snapF(ne);ne=Math.max(L.start+fq,ne);L.dur=ne-L.start}dirty=true;tl();return}
 const c=drag.c,s0=drag.s,m=med(c.mid),se=c.speed*(c.curve?cvAvg(c.curve):1),main=isMainC(c);
 if(drag.m==='m'){const raw=s0.start+dt,D=cdur(c),a=snapT(raw,c),b=snapT(raw+D,c)-D;c.start=moveItems(raw,a,b,drag.grp,s0.start);
  if(!drag.grp){const el=document.elementFromPoint(e.clientX,e.clientY),rr=el&&el.closest('[data-tr]');let tg=rr?rr.dataset.tr:drag.tgt;const want=m&&m.kind==='audio'?'audio':'video',tr=trOf(tg);if((tr&&tr.type!==want)||(tr&&tr.lock)||(tg==='newv'&&want!=='video')||(tg==='newa'&&want!=='audio'))tg=drag.tgt;drag.tgt=tg}}
 else{
  const left=drag.m==='l',edge=left?s0.start:cend(s0),delta=snapT(edge+dt,c)-edge;
  const trim=window.miroEdit?.trim(s0,drag.m,delta,m?.kind,m?.dur||s0.out,cdur(s0),se,main&&magnet);
  if(trim)Object.assign(c,trim);
  else if(left){if(c.freeze){c.fd=clamp(s0.fd-delta,.1,60);if(!main||!magnet)c.start=cend(s0)-c.fd}else if(m?.kind==='image'){c.out=clamp(s0.out-delta,.1,3600);if(!main||!magnet)c.start=cend(s0)-c.out}else{c.in=clamp(s0.in+delta*se,0,s0.out-.05*se);if(!main||!magnet)c.start=s0.start+(c.in-s0.in)/se}}
  else if(c.freeze)c.fd=clamp(s0.fd+delta,.1,60);else if(m?.kind==='image')c.out=clamp(s0.out+delta,.1,3600);else c.out=clamp(s0.out+delta*se,s0.in+.05*se,m?.dur||s0.out);
 }
 if(main&&drag.m!=='m')compact();dirty=true;tl()});
addEventListener('pointerup',()=>{if(!drag)return;const d=drag;drag=null;snapHit=null;
 if(d.k==='crv'||d.k==='ez'){push();tl();insp();return}
 if(d.k==='kd'){if(d.mv){push();toast('Ключ сдвинут на '+fmtS(d.cur))}else{pause();seek(d.st+d.t0)}tl();insp();return}
 if(d.k==='pv'){if(d.mv){push();insp()}return}
 if(d.k==='mk'){if(d.mv){const v=markers[d.i];markers.sort((a,b)=>a-b);userMarked=true;push();tl()}else{pause();seek(markers[d.i])}return}
 if(d.k==='seek'){tl();return}
 if(d.k==='box'){const q=$('#mq');if(q)q.remove();if(!d.mv){if(!d.add){sel=null;msel=new Set()}pause();seek(snapF((d.x0-tlin.getBoundingClientRect().left-HD)/pps))}tl();insp();return}
 if(d.k==='l'){if(d.mv&&d.tr!=null&&d.tr!==d.L.row){const L=d.L,ls=[L];for(const kk of msel)if(kk[0]==='l'){const o=layers.find(x=>x.id===kk.slice(2));if(o&&o!==L)ls.push(o)}
   if(ls.length===1){if(d.tr==='new')L.row=Math.max(...layers.map(o=>o.row))+1;else{L.row=d.tr;if(!rowFree(L.row,L))L.row=d.tr+.5}}
   else{// группа: двигаем все выбранные эффекты вверх/вниз вместе, сохраняя порядок рядов
    const top=Math.max(...layers.map(o=>o.row)),mn=Math.min(...ls.map(o=>o.row)),dl=d.tr==='new'?top+1-mn:d.tr-L.row,rows=ls.map(o=>Math.max(0,o.row+dl)),others=layers.filter(o=>!ls.includes(o));
    const hit=ls.some((o,i)=>others.some(q=>q.row===rows[i]&&lOver(q,o)));ls.forEach((o,i)=>o.row=rows[i]+(hit?.5:0))}}if(d.mv)push();else if(d.wasIn)msel=new Set(['l:'+d.L.id]);tl();insp();return}
 if(d.k==='c'&&d.mv){const c=d.c;if(!d.grp&&d.m==='m'&&d.tgt!==c.tr){if(d.tgt==='newv'||d.tgt==='newa')c.tr=newTrack(d.tgt==='newv'?'video':'audio').id;else if(trOf(d.tgt))c.tr=d.tgt}const tr=trOf(c.tr);
  if(tr&&!tr.main&&overlaps(tr.id,c.start,cend(c),c))c.tr=newTrack(tr.type).id;
  if(tr&&tr.main&&!magnet&&overlaps(tr.id,c.start,cend(c),c)){Object.assign(c,{start:d.s.start,in:d.s.in,out:d.s.out,fd:d.s.fd});toast('Здесь занято — клип вернулся на место (включи магнит, чтобы клипы раздвигались)')}
  if(d.grp)for(const g of d.grp){const o=g.o;if(o.tr&&trOf(o.tr)&&!trOf(o.tr).main&&overlaps(o.tr,o.start,cend(o),o))o.tr=newTrack(trOf(o.tr).type).id}
  compact();cleanTracks();push();tl();insp()}
 else if(d.k==='c'){if(d.wasIn)msel=new Set(['c:'+d.c.id]);tl();insp()}});
tlin.addEventListener('click',e=>{const b=e.target.closest('[data-eyer]');if(b){const r=+b.dataset.eyer,ls=layers.filter(L=>L.row===r),v=!ls.some(L=>L.on);for(const L of ls)L.on=v;push();tl();insp();dirty=true;return}const th=e.target.closest('[data-th]');if(th){const tr=trOf(th.dataset.th);tr.hide=!tr.hide;push();tl();dirty=true;return}const tm=e.target.closest('[data-tm]');if(tm){const tr=trOf(tm.dataset.tm);tr.mute=!tr.mute;push();tl();toast(tr.mute?'Звук дорожки выключен':'Звук дорожки включён');return}const tk=e.target.closest('[data-tl]');if(tk){const tr=trOf(tk.dataset.tl);tr.lock=!tr.lock;if(tr.lock)for(const c of clips)if(c.tr===tr.id)msel.delete('c:'+c.id);push();tl();insp();toast(tr.lock?'Дорожка заблокирована':'Дорожка разблокирована')}});
tlin.addEventListener('dblclick',e=>{const m=e.target.closest('.mkr');if(!m)return;markers.splice(+m.dataset.m,1);userMarked=true;push();tl()});
// колесо: Ctrl — масштаб вокруг курсора, Shift — прокрутка вбок
tlEl.addEventListener('wheel',e=>{if(!e.ctrlKey&&!e.metaKey&&!e.shiftKey&&e.target.closest('.rul')){e.preventDefault();pause();seek(snapF(t)+(e.deltaY>0?1:-1)/pfps);return}if(e.ctrlKey||e.metaKey){e.preventDefault();const R=tlEl.getBoundingClientRect(),off=e.clientX-R.left-HD,time=(off+tlEl.scrollLeft)/pps;setZoom(pps*(e.deltaY<0?1.15:1/1.15));tlEl.scrollLeft=Math.max(0,time*pps-off)}else if(e.shiftKey&&!e.deltaX){e.preventDefault();tlEl.scrollLeft+=e.deltaY}},{passive:false});
// ----- копировать / вставить -----
function removeTimelineItems(selectedClips,selectedLayers){
 const plan=window.miroEdit?.remove(clips,layers,selectedClips,selectedLayers,trLocked);
 const removed=plan?.removedClips??selectedClips.filter(c=>!trLocked(c));
 const effects=plan?.removedLayers??selectedLayers;
 if(plan){clips=plan.clips;layers=plan.layers}
 else{clips=clips.filter(c=>!removed.includes(c));layers=layers.filter(L=>!effects.includes(L))}
 for(const clip of removed)dropEl(clip.id);
 return removed.length+effects.length;
}
function copySel(cut){
 const{cs,ls}=selItems(),board=window.miroEdit?.clipboard(cs,ls,trOf),allowed=cs.filter(c=>!trLocked(c));
 if(board===null||(!allowed.length&&!ls.length)){toast('Нечего копировать — выдели клип или эффект');return}
 clipBoard=board??{base:Math.min(...allowed.map(c=>c.start),...ls.map(L=>L.full?0:L.start)),cs:allowed.map(c=>({c:clone(c),main:isMainC(c),type:trOf(c.tr).type,tr:c.tr})),ls:ls.map(L=>clone(L))};
 if(cut){removeTimelineItems(allowed,ls);sel=null;msel=new Set();compact();cleanTracks();push();tl();insp();dirty=true}
 toast((cut?'Вырезано':'Скопировано')+`: ${clipBoard.cs.length+clipBoard.ls.length}`);return true;
}
function finishPaste(nw){
 msel=new Set(nw);const f=nw.at(-1);sel=f?{k:f[0],id:f.slice(2)}:null;
 if(sel)msel.add(skey(sel));push();tl();insp();dirty=true;toast(`Вставлено: ${nw.length}`);
}
function pasteAt(at){if(!clipBoard){toast('Буфер пуст — сначала скопируй (Ctrl+C)');return}const nw=[];const off=x=>Math.max(0,at+(x-clipBoard.base));
 const plan=window.miroEdit?.paste(clips,tracks,clipBoard,at,magnet,cdur);
 if(plan){
  for(const {source,start} of plan.layers){const L=clone(source);L.id=uid();if(!L.full)L.start=start;layers.push(L);nw.push('l:'+L.id)}
  for(const [index,item] of plan.clips.entries()){
   const tr=item.track??newTrack(item.source.type);
   const c={...clone(item.source.c),id:uid(),start:item.start,tr:tr.id};
   clips.push(c);nw.push('c:'+c.id);
   if(plan.compact&&index+1===plan.mainCount)compact();
  }
  finishPaste(nw);return;
 }
 for(const l of clipBoard.ls){const L=clone(l);L.id=uid();if(!L.full)L.start=off(l.start);layers.push(L);nw.push('l:'+L.id)}
 const main=mainTr(),mains=clipBoard.cs.filter(x=>x.main).sort((a,b)=>a.c.start-b.c.start);
 if(mains.length){if(magnet){let pos=0;for(const x of clips.filter(x=>x.tr===main.id).sort((a,b)=>a.start-b.start))if(at>x.start+cdur(x)/2)pos=cend(x);mains.forEach((x,i)=>{const n=clone(x.c);n.id=uid();n.tr=main.id;n.start=pos-.0005+i*1e-5;clips.push(n);nw.push('c:'+n.id)});compact()}
  else for(const x of mains){const n=clone(x.c);n.id=uid();n.tr=main.id;n.start=off(x.c.start);if(overlaps(main.id,n.start,cend(n))){let e2=0;for(const y of clips)if(y.tr===main.id)e2=Math.max(e2,cend(y));n.start=e2}clips.push(n);nw.push('c:'+n.id)}}
 for(const x of clipBoard.cs.filter(x=>!x.main)){const n=clone(x.c);n.id=uid();n.start=off(x.c.start);let tr=trOf(x.tr);if(!tr||tr.type!==x.type||tr.lock||overlaps(tr.id,n.start,cend(n)))tr=newTrack(x.type);n.tr=tr.id;clips.push(n);nw.push('c:'+n.id)}
 finishPaste(nw)}
function toggleMute(){const c=selClip();if(!c)return;c.mute=!c.mute;push();tl();insp();toast(c.mute?'Звук клипа выключен':'Звук клипа включён')}
function clipEdges(){const s0=new Set([0]);for(const c of clips){s0.add(+c.start.toFixed(3));s0.add(+cend(c).toFixed(3))}return[...s0].sort((a,b)=>a-b)}
function jumpCut(d){const E=clipEdges(),x=d>0?E.find(v=>v>t+.005):[...E].reverse().find(v=>v<t-.005);if(x==null)return;pause();seek(x)}
function jumpMark(d){const x=d>0?markers.find(v=>v>t+.005):[...markers].reverse().find(v=>v<t-.005);if(x==null){toast('Меток дальше нет');return}pause();seek(x)}
function toggleSnap(){snapOn=!snapOn;updTools();toast(snapOn?'Прилипание включено':'Прилипание выключено')}
function toggleMagnet(){magnet=!magnet;if(magnet)compact();push();tl();updTools();toast(magnet?'Магнит основной дорожки включён — клипы встык':'Магнит выключен — клипы на основной дорожке ставятся свободно')}
function clearMarkers(){if(!markers.length){toast('Флажков нет');return}const n=markers.length;markers=[];userMarked=true;push();tl();insp();toast(`Убрано флажков: ${n} — Ctrl+Z вернёт`)}
// ----- контекстное меню (правый клик) -----
const cmenu=document.createElement('div');cmenu.className='cmenu';cmenu.hidden=true;document.body.appendChild(cmenu);
function hideMenu(){cmenu.hidden=true}
function showMenu(x,y,list){cmenu.innerHTML=list.map(it=>it==='-'?'<hr>':`<button data-ma="${it[0]}"${it[2]===false?' disabled':''}><span>${esc(it[1])}</span><kbd>${esc(keyHint(it[0]))}</kbd></button>`).join('');cmenu.hidden=false;const r=cmenu.getBoundingClientRect();cmenu.style.left=Math.max(4,Math.min(x,innerWidth-r.width-6))+'px';cmenu.style.top=Math.max(4,Math.min(y,innerHeight-r.height-6))+'px'}
let menuKd=null;
tlin.addEventListener('contextmenu',e=>{e.preventDefault();const kd0=e.target.closest('.kd');if(kd0){const w=kdOwner(kd0);if(w){menuKd={o:w.o,tt:+kd0.dataset.kt,st:w.st};sel={k:w.isC?'c':'l',id:w.o.id};msel=new Set([sel.k+':'+w.o.id]);const cur=(keysAtT(w.o,menuKd.tt)[0]||{}).e||'smooth';
  showMenu(e.clientX,e.clientY,[['kdGo','Перейти к ключу'],'-',...CCE.slice(1).map(([id,n])=>['ez:'+id,(id===cur?'● ':'')+'Пресет: '+n]),'-',...EZQ.map(([id,n])=>['ez:'+id,(id===cur?'● ':'')+'Кривая: '+n]),['ezMore','Все кривые и свой график…'],'-',['kdDel','Удалить ключ']]);return}}
 const cb=e.target.closest('.cl'),bar=e.target.closest('.bar'),mk=e.target.closest('.mkr'),onRul=!!e.target.closest('.rul');menuAt=Math.max(0,lx(e)/pps);
 if(mk){menuMk=+mk.dataset.m;showMenu(e.clientX,e.clientY,[['mkGo','Перейти к этому флажку'],['mkDel','Удалить этот флажок'],'-',['unmark',`Убрать все флажки на таймлайне (${markers.length})`],'-',['mkPrev','К предыдущему флажку'],['mkNext','К следующему флажку']]);return}
 if(onRul&&!cb&&!bar){showMenu(e.clientX,e.clientY,[['markHere','Поставить флажок здесь'],['unmark',`Убрать все флажки на таймлайне (${markers.length})`,markers.length>0],'-',['scAll','Флажки на смены кадров (все клипы)'],['cutsMk','Флажки на склейки'],['beats','Флажки по битам музыки'],'-',['pcAll','Предобработка всего проекта'],['pcClr','Сбросить предобработку',PC.fr.size>0]]);return}
 if(cb||bar){const k=cb?'c':'l',id=cb?cb.dataset.c:layers[+bar.dataset.i].id;if(!msel.has(k+':'+id)){sel={k,id};msel=new Set([k+':'+id])}else sel={k,id};insp();tl()}
 let list;if(cb){const c=clipById(cb.dataset.c),m=med(c.mid),vid=!!m&&m.kind==='video'&&!onATr(c)&&!m.missing;list=[['split','Разрезать на плейхеде'],['copy','Копировать'],['cut','Вырезать'],['paste','Вставить на плейхед',!!clipBoard],['dup','Дублировать'],['del','Удалить'],'-',['freeze','Стоп-кадр на плейхеде',vid&&!c.freeze],['detach','Отделить звук',vid&&hasAud(m)&&!c.mute],['xAudio','Извлечь звук в файл (WAV) и в медиа',vid&&m.audio!==false],['mute',c.mute?'Включить звук клипа':'Выключить звук клипа',!!m&&m.kind!=='image'],'-',['scSel','Флажки на смены кадров в клипе',vid],['scCut','Нарезать основную дорожку по сменам кадров',vid&&isMainC(c)],['preset0','Пресет Удар-шейк на этот клип',isVis(m)&&!onATr(c)],'-',['pcSel','Предобработка',!onATr(c)],'-',['mkComp','Создать сборный клип из выделенного'],['unComp','Разобрать сборный клип',!!m&&m.kind==='comp']]}
 else if(bar)list=[['lup','Слой выше (поверх других)'],['ldown','Слой ниже'],'-',['split','Разрезать на плейхеде'],['copy','Копировать'],['cut','Вырезать'],['paste','Вставить на плейхед',!!clipBoard],['dup','Дублировать'],['del','Удалить'],'-',['lbeats','Скопировать на все метки',markers.length>0],'-',['pcSel','Предобработка'],'-',['fxSave','Сохранить в мои пресеты'],['mkComp','Создать сборный клип из выделенного',selItems().cs.length>0]];
 else list=[['paste','Вставить на плейхед',!!clipBoard],['markHere','Поставить флажок здесь'],['selAll','Выделить всё'],'-',['scAll','Флажки на смены кадров (все клипы)'],['cutsMk','Флажки на склейки'],['beats','Флажки по битам музыки'],['unmark',`Убрать все флажки на таймлайне (${markers.length})`,markers.length>0],'-',['pcAll','Предобработка всего проекта'],['pcClr','Сбросить предобработку',PC.fr.size>0]];
 showMenu(e.clientX,e.clientY,list)});
cmenu.addEventListener('click',e=>{const b=e.target.closest('[data-ma]');if(!b||b.disabled)return;hideMenu();const id=b.dataset.ma;
 if(menuKd&&(id.startsWith('ez:')||id==='ezMore'||id==='kdGo'||id==='kdDel')){const M=menuKd;if(id.startsWith('ez:')){setEase(M.o,M.tt,id.slice(3));push();tl();insp();dirty=true;toast('Кривая: '+EASEN[id.slice(3)]);return}
  if(id==='kdDel'){for(const k in M.o.kf){const a=M.o.kf[k],i=a.findIndex(q=>Math.abs(q.t-M.tt)<KEPS);if(i<0)continue;const v=a[i].v;a.splice(i,1);if(!a.length){if(M.o.mid){if(k==='vol')M.o.vol=Math.round(v);else M.o.tf[k]=v}else{if(k==='mix')M.o.mix=v;else M.o.p[k]=v;delete M.o.kf[k]}}}push();tl();insp();dirty=true;return}
  pause();seek(M.st+M.tt);if(id==='ezMore'&&M.o.mid)insTab='video';insp();return}if(id==='markHere'){const m=Math.round(menuAt*100)/100;if(!markers.some(x=>Math.abs(x-m)<.03)){markers.push(m);markers.sort((a,b)=>a-b);userMarked=true;push();tl()}return}if(id==='preset0'){const c=selClip();if(c)addFromCatalog(presetItems()[0],'fx',c.start+.001);return}if(id==='xAudio'){const c=selClip();if(c)extractAudio(med(c.mid));return}if(id==='mxAudio'){extractAudio(med(menuMed));return}if(id==='lbeats'){layerAct('beats');return}if(id==='lup'||id==='ldown'){layerAct(id==='lup'?'up':'down');return}if(id==='mkDel'){markers.splice(menuMk,1);userMarked=true;push();tl();return}if(id==='mkGo'){pause();seek(markers[menuMk]);return}if(id==='mkPrev'||id==='mkNext'){runAction(id==='mkPrev'?'prevMark':'nextMark');return}runAction(id)});
addEventListener('pointerdown',e=>{if(!cmenu.hidden&&!e.target.closest('.cmenu'))hideMenu()},true);
addEventListener('blur',hideMenu);
tlin.addEventListener('dragover',e=>{e.preventDefault();e.dataTransfer.dropEffect='copy'});
tlin.addEventListener('drop',e=>{e.preventDefault();e.stopPropagation();$('#stage').classList.remove('dragging');const rr=e.target.closest('[data-tr]'),at=Math.max(0,lx(e)/pps),tgt=rr?rr.dataset.tr:null;
 if(e.dataTransfer.files&&e.dataTransfer.files.length){if(!IS_TAURI)importFiles([...e.dataTransfer.files],{at,tgt});return}const d=e.dataTransfer.getData('text/plain');if(!d.startsWith('shaker-media:'))return;const m=med(d.slice(13));if(!m)return;ensureCtx();const c=placeMedia(m,tgt,at);if(c){sel={k:'c',id:c.id};if(aspect==='orig')setSize();push();tl();insp();dirty=true}});

// ===== Панель инструментов таймлайна =====
const TB=[['split','Разрезать','split'],['del','Удалить','del'],['dup','Дублировать','dup'],['freeze','Стоп-кадр','freeze'],['detach','Отделить звук','detach'],'|',['undo','Отменить','undo'],['redo','Повторить','redo'],'|',['mark','Флажок на плейхед','marker'],['scene','Флажки на смены кадров','scAll'],['wand','Найти биты по звуку','beats'],['unmark','Убрать все флажки','unmark'],'|',['mag','Прилипание','snap'],['link','Магнит основной дорожки (клипы встык)','magnet']];
function buildTbar(){$('#tbar').innerHTML=TB.map(b=>{if(b==='|')return'<span class="sep"></span>';const h=keyHint(b[2]),tt=b[1]+(h?` (${h})`:'');return`<button class="ib" data-tb="${b[0]}" title="${esc(tt)}" aria-label="${esc(b[1])}">${ic(b[0])}</button>`}).join('')+`<span class="sp"></span><button class="ib" data-tb="zout" title="Отдалить (${esc(keyHint('zoomOut'))})">${ic('zout')}</button><input type="range" id="zoom" min="4" max="2400" value="${pps}" aria-label="Масштаб таймлайна"><button class="ib" data-tb="zin" title="Приблизить (${esc(keyHint('zoomIn'))}), Ctrl+колесо — у курсора">${ic('zin')}</button><button class="ib" data-tb="fit" title="Вписать (${esc(keyHint('fit'))})">${ic('fit')}</button>`;updTools()}
$('#tbar').onclick=e=>{const b=e.target.closest('[data-tb]');if(!b||b.disabled)return;const a=b.dataset.tb;if(['split','del','dup','freeze','detach'].includes(a))op(a);else if(a==='undo')undo();else if(a==='redo')redo();else if(a==='mark')addMarker();else if(a==='unmark')clearMarkers();else if(a==='wand')findBeats();else if(a==='scene')sceneMarkers(selClip()?'sel':'all');else if(a==='mag')toggleSnap();else if(a==='link')toggleMagnet();else if(a==='zin')setZoom(pps*1.4);else if(a==='zout')setZoom(pps/1.4);else if(a==='fit')fitZoom()};
function updTools(){const q=k=>$(`[data-tb="${k}"]`);if(!q('split'))return;const c=clipUnder(t),L=selLayer(),sc0=selClip();q('split').disabled=!(c||(L&&t>L.start&&t<L.start+L.dur));q('del').disabled=q('dup').disabled=!(sc0||L);q('freeze').disabled=!(c&&!c.freeze&&!onATr(c)&&isVis(med(c.mid))&&med(c.mid).kind!=='image');q('detach').disabled=!(sc0&&!onATr(sc0)&&med(sc0.mid)&&med(sc0.mid).kind==='video'&&hasAud(med(sc0.mid))&&!sc0.mute);q('undo').disabled=hi<=0;q('redo').disabled=hi>=hist.length-1;q('mag').classList.toggle('on',snapOn);q('link').classList.toggle('on',magnet);q('scene').disabled=sceneBusy;q('del').disabled=q('dup').disabled=!(sc0||L||msel.size)}
function setZoom(v){pps=clamp(v,4,2400);const z=$('#zoom');if(z)z.value=pps;tl()}
function fitZoom(){setZoom((tlEl.clientWidth-HD-30)/(projDur()+1))}
$('#tbar').addEventListener('input',e=>{if(e.target.id==='zoom'){pps=+e.target.value;tl()}});
function addMarker(){const m=Math.round(t*100)/100;if(markers.some(x=>Math.abs(x-m)<.03))return;markers.push(m);markers.sort((a,b)=>a-b);userMarked=true;push();tl()}

// ===== Операции с клипами и слоями =====
function op(a){if((a==='del'||a==='dup')&&msel.size>1){if(a==='dup'){const{cs,ls}=selItems();if(!copySel(false))return;const end=Math.max(...cs.map(cend),...ls.map(L=>L.full?0:L.start+L.dur));pasteAt(end);return}const{cs,ls}=selItems(),n=removeTimelineItems(cs,ls);if(!n)return;sel=null;msel=new Set();compact();cleanTracks();push();tl();insp();dirty=true;toast(`Удалено: ${n}`);return}
 const L=selLayer();if(L){layerAct(a==='del'?'del':a==='dup'?'dup':a==='split'?'split':'');return}
 const s=selClip(),c=a==='split'||a==='freeze'?clipUnder(t):s;if(!c){if(a==='split')toast('Под плейхедом нет клипа');return}if(trLocked(c)){toast('Дорожка заблокирована');return}const m=med(c.mid);
 if(a==='detach'&&IS_TAURI&&m?.kind==='video'&&m.audio===null&&!m.missing&&!onATr(c)){
  const project=projId;toast('Анализируем звук…');analyze(m).then(audio=>{if(audio!==null&&project===projId&&selClip()===c&&!c.mute)op(a)},()=>toast('Не удалось обработать звук'));return}
 if(a==='split'){const n=splitClip(c,t);if(!n)return;sel={k:'c',id:n.id}}
 else if(a==='del'){removeTimelineItems([c],[]);sel=null;compact();cleanTracks()}
 else if(a==='dup'){
  const n=clone(c);n.id=uid();const main=isMainC(c),plan=window.miroEdit?.duplicate(c,clips,main,magnet,cdur);
  if(plan){
   n.start=plan.start;
   if(plan.mode==='insert'){clips.splice(clips.indexOf(c)+1,0,n);compact()}
   else{if(plan.mode==='newTrack')n.tr=newTrack(trOf(c.tr).type).id;clips.push(n)}
  }else if(main&&!magnet){n.start=cend(c);if(overlaps(c.tr,n.start,cend(n),n)){let end=0;for(const y of clips)if(y.tr===c.tr)end=Math.max(end,cend(y));n.start=end}clips.push(n)}
  else if(main){n.start=c.start+.0005;clips.splice(clips.indexOf(c)+1,0,n);compact()}
  else{n.start=cend(c);clips.push(n);if(overlaps(n.tr,n.start,cend(n),n))n.tr=newTrack(trOf(c.tr).type).id}
  sel={k:'c',id:n.id};
 }
 else if(a==='freeze'){
  if(!isVis(m)||m.kind==='image'||onATr(c)||c.freeze){toast('Выбери движущийся кадр видеоклипа');return}
  const main=isMainC(c),plan=window.miroEdit?.freeze(c,t,clips,main,magnet,cdur,1/pfps);
  const u=t-c.start,sourceTime=srcAt(c,plan?.sourceLocal??u),fr=mkClip(m,c.tr,t,main);
  Object.assign(fr,{freeze:true,fd:2,in:sourceTime,out:sourceTime+.05,fit:c.fit,blend:c.blend,tf:clone(c.tf)});
  if(plan){
   const right=plan.split?splitClip(c,t):null;if(plan.split&&!right)return;
   fr.start=plan.start;
   if(main&&magnet)clips.splice(clips.indexOf(c)+Number(plan.insertAfter),0,fr);
   else{for(const item of plan.shifts)item.clip.start=item.start;if(right&&plan.rightStart!=null)right.start=plan.rightStart;clips.push(fr)}
  }else{
   let left=c;if(u>.03&&u<cdur(c)-.03)splitClip(c,t);else if(u<=.03)left=null;
   fr.start=left?t-.0002:c.start-.0002;
   if(main&&magnet)clips.splice(clips.indexOf(left||c)+(left?1:0),0,fr);
   else{for(const item of clips)if(item.tr===c.tr&&item.start>=t-.001)item.start+=2;clips.push(fr)}
  }
  compact();sel={k:'c',id:fr.id};toast('Стоп-кадр 2 с — длину можно тянуть за край');
 }
 else if(a==='detach'){if(!hasAud(m)||m.kind!=='video'||onATr(c)){toast('В клипе нет звука');return}const n=clone(c);n.id=uid();n.kf={x:[],y:[],s:[],r:[],o:[],vol:[]};n.ain={t:'none',d:.5};n.aout={t:'none',d:.5};n.mute=false;let tr=window.miroEdit?.detach(c,clips,tracks,cdur);if(tr===undefined)tr=tracks.find(x=>x.type==='audio'&&!x.lock&&!overlaps(x.id,c.start,cend(c)));if(!tr)tr=newTrack('audio');n.tr=tr.id;clips.push(n);c.mute=true;sel={k:'c',id:n.id};toast('Звук отделён на аудиодорожку')}
 else if(a==='trimL'||a==='trimR'){const n=splitClip(c,t);if(!n)return;const rm=a==='trimL'?c:n;removeTimelineItems([rm],[]);if(a==='trimL'&&!isMainC(n))n.start=c.start;sel={k:'c',id:(a==='trimL'?n:c).id};compact();if(a==='trimL')seek(n.start)}
 push();tl();insp();dirty=true}
function lkAct(L,ds){const u=lkU(L);L.kf=L.kf||{};const tog=(k,force)=>{const a=L.kf[k]||(L.kf[k]=[]),i=a.findIndex(q=>Math.abs(q.t-u)<KEPS);if(i>=0&&force!==true){const v=kfAt(a,u,0);a.splice(i,1);if(!a.length){if(k==='mix')L.mix=v;else L.p[k]=v;delete L.kf[k]}}else if(i<0)kfSet(a,u,lkv(L,k,u))};
 if(ds.lk)tog(ds.lk);else if('lkall' in ds){const ks=lkKeys(L),allOn=ks.every(k=>(L.kf[k]||[]).some(q=>Math.abs(q.t-u)<KEPS));for(const k of ks)allOn?tog(k):tog(k,true)}
 else if(ds.lkn){const dir=+ds.lkn,ts=[...new Set(Object.values(L.kf).flatMap(a=>a.map(q=>q.t)))].sort((a,b)=>a-b),n=dir>0?ts.find(x=>x>u+KEPS):[...ts].reverse().find(x=>x<u-KEPS);if(n==null){toast(dir>0?'Дальше ключей нет':'Раньше ключей нет');return}pause();seek(lSt(L)+n);return}
 else if('lkclr' in ds){for(const k in L.kf){const v=kfAt(L.kf[k],u,0);if(k==='mix')L.mix=v;else L.p[k]=v}L.kf={}}
 push();insp();tl();dirty=true}
// ===== Сборный клип (как «Создать составной клип» в CapCut) =====
function makeComp(){const{cs,ls}=selItems(),mt=mainTr(),plan=window.miroEdit?.compound?.(clips,cs,ls,mt?.id,cdur,trLocked);
 const C0=plan?.clips.map(item=>item.source)??cs.filter(c=>!trLocked(c));
 if(!C0.length){toast('Выдели клипы (Ctrl+клик или рамкой) — из них соберётся сборный клип');return}
 const L0=plan?.layers.map(item=>item.source)??ls.filter(L=>!L.full);
 const t0=plan?.start??Math.min(...C0.map(c=>c.start),...L0.map(L=>L.start)),t1=plan?.end??Math.max(...C0.map(cend),...L0.map(L=>L.start+L.dur));
 if(!plan&&mt&&C0.some(c=>c.tr===mt.id))for(const c of clips)if(c.tr===mt.id&&!C0.includes(c)&&c.start>=t0-1e-3&&cend(c)<=t1+1e-3)C0.push(c);
 const usedTr=tracks.filter(tr=>C0.some(c=>c.tr===tr.id)),ntr=usedTr.map(tr=>Object.assign(clone(tr),{id:uid(),lock:false})),map=Object.fromEntries(usedTr.map((tr,i)=>[tr.id,ntr[i].id]));
 const ncl=C0.map((c,index)=>Object.assign(clone(c),{start:plan?.clips[index].start??c.start-t0,tr:map[c.tr]})),nly=L0.map((L,index)=>Object.assign(clone(L),{start:plan?.layers[index].start??L.start-t0}));
 const onMain=!!mt&&C0.some(c=>c.tr===mt.id),vt=usedTr.filter(x=>x.type==='video'),topTr=onMain?mt:(vt.length?vt[vt.length-1]:mt);
 let k=1;while([...comps.values()].some(x=>x.name==='Сборный клип '+k))k++;
 const id='cmp_'+uid(),m={id,kind:'comp',name:'Сборный клип '+k,dur:Math.max(.05,t1-t0),comp:{tracks:ntr,clips:ncl,layers:nly},thumbs:[]};comps.set(id,m);
 removeTimelineItems(C0,L0);
 const n=mkClip(m,topTr.id,t0,onMain);n.tf.s=100;n.fit='cover';n.out=m.dur;if(!onMain&&overlaps(n.tr,t0,t1,n))n.tr=newTrack('video').id;
 clips.push(n);sel={k:'c',id:n.id};msel=new Set(['c:'+n.id]);compact();cleanTracks();push();tl();insp();dirty=true;toast(`«${m.name}»: клипов ${ncl.length}${nly.length?', эффектов '+nly.length:''}. Разобрать — правый клик по клипу`)}
function unComp(){const c=selClip();const m=c&&med(c.mid);if(!m||m.kind!=='comp'){toast('Выдели сборный клип');return}
 if(trLocked(c)){toast('Дорожка заблокирована');return}
 const plan=window.miroEdit?.expandCompound?.(c,m.comp.clips,m.comp.layers,cdur);
 const off=c.start-c.in,a=c.start,b=cend(c),isM=isMainC(c),trm={};removeTimelineItems([c],[]);const added=[];
 const children=plan?.clips??m.comp.clips.map(source=>({source,start:source.start+off})).filter(item=>item.start+cdur(item.source)>a+1e-3&&item.start<b-1e-3);
 for(const {source:n0,start} of children){const n=clone(n0);n.id=uid();n.start=start;
  if(!trm[n0.tr]){const src=m.comp.tracks.find(x=>x.id===n0.tr);trm[n0.tr]=src&&src.main&&isM?c.tr:newTrack(src?src.type:'video').id}n.tr=trm[n0.tr];clips.push(n);added.push(n)}
 const r0=layers.length?Math.max(...layers.map(o=>Number.isFinite(o.row)?o.row:0)):0;
 const effects=plan?.layers??m.comp.layers.map(source=>({source,start:source.start+off}));
 effects.forEach(({source:L0,start},i)=>{const L=clone(L0);L.id=uid();L.start=start;L.row=r0+1+(Number.isFinite(L0.row)?L0.row:i);layers.push(L)});
 msel=new Set(added.map(x=>'c:'+x.id));sel=added[0]?{k:'c',id:added[0].id}:null;compact();cleanTracks();push();tl();insp();dirty=true;toast('Сборный клип разобран')}
// ===== Мои пресеты из эффектов =====
let fxPresets=[];try{fxPresets=(JSON.parse(localStorage.getItem('shaker:fxpresets')||'[]')||[]).filter(p=>p&&Array.isArray(p.layers)).map(p=>({id:String(p.id||uid()),name:String(p.name||'Пресет').slice(0,40),layers:parseLayers(p.layers).map((L,i)=>Object.assign(L,{rel:Math.max(0,+p.layers[i].rel||0)}))})).filter(p=>p.layers.length)}catch(e){fxPresets=[]}
const saveFxPresets=()=>{try{localStorage.setItem('shaker:fxpresets',JSON.stringify(fxPresets))}catch(e){toast('Не хватает места для пресетов')}};
const fxpItems=()=>fxPresets.map((p,i)=>({n:p.name,c:'mine',fxp:i,list:p.layers.map(L=>[L.type,L.p,L.dur,L.e,L.rel])}));
function saveFxPreset(){let{ls}=selItems();if(!ls.length){const L=selLayer();if(L)ls=[L]}if(!ls.length){toast('Выдели эффекты на таймлайне (Ctrl+клик или рамкой) — из них получится пресет');return}
 const def='Мой пресет '+(fxPresets.length+1);
 modal('Сохранить пресет',`<label class="f"><span>Название</span><input type="text" id="fpn" value="${esc(def)}" maxlength="40"></label><p class="mu" style="margin:0">Эффектов: ${ls.length}. Сохранятся все настройки, ромбы и кривые, порядок слоёв и расстановка по времени. Пресет появится во вкладке «Пресеты → Мои».</p>`,[['Отмена',closeM],['Сохранить',()=>{
  const name=($('#fpn').value||def).trim().slice(0,40)||def,ord=ls.slice().sort((a,b)=>(a.row||0)-(b.row||0)),base=Math.min(...ord.map(L=>L.full?0:L.start));
  fxPresets.push({id:uid(),name,layers:ord.map((L,i)=>Object.assign(clone(L),{rel:(L.full?0:L.start)-base,row:i}))});saveFxPresets();closeM();if(tab==='pre')renderGrid();toast(`Пресет «${name}» сохранён — вкладка «Пресеты → Мои»`)},'acc']]);
 setTimeout(()=>{const x=$('#fpn');if(x){x.focus();x.select()}},50)}
function applyFxPreset(p,at){const r0=layers.length?Math.max(...layers.map(o=>Number.isFinite(o.row)?o.row:0)):0;let last=null;
 for(const S of p.layers){const L=clone(S);delete L.rel;L.id=uid();L.seed=Math.round(Math.random()*1000)/10;if(L.full){L.start=0}else L.start=Math.max(0,at+S.rel);L.row=r0+1+(S.row||0);layers.push(L);last=L}
 if(last){sel={k:'l',id:last.id};msel=new Set(p.layers.length>1?layers.slice(-p.layers.length).map(L=>'l:'+L.id):['l:'+last.id])}push();tl();insp();dirty=true}
function fxNudge(side,n){const L=selLayer();if(!L||L.full)return;const fq=1/pfps;if(side==='r'){L.dur=Math.max(fq,snapF(L.start+L.dur+n*fq)-L.start)}else{const e2=L.start+L.dur,ns=clamp(snapF(L.start+n*fq),0,e2-fq);L.start=ns;L.dur=e2-ns}dirty=true;push();tl();insp();toast((side==='r'?'Конец':'Начало')+' · '+kadr(Math.round(L.dur*pfps)))}
function layerAct(a){if(a==='preset'){saveFxPreset();return}const L=selLayer();if(!L)return;const i=layers.indexOf(L),cl=()=>{const c=clone(L);c.id=uid();return c};
 if(a==='del'){removeTimelineItems([],[L]);sel=null}else if(a==='up'||a==='down'){normRows(true);const up=a==='up',rs=[...new Set(layers.map(o=>o.row))].sort((x,y)=>x-y),k=rs.indexOf(L.row),nb=rs[k+(up?1:-1)],alone=!layers.some(o=>o!==L&&o.row===L.row);if(nb==null){if(alone){toast(up?'Этот слой и так в самом верхнем ряду':'Этот слой и так в самом нижнем ряду');return}L.row=up?L.row+.5:L.row-.5}else{L.row=nb;if(!rowFree(nb,L))L.row=nb+(up?.5:-.5)}}
 else if(a==='dup'){const c=cl();c.full=false;c.start=L.full?0:L.start+L.dur;if(L.full)c.dur=projDur();layers.splice(i+1,0,c);sel={k:'l',id:c.id}}
 else if(a==='split'){
  const start=L.full?0:L.start,duration=L.full?projDur():L.dur,frame=1/pfps,cut=t-start;
  if(cut<frame-1e-9||duration-cut<frame-1e-9){toast('Оставь хотя бы один кадр с каждой стороны разреза');return}
  const c=cl();Object.assign(c,{start:t,dur:duration-cut,full:false});
  if(L.kf)for(const [key,points] of Object.entries(L.kf)){
   [L.kf[key],c.kf[key]]=window.miroEdit?.splitKeys(points,cut)??splitKeyframes(points,cut);
  }
  Object.assign(L,{start,dur:cut,full:false});layers.splice(i+1,0,c);sel={k:'l',id:c.id};
 }
 else if(a==='beats'){if(!markers.length){toast('Сначала поставь метки: «Найти биты» или клавиша M');return}let n=0;for(const m of markers){if(layers.some(o=>o.type===L.type&&!o.full&&Math.abs(o.start-m)<.02))continue;const c=cl();c.full=false;c.start=m;if(L.full)c.dur=FX[L.type].d||.5;layers.splice(i+1,0,c);n++}toast(n?`Добавлено слоёв: ${n}`:'На всех метках уже есть такой слой')}
 else if(a==='seed')L.seed=Math.round(Math.random()*1000)/10;else if(a==='fitclip'){const c=clipUnder(t);if(!c){toast('Под плейхедом нет клипа');return}L.full=false;L.start=c.start;L.dur=cdur(c)}else return;push();tl();insp();dirty=true}

// ===== Инспектор (правая панель) =====
const ASP=[['orig','Оригинал'],['9:16','9:16 · TikTok'],['16:9','16:9'],['1:1','1:1'],['4:5','4:5'],['21:9','21:9']];
const BLENDS=[['source-over','Обычный'],['screen','Экран'],['lighter','Осветление (добавить)'],['multiply','Умножение'],['overlay','Перекрытие'],['soft-light','Мягкий свет'],['darken','Затемнение'],['lighten','Замена светлым'],['difference','Разница']];
const sl=(attr,k,l,min,max,v,st,out)=>`<label class="f"><span>${l}<output id="o_${k}">${out!=null?out:fmtN(v)}</output></span><input type="range" ${attr}="${k}" min="${min}" max="${max}" step="${st}" value="${esc(v)}"></label>`;
const selc=(attr,k,l,opts,v)=>`<label class="f"><span>${l}</span><select ${attr}="${k}">${opts.map(([a,n])=>`<option value="${esc(a)}"${v===a?' selected':''}>${esc(n)}</option>`).join('')}</select></label>`;
const ctl=(q,v)=>q.t==='text'?`<label class="f"><span>${q.l}</span><input type="text" data-k="${q.k}" value="${esc(v)}" maxlength="60"></label>`:q.t==='color'?`<label class="f"><span>${q.l}</span><input type="color" data-k="${q.k}" value="${esc(v)}"></label>`:q.o?selc('data-k',q.k,q.l,q.o,v):sl('data-k',q.k,q.l,q.min,q.max,v,q.st);
const KEYS=()=>`<ul class="keys">${[['play','играть / пауза'],['split','разрезать'],['trimL','убрать слева'],['trimR','убрать справа'],['del','удалить'],['copy','копировать'],['paste','вставить'],['marker','метка'],['scAll','метки на смены кадров'],['prevCut','к склейке назад'],['nextCut','к склейке вперёд'],['undo','отменить']].map(([id,n])=>{const h=keyHint(id);return h?`<li><b>${esc(h)}</b> — ${n}</li>`:''}).join('')}<li>Ctrl/Shift+клик или рамка мышью — выделить несколько; правый клик — меню</li><li>Ctrl+колесо — масштаб таймлайна у курсора</li><li>Все клавиши меняются в окне «Клавиши» (${esc(keyHint('keys'))})</li></ul>`;
function insp(){updTools();const c=selClip(),L=selLayer();if(c)return inspClip(c);if(L)return inspLayer(L);
 inspEl.innerHTML=`<div class="rh">Детали проекта</div><div class="sec"><label class="f"><span>Название</span><input type="text" id="pn2" value="${esc(pname)}" maxlength="60"></label>${selc('id','asp2','Формат кадра',ASP,aspect)}${selc('id','res2','Разрешение превью и экспорта',[['720','720p'],['1080','1080p']],String(res))}${selc('id','pq2','Качество превью (на экспорт не влияет)',[['auto','Авто — снижать при лагах'],['100','Полное'],['75','75%'],['50','50% — быстро'],['35','35% — очень быстро']],pq)}${selc('id','fps2','Частота кадров проекта',PFPS.map(v=>[String(v),v+' к/с']),String(pfps))}${selc('id','bg2','Фон, если клип вписан целиком',[['blur','Размытое видео'],['black','Чёрный']],bgMode)}<p class="mu" style="margin:0">${W}×${H} · ${fmtTC(projDur())} · клипов: ${clips.length} · эффектов: ${layers.length} · меток: ${markers.length}</p></div>
 <div class="sec"><h4>Как это работает</h4><p class="mu" style="margin:0 0 8px">Основная дорожка — магнитная: клипы стоят встык. Над ней — наложения, под ней — музыка. Эффекты сверху применяются ко всему кадру.</p>${KEYS()}</div>`}
function inspClip(c){const m=med(c.mid)||{kind:'x',name:'?'},vis=isVis(m)&&!onATr(c),aud=((m.kind==='video'||m.kind==='audio')||compAud(m))&&!c.freeze;const tabs=[vis&&['video','Видео'],vis&&['anim','Анимация'],m.kind!=='image'&&m.kind!=='x'&&m.kind!=='comp'&&!c.freeze&&['speed','Скорость'],aud&&['audio','Звук']].filter(Boolean);if(!tabs.length)tabs.push(['video','Видео']);if(!tabs.some(x=>x[0]===insTab))insTab=tabs[0][0];
 const u=clamp(t-c.start,0,cdur(c)),inside=t>=c.start&&t<cend(c);let b='';
 if(insTab==='video'){b=`<div class="sec">${selc('data-cf','fit','Вписывание',[['cover','Заполнить кадр'],['contain','Вписать целиком']],c.fit)}${PROPS.map(([p,l,mn,mx,st])=>{const v=valAt(c,p,u),has=c.kf[p].length>0,on=kfIdx(c,p,u)>=0;return`<div class="kr">${sl('data-tp',p,l,mn,mx,Math.round(v*10)/10,st)}<button class="kfb${on?' on':''}${has?' has':''}" data-kf="${p}" title="${on?'Убрать ключевой кадр':'Поставить ключевой кадр'}" aria-label="Ключевой кадр">◆</button></div>`}).join('')}
  <div class="acts"><button data-kn="-1" title="К предыдущему ключу">◀</button><button data-kall>◆ Ключ на всё</button><button data-kn="1" title="К следующему ключу">▶</button><button data-kclr>Сбросить</button></div>${inside?'':'<p class="hint" style="margin-top:8px">Плейхед вне клипа — ключи ставятся на его край.</p>'}</div>${ezHtml(c,u)}
  <div class="sec">${selc('data-cf','blend','Режим наложения',BLENDS,c.blend)}</div>`}
 else if(insTab==='anim'){const ag=(k,cur)=>`<div class="angrid">${ANIMS.map(([v,n])=>`<button data-anv="${k}:${v}" class="${v===cur?'on':''} a-${v}${k==='aout'?' out':''}" title="${n}"><i>${ic(v,22)}</i><span>${n}</span></button>`).join('')}</div>`;
  b=`<div class="sec"><h4>${ic('slideR',14)} Вход</h4>${ag('ain',c.ain.t)}${sl('data-an','ain.d','Длительность, с',.1,3,c.ain.d,.05)}</div><div class="sec"><h4>${ic('slideL',14)} Выход</h4>${ag('aout',c.aout.t)}${sl('data-an','aout.d','Длительность, с',.1,3,c.aout.d,.05)}</div><p class="hint" style="margin:0 12px 10px">Нажми на анимацию — она сразу проиграется в плеере.</p>`}
 else if(insTab==='speed'){const D=cdur(c);b=`<div class="sec"><div class="seg"><button data-sm="norm" class="${c.curve?'':'on'}">Обычная</button><button data-sm="curve" class="${c.curve?'on':''}">Кривые</button></div>`+(c.curve?`<div class="chips">${CURVES.map(([n],i)=>`<button data-cp="${i}" class="${c.cvn===n?'on':''}">${n}</button>`).join('')}</div><canvas id="crv" width="560" height="300"></canvas><p class="hint">Тяни точки вверх — быстрее, вниз — медленнее. Двойной клик — добавить или убрать точку.</p>${sl('data-spd','spd','Базовая скорость',-1,1,Math.log10(c.speed),.01,(+c.speed.toFixed(2))+'x')}`:sl('data-spd','spd','Скорость',-1,1,Math.log10(c.speed),.01,(+c.speed.toFixed(2))+'x'))+`<p class="mu" style="margin:0 0 8px">Длительность: ${fmtS(D)} (исходник ${fmtS(c.out-c.in)})</p><label class="chk"><input type="checkbox" data-cb="pitch" ${c.pitch!==false?'checked':''}>Сохранять высоту тона</label></div>`}
 else if(insTab==='audio'){
  const showWaveform = IS_TAURI && m.audio === null && !m.missing && !pendingAudio.has(m);
  b=`<div class="sec"><div class="kr">${sl('data-cv','vol','Громкость, %',0,200,Math.round(c.kf.vol.length?kfAt(c.kf.vol,u,c.vol):c.vol),1)}<button class="kfb${kfIdx(c,'vol',u)>=0?' on':''}${c.kf.vol.length?' has':''}" data-kf="vol" title="Ключевой кадр громкости" aria-label="Ключевой кадр">◆</button></div>${sl('data-cv','fin','Плавное появление, с',0,5,c.fin,.1)}${sl('data-cv','fout','Плавное затухание, с',0,5,c.fout,.1)}<label class="chk"><input type="checkbox" data-cb="mute" ${c.mute?'checked':''}>Выключить звук клипа</label><div class="acts">${m.kind==='video'&&!c.mute&&!onATr(c)?'<button data-ca="detach">Отделить звук</button>':''}<button data-ca="beats">Биты из этого клипа</button>${showWaveform?'<button data-ca="waveform">Показать звуковую волну</button>':''}</div>${m.missing?'<p class="hint" style="margin-top:8px">Файл клипа не найден.</p>':m.audio===null&&!showWaveform?'<p class="hint" style="margin-top:8px">Звук анализируется…</p>':m.audio===false?'<p class="hint" style="margin-top:8px">В файле нет звука.</p>':''}</div>`}
 if(insTab==='audio'&&c.kf.vol.length)b+=ezHtml({kf:{vol:c.kf.vol}},u);
 inspEl.innerHTML=`<div class="rh"><i style="background:${m.kind==='audio'||onATr(c)?'#2f8a5a':m.kind==='image'?'#5a4fa0':'#2c7580'}"></i><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(m.name)}${c.freeze?' · стоп-кадр':''}</span><span class="sp"></span><small>${fmtS(cdur(c))}</small></div><nav class="itabs">${tabs.map(([k,n])=>`<button data-it="${k}" class="${k===insTab?'on':''}">${n}</button>`).join('')}</nav>${b}
 <div class="sec"><div class="acts"><button data-ca="split">Разрезать</button><button data-ca="dup">Дублировать</button>${vis&&m.kind!=='image'&&m.kind!=='comp'&&!c.freeze?'<button data-ca="freeze">Стоп-кадр</button>':''}${m.kind==='comp'?'<button data-ca="unComp">Разобрать сборный клип</button>':''}${msel.size>1?'<button data-ca="mkComp">Собрать выделенное в сборный клип</button>':''}<button data-ca="del" class="dan">Удалить</button></div></div>`;
 if(insTab==='speed'&&c.curve)drawCurve(c);drawEase()}
const lkU=L=>clamp(lU(L),0,L.full?projDur():L.dur);
const lkKeys=L=>FX[L.type].p.filter(kNum).map(q=>q.k).concat(['mix']);
function lkRow(L,k,html){const a=L.kf&&L.kf[k]||[],u=lkU(L),on=a.some(q=>Math.abs(q.t-u)<KEPS);return`<div class="kr">${html}<button class="kfb${on?' on':''}${a.length?' has':''}" data-lk="${k}" title="${on?'Убрать ключевой кадр':'Поставить ключевой кадр'}" aria-label="Ключевой кадр">◆</button></div>`}
const EZQ=[['lin','Линейно'],['smooth','Плавно'],['in','Разгон'],['out','Торможение'],['ae','Easy Ease'],['ramp','Спид-рамп'],['back-out','Перелёт'],['elastic-out','Пружина'],['bounce-out','Отскок'],['hold','Стоп']];
let ezCtx=null,anPv=0;
function ezHtml(o,u){const tt=ezTarget(o,u);if(tt==null)return keyTimes(o).length?'<div class="sec"><h4>Кривая ключа</h4><p class="hint" style="margin:0">Поставь плейхед на ромб (или между ромбами) — здесь выберешь кривую.</p></div>':'';
 const k0=keysAtT(o,tt)[0],e=k0.e||'smooth';ezCtx={o,tt};
 return`<div class="sec ez"><h4>Кривая: от ключа ${fmtS(tt)} до следующего</h4><select data-ez>${EASES.map(([g,l])=>`<optgroup label="${g}">${l.map(([id,n])=>`<option value="${id}"${id===e?' selected':''}>${esc(n)}</option>`).join('')}</optgroup>`).join('')}</select>
 <p class="mu" style="margin:2px 0 6px">Популярные кривые:</p><div class="ccgrid">${CCE.map(([id,n])=>`<button data-ezq="${id}" class="${id===e?'on':''}" title="${n}"><canvas data-ccv="${id}" width="96" height="96"></canvas><span>${n}</span></button>`).join('')}</div>
 <p class="mu" style="margin:8px 0 6px">Ещё кривые:</p><div class="chips">${EZQ.map(([id,n])=>`<button data-ezq="${id}" class="${id===e?'on':''}">${n}</button>`).join('')}</div><canvas id="ezc" width="520" height="300"></canvas><p class="hint">Тяни белые ручки — получится своя кривая (как профессиональный график кривых). Двойной клик — вернуть «Плавно». Кривая ставится всем параметрам этого ключа.</p></div>`}
const EZP=24,ezX=(q,w)=>EZP+q*(w-2*EZP),ezY=(v,h)=>EZP+(1.45-v)/1.9*(h-2*EZP),ezXi=(x,w)=>(x-EZP)/(w-2*EZP),ezYi=(y,h)=>1.45-(y-EZP)/(h-2*EZP)*1.9;
function ezBez(k){const e=k.e||'smooth';return e==='bez'&&Array.isArray(k.b)?k.b:EBZ[e]||null}
function drawCC(){for(const c of document.querySelectorAll('canvas[data-ccv]')){const g=c.getContext('2d'),w=c.width,h=c.height,id=c.dataset.ccv;g.clearRect(0,0,w,h);
  if(id==='cc-none'){g.strokeStyle='#9a9aa4';g.lineWidth=5;g.beginPath();g.arc(w/2,h/2,w*.26,0,7);g.moveTo(w/2-w*.18,h/2-h*.18);g.lineTo(w/2+w*.18,h/2+h*.18);g.stroke();continue}
  const y=v=>h*.8-v*h*.6;g.strokeStyle='#55555e';g.lineWidth=2;g.setLineDash([5,5]);for(const v of[0,1]){g.beginPath();g.moveTo(0,y(v));g.lineTo(w,y(v));g.stroke()}g.setLineDash([]);
  g.strokeStyle='#fff';g.lineWidth=4;g.beginPath();for(let i=0;i<=48;i++){const q=i/48,v=easeQ({e:id},q),x=w*.12+q*w*.76;i?g.lineTo(x,y(v)):g.moveTo(x,y(v))}g.stroke()}}
function drawEase(){drawCC();const cv=$('#ezc');if(!cv||!ezCtx)return;const k=keysAtT(ezCtx.o,ezCtx.tt)[0];if(!k)return;const g=cv.getContext('2d'),w=cv.width,h=cv.height;g.clearRect(0,0,w,h);
 g.lineWidth=2;for(const v of[0,1]){g.strokeStyle='#3c3c44';g.beginPath();g.moveTo(EZP,ezY(v,h));g.lineTo(w-EZP,ezY(v,h));g.stroke()}g.strokeStyle='#232329';for(const q of[.25,.5,.75]){g.beginPath();g.moveTo(ezX(q,w),EZP);g.lineTo(ezX(q,w),h-EZP);g.stroke()}
 g.fillStyle='#6b6b74';g.font='18px Inter';g.fillText('старт',EZP+4,ezY(0,h)+20);g.fillText('цель',w-EZP-44,ezY(1,h)-8);
 const b=ezBez(k);if(b){g.strokeStyle='#8a8a94';g.lineWidth=2;g.beginPath();g.moveTo(ezX(0,w),ezY(0,h));g.lineTo(ezX(b[0],w),ezY(b[1],h));g.moveTo(ezX(1,w),ezY(1,h));g.lineTo(ezX(b[2],w),ezY(b[3],h));g.stroke()}
 g.strokeStyle='#ffd23a';g.lineWidth=4;g.beginPath();for(let i=0;i<=240;i++){const q=i/240,v=k.e==='hold'?(q<1?0:1):easeQ(k,q);i?g.lineTo(ezX(q,w),ezY(v,h)):g.moveTo(ezX(q,w),ezY(v,h))}g.stroke();
 for(const[q,v]of[[0,0],[1,1]]){g.fillStyle='#ffd23a';g.beginPath();g.arc(ezX(q,w),ezY(v,h),6,0,7);g.fill()}
 if(b)for(const[q,v]of[[b[0],b[1]],[b[2],b[3]]]){g.fillStyle='#fff';g.beginPath();g.arc(ezX(q,w),ezY(v,h),10,0,7);g.fill();g.fillStyle='#22d3e6';g.beginPath();g.arc(ezX(q,w),ezY(v,h),5,0,7);g.fill()}
 else{g.fillStyle='#6b6b74';g.fillText('у этой кривой нет ручек — потяни график, станет своей',EZP+4,h-6)}}
function ezPt(e){const cv=$('#ezc'),r=cv.getBoundingClientRect();return[(e.clientX-r.left)*cv.width/r.width,(e.clientY-r.top)*cv.height/r.height,cv]}
function ezApply(e,b){if(!ezCtx)return;setEase(ezCtx.o,ezCtx.tt,e,b);push();insp();tl();dirty=true}
function inspLayer(L){const f=FX[L.type],sx=L.type==='sxs'&&L.p.chain;inspEl.innerHTML=`<div class="rh"><i style="background:${CAT[f.c][1]}"></i><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${sx?esc(L.p.name||f.n):f.n}</span><span class="sp"></span><input type="checkbox" class="tg" id="lon" ${L.on?'checked':''} aria-label="Эффект включён"></div>
 ${sx?`<div class="sec"><h4>Из файла пресета</h4><p class="mu" style="margin:0 0 8px">Узлы шейка: ${sx.stages.map(st=>esc(st.name)).join(' → ')}. Значения и кривые — как в пресете (${sx.frames} кадров при ${sx.fps} к/с), растягиваются на длину слоя.</p><button data-la="fitclip">Подогнать под клип на плейхеде</button></div>`:''}<div class="sec"><h4>Параметры</h4>${f.p.map(q=>kNum(q)?lkRow(L,q.k,sl('data-k',q.k,q.l,q.min,q.max,Math.round(lkv(L,q.k)*100)/100,q.st)):ctl(q,L.p[q.k])).join('')}${lkRow(L,'mix',sl('data-k','mix','Интенсивность, %',0,200,Math.round(lkv(L,'mix')),1))}
  <div class="acts"><button data-lkn="-1" title="К предыдущему ключу">◀</button><button data-lkall>◆ Ключ на всё</button><button data-lkn="1" title="К следующему ключу">▶</button><button data-lkclr>Сбросить ключи</button></div>${t<lSt(L)||t>lEn(L)?'<p class="hint" style="margin-top:8px">Плейхед вне эффекта — ключ встанет на его край.</p>':''}</div>${ezHtml(L,lkU(L))}
 <div class="sec"><h4>Время</h4><label class="chk"><input type="checkbox" id="lfull" ${L.full?'checked':''}>На всю длину проекта</label>${L.full?'':`<div class="g2"><label class="f"><span>Старт, с</span><input type="number" id="lst" step="0.01" min="0" value="${L.start.toFixed(2)}"></label><label class="f"><span>Длина, с</span><input type="number" id="ldu" step="0.01" min="0.04" value="${L.dur.toFixed(2)}"></label></div>`}${selc('id','lenv','Огибающая',ENV,L.e)}</div>
 <div class="sec"><div class="acts"><button data-la="up">Слой выше</button><button data-la="down">Слой ниже</button><button data-la="split">Разрезать</button><button data-la="dup">Дублировать</button><button data-la="beats">На все метки</button><button data-la="seed">Новый рандом</button><button data-la="preset">В мои пресеты</button><button data-la="del" class="dan">Удалить</button></div></div>`;drawEase()}
inspEl.addEventListener('input',e=>{const el=e.target,c=selClip(),L=selLayer();if(el.id==='pn2'){setName(el.value);return}
 if(L&&el.dataset.k){const k=el.dataset.k,v=el.type==='range'?+el.value:el.value;if(L.kf&&L.kf[k]&&L.kf[k].length){kfSet(L.kf[k],lkU(L),v);tl()}else if(k==='mix')L.mix=v;else L.p[k]=v;const o=$('#o_'+k);if(o)o.textContent=fmtN(v);if(k==='text')tl();dirty=true;return}
 if(!c)return;const u=clamp(t-c.start,0,cdur(c)),ds=el.dataset;
 if(ds.tp){setProp(c,ds.tp,+el.value,u);$('#o_'+ds.tp).textContent=fmtN(+el.value);dirty=true}
 else if(ds.an){const[a,k]=ds.an.split('.');c[a][k]=el.type==='range'?+el.value:el.value;const o=$('#o_'+ds.an.replace('.','\\.'));if(o)o.textContent=fmtN(+el.value);dirty=true}
 else if(ds.spd){c.speed=Math.round(Math.pow(10,+el.value)*100)/100;$('#o_spd').textContent=c.speed+'x';compact();dirty=true;tl()}
 else if(ds.cv){if(ds.cv==='vol'&&c.kf.vol.length)kfSet(c.kf.vol,u,+el.value);else c[ds.cv]=+el.value;$('#o_'+ds.cv).textContent=fmtN(+el.value);if(ds.cv==='vol')tl()}});
inspEl.addEventListener('change',e=>{if(e.target.dataset&&e.target.dataset.ez!=null){ezApply(e.target.value);return}const el=e.target,id=el.id,c=selClip(),L=selLayer();
 if(id==='asp2'){setAspect(el.value);return}if(id==='res2'){res=+el.value;setSize();insp();save();return}if(id==='pq2'){pq=el.value;pvS=1;try{localStorage.setItem('shaker:pq',pq)}catch(e){}setSize(true);toast(pq==='auto'?'Превью: авто — при лагах качество само снизится, экспорт всегда полный':'Качество превью: '+(pq==='100'?'полное':pq+'%')+' · экспорт всегда полный');return}if(id==='bg2'){bgMode=el.value;dirty=true;save();return}if(id==='fps2'){pfps=+el.value;seek(snapF(t));tl();push();return}if(id==='pn2'){save();return}
 if(L){if(id==='lon')L.on=el.checked;else if(id==='lfull'){L.full=el.checked;if(!L.full){L.start=0;L.dur=projDur()}}else if(id==='lenv')L.e=el.value;else if(id==='lst')L.start=Math.max(0,+el.value||0);else if(id==='ldu')L.dur=Math.max(.04,+el.value||.04);push();tl();insp();dirty=true;return}
 if(!c)return;const ds=el.dataset;if(ds.cf)c[ds.cf]=el.value;else if(ds.cb==='pitch')c.pitch=el.checked;else if(ds.cb==='mute')c.mute=el.checked;push();tl();insp();dirty=true});
inspEl.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;if(b.dataset.ezq){ezApply(b.dataset.ezq);return}const c=selClip(),ds=b.dataset;if(ds.la){layerAct(ds.la);return}const Ls=selLayer();if(Ls&&(ds.lk||'lkall' in ds||ds.lkn||'lkclr' in ds)){lkAct(Ls,ds);return}if(!c)return;const u=clamp(t-c.start,0,cdur(c));
 if(ds.it){insTab=ds.it;insp();return}
 if(ds.anv){const[k,v]=ds.anv.split(':');c[k].t=v;push();insp();dirty=true;if(v!=='none'){const st=k==='ain'?c.start:Math.max(c.start,cend(c)-c[k].d-.15);pause();seek(st);play();clearTimeout(anPv);anPv=setTimeout(()=>{if(playing)pause();seek(st)},(c[k].d+.35)*1000)}return}
 if(ds.ca==='mkComp'||ds.ca==='unComp'){runAction(ds.ca);return}
 if(ds.ca){if(ds.ca==='beats'){setBeatsFromClip(c);return}if(ds.ca==='waveform'){const m=med(c.mid);if(m&&!m.missing){analyze(m).catch(()=>toast('Не удалось обработать звук'));insp()}return}if(ds.ca==='split'||ds.ca==='freeze'){sel={k:'c',id:c.id}}op(ds.ca);return}
 if(ds.kf==='vol'){const a=c.kf.vol,i=kfIdx(c,'vol',u);if(i>=0){const v=kfAt(a,u,c.vol);a.splice(i,1);if(!a.length)c.vol=Math.round(v)}else kfSet(a,u,kfAt(a,u,c.vol));push();insp();tl();dirty=true;return}
 if(ds.kf){const p=ds.kf,i=kfIdx(c,p,u);if(i>=0){c.kf[p].splice(i,1);if(!c.kf[p].length)c.tf[p]=valAt(c,p,u)}else{const v=valAt(c,p,u);c.kf[p].push({t:u,v});c.kf[p].sort((a,b)=>a.t-b.t)}push();insp();tl();dirty=true;return}
 if('kall' in ds){const allOn=PROPS.every(([p])=>kfIdx(c,p,u)>=0);for(const[p]of PROPS){const i=kfIdx(c,p,u);if(allOn){c.kf[p].splice(i,1);if(!c.kf[p].length)c.tf[p]=valAt(c,p,u)}else if(i<0){c.kf[p].push({t:u,v:valAt(c,p,u)});c.kf[p].sort((a,b)=>a.t-b.t)}}push();insp();tl();dirty=true;return}
 if(ds.kn){const dir=+ds.kn,ts=[...new Set(PROPS.flatMap(([p])=>c.kf[p].map(k=>k.t)))].sort((a,b)=>a-b),n=dir>0?ts.find(x=>x>u+KEPS):[...ts].reverse().find(x=>x<u-KEPS);if(n==null){toast(dir>0?'Дальше ключей нет':'Раньше ключей нет');return}pause();seek(c.start+n);return}
 if('kclr' in ds){for(const[p]of PROPS)c.kf[p]=[];c.tf={x:0,y:0,s:isMainC(c)?100:55,r:0,o:100};push();insp();tl();dirty=true;return}
 if(ds.sm){if(ds.sm==='curve'&&!c.curve){c.curve=clone(CURVES[1][1]);c.cvn=CURVES[1][0]}else if(ds.sm==='norm'){c.curve=null;c.cvn=''}compact();push();insp();tl();dirty=true;return}
 if(ds.cp){const[n,pts]=CURVES[+ds.cp];c.curve=clone(pts);c.cvn=n;compact();push();insp();tl();dirty=true}});
inspEl.addEventListener('pointerup',e=>{if(e.target.matches('input[type=range]'))push()});
inspEl.addEventListener('keyup',e=>{if(e.target.matches('input[type=range]')&&/Arrow|Page|Home|End/.test(e.key))push()});

// ===== Редактор кривой скорости =====
const CRV={pad:16};
const vy=(v,h)=>CRV.pad+(1-(Math.log10(v)+1)/2)*(h-2*CRV.pad),yv=(y,h)=>Math.pow(10,(1-(y-CRV.pad)/(h-2*CRV.pad))*2-1),px=(p,w)=>CRV.pad+p*(w-2*CRV.pad),xp=(x,w)=>(x-CRV.pad)/(w-2*CRV.pad);
function drawCurve(c){const cvs=$('#crv');if(!cvs||!c.curve)return;const g=cvs.getContext('2d'),w=cvs.width,h=cvs.height,cu=c.curve;g.clearRect(0,0,w,h);g.font='20px Inter';g.fillStyle='#6b6b74';
 for(const v of[.1,.5,1,2,5,10]){const y=vy(v,h);g.strokeStyle=v===1?'#3c3c44':'#232329';g.lineWidth=2;g.beginPath();g.moveTo(CRV.pad,y);g.lineTo(w-CRV.pad,y);g.stroke();g.fillText(v+'x',w-CRV.pad-44,y-6)}
 const u=t-c.start,D=cdur(c);if(u>=0&&u<=D){const x=px(u/D,w);g.strokeStyle='#fff';g.lineWidth=2;g.beginPath();g.moveTo(x,0);g.lineTo(x,h);g.stroke()}
 g.strokeStyle='#22d3e6';g.lineWidth=4;g.beginPath();for(let i=0;i<=200;i++){const p=i/200,y=vy(clamp(cvAt(cu,p)*1,.1,10),h);i?g.lineTo(px(p,w),y):g.moveTo(px(p,w),y)}g.stroke();
 for(const[p,v]of cu){g.fillStyle='#fff';g.beginPath();g.arc(px(p,w),vy(v,h),9,0,Math.PI*2);g.fill();g.fillStyle='#22d3e6';g.beginPath();g.arc(px(p,w),vy(v,h),5,0,Math.PI*2);g.fill()}}
function crvPt(e){const cvs=$('#crv'),r=cvs.getBoundingClientRect();return[(e.clientX-r.left)*cvs.width/r.width,(e.clientY-r.top)*cvs.height/r.height,cvs]}
inspEl.addEventListener('pointerdown',e=>{if(e.target.id!=='ezc'||!ezCtx)return;const k=keysAtT(ezCtx.o,ezCtx.tt)[0];if(!k)return;const[x,y,cv]=ezPt(e);let b=ezBez(k);if(!b)b=[.42,0,.58,1];b=b.slice();
 const d0=Math.hypot(ezX(b[0],cv.width)-x,ezY(b[1],cv.height)-y),d1=Math.hypot(ezX(b[2],cv.width)-x,ezY(b[3],cv.height)-y),hnd=d0<=d1?0:1;setEase(ezCtx.o,ezCtx.tt,'bez',b);cv.setPointerCapture(e.pointerId);drag={k:'ez',hnd};ezMove(e)});
function ezMove(e){if(!ezCtx)return;const[x,y,cv]=ezPt(e),ks=keysAtT(ezCtx.o,ezCtx.tt);if(!ks.length)return;const b=ks[0].b.slice(),i=drag.hnd*2;b[i]=Math.round(clamp(ezXi(x,cv.width),0,1)*100)/100;b[i+1]=Math.round(clamp(ezYi(y,cv.height),-.4,1.4)*100)/100;setEase(ezCtx.o,ezCtx.tt,'bez',b);const sl=$('select[data-ez]');if(sl)sl.value='bez';drawEase();dirty=true}
inspEl.addEventListener('pointermove',e=>{if(drag&&drag.k==='ez')ezMove(e)});
inspEl.addEventListener('dblclick',e=>{if(e.target.id==='ezc')ezApply('smooth')});
inspEl.addEventListener('pointerdown',e=>{if(e.target.id!=='crv')return;const c=selClip();if(!c||!c.curve)return;const[x,y,cvs]=crvPt(e);let best=-1,bd=24;c.curve.forEach(([p,v],i)=>{const d=Math.hypot(px(p,cvs.width)-x,vy(v,cvs.height)-y);if(d<bd){bd=d;best=i}});if(best<0)return;cvs.setPointerCapture(e.pointerId);drag={k:'crv',c,i:best}});
inspEl.addEventListener('pointermove',e=>{if(!drag||drag.k!=='crv')return;const[x,y,cvs]=crvPt(e),c=drag.c,cu=c.curve,i=drag.i;cu[i][1]=Math.round(clamp(yv(y,cvs.height),.1,10)*100)/100;if(i>0&&i<cu.length-1)cu[i][0]=clamp(xp(x,cvs.width),cu[i-1][0]+.02,cu[i+1][0]-.02);c.cvn='Своя';compact();drawCurve(c);dirty=true});
inspEl.addEventListener('dblclick',e=>{if(e.target.id!=='crv')return;const c=selClip();if(!c||!c.curve)return;const[x,y,cvs]=crvPt(e),cu=c.curve;const hit=cu.findIndex(([p,v])=>Math.hypot(px(p,cvs.width)-x,vy(v,cvs.height)-y)<16);if(hit>0&&hit<cu.length-1)cu.splice(hit,1);else if(hit<0){const p=clamp(xp(x,cvs.width),.02,.98);cu.push([p,Math.round(clamp(yv(y,cvs.height),.1,10)*100)/100]);cu.sort((a,b)=>a[0]-b[0])}c.cvn='Своя';compact();push();insp();tl();dirty=true});

// ===== Плеер: перетаскивание и масштаб клипа мышью =====
cv.addEventListener('pointerdown',e=>{let c=selClip();const active=x=>x&&!onATr(x)&&isVis(med(x.mid))&&t>=x.start&&t<cend(x);if(!active(c)){c=null;const vt=tracks.filter(x=>x.type==='video'&&!x.hide).reverse();for(const tr of vt){c=clips.find(x=>x.tr===tr.id&&active(x));if(c)break}if(!c)return;sel={k:'c',id:c.id};insp();tl()}pause();const r=cv.getBoundingClientRect(),u=t-c.start;drag={k:'pv',c,x0:e.clientX,y0:e.clientY,vx:valAt(c,'x',u),vy:valAt(c,'y',u),u,rw:r.width,rh:r.height,mv:false};cv.setPointerCapture(e.pointerId);dirty=true});
let wheelT=0;cv.addEventListener('wheel',e=>{const c=selClip();if(!c||!isVis(med(c.mid))||t<c.start||t>=cend(c))return;e.preventDefault();const u=t-c.start;setProp(c,'s',Math.round(clamp(valAt(c,'s',u)*(e.deltaY<0?1.05:1/1.05),5,500)*10)/10,u);dirty=true;clearTimeout(wheelT);wheelT=setTimeout(()=>{push();insp()},350)},{passive:false});

// ===== Верхняя панель, формат, проект =====
$('#asp').innerHTML=ASP.map(([v,n])=>`<option value="${v}">${n}</option>`).join('');
function setAspect(v){if(v===aspect)return;aspect=v;$('#asp').value=v;setSize();push();if(!sel)insp()}
$('#asp').onchange=e=>setAspect(e.target.value);
$('#fs').innerHTML=ic('fit');
$('#fs').onclick=()=>{const s=$('#stage');try{(document.fullscreenElement?document.exitFullscreen():s.requestFullscreen()).catch(()=>toast('Полный экран недоступен'))}catch(e){toast('Полный экран недоступен')}};
$('#play').onclick=()=>playing?pause():play();
function setName(v){pname=v.slice(0,60)||'Проект';$('#pname').value=pname;const b=$('#pn2');if(b&&b!==document.activeElement)b.value=pname;save()}
$('#pname').oninput=e=>setName(e.target.value);
$('#bOpen').innerHTML=ic('open',16)+'<span>Импорт</span>';$('#bSaveP').innerHTML=ic('save',16)+'<span>Сохранить в файл</span>';$('#bLoadP').innerHTML=ic('open',16)+'<span>Открыть файл</span>';
$('#bProj').innerHTML=ic('proj',16)+'<span>Проекты</span>';$('#bNew').innerHTML='<span style="font-size:17px;line-height:1">+</span><span>Новый</span>';$('#bProj').onclick=projectsUI;$('#bKeys').innerHTML=ic('kbd',16)+'<span>Клавиши</span>';$('#bKeys').onclick=()=>keysUI();$('#bNew').onclick=newProject;
let importPickerOpen=false;
async function openImportDialog() {
  if (!IS_TAURI) { $('#file').click(); return; }
  if (importPickerOpen) return;
  importPickerOpen = true;
  const project = projId;
  try {
    const paths = await window.shaker.openMedia();
    if (paths?.length && project === projId) await importMediaPaths(paths);
  } catch {
    toast('Не удалось открыть файлы');
  } finally {
    importPickerOpen = false;
  }
}
$('#bOpen').onclick=openImportDialog;$('#bLoadP').onclick=()=>$('#pfile').click();
$('#file').onchange=e=>{const f=[...e.target.files];e.target.value='';if(f.length)importFiles(f)};
const safeName=()=>pname.replace(/[^\p{L}\p{N} _-]+/gu,'').trim().slice(0,40)||'edit';
$('#bSaveP').onclick=async()=>{if(!dl){toast('Проект и так сохраняется автоматически');return}try{await dl.save({filename:safeName()+'.json',data:JSON.stringify(projData())});toast('Проект сохранён'+(lastPath?': '+lastPath:''))}catch(e){if(!e||e.code!=='declined')toast('Не получилось сохранить файл')}};
$('#pfile').onchange=async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;let o;try{o=JSON.parse(await f.text());if(!o||o.app!=='shaker'||!Array.isArray(o.clips))throw 0}catch(err){toast('Это не файл проекта MiroXcut');return}saveNow();resetState();projId=uid();try{applyProject(o)}catch(err){demoProject()}afterLoad();saveNow();const miss=media.filter(m=>m.missing).length;toast(miss&&!IS_APP?`Проект открыт. Импортируй файлы заново (${miss}) — они подхватятся по имени`:'Проект открыт')};
const stage=$('#stage');
addEventListener('dragover',e=>{e.preventDefault();if(e.dataTransfer.types.includes('Files'))stage.classList.add('dragging')});
addEventListener('dragleave',e=>{if(!e.relatedTarget)stage.classList.remove('dragging')});
addEventListener('drop',e=>{e.preventDefault();stage.classList.remove('dragging');if(!IS_TAURI&&e.dataTransfer.files.length)importFiles([...e.dataTransfer.files])});
if (IS_TAURI) {
  const unlistenDrop = window.shaker.onMediaDropped(({paths, x, y}) => {
    stage.classList.remove('dragging');
    if (!paths?.length) return;
    const scale = window.devicePixelRatio || 1;
    const clientX = x / scale;
    const target = document.elementFromPoint(clientX, y / scale);
    const hint = target && tlin.contains(target) ? {
      at: Math.max(0, lx({clientX}) / pps),
      tgt: target.closest('[data-tr]')?.dataset.tr || null,
    } : undefined;
    importMediaPaths(paths, hint);
  }).catch(() => {});
  const unlistenDrag = window.shaker.onFileDrag(type => stage.classList.toggle('dragging', type === 'enter' || type === 'over')).catch(() => {});
  addEventListener('pagehide', () => {
    Promise.all([unlistenDrop, unlistenDrag]).then(listeners => listeners.forEach(unlisten => unlisten?.()));
  }, {once: true});
}

// ===== Проекты: создать, открыть, переименовать, копия, удалить =====
function resetState(){pause();for(const id of[...els.keys()])dropEl(id);for(const m of media)if(!m.missing)mediaCache.set(m.id,m);media=[];tracks=[{id:'main',type:'video',main:true,mute:false,hide:false}];clips=[];layers=[];comps.clear();markers=[];userMarked=false;sel=null;hist=[];hi=-1;hovL=[];aspect='orig';res=720;bgMode='blur';t=0;demoJson='';magnet=true;msel=new Set()}
function afterLoad(){pcClear();$('#asp').value=aspect;$('#pname').value=pname;setSize();fitZoom();push();tl();insp();renderGrid();updBtn();dirty=true}
function nextName(){const names=new Set(readIdx().map(x=>x.name));let n=readIdx().length+1;while(names.has('Проект '+n))n++;return'Проект '+n}
function loadProj(id){let o=null;try{o=JSON.parse(localStorage.getItem(PKEY+id)||'null')}catch(e){}if(!o||o.app!=='shaker')return false;resetState();projId=id;try{applyProject(o)}catch(e){demoProject()}return true}
function newProject(){saveNow();resetState();projId=uid();pname=nextName();tab='media';cat='all';renderTabs();afterLoad();saveNow();toast('Новый проект создан — импортируй видео')}
function openProj(id){if(id===projId){closeM();return}saveNow();if(!loadProj(id)){toast('Не удалось открыть проект');return}afterLoad();closeM();const miss=media.filter(m=>m.missing&&!(IS_APP&&m.path)).length;toast(miss?`Проект «${pname}» открыт. Импортируй файлы заново (${miss}) — они подхватятся по имени`:`Проект «${pname}» открыт`)}
function renameProj(id,name){name=String(name).trim().slice(0,60)||'Проект';if(id===projId){setName(name);saveNow()}else{try{const o=JSON.parse(localStorage.getItem(PKEY+id));o.name=name;localStorage.setItem(PKEY+id,JSON.stringify(o))}catch(e){}const idx=readIdx(),e=idx.find(x=>x.id===id);if(e){e.name=name;writeIdx(idx)}}}
function dupProj(id){if(id===projId)saveNow();const raw=localStorage.getItem(PKEY+id);if(!raw)return;const o=JSON.parse(raw),nid=uid();o.name=(o.name||'Проект')+' (копия)';try{localStorage.setItem(PKEY+nid,JSON.stringify(o))}catch(e){toast('Не хватает места для копии');return}const idx=readIdx(),src=idx.find(x=>x.id===id)||{};idx.unshift({...src,id:nid,name:o.name,updated:Date.now()});writeIdx(idx);toast('Копия создана')}
function delProj(id){localStorage.removeItem(PKEY+id);writeIdx(readIdx().filter(x=>x.id!==id));if(id===projId){projId='';const rest=readIdx().sort((a,b)=>(b.updated||0)-(a.updated||0));if(rest.length&&loadProj(rest[0].id))afterLoad();else{resetState();projId=uid();pname=nextName();afterLoad();saveNow()}}toast('Проект удалён')}
const fmtDate=ms=>{try{return new Date(ms).toLocaleString('ru-RU',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})}catch(e){return''}};
function projectsUI(){saveNow();const idx=readIdx().sort((a,b)=>(b.updated||0)-(a.updated||0));
 modal('Проекты',`<div class="pgrid"><button class="pnew" data-pa="new">Новый проект</button>${idx.map(p=>`<div class="pcard${p.id===projId?' cur':''}" data-pid="${esc(p.id)}"><div class="pth">${typeof p.thumb==='string'&&/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(p.thumb)?`<img src="${p.thumb}" alt="">`:''}</div><div class="pinfo"><button class="pn" data-pa="open" title="Открыть проект">${esc(p.name||'Проект')}</button><span class="mu">${esc(fmtDate(p.updated))} · ${fmtTC(+p.dur||0)}${p.id===projId?' · открыт':''}</span></div><div class="pact"><button data-pa="ren">Переименовать</button><button data-pa="dup">Копия</button><button data-pa="del" class="dan">Удалить</button></div></div>`).join('')}</div>`,[['Закрыть',closeM]],true)}
$('#mb').addEventListener('click',e=>{const b=e.target.closest('[data-pa]'),card=e.target.closest('.pcard');if(e.target.closest('input'))return;
 if(b){const a=b.dataset.pa,id=card&&card.dataset.pid;if(a==='new'){closeM();newProject();return}
  if(a==='ren'){
   const name=card.querySelector('.pn');if(!name)return;
   const input=document.createElement('input');input.type='text';input.maxLength=60;input.value=name.textContent;
   input.setAttribute('aria-label','Название проекта');
   name.replaceWith(input);input.focus();input.select();
   const finish=(save,restoreFocus)=>{
    if(!input.isConnected)return;
    if(save){const value=input.value.trim()||'Проект';renameProj(id,value);name.textContent=value}
    input.removeEventListener('blur',blur);
    input.replaceWith(name);
    if(restoreFocus)b.focus({preventScroll:true});
   };
   const blur=()=>finish(true,false);
   input.addEventListener('blur',blur,{once:true});
   input.addEventListener('keydown',event=>{
    if(event.key!=='Enter'&&event.key!=='Escape')return;
    event.preventDefault();finish(event.key==='Enter',true);
   });return
  }
  if(a==='dup'){dupProj(id);projectsUI();return}
  if(a==='del'){if(b.dataset.sure){delProj(id);projectsUI()}else{b.dataset.sure='1';b.textContent='Точно удалить?';setTimeout(()=>{if(b.isConnected){delete b.dataset.sure;b.textContent='Удалить'}},3000)}return}}
 if(card)openProj(card.dataset.pid)});

// ===== Экспорт =====
// Формат записи: H.264 в MP4 (профиль High; для 2K/4K — уровень 5.1/5.2), иначе WebM
const pickMime=h=>{const lv=h>1088?['640033','640034','4d0033']:['640028','4d0028'],mp4=lv.map(l=>`video/mp4;codecs=avc1.${l},mp4a.40.2`).concat(['video/mp4;codecs=avc1,mp4a.40.2'],lv.map(l=>`video/mp4;codecs=avc1.${l},opus`),['video/mp4;codecs=avc1,opus','video/mp4;codecs=avc1']);return mp4.concat(['video/mp4','video/webm;codecs=vp9,opus','video/webm;codecs=vp8,opus','video/webm']).find(m=>window.MediaRecorder&&MediaRecorder.isTypeSupported(m))};
const MT=pickMime(720);
const EXP_RES=[['720','720p (HD)'],['1080','1080p (Full HD)'],['1440','1440p (2K)'],['2160','2160p (4K)']],EXP_BR=[['8000','8 000 кбит/с — лёгкий'],['14000','14 000 кбит/с — рекомендуемый'],['24000','24 000 кбит/с — высокий'],['44000','44 000 кбит/с — максимум для TikTok'],['60000','60 000 кбит/с — без сжатия на глаз'],['custom','Свой…']];
let expCfg={q:'hq',res:'1080',fps:'30',kbps:'14000',custom:30000};try{Object.assign(expCfg,JSON.parse(localStorage.getItem('shaker:export')||'{}'))}catch(e){}
let expPrevRes=0;
const editorModal=$('#modal'),editorWorkspace=$('.app');
let modalOpener=null;
function modal(h,b,acts,wide){
 if(editorModal.hidden)modalOpener=document.activeElement;
 hideMenu();
 $('.mcard').classList.toggle('wide',!!wide);
 $('#mh').textContent=h;
 $('#mb').innerHTML=b;
 $('#mb').scrollTop=0;
 $('#ma').replaceChildren(...acts.map(([label,action,style])=>{
  const button=document.createElement('button');
  button.textContent=label;
  if(style)button.className=style;
  button.onclick=action;
  return button;
 }));
 editorModal.hidden=false;
 editorWorkspace.inert=true;
 ($('#mb [autofocus]')||$('#mh')).focus({preventScroll:true});
}
function closeM(){
 if(editorModal.hidden)return;
 $('#mb video')?.pause();
 editorModal.hidden=true;
 editorWorkspace.inert=false;
 if(modalOpener?.isConnected)modalOpener.focus({preventScroll:true});
 modalOpener=null;
}

// Only timeline metadata crosses the assistant boundary. The editor validates every mutation again.
const agentEffectTypes=[...new Set([...FXI.map(item=>item.list[0][0]),'color','vignette','letterbox'])];
function editBusy(){return !!(drag||exportSetupBusy||sceneBusy||PC.busy||(exporting&&(!PC.job||offx!==PC.job)))}
function editorContext(){
 return {
  revision:revisionToken(),duration:projDur(),fps:pfps,playhead:PC.job?.t0??t,aspect,busy:editBusy(),
  aspects:ASP.map(([id])=>id),
  clips:clips.map(clip=>{
   const kind=med(clip.mid)?.kind||'clip';
   return {id:clip.id,start:clip.start,duration:cdur(clip),kind,locked:trLocked(clip),muted:clip.mute,selected:msel.has('c:'+clip.id)||selClip()===clip,volumeEditable:!clip.freeze&&['audio','video','comp'].includes(kind)};
  }),
  effects:agentEffectTypes.map(type=>({type,name:FX[type].n})),
 };
}
function editTransaction(expected,apply){
 if(expected!==revisionToken())throw new Error('Проект изменился. Подготовь новый план.');
 if(editBusy())throw new Error('Дождись завершения текущей операции.');
 pcStop();pause();
 const before=snap0(),beforeAspect=aspect,playhead=t,oldSelection=sel,oldMulti=new Set(msel);
 let result;
 try{result=apply()}catch(error){
  if(snap0()!==before){sel=oldSelection;msel=oldMulti;t=playhead;restoreSnap(before)}
  throw error;
 }
 if(!result.changed)return result;
 if(hi>=0)hist[hi]=before;
 normRows(true);
 $('#asp').value=aspect;
 if(beforeAspect!==aspect)setSize(true);
 seek(clamp(t,0,projDur()));push();tl();insp();dirty=true;
 return {...result,undoToken:revisionToken()};
}
function addEditorMarker(time){
 const value=Math.round(time*100)/100;
 if(markers.some(marker=>Math.abs(marker-value)<.02))return false;
 markers.push(value);markers.sort((a,b)=>a-b);userMarked=true;return true;
}
function addEditorEffect(type,start,duration,params,strength=100){
 const effect=mkL(type,start,params,duration,'flat');
 Object.assign(effect,{start,dur:duration,full:false,mix:strength});
 layers.push(effect);
}
const within=(value,min,max)=>Number.isFinite(value)&&value>=min&&value<=max;
function applyEditorPlan(actions,revision){
 const duration=projDur(),minimum=1/pfps;
 if(!Array.isArray(actions)||actions.length<1||actions.length>12)throw new Error('План должен содержать от 1 до 12 действий.');
 for(const action of actions){
  if(!action||typeof action!=='object'||Array.isArray(action))throw new Error('В плане есть недопустимое действие.');
  switch(action.type){
   case 'set_aspect':if(ASP.some(([id])=>id===action.aspect))continue;break;
   case 'split':if(typeof action.clipId==='string'&&within(action.time,0,duration))continue;break;
   case 'add_effect':if(agentEffectTypes.includes(action.effect)&&within(action.start,0,duration-minimum+1e-6)&&within(action.duration,minimum-1e-6,Math.min(30,duration-action.start)+1e-6)&&within(action.strength??100,0,100))continue;break;
   case 'set_volume':if(typeof action.clipId==='string'&&within(action.volume,0,200))continue;break;
   case 'set_marker':if(within(action.time,0,duration))continue;break;
  }
  throw new Error('План содержит недопустимую команду или параметры.');
 }
 return editTransaction(revision,()=>{
  let changed=0;
  for(const action of actions){
   switch(action.type){
    case 'set_aspect':if(aspect!==action.aspect){aspect=action.aspect;changed++}break;
    case 'split':{
     const clip=clipById(action.clipId);
     if(!clip||trLocked(clip))throw new Error('Клип больше не доступен для разрезания.');
     if(!splitClip(clip,action.time))throw new Error('Место разреза слишком близко к краю клипа.');
     changed++;break;
    }
    case 'add_effect':addEditorEffect(action.effect,action.start,action.duration,undefined,action.strength??100);changed++;break;
    case 'set_volume':{
     const clip=clipById(action.clipId);
     if(!clip||trLocked(clip)||clip.freeze||!['audio','video','comp'].includes(med(clip.mid)?.kind))throw new Error('Громкость этого клипа недоступна для изменения.');
     if(clip.vol===action.volume&&clip.kf.vol.every(key=>key.v===action.volume&&!key.phase))break;
     clip.vol=action.volume;
     for(const key of clip.kf.vol){key.v=action.volume;delete key.sampled;delete key.phase}
     changed++;break;
    }
    case 'set_marker':if(addEditorMarker(action.time))changed++;break;
   }
  }
  return {changed,summary:changed?`Применено действий: ${changed}`:'Проект уже соответствует плану'};
 });
}
window.miroEditor=Object.freeze({context:editorContext,applyPlan:applyEditorPlan});

function waitUntilAbort(pending,signal){
 if(!signal)return pending;
 return new Promise((resolve,reject)=>{
  const aborted=()=>reject(signal.reason);
  pending.then(resolve,reject).finally(()=>signal.removeEventListener('abort',aborted));
  if(signal.aborted)aborted();else signal.addEventListener('abort',aborted,{once:true});
 });
}
const autoEditClipCount=()=>clips.filter(clip=>!onATr(clip)&&isVis(med(clip.mid))&&!med(clip.mid).missing).length;
async function autoEditCandidates(strategy,selection,signal,report,from,until){
 if(strategy==='audio'){
  const clip=selection&&hasAud(med(selection.mid))?selection:beatClips()[0];
  const source=clip&&med(clip.mid);
  if(!source)return [];
  report(.1,'Анализ звука');
  if(source.audio===null)await waitUntilAbort(analyze(source),signal);
  signal?.throwIfAborted();
  return beatsFrom(clip);
 }
 if(strategy==='scenes'){
  const pool=sceneClips(med(selection?.mid)?.kind==='video'?'sel':'main').filter(clip=>clip.start<until&&cend(clip)>from).slice(0,6);
  const positions=[];
  for(let index=0;index<pool.length;index++){
   signal?.throwIfAborted();
   const clip=pool[index];
   const start=srcAt(clip,Math.max(0,from-clip.start)),end=srcAt(clip,Math.min(cdur(clip),until-clip.start));
   const points=await detectScenes(med(clip.mid),sceneSens,p=>report((index+p)/pool.length*.8,'Поиск смен кадров'),{start,end,signal});
   for(const time of points){if(time>clip.in&&time<clip.out)positions.push(tlOfSrc(clip,time))}
  }
  return positions;
 }
 return [];
}
async function applyAutoEdit(recipe,{signal,onProgress}={}){
 const revision=revisionToken();
 if(!autoEditClipCount())throw new Error('Добавь видео или фото на таймлайн.');
 if(editBusy())throw new Error('Дождись окончания текущей операции.');
 if(!recipe||!within(recipe.spacing,.1,30)||!Number.isInteger(recipe.maxMarks)||!within(recipe.maxMarks,1,32)||
    !Array.isArray(recipe.effects)||!recipe.effects.length||recipe.effects.length>8||
    !recipe.effects.every(effect=>FX[effect.type]&&within(effect.duration,.04,12))||
    !['even','audio','scenes'].includes(recipe.analysis)||
    (recipe.aspect&&!ASP.some(([id])=>id===recipe.aspect))||
    (recipe.fps&&!PFPS.includes(recipe.fps)))throw new Error('Настройки автоэдита недоступны.');
 const selection=selClip(),duration=projDur();
 const from=recipe.highlight&&selection?selection.start:0;
 const until=Math.min(duration,recipe.highlight?from+recipe.highlight:duration);
 const report=(fraction,message)=>onProgress?.(fraction,message);
 signal?.throwIfAborted();
 let positions=[];
 try{positions=await autoEditCandidates(recipe.analysis,selection,signal,report,from,until)}catch(error){signal?.throwIfAborted()}
 signal?.throwIfAborted();
 const cuts=[];
 const consider=time=>{
  const point=snapF(time);
  if(point>=from&&point<until-1/pfps&&(cuts.length===0||point-cuts.at(-1)>=recipe.spacing-1/pfps))cuts.push(point);
 };
 for(const time of positions.sort((a,b)=>a-b)){if(cuts.length>=recipe.maxMarks)break;consider(time)}
 const fallback=recipe.analysis!=='even'&&!cuts.length;
 if(!cuts.length){
  for(let point=from;point<until&&cuts.length<recipe.maxMarks;point+=recipe.spacing)consider(point);
 }
 if(!cuts.length)throw new Error('Для этого автоэдита нужен отрезок длиннее одного кадра.');
 report(.9,'Применение автоэдита');
 return editTransaction(revision,()=>{
  let changed=0,splits=0;
  if(recipe.aspect&&recipe.aspect!==aspect){aspect=recipe.aspect;changed++}
  let index=0;
  for(const time of cuts){
   if(addEditorMarker(time))changed++;
   if(recipe.split){
    const clip=clips.find(item=>isMainC(item)&&!trLocked(item)&&time-item.start>=1/pfps-1e-9&&cend(item)-time>=1/pfps-1e-9);
    if(clip&&splitClip(clip,time)){changed++;splits++}
   }
   const preset=recipe.effects[index++%recipe.effects.length];
   const length=Math.min(preset.duration,until-time);
   if(length>0){addEditorEffect(preset.type,time,length,preset.params);changed++}
  }
  if(recipe.fps&&recipe.fps!==pfps){pfps=recipe.fps;changed++}
  const details=[`Акценты: ${cuts.length}`,splits?`разрезы: ${splits}`:'',fallback?'метки расставлены через равные интервалы':''].filter(Boolean);
  return {changed,description:details.join(' · ')};
 });
}
window.miroAutoEdits?.attach({
 getState:()=>({duration:projDur(),clipCount:autoEditClipCount(),audioAvailable:beatClips().length>0,busy:editBusy()}),
 apply:applyAutoEdit,
 undo:token=>{if(token!==revisionToken()||hi<=0||editBusy())return false;pcStop();pause();undo();return true},
});
// WebView encoding remains available on systems without the native encoder.
const CAN_LL=IS_APP&&!!(window.shaker&&window.shaker.wOpen)&&typeof OffscreenCanvas!=='undefined'&&typeof createImageBitmap!=='undefined';
let nativeFormats;
let exportSetupBusy=false;
const noNativeFormats=Object.freeze({mp4:false,mov:false});
const exportFormat=quality=>quality==='lossless'?'mov':'mp4';
const legacySupports=quality=>quality==='lossless'?CAN_LL:!!MT||HAS_WC;
const hqBps=(w,h,fr)=>Math.round(clamp(w*h*fr*.9,20e6,160e6));

function getNativeFormats(){
 if(!window.shaker?.nativeExportStatus)return Promise.resolve(noNativeFormats);
 nativeFormats??=window.shaker.nativeExportStatus().then(status=>({mp4:status?.mp4===true,mov:status?.mov===true})).catch(()=>noNativeFormats);
 return nativeFormats;
}
function nativeSupports(status,quality,width,height){
 return status[exportFormat(quality)]&&width<=3840&&height<=3840&&width*height<=3840*2160;
}
function exportOptions(status){
 return [...(status.mp4||HAS_WC?[['hq','MP4 — высокое качество']]:[]),
  ...(status.mov||CAN_LL?[['lossless','MOV — без потерь']]:[]),
  ...(status.mp4||legacySupports('std')?[['std',status.mp4?'MP4 — по битрейту':'MP4 или WebM — по битрейту']]:[])];
}
function showExportOptions(status){
 const options=exportOptions(status);
 if(!options.length){toast('В этом окне экспорт видео недоступен');return}
 pause();ensureCtx();
 const duration=projDur();
 const missing=clips.some(c=>{const m=med(c.mid);return!m||m.missing});
 if(!options.some(option=>option[0]===expCfg.q))expCfg.q=options[0][0];
 modal('Экспорт',`<label class="f"><span>Название</span><input type="text" id="en" value="${esc(pname)}" maxlength="60"></label>${selc('id','eq','Формат и качество',options,expCfg.q)}<p class="mu" id="eqh" style="margin:-4px 0 10px"></p><div class="g2">${selc('id','er','Разрешение',EXP_RES,String(expCfg.res))}${selc('id','efp','Частота кадров',PFPS.map(v=>[String(v),v+' к/с']),String(expCfg.fps))}</div><div id="eratew">${selc('id','eb','Битрейт',EXP_BR,String(expCfg.kbps))}</div><label class="f" id="ebcw"><span>Свой битрейт, кбит/с</span><input type="number" id="ebc" min="1000" max="150000" step="1000" value="${+expCfg.custom||30000}"></label><p class="mu" id="einfo" style="margin:0 0 6px"></p><p class="hint" id="ewarn" style="margin:0;color:#ffcf6b"></p>${missing?'<p style="margin:6px 0 0;color:#ff8a7a">Некоторые файлы не найдены. Их участки в видео будут чёрными.</p>':''}`,[['Отмена',closeM],['Экспорт',()=>startExport(status),'acc']]);
 const update=()=>{
  const quality=$('#eq').value;
  const resolution=+$('#er').value;
  const frameRate=+$('#efp').value;
  const custom=$('#eb').value==='custom';
  const [width,height]=dimsFor(1,resolution);
  const native=nativeSupports(status,quality,width,height);
  const kbps=quality==='hq'?Math.round(hqBps(width,height,frameRate)/1000):custom?clamp(+$('#ebc').value||30000,1000,150000):+$('#eb').value;
  $('#eratew').hidden=quality!=='std';
  $('#ebcw').hidden=quality!=='std'||!custom;
  $('#eqh').textContent=quality==='lossless'?'Кадры PNG и звук PCM. Для архива и продолжения монтажа. Файл может занимать несколько гигабайт.':quality==='hq'?'MP4 с высоким битрейтом для публикации и просмотра.':'Задай битрейт, чтобы выбрать баланс размера и качества.';
  $('#einfo').textContent=`${width}×${height} · ${frameRate} к/с · ${fmtTC(duration)}${quality==='lossless'?'':` · ≈ ${(kbps*duration/8000).toFixed(1)} МБ`}`;
  $('#ewarn').textContent=!native&&!legacySupports(quality)?'Этот размер кадра недоступен. Уменьши разрешение.':!native&&status[exportFormat(quality)]?'Для этого размера кадра будет использован обычный экспорт.':'';
  $('#ewarn').hidden=!$('#ewarn').textContent;
  $('#ma .acc').disabled=!native&&!legacySupports(quality);
 };
 for(const id of ['eq','er','efp','eb','ebc'])$('#'+id).addEventListener('input',update);
 update();
}

$('#exp').onclick=async()=>{
 if(exporting||exportSetupBusy)return;
 exportSetupBusy=true;
 try{showExportOptions(await getNativeFormats())}finally{exportSetupBusy=false}
};

async function startExport(status){
 const quality=$('#eq').value;
 const resolution=+$('#er').value;
 const frameRate=+$('#efp').value;
 const bitrateOption=$('#eb').value;
 const custom=clamp(+$('#ebc').value||30000,1000,150000);
 const [width,height]=dimsFor(1,resolution);
 const options={quality,resolution,frameRate,width,height,bitrateKbps:quality==='hq'?Math.round(hqBps(width,height,frameRate)/1000):bitrateOption==='custom'?custom:+bitrateOption};
 setName($('#en').value);
 expCfg={q:quality,res:String(resolution),fps:String(frameRate),kbps:bitrateOption,custom};
 try{localStorage.setItem('shaker:export',JSON.stringify(expCfg))}catch{}
 await runExport(options,nativeSupports(status,quality,width,height));
}

async function runExport(options,useNative){
 if(exporting||exportSetupBusy)return;
 exportSetupBusy=true;
 const {quality,resolution,frameRate,bitrateKbps}=options;
 const format=exportFormat(quality);
 let path;
 const startButton=$('#ma .acc');
 if(startButton)startButton.disabled=true;
 try{
  if(!useNative&&!legacySupports(quality)){toast('Этот формат экспорта недоступен');return}
  if(useNative||format==='mov'){
   try{
    const destination=await window.shaker.outPick({name:`${safeName()}.${format}`,ext:format});
    if(!destination?.ok)return;
    path=destination.path;
   }catch{toast('Не удалось выбрать файл для экспорта');return}
  }
  pcStop();pause();
  fps=frameRate;expPrevRes=res;pvLock=true;res=resolution;setSize(true);sel=null;hovL=[];insp();tl();
  if(useNative){await exportNative(path,options);return}
  if(format==='mov'){await exportMov(path);return}
  if(HAS_WC){const result=await exportOffline(bitrateKbps,quality==='hq');if(result!=='fallback')return}
  await startRT(Math.min(bitrateKbps,150000));
 }finally{
  exportSetupBusy=false;
  if(startButton?.isConnected)startButton.disabled=false;
 }
}
async function startRT(kbps){const mt=pickMime(Math.min(W,H));if(!mt){restoreRes();closeM();toast('Этот браузер не записывает видео — открой в Chrome или Edge');return}const stream=cv.captureStream(fps);if(xdest)xdest.stream.getAudioTracks().forEach(tr=>stream.addTrack(tr));
 lastExt=mt.includes('mp4')?'mp4':'webm';chunks=[];try{rec=new MediaRecorder(stream,{mimeType:mt,videoBitsPerSecond:kbps*1000,audioBitsPerSecond:320000,videoBitrateMode:'constant'})}catch(e){rec=new MediaRecorder(stream,{mimeType:mt,videoBitsPerSecond:kbps*1000})}rec._mt=mt;rec._kbps=kbps;rec.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};rec.onstop=done;
 modal('Экспорт…',`<p class="mu" style="margin:0">${W}×${H} · ${fps} к/с · ${kbps.toLocaleString('ru-RU')} кбит/с · ${fmtTC(projDur())}. Не сворачивай окно.</p><div class="prog"><i id="pb"></i></div>`,[['Отмена',cancelExp]]);
 t=0;dirty=true;sync();await new Promise(r=>setTimeout(r,700));render();exporting=true;rec.start(250);play()}
// ---- Покадровый экспорт (WebCodecs) ----
// Каждый кадр строится для точного времени i/fps: исходники перематываются ровно на свой кадр,
// эффекты считаются для этого же момента, кадр сжимается H.264. Звук сводится отдельно с точностью
// до сэмпла (скорость, кривые, громкость, фейды), сжимается AAC (или Opus) и собирается в MP4.
// Скорость компьютера влияет только на время рендера, но не на плавность и не на синхрон.
const HAS_WC=!!(window.VideoEncoder&&window.VideoFrame&&window.AudioEncoder&&window.AudioData);
let offx=null;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const evt=(el,name,ms,signal)=>new Promise(resolve=>{
 if(signal?.aborted){resolve();return}
 const finish=()=>{clearTimeout(timer);el.removeEventListener(name,finish);signal?.removeEventListener('abort',finish);resolve()};
 const timer=setTimeout(finish,ms);
 el.addEventListener(name,finish,{once:true});
 signal?.addEventListener('abort',finish,{once:true});
});
const toU8=d=>d instanceof Uint8Array?new Uint8Array(d):ArrayBuffer.isView(d)?new Uint8Array(d.buffer.slice(d.byteOffset,d.byteOffset+d.byteLength)):new Uint8Array(d.slice(0));
async function pickVCodec(w,h,fr,bps,hq){const mbs=Math.ceil(w/16)*Math.ceil(h/16),rate=mbs*fr;
 const LV=[['28',8192,245760],['2a',8704,522240],['32',22080,589824],['33',36864,983040],['34',36864,2073600],['3c',139264,4177920]],lv=LV.filter(([,f,r])=>mbs<=f&&rate<=r).map(x=>x[0]);
 if(hq)for(const l of lv){const cfg={codec:'avc1.6400'+l,width:w,height:h,framerate:fr,bitrateMode:'quantizer',avc:{format:'avc'},latencyMode:'quality'};try{const r=await VideoEncoder.isConfigSupported(cfg);if(r&&r.supported)return cfg}catch(e){}}
 for(const pr of['6400','4d00','4200'])for(const l of lv)for(const mode of(hq?['variable','constant']:['constant','variable'])){const cfg={codec:'avc1.'+pr+l,width:w,height:h,bitrate:bps,framerate:fr,bitrateMode:mode,avc:{format:'avc'},latencyMode:'quality'};try{const r=await VideoEncoder.isConfigSupported(cfg);if(r&&r.supported)return cfg}catch(e){}}
 return null}
async function audioBuf(m,signal){if(m.abuf!==undefined)return m.abuf;try{const ab=await(await fetch(m.url,{signal})).arrayBuffer();const decoded=await new OfflineAudioContext(2,1,48000).decodeAudioData(ab);if(!signal?.aborted)m.abuf=decoded}catch{if(!signal?.aborted)m.abuf=null}return m.abuf}
// Сведение звука. Скорость без изменения тона — WSOLA (как «Сохранять высоту тона» в CapCut).
// Все клипы со звуком, включая клипы внутри сборных (их время пересчитывается в общее, звук обрезается окном сборного клипа)
function audClips(){const out=[];const walk=(cs,trs,off,win,par)=>{for(const c of cs){const m=med(c.mid),tr=trs.find(x=>x.id===c.tr);if(!m||c.freeze||c.mute||(tr&&tr.mute))continue;
  const st=c.start+off,vc=off?Object.assign({},c,{start:st}):c,a=Math.max(st,win[0]),b=Math.min(st+cdur(c),win[1]);if(b<=a)continue;
  if(m.kind==='comp'){walk(m.comp.clips,m.comp.tracks,st-c.in,[a,b],[...par,vc]);continue}
  if(!hasAud(m)||!(c.vol>0||(c.kf.vol&&c.kf.vol.some(k=>k.v>0))))continue;out.push({c:vc,a,b,par})}};walk(clips,tracks,0,[0,1e9],[]);return out}
async function mixAudio(PD,onp,job,list=audClips()){
 if(!list.length)return null;
 const SR=48000,N=Math.max(1,Math.round(PD*SR)),L=new Float32Array(N),R=new Float32Array(N);let any=false;
 let deadline=performance.now()+12;
 const handoff=()=>{
  if(job.cancel)throw'cancel';
  if(performance.now()<deadline)return null;
  return sleep(0).then(()=>{if(job.cancel)throw'cancel';deadline=performance.now()+12});
 };
 for(let k=0;k<list.length;k++){if(job.cancel)throw'cancel';const{c,a:wa,b:wb,par}=list[k],m=med(c.mid);onp(k/list.length);const ab=await audioBuf(m,job.signal);if(job.cancel)throw'cancel';if(!ab)continue;any=true;
  const d0=ab.getChannelData(0),d1=ab.numberOfChannels>1?ab.getChannelData(1):d0,sr=ab.sampleRate,len=ab.length,D=cdur(c),s0=Math.max(0,Math.round(Math.max(c.start,wa)*SR)),s1=Math.min(N,Math.round(Math.min(c.start+D,wb)*SR)),q=sr/SR;
  const stretch=c.pitch!==false&&(!!c.curve||Math.abs(c.speed-1)>1e-3);
  const gainBuf=new Float32Array(Math.max(1,s1-s0+1));for(let i=s0;i<=s1;i+=64){let g=gainOf(c,i/SR-c.start);for(const pp of par)g*=gainOf(pp,i/SR-pp.start);gainBuf.fill(g,i-s0,Math.min(s1+1,i+64)-s0);
   if((i-s0)%32768===0){const task=handoff();if(task)await task}}
  if(!stretch){for(let i=s0;i<s1;i++){const p=srcAt(c,i/SR-c.start)*sr,i0=Math.floor(p),f=p-i0;
   if(i0>=0&&i0+1<len){const g=gainBuf[i-s0];L[i]+=g*(d0[i0]+(d0[i0+1]-d0[i0])*f);R[i]+=g*(d1[i0]+(d1[i0+1]-d1[i0])*f)}
   if((i-s0)%32768===0){const task=handoff();if(task)await task}}}
  else{const GN=2048,HP=1024,win=new Float32Array(GN);for(let j=0;j<GN;j++)win[j]=.5-.5*Math.cos(2*Math.PI*j/GN);let prev=null;
   const smp=(d,p)=>{const i0=Math.floor(p);if(i0<0||i0+1>=len)return 0;const f=p-i0;return d[i0]+(d[i0+1]-d[i0])*f};
   for(let o=s0-HP;o<s1;o+=HP){let sp=srcAt(c,clamp((o+GN/2)/SR-c.start,0,D))*sr-GN/2*q;
    if(prev!==null){const nat=prev+HP*q;let best=0,bv=-Infinity;for(let dl=-384;dl<=384;dl+=12){let acc=0;for(let j=0;j<GN/2;j+=8){acc+=(smp(d0,sp+dl+j*q)+smp(d1,sp+dl+j*q))*(smp(d0,nat+j*q)+smp(d1,nat+j*q))}if(acc>bv){bv=acc;best=dl}}sp+=best}
    prev=sp;for(let j=0;j<GN;j++){const i=o+j;if(i<s0||i>=s1)continue;const g=gainBuf[i-s0]*win[j],p=sp+j*q;L[i]+=g*smp(d0,p);R[i]+=g*smp(d1,p)}
    if((o-s0)%4096===0){const task=handoff();if(task)await task}}}
  await sleep(0)}
 if(!any)return null;
 for(const X of[L,R])for(let i=0;i<N;i++){const x=X[i],a=x<0?-x:x;if(a>.9)X[i]=Math.sign(x)*(.9+.1*Math.tanh((a-.9)/.1));
  if(i%65536===0){const task=handoff();if(task)await task}}
 return{L,R,SR,N}}
async function encAudio(mx,job){const br=256000;let conf=null;
 for(const codec of['mp4a.40.2','opus']){const c={codec,sampleRate:mx.SR,numberOfChannels:2,bitrate:br};try{const r=await AudioEncoder.isConfigSupported(c);if(r&&r.supported){conf=c;break}}catch(e){}}
 if(!conf)return null;const out=[];let cfg=null,err=null;
 const ae=new AudioEncoder({output:(ch,md)=>{const b=new Uint8Array(ch.byteLength);ch.copyTo(b);out.push({data:b,ts:ch.timestamp,dur:ch.duration||(conf.codec==='opus'?20000:1024e6/mx.SR)});if(!cfg&&md&&md.decoderConfig&&md.decoderConfig.description)cfg=toU8(md.decoderConfig.description)},error:e=>{err=e}});
 ae.configure(conf);const F=1024;
 for(let i=0;i<mx.N;i+=F){if(job.cancel){ae.close();throw'cancel'}if(err)throw err;const n=Math.min(F,mx.N-i),buf=new Float32Array(n*2);buf.set(mx.L.subarray(i,i+n),0);buf.set(mx.R.subarray(i,i+n),n);const ad=new AudioData({format:'f32-planar',sampleRate:mx.SR,numberOfFrames:n,numberOfChannels:2,timestamp:Math.round(i*1e6/mx.SR),data:buf});ae.encode(ad);ad.close();if(ae.encodeQueueSize>32)await sleep(0)}
 await ae.flush();ae.close();if(err)throw err;
 return{codec:conf.codec==='opus'?'opus':'aac',sr:mx.SR,ch:2,cfg,chunks:out,br}}
// Подготовить все исходники к кадру в момент tt: каждое видео перематывается точно на свой кадр
async function prepFrame(tt,signal){const need=[];const live=new Set();prepCollect(tt,need,live);
 for(const[id,e]of els)if(!e.el.paused)e.el.pause();
 await prepNeed(need,signal)}
function prepCollect(tt,need,live){
 for(const tr of tracks){if(tr.type!=='video'||tr.hide)continue;for(const c of clips){if(c.tr!==tr.id)continue;const m=med(c.mid);if(m&&m.kind==='comp'){if(tt>=c.start&&tt<cend(c)){const lt=srcAt(c,tt-c.start);withScope(m.comp,lt,()=>prepCollect(lt,need,live))}continue}if(!m||m.kind!=='video'||m.missing)continue;
  if(tt>=c.start&&tt<cend(c)){const e=elFor(c);if(!e)continue;live.add(c.id);need.push([e,srcAt(c,tt-c.start)])}
  else if(c.start>tt&&c.start-tt<1.2){const e=elFor(c);if(e){live.add(c.id);if(e.g)e.g.gain.value=0}}}}}
async function prepNeed(need,signal){
 await Promise.all(need.map(async([e,want])=>{const el=e.el;if(e.g)e.g.gain.value=0;el.muted=true;
  if(el.readyState<1)await evt(el,'loadedmetadata',10000,signal);if(signal?.aborted)return;
  const du=isFinite(el.duration)?el.duration:1e9,x=clamp(want+.001,0,Math.max(0,du-.002));
  if(Math.abs(el.currentTime-x)>.0005||el.readyState<2){el.currentTime=x;await evt(el,'seeked',10000,signal)}
  if(!signal?.aborted&&el.readyState<2)await evt(el,'loadeddata',4000,signal)}))}

async function sendNativeAudio(mix,job,send){
 const samplesPerBlock=1<<18;
 const pcm16=sample=>Math.round(clamp(sample,-1,1)*(sample<0?32768:32767));
 for(let index=0;index<mix.N;index+=samplesPerBlock){
  if(job.cancel)throw'cancel';
  const count=Math.min(samplesPerBlock,mix.N-index);
  const block=new ArrayBuffer(count*4);
  const samples=new DataView(block);
  for(let frame=0;frame<count;frame++){
   samples.setInt16(frame*4,pcm16(mix.L[index+frame]),true);
   samples.setInt16(frame*4+2,pcm16(mix.R[index+frame]),true);
  }
  await send(block);
 }
}

function directExportSource(width,height,duration,frameRate){
 if(clips.length!==1||layers.length)return null;
 const clip=clips[0],source=med(clip.mid),track=trOf(clip.tr);
 if(source?.kind!=='video'||source.missing||!source.path||!source.w||!source.h||!track?.main||track.type!=='video'||track.hide)return null;
 if(clip.start!==0||clip.freeze||clip.speed!==1||clip.curve||clip.pitch!==true||clip.fit!=='cover'||clip.blend!=='source-over')return null;
 if(!Number.isFinite(clip.in)||!Number.isFinite(clip.out)||clip.in<0||clip.out>source.dur+.001||clip.out<=clip.in)return null;
 if(Math.abs(clip.out-clip.in-duration)>.5/frameRate+1e-6)return null;
 if(clip.ain.t!=='none'||clip.aout.t!=='none'||clip.fin!==0||clip.fout!==0||clip.vol!==100)return null;
 if(clip.tf.x!==0||clip.tf.y!==0||clip.tf.s!==100||clip.tf.r!==0||clip.tf.o!==100||Object.values(clip.kf).some(keys=>keys.length))return null;
 if(Math.abs(width-height*source.w/source.h)>1||Math.abs(height-width*source.h/source.w)>1)return null;
 return {inputPath:source.path,startSeconds:clip.in,durationSeconds:duration,hasAudio:!clip.mute&&!track.mute};
}

async function exportNative(path,options){
 const sh=window.shaker;
 const {quality,frameRate,bitrateKbps}=options;
 const format=exportFormat(quality);
 const width=W,height=H;
 const frameCount=Math.max(1,Math.round(projDur()*frameRate));
 const duration=frameCount/frameRate;
 const direct=sh.nativeExportDirect?directExportSource(width,height,duration,frameRate):null;
 const sources=audClips();
 const used=new Set(sources.map(({c})=>c.mid));
 const previousTime=t;
 const controller=new AbortController();
 const job=offx={cancel:false,native:true,signal:controller.signal};
 let opened=false,committed=false,stopRequest,unlistenProgress;
 const stop=()=>stopRequest??=sh.nativeExportCancel().catch(()=>{});
 job.requestCancel=()=>{
  if(job.cancel)return;
  job.cancel=true;
  controller.abort();
  const button=$('#ma button');if(button)button.disabled=true;
  const message=$('#xst');if(message)message.textContent='Останавливаю…';
  if(opened)void stop();
 };
 const check=()=>{if(job.cancel)throw'cancel'};
 const displayProgress=(fraction,message)=>{
  const progress=$('#native-export-progress');
  if(job.cancel||!progress)return;
  const percent=Math.round(clamp(fraction,0,1)*100);
  progress.setAttribute('aria-valuenow',String(percent));
  $('#pb').style.width=`${percent}%`;
  $('#xst').textContent=message;
 };
 exporting=true;
 modal('Экспорт…',`<p class="mu" style="margin:0">${format.toUpperCase()} · ${width}×${height} · ${frameRate} к/с · ${fmtTC(duration)}</p><div class="prog" id="native-export-progress" role="progressbar" aria-label="Экспорт видео" aria-valuenow="0" aria-valuemin="0" aria-valuemax="100"><i id="pb"></i></div><p class="mu" id="xst" style="margin:6px 0 0">Подготовка…</p>`,[['Отмена',job.requestCancel]]);
 try{
  const config={path,width,height,fps:frameRate,format,bitrateKbps};
  let result;
  if(direct){
   displayProgress(0,'Сохраняю видео…');
   unlistenProgress=await sh.onNativeExportProgress?.(fraction=>{
    if(Number.isFinite(fraction))displayProgress(fraction,fraction<.98?'Сохраняю видео…':'Завершаю запись…');
   }).catch(()=>{});
   check();
   opened=true;
   result=await sh.nativeExportDirect({...config,...direct});
  }else{
   displayProgress(0,'Свожу звук…');
   let mix=await mixAudio(duration,progress=>displayProgress(progress*.04,'Свожу звук…'),job,sources);
   check();
   await sh.nativeExportBegin({...config,hasAudio:!!mix});
   opened=true;
   check();
   if(mix){displayProgress(.04,'Подготавливаю звуковую дорожку…');await sendNativeAudio(mix,job,sh.nativeExportAudio);mix=null}
   check();
   await sh.nativeExportStartVideo();
   let lastUi=0,pendingFrame=null;
   const start=performance.now();
   const drain=async()=>{
    const failure=await pendingFrame;
    if(failure)throw failure.error;
   };
   for(let index=0;index<frameCount;index++){
    check();
    t=index/frameRate;
    await prepFrame(t,job.signal);
    check();
    const frame=render(true);
    const pixels=frame.getContext('2d').getImageData(0,0,width,height).data;
    // At most one frame is being written while the next one is prepared.
    if(pendingFrame)await drain();
    check();
    pendingFrame=sh.nativeExportFrame(pixels.buffer).then(()=>null,error=>({error}));
    const now=performance.now();
    if(now-lastUi>=160||index===frameCount-1){
     lastUi=now;
     const renderRate=Math.max(.01,(index+1)*1000/Math.max(1,now-start));
     const seconds=Math.round((frameCount-index-1)/renderRate);
     const remaining=seconds>=60?`${Math.floor(seconds/60)} мин ${p2(seconds%60)} с`:`${seconds} с`;
     displayProgress(.05+.92*(index+1)/frameCount,`Кадр ${index+1} из ${frameCount} · осталось ≈ ${remaining}`);
    }
   }
   if(pendingFrame)await drain();
   check();
   displayProgress(.98,'Завершаю запись…');
   result=await sh.nativeExportFinish();
  }
  if(!result?.ok)throw new Error('Файл не удалось сохранить');
  committed=true;
  lastBlob=null;lastPath=result.path;lastExt=format;
  const size=(result.size/1048576).toFixed(1);
  const playback=format==='mp4'?`<video controls playsinline crossorigin="anonymous" src="${esc(sh.mediaUrl(result.path))}"></video>`:'';
  modal('Готово',`${playback}<p class="mu" id="dlmsg" style="overflow-wrap:anywhere">Сохранено: ${esc(result.path)}</p><p class="mu">${width}×${height} · ${frameRate} к/с · ${size} МБ</p>`,[['Закрыть',closeM],['Показать в папке',()=>sh.showInFolder(result.path).catch(()=>toast('Не удалось открыть папку')),'acc']]);
 }catch(error){
  if(job.cancel||error==='cancel'){closeM();toast('Экспорт отменён');return}
  const actions=[['Закрыть',closeM]];
  if(legacySupports(quality))actions.push(['Повторить другим способом',()=>runExport(options,false),'acc']);
  modal('Экспорт не удался',`<p class="mu">Не получилось сохранить ${format.toUpperCase()}.</p><details><summary>Подробности</summary><pre class="mu" style="white-space:pre-wrap;overflow-wrap:anywhere">${esc(String(error?.message||error).slice(-1200))}</pre></details>`,actions);
 }finally{
  try{await unlistenProgress?.()}catch{}
  if(opened&&!committed)await stop();
  offx=null;exporting=false;t=committed?0:previousTime;dirty=true;restoreRes();updPH();
  for(const m of media)if(used.has(m.id))delete m.abuf;
 }
}

// Кадр холста → YUV 4:2:0, BT.709, ограниченный диапазон (16–235) — стандарт для TikTok, телефонов и плееров.
// Так цвета на любом устройстве совпадают с тем, что в превью (без блёклости и пересвета).
let YB=null;
function yuvFrame(i){const w=W,h=H,px=ctx.getImageData(0,0,w,h).data,ys=w*h,cs=(w>>1)*(h>>1);if(!YB||YB.length!==ys+2*cs)YB=new Uint8Array(ys+2*cs);const Y=YB,U=ys,V=ys+cs,hw=w>>1;
 for(let y=0;y<h;y++){let p=y*w*4,o=y*w;for(let x=0;x<w;x++,p+=4)Y[o+x]=16+(((54*px[p]+183*px[p+1]+19*px[p+2])*219/255+128)>>8)}
 for(let y=0;y<h;y+=2){for(let x=0;x<w;x+=2){const p=(y*w+x)*4,q=p+w*4,r=px[p]+px[p+4]+px[q]+px[q+4],g=px[p+1]+px[p+5]+px[q+1]+px[q+5],b=px[p+2]+px[p+6]+px[q+2]+px[q+6],k=(y>>1)*hw+(x>>1);
  Y[U+k]=Math.max(16,Math.min(240,Math.round(128+(-.1146*r-.3854*g+.5*b)*224/1020)));Y[V+k]=Math.max(16,Math.min(240,Math.round(128+(.5*r-.4542*g-.0458*b)*224/1020)))}}
 return new VideoFrame(Y,{format:'I420',codedWidth:w,codedHeight:h,timestamp:Math.round(i*1e6/fps),duration:Math.round(1e6/fps),colorSpace:{primaries:'bt709',transfer:'bt709',matrix:'bt709',fullRange:false}})}
async function exportOffline(kbps,hq){const PD=projDur(),NF=Math.max(1,Math.round(PD*fps)),vc=await pickVCodec(W,H,fps,kbps*1000,hq);if(!vc)return'fallback';const QP=vc.bitrateMode==='quantizer'?{avc:{quantizer:12}}:{};
 const job=offx={cancel:false};exporting=true;pause();
 modal('Экспорт…',`<p class="mu" style="margin:0">${W}×${H} · ${fps} к/с · ${vc.bitrateMode==='quantizer'?'максимальное качество (QP 12)':kbps.toLocaleString('ru-RU')+' кбит/с'} · ${fmtTC(PD)} · покадровый рендер</p><div class="prog"><i id="pb"></i></div><p class="mu" id="xst" style="margin:6px 0 0">Подготовка…</p>`,[['Отмена',()=>{job.cancel=true;const b=$('#xst');if(b)b.textContent='Останавливаю…'}]]);
 const st=(p,txt)=>{const b=$('#pb');if(b)b.style.width=(clamp(p,0,1)*100).toFixed(1)+'%';const x=$('#xst');if(x&&!job.cancel)x.textContent=txt};
 let ve=null;const used=new Set(clips.map(c=>c.mid));
 try{
  st(0,'Свожу звук…');const mx=await mixAudio(PD,p=>st(p*.04,'Свожу звук…'),job);
  let au=null;if(mx){st(.04,'Сжимаю звук…');au=await encAudio(mx,job)}
  const vch=[];let vcfg=null,verr=null;
  ve=new VideoEncoder({output:(ch,md)=>{const b=new Uint8Array(ch.byteLength);ch.copyTo(b);vch.push({data:b,key:ch.type==='key',ts:ch.timestamp});if(md&&md.decoderConfig&&md.decoderConfig.description)vcfg=toU8(md.decoderConfig.description)},error:e=>{verr=e}});
  ve.configure(vc);const gop=Math.max(1,Math.round(fps*2)),t0=performance.now();let lastUi=0;
  for(let i=0;i<NF;i++){if(job.cancel)throw'cancel';if(verr)throw verr;
   t=i/fps;await prepFrame(t);if(job.cancel)throw'cancel';render();
   const vf=yuvFrame(i);ve.encode(vf,{keyFrame:i%gop===0,...QP});vf.close();
   while(ve.encodeQueueSize>4){if(verr)throw verr;await sleep(1)}
   const now=performance.now();if(now-lastUi>150||i===NF-1){lastUi=now;const el=(now-t0)/1000,left=el/(i+1)*(NF-i-1);updPH();st(.05+.95*(i+1)/NF,`Кадр ${i+1} из ${NF} · ${((i+1)/el).toFixed(1)} к/с рендера · осталось ≈ ${left>=60?Math.floor(left/60)+' мин '+p2(Math.ceil(left%60))+' с':Math.ceil(left)+' с'}`)}}
  st(1,'Сохраняю файл…');await ve.flush();if(verr)throw verr;ve.close();ve=null;
  if(!vcfg||!vch.length)throw new Error('кодер не отдал данные');
  for(let i=1;i<vch.length;i++)if(vch[i].ts<vch[i-1].ts)throw new Error('порядок кадров');
  const blob=muxMP4({video:{w:W,h:H,fps,avcC:vcfg,chunks:vch},audio:au});
  lastExt='mp4';offx=null;exporting=false;t=0;dirty=true;
  showDone(blob,kbps,au?(au.codec==='aac'?' · H.264 + AAC':' · H.264 + Opus'):' · без звука');return'ok'}
 catch(e){if(ve)try{ve.close()}catch(err){}offx=null;exporting=false;dirty=true;
  if(e==='cancel'){restoreRes();closeM();toast('Экспорт отменён');return'cancel'}
  console.warn('Покадровый экспорт не удался:',e);toast('Покадровый экспорт не удался — пробую запись в реальном времени');return'fallback'}
 finally{for(const m of media)if(used.has(m.id))delete m.abuf}}
// ---- Экспорт без потерь (программа .exe): каждый кадр → PNG (сжатие без потерь, параллельно в нескольких потоках),
// звук → PCM 16 бит; всё пишется в MOV прямо на диск. Пиксели в файле совпадают с превью 1 в 1.
const PNGW=`let c=null,g=null;onmessage=async e=>{const{bm,i}=e.data;try{if(!c||c.width!==bm.width||c.height!==bm.height){c=new OffscreenCanvas(bm.width,bm.height);g=c.getContext('2d',{alpha:false})}g.drawImage(bm,0,0);bm.close();const b=await c.convertToBlob({type:'image/png'}),ab=await b.arrayBuffer();postMessage({i,ab},[ab])}catch(err){postMessage({i,err:String(err)})}}`;
async function exportMov(out){const PD=projDur(),NF=Math.max(1,Math.round(PD*fps)),job=offx={cancel:false},used=new Set(clips.map(c=>c.mid)),sh=window.shaker;exporting=true;pause();let opened=false,ws=[],url='';
 modal('Экспорт…',`<p class="mu" style="margin:0">${W}×${H} · ${fps} к/с · без потерь (PNG + PCM) · ${fmtTC(PD)}</p><div class="prog"><i id="pb"></i></div><p class="mu" id="xst" style="margin:6px 0 0">Подготовка…</p>`,[['Отмена',()=>{job.cancel=true;const b=$('#xst');if(b)b.textContent='Останавливаю…'}]]);
 const st=(p,txt)=>{const b=$('#pb');if(b)b.style.width=(clamp(p,0,1)*100).toFixed(1)+'%';const x=$('#xst');if(x&&!job.cancel)x.textContent=txt};
 try{st(0,'Свожу звук…');const mx=await mixAudio(PD,p=>st(p*.04,'Свожу звук…'),job);if(job.cancel)throw'cancel';
  const r=await sh.wOpen(out);if(!r||!r.ok)throw new Error((r&&r.error)||'не получилось создать файл');opened=true;
  const H0=MOV.head();await sh.wWrite(H0.bytes.buffer);
  let A=null;if(mx){A={sr:mx.SR,ch:2,chunks:[],total:mx.N};const CH=mx.SR,q16=x=>{const v=Math.round(x*32767+(Math.random()-Math.random())*.5);return v>32767?32767:v<-32768?-32768:v};
   for(let i=0;i<mx.N;i+=CH){const n=Math.min(CH,mx.N-i),b=new Int16Array(n*2);for(let j=0;j<n;j++){b[2*j]=q16(mx.L[i+j]);b[2*j+1]=q16(mx.R[i+j])}A.chunks.push({off:await sh.wWrite(b.buffer),n})}}
  let NW=clamp((navigator.hardwareConcurrency||4)-1,2,6);
  // проверка потоков: если система их не даёт — жмём PNG в основном потоке (медленнее, результат тот же)
  try{url=URL.createObjectURL(new Blob([PNGW],{type:'text/javascript'}));const w0=new Worker(url),bm0=await createImageBitmap(new ImageData(2,2));
   const ok=await Promise.race([new Promise(r=>{w0.onmessage=e=>r(!!e.data.ab);w0.onerror=()=>r(false);w0.postMessage({bm:bm0,i:-1},[bm0])}),sleep(4000).then(()=>false)]);w0.terminate();if(!ok)NW=0}catch(e){NW=0}
  const res3=new Map(),frames=[];let busy=0,werr=null,next=0;ws=[...Array(NW)].map(()=>{const w=new Worker(url);w.onmessage=e=>{busy--;if(e.data.err)werr=e.data.err;else res3.set(e.data.i,e.data.ab)};w.onerror=e=>{werr=e.message||'ошибка потока'};return w});
  const flush=async()=>{while(res3.has(next)){const ab=res3.get(next);res3.delete(next);frames.push({off:await sh.wWrite(ab),size:ab.byteLength});next++}};
  const t0=performance.now();let lastUi=0,bytes=0;
  for(let i=0;i<NF;i++){if(job.cancel)throw'cancel';if(werr)throw new Error(werr);t=i/fps;await prepFrame(t);if(job.cancel)throw'cancel';render();
   if(NW){const bm=await createImageBitmap(cv);while(busy>=NW*2){if(werr)throw new Error(werr);await flush();await sleep(2)}ws[i%NW].postMessage({bm,i},[bm]);busy++}
   else{const bl=await new Promise(r=>cv.toBlob(r,'image/png'));if(!bl)throw new Error('кадр не сжался в PNG');res3.set(i,await bl.arrayBuffer())}await flush();
   const now=performance.now();if(now-lastUi>200||i===NF-1){lastUi=now;bytes=frames.reduce((a,f)=>a+f.size,0);const el=(now-t0)/1000,left=el/(i+1)*(NF-i-1);updPH();st(.05+.93*(i+1)/NF,`Кадр ${i+1} из ${NF} · ${((i+1)/el).toFixed(1)} к/с · записано ${(bytes/1073741824).toFixed(2)} ГБ · осталось ≈ ${left>=60?Math.floor(left/60)+' мин '+p2(Math.ceil(left%60))+' с':Math.ceil(left)+' с'}`)}}
  while(next<NF){if(job.cancel)throw'cancel';if(werr)throw new Error(werr);await sleep(5);await flush()}
  st(.99,'Дописываю файл…');const moov=MOV.moov({w:W,h:H,fps,frames,audio:A}),at=await sh.wWrite(moov.buffer);await sh.wPatch(H0.sizeAt,MOV.be(at-H0.mdatAt,8).buffer);
  const fin=await sh.wClose();opened=false;if(!fin||!fin.ok)throw new Error('файл не закрылся');
  offx=null;exporting=false;t=0;dirty=true;restoreRes();lastPath=fin.path;lastExt='mov';
  modal('Готово',`<p class="mu">${esc(fin.path)}<br>${W}×${H} · ${fps} к/с · без потерь: PNG + PCM 16 бит · ${(fin.size/1073741824).toFixed(2)} ГБ</p><p class="mu" style="margin:0">Каждый пиксель — как в превью. Открывай в VLC, DaVinci Resolve, Premiere или After Effects (стандартный плеер Windows такой файл не покажет). Для TikTok экспортируй ещё раз в режиме «Максимальное».</p>`,[['Закрыть',closeM],['Показать в папке',()=>sh.showInFolder(fin.path),'acc']]);return'ok'}
 catch(e){if(opened)await sh.wAbort().catch(()=>{});offx=null;exporting=false;restoreRes();dirty=true;
  if(e==='cancel'){closeM();toast('Экспорт отменён');return'cancel'}
  console.warn('MOV:',e);modal('Экспорт не удался',`<p class="mu">Не получилось записать файл без потерь (может, мало места на диске). Попробуй «Максимальное» или пришли этот текст:</p><pre style="white-space:pre-wrap;max-height:180px;overflow:auto;font-size:11px">${esc(String(e&&e.message||e)).slice(-1500)}</pre>`,[['Закрыть',closeM]]);return'error'}
 finally{for(const w of ws)w.terminate();if(url)URL.revokeObjectURL(url);for(const m of media)if(used.has(m.id))delete m.abuf}}
function endExport(){exporting=false;if(rec&&rec.state!=='inactive')rec.stop()}
function restoreRes(){pvLock=false;unmuteEls();if(expPrevRes&&expPrevRes!==res){res=expPrevRes;setSize();dirty=true}else setSize(true);expPrevRes=0;dirty=true}
function cancelExp(){exporting=false;if(rec){rec.onstop=null;if(rec.state!=='inactive')rec.stop()}pause();restoreRes();closeM();toast('Экспорт отменён')}
function done(){const mt=(rec&&rec._mt)||MT;showDone(new Blob(chunks,{type:mt.split(';')[0]}),rec&&rec._kbps,'')}
function showDone(blob,kb,extra){const ew=W,eh=H;lastBlob=blob;restoreRes();const url=URL.createObjectURL(lastBlob);modal('Готово',`<video controls playsinline src="${url}"></video><p class="mu">${esc(safeName())}.${lastExt} · ${ew}×${eh} · ${fps} к/с${kb?' · '+kb.toLocaleString('ru-RU')+' кбит/с':''} · ${(lastBlob.size/1048576).toFixed(1)} МБ${extra||''}</p><p class="mu" id="dlmsg" style="margin:0"></p>`,[['Закрыть',closeM],['Сохранить видео',saveFile,'acc']])}
async function saveFile(){const m=$('#dlmsg');if(!dl){m.textContent='Сохранение недоступно в этом окне.';return}try{m.textContent='Сохраняю…';await dl.save({filename:safeName()+'.'+lastExt,data:lastBlob});if(lastPath&&IS_APP){m.innerHTML='Сохранено: '+esc(lastPath)+' <button id="sif" style="margin-left:6px">Показать в папке</button>';$('#sif').onclick=()=>window.shaker.showInFolder(lastPath)}else m.textContent='Файл сохранён.'}catch(e){const c=e&&e.code;m.textContent=c==='declined'?'Сохранение отменено.':c==='rate_limited'?'Подожди пару секунд и нажми ещё раз.':c==='host_unavailable'?'Это приложение не сохраняет файлы — открой страницу в браузере.':'Не получилось сохранить файл.'}}
if(IS_APP){dl={save:async({filename,data})=>{
 const ext=filename.split('.').pop();
 let payload=data;
 if(typeof data==='string')payload=new TextEncoder().encode(data).buffer;
 if(data instanceof Blob&&!window.shaker.acceptsBlob)payload=await data.arrayBuffer();
 const result=await window.shaker.saveFile(filename,ext,payload);
 if(!result?.ok)throw{code:'declined'};
 lastPath=result.path;return{status:'saved'};
}}}
else if(window.claude&&window.claude.use)window.claude.use('downloads').then(x=>{dl=x}).catch(()=>{});

// для автопроверок: перейти к времени и отрисовать кадр
window.shakerTest={scenes:async(sv)=>{const o={};for(const m of media)if(m.kind==='video'){m.scn={};o[m.name]=await detectScenes(m,sv==null?sceneSens:sv,null)}return o},seek:x=>{pause();seek(x)},frame:()=>{render();return cv.toDataURL('image/png')},t:()=>t,blob:()=>lastBlob,fx:(type,start,over,d)=>{const L=mkL(type,start,over,d);layers.push(L);dirty=true;return L.id},clear:()=>{layers=[];dirty=true},clips:()=>clips.map(c=>({start:c.start,dur:cdur(c)})),clipSet:o=>{Object.assign(clips[0],o);window.miroTimeline.invalidate();dirty=true},sx:(start,dur)=>{const L=mkL('sxs',start,{chain:JSON.parse(JSON.stringify(SX_BUILTIN[0])),blur:.6},dur);L.dur=dur;layers.push(L);dirty=true},codec:(w,h,f,b)=>pickVCodec(w,h,f,b),layers:()=>layers.map(L=>[L.type,L.row,+L.start.toFixed(2)]),zoom:v=>setZoom(v)};

// ===== Горячие клавиши (переназначаются в окне «Клавиши») =====
// Сочетание записывается как Ctrl+Alt+Shift+Код, например Ctrl+KeyB или Shift+ArrowLeft.
const KEYNAMES={Space:'Пробел',ArrowLeft:'←',ArrowRight:'→',ArrowUp:'↑',ArrowDown:'↓',Delete:'Del',Backspace:'Backspace',Escape:'Esc',Equal:'=',Minus:'−',BracketLeft:'[',BracketRight:']',Comma:',',Period:'.',Slash:'/',Backslash:'\\',Semicolon:';',Quote:"'",Backquote:'`',Enter:'Enter',Tab:'Tab',Home:'Home',End:'End',PageUp:'PgUp',PageDown:'PgDn',Insert:'Ins',NumpadAdd:'Num +',NumpadSubtract:'Num −',NumpadMultiply:'Num *',NumpadDivide:'Num /',NumpadEnter:'Num Enter',NumpadDecimal:'Num .'};
const pretty=c=>c.split('+').map(p=>KEYNAMES[p]||(/^Key[A-Z]$/.test(p)?p.slice(3):/^Digit\d$/.test(p)?p.slice(5):/^Numpad\d$/.test(p)?'Num '+p.slice(6):p)).join('+');
const comboOf=e=>/^(Shift|Control|Alt|Meta|OS)(Left|Right)?$/.test(e.code)||!e.code?null:(e.ctrlKey||e.metaKey?'Ctrl+':'')+(e.altKey?'Alt+':'')+(e.shiftKey?'Shift+':'')+e.code;
let kmap={};try{const o=JSON.parse(localStorage.getItem('shaker:keys')||'{}');if(o&&typeof o==='object')for(const k in o)if(Array.isArray(o[k]))kmap[k]=o[k].filter(x=>typeof x==='string').slice(0,3)}catch(e){}
const saveKeys=()=>{try{localStorage.setItem('shaker:keys',JSON.stringify(kmap))}catch(e){}};
const KA=(id,name,grp,def,run,hidden)=>({id,name,grp,def,run,hidden});
const CORE=[
 KA('play','Играть / пауза','Воспроизведение',['Space'],()=>playing?pause():play()),
 KA('frameBack','Кадр назад','Воспроизведение',['ArrowLeft'],()=>{pause();seek(snapF(t)-1/pfps)}),
 KA('frameFwd','Кадр вперёд','Воспроизведение',['ArrowRight'],()=>{pause();seek(snapF(t)+1/pfps)}),
 KA('secBack','Секунда назад','Воспроизведение',['Shift+ArrowLeft'],()=>{pause();seek(t-1)}),
 KA('secFwd','Секунда вперёд','Воспроизведение',['Shift+ArrowRight'],()=>{pause();seek(t+1)}),
 KA('home','В начало','Воспроизведение',['Home'],()=>{pause();seek(0)}),
 KA('end','В конец','Воспроизведение',['End'],()=>{pause();seek(projDur())}),
 KA('prevCut','К предыдущей склейке','Воспроизведение',['ArrowUp'],()=>jumpCut(-1)),
 KA('nextCut','К следующей склейке','Воспроизведение',['ArrowDown'],()=>jumpCut(1)),
 KA('prevMark','К предыдущему флажку','Воспроизведение',['Shift+ArrowUp'],()=>jumpMark(-1)),
 KA('nextMark','К следующему флажку','Воспроизведение',['Shift+ArrowDown'],()=>jumpMark(1)),
 KA('fullscreen','Плеер во весь экран','Воспроизведение',['Alt+Enter'],()=>$('#fs').click()),
 KA('split','Разрезать','Монтаж',['Ctrl+KeyB'],()=>op('split')),
 KA('trimL','Убрать всё слева от плейхеда','Монтаж',['KeyQ'],()=>op('trimL')),
 KA('trimR','Убрать всё справа от плейхеда','Монтаж',['KeyW'],()=>op('trimR')),
 KA('del','Удалить выделенное','Монтаж',['Delete','Backspace'],()=>op('del')),
 KA('dup','Дублировать','Монтаж',['KeyD'],()=>op('dup')),KA('layerUp','Слой эффекта выше','Монтаж',['Alt+ArrowUp'],()=>layerAct('up')),KA('layerDown','Слой эффекта ниже','Монтаж',['Alt+ArrowDown'],()=>layerAct('down')),KA('pcSel','Предобработка выделенного','Монтаж',['Alt+KeyR'],()=>pcSel()),KA('pcAll','Предобработка всего проекта','Монтаж',['Alt+Shift+KeyR'],()=>pcRun(0,projDur(),'Весь проект')),KA('pcClr','Сбросить предобработку','Монтаж',[],()=>{pcClear();toast('Предобработка сброшена');if(tab==='pc')renderGrid()}),KA('fxEndM','Эффект: конец на кадр короче','Монтаж',['Alt+ArrowLeft'],()=>fxNudge('r',-1)),KA('fxEndP','Эффект: конец на кадр длиннее','Монтаж',['Alt+ArrowRight'],()=>fxNudge('r',1)),KA('fxStM','Эффект: начало на кадр раньше','Монтаж',['Alt+Shift+ArrowLeft'],()=>fxNudge('l',-1)),KA('fxStP','Эффект: начало на кадр позже','Монтаж',['Alt+Shift+ArrowRight'],()=>fxNudge('l',1)),
 KA('copy','Копировать','Монтаж',['Ctrl+KeyC'],()=>copySel(false)),
 KA('cut','Вырезать','Монтаж',['Ctrl+KeyX'],()=>copySel(true)),
 KA('paste','Вставить на плейхед','Монтаж',['Ctrl+KeyV'],()=>pasteAt(t)),
 KA('selAll','Выделить всё','Монтаж',['Ctrl+KeyA'],selAll),
 KA('deselect','Снять выделение','Монтаж',['Escape'],()=>{sel=null;msel=new Set();insp();tl()}),
 KA('freeze','Стоп-кадр','Монтаж',[],()=>op('freeze')),
 KA('detach','Отделить звук','Монтаж',[],()=>op('detach')),
 KA('xAudio','Извлечь звук из видео в файл','Монтаж',[],()=>{const c=selClip();if(c)extractAudio(med(c.mid));else toast('Выбери видеоклип на таймлайне или нажми правой кнопкой на видео в «Медиа»')}),
 KA('mute','Звук клипа вкл/выкл','Монтаж',[],toggleMute),
 KA('undo','Отменить','Монтаж',['Ctrl+KeyZ'],undo),
 KA('redo','Повторить','Монтаж',['Ctrl+Shift+KeyZ','Ctrl+KeyY'],redo),
 KA('zoomIn','Приблизить таймлайн','Таймлайн',['Equal','Ctrl+Equal'],()=>setZoom(pps*1.4)),
 KA('zoomOut','Отдалить таймлайн','Таймлайн',['Minus','Ctrl+Minus'],()=>setZoom(pps/1.4)),
 KA('fit','Вписать таймлайн в окно','Таймлайн',['Shift+KeyZ'],fitZoom),
 KA('snap','Прилипание вкл/выкл','Таймлайн',['KeyN'],toggleSnap),
 KA('magnet','Магнит основной дорожки вкл/выкл','Таймлайн',[],toggleMagnet),
 KA('marker','Флажок на плейхед','Флажки',['KeyM'],addMarker),
 KA('unmark','Убрать все флажки на таймлайне','Флажки',[],clearMarkers),
 KA('beats','Флажки по битам музыки','Флажки',[],findBeats),
 KA('scSel','Флажки на смены кадров (выбранный клип)','Флажки',[],()=>sceneMarkers('sel')),
 KA('scAll','Флажки на смены кадров (все клипы)','Флажки',['Shift+KeyM'],()=>sceneMarkers('all')),
 KA('scCut','Нарезать по сменам кадров','Флажки',[],cutOnScenes),
 KA('cutsMk','Флажки на все склейки','Флажки',[],cutsMarkers),
 KA('newProj','Новый проект','Проект',['Ctrl+Alt+KeyN'],newProject),
 KA('projects','Список проектов','Проект',['Ctrl+KeyO'],projectsUI),
 KA('import','Импорт файлов','Проект',['Ctrl+KeyI'],openImportDialog),
 KA('saveFile','Сохранить проект в файл','Проект',['Ctrl+KeyS'],()=>$('#bSaveP').click()),
 KA('export','Экспорт видео','Проект',['Ctrl+KeyE'],()=>$('#exp').click()),
 KA('keys','Окно горячих клавиш','Проект',['Ctrl+KeyK'],()=>keysUI()),
 KA('preset0','Пресет Удар-шейк на клип','Эффекты',['KeyR'],()=>addFromCatalog(presetItems()[0],'fx',t)),
 KA('mkComp','Создать сборный клип из выделенного','Монтаж',['Alt+KeyG'],makeComp),KA('unComp','Разобрать сборный клип','Монтаж',['Alt+Shift+KeyG'],unComp),KA('fxSave','Сохранить эффекты в мои пресеты','Эффекты',[],saveFxPreset),
 KA('markHere','Флажок здесь','Флажки',[],()=>{},true),KA('lbeats','Слой на все метки','Монтаж',[],()=>layerAct('beats'),true)];
function allActions(){const dyn=[];const add=(list,tb,pre)=>list.forEach(it=>dyn.push(KA('add:'+tb+':'+it.n,pre+it.n,'Эффекты',[],()=>addFromCatalog(it,tb,t))));add(FXI,'fx','Эффект: ');add(presetItems(),'fx','Пресет: ');return CORE.concat(dyn)}
const bindsOf=a=>kmap[a.id]||a.def;
const keyHint=id=>{const a=CORE.find(x=>x.id===id)||allActions().find(x=>x.id===id);const b=a?bindsOf(a):[];return b.length?pretty(b[0]):''};
function findAction(c){for(const a of allActions())if(!a.hidden&&bindsOf(a).includes(c))return a;return null}
function runAction(id){const a=allActions().find(x=>x.id===id);if(a)a.run()}
function assignKey(id,c){const acts=allActions();for(const a of acts)if(a.id!==id&&bindsOf(a).includes(c)){kmap[a.id]=bindsOf(a).filter(x=>x!==c);toast(`${pretty(c)} снята с «${a.name}»`)}const me=acts.find(x=>x.id===id);kmap[id]=[...bindsOf(me).filter(x=>x!==c),c].slice(-3);saveKeys();buildTbar()}
function keysUI(){keyCap=null;modal('Горячие клавиши',`<input type="text" id="ksearch" placeholder="Поиск действия или эффекта…" aria-label="Поиск" autofocus><div class="klist" id="klist"></div><p class="hint" style="margin:10px 0 0">Нажми «Назначить» и введи сочетание. Esc отменяет назначение. Если сочетание уже используется, оно перейдёт к новому действию.</p>`,[['Сбросить всё',()=>{kmap={};saveKeys();buildTbar();renderKeys();toast('Клавиши сброшены')}],['Готово',()=>{keyCap=null;closeM()},'acc']],true);renderKeys();$('#ksearch').oninput=renderKeys}
function renderKeys(){const box=$('#klist');if(!box)return;const q=(($('#ksearch')||{}).value||'').toLowerCase().trim();let h='',g='';for(const a of allActions()){if(a.hidden)continue;if(q&&!a.name.toLowerCase().includes(q))continue;if(a.grp!==g){g=a.grp;h+=`<h4>${esc(g)}</h4>`}const bs=bindsOf(a),cap=keyCap===a.id;h+=`<div class="krow${cap?' cap':''}"><span>${esc(a.name)}</span><span class="kb">${bs.map(c=>`<kbd>${esc(pretty(c))}<button data-kx="${esc(a.id)}" data-kc="${esc(c)}" aria-label="Убрать ${esc(pretty(c))}">×</button></kbd>`).join('')}${cap?'<em>Нажми клавишу…</em>':''}</span><button data-kadd="${esc(a.id)}">${cap?'Отмена':'Назначить'}</button></div>`}box.innerHTML=h||'<p class="mu">Ничего не найдено</p>'}
$('#mb').addEventListener('click',e=>{const ad=e.target.closest('[data-kadd]');if(ad){keyCap=keyCap===ad.dataset.kadd?null:ad.dataset.kadd;renderKeys();return}const kx=e.target.closest('[data-kx]');if(kx){const id=kx.dataset.kx,a=allActions().find(x=>x.id===id);kmap[id]=bindsOf(a).filter(x=>x!==kx.dataset.kc);saveKeys();buildTbar();renderKeys()}});
addEventListener('keydown',e=>{
 if(offx?.native&&e.code==='Escape'){e.preventDefault();offx.requestCancel();return}
 if(keyCap){e.preventDefault();e.stopPropagation();if(e.code==='Escape'){keyCap=null;renderKeys();return}const c=comboOf(e);if(!c)return;assignKey(keyCap,c);keyCap=null;renderKeys();return}
 if(!cmenu.hidden&&e.code==='Escape'){hideMenu();return}
 if(!editorModal.hidden){
  if(e.code==='Escape'&&!e.defaultPrevented&&!exporting&&!offx){e.preventDefault();closeM()}
  return;
 }
 if(e.target.closest('input:not([type=range]):not([type=checkbox]),select,textarea'))return;
 const c=comboOf(e);if(!c)return;if(e.target.type==='range'&&/^(Arrow|Home|End|Page)/.test(e.code))return;
 const a=findAction(c);if(!a)return;e.preventDefault();a.run()});

// ===== Запуск =====
(function init(){let idx=readIdx();
 if(!idx.length){let o=null;try{o=JSON.parse(localStorage.getItem(STORE)||'null')}catch(e){}if(o&&o.app==='shaker'&&o.v===3){const id=uid();try{localStorage.setItem(PKEY+id,JSON.stringify(o));writeIdx([{id,name:o.name||'Проект 1',updated:Date.now(),dur:0,thumb:''}]);localStorage.setItem(LKEY,id);localStorage.removeItem(STORE)}catch(e){}idx=readIdx()}}
 const last=localStorage.getItem(LKEY),pick=idx.find(x=>x.id===last)||idx[0];
 if(!(pick&&loadProj(pick.id))){projId=uid();pname='Проект 1';demoProject()}
 $('#asp').value=aspect;$('#pname').value=pname;setSize();buildTbar();renderTabs();fitZoom();push();insp();updBtn();saveNow();
 if(document.fonts)Promise.all(FONTS.map(f=>document.fonts.load(`${f[1]} 40px "${f[0]}"`,'Аa'))).then(()=>{dirty=true;scheduleCards()}).catch(()=>{});
 let rz;addEventListener('resize',()=>{clearTimeout(rz);rz=setTimeout(tl,120)});
 const miss=media.filter(m=>m.missing&&!m.path).length;if(miss&&!IS_APP)setTimeout(()=>toast(`Импортируй файлы проекта заново (${miss}) — они подхватятся по имени`),800);
 requestAnimationFrame(loop)})();
}
